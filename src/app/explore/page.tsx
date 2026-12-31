import { ExploreClient } from "@/components/ExploreClient";
import {
  discoverCatalog,
  FEATURED_CATEGORIES,
  isTmdbConfigured,
  searchTmdb,
} from "@/lib/tmdb";
import type { MediaType } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function ExplorePage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; type?: string; genre?: string }>;
}) {
  const params = await searchParams;
  const query = (params.q ?? "").trim();
  const mediaType: MediaType = params.type === "tv" ? "tv" : "movie";
  const parsedGenre = Number(params.genre);
  const genreId =
    Number.isInteger(parsedGenre) && parsedGenre > 0 ? parsedGenre : undefined;

  const configured = isTmdbConfigured();
  const initialItems = configured
    ? query
      ? await searchTmdb(query).catch(() => [])
      : await discoverCatalog({ mediaType, genreId }).catch(() => [])
    : [];

  return (
    <ExploreClient
      configured={configured}
      initialQuery={query}
      initialType={mediaType}
      initialGenreId={genreId}
      initialItems={initialItems}
      genres={FEATURED_CATEGORIES}
    />
  );
}
