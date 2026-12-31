import crypto from "node:crypto";
import { Client, ID, Query, TablesDB, type Models } from "node-appwrite";
import {
  APPWRITE_COLLECTIONS,
  getAppwriteDatabaseId,
  getAppwriteEndpoint,
  getAppwriteProjectId,
  isAppwriteServerConfigured,
  mapAppwriteFavoriteDoc,
  mapAppwriteMessageDoc,
  mapAppwriteParticipantDoc,
  mapAppwritePartyDoc,
  mapAppwriteProgressDoc,
} from "./appwrite-config.ts";
import { generateRoomCode, normalizeRoomCode } from "./db.ts";
import { evaluateReadyGate, formatClock } from "./sync.ts";
import type {
  FavoriteItem,
  MediaType,
  PartyMessage,
  PartyParticipant,
  PartySnapshotResponse,
  PartyState,
  WatchProgressItem,
} from "./types";

declare global {
  var __contigoAppwriteDb: TablesDB | undefined;
}

const PRESENCE_TTL_MS = 45_000;

export function makeAppwriteDocId(
  prefix: string,
  ...parts: Array<string | number>
): string {
  const hash = crypto
    .createHash("sha256")
    .update(parts.map(String).join(":"))
    .digest("hex")
    .slice(0, 28);
  return `${prefix}_${hash}`;
}

function nextMessageSeq(): number {
  return Date.now() * 1000 + crypto.randomInt(0, 1000);
}

function getAppwriteTablesDb(): TablesDB {
  if (!isAppwriteServerConfigured()) {
    throw new Error(
      "Appwrite is not configured. Set NEXT_PUBLIC_APPWRITE_ENDPOINT, NEXT_PUBLIC_APPWRITE_PROJECT_ID, and APPWRITE_API_KEY."
    );
  }
  if (!globalThis.__contigoAppwriteDb) {
    const client = new Client()
      .setEndpoint(getAppwriteEndpoint())
      .setProject(getAppwriteProjectId())
      .setKey(process.env.APPWRITE_API_KEY!.trim());
    globalThis.__contigoAppwriteDb = new TablesDB(client);
  }
  return globalThis.__contigoAppwriteDb;
}

function isNotFound(err: unknown): boolean {
  return (err as { code?: number })?.code === 404;
}

function isConflict(err: unknown): boolean {
  return (err as { code?: number })?.code === 409;
}

export async function appwriteCheckHealth(): Promise<boolean> {
  if (!isAppwriteServerConfigured()) return false;
  try {
    await getAppwriteTablesDb().get({ databaseId: getAppwriteDatabaseId() });
    return true;
  } catch {
    return false;
  }
}

async function listActiveParticipants(code: string): Promise<PartyParticipant[]> {
  const db = getAppwriteTablesDb();
  const databaseId = getAppwriteDatabaseId();
  const cutoff = Date.now() - PRESENCE_TTL_MS;
  const res = await db.listRows<Models.DefaultRow>({
    databaseId,
    tableId: APPWRITE_COLLECTIONS.participants,
    queries: [
      Query.equal("party_code", code),
      Query.greaterThan("last_seen_ms", cutoff),
      Query.limit(50),
    ],
  });
  return res.rows
    .map((r) => mapAppwriteParticipantDoc(r))
    .sort((a, b) => {
      if (a.isHost !== b.isHost) return a.isHost ? -1 : 1;
      return Date.parse(b.lastSeenAt) - Date.parse(a.lastSeenAt);
    });
}

async function createMessageRow(
  code: string,
  clientId: string,
  displayName: string,
  body: string,
  kind: "chat" | "system"
): Promise<PartyMessage> {
  const db = getAppwriteTablesDb();
  const row = await db.createRow<Models.DefaultRow>({
    databaseId: getAppwriteDatabaseId(),
    tableId: APPWRITE_COLLECTIONS.messages,
    rowId: ID.unique(),
    data: {
      party_code: code,
      client_id: clientId,
      display_name: displayName,
      body,
      kind,
      seq_id: nextMessageSeq(),
    },
  });
  return mapAppwriteMessageDoc(row);
}

