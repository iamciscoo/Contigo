"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowClockwise,
  ArrowSquareOut,
  ChartBar,
  ChatCircle,
  Clock,
  FilmSlate,
  Heart,
  Lock,
  Pulse,
  SignOut,
  Users,
} from "@phosphor-icons/react";

interface AdminStats {
  generatedAt: string;
  analyticsUrl: string | null;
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
    mediaType: string;
    tmdbId: number;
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
      setError("Network error while loading stats.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authed) return;
    loadStats();
    const timer = setInterval(loadStats, 30_000);
    return () => clearInterval(timer);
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
      <div className="mx-auto max-w-md rounded-2xl border border-white/10 bg-white/[0.04] p-6 text-center">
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
            className="w-full rounded-xl bg-[#FF5C93] px-4 py-3 text-sm font-semibold text-white transition active:scale-[0.98] disabled:opacity-60"
          >
            {submitting ? "Signing in..." : "Unlock Dashboard"}
          </button>
        </form>
      </div>
    );
  }

  const s = stats?.summary;

  return (
    <div className="rr-block space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-white">
            Contigo Live Operations
          </h1>
          <p className="text-xs text-white/60">
            PostgreSQL live telemetry, auto-refreshes every 30s
            {stats ? ` (updated ${formatRelative(stats.generatedAt)})` : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {stats?.analyticsUrl ? (
            <a
              href={stats.analyticsUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full border border-[#FF5C93]/40 bg-[#FF5C93]/15 px-3.5 py-2 text-xs font-semibold text-[#FFB3CD] transition hover:bg-[#FF5C93]/25"
            >
              <ChartBar className="h-3.5 w-3.5" weight="bold" />
              Umami Analytics
              <ArrowSquareOut className="h-3 w-3" />
            </a>
          ) : null}
          <button
            type="button"
            onClick={loadStats}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-medium text-white transition hover:bg-white/10 active:scale-[0.97]"
          >
            <ArrowClockwise className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-medium text-white/75 transition hover:bg-white/10"
          >
            <SignOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </div>

      {error ? (
        <div className="rounded-xl border border-red-400/30 bg-red-500/10 p-4 text-sm text-red-200">
          {error}
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard
          icon={<Pulse className="h-4 w-4 text-[#FF5C93]" weight="bold" />}
          label="Online Right Now"
          value={s ? `${s.activeParticipants}` : "..."}
          sub={s ? `${s.activeRooms} live rooms` : ""}
        />
        <StatCard
          icon={<Users className="h-4 w-4 text-[#FF5C93]" />}
          label="Watch Parties"
          value={s ? `${s.totalParties}` : "..."}
          sub={s ? `${s.parties24h} in last 24h` : ""}
        />
        <StatCard
          icon={<Clock className="h-4 w-4 text-[#FF5C93]" />}
          label="Tracked Watch Time"
          value={s ? `${s.totalWatchHours}h` : "..."}
          sub={s ? `${s.uniqueViewers} unique viewers` : ""}
        />
        <StatCard
          icon={<Heart className="h-4 w-4 text-[#FF5C93]" />}
          label="Favorites / Chats"
          value={s ? `${s.totalFavorites} / ${s.humanChats}` : "..."}
          sub={s ? `${s.totalProgress} progress rows` : ""}
        />
      </div>

      <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-bold text-white">
          <Users className="h-4 w-4 text-[#FF5C93]" />
          Live Active Watch Rooms ({stats?.activeRooms.length ?? 0})
        </h2>
        {!stats || stats.activeRooms.length === 0 ? (
          <p className="text-sm text-white/55">No active Watch Party rooms in the last 4 minutes.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/10 text-white/50">
                <tr>
                  <th className="py-2 pr-3">Room</th>
                  <th className="py-2 pr-3">Title</th>
                  <th className="py-2 pr-3">Viewers</th>
                  <th className="py-2 pr-3">State</th>
                  <th className="py-2">Position</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {stats.activeRooms.map((r) => (
                  <tr key={r.code}>
                    <td className="py-2.5 pr-3 font-mono font-semibold text-[#FFB3CD]">
                      <Link href={`/party/${r.code}`} prefetch={false} className="hover:underline">
                        {r.code}
                      </Link>
                    </td>
                    <td className="py-2.5 pr-3 text-white">
                      {r.title}{" "}
                      <span className="text-white/45">({r.mediaType})</span>
                    </td>
                    <td className="py-2.5 pr-3 text-white/80">
                      <span className="font-semibold text-white">{r.activeCount}</span>{" "}
                      <span className="text-white/50">({r.members})</span>
                    </td>
                    <td className="py-2.5 pr-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          r.isPlaying
                            ? "bg-emerald-500/15 text-emerald-300"
                            : "bg-white/10 text-white/70"
                        }`}
                      >
                        {r.isPlaying ? "Playing" : r.started ? "Paused" : "Lobby"}
                      </span>
                    </td>
                    <td className="py-2.5 font-mono text-white/75">
                      {formatDuration(r.positionSec)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-bold text-white">
            <FilmSlate className="h-4 w-4 text-[#FF5C93]" />
            Top Watched Titles
          </h2>
          {!stats || stats.topTitles.length === 0 ? (
            <p className="text-sm text-white/55">No watch progress recorded yet.</p>
          ) : (
            <ul className="divide-y divide-white/5 text-xs">
              {stats.topTitles.map((t) => (
                <li key={`${t.mediaType}-${t.tmdbId}`} className="flex items-center justify-between py-2">
                  <span className="truncate pr-3 text-white">
                    {t.title} <span className="text-white/45">({t.mediaType})</span>
                  </span>
                  <span className="shrink-0 font-mono text-white/70">
                    {t.watchers} views | avg {t.avgMinutes}m
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-bold text-white">
            <ChatCircle className="h-4 w-4 text-[#FF5C93]" />
            Recent Party Chat
          </h2>
          {!stats || stats.recentChats.length === 0 ? (
            <p className="text-sm text-white/55">No human chat messages yet.</p>
          ) : (
            <ul className="divide-y divide-white/5 text-xs">
              {stats.recentChats.map((c) => (
                <li key={c.id} className="py-2">
                  <div className="flex items-center justify-between text-[11px] text-white/50">
                    <span>
                      <strong className="text-[#FFB3CD]">{c.displayName}</strong> in{" "}
                      <span className="font-mono">{c.partyCode}</span>
                    </span>
                    <span>{formatRelative(c.createdAt)}</span>
                  </div>
                  <p className="mt-0.5 text-white/85">{c.body}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
        <h2 className="mb-3 text-sm font-bold text-white">Recent Watch Parties</h2>
        {!stats || stats.recentParties.length === 0 ? (
          <p className="text-sm text-white/55">No rooms created yet.</p>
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
                    <td className="py-2 pr-3 font-mono text-[#FFB3CD]">{p.code}</td>
                    <td className="py-2 pr-3 text-white">{p.title}</td>
                    <td className="py-2 pr-3 text-white/75">{p.hostName}</td>
                    <td className="py-2 pr-3 font-mono text-white/75">
                      {formatDuration(p.positionSec)}
                    </td>
                    <td className="py-2 text-white/55">{formatRelative(p.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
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
      <div className="mt-2 text-2xl font-extrabold tracking-tight text-white">
        {value}
      </div>
      {sub ? <div className="mt-0.5 text-[11px] text-white/50">{sub}</div> : null}
    </div>
  );
}
