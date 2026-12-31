"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { Channel, type RealtimeSubscription } from "appwrite";
import { getAppwriteBrowserRealtime } from "./appwrite-client";
import {
  APPWRITE_COLLECTIONS,
  mapAppwriteMessageDoc,
  mapAppwriteParticipantDoc,
  mapAppwritePartyDoc,
} from "./appwrite-config";
import { parseBeamCubeMessage, sendBeamCubeCommand } from "./beamcube";
import {
  loadLocalProfile,
  loadTabSessionId,
  type LocalProfile,
} from "./client-id";
import { getSupabaseBrowserClient } from "./supabase";
import {
  computeExpectedTime,
  computeServerOffsetMs,
  computeSyncCommands,
  DEFAULT_DRIFT_THRESHOLD_SEC,
  evaluateReadyGate,
  isEchoEvent,
  shouldAcceptRevision,
  type AppliedRemoteAction,
  type ReadyGateStatus,
} from "./sync";
import type {
  MediaType,
  PartyMessage,
  PartyParticipant,
  PartyRealtimeEvent,
  PartySnapshotResponse,
  PartyState,
} from "./types";

export interface UsePartySyncResult {
  party: PartyState | null;
  participants: PartyParticipant[];
  messages: PartyMessage[];
  profile: LocalProfile;
  sessionId: string;
  loading: boolean;
  error: string | null;
  transport: "appwrite" | "supabase" | "sse" | "connecting";
  playerReady: boolean;
  localTime: number;
  duration: number;
  localIsPlaying: boolean;
  driftSec: number;
  mutedForAutoplay: boolean;
  playerError: string | null;
  readyGate: ReadyGateStatus;
  amIReady: boolean;
  sendPlaybackAction: (
    action: "play" | "unready" | "pause" | "seek",
    positionSec: number,
    isPlayingOverride?: boolean
  ) => Promise<void>;
  changeMedia: (next: {
    mediaType: MediaType;
    tmdbId: number;
    title: string;
    posterPath?: string | null;
    backdropPath?: string | null;
    season?: number;
    episode?: number;
  }) => Promise<void>;
  sendChatMessage: (body: string) => Promise<void>;
  forceResync: () => void;
  unmutePlayer: () => void;
}

