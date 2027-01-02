"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { DisplayNameModal } from "@/components/DisplayNameModal";
import { PosterCard } from "@/components/PosterCard";
import {
  hasCustomDisplayName,
  loadLocalProfile,
  loadTabSessionId,
  type LocalProfile,
} from "@/lib/client-id";
import {
  readLocalFavorites,
  toggleLocalFavoriteItem,
  writeLocalFavorites,
} from "@/lib/local-library";
import type { FavoriteItem, MediaItem } from "@/lib/types";

export default function FavoritesPage() {
  const router = useRouter();
  const [items, setItems] = useState<FavoriteItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pendingItem, setPendingItem] = useState<MediaItem | null>(null);

  useEffect(() => {
    const local = readLocalFavorites();
    const profile = loadLocalProfile();
    if (local.length > 0) {
      setItems(local);
      setLoading(false);
      if (!profile.syncLinked) return;
    }
    fetch(`/api/favorites?clientId=${encodeURIComponent(profile.clientId)}`)
      .then((r) => r.json())
      .then((d) => {
        const fetched = (d.items ?? []) as FavoriteItem[];
        if (fetched.length > 0) {
          writeLocalFavorites(fetched);
          setItems(fetched);
        }
      })
      .finally(() => setLoading(false));
  }, []);

  async function launchParty(item: MediaItem, profile: LocalProfile) {
    setBusyId(`${item.mediaType}:${item.id}`);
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

  function startParty(item: MediaItem) {
    const profile = loadLocalProfile();
    if (!hasCustomDisplayName(profile)) {
      setPendingItem(item);
      return;
    }
    launchParty(item, profile);
  }

  async function removeFavorite(item: MediaItem) {
    const profile = loadLocalProfile();
    const { items: nextItems } = toggleLocalFavoriteItem(item);
    setItems(nextItems);
    fetch("/api/favorites", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        clientId: profile.clientId,
        mediaType: item.mediaType,
        tmdbId: item.id,
        title: item.title,
      }),
    }).catch(() => {});
  }

  return (
    <AppShell ambientBackdropPath={items[0]?.backdropPath ?? null}>
      <DisplayNameModal
        open={pendingItem !== null}
        title="Pick your host name"
        subtitle="Set the display name friends will see in your Watch Party. Saved in your browser automatically."
        confirmLabel="Start Watch Party"
        onClose={() => setPendingItem(null)}
        onConfirm={(updated) => {
          const item = pendingItem;
          setPendingItem(null);
          if (item) launchParty(item, updated);
        }}
      />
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
