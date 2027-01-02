"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowClockwise,
  ArrowSquareOut,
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
      <div className="rr-block mx-auto max-w-md rounded-2xl border border-white/10 bg-white/[0.04] p-6 text-center">
        <Lock className="mx-auto mb-3 h-7 w-7 text-[#FF5C93]" />
        <h1 className="text-lg font-bold text-white">Admin Not Configured</h1>
        <p className="mt-2 text-sm text-white/65">
          Set an `ADMIN_PASSWORD` (at least 8 characters) in your server environment to enable the live `/admin` panel.
        </p>
      </div>
    );
  }

  if (!authed) {
    return (
      <div className="rr-block mx-auto max-w-md rounded-2xl border border-white/10 bg-white/[0.04] p-6 backdrop-blur-md">
        <div className="mb-4 flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FF5C93]/15 text-[#FF5C93]">
            <Lock className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-white">Contigo Admin</h1>
            <p className="text-xs text-white/60">Enter your server admin password</p>
          </div>
        </div>
        <form onSubmit={handleLogin} className="space-y-3">
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Admin password"
            autoComplete="current-password"
            required
            className="w-full rounded-xl border border-white/15 bg-black/40 px-4 py-3 text-base text-white placeholder:text-white/40 focus:border-[#FF5C93] focus:outline-none"
          />
          {authError ? (
            <p className="text-xs text-[#ff8ab4]">{authError}</p>
          ) : null}
          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-[#FF5C93] px-4 py-3 text-sm font-semibold text-white transition-[background-color,transform] duration-150 ease-out hover:bg-[#ff4685] active:scale-[0.97] disabled:opacity-60"
          >
            {submitting ? "Signing in..." : "Unlock Dashboard"}
          </button>
        </form>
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
      {/* Command Header */}
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 bg-white/[0.03] px-5 py-4 backdrop-blur-md">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <span className="relative flex h-2.5 w-2.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400/75" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-400" />
            </span>
            <h1 className="text-xl font-extrabold tracking-tight text-white sm:text-2xl">
              Contigo Operations
            </h1>
          </div>
          <p className="text-xs text-white/55">
            Live titles, traffic, and Watch Party telemetry. Refreshes every 30s
            {stats ? ` (updated ${formatRelative(stats.generatedAt)})` : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {stats?.analyticsUrl ? (
            <a
              href={stats.analyticsUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full border border-[#FF5C93]/40 bg-[#FF5C93]/15 px-3.5 py-2 text-xs font-semibold text-[#FFB3CD] transition-[background-color,border-color,transform] duration-150 ease-out hover:bg-[#FF5C93]/25 active:scale-[0.97]"
            >
              <ChartBar className="h-3.5 w-3.5" weight="bold" />
              Umami Dashboard
              <ArrowSquareOut className="h-3 w-3" />
            </a>
          ) : null}
          <button
            type="button"
            onClick={loadStats}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3.5 py-2 text-xs font-medium text-white transition-[background-color,transform] duration-150 ease-out hover:bg-white/12 active:scale-[0.97]"
          >
            <ArrowClockwise className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.04] px-3.5 py-2 text-xs font-medium text-white/75 transition-[background-color,color,transform] duration-150 ease-out hover:bg-white/10 hover:text-white active:scale-[0.97]"
          >
            <SignOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </header>

      {error ? (
        <div className="rounded-xl border border-red-400/30 bg-red-500/10 p-4 text-sm text-red-200">
          {error}
        </div>
      ) : null}

      {/* Top 4 KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          icon={<Pulse className="h-4 w-4 text-[#FF5C93]" weight="bold" />}
          label="Live Visitors (5m)"
          value={t ? `${t.online5m}` : s ? `${s.activeParticipants}` : "..."}
          sub={
            s
              ? `${s.activeParticipants} in ${s.activeRooms} active ${s.activeRooms === 1 ? "room" : "rooms"}`
              : ""
          }
        />
        <StatCard
          icon={<Eye className="h-4 w-4 text-[#FF5C93]" weight="bold" />}
          label="24h Traffic"
          value={t ? `${t.pageviews24h}` : "..."}
          sub={
            t
              ? `${t.visitors24h} unique visitors${t.avgTtfbMs ? ` | ${t.avgTtfbMs}ms TTFB` : ""}`
              : "Umami DB unavailable"
          }
        />
        <StatCard
          icon={<Users className="h-4 w-4 text-[#FF5C93]" />}
          label="Watch Parties"
          value={s ? `${s.totalParties}` : "..."}
          sub={s ? `${s.parties24h} created in last 24h` : ""}
        />
        <StatCard
          icon={<Clock className="h-4 w-4 text-[#FF5C93]" />}
          label="Tracked Watch Time"
          value={s ? `${s.totalWatchHours}h` : "..."}
          sub={s ? `${s.uniqueViewers} viewers | ${s.totalFavorites} saved` : ""}
        />
      </div>

      {/* Primary Two-Column Layout: Actual Titles Viewed + Live Readable Stream */}
      <div className="grid gap-5 xl:grid-cols-12">
        <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 xl:col-span-7">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-bold text-white">
                <FilmSlate className="h-4 w-4 text-[#FF5C93]" weight="fill" />
                Most Viewed Movies &amp; Shows (24h)
              </h2>
              <p className="mt-0.5 text-[11px] text-white/50">
                Resolved directly from live page traffic (watch + details combined)
              </p>
            </div>
            {t && t.topReferrers.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5">
                {t.topReferrers.slice(0, 3).map((ref) => (
                  <span
                    key={ref.domain}
                    className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-0.5 text-[11px] text-white/75"
                  >
                    <Globe className="h-3 w-3 text-[#FF5C93]" />
                    {ref.domain}
                    <strong className="font-mono text-white">{ref.visitors}</strong>
                  </span>
                ))}
              </div>
            ) : null}
          </div>

          {!stats || stats.viewedTitles.length === 0 ? (
            <p className="rounded-xl border border-dashed border-white/10 p-6 text-center text-sm text-white/50">
              No movie or series views recorded in the last 24 hours yet.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {stats.viewedTitles.map((item, idx) => {
                const barPct = Math.max(
                  6,
                  Math.round((item.uniqueVisitors / maxViewedVisitors) * 100)
                );
                const href = buildTitleHref(item.mediaType, item.tmdbId, item.title);
                const posterUrl = item.posterPath
                  ? `https://image.tmdb.org/t/p/w185${item.posterPath}`
                  : null;

                return (
                  <li
                    key={`${item.mediaType}-${item.tmdbId}`}
                    className="group relative overflow-hidden rounded-xl border border-white/[0.07] bg-white/[0.02] p-2.5 transition-[border-color,background-color] duration-150 hover:border-white/15 hover:bg-white/[0.04]"
                  >
                    <div
                      className="pointer-events-none absolute inset-y-0 left-0 bg-gradient-to-r from-[#FF5C93]/14 to-transparent"
                      style={{ width: `${barPct}%` }}
                    />
                    <div className="relative flex items-center gap-3">
                      <span className="w-5 shrink-0 text-center font-mono text-xs font-bold text-white/40 tabular-nums">
                        {idx + 1}
                      </span>

                      <Link
                        href={href}
                        prefetch={false}
                        className="relative h-12 w-8 shrink-0 overflow-hidden rounded-md border border-white/10 bg-white/[0.06]"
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
                            className="truncate text-sm font-semibold text-white hover:text-[#FFB3CD]"
                          >
                            {item.title}
                          </Link>
                          <span className="shrink-0 rounded-md bg-white/[0.08] px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-white/70">
                            {item.mediaType === "tv" ? "Series" : "Movie"}
                          </span>
                          {item.releaseYear ? (
                            <span className="hidden shrink-0 text-[11px] text-white/45 sm:inline">
                              {item.releaseYear}
                            </span>
                          ) : null}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-white/55">
                          <span className="inline-flex items-center gap-1 text-[#FFB3CD]">
                            <Play className="h-3 w-3" weight="fill" />
                            {item.watchViews} watch
                          </span>
                          <span>|</span>
                          <span>{item.detailViews} details</span>
                          <Link
                            href={buildWatchHref(item.mediaType, item.tmdbId, item.title)}
                            prefetch={false}
                            className="ml-auto hidden text-white/45 hover:text-white sm:inline"
                          >
                            Open player
                          </Link>
                        </div>
                      </div>

                      <div className="shrink-0 text-right tabular-nums">
                        <div className="text-sm font-bold text-white">
                          {item.uniqueVisitors}
                        </div>
                        <div className="text-[10px] text-white/45">
                          {item.uniqueVisitors === 1 ? "visitor" : "visitors"}
                        </div>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Live Readable Title Feed */}
        <section className="flex flex-col rounded-2xl border border-white/10 bg-white/[0.03] p-5 xl:col-span-5">
          <div className="mb-4">
            <h2 className="flex items-center gap-2 text-sm font-bold text-white">
              <Pulse className="h-4 w-4 text-[#FF5C93]" weight="bold" />
              Live Title Feed
            </h2>
            <p className="mt-0.5 text-[11px] text-white/50">
              Latest movies and series visitors are opening right now
            </p>
          </div>

          {!stats || stats.recentViews.length === 0 ? (
            <p className="rounded-xl border border-dashed border-white/10 p-6 text-center text-sm text-white/50">
              Waiting for incoming movie or show views.
            </p>
          ) : (
            <ul className="divide-y divide-white/[0.06] overflow-y-auto pr-1 xl:max-h-[540px]">
              {stats.recentViews.map((ev, i) => (
                <li
                  key={`${ev.createdAt}-${ev.tmdbId}-${i}`}
                  className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0"
                >
                  <span
                    className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      ev.kind === "watch"
                        ? "bg-[#FF5C93]/20 text-[#FFB3CD]"
                        : "bg-white/10 text-white/75"
                    }`}
                  >
                    {ev.kind === "watch" ? "Watch" : "Info"}
                  </span>
                  <div className="min-w-0 flex-1">
                    <Link
                      href={buildTitleHref(ev.mediaType, ev.tmdbId, ev.title)}
                      prefetch={false}
                      className="block truncate text-xs font-semibold text-white hover:text-[#FFB3CD]"
                    >
                      {ev.title}
                    </Link>
                    <p className="text-[10px] text-white/45">
                      {ev.mediaType === "tv" ? "Series" : "Movie"}
                      {ev.referrer ? ` via ${ev.referrer}` : ""}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-[11px] text-white/45 tabular-nums">
                    {formatRelative(ev.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Live Active Watch Rooms */}
      <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-sm font-bold text-white">
            <Users className="h-4 w-4 text-[#FF5C93]" />
            Live Active Watch Rooms
          </h2>
          <span className="rounded-full bg-white/[0.07] px-2.5 py-0.5 font-mono text-xs font-semibold text-white/80 tabular-nums">
            {stats?.activeRooms.length ?? 0} live
          </span>
        </div>

        {!stats || stats.activeRooms.length === 0 ? (
          <p className="text-sm text-white/50">
            No active Watch Party rooms in the last 4 minutes.
          </p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {stats.activeRooms.map((r) => (
              <div
                key={r.code}
                className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <Link
                    href={`/party/${r.code}`}
                    prefetch={false}
                    className="font-mono text-xs font-bold text-[#FFB3CD] hover:underline"
                  >
                    {r.code}
                  </Link>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      r.isPlaying
                        ? "bg-emerald-500/15 text-emerald-300"
                        : "bg-white/10 text-white/70"
                    }`}
                  >
                    {r.isPlaying ? "Playing" : r.started ? "Paused" : "Lobby"}
                  </span>
                </div>
                <p className="mt-1.5 truncate text-sm font-semibold text-white">
                  {r.title}
                </p>
                <div className="mt-2 flex items-center justify-between text-[11px] text-white/55">
                  <span className="truncate pr-2">
                    <strong className="text-white">{r.activeCount}</strong> ({r.members})
                  </span>
                  <span className="shrink-0 font-mono tabular-nums">
                    {formatDuration(r.positionSec)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Secondary Tabbed Operations Panel */}
      <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-full border border-white/10 bg-black/30 p-1">
            {(
              [
                {
                  id: "progress",
                  label: "Saved Watch Progress",
                  count: stats?.topTitles.length ?? 0,
                },
                {
                  id: "parties",
                  label: "Recent Watch Parties",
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
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.97] ${
                    active
                      ? "bg-[#FF5C93] text-white"
                      : "text-white/65 hover:text-white"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.2 font-mono text-[10px] tabular-nums ${
                      active ? "bg-black/20 text-white" : "bg-white/10 text-white/60"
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
            <p className="text-sm text-white/50">No watch progress recorded yet.</p>
          ) : (
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {stats.topTitles.map((item) => (
                <Link
                  key={`${item.mediaType}-${item.tmdbId}`}
                  href={buildTitleHref(item.mediaType, item.tmdbId, item.title)}
                  prefetch={false}
                  className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.07] bg-white/[0.02] px-3.5 py-2.5 transition-[border-color,background-color] duration-150 hover:border-white/15 hover:bg-white/[0.05]"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-white">
                      {item.title}
                    </p>
                    <p className="text-[11px] text-white/45">
                      {item.mediaType === "tv" ? "Series" : "Movie"}
                    </p>
                  </div>
                  <div className="shrink-0 text-right font-mono text-[11px] text-white/75 tabular-nums">
                    <div>{item.watchers} saved</div>
                    <div className="text-white/45">avg {item.avgMinutes}m</div>
                  </div>
                </Link>
              ))}
            </div>
          )
        )}

        {opsTab === "parties" && (
          !stats || stats.recentParties.length === 0 ? (
            <p className="text-sm text-white/50">No rooms created yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/10 text-white/50">
                  <tr>
                    <th className="py-2 pr-3">Code</th>
                    <th className="py-2 pr-3">Title</th>
                    <th className="py-2 pr-3">Host</th>
                    <th className="py-2 pr-3">Position</th>
                    <th className="py-2">Created</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {stats.recentParties.map((p) => (
                    <tr key={p.code}>
                      <td className="py-2.5 pr-3 font-mono font-semibold text-[#FFB3CD]">
                        {p.code}
                      </td>
                      <td className="py-2.5 pr-3 text-white">{p.title}</td>
                      <td className="py-2.5 pr-3 text-white/75">{p.hostName}</td>
                      <td className="py-2.5 pr-3 font-mono text-white/75 tabular-nums">
                        {formatDuration(p.positionSec)}
                      </td>
                      <td className="py-2.5 text-white/55 tabular-nums">
                        {formatRelative(p.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}

        {opsTab === "chats" && (
          !stats || stats.recentChats.length === 0 ? (
            <p className="text-sm text-white/50">No human chat messages yet.</p>
          ) : (
            <ul className="divide-y divide-white/[0.06] text-xs">
              {stats.recentChats.map((c) => (
                <li key={c.id} className="py-2.5 first:pt-0 last:pb-0">
                  <div className="flex items-center justify-between text-[11px] text-white/50">
                    <span className="inline-flex items-center gap-1.5">
                      <ChatCircle className="h-3.5 w-3.5 text-[#FF5C93]" />
                      <strong className="text-[#FFB3CD]">{c.displayName}</strong> in{" "}
                      <span className="font-mono">{c.partyCode}</span>
                    </span>
                    <span className="tabular-nums">{formatRelative(c.createdAt)}</span>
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

function StatCard({
  icon,
  label,
  value,
  sub,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub: string;
}) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
      <div className="flex items-center justify-between text-xs text-white/60">
        <span>{label}</span>
        {icon}
      </div>
      <div className="mt-2 text-2xl font-extrabold tracking-tight text-white tabular-nums">
        {value}
      </div>
      {sub ? <div className="mt-0.5 text-[11px] text-white/50">{sub}</div> : null}
    </div>
  );
}
