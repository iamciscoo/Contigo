"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  CalendarBlank,
  Check,
  FilmStrip,
  Info,
  Play,
  Plus,
  Star,
  UsersThree,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import { AppShell } from "./AppShell";
import { DisplayNameModal } from "./DisplayNameModal";
import { GlassSelect } from "./GlassSelect";
import { PosterCard } from "./PosterCard";
import { PosterRail } from "./PosterRail";
import { ProviderStrip } from "./ProviderStrip";
import { RevealSection } from "./RevealSection";
import { mergeUniqueMediaItems } from "@/lib/catalog-helpers";
import {
  hasCustomDisplayName,
  loadLocalProfile,
  loadTabSessionId,
  type LocalProfile,
} from "@/lib/client-id";
import { ensureGsapRegistered, gsap, ScrollTrigger } from "@/lib/gsap";
import { buildTitleHref, buildWatchHref } from "@/lib/media-slug";
import {
  buildContinueWatchHref,
  readLocalFavorites,
  readLocalProgress,
  removeLocalProgressItem,
  toggleLocalFavoriteItem,
  writeLocalFavorites,
  writeLocalProgress,
} from "@/lib/local-library";
import { formatClock } from "@/lib/sync";
import { genreNamesFromIds } from "@/lib/tmdb-shared";
import {
  applyRubberBand,
  resolveSwipeAxis,
  resolveSwipeStep,
  type SwipeAxis,
} from "@/lib/touch-gestures";
import type {
  FavoriteItem,
  HomeCatalog,
  MediaItem,
  MediaType,
  WatchProgressItem,
} from "@/lib/types";

