import { NextResponse } from "next/server";
import {
  getPool,
  isDatabaseConfigured,
  mapFavoriteRow,
  mapProgressRow,
} from "@/lib/db";
import {
  generateSyncPasscode,
  hashSyncPasscode,
  normalizeSyncPasscode,
} from "@/lib/sync-passcode";
import type { FavoriteItem, WatchProgressItem } from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const linkFailures = new Map<string, { count: number; resetAt: number }>();

function getClientIp(request: Request): string {
  const xff = request.headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0]?.trim() || "unknown";
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

function isRateLimited(ip: string): boolean {
  const rec = linkFailures.get(ip);
  if (!rec) return false;
  if (Date.now() > rec.resetAt) {
    linkFailures.delete(ip);
    return false;
  }
  return rec.count >= 10;
}

function recordFailure(ip: string): void {
  const now = Date.now();
  const rec = linkFailures.get(ip);
  if (!rec || now > rec.resetAt) {
    linkFailures.set(ip, { count: 1, resetAt: now + 10 * 60_000 });
  } else {
    rec.count += 1;
  }
}

async function ensureSyncTable() {
  const pool = getPool();
  await pool.query(`
    CREATE TABLE IF NOT EXISTS public.sync_codes (
      code_hash TEXT PRIMARY KEY,
      client_id TEXT NOT NULL,
      display_name TEXT NOT NULL DEFAULT 'Viewer',
      subtitle_lang TEXT NOT NULL DEFAULT 'en',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
}

async function mergeProgressItems(
  clientId: string,
  items: unknown
): Promise<number> {
  if (!Array.isArray(items) || items.length === 0) return 0;
  const pool = getPool();
  let count = 0;

  for (const raw of items.slice(0, 12)) {
    if (!raw || typeof raw !== "object") continue;
    const item = raw as Partial<WatchProgressItem>;
    const mediaType = item.mediaType === "tv" ? "tv" : item.mediaType === "movie" ? "movie" : null;
    const tmdbId = Math.trunc(Number(item.tmdbId));
    const title = typeof item.title === "string" ? item.title.trim().slice(0, 180) : "";
    if (!mediaType || !Number.isFinite(tmdbId) || tmdbId <= 0 || !title) continue;

    const season = Math.max(1, Math.trunc(Number(item.season ?? 1) || 1));
    const episode = Math.max(1, Math.trunc(Number(item.episode ?? 1) || 1));
    const positionSec = Math.max(0, Number(item.positionSec ?? 0) || 0);
    const durationSec = Math.max(0, Number(item.durationSec ?? 0) || 0);

    await pool.query(
      `INSERT INTO public.watch_progress
         (client_id, media_type, tmdb_id, title, backdrop_path, poster_path, season, episode, position_sec, duration_sec, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, now())
       ON CONFLICT (client_id, media_type, tmdb_id) DO UPDATE SET
         title = EXCLUDED.title,
         backdrop_path = coalesce(EXCLUDED.backdrop_path, public.watch_progress.backdrop_path),
         poster_path = coalesce(EXCLUDED.poster_path, public.watch_progress.poster_path),
         season = CASE WHEN EXCLUDED.position_sec >= public.watch_progress.position_sec THEN EXCLUDED.season ELSE public.watch_progress.season END,
         episode = CASE WHEN EXCLUDED.position_sec >= public.watch_progress.position_sec THEN EXCLUDED.episode ELSE public.watch_progress.episode END,
         position_sec = GREATEST(public.watch_progress.position_sec, EXCLUDED.position_sec),
         duration_sec = GREATEST(public.watch_progress.duration_sec, EXCLUDED.duration_sec),
         updated_at = now()`,
      [
        clientId,
        mediaType,
        tmdbId,
        title,
        typeof item.backdropPath === "string" ? item.backdropPath.slice(0, 255) : null,
        typeof item.posterPath === "string" ? item.posterPath.slice(0, 255) : null,
        season,
        episode,
        positionSec,
        durationSec,
      ]
    );
    count += 1;
  }

  return count;
}

async function mergeFavoriteItems(
  clientId: string,
  items: unknown
): Promise<number> {
  if (!Array.isArray(items) || items.length === 0) return 0;
  const pool = getPool();
  let count = 0;

  for (const raw of items.slice(0, 100)) {
    if (!raw || typeof raw !== "object") continue;
    const item = raw as Partial<FavoriteItem>;
    const mediaType = item.mediaType === "tv" ? "tv" : item.mediaType === "movie" ? "movie" : null;
    const tmdbId = Math.trunc(Number(item.tmdbId));
    const title = typeof item.title === "string" ? item.title.trim().slice(0, 180) : "";
    if (!mediaType || !Number.isFinite(tmdbId) || tmdbId <= 0 || !title) continue;

    await pool.query(
      `INSERT INTO public.favorites
         (client_id, media_type, tmdb_id, title, poster_path, backdrop_path, vote_average, release_year)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (client_id, media_type, tmdb_id) DO NOTHING`,
      [
        clientId,
        mediaType,
        tmdbId,
        title,
        typeof item.posterPath === "string" ? item.posterPath.slice(0, 255) : null,
        typeof item.backdropPath === "string" ? item.backdropPath.slice(0, 255) : null,
        typeof item.voteAverage === "number" && Number.isFinite(item.voteAverage)
          ? item.voteAverage
          : null,
        typeof item.releaseYear === "string" ? item.releaseYear.slice(0, 16) : null,
      ]
    );
    count += 1;
  }

  return count;
}

export async function POST(request: Request) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: "PostgreSQL DATABASE_URL is required for cross-device sync." },
      { status: 503 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const action = typeof body.action === "string" ? body.action : "";
  await ensureSyncTable();
  const pool = getPool();

  if (action === "create") {
    const clientId =
      typeof body.clientId === "string" ? body.clientId.trim().slice(0, 80) : "";
    if (!clientId || clientId === "server") {
      return NextResponse.json({ error: "Valid clientId is required." }, { status: 400 });
    }
    const displayName =
      typeof body.displayName === "string" && body.displayName.trim()
        ? body.displayName.trim().slice(0, 32)
        : "Viewer";
    const subtitleLang =
      typeof body.subtitleLang === "string" && body.subtitleLang.trim()
        ? body.subtitleLang.trim().slice(0, 8)
        : "en";

    let passcode = generateSyncPasscode();
    let codeHash = hashSyncPasscode(passcode);
    for (let attempt = 0; attempt < 3; attempt++) {
      const exists = await pool.query(
        "SELECT 1 FROM public.sync_codes WHERE code_hash = $1",
        [codeHash]
      );
      if (exists.rowCount === 0) break;
      passcode = generateSyncPasscode();
      codeHash = hashSyncPasscode(passcode);
    }

    await pool.query(
      `INSERT INTO public.sync_codes (code_hash, client_id, display_name, subtitle_lang, created_at, updated_at)
       VALUES ($1, $2, $3, $4, now(), now())`,
      [codeHash, clientId, displayName, subtitleLang]
    );

    await Promise.all([
      mergeProgressItems(clientId, body.progress),
      mergeFavoriteItems(clientId, body.favorites),
    ]);

    const [progressCountRes, favCountRes] = await Promise.all([
      pool.query<{ c: string }>(
        "SELECT count(*) AS c FROM public.watch_progress WHERE client_id = $1",
        [clientId]
      ),
      pool.query<{ c: string }>(
        "SELECT count(*) AS c FROM public.favorites WHERE client_id = $1",
        [clientId]
      ),
    ]);

    return NextResponse.json({
      passcode,
      clientId,
      syncedProgressCount: Number(progressCountRes.rows[0]?.c ?? 0),
      syncedFavoritesCount: Number(favCountRes.rows[0]?.c ?? 0),
    });
  }

  if (action === "link") {
    const ip = getClientIp(request);
    if (isRateLimited(ip)) {
      return NextResponse.json(
        { error: "Too many failed passcode attempts. Wait 10 minutes and try again." },
        { status: 429 }
      );
    }

    const rawPasscode = typeof body.passcode === "string" ? body.passcode : "";
    const normalized = normalizeSyncPasscode(rawPasscode);
    if (!normalized) {
      recordFailure(ip);
      return NextResponse.json(
        { error: "Enter all 6 words separated by spaces or hyphens." },
        { status: 400 }
      );
    }

    const codeHash = hashSyncPasscode(normalized);
    const lookup = await pool.query<{
      client_id: string;
      display_name: string;
      subtitle_lang: string;
    }>(
      `SELECT client_id, display_name, subtitle_lang
       FROM public.sync_codes
       WHERE code_hash = $1`,
      [codeHash]
    );

    const row = lookup.rows[0];
    if (!row) {
      recordFailure(ip);
      return NextResponse.json(
        { error: "Sync passcode not found. Double-check all 6 words." },
        { status: 404 }
      );
    }

    // Merge this device's local library into the linked profile so nothing is lost.
    await Promise.all([
      mergeProgressItems(row.client_id, body.progress),
      mergeFavoriteItems(row.client_id, body.favorites),
      pool.query("UPDATE public.sync_codes SET updated_at = now() WHERE code_hash = $1", [
        codeHash,
      ]),
    ]);

    const [progressRes, favoritesRes] = await Promise.all([
      pool.query(
        `SELECT media_type, tmdb_id, title, backdrop_path, poster_path, season, episode, position_sec, duration_sec, updated_at
         FROM public.watch_progress
         WHERE client_id = $1
         ORDER BY updated_at DESC
         LIMIT 12`,
        [row.client_id]
      ),
      pool.query(
        `SELECT media_type, tmdb_id, title, poster_path, backdrop_path, vote_average, release_year, created_at
         FROM public.favorites
         WHERE client_id = $1
         ORDER BY created_at DESC
         LIMIT 100`,
        [row.client_id]
      ),
    ]);

    return NextResponse.json({
      clientId: row.client_id,
      displayName: row.display_name,
      subtitleLang: row.subtitle_lang,
      progress: progressRes.rows.map((r) => mapProgressRow(r)),
      favorites: favoritesRes.rows.map((r) => mapFavoriteRow(r)),
    });
  }

  return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
}
