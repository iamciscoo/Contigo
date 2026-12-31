import { NextResponse } from "next/server";
import { normalizeRoomCode } from "@/lib/db";
import { createPartyMessage, isStorageConfigured } from "@/lib/store";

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
  const text = String(body.body ?? "").trim().slice(0, 500);

  if (!code || !clientId || !text) {
    return NextResponse.json(
      { error: "code, clientId, and non-empty body are required" },
      { status: 400 }
    );
  }

  try {
    const message = await createPartyMessage({
      code,
      clientId,
      displayName,
      body: text,
    });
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