export function HomeClient({ catalog }: { catalog: HomeCatalog }) {
  const router = useRouter();
  const [heroIndex, setHeroIndex] = useState(0);
  const [heroPaused, setHeroPaused] = useState(false);
  const [progress, setProgress] = useState<WatchProgressItem[]>([]);
  const [favorites, setFavorites] = useState<Set<string>>(new Set());
  const [busyId, setBusyId] = useState<string | null>(null);
  const [partyError, setPartyError] = useState<string | null>(null);
  const [quickId, setQuickId] = useState("550");
  const [quickType, setQuickType] = useState<MediaType>("movie");
  const [pendingPartyParams, setPendingPartyParams] = useState<{
    mediaType: MediaType;
    tmdbId: number;
    title?: string;
    posterPath?: string | null;
    backdropPath?: string | null;
    season?: number;
    episode?: number;
    positionSec?: number;
  } | null>(null);

  // Endless discovery stream below the curated Home rails.
  const [feedType, setFeedType] = useState<MediaType>("movie");
  const [feedItems, setFeedItems] = useState<MediaItem[]>([]);
  const [feedPage, setFeedPage] = useState(1);
  const [feedHasMore, setFeedHasMore] = useState(catalog.configured);
  const [feedLoading, setFeedLoading] = useState(false);
  const feedSentinelRef = useRef<HTMLDivElement | null>(null);
  const feedLoadingRef = useRef(false);
  const feedTypeRef = useRef<MediaType>("movie");
  feedTypeRef.current = feedType;

  const heroSectionRef = useRef<HTMLElement | null>(null);
  const heroMediaRef = useRef<HTMLDivElement | null>(null);
  const heroContentRef = useRef<HTMLDivElement | null>(null);
  const heroSwipeRef = useRef<HTMLDivElement | null>(null);
  const swipeStateRef = useRef<{
    pointerId: number | null;
    startX: number;
    startY: number;
    lastDx: number;
    startTime: number;
    axis: SwipeAxis;
  }>({
    pointerId: null,
    startX: 0,
    startY: 0,
    lastDx: 0,
    startTime: 0,
    axis: null,
  });

  const slideCount = catalog.heroItems.length;
  const activeHero = catalog.heroItems[heroIndex] ?? null;

  // GSAP ScrollTrigger parallax depth on hero backdrop and foreground content.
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
      tl.to(content, { y: -28, opacity: 0.3, ease: "none" }, 0);

      return () => {
        tl.scrollTrigger?.kill();
        tl.kill();
      };
    });

    return () => mm.revert();
  }, [Boolean(activeHero)]);

  useEffect(() => {
    if (slideCount <= 1 || heroPaused) return;
    const timer = setInterval(() => {
      setHeroIndex((i) => (i + 1) % slideCount);
    }, 8000);
    return () => clearInterval(timer);
  }, [slideCount, heroPaused]);

  useEffect(() => {
    const localProgress = readLocalProgress();
    const localFavorites = readLocalFavorites();
    if (localProgress.length > 0) {
      setProgress(localProgress);
      requestAnimationFrame(() => ScrollTrigger.refresh());
    }
    if (localFavorites.length > 0) {
      setFavorites(
        new Set(localFavorites.map((f) => `${f.mediaType}:${f.tmdbId}`))
      );
    }

    const profile = loadLocalProfile();
    // Synced profiles refresh once per session so phone <-> laptop updates stay current;
    // unlinked guest profiles only hydrate when local cache is empty.
    const syncedFlag = "contigo.libSynced.v1";
    let alreadySynced = false;
    try {
      alreadySynced = window.sessionStorage.getItem(syncedFlag) === "1";
    } catch {
      alreadySynced = false;
    }
    const shouldHydrate =
      !alreadySynced &&
      (Boolean(profile.syncLinked) ||
        localProgress.length === 0 ||
        localFavorites.length === 0);
    if (!shouldHydrate) {
      return;
    }
    try {
      window.sessionStorage.setItem(syncedFlag, "1");
    } catch {
      // Ignore storage errors.
    }

    if (profile.syncLinked || localProgress.length === 0) {
      fetch(`/api/progress?clientId=${encodeURIComponent(profile.clientId)}`)
        .then((r) => r.json())
        .then((d) => {
          const items = (d.items ?? []) as WatchProgressItem[];
          if (items.length > 0) {
            writeLocalProgress(items);
            setProgress(items);
            requestAnimationFrame(() => ScrollTrigger.refresh());
          }
        })
        .catch(() => {});
    }

    if (profile.syncLinked || localFavorites.length === 0) {
      fetch(`/api/favorites?clientId=${encodeURIComponent(profile.clientId)}`)
        .then((r) => r.json())
        .then((d) => {
          const items = (d.items ?? []) as FavoriteItem[];
          if (items.length > 0) {
            writeLocalFavorites(items);
            setFavorites(
              new Set(items.map((f) => `${f.mediaType}:${f.tmdbId}`))
            );
          }
        })
        .catch(() => {});
    }
  }, []);

  function handleHeroPointerDown(e: ReactPointerEvent<HTMLElement>) {
    if (slideCount <= 1 || e.pointerType === "mouse" || !e.isPrimary) return;
    if (swipeStateRef.current.pointerId !== null) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest("button,a,input")) return;

    swipeStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastDx: 0,
      startTime: performance.now(),
      axis: null,
    };
    setHeroPaused(true);
  }

  function handleHeroPointerMove(e: ReactPointerEvent<HTMLElement>) {
    const state = swipeStateRef.current;
    if (state.pointerId !== e.pointerId) return;

    const dx = e.clientX - state.startX;
    const dy = e.clientY - state.startY;
    if (state.axis === null) {
      const nextAxis = resolveSwipeAxis(dx, dy);
      if (nextAxis === null) return;
      state.axis = nextAxis;
      if (nextAxis === "x") {
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Ignore capture errors on synthetic touch events.
        }
      }
    }

    if (state.axis !== "x") return;
    state.lastDx = dx;
    if (heroSwipeRef.current) {
      gsap.set(heroSwipeRef.current, { x: applyRubberBand(dx, 92) });
    }
  }

  function finishHeroSwipe(e: ReactPointerEvent<HTMLElement>, cancelled = false) {
    const state = swipeStateRef.current;
    if (state.pointerId !== e.pointerId) return;

    const dx = state.lastDx;
    const elapsed = performance.now() - state.startTime;
    const wasHorizontal = state.axis === "x";
    swipeStateRef.current.pointerId = null;
    swipeStateRef.current.axis = null;
    swipeStateRef.current.lastDx = 0;

    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if capture already ended.
      }
    }

    setHeroPaused(false);
    const layer = heroSwipeRef.current;
    if (!wasHorizontal || !layer) return;

    const step = cancelled ? 0 : resolveSwipeStep(dx, elapsed);
    const reduceMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (step !== 0) {
      setHeroIndex((prev) => (prev + step + slideCount) % slideCount);
      if (reduceMotion) {
        gsap.set(layer, { x: 0 });
      } else {
        gsap.fromTo(
          layer,
          { x: step * 28 },
          {
            x: 0,
            duration: 0.36,
            ease: "power3.out",
            clearProps: "transform",
          }
        );
      }
      return;
    }

    if (reduceMotion) {
      gsap.set(layer, { x: 0 });
    } else {
      gsap.to(layer, {
        x: 0,
        duration: 0.32,
        ease: "power3.out",
        clearProps: "transform",
      });
    }
  }

  useEffect(() => {
    setFeedItems([]);
    setFeedPage(1);
    setFeedHasMore(catalog.configured);
    setFeedLoading(false);
    feedLoadingRef.current = false;
  }, [feedType, catalog.configured]);

  useEffect(() => {
    if (!catalog.configured || !feedHasMore) return;
    const node = feedSentinelRef.current;
    if (!node) return;

    const loadMoreFeed = async () => {
      if (feedLoadingRef.current) return;
      feedLoadingRef.current = true;
      setFeedLoading(true);
      const activeType = feedTypeRef.current;
      // Start at page 2 for movies/tv so we immediately surface fresh titles beyond the top rails.
      const nextPage = feedPage + 1;

      try {
        const res = await fetch(
          `/api/tmdb/discover?type=${activeType}&page=${nextPage}`
        );
        if (!res.ok || feedTypeRef.current !== activeType) return;
        const data = await res.json();
        const incoming = (data.results ?? []) as MediaItem[];
        setFeedItems((prev) => mergeUniqueMediaItems(prev, incoming));
        setFeedPage(nextPage);
        setFeedHasMore(Boolean(data.hasMore) && incoming.length > 0 && nextPage < 30);
        requestAnimationFrame(() => ScrollTrigger.refresh());
      } catch {
        setFeedHasMore(false);
      } finally {
        if (feedTypeRef.current === activeType) {
          setFeedLoading(false);
          feedLoadingRef.current = false;
        }
      }
    };

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          loadMoreFeed();
        }
      },
      { rootMargin: "260px 0px" }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [catalog.configured, feedHasMore, feedPage, feedType]);

  async function createPartyWithProfile(
    params: {
      mediaType: MediaType;
      tmdbId: number;
      title?: string;
      posterPath?: string | null;
      backdropPath?: string | null;
      season?: number;
      episode?: number;
      positionSec?: number;
    },
    profile: LocalProfile
  ) {
    const key = `${params.mediaType}:${params.tmdbId}`;
    setBusyId(key);
    setPartyError(null);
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

  function startParty(params: {
    mediaType: MediaType;
    tmdbId: number;
    title?: string;
    posterPath?: string | null;
    backdropPath?: string | null;
    season?: number;
    episode?: number;
    positionSec?: number;
  }) {
    const profile = loadLocalProfile();
    if (!hasCustomDisplayName(profile)) {
      setPendingPartyParams(params);
      return;
    }
    createPartyWithProfile(params, profile);
  }

  function removeContinueItem(item: WatchProgressItem) {
    const profile = loadLocalProfile();
    const updated = removeLocalProgressItem(item.mediaType, item.tmdbId);
    setProgress(updated);
    requestAnimationFrame(() => ScrollTrigger.refresh());
    if (profile.clientId) {
      fetch(
        `/api/progress?clientId=${encodeURIComponent(profile.clientId)}&type=${item.mediaType}&id=${item.tmdbId}`,
        { method: "DELETE" }
      ).catch(() => {});
    }
  }

  async function toggleFavorite(item: MediaItem) {
    const profile = loadLocalProfile();
    const { items } = toggleLocalFavoriteItem(item);
    setFavorites(new Set(items.map((f) => `${f.mediaType}:${f.tmdbId}`)));
    fetch("/api/favorites", {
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
    }).catch(() => {});
  }

  const heroBackdrop = activeHero?.backdropPath
    ? `https://image.tmdb.org/t/p/w1280${activeHero.backdropPath}`
    : null;
  const heroLogo = activeHero?.logoPath
    ? `https://image.tmdb.org/t/p/w500${activeHero.logoPath}`
    : null;
  const heroGenres = activeHero ? genreNamesFromIds(activeHero.genreIds) : [];
  const heroFavorited = activeHero
    ? favorites.has(`${activeHero.mediaType}:${activeHero.id}`)
    : false;

  return (
    <AppShell
      fullBleedTop={Boolean(activeHero)}
      ambientBackdropPath={activeHero?.backdropPath ?? null}
    >
      <DisplayNameModal
        open={pendingPartyParams !== null}
        title="Pick your host name"
        subtitle="Set the display name friends will see in your Watch Party. Saved in your browser automatically."
        confirmLabel="Start Watch Party"
        onClose={() => setPendingPartyParams(null)}
        onConfirm={(updated) => {
          const next = pendingPartyParams;
          setPendingPartyParams(null);
          if (next) createPartyWithProfile(next, updated);
        }}
      />
      <div className="space-y-9">
        {partyError && (
          <div className="mx-auto max-w-[1520px] px-4 pt-20 sm:px-6 lg:px-12">
            <div className="flex items-center gap-3 rounded-2xl border border-rose-500/35 bg-rose-950/50 px-4 py-3 text-sm text-rose-100">
              <WarningCircle size={18} weight="fill" className="shrink-0" />
              <span>{partyError}</span>
            </div>
          </div>
        )}

        {/* Full-bleed CineJoy-inspired Hero Carousel with GSAP Scroll Parallax + Mobile Swipe */}
        {activeHero ? (
          <section
            ref={heroSectionRef}
            onMouseEnter={() => setHeroPaused(true)}
            onMouseLeave={() => setHeroPaused(false)}
            onPointerDown={handleHeroPointerDown}
            onPointerMove={handleHeroPointerMove}
            onPointerUp={(e) => finishHeroSwipe(e, false)}
            onPointerCancel={(e) => finishHeroSwipe(e, true)}
            className="hero-swipe-zone relative flex min-h-[76dvh] max-h-[800px] w-full items-end overflow-hidden"
          >
            <div
              ref={heroMediaRef}
              className="pointer-events-none absolute inset-0 will-change-transform"
            >
              {heroBackdrop && (
                <Image
                  key={heroBackdrop}
                  src={heroBackdrop}
                  alt={activeHero.title}
                  fill
                  priority
                  sizes="100vw"
                  className="hero-mask object-cover object-center transition-opacity duration-500"
                />
              )}
            </div>
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-black/68 via-black/22 to-transparent" />
            <div className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-black/35 to-transparent" />

            <div
              ref={heroContentRef}
              className="relative z-10 mx-auto flex w-full max-w-[1520px] flex-col justify-between gap-6 px-4 pb-10 pt-[calc(7rem+env(safe-area-inset-top))] will-change-transform sm:px-6 lg:flex-row lg:items-end lg:px-12 lg:pb-14"
            >
              <div
                ref={heroSwipeRef}
                key={`${activeHero.mediaType}:${activeHero.id}`}
                className="max-w-2xl will-change-transform"
              >
                <div className="hero-stagger hero-stagger-1 mb-4 inline-flex items-center gap-2 rounded-full bg-black/35 px-3 py-1 text-xs font-semibold text-[#FF5C93] backdrop-blur-md ring-1 ring-white/20">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#FF5C93]" />
                  <span>#{heroIndex + 1} Trending on Contigo</span>
                </div>

                <div className="hero-stagger hero-stagger-2">
                  {heroLogo ? (
                    <div className="mb-4 max-w-[380px] sm:max-w-[460px]">
                      <Image
                        src={heroLogo}
                        alt={activeHero.title}
                        width={460}
                        height={160}
                        priority
                        className="max-h-24 w-auto object-contain drop-shadow-[0_10px_28px_rgba(0,0,0,0.85)] sm:max-h-36"
                      />
                    </div>
                  ) : (
                    <h1 className="text-4xl font-extrabold tracking-tight text-white drop-shadow-lg sm:text-5xl lg:text-6xl lg:leading-[1.05]">
                      {activeHero.title}
                    </h1>
                  )}
                </div>

                <div className="hero-stagger hero-stagger-3 mt-3 flex flex-wrap items-center gap-3 text-xs font-medium text-white/90 sm:text-sm">
                  {activeHero.voteAverage > 0 && (
                    <span className="inline-flex items-center gap-1 font-semibold">
                      <Star
                        size={14}
                        weight="fill"
                        className="text-[#FF5C93]"
                      />
                      {activeHero.voteAverage.toFixed(1)}
                    </span>
                  )}
                  {activeHero.releaseYear && (
                    <span className="inline-flex items-center gap-1 text-white/80">
                      <CalendarBlank size={14} />
                      {activeHero.releaseYear}
                    </span>
                  )}
                  {heroGenres.length > 0 && (
                    <span className="inline-flex items-center gap-1 text-white/80">
                      <FilmStrip size={14} />
                      {heroGenres.join(" · ")}
                    </span>
                  )}
                </div>

                <p className="hero-stagger hero-stagger-3 mt-3 line-clamp-3 max-w-[58ch] text-sm leading-relaxed text-white/85 drop-shadow sm:text-[15px]">
                  {activeHero.overview}
                </p>

                <div className="hero-stagger hero-stagger-4 mt-6 flex flex-wrap items-center gap-3">
                  <Link
                    href={buildWatchHref(
                      activeHero.mediaType,
                      activeHero.id,
                      activeHero.title,
                      activeHero.mediaType === "tv"
                        ? { season: 1, episode: 1 }
                        : undefined
                    )}
                    prefetch={false}
                    className="btn-tactile inline-flex h-12 items-center gap-2.5 whitespace-nowrap rounded-full bg-white px-7 text-sm font-bold text-[#07070b] shadow-xl shadow-black/40 hover:bg-white/90"
                  >
                    <Play size={16} weight="fill" />
                    <span>Watch Now</span>
                  </Link>

                  <button
                    type="button"
                    disabled={
                      busyId === `${activeHero.mediaType}:${activeHero.id}`
                    }
                    onClick={() =>
                      startParty({
                        mediaType: activeHero.mediaType,
                        tmdbId: activeHero.id,
                        title: activeHero.title,
                        posterPath: activeHero.posterPath,
                        backdropPath: activeHero.backdropPath,
                      })
                    }
                    className="glass-pill btn-tactile inline-flex h-12 items-center gap-2 whitespace-nowrap rounded-full border-[#FF5C93]/45 bg-[#FF5C93]/16 px-5 text-sm font-semibold text-white hover:bg-[#FF5C93]/26 disabled:opacity-60"
                  >
                    <UsersThree
                      size={17}
                      weight="fill"
                      className="text-[#FF5C93]"
                    />
                    <span>
                      {busyId === `${activeHero.mediaType}:${activeHero.id}`
                        ? "Creating Room..."
                        : "Watch Party"}
                    </span>
                  </button>

                  <div className="glass-pill inline-flex h-12 items-center overflow-hidden rounded-full">
                    <button
                      type="button"
                      aria-label={
                        heroFavorited ? "Remove from My List" : "Add to My List"
                      }
                      onClick={() => toggleFavorite(activeHero)}
                      className={`btn-tactile inline-flex h-full items-center justify-center px-4 ${
                        heroFavorited
                          ? "text-[#FF5C93]"
                          : "text-white hover:bg-white/12"
                      }`}
                    >
                      {heroFavorited ? (
                        <Check size={18} weight="bold" />
                      ) : (
                        <Plus size={18} weight="bold" />
                      )}
                    </button>
                    <span className="h-5 w-px bg-white/18" aria-hidden="true" />
                    <Link
                      href={buildTitleHref(
                        activeHero.mediaType,
                        activeHero.id,
                        activeHero.title
                      )}
                      prefetch={false}
                      aria-label="More Info"
                      className="btn-tactile inline-flex h-full items-center justify-center px-4 text-white hover:bg-white/12"
                    >
                      <Info size={18} />
                    </Link>
                  </div>
                </div>
              </div>

              {/* Hero Carousel Dots with generous touch targets and smooth progress fill */}
              {slideCount > 1 && (
                <div
                  className="flex items-center gap-1 self-start lg:self-end"
                  role="tablist"
                  aria-label="Featured slides"
                >
                  {catalog.heroItems.map((slide, idx) => {
                    const current = idx === heroIndex;
                    return (
                      <button
                        key={`${slide.mediaType}:${slide.id}`}
                        type="button"
                        role="tab"
                        aria-selected={current}
                        aria-label={`Show ${slide.title}`}
                        onClick={() => setHeroIndex(idx)}
                        className="btn-tactile inline-flex h-8 items-center justify-center px-1 focus:outline-none"
                      >
                        <span
                          className={`relative block h-2 overflow-hidden rounded-full transition-[width,background-color] duration-200 ${
                            current
                              ? "w-8 bg-white/30"
                              : "w-2 bg-white/40 hover:bg-white/70"
                          }`}
                        >
                          {current && (
                            <span
                              key={`fill-${heroIndex}-${heroPaused ? "p" : "r"}`}
                              className={`absolute inset-0 rounded-full bg-white ${
                                heroPaused ? "" : "hero-dot-fill"
                              }`}
                            />
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        ) : (
          <section className="mx-auto max-w-[1520px] px-4 pt-6 sm:px-6 lg:px-12">
            <div className="glass-panel rounded-3xl p-8">
              <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-[#FF5C93]">
                BeamCube Connected · Add TMDB Key for Full Catalog
              </span>
              <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
                Watch together, in perfect lockstep
              </h1>
              <p className="mt-2 max-w-[54ch] text-sm text-white/75">
                Add your TMDB token in .env.local to load trending posters and
                search, or start a synced BeamCube party directly by TMDB ID:
              </p>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const parsed = Number(quickId);
                  if (!Number.isInteger(parsed) || parsed <= 0) return;
                  startParty({ mediaType: quickType, tmdbId: parsed });
                }}
                className="mt-5 flex flex-wrap items-center gap-3"
              >
                <GlassSelect
                  value={quickType}
                  ariaLabel="Media type"
                  onChange={(v) => setQuickType(v === "tv" ? "tv" : "movie")}
                  options={[
                    { value: "movie", label: "Movie" },
                    { value: "tv", label: "Series" },
                  ]}
                />
                <input
                  type="number"
                  min={1}
                  value={quickId}
                  onChange={(e) => setQuickId(e.target.value)}
                  className="h-10 w-36 rounded-full border border-white/15 bg-black/35 px-4 text-sm text-white"
                />
                <button
                  type="submit"
                  className="btn-tactile inline-flex h-10 items-center gap-2 rounded-full bg-white px-6 text-sm font-bold text-[#07070b]"
                >
                  <UsersThree size={16} weight="fill" />
                  <span>Start Watch Party</span>
                </button>
              </form>
            </div>
          </section>
        )}

        {/* Browse by Provider (CineJoy signature) + Genre Quick Strip + Continue Watching */}
        <div className="mx-auto max-w-[1520px] space-y-8 px-4 sm:px-6 lg:px-12">
          <RevealSection staggerSelector="[data-gsap-item]" staggerSec={0.03}>
            <ProviderStrip providers={catalog.providers} />
          </RevealSection>

          <div className="no-scrollbar touch-rail flex items-center gap-2 overflow-x-auto pb-1">
            <Link
              href="/party"
              prefetch={false}
              className="btn-tactile inline-flex shrink-0 snap-start items-center gap-2 rounded-full bg-[#FF5C93]/18 px-4 py-2 text-xs font-semibold text-[#ffb3cd] ring-1 ring-[#FF5C93]/45 backdrop-blur-md hover:bg-[#FF5C93]/28"
            >
              <UsersThree size={15} weight="fill" className="text-[#FF5C93]" />
              <span>Join or Create Party</span>
            </Link>
            {catalog.categories.map((cat) => (
              <Link
                key={cat.id}
                href={`/explore?type=movie&genre=${cat.id}`}
                prefetch={false}
                className="glass-panel btn-tactile shrink-0 snap-start rounded-full px-4 py-2 text-xs font-medium text-white/85 hover:border-white/30 hover:text-white"
              >
                {cat.name}
              </Link>
            ))}
          </div>

          {progress.length > 0 && (
            <RevealSection
              staggerSelector="[data-gsap-item]"
              refreshKey={progress.length}
            >
              <div
                data-gsap-heading=""
                className="mb-3 flex items-center justify-between"
              >
                <h2 className="text-lg font-semibold text-white">
                  Continue Watching
                </h2>
                <Link
                  href="/continue"
                  prefetch={false}
                  className="text-xs font-medium text-white/65 hover:text-[#FF5C93]"
                >
                  View all
                </Link>
              </div>
              <div className="no-scrollbar touch-rail -mx-4 flex gap-3.5 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-2 sm:gap-4 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-4">
                {progress.slice(0, 8).map((item) => {
                  const thumb = item.backdropPath
                    ? `https://image.tmdb.org/t/p/w780${item.backdropPath}`
                    : item.posterPath
                      ? `https://image.tmdb.org/t/p/w500${item.posterPath}`
                      : null;
                  const pct =
                    item.durationSec > 0
                      ? Math.min(
                          100,
                          Math.max(
                            4,
                            (item.positionSec / item.durationSec) * 100
                          )
                        )
                      : 15;
                  return (
                    <div
                      key={`${item.mediaType}:${item.tmdbId}`}
                      data-gsap-item=""
                      className="episode-card glass-panel group/cw relative aspect-video w-[78vw] max-w-[300px] shrink-0 snap-start overflow-hidden rounded-2xl sm:w-auto sm:max-w-none"
                    >
                      <Link
                        href={buildContinueWatchHref(item)}
                        prefetch={false}
                        className="btn-tactile absolute inset-0 block text-left focus:outline-none"
                      >
                        {thumb && (
                          <Image
                            src={thumb}
                            alt={item.title}
                            fill
                            sizes="360px"
                            className="episode-img object-cover"
                          />
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-black/15" />
                        <div className="absolute inset-x-3.5 bottom-3">
                          <p className="truncate text-sm font-semibold text-white">
                            {item.title}
                          </p>
                          <div className="mt-1 flex items-center justify-between font-mono text-[11px] text-white/75">
                            <span>{formatClock(item.positionSec)}</span>
                            <span>
                              {item.durationSec > 0
                                ? formatClock(item.durationSec)
                                : "Resume"}
                            </span>
                          </div>
                          <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-white/25">
                            <div
                              className="h-full rounded-full bg-[#FF5C93]"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      </Link>

                      {/* Top-right remove button: always clear and tappable on mobile, subtle until hover on desktop */}
                      <button
                        type="button"
                        aria-label={`Remove ${item.title} from Continue Watching`}
                        title="Remove from Continue Watching"
                        onClick={(e) => {
                          e.stopPropagation();
                          removeContinueItem(item);
                        }}
                        className="btn-tactile absolute right-2.5 top-2.5 z-10 inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-black/65 text-white/90 shadow-lg backdrop-blur-md transition-[opacity,background-color,border-color,color,transform] duration-150 hover:border-[#FF5C93]/65 hover:bg-black/85 hover:text-[#FF5C93] lg:opacity-70 lg:group-hover/cw:opacity-100"
                      >
                        <X size={14} weight="bold" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </RevealSection>
          )}
        </div>

        {/* GSAP Scroll-Revealed 2:3 Cinema Poster Rails */}
        <div className="mx-auto max-w-[1600px] space-y-9">
          <RevealSection staggerSelector="[data-gsap-item]">
            <PosterRail
              title="Trending Movies"
              viewAllHref="/explore?type=movie"
              items={catalog.trendingMovies}
              favorites={favorites}
              busyId={busyId}
              onStartParty={(m) =>
                startParty({
                  mediaType: "movie",
                  tmdbId: m.id,
                  title: m.title,
                  posterPath: m.posterPath,
                  backdropPath: m.backdropPath,
                })
              }
              onToggleFavorite={toggleFavorite}
            />
          </RevealSection>

          <RevealSection staggerSelector="[data-gsap-item]" delayMs={40}>
            <PosterRail
              title="Trending Series"
              viewAllHref="/explore?type=tv"
              items={catalog.trendingSeries}
              favorites={favorites}
              busyId={busyId}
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
          </RevealSection>

          <RevealSection staggerSelector="[data-gsap-item]" delayMs={60}>
            <PosterRail
              title="Top Rated Cinema"
              viewAllHref="/explore?type=movie"
              items={catalog.topRatedMovies}
              favorites={favorites}
              busyId={busyId}
              onStartParty={(m) =>
                startParty({
                  mediaType: "movie",
                  tmdbId: m.id,
                  title: m.title,
                  posterPath: m.posterPath,
                  backdropPath: m.backdropPath,
                })
              }
              onToggleFavorite={toggleFavorite}
            />
          </RevealSection>

          <RevealSection staggerSelector="[data-gsap-item]" delayMs={80}>
            <PosterRail
              title="Popular Right Now"
              viewAllHref="/explore?type=movie"
              items={catalog.popularMovies}
              favorites={favorites}
              busyId={busyId}
              onStartParty={(m) =>
                startParty({
                  mediaType: "movie",
                  tmdbId: m.id,
                  title: m.title,
                  posterPath: m.posterPath,
                  backdropPath: m.backdropPath,
                })
              }
              onToggleFavorite={toggleFavorite}
            />
          </RevealSection>
        </div>

        {/* Endless Scroll Discovery Feed on Home */}
        {catalog.configured && (
          <section className="mx-auto max-w-[1520px] space-y-5 px-4 pt-2 sm:px-6 lg:px-12">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold tracking-tight text-white/95 sm:text-xl">
                  Keep Exploring
                </h2>
                <p className="text-xs text-white/55">
                  Scroll endlessly to uncover more movies and series to watch
                  together.
                </p>
              </div>
              <div className="glass-panel inline-flex rounded-full p-1">
                {(["movie", "tv"] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setFeedType(t)}
                    className={`btn-tactile rounded-full px-4 py-1.5 text-xs font-semibold ${
                      feedType === t
                        ? "bg-white text-[#07070b]"
                        : "text-white/75 hover:text-white"
                    }`}
                  >
                    {t === "movie" ? "Movies" : "Series"}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
              {feedItems.map((item) => (
                <PosterCard
                  key={`feed:${item.mediaType}:${item.id}`}
                  item={item}
                  fluid
                  favorited={favorites.has(`${item.mediaType}:${item.id}`)}
                  creatingParty={busyId === `${item.mediaType}:${item.id}`}
                  onStartParty={(m) =>
                    startParty({
                      mediaType: m.mediaType,
                      tmdbId: m.id,
                      title: m.title,
                      posterPath: m.posterPath,
                      backdropPath: m.backdropPath,
                      season: m.mediaType === "tv" ? 1 : undefined,
                      episode: m.mediaType === "tv" ? 1 : undefined,
                    })
                  }
                  onToggleFavorite={toggleFavorite}
                />
              ))}

              {feedLoading &&
                Array.from({ length: 6 }).map((_, i) => (
                  <div
                    key={`feed-skel-${i}`}
                    className="aspect-[2/3] animate-pulse rounded-xl bg-white/[0.08]"
                  />
                ))}
            </div>

            <div ref={feedSentinelRef} className="flex justify-center py-4">
              {feedLoading ? (
                <span className="glass-pill inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-medium text-white/75">
                  <span className="h-2 w-2 animate-ping rounded-full bg-[#FF5C93]" />
                  <span>Loading more titles...</span>
                </span>
              ) : !feedHasMore && feedItems.length > 0 ? (
                <span className="text-xs text-white/40">
                  You explored {feedItems.length} more titles
                </span>
              ) : null}
            </div>
          </section>
        )}

        <footer className="mx-auto max-w-[1520px] border-t border-white/10 px-4 py-8 text-center text-xs text-white/50 sm:px-6 lg:px-12">
          <p>
            Contigo synchronizes watch parties using TMDB metadata and your
            personal BeamCube server.
          </p>
        </footer>
      </div>
    </AppShell>
  );
}
