import { ExploreClient } from "@/components/ExploreClient";
import {
  discoverCatalog,
  FEATURED_CATEGORIES,
  getWatchProviders,
  isTmdbConfigured,
  searchTmdbPage,
} from "@/lib/tmdb";
import type { MediaType, PersonSearchResult } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function ExplorePage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    type?: string;
    genre?: string;
    provider?: string;
  }>;
}) {
  const params = await searchParams;
  const query = (params.q ?? "").trim();
  const mediaType: MediaType = params.type === "tv" ? "tv" : "movie";
  const parsedGenre = Number(params.genre);
  const genreId =
    Number.isInteger(parsedGenre) && parsedGenre > 0 ? parsedGenre : undefined;
  const parsedProvider = Number(params.provider);
  const providerId =
    Number.isInteger(parsedProvider) && parsedProvider > 0
      ? parsedProvider
      : undefined;

  const configured = isTmdbConfigured();
  let initialPeople: PersonSearchResult[] = [];
  const [initialItems, providers] = configured
    ? await Promise.all([
        query
          ? searchTmdbPage(query)
              .then((res) => {
                initialPeople = res.people;
                return res.results;
              })
              .catch(() => [])
          : discoverCatalog({ mediaType, genreId, providerId }).catch(() => []),
        getWatchProviders(),
      ])
    : [[], []];

  return (
    <ExploreClient
      configured={configured}
      initialQuery={query}
      initialType={mediaType}
      initialGenreId={genreId}
      initialProviderId={providerId}
      initialItems={initialItems}
      initialPeople={initialPeople}
      genres={FEATURED_CATEGORIES}
      providers={providers}
    />
  );
}
