import type { BeamCubeCommand, PartyParticipant } from "./types";

export interface PlaybackSnapshot {
  started: boolean;
  isPlaying: boolean;
  positionSec: number;
  stateUpdatedAt: number;
  revision: number;
}

export interface LocalPlayerSnapshot {
  isPlaying: boolean;
  currentTime: number;
  ready: boolean;
}

export interface AppliedRemoteAction {
  isPlaying: boolean;
  targetTime: number;
  appliedAtMs: number;
  revision: number;
  hadSeek?: boolean;
}

export interface ReadyGateStatus {
  total: number;
  readyCount: number;
  allReady: boolean;
  waitingNames: string[];
}

export const DEFAULT_DRIFT_THRESHOLD_SEC = 1.0;
export const PASSIVE_DRIFT_THRESHOLD_SEC = 1.35;
export const DRIFT_SEEK_COOLDOWN_MS = 5000;
export const JOIN_SETTLE_MS = 2800;
export const ECHO_SUPPRESSION_MS = 2400;
export const SEEK_PAUSE_SUPPRESSION_MS = 1400;

export function isRoomHost(
  hostClientId: string | null | undefined,
  clientId: string | null | undefined
): boolean {
  return Boolean(hostClientId && clientId && hostClientId === clientId);
}

export function canControlRoom(
  hostClientId: string | null | undefined,
  participants: Pick<PartyParticipant, "clientId" | "isHost" | "isAdmin">[],
  clientId: string | null | undefined
): boolean {
  if (!clientId) return false;
  if (isRoomHost(hostClientId, clientId)) return true;
  const member = participants.find((p) => p.clientId === clientId);
  return Boolean(member && (member.isHost || member.isAdmin));
}

export function evaluateReadyGate(
  participants: Pick<PartyParticipant, "displayName" | "readyToPlay">[]
): ReadyGateStatus {
  const total = participants.length;
  const readyCount = participants.filter((p) => p.readyToPlay).length;
  const waitingNames = participants
    .filter((p) => !p.readyToPlay)
    .map((p) => p.displayName);

  return {
    total,
    readyCount,
    allReady: total > 0 && readyCount === total,
    waitingNames,
  };
}

export function computeServerOffsetMs(
  clientSendMs: number,
  clientRecvMs: number,
  serverNowMs: number
): number {
  const midpoint = (clientSendMs + clientRecvMs) / 2;
  return Math.round(serverNowMs - midpoint);
}

export function pickLowestRttOffset(
  samples: Array<{ rttMs: number; offsetMs: number }>
): number {
  if (samples.length === 0) return 0;
  let best = samples[0];
  for (let i = 1; i < samples.length; i++) {
    if (samples[i].rttMs < best.rttMs) {
      best = samples[i];
    }
  }
  return best.offsetMs;
}

export function computeExpectedTime(
  state: PlaybackSnapshot,
  serverNowMs: number
): number {
  if (!state.started || !state.isPlaying) {
    return Math.max(0, state.positionSec);
  }
  const elapsedSec = Math.max(0, (serverNowMs - state.stateUpdatedAt) / 1000);
  return Math.max(0, state.positionSec + elapsedSec);
}

export function shouldAcceptRevision(
  currentRevision: number,
  incomingRevision: number
): boolean {
  return incomingRevision > currentRevision;
}

export function computeSyncCommands(
  local: LocalPlayerSnapshot,
  remote: PlaybackSnapshot,
  serverNowMs: number,
  options?: {
    forceSeek?: boolean;
    driftThresholdSec?: number;
    seekLeadSec?: number;
  }
): { expectedTime: number; driftSec: number; commands: BeamCubeCommand[] } {
  const expectedTime = computeExpectedTime(remote, serverNowMs);
  const driftSec = local.currentTime - expectedTime;
  const threshold = options?.driftThresholdSec ?? DEFAULT_DRIFT_THRESHOLD_SEC;
  const commands: BeamCubeCommand[] = [];
  const shouldPlay = remote.started && remote.isPlaying;

  if (!local.ready) {
    if (shouldPlay && !local.isPlaying) {
      commands.push({ command: "play" });
    }
    return { expectedTime, driftSec, commands };
  }

  const needsSeek =
    Boolean(options?.forceSeek) || Math.abs(driftSec) > threshold;

  if (needsSeek) {
    const lead = shouldPlay ? Math.max(0, options?.seekLeadSec ?? 0) : 0;
    commands.push({
      command: "seek",
      time: Number((expectedTime + lead).toFixed(2)),
    });
  }

  if (shouldPlay && !local.isPlaying) {
    commands.push({ command: "play" });
  } else if (!shouldPlay && local.isPlaying) {
    commands.push({ command: "pause" });
  }

  return { expectedTime, driftSec, commands };
}

export function isEchoEvent(
  eventName: "play" | "pause" | "seeked",
  eventTime: number | undefined,
  applied: AppliedRemoteAction | null,
  nowMs: number
): boolean {
  if (!applied) return false;
  const age = nowMs - applied.appliedAtMs;
  if (age > ECHO_SUPPRESSION_MS) return false;

  if (eventName === "play" && applied.isPlaying) return true;
  if (eventName === "pause" && !applied.isPlaying) return true;
  // HLS/video players briefly emit a transient pause during a programmatic seek or autoplay attempt.
  if (
    eventName === "pause" &&
    applied.isPlaying &&
    applied.hadSeek &&
    age <= SEEK_PAUSE_SUPPRESSION_MS
  ) {
    return true;
  }
  if (
    eventName === "seeked" &&
    typeof eventTime === "number" &&
    Math.abs(eventTime - applied.targetTime) <= 3.0
  ) {
    return true;
  }
  return false;
}

export function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}
