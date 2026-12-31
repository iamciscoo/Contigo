"use client";

import Image from "next/image";
import Link from "next/link";
import { Heart, Play, Star, UsersThree } from "@phosphor-icons/react";
import type { MediaItem } from "@/lib/types";

interface MediaCardProps {
  item: MediaItem;
  favorited?: boolean;
  creatingParty?: boolean;
  onStartParty?: (item: MediaItem) => void;
  onToggleFavorite?: (item: MediaItem) => void;
}

export function MediaCard({
  item,
  favorited = false,
  creatingParty = false,
  onStartParty,
  onToggleFavorite,
}: MediaCardProps) {
  const imageSrc = item.backdropPath
    ? `https://image.tmdb.org/t/p/w780${item.backdropPath}`
    : item.posterPath
      ? `https://image.tmdb.org/t/p/w500${item.posterPath}`
      : null;

  return (
    <div className="group relative overflow-hidden rounded-2xl border border-white/[0.06] bg-[#101c26] transition hover:border-[#2bf0e3]/35">
      <Link
        href={`/title/${item.mediaType}/${item.id}`}
        className="relative block aspect-[16/10] w-full overflow-hidden bg-[#0c161e]"
      >
        {imageSrc ? (
          <Image
            src={imageSrc}
            alt={item.title}
            fill
            sizes="(max-width: 640px) 100vw, (max-width: 1280px) 33vw, 25vw"
            className="object-cover transition duration-300 group-hover:scale-[1.04]"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-xs text-slate-500">
            No artwork
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#091016] via-[#091016]/30 to-transparent" />

        <div className="absolute left-3 top-3 flex items-center gap-1.5">
          <span className="rounded-full bg-black/55 px-2.5 py-0.5 text-[11px] font-medium uppercase tracking-wide text-slate-200 backdrop-blur-md">
            {item.mediaType === "tv" ? "Series" : "Movie"}
          </span>
          {item.voteAverage > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 text-[11px] font-semibold text-[#2bf0e3] backdrop-blur-md">
              <Star size={11} weight="fill" />
              {item.voteAverage.toFixed(1)}
            </span>
          )}
        </div>

        <div className="absolute inset-x-3 bottom-3">
          <h3 className="truncate text-sm font-semibold text-white">
            {item.title}
          </h3>
          {item.releaseYear && (
            <p className="text-xs text-slate-300/80">{item.releaseYear}</p>
          )}
        </div>
      </Link>

      <div className="flex items-center justify-between gap-2 px-3 py-2.5">
        {onStartParty ? (
          <button
            type="button"
            disabled={creatingParty}
            onClick={() => onStartParty(item)}
            className="inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-[#2bf0e3] px-3 py-1.5 text-xs font-bold text-[#071519] transition hover:bg-[#53f7ec] active:scale-[0.98] disabled:opacity-60"
          >
            <UsersThree size={14} weight="fill" />
            <span>{creatingParty ? "Starting..." : "Watch Together"}</span>
          </button>
        ) : (
          <Link
            href={`/title/${item.mediaType}/${item.id}`}
            className="inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-[#172836] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#1f3547]"
          >
            <Play size={13} weight="fill" />
            <span>Open</span>
          </Link>
        )}

        {onToggleFavorite && (
          <button
            type="button"
            aria-label={
              favorited ? `Remove ${item.title} from favourites` : `Save ${item.title} to favourites`
            }
            onClick={() => onToggleFavorite(item)}
            className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition ${
              favorited
                ? "border-[#2bf0e3]/50 bg-[#14303a] text-[#2bf0e3]"
                : "border-white/10 bg-[#142330] text-slate-300 hover:border-white/25 hover:text-white"
            }`}
          >
            <Heart size={15} weight={favorited ? "fill" : "regular"} />
          </button>
        )}
      </div>
    </div>
  );
}
