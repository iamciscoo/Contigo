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
import { canControlRoom, evaluateReadyGate, formatClock } from "./sync.ts";
import type {
  FavoriteItem,
  MediaType,
  PartyMessage,
  PartyParticipant,
  PartyPermissionAction,
  PartySnapshotResponse,
  PartyState,
  PartyStateAction,
  WatchProgressItem,
} from "./types";

declare global {
  var __contigoAppwriteDb: TablesDB | undefined;
}

const PRESENCE_TTL_MS = 240_000;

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
      if (a.isAdmin !== b.isAdmin) return a.isAdmin ? -1 : 1;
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

  await Promise.all([
    db.upsertRow<Models.DefaultRow>({
      databaseId,
      tableId: APPWRITE_COLLECTIONS.participants,
      rowId: makeAppwriteDocId("pp", party.code, input.clientId),
      data: {
        party_code: party.code,
        client_id: input.clientId,
        display_name: input.displayName,
        is_host: true,
        is_admin: true,
        control_requested: false,
        ready_to_play: false,
        last_seen_ms: serverNowMs,
      },
    }),
    createMessageRow(
      party.code,
      input.clientId,
      input.displayName,
      `started the watch party for ${input.title}`,
      "system"
    ),
  ]);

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

  // Skip the extra read when caller already supplies artwork and duration.
  const needsFallbackRead =
    !input.backdropPath || !input.posterPath || input.durationSec <= 0;
  let existing: Models.DefaultRow | null = null;
  if (needsFallbackRead) {
    try {
      existing = await db.getRow<Models.DefaultRow>({
        databaseId,
        tableId: APPWRITE_COLLECTIONS.progress,
        rowId,
      });
    } catch (err) {
      if (!isNotFound(err)) throw err;
    }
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

export async function appwriteDeleteWatchProgress(input: {
  clientId: string;
  mediaType: MediaType;
  tmdbId: number;
}): Promise<void> {
  const db = getAppwriteTablesDb();
  const rowId = makeAppwriteDocId(
    "wp",
    input.clientId,
    input.mediaType,
    input.tmdbId
  );
  try {
    await db.deleteRow({
      databaseId: getAppwriteDatabaseId(),
      tableId: APPWRITE_COLLECTIONS.progress,
      rowId,
    });
  } catch (err) {
    if (!isNotFound(err)) throw err;
  }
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
  action: PartyStateAction;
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
  forbidden?: boolean;
  party?: PartyState;
  participants?: PartyParticipant[];
  systemMessage?: PartyMessage | null;
  serverNowMs: number;
}> {
  const db = getAppwriteTablesDb();
  const databaseId = getAppwriteDatabaseId();
  const code = normalizeRoomCode(input.code);
  const serverNowMs = Date.now();

  const participantRowId = input.clientId
    ? makeAppwriteDocId("pp", code, input.clientId)
    : null;

  let existingRow: Models.DefaultRow;
  let actorRow: Models.DefaultRow | null = null;
  try {
    const [partyRes, memberRes] = await Promise.all([
      db.getRow<Models.DefaultRow>({
        databaseId,
        tableId: APPWRITE_COLLECTIONS.parties,
        rowId: code,
      }),
      participantRowId
        ? db
            .getRow<Models.DefaultRow>({
              databaseId,
              tableId: APPWRITE_COLLECTIONS.participants,
              rowId: participantRowId,
            })
            .catch((err) => {
              if (isNotFound(err)) return null;
              throw err;
            })
        : Promise.resolve(null),
    ]);
    existingRow = partyRes;
    actorRow = memberRes;
  } catch (err) {
    if (isNotFound(err)) return { notFound: true, serverNowMs };
    throw err;
  }

  const currentParty = mapAppwritePartyDoc(existingRow);
  const actorParticipant = actorRow ? mapAppwriteParticipantDoc(actorRow) : null;
  const requiresControl =
    input.action === "media" ||
    input.action === "force_start" ||
    input.action === "play" ||
    input.action === "pause" ||
    input.action === "seek";

  if (
    requiresControl &&
    !canControlRoom(
      currentParty.hostClientId,
      actorParticipant ? [actorParticipant] : [],
      input.clientId
    )
  ) {
    return {
      forbidden: true,
      party: currentParty,
      serverNowMs,
    };
  }

  let party = currentParty;
  let participants: PartyParticipant[] | undefined;
  let systemNote = "";

  if (input.action === "media" && input.media) {
    const m = input.media;
    const [updated, allParticipants] = await Promise.all([
      db.updateRow<Models.DefaultRow>({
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
      }),
      db.listRows<Models.DefaultRow>({
        databaseId,
        tableId: APPWRITE_COLLECTIONS.participants,
        queries: [Query.equal("party_code", code), Query.limit(50)],
      }),
    ]);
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
        ? `switched to ${m.title} (S${String(m.season).padStart(2, "0")}E${String(m.episode).padStart(2, "0")}).`
        : `switched to ${m.title}.`;
  } else if (
    !currentParty.started &&
    (input.action === "force_start" || input.action === "play")
  ) {
    const [updated, allParticipants] = await Promise.all([
      db.updateRow<Models.DefaultRow>({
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
      }),
      db.listRows<Models.DefaultRow>({
        databaseId,
        tableId: APPWRITE_COLLECTIONS.participants,
        queries: [Query.equal("party_code", code), Query.limit(50)],
      }),
    ]);
    await Promise.all(
      allParticipants.rows.map((row) =>
        db.updateRow<Models.DefaultRow>({
          databaseId,
          tableId: APPWRITE_COLLECTIONS.participants,
          rowId: row.$id,
          data: { ready_to_play: true },
        })
      )
    );
    party = mapAppwritePartyDoc(updated);
    participants = await listActiveParticipants(code);
    systemNote = "started playback for everyone";
  } else if (!currentParty.started && input.action === "unready") {
    if (input.clientId && participantRowId) {
      try {
        await db.updateRow<Models.DefaultRow>({
          databaseId,
          tableId: APPWRITE_COLLECTIONS.participants,
          rowId: participantRowId,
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
    // Skip persisting noisy routine pause/resume/seek rows in party_messages to save DB writes and Realtime bandwidth.
  }

  let systemMessage: PartyMessage | null = null;
  const sideEffects: Array<Promise<unknown>> = [];

  if (systemNote) {
    sideEffects.push(
      createMessageRow(
        code,
        input.clientId || "system",
        input.displayName,
        systemNote,
        "system"
      ).then((msg) => {
        systemMessage = msg;
      })
    );
  }

  if (
    input.progressClientId &&
    party.started &&
    party.positionSec >= 0 &&
    input.action !== "seek"
  ) {
    sideEffects.push(
      appwriteUpsertWatchProgress({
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
      })
    );
  }

  if (sideEffects.length > 0) {
    await Promise.all(sideEffects);
  }

  return { party, participants, systemMessage, serverNowMs };
}

export async function appwriteUpdateParticipantPermission(input: {
  code: string;
  action: PartyPermissionAction;
  actorClientId: string;
  actorDisplayName: string;
  targetClientId?: string;
}): Promise<{
  notFound?: boolean;
  forbidden?: boolean;
  error?: string;
  party?: PartyState;
  participants?: PartyParticipant[];
  systemMessage?: PartyMessage | null;
  serverNowMs?: number;
}> {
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

  const hostClientId = String(partyRow.host_client_id ?? "");
  const isHost = hostClientId === input.actorClientId;
  let systemNote = "";

  if (input.action === "request") {
    if (isHost) {
      const participants = await listActiveParticipants(code);
      return { participants, systemMessage: null };
    }
    const rowId = makeAppwriteDocId("pp", code, input.actorClientId);
    let existing: Models.DefaultRow | null = null;
    try {
      existing = await db.getRow<Models.DefaultRow>({
        databaseId,
        tableId: APPWRITE_COLLECTIONS.participants,
        rowId,
      });
    } catch (err) {
      if (!isNotFound(err)) throw err;
    }
    const alreadyAdmin = Boolean(existing?.is_admin);
    await db.upsertRow<Models.DefaultRow>({
      databaseId,
      tableId: APPWRITE_COLLECTIONS.participants,
      rowId,
      data: {
        party_code: code,
        client_id: input.actorClientId,
        display_name: input.actorDisplayName,
        is_host: false,
        is_admin: alreadyAdmin,
        control_requested: !alreadyAdmin,
        ready_to_play: Boolean(existing?.ready_to_play),
        last_seen_ms: Date.now(),
      },
    });
    if (!alreadyAdmin) {
      systemNote = "requested admin control";
    }
  } else if (input.action === "claim_host") {
    if (isHost) {
      const participants = await listActiveParticipants(code);
      return { participants, systemMessage: null };
    }
    const active = await listActiveParticipants(code);
    const hostStillActive = active.some(
      (p) =>
        p.clientId === hostClientId &&
        Date.now() - Date.parse(p.lastSeenAt) < 60_000
    );
    if (hostStillActive) {
      return {
        forbidden: true,
        error: "The current host is still active in this room.",
      };
    }
    const serverNowMs = Date.now();
    const updatedPartyRow = await db.updateRow<Models.DefaultRow>({
      databaseId,
      tableId: APPWRITE_COLLECTIONS.parties,
      rowId: code,
      data: {
        host_client_id: input.actorClientId,
        host_name: input.actorDisplayName,
        revision: Number(partyRow.revision ?? 1) + 1,
        updated_by: input.actorDisplayName,
      },
    });
    const actorRowId = makeAppwriteDocId("pp", code, input.actorClientId);
    await db.upsertRow<Models.DefaultRow>({
      databaseId,
      tableId: APPWRITE_COLLECTIONS.participants,
      rowId: actorRowId,
      data: {
        party_code: code,
        client_id: input.actorClientId,
        display_name: input.actorDisplayName,
        is_host: true,
        is_admin: true,
        control_requested: false,
        ready_to_play: false,
        last_seen_ms: serverNowMs,
      },
    });
    const [participants, systemMessage] = await Promise.all([
      listActiveParticipants(code),
      createMessageRow(
        code,
        input.actorClientId,
        input.actorDisplayName,
        "claimed host while the previous host was away",
        "system"
      ),
    ]);
    return {
      party: mapAppwritePartyDoc(updatedPartyRow),
      participants,
      systemMessage,
      serverNowMs,
    };
  } else if (input.action === "transfer_host") {
    if (!isHost) {
      return { forbidden: true };
    }
    const targetId = (input.targetClientId ?? "").trim();
    if (!targetId || targetId === hostClientId) {
      const participants = await listActiveParticipants(code);
      return { participants, systemMessage: null };
    }
    const serverNowMs = Date.now();
    const targetRowId = makeAppwriteDocId("pp", code, targetId);
    const oldHostRowId = makeAppwriteDocId("pp", code, hostClientId);
    let targetName = "Viewer";
    try {
      const targetDoc = await db.updateRow<Models.DefaultRow>({
        databaseId,
        tableId: APPWRITE_COLLECTIONS.participants,
        rowId: targetRowId,
        data: { is_host: true, is_admin: true, control_requested: false },
      });
      if (targetDoc.display_name) targetName = String(targetDoc.display_name);
    } catch (err) {
      if (isNotFound(err)) {
        const participants = await listActiveParticipants(code);
        return { participants, systemMessage: null };
      }
      throw err;
    }
    await db
      .updateRow<Models.DefaultRow>({
        databaseId,
        tableId: APPWRITE_COLLECTIONS.participants,
        rowId: oldHostRowId,
        data: { is_host: false, is_admin: true },
      })
      .catch(() => {});
    const updatedPartyRow = await db.updateRow<Models.DefaultRow>({
      databaseId,
      tableId: APPWRITE_COLLECTIONS.parties,
      rowId: code,
      data: {
        host_client_id: targetId,
        host_name: targetName,
        revision: Number(partyRow.revision ?? 1) + 1,
        updated_by: input.actorDisplayName,
      },
    });
    const [participants, systemMessage] = await Promise.all([
      listActiveParticipants(code),
      createMessageRow(
        code,
        input.actorClientId,
        input.actorDisplayName,
        `made ${targetName} the room host`,
        "system"
      ),
    ]);
    return {
      party: mapAppwritePartyDoc(updatedPartyRow),
      participants,
      systemMessage,
      serverNowMs,
    };
  } else {
    if (!isHost) {
      return { forbidden: true };
    }
    const targetId = (input.targetClientId ?? "").trim();
    if (!targetId || targetId === hostClientId) {
      const participants = await listActiveParticipants(code);
      return { participants, systemMessage: null };
    }

    const targetRowId = makeAppwriteDocId("pp", code, targetId);
    let targetName = "viewer";
    try {
      const updated = await db.updateRow<Models.DefaultRow>({
        databaseId,
        tableId: APPWRITE_COLLECTIONS.participants,
        rowId: targetRowId,
        data:
          input.action === "dismiss"
            ? { control_requested: false }
            : {
                is_admin: input.action === "grant",
                control_requested: false,
              },
      });
      if (updated.display_name) {
        targetName = String(updated.display_name);
      }
    } catch (err) {
      if (!isNotFound(err)) throw err;
    }

    if (input.action === "grant") {
      systemNote = `gave admin control to ${targetName}`;
    } else if (input.action === "revoke") {
      systemNote = `removed admin control from ${targetName}`;
    }
  }

  const [participants, systemMessage] = await Promise.all([
    listActiveParticipants(code),
    systemNote
      ? createMessageRow(
          code,
          input.actorClientId,
          input.actorDisplayName,
          systemNote,
          "system"
        )
      : Promise.resolve(null),
  ]);

  return { participants, systemMessage };
}

export async function appwriteHeartbeatPresence(input: {
  code: string;
  clientId: string;
  displayName: string;
  announce: boolean;
}): Promise<{ notFound?: boolean; participants?: PartyParticipant[] }> {
  const db = getAppwriteTablesDb();
  const databaseId = getAppwriteDatabaseId();
  const code = normalizeRoomCode(input.code);
  const rowId = makeAppwriteDocId("pp", code, input.clientId);

  // Fast keepalive path: 1 single DB write instead of 4 DB round-trips (Realtime handles member sync).
  if (!input.announce) {
    try {
      await db.updateRow<Models.DefaultRow>({
        databaseId,
        tableId: APPWRITE_COLLECTIONS.participants,
        rowId,
        data: { last_seen_ms: Date.now() },
      });
      return {};
    } catch (err) {
      if (!isNotFound(err)) throw err;
      // Row expired or was never inserted yet: fall through to full join upsert.
    }
  }

  let partyRow: Models.DefaultRow;
  let existing: Models.DefaultRow | null = null;
  try {
    const [pRow, mRow] = await Promise.all([
      db.getRow<Models.DefaultRow>({
        databaseId,
        tableId: APPWRITE_COLLECTIONS.parties,
        rowId: code,
      }),
      db
        .getRow<Models.DefaultRow>({
          databaseId,
          tableId: APPWRITE_COLLECTIONS.participants,
          rowId,
        })
        .catch((err) => {
          if (isNotFound(err)) return null;
          throw err;
        }),
    ]);
    partyRow = pRow;
    existing = mRow;
  } catch (err) {
    if (isNotFound(err)) return { notFound: true };
    throw err;
  }

  const isHost = String(partyRow.host_client_id ?? "") === input.clientId;
  await db.upsertRow<Models.DefaultRow>({
    databaseId,
    tableId: APPWRITE_COLLECTIONS.participants,
    rowId,
    data: {
      party_code: code,
      client_id: input.clientId,
      display_name: input.displayName,
      is_host: isHost,
      is_admin: isHost || Boolean(existing?.is_admin),
      control_requested: isHost ? false : Boolean(existing?.control_requested),
      ready_to_play: Boolean(existing?.ready_to_play),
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
      await Promise.all([
        db.updateRow<Models.DefaultRow>({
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
        }),
        createMessageRow(
          code,
          "system",
          "Contigo",
          "All remaining viewers are ready. Starting together!",
          "system"
        ),
      ]);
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
