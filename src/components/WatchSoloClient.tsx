"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowSquareOut,
  CheckCircle,
  ClosedCaptioning,
  CornersIn,
  CornersOut,
  Eye,
  EyeSlash,
  Info,
  ListBullets,
  PictureInPicture,
  UsersThree,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import { AppShell } from "./AppShell";
import { DisplayNameModal } from "./DisplayNameModal";
import { PlayerErrorNotice } from "./PlayerErrorNotice";
import {
  SubtitleControlSheet,
  SubtitleOverlay,
  type CustomSubtitleTrack,
  type SubtitleSize,
} from "./SubtitleManager";
import { TouchScrollShield } from "./TouchScrollShield";
import {
  buildBeamCubeEmbedUrl,
  parseBeamCubeMessage,
  sendBeamCubeCommand,
} from "@/lib/beamcube";
import {
  hasCustomDisplayName,
  loadLocalProfile,
  loadTabSessionId,
  saveLocalProfile,
  type LocalProfile,
} from "@/lib/client-id";
import { saveLocalProgressItem } from "@/lib/local-library";
import { buildTitleHref, buildWatchHref } from "@/lib/media-slug";
import { detectInstallPlatform, isRunningStandalone } from "@/lib/pwa-install";
import { formatClock } from "@/lib/sync";
import { useTheaterFullscreen } from "@/lib/use-theater-fullscreen";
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
  const [subtitlesOpen, setSubtitlesOpen] = useState(false);
  const [customSubtitle, setCustomSubtitle] =
    useState<CustomSubtitleTrack | null>(null);
  const [subOffsetSec, setSubOffsetSec] = useState(0);
  const [subSize, setSubSize] = useState<SubtitleSize>("md");
  const [currentTime, setCurrentTime] = useState(initialStartSec);
  const [duration, setDuration] = useState(0);
  const [playerError, setPlayerError] = useState<string | null>(null);
  const [switching, setSwitching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nameModalOpen, setNameModalOpen] = useState(false);
  const [theaterEpisodesOpen, setTheaterEpisodesOpen] = useState(false);
  const [isIosStandalone, setIsIosStandalone] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const hasStartedRef = useRef(false);
  const {
    isTheater,
    isMini,
    chromeHidden,
    eyeAwake,
    toggleTheater,
    exitTheater,
    exitMini,
    toggleMini,
    hideChrome,
    showChrome,
    wakeEye,
  } = useTheaterFullscreen(stageRef);

  const timeRef = useRef(initialStartSec);
  const durationRef = useRef(0);
  const lastSavedRef = useRef(0);

  const title = details?.title ?? availability.title ?? `Title #${tmdbId}`;

  useEffect(() => {
    if (!isTheater) {
      setTheaterEpisodesOpen(false);
    }
  }, [isTheater]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
    setSubtitleLang(loadLocalProfile().subtitleLang || "en");
    setIsIosStandalone(
      isRunningStandalone() &&
        detectInstallPlatform(
          window.navigator.userAgent,
          window.navigator.maxTouchPoints
        ) === "ios"
    );
  }, [mediaType, tmdbId]);

  const effectiveSubParam = customSubtitle ? "off" : subtitleLang;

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
        sub: effectiveSubParam,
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
      effectiveSubParam,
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
      if (parsed.event === "play" || (typeof parsed.time === "number" && parsed.time > 0.5)) {
        hasStartedRef.current = true;
      }
      if (parsed.event === "error") {
        setPlayerError(parsed.message ?? "BeamCube could not start playback.");
      }
      if (parsed.event === "pause" && typeof parsed.time === "number") {
        persistLocal(parsed.time, durationRef.current);
        if (Date.now() - lastSavedRef.current >= 60_000) {
          lastSavedRef.current = Date.now();
          saveProgressCloud(parsed.time, durationRef.current);
        }
      }
      if (parsed.event === "time" && typeof parsed.time === "number") {
        if (Math.abs(parsed.time - lastLocalPos) >= 10) {
          lastLocalPos = parsed.time;
          persistLocal(parsed.time, durationRef.current);
        }
        if (Date.now() - lastSavedRef.current > 300_000) {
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
    hasStartedRef.current = false;
    timeRef.current = 0;
    setCurrentTime(0);
    setPlayerError(null);
    router.replace(
      buildWatchHref("tv", tmdbId, title, { season: nextSeason, episode: 1 })
    );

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
    hasStartedRef.current = false;
    timeRef.current = 0;
    setCurrentTime(0);
    setPlayerError(null);
    router.replace(
      buildWatchHref("tv", tmdbId, title, { season, episode: nextEp })
    );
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
    exitTheater();
    exitMini();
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
            <button
              type="button"
              onClick={() => setSubtitlesOpen((v) => !v)}
              className={`btn-tactile inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold ${
                subtitlesOpen || customSubtitle
                  ? "border-[#ff5c93]/50 bg-[#ff5c93]/18 text-[#ffb3cd]"
                  : "border-white/15 bg-white/[0.07] text-white hover:bg-white/14"
              }`}
            >
              <ClosedCaptioning size={15} weight="fill" className="text-[#ff5c93]" />
              <span>{customSubtitle ? "Custom Subs" : "Subtitles"}</span>
            </button>

            <button
              type="button"
              onClick={toggleTheater}
              title="Contigo Fullscreen (keeps Contigo controls on iPhone & desktop)"
              className="btn-tactile inline-flex h-9 items-center gap-1.5 rounded-full border border-[#ff5c93]/40 bg-[#ff5c93]/14 px-3.5 text-xs font-semibold text-[#ffb3cd] hover:bg-[#ff5c93]/24"
            >
              <CornersOut size={15} weight="bold" className="text-[#ff5c93]" />
              <span>Full Screen</span>
            </button>

            <Link
              href={buildTitleHref(mediaType, tmdbId, title)}
              prefetch={false}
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

        <SubtitleControlSheet
          open={subtitlesOpen}
          subtitleLang={subtitleLang}
          customTrack={customSubtitle}
          offsetSec={subOffsetSec}
          size={subSize}
          onClose={() => setSubtitlesOpen(false)}
          onChangeLang={(nextLang) => {
            setSubtitleLang(nextLang);
            const current = loadLocalProfile();
            saveLocalProfile({ ...current, subtitleLang: nextLang });
          }}
          onLoadCustomTrack={(track) => {
            setCustomSubtitle(track);
            setSubOffsetSec(0);
          }}
          onClearCustomTrack={() => setCustomSubtitle(null)}
          onChangeOffset={setSubOffsetSec}
          onChangeSize={setSubSize}
        />

        {isMini && !isTheater && (
          <div className="glass-panel flex items-center justify-between gap-3 rounded-2xl border-[#ff5c93]/30 px-4 py-3 text-xs">
            <span className="flex items-center gap-2 font-medium text-white/85">
              <PictureInPicture
                size={16}
                weight="fill"
                className="shrink-0 text-[#ff5c93]"
              />
              <span>Playing in Mini Player</span>
            </span>
            <button
              type="button"
              onClick={exitMini}
              className="btn-tactile rounded-full bg-white px-3.5 py-1.5 text-[11px] font-bold text-[#07070b]"
            >
              Restore Player
            </button>
          </div>
        )}

        {/* Main Cinema Stage: stays mounted across normal, Mini Player, and Theater Fullscreen so playback never reloads */}
        <div
          ref={stageRef}
          className={
            isTheater
              ? "fixed inset-0 z-[90] flex h-[100dvh] w-[100dvw] flex-col overflow-hidden bg-black pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]"
              : isMini
                ? "fixed right-3 top-[calc(env(safe-area-inset-top)+4.25rem)] z-[60] w-[224px] overflow-hidden rounded-2xl border border-[#ff5c93]/45 bg-black shadow-[0_18px_48px_rgba(0,0,0,0.75)] sm:right-5 sm:top-20 sm:w-[320px]"
                : "relative overflow-hidden rounded-3xl border border-white/12 bg-black shadow-2xl shadow-black/65"
          }
        >
          {isMini && !isTheater && (
            <div className="flex h-8 items-center justify-between gap-1.5 border-b border-white/10 bg-[#0e0a17]/95 px-2.5 text-[10px] font-semibold text-white/85">
              <span className="truncate">{title}</span>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={toggleTheater}
                  aria-label="Full screen"
                  title="Full screen"
                  className="btn-tactile inline-flex h-6 w-6 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
                >
                  <CornersOut size={12} weight="bold" />
                </button>
                <button
                  type="button"
                  onClick={exitMini}
                  aria-label="Restore player"
                  title="Restore player"
                  className="btn-tactile inline-flex h-6 items-center gap-1 rounded-full bg-white px-2 text-[10px] font-bold text-[#07070b]"
                >
                  <CornersIn size={11} weight="bold" />
                  <span>Restore</span>
                </button>
              </div>
            </div>
          )}
          {isTheater && !chromeHidden && (
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/10 bg-[#0e0a17]/95 px-3 py-2 backdrop-blur-xl sm:px-4">
              <div className="flex min-w-0 items-center gap-2">
                <span className="truncate text-xs font-bold text-white sm:text-sm">
                  {title}
                </span>
                {mediaType === "tv" && (
                  <span className="shrink-0 font-mono text-[11px] font-semibold text-[#ff5c93]">
                    S{String(season).padStart(2, "0")}E
                    {String(episode).padStart(2, "0")}
                  </span>
                )}
                <span className="hidden rounded-full bg-[#ff5c93]/18 px-2 py-0.5 text-[10px] font-semibold text-[#ffb3cd] sm:inline-flex">
                  Solo
                </span>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                {mediaType === "tv" && episodes.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setTheaterEpisodesOpen((v) => !v)}
                    className={`btn-tactile inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[11px] font-semibold ${
                      theaterEpisodesOpen
                        ? "bg-white text-[#07070b]"
                        : "bg-white/10 text-white hover:bg-white/18"
                    }`}
                  >
                    <ListBullets size={14} weight="bold" />
                    <span className="hidden sm:inline">Episodes</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={switching}
                  onClick={switchToWatchRoom}
                  className="btn-tactile inline-flex h-8 items-center gap-1.5 rounded-full bg-white px-3 text-[11px] font-bold text-[#07070b] hover:bg-white/90 disabled:opacity-60"
                >
                  <UsersThree
                    size={14}
                    weight="fill"
                    className="text-[#ff5c93]"
                  />
                  <span>Watch Room</span>
                </button>

                <button
                  type="button"
                  onClick={hideChrome}
                  aria-label="Hide Contigo bar"
                  title="Hide Contigo bar"
                  className="btn-tactile inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white/80 hover:bg-white/18 hover:text-white"
                >
                  <EyeSlash size={15} weight="bold" />
                </button>

                <button
                  type="button"
                  onClick={exitTheater}
                  aria-label="Exit Contigo Fullscreen"
                  className="btn-tactile inline-flex h-8 items-center gap-1 rounded-full bg-white/12 px-3 text-[11px] font-semibold text-white hover:bg-white/22"
                >
                  <CornersIn size={14} weight="bold" />
                  <span className="hidden sm:inline">Exit</span>
                </button>
              </div>
            </div>
          )}

          {isTheater && chromeHidden && (
            <button
              type="button"
              onClick={showChrome}
              onPointerEnter={wakeEye}
              onFocus={wakeEye}
              aria-label="Show Contigo controls"
              className={`btn-tactile absolute right-[max(0.75rem,env(safe-area-inset-right))] top-[max(0.75rem,env(safe-area-inset-top))] z-30 inline-flex h-10 w-10 items-center justify-center rounded-full border transition-[opacity,background-color,border-color,transform] duration-200 ${
                eyeAwake
                  ? "border-[#ff5c93]/50 bg-[#141020]/85 text-[#ff5c93] opacity-95 shadow-lg shadow-black/65 backdrop-blur-md"
                  : "border-white/12 bg-black/30 text-white/80 opacity-25 backdrop-blur-sm hover:opacity-90"
              }`}
            >
              <Eye size={18} weight="bold" />
            </button>
          )}

          <div
            className={
              isTheater
                ? "relative flex min-h-0 flex-1 flex-col md:flex-row"
                : "relative"
            }
          >
            <div
              className={
                isTheater
                  ? "relative min-h-0 flex-1 overflow-hidden bg-black"
                  : isMini
                    ? "relative aspect-video w-full overflow-hidden bg-black"
                    : "relative h-[310px] w-full overflow-hidden bg-black sm:h-[420px] lg:h-[580px] xl:h-[min(78dvh,680px)]"
              }
            >
              <iframe
                key={`${mediaType}:${tmdbId}:${season}:${episode}:${effectiveSubParam}`}
                ref={iframeRef}
                src={embedUrl}
                title={title}
                className={
                  isMini
                    ? "absolute inset-0 block h-full w-full border-0"
                    : isTheater
                      ? "pwa-player-iframe"
                      : "pwa-player-iframe pwa-player-iframe-compact"
                }
                allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
                allowFullScreen
              />
              <TouchScrollShield
                disabled={isTheater || isMini}
                onTap={() => {
                  if (!hasStartedRef.current) {
                    sendBeamCubeCommand(iframeRef.current, { command: "play" });
                  }
                }}
              />
              <SubtitleOverlay
                track={customSubtitle}
                currentTime={currentTime}
                offsetSec={subOffsetSec}
                size={subSize}
              />
            </div>

            {isTheater && theaterEpisodesOpen && mediaType === "tv" && (
              <aside className="flex h-[44dvh] w-full shrink-0 flex-col overflow-hidden border-t border-white/15 bg-[#120d1d]/96 backdrop-blur-2xl md:h-full md:w-[320px] md:border-l md:border-t-0">
                <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
                  <h2 className="text-xs font-bold text-white">
                    Season {season} Episodes
                  </h2>
                  <button
                    type="button"
                    onClick={() => setTheaterEpisodesOpen(false)}
                    aria-label="Close episodes"
                    className="btn-tactile inline-flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-white/80 hover:bg-white/18"
                  >
                    <X size={14} weight="bold" />
                  </button>
                </div>
                {details?.seasons && details.seasons.length > 1 && (
                  <div className="no-scrollbar flex gap-1.5 overflow-x-auto border-b border-white/10 px-3 py-2">
                    {details.seasons.map((s) => (
                      <button
                        key={s.seasonNumber}
                        type="button"
                        onClick={() => selectSeason(s.seasonNumber)}
                        className={`btn-tactile shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold ${
                          season === s.seasonNumber
                            ? "bg-white text-[#07070b]"
                            : "bg-white/10 text-white/75 hover:bg-white/18"
                        }`}
                      >
                        S{s.seasonNumber}
                      </button>
                    ))}
                  </div>
                )}
                <div className="flex-1 space-y-2 overflow-y-auto p-3">
                  {episodes.map((ep) => {
                    const isCurrent =
                      ep.seasonNumber === season && ep.episodeNumber === episode;
                    return (
                      <button
                        key={ep.episodeNumber}
                        type="button"
                        onClick={() => {
                          selectEpisode(ep.episodeNumber);
                          setTheaterEpisodesOpen(false);
                        }}
                        className={`btn-tactile flex w-full items-center gap-2.5 rounded-xl border px-3 py-2 text-left text-xs ${
                          isCurrent
                            ? "border-[#ff5c93]/70 bg-[#ff5c93]/16 text-white"
                            : "border-white/10 bg-white/[0.04] text-white/85 hover:border-white/25"
                        }`}
                      >
                        <span className="shrink-0 font-mono text-[11px] font-bold text-[#ff5c93]">
                          E{String(ep.episodeNumber).padStart(2, "0")}
                        </span>
                        <span className="min-w-0 flex-1 truncate font-medium">
                          {ep.name}
                        </span>
                        {ep.runtime && (
                          <span className="shrink-0 text-[10px] text-white/55">
                            {ep.runtime}m
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </aside>
            )}
          </div>

          <PlayerErrorNotice
            error={playerError}
            onDismiss={() => setPlayerError(null)}
            onDisableSubtitles={() => {
              const current = loadLocalProfile();
              saveLocalProfile({ ...current, subtitleLang: "off" });
              setSubtitleLang("off");
              setPlayerError(null);
            }}
          />

          {!availability.available && (
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-amber-400/30 bg-amber-950/80 px-4 py-2.5 text-xs text-amber-100">
              <span>
                This title is not indexed on BeamCube yet (it may be
                unreleased).
              </span>
              <Link
                href="/explore"
                prefetch={false}
                className="btn-tactile rounded-full bg-white px-3.5 py-1 text-[11px] font-bold text-[#07070b]"
              >
                Browse Catalog
              </Link>
            </div>
          )}

          {!isTheater && !isMini && (
            <div className="flex items-center justify-between gap-2 border-t border-white/[0.08] bg-[#0e0a17]/90 px-3.5 py-2 text-[11px]">
              <button
                type="button"
                onClick={toggleMini}
                className="btn-tactile inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.06] px-3 py-1 font-semibold text-white/90 hover:bg-white/12"
              >
                <PictureInPicture
                  size={14}
                  weight="fill"
                  className="text-[#ff5c93]"
                />
                <span>Mini Player</span>
              </button>

              {isIosStandalone && (
                <a
                  href={buildWatchHref(mediaType, tmdbId, title, {
                    season: mediaType === "tv" ? season : undefined,
                    episode: mediaType === "tv" ? episode : undefined,
                    startSec:
                      Math.floor(currentTime) >= 5
                        ? Math.floor(currentTime)
                        : undefined,
                  })}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-tactile inline-flex items-center gap-1.5 rounded-full border border-[#ff5c93]/35 bg-[#ff5c93]/12 px-3 py-1 font-semibold text-[#ffb3cd] hover:bg-[#ff5c93]/22"
                >
                  <ArrowSquareOut size={13} weight="bold" className="text-[#ff5c93]" />
                  <span>Open in Browser for PiP</span>
                </a>
              )}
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