export async function appwriteCreateParty(input: {
  mediaType: MediaType;
  tmdbId: number;
  title: string;
  posterPath: string | null;
  backdropPath: string | null;
  season: number;
  episode: number;
  startPositionSec: number;
  clientId: string;
  displayName: string;
}): Promise<{ party: PartyState; serverNowMs: number }> {
  const db = getAppwriteTablesDb();
  const databaseId = getAppwriteDatabaseId();
  const serverNowMs = Date.now();

  let created: Models.DefaultRow | null = null;
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateRoomCode(6);
    try {
      created = await db.createRow<Models.DefaultRow>({
        databaseId,
        tableId: APPWRITE_COLLECTIONS.parties,
        rowId: code,
        data: {
          code,
          media_type: input.mediaType,
          tmdb_id: input.tmdbId,
          title: input.title,
          poster_path: input.posterPath,
          backdrop_path: input.backdropPath,
          season: input.season,
          episode: input.episode,
          started: false,
          is_playing: false,
          position_sec: input.startPositionSec,
          duration_sec: 0,
          state_updated_at: serverNowMs,
          revision: 1,
          updated_by: input.displayName,
          actor_client_id: input.clientId,
          host_client_id: input.clientId,
          host_name: input.displayName,
        },
      });
      break;
    } catch (err) {
      if (!isConflict(err)) throw err;
    }
  }

  if (!created) {
    throw new Error("Could not allocate a unique party code.");
  }

  const party = mapAppwritePartyDoc(created);

  await db.upsertRow<Models.DefaultRow>({
    databaseId,
    tableId: APPWRITE_COLLECTIONS.participants,
    rowId: makeAppwriteDocId("pp", party.code, input.clientId),
    data: {
      party_code: party.code,
      client_id: input.clientId,
      display_name: input.displayName,
      is_host: true,
      ready_to_play: false,
      last_seen_ms: serverNowMs,
    },
  });

  await createMessageRow(
    party.code,
    input.clientId,
    input.displayName,
    `started the watch party for ${input.title}`,
    "system"
  );

  return { party, serverNowMs };
}

export async function appwriteGetPartySnapshot(
  rawCode: string
): Promise<PartySnapshotResponse | null> {
  const code = normalizeRoomCode(rawCode);
  if (!code) return null;

  const db = getAppwriteTablesDb();
  const databaseId = getAppwriteDatabaseId();

  let partyRow: Models.DefaultRow;
  try {
    partyRow = await db.getRow<Models.DefaultRow>({
      databaseId,
      tableId: APPWRITE_COLLECTIONS.parties,
      rowId: code,
    });
  } catch (err) {
    if (isNotFound(err)) return null;
    throw err;
  }

  const [participants, msgRes] = await Promise.all([
    listActiveParticipants(code),
    db.listRows<Models.DefaultRow>({
      databaseId,
      tableId: APPWRITE_COLLECTIONS.messages,
      queries: [
        Query.equal("party_code", code),
        Query.orderDesc("seq_id"),
        Query.limit(60),
      ],
    }),
  ]);

  const messages = msgRes.rows
    .map((r) => mapAppwriteMessageDoc(r))
    .reverse();

  return {
    party: mapAppwritePartyDoc(partyRow),
    participants,
    messages,
    serverNowMs: Date.now(),
  };
}

export async function appwriteUpsertWatchProgress(input: {
  clientId: string;
  mediaType: MediaType;
  tmdbId: number;
  title: string;
  backdropPath: string | null;
  posterPath: string | null;
  season: number;
  episode: number;
  positionSec: number;
  durationSec: number;
}): Promise<WatchProgressItem> {
  const db = getAppwriteTablesDb();
  const databaseId = getAppwriteDatabaseId();
  const rowId = makeAppwriteDocId(
    "wp",
    input.clientId,
    input.mediaType,
    input.tmdbId
  );

  let existing: Models.DefaultRow | null = null;
  try {
    existing = await db.getRow<Models.DefaultRow>({
      databaseId,
      tableId: APPWRITE_COLLECTIONS.progress,
      rowId,
    });
  } catch (err) {
    if (!isNotFound(err)) throw err;
  }

  const row = await db.upsertRow<Models.DefaultRow>({
    databaseId,
    tableId: APPWRITE_COLLECTIONS.progress,
    rowId,
    data: {
      client_id: input.clientId,
      media_type: input.mediaType,
      tmdb_id: input.tmdbId,
      title: input.title,
      backdrop_path:
        input.backdropPath ??
        (existing?.backdrop_path ? String(existing.backdrop_path) : null),
      poster_path:
        input.posterPath ??
        (existing?.poster_path ? String(existing.poster_path) : null),
      season: input.season,
      episode: input.episode,
      position_sec: input.positionSec,
      duration_sec:
        input.durationSec > 0
          ? input.durationSec
          : Number(existing?.duration_sec ?? 0),
      updated_at_ms: Date.now(),
    },
  });

  return mapAppwriteProgressDoc(row);
}

