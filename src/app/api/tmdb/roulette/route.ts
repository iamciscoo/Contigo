import { NextResponse } from "next/server";
import { checkBeamCubeAvailability } from "@/lib/beamcube";
import {
  getRouletteCandidates,
  isTmdbConfigured,
  type RouletteMood,
} from "@/lib/tmdb";
import type { MediaItem } from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const VALID_MOODS = new Set<RouletteMood>([
  "date_night",
  "comedy",
  "thriller",
  "series_binge",
]);

function shuffle<T>(list: T[]): T[] {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export async function GET(request: Request) {
  if (!isTmdbConfigured()) {
    return NextResponse.json(
      { error: "TMDB API is not configured." },
      { status: 503 }
    );
  }

  const { searchParams } = new URL(request.url);
  const rawMood = (searchParams.get("mood") ?? "date_night") as RouletteMood;
  const mood: RouletteMood = VALID_MOODS.has(rawMood) ? rawMood : "date_night";

  const excludeSet = new Set(
    (searchParams.get("exclude") ?? "")
      .split(",")
      .map((s) => Number.parseInt(s.trim(), 10))
      .filter((n) => Number.isInteger(n) && n > 0)
  );

  const candidates = await getRouletteCandidates(mood);
  const freshPool = candidates.filter((c) => !excludeSet.has(c.id));
  const pool = shuffle(freshPool.length >= 3 ? freshPool : candidates);

  // Check BeamCube availability in parallel on 6 shuffled candidates to return 3 playable picks.
  const batch = pool.slice(0, 6);
  const checked = await Promise.all(
    batch.map(async (item) => {
      const avail = await checkBeamCubeAvailability(
        item.mediaType,
        item.id,
        1,
        1
      );
      return {
        item,
        playable: Boolean(avail.available),
        quality: avail.quality ?? null,
      };
    })
  );

  const playableFirst = [
    ...checked.filter((c) => c.playable),
    ...checked.filter((c) => !c.playable),
  ].slice(0, 3);

  const picks: Array<MediaItem & { playable: boolean; quality: string | null }> =
    playableFirst.map((entry) => ({
      ...entry.item,
      playable: entry.playable,
      quality: entry.quality,
    }));

  return NextResponse.json({ mood, picks });
}
