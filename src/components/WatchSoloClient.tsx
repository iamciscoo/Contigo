"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle,
  Info,
  UsersThree,
  WarningCircle,
} from "@phosphor-icons/react";
import { AppShell } from "./AppShell";
import { DisplayNameModal } from "./DisplayNameModal";
import {
  buildBeamCubeEmbedUrl,
  parseBeamCubeMessage,
} from "@/lib/beamcube";
import {
  hasCustomDisplayName,
  loadLocalProfile,
  loadTabSessionId,
  type LocalProfile,
} from "@/lib/client-id";
import { saveLocalProgressItem } from "@/lib/local-library";
import { formatClock } from "@/lib/sync";
import type {
  BeamCubeAvailability,
  EpisodeItem,
  MediaDetails,
  MediaType,
} from "@/lib/types";

interface WatchSoloClientProps {
  mediaType: MediaType;
  tmdbId: number;
  initialSeason: number;
  initialEpisode: number;
  initialStartSec: number;
  details: MediaDetails | null;
  initialEpisodes: EpisodeItem[];
  initialAvailability: BeamCubeAvailability;
}

export function WatchSoloClient({
  mediaType,
  tmdbId,
  initialSeason,
  initialEpisode,
  initialStartSec,
  details,
  initialEpisodes,
  initialAvailability,
}: WatchSoloClientProps) {
  const router = useRouter();
  const [season, setSeason] = useState(initialSeason);
  const [episode, setEpisode] = useState(initialEpisode);
  const [episodes, setEpisodes] = useState<EpisodeItem[]>(initialEpisodes);
  const [availability, setAvailability] =
    useState<BeamCubeAvailability>(initialAvailability);
  const [subtitleLang, setSubtitleLang] = useState("en");
  const [currentTime, setCurrentTime] = useState(initialStartSec);
  const [duration, setDuration] = useState(0);
  const [playerError, setPlayerError] = useState<string | null>(null);
  const [switching, setSwitching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nameModalOpen, setNameModalOpen] = useState(false);

  const timeRef = useRef(initialStartSec);
  const durationRef = useRef(0);
  const lastSavedRef = useRef(0);

  const title = details?.title ?? availability.title ?? `Title #${tmdbId}`;

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
    setSubtitleLang(loadLocalProfile().subtitleLang || "en");
  }, [mediaType, tmdbId]);

  const embedUrl = useMemo(
    () =>
      buildBeamCubeEmbedUrl({
        mediaType,
        tmdbId,
        season,
        episode,
        startSec:
          season === initialSeason && episode === initialEpisode
            ? initialStartSec
            : 0,
        autoplay: true,
        sub: subtitleLang,
        color: "ff5c93",
        next: false,
        episodes: false,
      }),
    [
      mediaType,
      tmdbId,
      season,
      episode,
      initialSeason,
      initialEpisode,
      initialStartSec,
      subtitleLang,
    ]
  );

  // Track solo playback locally every 10s (0 server cost) and sync to DB on pause/exit or every 3m.
  useEffect(() => {
    let lastLocalPos = 0;

    function persistLocal(pos: number, dur: number) {
      if (pos < 1) return;
      saveLocalProgressItem({
        mediaType,
        tmdbId,
        title,
        backdropPath: details?.backdropPath ?? null,
        posterPath: details?.posterPath ?? null,
        season,
        episode,
        positionSec: pos,
        durationSec: dur,
      });
    }

    function saveProgressCloud(pos: number, dur: number, keepalive = false) {
      const profile = loadLocalProfile();
      if (!profile.clientId || pos < 5) return;
      persistLocal(pos, dur);
      fetch("/api/progress", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        keepalive,
        body: JSON.stringify({
          clientId: profile.clientId,
          mediaType,
          tmdbId,
          title,
          backdropPath: details?.backdropPath ?? null,
          posterPath: details?.posterPath ?? null,
          season,
          episode,
          positionSec: pos,
          durationSec: dur,
        }),
      }).catch(() => {});
    }

    function onMessage(e: MessageEvent) {
      const parsed = parseBeamCubeMessage(e.origin, e.data);
      if (!parsed) return;

      if (typeof parsed.duration === "number" && parsed.duration > 0) {
        durationRef.current = parsed.duration;
        setDuration(parsed.duration);
      }
      if (typeof parsed.time === "number") {
        timeRef.current = parsed.time;
        setCurrentTime(parsed.time);
      }
      if (parsed.event === "error") {
        setPlayerError(parsed.message ?? "BeamCube could not start playback.");
      }
      if (parsed.event === "pause" && typeof parsed.time === "number") {
        lastSavedRef.current = Date.now();
        saveProgressCloud(parsed.time, durationRef.current);
      }
      if (parsed.event === "time" && typeof parsed.time === "number") {
        if (Math.abs(parsed.time - lastLocalPos) >= 10) {
          lastLocalPos = parsed.time;
          persistLocal(parsed.time, durationRef.current);
        }
        if (Date.now() - lastSavedRef.current > 180_000) {
          lastSavedRef.current = Date.now();
          saveProgressCloud(parsed.time, durationRef.current);
        }
      }
    }

    const onPageHide = () => {
      if (timeRef.current >= 5) {
        saveProgressCloud(timeRef.current, durationRef.current, true);
      }
    };

    window.addEventListener("message", onMessage);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      window.removeEventListener("message", onMessage);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, [
    details?.backdropPath,
    details?.posterPath,
    episode,
    mediaType,
    season,
    title,
    tmdbId,
  ]);

  async function selectSeason(nextSeason: number) {
    setSeason(nextSeason);
    setEpisode(1);
    timeRef.current = 0;
    setCurrentTime(0);
    setPlayerError(null);
    router.replace(`/watch/tv/${tmdbId}?s=${nextSeason}&e=1`);

    const [detailRes, checkRes] = await Promise.all([
      fetch(`/api/tmdb/details?type=tv&id=${tmdbId}&season=${nextSeason}`)
        .then((r) => r.json())
        .catch(() => ({ episodes: [] })),
      fetch(
        `/api/beamcube/check?type=tv&id=${tmdbId}&season=${nextSeason}&episode=1`
      )
        .then((r) => r.json())
        .catch(() => ({ available: false })),
    ]);
    setEpisodes(detailRes.episodes ?? []);
    setAvailability(checkRes);
  }

  async function selectEpisode(nextEp: number) {
    setEpisode(nextEp);
    timeRef.current = 0;
    setCurrentTime(0);
    setPlayerError(null);
    router.replace(`/watch/tv/${tmdbId}?s=${season}&e=${nextEp}`);
    const res = await fetch(
      `/api/beamcube/check?type=tv&id=${tmdbId}&season=${season}&episode=${nextEp}`
    )
      .then((r) => r.json())
      .catch(() => ({ available: false }));
    setAvailability(res);
  }

  async function openWatchRoomWithProfile(profile: LocalProfile) {
    setSwitching(true);
    setError(null);
    try {
      const res = await fetch("/api/parties", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mediaType,
          tmdbId,
          title,
          posterPath: details?.posterPath ?? null,
          backdropPath: details?.backdropPath ?? null,
          season,
          episode,
          positionSec: Math.floor(timeRef.current),
          clientId: loadTabSessionId(),
          displayName: profile.displayName,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Could not create watch room.");
        return;
      }
      router.push(`/party/${data.party.code}`);
    } catch {
      setError("Network error while switching to watch room.");
    } finally {
      setSwitching(false);
    }
  }

  function switchToWatchRoom() {
    const profile = loadLocalProfile();
    if (!hasCustomDisplayName(profile)) {
      setNameModalOpen(true);
      return;
    }
    openWatchRoomWithProfile(profile);
  }

  return (
    <AppShell showBack ambientBackdropPath={details?.backdropPath ?? null}>
      <DisplayNameModal
        open={nameModalOpen}
        title="Pick your host name"
        subtitle="Set the display name friends will see in your Watch Room. Saved automatically in your browser."
        confirmLabel="Create Watch Room"
        onClose={() => setNameModalOpen(false)}
        onConfirm={(updated) => {
          setNameModalOpen(false);
          openWatchRoomWithProfile(updated);
        }}
      />
      <div className="mx-auto max-w-[1440px] space-y-5 px-4 pb-6 sm:px-6 lg:px-12">
        {/* Solo Theater Header */}
        <div className="glass-panel flex flex-wrap items-center justify-between gap-3.5 rounded-2xl px-5 py-3.5">
          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            <h1 className="truncate text-base font-bold tracking-tight text-white sm:text-lg">
              {title}
              {mediaType === "tv" && (
                <span className="ml-2 font-mono text-xs font-semibold text-[#ff5c93]">
                  S{String(season).padStart(2, "0")}E
                  {String(episode).padStart(2, "0")}
                </span>
              )}
            </h1>
            <span className="rounded-full bg-[#ff5c93]/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#ffb3cd]">
              Solo Mode
            </span>
            {availability.available && (
              <span className="hidden items-center gap-1 rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-medium text-white/85 sm:inline-flex">
                <CheckCircle
                  size={12}
                  weight="fill"
                  className="text-[#ff5c93]"
                />
                <span>{availability.quality ?? "Ready"}</span>
              </span>
            )}
            {currentTime > 0 && (
              <span className="hidden font-mono text-[11px] text-white/60 md:inline">
                {formatClock(currentTime)}
                {duration > 0 ? ` / ${formatClock(duration)}` : ""}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/title/${mediaType}/${tmdbId}`}
              className="btn-tactile inline-flex h-9 items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.07] px-3.5 text-xs font-semibold text-white hover:bg-white/14"
            >
              <Info size={14} />
              <span>Details</span>
            </Link>

            <button
              type="button"
              disabled={switching}
              onClick={switchToWatchRoom}
              className="btn-tactile inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full bg-white px-4 text-xs font-bold text-[#07070b] shadow-lg hover:bg-white/90 disabled:opacity-60"
            >
              <UsersThree size={15} weight="fill" className="text-[#ff5c93]" />
              <span>
                {switching
                  ? "Opening Room..."
                  : currentTime >= 5
                    ? `Switch to Watch Room (${formatClock(currentTime)})`
                    : "Switch to Watch Room"}
              </span>
            </button>
          </div>
        </div>

        {error && (
          <div className="flex items-center gap-2 rounded-2xl border border-rose-500/35 bg-rose-950/50 px-4 py-2.5 text-xs text-rose-100">
            <WarningCircle size={16} weight="fill" />
            <span>{error}</span>
          </div>
        )}

        {/* Main Cinema Player with guaranteed vertical headroom for BeamCube popups */}
        <div className="relative overflow-hidden rounded-3xl border border-white/12 bg-black shadow-2xl shadow-black/65">
          <iframe
            key={`${mediaType}:${tmdbId}:${season}:${episode}:${subtitleLang}`}
            src={embedUrl}
            title={title}
            className="aspect-video w-full min-h-[310px] border-0 sm:min-h-[380px] lg:min-h-[580px] xl:max-h-[78dvh]"
            allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
            allowFullScreen
          />

          {playerError && (
            <div className="border-t border-rose-500/30 bg-rose-950/75 px-4 py-2.5 text-xs text-rose-100">
              {playerError}
            </div>
          )}

          {!availability.available && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-amber-400/30 bg-amber-950/80 px-4 py-2.5 text-xs text-amber-100">
              <span>
                This title is not indexed on BeamCube yet (it may be
                unreleased).
              </span>
              <Link
                href="/explore"
                className="btn-tactile rounded-full bg-white px-3.5 py-1 text-[11px] font-bold text-[#07070b]"
              >
                Browse Catalog
              </Link>
            </div>
          )}
        </div>

        {/* Series Episode Picker with 16:9 Thumbnails */}
        {mediaType === "tv" && (
          <section className="glass-panel space-y-4 rounded-3xl p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-white">Episodes</h2>
              {details?.seasons && details.seasons.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {details.seasons.map((s) => (
                    <button
                      key={s.seasonNumber}
                      type="button"
                      onClick={() => selectSeason(s.seasonNumber)}
                      className={`btn-tactile rounded-full px-3.5 py-1 text-xs font-semibold ${
                        season === s.seasonNumber
                          ? "bg-white text-[#07070b]"
                          : "bg-white/[0.08] text-white/75 hover:bg-white/15"
                      }`}
                    >
                      Season {s.seasonNumber}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {episodes.length > 0 && (
              <div className="no-scrollbar touch-rail -mx-1 flex gap-3 overflow-x-auto px-1 pb-2 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-3 xl:grid-cols-4">
                {episodes.map((ep) => {
                  const isCurrent =
                    ep.seasonNumber === season && ep.episodeNumber === episode;
                  const stillUrl = ep.stillPath
                    ? `https://image.tmdb.org/t/p/w500${ep.stillPath}`
                    : details?.backdropPath
                      ? `https://image.tmdb.org/t/p/w500${details.backdropPath}`
                      : null;
                  return (
                    <button
                      key={ep.episodeNumber}
                      type="button"
                      onClick={() => selectEpisode(ep.episodeNumber)}
                      className={`episode-card btn-tactile w-[74vw] max-w-[280px] shrink-0 snap-start overflow-hidden rounded-2xl border text-left text-xs sm:w-auto sm:max-w-none ${
                        isCurrent
                          ? "border-[#ff5c93]/75 bg-[#ff5c93]/14 ring-1 ring-[#ff5c93]/35"
                          : "border-white/10 bg-black/30 hover:border-white/25"
                      }`}
                    >
                      <div className="relative aspect-video w-full overflow-hidden bg-black/45">
                        {stillUrl && (
                          <Image
                            src={stillUrl}
                            alt={ep.name}
                            fill
                            sizes="300px"
                            className={`episode-img object-cover ${
                              !ep.stillPath ? "brightness-75 blur-[1px]" : ""
                            }`}
                          />
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
                        <span className="absolute bottom-2 left-2.5 rounded-full bg-black/65 px-2 py-0.5 font-mono text-[10px] font-bold text-[#ff5c93]">
                          S{String(ep.seasonNumber).padStart(2, "0")}E
                          {String(ep.episodeNumber).padStart(2, "0")}
                        </span>
                        {ep.runtime && (
                          <span className="absolute right-2.5 top-2 rounded-full bg-black/60 px-2 py-0.5 text-[10px] text-white/85">
                            {ep.runtime}m
                          </span>
                        )}
                      </div>
                      <div className="p-3">
                        <p className="truncate font-semibold text-white">
                          {ep.name}
                        </p>
                        {ep.overview && (
                          <p className="mt-1 line-clamp-2 text-[11px] text-white/55">
                            {ep.overview}
                          </p>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </div>
    </AppShell>
  );
}
