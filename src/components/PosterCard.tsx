"use client";

import Image from "next/image";
import Link from "next/link";
import { Heart, Star, UsersThree } from "@phosphor-icons/react";
import { buildTitleHref } from "@/lib/media-slug";
import type { MediaItem } from "@/lib/types";

interface PosterCardProps {
  item: MediaItem;
  favorited?: boolean;
  creatingParty?: boolean;
  fluid?: boolean;
  onStartParty?: (item: MediaItem) => void;
  onToggleFavorite?: (item: MediaItem) => void;
}

export function PosterCard({
  item,
  favorited = false,
  creatingParty = false,
  fluid = false,
  onStartParty,
  onToggleFavorite,
}: PosterCardProps) {
  const posterSrc = item.posterPath
    ? `https://image.tmdb.org/t/p/w500${item.posterPath}`
    : item.backdropPath
      ? `https://image.tmdb.org/t/p/w780${item.backdropPath}`
      : null;
  const titleHref = buildTitleHref(item.mediaType, item.id, item.title);

  return (
    <div
      data-gsap-item=""
      className={
        fluid
          ? "w-full"
          : "w-[148px] shrink-0 snap-start sm:w-[172px] lg:w-[196px]"
      }
    >
      <div className="poster-card relative aspect-[2/3] w-full overflow-hidden rounded-xl border border-white/[0.08] bg-white/[0.04] shadow-xl shadow-black/45">
        <Link
          href={titleHref}
          prefetch={false}
          className="block h-full w-full"
        >
          {posterSrc ? (
            <Image
              src={posterSrc}
              alt={item.title}
              fill
              decoding="async"
              sizes="(max-width: 640px) 160px, 210px"
              className="poster-img object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center p-4 text-center text-xs text-white/50">
              {item.title}
            </div>
          )}
        </Link>

        {/* Subtle rating chip */}
        {item.voteAverage > 0 && (
          <span className="pointer-events-none absolute left-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-black/65 px-2 py-0.5 text-[11px] font-semibold text-white backdrop-blur-md">
            <Star size={11} weight="fill" className="text-[#FF5C93]" />
            {item.voteAverage.toFixed(1)}
          </span>
        )}

        {/* Touch-friendly quick-favorite action on mobile viewports */}
        {onToggleFavorite && (
          <button
            type="button"
            aria-label={
              favorited
                ? `Remove ${item.title} from My List`
                : `Add ${item.title} to My List`
            }
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onToggleFavorite(item);
            }}
            className={`btn-tactile absolute right-2 top-2 z-10 inline-flex h-8 w-8 items-center justify-center rounded-full border backdrop-blur-md lg:hidden ${
              favorited
                ? "border-[#FF5C93]/70 bg-[#FF5C93]/25 text-[#FF5C93]"
                : "border-white/20 bg-black/55 text-white/90"
            }`}
          >
            <Heart size={14} weight={favorited ? "fill" : "regular"} />
          </button>
        )}

        {/* Hover action overlay (fine-pointer desktop) */}
        <div className="poster-overlay pointer-events-none absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-black/95 via-black/45 to-transparent p-3">
          <Link
            href={titleHref}
            prefetch={false}
            className="pointer-events-auto"
          >
            <p className="line-clamp-2 text-sm font-bold leading-snug text-white">
              {item.title}
            </p>
            <p className="mt-0.5 text-[11px] text-white/65">
              {item.mediaType === "tv" ? "Series" : "Movie"}
              {item.releaseYear ? ` · ${item.releaseYear}` : ""}
            </p>
          </Link>

          <div className="pointer-events-auto mt-2.5 flex items-center gap-1.5">
            {onStartParty && (
              <button
                type="button"
                disabled={creatingParty}
                onClick={(e) => {
                  e.preventDefault();
                  onStartParty(item);
                }}
                className="btn-tactile inline-flex h-8 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-white px-2.5 text-[11px] font-bold text-[#07070b] hover:bg-white/90 disabled:opacity-60"
              >
                <UsersThree size={13} weight="fill" />
                <span>{creatingParty ? "Starting..." : "Party"}</span>
              </button>
            )}
            {onToggleFavorite && (
              <button
                type="button"
                aria-label={
                  favorited
                    ? `Remove ${item.title} from My List`
                    : `Add ${item.title} to My List`
                }
                onClick={(e) => {
                  e.preventDefault();
                  onToggleFavorite(item);
                }}
                className={`btn-tactile inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border ${
                  favorited
                    ? "border-[#FF5C93]/60 bg-[#FF5C93]/20 text-[#FF5C93]"
                    : "border-white/20 bg-black/55 text-white hover:border-white/40"
                }`}
              >
                <Heart size={14} weight={favorited ? "fill" : "regular"} />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Compact caption visible on touch/smaller viewports */}
      <Link
        href={titleHref}
        prefetch={false}
        className="mt-2 block px-0.5 lg:hidden"
      >
        <p className="truncate text-xs font-semibold text-white/90">
          {item.title}
        </p>
        <p className="text-[11px] text-white/50">{item.releaseYear || " "}</p>
      </Link>
    </div>
  );
}
