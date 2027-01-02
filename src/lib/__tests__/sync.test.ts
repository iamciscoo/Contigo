import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildBeamCubeEmbedUrl,
  buildBeamCubeJsonUrl,
  parseBeamCubeMessage,
  BEAMCUBE_ORIGIN,
} from "../beamcube.ts";
import {
  canControlRoom,
  computeExpectedTime,
  computeServerOffsetMs,
  computeSyncCommands,
  evaluateReadyGate,
  formatClock,
  isEchoEvent,
  isRoomHost,
  pickLowestRttOffset,
  shouldAcceptRevision,
} from "../sync.ts";

describe("BeamCube protocol", () => {
  it("builds movie and series embed URLs with sync-safe query options", () => {
    const movieUrl = buildBeamCubeEmbedUrl({
      mediaType: "movie",
      tmdbId: 550,
      autoplay: true,
      startSec: 91.8,
      sub: "en",
      color: "#FF5C93",
      next: false,
      episodes: false,
    });
    assert.equal(
      movieUrl,
      "https://embed.beamcube.top/embed/movie/550?autoplay=1&start=91&sub=en&color=ff5c93&next=0&episodes=0"
    );

    const tvUrl = buildBeamCubeEmbedUrl({
      mediaType: "tv",
      tmdbId: 1396,
      season: 2,
      episode: 5,
      next: false,
    });
    assert.equal(
      tvUrl,
      "https://embed.beamcube.top/embed/tv/1396/2/5?color=ff5c93&next=0"
    );
    assert.equal(
      buildBeamCubeJsonUrl("tv", 1396, 2, 5),
      "https://embed.beamcube.top/embed/tv/1396/2/5.json"
    );
  });

  it("rejects untrusted origins and parses valid BeamCube postMessage events", () => {
    assert.equal(
      parseBeamCubeMessage("https://evil.example", {
        player: "beamcube",
        event: "play",
      }),
      null
    );

    const parsed = parseBeamCubeMessage(BEAMCUBE_ORIGIN, {
      player: "beamcube",
      event: "time",
      type: "movie",
      tmdb: 550,
      time: 124.5,
      duration: 8340,
    });
    assert.deepEqual(parsed, {
      player: "beamcube",
      event: "time",
      type: "movie",
      tmdb: 550,
      imdb: undefined,
      season: undefined,
      episode: undefined,
      time: 124.5,
      duration: 8340,
      message: undefined,
    });
  });
});

