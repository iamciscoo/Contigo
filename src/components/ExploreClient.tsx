"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { MagnifyingGlass } from "@phosphor-icons/react";
import { AppShell } from "./AppShell";
import { DisplayNameModal } from "./DisplayNameModal";
import { PosterCard } from "./PosterCard";
import { ProviderStrip } from "./ProviderStrip";
import { RevealSection } from "./RevealSection";
import { mergeUniqueMediaItems } from "@/lib/catalog-helpers";
import {
  hasCustomDisplayName,
  loadLocalProfile,
  loadTabSessionId,
  type LocalProfile,
} from "@/lib/client-id";
import {
  readLocalFavorites,
  toggleLocalFavoriteItem,
} from "@/lib/local-library";
import { buildPersonHref } from "@/lib/media-slug";
import type {
  FavoriteItem,
  GenreItem,
  MediaItem,
  MediaType,
  PersonSearchResult,
  ProviderItem,
} from "@/lib/types";

interface ExploreClientProps {
  configured: boolean;
  initialQuery: string;
  initialType: MediaType;
  initialGenreId?: number;
  initialProviderId?: number;
  initialItems: MediaItem[];
  initialPeople?: PersonSearchResult[];
  genres: GenreItem[];
  providers: ProviderItem[];
}

export function ExploreClient({
  configured,
  initialQuery,
  initialType,
  initialGenreId,
  initialProviderId,
  initialItems,
  initialPeople = [],
  genres,
  providers,
}: ExploreClientProps) {
  const router = useRouter();
  const [items, setItems] = useState<MediaItem[]>(initialItems);
  const [searchInput, setSearchInput] = useState(initialQuery);
  const [mediaType, setMediaType] = useState<MediaType>(initialType);
  const [genreId, setGenreId] = useState<number | undefined>(initialGenreId);
  const [providerId, setProviderId] = useState<number | undefined>(
    initialProviderId
  );
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(configured && initialItems.length >= 12);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [favorites, setFavorites] = useState<Set<string>>(new Set());
  const [pendingPartyItem, setPendingPartyItem] = useState<MediaItem | null>(
    null
  );

  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const loadingMoreRef = useRef(false);
  const filterKeyRef = useRef("");

  const filterKey = `${mediaType}:${genreId ?? "all"}:${providerId ?? "all"}:${initialQuery}`;
  filterKeyRef.current = filterKey;

  useEffect(() => {
    setItems(initialItems);
    setSearchInput(initialQuery);
    setMediaType(initialType);
    setGenreId(initialGenreId);
    setProviderId(initialProviderId);
    setPage(1);
    setHasMore(configured && initialItems.length >= 12);
    setLoadingMore(false);
    loadingMoreRef.current = false;
  }, [
    configured,
    initialItems,
    initialQuery,
    initialType,
    initialGenreId,
    initialProviderId,
  ]);

  useEffect(() => {
    const list = readLocalFavorites();
    setFavorites(new Set(list.map((f) => `${f.mediaType}:${f.tmdbId}`)));
  }, []);

  const loadNextPage = useCallback(async () => {
    if (!configured || loading || !hasMore || loadingMoreRef.current) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    const activeKey = filterKeyRef.current;
    const nextPage = page + 1;

    try {
      let url: string;
      if (initialQuery) {
        url = `/api/tmdb/search?q=${encodeURIComponent(initialQuery)}&page=${nextPage}`;
      } else {
        const params = new URLSearchParams({
          type: mediaType,
          page: String(nextPage),
        });
        if (genreId) params.set("genre", String(genreId));
        if (providerId) params.set("provider", String(providerId));
        url = `/api/tmdb/discover?${params.toString()}`;
      }

      const res = await fetch(url);
      if (!res.ok || filterKeyRef.current !== activeKey) return;
      const data = await res.json();
      const incoming = (data.results ?? []) as MediaItem[];

      setItems((prev) => mergeUniqueMediaItems(prev, incoming));
      setPage(nextPage);
      setHasMore(Boolean(data.hasMore) && incoming.length > 0 && nextPage < 40);
    } catch {
      setHasMore(false);
    } finally {
      if (filterKeyRef.current === activeKey) {
        setLoadingMore(false);
        loadingMoreRef.current = false;
      }
    }
  }, [configured, genreId, hasMore, initialQuery, loading, mediaType, page, providerId]);

  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || !hasMore || loading) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          loadNextPage();
        }
      },
      { rootMargin: "480px 0px" }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, loading, loadNextPage]);

  async function applyFilter(
    nextType: MediaType,
    nextGenre?: number,
    nextProvider?: number
  ) {
    setMediaType(nextType);
    setGenreId(nextGenre);
    setProviderId(nextProvider);
    setPage(1);
    setHasMore(configured);
    loadingMoreRef.current = false;

    const params = new URLSearchParams({ type: nextType });
    if (nextGenre) params.set("genre", String(nextGenre));
    if (nextProvider) params.set("provider", String(nextProvider));
    router.replace(`/explore?${params.toString()}`);

    if (!configured) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/tmdb/discover?${params.toString()}`);
      const data = await res.json();
      const nextItems = (data.results ?? []) as MediaItem[];
      setItems(nextItems);
      setHasMore(Boolean(data.hasMore) && nextItems.length > 0);
    } finally {
      setLoading(false);
    }
  }

  function submitSearch(e: FormEvent) {
    e.preventDefault();
    const trimmed = searchInput.trim();
    router.push(
      trimmed ? `/explore?q=${encodeURIComponent(trimmed)}` : "/explore"
    );
  }

  async function launchPartyWithProfile(item: MediaItem, profile: LocalProfile) {
    const key = `${item.mediaType}:${item.id}`;
    setBusyId(key);
    try {
      const res = await fetch("/api/parties", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mediaType: item.mediaType,
          tmdbId: item.id,
          title: item.title,
          posterPath: item.posterPath,
          backdropPath: item.backdropPath,
          season: 1,
          episode: 1,
          clientId: loadTabSessionId(),
          displayName: profile.displayName,
        }),
      });
      const data = await res.json();
      if (res.ok && data.party?.code) {
        router.push(`/party/${data.party.code}`);
      }
    } finally {
      setBusyId(null);
    }
  }

  function startParty(item: MediaItem) {
    const profile = loadLocalProfile();
    if (!hasCustomDisplayName(profile)) {
      setPendingPartyItem(item);
      return;
    }
    launchPartyWithProfile(item, profile);
  }

  async function toggleFavorite(item: MediaItem) {
    const profile = loadLocalProfile();
    const { items: nextFavs } = toggleLocalFavoriteItem(item);
    setFavorites(new Set(nextFavs.map((f) => `${f.mediaType}:${f.tmdbId}`)));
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

  const activeProvider = providers.find((p) => p.id === providerId);
  const ambientBackdrop = items[0]?.backdropPath ?? null;

  const heading = initialQuery
    ? `Results for "${initialQuery}"`
    : activeProvider
      ? `${mediaType === "tv" ? "Shows" : "Movies"} on ${activeProvider.name}`
      : mediaType === "tv"
        ? "TV Shows"
        : "Movies";

  return (
    <AppShell initialQuery={initialQuery} ambientBackdropPath={ambientBackdrop}>
      <DisplayNameModal
        open={pendingPartyItem !== null}
        title="Pick your host name"
        subtitle="Set the display name friends will see in your Watch Party. Saved in your browser automatically."
        confirmLabel="Start Watch Party"
        onClose={() => setPendingPartyItem(null)}
        onConfirm={(updated) => {
          const next = pendingPartyItem;
          setPendingPartyItem(null);
          if (next) launchPartyWithProfile(next, updated);
        }}
      />

      <div className="mx-auto max-w-[1520px] space-y-7 px-4 sm:px-6 lg:px-12">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight text-white drop-shadow">
              {heading}
            </h1>
            <p className="mt-1 text-xs text-white/65">
              Filter by streaming provider, genre, or keyword, then start a
              private Watch Party in one click.
            </p>
          </div>

          <form
            onSubmit={submitSearch}
            className="glass-pill flex w-full items-center gap-2 rounded-full px-4 py-2 sm:w-80"
          >
            <MagnifyingGlass size={16} className="shrink-0 text-white/60" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search titles..."
              className="h-7 min-w-0 flex-1 bg-transparent text-base text-white placeholder:text-white/50 focus:outline-none sm:text-xs"
            />
          </form>
        </div>

        {/* Provider Filter Rail */}
        {!initialQuery && providers.length > 0 && (
          <RevealSection staggerSelector="[data-gsap-item]" staggerSec={0.03}>
            <ProviderStrip
              providers={providers}
              activeProviderId={providerId}
              onSelectProvider={(nextProvider) =>
                applyFilter(mediaType, genreId, nextProvider)
              }
            />
          </RevealSection>
        )}

        {!initialQuery && (
          <div className="no-scrollbar touch-rail flex flex-nowrap items-center gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
            <div className="glass-panel inline-flex shrink-0 snap-start rounded-full p-1">
              {(["movie", "tv"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => applyFilter(t, genreId, providerId)}
                  className={`btn-tactile rounded-full px-4 py-1.5 text-xs font-semibold ${
                    mediaType === t
                      ? "bg-white text-[#07070b]"
                      : "text-white/75 hover:text-white"
                  }`}
                >
                  {t === "movie" ? "Movies" : "Shows"}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => applyFilter(mediaType, undefined, providerId)}
              className={`btn-tactile shrink-0 snap-start rounded-full px-3.5 py-2 text-xs font-medium ${
                !genreId
                  ? "bg-[#FF5C93]/18 text-[#ffb3cd] ring-1 ring-[#FF5C93]/45"
                  : "glass-panel text-white/80 hover:border-white/25"
              }`}
            >
              All Genres
            </button>
            {genres.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => applyFilter(mediaType, g.id, providerId)}
                className={`btn-tactile shrink-0 snap-start rounded-full px-3.5 py-2 text-xs font-medium ${
                  genreId === g.id
                    ? "bg-[#FF5C93]/18 text-[#ffb3cd] ring-1 ring-[#FF5C93]/45"
                    : "glass-panel text-white/80 hover:border-white/25"
                }`}
              >
                {g.name}
              </button>
            ))}
          </div>
        )}

        {/* Matching Cast & People on Actor/Name Search */}
        {initialQuery && initialPeople.length > 0 && (
          <section className="space-y-3">
            <h2 className="text-sm font-semibold text-white/85">
              Cast &amp; People
            </h2>
            <div className="no-scrollbar touch-rail flex gap-4 overflow-x-auto pb-1">
              {initialPeople.map((person) => (
                <Link
                  key={person.id}
                  href={buildPersonHref(person.id, person.name)}
                  prefetch={false}
                  className="btn-tactile group flex w-24 shrink-0 snap-start flex-col items-center text-center focus:outline-none sm:w-28"
                >
                  <div className="relative h-20 w-20 overflow-hidden rounded-full border border-white/15 bg-white/[0.06] transition-[border-color,transform] duration-200 group-hover:scale-[1.03] group-hover:border-[#FF5C93]/65 sm:h-24 sm:w-24">
                    {person.profilePath ? (
                      <Image
                        src={`https://image.tmdb.org/t/p/w342${person.profilePath}`}
                        alt={person.name}
                        fill
                        sizes="100px"
                        className="object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-xs font-bold text-white/40">
                        {person.name.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                  </div>
                  <p className="mt-2 line-clamp-1 text-xs font-semibold text-white/90 transition-colors group-hover:text-[#ffb3cd]">
                    {person.name}
                  </p>
                  <p className="line-clamp-1 text-[10px] text-white/50">
                    {person.knownForTitles[0] || person.knownForDepartment}
                  </p>
                </Link>
              ))}
            </div>
          </section>
        )}

        {!configured ? (
          <div className="glass-panel rounded-3xl p-6 text-sm text-white/75">
            TMDB is not configured yet. Add TMDB_READ_ACCESS_TOKEN or
            TMDB_API_KEY in .env.local, or start a Watch Party by TMDB ID on the
            Watch Party page.
          </div>
        ) : loading ? (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
            {Array.from({ length: 12 }).map((_, i) => (
              <div
                key={i}
                className="aspect-[2/3] animate-pulse rounded-xl bg-white/10"
              />
            ))}
          </div>
        ) : items.length === 0 && initialPeople.length === 0 ? (
          <div className="glass-panel rounded-3xl p-10 text-center text-sm text-white/65">
            No titles found matching this filter.
          </div>
        ) : items.length === 0 ? null : (
          <div className="space-y-6">
            <RevealSection
              staggerSelector="[data-gsap-item]"
              staggerSec={0.025}
              refreshKey={filterKey}
            >
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                {items.map((item) => (
                  <PosterCard
                    key={`${item.mediaType}:${item.id}`}
                    item={item}
                    fluid
                    favorited={favorites.has(`${item.mediaType}:${item.id}`)}
                    creatingParty={busyId === `${item.mediaType}:${item.id}`}
                    onStartParty={startParty}
                    onToggleFavorite={toggleFavorite}
                  />
                ))}

                {loadingMore &&
                  Array.from({ length: 6 }).map((_, idx) => (
                    <div
                      key={`more-skel-${idx}`}
                      className="aspect-[2/3] animate-pulse rounded-xl bg-white/[0.08]"
                    />
                  ))}
              </div>
            </RevealSection>

            {/* Endless Scroll Sentinel */}
            <div ref={sentinelRef} className="flex justify-center py-4">
              {loadingMore ? (
                <span className="glass-pill inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-medium text-white/75">
                  <span className="h-2 w-2 animate-ping rounded-full bg-[#FF5C93]" />
                  <span>Loading more titles...</span>
                </span>
              ) : !hasMore ? (
                <span className="text-xs text-white/40">
                  Showing all {items.length} titles
                </span>
              ) : (
                <button
                  type="button"
                  onClick={loadNextPage}
                  className="glass-pill btn-tactile rounded-full px-5 py-2 text-xs font-semibold text-white/80 hover:text-white"
                >
                  Load more
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
