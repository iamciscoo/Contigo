import { WatchPartyRoom } from "@/components/WatchPartyRoom";
import { normalizeRoomCode } from "@/lib/db";
import { getPartySnapshot, isStorageConfigured } from "@/lib/store";
import type { PartySnapshotResponse } from "@/lib/types";

export const dynamic = "force-dynamic";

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
