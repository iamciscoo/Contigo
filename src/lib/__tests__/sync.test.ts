import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildBeamCubeEmbedUrl,
  buildBeamCubeJsonUrl,
  parseBeamCubeMessage,
  BEAMCUBE_ORIGIN,
} from "../beamcube.ts";
import {
  computeExpectedTime,
  computeServerOffsetMs,
  computeSyncCommands,
  formatClock,
  isEchoEvent,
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
      color: "#2bf0e3",
      next: false,
      episodes: false,
    });
    assert.equal(
      movieUrl,
      "https://embed.beamcube.top/embed/movie/550?autoplay=1&start=91&sub=en&color=2bf0e3&next=0&episodes=0"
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
      "https://embed.beamcube.top/embed/tv/1396/2/5?color=2bf0e3&next=0"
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

describe("Watch Party sync engine", () => {
  it("projects playback time forward while playing and holds steady when paused", () => {
    const playing = {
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
      isPlaying: true,
      positionSec: 200,
      stateUpdatedAt: 1000,
      revision: 5,
    };

    // Within 1.5s drift and already playing -> no commands needed.
    const inSync = computeSyncCommands(
      { isPlaying: true, currentTime: 202.2, ready: true },
      remote,
      4000
    );
    assert.deepEqual(inSync.commands, []);

    // Drifted by 6 seconds and paused locally -> seek then play.
    const behind = computeSyncCommands(
      { isPlaying: false, currentTime: 197, ready: true },
      remote,
      4000
    );
    assert.deepEqual(behind.commands, [
      { command: "seek", time: 203 },
      { command: "play" },
    ]);

    // Remote paused -> force seek and pause.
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

  it("suppresses echoed events shortly after applying a remote command", () => {
    const applied = {
      isPlaying: false,
      targetTime: 90,
      appliedAtMs: 5000,
      revision: 3,
    };
    assert.equal(isEchoEvent("pause", 90.2, applied, 5500), true);
    assert.equal(isEchoEvent("seeked", 90.4, applied, 5500), true);
    assert.equal(isEchoEvent("play", 90.2, applied, 5500), false);
    assert.equal(isEchoEvent("pause", 90.2, applied, 7500), false);
  });

  it("computes NTP-style offset, revision ordering, and clock formatting", () => {
    assert.equal(computeServerOffsetMs(1000, 1100, 1250), 200);
    assert.equal(shouldAcceptRevision(3, 4), true);
    assert.equal(shouldAcceptRevision(3, 3), false);
    assert.equal(formatClock(65), "1:05");
    assert.equal(formatClock(3723), "1:02:03");
  });
});
