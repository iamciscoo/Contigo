"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

interface TouchScrollShieldProps {
  disabled: boolean;
  onTap?: () => void;
}

/**
 * Invisible mobile scroll shield over the cross-origin video iframe.
 * Vertical drags scroll the page natively without triggering BeamCube's brightness/volume
 * swipes; a single clean tap silently unlocks player controls and auto-relocks on scroll.
 */
export function TouchScrollShield({ disabled, onTap }: TouchScrollShieldProps) {
  const [unlocked, setUnlocked] = useState(false);
  const tapStartRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const relockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (disabled) {
      setUnlocked(false);
      return;
    }
    if (!unlocked) return;

    const startScrollY = window.scrollY;
    const onScroll = () => {
      if (Math.abs(window.scrollY - startScrollY) > 16) {
        setUnlocked(false);
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    relockTimerRef.current = setTimeout(() => setUnlocked(false), 12_000);

    return () => {
      window.removeEventListener("scroll", onScroll);
      if (relockTimerRef.current) clearTimeout(relockTimerRef.current);
    };
  }, [disabled, unlocked]);

  if (disabled || unlocked) return null;

  function handlePointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.pointerType === "mouse") {
      setUnlocked(true);
      return;
    }
    tapStartRef.current = { x: e.clientX, y: e.clientY, time: Date.now() };
  }

  function handlePointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const start = tapStartRef.current;
    if (!start) return;
    if (Math.abs(e.clientX - start.x) > 8 || Math.abs(e.clientY - start.y) > 8) {
      tapStartRef.current = null;
    }
  }

  function handlePointerUp(e: ReactPointerEvent<HTMLDivElement>) {
    const start = tapStartRef.current;
    tapStartRef.current = null;
    if (!start) return;
    const dx = Math.abs(e.clientX - start.x);
    const dy = Math.abs(e.clientY - start.y);
    const elapsed = Date.now() - start.time;
    if (dx < 10 && dy < 10 && elapsed < 450) {
      // shortcut: cross-origin iframes block synthetic click forwarding, so a clean tap unlocks silently and runs onTap
      setUnlocked(true);
      onTap?.();
    }
  }

  return (
    <div
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={() => {
        tapStartRef.current = null;
      }}
      style={{ touchAction: "pan-y" }}
      aria-hidden="true"
      className="absolute inset-0 z-10 lg:hidden"
    />
  );
}
