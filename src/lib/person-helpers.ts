import type { PersonCreditItem } from "./types";

function parseIsoDateParts(
  iso: string | null | undefined
): { y: number; m: number; d: number } | null {
  if (!iso) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (!y || m < 1 || m > 12 || d < 1 || d > 31) return null;
  return { y, m, d };
}

export function computePersonAge(
  birthday: string | null | undefined,
  deathday: string | null | undefined,
  now: Date = new Date()
): number | null {
  const born = parseIsoDateParts(birthday);
  if (!born) return null;
  const end = parseIsoDateParts(deathday) ?? {
    y: now.getUTCFullYear(),
    m: now.getUTCMonth() + 1,
    d: now.getUTCDate(),
  };
  let age = end.y - born.y;
  if (end.m < born.m || (end.m === born.m && end.d < born.d)) {
    age -= 1;
  }
  return age >= 0 && age <= 130 ? age : null;
}

export function dedupeAndSortPersonCredits(
  credits: PersonCreditItem[],
  sortBy: "popular" | "newest" = "popular"
): PersonCreditItem[] {
  const byKey = new Map<string, PersonCreditItem>();
  for (const credit of credits) {
    const key = `${credit.mediaType}:${credit.id}`;
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, credit);
      continue;
    }
    const mergedCharacter =
      prev.character && credit.character && prev.character !== credit.character
        ? `${prev.character}, ${credit.character}`.slice(0, 120)
        : prev.character || credit.character;
    byKey.set(key, {
      ...prev,
      character: mergedCharacter,
      popularity: Math.max(prev.popularity, credit.popularity),
      posterPath: prev.posterPath ?? credit.posterPath,
      backdropPath: prev.backdropPath ?? credit.backdropPath,
      releaseDate: prev.releaseDate || credit.releaseDate,
      releaseYear: prev.releaseYear || credit.releaseYear,
    });
  }

  const list = Array.from(byKey.values());
  if (sortBy === "newest") {
    list.sort((a, b) => {
      const dateCmp = (b.releaseDate || "").localeCompare(a.releaseDate || "");
      if (dateCmp !== 0) return dateCmp;
      return b.popularity - a.popularity;
    });
  } else {
    list.sort((a, b) => {
      if (b.popularity !== a.popularity) return b.popularity - a.popularity;
      return b.voteAverage - a.voteAverage;
    });
  }
  return list;
}
