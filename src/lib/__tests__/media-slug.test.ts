import assert from "node:assert/strict";
import test from "node:test";
import {
  buildMediaSlug,
  buildPersonHref,
  buildTitleHref,
  buildWatchHref,
  extractMediaFromUrlPath,
  parseMediaIdParam,
  slugifyTitle,
} from "../media-slug.ts";

test("slugifyTitle normalizes unicode, punctuation, and length cleanly", () => {
  assert.equal(slugifyTitle("Avengers: Doomsday"), "avengers-doomsday");
  assert.equal(slugifyTitle("Amélie & Friends!"), "amelie-friends");
  assert.equal(slugifyTitle(""), "");
  assert.equal(slugifyTitle(null), "");
});

test("buildMediaSlug and parseMediaIdParam handle bare IDs and slugged URLs", () => {
  assert.equal(buildMediaSlug(1003596, "Avengers: Doomsday"), "1003596-avengers-doomsday");
  assert.equal(buildMediaSlug(1003596, null), "1003596");
  assert.equal(parseMediaIdParam("1003596"), 1003596);
  assert.equal(parseMediaIdParam("1003596-avengers-doomsday"), 1003596);
  assert.equal(parseMediaIdParam("123abc"), null);
  assert.equal(parseMediaIdParam("0"), null);
  assert.equal(parseMediaIdParam("-55"), null);
});

test("href builders include readable slugs and query parameters", () => {
  assert.equal(
    buildTitleHref("movie", 1260649, "Sinners"),
    "/title/movie/1260649-sinners"
  );
  assert.equal(
    buildWatchHref("tv", 34524, "Teen Wolf", { season: 2, episode: 5, startSec: 94.9 }),
    "/watch/tv/34524-teen-wolf?s=2&e=5&t=94"
  );
  assert.equal(
    buildPersonHref(3223, "Robert Downey Jr."),
    "/person/3223-robert-downey-jr"
  );
});

test("extractMediaFromUrlPath parses both legacy bare-ID and slugged Umami paths", () => {
  assert.deepEqual(extractMediaFromUrlPath("/watch/movie/1003596"), {
    kind: "watch",
    mediaType: "movie",
    tmdbId: 1003596,
  });
  assert.deepEqual(
    extractMediaFromUrlPath("/title/tv/34524-teen-wolf?s=1&e=2"),
    {
      kind: "title",
      mediaType: "tv",
      tmdbId: 34524,
    }
  );
  assert.equal(extractMediaFromUrlPath("/explore"), null);
  assert.equal(extractMediaFromUrlPath("/watch/anime/123"), null);
});
