import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { Pool } from "pg";
import {
  ADMIN_COOKIE_NAME,
  isAdminConfigured,
  verifyAdminToken,
} from "@/lib/admin-auth";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import { extractMediaFromUrlPath } from "@/lib/media-slug";
import { getMediaDetails } from "@/lib/tmdb";
import type { MediaType } from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

declare global {
  var __contigoUmamiPool: Pool | undefined;
}

function getUmamiPool(): Pool | null {
  const connectionString = process.env.UMAMI_DATABASE_URL?.trim();
  if (!connectionString) return null;
  if (!globalThis.__contigoUmamiPool) {
    globalThis.__contigoUmamiPool = new Pool({
      connectionString,
      max: 3,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 3_000,
      ssl: false,
    });
  }
  return globalThis.__contigoUmamiPool;
}

interface ViewedTitleRow {
  mediaType: MediaType;
  tmdbId: number;
  title: string;
  posterPath: string | null;
  releaseYear: string | null;
  watchViews: number;
  detailViews: number;
  totalViews: number;
  uniqueVisitors: number;
}

interface RecentViewRow {
  kind: "watch" | "title";
  mediaType: MediaType;
  tmdbId: number;
  title: string;
  posterPath: string | null;
  createdAt: string;
  referrer: string | null;
}

interface TrafficOverview {
  online5m: number;
  pageviews24h: number;
  visitors24h: number;
  avgTtfbMs: number | null;
  avgLcpMs: number | null;
  topReferrers: Array<{ domain: string; visitors: number }>;
}

