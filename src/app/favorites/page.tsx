"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { MediaCard } from "@/components/MediaCard";
import { loadLocalProfile, loadTabSessionId } from "@/lib/client-id";
import type { FavoriteItem, MediaItem } from "@/lib/types";

export default function FavoritesPage() {
  const router = useRouter();
  const [items, setItems] = useState<FavoriteItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    const profile = loadLocalProfile();
    fetch(`/api/favorites?clientId=${encodeURIComponent(profile.clientId)}`)
      .then((r) => r.json())
      .then((d) => setItems(d.items ?? []))
      .finally(() => setLoading(false));
  }, []);

  async function startParty(item: MediaItem) {
    setBusyId(`${item.mediaType}:${item.id}`);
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
          clientId: loadTabSessionId(),
          displayName: profile.displayName,
        }),
      });
      const data = await res.json();
      if (res.ok && data.party?.code) router.push(`/party/${data.party.code}`);
    } finally {
      setBusyId(null);
    }
  }

  async function removeFavorite(item: MediaItem) {
    const profile = loadLocalProfile();
    await fetch("/api/favorites", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        clientId: profile.clientId,
        mediaType: item.mediaType,
        tmdbId: item.id,
        title: item.title,
      }),
    });
    setItems((prev) =>
      prev.filter(
        (f) => !(f.mediaType === item.mediaType && f.tmdbId === item.id)
      )
    );
  }

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Favourites
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Saved movies and series ready for your next watch party.
          </p>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="aspect-[16/12] animate-pulse rounded-2xl bg-[#101c26]"
              />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/10 bg-[#0d1720] p-8 text-center text-sm text-slate-400">
            No favourites saved yet. Click the heart icon on any movie or series to save it here.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {items.map((fav) => {
              const cardItem: MediaItem = {
                id: fav.tmdbId,
                mediaType: fav.mediaType,
                title: fav.title,
                overview: "",
                posterPath: fav.posterPath,
                backdropPath: fav.backdropPath,
                releaseYear: fav.releaseYear ?? "",
                voteAverage: fav.voteAverage ?? 0,
                genreIds: [],
              };
              return (
                <MediaCard
                  key={`${fav.mediaType}:${fav.tmdbId}`}
                  item={cardItem}
                  favorited
                  creatingParty={busyId === `${fav.mediaType}:${fav.tmdbId}`}
                  onStartParty={startParty}
                  onToggleFavorite={removeFavorite}
                />
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
