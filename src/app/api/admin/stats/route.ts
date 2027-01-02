import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  ADMIN_COOKIE_NAME,
  isAdminConfigured,
  verifyAdminToken,
} from "@/lib/admin-auth";
import { getPool, isDatabaseConfigured } from "@/lib/db";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  if (!isAdminConfigured()) {
    return NextResponse.json(
      { error: "ADMIN_PASSWORD is not configured on this server." },
      { status: 503 }
    );
  }

  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
  if (!verifyAdminToken(token)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: "PostgreSQL DATABASE_URL is required for /admin SQL stats." },
      { status: 503 }
    );
  }

  const pool = getPool();
  const [summaryRes, activeRoomsRes, topTitlesRes, recentPartiesRes, recentChatsRes] =
    await Promise.all([
      pool.query<{
        total_parties: string;
        parties_24h: string;
        active_participants: string;
        active_rooms: string;
        total_progress: string;
        unique_viewers: string;
        total_favorites: string;
        human_chats: string;
        total_watch_seconds: string;
      }>(`
        SELECT
          (SELECT count(*) FROM public.parties) AS total_parties,
          (SELECT count(*) FROM public.parties WHERE created_at > now() - interval '24 hours') AS parties_24h,
          (SELECT count(*) FROM public.party_participants WHERE last_seen_at > now() - interval '240 seconds') AS active_participants,
          (SELECT count(DISTINCT party_code) FROM public.party_participants WHERE last_seen_at > now() - interval '240 seconds') AS active_rooms,
          (SELECT count(*) FROM public.watch_progress) AS total_progress,
          (SELECT count(DISTINCT client_id) FROM public.watch_progress) AS unique_viewers,
          (SELECT count(*) FROM public.favorites) AS total_favorites,
          (SELECT count(*) FROM public.party_messages WHERE kind = 'chat') AS human_chats,
          (SELECT coalesce(sum(position_sec), 0) FROM public.watch_progress) AS total_watch_seconds
      `),
      pool.query<{
        code: string;
        title: string;
        media_type: string;
        host_name: string;
        started: boolean;
        is_playing: boolean;
        position_sec: number;
        revision: string;
        created_at: string;
        active_count: string;
        members: string;
      }>(`
        SELECT
          p.code,
          p.title,
          p.media_type,
          p.host_name,
          p.started,
          p.is_playing,
          p.position_sec,
          p.revision,
          p.created_at,
          count(pp.client_id) AS active_count,
          coalesce(string_agg(pp.display_name, ', ' ORDER BY pp.is_host DESC, pp.last_seen_at DESC), '') AS members
        FROM public.parties p
        INNER JOIN public.party_participants pp
          ON pp.party_code = p.code
         AND pp.last_seen_at > now() - interval '240 seconds'
        GROUP BY p.code
        ORDER BY active_count DESC, p.created_at DESC
        LIMIT 25
      `),
      pool.query<{
        title: string;
        media_type: string;
        tmdb_id: number;
        watchers: string;
        avg_minutes: string;
      }>(`
        SELECT
          title,
          media_type,
          tmdb_id,
          count(*) AS watchers,
          round(avg(position_sec)::numeric / 60.0, 1) AS avg_minutes
        FROM public.watch_progress
        GROUP BY title, media_type, tmdb_id
        ORDER BY watchers DESC, avg_minutes DESC
        LIMIT 12
      `),
      pool.query<{
        code: string;
        title: string;
        media_type: string;
        host_name: string;
        started: boolean;
        position_sec: number;
        revision: string;
        created_at: string;
      }>(`
        SELECT code, title, media_type, host_name, started, position_sec, revision, created_at
        FROM public.parties
        ORDER BY created_at DESC
        LIMIT 20
      `),
      pool.query<{
        id: string;
        party_code: string;
        display_name: string;
        body: string;
        created_at: string;
      }>(`
        SELECT id, party_code, display_name, body, created_at
        FROM public.party_messages
        WHERE kind = 'chat'
        ORDER BY id DESC
        LIMIT 20
      `),
    ]);

  const s = summaryRes.rows[0];
  return NextResponse.json({
    generatedAt: new Date().toISOString(),
    analyticsUrl: process.env.NEXT_PUBLIC_UMAMI_DASHBOARD_URL?.trim() || null,
    summary: {
      totalParties: Number(s?.total_parties ?? 0),
      parties24h: Number(s?.parties_24h ?? 0),
      activeParticipants: Number(s?.active_participants ?? 0),
      activeRooms: Number(s?.active_rooms ?? 0),
      totalProgress: Number(s?.total_progress ?? 0),
      uniqueViewers: Number(s?.unique_viewers ?? 0),
      totalFavorites: Number(s?.total_favorites ?? 0),
      humanChats: Number(s?.human_chats ?? 0),
      totalWatchHours: Math.round((Number(s?.total_watch_seconds ?? 0) / 3600) * 10) / 10,
    },
    activeRooms: activeRoomsRes.rows.map((r) => ({
      code: r.code,
      title: r.title,
      mediaType: r.media_type,
      hostName: r.host_name,
      started: r.started,
      isPlaying: r.is_playing,
      positionSec: Math.round(Number(r.position_sec ?? 0)),
      revision: Number(r.revision ?? 0),
      createdAt: r.created_at,
      activeCount: Number(r.active_count ?? 0),
      members: r.members,
    })),
    topTitles: topTitlesRes.rows.map((t) => ({
      title: t.title,
      mediaType: t.media_type,
      tmdbId: t.tmdb_id,
      watchers: Number(t.watchers ?? 0),
      avgMinutes: Number(t.avg_minutes ?? 0),
    })),
    recentParties: recentPartiesRes.rows.map((p) => ({
      code: p.code,
      title: p.title,
      mediaType: p.media_type,
      hostName: p.host_name,
      started: p.started,
      positionSec: Math.round(Number(p.position_sec ?? 0)),
      revision: Number(p.revision ?? 0),
      createdAt: p.created_at,
    })),
    recentChats: recentChatsRes.rows.map((c) => ({
      id: Number(c.id),
      partyCode: c.party_code,
      displayName: c.display_name,
      body: c.body,
      createdAt: c.created_at,
    })),
  });
}
