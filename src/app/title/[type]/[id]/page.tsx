import { notFound } from "next/navigation";
import { TitleDetailClient } from "@/components/TitleDetailClient";
import { checkBeamCubeAvailability } from "@/lib/beamcube";
import { getMediaDetails, getSeasonEpisodes } from "@/lib/tmdb";
import type { MediaType } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function TitleDetailPage({
  params,
}: {
  params: Promise<{ type: string; id: string }>;
}) {
  const { type, id } = await params;
  if (type !== "movie" && type !== "tv") notFound();
  const tmdbId = Number(id);
  if (!Number.isInteger(tmdbId) || tmdbId <= 0) notFound();

  const mediaType: MediaType = type;

  const [details, initialEpisodes, initialAvailability] = await Promise.all([
    getMediaDetails(mediaType, tmdbId).catch(() => null),
    mediaType === "tv" ? getSeasonEpisodes(tmdbId, 1).catch(() => []) : Promise.resolve([]),
    checkBeamCubeAvailability(mediaType, tmdbId, 1, 1),
  ]);

  return (
    <TitleDetailClient
      mediaType={mediaType}
      tmdbId={tmdbId}
      details={details}
      initialEpisodes={initialEpisodes}
      initialAvailability={initialAvailability}
    />
  );
}
