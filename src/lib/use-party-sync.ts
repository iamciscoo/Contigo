"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  getHostedRoomClientId,
  loadLocalProfile,
  loadTabSessionId,
  PROFILE_UPDATED_EVENT,
  saveHostedRoomClientId,
  type LocalProfile,
} from "./client-id";
import { saveLocalProgressItem } from "./local-library";

interface BroadcastChannelLike {
  send: (payload: {
    type: "broadcast";
    event: string;
    payload: PartyRealtimeEvent;
  }) => unknown;
}
import {
  canControlRoom,
  computeExpectedTime,
  computeServerOffsetMs,
  computeSyncCommands,
  DRIFT_SEEK_COOLDOWN_MS,
  evaluateReadyGate,
  isEchoEvent,
  isRoomHost,
  JOIN_SETTLE_MS,
  PASSIVE_DRIFT_THRESHOLD_SEC,
  pickLowestRttOffset,
  shouldAcceptRevision,
  type AppliedRemoteAction,
  type ReadyGateStatus,
} from "./sync";
import type {
  MediaType,
  PartyMessage,
  PartyParticipant,
  PartyPermissionAction,
  PartyReaction,
  PartyRealtimeEvent,
  PartySnapshotResponse,
  PartyState,
  PartyStateAction,
} from "./types";

