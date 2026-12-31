import { NextResponse } from "next/server";
import { checkBeamCubeAvailability } from "@/lib/beamcube";
import {
  generateRoomCode,
  getPool,
  isDatabaseConfigured,
  mapPartyRow,
} from "@/lib/db";
import { getMediaDetails, isTmdbConfigured } from "@/lib/tmdb";
import type { MediaType } from "@/lib/types";

export async function GET() {
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ configured: false, parties: [] });
  }
  try {
    const pool = getPool();
    const res = await pool.query(
      `SELECT p.*,
        (
          SELECT count(*)::int
          FROM public.party_participants pp
          WHERE pp.party_code = p.code
            AND pp.last_seen_at > now() - interval '45 seconds'
        ) AS active_count
       FROM public.parties p
       ORDER BY p.created_at DESC
       LIMIT 12`
    );
    return NextResponse.json({
      configured: true,
      parties: res.rows.map((row) => ({
        ...mapPartyRow(row),
        activeCount: Number(row.active_count ?? 0),
      })),
    });
  } catch (error) {
    return NextResponse.json(
      {
        configured: true,
        parties: [],
        error:
          error instanceof Error ? error.message : "Database query failed",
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

  if (!title && isTmdbConfigured()) {
    const details = await getMediaDetails(mediaType, tmdbId).catch(() => null);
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
    if (bc.title) {
      title = bc.title;
    } else {
      title = `${mediaType === "tv" ? "Series" : "Movie"} #${tmdbId}`;
    }
  }

  const startPositionSec = Math.max(0, Number(body.positionSec ?? 0) || 0);
  const serverNowMs = Date.now();
  const pool = getPool();

  let createdRow: Record<string, unknown> | null = null;
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateRoomCode(6);
    try {
      const insert = await pool.query(
        `INSERT INTO public.parties (
          code, media_type, tmdb_id, title, poster_path, backdrop_path,
          season, episode, is_playing, position_sec, duration_sec,
          state_updated_at, revision, updated_by, host_client_id, host_name
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,false,$9,0,$10,1,$11,$12,$13)
        RETURNING *`,
        [
          code,
          mediaType,
          tmdbId,
          title,
          posterPath,
          backdropPath,
          season,
          episode,
          startPositionSec,
          serverNowMs,
          displayName,
          clientId,
          displayName,
        ]
      );
      createdRow = insert.rows[0];
      break;
    } catch (err) {
      // Retry only on unique room-code collision (23505).
      const pgCode = (err as { code?: string })?.code;
      if (pgCode !== "23505") {
        return NextResponse.json(
          {
            error:
              err instanceof Error ? err.message : "Failed to create party",
          },
          { status: 500 }
        );
      }
    }
  }

  if (!createdRow) {
    return NextResponse.json(
      { error: "Could not allocate a unique party code." },
      { status: 500 }
    );
  }

  const party = mapPartyRow(createdRow);

  await pool.query(
    `INSERT INTO public.party_participants (party_code, client_id, display_name, is_host, last_seen_at)
     VALUES ($1, $2, $3, true, now())
     ON CONFLICT (party_code, client_id)
     DO UPDATE SET display_name = excluded.display_name, last_seen_at = now()`,
    [party.code, clientId, displayName]
  );

  await pool.query(
    `INSERT INTO public.party_messages (party_code, client_id, display_name, body, kind)
     VALUES ($1, $2, $3, $4, 'system')`,
    [party.code, clientId, displayName, `started the watch party for ${title}`]
  );

  return NextResponse.json({ party, serverNowMs }, { status: 201 });
}
