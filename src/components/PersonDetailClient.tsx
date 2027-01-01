"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { AppShell } from "./AppShell";
import { DisplayNameModal } from "./DisplayNameModal";
import { PosterCard } from "./PosterCard";
import { RevealSection } from "./RevealSection";
import {
  hasCustomDisplayName,
  loadLocalProfile,
  loadTabSessionId,
  type LocalProfile,
} from "@/lib/client-id";
import {
  readLocalFavorites,
  toggleLocalFavoriteItem,
} from "@/lib/local-library";
import {
  computePersonAge,
  dedupeAndSortPersonCredits,
} from "@/lib/person-helpers";
import type { MediaItem, PersonDetails } from "@/lib/types";

const INITIAL_VISIBLE = 24;

export function PersonDetailClient({ person }: { person: PersonDetails }) {
  const router = useRouter();
  const [filter, setFilter] = useState<"all" | "movie" | "tv">("all");
  const [sortBy, setSortBy] = useState<"popular" | "newest">("popular");
  const [bioExpanded, setBioExpanded] = useState(false);
  const [visibleCount, setVisibleCount] = useState(INITIAL_VISIBLE);
  const [favorites, setFavorites] = useState<Set<string>>(new Set());
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pendingPartyItem, setPendingPartyItem] = useState<MediaItem | null>(
    null
  );

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
    const list = readLocalFavorites();
    setFavorites(new Set(list.map((f) => `${f.mediaType}:${f.tmdbId}`)));
  }, [person.id]);

  const movieCount = useMemo(
    () => person.credits.filter((c) => c.mediaType === "movie").length,
    [person.credits]
  );
  const tvCount = useMemo(
    () => person.credits.filter((c) => c.mediaType === "tv").length,
    [person.credits]
  );

  const filteredCredits = useMemo(() => {
    const base =
      filter === "all"
        ? person.credits
        : person.credits.filter((c) => c.mediaType === filter);
    return dedupeAndSortPersonCredits(base, sortBy);
  }, [filter, person.credits, sortBy]);

  const shownCredits = filteredCredits.slice(0, visibleCount);
  const remaining = Math.max(0, filteredCredits.length - shownCredits.length);

  const portraitUrl = person.profilePath
    ? `https://image.tmdb.org/t/p/w500${person.profilePath}`
    : null;
  const ambientBackdrop =
    person.credits.find((c) => c.backdropPath)?.backdropPath ??
    person.profilePath ??
    null;

  const age = computePersonAge(person.birthday, person.deathday);
  const bornDisplay = person.birthday
    ? person.deathday
      ? `${person.birthday} to ${person.deathday}${age !== null ? ` (${age})` : ""}`
      : `${person.birthday}${age !== null ? ` (Age ${age})` : ""}`
    : "N/A";

  const longBio = person.biography.length > 340;

  async function launchPartyWithProfile(
    item: MediaItem,
    profile: LocalProfile
  ) {
    const key = `${item.mediaType}:${item.id}`;
    setBusyId(key);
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

  function startParty(item: MediaItem) {
    const profile = loadLocalProfile();
    if (!hasCustomDisplayName(profile)) {
      setPendingPartyItem(item);
      return;
    }
    launchPartyWithProfile(item, profile);
  }

  function toggleFavorite(item: MediaItem) {
    const profile = loadLocalProfile();
    const { items: nextFavs } = toggleLocalFavoriteItem(item);
    setFavorites(new Set(nextFavs.map((f) => `${f.mediaType}:${f.tmdbId}`)));
    fetch("/api/favorites", {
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
    }).catch(() => {});
  }

  return (
    <AppShell showBack ambientBackdropPath={ambientBackdrop}>
      <DisplayNameModal
        open={pendingPartyItem !== null}
        title="Pick your host name"
        subtitle="Set the display name friends will see in your Watch Party. Saved in your browser automatically."
        confirmLabel="Start Watch Party"
        onClose={() => setPendingPartyItem(null)}
        onConfirm={(updated) => {
          const next = pendingPartyItem;
          setPendingPartyItem(null);
          if (next) launchPartyWithProfile(next, updated);
        }}
      />

      <div className="mx-auto max-w-[1520px] space-y-8 px-4 pb-6 sm:px-6 lg:px-12">
        {/* Actor Profile Hero */}
        <section className="glass-panel flex flex-col gap-6 rounded-3xl p-5 sm:flex-row sm:items-start sm:p-7">
          <div className="relative mx-auto aspect-[2/3] w-40 shrink-0 overflow-hidden rounded-2xl border border-white/15 bg-white/[0.06] shadow-2xl shadow-black/55 sm:mx-0 sm:w-48">
            {portraitUrl ? (
              <Image
                src={portraitUrl}
                alt={person.name}
                fill
                priority
                sizes="(max-width: 640px) 160px, 192px"
                className="object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-3xl font-extrabold text-white/35">
                {person.name.slice(0, 2).toUpperCase()}
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-[#FF5C93]/16 px-3 py-0.5 text-[11px] font-semibold text-[#ffb3cd] ring-1 ring-[#FF5C93]/35">
                  {person.knownForDepartment}
                </span>
                <span className="rounded-full bg-white/10 px-3 py-0.5 text-[11px] font-medium text-white/80">
                  {person.credits.length}{" "}
                  {person.credits.length === 1 ? "Title" : "Titles"}
                </span>
              </div>
              <h1 className="mt-2.5 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
                {person.name}
              </h1>
            </div>

            {person.biography ? (
              <div>
                <p
                  className={`whitespace-pre-line text-sm leading-relaxed text-white/80 ${
                    !bioExpanded && longBio ? "line-clamp-4" : ""
                  }`}
                >
                  {person.biography}
                </p>
                {longBio && (
                  <button
                    type="button"
                    onClick={() => setBioExpanded((v) => !v)}
                    className="mt-2 text-xs font-semibold text-[#FF5C93] hover:text-[#ffb3cd]"
                  >
                    {bioExpanded ? "Show less" : "Read full bio"}
                  </button>
                )}
              </div>
            ) : (
              <p className="text-xs text-white/55">
                Biography details are not available for {person.name} yet.
                Browse their movies and series below.
              </p>
            )}

            {/* Personal Details Strip */}
            <div className="grid grid-cols-2 gap-3 border-t border-white/[0.08] pt-4 sm:grid-cols-3">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-white/45">
                  {person.deathday ? "Lived" : "Born"}
                </p>
                <p className="mt-1 text-xs font-semibold text-white/90">
                  {bornDisplay}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-white/45">
                  Place of Birth
                </p>
                <p className="mt-1 text-xs font-semibold text-white/90">
                  {person.placeOfBirth || "N/A"}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-white/45">
                  Catalog Split
                </p>
                <p className="mt-1 text-xs font-semibold text-white/90">
                  {movieCount} Movies · {tvCount} Shows
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Filterable Filmography */}
        <section className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="mr-2 text-xl font-semibold text-white">
                Known For &amp; Credits
              </h2>
              <div className="glass-panel inline-flex rounded-full p-1">
                {(
                  [
                    { id: "all", label: `All (${person.credits.length})` },
                    { id: "movie", label: `Movies (${movieCount})` },
                    { id: "tv", label: `Shows (${tvCount})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setFilter(tab.id);
                      setVisibleCount(INITIAL_VISIBLE);
                    }}
                    className={`btn-tactile rounded-full px-3.5 py-1 text-xs font-semibold ${
                      filter === tab.id
                        ? "bg-white text-[#07070b]"
                        : "text-white/75 hover:text-white"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="glass-panel inline-flex rounded-full p-1 text-xs">
              {(
                [
                  { id: "popular", label: "Most Popular" },
                  { id: "newest", label: "Newest" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSortBy(opt.id)}
                  className={`btn-tactile rounded-full px-3.5 py-1 font-semibold ${
                    sortBy === opt.id
                      ? "bg-[#FF5C93]/22 text-[#ffb3cd]"
                      : "text-white/70 hover:text-white"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {shownCredits.length === 0 ? (
            <div className="glass-panel rounded-3xl p-8 text-center text-sm text-white/60">
              No titles found for this filter.
            </div>
          ) : (
            <RevealSection
              staggerSelector="[data-gsap-item]"
              staggerSec={0.02}
              refreshKey={`${filter}:${sortBy}`}
            >
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                {shownCredits.map((credit) => (
                  <div
                    key={`${credit.mediaType}:${credit.id}`}
                    className="space-y-1"
                  >
                    <PosterCard
                      item={credit}
                      fluid
                      favorited={favorites.has(
                        `${credit.mediaType}:${credit.id}`
                      )}
                      creatingParty={
                        busyId === `${credit.mediaType}:${credit.id}`
                      }
                      onStartParty={startParty}
                      onToggleFavorite={toggleFavorite}
                    />
                    {credit.character && (
                      <p className="truncate px-0.5 text-[11px] text-white/55">
                        as {credit.character}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </RevealSection>
          )}

          {remaining > 0 && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                onClick={() => setVisibleCount((n) => n + 24)}
                className="glass-pill btn-tactile rounded-full px-6 py-2.5 text-xs font-semibold text-white hover:bg-white/15"
              >
                Show more ({remaining} remaining)
              </button>
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
