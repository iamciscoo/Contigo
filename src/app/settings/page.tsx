"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  Check,
  CheckCircle,
  CloudArrowUp,
  Copy,
  DeviceMobile,
  DownloadSimple,
  Export,
  Key,
  LinkSimple,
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
  readLocalFavorites,
  readLocalProgress,
  writeLocalFavorites,
  writeLocalProgress,
} from "@/lib/local-library";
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
  const [generatedPasscode, setGeneratedPasscode] = useState<string | null>(null);
  const [copiedPasscode, setCopiedPasscode] = useState(false);
  const [linkInput, setLinkInput] = useState("");
  const [syncBusy, setSyncBusy] = useState(false);
  const [syncStatus, setSyncStatus] = useState<{
    kind: "ok" | "err";
    text: string;
  } | null>(null);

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

  async function handleGeneratePasscode() {
    setSyncBusy(true);
    setSyncStatus(null);
    try {
      const current = loadLocalProfile();
      const res = await fetch("/api/sync-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create",
          clientId: current.clientId,
          displayName: current.displayName,
          subtitleLang: current.subtitleLang,
          progress: readLocalProgress(),
          favorites: readLocalFavorites(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSyncStatus({
          kind: "err",
          text: data.error ?? "Could not create sync passcode.",
        });
        return;
      }
      const updated = saveLocalProfile({ ...current, syncLinked: true });
      setProfile(updated);
      setGeneratedPasscode(data.passcode);
      setSyncStatus({
        kind: "ok",
        text: `Backed up ${data.syncedProgressCount} Continue Watching & ${data.syncedFavoritesCount} My List items. Save these 6 words to link another device.`,
      });
    } catch {
      setSyncStatus({
        kind: "err",
        text: "Network error while generating passcode.",
      });
    } finally {
      setSyncBusy(false);
    }
  }

  async function handleLinkPasscode(e: FormEvent) {
    e.preventDefault();
    if (!linkInput.trim()) return;
    setSyncBusy(true);
    setSyncStatus(null);
    try {
      const current = loadLocalProfile();
      const res = await fetch("/api/sync-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "link",
          passcode: linkInput,
          progress: readLocalProgress(),
          favorites: readLocalFavorites(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSyncStatus({
          kind: "err",
          text: data.error ?? "Could not link passcode.",
        });
        return;
      }
      const linked = saveLocalProfile({
        clientId: data.clientId,
        displayName: data.displayName || current.displayName,
        subtitleLang: data.subtitleLang || current.subtitleLang,
        nameCustomized: true,
        syncLinked: true,
      });
      setProfile(linked);
      if (Array.isArray(data.progress)) writeLocalProgress(data.progress);
      if (Array.isArray(data.favorites)) writeLocalFavorites(data.favorites);
      try {
        window.sessionStorage.removeItem("contigo.libSynced.v1");
      } catch {
        // Ignore storage errors.
      }
      setLinkInput("");
      setSyncStatus({
        kind: "ok",
        text: `Device linked! Loaded ${data.progress?.length ?? 0} Continue Watching & ${data.favorites?.length ?? 0} My List items.`,
      });
    } catch {
      setSyncStatus({
        kind: "err",
        text: "Network error while linking device.",
      });
    } finally {
      setSyncBusy(false);
    }
  }

  async function copyPasscode() {
    if (!generatedPasscode) return;
    try {
      await navigator.clipboard.writeText(generatedPasscode);
      setCopiedPasscode(true);
      setTimeout(() => setCopiedPasscode(false), 2000);
    } catch {
      // Ignore clipboard failures.
    }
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

        {/* Optional Cross-Device Sync (6-Word Passcode Backup) */}
        <section className="glass-panel space-y-4 rounded-3xl p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#FF5C93]/15 text-[#FF5C93]">
                <Key size={20} weight="fill" />
              </span>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-bold text-white">
                    Cross-Device Sync Passcode
                  </h2>
                  {profile.syncLinked && (
                    <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                      Synced
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-white/60">
                  Sync Continue Watching and My List between your phone and
                  laptop with a private 6-word passcode. No email or account
                  required.
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={syncBusy}
              onClick={handleGeneratePasscode}
              className="btn-tactile inline-flex h-10 shrink-0 items-center gap-2 rounded-full bg-white px-4 text-xs font-bold text-[#07070b] hover:bg-white/90 disabled:opacity-60"
            >
              <CloudArrowUp size={15} weight="bold" className="text-[#FF5C93]" />
              <span>
                {syncBusy
                  ? "Syncing..."
                  : generatedPasscode
                    ? "New 6-Word Code"
                    : "Generate Backup Code"}
              </span>
            </button>
          </div>

          {generatedPasscode && (
            <div className="popover-enter flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#FF5C93]/40 bg-[#FF5C93]/12 p-4">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#ffb3cd]">
                  Your 6-Word Sync Passcode (save this once)
                </p>
                <p className="mt-1 break-all font-mono text-sm font-bold text-white sm:text-base">
                  {generatedPasscode}
                </p>
              </div>
              <button
                type="button"
                onClick={copyPasscode}
                className="btn-tactile inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-white px-4 text-xs font-bold text-[#07070b] hover:bg-white/90"
              >
                {copiedPasscode ? (
                  <Check size={14} weight="bold" className="text-[#FF5C93]" />
                ) : (
                  <Copy size={14} weight="bold" />
                )}
                <span>{copiedPasscode ? "Copied" : "Copy"}</span>
              </button>
            </div>
          )}

          <form
            onSubmit={handleLinkPasscode}
            className="flex flex-col gap-2.5 border-t border-white/[0.08] pt-4 sm:flex-row"
          >
            <input
              type="text"
              value={linkInput}
              onChange={(e) => setLinkInput(e.target.value)}
              placeholder="Paste your 6-word code here..."
              aria-label="Enter 6-word sync passcode"
              className="h-12 min-h-[48px] w-full rounded-full border border-white/15 bg-black/40 px-4 font-mono text-base text-white placeholder:font-sans placeholder:text-white/45 focus:border-[#FF5C93]/70 focus:outline-none sm:h-11 sm:min-h-0 sm:min-w-0 sm:flex-1 sm:text-xs"
            />
            <button
              type="submit"
              disabled={syncBusy || !linkInput.trim()}
              className="btn-tactile inline-flex h-12 shrink-0 items-center justify-center gap-1.5 rounded-full border border-[#FF5C93]/40 bg-[#FF5C93]/18 px-5 text-xs font-semibold text-[#ffb3cd] hover:bg-[#FF5C93]/28 disabled:opacity-50 sm:h-11"
            >
              <LinkSimple size={15} weight="bold" />
              <span>Link Device</span>
            </button>
          </form>

          {syncStatus && (
            <p
              className={`text-xs font-medium ${
                syncStatus.kind === "ok" ? "text-[#ffb3cd]" : "text-amber-300"
              }`}
            >
              {syncStatus.text}
            </p>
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
