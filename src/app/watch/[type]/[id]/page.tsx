import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { WatchSoloClient } from "@/components/WatchSoloClient";
import { checkBeamCubeAvailability } from "@/lib/beamcube";
import {
  buildMediaSlug,
  buildWatchHref,
  parseMediaIdParam,
} from "@/lib/media-slug";
import { getMediaDetails, getSeasonEpisodes } from "@/lib/tmdb";
import type { MediaType } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ type: string; id: string }>;
  searchParams: Promise<{ s?: string; e?: string }>;
}): Promise<Metadata> {
  const { type, id } = await params;
  if (type !== "movie" && type !== "tv") return {};
  const tmdbId = parseMediaIdParam(id);
  if (!tmdbId) return {};

  const details = await getMediaDetails(type, tmdbId).catch(() => null);
  if (!details) return {};

  const qs = await searchParams;
  const s = Math.max(1, Math.trunc(Number(qs.s ?? 1) || 1));
  const e = Math.max(1, Math.trunc(Number(qs.e ?? 1) || 1));
  const epSuffix = type === "tv" ? ` S${s}E${e}` : "";
  const pageTitle = `Watch ${details.title}${epSuffix} | Contigo`;
  const description =
    details.overview?.slice(0, 160) ||
    `Stream ${details.title} solo or start a Watch Party on Contigo.`;
  const ogImage = details.backdropPath
    ? `https://image.tmdb.org/t/p/w780${details.backdropPath}`
    : undefined;

  return {
    title: pageTitle,
    description,
    openGraph: {
      title: pageTitle,
      description,
      images: ogImage ? [{ url: ogImage }] : undefined,
    },
  };
}

export default async function WatchSoloPage({
  params,
  searchParams,
}: {
  params: Promise<{ type: string; id: string }>;
  searchParams: Promise<{ s?: string; e?: string; t?: string }>;
}) {
  const { type, id } = await params;
  if (type !== "movie" && type !== "tv") notFound();
  const tmdbId = parseMediaIdParam(id);
  if (!tmdbId) notFound();

  const qs = await searchParams;
  const mediaType: MediaType = type;
  const season = Math.max(1, Math.trunc(Number(qs.s ?? 1) || 1));
  const episode = Math.max(1, Math.trunc(Number(qs.e ?? 1) || 1));
  const startSec = Math.max(0, Math.floor(Number(qs.t ?? 0) || 0));

  const details = await getMediaDetails(mediaType, tmdbId).catch(() => null);
  if (details?.title) {
    const canonicalSlug = buildMediaSlug(tmdbId, details.title);
    if (id !== canonicalSlug) {
      redirect(
        buildWatchHref(mediaType, tmdbId, details.title, {
          season: mediaType === "tv" ? season : undefined,
          episode: mediaType === "tv" ? episode : undefined,
          startSec: startSec > 0 ? startSec : undefined,
        })
      );
    }
  }

  const [initialEpisodes, initialAvailability] = await Promise.all([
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
