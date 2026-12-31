import { WatchPartyRoom } from "@/components/WatchPartyRoom";
import {
  getActiveParticipants,
  getPool,
  isDatabaseConfigured,
  mapMessageRow,
  mapPartyRow,
  normalizeRoomCode,
} from "@/lib/db";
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
  if (code && isDatabaseConfigured()) {
    try {
      const pool = getPool();
      const partyRes = await pool.query(
        "SELECT * FROM public.parties WHERE code = $1",
        [code]
      );
      if (partyRes.rowCount && partyRes.rowCount > 0) {
        const [participants, msgRes] = await Promise.all([
          getActiveParticipants(code),
          pool.query(
            `SELECT * FROM (
               SELECT * FROM public.party_messages
               WHERE party_code = $1
               ORDER BY id DESC
               LIMIT 60
             ) sub
             ORDER BY id ASC`,
            [code]
          ),
        ]);
        initialSnapshot = {
          party: mapPartyRow(partyRes.rows[0]),
          participants,
          messages: msgRes.rows.map(mapMessageRow),
          serverNowMs: Date.now(),
        };
      }
    } catch {
      initialSnapshot = null;
    }
  }

  return <WatchPartyRoom code={code} initialSnapshot={initialSnapshot} />;
}
