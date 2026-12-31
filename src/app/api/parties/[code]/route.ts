import { NextResponse } from "next/server";
import { normalizeRoomCode } from "@/lib/db";
import { getPartySnapshot, isStorageConfigured } from "@/lib/store";

export async function GET(
  _request: Request,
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
  if (!code) {
    return NextResponse.json({ error: "Invalid room code" }, { status: 400 });
  }

  try {
    const snapshot = await getPartySnapshot(code);
    if (!snapshot) {
      return NextResponse.json(
        { error: "Watch party not found" },
        { status: 404 }
      );
    }
    return NextResponse.json(snapshot);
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
