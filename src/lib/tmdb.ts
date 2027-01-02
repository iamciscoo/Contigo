import type {
  CastMember,
  EpisodeItem,
  HomeCatalog,
  MediaDetails,
  MediaItem,
  MediaType,
  PersonCreditItem,
  PersonDetails,
  PersonSearchResult,
  ProviderItem,
  SeasonSummary,
} from "./types";
import { dedupeAndSortPersonCredits } from "./person-helpers";

const TMDB_BASE = "https://api.themoviedb.org/3";
const TMDB_IMG_BASE = "https://image.tmdb.org/t/p";
const MAX_TMDB_CACHE_ENTRIES = 800;

const tmdbMemoryCache = new Map<string, { expiresAt: number; data: unknown }>();
const tmdbInFlight = new Map<string, Promise<unknown>>();

export const FEATURED_CATEGORIES: Array<{ id: number; name: string }> = [
  { id: 28, name: "Action" },
  { id: 35, name: "Comedy" },
  { id: 14, name: "Fantasy" },
  { id: 53, name: "Thriller" },
  { id: 10749, name: "Romance" },
  { id: 27, name: "Horror" },
  { id: 16, name: "Animation" },
  { id: 18, name: "Drama" },
  { id: 878, name: "Sci-Fi" },
];

import { genreNamesFromIds } from "./tmdb-shared";
export { genreNamesFromIds };

export function isTmdbConfigured(): boolean {
  return Boolean(
    process.env.TMDB_READ_ACCESS_TOKEN?.trim() ||
      process.env.TMDB_API_KEY?.trim()
  );
}

export function tmdbImage(
  path: string | null | undefined,
  size: "w342" | "w500" | "w780" | "w1280" | "original" = "w780"
): string | null {
  if (!path) return null;
  return `${TMDB_IMG_BASE}/${size}${path}`;
}

async function tmdbFetch<T>(
  endpoint: string,
  params: Record<string, string | number> = {},
  revalidateSec = 300
): Promise<T> {
  const token = process.env.TMDB_READ_ACCESS_TOKEN?.trim();
  const apiKey = process.env.TMDB_API_KEY?.trim();

  if (!token && !apiKey) {
    throw new Error("TMDB API credentials are not configured.");
  }

  const url = new URL(`${TMDB_BASE}${endpoint}`);
  url.searchParams.set("language", "en-US");
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, String(v));
  }
  const cacheKey = url.toString();
  const now = Date.now();
  const cached = tmdbMemoryCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return cached.data as T;
  }

  const pending = tmdbInFlight.get(cacheKey);
  if (pending) {
    return (await pending) as T;
  }

  if (!token && apiKey) {
    url.searchParams.set("api_key", apiKey);
  }

  const headers: Record<string, string> = { Accept: "application/json" };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const requestPromise = (async () => {
    try {
      const res = await fetch(url.toString(), {
        headers,
        signal: AbortSignal.timeout(7000),
        next: { revalidate: revalidateSec },
      });

      if (!res.ok) {
        throw new Error(`TMDB request failed (${res.status}) for ${endpoint}`);
      }
      const json = (await res.json()) as T;
      if (tmdbMemoryCache.size >= MAX_TMDB_CACHE_ENTRIES) {
        const oldestKey = tmdbMemoryCache.keys().next().value;
        if (oldestKey) tmdbMemoryCache.delete(oldestKey);
      }
      tmdbMemoryCache.set(cacheKey, {
        expiresAt: Date.now() + revalidateSec * 1000,
        data: json,
      });
      return json;
    } catch (err) {
      // Serve stale cached response on transient TMDB timeouts so pages stay fast.
      if (cached) return cached.data as T;
      throw err;
    }
  })().finally(() => {
    tmdbInFlight.delete(cacheKey);
  });

  tmdbInFlight.set(cacheKey, requestPromise);
  return requestPromise;
}

interface TmdbRawItem {
  id: number;
  media_type?: string;
  title?: string;
  name?: string;
  overview?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  profile_path?: string | null;
  known_for_department?: string;
  known_for?: TmdbRawItem[];
  release_date?: string;
  first_air_date?: string;
  vote_average?: number;
  popularity?: number;
  character?: string;
  job?: string;
  genre_ids?: number[];
  genres?: Array<{ id: number; name: string }>;
}

interface TmdbLogoRaw {
  file_path: string;
  iso_639_1: string | null;
  vote_average?: number;
  width?: number;
}

