import assert from "node:assert/strict";
import test from "node:test";
import {
  hasCustomDisplayName,
  isDefaultDisplayName,
  mergeUniqueMediaItems,
} from "../catalog-helpers.ts";
import type { MediaItem } from "../types.ts";

test("isDefaultDisplayName identifies generated Viewer numbers and blank names", () => {
  assert.equal(isDefaultDisplayName(""), true);
  assert.equal(isDefaultDisplayName("   "), true);
  assert.equal(isDefaultDisplayName("Guest"), true);
  assert.equal(isDefaultDisplayName("Viewer 644"), true);
  assert.equal(isDefaultDisplayName("viewer 102"), true);
  assert.equal(isDefaultDisplayName("Cisco"), false);
  assert.equal(isDefaultDisplayName("Maya & Alex"), false);
});

test("hasCustomDisplayName requires a non-default user-provided name", () => {
  assert.equal(
    hasCustomDisplayName({ displayName: "Viewer 644", nameCustomized: false }),
    false
  );
  assert.equal(
    hasCustomDisplayName({ displayName: "Viewer 644", nameCustomized: true }),
    false
  );
  assert.equal(
    hasCustomDisplayName({ displayName: "Cisco", nameCustomized: true }),
    true
  );
  assert.equal(
    hasCustomDisplayName({ displayName: "Maya", nameCustomized: false }),
    true
  );
});

test("mergeUniqueMediaItems appends only unseen items and preserves order", () => {
  const make = (id: number, mediaType: "movie" | "tv" = "movie"): MediaItem => ({
    id,
    mediaType,
    title: `Title ${id}`,
    overview: "",
    posterPath: null,
    backdropPath: null,
    releaseYear: "2026",
    voteAverage: 7.5,
    genreIds: [],
  });

  const base = [make(1), make(2), make(1, "tv")];
  const merged = mergeUniqueMediaItems(base, [make(2), make(3), make(1, "tv"), make(4)]);
  assert.deepEqual(
    merged.map((i) => `${i.mediaType}:${i.id}`),
    ["movie:1", "movie:2", "tv:1", "movie:3", "movie:4"]
  );
  // Returns original array reference when all incoming items are duplicates.
  assert.equal(mergeUniqueMediaItems(base, [make(1), make(2)]), base);
});