export async function appwriteGetWatchProgress(
  clientId: string
): Promise<WatchProgressItem[]> {
  const db = getAppwriteTablesDb();
  const res = await db.listRows<Models.DefaultRow>({
    databaseId: getAppwriteDatabaseId(),
    tableId: APPWRITE_COLLECTIONS.progress,
    queries: [
      Query.equal("client_id", clientId),
      Query.orderDesc("updated_at_ms"),
      Query.limit(12),
    ],
  });
  return res.rows.map((r) => mapAppwriteProgressDoc(r));
}

export async function appwriteGetFavorites(
  clientId: string
): Promise<FavoriteItem[]> {
  const db = getAppwriteTablesDb();
  const res = await db.listRows<Models.DefaultRow>({
    databaseId: getAppwriteDatabaseId(),
    tableId: APPWRITE_COLLECTIONS.favorites,
    queries: [
      Query.equal("client_id", clientId),
      Query.orderDesc("created_at_ms"),
      Query.limit(100),
    ],
  });
  return res.rows.map((r) => mapAppwriteFavoriteDoc(r));
}

export async function appwriteToggleFavorite(input: {
  clientId: string;
  mediaType: MediaType;
  tmdbId: number;
  title: string;
  posterPath: string | null;
  backdropPath: string | null;
  voteAverage: number | null;
  releaseYear: string | null;
}): Promise<{ favorited: boolean }> {
  const db = getAppwriteTablesDb();
  const databaseId = getAppwriteDatabaseId();
  const rowId = makeAppwriteDocId(
    "fv",
    input.clientId,
    input.mediaType,
    input.tmdbId
  );

  try {
    await db.deleteRow({
      databaseId,
      tableId: APPWRITE_COLLECTIONS.favorites,
      rowId,
    });
    return { favorited: false };
  } catch (err) {
    if (!isNotFound(err)) throw err;
  }

  await db.createRow<Models.DefaultRow>({
    databaseId,
    tableId: APPWRITE_COLLECTIONS.favorites,
    rowId,
    data: {
      client_id: input.clientId,
      media_type: input.mediaType,
      tmdb_id: input.tmdbId,
      title: input.title,
      poster_path: input.posterPath,
      backdrop_path: input.backdropPath,
      vote_average: input.voteAverage,
      release_year: input.releaseYear,
      created_at_ms: Date.now(),
    },
  });
  return { favorited: true };
}

