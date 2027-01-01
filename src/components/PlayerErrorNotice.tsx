"use client";

import { ClosedCaptioning, WarningCircle, X } from "@phosphor-icons/react";
import { formatPlayerError } from "@/lib/player-errors";

interface PlayerErrorNoticeProps {
  error: string | null;
  onDismiss?: () => void;
  onDisableSubtitles?: () => void;
}

export function PlayerErrorNotice({
  error,
  onDismiss,
  onDisableSubtitles,
}: PlayerErrorNoticeProps) {
  const formatted = formatPlayerError(error);
  if (!formatted) return null;

  const isSub = formatted.kind === "subtitle";

  return (
    <div
      role="status"
      aria-live="polite"
      className="popover-enter flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-white/12 bg-[#161022]/94 px-4 py-3 backdrop-blur-xl"
    >
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <span
          className={`mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
            isSub
              ? "bg-amber-400/15 text-amber-300"
              : "bg-[#FF5C93]/18 text-[#FF5C93]"
          }`}
        >
          {isSub ? (
            <ClosedCaptioning size={17} weight="fill" />
          ) : (
            <WarningCircle size={17} weight="fill" />
          )}
        </span>
        <div className="min-w-0">
          <p className="text-xs font-semibold text-white">{formatted.title}</p>
          <p className="mt-0.5 text-[11px] leading-relaxed text-white/65">
            {formatted.detail}
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {isSub && onDisableSubtitles && (
          <button
            type="button"
            onClick={onDisableSubtitles}
            className="btn-tactile rounded-full border border-white/18 bg-white/10 px-3.5 py-1.5 text-[11px] font-semibold text-white hover:bg-white/18"
          >
            Turn Off Auto-Sub
          </button>
        )}
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss notice"
            className="btn-tactile inline-flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-white/75 hover:bg-white/18 hover:text-white"
          >
            <X size={13} weight="bold" />
          </button>
        )}
      </div>
    </div>
  );
}
