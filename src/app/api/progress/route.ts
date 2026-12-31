import { NextResponse } from "next/server";
import {
  deleteWatchProgress,
  getWatchProgress,
  isStorageConfigured,
  upsertWatchProgress,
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
    const items = await getWatchProgress(clientId);
    return NextResponse.json({ configured: true, items });
  } catch (error) {
    return NextResponse.json(
      {
        configured: true,
        items: [],
        error:
          error instanceof Error ? error.message : "Failed to load progress",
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
  const season = Math.max(1, Math.trunc(Number(body.season ?? 1) || 1));
  const episode = Math.max(1, Math.trunc(Number(body.episode ?? 1) || 1));
  const positionSec = Math.max(0, Number(body.positionSec ?? 0) || 0);
  const durationSec = Math.max(0, Number(body.durationSec ?? 0) || 0);
  const backdropPath =
    typeof body.backdropPath === "string" ? body.backdropPath : null;
  const posterPath =
    typeof body.posterPath === "string" ? body.posterPath : null;

  if (!clientId || !Number.isInteger(tmdbId) || tmdbId <= 0 || !title) {
    return NextResponse.json(
      { error: "clientId, tmdbId, and title are required" },
      { status: 400 }
    );
  }

  try {
    const item = await upsertWatchProgress({
      clientId,
      mediaType,
      tmdbId,
      title,
      backdropPath,
      posterPath,
      season,
      episode,
      positionSec,
      durationSec,
    });
    return NextResponse.json({ item });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to save progress",
      },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  if (!isStorageConfigured()) {
    return NextResponse.json({ ok: false }, { status: 503 });
  }

  const { searchParams } = new URL(request.url);
  const clientId = (searchParams.get("clientId") ?? "").trim().slice(0, 80);
  const rawType = searchParams.get("type");
  const mediaType: MediaType | null =
    rawType === "movie" || rawType === "tv" ? rawType : null;
  const tmdbId = Math.trunc(Number(searchParams.get("id")));

  if (!clientId || !mediaType || !Number.isInteger(tmdbId) || tmdbId <= 0) {
    return NextResponse.json(
      { error: "clientId, type, and valid numeric id are required" },
      { status: 400 }
    );
  }

  try {
    await deleteWatchProgress({ clientId, mediaType, tmdbId });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to remove progress item",
      },
      { status: 500 }
    );
  }
}
