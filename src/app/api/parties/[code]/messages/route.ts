import { NextResponse } from "next/server";
import {
  getPool,
  isDatabaseConfigured,
  mapMessageRow,
  normalizeRoomCode,
  notifyPartyEvent,
} from "@/lib/db";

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
  const text = String(body.body ?? "").trim().slice(0, 500);

  if (!code || !clientId || !text) {
    return NextResponse.json(
      { error: "code, clientId, and non-empty body are required" },
      { status: 400 }
    );
  }

  try {
    const pool = getPool();
    const res = await pool.query(
      `INSERT INTO public.party_messages (party_code, client_id, display_name, body, kind)
       VALUES ($1, $2, $3, $4, 'chat')
       RETURNING *`,
      [code, clientId, displayName, text]
    );
    const message = mapMessageRow(res.rows[0]);
    await notifyPartyEvent(code, { type: "message", message });
    return NextResponse.json({ message }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to send message",
      },
      { status: 500 }
    );
  }
}
