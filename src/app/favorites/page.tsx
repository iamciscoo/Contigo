"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { PosterCard } from "@/components/PosterCard";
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
    <AppShell ambientBackdropPath={items[0]?.backdropPath ?? null}>
      <div className="mx-auto max-w-[1520px] space-y-6 px-4 sm:px-6 lg:px-12">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-white">
            My List
          </h1>
          <p className="mt-1 text-xs text-white/55">
            Saved movies and series queued for your next watch party.
          </p>
        </div>

        {loading ? (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {Array.from({ length: 5 }).map((_, i) => (
              <div
                key={i}
                className="aspect-[2/3] animate-pulse rounded-xl bg-white/[0.05]"
              />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="glass-panel rounded-3xl p-10 text-center text-sm text-white/55">
            Your list is empty. Tap + or the heart icon on any title to save it
            here.
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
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
                <PosterCard
                  key={`${fav.mediaType}:${fav.tmdbId}`}
                  item={cardItem}
                  fluid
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