function pickBestLogo(logos?: TmdbLogoRaw[]): string | null {
  if (!logos || logos.length === 0) return null;
  const pngs = logos.filter((l) => !l.file_path.endsWith(".svg"));
  const pool = pngs.length > 0 ? pngs : logos;
  const english = pool.filter((l) => l.iso_639_1 === "en");
  const candidates = english.length > 0 ? english : pool;
  candidates.sort(
    (a, b) =>
      (b.vote_average ?? 0) - (a.vote_average ?? 0) ||
      (b.width ?? 0) - (a.width ?? 0)
  );
  return candidates[0]?.file_path ?? null;
}

function normalizeMediaItem(
  raw: TmdbRawItem,
  fallbackType: MediaType
): MediaItem {
  const mediaType: MediaType =
    raw.media_type === "tv" || raw.media_type === "movie"
      ? raw.media_type
      : fallbackType;
  const dateStr = raw.release_date || raw.first_air_date || "";
  return {
    id: raw.id,
    mediaType,
    title: raw.title || raw.name || "Untitled",
    overview: raw.overview || "",
    posterPath: raw.poster_path ?? null,
    backdropPath: raw.backdrop_path ?? null,
    releaseYear: dateStr ? dateStr.slice(0, 4) : "",
    voteAverage: Number((raw.vote_average ?? 0).toFixed(1)),
    genreIds: raw.genre_ids ?? raw.genres?.map((g) => g.id) ?? [],
  };
}

export const CURATED_PROVIDERS: Array<{
  ids: number[];
  label: string;
  match: string[];
}> = [
  { ids: [8], label: "Netflix", match: ["netflix"] },
  { ids: [9, 119], label: "Prime Video", match: ["amazon prime video", "prime video"] },
  { ids: [337], label: "Disney+", match: ["disney plus", "disney+"] },
  { ids: [350, 2], label: "Apple TV+", match: ["apple tv+", "apple tv plus"] },
  { ids: [15], label: "Hulu", match: ["hulu"] },
  { ids: [1899, 384], label: "HBO Max", match: ["max", "hbo max"] },
  { ids: [531, 2303], label: "Paramount+", match: ["paramount plus", "paramount+"] },
  { ids: [386, 387], label: "Peacock", match: ["peacock premium", "peacock"] },
  { ids: [283], label: "Crunchyroll", match: ["crunchyroll"] },
  { ids: [43], label: "Starz", match: ["starz"] },
  { ids: [526], label: "AMC+", match: ["amc+", "amc plus"] },
  { ids: [633, 583], label: "MGM+", match: ["mgm+", "mgm plus"] },
  { ids: [520], label: "Discovery+", match: ["discovery+", "discovery plus"] },
];

export async function getWatchProviders(): Promise<ProviderItem[]> {
  if (!isTmdbConfigured()) return [];

  interface RawProvider {
    provider_id: number;
    provider_name: string;
    logo_path: string | null;
  }

  const res = await tmdbFetch<{ results?: RawProvider[] }>(
    "/watch/providers/movie",
    { watch_region: "US" },
    86400
  ).catch(() => ({ results: [] as RawProvider[] }));

  const list = res.results ?? [];
  const resolved: ProviderItem[] = [];

  for (const spec of CURATED_PROVIDERS) {
    const found =
      list.find((p) => spec.ids.includes(p.provider_id) && p.logo_path) ??
      list.find(
        (p) =>
          p.logo_path &&
          spec.match.includes(p.provider_name.toLowerCase().trim())
      );
    if (found?.logo_path) {
      resolved.push({
        id: found.provider_id,
        name: spec.label,
        logoPath: found.logo_path,
      });
    }
  }
  return resolved;
}

let homeCatalogCache: { expiresAt: number; value: HomeCatalog } | null = null;
let homeCatalogInFlight: Promise<HomeCatalog> | null = null;

