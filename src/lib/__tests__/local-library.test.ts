import assert from "node:assert/strict";
import test from "node:test";
import {
  buildContinueWatchHref,
  removeLocalProgressList,
  toggleLocalFavoriteList,
  upsertLocalProgressList,
} from "../local-library.ts";

test("upsertLocalProgressList moves updated title to front and preserves artwork/duration", () => {
  const first = upsertLocalProgressList([], {
    mediaType: "movie",
    tmdbId: 550,
    title: "Fight Club",
    backdropPath: "/bg.jpg",
    posterPath: "/poster.jpg",
    season: 1,
    episode: 1,
    positionSec: 120,
    durationSec: 8300,
    updatedAt: "2026-12-31T10:00:00.000Z",
  });
  const second = upsertLocalProgressList(first, {
    mediaType: "tv",
    tmdbId: 1396,
    title: "Breaking Bad",
    backdropPath: "/bb.jpg",
    posterPath: "/bbp.jpg",
    season: 1,
    episode: 2,
    positionSec: 600,
    durationSec: 2900,
    updatedAt: "2026-12-31T11:00:00.000Z",
  });
  // Updating Fight Club without artwork/duration preserves earlier values and bubbles it to index 0.
  const updated = upsertLocalProgressList(second, {
    mediaType: "movie",
    tmdbId: 550,
    title: "Fight Club",
    backdropPath: null,
    posterPath: null,
    season: 1,
    episode: 1,
    positionSec: 450,
    durationSec: 0,
    updatedAt: "2026-12-31T12:00:00.000Z",
  });

  assert.equal(updated.length, 2);
  assert.equal(updated[0].tmdbId, 550);
  assert.equal(updated[0].positionSec, 450);
  assert.equal(updated[0].durationSec, 8300);
  assert.equal(updated[0].backdropPath, "/bg.jpg");

  const afterRemove = removeLocalProgressList(updated, "movie", 550);
  assert.equal(afterRemove.length, 1);
  assert.equal(afterRemove[0].tmdbId, 1396);
});

test("toggleLocalFavoriteList adds and removes titles idempotently", () => {
  const added = toggleLocalFavoriteList([], {
    mediaType: "movie",
    tmdbId: 550,
    title: "Fight Club",
    posterPath: "/p.jpg",
    backdropPath: "/b.jpg",
    voteAverage: 8.4,
    releaseYear: "1999",
  });
  assert.equal(added.favorited, true);
  assert.equal(added.items.length, 1);

  const removed = toggleLocalFavoriteList(added.items, {
    mediaType: "movie",
    tmdbId: 550,
    title: "Fight Club",
    posterPath: "/p.jpg",
    backdropPath: "/b.jpg",
    voteAverage: 8.4,
    releaseYear: "1999",
  });
  assert.equal(removed.favorited, false);
  assert.equal(removed.items.length, 0);
});

test("buildContinueWatchHref routes movies and series to Solo Mode with saved position", () => {
  assert.equal(
    buildContinueWatchHref({
      mediaType: "movie",
      tmdbId: 550,
      season: 1,
      episode: 1,
      positionSec: 1245.8,
    }),
    "/watch/movie/550?t=1245"
  );
  assert.equal(
    buildContinueWatchHref({
      mediaType: "movie",
      tmdbId: 550,
      season: 1,
      episode: 1,
      positionSec: 0,
    }),
    "/watch/movie/550"
  );
  assert.equal(
    buildContinueWatchHref({
      mediaType: "tv",
      tmdbId: 1396,
      season: 2,
      episode: 4,
      positionSec: 890,
    }),
    "/watch/tv/1396?s=2&e=4&t=890"
  );
});
