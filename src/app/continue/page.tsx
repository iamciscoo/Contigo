"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { UsersThree } from "@phosphor-icons/react";
import { AppShell } from "@/components/AppShell";
import { loadLocalProfile, loadTabSessionId } from "@/lib/client-id";
import { formatClock } from "@/lib/sync";
import type { WatchProgressItem } from "@/lib/types";

export default function ContinueWatchingPage() {
  const router = useRouter();
  const [items, setItems] = useState<WatchProgressItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const profile = loadLocalProfile();
    fetch(`/api/progress?clientId=${encodeURIComponent(profile.clientId)}`)
      .then((r) => r.json())
      .then((d) => setItems(d.items ?? []))
      .finally(() => setLoading(false));
  }, []);

  async function resumeParty(item: WatchProgressItem) {
    const profile = loadLocalProfile();
    const res = await fetch("/api/parties", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mediaType: item.mediaType,
        tmdbId: item.tmdbId,
        title: item.title,
        posterPath: item.posterPath,
        backdropPath: item.backdropPath,
        season: item.season,
        episode: item.episode,
        positionSec: item.positionSec,
        clientId: loadTabSessionId(),
        displayName: profile.displayName,
      }),
    });
    const data = await res.json();
    if (res.ok && data.party?.code) router.push(`/party/${data.party.code}`);
  }

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Continue Watching
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Pick up right where your last session paused, in a fresh watch party.
          </p>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div
                key={i}
                className="aspect-video animate-pulse rounded-2xl bg-[#101c26]"
              />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/10 bg-[#0d1720] p-8 text-center text-sm text-slate-400">
            Nothing in progress yet. Play a movie or series in a watch party to save your spot automatically.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((item) => {
              const img = item.backdropPath
                ? `https://image.tmdb.org/t/p/w780${item.backdropPath}`
                : item.posterPath
                  ? `https://image.tmdb.org/t/p/w500${item.posterPath}`
                  : null;
              const pct =
                item.durationSec > 0
                  ? Math.min(100, (item.positionSec / item.durationSec) * 100)
                  : 15;

              return (
                <div
                  key={`${item.mediaType}:${item.tmdbId}`}
                  className="overflow-hidden rounded-2xl border border-white/[0.07] bg-[#101c26]"
                >
                  <div className="relative aspect-video bg-[#0b131b]">
                    {img && (
                      <Image
                        src={img}
                        alt={item.title}
                        fill
                        sizes="400px"
                        className="object-cover"
                      />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-[#091016] via-transparent to-transparent" />
                    <div className="absolute inset-x-4 bottom-3">
                      <p className="truncate font-semibold text-white">
                        {item.title}
                      </p>
                      <div className="mt-1 flex items-center justify-between font-mono text-[11px] text-slate-300">
                        <span>{formatClock(item.positionSec)}</span>
                        <span>
                          {item.durationSec > 0
                            ? formatClock(item.durationSec)
                            : ""}
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/20">
                        <div
                          className="h-full rounded-full bg-[#2bf0e3]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                  <div className="p-3">
                    <button
                      type="button"
                      onClick={() => resumeParty(item)}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#2bf0e3] py-2 text-xs font-bold text-[#071519] hover:bg-[#53f7ec]"
                    >
                      <UsersThree size={15} weight="fill" />
                      <span>Resume in Watch Party</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
