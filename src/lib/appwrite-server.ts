import crypto from "node:crypto";
import { Client, Databases, ID, Query, type Models } from "node-appwrite";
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
  var __contigoAppwriteDb: Databases | undefined;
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

function getAppwriteDatabases(): Databases {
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
    globalThis.__contigoAppwriteDb = new Databases(client);
  }
  return globalThis.__contigoAppwriteDb;
}

function isNotFound(err: unknown): boolean {
  const code = (err as { code?: number })?.code;
  return code === 404;
}

function isConflict(err: unknown): boolean {
  const code = (err as { code?: number })?.code;
  return code === 409;
}

export async function appwriteCheckHealth(): Promise<boolean> {
  if (!isAppwriteServerConfigured()) return false;
  try {
    await getAppwriteDatabases().get({ databaseId: getAppwriteDatabaseId() });
    return true;
  } catch {
    return false;
  }
}

async function listActiveParticipants(code: string): Promise<PartyParticipant[]> {
  const db = getAppwriteDatabases();
  const databaseId = getAppwriteDatabaseId();
  const cutoff = Date.now() - PRESENCE_TTL_MS;
  const res = await db.listDocuments({
    databaseId,
    collectionId: APPWRITE_COLLECTIONS.participants,
    queries: [
      Query.equal("party_code", code),
      Query.greaterThan("last_seen_ms", cutoff),
      Query.limit(50),
    ],
  });
  return res.documents
    .map((d) => mapAppwriteParticipantDoc(d as Record<string, unknown>))
    .sort((a, b) => {
      if (a.isHost !== b.isHost) return a.isHost ? -1 : 1;
      return Date.parse(b.lastSeenAt) - Date.parse(a.lastSeenAt);
    });
}