export async function appwriteUpdatePartyState(input: {
  code: string;
  action: "play" | "unready" | "pause" | "seek" | "media";
  clientId: string;
  progressClientId: string;
  displayName: string;
  positionSec: number;
  durationSec: number;
  isPlaying: boolean;
  media?: {
    mediaType: MediaType;
    tmdbId: number;
    title: string;
    posterPath: string | null;
    backdropPath: string | null;
    season: number;
    episode: number;
  };
}): Promise<{
  notFound?: boolean;
  party?: PartyState;
  participants?: PartyParticipant[];
  systemMessage?: PartyMessage | null;
  serverNowMs: number;
}> {
  const db = getAppwriteTablesDb();
  const databaseId = getAppwriteDatabaseId();
  const code = normalizeRoomCode(input.code);
  const serverNowMs = Date.now();

  let existingRow: Models.DefaultRow;
  try {
    existingRow = await db.getRow<Models.DefaultRow>({
      databaseId,
      tableId: APPWRITE_COLLECTIONS.parties,
      rowId: code,
    });
  } catch (err) {
    if (isNotFound(err)) return { notFound: true, serverNowMs };
    throw err;
  }

  const currentParty = mapAppwritePartyDoc(existingRow);
  let party = currentParty;
  let participants: PartyParticipant[] | undefined;
  let systemNote = "";

  if (input.action === "media" && input.media) {
    const m = input.media;
    const updated = await db.updateRow<Models.DefaultRow>({
      databaseId,
      tableId: APPWRITE_COLLECTIONS.parties,
      rowId: code,
      data: {
        media_type: m.mediaType,
        tmdb_id: m.tmdbId,
        title: m.title,
        poster_path: m.posterPath,
        backdrop_path: m.backdropPath,
        season: m.season,
        episode: m.episode,
        started: false,
        is_playing: false,
        position_sec: 0,
        duration_sec: 0,
        state_updated_at: serverNowMs,
        revision: currentParty.revision + 1,
        updated_by: input.displayName,
        actor_client_id: input.clientId,
      },
    });
    const allParticipants = await db.listRows<Models.DefaultRow>({
      databaseId,
      tableId: APPWRITE_COLLECTIONS.participants,
      queries: [Query.equal("party_code", code), Query.limit(50)],
    });
    await Promise.all(
      allParticipants.rows.map((row) =>
        db.updateRow<Models.DefaultRow>({
          databaseId,
          tableId: APPWRITE_COLLECTIONS.participants,
          rowId: row.$id,
          data: { ready_to_play: false },
        })
      )
    );
    party = mapAppwritePartyDoc(updated);
    participants = await listActiveParticipants(code);
    systemNote =
      m.mediaType === "tv"
        ? `switched to ${m.title} (S${String(m.season).padStart(2, "0")}E${String(m.episode).padStart(2, "0")}). Press Play together to begin.`
        : `switched to ${m.title}. Press Play together to begin.`;
  } else if (!currentParty.started && input.action === "play") {
    if (input.clientId) {
      await db.upsertRow<Models.DefaultRow>({
        databaseId,
        tableId: APPWRITE_COLLECTIONS.participants,
        rowId: makeAppwriteDocId("pp", code, input.clientId),
        data: {
          party_code: code,
          client_id: input.clientId,
          display_name: input.displayName,
          is_host: currentParty.hostClientId === input.clientId,
          ready_to_play: true,
          last_seen_ms: serverNowMs,
        },
      });
    }

    participants = await listActiveParticipants(code);
    const gate = evaluateReadyGate(participants);

    if (gate.allReady) {
      const updated = await db.updateRow<Models.DefaultRow>({
        databaseId,
        tableId: APPWRITE_COLLECTIONS.parties,
        rowId: code,
        data: {
          started: true,
          is_playing: true,
          state_updated_at: serverNowMs,
          revision: currentParty.revision + 1,
          updated_by: input.displayName,
          actor_client_id: "",
        },
      });
      party = mapAppwritePartyDoc(updated);
      systemNote =
        gate.total > 1
          ? `pressed Play (${gate.readyCount}/${gate.total}). Starting together!`
          : "started playback";
    } else {
      const updated = await db.updateRow<Models.DefaultRow>({
        databaseId,
        tableId: APPWRITE_COLLECTIONS.parties,
        rowId: code,
        data: {
          revision: currentParty.revision + 1,
          updated_by: input.displayName,
          actor_client_id: input.clientId,
        },
      });
      party = mapAppwritePartyDoc(updated);
      systemNote = `is ready to play (${gate.readyCount}/${gate.total})`;
    }
  } else if (!currentParty.started && input.action === "unready") {
    if (input.clientId) {
      try {
        await db.updateRow<Models.DefaultRow>({
          databaseId,
          tableId: APPWRITE_COLLECTIONS.participants,
          rowId: makeAppwriteDocId("pp", code, input.clientId),
          data: { ready_to_play: false, last_seen_ms: serverNowMs },
        });
      } catch (err) {
        if (!isNotFound(err)) throw err;
      }
    }
    participants = await listActiveParticipants(code);
    return {
      party: currentParty,
      participants,
      systemMessage: null,
      serverNowMs,
    };
  } else {
    const nextIsPlaying =
      input.action === "play"
        ? currentParty.started
        : input.action === "pause"
          ? false
          : input.isPlaying && currentParty.started;

    const updated = await db.updateRow<Models.DefaultRow>({
      databaseId,
      tableId: APPWRITE_COLLECTIONS.parties,
      rowId: code,
      data: {
        is_playing: nextIsPlaying,
        position_sec: input.positionSec,
        duration_sec:
          input.durationSec > 0 ? input.durationSec : currentParty.durationSec,
        state_updated_at: serverNowMs,
        revision: currentParty.revision + 1,
        updated_by: input.displayName,
        actor_client_id: input.clientId,
      },
    });
    party = mapAppwritePartyDoc(updated);

    if (input.action === "play") {
      systemNote = `resumed at ${formatClock(input.positionSec)}`;
    } else if (input.action === "pause") {
      systemNote = `paused at ${formatClock(input.positionSec)}`;
    } else {
      systemNote = `jumped to ${formatClock(input.positionSec)}`;
    }
  }

  let systemMessage: PartyMessage | null = null;
  if (systemNote) {
    systemMessage = await createMessageRow(
      code,
      input.clientId || "system",
      input.displayName,
      systemNote,
      "system"
    );
  }

  if (input.progressClientId && party.started && party.positionSec >= 0) {
    await appwriteUpsertWatchProgress({
      clientId: input.progressClientId,
      mediaType: party.mediaType,
      tmdbId: party.tmdbId,
      title: party.title,
      backdropPath: party.backdropPath,
      posterPath: party.posterPath,
      season: party.season,
      episode: party.episode,
      positionSec: party.positionSec,
      durationSec: party.durationSec,
    });
  }

  return { party, participants, systemMessage, serverNowMs };
}