export interface UsePartySyncResult {
  party: PartyState | null;
  participants: PartyParticipant[];
  messages: PartyMessage[];
  reactions: PartyReaction[];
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
  syncing: boolean;
  syncReason: string | null;
  mutedForAutoplay: boolean;
  playerError: string | null;
  permissionNotice: string | null;
  readyGate: ReadyGateStatus;
  amIReady: boolean;
  isHost: boolean;
  isAdmin: boolean;
  canControl: boolean;
  controlRequested: boolean;
  hostMissing: boolean;
  claimHostWaitSec: number;
  sendPlaybackAction: (
    action: Exclude<PartyStateAction, "media">,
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
  managePermission: (
    action: PartyPermissionAction,
    targetClientId?: string
  ) => Promise<void>;
  sendChatMessage: (body: string) => Promise<void>;
  sendReaction: (emoji: string) => void;
  forceResync: () => void;
  unmutePlayer: () => void;
  clearPlayerError: () => void;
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
  const [reactions, setReactions] = useState<PartyReaction[]>([]);
  const [loading, setLoading] = useState(!initialSnapshot);
  const [error, setError] = useState<string | null>(null);
  const [transport, setTransport] = useState<
    "appwrite" | "supabase" | "sse" | "connecting"
  >("connecting");

  const [playerReady, setPlayerReady] = useState(false);
  const [localTime, setLocalTime] = useState(
    initialSnapshot
      ? computeExpectedTime(initialSnapshot.party, initialSnapshot.serverNowMs)
      : 0
  );
  const [duration, setDuration] = useState(
    initialSnapshot?.party.durationSec ?? 0
  );
  const [localIsPlaying, setLocalIsPlaying] = useState(false);
  const [driftSec, setDriftSec] = useState(0);
  const [syncing, setSyncing] = useState(
    Boolean(initialSnapshot?.party.started && initialSnapshot?.party.isPlaying)
  );
  const [syncReason, setSyncReason] = useState<string | null>(
    initialSnapshot?.party.started && initialSnapshot?.party.isPlaying
      ? "Joining room in sync..."
      : null
  );
  const [mutedForAutoplay, setMutedForAutoplay] = useState(false);
  const [playerError, setPlayerError] = useState<string | null>(null);
  const [permissionNotice, setPermissionNotice] = useState<string | null>(null);
  const [hostMissingSinceMs, setHostMissingSinceMs] = useState<number | null>(
    null
  );
  const [claimHostWaitSec, setClaimHostWaitSec] = useState(60);

  const partyRef = useRef<PartyState | null>(party);
  const participantsRef = useRef<PartyParticipant[]>(participants);
  const canControlRef = useRef(false);
  const amIReadyRef = useRef(false);
  const readyPendingRef = useRef(false);
  const localRef = useRef({
    isPlaying: false,
    currentTime: initialSnapshot
      ? computeExpectedTime(initialSnapshot.party, initialSnapshot.serverNowMs)
      : 0,
    ready: false,
    duration: initialSnapshot?.party.durationSec ?? 0,
  });
  const serverOffsetRef = useRef(
    initialSnapshot ? Math.round(initialSnapshot.serverNowMs - Date.now()) : 0
  );
  const rttSamplesRef = useRef<Array<{ rttMs: number; offsetMs: number }>>([]);
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mutedForAutoplayRef = useRef(false);
  const hiddenAtRef = useRef<number | null>(null);
  const lastRevisionRef = useRef(initialSnapshot?.party.revision ?? 0);
  const appliedRemoteRef = useRef<AppliedRemoteAction | null>(null);
  const channelRef = useRef<BroadcastChannelLike | null>(null);
  const participantsCountRef = useRef(
    initialSnapshot?.participants.length ?? 1
  );
  participantsCountRef.current = participants.length;
  const profileRef = useRef<LocalProfile>(profile);
  const sessionIdRef = useRef<string>("");
  const autoplayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastProgressSavedRef = useRef({ atMs: 0, posSec: -1 });
  const joinSettleUntilRef = useRef(Date.now() + JOIN_SETTLE_MS);
  const lastDriftSeekAtRef = useRef(0);
  const initialSyncedRef = useRef(false);

  useEffect(() => {
    partyRef.current = party;
  }, [party]);

  useEffect(() => {
    participantsRef.current = participants;
  }, [participants]);

  useEffect(() => {
    const loaded = loadLocalProfile();
    const savedHostId = getHostedRoomClientId(code);
    const snapshotParticipants = initialSnapshot?.participants ?? [];
    const snapshotHostId = initialSnapshot?.party.hostClientId;
    // Automatically reclaim Host identity when reopening a room you created in a new tab,
    // unless that host ID is already actively connected in another open tab.
    const savedHostIsCurrentlyOpen =
      Boolean(savedHostId) &&
      snapshotParticipants.some((p) => p.clientId === savedHostId);
    const shouldReclaimHost =
      Boolean(savedHostId) &&
      savedHostId === snapshotHostId &&
      !savedHostIsCurrentlyOpen;

    const tabId = shouldReclaimHost && savedHostId ? savedHostId : loadTabSessionId();
    setProfile(loaded);
    setSessionId(tabId);
    profileRef.current = loaded;
    sessionIdRef.current = tabId;

    const onProfileUpdated = (e: Event) => {
      const next = (e as CustomEvent<LocalProfile>).detail ?? loadLocalProfile();
      setProfile(next);
      profileRef.current = next;
    };
    window.addEventListener(PROFILE_UPDATED_EVENT, onProfileUpdated);
    return () =>
      window.removeEventListener(PROFILE_UPDATED_EVENT, onProfileUpdated);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  const activeClientId = sessionId || profile.clientId;
  const isHost = useMemo(
    () => isRoomHost(party?.hostClientId, activeClientId),
    [party?.hostClientId, activeClientId]
  );
  const isAdmin = useMemo(
    () => canControlRoom(party?.hostClientId, participants, activeClientId),
    [party?.hostClientId, participants, activeClientId]
  );
  const canControl = isAdmin;
  const controlRequested = useMemo(
    () =>
      participants.some(
        (p) => p.clientId === activeClientId && Boolean(p.controlRequested)
      ),
    [participants, activeClientId]
  );

  useEffect(() => {
    canControlRef.current = canControl;
  }, [canControl]);

  // Remember rooms we host in localStorage so closing & reopening the tab reclaims Host seamlessly.
  useEffect(() => {
    if (isHost && party?.hostClientId && code) {
      saveHostedRoomClientId(code, party.hostClientId);
    }
  }, [code, isHost, party?.hostClientId]);

  const hostPresentInRoom = useMemo(
    () =>
      Boolean(
        isHost ||
          participants.some(
            (p) => p.isHost || p.clientId === party?.hostClientId
          )
      ),
    [isHost, participants, party?.hostClientId]
  );

  // Track when the room host has disconnected so remaining viewers see a 60s Claim Host fallback.
  useEffect(() => {
    if (!party || hostPresentInRoom) {
      setHostMissingSinceMs(null);
      setClaimHostWaitSec(60);
      return;
    }
    setHostMissingSinceMs((prev) => prev ?? Date.now());
  }, [hostPresentInRoom, party]);

  useEffect(() => {
    if (hostMissingSinceMs === null) return;
    const update = () => {
      const elapsedSec = Math.floor((Date.now() - hostMissingSinceMs) / 1000);
      setClaimHostWaitSec(Math.max(0, 60 - elapsedSec));
    };
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [hostMissingSinceMs]);

  useEffect(() => {
    mutedForAutoplayRef.current = mutedForAutoplay;
  }, [mutedForAutoplay]);

  const recordClockSample = useCallback(
    (t0: number, t1: number, serverNowMs: number) => {
      const rttMs = Math.max(0, t1 - t0);
      const offsetMs = computeServerOffsetMs(t0, t1, serverNowMs);
      const next = [...rttSamplesRef.current.slice(-4), { rttMs, offsetMs }];
      rttSamplesRef.current = next;
      serverOffsetRef.current = pickLowestRttOffset(next);
    },
    []
  );

  const beginSyncing = useCallback((reason: string, timeoutMs = 2600) => {
    setSyncing(true);
    setSyncReason(reason);
    if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
    syncTimerRef.current = setTimeout(() => {
      setSyncing(false);
      setSyncReason(null);
    }, timeoutMs);
  }, []);

  const clearSyncing = useCallback(() => {
    if (syncTimerRef.current) {
      clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }
    setSyncing(false);
    setSyncReason(null);
  }, []);

  const showPermissionNotice = useCallback((text: string) => {
    setPermissionNotice(text);
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = setTimeout(() => setPermissionNotice(null), 3500);
  }, []);

  const getServerNowMs = useCallback(
    () => Date.now() + serverOffsetRef.current,
    []
  );

  const applyRemoteStateToPlayer = useCallback(
    (incoming: PartyState, forceSeek = true, reason?: string) => {
      const nowServer = getServerNowMs();
      const { expectedTime, commands } = computeSyncCommands(
        localRef.current,
        incoming,
        nowServer,
        {
          forceSeek,
          driftThresholdSec: PASSIVE_DRIFT_THRESHOLD_SEC,
          seekLeadSec: incoming.started && incoming.isPlaying ? 0.25 : 0,
        }
      );

      if (commands.length === 0) {
        clearSyncing();
        return;
      }

      const hadSeek = commands.some((c) => c.command === "seek");
      if (hadSeek || (incoming.started && incoming.isPlaying && !localRef.current.isPlaying)) {
        beginSyncing(
          reason ??
            (incoming.started && incoming.isPlaying
              ? "Syncing with room..."
              : "Aligning playback...")
        );
      }
      appliedRemoteRef.current = {
        isPlaying: incoming.started && incoming.isPlaying,
        targetTime: expectedTime,
        appliedAtMs: Date.now(),
        revision: incoming.revision,
        hadSeek,
      };
      if (hadSeek) {
        lastDriftSeekAtRef.current = Date.now();
      }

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
            appliedRemoteRef.current = {
              isPlaying: true,
              targetTime: computeExpectedTime(
                partyRef.current,
                getServerNowMs()
              ),
              appliedAtMs: Date.now(),
              revision: partyRef.current.revision,
              hadSeek: true,
            };
            sendBeamCubeCommand(iframeRef.current, { command: "mute" });
            sendBeamCubeCommand(iframeRef.current, { command: "play" });
            setMutedForAutoplay(true);
          }
        }, 1200);
      } else {
        setMutedForAutoplay(false);
      }
    },
    [beginSyncing, clearSyncing, getServerNowMs, iframeRef]
  );