export async function getHomeCatalog(): Promise<HomeCatalog> {
  if (!isTmdbConfigured()) {
    return {
      configured: false,
      heroItems: [],
      providers: [],
      categories: FEATURED_CATEGORIES.map((c) => ({ ...c, backdropPath: null })),
      trendingMovies: [],
      trendingSeries: [],
      topRatedMovies: [],
      popularMovies: [],
    };
  }

  if (homeCatalogCache && homeCatalogCache.expiresAt > Date.now()) {
    return homeCatalogCache.value;
  }
  if (homeCatalogInFlight) {
    return homeCatalogInFlight;
  }

  homeCatalogInFlight = (async () => {
    const empty = { results: [] as TmdbRawItem[] };
    const [
      trendingMoviesRes,
      trendingTvRes,
      topRatedRes,
      popularMoviesRes,
      providers,
    ] = await Promise.all([
      tmdbFetch<{ results: TmdbRawItem[] }>("/trending/movie/week").catch(
        () => empty
      ),
      tmdbFetch<{ results: TmdbRawItem[] }>("/trending/tv/week").catch(
        () => empty
      ),
      tmdbFetch<{ results: TmdbRawItem[] }>("/movie/top_rated").catch(
        () => empty
      ),
      tmdbFetch<{ results: TmdbRawItem[] }>("/movie/popular").catch(() => empty),
      getWatchProviders(),
    ]);

    const trendingMovies = trendingMoviesRes.results
      .filter((i) => i.poster_path || i.backdrop_path)
      .map((i) => normalizeMediaItem(i, "movie"));
    const trendingSeries = trendingTvRes.results
      .filter((i) => i.poster_path || i.backdrop_path)
      .map((i) => normalizeMediaItem(i, "tv"));
    const topRatedMovies = topRatedRes.results
      .filter((i) => i.poster_path || i.backdrop_path)
      .map((i) => normalizeMediaItem(i, "movie"));
    const popularMovies = popularMoviesRes.results
      .filter((i) => i.poster_path || i.backdrop_path)
      .map((i) => normalizeMediaItem(i, "movie"));

    const heroPool = [
      ...trendingMovies.filter((m) => m.backdropPath && m.overview).slice(0, 4),
      ...trendingSeries.filter((s) => s.backdropPath && s.overview).slice(0, 2),
    ].slice(0, 5);

    const heroLogos = await Promise.all(
      heroPool.map((item) =>
        tmdbFetch<{ logos?: TmdbLogoRaw[] }>(
          `/${item.mediaType}/${item.id}/images`,
          { include_image_language: "en,null" },
          3600
        )
          .then((img) => pickBestLogo(img.logos))
          .catch(() => null)
      )
    );

    const heroItems = heroPool.map((item, idx) => ({
      ...item,
      logoPath: heroLogos[idx],
    }));

    const catalog: HomeCatalog = {
      configured: true,
      heroItems,
      providers,
      categories: FEATURED_CATEGORIES.map((c) => ({ ...c, backdropPath: null })),
      trendingMovies: trendingMovies.slice(0, 14),
      trendingSeries: trendingSeries.slice(0, 14),
      topRatedMovies: topRatedMovies.slice(0, 14),
      popularMovies: popularMovies.slice(0, 14),
    };

    if (trendingMovies.length > 0 || trendingSeries.length > 0) {
      homeCatalogCache = {
        expiresAt: Date.now() + 900_000,
        value: catalog,
      };
    }

    return catalog;
  })().finally(() => {
    homeCatalogInFlight = null;
  });

  return homeCatalogInFlight;
}

export async function searchTmdbPage(
  query: string,
  page = 1
): Promise<{
  results: MediaItem[];
  people: PersonSearchResult[];
  page: number;
  totalPages: number;
}> {
  const trimmed = query.trim();
  const safePage = Math.max(1, Math.min(500, Math.trunc(page) || 1));
  if (!trimmed || !isTmdbConfigured()) {
    return { results: [], people: [], page: safePage, totalPages: 1 };
  }

  const res = await tmdbFetch<{
    results: TmdbRawItem[];
    page?: number;
    total_pages?: number;
  }>(
    "/search/multi",
    { query: trimmed, page: safePage, include_adult: "false" },
    60
  );

  const people: PersonSearchResult[] = res.results
    .filter((r) => r.media_type === "person" && Boolean(r.name))
    .slice(0, 10)
    .map((p) => ({
      id: p.id,
      name: p.name ?? "Unknown",
      knownForDepartment: p.known_for_department ?? "Acting",
      profilePath: p.profile_path ?? null,
      knownForTitles: (p.known_for ?? [])
        .map((k) => k.title || k.name || "")
        .filter(Boolean)
        .slice(0, 2),
    }));

  return {
    results: res.results
      .filter((r) => r.media_type === "movie" || r.media_type === "tv")
      .map((r) =>
        normalizeMediaItem(r, r.media_type === "tv" ? "tv" : "movie")
      ),
    people,
    page: res.page ?? safePage,
    totalPages: Math.min(500, Math.max(1, res.total_pages ?? 1)),
  };
}

