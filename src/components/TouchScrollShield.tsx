"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { HandTap } from "@phosphor-icons/react";

/**
 * Prevents accidental brightness/volume gestures inside the cross-origin video iframe
 * while scrolling vertically on touch devices. Tapping once unlocks player controls;
 * scrolling the page relocks the scroll-safe shield cleanly.
 */
export function TouchScrollShield({ disabled }: { disabled: boolean }) {
  const [unlocked, setUnlocked] = useState(false);
  const tapStartRef = useRef<{ x: number; y: number } | null>(null);
  const relockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (disabled) {
      setUnlocked(false);
      return;
    }
    if (!unlocked) return;

    const startScrollY = window.scrollY;
    const onScroll = () => {
      if (Math.abs(window.scrollY - startScrollY) > 24) {
        setUnlocked(false);
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    relockTimerRef.current = setTimeout(() => setUnlocked(false), 10_000);

    return () => {
      window.removeEventListener("scroll", onScroll);
      if (relockTimerRef.current) clearTimeout(relockTimerRef.current);
    };
  }, [disabled, unlocked]);

  if (disabled) return null;

  if (unlocked) {
    return (
      <button
        type="button"
        onClick={() => setUnlocked(false)}
        className="btn-tactile absolute left-2.5 top-2.5 z-20 inline-flex items-center gap-1 rounded-full border border-white/20 bg-black/65 px-2.5 py-1 text-[10px] font-semibold text-white/85 backdrop-blur-md lg:hidden"
      >
        <span>Done (Scroll Page)</span>
      </button>
    );
  }

  function handlePointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.pointerType === "mouse") {
      setUnlocked(true);
      return;
    }
    tapStartRef.current = { x: e.clientX, y: e.clientY };
  }

  function handlePointerUp(e: ReactPointerEvent<HTMLDivElement>) {
    const start = tapStartRef.current;
    tapStartRef.current = null;
    if (!start) return;
    const dx = Math.abs(e.clientX - start.x);
    const dy = Math.abs(e.clientY - start.y);
    if (dx < 10 && dy < 10) {
      setUnlocked(true);
    }
  }

  return (
    <div
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerCancel={() => {
        tapStartRef.current = null;
      }}
      style={{ touchAction: "pan-y" }}
      aria-label="Tap player to use video controls, or swipe to scroll page"
      className="absolute inset-0 z-10 flex items-end justify-end p-2.5 lg:hidden"
    >
      <span className="pointer-events-none inline-flex items-center gap-1 rounded-full border border-white/15 bg-black/55 px-2.5 py-1 text-[10px] font-medium text-white/80 backdrop-blur-md">
        <HandTap size={12} weight="fill" className="text-[#FF5C93]" />
        <span>Tap player for controls</span>
      </span>
    </div>
  );
}
