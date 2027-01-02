import crypto from "node:crypto";
import { NextResponse } from "next/server";
import {
  isDatabaseConfigured,
  normalizeRoomCode,
  notifyPartyEvent,
} from "@/lib/db";
import type { PartyReaction } from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const ALLOWED_EMOJIS = new Set(["❤️", "😂", "😱", "🔥", "😭", "👏"]);
const reactionCooldown = new Map<string, number>();

export async function POST(
  request: Request,
  context: { params: Promise<{ code: string }> }
) {
  const { code: rawCode } = await context.params;
  const code = normalizeRoomCode(rawCode);
  if (!code) {
    return NextResponse.json({ error: "Invalid room code." }, { status: 400 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const emoji = typeof body.emoji === "string" ? body.emoji.trim() : "";
  if (!ALLOWED_EMOJIS.has(emoji)) {
    return NextResponse.json({ error: "Unsupported reaction." }, { status: 400 });
  }

  const clientId =
    typeof body.clientId === "string" && body.clientId.trim()
      ? body.clientId.trim().slice(0, 64)
      : "guest";
  const senderName =
    typeof body.displayName === "string" && body.displayName.trim()
      ? body.displayName.trim().slice(0, 32)
      : "Viewer";
  const clientReactionId =
    typeof body.id === "string" && body.id.trim()
      ? body.id.trim().slice(0, 48)
      : crypto.randomUUID();

  // Lightweight in-memory flood guard (1 reaction per 350ms per participant).
  const key = `${code}:${clientId}`;
  const now = Date.now();
  const prev = reactionCooldown.get(key) ?? 0;
  if (now - prev < 350) {
    return NextResponse.json({ ok: true, throttled: true });
  }
  if (reactionCooldown.size > 500) {
    const oldest = reactionCooldown.keys().next().value;
    if (oldest) reactionCooldown.delete(oldest);
  }
  reactionCooldown.set(key, now);

  const reaction: PartyReaction = {
    id: clientReactionId,
    emoji,
    senderName,
    clientId,
    createdAtMs: now,
  };

  if (isDatabaseConfigured()) {
    try {
      await notifyPartyEvent(code, { type: "reaction", reaction });
    } catch {
      // Ephemeral reaction delivery failure must not break playback.
    }
  }

  return NextResponse.json({ ok: true, reaction });
}
