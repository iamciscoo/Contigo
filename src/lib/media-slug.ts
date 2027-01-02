import type { MediaType } from "./types.ts";

export function slugifyTitle(title?: string | null): string {
  if (!title) return "";
  return title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 52)
    .replace(/-+$/g, "");
}

export function buildMediaSlug(id: number, title?: string | null): string {
  const safeId = Math.trunc(id);
  const slug = slugifyTitle(title);
  return slug ? `${safeId}-${slug}` : String(safeId);
}

export function parseMediaIdParam(raw: string): number | null {
  const match = /^(\d+)(?:-[a-z0-9-]+)?$/i.exec(raw.trim());
  if (!match) return null;
  const parsed = Number.parseInt(match[1], 10);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export function buildTitleHref(
  mediaType: MediaType,
  id: number,
  title?: string | null
): string {
  return `/title/${mediaType}/${buildMediaSlug(id, title)}`;
}

export function buildWatchHref(
  mediaType: MediaType,
  id: number,
  title?: string | null,
  opts?: { season?: number; episode?: number; startSec?: number }
): string {
  const params = new URLSearchParams();
  if (mediaType === "tv") {
    params.set("s", String(Math.max(1, Math.trunc(opts?.season || 1))));
    params.set("e", String(Math.max(1, Math.trunc(opts?.episode || 1))));
  }
  const startSec = Math.max(0, Math.floor(opts?.startSec || 0));
  if (startSec > 0) params.set("t", String(startSec));
  const qs = params.toString();
  return `/watch/${mediaType}/${buildMediaSlug(id, title)}${qs ? `?${qs}` : ""}`;
}

export function buildPersonHref(id: number, name?: string | null): string {
  return `/person/${buildMediaSlug(id, name)}`;
}

export function extractMediaFromUrlPath(
  urlPath: string
): { kind: "watch" | "title"; mediaType: MediaType; tmdbId: number } | null {
  const cleanPath = urlPath.split("?")[0] ?? "";
  const match = /^\/(watch|title)\/(movie|tv)\/(\d+)(?:-[a-z0-9-]+)?\/?$/i.exec(
    cleanPath
  );
  if (!match) return null;
  const tmdbId = Number.parseInt(match[3], 10);
  if (!Number.isSafeInteger(tmdbId) || tmdbId <= 0) return null;
  return {
    kind: match[1].toLowerCase() === "watch" ? "watch" : "title",
    mediaType: match[2].toLowerCase() === "tv" ? "tv" : "movie",
    tmdbId,
  };
}
