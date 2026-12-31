import type {
  BeamCubeAvailability,
  BeamCubeCommand,
  BeamCubeEvent,
  BeamCubeEventName,
  MediaType,
} from "./types";

export const BEAMCUBE_ORIGIN = "https://embed.beamcube.top";

const VALID_EVENTS = new Set<BeamCubeEventName>([
  "ready",
  "play",
  "pause",
  "seeked",
  "ended",
  "time",
  "episode",
  "error",
]);

export interface BeamCubeEmbedOptions {
  mediaType: MediaType;
  tmdbId: number;
  season?: number;
  episode?: number;
  startSec?: number;
  autoplay?: boolean;
  sub?: string;
  color?: string;
  next?: boolean;
  episodes?: boolean;
}

export function buildBeamCubeEmbedUrl(opts: BeamCubeEmbedOptions): string {
  const id = Math.trunc(opts.tmdbId);
  if (!Number.isFinite(id) || id <= 0) {
    throw new Error("Invalid TMDB ID for BeamCube embed.");
  }

  const basePath =
    opts.mediaType === "tv"
      ? `/embed/tv/${id}/${Math.max(1, Math.trunc(opts.season ?? 1))}/${Math.max(1, Math.trunc(opts.episode ?? 1))}`
      : `/embed/movie/${id}`;

  const params = new URLSearchParams();
  if (opts.autoplay) params.set("autoplay", "1");
  if (opts.startSec && Number.isFinite(opts.startSec) && opts.startSec >= 1) {
    params.set("start", String(Math.floor(opts.startSec)));
  }
  if (opts.sub) params.set("sub", opts.sub);

  const hex = (opts.color ?? "ff5c93").replace(/^#/, "").toLowerCase();
  if (/^([0-9a-f]{3}|[0-9a-f]{6})$/i.test(hex)) {
    params.set("color", hex);
  }
  if (opts.next === false) params.set("next", "0");
  if (opts.episodes === false) params.set("episodes", "0");

  const qs = params.toString();
  return `${BEAMCUBE_ORIGIN}${basePath}${qs ? `?${qs}` : ""}`;
}

export function buildBeamCubeJsonUrl(
  mediaType: MediaType,
  tmdbId: number,
  season = 1,
  episode = 1
): string {
  const id = Math.trunc(tmdbId);
  if (!Number.isFinite(id) || id <= 0) {
    throw new Error("Invalid TMDB ID.");
  }
  return mediaType === "tv"
    ? `${BEAMCUBE_ORIGIN}/embed/tv/${id}/${Math.max(1, Math.trunc(season))}/${Math.max(1, Math.trunc(episode))}.json`
    : `${BEAMCUBE_ORIGIN}/embed/movie/${id}.json`;
}

const BEAMCUBE_CACHE_TTL_MS = 180_000;
const beamCubeAvailabilityCache = new Map<
  string,
  { expiresAt: number; value: BeamCubeAvailability }
>();

export async function checkBeamCubeAvailability(
  mediaType: MediaType,
  tmdbId: number,
  season = 1,
  episode = 1
): Promise<BeamCubeAvailability> {
  const url = buildBeamCubeJsonUrl(mediaType, tmdbId, season, episode);
  const now = Date.now();
  const cached = beamCubeAvailabilityCache.get(url);
  if (cached && cached.expiresAt > now) {
    return cached.value;
  }

  try {
    const res = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(4500),
    });
    const data = (await res.json()) as BeamCubeAvailability;
    const value: BeamCubeAvailability = {
      ...data,
      available: Boolean(res.ok && data.available),
    };
    if (beamCubeAvailabilityCache.size >= 200) {
      const oldest = beamCubeAvailabilityCache.keys().next().value;
      if (oldest) beamCubeAvailabilityCache.delete(oldest);
    }
    beamCubeAvailabilityCache.set(url, {
      expiresAt: Date.now() + BEAMCUBE_CACHE_TTL_MS,
      value,
    });
    return value;
  } catch {
    return {
      available: false,
      error: "Could not reach BeamCube server.",
    };
  }
}

export function parseBeamCubeMessage(
  origin: string,
  data: unknown
): BeamCubeEvent | null {
  if (origin !== BEAMCUBE_ORIGIN) return null;
  if (!data || typeof data !== "object") return null;

  const candidate = data as Record<string, unknown>;
  if (candidate.player !== "beamcube") return null;
  if (
    typeof candidate.event !== "string" ||
    !VALID_EVENTS.has(candidate.event as BeamCubeEventName)
  ) {
    return null;
  }

  return {
    player: "beamcube",
    event: candidate.event as BeamCubeEventName,
    type:
      candidate.type === "movie" ||
      candidate.type === "tv" ||
      candidate.type === "anime"
        ? candidate.type
        : undefined,
    tmdb: typeof candidate.tmdb === "number" ? candidate.tmdb : undefined,
    imdb: typeof candidate.imdb === "string" ? candidate.imdb : undefined,
    season: typeof candidate.season === "number" ? candidate.season : undefined,
    episode:
      typeof candidate.episode === "number" ? candidate.episode : undefined,
    time:
      typeof candidate.time === "number" && Number.isFinite(candidate.time)
        ? candidate.time
        : undefined,
    duration:
      typeof candidate.duration === "number" &&
      Number.isFinite(candidate.duration)
        ? candidate.duration
        : undefined,
    message:
      typeof candidate.message === "string" ? candidate.message : undefined,
  };
}

export function sendBeamCubeCommand(
  iframe: HTMLIFrameElement | null,
  command: BeamCubeCommand
): boolean {
  if (!iframe?.contentWindow) return false;
  iframe.contentWindow.postMessage(
    { player: "beamcube", ...command },
    BEAMCUBE_ORIGIN
  );
  return true;
}
