"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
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
import { DisplayNameModal } from "./DisplayNameModal";
import { PosterCard } from "./PosterCard";
import { RevealSection } from "./RevealSection";
import { mergeUniqueMediaItems } from "@/lib/catalog-helpers";
import {
  hasCustomDisplayName,
  loadLocalProfile,
  loadTabSessionId,
  type LocalProfile,
} from "@/lib/client-id";
import { ensureGsapRegistered, gsap, ScrollTrigger } from "@/lib/gsap";
import { buildPersonHref, buildWatchHref } from "@/lib/media-slug";
import {
  readLocalFavorites,
  toggleLocalFavoriteList,
  writeLocalFavorites,
} from "@/lib/local-library";
import type {
  BeamCubeAvailability,
  EpisodeItem,
  MediaDetails,
  MediaItem,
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
  const [episodes, setEpisodes] = useState<EpisodeItem[]>(initialEpisodes);
  const [availability, setAvailability] =
    useState<BeamCubeAvailability>(initialAvailability);
  const [creating, setCreating] = useState(false);
  const [favorited, setFavorited] = useState(false);
  const [endsAt, setEndsAt] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [pendingEpLaunch, setPendingEpLaunch] = useState<{
    epOverride?: number;
  } | null>(null);

  // Endless related titles below Recommendations.
  const [relatedItems, setRelatedItems] = useState<MediaItem[]>(
    details?.recommendations ?? []
  );
  const [relatedPage, setRelatedPage] = useState(0);
  const [relatedHasMore, setRelatedHasMore] = useState(Boolean(details));
  const [relatedLoading, setRelatedLoading] = useState(false);
  const relatedSentinelRef = useRef<HTMLDivElement | null>(null);
  const relatedLoadingRef = useRef(false);

  const heroSectionRef = useRef<HTMLElement | null>(null);
  const heroMediaRef = useRef<HTMLDivElement | null>(null);
  const heroContentRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setRelatedItems(details?.recommendations ?? []);
    setRelatedPage(0);
    setRelatedHasMore(Boolean(details));
    setRelatedLoading(false);
    relatedLoadingRef.current = false;
  }, [details, mediaType, tmdbId]);

  useEffect(() => {
    if (!details || !relatedHasMore) return;
    const node = relatedSentinelRef.current;
    if (!node) return;
    const primaryGenre = details.genres?.[0]?.id;

    const loadMoreRelated = async () => {
      if (relatedLoadingRef.current) return;
      relatedLoadingRef.current = true;
      setRelatedLoading(true);
      const nextPage = relatedPage + 1;
      try {
        const params = new URLSearchParams({
          type: mediaType,
          page: String(nextPage),
        });
        if (primaryGenre) params.set("genre", String(primaryGenre));
        const res = await fetch(`/api/tmdb/discover?${params.toString()}`);
        if (!res.ok) return;
        const data = await res.json();
        const incoming = ((data.results ?? []) as MediaItem[]).filter(
          (i) => !(i.mediaType === mediaType && i.id === tmdbId)
        );
        setRelatedItems((prev) => mergeUniqueMediaItems(prev, incoming));
        setRelatedPage(nextPage);
        setRelatedHasMore(Boolean(data.hasMore) && incoming.length > 0 && nextPage < 15);
      } catch {
        setRelatedHasMore(false);
      } finally {
        setRelatedLoading(false);
        relatedLoadingRef.current = false;
      }
    };

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          loadMoreRelated();
        }
      },
      { rootMargin: "420px 0px" }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [details, mediaType, relatedHasMore, relatedPage, tmdbId]);

  const title = details?.title ?? availability.title ?? `Title #${tmdbId}`;
  const backdropUrl = details?.backdropPath
    ? `https://image.tmdb.org/t/p/w1280${details.backdropPath}`
    : null;
  const logoUrl = details?.logoPath
    ? `https://image.tmdb.org/t/p/w500${details.logoPath}`
    : null;

  useEffect(() => {
    const section = heroSectionRef.current;
    const media = heroMediaRef.current;
    const content = heroContentRef.current;
    if (!section || !media || !content) return;

    ensureGsapRegistered();

    const mm = gsap.matchMedia();
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      const tl = gsap.timeline({
        scrollTrigger: {
          trigger: section,
          start: "top top",
          end: "bottom top",
          scrub: 0.35,
          invalidateOnRefresh: true,
        },
      });
      tl.to(media, { yPercent: 14, scale: 1.08, ease: "none" }, 0);
      tl.to(content, { y: -24, opacity: 0.35, ease: "none" }, 0);

      return () => {
        tl.scrollTrigger?.kill();
        tl.kill();
      };
    });

    return () => mm.revert();
  }, [tmdbId, mediaType]);

  useEffect(() => {
    if (details?.runtime) {
      const end = new Date(Date.now() + details.runtime * 60_000);
      setEndsAt(
        end.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
      );
    }
  }, [details?.runtime]);

  useEffect(() => {
    const match = readLocalFavorites().some(
      (i) => i.mediaType === mediaType && i.tmdbId === tmdbId
    );
    setFavorited(match);
  }, [mediaType, tmdbId]);

  async function selectSeason(nextSeason: number) {
    setSeason(nextSeason);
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
    requestAnimationFrame(() => ScrollTrigger.refresh());
  }

  async function launchPartyWithProfile(
    profile: LocalProfile,
    epOverride?: number
  ) {
    setCreating(true);
    setError(null);
    try {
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
          episode: epOverride ?? 1,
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

  function launchParty(epOverride?: number) {
    const profile = loadLocalProfile();
    if (!hasCustomDisplayName(profile)) {
      setPendingEpLaunch({ epOverride });
      return;
    }
    launchPartyWithProfile(profile, epOverride);
  }

  async function toggleFavorite() {
    const profile = loadLocalProfile();
    const res = toggleLocalFavoriteList(readLocalFavorites(), {
      mediaType,
      tmdbId,
      title,
      posterPath: details?.posterPath ?? null,
      backdropPath: details?.backdropPath ?? null,
      voteAverage: details?.voteAverage ?? null,
      releaseYear: details?.releaseYear ?? null,
    });
    writeLocalFavorites(res.items);
    setFavorited(res.favorited);

    fetch("/api/favorites", {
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
    }).catch(() => {});
  }

  const soloHref = buildWatchHref(
    mediaType,
    tmdbId,
    title,
    mediaType === "tv" ? { season, episode: 1 } : undefined
  );

  const runtimeLabel = details?.runtime
    ? `${Math.floor(details.runtime / 60)}h ${details.runtime % 60}m`
    : null;

  return (
    <AppShell
      fullBleedTop
      showBack
      ambientBackdropPath={details?.backdropPath ?? null}
    >
      <DisplayNameModal
        open={pendingEpLaunch !== null}
        title="Pick your host name"
        subtitle="Set the display name friends will see in your Watch Party. Saved in your browser automatically."
        confirmLabel="Start Watch Party"
        onClose={() => setPendingEpLaunch(null)}
        onConfirm={(updated) => {
          const ep = pendingEpLaunch?.epOverride;
          setPendingEpLaunch(null);
          launchPartyWithProfile(updated, ep);
        }}
      />
      <div className="space-y-10">
        {/* Full-bleed Cinema Detail Hero with GSAP Scroll Parallax */}
        <section
          ref={heroSectionRef}
          className="relative flex min-h-[70dvh] w-full items-end overflow-hidden"
        >
          <div
            ref={heroMediaRef}
            className="pointer-events-none absolute inset-0 will-change-transform"
          >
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
          </div>
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-black/75 via-black/32 to-transparent" />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/42 via-transparent to-black/25" />

          <div
            ref={heroContentRef}
            className="relative z-10 mx-auto w-full max-w-[1520px] px-4 pb-10 pt-[calc(7rem+env(safe-area-inset-top))] will-change-transform sm:px-6 lg:px-12"
          >
            {error && (
              <div className="mb-5 flex max-w-xl items-center gap-2 rounded-2xl border border-rose-500/35 bg-rose-950/50 px-4 py-3 text-sm text-rose-100">
                <WarningCircle size={18} weight="fill" />
                <span>{error}</span>
              </div>
            )}

            <div className="max-w-2xl">
              <div className="mb-4 flex flex-wrap items-center gap-2">
                {availability.available ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FF5C93]/15 px-3 py-1 text-xs font-semibold text-[#FF5C93] ring-1 ring-[#FF5C93]/35 backdrop-blur-md">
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
                        className="text-[#FF5C93]"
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
                          prefetch={false}
                          className="transition-colors hover:text-[#FF5C93]"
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
                <p className="mt-3 text-sm italic text-[#ffb3cd]">
                  {details.tagline}
                </p>
              )}

              {details?.overview && (
                <p className="mt-3 text-sm leading-relaxed text-white/80 sm:text-[15px]">
                  {details.overview}
                </p>
              )}

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Link
                  href={soloHref}
                  prefetch={false}
                  className="btn-tactile inline-flex h-12 items-center gap-2.5 whitespace-nowrap rounded-full bg-white px-7 text-sm font-bold text-[#07070b] shadow-xl shadow-black/40 hover:bg-white/90"
                >
                  <Play size={16} weight="fill" />
                  <span>Watch Now</span>
                </Link>

                <button
                  type="button"
                  disabled={creating}
                  onClick={() => launchParty()}
                  className="glass-pill btn-tactile inline-flex h-12 items-center gap-2 whitespace-nowrap rounded-full border-[#FF5C93]/45 bg-[#FF5C93]/16 px-6 text-sm font-semibold text-white hover:bg-[#FF5C93]/26 disabled:opacity-60"
                >
                  <UsersThree
                    size={17}
                    weight="fill"
                    className="text-[#FF5C93]"
                  />
                  <span>
                    {creating ? "Creating Room..." : "Watch Party"}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={toggleFavorite}
                  aria-label="Toggle My List"
                  className={`glass-pill btn-tactile inline-flex h-12 w-12 items-center justify-center rounded-full ${
                    favorited
                      ? "border-[#FF5C93]/50 text-[#FF5C93]"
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
          {/* Structured CineJoy-style Specs Strip */}
          {details && (
            <RevealSection staggerSelector="[data-gsap-item]" staggerSec={0.05}>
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
            </RevealSection>
          )}

          {/* Episodes Selector (for TV Series) */}
          {mediaType === "tv" && (
            <RevealSection
              staggerSelector="[data-gsap-item]"
              refreshKey={`${season}:${episodes.length}`}
            >
              <section className="space-y-4">
                <div
                  data-gsap-heading=""
                  className="flex flex-wrap items-center justify-between gap-3"
                >
                  <h2 className="text-xl font-semibold text-white">Episodes</h2>
                  {details?.seasons && details.seasons.length > 0 && (
                    <div className="no-scrollbar touch-rail flex max-w-full flex-nowrap gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
                      {details.seasons.map((s) => (
                        <button
                          key={s.seasonNumber}
                          type="button"
                          onClick={() => selectSeason(s.seasonNumber)}
                          className={`btn-tactile shrink-0 snap-start rounded-full px-4 py-1.5 text-xs font-semibold ${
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
                  <div className="no-scrollbar touch-rail -mx-4 flex gap-3.5 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-2 sm:gap-4 sm:overflow-visible sm:px-0 sm:pb-0 xl:grid-cols-3">
                    {episodes.map((ep) => {
                      const stillUrl = ep.stillPath
                        ? `https://image.tmdb.org/t/p/w500${ep.stillPath}`
                        : details?.backdropPath
                          ? `https://image.tmdb.org/t/p/w780${details.backdropPath}`
                          : null;
                      const isFallbackArt = !ep.stillPath && Boolean(stillUrl);
                      const soloEpHref = buildWatchHref("tv", tmdbId, title, {
                        season: ep.seasonNumber,
                        episode: ep.episodeNumber,
                      });

                      return (
                        <div
                          key={ep.episodeNumber}
                          data-gsap-item=""
                          className="episode-card glass-panel group relative flex w-[78vw] max-w-[300px] shrink-0 snap-start flex-col justify-between overflow-hidden rounded-2xl focus-within:ring-2 focus-within:ring-[#FF5C93]/60 sm:w-auto sm:max-w-none"
                        >
                          <Link
                            href={soloEpHref}
                            prefetch={false}
                            aria-label={`Watch Season ${ep.seasonNumber} Episode ${ep.episodeNumber}: ${ep.name} in Solo Mode`}
                            className="block flex-1 focus:outline-none after:absolute after:inset-0 after:z-0"
                          >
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

                              <span className="absolute left-3 bottom-2.5 rounded-full bg-black/65 px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#FF5C93] backdrop-blur-md">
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
                              <p className="line-clamp-1 text-sm font-bold text-white transition-colors group-hover:text-[#ffb3cd]">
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
                          </Link>

                          <div className="relative z-10 flex items-center gap-2 p-4 pt-3">
                            <button
                              type="button"
                              onClick={() => launchParty(ep.episodeNumber)}
                              className="btn-tactile inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-white px-3 py-2 text-xs font-bold text-[#07070b] hover:bg-white/90"
                            >
                              <UsersThree size={14} weight="fill" />
                              <span>Watch Together</span>
                            </button>
                            <Link
                              href={soloEpHref}
                              prefetch={false}
                              className="btn-tactile rounded-full bg-white/12 px-4 py-2 text-xs font-semibold text-white hover:bg-white/20"
                            >
                              Solo
                            </Link>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="glass-panel rounded-2xl p-4 text-xs text-white/55">
                    Launch a Watch Party for Season {season}, Episode 1 or
                    switch episodes inside the room.
                  </div>
                )}
              </section>
            </RevealSection>
          )}

          {/* Circular Cast Rail (CineJoy signature) */}
          {details?.cast && details.cast.length > 0 && (
            <RevealSection staggerSelector="[data-gsap-item]" staggerSec={0.035}>
              <section>
                <h2
                  data-gsap-heading=""
                  className="mb-4 text-xl font-semibold text-white"
                >
                  Cast
                </h2>
                <div className="no-scrollbar touch-rail flex gap-5 overflow-x-auto pb-2">
                  {details.cast.map((actor) => (
                    <Link
                      key={actor.id}
                      href={buildPersonHref(actor.id, actor.name)}
                      prefetch={false}
                      data-gsap-item=""
                      className="btn-tactile group flex w-24 shrink-0 snap-start flex-col items-center text-center focus:outline-none sm:w-28"
                    >
                      <div className="relative h-24 w-24 overflow-hidden rounded-full border border-white/12 bg-white/[0.06] transition-[border-color,transform] duration-200 group-hover:scale-[1.03] group-hover:border-[#FF5C93]/65 group-focus-visible:ring-2 group-focus-visible:ring-[#FF5C93] sm:h-28 sm:w-28">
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
                      <p className="mt-2 line-clamp-1 text-xs font-semibold text-white/90 transition-colors group-hover:text-[#ffb3cd]">
                        {actor.name}
                      </p>
                      <p className="line-clamp-1 text-[11px] text-white/50">
                        {actor.character}
                      </p>
                    </Link>
                  ))}
                </div>
              </section>
            </RevealSection>
          )}

          {/* Recommendations & Endless Related 2:3 Poster Grid */}
          {relatedItems.length > 0 && (
            <section className="space-y-5">
              <h2 className="text-xl font-semibold text-white">
                You Might Also Like
              </h2>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                {relatedItems.map((rec) => (
                  <PosterCard
                    key={`${rec.mediaType}:${rec.id}`}
                    item={rec}
                    fluid
                  />
                ))}
                {relatedLoading &&
                  Array.from({ length: 5 }).map((_, i) => (
                    <div
                      key={`rec-skel-${i}`}
                      className="aspect-[2/3] animate-pulse rounded-xl bg-white/[0.08]"
                    />
                  ))}
              </div>
              <div ref={relatedSentinelRef} className="flex justify-center py-3">
                {relatedLoading && (
                  <span className="glass-pill inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-medium text-white/75">
                    <span className="h-2 w-2 animate-ping rounded-full bg-[#FF5C93]" />
                    <span>Loading more titles...</span>
                  </span>
                )}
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
    <div data-gsap-item="" className="px-4 py-3.5">
      <p className="text-[11px] font-medium uppercase tracking-wider text-white/40">
        {label}
      </p>
      <p className="mt-1 text-sm font-semibold text-white/90">{value}</p>
    </div>
  );
}
