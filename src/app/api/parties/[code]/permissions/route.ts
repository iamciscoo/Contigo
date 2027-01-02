import { NextResponse } from "next/server";
import { normalizeRoomCode } from "@/lib/db";
import { isStorageConfigured, updateParticipantPermission } from "@/lib/store";
import type { PartyPermissionAction } from "@/lib/types";

const ALLOWED_ACTIONS = new Set<PartyPermissionAction>([
  "request",
  "grant",
  "revoke",
  "dismiss",
  "claim_host",
  "transfer_host",
]);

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
  if (!code) {
    return NextResponse.json({ error: "Invalid room code" }, { status: 400 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const action = String(body.action ?? "") as PartyPermissionAction;
  if (!ALLOWED_ACTIONS.has(action)) {
    return NextResponse.json(
      { error: "Unsupported permission action" },
      { status: 400 }
    );
  }

  const actorClientId = String(body.clientId ?? "").trim().slice(0, 80);
  const actorDisplayName =
    String(body.displayName ?? "Viewer").trim().slice(0, 32) || "Viewer";
  const targetClientId =
    typeof body.targetClientId === "string"
      ? body.targetClientId.trim().slice(0, 80)
      : undefined;

  if (!actorClientId) {
    return NextResponse.json(
      { error: "clientId is required" },
      { status: 400 }
    );
  }

  try {
    const result = await updateParticipantPermission({
      code,
      action,
      actorClientId,
      actorDisplayName,
      targetClientId,
    });
    if (result.notFound) {
      return NextResponse.json(
        { error: "Watch party not found" },
        { status: 404 }
      );
    }
    if (result.forbidden) {
      return NextResponse.json(
        {
          error:
            result.error ?? "Only the room host can manage admin permissions.",
        },
        { status: 403 }
      );
    }
    return NextResponse.json({
      ...(result.party ? { party: result.party } : {}),
      ...(result.serverNowMs ? { serverNowMs: result.serverNowMs } : {}),
      participants: result.participants ?? [],
      systemMessage: result.systemMessage ?? null,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to update permissions",
      },
      { status: 500 }
    );
  }
}