export async function searchTmdb(
  query: string,
  page = 1
): Promise<MediaItem[]> {
  return (await searchTmdbPage(query, page)).results;
}

export async function discoverCatalogPage(opts: {
  mediaType: MediaType;
  genreId?: number;
  providerId?: number;
  page?: number;
}): Promise<{ results: MediaItem[]; page: number; totalPages: number }> {
  const safePage = Math.max(1, Math.min(500, Math.trunc(opts.page ?? 1) || 1));
  if (!isTmdbConfigured()) {
    return { results: [], page: safePage, totalPages: 1 };
  }
  const params: Record<string, string | number> = {
    sort_by: "popularity.desc",
    page: safePage,
    include_adult: "false",
  };
  if (opts.genreId) {
    params.with_genres = opts.genreId;
  }
  if (opts.providerId) {
    params.with_watch_providers = opts.providerId;
    params.watch_region = "US";
  }

  const res = await tmdbFetch<{
    results: TmdbRawItem[];
    page?: number;
    total_pages?: number;
  }>(opts.mediaType === "tv" ? "/discover/tv" : "/discover/movie", params, 300);

  return {
    results: res.results
      .filter((i) => i.poster_path || i.backdrop_path)
      .map((i) => normalizeMediaItem(i, opts.mediaType)),
    page: res.page ?? safePage,
    totalPages: Math.min(500, Math.max(1, res.total_pages ?? 1)),
  };
}

export async function discoverCatalog(opts: {
  mediaType: MediaType;
  genreId?: number;
  providerId?: number;
  page?: number;
}): Promise<MediaItem[]> {
  return (await discoverCatalogPage(opts)).results;
}

export type RouletteMood = "date_night" | "comedy" | "thriller" | "series_binge";

export async function getRouletteCandidates(
  mood: RouletteMood
): Promise<MediaItem[]> {
  if (!isTmdbConfigured()) return [];

  // Only pick already-released titles (at least 60 days old) so streams are available.
  const cutoff = new Date(Date.now() - 60 * 86_400_000)
    .toISOString()
    .slice(0, 10);

  const isSeries = mood === "series_binge";
  const mediaType: MediaType = isSeries ? "tv" : "movie";
  const endpoint = isSeries ? "/discover/tv" : "/discover/movie";

  const baseParams: Record<string, string | number> = {
    sort_by: "popularity.desc",
    include_adult: "false",
    "vote_count.gte": isSeries ? 350 : 400,
    "vote_average.gte": isSeries ? 7.4 : mood === "comedy" ? 6.6 : 6.8,
  };

  if (isSeries) {
    baseParams["first_air_date.lte"] = cutoff;
  } else {
    baseParams["primary_release_date.lte"] = cutoff;
    if (mood === "date_night") baseParams.with_genres = "10749";
    else if (mood === "comedy") baseParams.with_genres = "35";
    else if (mood === "thriller") baseParams.with_genres = "53";
  }

  const [p1, p2] = await Promise.all([
    tmdbFetch<{ results: TmdbRawItem[] }>(
      endpoint,
      { ...baseParams, page: 1 },
      3600
    ).catch(() => ({ results: [] as TmdbRawItem[] })),
    tmdbFetch<{ results: TmdbRawItem[] }>(
      endpoint,
      { ...baseParams, page: 2 },
      3600
    ).catch(() => ({ results: [] as TmdbRawItem[] })),
  ]);

  const seen = new Set<number>();
  const out: MediaItem[] = [];
  for (const raw of [...p1.results, ...p2.results]) {
    if (seen.has(raw.id)) continue;
    if (!raw.poster_path && !raw.backdrop_path) continue;
    seen.add(raw.id);
    out.push(normalizeMediaItem(raw, mediaType));
  }
  return out;
}

