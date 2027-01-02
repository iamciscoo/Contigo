"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { createPortal } from "react-dom";
import {
  ArrowSquareOut,
  ArrowsClockwise,
  ChatCircleDots,
  Check,
  ClosedCaptioning,
  Copy,
  CornersIn,
  CornersOut,
  Crown,
  Eye,
  EyeSlash,
  FastForward,
  HandWaving,
  LockSimple,
  MagnifyingGlass,
  MonitorPlay,
  Pause,
  PictureInPicture,
  Play,
  Rewind,
  ShareNetwork,
  ShieldCheck,
  SlidersHorizontal,
  SpeakerHigh,
  SpeakerSlash,
  UsersThree,
  WarningCircle,
  WhatsappLogo,
} from "@phosphor-icons/react";
import { AppShell } from "./AppShell";
import { DisplayNameModal } from "./DisplayNameModal";
import { GlassSelect } from "./GlassSelect";
import { PartyChatPanel } from "./PartyChatPanel";
import { PlayerErrorNotice } from "./PlayerErrorNotice";
import {
  SubtitleControlSheet,
  SubtitleOverlay,
  type CustomSubtitleTrack,
  type SubtitleSize,
} from "./SubtitleManager";
import { TouchScrollShield } from "./TouchScrollShield";
import { buildBeamCubeEmbedUrl } from "@/lib/beamcube";
import { buildWatchHref } from "@/lib/media-slug";
import { detectInstallPlatform, isRunningStandalone } from "@/lib/pwa-install";
import { hasCustomDisplayName, loadLocalProfile, saveLocalProfile } from "@/lib/client-id";
import { computeExpectedTime, formatClock } from "@/lib/sync";
import { usePartySync } from "@/lib/use-party-sync";
import { useTheaterFullscreen } from "@/lib/use-theater-fullscreen";
import type {
  BeamCubeAvailability,
  EpisodeItem,
  MediaDetails,
  MediaItem,
  MediaType,
  PartySnapshotResponse,
} from "@/lib/types";

const REACTION_EMOJIS = ["❤️", "😂", "😱", "🔥", "😭", "👏"] as const;

interface WatchPartyRoomProps {
  code: string;
  initialSnapshot: PartySnapshotResponse | null;
}

