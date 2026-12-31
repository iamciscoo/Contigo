import { NextResponse } from "next/server";
import {
  getMediaDetails,
  getSeasonEpisodes,
  isTmdbConfigured,
} from "@/lib/tmdb";
import type { MediaType } from "@/lib/types";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const mediaType: MediaType =
    searchParams.get("type") === "tv" ? "tv" : "movie";
  const tmdbId = Number(searchParams.get("id"));
  const season = Number(searchParams.get("season") ?? 1);

  if (!Number.isInteger(tmdbId) || tmdbId <= 0) {
    return NextResponse.json({ error: "Invalid TMDB id" }, { status: 400 });
  }
  if (!isTmdbConfigured()) {
    return NextResponse.json({
      configured: false,
      details: null,
      episodes: [],
    });
  }

  try {
    const [details, episodes] = await Promise.all([
      getMediaDetails(mediaType, tmdbId),
      mediaType === "tv"
        ? getSeasonEpisodes(tmdbId, Number.isInteger(season) && season >= 1 ? season : 1)
        : Promise.resolve([]),
    ]);
    return NextResponse.json(
      { configured: true, details, episodes },
      {
        headers: {
          "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
        },
      }
    );
  } catch (error) {
    return NextResponse.json(
      {
        configured: true,
        details: null,
        episodes: [],
        error: error instanceof Error ? error.message : "TMDB detail fetch failed",
      },
      { status: 502 }
    );
  }
}
