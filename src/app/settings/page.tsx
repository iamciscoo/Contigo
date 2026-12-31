"use client";

import { useEffect, useState, type FormEvent } from "react";
import { CheckCircle, WarningCircle } from "@phosphor-icons/react";
import { AppShell } from "@/components/AppShell";
import {
  loadLocalProfile,
  saveLocalProfile,
  type LocalProfile,
} from "@/lib/client-id";

interface HealthState {
  databaseConfigured: boolean;
  databaseReachable: boolean;
  tmdbConfigured: boolean;
  supabaseRealtimeConfigured: boolean;
}

export default function SettingsPage() {
  const [profile, setProfile] = useState<LocalProfile>({
    clientId: "",
    displayName: "",
    subtitleLang: "en",
  });
  const [saved, setSaved] = useState(false);
  const [health, setHealth] = useState<HealthState | null>(null);

  useEffect(() => {
    setProfile(loadLocalProfile());
    fetch("/api/health")
      .then((r) => r.json())
      .then((d) => setHealth(d))
      .catch(() => {});
  }, []);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const updated = saveLocalProfile(profile);
    setProfile(updated);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-2xl space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Settings
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Configure your watch-party display name, subtitles, and check server connections.
          </p>
        </div>

        <form
          onSubmit={onSubmit}
          className="space-y-4 rounded-2xl border border-white/[0.07] bg-[#101c26] p-6"
        >
          <div className="space-y-2">
            <label
              htmlFor="displayName"
              className="block text-xs font-semibold text-slate-200"
            >
              Display Name
            </label>
            <input
              id="displayName"
              type="text"
              maxLength={32}
              value={profile.displayName}
              onChange={(e) =>
                setProfile((p) => ({ ...p, displayName: e.target.value }))
              }
              className="h-11 w-full rounded-xl border border-white/10 bg-[#0b151e] px-3.5 text-sm text-white focus:border-[#2bf0e3] focus:outline-none"
            />
          </div>

          <div className="space-y-2">
            <label
              htmlFor="subtitleLang"
              className="block text-xs font-semibold text-slate-200"
            >
              Default Subtitles (BeamCube `sub` parameter)
            </label>
            <select
              id="subtitleLang"
              value={profile.subtitleLang}
              onChange={(e) =>
                setProfile((p) => ({ ...p, subtitleLang: e.target.value }))
              }
              className="h-11 w-full rounded-xl border border-white/10 bg-[#0b151e] px-3.5 text-sm text-white focus:border-[#2bf0e3] focus:outline-none"
            >
              <option value="en">English (en)</option>
              <option value="es">Spanish (es)</option>
              <option value="fr">French (fr)</option>
              <option value="de">German (de)</option>
              <option value="pt">Portuguese (pt)</option>
              <option value="off">Subtitles Off (off)</option>
            </select>
          </div>

          <div className="flex items-center gap-3 pt-2">
            <button
              type="submit"
              className="inline-flex h-10 items-center rounded-full bg-[#2bf0e3] px-5 text-xs font-bold text-[#071519] hover:bg-[#53f7ec]"
            >
              Save Profile
            </button>
            {saved && (
              <span className="text-xs font-medium text-[#2bf0e3]">Saved</span>
            )}
          </div>
        </form>

        <section className="space-y-3 rounded-2xl border border-white/[0.07] bg-[#101c26] p-6">
          <h2 className="text-sm font-semibold text-white">
            System Connections
          </h2>
          {health ? (
            <ul className="space-y-2.5 text-xs">
              <StatusRow
                label="PostgreSQL Database"
                ok={health.databaseReachable}
                detail={
                  health.databaseReachable
                    ? "Connected via DATABASE_URL"
                    : health.databaseConfigured
                      ? "Configured, but server unreachable (start `npm run db:up`)"
                      : "DATABASE_URL missing"
                }
              />
              <StatusRow
                label="TMDB Metadata API"
                ok={health.tmdbConfigured}
                detail={
                  health.tmdbConfigured
                    ? "Configured"
                    : "Set TMDB_READ_ACCESS_TOKEN or TMDB_API_KEY in .env.local"
                }
              />
              <StatusRow
                label="Realtime Sync Transport"
                ok={health.supabaseRealtimeConfigured || health.databaseReachable}
                detail={
                  health.supabaseRealtimeConfigured
                    ? "Supabase Realtime Broadcast + Presence (Vercel-ready)"
                    : "Local Postgres LISTEN/NOTIFY SSE (add NEXT_PUBLIC_SUPABASE_* for Vercel)"
                }
              />
            </ul>
          ) : (
            <p className="text-xs text-slate-400">Checking system health…</p>
          )}
        </section>
      </div>
    </AppShell>
  );
}

function StatusRow({
  label,
  ok,
  detail,
}: {
  label: string;
  ok: boolean;
  detail: string;
}) {
  return (
    <li className="flex items-start justify-between gap-4 rounded-xl bg-[#0b151e] px-3.5 py-3">
      <div>
        <p className="font-semibold text-white">{label}</p>
        <p className="mt-0.5 text-slate-400">{detail}</p>
      </div>
      {ok ? (
        <CheckCircle size={18} weight="fill" className="shrink-0 text-[#2bf0e3]" />
      ) : (
        <WarningCircle size={18} weight="fill" className="shrink-0 text-amber-400" />
      )}
    </li>
  );
}
