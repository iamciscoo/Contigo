import type { FavoriteItem, MediaItem, MediaType, WatchProgressItem } from "./types";

const PROGRESS_KEY = "contigo.progress.v1";
const FAVORITES_KEY = "contigo.favorites.v1";
const MAX_PROGRESS_ITEMS = 12;
const MAX_FAVORITE_ITEMS = 100;

export function upsertLocalProgressList(
  existing: WatchProgressItem[],
  entry: Omit<WatchProgressItem, "updatedAt"> & { updatedAt?: string }
): WatchProgressItem[] {
  const prev = existing.find(
    (p) => p.mediaType === entry.mediaType && p.tmdbId === entry.tmdbId
  );
  const next: WatchProgressItem = {
    mediaType: entry.mediaType,
    tmdbId: entry.tmdbId,
    title: entry.title,
    backdropPath: entry.backdropPath ?? prev?.backdropPath ?? null,
    posterPath: entry.posterPath ?? prev?.posterPath ?? null,
    season: entry.season,
    episode: entry.episode,
    positionSec: Math.max(0, entry.positionSec),
    durationSec:
      entry.durationSec > 0 ? entry.durationSec : (prev?.durationSec ?? 0),
    updatedAt: entry.updatedAt ?? new Date().toISOString(),
  };
  const rest = existing.filter(
    (p) => !(p.mediaType === entry.mediaType && p.tmdbId === entry.tmdbId)
  );
  return [next, ...rest].slice(0, MAX_PROGRESS_ITEMS);
}

export function removeLocalProgressList(
  existing: WatchProgressItem[],
  mediaType: MediaType,
  tmdbId: number
): WatchProgressItem[] {
  return existing.filter(
    (p) => !(p.mediaType === mediaType && p.tmdbId === tmdbId)
  );
}

export function buildContinueWatchHref(
  item: Pick<
    WatchProgressItem,
    "mediaType" | "tmdbId" | "season" | "episode" | "positionSec"
  >
): string {
  const params = new URLSearchParams();
  if (item.mediaType === "tv") {
    params.set("s", String(Math.max(1, Math.trunc(item.season || 1))));
    params.set("e", String(Math.max(1, Math.trunc(item.episode || 1))));
  }
  const startSec = Math.max(0, Math.floor(item.positionSec || 0));
  if (startSec > 0) params.set("t", String(startSec));
  const qs = params.toString();
  return `/watch/${item.mediaType}/${item.tmdbId}${qs ? `?${qs}` : ""}`;
}

export function toggleLocalFavoriteList(
  existing: FavoriteItem[],
  item: {
    mediaType: MediaType;
    tmdbId: number;
    title: string;
    posterPath: string | null;
    backdropPath: string | null;
    voteAverage: number | null;
    releaseYear: string | null;
  }
): { items: FavoriteItem[]; favorited: boolean } {
  const exists = existing.some(
    (f) => f.mediaType === item.mediaType && f.tmdbId === item.tmdbId
  );
  if (exists) {
    return {
      items: existing.filter(
        (f) => !(f.mediaType === item.mediaType && f.tmdbId === item.tmdbId)
      ),
      favorited: false,
    };
  }
  const added: FavoriteItem = {
    ...item,
    createdAt: new Date().toISOString(),
  };
  return {
    items: [added, ...existing].slice(0, MAX_FAVORITE_ITEMS),
    favorited: true,
  };
}

export function readLocalProgress(): WatchProgressItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(PROGRESS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as WatchProgressItem[]) : [];
  } catch {
    return [];
  }
}

export function writeLocalProgress(items: WatchProgressItem[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      PROGRESS_KEY,
      JSON.stringify(items.slice(0, MAX_PROGRESS_ITEMS))
    );
  } catch {
    // Ignore storage quota errors.
  }
}

export function saveLocalProgressItem(
  entry: Omit<WatchProgressItem, "updatedAt">
): WatchProgressItem[] {
  const updated = upsertLocalProgressList(readLocalProgress(), entry);
  writeLocalProgress(updated);
  return updated;
}

export function removeLocalProgressItem(
  mediaType: MediaType,
  tmdbId: number
): WatchProgressItem[] {
  const updated = removeLocalProgressList(
    readLocalProgress(),
    mediaType,
    tmdbId
  );
  writeLocalProgress(updated);
  return updated;
}

export function readLocalFavorites(): FavoriteItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(FAVORITES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as FavoriteItem[]) : [];
  } catch {
    return [];
  }
}

export function writeLocalFavorites(items: FavoriteItem[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      FAVORITES_KEY,
      JSON.stringify(items.slice(0, MAX_FAVORITE_ITEMS))
    );
  } catch {
    // Ignore storage quota errors.
  }
}

export function toggleLocalFavoriteItem(item: MediaItem): {
  items: FavoriteItem[];
  favorited: boolean;
} {
  const result = toggleLocalFavoriteList(readLocalFavorites(), {
    mediaType: item.mediaType,
    tmdbId: item.id,
    title: item.title,
    posterPath: item.posterPath,
    backdropPath: item.backdropPath,
    voteAverage: item.voteAverage,
    releaseYear: item.releaseYear,
  });
  writeLocalFavorites(result.items);
  return result;
}