export async function getMediaDetails(
  mediaType: MediaType,
  tmdbId: number
): Promise<MediaDetails | null> {
  if (!isTmdbConfigured()) return null;

  interface TmdbDetailRaw extends TmdbRawItem {
    runtime?: number | null;
    episode_run_time?: number[];
    tagline?: string;
    original_language?: string;
    number_of_seasons?: number;
    seasons?: Array<{
      season_number: number;
      name: string;
      episode_count: number;
      poster_path: string | null;
      air_date: string | null;
    }>;
    credits?: {
      cast?: Array<{
        id: number;
        name: string;
        character: string;
        profile_path: string | null;
      }>;
    };
    images?: {
      logos?: TmdbLogoRaw[];
    };
    recommendations?: { results: TmdbRawItem[] };
  }

  const raw = await tmdbFetch<TmdbDetailRaw>(
    `/${mediaType}/${tmdbId}`,
    {
      append_to_response: "recommendations,credits,images",
      include_image_language: "en,null",
    },
    300
  );

  const base = normalizeMediaItem(raw, mediaType);
  const seasons: SeasonSummary[] | undefined = raw.seasons
    ?.filter((s) => s.season_number >= 1)
    .map((s) => ({
      seasonNumber: s.season_number,
      name: s.name,
      episodeCount: s.episode_count,
      posterPath: s.poster_path,
      airDate: s.air_date,
    }));

  const cast: CastMember[] = (raw.credits?.cast ?? [])
    .slice(0, 12)
    .map((c) => ({
      id: c.id,
      name: c.name,
      character: c.character,
      profilePath: c.profile_path,
    }));

  return {
    ...base,
    logoPath: pickBestLogo(raw.images?.logos),
    genres: raw.genres ?? [],
    runtime:
      raw.runtime ??
      (raw.episode_run_time && raw.episode_run_time[0]) ??
      null,
    tagline: raw.tagline ?? "",
    releaseDate: raw.release_date || raw.first_air_date || "",
    originalLanguage: (raw.original_language ?? "en").toUpperCase(),
    numberOfSeasons: raw.number_of_seasons,
    seasons,
    cast,
    recommendations: (raw.recommendations?.results ?? [])
      .filter((r) => r.poster_path || r.backdrop_path)
      .slice(0, 10)
      .map((r) => normalizeMediaItem(r, mediaType)),
  };
}

export async function getSeasonEpisodes(
  tmdbId: number,
  seasonNumber: number
): Promise<EpisodeItem[]> {
  if (!isTmdbConfigured()) return [];

  interface RawSeason {
    episodes?: Array<{
      episode_number: number;
      season_number: number;
      name: string;
      overview: string;
      still_path: string | null;
      runtime: number | null;
      air_date: string | null;
    }>;
  }

  const raw = await tmdbFetch<RawSeason>(
    `/tv/${tmdbId}/season/${Math.max(1, seasonNumber)}`,
    {},
    600
  );

  return (raw.episodes ?? []).map((ep) => ({
    episodeNumber: ep.episode_number,
    seasonNumber: ep.season_number,
    name: ep.name,
    overview: ep.overview,
    stillPath: ep.still_path,
    runtime: ep.runtime,
    airDate: ep.air_date,
  }));
}

export async function getPersonDetails(
  personId: number
): Promise<PersonDetails | null> {
  if (!isTmdbConfigured()) return null;

  interface TmdbPersonRaw {
    id: number;
    name: string;
    biography?: string;
    birthday?: string | null;
    deathday?: string | null;
    place_of_birth?: string | null;
    known_for_department?: string;
    profile_path?: string | null;
    combined_credits?: {
      cast?: TmdbRawItem[];
      crew?: TmdbRawItem[];
    };
  }

  const raw = await tmdbFetch<TmdbPersonRaw>(
    `/person/${personId}`,
    { append_to_response: "combined_credits" },
    3600
  );

  const rawCast = raw.combined_credits?.cast ?? [];
  const rawCrew = (raw.combined_credits?.crew ?? []).filter((c) =>
    /director|creator|writer/i.test(c.job ?? "")
  );

  const mapped: PersonCreditItem[] = [...rawCast, ...rawCrew]
    .filter(
      (item) =>
        (item.media_type === "movie" || item.media_type === "tv") &&
        Boolean(item.poster_path || item.backdrop_path)
    )
    .map((item) => {
      const mediaType: MediaType = item.media_type === "tv" ? "tv" : "movie";
      const base = normalizeMediaItem(item, mediaType);
      return {
        ...base,
        character: (item.character || item.job || "").trim(),
        popularity: Number(item.popularity ?? 0),
        releaseDate: item.release_date || item.first_air_date || "",
      };
    });

  return {
    id: raw.id,
    name: raw.name,
    biography: (raw.biography ?? "").trim(),
    birthday: raw.birthday || null,
    deathday: raw.deathday || null,
    placeOfBirth: raw.place_of_birth || null,
    knownForDepartment: raw.known_for_department || "Acting",
    profilePath: raw.profile_path ?? null,
    credits: dedupeAndSortPersonCredits(mapped, "popular"),
  };
}
