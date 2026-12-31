import type {
  EpisodeItem,
  GenreItem,
  HomeCatalog,
  MediaDetails,
  MediaItem,
  MediaType,
  SeasonSummary,
} from "./types";

const TMDB_BASE = "https://api.themoviedb.org/3";
const TMDB_IMG_BASE = "https://image.tmdb.org/t/p";

export const FEATURED_CATEGORIES: Array<{ id: number; name: string }> = [
  { id: 28, name: "Action" },
  { id: 35, name: "Comedy" },
  { id: 14, name: "Fantasy" },
  { id: 53, name: "Thriller" },
  { id: 10749, name: "Romance" },
  { id: 27, name: "Horror" },
  { id: 16, name: "Animation" },
  { id: 18, name: "Drama" },
];

const GENRE_NAMES: Record<number, string> = {
  28: "Action",
  12: "Adventure",
  16: "Animation",
  35: "Comedy",
  80: "Crime",
  99: "Documentary",
  18: "Drama",
  10751: "Family",
  14: "Fantasy",
  36: "History",
  27: "Horror",
  10402: "Music",
  9648: "Mystery",
  10749: "Romance",
  878: "Sci-Fi",
  53: "Thriller",
  10752: "War",
  37: "Western",
  10759: "Action & Adventure",
  10765: "Sci-Fi & Fantasy",
};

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

export function genreNamesFromIds(ids: number[]): string[] {
  return ids
    .map((id) => GENRE_NAMES[id])
    .filter((v): v is string => Boolean(v))
    .slice(0, 3);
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
  if (!token && apiKey) {
    url.searchParams.set("api_key", apiKey);
  }

  const headers: Record<string, string> = { Accept: "application/json" };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(url.toString(), {
    headers,
    signal: AbortSignal.timeout(7000),
    next: { revalidate: revalidateSec },
  });

  if (!res.ok) {
    throw new Error(`TMDB request failed (${res.status}) for ${endpoint}`);
  }
  return (await res.json()) as T;
}

interface TmdbRawItem {
  id: number;
  media_type?: string;
  title?: string;
  name?: string;
  overview?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  release_date?: string;
  first_air_date?: string;
  vote_average?: number;
  genre_ids?: number[];
  genres?: Array<{ id: number; name: string }>;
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

export async function getHomeCatalog(): Promise<HomeCatalog> {
  if (!isTmdbConfigured()) {
    return {
      configured: false,
      hero: null,
      heroGenres: [],
      categories: FEATURED_CATEGORIES.map((c) => ({ ...c, backdropPath: null })),
      trendingMovies: [],
      trendingSeries: [],
      popularMovies: [],
    };
  }

  const empty = { results: [] as TmdbRawItem[] };
  const [trendingMoviesRes, trendingTvRes, popularMoviesRes, ...genreThumbs] =
    await Promise.all([
      tmdbFetch<{ results: TmdbRawItem[] }>("/trending/movie/week").catch(
        () => empty
      ),
      tmdbFetch<{ results: TmdbRawItem[] }>("/trending/tv/week").catch(
        () => empty
      ),
      tmdbFetch<{ results: TmdbRawItem[] }>("/movie/popular").catch(
        () => empty
      ),
      ...FEATURED_CATEGORIES.map((cat) =>
        tmdbFetch<{ results: TmdbRawItem[] }>(
          "/discover/movie",
          {
            with_genres: cat.id,
            sort_by: "popularity.desc",
            page: 1,
          },
          3600
        ).catch(() => empty)
      ),
    ]);

  const trendingMovies = trendingMoviesRes.results
    .filter((i) => i.backdrop_path || i.poster_path)
    .map((i) => normalizeMediaItem(i, "movie"));
  const trendingSeries = trendingTvRes.results
    .filter((i) => i.backdrop_path || i.poster_path)
    .map((i) => normalizeMediaItem(i, "tv"));
  const popularMovies = popularMoviesRes.results
    .filter((i) => i.backdrop_path || i.poster_path)
    .map((i) => normalizeMediaItem(i, "movie"));

  const hero =
    trendingMovies.find((m) => m.backdropPath && m.overview) ??
    trendingMovies[0] ??
    null;

  const usedBackdrops = new Set<string>();
  const categories: GenreItem[] = FEATURED_CATEGORIES.map((cat, idx) => {
    const items = genreThumbs[idx]?.results ?? [];
    const pick =
      items.find(
        (it) => it.backdrop_path && !usedBackdrops.has(it.backdrop_path)
      ) ?? items.find((it) => it.backdrop_path);
    if (pick?.backdrop_path) usedBackdrops.add(pick.backdrop_path);
    return {
      id: cat.id,
      name: cat.name,
      backdropPath: pick?.backdrop_path ?? null,
    };
  });

  return {
    configured: true,
    hero,
    heroGenres: hero ? genreNamesFromIds(hero.genreIds) : [],
    categories,
    trendingMovies: trendingMovies.slice(0, 12),
    trendingSeries: trendingSeries.slice(0, 12),
    popularMovies: popularMovies.slice(0, 12),
  };
}

export async function searchTmdb(
  query: string,
  page = 1
): Promise<MediaItem[]> {
  const trimmed = query.trim();
  if (!trimmed || !isTmdbConfigured()) return [];

  const res = await tmdbFetch<{ results: TmdbRawItem[] }>(
    "/search/multi",
    { query: trimmed, page, include_adult: "false" },
    60
  );

  return res.results
    .filter((r) => r.media_type === "movie" || r.media_type === "tv")
    .map((r) => normalizeMediaItem(r, r.media_type === "tv" ? "tv" : "movie"));
}

export async function discoverCatalog(opts: {
  mediaType: MediaType;
  genreId?: number;
  page?: number;
}): Promise<MediaItem[]> {
  if (!isTmdbConfigured()) return [];
  const params: Record<string, string | number> = {
    sort_by: "popularity.desc",
    page: opts.page ?? 1,
    include_adult: "false",
  };
  if (opts.genreId) {
    params.with_genres = opts.genreId;
  }

  const res = await tmdbFetch<{ results: TmdbRawItem[] }>(
    opts.mediaType === "tv" ? "/discover/tv" : "/discover/movie",
    params,
    300
  );

  return res.results
    .filter((i) => i.backdrop_path || i.poster_path)
    .map((i) => normalizeMediaItem(i, opts.mediaType));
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
    number_of_seasons?: number;
    seasons?: Array<{
      season_number: number;
      name: string;
      episode_count: number;
      poster_path: string | null;
      air_date: string | null;
    }>;
    recommendations?: { results: TmdbRawItem[] };
  }

  const raw = await tmdbFetch<TmdbDetailRaw>(
    `/${mediaType}/${tmdbId}`,
    { append_to_response: "recommendations" },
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

  return {
    ...base,
    genres: raw.genres ?? [],
    runtime:
      raw.runtime ??
      (raw.episode_run_time && raw.episode_run_time[0]) ??
      null,
    tagline: raw.tagline ?? "",
    numberOfSeasons: raw.number_of_seasons,
    seasons,
    recommendations: (raw.recommendations?.results ?? [])
      .slice(0, 8)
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
