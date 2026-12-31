import { NextResponse } from "next/server";
import { checkBeamCubeAvailability } from "@/lib/beamcube";
import { normalizeRoomCode } from "@/lib/db";
import { isStorageConfigured, updatePartyState } from "@/lib/store";
import { getMediaDetails, isTmdbConfigured } from "@/lib/tmdb";
import type { MediaType, PartyStateAction } from "@/lib/types";

export async function POST(
  request: Request,
  context: { params: Promise<{ code: string }> }
) {
  if (!isStorageConfigured()) {
    return NextResponse.json(
      { error: "Storage backend is not configured." },
      { status: 503 }
    );
  }

  const { code: rawCode } = await context.params;
  const code = normalizeRoomCode(rawCode);
  if (!code) {
    return NextResponse.json({ error: "Invalid room code" }, { status: 400 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const action = String(body.action ?? "");
  if (
    !["play", "unready", "force_start", "pause", "seek", "media"].includes(
      action
    )
  ) {
    return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
  }

  const clientId = String(body.clientId ?? "").trim().slice(0, 80);
  const progressClientId = String(body.profileClientId ?? clientId)
    .trim()
    .slice(0, 80);
  const displayName =
    String(body.displayName ?? "Viewer").trim().slice(0, 32) || "Viewer";

  let mediaPayload:
    | {
        mediaType: MediaType;
        tmdbId: number;
        title: string;
        posterPath: string | null;
        backdropPath: string | null;
        season: number;
        episode: number;
      }
    | undefined;

  if (action === "media") {
    const mediaType: MediaType = body.mediaType === "tv" ? "tv" : "movie";
    const tmdbId = Math.trunc(Number(body.tmdbId));
    const season = Math.max(1, Math.trunc(Number(body.season ?? 1) || 1));
    const episode = Math.max(1, Math.trunc(Number(body.episode ?? 1) || 1));
    let title = String(body.title ?? "").trim().slice(0, 180);
    let posterPath =
      typeof body.posterPath === "string" ? body.posterPath : null;
    let backdropPath =
      typeof body.backdropPath === "string" ? body.backdropPath : null;

    if (!Number.isInteger(tmdbId) || tmdbId <= 0) {
      return NextResponse.json({ error: "Invalid tmdbId" }, { status: 400 });
    }

    if (!title && isTmdbConfigured()) {
      const details = await getMediaDetails(mediaType, tmdbId).catch(
        () => null
      );
      if (details) {
        title = details.title;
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
      title =
        bc.title ?? `${mediaType === "tv" ? "Series" : "Movie"} #${tmdbId}`;
    }

    mediaPayload = {
      mediaType,
      tmdbId,
      title,
      posterPath,
      backdropPath,
      season,
      episode,
    };
  }

  try {
    const result = await updatePartyState({
      code,
      action: action as PartyStateAction,
      clientId,
      progressClientId,
      displayName,
      positionSec: Math.max(0, Number(body.positionSec ?? 0) || 0),
      durationSec: Math.max(0, Number(body.durationSec ?? 0) || 0),
      isPlaying: Boolean(body.isPlaying),
      media: mediaPayload,
    });

    if (result.notFound) {
      return NextResponse.json(
        { error: "Watch party not found" },
        { status: 404 }
      );
    }

    if (result.forbidden) {
      return NextResponse.json(
        {
          error:
            "Only the host or room admins can control playback. Request admin control first.",
          party: result.party,
          participants: result.participants,
          serverNowMs: result.serverNowMs,
        },
        { status: 403 }
      );
    }

    return NextResponse.json({
      party: result.party,
      participants: result.participants,
      systemMessage: result.systemMessage ?? null,
      serverNowMs: result.serverNowMs,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to update party state",
      },
      { status: 500 }
    );
  }
}
