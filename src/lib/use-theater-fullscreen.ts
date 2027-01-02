"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

interface FullscreenCapableElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

interface FullscreenCapableDocument extends Document {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
}

const EYE_WAKE_MS = 3200;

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
 * remounting the BeamCube iframe. Also manages minimized Eye visibility wake-on-tap.
 */
export function useTheaterFullscreen(
  stageRef: RefObject<HTMLDivElement | null>
) {
  const [isTheater, setIsTheater] = useState(false);
  const [isMini, setIsMini] = useState(false);
  const [isNativeFullscreen, setIsNativeFullscreen] = useState(false);
  const [chromeHidden, setChromeHidden] = useState(false);
  const [eyeAwake, setEyeAwake] = useState(false);
  const enteredNativeRef = useRef(false);
  const wakeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearWakeTimer = useCallback(() => {
    if (wakeTimerRef.current !== null) {
      clearTimeout(wakeTimerRef.current);
      wakeTimerRef.current = null;
    }
  }, []);

  const wakeEye = useCallback(() => {
    setEyeAwake(true);
    clearWakeTimer();
    wakeTimerRef.current = setTimeout(() => {
      setEyeAwake(false);
      wakeTimerRef.current = null;
    }, EYE_WAKE_MS);
  }, [clearWakeTimer]);

  const hideChrome = useCallback(() => {
    clearWakeTimer();
    setEyeAwake(false);
    setChromeHidden(true);
  }, [clearWakeTimer]);

  const showChrome = useCallback(() => {
    clearWakeTimer();
    setEyeAwake(false);
    setChromeHidden(false);
  }, [clearWakeTimer]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    if (isTheater) {
      document.documentElement.dataset.theater = "true";
    } else {
      delete document.documentElement.dataset.theater;
      clearWakeTimer();
      setChromeHidden(false);
      setEyeAwake(false);
    }
    return () => {
      delete document.documentElement.dataset.theater;
      clearWakeTimer();
    };
  }, [clearWakeTimer, isTheater]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    if (isMini && !isTheater) {
      document.documentElement.dataset.mini = "true";
    } else {
      delete document.documentElement.dataset.mini;
    }
    return () => {
      delete document.documentElement.dataset.mini;
    };
  }, [isMini, isTheater]);

  // Wake the translucent corner Eye whenever the user taps/interacts with the screen or iframe.
  useEffect(() => {
    if (!isTheater || !chromeHidden || typeof window === "undefined") return;

    const stage = stageRef.current;
    const onInteract = () => wakeEye();
    const onIframeFocusBlur = () => wakeEye();
    const onBeamCubeMessage = (e: MessageEvent) => {
      if (e.origin !== "https://embed.beamcube.top") return;
      if (!e.data || typeof e.data !== "object") return;
      const msg = e.data as { player?: unknown; event?: unknown };
      if (
        msg.player === "beamcube" &&
        (msg.event === "pause" ||
          msg.event === "play" ||
          msg.event === "seeked")
      ) {
        wakeEye();
      }
    };

    stage?.addEventListener("pointerdown", onInteract, { passive: true });
    stage?.addEventListener("touchstart", onInteract, { passive: true });
    window.addEventListener("blur", onIframeFocusBlur);
    window.addEventListener("message", onBeamCubeMessage);

    return () => {
      stage?.removeEventListener("pointerdown", onInteract);
      stage?.removeEventListener("touchstart", onInteract);
      window.removeEventListener("blur", onIframeFocusBlur);
      window.removeEventListener("message", onBeamCubeMessage);
    };
  }, [chromeHidden, isTheater, stageRef, wakeEye]);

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
    clearWakeTimer();
    setChromeHidden(false);
    setEyeAwake(false);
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
  }, [clearWakeTimer]);

  const enterTheater = useCallback(() => {
    setIsMini(false);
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

  const enterMini = useCallback(() => {
    if (isTheater) exitTheater();
    setIsMini(true);
  }, [exitTheater, isTheater]);

  const exitMini = useCallback(() => {
    setIsMini(false);
  }, []);

  const toggleMini = useCallback(() => {
    if (isMini) {
      setIsMini(false);
    } else {
      if (isTheater) exitTheater();
      setIsMini(true);
    }
  }, [exitTheater, isMini, isTheater]);

  useEffect(() => {
    if ((!isTheater || isNativeFullscreen) && !isMini) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (isTheater && !isNativeFullscreen) exitTheater();
        else if (isMini) setIsMini(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [exitTheater, isMini, isNativeFullscreen, isTheater]);

  return {
    isTheater,
    isMini,
    isNativeFullscreen,
    chromeHidden,
    eyeAwake,
    enterTheater,
    exitTheater,
    toggleTheater,
    enterMini,
    exitMini,
    toggleMini,
    hideChrome,
    showChrome,
    wakeEye,
  };
}
