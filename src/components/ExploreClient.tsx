"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { MagnifyingGlass } from "@phosphor-icons/react";
import { AppShell } from "./AppShell";
import { PosterCard } from "./PosterCard";
import { ProviderStrip } from "./ProviderStrip";
import { RevealSection } from "./RevealSection";
import { loadLocalProfile, loadTabSessionId } from "@/lib/client-id";
import type {
  FavoriteItem,
  GenreItem,
  MediaItem,
  MediaType,
  ProviderItem,
} from "@/lib/types";

interface ExploreClientProps {
  configured: boolean;
  initialQuery: string;
  initialType: MediaType;
  initialGenreId?: number;
  initialProviderId?: number;
  initialItems: MediaItem[];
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
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [favorites, setFavorites] = useState<Set<string>>(new Set());

  useEffect(() => {
    setItems(initialItems);
    setSearchInput(initialQuery);
    setMediaType(initialType);
    setGenreId(initialGenreId);
    setProviderId(initialProviderId);
  }, [
    initialItems,
    initialQuery,
    initialType,
    initialGenreId,
    initialProviderId,
  ]);

  useEffect(() => {
    const profile = loadLocalProfile();
    fetch(`/api/favorites?clientId=${encodeURIComponent(profile.clientId)}`)
      .then((r) => r.json())
      .then((d) => {
        const list = (d.items ?? []) as FavoriteItem[];
        setFavorites(new Set(list.map((f) => `${f.mediaType}:${f.tmdbId}`)));
      })
      .catch(() => {});
  }, []);

  async function applyFilter(
    nextType: MediaType,
    nextGenre?: number,
    nextProvider?: number
  ) {
    setMediaType(nextType);
    setGenreId(nextGenre);
    setProviderId(nextProvider);
    const params = new URLSearchParams({ type: nextType });
    if (nextGenre) params.set("genre", String(nextGenre));
    if (nextProvider) params.set("provider", String(nextProvider));
    router.replace(`/explore?${params.toString()}`);

    if (!configured) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/tmdb/discover?${params.toString()}`);
      const data = await res.json();
      setItems(data.results ?? []);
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

  async function startParty(item: MediaItem) {
    const key = `${item.mediaType}:${item.id}`;
    setBusyId(key);
    try {
      const profile = loadLocalProfile();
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
        ) : items.length === 0 ? (
          <div className="glass-panel rounded-3xl p-10 text-center text-sm text-white/65">
            No titles found matching this filter.
          </div>
        ) : (
          <RevealSection
            staggerSelector="[data-gsap-item]"
            staggerSec={0.03}
            refreshKey={`${mediaType}:${genreId ?? "all"}:${providerId ?? "all"}:${initialQuery}:${items.length}`}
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
            </div>
          </RevealSection>
        )}
      </div>
    </AppShell>
  );
}
