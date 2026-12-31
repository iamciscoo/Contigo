import { NextResponse } from "next/server";
import { isTmdbConfigured, searchTmdb } from "@/lib/tmdb";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const query = (searchParams.get("q") ?? "").trim();
  const page = Math.max(1, Number(searchParams.get("page") ?? 1) || 1);

  if (!isTmdbConfigured()) {
    return NextResponse.json({ configured: false, results: [] });
  }
  if (!query) {
    return NextResponse.json({ configured: true, results: [] });
  }

  try {
    const results = await searchTmdb(query, page);
    return NextResponse.json(
      { configured: true, results },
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
        error: error instanceof Error ? error.message : "TMDB search failed",
      },
      { status: 502 }
    );
  }
}
