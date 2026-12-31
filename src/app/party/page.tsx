"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import {
  ArrowRight,
  CheckCircle,
  MagnifyingGlass,
  UsersThree,
  WarningCircle,
} from "@phosphor-icons/react";
import { AppShell } from "@/components/AppShell";
import { loadLocalProfile, loadTabSessionId } from "@/lib/client-id";
import { formatClock } from "@/lib/sync";
import type {
  BeamCubeAvailability,
  MediaItem,
  MediaType,
  PartyState,
} from "@/lib/types";

interface PartyRow extends PartyState {
  activeCount: number;
}

export default function WatchPartyHubPage() {
  const router = useRouter();
  const [joinCode, setJoinCode] = useState("");
  const [parties, setParties] = useState<PartyRow[]>([]);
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

  useEffect(() => {
    fetch("/api/parties")
      .then((r) => r.json())
      .then((d) => setParties(d.parties ?? []))
      .catch(() => {});
  }, []);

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
    setCreating(true);
    setError(null);
    try {
      const profile = loadLocalProfile();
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
  }

  function handleJoin(e: FormEvent) {
    e.preventDefault();
    const cleaned = joinCode.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (cleaned) router.push(`/party/${cleaned}`);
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
      <div className="space-y-8">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Watch Party Hub
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Start a synchronized room for two or more people, or join a friend with their room code.
          </p>
        </div>

        {error && (
          <div className="flex items-center gap-2 rounded-2xl border border-rose-500/30 bg-rose-950/30 px-4 py-3 text-sm text-rose-200">
            <WarningCircle size={18} weight="fill" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {/* Join Existing Room */}
          <form
            onSubmit={handleJoin}
            className="flex flex-col justify-between rounded-[22px] border border-white/[0.07] bg-[#101c26] p-6"
          >
            <div>
              <h2 className="text-base font-semibold text-white">
                Join a Watch Party
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                Enter the 6-character code shared by your friend to sync right into their playback.
              </p>
              <div className="mt-5 flex gap-2.5">
                <input
                  type="text"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="e.g. K7M9XP"
                  maxLength={12}
                  aria-label="Room code"
                  className="h-11 flex-1 rounded-xl border border-white/10 bg-[#0b151e] px-4 font-mono text-sm uppercase tracking-widest text-white placeholder:tracking-normal placeholder:text-slate-500 focus:border-[#2bf0e3] focus:outline-none"
                />
                <button
                  type="submit"
                  className="inline-flex h-11 items-center gap-2 rounded-full bg-[#2bf0e3] px-5 text-xs font-bold text-[#071519] hover:bg-[#53f7ec]"
                >
                  <span>Join Room</span>
                  <ArrowRight size={15} weight="bold" />
                </button>
              </div>
            </div>
          </form>

          {/* Direct Launch by TMDB ID + BeamCube Availability Check */}
          <div className="rounded-[22px] border border-white/[0.07] bg-[#101c26] p-6">
            <h2 className="text-base font-semibold text-white">
              Start by TMDB ID (Direct BeamCube)
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Works immediately even before adding a TMDB API key — checks your BeamCube server directly.
            </p>

            <div className="mt-4 flex flex-wrap items-end gap-2.5">
              <div>
                <label className="mb-1 block text-[11px] text-slate-400">
                  Kind
                </label>
                <select
                  value={mediaType}
                  onChange={(e) =>
                    setMediaType(e.target.value === "tv" ? "tv" : "movie")
                  }
                  className="h-10 rounded-xl border border-white/10 bg-[#0b151e] px-3 py-0 text-xs leading-none text-white"
                >
                  <option value="movie">Movie</option>
                  <option value="tv">Series</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] text-slate-400">
                  TMDB ID
                </label>
                <input
                  type="number"
                  min={1}
                  value={tmdbId}
                  onChange={(e) => setTmdbId(e.target.value)}
                  className="h-10 w-28 rounded-xl border border-white/10 bg-[#0b151e] px-3 text-xs text-white"
                />
              </div>

              {mediaType === "tv" && (
                <>
                  <div>
                    <label className="mb-1 block text-[11px] text-slate-400">
                      Season
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={season}
                      onChange={(e) => setSeason(e.target.value)}
                      className="h-10 w-16 rounded-xl border border-white/10 bg-[#0b151e] px-2.5 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-slate-400">
                      Episode
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={episode}
                      onChange={(e) => setEpisode(e.target.value)}
                      className="h-10 w-16 rounded-xl border border-white/10 bg-[#0b151e] px-2.5 text-xs text-white"
                    />
                  </div>
                </>
              )}

              <button
                type="button"
                onClick={verifyBeamCube}
                disabled={checking}
                className="h-10 rounded-full border border-white/10 bg-[#162735] px-4 text-xs font-semibold text-white hover:bg-[#1e3345]"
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
                    title: availability?.available ? availability.title : undefined,
                    season: Number(season) || 1,
                    episode: Number(episode) || 1,
                  });
                }}
                className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#2bf0e3] px-4 text-xs font-bold text-[#071519] hover:bg-[#53f7ec]"
              >
                <UsersThree size={15} weight="fill" />
                <span>{creating ? "Starting..." : "Create Room"}</span>
              </button>
            </div>

            {availability && (
              <div
                className={`mt-3 flex items-center gap-2 rounded-xl px-3 py-2 text-xs ${
                  availability.available
                    ? "bg-[#112d35] text-[#2bf0e3]"
                    : "bg-amber-950/50 text-amber-200"
                }`}
              >
                {availability.available ? (
                  <>
                    <CheckCircle size={15} weight="fill" />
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

        {/* Search TMDB to start a party */}
        <section className="space-y-4 rounded-[22px] border border-white/[0.07] bg-[#101c26] p-6">
          <h2 className="text-base font-semibold text-white">
            Find a Movie or Series via TMDB
          </h2>
          <form onSubmit={handleSearch} className="flex gap-2.5">
            <div className="relative flex-1">
              <MagnifyingGlass
                size={16}
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search Fight Club, Breaking Bad, Dune..."
                className="h-11 w-full rounded-xl border border-white/10 bg-[#0b151e] pl-10 pr-4 text-xs text-white focus:border-[#2bf0e3] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="h-11 rounded-full bg-[#172b38] px-5 text-xs font-semibold text-white hover:bg-[#1e3848]"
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
                  className="flex items-center justify-between rounded-xl border border-white/[0.07] bg-[#0c161f] px-3.5 py-3 text-left transition hover:border-[#2bf0e3]/45"
                >
                  <div className="min-w-0 pr-3">
                    <p className="truncate text-xs font-semibold text-white">
                      {item.title}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {item.mediaType === "tv" ? "Series" : "Movie"} ·{" "}
                      {item.releaseYear || "—"}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-full bg-[#2bf0e3] px-3 py-1 text-[11px] font-bold text-[#071519]">
                    Start
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Recent Watch Parties */}
        <section className="space-y-3">
          <h2 className="text-base font-semibold text-white">Recent Rooms</h2>
          {parties.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/10 bg-[#0d1720] p-6 text-xs text-slate-400">
              No watch parties created yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {parties.map((room) => (
                <Link
                  key={room.code}
                  href={`/party/${room.code}`}
                  className="flex items-center justify-between rounded-2xl border border-white/[0.07] bg-[#101c26] p-4 transition hover:border-[#2bf0e3]/45"
                >
                  <div className="min-w-0 pr-3">
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-[#132d36] px-2 py-0.5 font-mono text-xs font-bold text-[#2bf0e3]">
                        {room.code}
                      </span>
                      <span className="text-xs text-slate-400">
                        {room.activeCount} online
                      </span>
                    </div>
                    <p className="mt-2 truncate text-sm font-semibold text-white">
                      {room.title}
                    </p>
                    <p className="text-xs text-slate-400">
                      Host: {room.hostName} ·{" "}
                      {room.isPlaying ? "Playing" : "Paused"} at{" "}
                      {formatClock(room.positionSec)}
                    </p>
                  </div>
                  <ArrowRight size={17} className="shrink-0 text-slate-400" />
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
