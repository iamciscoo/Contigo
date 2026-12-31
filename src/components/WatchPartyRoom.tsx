"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowsClockwise,
  Check,
  Copy,
  FastForward,
  MagnifyingGlass,
  Pause,
  Play,
  Rewind,
  SpeakerHigh,
  SpeakerSlash,
  WarningCircle,
} from "@phosphor-icons/react";
import { AppShell } from "./AppShell";
import { PartyChatPanel } from "./PartyChatPanel";
import { buildBeamCubeEmbedUrl } from "@/lib/beamcube";
import { computeExpectedTime, formatClock } from "@/lib/sync";
import { usePartySync } from "@/lib/use-party-sync";
import type {
  EpisodeItem,
  MediaDetails,
  MediaItem,
  MediaType,
  PartySnapshotResponse,
} from "@/lib/types";

interface WatchPartyRoomProps {
  code: string;
  initialSnapshot: PartySnapshotResponse | null;
}

export function WatchPartyRoom({
  code,
  initialSnapshot,
}: WatchPartyRoomProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const {
    party,
    participants,
    messages,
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
    mutedForAutoplay,
    playerError,
    sendPlaybackAction,
    changeMedia,
    sendChatMessage,
    forceResync,
    unmutePlayer,
  } = usePartySync(code, iframeRef, initialSnapshot);

  const [copied, setCopied] = useState(false);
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

  // Compute iframe src ONLY when media identity changes (never reload iframe on seek/play/pause!)
  const mediaKey = party
    ? `${party.mediaType}:${party.tmdbId}:${party.season}:${party.episode}`
    : "";

  const initialStartRef = useRef<{
    key: string;
    startSec: number;
    autoplay: boolean;
  }>({
    key: "",
    startSec: 0,
    autoplay: false,
  });
  if (party && initialStartRef.current.key !== mediaKey) {
    initialStartRef.current = {
      key: mediaKey,
      startSec: Math.floor(computeExpectedTime(party, Date.now())),
      autoplay: party.isPlaying,
    };
  }

  const embedUrl = useMemo(() => {
    if (!party) return "";
    return buildBeamCubeEmbedUrl({
      mediaType: party.mediaType,
      tmdbId: party.tmdbId,
      season: party.season,
      episode: party.episode,
      startSec: initialStartRef.current.startSec,
      autoplay: initialStartRef.current.autoplay,
      sub: profile.subtitleLang || "en",
      color: "2bf0e3",
      next: false,
      episodes: false,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mediaKey, profile.subtitleLang]);

  // Fetch TV seasons/episodes for synced episode switching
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
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored if clipboard blocked.
    }
  }

  async function searchSwitchTitles() {
    if (!switchQuery.trim()) return;
    const res = await fetch(
      `/api/tmdb/search?q=${encodeURIComponent(switchQuery.trim())}`
    );
    const data = await res.json();
    setSwitchResults(data.results ?? []);
  }

  if (loading) {
    return (
      <AppShell>
        <div className="h-[60vh] animate-pulse rounded-[22px] bg-[#101c26]" />
      </AppShell>
    );
  }

  if (error || !party) {
    return (
      <AppShell>
        <div className="mx-auto max-w-lg rounded-[22px] border border-white/10 bg-[#101c26] p-8 text-center">
          <WarningCircle
            size={36}
            weight="fill"
            className="mx-auto text-amber-400"
          />
          <h1 className="mt-3 text-xl font-bold text-white">
            {error ?? "Watch party not found"}
          </h1>
          <p className="mt-2 text-xs text-slate-400">
            Double-check the 6-character room code or start a fresh watch party.
          </p>
          <Link
            href="/party"
            className="mt-5 inline-flex h-10 items-center rounded-full bg-[#2bf0e3] px-5 text-xs font-bold text-[#071519]"
          >
            Back to Watch Party Hub
          </Link>
        </div>
      </AppShell>
    );
  }

  const displayedTime = scrubbing ?? localTime;
  const effectiveDuration = Math.max(duration, party.durationSec, displayedTime);
  const inSync = Math.abs(driftSec) <= 1.5;

  return (
    <AppShell>
      <div className="space-y-5">
        {/* Top Party Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.07] bg-[#0f1a24] px-4 py-3 sm:px-5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-[#132d36] px-2.5 py-0.5 font-mono text-xs font-bold tracking-wider text-[#2bf0e3]">
                ROOM {party.code}
              </span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                  inSync
                    ? "bg-emerald-500/15 text-emerald-300"
                    : "bg-amber-500/15 text-amber-300"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    inSync ? "bg-emerald-400" : "bg-amber-400"
                  }`}
                />
                {inSync
                  ? "In Sync"
                  : `Drift ${driftSec > 0 ? "+" : ""}${driftSec.toFixed(1)}s`}
              </span>
              <span className="rounded-full bg-white/[0.06] px-2.5 py-0.5 text-[11px] text-slate-300">
                {transport === "supabase"
                  ? "Supabase Realtime"
                  : transport === "sse"
                    ? "Local Postgres SSE"
                    : "Connecting..."}
              </span>
            </div>
            <h1 className="mt-1.5 truncate text-lg font-bold text-white sm:text-xl">
              {party.title}
              {party.mediaType === "tv" && (
                <span className="ml-2 font-mono text-sm font-semibold text-[#2bf0e3]">
                  S{String(party.season).padStart(2, "0")}E
                  {String(party.episode).padStart(2, "0")}
                </span>
              )}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSwitchOpen((v) => !v)}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/10 bg-[#152533] px-3.5 text-xs font-semibold text-slate-100 hover:border-white/20"
            >
              <MagnifyingGlass size={14} />
              <span>Change Title</span>
            </button>

            <button
              type="button"
              onClick={copyInviteLink}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#2bf0e3] px-4 text-xs font-bold text-[#071519] transition hover:bg-[#53f7ec]"
            >
              {copied ? <Check size={14} weight="bold" /> : <Copy size={14} />}
              <span>{copied ? "Invite Link Copied" : "Copy Invite Link"}</span>
            </button>
          </div>
        </div>

        {/* Inline Title Switcher */}
        {switchOpen && (
          <div className="space-y-4 rounded-2xl border border-[#2bf0e3]/30 bg-[#0f1d28] p-4">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={switchQuery}
                onChange={(e) => setSwitchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") searchSwitchTitles();
                }}
                placeholder="Search TMDB movie or series to switch everyone's screen..."
                className="h-10 min-w-[220px] flex-1 rounded-xl border border-white/10 bg-[#0a141c] px-3.5 text-xs text-white focus:border-[#2bf0e3] focus:outline-none"
              />
              <button
                type="button"
                onClick={searchSwitchTitles}
                className="h-10 rounded-full bg-[#2bf0e3] px-4 text-xs font-bold text-[#071519]"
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
                    className="flex items-center justify-between rounded-xl border border-white/10 bg-[#12222f] px-3 py-2 text-left text-xs hover:border-[#2bf0e3]/50"
                  >
                    <div className="min-w-0 pr-2">
                      <p className="truncate font-semibold text-white">
                        {item.title}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {item.mediaType === "tv" ? "Series" : "Movie"} ·{" "}
                        {item.releaseYear}
                      </p>
                    </div>
                    <span className="shrink-0 font-semibold text-[#2bf0e3]">
                      Load
                    </span>
                  </button>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 border-t border-white/[0.06] pt-3 text-xs">
              <span className="text-slate-400">Or switch by TMDB ID:</span>
              <select
                value={manualType}
                onChange={(e) =>
                  setManualType(e.target.value === "tv" ? "tv" : "movie")
                }
                className="h-9 rounded-lg border border-white/10 bg-[#0a141c] px-2 text-white"
              >
                <option value="movie">Movie</option>
                <option value="tv">Series</option>
              </select>
              <input
                type="number"
                min={1}
                placeholder="TMDB ID"
                value={manualTmdbId}
                onChange={(e) => setManualTmdbId(e.target.value)}
                className="h-9 w-28 rounded-lg border border-white/10 bg-[#0a141c] px-2.5 text-white"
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
                className="h-9 rounded-full bg-white/10 px-3.5 font-semibold text-white hover:bg-white/20"
              >
                Switch All Viewers
              </button>
            </div>
          </div>
        )}

        {/* Main 2-column stage: Player + Controls | Chat & Participants */}
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[1fr_340px]">
          <div className="space-y-4">
            {/* BeamCube Embedded Player */}
            <div className="relative overflow-hidden rounded-[22px] border border-white/[0.08] bg-black shadow-2xl">
              <iframe
                key={mediaKey}
                ref={iframeRef}
                src={embedUrl}
                title={party.title}
                className="aspect-video w-full border-0"
                allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
                allowFullScreen
              />

              {mutedForAutoplay && (
                <button
                  type="button"
                  onClick={unmutePlayer}
                  className="absolute right-4 top-4 z-20 inline-flex items-center gap-2 rounded-full bg-[#2bf0e3] px-4 py-2 text-xs font-bold text-[#071519] shadow-xl hover:bg-[#53f7ec]"
                >
                  <SpeakerSlash size={15} weight="fill" />
                  <span>Muted to stay in sync — Click to unmute</span>
                </button>
              )}

              {playerError && (
                <div className="border-t border-rose-500/30 bg-rose-950/70 px-4 py-2.5 text-xs text-rose-100">
                  {playerError}
                </div>
              )}
            </div>

            {/* Synchronized Transport Controls */}
            <div className="space-y-3 rounded-[20px] border border-white/[0.07] bg-[#0f1a24] p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      sendPlaybackAction(
                        party.isPlaying ? "pause" : "play",
                        localTime
                      )
                    }
                    className="inline-flex h-11 items-center gap-2 rounded-full bg-[#2bf0e3] px-5 text-xs font-bold text-[#071519] transition hover:bg-[#53f7ec] active:scale-[0.98]"
                  >
                    {party.isPlaying ? (
                      <>
                        <Pause size={16} weight="fill" />
                        <span>Pause for Everyone</span>
                      </>
                    ) : (
                      <>
                        <Play size={16} weight="fill" />
                        <span>Play for Everyone</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      sendPlaybackAction("seek", Math.max(0, localTime - 10))
                    }
                    aria-label="Rewind 10 seconds for everyone"
                    className="inline-flex h-10 items-center gap-1 rounded-full bg-[#162735] px-3 text-xs font-semibold text-slate-200 hover:bg-[#1e3446]"
                  >
                    <Rewind size={14} weight="fill" />
                    <span>-10s</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => sendPlaybackAction("seek", localTime + 10)}
                    aria-label="Forward 10 seconds for everyone"
                    className="inline-flex h-10 items-center gap-1 rounded-full bg-[#162735] px-3 text-xs font-semibold text-slate-200 hover:bg-[#1e3446]"
                  >
                    <span>+10s</span>
                    <FastForward size={14} weight="fill" />
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={unmutePlayer}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#152533] px-3 text-xs text-slate-200 hover:bg-[#1c3042]"
                  >
                    <SpeakerHigh size={14} />
                    <span>Unmute</span>
                  </button>
                  <button
                    type="button"
                    onClick={forceResync}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#2bf0e3]/35 bg-[#122b35] px-3.5 text-xs font-semibold text-[#2bf0e3] hover:bg-[#173642]"
                  >
                    <ArrowsClockwise size={14} />
                    <span>Force Sync</span>
                  </button>
                </div>
              </div>

              {/* Shared Scrub Timeline */}
              <div className="space-y-1.5">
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
                  className="h-2 w-full cursor-pointer accent-[#2bf0e3]"
                />
                <div className="flex items-center justify-between font-mono text-[11px] text-slate-400">
                  <span>{formatClock(displayedTime)}</span>
                  <span>
                    {playerReady
                      ? localIsPlaying
                        ? "Playing in sync"
                        : "Paused in sync"
                      : "Click Play above or inside video to start"}
                  </span>
                  <span>
                    {effectiveDuration > 0 ? formatClock(effectiveDuration) : "--:--"}
                  </span>
                </div>
              </div>
            </div>

            {/* Series Episode Switcher (syncs every participant) */}
            {party.mediaType === "tv" && (
              <div className="space-y-3 rounded-[20px] border border-white/[0.07] bg-[#0f1a24] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-white">
                    Synced Episode Selector
                  </h2>
                  <div className="flex items-center gap-2 text-xs">
                    <label className="text-slate-400">S</label>
                    <input
                      type="number"
                      min={1}
                      value={manualSeason}
                      onChange={(e) => setManualSeason(e.target.value)}
                      className="h-8 w-14 rounded-lg border border-white/10 bg-[#0a141c] px-2 text-white"
                    />
                    <label className="text-slate-400">E</label>
                    <input
                      type="number"
                      min={1}
                      value={manualEpisode}
                      onChange={(e) => setManualEpisode(e.target.value)}
                      className="h-8 w-14 rounded-lg border border-white/10 bg-[#0a141c] px-2 text-white"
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
                      className="h-8 rounded-full bg-[#2bf0e3] px-3.5 text-xs font-bold text-[#071519]"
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
                        className={`rounded-full px-3 py-1 text-xs font-semibold ${
                          party.season === s.seasonNumber
                            ? "bg-[#2bf0e3] text-[#071519]"
                            : "bg-[#152432] text-slate-300 hover:bg-[#1b2f41]"
                        }`}
                      >
                        Season {s.seasonNumber}
                      </button>
                    ))}
                  </div>
                )}

                {episodes.length > 0 && (
                  <div className="grid max-h-56 grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
                    {episodes.map((ep) => {
                      const isCurrent =
                        ep.seasonNumber === party.season &&
                        ep.episodeNumber === party.episode;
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
                          className={`rounded-xl border p-2.5 text-left text-xs transition ${
                            isCurrent
                              ? "border-[#2bf0e3] bg-[#13303a]"
                              : "border-white/[0.06] bg-[#12202c] hover:border-white/20"
                          }`}
                        >
                          <p className="font-mono text-[11px] font-semibold text-[#2bf0e3]">
                            E{String(ep.episodeNumber).padStart(2, "0")}
                          </p>
                          <p className="mt-0.5 truncate font-medium text-white">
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
            onSendMessage={sendChatMessage}
          />
        </div>
      </div>
    </AppShell>
  );
}