export function usePartySync(
  code: string,
  iframeRef: React.RefObject<HTMLIFrameElement | null>,
  initialSnapshot: PartySnapshotResponse | null
): UsePartySyncResult {
  const [profile, setProfile] = useState<LocalProfile>({
    clientId: "",
    displayName: "Viewer",
    subtitleLang: "en",
  });
  const [sessionId, setSessionId] = useState("");
  const [party, setParty] = useState<PartyState | null>(
    initialSnapshot?.party ?? null
  );
  const [participants, setParticipants] = useState<PartyParticipant[]>(
    initialSnapshot?.participants ?? []
  );
  const [messages, setMessages] = useState<PartyMessage[]>(
    initialSnapshot?.messages ?? []
  );
  const [loading, setLoading] = useState(!initialSnapshot);
  const [error, setError] = useState<string | null>(null);
  const [transport, setTransport] = useState<
    "appwrite" | "supabase" | "sse" | "connecting"
  >("connecting");

  const [playerReady, setPlayerReady] = useState(false);
  const [localTime, setLocalTime] = useState(
    initialSnapshot?.party.positionSec ?? 0
  );
  const [duration, setDuration] = useState(
    initialSnapshot?.party.durationSec ?? 0
  );
  const [localIsPlaying, setLocalIsPlaying] = useState(false);
  const [driftSec, setDriftSec] = useState(0);
  const [mutedForAutoplay, setMutedForAutoplay] = useState(false);
  const [playerError, setPlayerError] = useState<string | null>(null);

  const partyRef = useRef<PartyState | null>(party);
  const localRef = useRef({
    isPlaying: false,
    currentTime: 0,
    ready: false,
    duration: 0,
  });
  const serverOffsetRef = useRef(0);
  const lastRevisionRef = useRef(initialSnapshot?.party.revision ?? 0);
  const appliedRemoteRef = useRef<AppliedRemoteAction | null>(null);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const profileRef = useRef<LocalProfile>(profile);
  const sessionIdRef = useRef<string>("");
  const autoplayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastProgressSavedRef = useRef(0);

  useEffect(() => {
    partyRef.current = party;
  }, [party]);

  useEffect(() => {
    const loaded = loadLocalProfile();
    const tabId = loadTabSessionId();
    setProfile(loaded);
    setSessionId(tabId);
    profileRef.current = loaded;
    sessionIdRef.current = tabId;
  }, []);

  const getServerNowMs = useCallback(
    () => Date.now() + serverOffsetRef.current,
    []
  );

  const applyRemoteStateToPlayer = useCallback(
    (incoming: PartyState, forceSeek = true) => {
      const nowServer = getServerNowMs();
      const { expectedTime, commands } = computeSyncCommands(
        localRef.current,
        incoming,
        nowServer,
        { forceSeek }
      );

      if (commands.length === 0) return;

      appliedRemoteRef.current = {
        isPlaying: incoming.started && incoming.isPlaying,
        targetTime: expectedTime,
        appliedAtMs: Date.now(),
        revision: incoming.revision,
      };

      for (const cmd of commands) {
        sendBeamCubeCommand(iframeRef.current, cmd);
      }

      if (autoplayTimerRef.current) {
        clearTimeout(autoplayTimerRef.current);
        autoplayTimerRef.current = null;
      }

      if (incoming.started && incoming.isPlaying) {
        autoplayTimerRef.current = setTimeout(() => {
          if (
            partyRef.current?.started &&
            partyRef.current?.isPlaying &&
            !localRef.current.isPlaying
          ) {
            sendBeamCubeCommand(iframeRef.current, { command: "mute" });
            sendBeamCubeCommand(iframeRef.current, { command: "play" });
            setMutedForAutoplay(true);
          }
        }, 1600);
      } else {
        setMutedForAutoplay(false);
      }
    },
    [getServerNowMs, iframeRef]
  );

  const handleIncomingEvent = useCallback(
    (ev: PartyRealtimeEvent) => {
      if (ev.type === "message") {
        setMessages((prev) =>
          prev.some((m) => m.id === ev.message.id)
            ? prev
            : [...prev, ev.message]
        );
        return;
      }
      if (ev.type === "presence") {
        setParticipants(ev.participants);
        return;
      }
      if (ev.type === "state") {
        if (ev.participants) {
          setParticipants(ev.participants);
        }
        if (!shouldAcceptRevision(lastRevisionRef.current, ev.party.revision)) {
          return;
        }
        const prevParty = partyRef.current;
        const mediaChanged =
          !prevParty ||
          prevParty.mediaType !== ev.party.mediaType ||
          prevParty.tmdbId !== ev.party.tmdbId ||
          prevParty.season !== ev.party.season ||
          prevParty.episode !== ev.party.episode;

        lastRevisionRef.current = ev.party.revision;
        serverOffsetRef.current = Math.round(ev.serverNowMs - Date.now());
        setParty(ev.party);
        partyRef.current = ev.party;

        if (mediaChanged) {
          localRef.current = {
            isPlaying: false,
            currentTime: 0,
            ready: false,
            duration: 0,
          };
          setPlayerReady(false);
          setLocalIsPlaying(false);
          setLocalTime(0);
          setDuration(0);
          setDriftSec(0);
          setPlayerError(null);
          return;
        }

        if (
          ev.actorClientId &&
          ev.actorClientId === sessionIdRef.current &&
          prevParty?.started === ev.party.started
        ) {
          return;
        }

        applyRemoteStateToPlayer(ev.party, true);
      }
    },
    [applyRemoteStateToPlayer]
  );

  const fetchSnapshot = useCallback(async () => {
    const t0 = Date.now();
    try {
      const res = await fetch(`/api/parties/${encodeURIComponent(code)}`, {
        cache: "no-store",
      });
      const t1 = Date.now();
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? "Watch party not found.");
        setLoading(false);
        return;
      }
      const data = (await res.json()) as PartySnapshotResponse;
      serverOffsetRef.current = computeServerOffsetMs(t0, t1, data.serverNowMs);
      lastRevisionRef.current = data.party.revision;
      setParty(data.party);
      partyRef.current = data.party;
      setParticipants(data.participants);
      setMessages(data.messages);
      setError(null);
      setLoading(false);
      if (localRef.current.ready) {
        applyRemoteStateToPlayer(data.party, true);
      }
    } catch {
      setError("Could not connect to watch party server.");
      setLoading(false);
    }
  }, [applyRemoteStateToPlayer, code]);

  useEffect(() => {
    fetchSnapshot();
  }, [fetchSnapshot]);

  // Presence heartbeat
  useEffect(() => {
    if (!sessionId) return;
    let active = true;

    const sendHeartbeat = (announce: boolean) => {
      fetch(`/api/parties/${encodeURIComponent(code)}/presence`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientId: sessionId,
          displayName: profile.displayName,
          announce,
        }),
      })
        .then(async (r) => {
          if (r.status === 404) {
            if (active) setError("This watch party no longer exists. Start a new room to watch together.");
            return null;
          }
          return r.ok ? r.json() : null;
        })
        .then((d) => {
          if (active && d?.participants) setParticipants(d.participants);
        })
        .catch(() => {});
    };

    sendHeartbeat(true);
    const interval = setInterval(() => sendHeartbeat(false), 20_000);

    const leave = () => {
      fetch(
        `/api/parties/${encodeURIComponent(code)}/presence?clientId=${encodeURIComponent(sessionId)}`,
        { method: "DELETE", keepalive: true }
      ).catch(() => {});
    };
    window.addEventListener("pagehide", leave);

    return () => {
      active = false;
      clearInterval(interval);
      window.removeEventListener("pagehide", leave);
      leave();
    };
  }, [code, sessionId, profile.displayName]);

  // Realtime transport priority: Appwrite Realtime -> Supabase Realtime -> local Postgres SSE
  useEffect(() => {
    if (!sessionId) return;

    const appwrite = getAppwriteBrowserRealtime();
    if (appwrite) {
      let cancelled = false;
      let subscription: RealtimeSubscription | null = null;
      const partyChannel = Channel.tablesdb(appwrite.databaseId)
        .table(APPWRITE_COLLECTIONS.parties)
        .row(code)
        .toString();
      const participantsChannel = Channel.tablesdb(appwrite.databaseId)
        .table(APPWRITE_COLLECTIONS.participants)
        .row()
        .toString();
      const messagesChannel = Channel.tablesdb(appwrite.databaseId)
        .table(APPWRITE_COLLECTIONS.messages)
        .row()
        .toString();

      appwrite.realtime
        .subscribe<Record<string, unknown>>(
          [partyChannel, participantsChannel, messagesChannel],
          (ev) => {
            if (cancelled || !ev.payload) return;
            const payload = ev.payload;

            if (ev.channels.includes(partyChannel)) {
              const mapped = mapAppwritePartyDoc(payload);
              const actor = payload.actor_client_id
                ? String(payload.actor_client_id)
                : undefined;
              handleIncomingEvent({
                type: "state",
                party: mapped,
                serverNowMs: getServerNowMs(),
                actorClientId: actor,
              });
              return;
            }

            if (
              ev.channels.includes(participantsChannel) &&
              String(payload.party_code ?? "") === code
            ) {
              const deleted = ev.events.some((name) =>
                name.endsWith(".delete")
              );
              const cid = String(payload.client_id ?? "");
              setParticipants((prev) => {
                const cutoff = Date.now() - 45_000;
                const filtered = prev.filter(
                  (p) =>
                    p.clientId !== cid && Date.parse(p.lastSeenAt) > cutoff
                );
                if (!deleted && cid) {
                  filtered.push(mapAppwriteParticipantDoc(payload));
                }
                return filtered.sort((a, b) => {
                  if (a.isHost !== b.isHost) return a.isHost ? -1 : 1;
                  return Date.parse(b.lastSeenAt) - Date.parse(a.lastSeenAt);
                });
              });
              return;
            }

            if (
              ev.channels.includes(messagesChannel) &&
              String(payload.party_code ?? "") === code &&
              ev.events.some((name) => name.endsWith(".create"))
            ) {
              handleIncomingEvent({
                type: "message",
                message: mapAppwriteMessageDoc(payload),
              });
            }
          }
        )
        .then((sub) => {
          if (cancelled) {
            sub.unsubscribe().catch(() => {});
            return;
          }
          subscription = sub;
          setTransport("appwrite");
        })
        .catch(() => {});

      return () => {
        cancelled = true;
        subscription?.unsubscribe().catch(() => {});
      };
    }

    const supabase = getSupabaseBrowserClient();
    if (supabase) {
      const channel = supabase.channel(`contigo-party:${code}`, {
        config: {
          broadcast: { self: false },
          presence: { key: sessionId },
        },
      });
      channelRef.current = channel;

      channel
        .on("broadcast", { event: "party" }, ({ payload }) => {
          if (payload) handleIncomingEvent(payload as PartyRealtimeEvent);
        })
        .subscribe((status) => {
          if (status === "SUBSCRIBED") {
            setTransport("supabase");
          }
        });

      return () => {
        channelRef.current = null;
        supabase.removeChannel(channel);
      };
    }

    const es = new EventSource(
      `/api/parties/${encodeURIComponent(code)}/events`
    );
    let sawFirstConnect = false;

    es.addEventListener("connected", () => {
      setTransport("sse");
      if (sawFirstConnect) {
        fetchSnapshot();
      }
      sawFirstConnect = true;
    });

    es.onmessage = (msg) => {
      try {
        const parsed = JSON.parse(msg.data) as PartyRealtimeEvent;
        handleIncomingEvent(parsed);
      } catch {
        // Ignore malformed events.
      }
    };

    return () => {
      es.close();
    };
  }, [code, fetchSnapshot, getServerNowMs, handleIncomingEvent, sessionId]);

  const broadcastToSupabase = useCallback((event: PartyRealtimeEvent) => {
    if (channelRef.current) {
      channelRef.current.send({
        type: "broadcast",
        event: "party",
        payload: event,
      });
    }
  }, []);

  const sendPlaybackAction = useCallback(
    async (
      action: "play" | "unready" | "pause" | "seek",
      positionSec: number,
      isPlayingOverride?: boolean
    ) => {
      const currentProfile = profileRef.current;
      const currentParty = partyRef.current;
      const clampedPos = Math.max(0, Number(positionSec.toFixed(2)));
      const started = Boolean(currentParty?.started);

      if (started) {
        const nextIsPlaying =
          action === "play"
            ? true
            : action === "pause"
              ? false
              : (isPlayingOverride ?? localRef.current.isPlaying);

        appliedRemoteRef.current = {
          isPlaying: nextIsPlaying,
          targetTime: clampedPos,
          appliedAtMs: Date.now(),
          revision: lastRevisionRef.current + 1,
        };
        if (action === "seek") {
          sendBeamCubeCommand(iframeRef.current, {
            command: "seek",
            time: clampedPos,
          });
        } else if (action === "play") {
          sendBeamCubeCommand(iframeRef.current, {
            command: "seek",
            time: clampedPos,
          });
          sendBeamCubeCommand(iframeRef.current, { command: "play" });
        } else if (action === "pause") {
          sendBeamCubeCommand(iframeRef.current, { command: "pause" });
        }
      }

      try {
        const res = await fetch(
          `/api/parties/${encodeURIComponent(code)}/state`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action,
              positionSec: clampedPos,
              durationSec: localRef.current.duration,
              isPlaying:
                action === "play"
                  ? true
                  : action === "pause"
                    ? false
                    : (isPlayingOverride ?? localRef.current.isPlaying),
              clientId: sessionIdRef.current || currentProfile.clientId,
              profileClientId: currentProfile.clientId,
              displayName: currentProfile.displayName,
            }),
          }
        );
        if (!res.ok) return;
        const data = await res.json();
        if (data.participants) {
          setParticipants(data.participants);
          broadcastToSupabase({
            type: "presence",
            participants: data.participants,
          });
        }
        if (data.party) {
          const justStarted = !started && Boolean(data.party.started);
          lastRevisionRef.current = Math.max(
            lastRevisionRef.current,
            data.party.revision
          );
          serverOffsetRef.current = Math.round(data.serverNowMs - Date.now());
          setParty(data.party);
          partyRef.current = data.party;

          if (justStarted) {
            applyRemoteStateToPlayer(data.party, true);
          }

          broadcastToSupabase({
            type: "state",
            party: data.party,
            participants: data.participants,
            serverNowMs: data.serverNowMs,
            actorClientId: justStarted
              ? undefined
              : sessionIdRef.current || currentProfile.clientId,
          });
        }
        if (data.systemMessage) {
          setMessages((prev) =>
            prev.some((m) => m.id === data.systemMessage.id)
              ? prev
              : [...prev, data.systemMessage]
          );
          broadcastToSupabase({
            type: "message",
            message: data.systemMessage,
          });
        }
      } catch {
        // Keep UI responsive on transient network hiccup.
      }
    },
    [applyRemoteStateToPlayer, broadcastToSupabase, code, iframeRef]
  );

  const changeMedia = useCallback(
    async (next: {
      mediaType: MediaType;
      tmdbId: number;
      title: string;
      posterPath?: string | null;
      backdropPath?: string | null;
      season?: number;
      episode?: number;
    }) => {
      const currentProfile = profileRef.current;
      const res = await fetch(
        `/api/parties/${encodeURIComponent(code)}/state`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "media",
            ...next,
            clientId: sessionIdRef.current || currentProfile.clientId,
            profileClientId: currentProfile.clientId,
            displayName: currentProfile.displayName,
          }),
        }
      );
      if (!res.ok) return;
      const data = await res.json();
      if (data.participants) {
        setParticipants(data.participants);
      }
      if (data.party) {
        lastRevisionRef.current = data.party.revision;
        serverOffsetRef.current = Math.round(data.serverNowMs - Date.now());
        localRef.current = {
          isPlaying: false,
          currentTime: 0,
          ready: false,
          duration: 0,
        };
        setPlayerReady(false);
        setLocalIsPlaying(false);
        setLocalTime(0);
        setDuration(0);
        setDriftSec(0);
        setPlayerError(null);
        setParty(data.party);
        partyRef.current = data.party;
        broadcastToSupabase({
          type: "state",
          party: data.party,
          participants: data.participants,
          serverNowMs: data.serverNowMs,
          actorClientId: sessionIdRef.current || currentProfile.clientId,
        });
      }
      if (data.systemMessage) {
        setMessages((prev) =>
          prev.some((m) => m.id === data.systemMessage.id)
            ? prev
            : [...prev, data.systemMessage]
        );
        broadcastToSupabase({
          type: "message",
          message: data.systemMessage,
        });
      }
    },
    [broadcastToSupabase, code]
  );

  const sendChatMessage = useCallback(
    async (body: string) => {
      const trimmed = body.trim();
      if (!trimmed) return;
      const currentProfile = profileRef.current;
      const res = await fetch(
        `/api/parties/${encodeURIComponent(code)}/messages`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            clientId: sessionIdRef.current || currentProfile.clientId,
            displayName: currentProfile.displayName,
            body: trimmed,
          }),
        }
      );
      if (!res.ok) return;
      const data = await res.json();
      if (data.message) {
        setMessages((prev) =>
          prev.some((m) => m.id === data.message.id)
            ? prev
            : [...prev, data.message]
        );
        broadcastToSupabase({ type: "message", message: data.message });
      }
    },
    [broadcastToSupabase, code]
  );

  const forceResync = useCallback(() => {
    const current = partyRef.current;
    if (!current) return;
    applyRemoteStateToPlayer(current, true);
  }, [applyRemoteStateToPlayer]);

  const unmutePlayer = useCallback(() => {
    sendBeamCubeCommand(iframeRef.current, { command: "unmute" });
    sendBeamCubeCommand(iframeRef.current, { command: "volume", volume: 1 });
    setMutedForAutoplay(false);
  }, [iframeRef]);

  // Listen to BeamCube iframe postMessage events
  useEffect(() => {
    function onMessage(e: MessageEvent) {
      const parsed = parseBeamCubeMessage(e.origin, e.data);
      if (!parsed) return;

      if (typeof parsed.duration === "number" && parsed.duration > 0) {
        localRef.current.duration = parsed.duration;
        setDuration(parsed.duration);
      }
      if (typeof parsed.time === "number") {
        localRef.current.currentTime = parsed.time;
        setLocalTime(parsed.time);
      }

      if (parsed.event === "ready") {
        localRef.current.ready = true;
        setPlayerReady(true);
        setPlayerError(null);
        if (partyRef.current) {
          applyRemoteStateToPlayer(partyRef.current, true);
        }
        return;
      }

      if (parsed.event === "error") {
        setPlayerError(parsed.message ?? "BeamCube could not start playback.");
        return;
      }

      if (parsed.event === "play") {
        const currentParty = partyRef.current;
        if (currentParty && !currentParty.started) {
          // Hold playback until all participants have pressed Play.
          appliedRemoteRef.current = {
            isPlaying: false,
            targetTime: currentParty.positionSec,
            appliedAtMs: Date.now(),
            revision: currentParty.revision,
          };
          sendBeamCubeCommand(iframeRef.current, { command: "pause" });
          sendBeamCubeCommand(iframeRef.current, {
            command: "seek",
            time: currentParty.positionSec,
          });
          localRef.current.isPlaying = false;
          setLocalIsPlaying(false);
          sendPlaybackAction("play", currentParty.positionSec, false);
          return;
        }

        localRef.current.isPlaying = true;
        setLocalIsPlaying(true);
        if (autoplayTimerRef.current) {
          clearTimeout(autoplayTimerRef.current);
          autoplayTimerRef.current = null;
        }
        if (
          !isEchoEvent("play", parsed.time, appliedRemoteRef.current, Date.now())
        ) {
          sendPlaybackAction(
            "play",
            parsed.time ?? localRef.current.currentTime,
            true
          );
        }
        return;
      }

      if (parsed.event === "pause") {
        localRef.current.isPlaying = false;
        setLocalIsPlaying(false);
        if (!partyRef.current?.started) return;
        if (
          !isEchoEvent(
            "pause",
            parsed.time,
            appliedRemoteRef.current,
            Date.now()
          )
        ) {
          sendPlaybackAction(
            "pause",
            parsed.time ?? localRef.current.currentTime,
            false
          );
        }
        return;
      }

      if (parsed.event === "seeked") {
        if (!partyRef.current?.started) return;
        if (
          !isEchoEvent(
            "seeked",
            parsed.time,
            appliedRemoteRef.current,
            Date.now()
          )
        ) {
          sendPlaybackAction(
            "seek",
            parsed.time ?? localRef.current.currentTime,
            localRef.current.isPlaying
          );
        }
        return;
      }

      if (parsed.event === "time") {
        const currentParty = partyRef.current;
        if (!currentParty || !currentParty.started) {
          setDriftSec(0);
          return;
        }

        const nowServer = getServerNowMs();
        const expected = computeExpectedTime(currentParty, nowServer);
        const drift = (parsed.time ?? 0) - expected;
        setDriftSec(Number(drift.toFixed(2)));

        const inSuppression =
          appliedRemoteRef.current !== null &&
          Date.now() - appliedRemoteRef.current.appliedAtMs < 2000;

        if (
          !inSuppression &&
          currentParty.isPlaying &&
          localRef.current.isPlaying &&
          Math.abs(drift) > DEFAULT_DRIFT_THRESHOLD_SEC
        ) {
          appliedRemoteRef.current = {
            isPlaying: true,
            targetTime: expected,
            appliedAtMs: Date.now(),
            revision: currentParty.revision,
          };
          sendBeamCubeCommand(iframeRef.current, {
            command: "seek",
            time: Number(expected.toFixed(2)),
          });
        }

        if (
          Date.now() - lastProgressSavedRef.current > 15_000 &&
          profileRef.current.clientId
        ) {
          lastProgressSavedRef.current = Date.now();
          fetch("/api/progress", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              clientId: profileRef.current.clientId,
              mediaType: currentParty.mediaType,
              tmdbId: currentParty.tmdbId,
              title: currentParty.title,
              backdropPath: currentParty.backdropPath,
              posterPath: currentParty.posterPath,
              season: currentParty.season,
              episode: currentParty.episode,
              positionSec: parsed.time ?? 0,
              durationSec: localRef.current.duration,
            }),
          }).catch(() => {});
        }
      }
    }

    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [applyRemoteStateToPlayer, getServerNowMs, iframeRef, sendPlaybackAction]);

  const readyGate = useMemo(
    () => evaluateReadyGate(participants),
    [participants]
  );

  const amIReady = useMemo(
    () =>
      participants.some(
        (p) => p.clientId === sessionId && Boolean(p.readyToPlay)
      ),
    [participants, sessionId]
  );

  return {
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
    readyGate,
    amIReady,
    sendPlaybackAction,
    changeMedia,
    sendChatMessage,
    forceResync,
    unmutePlayer,
  };
}
