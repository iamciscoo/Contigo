import { NextResponse } from "next/server";
import { normalizeRoomCode } from "@/lib/db";
import {
  heartbeatPresence,
  isStorageConfigured,
  removePresence,
} from "@/lib/store";

export async function POST(
  request: Request,
  context: { params: Promise<{ code: string }> }
) {
  if (!isStorageConfigured()) {
    return NextResponse.json(
      { error: "Storage backend is not configured." },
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
    const result = await heartbeatPresence({
      code,
      clientId,
      displayName,
      announce,
    });
    if (result.notFound) {
      return NextResponse.json(
        { error: "Watch party not found" },
        { status: 404 }
      );
    }
    return NextResponse.json({
      ...(result.participants ? { participants: result.participants } : {}),
      serverNowMs: Date.now(),
    });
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
  if (!isStorageConfigured()) {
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
    const result = await removePresence({ code, clientId });
    return NextResponse.json({ ok: true, participants: result.participants });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
