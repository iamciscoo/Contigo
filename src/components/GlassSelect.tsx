"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { CaretDown, Check } from "@phosphor-icons/react";

export interface GlassSelectOption {
  value: string;
  label: string;
}

interface GlassSelectProps {
  value: string;
  options: GlassSelectOption[];
  onChange: (value: string) => void;
  ariaLabel?: string;
  id?: string;
  className?: string;
  size?: "sm" | "md";
}

export function GlassSelect({
  value,
  options,
  onChange,
  ariaLabel,
  id,
  className = "",
  size = "md",
}: GlassSelectProps) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(() =>
    Math.max(
      0,
      options.findIndex((o) => o.value === value)
    )
  );
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const listboxId = useId();

  const selected =
    options.find((o) => o.value === value) ?? options[0] ?? null;

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    window.addEventListener("mousedown", onPointerDown);
    return () => window.removeEventListener("mousedown", onPointerDown);
  }, [open]);

  function handleKeyDown(e: KeyboardEvent<HTMLButtonElement>) {
    if (e.key === "Escape") {
      setOpen(false);
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      setActiveIndex((i) => (i + 1) % options.length);
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      setActiveIndex((i) => (i - 1 + options.length) % options.length);
      return;
    }
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (open && options[activeIndex]) {
        onChange(options[activeIndex].value);
        setOpen(false);
      } else {
        setActiveIndex(
          Math.max(
            0,
            options.findIndex((o) => o.value === value)
          )
        );
        setOpen(true);
      }
    }
  }

  const heightCls = size === "sm" ? "h-9 px-3.5 text-xs" : "h-10 px-4 text-xs";

  return (
    <div ref={wrapRef} className={`relative inline-block ${className}`}>
      <button
        id={id}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        onClick={() => {
          setActiveIndex(
            Math.max(
              0,
              options.findIndex((o) => o.value === value)
            )
          );
          setOpen((v) => !v);
        }}
        onKeyDown={handleKeyDown}
        className={`btn-tactile flex w-full min-w-[116px] items-center justify-between gap-2.5 rounded-full border border-[#302741] bg-[#181322]/90 font-medium text-white shadow-inner shadow-white/[0.04] hover:border-white/25 hover:bg-[#221b30] focus:border-[#95ff50]/60 focus:outline-none ${heightCls}`}
      >
        <span className="truncate">{selected?.label ?? ""}</span>
        <CaretDown
          size={13}
          weight="bold"
          className={`shrink-0 text-white/65 transition-transform duration-150 ${
            open ? "rotate-180 text-[#95ff50]" : ""
          }`}
        />
      </button>

      {open && (
        <ul
          id={listboxId}
          role="listbox"
          className="popover-enter absolute left-0 top-[calc(100%+6px)] z-50 min-w-full origin-top-left overflow-hidden rounded-2xl border border-[#362c4a] bg-[#181322]/95 p-1.5 shadow-2xl shadow-black/75 backdrop-blur-2xl"
        >
          {options.map((opt, idx) => {
            const isSelected = opt.value === value;
            const isHighlighted = idx === activeIndex;
            return (
              <li key={opt.value} role="option" aria-selected={isSelected}>
                <button
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={`btn-tactile flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-xs font-medium ${
                    isSelected
                      ? "bg-white/12 text-white"
                      : isHighlighted
                        ? "bg-white/[0.07] text-white"
                        : "text-white/75"
                  }`}
                >
                  <span className="truncate">{opt.label}</span>
                  {isSelected && (
                    <Check
                      size={13}
                      weight="bold"
                      className="shrink-0 text-[#95ff50]"
                    />
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
