import assert from "node:assert/strict";
import test from "node:test";
import {
  computePersonAge,
  dedupeAndSortPersonCredits,
} from "../person-helpers.ts";
import type { PersonCreditItem } from "../types.ts";

test("computePersonAge computes exact current age and age at death", () => {
  const refDate = new Date("2026-06-15T00:00:00Z");
  assert.equal(computePersonAge("1965-04-04", null, refDate), 61);
  assert.equal(computePersonAge("1965-12-01", null, refDate), 60);
  assert.equal(computePersonAge("1976-11-29", "2020-08-28", refDate), 43);
  assert.equal(computePersonAge(null, null, refDate), null);
});

test("dedupeAndSortPersonCredits merges duplicate roles and sorts cleanly", () => {
  const raw: PersonCreditItem[] = [
    {
      id: 299534,
      mediaType: "movie",
      title: "Avengers: Endgame",
      overview: "",
      posterPath: "/p1.jpg",
      backdropPath: "/b1.jpg",
      releaseYear: "2019",
      releaseDate: "2019-04-24",
      voteAverage: 8.3,
      genreIds: [28],
      character: "Tony Stark",
      popularity: 180,
    },
    {
      id: 299534,
      mediaType: "movie",
      title: "Avengers: Endgame",
      overview: "",
      posterPath: null,
      backdropPath: null,
      releaseYear: "2019",
      releaseDate: "2019-04-24",
      voteAverage: 8.3,
      genreIds: [28],
      character: "Iron Man",
      popularity: 120,
    },
    {
      id: 872585,
      mediaType: "movie",
      title: "Oppenheimer",
      overview: "",
      posterPath: "/p2.jpg",
      backdropPath: "/b2.jpg",
      releaseYear: "2023",
      releaseDate: "2023-07-19",
      voteAverage: 8.1,
      genreIds: [18],
      character: "Lewis Strauss",
      popularity: 140,
    },
  ];

  const byPop = dedupeAndSortPersonCredits(raw, "popular");
  assert.equal(byPop.length, 2);
  assert.equal(byPop[0].id, 299534);
  assert.equal(byPop[0].character, "Tony Stark, Iron Man");

  const byNewest = dedupeAndSortPersonCredits(raw, "newest");
  assert.equal(byNewest[0].id, 872585);
});
