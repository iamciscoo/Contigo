import type { Metadata } from "next";
import { WatchPartyRoom } from "@/components/WatchPartyRoom";
import { normalizeRoomCode } from "@/lib/db";
import { getPartySnapshot, isStorageConfigured } from "@/lib/store";
import type { PartySnapshotResponse } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ code: string }>;
}): Promise<Metadata> {
  const { code: rawCode } = await params;
  const code = normalizeRoomCode(rawCode);
  if (!code || !isStorageConfigured()) {
    return { title: "Watch Party | Contigo" };
  }
  try {
    const snapshot = await getPartySnapshot(code);
    if (snapshot?.party?.title) {
      const title = `Watch Party: ${snapshot.party.title} | Contigo`;
      const ogImage = snapshot.party.backdropPath
        ? `https://image.tmdb.org/t/p/w780${snapshot.party.backdropPath}`
        : undefined;
      return {
        title,
        description: `Join ${snapshot.party.hostName}'s synchronized Watch Party for ${snapshot.party.title} on Contigo.`,
        openGraph: {
          title,
          description: `Join room ${code} to watch ${snapshot.party.title} together in sync.`,
          images: ogImage ? [{ url: ogImage }] : undefined,
        },
      };
    }
  } catch {
    // Fall through to default metadata.
  }
  return { title: `Watch Party ${code} | Contigo` };
}

export default async function PartyRoomPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code: rawCode } = await params;
  const code = normalizeRoomCode(rawCode);

  let initialSnapshot: PartySnapshotResponse | null = null;
  if (code && isStorageConfigured()) {
    try {
      initialSnapshot = await getPartySnapshot(code);
    } catch {
      initialSnapshot = null;
    }
  }

  return <WatchPartyRoom code={code} initialSnapshot={initialSnapshot} />;
}