async function fetchUmamiInsights(): Promise<{
  traffic: TrafficOverview | null;
  viewedTitles: ViewedTitleRow[];
  recentViews: RecentViewRow[];
}> {
  const umamiPool = getUmamiPool();
  if (!umamiPool) {
    return { traffic: null, viewedTitles: [], recentViews: [] };
  }

  try {
    const [overviewRes, pathsRes, recentRes, refRes] = await Promise.all([
      umamiPool.query<{
        online_5m: string;
        pageviews_24h: string;
        visitors_24h: string;
        avg_ttfb: string | null;
        avg_lcp: string | null;
      }>(`
        SELECT
          (SELECT count(DISTINCT session_id) FROM public.website_event WHERE event_type = 1 AND created_at > now() - interval '5 minutes') AS online_5m,
          count(*) FILTER (WHERE event_type = 1) AS pageviews_24h,
          count(DISTINCT session_id) FILTER (WHERE event_type = 1) AS visitors_24h,
          round(avg(ttfb) FILTER (WHERE ttfb > 0 AND ttfb < 15000)) AS avg_ttfb,
          round(avg(lcp) FILTER (WHERE lcp > 0 AND lcp < 20000)) AS avg_lcp
        FROM public.website_event
        WHERE created_at > now() - interval '24 hours'
      `),
      umamiPool.query<{
        url_path: string;
        session_id: string;
      }>(`
        SELECT url_path, session_id
        FROM public.website_event
        WHERE event_type = 1
          AND created_at > now() - interval '24 hours'
          AND (url_path LIKE '/watch/%' OR url_path LIKE '/title/%')
        ORDER BY created_at DESC
        LIMIT 2500
      `),
      umamiPool.query<{
        url_path: string;
        referrer_domain: string | null;
        created_at: string;
      }>(`
        SELECT url_path, referrer_domain, created_at
        FROM public.website_event
        WHERE event_type = 1
          AND (url_path LIKE '/watch/%' OR url_path LIKE '/title/%')
        ORDER BY created_at DESC
        LIMIT 30
      `),
      umamiPool.query<{
        domain: string;
        visitors: string;
      }>(`
        SELECT referrer_domain AS domain, count(DISTINCT session_id) AS visitors
        FROM public.website_event
        WHERE event_type = 1
          AND created_at > now() - interval '24 hours'
          AND referrer_domain IS NOT NULL
          AND referrer_domain <> ''
          AND referrer_domain NOT LIKE '%watchcontigo.online%'
        GROUP BY referrer_domain
        ORDER BY visitors DESC
        LIMIT 5
      `),
    ]);

    const aggMap = new Map<
      string,
      {
        mediaType: MediaType;
        tmdbId: number;
        watchViews: number;
        detailViews: number;
        sessions: Set<string>;
      }
    >();

    for (const row of pathsRes.rows) {
      const parsed = extractMediaFromUrlPath(row.url_path);
      if (!parsed) continue;
      const key = `${parsed.mediaType}:${parsed.tmdbId}`;
      let entry = aggMap.get(key);
      if (!entry) {
        entry = {
          mediaType: parsed.mediaType,
          tmdbId: parsed.tmdbId,
          watchViews: 0,
          detailViews: 0,
          sessions: new Set<string>(),
        };
        aggMap.set(key, entry);
      }
      if (parsed.kind === "watch") entry.watchViews += 1;
      else entry.detailViews += 1;
      entry.sessions.add(row.session_id);
    }

    const topAgg = Array.from(aggMap.values())
      .sort(
        (a, b) =>
          b.sessions.size - a.sessions.size ||
          b.watchViews + b.detailViews - (a.watchViews + a.detailViews)
      )
      .slice(0, 12);

    const parsedRecent = recentRes.rows
      .map((row) => {
        const parsed = extractMediaFromUrlPath(row.url_path);
        if (!parsed) return null;
        return {
          ...parsed,
          createdAt: new Date(row.created_at).toISOString(),
          referrer: row.referrer_domain || null,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .slice(0, 16);

    // Resolve each unique TMDB item once via the in-memory TMDB cache.
    const uniqueMedia = new Map<string, { mediaType: MediaType; tmdbId: number }>();
    for (const item of topAgg) {
      uniqueMedia.set(`${item.mediaType}:${item.tmdbId}`, {
        mediaType: item.mediaType,
        tmdbId: item.tmdbId,
      });
    }
    for (const item of parsedRecent) {
      uniqueMedia.set(`${item.mediaType}:${item.tmdbId}`, {
        mediaType: item.mediaType,
        tmdbId: item.tmdbId,
      });
    }

    const metaMap = new Map<
      string,
      { title: string; posterPath: string | null; releaseYear: string | null }
    >();

    await Promise.all(
      Array.from(uniqueMedia.entries()).map(async ([key, item]) => {
        const details = await getMediaDetails(item.mediaType, item.tmdbId).catch(
          () => null
        );
        if (details) {
          metaMap.set(key, {
            title: details.title,
            posterPath: details.posterPath,
            releaseYear: details.releaseYear,
          });
        }
      })
    );

    const viewedTitles: ViewedTitleRow[] = topAgg.map((item) => {
      const meta = metaMap.get(`${item.mediaType}:${item.tmdbId}`);
      return {
        mediaType: item.mediaType,
        tmdbId: item.tmdbId,
        title: meta?.title ?? `${item.mediaType === "tv" ? "Series" : "Movie"} #${item.tmdbId}`,
        posterPath: meta?.posterPath ?? null,
        releaseYear: meta?.releaseYear ?? null,
        watchViews: item.watchViews,
        detailViews: item.detailViews,
        totalViews: item.watchViews + item.detailViews,
        uniqueVisitors: item.sessions.size,
      };
    });

    const recentViews: RecentViewRow[] = parsedRecent.map((item) => {
      const meta = metaMap.get(`${item.mediaType}:${item.tmdbId}`);
      return {
        kind: item.kind,
        mediaType: item.mediaType,
        tmdbId: item.tmdbId,
        title: meta?.title ?? `${item.mediaType === "tv" ? "Series" : "Movie"} #${item.tmdbId}`,
        posterPath: meta?.posterPath ?? null,
        createdAt: item.createdAt,
        referrer: item.referrer,
      };
    });

    const o = overviewRes.rows[0];
    return {
      traffic: {
        online5m: Number(o?.online_5m ?? 0),
        pageviews24h: Number(o?.pageviews_24h ?? 0),
        visitors24h: Number(o?.visitors_24h ?? 0),
        avgTtfbMs: o?.avg_ttfb != null ? Number(o.avg_ttfb) : null,
        avgLcpMs: o?.avg_lcp != null ? Number(o.avg_lcp) : null,
        topReferrers: refRes.rows.map((r) => ({
          domain: r.domain,
          visitors: Number(r.visitors ?? 0),
        })),
      },
      viewedTitles,
      recentViews,
    };
  } catch {
    return { traffic: null, viewedTitles: [], recentViews: [] };
  }
}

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
  const [
    summaryRes,
    activeRoomsRes,
    topTitlesRes,
    recentPartiesRes,
    recentChatsRes,
    umamiInsights,
  ] = await Promise.all([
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
      poster_path: string | null;
      watchers: string;
      avg_minutes: string;
    }>(`
      SELECT
        title,
        media_type,
        tmdb_id,
        max(poster_path) AS poster_path,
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
    fetchUmamiInsights(),
  ]);

  const s = summaryRes.rows[0];
  return NextResponse.json({
    generatedAt: new Date().toISOString(),
    analyticsUrl: process.env.NEXT_PUBLIC_UMAMI_DASHBOARD_URL?.trim() || null,
    traffic: umamiInsights.traffic,
    viewedTitles: umamiInsights.viewedTitles,
    recentViews: umamiInsights.recentViews,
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
      mediaType: t.media_type === "tv" ? "tv" : "movie",
      tmdbId: t.tmdb_id,
      posterPath: t.poster_path,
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
