"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import {
  ArrowRight,
  CheckCircle,
  LockSimple,
  MagnifyingGlass,
  UserCircle,
  UsersThree,
  WarningCircle,
} from "@phosphor-icons/react";
import { AppShell } from "@/components/AppShell";
import { CouplesRoulette } from "@/components/CouplesRoulette";
import { DisplayNameModal } from "@/components/DisplayNameModal";
import { GlassSelect } from "@/components/GlassSelect";
import {
  hasCustomDisplayName,
  isDefaultDisplayName,
  loadLocalProfile,
  loadTabSessionId,
  saveLocalProfile,
  type LocalProfile,
} from "@/lib/client-id";
import type {
  BeamCubeAvailability,
  MediaItem,
  MediaType,
} from "@/lib/types";

export default function WatchPartyHubPage() {
  const router = useRouter();
  const [joinCode, setJoinCode] = useState("");
  const [mediaType, setMediaType] = useState<MediaType>("movie");
  const [tmdbId, setTmdbId] = useState("550");
  const [season, setSeason] = useState("1");
  const [episode, setEpisode] = useState("1");
  const [availability, setAvailability] = useState<BeamCubeAvailability | null>(
    null
  );
  const [checking, setChecking] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<MediaItem[]>([]);
  const [displayNameInput, setDisplayNameInput] = useState("");
  const [nameSavedHint, setNameSavedHint] = useState(false);
  const [pendingAction, setPendingAction] = useState<
    ((profile: LocalProfile) => void) | null
  >(null);

  useEffect(() => {
    const p = loadLocalProfile();
    setDisplayNameInput(isDefaultDisplayName(p.displayName) ? "" : p.displayName);
  }, []);

  function commitInlineName(): LocalProfile | null {
    const current = loadLocalProfile();
    const typed = displayNameInput.trim().slice(0, 32);
    if (typed.length >= 2 && !isDefaultDisplayName(typed)) {
      const saved = saveLocalProfile({
        ...current,
        displayName: typed,
        nameCustomized: true,
      });
      setNameSavedHint(true);
      setTimeout(() => setNameSavedHint(false), 1800);
      return saved;
    }
    if (hasCustomDisplayName(current)) {
      return current;
    }
    return null;
  }

  function runWithDisplayName(action: (profile: LocalProfile) => void) {
    const ready = commitInlineName();
    if (ready) {
      action(ready);
      return;
    }
    setPendingAction(() => action);
  }

  async function verifyBeamCube() {
    const id = Number(tmdbId);
    if (!Number.isInteger(id) || id <= 0) return;
    setChecking(true);
    setAvailability(null);
    try {
      const res = await fetch(
        `/api/beamcube/check?type=${mediaType}&id=${id}&season=${Number(season) || 1}&episode=${Number(episode) || 1}`
      );
      setAvailability(await res.json());
    } finally {
      setChecking(false);
    }
  }

  async function createParty(params: {
    mediaType: MediaType;
    tmdbId: number;
    title?: string;
    posterPath?: string | null;
    backdropPath?: string | null;
    season?: number;
    episode?: number;
  }) {
    runWithDisplayName(async (profile) => {
      setCreating(true);
      setError(null);
      try {
        const res = await fetch("/api/parties", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...params,
            clientId: loadTabSessionId(),
            displayName: profile.displayName,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error ?? "Failed to create watch party.");
          return;
        }
        router.push(`/party/${data.party.code}`);
      } catch {
        setError("Network error while creating party.");
      } finally {
        setCreating(false);
      }
    });
  }

  function handleJoin(e: FormEvent) {
    e.preventDefault();
    const cleaned = joinCode.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!cleaned) return;
    runWithDisplayName(() => {
      router.push(`/party/${cleaned}`);
    });
  }

  async function handleSearch(e: FormEvent) {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    const res = await fetch(
      `/api/tmdb/search?q=${encodeURIComponent(searchQuery.trim())}`
    );
    const data = await res.json();
    setSearchResults(data.results ?? []);
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-[1520px] space-y-8 px-4 sm:px-6 lg:px-12">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight text-white">
              Watch Party
            </h1>
            <p className="mt-1 text-xs text-white/60">
              Everyone presses Play to begin together. Any pause stops
              immediately for the whole room, and resuming continues right where
              you stopped.
            </p>
          </div>
          <span className="glass-pill inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-medium text-white/80">
            <LockSimple size={14} weight="fill" className="text-[#FF5C93]" />
            <span>Private rooms by invite code only</span>
          </span>
        </div>

        {error && (
          <div className="flex items-center gap-2 rounded-2xl border border-rose-500/35 bg-rose-950/40 px-4 py-3 text-sm text-rose-100">
            <WarningCircle size={18} weight="fill" />
            <span>{error}</span>
          </div>
        )}

        {/* Saved Browser Display Name Banner */}
        <div className="glass-panel flex flex-col justify-between gap-3 rounded-3xl border-[#FF5C93]/25 p-5 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#FF5C93]/18 text-[#FF5C93]">
              <UserCircle size={22} weight="fill" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-white">
                Your Watch Party Name
              </h2>
              <p className="text-xs text-white/60">
                Saved in this browser so you appear with your real name in every
                room.
              </p>
            </div>
          </div>

          <div className="flex w-full items-center gap-2 sm:w-auto">
            <input
              type="text"
              maxLength={32}
              value={displayNameInput}
              onChange={(e) => setDisplayNameInput(e.target.value)}
              onBlur={() => {
                commitInlineName();
              }}
              placeholder="Enter your name (e.g. Cisco)"
              aria-label="Your display name"
              className="h-11 min-w-0 flex-1 rounded-full border border-[#302741] bg-[#14101e]/90 px-4 text-base text-white placeholder:text-white/40 focus:border-[#FF5C93]/70 focus:outline-none sm:w-56 sm:text-sm"
            />
            <button
              type="button"
              onClick={() => {
                const saved = commitInlineName();
                if (!saved) {
                  setPendingAction(() => () => {});
                }
              }}
              className="btn-tactile h-11 shrink-0 rounded-full bg-white/12 px-4 text-xs font-semibold text-white hover:bg-white/20"
            >
              {nameSavedHint ? "Saved!" : "Save"}
            </button>
          </div>
        </div>

        <DisplayNameModal
          open={pendingAction !== null}
          title="Set your name before entering"
          subtitle="Pick a display name instead of a default viewer number. Contigo saves it in your browser automatically."
          confirmLabel="Save & Continue"
          onClose={() => setPendingAction(null)}
          onConfirm={(updated) => {
            setDisplayNameInput(updated.displayName);
            const next = pendingAction;
            setPendingAction(null);
            next?.(updated);
          }}
        />

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {/* Join Room by Private Code */}
          <form
            onSubmit={handleJoin}
            className="glass-panel flex flex-col justify-between rounded-3xl p-6"
          >
            <div>
              <h2 className="text-base font-semibold text-white">
                Join with Invite Code
              </h2>
              <p className="mt-1 text-xs text-white/60">
                Enter the 6-character code shared by your friend to join their
                private room.
              </p>
              <div className="mt-5 flex flex-col gap-3 sm:flex-row">
                <input
                  type="text"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="e.g. K7M9XP"
                  maxLength={12}
                  aria-label="Room code"
                  className="h-[52px] w-full min-w-0 rounded-full border border-[#302741] bg-[#14101e]/95 px-5 font-mono text-lg font-semibold uppercase tracking-[0.2em] text-white placeholder:font-normal placeholder:tracking-normal placeholder:text-white/40 focus:border-[#FF5C93] focus:outline-none sm:h-12 sm:flex-1 sm:text-base"
                />
                <button
                  type="submit"
                  className="btn-tactile inline-flex h-12 w-full shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-white px-6 text-sm font-bold text-[#07070b] hover:bg-white/90 sm:w-auto sm:text-xs"
                >
                  <span>Join Room</span>
                  <ArrowRight size={15} weight="bold" />
                </button>
              </div>
            </div>
          </form>

          {/* Direct BeamCube Launch */}
          <div className="glass-panel rounded-3xl p-6">
            <h2 className="text-base font-semibold text-white">
              Start by TMDB ID (Direct BeamCube)
            </h2>
            <p className="mt-1 text-xs text-white/60">
              Verify stream availability directly on your BeamCube server and
              open a private synchronized room.
            </p>

            <div className="mt-4 flex flex-wrap items-end gap-2.5">
              <div>
                <label className="mb-1.5 block text-[11px] font-medium text-white/60">
                  Kind
                </label>
                <GlassSelect
                  value={mediaType}
                  ariaLabel="Media kind"
                  onChange={(v) => setMediaType(v === "tv" ? "tv" : "movie")}
                  options={[
                    { value: "movie", label: "Movie" },
                    { value: "tv", label: "Series" },
                  ]}
                />
              </div>

              <div>
                <label className="mb-1.5 block text-[11px] font-medium text-white/60">
                  TMDB ID
                </label>
                <input
                  type="number"
                  min={1}
                  value={tmdbId}
                  onChange={(e) => setTmdbId(e.target.value)}
                  className="h-10 w-28 rounded-full border border-[#302741] bg-[#181322]/90 px-4 text-base text-white focus:border-[#FF5C93]/60 focus:outline-none sm:text-xs"
                />
              </div>

              {mediaType === "tv" && (
                <>
                  <div>
                    <label className="mb-1.5 block text-[11px] font-medium text-white/60">
                      Season
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={season}
                      onChange={(e) => setSeason(e.target.value)}
                      className="h-10 w-18 rounded-full border border-[#302741] bg-[#181322]/90 px-2.5 text-center text-base text-white focus:border-[#FF5C93]/60 focus:outline-none sm:w-16 sm:text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-[11px] font-medium text-white/60">
                      Episode
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={episode}
                      onChange={(e) => setEpisode(e.target.value)}
                      className="h-10 w-18 rounded-full border border-[#302741] bg-[#181322]/90 px-2.5 text-center text-base text-white focus:border-[#FF5C93]/60 focus:outline-none sm:w-16 sm:text-xs"
                    />
                  </div>
                </>
              )}

              <button
                type="button"
                onClick={verifyBeamCube}
                disabled={checking}
                className="btn-tactile h-10 rounded-full border border-[#302741] bg-white/[0.08] px-4 text-xs font-semibold text-white hover:bg-white/15"
              >
                {checking ? "Checking..." : "Check Stream"}
              </button>

              <button
                type="button"
                disabled={creating}
                onClick={() => {
                  const id = Number(tmdbId);
                  if (!Number.isInteger(id) || id <= 0) return;
                  createParty({
                    mediaType,
                    tmdbId: id,
                    title: availability?.available
                      ? availability.title
                      : undefined,
                    season: Number(season) || 1,
                    episode: Number(episode) || 1,
                  });
                }}
                className="btn-tactile inline-flex h-10 items-center gap-1.5 rounded-full bg-white px-5 text-xs font-bold text-[#07070b] hover:bg-white/90"
              >
                <UsersThree size={15} weight="fill" />
                <span>{creating ? "Starting..." : "Create Room"}</span>
              </button>
            </div>

            {availability && (
              <div
                className={`mt-3 flex items-center gap-2 rounded-2xl px-3.5 py-2 text-xs ${
                  availability.available
                    ? "bg-[#FF5C93]/12 text-[#ffb3cd]"
                    : "bg-amber-950/60 text-amber-200"
                }`}
              >
                {availability.available ? (
                  <>
                    <CheckCircle
                      size={15}
                      weight="fill"
                      className="text-[#FF5C93]"
                    />
                    <span>
                      Available: <strong>{availability.title}</strong> (
                      {availability.year})
                      {availability.quality ? ` · ${availability.quality}` : ""}
                    </span>
                  </>
                ) : (
                  <>
                    <WarningCircle size={15} weight="fill" />
                    <span>
                      {availability.error ?? "Title not found on BeamCube."}
                    </span>
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Tonight's Pick: 2-tap Couple's Roulette */}
        <CouplesRoulette creating={creating} onStartParty={createParty} />

        {/* Search TMDB to Start a Private Party */}
        <section className="glass-panel space-y-4 rounded-3xl p-6">
          <h2 className="text-base font-semibold text-white">
            Find a Movie or Series via TMDB
          </h2>
          <form onSubmit={handleSearch} className="flex gap-2.5">
            <div className="relative min-w-0 flex-1">
              <MagnifyingGlass
                size={16}
                className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-white/45"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search Fight Club, Breaking Bad, Dune..."
                className="h-11 w-full rounded-full border border-[#302741] bg-[#14101e]/90 pl-11 pr-4 text-base text-white placeholder:text-white/45 focus:border-[#FF5C93]/60 focus:outline-none sm:text-xs"
              />
            </div>
            <button
              type="submit"
              className="btn-tactile h-11 shrink-0 rounded-full bg-white/12 px-5 text-xs font-semibold text-white hover:bg-white/20"
            >
              Search
            </button>
          </form>

          {searchResults.length > 0 && (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {searchResults.slice(0, 9).map((item) => (
                <button
                  key={`${item.mediaType}:${item.id}`}
                  type="button"
                  onClick={() =>
                    createParty({
                      mediaType: item.mediaType,
                      tmdbId: item.id,
                      title: item.title,
                      posterPath: item.posterPath,
                      backdropPath: item.backdropPath,
                      season: 1,
                      episode: 1,
                    })
                  }
                  className="btn-tactile flex items-center justify-between rounded-2xl border border-[#302741] bg-[#14101e]/75 px-4 py-3 text-left hover:border-white/25"
                >
                  <div className="min-w-0 pr-3">
                    <p className="truncate text-xs font-semibold text-white">
                      {item.title}
                    </p>
                    <p className="text-[11px] text-white/55">
                      {item.mediaType === "tv" ? "Series" : "Movie"}
                      {item.releaseYear ? ` · ${item.releaseYear}` : ""}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-full bg-white px-3 py-1 text-[11px] font-bold text-[#07070b]">
                    Start
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
