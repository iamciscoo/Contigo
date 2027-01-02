"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowClockwise,
  ArrowSquareOut,
  ArrowUpRight,
  ChartBar,
  ChatCircle,
  Clock,
  Eye,
  FilmSlate,
  Globe,
  Lock,
  Play,
  Pulse,
  SignOut,
  Users,
} from "@phosphor-icons/react";
import { ContigoLogo } from "@/components/ContigoLogo";
import { buildTitleHref, buildWatchHref } from "@/lib/media-slug";
import type { MediaType } from "@/lib/types";

interface AdminStats {
  generatedAt: string;
  analyticsUrl: string | null;
  traffic: {
    online5m: number;
    pageviews24h: number;
    visitors24h: number;
    avgTtfbMs: number | null;
    avgLcpMs: number | null;
    topReferrers: Array<{ domain: string; visitors: number }>;
  } | null;
  viewedTitles: Array<{
    mediaType: MediaType;
    tmdbId: number;
    title: string;
    posterPath: string | null;
    releaseYear: string | null;
    watchViews: number;
    detailViews: number;
    totalViews: number;
    uniqueVisitors: number;
  }>;
  recentViews: Array<{
    kind: "watch" | "title";
    mediaType: MediaType;
    tmdbId: number;
    title: string;
    posterPath: string | null;
    createdAt: string;
    referrer: string | null;
  }>;
  summary: {
    totalParties: number;
    parties24h: number;
    activeParticipants: number;
    activeRooms: number;
    totalProgress: number;
    uniqueViewers: number;
    totalFavorites: number;
    humanChats: number;
    totalWatchHours: number;
  };
  activeRooms: Array<{
    code: string;
    title: string;
    mediaType: string;
    hostName: string;
    started: boolean;
    isPlaying: boolean;
    positionSec: number;
    revision: number;
    createdAt: string;
    activeCount: number;
    members: string;
  }>;
  topTitles: Array<{
    title: string;
    mediaType: MediaType;
    tmdbId: number;
    posterPath: string | null;
    watchers: number;
    avgMinutes: number;
  }>;
  recentParties: Array<{
    code: string;
    title: string;
    mediaType: string;
    hostName: string;
    started: boolean;
    positionSec: number;
    revision: number;
    createdAt: string;
  }>;
  recentChats: Array<{
    id: number;
    partyCode: string;
    displayName: string;
    body: string;
    createdAt: string;
  }>;
}

type OpsTab = "progress" | "parties" | "chats";

function formatDuration(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) return `${h}h ${m.toString().padStart(2, "0")}m`;
  return `${m}m ${rem.toString().padStart(2, "0")}s`;
}

