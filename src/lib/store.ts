import { isAppwriteServerConfigured } from "./appwrite-config";
import {
  appwriteCheckHealth,
  appwriteCreateParty,
  appwriteCreatePartyMessage,
  appwriteDeleteWatchProgress,
  appwriteGetFavorites,
  appwriteGetPartySnapshot,
  appwriteGetWatchProgress,
  appwriteHeartbeatPresence,
  appwriteRemovePresence,
  appwriteToggleFavorite,
  appwriteUpdateParticipantPermission,
  appwriteUpdatePartyState,
  appwriteUpsertWatchProgress,
} from "./appwrite-server";
import { isDatabaseConfigured } from "./db";
import {
  pgCheckHealth,
  pgCreateParty,
  pgCreatePartyMessage,
  pgDeleteWatchProgress,
  pgGetFavorites,
  pgGetPartySnapshot,
  pgGetWatchProgress,
  pgHeartbeatPresence,
  pgRemovePresence,
  pgToggleFavorite,
  pgUpdateParticipantPermission,
  pgUpdatePartyState,
  pgUpsertWatchProgress,
} from "./postgres-store";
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

export type StorageBackend = "appwrite" | "postgres" | "none";

export function getStorageBackend(): StorageBackend {
  if (isAppwriteServerConfigured()) return "appwrite";
  if (isDatabaseConfigured()) return "postgres";
  return "none";
}

export function isStorageConfigured(): boolean {
  return getStorageBackend() !== "none";
}

export async function checkStorageHealth(): Promise<{
  backend: StorageBackend;
  configured: boolean;
  reachable: boolean;
}> {
  const backend = getStorageBackend();
  if (backend === "appwrite") {
    return {
      backend,
      configured: true,
      reachable: await appwriteCheckHealth(),
    };
  }
  if (backend === "postgres") {
    return {
      backend,
      configured: true,
      reachable: await pgCheckHealth(),
    };
  }
  return { backend: "none", configured: false, reachable: false };
}

export function createParty(input: {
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
  return getStorageBackend() === "appwrite"
    ? appwriteCreateParty(input)
    : pgCreateParty(input);
}

export function getPartySnapshot(
  code: string
): Promise<PartySnapshotResponse | null> {
  return getStorageBackend() === "appwrite"
    ? appwriteGetPartySnapshot(code)
    : pgGetPartySnapshot(code);
}

export function updatePartyState(input: {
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
  return getStorageBackend() === "appwrite"
    ? appwriteUpdatePartyState(input)
    : pgUpdatePartyState(input);
}

export function updateParticipantPermission(input: {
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
  return getStorageBackend() === "appwrite"
    ? appwriteUpdateParticipantPermission(input)
    : pgUpdateParticipantPermission(input);
}

export function heartbeatPresence(input: {
  code: string;
  clientId: string;
  displayName: string;
  announce: boolean;
}): Promise<{ notFound?: boolean; participants?: PartyParticipant[] }> {
  return getStorageBackend() === "appwrite"
    ? appwriteHeartbeatPresence(input)
    : pgHeartbeatPresence(input);
}

export function removePresence(input: {
  code: string;
  clientId: string;
}): Promise<{ participants: PartyParticipant[] }> {
  return getStorageBackend() === "appwrite"
    ? appwriteRemovePresence(input)
    : pgRemovePresence(input);
}

export function createPartyMessage(input: {
  code: string;
  clientId: string;
  displayName: string;
  body: string;
}): Promise<PartyMessage> {
  return getStorageBackend() === "appwrite"
    ? appwriteCreatePartyMessage(input)
    : pgCreatePartyMessage(input);
}

export function getWatchProgress(
  clientId: string
): Promise<WatchProgressItem[]> {
  return getStorageBackend() === "appwrite"
    ? appwriteGetWatchProgress(clientId)
    : pgGetWatchProgress(clientId);
}

export function upsertWatchProgress(input: {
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
  return getStorageBackend() === "appwrite"
    ? appwriteUpsertWatchProgress(input)
    : pgUpsertWatchProgress(input);
}

export function deleteWatchProgress(input: {
  clientId: string;
  mediaType: MediaType;
  tmdbId: number;
}): Promise<void> {
  return getStorageBackend() === "appwrite"
    ? appwriteDeleteWatchProgress(input)
    : pgDeleteWatchProgress(input);
}

export function getFavorites(clientId: string): Promise<FavoriteItem[]> {
  return getStorageBackend() === "appwrite"
    ? appwriteGetFavorites(clientId)
    : pgGetFavorites(clientId);
}

export function toggleFavorite(input: {
  clientId: string;
  mediaType: MediaType;
  tmdbId: number;
  title: string;
  posterPath: string | null;
  backdropPath: string | null;
  voteAverage: number | null;
  releaseYear: string | null;
}): Promise<{ favorited: boolean }> {
  return getStorageBackend() === "appwrite"
    ? appwriteToggleFavorite(input)
    : pgToggleFavorite(input);
}
