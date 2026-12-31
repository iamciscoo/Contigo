"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Crown, PaperPlaneRight, UsersThree } from "@phosphor-icons/react";
import type { PartyMessage, PartyParticipant } from "@/lib/types";

interface PartyChatPanelProps {
  participants: PartyParticipant[];
  messages: PartyMessage[];
  currentClientId: string;
  onSendMessage: (text: string) => Promise<void>;
}

export function PartyChatPanel({
  participants,
  messages,
  currentClientId,
  onSendMessage,
}: PartyChatPanelProps) {
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!draft.trim() || sending) return;
    setSending(true);
    const text = draft;
    setDraft("");
    try {
      await onSendMessage(text);
    } finally {
      setSending(false);
    }
  }

  return (
    <aside className="flex h-[520px] flex-col overflow-hidden rounded-[22px] border border-white/[0.07] bg-[#0f1a24] xl:sticky xl:top-[92px] xl:h-[calc(100dvh-205px)] xl:min-h-[480px]">
      {/* Participants header */}
      <div className="border-b border-white/[0.06] p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <UsersThree size={17} weight="fill" className="text-[#2bf0e3]" />
            <h2 className="text-sm font-semibold text-white">
              In This Party ({participants.length})
            </h2>
          </div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#2bf0e3]">
            <span className="h-2 w-2 rounded-full bg-[#2bf0e3]" />
            Live
          </span>
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {participants.map((p) => (
            <span
              key={p.clientId}
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
                p.clientId === currentClientId
                  ? "border border-[#2bf0e3]/40 bg-[#14303a] text-[#2bf0e3]"
                  : "bg-[#152431] text-slate-200"
              }`}
            >
              {p.isHost && (
                <Crown size={12} weight="fill" className="text-amber-300" />
              )}
              <span>{p.displayName}</span>
              {p.clientId === currentClientId && (
                <span className="text-[10px] opacity-75">(you)</span>
              )}
            </span>
          ))}
        </div>
      </div>

      {/* Chat & Sync Feed */}
      <div className="flex-1 space-y-2.5 overflow-y-auto p-4">
        {messages.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-500">
            Play, pause, seek, or say hello — sync events and chat appear here.
          </p>
        ) : (
          messages.map((msg) => {
            if (msg.kind === "system") {
              return (
                <div
                  key={msg.id}
                  className="rounded-lg bg-white/[0.03] px-3 py-1.5 text-center text-[11px] text-slate-400"
                >
                  <span className="font-semibold text-slate-200">
                    {msg.displayName}
                  </span>{" "}
                  {msg.body}
                </div>
              );
            }

            const mine = msg.clientId === currentClientId;
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${mine ? "items-end" : "items-start"}`}
              >
                <span className="mb-0.5 px-1 text-[10px] text-slate-400">
                  {msg.displayName}
                </span>
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-xs leading-relaxed ${
                    mine
                      ? "rounded-br-sm bg-[#2bf0e3] font-medium text-[#071519]"
                      : "rounded-bl-sm bg-[#162735] text-slate-100"
                  }`}
                >
                  {msg.body}
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* Chat Input */}
      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2 border-t border-white/[0.06] bg-[#0c151d] p-3"
      >
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={500}
          placeholder="Message the party..."
          aria-label="Send chat message"
          className="h-10 flex-1 rounded-full border border-white/10 bg-[#12202b] px-4 text-xs text-white placeholder:text-slate-400 focus:border-[#2bf0e3] focus:outline-none"
        />
        <button
          type="submit"
          disabled={!draft.trim() || sending}
          aria-label="Send"
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#2bf0e3] text-[#071519] transition hover:bg-[#53f7ec] disabled:opacity-40"
        >
          <PaperPlaneRight size={16} weight="fill" />
        </button>
      </form>
    </aside>
  );
}
