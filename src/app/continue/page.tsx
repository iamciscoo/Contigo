"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Play, UsersThree, X } from "@phosphor-icons/react";
import { AppShell } from "@/components/AppShell";
import { DisplayNameModal } from "@/components/DisplayNameModal";
import {
  hasCustomDisplayName,
  loadLocalProfile,
  loadTabSessionId,
  type LocalProfile,
} from "@/lib/client-id";
import {
  buildContinueWatchHref,
  readLocalProgress,
  removeLocalProgressItem,
  writeLocalProgress,
} from "@/lib/local-library";
import { formatClock } from "@/lib/sync";
import type { WatchProgressItem } from "@/lib/types";

export default function ContinueWatchingPage() {
  const router = useRouter();
  const [items, setItems] = useState<WatchProgressItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [pendingItem, setPendingItem] = useState<WatchProgressItem | null>(null);

  useEffect(() => {
    const local = readLocalProgress();
    const profile = loadLocalProfile();
    if (local.length > 0) {
      setItems(local);
      setLoading(false);
      if (!profile.syncLinked) return;
    }
    fetch(`/api/progress?clientId=${encodeURIComponent(profile.clientId)}`)
      .then((r) => r.json())
      .then((d) => {
        const fetched = (d.items ?? []) as WatchProgressItem[];
        if (fetched.length > 0) {
          writeLocalProgress(fetched);
          setItems(fetched);
        }
      })
      .finally(() => setLoading(false));
  }, []);

  async function launchResumeParty(item: WatchProgressItem, profile: LocalProfile) {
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

  function resumeParty(item: WatchProgressItem) {
    const profile = loadLocalProfile();
    if (!hasCustomDisplayName(profile)) {
      setPendingItem(item);
      return;
    }
    launchResumeParty(item, profile);
  }

  function removeItem(item: WatchProgressItem) {
    const profile = loadLocalProfile();
    const updated = removeLocalProgressItem(item.mediaType, item.tmdbId);
    setItems(updated);
    if (profile.clientId) {
      fetch(
        `/api/progress?clientId=${encodeURIComponent(profile.clientId)}&type=${item.mediaType}&id=${item.tmdbId}`,
        { method: "DELETE" }
      ).catch(() => {});
    }
  }

  return (
    <AppShell ambientBackdropPath={items[0]?.backdropPath ?? null}>
      <DisplayNameModal
        open={pendingItem !== null}
        title="Pick your host name"
        subtitle="Set the display name friends will see in your Watch Party. Saved in your browser automatically."
        confirmLabel="Resume Watch Party"
        onClose={() => setPendingItem(null)}
        onConfirm={(updated) => {
          const item = pendingItem;
          setPendingItem(null);
          if (item) launchResumeParty(item, updated);
        }}
      />
      <div className="mx-auto max-w-[1520px] space-y-6 px-4 sm:px-6 lg:px-12">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-white">
            Continue Watching
          </h1>
          <p className="mt-1 text-xs text-white/55">
            Resume right where you left off in Solo Mode, or jump straight into
            a Watch Room.
          </p>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div
                key={i}
                className="aspect-video animate-pulse rounded-2xl bg-white/[0.05]"
              />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="glass-panel rounded-3xl p-10 text-center text-sm text-white/55">
            Nothing in progress yet. Play a movie or series to save your spot
            automatically.
          </div>
        ) : (
          <div className="no-scrollbar touch-rail -mx-4 flex gap-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-3">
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

              const soloHref = buildContinueWatchHref(item);

              return (
                <div
                  key={`${item.mediaType}:${item.tmdbId}`}
                  className="glass-panel group/cw w-[82vw] max-w-[320px] shrink-0 snap-start overflow-hidden rounded-2xl sm:w-auto sm:max-w-none"
                >
                  <div className="relative aspect-video bg-black/50">
                    <Link
                      href={soloHref}
                      prefetch={false}
                      className="absolute inset-0 block focus:outline-none"
                    >
                      {img && (
                        <Image
                          src={img}
                          alt={item.title}
                          fill
                          sizes="420px"
                          className="object-cover"
                        />
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-transparent to-black/15" />

                      <div className="absolute inset-x-4 bottom-3">
                        <p className="truncate font-semibold text-white">
                          {item.title}
                        </p>
                        <div className="mt-1 flex items-center justify-between font-mono text-[11px] text-white/75">
                          <span>{formatClock(item.positionSec)}</span>
                          <span>
                            {item.durationSec > 0
                              ? formatClock(item.durationSec)
                              : ""}
                          </span>
                        </div>
                        <div className="mt-1 h-1 overflow-hidden rounded-full bg-white/20">
                          <div
                            className="h-full rounded-full bg-[#FF5C93]"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    </Link>

                    <button
                      type="button"
                      aria-label={`Remove ${item.title} from Continue Watching`}
                      title="Remove from Continue Watching"
                      onClick={(e) => {
                        e.stopPropagation();
                        removeItem(item);
                      }}
                      className="btn-tactile absolute right-2.5 top-2.5 z-10 inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-black/65 text-white/90 shadow-lg backdrop-blur-md transition-[opacity,background-color,border-color,color,transform] duration-150 hover:border-[#FF5C93]/65 hover:bg-black/85 hover:text-[#FF5C93] lg:opacity-75 lg:group-hover/cw:opacity-100"
                    >
                      <X size={14} weight="bold" />
                    </button>
                  </div>
                  <div className="flex items-center gap-2 p-3">
                    <Link
                      href={soloHref}
                      prefetch={false}
                      className="btn-tactile inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-white py-2 text-xs font-bold text-[#07070b] hover:bg-white/90"
                    >
                      <Play size={14} weight="fill" />
                      <span>Resume Solo</span>
                    </Link>
                    <button
                      type="button"
                      onClick={() => resumeParty(item)}
                      className="btn-tactile inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full border border-white/15 bg-white/[0.08] px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/15"
                    >
                      <UsersThree
                        size={14}
                        weight="fill"
                        className="text-[#FF5C93]"
                      />
                      <span>Watch Room</span>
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
