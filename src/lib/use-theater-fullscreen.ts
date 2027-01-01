"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

interface FullscreenCapableElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

interface FullscreenCapableDocument extends Document {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
}

export function getActiveFullscreenElement(
  doc: Document | null | undefined
): Element | null {
  if (!doc) return null;
  const fsDoc = doc as FullscreenCapableDocument;
  return doc.fullscreenElement ?? fsDoc.webkitFullscreenElement ?? null;
}

export function hasContainerFullscreenApi(
  el: HTMLElement | null | undefined
): boolean {
  if (!el) return false;
  const fsEl = el as FullscreenCapableElement;
  return (
    typeof el.requestFullscreen === "function" ||
    typeof fsEl.webkitRequestFullscreen === "function"
  );
}

/**
 * Unified Contigo Fullscreen + iOS Theater Mode hook.
 * Uses native container Fullscreen API where supported (macOS, iPadOS, Android, Desktop)
 * and seamlessly falls back to full-viewport CSS Theater Mode on iPhone Safari without
 * remounting the BeamCube iframe.
 */
export function useTheaterFullscreen(
  stageRef: RefObject<HTMLDivElement | null>
) {
  const [isTheater, setIsTheater] = useState(false);
  const [isNativeFullscreen, setIsNativeFullscreen] = useState(false);
  const enteredNativeRef = useRef(false);

  useEffect(() => {
    if (typeof document === "undefined") return;
    if (isTheater) {
      document.documentElement.dataset.theater = "true";
    } else {
      delete document.documentElement.dataset.theater;
    }
    return () => {
      delete document.documentElement.dataset.theater;
    };
  }, [isTheater]);

  useEffect(() => {
    if (typeof document === "undefined") return;

    const syncFullscreen = () => {
      const stage = stageRef.current;
      const activeEl = getActiveFullscreenElement(document);
      const activeHere = Boolean(stage && activeEl === stage);
      setIsNativeFullscreen(activeHere);
      if (activeHere) {
        enteredNativeRef.current = true;
        setIsTheater(true);
      } else if (enteredNativeRef.current) {
        // User exited native fullscreen via Esc or OS gesture.
        enteredNativeRef.current = false;
        setIsTheater(false);
      }
    };

    document.addEventListener("fullscreenchange", syncFullscreen);
    document.addEventListener("webkitfullscreenchange", syncFullscreen);
    return () => {
      document.removeEventListener("fullscreenchange", syncFullscreen);
      document.removeEventListener("webkitfullscreenchange", syncFullscreen);
    };
  }, [stageRef]);

  const exitTheater = useCallback(() => {
    enteredNativeRef.current = false;
    setIsTheater(false);
    setIsNativeFullscreen(false);
    if (typeof document === "undefined") return;
    const fsDoc = document as FullscreenCapableDocument;
    if (getActiveFullscreenElement(document)) {
      try {
        const res =
          typeof document.exitFullscreen === "function"
            ? document.exitFullscreen()
            : fsDoc.webkitExitFullscreen?.();
        if (res && typeof (res as Promise<void>).catch === "function") {
          (res as Promise<void>).catch(() => {});
        }
      } catch {
        // Ignore if document already left fullscreen.
      }
    }
  }, []);

  const enterTheater = useCallback(() => {
    setIsTheater(true);
    const stage = stageRef.current as FullscreenCapableElement | null;
    if (!stage || !hasContainerFullscreenApi(stage)) return;

    try {
      const res =
        typeof stage.requestFullscreen === "function"
          ? stage.requestFullscreen()
          : stage.webkitRequestFullscreen?.();
      if (res && typeof (res as Promise<void>).catch === "function") {
        (res as Promise<void>).catch(() => {
          // Keep CSS Theater Mode active seamlessly (e.g. iPhone Safari / restricted WebView).
        });
      }
    } catch {
      // Keep CSS Theater Mode active seamlessly.
    }
  }, [stageRef]);

  const toggleTheater = useCallback(() => {
    if (isTheater) {
      exitTheater();
    } else {
      enterTheater();
    }
  }, [enterTheater, exitTheater, isTheater]);

  useEffect(() => {
    if (!isTheater || isNativeFullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") exitTheater();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [exitTheater, isNativeFullscreen, isTheater]);

  return {
    isTheater,
    isNativeFullscreen,
    enterTheater,
    exitTheater,
    toggleTheater,
  };
}