async function createMessageDoc(
  code: string,
  clientId: string,
  displayName: string,
  body: string,
  kind: "chat" | "system"
): Promise<PartyMessage> {
  const db = getAppwriteDatabases();
  const doc = await db.createDocument({
    databaseId: getAppwriteDatabaseId(),
    collectionId: APPWRITE_COLLECTIONS.messages,
    documentId: ID.unique(),
    data: {
      party_code: code,
      client_id: clientId,
      display_name: displayName,
      body,
      kind,
      seq_id: nextMessageSeq(),
    },
  });
  return mapAppwriteMessageDoc(doc as Record<string, unknown>);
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
  const db = getAppwriteDatabases();
  const databaseId = getAppwriteDatabaseId();
  const serverNowMs = Date.now();

  let created: Models.DefaultDocument | null = null;
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateRoomCode(6);
    try {
      created = await db.createDocument<Models.DefaultDocument>({
        databaseId,
        collectionId: APPWRITE_COLLECTIONS.parties,
        documentId: code,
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

  await db.upsertDocument({
    databaseId,
    collectionId: APPWRITE_COLLECTIONS.participants,
    documentId: makeAppwriteDocId("pp", party.code, input.clientId),
    data: {
      party_code: party.code,
      client_id: input.clientId,
      display_name: input.displayName,
      is_host: true,
      ready_to_play: false,
      last_seen_ms: serverNowMs,
    },
  });

  await createMessageDoc(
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

  const db = getAppwriteDatabases();
  const databaseId = getAppwriteDatabaseId();

  let partyDoc: Record<string, unknown>;
  try {
    partyDoc = (await db.getDocument({
      databaseId,
      collectionId: APPWRITE_COLLECTIONS.parties,
      documentId: code,
    })) as Record<string, unknown>;
  } catch (err) {
    if (isNotFound(err)) return null;
    throw err;
  }

  const [participants, msgRes] = await Promise.all([
    listActiveParticipants(code),
    db.listDocuments({
      databaseId,
      collectionId: APPWRITE_COLLECTIONS.messages,
      queries: [
        Query.equal("party_code", code),
        Query.orderDesc("seq_id"),
        Query.limit(60),
      ],
    }),
  ]);

  const messages = msgRes.documents
    .map((d) => mapAppwriteMessageDoc(d as Record<string, unknown>))
    .reverse();

  return {
    party: mapAppwritePartyDoc(partyDoc),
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
  const db = getAppwriteDatabases();
  const databaseId = getAppwriteDatabaseId();
  const docId = makeAppwriteDocId(
    "wp",
    input.clientId,
    input.mediaType,
    input.tmdbId
  );

  let existing: Record<string, unknown> | null = null;
  try {
    existing = (await db.getDocument({
      databaseId,
      collectionId: APPWRITE_COLLECTIONS.progress,
      documentId: docId,
    })) as Record<string, unknown>;
  } catch (err) {
    if (!isNotFound(err)) throw err;
  }

  const doc = await db.upsertDocument({
    databaseId,
    collectionId: APPWRITE_COLLECTIONS.progress,
    documentId: docId,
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

  return mapAppwriteProgressDoc(doc as Record<string, unknown>);
}

export async function appwriteGetWatchProgress(
  clientId: string
): Promise<WatchProgressItem[]> {
  const db = getAppwriteDatabases();
  const res = await db.listDocuments({
    databaseId: getAppwriteDatabaseId(),
    collectionId: APPWRITE_COLLECTIONS.progress,
    queries: [
      Query.equal("client_id", clientId),
      Query.orderDesc("updated_at_ms"),
      Query.limit(12),
    ],
  });
  return res.documents.map((d) =>
    mapAppwriteProgressDoc(d as Record<string, unknown>)
  );
}

export async function appwriteGetFavorites(
  clientId: string
): Promise<FavoriteItem[]> {
  const db = getAppwriteDatabases();
  const res = await db.listDocuments({
    databaseId: getAppwriteDatabaseId(),
    collectionId: APPWRITE_COLLECTIONS.favorites,
    queries: [
      Query.equal("client_id", clientId),
      Query.orderDesc("created_at_ms"),
      Query.limit(100),
    ],
  });
  return res.documents.map((d) =>
    mapAppwriteFavoriteDoc(d as Record<string, unknown>)
  );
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
  const db = getAppwriteDatabases();
  const databaseId = getAppwriteDatabaseId();
  const docId = makeAppwriteDocId(
    "fv",
    input.clientId,
    input.mediaType,
    input.tmdbId
  );

  try {
    await db.deleteDocument({
      databaseId,
      collectionId: APPWRITE_COLLECTIONS.favorites,
      documentId: docId,
    });
    return { favorited: false };
  } catch (err) {
    if (!isNotFound(err)) throw err;
  }

  await db.createDocument({
    databaseId,
    collectionId: APPWRITE_COLLECTIONS.favorites,
    documentId: docId,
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
  const db = getAppwriteDatabases();
  const databaseId = getAppwriteDatabaseId();
  const code = normalizeRoomCode(input.code);
  const serverNowMs = Date.now();

  let existingDoc: Record<string, unknown>;
  try {
    existingDoc = (await db.getDocument({
      databaseId,
      collectionId: APPWRITE_COLLECTIONS.parties,
      documentId: code,
    })) as Record<string, unknown>;
  } catch (err) {
    if (isNotFound(err)) return { notFound: true, serverNowMs };
    throw err;
  }

  const currentParty = mapAppwritePartyDoc(existingDoc);
  let party = currentParty;
  let participants: PartyParticipant[] | undefined;
  let systemNote = "";

  if (input.action === "media" && input.media) {
    const m = input.media;
    const updated = await db.updateDocument({
      databaseId,
      collectionId: APPWRITE_COLLECTIONS.parties,
      documentId: code,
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
    const allParticipants = await db.listDocuments({
      databaseId,
      collectionId: APPWRITE_COLLECTIONS.participants,
      queries: [Query.equal("party_code", code), Query.limit(50)],
    });
    await Promise.all(
      allParticipants.documents.map((doc) =>
        db.updateDocument({
          databaseId,
          collectionId: APPWRITE_COLLECTIONS.participants,
          documentId: doc.$id,
          data: { ready_to_play: false },
        })
      )
    );
    party = mapAppwritePartyDoc(updated as Record<string, unknown>);
    participants = await listActiveParticipants(code);
    systemNote =
      m.mediaType === "tv"
        ? `switched to ${m.title} (S${String(m.season).padStart(2, "0")}E${String(m.episode).padStart(2, "0")}). Press Play together to begin.`
        : `switched to ${m.title}. Press Play together to begin.`;
  } else if (!currentParty.started && input.action === "play") {
    if (input.clientId) {
      await db.upsertDocument({
        databaseId,
        collectionId: APPWRITE_COLLECTIONS.participants,
        documentId: makeAppwriteDocId("pp", code, input.clientId),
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
      const updated = await db.updateDocument({
        databaseId,
        collectionId: APPWRITE_COLLECTIONS.parties,
        documentId: code,
        data: {
          started: true,
          is_playing: true,
          state_updated_at: serverNowMs,
          revision: currentParty.revision + 1,
          updated_by: input.displayName,
          // Empty actor triggers synchronized start on every client including final clicker.
          actor_client_id: "",
        },
      });
      party = mapAppwritePartyDoc(updated as Record<string, unknown>);
      systemNote =
        gate.total > 1
          ? `pressed Play (${gate.readyCount}/${gate.total}). Starting together!`
          : "started playback";
    } else {
      const updated = await db.updateDocument({
        databaseId,
        collectionId: APPWRITE_COLLECTIONS.parties,
        documentId: code,
        data: {
          revision: currentParty.revision + 1,
          updated_by: input.displayName,
          actor_client_id: input.clientId,
        },
      });
      party = mapAppwritePartyDoc(updated as Record<string, unknown>);
      systemNote = `is ready to play (${gate.readyCount}/${gate.total})`;
    }
  } else if (!currentParty.started && input.action === "unready") {
    if (input.clientId) {
      try {
        await db.updateDocument({
          databaseId,
          collectionId: APPWRITE_COLLECTIONS.participants,
          documentId: makeAppwriteDocId("pp", code, input.clientId),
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

    const updated = await db.updateDocument({
      databaseId,
      collectionId: APPWRITE_COLLECTIONS.parties,
      documentId: code,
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
    party = mapAppwritePartyDoc(updated as Record<string, unknown>);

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
    systemMessage = await createMessageDoc(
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
  const db = getAppwriteDatabases();
  const databaseId = getAppwriteDatabaseId();
  const code = normalizeRoomCode(input.code);

  let partyDoc: Record<string, unknown>;
  try {
    partyDoc = (await db.getDocument({
      databaseId,
      collectionId: APPWRITE_COLLECTIONS.parties,
      documentId: code,
    })) as Record<string, unknown>;
  } catch (err) {
    if (isNotFound(err)) return { notFound: true };
    throw err;
  }

  const isHost = String(partyDoc.host_client_id ?? "") === input.clientId;
  const docId = makeAppwriteDocId("pp", code, input.clientId);

  let existingReady = false;
  try {
    const existing = (await db.getDocument({
      databaseId,
      collectionId: APPWRITE_COLLECTIONS.participants,
      documentId: docId,
    })) as Record<string, unknown>;
    existingReady = Boolean(existing.ready_to_play);
  } catch (err) {
    if (!isNotFound(err)) throw err;
  }

  await db.upsertDocument({
    databaseId,
    collectionId: APPWRITE_COLLECTIONS.participants,
    documentId: docId,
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
  const db = getAppwriteDatabases();
  const databaseId = getAppwriteDatabaseId();
  const code = normalizeRoomCode(input.code);

  try {
    await db.deleteDocument({
      databaseId,
      collectionId: APPWRITE_COLLECTIONS.participants,
      documentId: makeAppwriteDocId("pp", code, input.clientId),
    });
  } catch (err) {
    if (!isNotFound(err)) throw err;
  }

  const participants = await listActiveParticipants(code);

  try {
    const partyDoc = (await db.getDocument({
      databaseId,
      collectionId: APPWRITE_COLLECTIONS.parties,
      documentId: code,
    })) as Record<string, unknown>;
    const current = mapAppwritePartyDoc(partyDoc);
    const gate = evaluateReadyGate(participants);
    if (!current.started && gate.allReady) {
      const serverNowMs = Date.now();
      await db.updateDocument({
        databaseId,
        collectionId: APPWRITE_COLLECTIONS.parties,
        documentId: code,
        data: {
          started: true,
          is_playing: true,
          state_updated_at: serverNowMs,
          revision: current.revision + 1,
          actor_client_id: "",
        },
      });
      await createMessageDoc(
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
  return createMessageDoc(
    normalizeRoomCode(input.code),
    input.clientId,
    input.displayName,
    input.body,
    "chat"
  );
}
