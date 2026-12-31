import { NextResponse } from "next/server";
import { isTmdbConfigured, searchTmdbPage } from "@/lib/tmdb";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const query = (searchParams.get("q") ?? "").trim();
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
  if (!query) {
    return NextResponse.json({
      configured: true,
      results: [],
      page: 1,
      totalPages: 1,
      hasMore: false,
    });
  }

  try {
    const data = await searchTmdbPage(query, page);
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
          "Cache-Control": "public, s-maxage=60, stale-while-revalidate=180",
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
        error: error instanceof Error ? error.message : "TMDB search failed",
      },
      { status: 502 }
    );
  }
}