export async function appwriteHeartbeatPresence(input: {
  code: string;
  clientId: string;
  displayName: string;
}): Promise<{ notFound?: boolean; participants?: PartyParticipant[] }> {
  const db = getAppwriteTablesDb();
  const databaseId = getAppwriteDatabaseId();
  const code = normalizeRoomCode(input.code);

  let partyRow: Models.DefaultRow;
  try {
    partyRow = await db.getRow<Models.DefaultRow>({
      databaseId,
      tableId: APPWRITE_COLLECTIONS.parties,
      rowId: code,
    });
  } catch (err) {
    if (isNotFound(err)) return { notFound: true };
    throw err;
  }

  const isHost = String(partyRow.host_client_id ?? "") === input.clientId;
  const rowId = makeAppwriteDocId("pp", code, input.clientId);

  let existingReady = false;
  try {
    const existing = await db.getRow<Models.DefaultRow>({
      databaseId,
      tableId: APPWRITE_COLLECTIONS.participants,
      rowId,
    });
    existingReady = Boolean(existing.ready_to_play);
  } catch (err) {
    if (!isNotFound(err)) throw err;
  }

  await db.upsertRow<Models.DefaultRow>({
    databaseId,
    tableId: APPWRITE_COLLECTIONS.participants,
    rowId,
    data: {
      party_code: code,
      client_id: input.clientId,
      display_name: input.displayName,
      is_host: isHost,
      ready_to_play: existingReady,
      last_seen_ms: Date.now(),
    },
  });

  const participants = await listActiveParticipants(code);
  return { participants };
}

export async function appwriteRemovePresence(input: {
  code: string;
  clientId: string;
}): Promise<{ participants: PartyParticipant[] }> {
  const db = getAppwriteTablesDb();
  const databaseId = getAppwriteDatabaseId();
  const code = normalizeRoomCode(input.code);

  try {
    await db.deleteRow({
      databaseId,
      tableId: APPWRITE_COLLECTIONS.participants,
      rowId: makeAppwriteDocId("pp", code, input.clientId),
    });
  } catch (err) {
    if (!isNotFound(err)) throw err;
  }

  const participants = await listActiveParticipants(code);

  try {
    const partyRow = await db.getRow<Models.DefaultRow>({
      databaseId,
      tableId: APPWRITE_COLLECTIONS.parties,
      rowId: code,
    });
    const current = mapAppwritePartyDoc(partyRow);
    const gate = evaluateReadyGate(participants);
    if (!current.started && gate.allReady) {
      const serverNowMs = Date.now();
      await db.updateRow<Models.DefaultRow>({
        databaseId,
        tableId: APPWRITE_COLLECTIONS.parties,
        rowId: code,
        data: {
          started: true,
          is_playing: true,
          state_updated_at: serverNowMs,
          revision: current.revision + 1,
          actor_client_id: "",
        },
      });
      await createMessageRow(
        code,
        "system",
        "Contigo",
        "All remaining viewers are ready. Starting together!",
        "system"
      );
    }
  } catch (err) {
    if (!isNotFound(err)) throw err;
  }

  return { participants };
}

export async function appwriteCreatePartyMessage(input: {
  code: string;
  clientId: string;
  displayName: string;
  body: string;
}): Promise<PartyMessage> {
  return createMessageRow(
    normalizeRoomCode(input.code),
    input.clientId,
    input.displayName,
    input.body,
    "chat"
  );
}
