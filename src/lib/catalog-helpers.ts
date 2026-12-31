import type { MediaItem } from "./types";

const DEFAULT_VIEWER_PATTERN = /^viewer\s+\d+$/i;

export function isDefaultDisplayName(name: string | null | undefined): boolean {
  const trimmed = (name ?? "").trim();
  if (!trimmed) return true;
  if (trimmed.toLowerCase() === "guest" || trimmed.toLowerCase() === "viewer") {
    return true;
  }
  return DEFAULT_VIEWER_PATTERN.test(trimmed);
}

export function hasCustomDisplayName(profile: {
  displayName?: string | null;
  nameCustomized?: boolean;
}): boolean {
  const trimmed = (profile.displayName ?? "").trim();
  if (!trimmed) return false;
  if (profile.nameCustomized) {
    return !isDefaultDisplayName(trimmed);
  }
  return !isDefaultDisplayName(trimmed);
}

export function mergeUniqueMediaItems(
  existing: MediaItem[],
  incoming: MediaItem[]
): MediaItem[] {
  if (incoming.length === 0) return existing;
  const seen = new Set(existing.map((i) => `${i.mediaType}:${i.id}`));
  const added: MediaItem[] = [];
  for (const item of incoming) {
    const key = `${item.mediaType}:${item.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    added.push(item);
  }
  return added.length > 0 ? [...existing, ...added] : existing;
}
