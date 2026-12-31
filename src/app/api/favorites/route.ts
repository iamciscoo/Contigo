import { NextResponse } from "next/server";
import {
  getPool,
  isDatabaseConfigured,
  mapFavoriteRow,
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
      `SELECT * FROM public.favorites
       WHERE client_id = $1
       ORDER BY created_at DESC`,
      [clientId]
    );
    return NextResponse.json({
      configured: true,
      items: res.rows.map(mapFavoriteRow),
    });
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

  if (!clientId || !Number.isInteger(tmdbId) || tmdbId <= 0 || !title) {
    return NextResponse.json(
      { error: "clientId, tmdbId, and title are required" },
      { status: 400 }
    );
  }

  try {
    const pool = getPool();
    const existing = await pool.query(
      `DELETE FROM public.favorites
       WHERE client_id = $1 AND media_type = $2 AND tmdb_id = $3
       RETURNING tmdb_id`,
      [clientId, mediaType, tmdbId]
    );

    let favorited = false;
    if (existing.rowCount === 0) {
      await pool.query(
        `INSERT INTO public.favorites (
           client_id, media_type, tmdb_id, title, poster_path, backdrop_path, vote_average, release_year
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [
          clientId,
          mediaType,
          tmdbId,
          title,
          typeof body.posterPath === "string" ? body.posterPath : null,
          typeof body.backdropPath === "string" ? body.backdropPath : null,
          typeof body.voteAverage === "number" ? body.voteAverage : null,
          typeof body.releaseYear === "string" ? body.releaseYear : null,
        ]
      );
      favorited = true;
    }

    return NextResponse.json({ favorited });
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
