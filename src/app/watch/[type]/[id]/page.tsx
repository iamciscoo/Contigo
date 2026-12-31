import { notFound } from "next/navigation";
import { WatchSoloClient } from "@/components/WatchSoloClient";
import { checkBeamCubeAvailability } from "@/lib/beamcube";
import { getMediaDetails, getSeasonEpisodes } from "@/lib/tmdb";
import type { MediaType } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function WatchSoloPage({
  params,
  searchParams,
}: {
  params: Promise<{ type: string; id: string }>;
  searchParams: Promise<{ s?: string; e?: string; t?: string }>;
}) {
  const { type, id } = await params;
  if (type !== "movie" && type !== "tv") notFound();
  const tmdbId = Number(id);
  if (!Number.isInteger(tmdbId) || tmdbId <= 0) notFound();

  const qs = await searchParams;
  const mediaType: MediaType = type;
  const season = Math.max(1, Math.trunc(Number(qs.s ?? 1) || 1));
  const episode = Math.max(1, Math.trunc(Number(qs.e ?? 1) || 1));
  const startSec = Math.max(0, Math.floor(Number(qs.t ?? 0) || 0));

  const [details, initialEpisodes, initialAvailability] = await Promise.all([
    getMediaDetails(mediaType, tmdbId).catch(() => null),
    mediaType === "tv"
      ? getSeasonEpisodes(tmdbId, season).catch(() => [])
      : Promise.resolve([]),
    checkBeamCubeAvailability(mediaType, tmdbId, season, episode),
  ]);

  return (
    <WatchSoloClient
      mediaType={mediaType}
      tmdbId={tmdbId}
      initialSeason={season}
      initialEpisode={episode}
      initialStartSec={startSec}
      details={details}
      initialEpisodes={initialEpisodes}
      initialAvailability={initialAvailability}
    />
  );
}
