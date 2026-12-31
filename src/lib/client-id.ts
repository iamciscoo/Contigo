"use client";

export interface LocalProfile {
  clientId: string;
  displayName: string;
  subtitleLang: string;
}

const STORAGE_KEY = "contigo.profile.v1";
const SESSION_KEY = "contigo.tabSession.v1";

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
// swap in Supabase Auth user.id when adding private accounts.
export function loadLocalProfile(): LocalProfile {
  if (typeof window === "undefined") {
    return { clientId: "server", displayName: "Guest", subtitleLang: "en" };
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
  };
  saveLocalProfile(fresh);
  return fresh;
}

export function saveLocalProfile(profile: LocalProfile): LocalProfile {
  const clean: LocalProfile = {
    clientId: profile.clientId || randomClientId(),
    displayName: profile.displayName.trim().slice(0, 32) || "Guest",
    subtitleLang: profile.subtitleLang.trim().slice(0, 8) || "en",
  };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
    } catch {
      // Ignore storage write errors.
    }
  }
  return clean;
}
