import crypto from "node:crypto";
import { Client, Pool } from "pg";
import type {
  FavoriteItem,
  MediaType,
  PartyMessage,
  PartyParticipant,
  PartyRealtimeEvent,
  PartyState,
  WatchProgressItem,
} from "./types";

const ROOM_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const NOTIFY_CHANNEL = "contigo_party";

declare global {
  var __contigoPool: Pool | undefined;
  var __contigoListener: Client | undefined;
  var __contigoListenerPromise: Promise<void> | undefined;
  var __contigoSubscribers:
    | Map<string, Set<(event: PartyRealtimeEvent) => void>>
    | undefined;
}

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim());
}

function buildSslConfig(connectionString: string) {
  if (connectionString.includes("sslmode=disable")) return false;
  if (
    connectionString.includes("sslmode=require") ||
    connectionString.includes("sslmode=verify-full") ||
    connectionString.includes("sslmode=verify-ca")
  ) {
    return { rejectUnauthorized: false };
  }
  try {
    const { hostname } = new URL(connectionString);
    // Localhost, loopback, Docker service names (no dots), and Docker host aliases run without SSL.
    const isLocalOrDocker =
      !hostname.includes(".") ||
      hostname === "localhost" ||
      hostname === "127.0.0.1" ||
      hostname === "::1" ||
      hostname === "host.docker.internal";
    if (isLocalOrDocker) return false;
  } catch {
    return false;
  }
  return { rejectUnauthorized: false };
}

export function getPool(): Pool {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) {
    throw new Error(
      "DATABASE_URL is not configured. Start local Postgres (`npm run db:up`) or add your Supabase connection string."
    );
  }
  if (!globalThis.__contigoPool) {
    globalThis.__contigoPool = new Pool({
      connectionString,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
      ssl: buildSslConfig(connectionString),
    });
  }
  return globalThis.__contigoPool;
}

export function generateRoomCode(length = 6): string {
  const bytes = crypto.randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i++) {
    out += ROOM_ALPHABET[bytes[i] % ROOM_ALPHABET.length];
  }
  return out;
}

export function normalizeRoomCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
}

// shortcut: single LISTEN client per Node process for local Postgres SSE;
// Vercel production uses Supabase Realtime Broadcast when NEXT_PUBLIC_SUPABASE_URL is set.
async function ensureListener(): Promise<void> {
  if (globalThis.__contigoListener) return;
  if (globalThis.__contigoListenerPromise) {
    return globalThis.__contigoListenerPromise;
  }

  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) return;

  globalThis.__contigoListenerPromise = (async () => {
    const client = new Client({
      connectionString,
      ssl: buildSslConfig(connectionString),
    });
    client.on("error", () => {
      globalThis.__contigoListener = undefined;
      globalThis.__contigoListenerPromise = undefined;
    });
    client.on("end", () => {
      globalThis.__contigoListener = undefined;
      globalThis.__contigoListenerPromise = undefined;
    });
    client.on("notification", (msg) => {
      if (msg.channel !== NOTIFY_CHANNEL || !msg.payload) return;
      try {
        const parsed = JSON.parse(msg.payload) as {
          code: string;
          event: PartyRealtimeEvent;
        };
        const listeners = globalThis.__contigoSubscribers?.get(parsed.code);
        if (!listeners) return;
        for (const fn of listeners) {
          fn(parsed.event);
        }
      } catch {
        // Ignore malformed notify payloads.
      }
    });
    await client.connect();
    await client.query(`LISTEN ${NOTIFY_CHANNEL}`);
    globalThis.__contigoListener = client;
  })();

  try {
    await globalThis.__contigoListenerPromise;
  } catch {
    globalThis.__contigoListenerPromise = undefined;
  }
}

export async function subscribeLocalPartyEvents(
  code: string,
  handler: (event: PartyRealtimeEvent) => void
): Promise<() => void> {
  await ensureListener();
  if (!globalThis.__contigoSubscribers) {
    globalThis.__contigoSubscribers = new Map();
  }
  const normalized = normalizeRoomCode(code);
  let set = globalThis.__contigoSubscribers.get(normalized);
  if (!set) {
    set = new Set();
    globalThis.__contigoSubscribers.set(normalized, set);
  }
  set.add(handler);
  return () => {
    set?.delete(handler);
    if (set && set.size === 0) {
      globalThis.__contigoSubscribers?.delete(normalized);
    }
  };
}

