"use client";

import { useRef, useState } from "react";
import {
  ClosedCaptioning,
  Minus,
  Plus,
  Trash,
  UploadSimple,
  X,
} from "@phosphor-icons/react";
import {
  findActiveCueText,
  parseSubtitleFile,
  type SubtitleCue,
} from "@/lib/subtitles";

export type SubtitleSize = "sm" | "md" | "lg";

export interface CustomSubtitleTrack {
  fileName: string;
  cues: SubtitleCue[];
}

const BUILTIN_LANGS = [
  { code: "off", label: "Off" },
  { code: "en", label: "EN" },
  { code: "es", label: "ES" },
  { code: "fr", label: "FR" },
  { code: "de", label: "DE" },
  { code: "pt", label: "PT" },
] as const;

export function SubtitleOverlay({
  track,
  currentTime,
  offsetSec,
  size,
}: {
  track: CustomSubtitleTrack | null;
  currentTime: number;
  offsetSec: number;
  size: SubtitleSize;
}) {
  if (!track || track.cues.length === 0) return null;
  const activeText = findActiveCueText(track.cues, currentTime, offsetSec);
  if (!activeText) return null;

  const sizeClass =
    size === "sm"
      ? "text-xs sm:text-sm"
      : size === "lg"
        ? "text-base sm:text-xl"
        : "text-sm sm:text-base";

  return (
    <div
      aria-live="off"
      className="pointer-events-none absolute inset-x-3 bottom-12 z-20 flex justify-center px-2 sm:bottom-14"
    >
      <div
        className={`max-w-[90%] whitespace-pre-line rounded-xl bg-black/78 px-3.5 py-1.5 text-center font-semibold leading-snug text-white shadow-lg backdrop-blur-xs ${sizeClass}`}
      >
        {activeText}
      </div>
    </div>
  );
}

export function SubtitleControlSheet({
  open,
  subtitleLang,
  customTrack,
  offsetSec,
  size,
  onClose,
  onChangeLang,
  onLoadCustomTrack,
  onClearCustomTrack,
  onChangeOffset,
  onChangeSize,
}: {
  open: boolean;
  subtitleLang: string;
  customTrack: CustomSubtitleTrack | null;
  offsetSec: number;
  size: SubtitleSize;
  onClose: () => void;
  onChangeLang: (lang: string) => void;
  onLoadCustomTrack: (track: CustomSubtitleTrack) => void;
  onClearCustomTrack: () => void;
  onChangeOffset: (next: number) => void;
  onChangeSize: (next: SubtitleSize) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);

  if (!open) return null;

  async function handleFileSelect(file: File | undefined) {
    if (!file) return;
    setParseError(null);
    if (file.size > 5 * 1024 * 1024) {
      setParseError("Subtitle file is too large (max 5 MB).");
      return;
    }
    try {
      const text = await file.text();
      const cues = parseSubtitleFile(text);
      if (cues.length === 0) {
        setParseError("No readable cues found. Upload a valid .srt or .vtt file.");
        return;
      }
      onLoadCustomTrack({ fileName: file.name, cues });
    } catch {
      setParseError("Could not read that subtitle file.");
    }
  }

  return (
    <div className="popover-enter glass-panel origin-top space-y-4 rounded-3xl border-[#FF5C93]/30 p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ClosedCaptioning
            size={18}
            weight="fill"
            className="text-[#FF5C93]"
          />
          <h3 className="text-sm font-bold text-white">Subtitles</h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close subtitles panel"
          className="btn-tactile inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white/80 hover:bg-white/20"
        >
          <X size={14} weight="bold" />
        </button>
      </div>

      {/* Built-in language selector (clean mobile-friendly pills instead of cramped iframe menu) */}
      <div className="space-y-2">
        <p className="text-[11px] font-semibold text-white/60">
          Built-in Stream Subtitles
        </p>
        <div className="grid grid-cols-3 gap-2 sm:flex sm:flex-wrap">
          {BUILTIN_LANGS.map((lang) => {
            const active = !customTrack && subtitleLang === lang.code;
            return (
              <button
                key={lang.code}
                type="button"
                onClick={() => {
                  onClearCustomTrack();
                  onChangeLang(lang.code);
                }}
                className={`btn-tactile h-9 rounded-full px-3.5 text-xs font-semibold ${
                  active
                    ? "bg-[#FF5C93] text-[#16050c]"
                    : "border border-white/12 bg-white/[0.06] text-white/85 hover:bg-white/14"
                }`}
              >
                {lang.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Custom .srt / .vtt Upload */}
      <div className="space-y-3 border-t border-white/[0.08] pt-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <p className="text-xs font-semibold text-white">
              Custom Subtitle File (.srt or .vtt)
            </p>
            <p className="text-[11px] text-white/55">
              Renders cleanly over the player without mobile clipping.
            </p>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".srt,.vtt,text/vtt,application/x-subrip,text/plain"
            className="hidden"
            onChange={(e) => {
              handleFileSelect(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="btn-tactile inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-4 text-xs font-bold text-[#07070b] hover:bg-white/90"
          >
            <UploadSimple size={14} weight="bold" className="text-[#FF5C93]" />
            <span>{customTrack ? "Replace File" : "Upload .srt / .vtt"}</span>
          </button>
        </div>

        {parseError && (
          <p className="text-xs font-medium text-amber-300">{parseError}</p>
        )}

        {customTrack && (
          <div className="space-y-3 rounded-2xl border border-[#FF5C93]/35 bg-[#FF5C93]/10 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-white">
                  {customTrack.fileName}
                </p>
                <p className="text-[11px] text-[#ffb3cd]">
                  {customTrack.cues.length} lines loaded (built-in subs muted)
                </p>
              </div>
              <button
                type="button"
                onClick={onClearCustomTrack}
                className="btn-tactile inline-flex h-8 items-center gap-1 rounded-full bg-white/12 px-3 text-[11px] font-semibold text-white hover:bg-rose-500/30"
              >
                <Trash size={13} weight="bold" />
                <span>Remove</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] text-white/60">Size:</span>
                {(["sm", "md", "lg"] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => onChangeSize(s)}
                    className={`btn-tactile h-7 rounded-full px-2.5 text-[11px] font-semibold uppercase ${
                      size === s
                        ? "bg-white text-[#07070b]"
                        : "bg-white/10 text-white/75"
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-[11px] text-white/60">Timing:</span>
                <button
                  type="button"
                  aria-label="Delay subtitles by 0.5 seconds"
                  onClick={() => onChangeOffset(Number((offsetSec - 0.5).toFixed(1)))}
                  className="btn-tactile inline-flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-white"
                >
                  <Minus size={12} weight="bold" />
                </button>
                <button
                  type="button"
                  onClick={() => onChangeOffset(0)}
                  className="min-w-[54px] rounded-full bg-black/40 px-2 py-1 text-center font-mono text-[11px] text-white"
                >
                  {offsetSec > 0 ? `+${offsetSec}s` : `${offsetSec}s`}
                </button>
                <button
                  type="button"
                  aria-label="Advance subtitles by 0.5 seconds"
                  onClick={() => onChangeOffset(Number((offsetSec + 0.5).toFixed(1)))}
                  className="btn-tactile inline-flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-white"
                >
                  <Plus size={12} weight="bold" />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
