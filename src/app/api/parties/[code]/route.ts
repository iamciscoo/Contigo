import { NextResponse } from "next/server";
import {
  getActiveParticipants,
  getPool,
  isDatabaseConfigured,
  mapMessageRow,
  mapPartyRow,
  normalizeRoomCode,
} from "@/lib/db";

export async function GET(
  _request: Request,
  context: { params: Promise<{ code: string }> }
) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: "DATABASE_URL is not configured." },
      { status: 503 }
    );
  }

  const { code: rawCode } = await context.params;
  const code = normalizeRoomCode(rawCode);
  if (!code) {
    return NextResponse.json({ error: "Invalid room code" }, { status: 400 });
  }

  try {
    const pool = getPool();
    const partyRes = await pool.query(
      "SELECT * FROM public.parties WHERE code = $1",
      [code]
    );
    if (partyRes.rowCount === 0) {
      return NextResponse.json(
        { error: "Watch party not found" },
        { status: 404 }
      );
    }

    const [participants, messagesRes] = await Promise.all([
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

    return NextResponse.json({
      party: mapPartyRow(partyRes.rows[0]),
      participants,
      messages: messagesRes.rows.map(mapMessageRow),
      serverNowMs: Date.now(),
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to load watch party",
      },
      { status: 500 }
    );
  }
}