describe("Watch Party ready-check and sync engine", () => {
  it("requires all participants to press Play before starting together", () => {
    const waiting = evaluateReadyGate([
      { displayName: "Alex", readyToPlay: true },
      { displayName: "Maya", readyToPlay: false },
    ]);
    assert.equal(waiting.total, 2);
    assert.equal(waiting.readyCount, 1);
    assert.equal(waiting.allReady, false);
    assert.deepEqual(waiting.waitingNames, ["Maya"]);

    const allIn = evaluateReadyGate([
      { displayName: "Alex", readyToPlay: true },
      { displayName: "Maya", readyToPlay: true },
    ]);
    assert.equal(allIn.allReady, true);
    assert.deepEqual(allIn.waitingNames, []);
  });

  it("holds playback paused when started is false even if local player tries to play", () => {
    const unstarted = {
      started: false,
      isPlaying: false,
      positionSec: 0,
      stateUpdatedAt: 10_000,
      revision: 1,
    };
    assert.equal(computeExpectedTime(unstarted, 25_000), 0);

    const hold = computeSyncCommands(
      { isPlaying: true, currentTime: 3.2, ready: true },
      unstarted,
      15_000,
      { forceSeek: true }
    );
    assert.deepEqual(hold.commands, [
      { command: "seek", time: 0 },
      { command: "pause" },
    ]);
  });

  it("projects playback time forward once started and holds steady when paused", () => {
    const playing = {
      started: true,
      isPlaying: true,
      positionSec: 100,
      stateUpdatedAt: 10_000,
      revision: 2,
    };
    assert.equal(computeExpectedTime(playing, 14_500), 104.5);

    const paused = { ...playing, isPlaying: false };
    assert.equal(computeExpectedTime(paused, 25_000), 100);
  });

  it("emits seek + play/pause only when drift or playback state diverges", () => {
    const remote = {
      started: true,
      isPlaying: true,
      positionSec: 200,
      stateUpdatedAt: 1000,
      revision: 5,
    };

    const inSync = computeSyncCommands(
      { isPlaying: true, currentTime: 202.4, ready: true },
      remote,
      4000
    );
    assert.deepEqual(inSync.commands, []);

    const leadSeek = computeSyncCommands(
      { isPlaying: true, currentTime: 199, ready: true },
      remote,
      4000,
      { seekLeadSec: 0.25 }
    );
    assert.deepEqual(leadSeek.commands, [{ command: "seek", time: 203.25 }]);

    const behind = computeSyncCommands(
      { isPlaying: false, currentTime: 197, ready: true },
      remote,
      4000
    );
    assert.deepEqual(behind.commands, [
      { command: "seek", time: 203 },
      { command: "play" },
    ]);

    const remotePaused = { ...remote, isPlaying: false, positionSec: 215 };
    const stop = computeSyncCommands(
      { isPlaying: true, currentTime: 215.1, ready: true },
      remotePaused,
      5000,
      { forceSeek: true }
    );
    assert.deepEqual(stop.commands, [
      { command: "seek", time: 215 },
      { command: "pause" },
    ]);
  });

  it("suppresses echoed events and transient HLS seek-pauses after remote commands", () => {
    const appliedPause = {
      isPlaying: false,
      targetTime: 90,
      appliedAtMs: 5000,
      revision: 3,
      hadSeek: true,
    };
    assert.equal(isEchoEvent("pause", 90.2, appliedPause, 5500), true);
    assert.equal(isEchoEvent("seeked", 90.4, appliedPause, 5500), true);
    assert.equal(isEchoEvent("play", 90.2, appliedPause, 5500), false);
    assert.equal(isEchoEvent("pause", 90.2, appliedPause, 8200), false);

    // Transient pause fired by HLS buffer immediately after programmatic seek+play is suppressed.
    const appliedPlaySeek = {
      isPlaying: true,
      targetTime: 202,
      appliedAtMs: 10_000,
      revision: 4,
      hadSeek: true,
    };
    assert.equal(isEchoEvent("pause", 202, appliedPlaySeek, 10_800), true);
    assert.equal(isEchoEvent("pause", 202, appliedPlaySeek, 12_000), false);
  });

  it("enforces host and granted admin room control permissions", () => {
    const members = [
      { clientId: "host-1", isHost: true, isAdmin: true },
      { clientId: "co-admin", isHost: false, isAdmin: true },
      { clientId: "viewer-1", isHost: false, isAdmin: false },
    ];
    assert.equal(isRoomHost("host-1", "host-1"), true);
    assert.equal(isRoomHost("host-1", "co-admin"), false);
    assert.equal(canControlRoom("host-1", members, "host-1"), true);
    assert.equal(canControlRoom("host-1", members, "co-admin"), true);
    assert.equal(canControlRoom("host-1", members, "viewer-1"), false);
    assert.equal(canControlRoom("host-1", members, "stranger"), false);
  });

  it("computes NTP-style offset, lowest-RTT selection, revision ordering, and clock formatting", () => {
    assert.equal(computeServerOffsetMs(1000, 1100, 1250), 200);
    assert.equal(
      pickLowestRttOffset([
        { rttMs: 420, offsetMs: 180 },
        { rttMs: 75, offsetMs: 42 },
        { rttMs: 190, offsetMs: 95 },
      ]),
      42
    );
    assert.equal(shouldAcceptRevision(3, 4), true);
    assert.equal(shouldAcceptRevision(3, 3), false);
    assert.equal(formatClock(65), "1:05");
    assert.equal(formatClock(3723), "1:02:03");
  });
});
