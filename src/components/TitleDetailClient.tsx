"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Check,
  CheckCircle,
  Play,
  Plus,
  Star,
  UsersThree,
  WarningCircle,
} from "@phosphor-icons/react";
import { AppShell } from "./AppShell";
import { PosterCard } from "./PosterCard";
import { buildBeamCubeEmbedUrl } from "@/lib/beamcube";
import { loadLocalProfile, loadTabSessionId } from "@/lib/client-id";
import type {
  BeamCubeAvailability,
  EpisodeItem,
  MediaDetails,
  MediaType,
} from "@/lib/types";

interface TitleDetailClientProps {
  mediaType: MediaType;
  tmdbId: number;
  details: MediaDetails | null;
  initialEpisodes: EpisodeItem[];
  initialAvailability: BeamCubeAvailability;
}

export function TitleDetailClient({
  mediaType,
  tmdbId,
  details,
  initialEpisodes,
  initialAvailability,
}: TitleDetailClientProps) {
  const router = useRouter();
  const [season, setSeason] = useState(1);
  const [episode, setEpisode] = useState(1);
  const [episodes, setEpisodes] = useState<EpisodeItem[]>(initialEpisodes);
  const [availability, setAvailability] =
    useState<BeamCubeAvailability>(initialAvailability);
  const [soloPlaying, setSoloPlaying] = useState(false);
  const [creating, setCreating] = useState(false);
  const [favorited, setFavorited] = useState(false);
  const [endsAt, setEndsAt] = useState<string>("");
  const [error, setError] = useState<string | null>(null);

  const title = details?.title ?? availability.title ?? `Title #${tmdbId}`;
  const backdropUrl = details?.backdropPath
    ? `https://image.tmdb.org/t/p/w1280${details.backdropPath}`
    : null;
  const logoUrl = details?.logoPath
    ? `https://image.tmdb.org/t/p/w500${details.logoPath}`
    : null;

  useEffect(() => {
    if (details?.runtime) {
      const end = new Date(Date.now() + details.runtime * 60_000);
      setEndsAt(
        end.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
      );
    }
  }, [details?.runtime]);

  useEffect(() => {
    const profile = loadLocalProfile();
    fetch(`/api/favorites?clientId=${encodeURIComponent(profile.clientId)}`)
      .then((r) => r.json())
      .then((d) => {
        const match = (d.items ?? []).some(
          (i: { mediaType: string; tmdbId: number }) =>
            i.mediaType === mediaType && i.tmdbId === tmdbId
        );
        setFavorited(match);
      })
      .catch(() => {});
  }, [mediaType, tmdbId]);

  async function selectSeason(nextSeason: number) {
    setSeason(nextSeason);
    setEpisode(1);
    const [detailRes, checkRes] = await Promise.all([
      fetch(`/api/tmdb/details?type=tv&id=${tmdbId}&season=${nextSeason}`)
        .then((r) => r.json())
        .catch(() => ({ episodes: [] })),
      fetch(
        `/api/beamcube/check?type=tv&id=${tmdbId}&season=${nextSeason}&episode=1`
      )
        .then((r) => r.json())
        .catch(() => ({ available: false })),
    ]);
    setEpisodes(detailRes.episodes ?? []);
    setAvailability(checkRes);
  }

  async function selectEpisode(nextEp: number) {
    setEpisode(nextEp);
    const res = await fetch(
      `/api/beamcube/check?type=tv&id=${tmdbId}&season=${season}&episode=${nextEp}`
    )
      .then((r) => r.json())
      .catch(() => ({ available: false }));
    setAvailability(res);
  }

  async function launchParty(epOverride?: number) {
    setCreating(true);
    setError(null);
    try {
      const profile = loadLocalProfile();
      const res = await fetch("/api/parties", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mediaType,
          tmdbId,
          title,
          posterPath: details?.posterPath ?? null,
          backdropPath: details?.backdropPath ?? null,
          season,
          episode: epOverride ?? episode,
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
      setError("Network error while creating watch party.");
    } finally {
      setCreating(false);
    }
  }

  async function toggleFavorite() {
    const profile = loadLocalProfile();
    const res = await fetch("/api/favorites", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        clientId: profile.clientId,
        mediaType,
        tmdbId,
        title,
        posterPath: details?.posterPath ?? null,
        backdropPath: details?.backdropPath ?? null,
        voteAverage: details?.voteAverage ?? null,
        releaseYear: details?.releaseYear ?? null,
      }),
    });
    if (!res.ok) return;
    const data = await res.json();
    setFavorited(Boolean(data.favorited));
  }

  const embedUrl = buildBeamCubeEmbedUrl({
    mediaType,
    tmdbId,
    season,
    episode,
    autoplay: true,
    next: false,
    episodes: false,
    color: "95ff50",
  });

  const runtimeLabel = details?.runtime
    ? `${Math.floor(details.runtime / 60)}h ${details.runtime % 60}m`
    : null;

  return (
    <AppShell
      fullBleedTop
      showBack
      ambientBackdropPath={details?.backdropPath ?? null}
    >
      <div className="space-y-10">
        {/* Full-bleed Cinema Detail Hero */}
        <section className="relative flex min-h-[70dvh] w-full items-end overflow-hidden">
          {backdropUrl && (
            <Image
              src={backdropUrl}
              alt={title}
              fill
              priority
              sizes="100vw"
              className="hero-mask object-cover object-center"
            />
          )}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-black/75 via-black/32 to-transparent" />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/42 via-transparent to-black/25" />

          <div className="relative z-10 mx-auto w-full max-w-[1520px] px-4 pb-10 pt-28 sm:px-6 lg:px-12">
            {error && (
              <div className="mb-5 flex max-w-xl items-center gap-2 rounded-2xl border border-rose-500/35 bg-rose-950/50 px-4 py-3 text-sm text-rose-100">
                <WarningCircle size={18} weight="fill" />
                <span>{error}</span>
              </div>
            )}

            <div className="max-w-2xl">
              <div className="mb-4 flex flex-wrap items-center gap-2">
                {availability.available ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#95ff50]/15 px-3 py-1 text-xs font-semibold text-[#95ff50] ring-1 ring-[#95ff50]/35 backdrop-blur-md">
                    <CheckCircle size={13} weight="fill" />
                    {availability.quality
                      ? `${availability.quality} · Stream Ready`
                      : "Stream Ready"}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-3 py-1 text-xs font-medium text-amber-200 ring-1 ring-amber-400/30">
                    <WarningCircle size={13} weight="fill" />
                    Not indexed on BeamCube
                  </span>
                )}
                <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-medium uppercase tracking-wide text-white/85 backdrop-blur-md">
                  {mediaType === "tv" ? "Series" : "Movie"}
                </span>
              </div>

              {logoUrl ? (
                <div className="mb-4 max-w-[440px]">
                  <Image
                    src={logoUrl}
                    alt={title}
                    width={440}
                    height={160}
                    priority
                    className="max-h-28 w-auto object-contain drop-shadow-[0_10px_28px_rgba(0,0,0,0.85)] sm:max-h-36"
                  />
                </div>
              ) : (
                <h1 className="text-4xl font-extrabold tracking-tight text-white sm:text-5xl">
                  {title}
                </h1>
              )}

              {/* CineJoy-style clickable genre strip & metadata line */}
              <div className="mt-3 flex flex-wrap items-center gap-2.5 text-xs font-medium text-white/75 sm:text-sm">
                {details?.releaseYear && <span>{details.releaseYear}</span>}
                {runtimeLabel && (
                  <>
                    <span className="text-white/30">·</span>
                    <span>{runtimeLabel}</span>
                  </>
                )}
                {details && details.voteAverage > 0 && (
                  <>
                    <span className="text-white/30">·</span>
                    <span className="inline-flex items-center gap-1 font-semibold text-white">
                      <Star
                        size={13}
                        weight="fill"
                        className="text-[#95ff50]"
                      />
                      {details.voteAverage.toFixed(1)}
                    </span>
                  </>
                )}
                {details?.genres && details.genres.length > 0 && (
                  <>
                    <span className="text-white/30">·</span>
                    <span className="flex flex-wrap gap-1.5">
                      {details.genres.map((g, i) => (
                        <Link
                          key={g.id}
                          href={`/explore?type=${mediaType}&genre=${g.id}`}
                          className="transition-colors hover:text-[#95ff50]"
                        >
                          {g.name}
                          {i < details.genres.length - 1 ? "," : ""}
                        </Link>
                      ))}
                    </span>
                  </>
                )}
              </div>

              {details?.tagline && (
                <p className="mt-3 text-sm italic text-[#c9ffab]">
                  {details.tagline}
                </p>
              )}

              {details?.overview && (
                <p className="mt-3 text-sm leading-relaxed text-white/80 sm:text-[15px]">
                  {details.overview}
                </p>
              )}

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={creating}
                  onClick={() => launchParty()}
                  className="btn-tactile inline-flex h-12 items-center gap-2.5 whitespace-nowrap rounded-full bg-white px-7 text-sm font-bold text-[#07070b] shadow-xl shadow-black/40 hover:bg-white/90 disabled:opacity-60"
                >
                  <UsersThree size={17} weight="fill" />
                  <span>
                    {creating ? "Creating Party..." : "Watch Together"}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setSoloPlaying((v) => !v)}
                  className="glass-pill btn-tactile inline-flex h-12 items-center gap-2 whitespace-nowrap rounded-full px-6 text-sm font-semibold text-white hover:bg-white/14"
                >
                  <Play size={16} weight="fill" />
                  <span>{soloPlaying ? "Hide Solo Player" : "Watch Solo"}</span>
                </button>

                <button
                  type="button"
                  onClick={toggleFavorite}
                  aria-label="Toggle My List"
                  className={`glass-pill btn-tactile inline-flex h-12 w-12 items-center justify-center rounded-full ${
                    favorited
                      ? "border-[#95ff50]/50 text-[#95ff50]"
                      : "text-white hover:bg-white/14"
                  }`}
                >
                  {favorited ? (
                    <Check size={19} weight="bold" />
                  ) : (
                    <Plus size={19} weight="bold" />
                  )}
                </button>
              </div>
            </div>
          </div>
        </section>

        <div className="mx-auto max-w-[1520px] space-y-10 px-4 sm:px-6 lg:px-12">
          {soloPlaying && (
            <section className="overflow-hidden rounded-3xl border border-white/10 bg-black shadow-2xl">
              <iframe
                key={embedUrl}
                src={embedUrl}
                title={title}
                className="aspect-video w-full border-0"
                allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
                allowFullScreen
              />
            </section>
          )}

          {/* Structured CineJoy-style Specs Strip */}
          {details && (
            <section className="glass-panel grid grid-cols-2 divide-y divide-white/[0.06] overflow-hidden rounded-3xl sm:grid-cols-4 sm:divide-x sm:divide-y-0">
              <SpecCell
                label="Runtime"
                value={
                  runtimeLabel
                    ? endsAt
                      ? `${runtimeLabel} (Ends ${endsAt})`
                      : runtimeLabel
                    : "N/A"
                }
              />
              <SpecCell
                label="Release Date"
                value={details.releaseDate || details.releaseYear || "N/A"}
              />
              <SpecCell
                label="Language"
                value={details.originalLanguage || "EN"}
              />
              <SpecCell
                label="Format"
                value={
                  mediaType === "tv"
                    ? `${details.numberOfSeasons ?? 1} Seasons`
                    : "Feature Film"
                }
              />
            </section>
          )}

          {/* Episodes Selector (for TV Series) */}
          {mediaType === "tv" && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-xl font-semibold text-white">Episodes</h2>
                {details?.seasons && details.seasons.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {details.seasons.map((s) => (
                      <button
                        key={s.seasonNumber}
                        type="button"
                        onClick={() => selectSeason(s.seasonNumber)}
                        className={`btn-tactile rounded-full px-4 py-1.5 text-xs font-semibold ${
                          season === s.seasonNumber
                            ? "bg-white text-[#07070b]"
                            : "bg-white/[0.07] text-white/75 hover:bg-white/14"
                        }`}
                      >
                        Season {s.seasonNumber}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {episodes.length > 0 ? (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {episodes.map((ep) => {
                    const active = ep.episodeNumber === episode;
                    const stillUrl = ep.stillPath
                      ? `https://image.tmdb.org/t/p/w500${ep.stillPath}`
                      : details?.backdropPath
                        ? `https://image.tmdb.org/t/p/w780${details.backdropPath}`
                        : null;
                    const isFallbackArt = !ep.stillPath && Boolean(stillUrl);

                    return (
                      <div
                        key={ep.episodeNumber}
                        className={`episode-card glass-panel flex flex-col justify-between overflow-hidden rounded-2xl ${
                          active ? "border-[#95ff50]/65 ring-1 ring-[#95ff50]/35" : ""
                        }`}
                      >
                        <div>
                          {/* 16:9 Episode Thumbnail */}
                          <div className="relative aspect-video w-full overflow-hidden bg-black/40">
                            {stillUrl ? (
                              <Image
                                src={stillUrl}
                                alt={ep.name}
                                fill
                                sizes="(max-width: 768px) 100vw, 440px"
                                className={`episode-img object-cover ${
                                  isFallbackArt ? "scale-105 brightness-75 blur-[1.5px]" : ""
                                }`}
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-white/10 to-black/50 font-mono text-2xl font-bold text-white/30">
                                E{String(ep.episodeNumber).padStart(2, "0")}
                              </div>
                            )}
                            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-transparent" />

                            <span className="absolute left-3 bottom-2.5 rounded-full bg-black/65 px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#95ff50] backdrop-blur-md">
                              S{String(ep.seasonNumber).padStart(2, "0")}E
                              {String(ep.episodeNumber).padStart(2, "0")}
                            </span>
                            {ep.runtime && (
                              <span className="absolute right-3 top-2.5 rounded-full bg-black/60 px-2.5 py-0.5 text-[11px] font-medium text-white/90 backdrop-blur-md">
                                {ep.runtime}m
                              </span>
                            )}
                          </div>

                          <div className="p-4 pb-2">
                            <p className="line-clamp-1 text-sm font-bold text-white">
                              {ep.name}
                            </p>
                            {ep.overview ? (
                              <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-white/65">
                                {ep.overview}
                              </p>
                            ) : (
                              <p className="mt-1.5 text-xs text-white/45">
                                {ep.airDate
                                  ? `Airs ${ep.airDate}`
                                  : "Ready to watch together."}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 p-4 pt-3">
                          <button
                            type="button"
                            onClick={() => launchParty(ep.episodeNumber)}
                            className="btn-tactile inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-white px-3 py-2 text-xs font-bold text-[#07070b] hover:bg-white/90"
                          >
                            <UsersThree size={14} weight="fill" />
                            <span>Watch Together</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              selectEpisode(ep.episodeNumber);
                              setSoloPlaying(true);
                            }}
                            className="btn-tactile rounded-full bg-white/12 px-4 py-2 text-xs font-semibold text-white hover:bg-white/20"
                          >
                            Solo
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="glass-panel rounded-2xl p-4 text-xs text-white/55">
                  Launch a Watch Party for Season {season}, Episode {episode} or
                  switch episodes inside the room.
                </div>
              )}
            </section>
          )}

          {/* Circular Cast Rail (CineJoy signature) */}
          {details?.cast && details.cast.length > 0 && (
            <section>
              <h2 className="mb-4 text-xl font-semibold text-white">Cast</h2>
              <div className="no-scrollbar flex gap-5 overflow-x-auto pb-2">
                {details.cast.map((actor) => (
                  <div
                    key={actor.id}
                    className="flex w-24 shrink-0 flex-col items-center text-center sm:w-28"
                  >
                    <div className="relative h-24 w-24 overflow-hidden rounded-full border border-white/12 bg-white/[0.06] sm:h-28 sm:w-28">
                      {actor.profilePath ? (
                        <Image
                          src={`https://image.tmdb.org/t/p/w342${actor.profilePath}`}
                          alt={actor.name}
                          fill
                          sizes="120px"
                          className="object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-sm font-bold text-white/40">
                          {actor.name.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                    </div>
                    <p className="mt-2 line-clamp-1 text-xs font-semibold text-white/90">
                      {actor.name}
                    </p>
                    <p className="line-clamp-1 text-[11px] text-white/50">
                      {actor.character}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Recommendations 2:3 Poster Grid */}
          {details?.recommendations && details.recommendations.length > 0 && (
            <section>
              <h2 className="mb-4 text-xl font-semibold text-white">
                You Might Also Like
              </h2>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                {details.recommendations.map((rec) => (
                  <PosterCard
                    key={`${rec.mediaType}:${rec.id}`}
                    item={rec}
                    fluid
                  />
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </AppShell>
  );
}

function SpecCell({ label, value }: { label: string; value: string }) {
  return (
    <div className="px-4 py-3.5">
      <p className="text-[11px] font-medium uppercase tracking-wider text-white/40">
        {label}
      </p>
      <p className="mt-1 text-sm font-semibold text-white/90">{value}</p>
    </div>
  );
}
