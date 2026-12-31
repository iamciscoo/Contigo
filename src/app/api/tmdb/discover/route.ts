import { NextResponse } from "next/server";
import { discoverCatalog, isTmdbConfigured } from "@/lib/tmdb";
import type { MediaType } from "@/lib/types";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const mediaType: MediaType =
    searchParams.get("type") === "tv" ? "tv" : "movie";
  const genreParam = Number(searchParams.get("genre"));
  const genreId =
    Number.isInteger(genreParam) && genreParam > 0 ? genreParam : undefined;
  const page = Math.max(1, Number(searchParams.get("page") ?? 1) || 1);

  if (!isTmdbConfigured()) {
    return NextResponse.json({ configured: false, results: [] });
  }

  try {
    const results = await discoverCatalog({ mediaType, genreId, page });
    return NextResponse.json({ configured: true, results });
  } catch (error) {
    return NextResponse.json(
      {
        configured: true,
        results: [],
        error: error instanceof Error ? error.message : "TMDB discover failed",
      },
      { status: 502 }
    );
  }
}
