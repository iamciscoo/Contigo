"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  ChatCircleDots,
  Check,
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
  variant?: "sidebar" | "sheet" | "theater";
  onCloseSheet?: () => void;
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
  isHost,
  variant = "sidebar",
  onCloseSheet,
  onManagePermission,
  onSendMessage,
}: PartyChatPanelProps) {
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [busyMemberId, setBusyMemberId] = useState<string | null>(null);
  const [dragY, setDragY] = useState(0);
  const [inputFocused, setInputFocused] = useState(false);
  const [keyboardOffsetPx, setKeyboardOffsetPx] = useState(0);
  const scrollAreaRef = useRef<HTMLDivElement>(null);
  const dragStartRef = useRef<{ y: number; time: number } | null>(null);

  const isSheet = variant === "sheet";
  const isTheater = variant === "theater";
  const isCompact = isSheet || isTheater;
  const keyboardActive = isSheet && (inputFocused || keyboardOffsetPx > 80);

  // Track mobile virtual keyboard height cleanly via visualViewport so the composer floats right above the keyboard without covering the video.
  useEffect(() => {
    if (!isSheet || typeof window === "undefined" || !window.visualViewport) {
      return;
    }
    const vv = window.visualViewport;
    const syncViewport = () => {
      const gap = Math.max(
        0,
        Math.round(window.innerHeight - (vv.height + vv.offsetTop))
      );
      setKeyboardOffsetPx(gap);
    };
    syncViewport();
    vv.addEventListener("resize", syncViewport);
    vv.addEventListener("scroll", syncViewport);
    return () => {
      vv.removeEventListener("resize", syncViewport);
      vv.removeEventListener("scroll", syncViewport);
    };
  }, [isSheet]);

  // Scroll ONLY the internal chat feed (never scrollIntoView, which hijacks window.scrollY on page load).
  useEffect(() => {
    const el = scrollAreaRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages.length, keyboardActive]);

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

  function onHandlePointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (!isSheet || !onCloseSheet) return;
    dragStartRef.current = { y: e.clientY, time: performance.now() };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic capture failures.
    }
  }

  function onHandlePointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    if (!dragStartRef.current) return;
    const dy = Math.max(0, e.clientY - dragStartRef.current.y);
    setDragY(dy);
  }

  function onHandlePointerUp(e: ReactPointerEvent<HTMLDivElement>) {
    if (!dragStartRef.current) return;
    const dy = Math.max(0, e.clientY - dragStartRef.current.y);
    const elapsed = Math.max(1, performance.now() - dragStartRef.current.time);
    dragStartRef.current = null;
    const velocity = dy / elapsed;
    setDragY(0);
    if ((dy >= 80 || velocity >= 0.35) && onCloseSheet) {
      onCloseSheet();
    }
  }

  const pendingRequests = participants.filter(
    (p) => p.controlRequested && !p.isAdmin && !p.isHost
  );

  // When mobile keyboard is open inside the sheet, collapse to a slim floating composer + last 2 lines so the video remains visible.
  if (keyboardActive) {
    const latestFew = messages.slice(-2);
    return (
      <aside
        style={
          keyboardOffsetPx > 0
            ? { transform: `translateY(-${keyboardOffsetPx}px)` }
            : undefined
        }
        className="w-full rounded-t-3xl border-t border-white/20 bg-[#120d1d]/96 shadow-[0_-14px_36px_rgba(0,0,0,0.8)] backdrop-blur-2xl"
      >
        {latestFew.length > 0 && (
          <div className="space-y-1 border-b border-white/[0.07] px-4 py-2 text-[11px] text-white/75">
            {latestFew.map((m) => (
              <p key={m.id} className="truncate">
                <strong className="text-[#ffb3cd]">{m.displayName}</strong>:{" "}
                <span className="text-white/85">{m.body}</span>
              </p>
            ))}
          </div>
        )}
        <form
          onSubmit={handleSubmit}
          className="flex items-center gap-2 px-3.5 py-2.5"
        >
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onFocus={() => setInputFocused(true)}
            onBlur={() => setInputFocused(false)}
            maxLength={500}
            autoFocus
            placeholder="Message the party..."
            aria-label="Send chat message"
            className="h-11 min-w-0 flex-1 rounded-full border border-[#FF5C93]/55 bg-white/[0.09] px-4 text-base text-white placeholder:text-white/45 focus:border-[#FF5C93] focus:outline-none"
          />
          <button
            type="submit"
            disabled={!draft.trim() || sending}
            onMouseDown={(e) => e.preventDefault()}
            aria-label="Send"
            className="btn-tactile inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-[#07070b] hover:bg-white/90 disabled:opacity-40"
          >
            <PaperPlaneRight size={16} weight="fill" />
          </button>
          {onCloseSheet && (
            <button
              type="button"
              onClick={() => {
                setInputFocused(false);
                onCloseSheet();
              }}
              aria-label="Close chat"
              className="btn-tactile inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10 text-white/80"
            >
              <X size={15} weight="bold" />
            </button>
          )}
        </form>
      </aside>
    );
  }

  return (
    <aside
      style={
        isSheet && dragY > 0
          ? { transform: `translateY(${dragY}px)`, transition: "none" }
          : undefined
      }
      className={
        isTheater
          ? "flex h-[46dvh] w-full shrink-0 flex-col overflow-hidden border-t border-white/15 bg-[#120d1d]/96 backdrop-blur-2xl md:h-full md:w-[340px] md:border-l md:border-t-0"
          : isSheet
            ? "flex h-[54dvh] max-h-[500px] w-full flex-col overflow-hidden rounded-t-[28px] border-t border-white/20 bg-[#120d1d]/96 shadow-[0_-20px_54px_rgba(0,0,0,0.82)] backdrop-blur-2xl transition-transform duration-200 ease-[var(--ease-drawer)]"
            : "glass-panel hidden h-[500px] flex-col overflow-hidden rounded-3xl xl:sticky xl:top-[96px] xl:flex xl:h-[min(720px,calc(100dvh-124px))] xl:min-h-[580px]"
      }
    >
      {isSheet && (
        <div
          onPointerDown={onHandlePointerDown}
          onPointerMove={onHandlePointerMove}
          onPointerUp={onHandlePointerUp}
          onPointerCancel={onHandlePointerUp}
          className="flex cursor-grab touch-none justify-center pb-1 pt-2.5 active:cursor-grabbing"
        >
          <span className="h-1.5 w-11 rounded-full bg-white/28" />
        </div>
      )}

      <div
        className={`border-b border-white/[0.08] ${
          isCompact ? "px-4 pb-3 pt-2.5" : "p-5"
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {isCompact ? (
              <ChatCircleDots
                size={18}
                weight="fill"
                className="text-[#FF5C93]"
              />
            ) : (
              <UsersThree size={17} weight="fill" className="text-[#FF5C93]" />
            )}
            <h2 className="text-sm font-semibold text-white">
              {isCompact
                ? `Party Chat (${participants.length})`
                : `In This Party (${participants.length})`}
            </h2>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#FF5C93]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#FF5C93]" />
              Live
            </span>
            {isCompact && onCloseSheet && (
              <button
                type="button"
                onClick={onCloseSheet}
                aria-label="Close party chat"
                className="btn-tactile inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white/80 hover:bg-white/18 hover:text-white"
              >
                <X size={15} weight="bold" />
              </button>
            )}
          </div>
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

        <div
          className={`mt-3 flex gap-2 ${
            isCompact
              ? "no-scrollbar touch-rail flex-nowrap overflow-x-auto pb-0.5"
              : "flex-wrap"
          }`}
        >
          {participants.map((p) => {
            const isMe = p.clientId === currentClientId;
            const canToggleRole = isHost && !p.isHost && !isMe;
            return (
              <span
                key={p.clientId}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
                  isMe
                    ? "border border-white/25 bg-white/12 text-white"
                    : "bg-white/[0.06] text-white/80"
                }`}
              >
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
                  <>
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
                    <button
                      type="button"
                      disabled={busyMemberId === p.clientId}
                      onClick={() =>
                        handleRoleAction("transfer_host", p.clientId)
                      }
                      title={`Transfer host crown to ${p.displayName}`}
                      className="btn-tactile rounded-full bg-amber-400/15 px-2 py-0.5 text-[10px] font-semibold text-amber-200 transition-colors hover:bg-amber-400/28 disabled:opacity-50"
                    >
                      Make Host
                    </button>
                  </>
                )}
              </span>
            );
          })}
        </div>
      </div>

      <div
        ref={scrollAreaRef}
        className="flex-1 space-y-2.5 overflow-y-auto p-4"
      >
        {messages.length === 0 ? (
          <p className="py-8 text-center text-xs leading-relaxed text-white/45">
            This is a private room. Tap Invite to send a WhatsApp or direct room
            link to watch in sync.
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
        className={`flex items-center gap-2.5 border-t border-white/[0.08] bg-black/35 p-3.5 ${
          isSheet ? "pb-[max(0.875rem,env(safe-area-inset-bottom))]" : ""
        }`}
      >
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onFocus={() => setInputFocused(true)}
          onBlur={() => setInputFocused(false)}
          maxLength={500}
          placeholder="Message the party..."
          aria-label="Send chat message"
          className="h-11 min-w-0 flex-1 rounded-full border border-white/15 bg-white/[0.08] px-4 text-base text-white placeholder:text-white/45 focus:border-[#FF5C93]/70 focus:outline-none sm:h-10 sm:text-xs"
        />
        <button
          type="submit"
          disabled={!draft.trim() || sending}
          aria-label="Send"
          className="btn-tactile inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-[#07070b] hover:bg-white/90 disabled:opacity-40 sm:h-10 sm:w-10"
        >
          <PaperPlaneRight size={16} weight="fill" />
        </button>
      </form>
    </aside>
  );
}