  const pushReaction = useCallback((reaction: PartyReaction) => {
    setReactions((prev) => {
      if (prev.some((r) => r.id === reaction.id)) return prev;
      return [...prev.slice(-15), reaction];
    });
    window.setTimeout(() => {
      setReactions((prev) => prev.filter((r) => r.id !== reaction.id));
    }, 2400);
  }, []);

  const handleIncomingEvent = useCallback(
    (ev: PartyRealtimeEvent) => {
      if (ev.type === "reaction") {
        pushReaction(ev.reaction);
        return;
      }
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
          initialSyncedRef.current = false;
          joinSettleUntilRef.current = Date.now() + JOIN_SETTLE_MS;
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
    [applyRemoteStateToPlayer, pushReaction]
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
      recordClockSample(t0, t1, data.serverNowMs);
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

  // Only fetch snapshot on mount if SSR did not already supply it.
  useEffect(() => {
    if (!initialSnapshot) {
      fetchSnapshot();
    }
  }, [fetchSnapshot, initialSnapshot]);

  // Presence heartbeat (60s interval, 120s server TTL, paused while tab is hidden to save Appwrite quota).
  useEffect(() => {
    if (!sessionId) return;
    let active = true;

    const sendHeartbeat = (announce: boolean) => {
      const t0 = Date.now();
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
          const t1 = Date.now();
          if (r.status === 404) {
            if (active) {
              setError(
                "This watch party no longer exists. Start a new room to watch together."
              );
            }
            return null;
          }
          if (!r.ok) return null;
          const json = await r.json();
          if (typeof json.serverNowMs === "number") {
            recordClockSample(t0, t1, json.serverNowMs);
          }
          return json;
        })
        .then((d) => {
          if (active && d?.participants) setParticipants(d.participants);
        })
        .catch(() => {});
    };

    sendHeartbeat(true);
    let lastHeartbeatAt = Date.now();
    const interval = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      // Calm presence interval: 90s when 2+ viewers are active, 180s when alone (server TTL is 240s).
      const minIntervalMs = participantsCountRef.current <= 1 ? 175_000 : 85_000;
      if (Date.now() - lastHeartbeatAt < minIntervalMs) return;
      lastHeartbeatAt = Date.now();
      sendHeartbeat(false);
    }, 90_000);

    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        hiddenAtRef.current = Date.now();
        return;
      }
      if (document.visibilityState === "visible") {
        const awayMs = hiddenAtRef.current ? Date.now() - hiddenAtRef.current : 0;
        hiddenAtRef.current = null;
        if (awayMs >= 3000 && partyRef.current?.started) {
          applyRemoteStateToPlayer(partyRef.current, true, "Catching up to room...");
        }
        if (Date.now() - lastHeartbeatAt >= 45_000) {
          lastHeartbeatAt = Date.now();
          sendHeartbeat(false);
        }
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    const leave = () => {
      const currentParty = partyRef.current;
      const pos = localRef.current.currentTime;
      if (currentParty?.started && pos >= 5 && profileRef.current.clientId) {
        fetch("/api/progress", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          keepalive: true,
          body: JSON.stringify({
            clientId: profileRef.current.clientId,
            mediaType: currentParty.mediaType,
            tmdbId: currentParty.tmdbId,
            title: currentParty.title,
            backdropPath: currentParty.backdropPath,
            posterPath: currentParty.posterPath,
            season: currentParty.season,
            episode: currentParty.episode,
            positionSec: pos,
            durationSec: localRef.current.duration,
          }),
        }).catch(() => {});
      }
      fetch(
        `/api/parties/${encodeURIComponent(code)}/presence?clientId=${encodeURIComponent(sessionId)}`,
        { method: "DELETE", keepalive: true }
      ).catch(() => {});
    };
    window.addEventListener("pagehide", leave);

    return () => {
      active = false;
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibilityChange);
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
                const cutoff = Date.now() - 120_000;
                const filtered = prev.filter(
                  (p) =>
                    p.clientId !== cid && Date.parse(p.lastSeenAt) > cutoff
                );
                if (!deleted && cid) {
                  filtered.push(mapAppwriteParticipantDoc(payload));
                }
                return filtered.sort((a, b) => {
                  if (a.isHost !== b.isHost) return a.isHost ? -1 : 1;
                  if (a.isAdmin !== b.isAdmin) return a.isAdmin ? -1 : 1;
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

    const hasSupabaseConfig = Boolean(
      process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() &&
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim()
    );
    if (hasSupabaseConfig) {
      let cancelled = false;
      let cleanupSupabase: (() => void) | null = null;

      import("./supabase")
        .then(({ getSupabaseBrowserClient }) => {
          if (cancelled) return;
          const supabase = getSupabaseBrowserClient();
          if (!supabase) return;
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
          cleanupSupabase = () => {
            channelRef.current = null;
            supabase.removeChannel(channel);
          };
        })
        .catch(() => {});

      return () => {
        cancelled = true;
        cleanupSupabase?.();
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
      action: Exclude<PartyStateAction, "media">,
      positionSec: number,
      isPlayingOverride?: boolean
    ) => {
      const currentProfile = profileRef.current;
      const currentParty = partyRef.current;
      const clampedPos = Math.max(0, Number(positionSec.toFixed(2)));
      const started = Boolean(currentParty?.started);

      const requiresControl =
        action === "force_start" ||
        action === "play" ||
        action === "pause" ||
        action === "seek";

      if (requiresControl && !canControlRef.current) {
        showPermissionNotice(
          !started
            ? `Waiting for ${currentParty?.hostName ?? "the host"} to start playback.`
            : "Only the host or room admins can control playback. Request control below."
        );
        if (currentParty) {
          applyRemoteStateToPlayer(currentParty, false);
        }
        return;
      }

      if (started && action !== "force_start" && action !== "unready") {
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
          hadSeek: action === "seek" || action === "play",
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
                action === "play" || action === "force_start"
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
        const data = await res.json().catch(() => ({}));
        if (res.status === 403) {
          showPermissionNotice(
            data.error ?? "Only the host or room admins can control playback."
          );
          if (data.party) {
            setParty(data.party);
            partyRef.current = data.party;
            applyRemoteStateToPlayer(data.party, true);
          }
          return;
        }
        if (!res.ok) return;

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
    [
      applyRemoteStateToPlayer,
      broadcastToSupabase,
      code,
      iframeRef,
      showPermissionNotice,
    ]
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
      if (!canControlRef.current) {
        showPermissionNotice(
          "Only the host or room admins can switch the movie or episode."
        );
        return;
      }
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
      const data = await res.json().catch(() => ({}));
      if (res.status === 403) {
        showPermissionNotice(
          data.error ?? "Only the host or room admins can switch titles."
        );
        return;
      }
      if (!res.ok) return;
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
        initialSyncedRef.current = false;
        joinSettleUntilRef.current = Date.now() + JOIN_SETTLE_MS;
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
    [broadcastToSupabase, code, showPermissionNotice]
  );

  const managePermission = useCallback(
    async (action: PartyPermissionAction, targetClientId?: string) => {
      const currentProfile = profileRef.current;
      const res = await fetch(
        `/api/parties/${encodeURIComponent(code)}/permissions`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action,
            clientId: sessionIdRef.current || currentProfile.clientId,
            displayName: currentProfile.displayName,
            targetClientId,
          }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data.error) showPermissionNotice(data.error);
        return;
      }
      if (data.party) {
        lastRevisionRef.current = Math.max(
          lastRevisionRef.current,
          data.party.revision
        );
        setParty(data.party);
        partyRef.current = data.party;
        if (
          data.party.hostClientId ===
          (sessionIdRef.current || currentProfile.clientId)
        ) {
          saveHostedRoomClientId(code, data.party.hostClientId);
        }
        broadcastToSupabase({
          type: "state",
          party: data.party,
          participants: data.participants,
          serverNowMs: data.serverNowMs ?? Date.now(),
        });
      }
      if (data.participants) {
        setParticipants(data.participants);
        broadcastToSupabase({
          type: "presence",
          participants: data.participants,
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
    [broadcastToSupabase, code, showPermissionNotice]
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
    applyRemoteStateToPlayer(current, true, "Syncing to room...");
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
        joinSettleUntilRef.current = Date.now() + JOIN_SETTLE_MS;
        if (partyRef.current && !initialSyncedRef.current) {
          initialSyncedRef.current = true;
          applyRemoteStateToPlayer(partyRef.current, true);
        }
        return;
      }

      if (parsed.event === "error") {
        setPlayerError(parsed.message ?? "BeamCube could not start playback.");
        return;
      }

      const now = Date.now();
      const inJoinSettle = now < joinSettleUntilRef.current;

      if (parsed.event === "play") {
        const currentParty = partyRef.current;
        if (currentParty && !currentParty.started) {
          if (canControlRef.current) {
            if (!readyPendingRef.current) {
              readyPendingRef.current = true;
              sendPlaybackAction("play", currentParty.positionSec, true).finally(
                () => {
                  readyPendingRef.current = false;
                }
              );
            }
            return;
          }
          // Non-admin viewer cannot start before the Host or Admin starts playback.
          appliedRemoteRef.current = {
            isPlaying: false,
            targetTime: currentParty.positionSec,
            appliedAtMs: now,
            revision: currentParty.revision,
            hadSeek: true,
          };
          sendBeamCubeCommand(iframeRef.current, { command: "pause" });
          sendBeamCubeCommand(iframeRef.current, {
            command: "seek",
            time: currentParty.positionSec,
          });
          localRef.current.isPlaying = false;
          setLocalIsPlaying(false);
          showPermissionNotice(
            `Only ${currentParty.hostName} or room admins can start playback. Request control below.`
          );
          return;
        }

        localRef.current.isPlaying = true;
        setLocalIsPlaying(true);
        if (autoplayTimerRef.current) {
          clearTimeout(autoplayTimerRef.current);
          autoplayTimerRef.current = null;
        }

        // Only admins broadcast iframe play/resume events, and never during join settle.
        if (!canControlRef.current) {
          if (currentParty && !currentParty.isPlaying) {
            applyRemoteStateToPlayer(currentParty, false);
            showPermissionNotice(
              "Playback is paused by the room host. Request admin control to resume."
            );
          }
          return;
        }
        if (inJoinSettle) return;
        if (!isEchoEvent("play", parsed.time, appliedRemoteRef.current, now)) {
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
        const currentParty = partyRef.current;
        if (!currentParty?.started) return;

        if (!canControlRef.current) {
          // If a viewer manually pauses while the room is playing, gently resume them unless autoplay was blocked.
          if (
            currentParty.isPlaying &&
            !inJoinSettle &&
            !mutedForAutoplayRef.current &&
            !isEchoEvent("pause", parsed.time, appliedRemoteRef.current, now)
          ) {
            applyRemoteStateToPlayer(currentParty, false, "Staying in sync...");
            showPermissionNotice(
              `Playback is managed by ${currentParty.hostName}. Request admin control to pause.`
            );
          }
          return;
        }
        if (inJoinSettle) return;
        if (!isEchoEvent("pause", parsed.time, appliedRemoteRef.current, now)) {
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
        if (!canControlRef.current || inJoinSettle) return;
        if (
          !isEchoEvent("seeked", parsed.time, appliedRemoteRef.current, now)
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

        // If BeamCube missed the ready message, sync once on the first time tick.
        if (!localRef.current.ready) {
          localRef.current.ready = true;
          setPlayerReady(true);
        }
        if (!initialSyncedRef.current) {
          initialSyncedRef.current = true;
          applyRemoteStateToPlayer(currentParty, true);
          return;
        }

        const nowServer = getServerNowMs();
        const expected = computeExpectedTime(currentParty, nowServer);
        const drift = (parsed.time ?? 0) - expected;
        setDriftSec(Number(drift.toFixed(2)));
        if (Math.abs(drift) <= PASSIVE_DRIFT_THRESHOLD_SEC + 0.35) {
          clearSyncing();
        }

        const inSuppression =
          appliedRemoteRef.current !== null &&
          now - appliedRemoteRef.current.appliedAtMs < 2400;
        const seekCooldownPassed =
          now - lastDriftSeekAtRef.current >= DRIFT_SEEK_COOLDOWN_MS;

        if (
          !inJoinSettle &&
          !inSuppression &&
          seekCooldownPassed &&
          currentParty.isPlaying &&
          localRef.current.isPlaying &&
          Math.abs(drift) > PASSIVE_DRIFT_THRESHOLD_SEC
        ) {
          lastDriftSeekAtRef.current = now;
          beginSyncing("Aligning drift...", 2000);
          appliedRemoteRef.current = {
            isPlaying: true,
            targetTime: expected + 0.25,
            appliedAtMs: now,
            revision: currentParty.revision,
            hadSeek: true,
          };
          sendBeamCubeCommand(iframeRef.current, {
            command: "seek",
            time: Number((expected + 0.25).toFixed(2)),
          });
        }

        const currentPos = parsed.time ?? 0;
        if (localRef.current.isPlaying && currentPos >= 5) {
          // Keep Continue Watching instant in localStorage every ~10s at zero server cost.
          if (Math.abs(currentPos - lastProgressSavedRef.current.posSec) >= 10) {
            saveLocalProgressItem({
              mediaType: currentParty.mediaType,
              tmdbId: currentParty.tmdbId,
              title: currentParty.title,
              backdropPath: currentParty.backdropPath,
              posterPath: currentParty.posterPath,
              season: currentParty.season,
              episode: currentParty.episode,
              positionSec: currentPos,
              durationSec: localRef.current.duration,
            });
          }
          // Backup to Appwrite/Postgres at most once every 5 minutes (plus on pagehide).
          if (
            now - lastProgressSavedRef.current.atMs > 300_000 &&
            Math.abs(currentPos - lastProgressSavedRef.current.posSec) >= 10 &&
            profileRef.current.clientId
          ) {
            lastProgressSavedRef.current = { atMs: now, posSec: currentPos };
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
                positionSec: currentPos,
                durationSec: localRef.current.duration,
              }),
            }).catch(() => {});
          }
        }
      }
    }

    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [
    applyRemoteStateToPlayer,
    getServerNowMs,
    iframeRef,
    sendPlaybackAction,
    showPermissionNotice,
  ]);

  const readyGate = useMemo(
    () => evaluateReadyGate(participants),
    [participants]
  );

  const amIReady = useMemo(
    () =>
      participants.some(
        (p) => p.clientId === activeClientId && Boolean(p.readyToPlay)
      ),
    [participants, activeClientId]
  );

  useEffect(() => {
    amIReadyRef.current = amIReady;
  }, [amIReady]);

  const sendReaction = useCallback(
    (emoji: string) => {
      const currentProfile = profileRef.current;
      const clientId = sessionIdRef.current || currentProfile.clientId || "guest";
      const id =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const reaction: PartyReaction = {
        id,
        emoji,
        senderName: currentProfile.displayName || "Viewer",
        clientId,
        createdAtMs: Date.now(),
      };
      pushReaction(reaction);
      broadcastToSupabase({ type: "reaction", reaction });
      fetch(`/api/parties/${encodeURIComponent(code)}/reactions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id,
          emoji,
          clientId,
          displayName: reaction.senderName,
        }),
      }).catch(() => {});
    },
    [broadcastToSupabase, code, pushReaction]
  );

  return {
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
    readyGate,
    amIReady,
    isHost,
    isAdmin,
    canControl,
    controlRequested,
    hostMissing: Boolean(party && !hostPresentInRoom),
    claimHostWaitSec,
    sendPlaybackAction,
    changeMedia,
    managePermission,
    sendChatMessage,
    sendReaction,
    forceResync,
    unmutePlayer,
    clearPlayerError: () => setPlayerError(null),
  };
}
