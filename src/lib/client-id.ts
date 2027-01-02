"use client";

import { hasCustomDisplayName, isDefaultDisplayName } from "./catalog-helpers";

export interface LocalProfile {
  clientId: string;
  displayName: string;
  subtitleLang: string;
  nameCustomized?: boolean;
  syncLinked?: boolean;
}

export const PROFILE_UPDATED_EVENT = "contigo:profile-updated";

const STORAGE_KEY = "contigo.profile.v1";
const SESSION_KEY = "contigo.tabSession.v1";
const HOSTED_ROOMS_KEY = "contigo.hostedRooms.v1";

export function saveHostedRoomClientId(
  roomCode: string,
  hostClientId: string
): void {
  if (typeof window === "undefined" || !roomCode || !hostClientId) return;
  try {
    const raw = window.localStorage.getItem(HOSTED_ROOMS_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    const next: Record<string, string> =
      parsed && typeof parsed === "object" ? { ...parsed } : {};
    const key = roomCode.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!key) return;
    delete next[key];
    next[key] = hostClientId;
    const entries = Object.entries(next).slice(-20);
    window.localStorage.setItem(
      HOSTED_ROOMS_KEY,
      JSON.stringify(Object.fromEntries(entries))
    );
  } catch {
    // Ignore storage quota errors.
  }
}

export function getHostedRoomClientId(roomCode: string): string | null {
  if (typeof window === "undefined" || !roomCode) return null;
  try {
    const raw = window.localStorage.getItem(HOSTED_ROOMS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, string>;
    const key = roomCode.toUpperCase().replace(/[^A-Z0-9]/g, "");
    return typeof parsed?.[key] === "string" && parsed[key].trim()
      ? parsed[key].trim()
      : null;
  } catch {
    return null;
  }
}

function randomClientId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `guest-${Math.random().toString(36).slice(2, 12)}`;
}

// Per-tab viewer ID so two tabs in the same browser can join and sync as distinct participants.
export function loadTabSessionId(): string {
  if (typeof window === "undefined") return "server";
  try {
    const existing = window.sessionStorage.getItem(SESSION_KEY);
    if (existing) return existing;
    const fresh = randomClientId();
    window.sessionStorage.setItem(SESSION_KEY, fresh);
    return fresh;
  } catch {
    return randomClientId();
  }
}

// shortcut: browser-local guest identity avoids login walls for quick watch parties;
// swap in Appwrite Auth user.id when adding private accounts.
export function loadLocalProfile(): LocalProfile {
  if (typeof window === "undefined") {
    return {
      clientId: "server",
      displayName: "Guest",
      subtitleLang: "en",
      nameCustomized: false,
    };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LocalProfile>;
      if (parsed.clientId && parsed.displayName) {
        return {
          clientId: parsed.clientId,
          displayName: parsed.displayName,
          subtitleLang: parsed.subtitleLang ?? "en",
          nameCustomized:
            typeof parsed.nameCustomized === "boolean"
              ? parsed.nameCustomized && !isDefaultDisplayName(parsed.displayName)
              : !isDefaultDisplayName(parsed.displayName),
          syncLinked: Boolean(parsed.syncLinked),
        };
      }
    }
  } catch {
    // Ignore storage read errors.
  }

  const fresh: LocalProfile = {
    clientId: randomClientId(),
    displayName: `Viewer ${Math.floor(100 + Math.random() * 900)}`,
    subtitleLang: "en",
    nameCustomized: false,
  };
  saveLocalProfile(fresh, { emit: false });
  return fresh;
}

export function saveLocalProfile(
  profile: LocalProfile,
  options?: { emit?: boolean }
): LocalProfile {
  const trimmedName = profile.displayName.trim().slice(0, 32) || "Guest";
  const customized =
    typeof profile.nameCustomized === "boolean"
      ? profile.nameCustomized && !isDefaultDisplayName(trimmedName)
      : !isDefaultDisplayName(trimmedName);

  const clean: LocalProfile = {
    clientId: profile.clientId || randomClientId(),
    displayName: trimmedName,
    subtitleLang: profile.subtitleLang.trim().slice(0, 8) || "en",
    nameCustomized: customized,
    syncLinked: Boolean(profile.syncLinked),
  };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
    } catch {
      // Ignore storage write errors.
    }
    if (options?.emit !== false) {
      window.dispatchEvent(
        new CustomEvent(PROFILE_UPDATED_EVENT, { detail: clean })
      );
    }
  }
  return clean;
}

export { hasCustomDisplayName, isDefaultDisplayName };