function formatRelative(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

export function AdminDashboardClient({
  configured,
  initialAuthenticated,
}: {
  configured: boolean;
  initialAuthenticated: boolean;
}) {
  const [authed, setAuthed] = useState(initialAuthenticated);
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [opsTab, setOpsTab] = useState<OpsTab>("progress");

  const loadStats = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/stats", { cache: "no-store" });
      if (res.status === 401) {
        setAuthed(false);
        setStats(null);
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error ?? "Failed to load admin stats.");
        return;
      }
      setStats(data as AdminStats);
    } catch {
      setError("Network error while loading admin stats.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authed) return;
    loadStats();
    const timer = window.setInterval(loadStats, 30_000);
    return () => window.clearInterval(timer);
  }, [authed, loadStats]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setAuthError(null);
    try {
      const res = await fetch("/api/admin/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data?.error ?? "Sign-in failed.");
        return;
      }
      setPassword("");
      setAuthed(true);
    } catch {
      setAuthError("Network error.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/admin/auth", { method: "DELETE" });
    setAuthed(false);
    setStats(null);
  }

  if (!configured) {
    return (
      <div className="rr-block mx-auto max-w-md rounded-3xl border border-white/10 bg-[#14101f]/80 p-7 text-center shadow-2xl backdrop-blur-xl">
        <div className="mx-auto mb-3.5 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FF5C93]/14 text-[#FF5C93]">
          <Lock className="h-6 w-6" weight="fill" />
        </div>
        <h1 className="text-lg font-bold tracking-tight text-white">
          Admin Not Configured
        </h1>
        <p className="mt-2 text-xs leading-relaxed text-white/60">
          Set an <code className="font-mono text-white/85">ADMIN_PASSWORD</code>{" "}
          (at least 8 characters) in your server environment to unlock the live
          operations panel.
        </p>
      </div>
    );
  }

  if (!authed) {
    return (
      <div className="rr-block mx-auto mt-6 max-w-sm">
        <div className="popover-enter relative overflow-hidden rounded-3xl border border-white/12 bg-[#14101f]/85 p-7 shadow-[0_28px_80px_rgba(0,0,0,0.65)] backdrop-blur-2xl">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#FF5C93]/70 to-transparent" />
          <div className="mb-6 flex items-center gap-3">
            <ContigoLogo size={40} showWordmark={false} />
            <div>
              <h1 className="text-lg font-extrabold tracking-tight text-white">
                Contigo Admin
              </h1>
              <p className="text-xs text-white/55">
                Live operations &amp; audience telemetry
              </p>
            </div>
          </div>
          <form onSubmit={handleLogin} className="space-y-3.5">
            <div className="space-y-1.5">
              <label
                htmlFor="admin-password"
                className="block text-[11px] font-semibold uppercase tracking-wider text-white/55"
              >
                Server Password
              </label>
              <input
                id="admin-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter admin password"
                autoComplete="current-password"
                autoFocus
                required
                className="h-12 w-full rounded-2xl border border-white/14 bg-black/45 px-4 text-base text-white placeholder:text-white/35 transition-[border-color,background-color] duration-150 focus:border-[#FF5C93]/80 focus:bg-black/60 focus:outline-none sm:text-sm"
              />
            </div>
            {authError ? (
              <p className="text-xs font-medium text-[#ff8ab4]">{authError}</p>
            ) : null}
            <button
              type="submit"
              disabled={submitting}
              className="btn-tactile inline-flex h-12 w-full items-center justify-center rounded-2xl bg-[#FF5C93] px-4 text-sm font-bold text-white shadow-lg shadow-[#FF5C93]/20 hover:bg-[#ff4987] disabled:opacity-60"
            >
              {submitting ? "Unlocking..." : "Unlock Console"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const s = stats?.summary;
  const t = stats?.traffic;
  const maxViewedVisitors = Math.max(
    1,
    ...(stats?.viewedTitles.map((item) => item.uniqueVisitors) ?? [1])
  );

  return (
    <div className="rr-block space-y-6">
      {/* Crisp Operations Top Bar */}
      <header className="relative overflow-hidden rounded-3xl border border-white/10 bg-[#14101f]/75 px-5 py-4 shadow-xl shadow-black/30 backdrop-blur-xl sm:px-6">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#FF5C93]/55 to-transparent" />
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <span className="relative flex h-2.5 w-2.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400/75" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-400" />
              </span>
              <h1 className="text-xl font-extrabold tracking-tight text-white sm:text-2xl">
                Operations Console
              </h1>
              <span className="hidden rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-0.5 font-mono text-[10px] font-medium text-white/60 sm:inline-block">
                30s live
              </span>
            </div>
            <p className="text-xs text-white/50">
              PostgreSQL 16 + Umami telemetry
              {stats ? ` · updated ${formatRelative(stats.generatedAt)}` : ""}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {stats?.analyticsUrl ? (
              <a
                href={stats.analyticsUrl}
                target="_blank"
                rel="noreferrer"
                className="btn-tactile inline-flex h-9 items-center gap-1.5 rounded-full border border-[#FF5C93]/45 bg-[#FF5C93]/16 px-4 text-xs font-semibold text-[#FFB3CD] hover:bg-[#FF5C93]/26"
              >
                <ChartBar className="h-3.5 w-3.5" weight="fill" />
                <span>Umami Analytics</span>
                <ArrowSquareOut className="h-3.5 w-3.5 opacity-80" />
              </a>
            ) : null}
            <button
              type="button"
              onClick={loadStats}
              disabled={loading}
              aria-label="Refresh metrics"
              className="btn-tactile inline-flex h-9 items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.06] px-3.5 text-xs font-medium text-white hover:bg-white/12 disabled:opacity-60"
            >
              <ArrowClockwise
                className={`h-3.5 w-3.5 ${loading ? "animate-[spin_650ms_linear_infinite]" : ""}`}
              />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="btn-tactile inline-flex h-9 items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-3.5 text-xs font-medium text-white/70 hover:bg-white/10 hover:text-white"
            >
              <SignOut className="h-3.5 w-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      {error ? (
        <div className="rounded-2xl border border-rose-400/35 bg-rose-500/12 px-4 py-3 text-xs font-medium text-rose-100">
          {error}
        </div>
      ) : null}

      {/* 4-Tile Precision KPI Strip */}
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <MetricTile
          accent
          icon={<Pulse className="h-4 w-4 text-[#FF5C93]" weight="bold" />}
          label="Live Now (5m)"
          value={t ? `${t.online5m}` : s ? `${s.activeParticipants}` : "..."}
          detail={
            s
              ? `${s.activeParticipants} in ${s.activeRooms} active ${s.activeRooms === 1 ? "room" : "rooms"}`
              : "Connecting..."
          }
        />
        <MetricTile
          icon={<Eye className="h-4 w-4 text-white/70" weight="bold" />}
          label="24h Pageviews"
          value={t ? `${t.pageviews24h}` : "..."}
          detail={
            t
              ? `${t.visitors24h} unique${t.avgTtfbMs ? ` · ${t.avgTtfbMs}ms TTFB` : ""}`
              : "Umami DB unavailable"
          }
        />
        <MetricTile
          icon={<Users className="h-4 w-4 text-white/70" weight="fill" />}
          label="Watch Parties"
          value={s ? `${s.totalParties}` : "..."}
          detail={s ? `${s.parties24h} started in last 24h` : ""}
        />
        <MetricTile
          icon={<Clock className="h-4 w-4 text-white/70" weight="bold" />}
          label="Watch Time"
          value={s ? `${s.totalWatchHours}h` : "..."}
          detail={s ? `${s.uniqueViewers} viewers · ${s.totalFavorites} saved` : ""}
        />
      </div>

      {/* Traffic Sources Strip (shown cleanly when external referrers exist) */}
      {t && t.topReferrers.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/[0.08] bg-white/[0.025] px-4 py-2.5">
          <span className="inline-flex items-center gap-1.5 pr-1 text-[11px] font-semibold uppercase tracking-wider text-white/45">
            <Globe className="h-3.5 w-3.5 text-[#FF5C93]" />
            Top Sources (24h)
          </span>
          {t.topReferrers.map((ref) => (
            <span
              key={ref.domain}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-black/35 px-3 py-1 text-xs text-white/80"
            >
              <span className="truncate max-w-[180px]">{ref.domain}</span>
              <strong className="font-mono text-[11px] text-[#FFB3CD] tabular-nums">
                {ref.visitors}
              </strong>
            </span>
          ))}
        </div>
      ) : null}

      {/* Primary Asymmetric Bento Workspace */}
      <div className="grid gap-5 xl:grid-cols-12">
        {/* Left: Ranked Most Viewed Movies & Shows */}
        <section className="rounded-3xl border border-white/10 bg-[#14101f]/65 p-5 backdrop-blur-xl xl:col-span-7">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-bold tracking-tight text-white">
                <FilmSlate className="h-4 w-4 text-[#FF5C93]" weight="fill" />
                Most Viewed Movies &amp; Shows (24h)
              </h2>
              <p className="mt-0.5 text-[11px] text-white/45">
                Resolved live titles combining player opens and detail views
              </p>
            </div>
            <span className="rounded-full bg-white/[0.06] px-2.5 py-1 font-mono text-[11px] text-white/60 tabular-nums">
              Top {stats?.viewedTitles.length ?? 0}
            </span>
          </div>

          {!stats || stats.viewedTitles.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/10 py-12 text-center text-xs text-white/45">
              No movie or series traffic recorded in the last 24 hours yet.
            </div>
          ) : (
            <ul className="space-y-2">
              {stats.viewedTitles.map((item, idx) => {
                const barPct = Math.max(
                  5,
                  Math.round((item.uniqueVisitors / maxViewedVisitors) * 100)
                );
                const href = buildTitleHref(item.mediaType, item.tmdbId, item.title);
                const watchHref = buildWatchHref(
                  item.mediaType,
                  item.tmdbId,
                  item.title
                );
                const posterUrl = item.posterPath
                  ? `https://image.tmdb.org/t/p/w185${item.posterPath}`
                  : null;

                return (
                  <li
                    key={`${item.mediaType}-${item.tmdbId}`}
                    className="group relative overflow-hidden rounded-2xl border border-white/[0.07] bg-white/[0.025] px-3 py-2.5 transition-[border-color,background-color] duration-150 ease-[var(--ease-out)] hover:border-white/16 hover:bg-white/[0.045]"
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-bold tabular-nums ${
                          idx === 0
                            ? "bg-[#FF5C93]/22 text-[#FFB3CD]"
                            : "bg-white/[0.05] text-white/45"
                        }`}
                      >
                        {idx + 1}
                      </span>

                      <Link
                        href={href}
                        prefetch={false}
                        className="relative h-12 w-8 shrink-0 overflow-hidden rounded-lg border border-white/12 bg-white/[0.06]"
                      >
                        {posterUrl ? (
                          <Image
                            src={posterUrl}
                            alt={item.title}
                            fill
                            sizes="40px"
                            className="object-cover"
                          />
                        ) : null}
                      </Link>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <Link
                            href={href}
                            prefetch={false}
                            className="truncate text-sm font-semibold text-white transition-colors hover:text-[#FFB3CD]"
                          >
                            {item.title}
                          </Link>
                          <span className="shrink-0 rounded-md bg-white/[0.07] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white/60">
                            {item.mediaType === "tv" ? "TV" : "Film"}
                          </span>
                          {item.releaseYear ? (
                            <span className="hidden shrink-0 font-mono text-[11px] text-white/40 sm:inline">
                              {item.releaseYear}
                            </span>
                          ) : null}
                        </div>

                        <div className="mt-1 flex items-center gap-2.5 text-[11px] text-white/50 tabular-nums">
                          <span className="inline-flex items-center gap-1 font-medium text-[#FFB3CD]">
                            <Play className="h-3 w-3" weight="fill" />
                            {item.watchViews} watch
                          </span>
                          <span className="text-white/25">·</span>
                          <span>{item.detailViews} details</span>
                          <Link
                            href={watchHref}
                            prefetch={false}
                            className="ml-auto hidden items-center gap-0.5 text-white/40 transition-colors hover:text-white sm:inline-flex"
                          >
                            <span>Player</span>
                            <ArrowUpRight className="h-3 w-3" />
                          </Link>
                        </div>

                        {/* Crisp hairline popularity bar */}
                        <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-white/[0.06]">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-[#FF5C93] to-[#ffb3cd]/80"
                            style={{ width: `${barPct}%` }}
                          />
                        </div>
                      </div>

                      <div className="shrink-0 pl-1 text-right tabular-nums">
                        <div className="text-base font-extrabold text-white">
                          {item.uniqueVisitors}
                        </div>
                        <div className="text-[10px] text-white/40">
                          {item.uniqueVisitors === 1 ? "viewer" : "viewers"}
                        </div>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Right Column: Active Watch Rooms + Live Readable Title Stream */}
        <div className="space-y-5 xl:col-span-5">
          {/* Active Watch Rooms */}
          <section className="rounded-3xl border border-white/10 bg-[#14101f]/65 p-5 backdrop-blur-xl">
            <div className="mb-3.5 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-bold tracking-tight text-white">
                <Users className="h-4 w-4 text-[#FF5C93]" weight="fill" />
                Active Watch Rooms
              </h2>
              <span
                className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${
                  (stats?.activeRooms.length ?? 0) > 0
                    ? "bg-emerald-500/18 text-emerald-300"
                    : "bg-white/[0.06] text-white/50"
                }`}
              >
                {stats?.activeRooms.length ?? 0} live
              </span>
            </div>

            {!stats || stats.activeRooms.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-white/10 px-4 py-5 text-center text-xs text-white/45">
                No active Watch Party rooms right now.
              </p>
            ) : (
              <div className="space-y-2.5">
                {stats.activeRooms.map((r) => (
                  <Link
                    key={r.code}
                    href={`/party/${r.code}`}
                    prefetch={false}
                    className="btn-tactile block rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 hover:border-[#FF5C93]/40 hover:bg-white/[0.05]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold tracking-wider text-[#FFB3CD]">
                        ROOM {r.code}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          r.isPlaying
                            ? "bg-emerald-500/16 text-emerald-300"
                            : "bg-white/10 text-white/70"
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            r.isPlaying ? "bg-emerald-400" : "bg-white/50"
                          }`}
                        />
                        {r.isPlaying ? "Playing" : r.started ? "Paused" : "Waiting"}
                      </span>
                    </div>
                    <p className="mt-1.5 truncate text-sm font-semibold text-white">
                      {r.title}
                    </p>
                    <div className="mt-2 flex items-center justify-between text-[11px] text-white/55">
                      <span className="truncate pr-2">
                        <strong className="text-white">{r.activeCount}</strong>{" "}
                        · {r.members}
                      </span>
                      <span className="shrink-0 font-mono tabular-nums">
                        {formatDuration(r.positionSec)}
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </section>

          {/* Live Title Activity Stream */}
          <section className="rounded-3xl border border-white/10 bg-[#14101f]/65 p-5 backdrop-blur-xl">
            <div className="mb-3.5">
              <h2 className="flex items-center gap-2 text-sm font-bold tracking-tight text-white">
                <Pulse className="h-4 w-4 text-[#FF5C93]" weight="bold" />
                Live Title Stream
              </h2>
              <p className="mt-0.5 text-[11px] text-white/45">
                Real-time movies and series opened by visitors
              </p>
            </div>

            {!stats || stats.recentViews.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-white/10 px-4 py-6 text-center text-xs text-white/45">
                Waiting for incoming movie or show views.
              </p>
            ) : (
              <ul className="divide-y divide-white/[0.06] overflow-y-auto pr-1 xl:max-h-[420px]">
                {stats.recentViews.map((ev, i) => (
                  <li
                    key={`${ev.createdAt}-${ev.tmdbId}-${i}`}
                    className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0"
                  >
                    <span
                      className={`inline-flex w-12 shrink-0 justify-center rounded-full py-0.5 text-[10px] font-semibold ${
                        ev.kind === "watch"
                          ? "bg-[#FF5C93]/20 text-[#FFB3CD]"
                          : "bg-white/[0.08] text-white/70"
                      }`}
                    >
                      {ev.kind === "watch" ? "Watch" : "Info"}
                    </span>
                    <div className="min-w-0 flex-1">
                      <Link
                        href={buildTitleHref(ev.mediaType, ev.tmdbId, ev.title)}
                        prefetch={false}
                        className="block truncate text-xs font-semibold text-white transition-colors hover:text-[#FFB3CD]"
                      >
                        {ev.title}
                      </Link>
                      <p className="truncate text-[10px] text-white/45">
                        {ev.mediaType === "tv" ? "Series" : "Movie"}
                        {ev.referrer ? ` · via ${ev.referrer}` : ""}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-[10px] text-white/40 tabular-nums">
                      {formatRelative(ev.createdAt)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      {/* Bottom Segmented Operations Console */}
      <section className="rounded-3xl border border-white/10 bg-[#14101f]/65 p-5 backdrop-blur-xl">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex flex-wrap gap-1 rounded-2xl border border-white/10 bg-black/40 p-1">
            {(
              [
                {
                  id: "progress",
                  label: "Saved Progress",
                  count: stats?.topTitles.length ?? 0,
                },
                {
                  id: "parties",
                  label: "Recent Parties",
                  count: stats?.recentParties.length ?? 0,
                },
                {
                  id: "chats",
                  label: "Party Chat",
                  count: stats?.recentChats.length ?? 0,
                },
              ] as const
            ).map((tab) => {
              const active = opsTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setOpsTab(tab.id)}
                  className={`btn-tactile inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold ${
                    active
                      ? "bg-[#FF5C93] text-white shadow-sm"
                      : "text-white/60 hover:text-white"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`rounded-full px-1.5 font-mono text-[10px] tabular-nums ${
                      active ? "bg-black/20 text-white" : "bg-white/10 text-white/55"
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {opsTab === "progress" && (
          !stats || stats.topTitles.length === 0 ? (
            <p className="text-xs text-white/45">No watch progress recorded yet.</p>
          ) : (
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {stats.topTitles.map((item) => (
                <Link
                  key={`${item.mediaType}-${item.tmdbId}`}
                  href={buildTitleHref(item.mediaType, item.tmdbId, item.title)}
                  prefetch={false}
                  className="btn-tactile flex items-center justify-between gap-3 rounded-2xl border border-white/[0.07] bg-white/[0.025] px-4 py-3 hover:border-white/18 hover:bg-white/[0.05]"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-white">
                      {item.title}
                    </p>
                    <p className="mt-0.5 text-[11px] text-white/45">
                      {item.mediaType === "tv" ? "Series" : "Movie"}
                    </p>
                  </div>
                  <div className="shrink-0 text-right font-mono text-[11px] text-white/75 tabular-nums">
                    <div className="font-semibold text-white">{item.watchers} saved</div>
                    <div className="text-white/45">avg {item.avgMinutes}m</div>
                  </div>
                </Link>
              ))}
            </div>
          )
        )}

        {opsTab === "parties" && (
          !stats || stats.recentParties.length === 0 ? (
            <p className="text-xs text-white/45">No rooms created yet.</p>
          ) : (
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {stats.recentParties.map((p) => (
                <Link
                  key={p.code}
                  href={`/party/${p.code}`}
                  prefetch={false}
                  className="btn-tactile rounded-2xl border border-white/[0.07] bg-white/[0.025] p-3.5 hover:border-white/18 hover:bg-white/[0.05]"
                >
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-mono font-bold text-[#FFB3CD]">
                      {p.code}
                    </span>
                    <span className="font-mono text-white/45 tabular-nums">
                      {formatRelative(p.createdAt)}
                    </span>
                  </div>
                  <p className="mt-1 truncate text-xs font-semibold text-white">
                    {p.title}
                  </p>
                  <div className="mt-1.5 flex items-center justify-between text-[11px] text-white/50">
                    <span className="truncate pr-2">Host: {p.hostName}</span>
                    <span className="shrink-0 font-mono tabular-nums">
                      {formatDuration(p.positionSec)}
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          )
        )}

        {opsTab === "chats" && (
          !stats || stats.recentChats.length === 0 ? (
            <p className="text-xs text-white/45">No human chat messages yet.</p>
          ) : (
            <ul className="divide-y divide-white/[0.06] text-xs">
              {stats.recentChats.map((c) => (
                <li key={c.id} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex items-center justify-between text-[11px] text-white/50">
                    <span className="inline-flex items-center gap-1.5">
                      <ChatCircle className="h-3.5 w-3.5 text-[#FF5C93]" weight="fill" />
                      <strong className="text-[#FFB3CD]">{c.displayName}</strong>
                      <span className="text-white/35">in</span>
                      <span className="font-mono text-white/75">{c.partyCode}</span>
                    </span>
                    <span className="font-mono tabular-nums">
                      {formatRelative(c.createdAt)}
                    </span>
                  </div>
                  <p className="mt-1 pl-5 text-white/85">{c.body}</p>
                </li>
              ))}
            </ul>
          )
        )}
      </section>
    </div>
  );
}

function MetricTile({
  icon,
  label,
  value,
  detail,
  accent = false,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  detail: string;
  accent?: boolean;
}) {
  return (
    <div
      className={`relative overflow-hidden rounded-3xl border p-5 backdrop-blur-xl ${
        accent
          ? "border-[#FF5C93]/30 bg-gradient-to-b from-[#FF5C93]/[0.11] to-[#14101f]/75"
          : "border-white/10 bg-[#14101f]/65"
      }`}
    >
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-white/50">
          {label}
        </span>
        <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-white/[0.06]">
          {icon}
        </span>
      </div>
      <div className="mt-3 text-3xl font-extrabold tracking-tight text-white tabular-nums">
        {value}
      </div>
      {detail ? (
        <div className="mt-1 truncate text-[11px] text-white/50">{detail}</div>
      ) : null}
    </div>
  );
}
