import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  mapAppwriteFavoriteDoc,
  mapAppwriteMessageDoc,
  mapAppwriteParticipantDoc,
  mapAppwritePartyDoc,
  mapAppwriteProgressDoc,
} from "../appwrite-config.ts";
import { makeAppwriteDocId } from "../appwrite-server.ts";

describe("Appwrite document IDs and mappers", () => {
  it("generates deterministic Appwrite-safe document IDs under 36 chars", () => {
    const id1 = makeAppwriteDocId("pp", "ABC123", "client-uuid-1");
    const id2 = makeAppwriteDocId("pp", "ABC123", "client-uuid-1");
    const id3 = makeAppwriteDocId("pp", "ABC123", "client-uuid-2");

    assert.equal(id1, id2);
    assert.notEqual(id1, id3);
    assert.ok(id1.length <= 36);
    assert.match(id1, /^[a-z0-9_]+$/);
  });

  it("maps Appwrite party, participant, message, progress, and favorite documents cleanly", () => {
    const party = mapAppwritePartyDoc({
      $id: "XY92KQ",
      $createdAt: "2026-12-31T18:00:00.000Z",
      code: "XY92KQ",
      media_type: "tv",
      tmdb_id: 1396,
      title: "Breaking Bad",
      poster_path: "/poster.jpg",
      backdrop_path: "/backdrop.jpg",
      season: 2,
      episode: 3,
      started: true,
      is_playing: false,
      position_sec: 145.5,
      duration_sec: 2800,
      state_updated_at: 1798740000000,
      revision: 7,
      updated_by: "Cisco",
      host_client_id: "host-1",
      host_name: "Cisco",
    });
    assert.equal(party.code, "XY92KQ");
    assert.equal(party.mediaType, "tv");
    assert.equal(party.season, 2);
    assert.equal(party.episode, 3);
    assert.equal(party.started, true);
    assert.equal(party.isPlaying, false);
    assert.equal(party.positionSec, 145.5);

    const participant = mapAppwriteParticipantDoc({
      client_id: "u1",
      display_name: "Cisco",
      is_host: true,
      is_admin: true,
      control_requested: false,
      ready_to_play: true,
      last_seen_ms: 1798740000000,
    });
    assert.equal(participant.clientId, "u1");
    assert.equal(participant.isHost, true);
    assert.equal(participant.isAdmin, true);
    assert.equal(participant.controlRequested, false);
    assert.equal(participant.readyToPlay, true);

    const viewer = mapAppwriteParticipantDoc({
      client_id: "u2",
      display_name: "Maya",
      is_host: false,
      is_admin: false,
      control_requested: true,
      ready_to_play: false,
      last_seen_ms: 1798740000000,
    });
    assert.equal(viewer.isAdmin, false);
    assert.equal(viewer.controlRequested, true);

    const message = mapAppwriteMessageDoc({
      $createdAt: "2026-12-31T18:01:00.000Z",
      party_code: "XY92KQ",
      client_id: "u1",
      display_name: "Cisco",
      body: "paused at 2:25",
      kind: "system",
      seq_id: 1798740060000123,
    });
    assert.equal(message.id, 1798740060000123);
    assert.equal(message.kind, "system");

    const progress = mapAppwriteProgressDoc({
      media_type: "movie",
      tmdb_id: 550,
      title: "Fight Club",
      position_sec: 320,
      duration_sec: 8340,
      updated_at_ms: 1798740000000,
    });
    assert.equal(progress.tmdbId, 550);
    assert.equal(progress.positionSec, 320);

    const fav = mapAppwriteFavoriteDoc({
      media_type: "movie",
      tmdb_id: 550,
      title: "Fight Club",
      vote_average: 8.4,
      release_year: "1999",
      created_at_ms: 1798740000000,
    });
    assert.equal(fav.voteAverage, 8.4);
    assert.equal(fav.releaseYear, "1999");
  });
});
