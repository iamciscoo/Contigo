"use client";

import { useEffect, useState, type FormEvent } from "react";
import { CheckCircle, WarningCircle } from "@phosphor-icons/react";
import { AppShell } from "@/components/AppShell";
import { GlassSelect } from "@/components/GlassSelect";
import {
  loadLocalProfile,
  saveLocalProfile,
  type LocalProfile,
} from "@/lib/client-id";

interface HealthState {
  storageBackend?: "appwrite" | "postgres" | "none";
  databaseConfigured: boolean;
  databaseReachable: boolean;
  tmdbConfigured: boolean;
  appwriteRealtimeConfigured?: boolean;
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
    const updated = saveLocalProfile({
      ...profile,
      nameCustomized: true,
    });
    setProfile(updated);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-2xl space-y-6 px-4 sm:px-6">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-white">
            Settings
          </h1>
          <p className="mt-1 text-xs text-white/55">
            Set your display name, default subtitles, and inspect live
            connections.
          </p>
        </div>

        <form
          onSubmit={onSubmit}
          className="glass-panel space-y-4 rounded-3xl p-6"
        >
          <div className="space-y-2">
            <label
              htmlFor="displayName"
              className="block text-xs font-semibold text-white/85"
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
              className="h-11 w-full rounded-full border border-white/15 bg-black/40 px-4 text-base text-white focus:border-white/40 focus:outline-none sm:text-sm"
            />
          </div>

          <div className="space-y-2">
            <label
              htmlFor="subtitleLang"
              className="block text-xs font-semibold text-white/85"
            >
              Default Subtitles (BeamCube sub parameter)
            </label>
            <GlassSelect
              id="subtitleLang"
              value={profile.subtitleLang}
              ariaLabel="Default subtitles language"
              className="w-full"
              onChange={(v) => setProfile((p) => ({ ...p, subtitleLang: v }))}
              options={[
                { value: "en", label: "English (en)" },
                { value: "es", label: "Spanish (es)" },
                { value: "fr", label: "French (fr)" },
                { value: "de", label: "German (de)" },
                { value: "pt", label: "Portuguese (pt)" },
                { value: "off", label: "Subtitles Off (off)" },
              ]}
            />
          </div>

          <div className="flex items-center gap-3 pt-2">
            <button
              type="submit"
              className="btn-tactile inline-flex h-10 items-center rounded-full bg-white px-6 text-xs font-bold text-[#07070b] hover:bg-white/90"
            >
              Save Profile
            </button>
            {saved && (
              <span className="text-xs font-semibold text-[#FF5C93]">
                Saved
              </span>
            )}
          </div>
        </form>

        <section className="glass-panel space-y-3 rounded-3xl p-6">
          <h2 className="text-sm font-semibold text-white">
            System Connections
          </h2>
          {health ? (
            <ul className="space-y-2.5 text-xs">
              <StatusRow
                label={
                  health.storageBackend === "appwrite"
                    ? "Appwrite Database"
                    : "PostgreSQL Database"
                }
                ok={health.databaseReachable}
                detail={
                  health.storageBackend === "appwrite"
                    ? health.databaseReachable
                      ? "Connected to Appwrite Cloud Databases"
                      : "Appwrite configured, but database not reachable (run npm run appwrite:setup)"
                    : health.databaseReachable
                      ? "Connected via DATABASE_URL"
                      : health.databaseConfigured
                        ? "Configured, but server unreachable (start Docker Desktop and run npm run db:up)"
                        : "Set Appwrite credentials or DATABASE_URL"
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
                ok={
                  Boolean(health.appwriteRealtimeConfigured) ||
                  health.supabaseRealtimeConfigured ||
                  health.databaseReachable
                }
                detail={
                  health.appwriteRealtimeConfigured
                    ? "Appwrite Realtime WebSockets (Appwrite Sites ready)"
                    : health.supabaseRealtimeConfigured
                      ? "Supabase Realtime Broadcast"
                      : "Local Postgres LISTEN/NOTIFY SSE (add NEXT_PUBLIC_APPWRITE_* for Appwrite Cloud)"
                }
              />
            </ul>
          ) : (
            <p className="text-xs text-white/55">Checking system health...</p>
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
    <li className="flex items-start justify-between gap-4 rounded-2xl bg-black/35 px-4 py-3">
      <div>
        <p className="font-semibold text-white">{label}</p>
        <p className="mt-0.5 text-white/55">{detail}</p>
      </div>
      {ok ? (
        <CheckCircle
          size={18}
          weight="fill"
          className="shrink-0 text-[#FF5C93]"
        />
      ) : (
        <WarningCircle
          size={18}
          weight="fill"
          className="shrink-0 text-amber-400"
        />
      )}
    </li>
  );
}
