import { NextResponse } from "next/server";
import {
  getPool,
  isDatabaseConfigured,
  mapProgressRow,
} from "@/lib/db";
import type { MediaType } from "@/lib/types";

export async function GET(request: Request) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ configured: false, items: [] });
  }

  const { searchParams } = new URL(request.url);
  const clientId = (searchParams.get("clientId") ?? "").trim().slice(0, 80);
  if (!clientId) {
    return NextResponse.json({ configured: true, items: [] });
  }

  try {
    const pool = getPool();
    const res = await pool.query(
      `SELECT * FROM public.watch_progress
       WHERE client_id = $1
       ORDER BY updated_at DESC
       LIMIT 12`,
      [clientId]
    );
    return NextResponse.json({
      configured: true,
      items: res.rows.map(mapProgressRow),
    });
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
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: "DATABASE_URL is not configured." },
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
    const pool = getPool();
    const res = await pool.query(
      `INSERT INTO public.watch_progress (
         client_id, media_type, tmdb_id, title, backdrop_path, poster_path,
         season, episode, position_sec, duration_sec, updated_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,now())
       ON CONFLICT (client_id, media_type, tmdb_id)
       DO UPDATE SET
         title = excluded.title,
         backdrop_path = coalesce(excluded.backdrop_path, public.watch_progress.backdrop_path),
         poster_path = coalesce(excluded.poster_path, public.watch_progress.poster_path),
         season = excluded.season,
         episode = excluded.episode,
         position_sec = excluded.position_sec,
         duration_sec = CASE WHEN excluded.duration_sec > 0 THEN excluded.duration_sec ELSE public.watch_progress.duration_sec END,
         updated_at = now()
       RETURNING *`,
      [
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
      ]
    );
    return NextResponse.json({ item: mapProgressRow(res.rows[0]) });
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
