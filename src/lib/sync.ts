import type { BeamCubeCommand } from "./types";

export interface PlaybackSnapshot {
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
}

export const DEFAULT_DRIFT_THRESHOLD_SEC = 1.5;
export const ECHO_SUPPRESSION_MS = 1800;

export function computeServerOffsetMs(
  clientSendMs: number,
  clientRecvMs: number,
  serverNowMs: number
): number {
  const midpoint = (clientSendMs + clientRecvMs) / 2;
  return Math.round(serverNowMs - midpoint);
}

export function computeExpectedTime(
  state: PlaybackSnapshot,
  serverNowMs: number
): number {
  if (!state.isPlaying) {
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
  options?: { forceSeek?: boolean; driftThresholdSec?: number }
): { expectedTime: number; driftSec: number; commands: BeamCubeCommand[] } {
  const expectedTime = computeExpectedTime(remote, serverNowMs);
  const driftSec = local.currentTime - expectedTime;
  const threshold = options?.driftThresholdSec ?? DEFAULT_DRIFT_THRESHOLD_SEC;
  const commands: BeamCubeCommand[] = [];

  if (!local.ready) {
    // Allow remote play to wake the BeamCube poster before ready fires.
    if (remote.isPlaying && !local.isPlaying) {
      commands.push({ command: "play" });
    }
    return { expectedTime, driftSec, commands };
  }

  const needsSeek =
    Boolean(options?.forceSeek) || Math.abs(driftSec) > threshold;

  if (needsSeek) {
    commands.push({
      command: "seek",
      time: Number(expectedTime.toFixed(2)),
    });
  }

  if (remote.isPlaying && !local.isPlaying) {
    commands.push({ command: "play" });
  } else if (!remote.isPlaying && local.isPlaying) {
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
  if (nowMs - applied.appliedAtMs > ECHO_SUPPRESSION_MS) return false;

  if (eventName === "play" && applied.isPlaying) return true;
  if (eventName === "pause" && !applied.isPlaying) return true;
  if (
    eventName === "seeked" &&
    typeof eventTime === "number" &&
    Math.abs(eventTime - applied.targetTime) <= 2.5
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
