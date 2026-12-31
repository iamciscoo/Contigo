"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  CheckCircle,
  Heart,
  Play,
  Star,
  UsersThree,
  WarningCircle,
} from "@phosphor-icons/react";
import { AppShell } from "./AppShell";
import { MediaCard } from "./MediaCard";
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
  const [error, setError] = useState<string | null>(null);

  const title = details?.title ?? availability.title ?? `Title #${tmdbId}`;
  const backdropUrl = details?.backdropPath
    ? `https://image.tmdb.org/t/p/w1280${details.backdropPath}`
    : null;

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
    color: "2bf0e3",
  });

  return (
    <AppShell>
      <div className="space-y-8">
        {error && (
          <div className="flex items-center gap-2 rounded-2xl border border-rose-500/30 bg-rose-950/30 px-4 py-3 text-sm text-rose-200">
            <WarningCircle size={18} weight="fill" />
            <span>{error}</span>
          </div>
        )}

        <section className="relative overflow-hidden rounded-[22px] border border-white/[0.08] bg-[#101c26]">
          {backdropUrl && (
            <Image
              src={backdropUrl}
              alt={title}
              fill
              priority
              sizes="100vw"
              className="object-cover"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-r from-[#091219]/96 via-[#091219]/75 to-[#091219]/25" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#091219] via-transparent to-transparent" />

          <div className="relative z-10 max-w-2xl p-6 sm:p-10">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-slate-200 backdrop-blur-md">
                {mediaType === "tv" ? "Series" : "Movie"}
              </span>
              {details?.releaseYear && (
                <span className="rounded-full bg-white/10 px-3 py-1 text-xs text-slate-200">
                  {details.releaseYear}
                </span>
              )}
              {details?.runtime && (
                <span className="rounded-full bg-white/10 px-3 py-1 text-xs text-slate-200">
                  {details.runtime}m
                </span>
              )}
              {details && details.voteAverage > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-[#2bf0e3]">
                  <Star size={12} weight="fill" />
                  {details.voteAverage.toFixed(1)}
                </span>
              )}
              {availability.available ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#2bf0e3]/40 bg-[#112d35]/90 px-3 py-1 text-xs font-semibold text-[#2bf0e3]">
                  <CheckCircle size={13} weight="fill" />
                  {availability.quality
                    ? `${availability.quality} · Stream Ready`
                    : "Stream Ready"}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-950/60 px-3 py-1 text-xs font-medium text-amber-200">
                  <WarningCircle size={13} weight="fill" />
                  Not indexed on BeamCube
                </span>
              )}
            </div>

            <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-5xl">
              {title}
            </h1>

            {details?.tagline && (
              <p className="mt-2 text-sm italic text-[#2bf0e3]/90">
                {details.tagline}
              </p>
            )}

            {details?.overview && (
              <p className="mt-4 text-sm leading-relaxed text-slate-200/90">
                {details.overview}
              </p>
            )}

            {details?.genres && details.genres.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-2">
                {details.genres.map((g) => (
                  <span
                    key={g.id}
                    className="rounded-full border border-white/10 bg-[#0d1922]/80 px-3 py-1 text-xs text-slate-300"
                  >
                    {g.name}
                  </span>
                ))}
              </div>
            )}

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={creating}
                onClick={() => launchParty()}
                className="inline-flex h-12 items-center gap-2 whitespace-nowrap rounded-full bg-[#2bf0e3] px-6 text-sm font-bold text-[#071519] shadow-[0_8px_28px_rgba(43,240,227,0.3)] transition hover:bg-[#53f7ec] active:scale-[0.98]"
              >
                <UsersThree size={17} weight="fill" />
                <span>
                  {creating ? "Creating Party..." : "Start Watch Party"}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setSoloPlaying((v) => !v)}
                className="inline-flex h-12 items-center gap-2 whitespace-nowrap rounded-full border border-white/15 bg-white/10 px-6 text-sm font-semibold text-white backdrop-blur-md transition hover:bg-white/18"
              >
                <Play size={16} weight="fill" />
                <span>{soloPlaying ? "Hide Solo Player" : "Watch Solo"}</span>
              </button>

              <button
                type="button"
                onClick={toggleFavorite}
                className={`inline-flex h-12 w-12 items-center justify-center rounded-full border transition ${
                  favorited
                    ? "border-[#2bf0e3]/50 bg-[#14303a] text-[#2bf0e3]"
                    : "border-white/15 bg-white/10 text-white hover:bg-white/18"
                }`}
                aria-label="Toggle favourite"
              >
                <Heart size={19} weight={favorited ? "fill" : "regular"} />
              </button>
            </div>
          </div>
        </section>

        {soloPlaying && (
          <section className="overflow-hidden rounded-[22px] border border-white/10 bg-black">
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

        {mediaType === "tv" && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-semibold text-white">Episodes</h2>
              {details?.seasons && details.seasons.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {details.seasons.map((s) => (
                    <button
                      key={s.seasonNumber}
                      type="button"
                      onClick={() => selectSeason(s.seasonNumber)}
                      className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                        season === s.seasonNumber
                          ? "bg-[#2bf0e3] text-[#071519]"
                          : "bg-[#101c26] text-slate-300 hover:bg-[#172836]"
                      }`}
                    >
                      Season {s.seasonNumber}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {episodes.length > 0 ? (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                {episodes.map((ep) => {
                  const active = ep.episodeNumber === episode;
                  return (
                    <div
                      key={ep.episodeNumber}
                      className={`flex flex-col justify-between rounded-2xl border p-4 transition ${
                        active
                          ? "border-[#2bf0e3]/50 bg-[#122633]"
                          : "border-white/[0.06] bg-[#101c26] hover:border-white/15"
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between text-xs text-slate-400">
                          <span className="font-mono font-semibold text-[#2bf0e3]">
                            S{String(ep.seasonNumber).padStart(2, "0")}E
                            {String(ep.episodeNumber).padStart(2, "0")}
                          </span>
                          {ep.runtime && <span>{ep.runtime}m</span>}
                        </div>
                        <p className="mt-1.5 font-semibold text-white">
                          {ep.name}
                        </p>
                        {ep.overview && (
                          <p className="mt-1 line-clamp-2 text-xs text-slate-400">
                            {ep.overview}
                          </p>
                        )}
                      </div>
                      <div className="mt-4 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => launchParty(ep.episodeNumber)}
                          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-[#2bf0e3] px-3 py-1.5 text-xs font-bold text-[#071519] hover:bg-[#53f7ec]"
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
                          className="rounded-full bg-[#172936] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#1f3647]"
                        >
                          Solo
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-2xl border border-white/10 bg-[#101c26] p-4 text-xs text-slate-400">
                Episode metadata appears when TMDB is configured. You can still launch a Watch Party for Season {season}, Episode {episode}.
              </div>
            )}
          </section>
        )}

        {details?.recommendations && details.recommendations.length > 0 && (
          <section>
            <h2 className="mb-4 text-lg font-semibold text-white">
              You Might Also Like
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {details.recommendations.map((rec) => (
                <MediaCard key={`${rec.mediaType}:${rec.id}`} item={rec} />
              ))}
            </div>
          </section>
        )}
      </div>
    </AppShell>
  );
}