export async function notifyPartyEvent(
  code: string,
  event: PartyRealtimeEvent
): Promise<void> {
  const pool = getPool();
  const payload = JSON.stringify({ code: normalizeRoomCode(code), event });
  // Postgres NOTIFY payload limit is 8000 bytes.
  if (Buffer.byteLength(payload, "utf8") < 7800) {
    await pool.query("SELECT pg_notify($1, $2)", [NOTIFY_CHANNEL, payload]);
  }
}

export function mapPartyRow(row: Record<string, unknown>): PartyState {
  return {
    code: String(row.code),
    mediaType: row.media_type === "tv" ? "tv" : "movie",
    tmdbId: Number(row.tmdb_id),
    title: String(row.title),
    posterPath: row.poster_path ? String(row.poster_path) : null,
    backdropPath: row.backdrop_path ? String(row.backdrop_path) : null,
    season: Number(row.season ?? 1),
    episode: Number(row.episode ?? 1),
    started: Boolean(row.started),
    isPlaying: Boolean(row.is_playing),
    positionSec: Number(row.position_sec ?? 0),
    durationSec: Number(row.duration_sec ?? 0),
    stateUpdatedAt: Number(row.state_updated_at),
    revision: Number(row.revision),
    updatedBy: String(row.updated_by),
    hostClientId: String(row.host_client_id),
    hostName: String(row.host_name),
    createdAt: new Date(String(row.created_at)).toISOString(),
  };
}

export function mapParticipantRow(
  row: Record<string, unknown>
): PartyParticipant {
  const isHost = Boolean(row.is_host);
  return {
    clientId: String(row.client_id),
    displayName: String(row.display_name),
    isHost,
    isAdmin: isHost || Boolean(row.is_admin),
    controlRequested: Boolean(row.control_requested),
    readyToPlay: Boolean(row.ready_to_play),
    lastSeenAt: new Date(String(row.last_seen_at)).toISOString(),
  };
}

export function mapMessageRow(row: Record<string, unknown>): PartyMessage {
  return {
    id: Number(row.id),
    partyCode: String(row.party_code),
    clientId: String(row.client_id),
    displayName: String(row.display_name),
    body: String(row.body),
    kind: row.kind === "system" ? "system" : "chat",
    createdAt: new Date(String(row.created_at)).toISOString(),
  };
}

export function mapProgressRow(
  row: Record<string, unknown>
): WatchProgressItem {
  return {
    mediaType: (row.media_type === "tv" ? "tv" : "movie") as MediaType,
    tmdbId: Number(row.tmdb_id),
    title: String(row.title),
    backdropPath: row.backdrop_path ? String(row.backdrop_path) : null,
    posterPath: row.poster_path ? String(row.poster_path) : null,
    season: Number(row.season ?? 1),
    episode: Number(row.episode ?? 1),
    positionSec: Number(row.position_sec ?? 0),
    durationSec: Number(row.duration_sec ?? 0),
    updatedAt: new Date(String(row.updated_at)).toISOString(),
  };
}

export function mapFavoriteRow(row: Record<string, unknown>): FavoriteItem {
  return {
    mediaType: (row.media_type === "tv" ? "tv" : "movie") as MediaType,
    tmdbId: Number(row.tmdb_id),
    title: String(row.title),
    posterPath: row.poster_path ? String(row.poster_path) : null,
    backdropPath: row.backdrop_path ? String(row.backdrop_path) : null,
    voteAverage:
      row.vote_average != null ? Number(row.vote_average) : null,
    releaseYear: row.release_year ? String(row.release_year) : null,
    createdAt: new Date(String(row.created_at)).toISOString(),
  };
}

export async function getActiveParticipants(
  code: string
): Promise<PartyParticipant[]> {
  const pool = getPool();
  const res = await pool.query(
    `SELECT client_id, display_name, is_host, is_admin, control_requested, ready_to_play, last_seen_at
     FROM public.party_participants
     WHERE party_code = $1
       AND last_seen_at > now() - interval '240 seconds'
     ORDER BY is_host DESC, is_admin DESC, last_seen_at DESC`,
    [normalizeRoomCode(code)]
  );
  return res.rows.map(mapParticipantRow);
}
