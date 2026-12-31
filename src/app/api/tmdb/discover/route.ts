import { NextResponse } from "next/server";
import { discoverCatalogPage, isTmdbConfigured } from "@/lib/tmdb";
import type { MediaType } from "@/lib/types";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const mediaType: MediaType =
    searchParams.get("type") === "tv" ? "tv" : "movie";
  const genreParam = Number(searchParams.get("genre"));
  const genreId =
    Number.isInteger(genreParam) && genreParam > 0 ? genreParam : undefined;
  const providerParam = Number(searchParams.get("provider"));
  const providerId =
    Number.isInteger(providerParam) && providerParam > 0
      ? providerParam
      : undefined;
  const page = Math.max(1, Math.min(500, Number(searchParams.get("page") ?? 1) || 1));

  if (!isTmdbConfigured()) {
    return NextResponse.json({
      configured: false,
      results: [],
      page: 1,
      totalPages: 1,
      hasMore: false,
    });
  }

  try {
    const data = await discoverCatalogPage({
      mediaType,
      genreId,
      providerId,
      page,
    });
    return NextResponse.json(
      {
        configured: true,
        results: data.results,
        page: data.page,
        totalPages: data.totalPages,
        hasMore: data.page < data.totalPages,
      },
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
        results: [],
        page,
        totalPages: 1,
        hasMore: false,
        error: error instanceof Error ? error.message : "TMDB discover failed",
      },
      { status: 502 }
    );
  }
}