export function WatchPartyRoom({
  code,
  initialSnapshot,
}: WatchPartyRoomProps) {
  const router = useRouter();
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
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
  const {
    party,
    participants,
    messages,
    reactions,
    profile,
    sessionId,
    loading,
    error,
    transport,
    playerReady,
    localTime,
    duration,
    localIsPlaying,
    driftSec,
    syncing,
    syncReason,
    mutedForAutoplay,
    playerError,
    permissionNotice,
    isHost,
    isAdmin,
    canControl,
    controlRequested,
    hostMissing,
    claimHostWaitSec,
    sendPlaybackAction,
    changeMedia,
    managePermission,
    sendChatMessage,
    sendReaction,
    forceResync,
    unmutePlayer,
    clearPlayerError,
  } = usePartySync(code, iframeRef, initialSnapshot);

  const [mounted, setMounted] = useState(false);
  const [isIosStandalone, setIsIosStandalone] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [subtitlesOpen, setSubtitlesOpen] = useState(false);
  const [customSubtitle, setCustomSubtitle] =
    useState<CustomSubtitleTrack | null>(null);
  const [subOffsetSec, setSubOffsetSec] = useState(0);
  const [subSize, setSubSize] = useState<SubtitleSize>("md");
  const [requestingControl, setRequestingControl] = useState(false);
  const [claimingHost, setClaimingHost] = useState(false);
  const [nameConfirmed, setNameConfirmed] = useState(false);
  const [mobileChatOpen, setMobileChatOpen] = useState(false);
  const [theaterChatOpen, setTheaterChatOpen] = useState(false);
  const [theaterControlsOpen, setTheaterControlsOpen] = useState(true);
  const [unreadCount, setUnreadCount] = useState(0);
  const seenMessagesCountRef = useRef(messages.length);
  const [scrubbing, setScrubbing] = useState<number | null>(null);
  const [tvDetails, setTvDetails] = useState<MediaDetails | null>(null);
  const [episodes, setEpisodes] = useState<EpisodeItem[]>([]);
  const [manualSeason, setManualSeason] = useState("1");
  const [manualEpisode, setManualEpisode] = useState("1");
  const [switchOpen, setSwitchOpen] = useState(false);
  const [switchQuery, setSwitchQuery] = useState("");
  const [switchResults, setSwitchResults] = useState<MediaItem[]>([]);
  const [manualTmdbId, setManualTmdbId] = useState("");
  const [manualType, setManualType] = useState<MediaType>("movie");
  const [actionBusy, setActionBusy] = useState(false);
  const [streamStatus, setStreamStatus] = useState<BeamCubeAvailability | null>(
    null
  );

  // Always land cleanly at the top of the theater room on navigation.
  useEffect(() => {
    setMounted(true);
    setIsIosStandalone(
      isRunningStandalone() &&
        detectInstallPlatform(
          window.navigator.userAgent,
          window.navigator.maxTouchPoints
        ) === "ios"
    );
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [code]);

  // Track unread chat messages while both mobile and theater chat panels are closed.
  const anyChatOverlayOpen = mobileChatOpen || (isTheater && theaterChatOpen);
  useEffect(() => {
    if (anyChatOverlayOpen) {
      seenMessagesCountRef.current = messages.length;
      setUnreadCount(0);
      return;
    }
    const delta = messages.length - seenMessagesCountRef.current;
    if (delta > 0) {
      const recent = messages.slice(-delta);
      const chatDelta = recent.filter((m) => m.kind === "chat").length;
      if (chatDelta > 0) {
        setUnreadCount((prev) => prev + chatDelta);
      }
      seenMessagesCountRef.current = messages.length;
    }
  }, [messages, anyChatOverlayOpen]);

  useEffect(() => {
    if (!isTheater) {
      setTheaterChatOpen(false);
    } else {
      setMobileChatOpen(false);
    }
  }, [isTheater]);

  useEffect(() => {
    if (!mobileChatOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileChatOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobileChatOpen]);

  // Verify BeamCube availability so unreleased titles show a clear notice instead of a silent black frame.
  useEffect(() => {
    if (!party) return;
    let active = true;
    setStreamStatus(null);
    fetch(
      `/api/beamcube/check?type=${party.mediaType}&id=${party.tmdbId}&season=${party.season}&episode=${party.episode}`
    )
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (active && d) setStreamStatus(d);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [party?.mediaType, party?.tmdbId, party?.season, party?.episode]);

  const mediaKey = party
    ? `${party.mediaType}:${party.tmdbId}:${party.season}:${party.episode}`
    : "";

  // Deterministic initial start second using snapshot server clock (avoids SSR hydration mismatch).
  const initialStartRef = useRef<{
    key: string;
    startSec: number;
    autoplay: boolean;
  }>({
    key: initialSnapshot
      ? `${initialSnapshot.party.mediaType}:${initialSnapshot.party.tmdbId}:${initialSnapshot.party.season}:${initialSnapshot.party.episode}`
      : "",
    startSec: initialSnapshot
      ? Math.floor(
          computeExpectedTime(
            initialSnapshot.party,
            initialSnapshot.serverNowMs
          )
        )
      : 0,
    autoplay: Boolean(
      initialSnapshot?.party.started && initialSnapshot?.party.isPlaying
    ),
  });

  if (party && initialStartRef.current.key !== mediaKey) {
    initialStartRef.current = {
      key: mediaKey,
      startSec: Math.floor(party.positionSec),
      autoplay: Boolean(party.started && party.isPlaying),
    };
  }

  const effectiveSubParam = customSubtitle ? "off" : profile.subtitleLang || "en";

  const embedUrl = useMemo(() => {
    if (!party) return "";
    return buildBeamCubeEmbedUrl({
      mediaType: party.mediaType,
      tmdbId: party.tmdbId,
      season: party.season,
      episode: party.episode,
      startSec: initialStartRef.current.startSec,
      autoplay: initialStartRef.current.autoplay,
      sub: effectiveSubParam,
      color: "ff5c93",
      next: false,
      episodes: false,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mediaKey, effectiveSubParam]);

  useEffect(() => {
    if (!party || party.mediaType !== "tv") {
      setTvDetails(null);
      setEpisodes([]);
      return;
    }
    setManualSeason(String(party.season));
    setManualEpisode(String(party.episode));
    fetch(
      `/api/tmdb/details?type=tv&id=${party.tmdbId}&season=${party.season}`
    )
      .then((r) => r.json())
      .then((d) => {
        if (d.details) setTvDetails(d.details);
        setEpisodes(d.episodes ?? []);
      })
      .catch(() => {});
  }, [party?.mediaType, party?.tmdbId, party?.season]);

  async function copyInviteLink() {
    const shareUrl = `${window.location.origin}/party/${code}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Ignore if clipboard unavailable.
    }
  }

  async function shareNativeInvite() {
    const shareUrl = `${window.location.origin}/party/${code}`;
    const titleLabel = party?.title ?? "a movie";
    const text = `Join me on Contigo to watch ${titleLabel} together in sync!`;
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: `Watch ${titleLabel} together on Contigo`,
          text,
          url: shareUrl,
        });
        return;
      } catch (err) {
        if ((err as Error)?.name === "AbortError") return;
      }
    }
    await copyInviteLink();
  }

  function openWhatsAppInvite() {
    const shareUrl = `${window.location.origin}/party/${code}`;
    const titleLabel = party?.title ?? "a movie";
    const message = `Join me on Contigo to watch ${titleLabel} together: ${shareUrl}`;
    window.open(
      `https://wa.me/?text=${encodeURIComponent(message)}`,
      "_blank",
      "noopener,noreferrer"
    );
  }

  async function copyRoomCode() {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // Ignore if clipboard unavailable.
    }
  }

  async function handleRequestControl() {
    if (requestingControl || controlRequested || canControl) return;
    setRequestingControl(true);
    try {
      await managePermission("request");
    } finally {
      setRequestingControl(false);
    }
  }

  async function handleClaimHost() {
    if (claimingHost || isHost || claimHostWaitSec > 0) return;
    setClaimingHost(true);
    try {
      await managePermission("claim_host");
    } finally {
      setClaimingHost(false);
    }
  }

  function switchToSolo() {
    if (!party) return;
    const activeId = sessionId || profile.clientId;
    if (activeId) {
      fetch(
        `/api/parties/${encodeURIComponent(code)}/presence?clientId=${encodeURIComponent(activeId)}`,
        { method: "DELETE", keepalive: true }
      ).catch(() => {});
    }
    const sec = Math.max(0, Math.floor(localTime || party.positionSec || 0));
    router.push(
      buildWatchHref(party.mediaType, party.tmdbId, party.title, {
        season: party.mediaType === "tv" ? party.season : undefined,
        episode: party.mediaType === "tv" ? party.episode : undefined,
        startSec: sec >= 1 ? sec : undefined,
      })
    );
  }

  async function searchSwitchTitles() {
    if (!switchQuery.trim()) return;
    const res = await fetch(
      `/api/tmdb/search?q=${encodeURIComponent(switchQuery.trim())}`
    );
    const data = await res.json();
    setSwitchResults(data.results ?? []);
  }

  async function handlePrimaryButton() {
    if (!party || actionBusy) return;
    setActionBusy(true);
    try {
      if (!party.started) {
        await sendPlaybackAction("play", party.positionSec, true);
      } else if (party.isPlaying) {
        await sendPlaybackAction("pause", localTime, false);
      } else {
        await sendPlaybackAction("play", localTime, true);
      }
    } finally {
      setActionBusy(false);
    }
  }

  if (loading) {
    return (
      <AppShell showBack>
        <div className="mx-auto max-w-[1520px] px-4 sm:px-6 lg:px-12">
          <div className="h-[62vh] animate-pulse rounded-3xl bg-white/[0.05]" />
        </div>
      </AppShell>
    );
  }

  if (error || !party) {
    return (
      <AppShell showBack>
        <div className="mx-auto max-w-lg px-4 pt-12">
          <div className="glass-panel rounded-3xl p-8 text-center">
            <WarningCircle
              size={36}
              weight="fill"
              className="mx-auto text-amber-400"
            />
            <h1 className="mt-3 text-xl font-bold text-white">
              {error ?? "Watch party not found"}
            </h1>
            <p className="mt-2 text-xs text-white/60">
              Double-check the 6-character room code or start a fresh watch
              party.
            </p>
            <Link
              href="/party"
              prefetch={false}
              className="btn-tactile mt-5 inline-flex h-11 items-center rounded-full bg-white px-6 text-xs font-bold text-[#07070b]"
            >
              Back to Watch Party Hub
            </Link>
          </div>
        </div>
      </AppShell>
    );
  }

  const displayedTime = scrubbing ?? localTime;
  const effectiveDuration = Math.max(duration, party.durationSec, displayedTime);
  const inSync = !party.started || Math.abs(driftSec) <= 2.2;
  const progressPct =
    effectiveDuration > 0
      ? Math.min(100, Math.max(0, (displayedTime / effectiveDuration) * 100))
      : 0;

  const needsDisplayName =
    Boolean(profile.clientId) &&
    !nameConfirmed &&
    !hasCustomDisplayName(profile);

  const pendingRequestCount = isHost
    ? participants.filter((p) => p.controlRequested && !p.isAdmin && !p.isHost)
        .length
    : 0;
  const mobileChatBadge = unreadCount + pendingRequestCount;
  const latestMessage = messages[messages.length - 1] ?? null;

  return (
    <AppShell showBack ambientBackdropPath={party.backdropPath}>
      <DisplayNameModal
        open={needsDisplayName}
        dismissible={false}
        title="Enter your name to join"
        subtitle={`You are joining Room ${party.code}. Your name is saved in this browser for future watch parties.`}
        confirmLabel="Join Watch Party"
        onConfirm={() => setNameConfirmed(true)}
      />
      <div className="mx-auto max-w-[1520px] space-y-4 px-4 pb-16 sm:space-y-5 sm:px-6 lg:px-12 xl:pb-6">
        {/* Room Header: clean 2-row hierarchy with inline metadata & single-row linear toolbar */}
        <div className="glass-panel rounded-2xl p-3.5 sm:px-5 sm:py-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between lg:gap-4">
            {/* Title + subtle status subline + copyable room code */}
            <div className="flex min-w-0 items-start justify-between gap-2.5 lg:items-center lg:gap-3.5">
              <div className="min-w-0 flex-1">
                <div className="flex min-w-0 items-baseline gap-2">
                  <h1 className="truncate text-base font-bold tracking-tight text-white sm:text-lg">
                    {party.title}
                  </h1>
                  {party.mediaType === "tv" && (
                    <span className="shrink-0 font-mono text-[11px] font-semibold text-[#FF5C93]">
                      S{String(party.season).padStart(2, "0")}E
                      {String(party.episode).padStart(2, "0")}
                    </span>
                  )}
                </div>

                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-medium">
                  <span
                    className={`inline-flex items-center gap-1.5 ${
                      !party.started
                        ? "text-[#ffb3cd]"
                        : inSync
                          ? "text-[#FF5C93]"
                          : "text-amber-300"
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        syncing
                          ? "animate-ping bg-[#FF5C93]"
                          : !party.started || inSync
                            ? "bg-[#FF5C93]"
                            : "bg-amber-400"
                      }`}
                    />
                    <span>
                      {syncing
                        ? "Syncing..."
                        : !party.started
                          ? `Waiting for ${party.hostName}`
                          : inSync
                            ? "In Sync"
                            : `Drift ${driftSec > 0 ? "+" : ""}${driftSec.toFixed(1)}s`}
                    </span>
                  </span>

                  <span aria-hidden="true" className="text-white/25">
                    ·
                  </span>

                  <span
                    className={`inline-flex items-center gap-1 ${
                      isHost
                        ? "text-amber-200"
                        : isAdmin
                          ? "text-[#ffb3cd]"
                          : "text-white/65"
                    }`}
                  >
                    {isHost ? (
                      <>
                        <Crown size={12} weight="fill" className="text-amber-300" />
                        <span>Host</span>
                      </>
                    ) : isAdmin ? (
                      <>
                        <ShieldCheck
                          size={12}
                          weight="fill"
                          className="text-[#FF5C93]"
                        />
                        <span>Admin</span>
                      </>
                    ) : (
                      <>
                        <LockSimple size={11} weight="bold" />
                        <span>Viewer</span>
                      </>
                    )}
                  </span>

                  <span
                    aria-hidden="true"
                    className="hidden text-white/25 sm:inline"
                  >
                    ·
                  </span>

                  <span className="hidden text-white/50 sm:inline">
                    {transport === "appwrite"
                      ? "Appwrite Realtime"
                      : transport === "supabase"
                        ? "Supabase Realtime"
                        : transport === "sse"
                          ? "Live Sync"
                          : "Connecting..."}
                  </span>
                </div>
              </div>

              {/* Copyable room code pill anchored top-right */}
              <button
                type="button"
                onClick={copyRoomCode}
                aria-label={`Copy room code ${party.code}`}
                title="Copy room code"
                className="btn-tactile inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-[#FF5C93]/35 bg-[#FF5C93]/12 pl-2.5 pr-2 font-mono text-[11px] font-bold tracking-wider text-[#ffb3cd] hover:bg-[#FF5C93]/22"
              >
                <span className="text-[10px] font-semibold tracking-normal text-white/55">
                  ROOM
                </span>
                <span className="text-[#FF5C93]">{party.code}</span>
                <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[#FF5C93]/20 text-[#ffb3cd]">
                  {copiedCode ? (
                    <Check size={10} weight="bold" />
                  ) : (
                    <Copy size={10} weight="bold" />
                  )}
                </span>
              </button>
            </div>

            {/* Single-row linear action toolbar (uniform tactile grid on mobile, inline pills on sm+) */}
            <div
              className={`grid w-full gap-1.5 border-t border-white/[0.07] pt-2.5 sm:flex sm:w-auto sm:flex-nowrap sm:items-center sm:gap-2 sm:border-t-0 sm:pt-0 ${
                canControl ? "grid-cols-5" : "grid-cols-4"
              }`}
            >
              <button
                type="button"
                onClick={toggleTheater}
                title="Contigo Fullscreen (keeps Sync Controls & Party Chat on iPhone & desktop)"
                className="btn-tactile flex h-11 flex-col items-center justify-center gap-0.5 rounded-xl border border-[#FF5C93]/35 bg-[#FF5C93]/14 px-1 text-[10px] font-semibold text-[#ffb3cd] hover:bg-[#FF5C93]/24 sm:h-9 sm:flex-row sm:gap-1.5 sm:rounded-full sm:px-3.5 sm:text-xs"
              >
                <CornersOut size={15} weight="bold" className="shrink-0 text-[#FF5C93]" />
                <span className="leading-none sm:hidden">Full</span>
                <span className="hidden whitespace-nowrap sm:inline">Full Screen</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setSubtitlesOpen((v) => !v);
                  setInviteOpen(false);
                  setSwitchOpen(false);
                }}
                className={`btn-tactile flex h-11 flex-col items-center justify-center gap-0.5 rounded-xl border px-1 text-[10px] font-semibold sm:h-9 sm:flex-row sm:gap-1.5 sm:rounded-full sm:px-3.5 sm:text-xs ${
                  subtitlesOpen || customSubtitle
                    ? "border-[#FF5C93]/55 bg-[#FF5C93]/18 text-[#ffb3cd]"
                    : "border-white/12 bg-white/[0.06] text-white/90 hover:bg-white/14"
                }`}
              >
                <ClosedCaptioning
                  size={15}
                  weight="fill"
                  className="shrink-0 text-[#FF5C93]"
                />
                <span className="leading-none sm:hidden">
                  {customSubtitle ? "Custom" : "Subs"}
                </span>
                <span className="hidden whitespace-nowrap sm:inline">
                  {customSubtitle ? "Custom Subs" : "Subtitles"}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  exitTheater();
                  exitMini();
                  switchToSolo();
                }}
                className="btn-tactile flex h-11 flex-col items-center justify-center gap-0.5 rounded-xl border border-white/12 bg-white/[0.06] px-1 text-[10px] font-semibold text-white/90 hover:bg-white/14 sm:h-9 sm:flex-row sm:gap-1.5 sm:rounded-full sm:px-3.5 sm:text-xs"
              >
                <MonitorPlay size={15} weight="bold" className="shrink-0 text-[#FF5C93]" />
                <span className="leading-none">Solo</span>
              </button>

              {canControl && (
                <button
                  type="button"
                  onClick={() => {
                    setSwitchOpen((v) => !v);
                    setSubtitlesOpen(false);
                    setInviteOpen(false);
                  }}
                  className={`btn-tactile flex h-11 flex-col items-center justify-center gap-0.5 rounded-xl border px-1 text-[10px] font-semibold sm:h-9 sm:flex-row sm:gap-1.5 sm:rounded-full sm:px-3.5 sm:text-xs ${
                    switchOpen
                      ? "border-[#FF5C93]/55 bg-[#FF5C93]/18 text-[#ffb3cd]"
                      : "border-white/12 bg-white/[0.06] text-white/90 hover:bg-white/14"
                  }`}
                >
                  <MagnifyingGlass size={15} weight="bold" className="shrink-0" />
                  <span className="leading-none">Switch</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setInviteOpen((v) => !v);
                  setSubtitlesOpen(false);
                  setSwitchOpen(false);
                }}
                className="btn-tactile flex h-11 flex-col items-center justify-center gap-0.5 rounded-xl bg-white px-1 text-[10px] font-bold text-[#07070b] hover:bg-white/90 sm:h-9 sm:flex-row sm:gap-1.5 sm:rounded-full sm:px-4 sm:text-xs"
              >
                <ShareNetwork size={15} weight="bold" className="shrink-0 text-[#FF5C93]" />
                <span className="leading-none">Invite</span>
              </button>
            </div>
          </div>
        </div>

        {/* Origin-aware Clean Invite Share Card (WhatsApp, OS Share, Copy Link) */}
        {inviteOpen && (
          <div className="popover-enter glass-panel origin-top flex flex-wrap items-center justify-between gap-3 rounded-3xl border-[#FF5C93]/30 p-4 sm:px-5">
            <div className="min-w-0">
              <p className="text-xs font-bold text-white">
                Invite Partner or Friends to Room {party.code}
              </p>
              <p className="mt-0.5 text-[11px] text-white/60">
                Shares a direct link with the movie poster preview.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={openWhatsAppInvite}
                className="btn-tactile inline-flex h-9 items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-4 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25"
              >
                <WhatsappLogo size={15} weight="fill" className="text-emerald-400" />
                <span>WhatsApp</span>
              </button>
              <button
                type="button"
                onClick={shareNativeInvite}
                className="btn-tactile inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-4 text-xs font-bold text-[#07070b] hover:bg-white/90"
              >
                <ShareNetwork size={14} weight="bold" className="text-[#FF5C93]" />
                <span>Share</span>
              </button>
              <button
                type="button"
                onClick={copyInviteLink}
                className="btn-tactile inline-flex h-9 items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.08] px-3.5 text-xs font-semibold text-white hover:bg-white/15"
              >
                {copiedLink ? (
                  <Check size={14} weight="bold" className="text-[#FF5C93]" />
                ) : (
                  <Copy size={14} />
                )}
                <span>{copiedLink ? "Copied" : "Copy Link"}</span>
              </button>
            </div>
          </div>
        )}

        <SubtitleControlSheet
          open={subtitlesOpen}
          subtitleLang={profile.subtitleLang || "en"}
          customTrack={customSubtitle}
          offsetSec={subOffsetSec}
          size={subSize}
          onClose={() => setSubtitlesOpen(false)}
          onChangeLang={(nextLang) => {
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

        {permissionNotice && (
          <div className="popover-enter flex items-center gap-2.5 rounded-2xl border border-[#FF5C93]/35 bg-[#FF5C93]/14 px-4 py-2.5 text-xs font-medium text-[#ffb3cd]">
            <LockSimple size={15} weight="fill" className="shrink-0 text-[#FF5C93]" />
            <span>{permissionNotice}</span>
          </div>
        )}

        {hostMissing && !isHost && (
          <div className="popover-enter glass-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl border-amber-400/35 bg-amber-500/[0.08] px-4 py-3 text-xs">
            <div className="flex min-w-0 items-center gap-2.5 text-amber-100">
              <Crown size={16} weight="fill" className="shrink-0 text-amber-300" />
              <span>
                {claimHostWaitSec > 0
                  ? `${party.hostName} disconnected. Claim Host unlocks in ${claimHostWaitSec}s.`
                  : `${party.hostName} left the room. Take over hosting to control playback.`}
              </span>
            </div>
            <button
              type="button"
              disabled={claimingHost || claimHostWaitSec > 0}
              onClick={handleClaimHost}
              className="btn-tactile inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-white px-4 text-xs font-bold text-[#07070b] hover:bg-white/90 disabled:opacity-50"
            >
              <Crown size={13} weight="fill" className="text-amber-500" />
              <span>
                {claimingHost
                  ? "Claiming..."
                  : claimHostWaitSec > 0
                    ? `Claim in ${claimHostWaitSec}s`
                    : "Claim Host"}
              </span>
            </button>
          </div>
        )}

        {/* Inline Title Switcher (Host & Admins only) */}
        {switchOpen && canControl && (
          <div className="popover-enter glass-panel origin-top space-y-4 rounded-3xl border-[#FF5C93]/30 p-5">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={switchQuery}
                onChange={(e) => setSwitchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") searchSwitchTitles();
                }}
                placeholder="Search TMDB movie or series to load for everyone..."
                className="h-10 min-w-0 flex-1 rounded-full border border-white/15 bg-black/40 px-4 text-base text-white placeholder:text-white/45 focus:border-white/40 focus:outline-none sm:text-xs"
              />
              <button
                type="button"
                onClick={searchSwitchTitles}
                className="btn-tactile h-10 shrink-0 rounded-full bg-white px-5 text-xs font-bold text-[#07070b]"
              >
                Search
              </button>
            </div>

            {switchResults.length > 0 && (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {switchResults.slice(0, 8).map((item) => (
                  <button
                    key={`${item.mediaType}:${item.id}`}
                    type="button"
                    onClick={() => {
                      changeMedia({
                        mediaType: item.mediaType,
                        tmdbId: item.id,
                        title: item.title,
                        posterPath: item.posterPath,
                        backdropPath: item.backdropPath,
                        season: 1,
                        episode: 1,
                      });
                      setSwitchOpen(false);
                    }}
                    className="btn-tactile flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.05] px-3.5 py-2.5 text-left text-xs hover:border-white/30"
                  >
                    <div className="min-w-0 pr-2">
                      <p className="truncate font-semibold text-white">
                        {item.title}
                      </p>
                      <p className="text-[11px] text-white/55">
                        {item.mediaType === "tv" ? "Series" : "Movie"}
                        {item.releaseYear ? ` · ${item.releaseYear}` : ""}
                      </p>
                    </div>
                    <span className="shrink-0 font-semibold text-[#FF5C93]">
                      Load
                    </span>
                  </button>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 border-t border-white/[0.08] pt-3 text-xs">
              <span className="text-white/55">Or switch by TMDB ID:</span>
              <GlassSelect
                size="sm"
                value={manualType}
                ariaLabel="Media kind"
                onChange={(v) => setManualType(v === "tv" ? "tv" : "movie")}
                options={[
                  { value: "movie", label: "Movie" },
                  { value: "tv", label: "Series" },
                ]}
              />
              <input
                type="number"
                min={1}
                placeholder="TMDB ID"
                value={manualTmdbId}
                onChange={(e) => setManualTmdbId(e.target.value)}
                className="h-9 w-28 rounded-full border border-white/15 bg-[#12101a] px-3 text-base text-white sm:text-xs"
              />
              <button
                type="button"
                onClick={() => {
                  const id = Number(manualTmdbId);
                  if (!Number.isInteger(id) || id <= 0) return;
                  changeMedia({
                    mediaType: manualType,
                    tmdbId: id,
                    title: "",
                    season: 1,
                    episode: 1,
                  });
                  setSwitchOpen(false);
                }}
                className="btn-tactile h-9 rounded-full bg-white/12 px-4 font-semibold text-white hover:bg-white/20"
              >
                Switch All Viewers
              </button>
            </div>
          </div>
        )}

        {/* Main Cinema Stage + Live Party Chat */}
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="space-y-5">
            {isMini && !isTheater && (
              <div className="glass-panel flex items-center justify-between gap-3 rounded-2xl border-[#FF5C93]/30 px-4 py-3 text-xs">
                <span className="flex items-center gap-2 font-medium text-white/85">
                  <PictureInPicture
                    size={16}
                    weight="fill"
                    className="shrink-0 text-[#FF5C93]"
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

            {/* Contigo Stage Wrapper: expands cleanly into Theater Fullscreen or Floating Mini Player without reloading the iframe */}
            <div
              ref={stageRef}
              className={
                isTheater
                  ? "fixed inset-0 z-[90] flex h-[100dvh] w-[100dvw] flex-col overflow-hidden bg-black pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]"
                  : isMini
                    ? "fixed right-3 top-[calc(env(safe-area-inset-top)+4.25rem)] z-[60] w-[224px] overflow-hidden rounded-2xl border border-[#FF5C93]/45 bg-black shadow-[0_18px_48px_rgba(0,0,0,0.75)] sm:right-5 sm:top-20 sm:w-[320px]"
                    : "relative overflow-hidden rounded-3xl border border-white/12 bg-black shadow-2xl shadow-black/60"
              }
            >
              {isMini && !isTheater && (
                <div className="flex h-8 items-center justify-between gap-1.5 border-b border-white/10 bg-[#0e0a17]/95 px-2.5 text-[10px] font-semibold text-white/85">
                  <span className="truncate">{party.title}</span>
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
                      {party.title}
                    </span>
                    {party.mediaType === "tv" && (
                      <span className="shrink-0 font-mono text-[11px] font-semibold text-[#FF5C93]">
                        S{String(party.season).padStart(2, "0")}E
                        {String(party.episode).padStart(2, "0")}
                      </span>
                    )}
                    <span
                      className={`hidden shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold sm:inline-flex ${
                        inSync
                          ? "bg-[#FF5C93]/18 text-[#ffb3cd]"
                          : "bg-amber-500/20 text-amber-200"
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          inSync ? "bg-[#FF5C93]" : "bg-amber-300"
                        }`}
                      />
                      <span>
                        {syncing
                          ? "Syncing..."
                          : !party.started
                            ? `Waiting for ${party.hostName}`
                            : inSync
                              ? "In Sync"
                              : `Drift ${driftSec.toFixed(1)}s`}
                      </span>
                    </span>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setTheaterControlsOpen((v) => !v)}
                      aria-label="Toggle sync bar"
                      className={`btn-tactile inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-[11px] font-semibold sm:px-3 ${
                        theaterControlsOpen
                          ? "bg-white text-[#07070b]"
                          : "bg-white/10 text-white hover:bg-white/18"
                      }`}
                    >
                      <SlidersHorizontal size={14} weight="bold" />
                      <span className="hidden sm:inline">Sync Bar</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setTheaterChatOpen((v) => !v)}
                      aria-label="Toggle party chat"
                      className={`btn-tactile inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-[11px] font-semibold sm:px-3 ${
                        theaterChatOpen
                          ? "bg-[#FF5C93] text-[#16050c]"
                          : "border border-[#FF5C93]/40 bg-[#FF5C93]/15 text-[#ffb3cd] hover:bg-[#FF5C93]/25"
                      }`}
                    >
                      <ChatCircleDots size={15} weight="fill" />
                      <span>Chat</span>
                      {mobileChatBadge > 0 && !theaterChatOpen && (
                        <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#FF5C93] px-1 text-[10px] font-extrabold text-[#16050c]">
                          {mobileChatBadge}
                        </span>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={hideChrome}
                      aria-label="Hide Contigo bars"
                      title="Hide Contigo bars"
                      className="btn-tactile inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white/80 hover:bg-white/18 hover:text-white"
                    >
                      <EyeSlash size={15} weight="bold" />
                    </button>

                    <button
                      type="button"
                      onClick={exitTheater}
                      aria-label="Exit Contigo Fullscreen"
                      className="btn-tactile inline-flex h-8 items-center gap-1 rounded-full bg-white/12 px-2.5 text-[11px] font-semibold text-white hover:bg-white/22 sm:px-3"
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
                      ? "border-[#FF5C93]/50 bg-[#141020]/85 text-[#FF5C93] opacity-95 shadow-lg shadow-black/65 backdrop-blur-md"
                      : "border-white/12 bg-black/30 text-white/80 opacity-25 backdrop-blur-sm hover:opacity-90"
                  }`}
                >
                  <Eye size={18} weight="bold" />
                  {mobileChatBadge > 0 && (
                    <span
                      aria-hidden="true"
                      className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[#FF5C93] ring-2 ring-[#141020]"
                    />
                  )}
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
                        : "relative h-[310px] w-full overflow-hidden bg-black sm:h-[420px] lg:h-[540px] xl:h-[580px]"
                  }
                >
                  <iframe
                    key={`${mediaKey}:${effectiveSubParam}`}
                    ref={iframeRef}
                    src={embedUrl}
                    title={party.title}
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
                      if (!party.started && canControl) {
                        handlePrimaryButton();
                      }
                    }}
                  />

                  <SubtitleOverlay
                    track={customSubtitle}
                    currentTime={localTime}
                    offsetSec={subOffsetSec}
                    size={subSize}
                  />

                  {/* Crisp non-blocking Syncing Spinner Overlay while catching up or aligning drift */}
                  {syncing && (
                    <div
                      aria-live="polite"
                      className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-black/25 backdrop-blur-[1px] transition-opacity duration-200"
                    >
                      <div className="inline-flex items-center gap-2.5 rounded-full border border-[#FF5C93]/45 bg-[#120d1d]/90 px-4 py-2 text-xs font-semibold text-white shadow-2xl backdrop-blur-md">
                        <span className="h-4 w-4 animate-[spin_650ms_linear_infinite] rounded-full border-2 border-[#FF5C93]/30 border-t-[#FF5C93]" />
                        <span>{syncReason ?? "Syncing with room..."}</span>
                      </div>
                    </div>
                  )}

                  {mutedForAutoplay && (
                    <button
                      type="button"
                      onClick={unmutePlayer}
                      className="btn-tactile absolute right-4 top-4 z-20 inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-xs font-bold text-[#07070b] shadow-xl hover:bg-white/90"
                    >
                      <SpeakerSlash size={15} weight="fill" />
                      <span>Muted to stay in sync. Click to unmute</span>
                    </button>
                  )}

                  {/* Ephemeral floating emoji reactions overlay (pointer-events-none so video stays unobstructed) */}
                  {reactions.length > 0 && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-y-4 right-3 z-20 flex w-28 flex-col justify-end overflow-hidden sm:right-5 sm:w-32"
                    >
                      {reactions.map((r) => {
                        const seed = r.id.charCodeAt(r.id.length - 1) || 0;
                        const laneOffset = ((seed % 5) - 2) * 10;
                        const midDrift = ((seed % 3) - 1) * 12;
                        const endDrift = (((seed + 1) % 5) - 2) * 10;
                        return (
                          <div
                            key={r.id}
                            style={
                              {
                                right: `${12 + Math.max(0, laneOffset)}px`,
                                "--rx-mid": `${midDrift}px`,
                                "--rx-end": `${endDrift}px`,
                              } as CSSProperties
                            }
                            className="reaction-float absolute bottom-2 flex flex-col items-center gap-0.5"
                          >
                            <span className="text-2xl drop-shadow-[0_4px_12px_rgba(0,0,0,0.85)] sm:text-3xl">
                              {r.emoji}
                            </span>
                            <span className="max-w-[88px] truncate rounded-full bg-black/65 px-2 py-0.5 text-[10px] font-semibold text-white/90 backdrop-blur-sm">
                              {r.senderName}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {isTheater && theaterChatOpen && (
                  <PartyChatPanel
                    participants={participants}
                    messages={messages}
                    currentClientId={sessionId || profile.clientId}
                    partyStarted={party.started}
                    isHost={isHost}
                    variant="theater"
                    onCloseSheet={() => setTheaterChatOpen(false)}
                    onManagePermission={managePermission}
                    onSendMessage={sendChatMessage}
                  />
                )}
              </div>

              {/* Compact Contigo Sync Bar inside Fullscreen / iOS Theater Mode */}
              {isTheater && !chromeHidden && theaterControlsOpen && (
                <div className="shrink-0 border-t border-white/10 bg-[#0e0a17]/95 px-3 py-2 backdrop-blur-xl sm:px-4">
                  {!party.started ? (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-medium text-white/75">
                        {canControl
                          ? "Start playback whenever you are ready"
                          : `Waiting for ${party.hostName} to start playback`}
                      </span>
                      <div className="flex items-center gap-2">
                        {canControl ? (
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={handlePrimaryButton}
                            className="btn-tactile inline-flex h-8 items-center gap-1.5 rounded-full bg-white px-4 text-xs font-bold text-[#07070b]"
                          >
                            <Play size={14} weight="fill" />
                            <span>Start Playback</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={requestingControl || controlRequested}
                            onClick={handleRequestControl}
                            className={`btn-tactile inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[11px] font-semibold ${
                              controlRequested
                                ? "border border-[#FF5C93]/40 bg-[#FF5C93]/15 text-[#ffb3cd]"
                                : "bg-white text-[#07070b]"
                            }`}
                          >
                            <HandWaving size={14} weight="fill" />
                            <span>
                              {controlRequested ? "Requested..." : "Request Control"}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap sm:gap-3">
                      {canControl ? (
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={handlePrimaryButton}
                            className="btn-tactile inline-flex h-8 items-center gap-1.5 rounded-full bg-white px-3.5 text-xs font-bold text-[#07070b] hover:bg-white/90"
                          >
                            {party.isPlaying ? (
                              <>
                                <Pause size={14} weight="fill" />
                                <span>Pause</span>
                              </>
                            ) : (
                              <>
                                <Play size={14} weight="fill" />
                                <span>Play</span>
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              sendPlaybackAction(
                                "seek",
                                Math.max(0, localTime - 10)
                              )
                            }
                            aria-label="Rewind 10 seconds for everyone"
                            className="btn-tactile inline-flex h-8 items-center gap-0.5 rounded-full bg-white/10 px-2.5 text-[11px] font-semibold text-white hover:bg-white/18"
                          >
                            <Rewind size={13} weight="fill" />
                            <span>10</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              sendPlaybackAction("seek", localTime + 10)
                            }
                            aria-label="Forward 10 seconds for everyone"
                            className="btn-tactile inline-flex h-8 items-center gap-0.5 rounded-full bg-white/10 px-2.5 text-[11px] font-semibold text-white hover:bg-white/18"
                          >
                            <span>10</span>
                            <FastForward size={13} weight="fill" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={requestingControl || controlRequested}
                          onClick={handleRequestControl}
                          className={`btn-tactile inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[11px] font-semibold ${
                            controlRequested
                              ? "border border-[#FF5C93]/40 bg-[#FF5C93]/15 text-[#ffb3cd]"
                              : "bg-white text-[#07070b]"
                          }`}
                        >
                          <HandWaving size={14} weight="fill" />
                          <span>
                            {controlRequested ? "Requested..." : "Request Control"}
                          </span>
                        </button>
                      )}

                      <div className="flex min-w-[140px] flex-1 items-center gap-2">
                        <span className="shrink-0 font-mono text-[10px] text-white/65">
                          {formatClock(displayedTime)}
                        </span>
                        {canControl ? (
                          <input
                            type="range"
                            min={0}
                            max={Math.max(1, Math.floor(effectiveDuration))}
                            value={Math.floor(displayedTime)}
                            aria-label="Seek watch party timeline"
                            onChange={(e) => setScrubbing(Number(e.target.value))}
                            onMouseUp={(e) => {
                              const target = Number(e.currentTarget.value);
                              setScrubbing(null);
                              sendPlaybackAction("seek", target);
                            }}
                            onTouchEnd={(e) => {
                              const target = Number(e.currentTarget.value);
                              setScrubbing(null);
                              sendPlaybackAction("seek", target);
                            }}
                            className="h-1.5 min-w-0 flex-1 cursor-pointer accent-[#FF5C93]"
                          />
                        ) : (
                          <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-white/15">
                            <div
                              className="h-full rounded-full bg-[#FF5C93]"
                              style={{ width: `${progressPct}%` }}
                            />
                          </div>
                        )}
                        <span className="hidden shrink-0 font-mono text-[10px] text-white/55 sm:inline">
                          {effectiveDuration > 0
                            ? formatClock(effectiveDuration)
                            : "--:--"}
                        </span>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <div className="hidden items-center gap-1 md:flex">
                          {REACTION_EMOJIS.slice(0, 4).map((emoji) => (
                            <button
                              key={emoji}
                              type="button"
                              aria-label={`React with ${emoji}`}
                              onClick={() => sendReaction(emoji)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-sm transition-[transform,background-color] duration-150 ease-out hover:bg-white/20 active:scale-90"
                            >
                              {emoji}
                            </button>
                          ))}
                        </div>
                        <button
                          type="button"
                          onClick={unmutePlayer}
                          aria-label="Unmute player"
                          className="btn-tactile inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white/85 hover:bg-white/18"
                        >
                          <SpeakerHigh size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={forceResync}
                          className="btn-tactile inline-flex h-8 items-center gap-1 rounded-full border border-[#FF5C93]/40 bg-[#FF5C93]/15 px-2.5 text-[11px] font-semibold text-[#ffb3cd] hover:bg-[#FF5C93]/25"
                        >
                          <ArrowsClockwise size={13} />
                          <span>Sync</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <PlayerErrorNotice
                error={playerError}
                onDismiss={clearPlayerError}
                onDisableSubtitles={() => {
                  const current = loadLocalProfile();
                  saveLocalProfile({ ...current, subtitleLang: "off" });
                  clearPlayerError();
                }}
              />

              {streamStatus && !streamStatus.available && (
                <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-amber-400/30 bg-amber-950/80 px-4 py-2.5 text-xs text-amber-100">
                  <span>
                    This title is not indexed on BeamCube yet (it may be
                    unreleased). {canControl ? "Switch to an available movie or series." : "Ask the room host to switch titles."}
                  </span>
                  {canControl && (
                    <button
                      type="button"
                      onClick={() => {
                        exitTheater();
                        exitMini();
                        setSwitchOpen(true);
                      }}
                      className="btn-tactile rounded-full bg-white px-3.5 py-1 text-[11px] font-bold text-[#07070b]"
                    >
                      Change Title
                    </button>
                  )}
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
                      className="text-[#FF5C93]"
                    />
                    <span>Mini Player</span>
                  </button>

                  {isIosStandalone && (
                    <a
                      href={`/party/${party.code}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-tactile inline-flex items-center gap-1.5 rounded-full border border-[#FF5C93]/35 bg-[#FF5C93]/12 px-3 py-1 font-semibold text-[#ffb3cd] hover:bg-[#FF5C93]/22"
                    >
                      <ArrowSquareOut size={13} weight="bold" className="text-[#FF5C93]" />
                      <span>Open in Browser for PiP</span>
                    </a>
                  )}
                </div>
              )}
            </div>

            {/* Host/Admin Start Card (before playback starts) OR Live Sync Controls (once started) */}
            {!party.started ? (
              <div className="glass-panel rounded-3xl border-[#FF5C93]/25 p-4 sm:p-6">
                <div className="flex flex-col justify-between gap-3.5 lg:flex-row lg:items-center lg:gap-4">
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-sm font-bold text-white">
                      {canControl
                        ? "Ready to start the movie?"
                        : `Waiting for ${party.hostName} to start`}
                    </p>
                    <p className="text-xs leading-relaxed text-white/60">
                      {canControl
                        ? "Press Start whenever you are ready. Everyone in the room syncs immediately, and only hosts or admins can pause or seek."
                        : "Playback begins automatically when the host starts. Request admin control if you want pause and seek access."}
                    </p>
                  </div>

                  {/* Strictly linear side-by-side on both mobile and desktop */}
                  <div className="grid w-full shrink-0 grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-nowrap sm:items-center sm:gap-2.5">
                    {canControl ? (
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={handlePrimaryButton}
                        className="btn-tactile sync-pulse inline-flex h-11 min-w-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-white px-2.5 text-[11px] font-bold text-[#07070b] shadow-lg hover:bg-white/90 disabled:opacity-60 sm:h-12 sm:gap-2 sm:px-6 sm:text-sm"
                      >
                        <Play size={14} weight="fill" className="shrink-0 sm:h-4 sm:w-4" />
                        <span className="truncate">Start for Everyone</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={requestingControl || controlRequested}
                        onClick={handleRequestControl}
                        className={`btn-tactile inline-flex h-11 min-w-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-[11px] font-bold sm:h-12 sm:gap-2 sm:px-5 sm:text-xs ${
                          controlRequested
                            ? "border border-[#FF5C93]/40 bg-[#FF5C93]/15 text-[#ffb3cd]"
                            : "bg-white text-[#07070b] hover:bg-white/90"
                        }`}
                      >
                        <HandWaving size={14} weight="fill" className="shrink-0 sm:h-4 sm:w-4" />
                        <span className="truncate">
                          {controlRequested ? "Requested..." : "Request Control"}
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={openWhatsAppInvite}
                      className="btn-tactile inline-flex h-11 min-w-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/25 sm:h-12 sm:px-4 sm:text-xs"
                    >
                      <WhatsappLogo
                        size={15}
                        weight="fill"
                        className="shrink-0 text-emerald-400"
                      />
                      <span className="sm:hidden">Share WhatsApp</span>
                      <span className="hidden sm:inline">Invite on WhatsApp</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="glass-panel space-y-3.5 rounded-3xl p-4 sm:space-y-4 sm:p-6">
                <div className="flex flex-col gap-2.5 md:flex-row md:items-center md:justify-between md:gap-3">
                  {canControl ? (
                    <>
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={handlePrimaryButton}
                        className="btn-tactile inline-flex h-11 w-full shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-white px-5 text-xs font-bold text-[#07070b] hover:bg-white/90 md:w-auto"
                      >
                        <span
                          className={`state-label inline-flex items-center gap-2 ${
                            actionBusy ? "state-label-blur" : ""
                          }`}
                        >
                          {party.isPlaying ? (
                            <>
                              <Pause size={16} weight="fill" />
                              <span>Pause for Everyone</span>
                            </>
                          ) : (
                            <>
                              <Play size={16} weight="fill" />
                              <span>Resume for Everyone</span>
                            </>
                          )}
                        </span>
                      </button>

                      {/* All secondary playback controls aligned linearly on one single row */}
                      <div className="grid w-full grid-cols-5 gap-1.5 md:flex md:w-auto md:flex-nowrap md:items-center md:gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            sendPlaybackAction(
                              "seek",
                              Math.max(0, localTime - 10)
                            )
                          }
                          aria-label="Rewind 10 seconds for everyone"
                          className="btn-tactile flex h-11 flex-col items-center justify-center gap-0.5 rounded-xl bg-white/[0.08] px-1 text-[10px] font-semibold text-white hover:bg-white/15 md:h-9 md:flex-row md:gap-1 md:rounded-full md:px-3.5 md:text-xs"
                        >
                          <Rewind size={14} weight="fill" className="shrink-0" />
                          <span className="leading-none">-10s</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            sendPlaybackAction("seek", localTime + 10)
                          }
                          aria-label="Forward 10 seconds for everyone"
                          className="btn-tactile flex h-11 flex-col items-center justify-center gap-0.5 rounded-xl bg-white/[0.08] px-1 text-[10px] font-semibold text-white hover:bg-white/15 md:h-9 md:flex-row md:gap-1 md:rounded-full md:px-3.5 md:text-xs"
                        >
                          <FastForward size={14} weight="fill" className="shrink-0" />
                          <span className="leading-none">+10s</span>
                        </button>

                        <button
                          type="button"
                          onClick={unmutePlayer}
                          className="btn-tactile flex h-11 flex-col items-center justify-center gap-0.5 rounded-xl bg-white/[0.07] px-1 text-[10px] font-semibold text-white/85 hover:bg-white/14 md:h-9 md:flex-row md:gap-1.5 md:rounded-full md:px-3.5 md:text-xs"
                        >
                          <SpeakerHigh size={14} className="shrink-0" />
                          <span className="leading-none">Unmute</span>
                        </button>

                        <button
                          type="button"
                          onClick={forceResync}
                          className="btn-tactile flex h-11 flex-col items-center justify-center gap-0.5 rounded-xl border border-[#FF5C93]/40 bg-[#FF5C93]/12 px-1 text-[10px] font-semibold text-[#FF5C93] hover:bg-[#FF5C93]/20 md:h-9 md:flex-row md:gap-1.5 md:rounded-full md:px-3.5 md:text-xs"
                        >
                          <ArrowsClockwise size={14} className="shrink-0" />
                          <span className="leading-none md:hidden">Sync</span>
                          <span className="hidden whitespace-nowrap md:inline">
                            Force Sync
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={toggleTheater}
                          title="Contigo Fullscreen (keeps sync & chat)"
                          className="btn-tactile flex h-11 flex-col items-center justify-center gap-0.5 rounded-xl bg-white/[0.09] px-1 text-[10px] font-semibold text-white hover:bg-white/16 md:h-9 md:flex-row md:gap-1.5 md:rounded-full md:px-3.5 md:text-xs"
                        >
                          <CornersOut
                            size={14}
                            weight="bold"
                            className="shrink-0 text-[#FF5C93]"
                          />
                          <span className="leading-none md:hidden">Full</span>
                          <span className="hidden whitespace-nowrap md:inline">
                            Full Screen
                          </span>
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex items-center justify-between gap-2 md:justify-start">
                        <span className="inline-flex min-w-0 items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.05] px-3 py-2 text-xs font-medium text-white/80">
                          <LockSimple
                            size={13}
                            weight="fill"
                            className="shrink-0 text-[#FF5C93]"
                          />
                          <span className="truncate">
                            Managed by {party.hostName}
                          </span>
                        </span>

                        <button
                          type="button"
                          disabled={requestingControl || controlRequested}
                          onClick={handleRequestControl}
                          className={`btn-tactile inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-xs font-semibold ${
                            controlRequested
                              ? "border border-[#FF5C93]/40 bg-[#FF5C93]/15 text-[#ffb3cd]"
                              : "bg-white text-[#07070b] hover:bg-white/90"
                          }`}
                        >
                          <HandWaving size={14} weight="fill" />
                          <span>
                            {controlRequested ? "Requested..." : "Request Control"}
                          </span>
                        </button>
                      </div>

                      {/* Viewer secondary controls linearly aligned on one row */}
                      <div className="grid w-full grid-cols-3 gap-1.5 md:flex md:w-auto md:flex-nowrap md:items-center md:gap-2">
                        <button
                          type="button"
                          onClick={unmutePlayer}
                          className="btn-tactile inline-flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-white/[0.07] px-2.5 text-xs font-medium text-white/85 hover:bg-white/14 md:h-9 md:px-3.5"
                        >
                          <SpeakerHigh size={14} className="shrink-0" />
                          <span>Unmute</span>
                        </button>

                        <button
                          type="button"
                          onClick={forceResync}
                          className="btn-tactile inline-flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-[#FF5C93]/40 bg-[#FF5C93]/12 px-2.5 text-xs font-semibold text-[#FF5C93] hover:bg-[#FF5C93]/20 md:h-9 md:px-3.5"
                        >
                          <ArrowsClockwise size={14} className="shrink-0" />
                          <span className="md:hidden">Sync</span>
                          <span className="hidden md:inline">Sync to Room</span>
                        </button>

                        <button
                          type="button"
                          onClick={toggleTheater}
                          title="Contigo Fullscreen (keeps sync & chat)"
                          className="btn-tactile inline-flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-white/[0.09] px-2.5 text-xs font-semibold text-white hover:bg-white/16 md:h-9 md:px-3.5"
                        >
                          <CornersOut
                            size={14}
                            weight="bold"
                            className="shrink-0 text-[#FF5C93]"
                          />
                          <span className="md:hidden">Full</span>
                          <span className="hidden md:inline">Full Screen</span>
                        </button>
                      </div>
                    </>
                  )}
                </div>

                {/* Shared Timeline (interactive for Host & Admins, smooth read-only progress bar for Viewers) */}
                <div className="space-y-2 pt-0.5">
                  {canControl ? (
                    <input
                      type="range"
                      min={0}
                      max={Math.max(1, Math.floor(effectiveDuration))}
                      value={Math.floor(displayedTime)}
                      aria-label="Seek watch party timeline"
                      onChange={(e) => setScrubbing(Number(e.target.value))}
                      onMouseUp={(e) => {
                        const target = Number(e.currentTarget.value);
                        setScrubbing(null);
                        sendPlaybackAction("seek", target);
                      }}
                      onTouchEnd={(e) => {
                        const target = Number(e.currentTarget.value);
                        setScrubbing(null);
                        sendPlaybackAction("seek", target);
                      }}
                      className="h-2 w-full cursor-pointer accent-[#FF5C93]"
                    />
                  ) : (
                    <div
                      aria-label="Watch party progress"
                      className="h-2 w-full overflow-hidden rounded-full bg-white/15"
                    >
                      <div
                        className="h-full rounded-full bg-[#FF5C93] transition-[width] duration-300"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  )}
                  <div className="flex items-center justify-between font-mono text-[11px] text-white/55">
                    <span>{formatClock(displayedTime)}</span>
                    <span>
                      {playerReady
                        ? party.isPlaying
                          ? localIsPlaying
                            ? "Playing in sync"
                            : "Catching up to room..."
                          : "Paused together"
                        : "Syncing player..."}
                    </span>
                    <span>
                      {effectiveDuration > 0
                        ? formatClock(effectiveDuration)
                        : "--:--"}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* Live Floating Emoji Reactions Bar (ephemeral SSE, zero DB writes) */}
            <div className="glass-panel flex flex-wrap items-center justify-between gap-2.5 rounded-2xl px-4 py-2.5">
              <span className="text-xs font-semibold text-white/65">
                Live Reactions
              </span>
              <div className="flex items-center gap-1.5">
                {REACTION_EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    aria-label={`Send ${emoji} reaction`}
                    onClick={() => sendReaction(emoji)}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-white/[0.05] text-base transition-[transform,background-color,border-color] duration-150 ease-out hover:border-[#FF5C93]/45 hover:bg-[#FF5C93]/15 active:scale-90"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            </div>

            {/* Compact Mobile Quick-Access Party & Chat Bar below controls (keeps video visible when sheet opens) */}
            <button
              type="button"
              onClick={() => setMobileChatOpen(true)}
              className="glass-panel btn-tactile flex w-full items-center justify-between gap-3 rounded-2xl px-4 py-3 text-left xl:hidden"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#FF5C93]/18 text-[#FF5C93]">
                  <ChatCircleDots size={19} weight="fill" />
                </span>
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-white">
                    <span>Party Chat</span>
                    <span className="inline-flex items-center gap-1 text-[11px] font-normal text-white/60">
                      <UsersThree size={12} weight="fill" />
                      {participants.length} online
                    </span>
                  </p>
                  <p className="truncate text-[11px] text-white/60">
                    {pendingRequestCount > 0
                      ? `${pendingRequestCount} control request waiting for your approval`
                      : latestMessage
                        ? `${latestMessage.displayName}: ${latestMessage.body}`
                        : "Tap to message friends or manage admins while watching"}
                  </p>
                </div>
              </div>
              <span className="shrink-0 rounded-full bg-white px-3 py-1.5 text-[11px] font-bold text-[#07070b]">
                {mobileChatBadge > 0 ? `Open (${mobileChatBadge})` : "Open"}
              </span>
            </button>

            {/* Series Episode Switcher (Host & Admins only) */}
            {party.mediaType === "tv" && canControl && (
              <div className="glass-panel space-y-4 rounded-3xl p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-white">
                    Synced Episode Selector
                  </h2>
                  <div className="flex items-center gap-2 text-xs">
                    <label className="text-white/55">S</label>
                    <input
                      type="number"
                      min={1}
                      value={manualSeason}
                      onChange={(e) => setManualSeason(e.target.value)}
                      className="h-8 w-16 rounded-full border border-white/15 bg-black/40 px-2.5 text-center text-base text-white sm:w-14 sm:text-xs"
                    />
                    <label className="text-white/55">E</label>
                    <input
                      type="number"
                      min={1}
                      value={manualEpisode}
                      onChange={(e) => setManualEpisode(e.target.value)}
                      className="h-8 w-16 rounded-full border border-white/15 bg-black/40 px-2.5 text-center text-base text-white sm:w-14 sm:text-xs"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        changeMedia({
                          mediaType: "tv",
                          tmdbId: party.tmdbId,
                          title: party.title,
                          posterPath: party.posterPath,
                          backdropPath: party.backdropPath,
                          season: Math.max(1, Number(manualSeason) || 1),
                          episode: Math.max(1, Number(manualEpisode) || 1),
                        })
                      }
                      className="btn-tactile h-8 rounded-full bg-white px-4 text-xs font-bold text-[#07070b]"
                    >
                      Go
                    </button>
                  </div>
                </div>

                {tvDetails?.seasons && tvDetails.seasons.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {tvDetails.seasons.map((s) => (
                      <button
                        key={s.seasonNumber}
                        type="button"
                        onClick={() =>
                          changeMedia({
                            mediaType: "tv",
                            tmdbId: party.tmdbId,
                            title: party.title,
                            posterPath: party.posterPath,
                            backdropPath: party.backdropPath,
                            season: s.seasonNumber,
                            episode: 1,
                          })
                        }
                        className={`btn-tactile rounded-full px-3.5 py-1 text-xs font-semibold ${
                          party.season === s.seasonNumber
                            ? "bg-white text-[#07070b]"
                            : "bg-white/[0.07] text-white/75 hover:bg-white/14"
                        }`}
                      >
                        Season {s.seasonNumber}
                      </button>
                    ))}
                  </div>
                )}

                {episodes.length > 0 && (
                  <div className="no-scrollbar touch-rail flex gap-3 overflow-x-auto pb-2 sm:grid sm:max-h-72 sm:grid-cols-2 sm:gap-2.5 sm:overflow-y-auto sm:overflow-x-visible sm:pb-0 lg:grid-cols-3">
                    {episodes.map((ep) => {
                      const isCurrent =
                        ep.seasonNumber === party.season &&
                        ep.episodeNumber === party.episode;
                      const stillUrl = ep.stillPath
                        ? `https://image.tmdb.org/t/p/w500${ep.stillPath}`
                        : party.backdropPath
                          ? `https://image.tmdb.org/t/p/w500${party.backdropPath}`
                          : null;
                      return (
                        <button
                          key={ep.episodeNumber}
                          type="button"
                          onClick={() =>
                            changeMedia({
                              mediaType: "tv",
                              tmdbId: party.tmdbId,
                              title: party.title,
                              posterPath: party.posterPath,
                              backdropPath: party.backdropPath,
                              season: ep.seasonNumber,
                              episode: ep.episodeNumber,
                            })
                          }
                          className={`episode-card btn-tactile w-[72vw] max-w-[260px] shrink-0 snap-start overflow-hidden rounded-2xl border text-left text-xs sm:w-auto sm:max-w-none ${
                            isCurrent
                              ? "border-[#FF5C93]/70 bg-[#FF5C93]/14"
                              : "border-white/10 bg-black/30 hover:border-white/25"
                          }`}
                        >
                          <div className="relative aspect-video w-full overflow-hidden bg-black/45">
                            {stillUrl && (
                              <Image
                                src={stillUrl}
                                alt={ep.name}
                                fill
                                sizes="260px"
                                className={`episode-img object-cover ${
                                  !ep.stillPath ? "brightness-75 blur-[1px]" : ""
                                }`}
                              />
                            )}
                            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
                            <span className="absolute bottom-1.5 left-2 rounded-full bg-black/65 px-2 py-0.5 font-mono text-[10px] font-bold text-[#FF5C93]">
                              E{String(ep.episodeNumber).padStart(2, "0")}
                            </span>
                            {ep.runtime && (
                              <span className="absolute right-2 top-1.5 rounded-full bg-black/60 px-2 py-0.5 text-[10px] text-white/85">
                                {ep.runtime}m
                              </span>
                            )}
                          </div>
                          <p className="truncate px-3 py-2 font-medium text-white">
                            {ep.name}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          <PartyChatPanel
            participants={participants}
            messages={messages}
            currentClientId={sessionId || profile.clientId}
            partyStarted={party.started}
            isHost={isHost}
            variant="sidebar"
            onManagePermission={managePermission}
            onSendMessage={sendChatMessage}
          />
        </div>
      </div>

      {/* Compact Circular Floating Party Chat Icon on Bottom Right (above mobile dock) */}
      {mounted &&
        !mobileChatOpen &&
        !isTheater &&
        createPortal(
          <button
            type="button"
            onClick={() => setMobileChatOpen(true)}
            aria-label={
              mobileChatBadge > 0
                ? `Open party chat (${mobileChatBadge} unread)`
                : "Open party chat"
            }
            className="btn-tactile fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] right-4 z-40 inline-flex h-12 w-12 items-center justify-center rounded-full border border-[#FF5C93]/45 bg-[#150f22]/92 text-[#FF5C93] shadow-[0_8px_24px_rgba(0,0,0,0.55),0_0_18px_rgba(255,92,147,0.22)] backdrop-blur-xl hover:border-[#FF5C93]/70 hover:bg-[#1e1530] lg:bottom-6 lg:right-6 xl:hidden"
          >
            <ChatCircleDots size={22} weight="fill" />
            {mobileChatBadge > 0 && (
              <span className="absolute -right-0.5 -top-0.5 inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#FF5C93] px-1 text-[10px] font-extrabold text-[#16050c] ring-2 ring-[#0e0a17]">
                {mobileChatBadge > 99 ? "99+" : mobileChatBadge}
              </span>
            )}
          </button>,
          document.body
        )}

      {/* Half-Height Frosted Mobile Chat Sheet portaled above the mobile dock while keeping video visible */}
      {mounted &&
        mobileChatOpen &&
        createPortal(
          <div
            role="dialog"
            aria-modal="false"
            aria-label="Party chat"
            className="sheet-enter fixed inset-x-0 bottom-0 z-[70] xl:hidden"
          >
            <PartyChatPanel
              participants={participants}
              messages={messages}
              currentClientId={sessionId || profile.clientId}
              partyStarted={party.started}
              isHost={isHost}
              variant="sheet"
              onCloseSheet={() => setMobileChatOpen(false)}
              onManagePermission={managePermission}
              onSendMessage={sendChatMessage}
            />
          </div>,
          document.body
        )}
    </AppShell>
  );
}
