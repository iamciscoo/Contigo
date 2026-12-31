"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AppShell } from "./AppShell";
import { MediaCard } from "./MediaCard";
import { loadLocalProfile, loadTabSessionId } from "@/lib/client-id";
import type { FavoriteItem, GenreItem, MediaItem, MediaType } from "@/lib/types";

interface ExploreClientProps {
  configured: boolean;
  initialQuery: string;
  initialType: MediaType;
  initialGenreId?: number;
  initialItems: MediaItem[];
  genres: GenreItem[];
}

export function ExploreClient({
  configured,
  initialQuery,
  initialType,
  initialGenreId,
  initialItems,
  genres,
}: ExploreClientProps) {
  const router = useRouter();
  const [items, setItems] = useState<MediaItem[]>(initialItems);
  const [mediaType, setMediaType] = useState<MediaType>(initialType);
  const [genreId, setGenreId] = useState<number | undefined>(initialGenreId);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [favorites, setFavorites] = useState<Set<string>>(new Set());

  useEffect(() => {
    setItems(initialItems);
    setMediaType(initialType);
    setGenreId(initialGenreId);
  }, [initialItems, initialType, initialGenreId]);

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

  async function applyFilter(nextType: MediaType, nextGenre?: number) {
    setMediaType(nextType);
    setGenreId(nextGenre);
    const params = new URLSearchParams({ type: nextType });
    if (nextGenre) params.set("genre", String(nextGenre));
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

  return (
    <AppShell initialQuery={initialQuery}>
      <div className="space-y-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-white">
              {initialQuery ? `Search: "${initialQuery}"` : "Explore Catalog"}
            </h1>
            <p className="mt-1 text-xs text-slate-400">
              Browse TMDB movies and series, then start a synchronized Watch Party in one click.
            </p>
          </div>

          {!initialQuery && (
            <div className="inline-flex rounded-full border border-white/10 bg-[#0f1a24] p-1">
              {(["movie", "tv"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => applyFilter(t, genreId)}
                  className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                    mediaType === t
                      ? "bg-[#2bf0e3] text-[#071519]"
                      : "text-slate-300 hover:text-white"
                  }`}
                >
                  {t === "movie" ? "Movies" : "Series"}
                </button>
              ))}
            </div>
          )}
        </div>

        {!initialQuery && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => applyFilter(mediaType, undefined)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                !genreId
                  ? "bg-[#163440] text-[#2bf0e3] ring-1 ring-[#2bf0e3]/40"
                  : "bg-[#101c26] text-slate-300 hover:bg-[#162634]"
              }`}
            >
              All Genres
            </button>
            {genres.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => applyFilter(mediaType, g.id)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                  genreId === g.id
                    ? "bg-[#163440] text-[#2bf0e3] ring-1 ring-[#2bf0e3]/40"
                    : "bg-[#101c26] text-slate-300 hover:bg-[#162634]"
                }`}
              >
                {g.name}
              </button>
            ))}
          </div>
        )}

        {!configured ? (
          <div className="rounded-2xl border border-[#2bf0e3]/25 bg-[#0f1c26] p-6 text-sm text-slate-300">
            TMDB is not configured yet. Add{" "}
            <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-xs text-[#2bf0e3]">
              TMDB_READ_ACCESS_TOKEN
            </code>{" "}
            or{" "}
            <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-xs text-[#2bf0e3]">
              TMDB_API_KEY
            </code>{" "}
            to <code className="font-mono text-xs text-white">.env.local</code>, or launch a Watch Party directly by TMDB ID on the Watch Party page.
          </div>
        ) : loading ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <div
                key={i}
                className="aspect-[16/12] animate-pulse rounded-2xl bg-[#101c26]"
              />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/10 bg-[#0d1720] p-8 text-center text-sm text-slate-400">
            No titles found matching this filter.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {items.map((item) => (
              <MediaCard
                key={`${item.mediaType}:${item.id}`}
                item={item}
                favorited={favorites.has(`${item.mediaType}:${item.id}`)}
                creatingParty={busyId === `${item.mediaType}:${item.id}`}
                onStartParty={startParty}
                onToggleFavorite={toggleFavorite}
              />
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
