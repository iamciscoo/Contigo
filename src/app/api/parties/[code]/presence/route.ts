import { NextResponse } from "next/server";
import {
  getActiveParticipants,
  getPool,
  isDatabaseConfigured,
  mapMessageRow,
  mapPartyRow,
  normalizeRoomCode,
  notifyPartyEvent,
} from "@/lib/db";
import { evaluateReadyGate } from "@/lib/sync";

export async function POST(
  request: Request,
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
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const clientId = String(body.clientId ?? "").trim().slice(0, 80);
  const displayName =
    String(body.displayName ?? "Viewer").trim().slice(0, 32) || "Viewer";
  const announce = Boolean(body.announce);

  if (!code || !clientId) {
    return NextResponse.json(
      { error: "code and clientId are required" },
      { status: 400 }
    );
  }

  try {
    const pool = getPool();
    const partyRes = await pool.query(
      "SELECT host_client_id FROM public.parties WHERE code = $1",
      [code]
    );
    if (partyRes.rowCount === 0) {
      return NextResponse.json(
        { error: "Watch party not found" },
        { status: 404 }
      );
    }

    const isHost = partyRes.rows[0].host_client_id === clientId;

    await pool.query(
      `INSERT INTO public.party_participants (party_code, client_id, display_name, is_host, ready_to_play, last_seen_at)
       VALUES ($1, $2, $3, $4, false, now())
       ON CONFLICT (party_code, client_id)
       DO UPDATE SET display_name = excluded.display_name, last_seen_at = now()`,
      [code, clientId, displayName, isHost]
    );

    const participants = await getActiveParticipants(code);
    if (announce) {
      await notifyPartyEvent(code, { type: "presence", participants });
    }

    return NextResponse.json({ participants, serverNowMs: Date.now() });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to update presence",
      },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ code: string }> }
) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ ok: false }, { status: 503 });
  }

  const { code: rawCode } = await context.params;
  const code = normalizeRoomCode(rawCode);
  const { searchParams } = new URL(request.url);
  const clientId = (searchParams.get("clientId") ?? "").trim().slice(0, 80);

  if (!code || !clientId) {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  try {
    const pool = getPool();
    await pool.query(
      "DELETE FROM public.party_participants WHERE party_code = $1 AND client_id = $2",
      [code, clientId]
    );
    const participants = await getActiveParticipants(code);
    await notifyPartyEvent(code, { type: "presence", participants });

    // If remaining viewers were already ready and waiting on the departing viewer, start automatically.
    const partyRes = await pool.query(
      "SELECT * FROM public.parties WHERE code = $1",
      [code]
    );
    if (partyRes.rowCount && partyRes.rowCount > 0) {
      const current = mapPartyRow(partyRes.rows[0]);
      const gate = evaluateReadyGate(participants);
      if (!current.started && gate.allReady) {
        const serverNowMs = Date.now();
        const upd = await pool.query(
          `UPDATE public.parties
           SET started = true, is_playing = true, state_updated_at = $2, revision = revision + 1
           WHERE code = $1
           RETURNING *`,
          [code, serverNowMs]
        );
        const startedParty = mapPartyRow(upd.rows[0]);
        const msgRes = await pool.query(
          `INSERT INTO public.party_messages (party_code, client_id, display_name, body, kind)
           VALUES ($1, 'system', 'Contigo', 'All remaining viewers are ready. Starting together!', 'system')
           RETURNING *`,
          [code]
        );
        await notifyPartyEvent(code, {
          type: "state",
          party: startedParty,
          participants,
          serverNowMs,
        });
        await notifyPartyEvent(code, {
          type: "message",
          message: mapMessageRow(msgRes.rows[0]),
        });
      }
    }

    return NextResponse.json({ ok: true, participants });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
