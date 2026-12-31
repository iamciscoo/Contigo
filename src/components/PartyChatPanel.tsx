"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  Check,
  CheckCircle,
  Circle,
  Crown,
  HandWaving,
  PaperPlaneRight,
  ShieldCheck,
  UsersThree,
  X,
} from "@phosphor-icons/react";
import type {
  PartyMessage,
  PartyParticipant,
  PartyPermissionAction,
} from "@/lib/types";

interface PartyChatPanelProps {
  participants: PartyParticipant[];
  messages: PartyMessage[];
  currentClientId: string;
  partyStarted: boolean;
  isHost: boolean;
  onManagePermission: (
    action: PartyPermissionAction,
    targetClientId?: string
  ) => Promise<void>;
  onSendMessage: (text: string) => Promise<void>;
}

export function PartyChatPanel({
  participants,
  messages,
  currentClientId,
  partyStarted,
  isHost,
  onManagePermission,
  onSendMessage,
}: PartyChatPanelProps) {
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [busyMemberId, setBusyMemberId] = useState<string | null>(null);
  const scrollAreaRef = useRef<HTMLDivElement>(null);

  // Scroll ONLY the internal chat feed (never scrollIntoView, which hijacks window.scrollY on page load).
  useEffect(() => {
    const el = scrollAreaRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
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

  async function handleRoleAction(
    action: PartyPermissionAction,
    targetClientId: string
  ) {
    setBusyMemberId(targetClientId);
    try {
      await onManagePermission(action, targetClientId);
    } finally {
      setBusyMemberId(null);
    }
  }

  const pendingRequests = participants.filter(
    (p) => p.controlRequested && !p.isAdmin && !p.isHost
  );

  return (
    <aside className="glass-panel flex h-[500px] flex-col overflow-hidden rounded-3xl xl:sticky xl:top-[96px] xl:h-[min(720px,calc(100dvh-124px))] xl:min-h-[580px]">
      <div className="border-b border-white/[0.08] p-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <UsersThree size={17} weight="fill" className="text-[#FF5C93]" />
            <h2 className="text-sm font-semibold text-white">
              In This Party ({participants.length})
            </h2>
          </div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#FF5C93]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#FF5C93]" />
            Live
          </span>
        </div>

        {/* Pending admin permission requests surfaced cleanly to the Host */}
        {isHost && pendingRequests.length > 0 && (
          <div className="mt-3 space-y-2 rounded-2xl border border-[#FF5C93]/35 bg-[#FF5C93]/12 p-3">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold text-[#ffb3cd]">
              <HandWaving size={13} weight="fill" className="text-[#FF5C93]" />
              <span>Control Request</span>
            </p>
            {pendingRequests.map((req) => (
              <div
                key={req.clientId}
                className="flex items-center justify-between gap-2 text-xs"
              >
                <span className="truncate font-semibold text-white">
                  {req.displayName}
                </span>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    disabled={busyMemberId === req.clientId}
                    onClick={() => handleRoleAction("grant", req.clientId)}
                    className="btn-tactile inline-flex h-7 items-center gap-1 rounded-full bg-white px-2.5 text-[11px] font-bold text-[#07070b] hover:bg-white/90 disabled:opacity-50"
                  >
                    <Check size={12} weight="bold" />
                    <span>Allow</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyMemberId === req.clientId}
                    aria-label={`Dismiss request from ${req.displayName}`}
                    onClick={() => handleRoleAction("dismiss", req.clientId)}
                    className="btn-tactile inline-flex h-7 w-7 items-center justify-center rounded-full bg-white/12 text-white/80 hover:bg-white/20 disabled:opacity-50"
                  >
                    <X size={12} weight="bold" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="mt-3.5 flex flex-wrap gap-2">
          {participants.map((p) => {
            const isMe = p.clientId === currentClientId;
            const canToggleRole = isHost && !p.isHost && !isMe;
            return (
              <span
                key={p.clientId}
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
                  !partyStarted && p.readyToPlay
                    ? "border border-[#FF5C93]/45 bg-[#FF5C93]/15 text-[#ffb3cd]"
                    : isMe
                      ? "border border-white/25 bg-white/12 text-white"
                      : "bg-white/[0.06] text-white/80"
                }`}
              >
                {!partyStarted &&
                  (p.readyToPlay ? (
                    <CheckCircle
                      size={13}
                      weight="fill"
                      className="text-[#FF5C93]"
                    />
                  ) : (
                    <Circle size={12} className="text-white/40" />
                  ))}
                {p.isHost ? (
                  <Crown
                    size={12}
                    weight="fill"
                    className="text-amber-300"
                    aria-label="Host"
                  />
                ) : p.isAdmin ? (
                  <ShieldCheck
                    size={13}
                    weight="fill"
                    className="text-[#FF5C93]"
                    aria-label="Admin"
                  />
                ) : null}
                <span>{p.displayName}</span>
                {p.isHost ? (
                  <span className="text-[10px] font-semibold text-amber-200/85">
                    Host
                  </span>
                ) : p.isAdmin ? (
                  <span className="text-[10px] font-semibold text-[#ffb3cd]">
                    Admin
                  </span>
                ) : null}
                {isMe && <span className="text-[10px] opacity-70">(you)</span>}

                {canToggleRole && (
                  <button
                    type="button"
                    disabled={busyMemberId === p.clientId}
                    onClick={() =>
                      handleRoleAction(
                        p.isAdmin ? "revoke" : "grant",
                        p.clientId
                      )
                    }
                    className={`btn-tactile ml-0.5 rounded-full px-2 py-0.5 text-[10px] font-semibold transition-colors disabled:opacity-50 ${
                      p.isAdmin
                        ? "bg-white/12 text-white/75 hover:bg-rose-500/25 hover:text-rose-200"
                        : "bg-[#FF5C93]/20 text-[#ffb3cd] hover:bg-[#FF5C93]/35"
                    }`}
                  >
                    {p.isAdmin ? "Revoke" : "Give Admin"}
                  </button>
                )}
              </span>
            );
          })}
        </div>
      </div>

      <div
        ref={scrollAreaRef}
        className="flex-1 space-y-3 overflow-y-auto p-4"
      >
        {messages.length === 0 ? (
          <p className="py-8 text-center text-xs text-white/45">
            Play, pause, seek, or say hello. Sync events and chat appear here.
          </p>
        ) : (
          messages.map((msg) => {
            if (msg.kind === "system") {
              return (
                <div
                  key={msg.id}
                  className="rounded-xl bg-white/[0.04] px-3 py-1.5 text-center text-[11px] text-white/60"
                >
                  <span className="font-semibold text-white/90">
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
                <span className="mb-0.5 px-1 text-[10px] text-white/45">
                  {msg.displayName}
                </span>
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-xs leading-relaxed ${
                    mine
                      ? "rounded-br-sm bg-white font-medium text-[#07070b]"
                      : "rounded-bl-sm bg-white/[0.09] text-white/90"
                  }`}
                >
                  {msg.body}
                </div>
              </div>
            );
          })
        )}
      </div>

      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2.5 border-t border-white/[0.08] bg-black/30 p-3.5"
      >
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={500}
          placeholder="Message the party..."
          aria-label="Send chat message"
          className="h-10 min-w-0 flex-1 rounded-full border border-white/10 bg-white/[0.06] px-4 text-base text-white placeholder:text-white/45 focus:border-white/35 focus:outline-none sm:text-xs"
        />
        <button
          type="submit"
          disabled={!draft.trim() || sending}
          aria-label="Send"
          className="btn-tactile inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-[#07070b] hover:bg-white/90 disabled:opacity-40"
        >
          <PaperPlaneRight size={16} weight="fill" />
        </button>
      </form>
    </aside>
  );
}
