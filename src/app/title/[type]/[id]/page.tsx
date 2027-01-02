import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { TitleDetailClient } from "@/components/TitleDetailClient";
import { checkBeamCubeAvailability } from "@/lib/beamcube";
import {
  buildMediaSlug,
  buildTitleHref,
  parseMediaIdParam,
} from "@/lib/media-slug";
import { getMediaDetails, getSeasonEpisodes } from "@/lib/tmdb";
import type { MediaType } from "@/lib/types";

export const revalidate = 300;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ type: string; id: string }>;
}): Promise<Metadata> {
  const { type, id } = await params;
  if (type !== "movie" && type !== "tv") return {};
  const tmdbId = parseMediaIdParam(id);
  if (!tmdbId) return {};

  const details = await getMediaDetails(type, tmdbId).catch(() => null);
  if (!details) return {};

  const year = details.releaseYear ? ` (${details.releaseYear})` : "";
  const pageTitle = `${details.title}${year} | Contigo`;
  const description =
    details.overview?.slice(0, 160) ||
    `Watch ${details.title} together in sync on Contigo.`;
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

export default async function TitleDetailPage({
  params,
}: {
  params: Promise<{ type: string; id: string }>;
}) {
  const { type, id } = await params;
  if (type !== "movie" && type !== "tv") notFound();
  const tmdbId = parseMediaIdParam(id);
  if (!tmdbId) notFound();

  const mediaType: MediaType = type;

  const details = await getMediaDetails(mediaType, tmdbId).catch(() => null);
  if (details?.title) {
    const canonicalSlug = buildMediaSlug(tmdbId, details.title);
    if (id !== canonicalSlug) {
      redirect(buildTitleHref(mediaType, tmdbId, details.title));
    }
  }

  const [initialEpisodes, initialAvailability] = await Promise.all([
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
