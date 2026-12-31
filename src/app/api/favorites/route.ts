import { NextResponse } from "next/server";
import {
  getFavorites,
  isStorageConfigured,
  toggleFavorite,
} from "@/lib/store";
import type { MediaType } from "@/lib/types";

export async function GET(request: Request) {
  if (!isStorageConfigured()) {
    return NextResponse.json({ configured: false, items: [] });
  }
  const { searchParams } = new URL(request.url);
  const clientId = (searchParams.get("clientId") ?? "").trim().slice(0, 80);
  if (!clientId) {
    return NextResponse.json({ configured: true, items: [] });
  }

  try {
    const items = await getFavorites(clientId);
    return NextResponse.json({ configured: true, items });
  } catch (error) {
    return NextResponse.json(
      {
        configured: true,
        items: [],
        error:
          error instanceof Error ? error.message : "Failed to load favorites",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  if (!isStorageConfigured()) {
    return NextResponse.json(
      { error: "Storage backend is not configured." },
      { status: 503 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const clientId = String(body.clientId ?? "").trim().slice(0, 80);
  const mediaType: MediaType = body.mediaType === "tv" ? "tv" : "movie";
  const tmdbId = Math.trunc(Number(body.tmdbId));
  const title = String(body.title ?? "").trim().slice(0, 180);

  if (!clientId || !Number.isInteger(tmdbId) || tmdbId <= 0 || !title) {
    return NextResponse.json(
      { error: "clientId, tmdbId, and title are required" },
      { status: 400 }
    );
  }

  try {
    const result = await toggleFavorite({
      clientId,
      mediaType,
      tmdbId,
      title,
      posterPath:
        typeof body.posterPath === "string" ? body.posterPath : null,
      backdropPath:
        typeof body.backdropPath === "string" ? body.backdropPath : null,
      voteAverage:
        typeof body.voteAverage === "number" ? body.voteAverage : null,
      releaseYear:
        typeof body.releaseYear === "string" ? body.releaseYear : null,
    });
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to toggle favorite",
      },
      { status: 500 }
    );
  }
}
