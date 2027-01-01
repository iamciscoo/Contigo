"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  CheckCircle,
  DeviceMobile,
  DownloadSimple,
  Export,
  PlusSquare,
  WarningCircle,
} from "@phosphor-icons/react";
import { AppShell } from "@/components/AppShell";
import { ContigoLogo } from "@/components/ContigoLogo";
import { GlassSelect } from "@/components/GlassSelect";
import {
  loadLocalProfile,
  saveLocalProfile,
  type LocalProfile,
} from "@/lib/client-id";
import {
  detectInstallPlatform,
  hasNativeInstallPrompt,
  isRunningStandalone,
  subscribePwaInstall,
  triggerNativeInstall,
  type InstallPlatform,
} from "@/lib/pwa-install";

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
  const [platform, setPlatform] = useState<InstallPlatform>("desktop");
  const [installed, setInstalled] = useState(false);
  const [canNativeInstall, setCanNativeInstall] = useState(false);
  const [showInstallGuide, setShowInstallGuide] = useState(false);
  const [installNotice, setInstallNotice] = useState<string | null>(null);

  useEffect(() => {
    setProfile(loadLocalProfile());
    setPlatform(
      detectInstallPlatform(
        window.navigator.userAgent,
        window.navigator.maxTouchPoints
      )
    );
    setInstalled(isRunningStandalone());
    setCanNativeInstall(hasNativeInstallPrompt());

    const unsub = subscribePwaInstall(() => {
      setCanNativeInstall(hasNativeInstallPrompt());
      setInstalled(isRunningStandalone());
    });

    fetch("/api/health")
      .then((r) => r.json())
      .then((d) => setHealth(d))
      .catch(() => {});

    return unsub;
  }, []);

  async function handleInstallClick() {
    setInstallNotice(null);
    if (canNativeInstall) {
      const outcome = await triggerNativeInstall();
      if (outcome === "accepted") {
        setInstalled(true);
        setInstallNotice("Contigo is being added to your home screen.");
        return;
      }
      if (outcome === "dismissed") {
        setInstallNotice("Install dismissed. You can install Contigo anytime here.");
        return;
      }
    }
    setShowInstallGuide((v) => !v);
  }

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
            Install Contigo on your device, set your display name and default
            subtitles, or inspect live connections.
          </p>
        </div>

        {/* Quick Install / Add to Home Screen Card */}
        <section className="glass-panel space-y-4 rounded-3xl border-[#FF5C93]/25 p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <ContigoLogo size={46} showWordmark={false} />
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-bold text-white">Contigo App</h2>
                  <span className="rounded-full bg-[#FF5C93]/15 px-2.5 py-0.5 text-[10px] font-semibold text-[#ffb3cd]">
                    {installed ? "Installed" : "Web App"}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-white/60">
                  Add Contigo to your home screen for 1-tap launch and clean
                  full-screen viewing.
                </p>
              </div>
            </div>

            {installed ? (
              <span className="inline-flex h-10 items-center gap-1.5 rounded-full border border-[#FF5C93]/40 bg-[#FF5C93]/14 px-4 text-xs font-semibold text-[#ffb3cd]">
                <CheckCircle size={15} weight="fill" className="text-[#FF5C93]" />
                <span>Installed</span>
              </span>
            ) : (
              <button
                type="button"
                onClick={handleInstallClick}
                className="btn-tactile inline-flex h-10 items-center gap-2 rounded-full bg-white px-5 text-xs font-bold text-[#07070b] shadow-lg hover:bg-white/90"
              >
                <DownloadSimple size={15} weight="bold" className="text-[#FF5C93]" />
                <span>
                  {canNativeInstall
                    ? "Install Contigo"
                    : showInstallGuide
                      ? "Hide Steps"
                      : "Add to Home Screen"}
                </span>
              </button>
            )}
          </div>

          {installNotice && (
            <p className="text-xs font-medium text-[#ffb3cd]">{installNotice}</p>
          )}

          {!installed && showInstallGuide && (
            <div className="popover-enter space-y-2.5 rounded-2xl border border-white/10 bg-black/35 p-4 text-xs text-white/80">
              {platform === "ios" ? (
                <>
                  <p className="flex items-center gap-2 font-semibold text-white">
                    <DeviceMobile size={15} weight="fill" className="text-[#FF5C93]" />
                    <span>Add Contigo on iPhone or iPad (Safari)</span>
                  </p>
                  <ol className="space-y-2 text-white/75">
                    <li className="flex items-center gap-2.5">
                      <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/12 font-mono text-[10px] font-bold text-white">
                        1
                      </span>
                      <span className="flex flex-wrap items-center gap-1">
                        Tap the
                        <span className="inline-flex items-center gap-1 rounded-md bg-white/10 px-1.5 py-0.5 font-semibold text-white">
                          <Export size={13} weight="bold" />
                          Share
                        </span>
                        button in Safari.
                      </span>
                    </li>
                    <li className="flex items-center gap-2.5">
                      <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/12 font-mono text-[10px] font-bold text-white">
                        2
                      </span>
                      <span className="flex flex-wrap items-center gap-1">
                        Scroll down and tap
                        <span className="inline-flex items-center gap-1 rounded-md bg-white/10 px-1.5 py-0.5 font-semibold text-white">
                          <PlusSquare size={13} weight="bold" />
                          Add to Home Screen
                        </span>
                        .
                      </span>
                    </li>
                    <li className="flex items-center gap-2.5">
                      <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/12 font-mono text-[10px] font-bold text-white">
                        3
                      </span>
                      <span>
                        Confirm the name <strong className="text-white">Contigo</strong> and tap{" "}
                        <strong className="text-white">Add</strong>.
                      </span>
                    </li>
                  </ol>
                </>
              ) : platform === "android" ? (
                <>
                  <p className="flex items-center gap-2 font-semibold text-white">
                    <DeviceMobile size={15} weight="fill" className="text-[#FF5C93]" />
                    <span>Add Contigo on Android</span>
                  </p>
                  <p className="leading-relaxed text-white/70">
                    Open your browser menu (<strong className="text-white">...</strong>) and tap{" "}
                    <strong className="text-white">Install app</strong> or{" "}
                    <strong className="text-white">Add to Home screen</strong>, then confirm{" "}
                    <strong className="text-white">Contigo</strong>.
                  </p>
                </>
              ) : (
                <>
                  <p className="font-semibold text-white">Install Contigo on Desktop</p>
                  <p className="leading-relaxed text-white/70">
                    In Chrome or Edge, click the install icon on the right side of the
                    address bar. In macOS Safari, open <strong className="text-white">File</strong> and
                    choose <strong className="text-white">Add to Dock</strong> to save{" "}
                    <strong className="text-white">Contigo</strong>.
                  </p>
                </>
              )}
            </div>
          )}
        </section>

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
