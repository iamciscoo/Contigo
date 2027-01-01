"use client";

import Link from "next/link";
import { useRef } from "react";
import { CaretLeft, CaretRight } from "@phosphor-icons/react";
import { gsap } from "@/lib/gsap";
import { PosterCard } from "./PosterCard";
import type { MediaItem } from "@/lib/types";

interface PosterRailProps {
  title: string;
  viewAllHref?: string;
  items: MediaItem[];
  favorites: Set<string>;
  busyId: string | null;
  onStartParty: (item: MediaItem) => void;
  onToggleFavorite: (item: MediaItem) => void;
}

export function PosterRail({
  title,
  viewAllHref,
  items,
  favorites,
  busyId,
  onStartParty,
  onToggleFavorite,
}: PosterRailProps) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);

  if (items.length === 0) return null;

  function scrollByDir(dir: -1 | 1) {
    const el = scrollerRef.current;
    if (!el) return;
    const distance = Math.max(420, el.clientWidth * 0.72);
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    const target = Math.min(maxScroll, Math.max(0, el.scrollLeft + dir * distance));
    const reduceMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduceMotion) {
      el.scrollLeft = target;
      return;
    }
    gsap.to(el, {
      scrollLeft: target,
      duration: 0.55,
      ease: "power3.out",
      overwrite: true,
    });
  }

  return (
    <section className="relative">
      <div
        data-gsap-heading=""
        className="mb-3 flex items-center justify-between px-4 sm:px-6 lg:px-12"
      >
        <div className="flex items-baseline gap-3">
          <h2 className="text-lg font-semibold tracking-tight text-white/95 sm:text-xl">
            {title}
          </h2>
          {viewAllHref && (
            <Link
              href={viewAllHref}
              prefetch={false}
              className="text-xs font-medium text-white/55 transition-colors hover:text-[#FF5C93]"
            >
              View all
            </Link>
          )}
        </div>

        <div className="hidden items-center gap-1.5 sm:flex">
          <button
            type="button"
            aria-label={`Scroll ${title} left`}
            onClick={() => scrollByDir(-1)}
            className="glass-pill btn-tactile inline-flex h-8 w-8 items-center justify-center rounded-full text-white/80 hover:bg-white/15 hover:text-white"
          >
            <CaretLeft size={15} weight="bold" />
          </button>
          <button
            type="button"
            aria-label={`Scroll ${title} right`}
            onClick={() => scrollByDir(1)}
            className="glass-pill btn-tactile inline-flex h-8 w-8 items-center justify-center rounded-full text-white/80 hover:bg-white/15 hover:text-white"
          >
            <CaretRight size={15} weight="bold" />
          </button>
        </div>
      </div>

      <div className="rail-mask">
        <div
          ref={scrollerRef}
          className="no-scrollbar touch-rail flex gap-4 overflow-x-auto px-4 py-3 sm:px-6 lg:px-12"
        >
          {items.map((item) => (
            <PosterCard
              key={`${item.mediaType}:${item.id}`}
              item={item}
              favorited={favorites.has(`${item.mediaType}:${item.id}`)}
              creatingParty={busyId === `${item.mediaType}:${item.id}`}
              onStartParty={onStartParty}
              onToggleFavorite={onToggleFavorite}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
