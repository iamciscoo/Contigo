import {
  isDatabaseConfigured,
  normalizeRoomCode,
  subscribeLocalPartyEvents,
} from "@/lib/db";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(
  request: Request,
  context: { params: Promise<{ code: string }> }
) {
  if (!isDatabaseConfigured()) {
    return new Response("DATABASE_URL not configured", { status: 503 });
  }

  const { code: rawCode } = await context.params;
  const code = normalizeRoomCode(rawCode);
  if (!code) {
    return new Response("Invalid code", { status: 400 });
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (payload: string) => {
        try {
          controller.enqueue(encoder.encode(payload));
        } catch {
          // Stream closed.
        }
      };

      send(`event: connected\ndata: ${JSON.stringify({ code, serverNowMs: Date.now() })}\n\n`);

      const unsubscribe = await subscribeLocalPartyEvents(code, (event) => {
        send(`data: ${JSON.stringify(event)}\n\n`);
      });

      const keepAlive = setInterval(() => {
        send(`: ping ${Date.now()}\n\n`);
      }, 20_000);

      request.signal.addEventListener("abort", () => {
        clearInterval(keepAlive);
        unsubscribe();
        try {
          controller.close();
        } catch {
          // Already closed.
        }
      });
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
