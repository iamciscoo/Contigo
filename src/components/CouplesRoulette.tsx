"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import {
  ArrowsClockwise,
  CheckCircle,
  Heart,
  Lightning,
  Play,
  Smiley,
  Star,
  Television,
  UsersThree,
} from "@phosphor-icons/react";
import { buildTitleHref, buildWatchHref } from "@/lib/media-slug";
import type { MediaItem, MediaType } from "@/lib/types";

type MoodId = "date_night" | "comedy" | "thriller" | "series_binge";

interface RoulettePick extends MediaItem {
  playable: boolean;
  quality: string | null;
}

const MOODS: Array<{
  id: MoodId;
  label: string;
  hint: string;
  icon: typeof Heart;
}> = [
  { id: "date_night", label: "Date Night", hint: "Romance & warmth", icon: Heart },
  { id: "comedy", label: "Comedy", hint: "Easy laughs", icon: Smiley },
  { id: "thriller", label: "Thriller", hint: "Edge of seat", icon: Lightning },
  {
    id: "series_binge",
    label: "Series Binge",
    hint: "Top-rated shows",
    icon: Television,
  },
];

export function CouplesRoulette({
  creating,
  onStartParty,
}: {
  creating: boolean;
  onStartParty: (params: {
    mediaType: MediaType;
    tmdbId: number;
    title: string;
    posterPath?: string | null;
    backdropPath?: string | null;
    season?: number;
    episode?: number;
  }) => void;
}) {
  const [selectedMood, setSelectedMood] = useState<MoodId | null>(null);
  const [picks, setPicks] = useState<RoulettePick[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function spin(mood: MoodId, excludeIds: number[] = []) {
    setSelectedMood(mood);
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ mood });
      if (excludeIds.length > 0) {
        qs.set("exclude", excludeIds.join(","));
      }
      const res = await fetch(`/api/tmdb/roulette?${qs.toString()}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Could not load picks right now.");
        return;
      }
      setPicks((data.picks ?? []) as RoulettePick[]);
    } catch {
      setError("Network error while spinning Tonight's Pick.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="glass-panel space-y-5 rounded-3xl border-[#FF5C93]/25 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-white">
            Tonight&apos;s Pick (Couple&apos;s Roulette)
          </h2>
          <p className="mt-0.5 text-xs text-white/60">
            Pick a mood and get 3 high-rated playable titles in one tap so you
            spend less time scrolling and more time watching together.
          </p>
        </div>

        {selectedMood && (
          <button
            type="button"
            disabled={loading}
            onClick={() =>
              spin(
                selectedMood,
                picks.map((p) => p.id)
              )
            }
            className="btn-tactile inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-[#FF5C93]/40 bg-[#FF5C93]/15 px-4 text-xs font-semibold text-[#ffb3cd] hover:bg-[#FF5C93]/25 disabled:opacity-60"
          >
            <ArrowsClockwise
              size={14}
              weight="bold"
              className={loading ? "animate-spin" : ""}
            />
            <span>{loading ? "Spinning..." : "Spin Again"}</span>
          </button>
        )}
      </div>

      {/* Mood Picker Pills */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {MOODS.map((mood) => {
          const Icon = mood.icon;
          const active = selectedMood === mood.id;
          return (
            <button
              key={mood.id}
              type="button"
              disabled={loading}
              onClick={() =>
                spin(mood.id, active ? picks.map((p) => p.id) : [])
              }
              className={`btn-tactile flex items-center gap-3 rounded-2xl border px-4 py-3 text-left ${
                active
                  ? "border-[#FF5C93]/70 bg-[#FF5C93]/18 text-white shadow-lg shadow-[#FF5C93]/10"
                  : "border-white/12 bg-white/[0.04] text-white/85 hover:border-white/25 hover:bg-white/[0.08]"
              }`}
            >
              <span
                className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                  active
                    ? "bg-[#FF5C93] text-[#16050c]"
                    : "bg-white/10 text-[#FF5C93]"
                }`}
              >
                <Icon size={18} weight="fill" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-xs font-bold">{mood.label}</p>
                <p className="truncate text-[11px] text-white/55">{mood.hint}</p>
              </div>
            </button>
          );
        })}
      </div>

      {error && <p className="text-xs font-medium text-amber-300">{error}</p>}

      {loading && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div
              key={idx}
              className="h-64 animate-pulse rounded-2xl border border-white/10 bg-white/[0.04]"
            />
          ))}
        </div>
      )}

      {!loading && picks.length > 0 && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {picks.map((item) => {
            const artUrl = item.backdropPath
              ? `https://image.tmdb.org/t/p/w780${item.backdropPath}`
              : item.posterPath
                ? `https://image.tmdb.org/t/p/w500${item.posterPath}`
                : null;
            const titleHref = buildTitleHref(item.mediaType, item.id, item.title);
            const soloHref = buildWatchHref(
              item.mediaType,
              item.id,
              item.title,
              item.mediaType === "tv" ? { season: 1, episode: 1 } : undefined
            );

            return (
              <div
                key={`${item.mediaType}:${item.id}`}
                className="popover-enter flex flex-col overflow-hidden rounded-2xl border border-white/12 bg-black/35"
              >
                <Link
                  href={titleHref}
                  prefetch={false}
                  className="relative block aspect-video w-full overflow-hidden bg-white/[0.04]"
                >
                  {artUrl && (
                    <Image
                      src={artUrl}
                      alt={item.title}
                      fill
                      sizes="(max-width: 768px) 100vw, 420px"
                      className="object-cover transition-transform duration-300 hover:scale-[1.03]"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent" />
                  <div className="absolute left-3 top-3 flex items-center gap-1.5">
                    {item.voteAverage > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-black/70 px-2 py-0.5 text-[11px] font-semibold text-white backdrop-blur-md">
                        <Star size={11} weight="fill" className="text-[#FF5C93]" />
                        {item.voteAverage.toFixed(1)}
                      </span>
                    )}
                    {item.playable && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-200 backdrop-blur-md">
                        <CheckCircle size={11} weight="fill" />
                        Ready
                      </span>
                    )}
                  </div>
                  <div className="absolute inset-x-3 bottom-2.5">
                    <p className="truncate text-sm font-bold text-white">
                      {item.title}
                    </p>
                    <p className="text-[11px] text-white/65">
                      {item.mediaType === "tv" ? "Series" : "Movie"}
                      {item.releaseYear ? ` · ${item.releaseYear}` : ""}
                    </p>
                  </div>
                </Link>

                <div className="flex flex-1 flex-col justify-between gap-3 p-3.5">
                  <p className="line-clamp-2 text-xs leading-relaxed text-white/65">
                    {item.overview || "Ready for your watch party."}
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={creating}
                      onClick={() =>
                        onStartParty({
                          mediaType: item.mediaType,
                          tmdbId: item.id,
                          title: item.title,
                          posterPath: item.posterPath,
                          backdropPath: item.backdropPath,
                          season: 1,
                          episode: 1,
                        })
                      }
                      className="btn-tactile inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full bg-white px-3 text-xs font-bold text-[#07070b] hover:bg-white/90 disabled:opacity-60"
                    >
                      <UsersThree size={14} weight="fill" className="text-[#FF5C93]" />
                      <span>Watch Together</span>
                    </button>
                    <Link
                      href={soloHref}
                      prefetch={false}
                      className="btn-tactile inline-flex h-9 items-center gap-1 rounded-full border border-white/15 bg-white/[0.07] px-3.5 text-xs font-semibold text-white hover:bg-white/15"
                    >
                      <Play size={12} weight="fill" />
                      <span>Solo</span>
                    </Link>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
