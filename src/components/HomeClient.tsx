"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  Info,
  Play,
  UsersThree,
  WarningCircle,
} from "@phosphor-icons/react";
import { AppShell } from "./AppShell";
import { MediaCard } from "./MediaCard";
import { loadLocalProfile, loadTabSessionId } from "@/lib/client-id";
import { formatClock } from "@/lib/sync";
import type {
  FavoriteItem,
  HomeCatalog,
  MediaItem,
  MediaType,
  PartyState,
  WatchProgressItem,
} from "@/lib/types";

interface ActivePartySummary extends PartyState {
  activeCount: number;
}

export function HomeClient({ catalog }: { catalog: HomeCatalog }) {
  const router = useRouter();
  const [progress, setProgress] = useState<WatchProgressItem[]>([]);
  const [parties, setParties] = useState<ActivePartySummary[]>([]);
  const [favorites, setFavorites] = useState<Set<string>>(new Set());
  const [busyId, setBusyId] = useState<string | null>(null);
  const [partyError, setPartyError] = useState<string | null>(null);
  const [quickId, setQuickId] = useState("550");
  const [quickType, setQuickType] = useState<MediaType>("movie");
  const [quickSeason, setQuickSeason] = useState("1");
  const [quickEpisode, setQuickEpisode] = useState("1");

  useEffect(() => {
    const profile = loadLocalProfile();
    fetch(`/api/progress?clientId=${encodeURIComponent(profile.clientId)}`)
      .then((r) => r.json())
      .then((d) => setProgress(d.items ?? []))
      .catch(() => {});

    fetch(`/api/favorites?clientId=${encodeURIComponent(profile.clientId)}`)
      .then((r) => r.json())
      .then((d) => {
        const items = (d.items ?? []) as FavoriteItem[];
        setFavorites(
          new Set(items.map((f) => `${f.mediaType}:${f.tmdbId}`))
        );
      })
      .catch(() => {});

    fetch("/api/parties")
      .then((r) => r.json())
      .then((d) => setParties(d.parties ?? []))
      .catch(() => {});
  }, []);

  async function startParty(params: {
    mediaType: MediaType;
    tmdbId: number;
    title?: string;
    posterPath?: string | null;
    backdropPath?: string | null;
    season?: number;
    episode?: number;
    positionSec?: number;
  }) {
    const key = `${params.mediaType}:${params.tmdbId}`;
    setBusyId(key);
    setPartyError(null);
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
        setPartyError(data.error ?? "Could not create watch party.");
        return;
      }
      router.push(`/party/${data.party.code}`);
    } catch {
      setPartyError("Network error while creating watch party.");
    } finally {
      setBusyId(null);
    }
  }

  async function toggleFavorite(item: MediaItem) {
    const profile = loadLocalProfile();
    const key = `${item.mediaType}:${item.id}`;
    const res = await fetch("/api/favorites", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        clientId: profile.clientId,
        mediaType: item.mediaType,
        tmdbId: item.id,
        title: item.title,
        posterPath: item.posterPath,
        backdropPath: item.backdropPath,
        voteAverage: item.voteAverage,
        releaseYear: item.releaseYear,
      }),
    });
    if (!res.ok) return;
    const data = await res.json();
    setFavorites((prev) => {
      const next = new Set(prev);
      if (data.favorited) next.add(key);
      else next.delete(key);
      return next;
    });
  }

  const hero = catalog.hero;
  const heroBackdrop = hero?.backdropPath
    ? `https://image.tmdb.org/t/p/w1280${hero.backdropPath}`
    : null;

  // Continue Watching bento mirrors the screenshot: up to 5 cards on left (2 + 3) + 1 large spotlight on right.
  const featuredContinue = progress[0] ?? null;
  const topContinue = progress.slice(1, 3);
  const bottomContinue = progress.slice(3, 6);

  return (
    <AppShell>
      <div className="space-y-8">
        {partyError && (
          <div className="flex items-center gap-3 rounded-2xl border border-rose-500/30 bg-rose-950/30 px-4 py-3 text-sm text-rose-200">
            <WarningCircle size={18} weight="fill" className="shrink-0" />
            <span>{partyError}</span>
          </div>
        )}

        {/* Top row: Hero Spotlight + Categories Card (matching Nexify reference) */}
        <section className="grid grid-cols-1 gap-5 xl:grid-cols-[1fr_340px]">
          {hero ? (
            <div className="relative min-h-[340px] overflow-hidden rounded-[22px] border border-white/[0.07] bg-[#101c26]">
              {heroBackdrop && (
                <Image
                  src={heroBackdrop}
                  alt={hero.title}
                  fill
                  priority
                  sizes="(max-width: 1280px) 100vw, 72vw"
                  className="object-cover object-center"
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-r from-[#091219]/95 via-[#091219]/65 to-[#091219]/15" />
              <div className="absolute inset-0 bg-gradient-to-t from-[#091219]/90 via-transparent to-transparent" />

              <span className="absolute right-5 top-5 rounded-full border border-white/15 bg-black/45 px-3.5 py-1.5 text-xs font-medium text-white backdrop-blur-md">
                Trending Movie
              </span>

              <div className="relative z-10 flex h-full max-w-[540px] flex-col justify-end p-6 sm:p-8">
                <div className="mb-3 flex flex-wrap gap-2">
                  {catalog.heroGenres.map((genre) => (
                    <span
                      key={genre}
                      className="rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-medium text-slate-100 backdrop-blur-md"
                    >
                      {genre}
                    </span>
                  ))}
                </div>

                <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl lg:text-[42px] lg:leading-[1.1]">
                  {hero.title}
                </h1>
                <p className="mt-3 line-clamp-3 text-sm leading-relaxed text-slate-200/90">
                  {hero.overview}
                </p>

                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    disabled={busyId === `${hero.mediaType}:${hero.id}`}
                    onClick={() =>
                      startParty({
                        mediaType: hero.mediaType,
                        tmdbId: hero.id,
                        title: hero.title,
                        posterPath: hero.posterPath,
                        backdropPath: hero.backdropPath,
                      })
                    }
                    className="inline-flex h-12 items-center gap-2.5 whitespace-nowrap rounded-full bg-[#2bf0e3] px-6 text-sm font-bold text-[#071519] shadow-[0_8px_28px_rgba(43,240,227,0.32)] transition hover:bg-[#53f7ec] active:scale-[0.98] disabled:opacity-60"
                  >
                    <Play size={16} weight="fill" />
                    <span>
                      {busyId === `${hero.mediaType}:${hero.id}`
                        ? "Creating Room..."
                        : "Watch Together"}
                    </span>
                  </button>

                  <Link
                    href={`/title/${hero.mediaType}/${hero.id}`}
                    className="inline-flex h-12 items-center gap-2 whitespace-nowrap rounded-full border border-white/15 bg-white/10 px-6 text-sm font-semibold text-white backdrop-blur-md transition hover:bg-white/18"
                  >
                    <Info size={16} />
                    <span>Details</span>
                  </Link>
                </div>
              </div>
            </div>
          ) : (
            <div className="relative flex min-h-[340px] flex-col justify-between overflow-hidden rounded-[22px] border border-[#2bf0e3]/25 bg-gradient-to-br from-[#102530] via-[#0d1923] to-[#0b131b] p-6 sm:p-8">
              <div>
                <span className="inline-flex items-center gap-2 rounded-full border border-[#2bf0e3]/35 bg-[#112a33] px-3 py-1 text-xs font-semibold text-[#2bf0e3]">
                  BeamCube Ready · TMDB Key Pending
                </span>
                <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
                  Watch together in tight sync
                </h1>
                <p className="mt-2 max-w-[54ch] text-sm leading-relaxed text-slate-300">
                  Add <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-xs text-[#2bf0e3]">TMDB_READ_ACCESS_TOKEN</code> or{" "}
                  <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-xs text-[#2bf0e3]">TMDB_API_KEY</code> in{" "}
                  <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-xs text-white">.env.local</code> to load trending movies, posters, and search. You can already launch a synced BeamCube Watch Party by TMDB ID right now:
                </p>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const parsed = Number(quickId);
                  if (!Number.isInteger(parsed) || parsed <= 0) return;
                  startParty({
                    mediaType: quickType,
                    tmdbId: parsed,
                    season: Number(quickSeason) || 1,
                    episode: Number(quickEpisode) || 1,
                  });
                }}
                className="mt-6 flex flex-wrap items-end gap-3"
              >
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Type
                  </label>
                  <select
                    value={quickType}
                    onChange={(e) =>
                      setQuickType(e.target.value === "tv" ? "tv" : "movie")
                    }
                    className="h-11 rounded-xl border border-white/10 bg-[#0b151d] px-3 py-0 text-sm leading-none text-white focus:border-[#2bf0e3] focus:outline-none"
                  >
                    <option value="movie">Movie</option>
                    <option value="tv">Series</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    TMDB ID (e.g. 550 or 1396)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={quickId}
                    onChange={(e) => setQuickId(e.target.value)}
                    className="h-11 w-40 rounded-xl border border-white/10 bg-[#0b151d] px-3 text-sm text-white focus:border-[#2bf0e3] focus:outline-none"
                  />
                </div>

                {quickType === "tv" && (
                  <>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-300">
                        Season
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={quickSeason}
                        onChange={(e) => setQuickSeason(e.target.value)}
                        className="h-11 w-20 rounded-xl border border-white/10 bg-[#0b151d] px-3 text-sm text-white focus:border-[#2bf0e3] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-300">
                        Episode
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={quickEpisode}
                        onChange={(e) => setQuickEpisode(e.target.value)}
                        className="h-11 w-20 rounded-xl border border-white/10 bg-[#0b151d] px-3 text-sm text-white focus:border-[#2bf0e3] focus:outline-none"
                      />
                    </div>
                  </>
                )}

                <button
                  type="submit"
                  disabled={busyId !== null}
                  className="inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-full bg-[#2bf0e3] px-5 text-sm font-bold text-[#071519] transition hover:bg-[#53f7ec] active:scale-[0.98]"
                >
                  <UsersThree size={16} weight="fill" />
                  <span>Start Synced Party</span>
                </button>
              </form>
            </div>
          )}

          {/* Categories card with soft teal top aurora */}
          <div className="aurora-categories rounded-[22px] border border-white/[0.07] p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-white">Categories</h2>
              <Link
                href="/explore"
                className="text-xs font-medium text-slate-300 hover:text-[#2bf0e3]"
              >
                View all
              </Link>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {catalog.categories.map((cat) => {
                const thumb = cat.backdropPath
                  ? `https://image.tmdb.org/t/p/w500${cat.backdropPath}`
                  : null;
                return (
                  <Link
                    key={cat.id}
                    href={`/explore?type=movie&genre=${cat.id}`}
                    className="group relative flex h-[66px] items-center justify-center overflow-hidden rounded-xl border border-white/[0.08] bg-[#13222d] transition hover:border-[#2bf0e3]/50"
                  >
                    {thumb && (
                      <Image
                        src={thumb}
                        alt={cat.name}
                        fill
                        sizes="160px"
                        className="object-cover transition duration-300 group-hover:scale-105"
                      />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/45 to-black/35 group-hover:via-black/30" />
                    <span className="relative z-10 text-sm font-semibold tracking-tight text-white drop-shadow">
                      {cat.name}
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>
        </section>

        {/* Continue Watching Bento (exact layout rhythm from screenshot) */}
        <section>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-lg font-semibold text-white">
              {progress.length > 0 ? "Continue Watching" : "Active Watch Parties"}
            </h2>
            <Link
              href={progress.length > 0 ? "/continue" : "/party"}
              className="text-xs font-medium text-slate-300 hover:text-[#2bf0e3]"
            >
              View all
            </Link>
          </div>

          {progress.length > 0 ? (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              {(topContinue.length > 0 || bottomContinue.length > 0) && (
                <div className="flex flex-col gap-4 lg:col-span-7">
                  {topContinue.length > 0 && (
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      {topContinue.map((item) => (
                        <ContinueTile
                          key={`${item.mediaType}:${item.tmdbId}`}
                          item={item}
                          onResume={() =>
                            startParty({
                              mediaType: item.mediaType,
                              tmdbId: item.tmdbId,
                              title: item.title,
                              posterPath: item.posterPath,
                              backdropPath: item.backdropPath,
                              season: item.season,
                              episode: item.episode,
                              positionSec: item.positionSec,
                            })
                          }
                        />
                      ))}
                    </div>
                  )}
                  {bottomContinue.length > 0 && (
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                      {bottomContinue.map((item) => (
                        <ContinueTile
                          key={`${item.mediaType}:${item.tmdbId}`}
                          item={item}
                          compact
                          onResume={() =>
                            startParty({
                              mediaType: item.mediaType,
                              tmdbId: item.tmdbId,
                              title: item.title,
                              posterPath: item.posterPath,
                              backdropPath: item.backdropPath,
                              season: item.season,
                              episode: item.episode,
                              positionSec: item.positionSec,
                            })
                          }
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}

              {featuredContinue && (
                <div
                  className={
                    topContinue.length > 0 || bottomContinue.length > 0
                      ? "lg:col-span-5"
                      : "lg:col-span-12"
                  }
                >
                  <ContinueTile
                    item={featuredContinue}
                    large
                    onResume={() =>
                      startParty({
                        mediaType: featuredContinue.mediaType,
                        tmdbId: featuredContinue.tmdbId,
                        title: featuredContinue.title,
                        posterPath: featuredContinue.posterPath,
                        backdropPath: featuredContinue.backdropPath,
                        season: featuredContinue.season,
                        episode: featuredContinue.episode,
                        positionSec: featuredContinue.positionSec,
                      })
                    }
                  />
                </div>
              )}
            </div>
          ) : parties.length > 0 ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {parties.slice(0, 6).map((room) => (
                <Link
                  key={room.code}
                  href={`/party/${room.code}`}
                  className="group flex items-center justify-between rounded-2xl border border-white/[0.07] bg-[#101c26] p-4 transition hover:border-[#2bf0e3]/45"
                >
                  <div className="min-w-0 pr-3">
                    <div className="flex items-center gap-2">
                      <span className="rounded-md bg-[#122b34] px-2 py-0.5 font-mono text-xs font-semibold text-[#2bf0e3]">
                        {room.code}
                      </span>
                      <span className="text-xs text-slate-400">
                        {room.activeCount} watching
                      </span>
                    </div>
                    <p className="mt-2 truncate text-sm font-semibold text-white">
                      {room.title}
                    </p>
                    <p className="text-xs text-slate-400">
                      {room.mediaType === "tv"
                        ? `S${String(room.season).padStart(2, "0")}E${String(room.episode).padStart(2, "0")} · `
                        : ""}
                      {room.isPlaying ? "Playing" : "Paused"} at{" "}
                      {formatClock(room.positionSec)}
                    </p>
                  </div>
                  <ArrowRight
                    size={18}
                    className="shrink-0 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-[#2bf0e3]"
                  />
                </Link>
              ))}
            </div>
          ) : (
            <div className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-dashed border-white/10 bg-[#0d1720] p-6 sm:flex-row sm:items-center">
              <div>
                <p className="text-sm font-semibold text-white">
                  No recent sessions yet
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Start any movie or series watch party — your progress and live rooms appear here automatically.
                </p>
              </div>
              <Link
                href="/party"
                className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-full bg-[#2bf0e3] px-5 text-xs font-bold text-[#071519] hover:bg-[#53f7ec]"
              >
                <UsersThree size={15} weight="fill" />
                <span>Open Watch Party Hub</span>
              </Link>
            </div>
          )}
        </section>

        {/* You Might Like (Trending Movies) */}
        {catalog.trendingMovies.length > 0 && (
          <section>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-white">
                You Might Like
              </h2>
              <Link
                href="/explore?type=movie"
                className="text-xs font-medium text-slate-300 hover:text-[#2bf0e3]"
              >
                View all
              </Link>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {catalog.trendingMovies.slice(0, 8).map((item) => (
                <MediaCard
                  key={`movie:${item.id}`}
                  item={item}
                  favorited={favorites.has(`movie:${item.id}`)}
                  creatingParty={busyId === `movie:${item.id}`}
                  onStartParty={(m) =>
                    startParty({
                      mediaType: m.mediaType,
                      tmdbId: m.id,
                      title: m.title,
                      posterPath: m.posterPath,
                      backdropPath: m.backdropPath,
                    })
                  }
                  onToggleFavorite={toggleFavorite}
                />
              ))}
            </div>
          </section>
        )}

        {/* Trending Series */}
        {catalog.trendingSeries.length > 0 && (
          <section>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-white">
                Trending Series
              </h2>
              <Link
                href="/explore?type=tv"
                className="text-xs font-medium text-slate-300 hover:text-[#2bf0e3]"
              >
                View all
              </Link>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {catalog.trendingSeries.slice(0, 8).map((item) => (
                <MediaCard
                  key={`tv:${item.id}`}
                  item={item}
                  favorited={favorites.has(`tv:${item.id}`)}
                  creatingParty={busyId === `tv:${item.id}`}
                  onStartParty={(m) =>
                    startParty({
                      mediaType: "tv",
                      tmdbId: m.id,
                      title: m.title,
                      posterPath: m.posterPath,
                      backdropPath: m.backdropPath,
                      season: 1,
                      episode: 1,
                    })
                  }
                  onToggleFavorite={toggleFavorite}
                />
              ))}
            </div>
          </section>
        )}
      </div>
    </AppShell>
  );
}

function ContinueTile({
  item,
  compact = false,
  large = false,
  onResume,
}: {
  item: WatchProgressItem;
  compact?: boolean;
  large?: boolean;
  onResume: () => void;
}) {
  const imageSrc = item.backdropPath
    ? `https://image.tmdb.org/t/p/w780${item.backdropPath}`
    : item.posterPath
      ? `https://image.tmdb.org/t/p/w500${item.posterPath}`
      : null;

  const pct =
    item.durationSec > 0
      ? Math.min(100, Math.max(4, (item.positionSec / item.durationSec) * 100))
      : 15;

  return (
    <button
      type="button"
      onClick={onResume}
      className={`group relative flex w-full flex-col justify-between overflow-hidden rounded-2xl border border-white/[0.07] bg-[#101c26] text-left transition hover:border-[#2bf0e3]/45 ${
        large
          ? "h-full min-h-[280px] p-5"
          : compact
            ? "aspect-[16/11] p-3.5"
            : "aspect-[16/9] p-4"
      }`}
    >
      {imageSrc && (
        <Image
          src={imageSrc}
          alt={item.title}
          fill
          sizes={large ? "(max-width: 1024px) 100vw, 40vw" : "320px"}
          className="object-cover transition duration-300 group-hover:scale-[1.04]"
        />
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-[#081017]/95 via-[#081017]/30 to-black/25" />

      <div className="relative z-10 flex items-start justify-between gap-2">
        <div>
          <p
            className={`font-bold text-white drop-shadow ${
              large ? "text-xl" : "line-clamp-1 text-sm"
            }`}
          >
            {item.title}
          </p>
          {item.mediaType === "tv" && (
            <span className="text-[11px] font-medium text-[#2bf0e3]">
              S{String(item.season).padStart(2, "0")} · E
              {String(item.episode).padStart(2, "0")}
            </span>
          )}
        </div>
        <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#2bf0e3] text-[#071519] opacity-0 shadow-lg transition group-hover:opacity-100">
          <Play size={14} weight="fill" />
        </span>
      </div>

      <div className="relative z-10 mt-auto w-full pt-8">
        <div className="mb-1.5 flex items-center justify-between font-mono text-[11px] text-slate-200/90">
          <span>{formatClock(item.positionSec)}</span>
          <span>
            {item.durationSec > 0 ? formatClock(item.durationSec) : "Resume"}
          </span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/20">
          <div
            className="h-full rounded-full bg-[#2bf0e3]"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
    </button>
  );
}
