import { NextResponse } from "next/server";
import { checkBeamCubeAvailability } from "@/lib/beamcube";
import type { MediaType } from "@/lib/types";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const mediaType: MediaType =
    searchParams.get("type") === "tv" ? "tv" : "movie";
  const tmdbId = Number(searchParams.get("id"));
  const season = Math.max(1, Number(searchParams.get("season") ?? 1) || 1);
  const episode = Math.max(1, Number(searchParams.get("episode") ?? 1) || 1);

  if (!Number.isInteger(tmdbId) || tmdbId <= 0) {
    return NextResponse.json({ error: "Invalid TMDB id" }, { status: 400 });
  }

  const availability = await checkBeamCubeAvailability(
    mediaType,
    tmdbId,
    season,
    episode
  );
  return NextResponse.json(availability, {
    headers: {
      "Cache-Control": "public, s-maxage=120, stale-while-revalidate=300",
    },
  });
}
