import type {
  FavoriteItem,
  MediaType,
  PartyMessage,
  PartyParticipant,
  PartyState,
  WatchProgressItem,
} from "./types";

export const APPWRITE_COLLECTIONS = {
  parties: "parties",
  participants: "party_participants",
  messages: "party_messages",
  progress: "watch_progress",
  favorites: "favorites",
} as const;

export function getAppwriteEndpoint(): string {
  return (process.env.NEXT_PUBLIC_APPWRITE_ENDPOINT ?? "").trim();
}

export function getAppwriteProjectId(): string {
  return (process.env.NEXT_PUBLIC_APPWRITE_PROJECT_ID ?? "").trim();
}

export function getAppwriteDatabaseId(): string {
  return (
    process.env.NEXT_PUBLIC_APPWRITE_DATABASE_ID ?? "contigo"
  ).trim() || "contigo";
}

export function isAppwriteRealtimeConfigured(): boolean {
  return Boolean(getAppwriteEndpoint() && getAppwriteProjectId());
}

export function isAppwriteServerConfigured(): boolean {
  return Boolean(
    isAppwriteRealtimeConfigured() && process.env.APPWRITE_API_KEY?.trim()
  );
}

export function mapAppwritePartyDoc(
  doc: Record<string, unknown>
): PartyState {
  const createdRaw = doc.created_at ?? doc.$createdAt ?? new Date().toISOString();
  return {
    code: String(doc.code ?? doc.$id ?? ""),
    mediaType: doc.media_type === "tv" ? "tv" : "movie",
    tmdbId: Number(doc.tmdb_id),
    title: String(doc.title ?? ""),
    posterPath: doc.poster_path ? String(doc.poster_path) : null,
    backdropPath: doc.backdrop_path ? String(doc.backdrop_path) : null,
    season: Number(doc.season ?? 1),
    episode: Number(doc.episode ?? 1),
    started: Boolean(doc.started),
    isPlaying: Boolean(doc.is_playing),
    positionSec: Number(doc.position_sec ?? 0),
    durationSec: Number(doc.duration_sec ?? 0),
    stateUpdatedAt: Number(doc.state_updated_at ?? Date.now()),
    revision: Number(doc.revision ?? 1),
    updatedBy: String(doc.updated_by ?? ""),
    hostClientId: String(doc.host_client_id ?? ""),
    hostName: String(doc.host_name ?? "Host"),
    createdAt: new Date(String(createdRaw)).toISOString(),
  };
}

export function mapAppwriteParticipantDoc(
  doc: Record<string, unknown>
): PartyParticipant {
  const ms = Number(doc.last_seen_ms ?? Date.now());
  const isHost = Boolean(doc.is_host);
  return {
    clientId: String(doc.client_id ?? ""),
    displayName: String(doc.display_name ?? "Viewer"),
    isHost,
    isAdmin: isHost || Boolean(doc.is_admin),
    controlRequested: Boolean(doc.control_requested),
    readyToPlay: Boolean(doc.ready_to_play),
    lastSeenAt: new Date(Number.isFinite(ms) ? ms : Date.now()).toISOString(),
  };
}

export function mapAppwriteMessageDoc(
  doc: Record<string, unknown>
): PartyMessage {
  const createdRaw = doc.created_at ?? doc.$createdAt ?? new Date().toISOString();
  const seq = Number(doc.seq_id);
  return {
    id: Number.isFinite(seq) ? seq : Date.parse(String(createdRaw)) || Date.now(),
    partyCode: String(doc.party_code ?? ""),
    clientId: String(doc.client_id ?? ""),
    displayName: String(doc.display_name ?? "Viewer"),
    body: String(doc.body ?? ""),
    kind: doc.kind === "system" ? "system" : "chat",
    createdAt: new Date(String(createdRaw)).toISOString(),
  };
}

export function mapAppwriteProgressDoc(
  doc: Record<string, unknown>
): WatchProgressItem {
  const ms = Number(doc.updated_at_ms ?? Date.now());
  return {
    mediaType: (doc.media_type === "tv" ? "tv" : "movie") as MediaType,
    tmdbId: Number(doc.tmdb_id),
    title: String(doc.title ?? ""),
    backdropPath: doc.backdrop_path ? String(doc.backdrop_path) : null,
    posterPath: doc.poster_path ? String(doc.poster_path) : null,
    season: Number(doc.season ?? 1),
    episode: Number(doc.episode ?? 1),
    positionSec: Number(doc.position_sec ?? 0),
    durationSec: Number(doc.duration_sec ?? 0),
    updatedAt: new Date(Number.isFinite(ms) ? ms : Date.now()).toISOString(),
  };
}

export function mapAppwriteFavoriteDoc(
  doc: Record<string, unknown>
): FavoriteItem {
  const ms = Number(doc.created_at_ms ?? Date.now());
  return {
    mediaType: (doc.media_type === "tv" ? "tv" : "movie") as MediaType,
    tmdbId: Number(doc.tmdb_id),
    title: String(doc.title ?? ""),
    posterPath: doc.poster_path ? String(doc.poster_path) : null,
    backdropPath: doc.backdrop_path ? String(doc.backdrop_path) : null,
    voteAverage:
      doc.vote_average != null ? Number(doc.vote_average) : null,
    releaseYear: doc.release_year ? String(doc.release_year) : null,
    createdAt: new Date(Number.isFinite(ms) ? ms : Date.now()).toISOString(),
  };
}
