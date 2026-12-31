import { NextResponse } from "next/server";
import { checkBeamCubeAvailability } from "@/lib/beamcube";
import { createParty, isStorageConfigured } from "@/lib/store";
import { getMediaDetails, isTmdbConfigured } from "@/lib/tmdb";
import type { MediaType } from "@/lib/types";

// Watch parties are invite-only (no public GET directory so outsiders cannot browse room codes).
export async function POST(request: Request) {
  if (!isStorageConfigured()) {
    return NextResponse.json(
      { error: "Storage backend is not configured (set Appwrite or DATABASE_URL)." },
      { status: 503 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const mediaType: MediaType = body.mediaType === "tv" ? "tv" : "movie";
  const tmdbId = Math.trunc(Number(body.tmdbId));
  const season = Math.max(1, Math.trunc(Number(body.season ?? 1) || 1));
  const episode = Math.max(1, Math.trunc(Number(body.episode ?? 1) || 1));
  const clientId = String(body.clientId ?? "").trim().slice(0, 80);
  const displayName =
    String(body.displayName ?? "Host").trim().slice(0, 32) || "Host";

  if (!Number.isInteger(tmdbId) || tmdbId <= 0) {
    return NextResponse.json(
      { error: "A valid numeric TMDB ID is required." },
      { status: 400 }
    );
  }
  if (!clientId) {
    return NextResponse.json(
      { error: "clientId is required." },
      { status: 400 }
    );
  }

  let title = String(body.title ?? "").trim().slice(0, 180);
  let posterPath =
    typeof body.posterPath === "string" ? body.posterPath : null;
  let backdropPath =
    typeof body.backdropPath === "string" ? body.backdropPath : null;

  if ((!title || !backdropPath) && isTmdbConfigured()) {
    const details = await getMediaDetails(mediaType, tmdbId).catch(() => null);
    if (details) {
      title = title || details.title;
      posterPath = posterPath ?? details.posterPath;
      backdropPath = backdropPath ?? details.backdropPath;
    }
  }
  if (!title) {
    const bc = await checkBeamCubeAvailability(
      mediaType,
      tmdbId,
      season,
      episode
    );
    title = bc.title ?? `${mediaType === "tv" ? "Series" : "Movie"} #${tmdbId}`;
  }

  const startPositionSec = Math.max(0, Number(body.positionSec ?? 0) || 0);

  try {
    const created = await createParty({
      mediaType,
      tmdbId,
      title,
      posterPath,
      backdropPath,
      season,
      episode,
      startPositionSec,
      clientId,
      displayName,
    });
    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create party" },
      { status: 500 }
    );
  }
}
