import crypto from "node:crypto";

// 128 distinct, easy-to-type English words (128^6 ~= 4.39 trillion combinations).
const SYNC_WORDS = [
  "amber", "anchor", "apple", "arctic", "arrow", "aspen", "atlas", "autumn",
  "bamboo", "beacon", "berry", "blossom", "breeze", "bridge", "bronze", "brook",
  "canyon", "canvas", "cedar", "cherry", "cinema", "citrus", "cloud", "clover",
  "cobalt", "comet", "copper", "coral", "cosmic", "cotton", "crater", "crimson",
  "crystal", "cypress", "dawn", "delta", "desert", "diamond", "dolphin", "dream",
  "drift", "echo", "ember", "emerald", "evening", "falcon", "feather", "fern",
  "fiesta", "flame", "floral", "forest", "fountain", "frost", "galaxy", "garden",
  "garnet", "glacier", "glow", "golden", "granite", "harbor", "harvest", "hazel",
  "horizon", "indigo", "island", "ivory", "jasper", "journey", "juniper", "lagoon",
  "lantern", "laurel", "lemon", "lilac", "lotus", "lunar", "mango", "maple",
  "marble", "meadow", "melody", "meteor", "midnight", "mint", "mirage", "mist",
  "mocha", "monarch", "moon", "mosaic", "nebula", "nectar", "oasis", "ocean",
  "olive", "onyx", "opal", "orbit", "orchid", "palm", "pastel", "pearl",
  "pebble", "petal", "phoenix", "pine", "planet", "plume", "prism", "quartz",
  "rain", "ribbon", "ridge", "river", "rose", "ruby", "saffron", "satin",
  "shadow", "silver", "skyline", "solstice", "spark", "star", "sunset", "velvet",
] as const;

export function generateSyncPasscode(): string {
  const bytes = crypto.randomBytes(6);
  const words: string[] = [];
  for (let i = 0; i < 6; i++) {
    words.push(SYNC_WORDS[bytes[i] % SYNC_WORDS.length]);
  }
  return words.join("-");
}

export function normalizeSyncPasscode(raw: string): string | null {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[\s,_]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  const parts = cleaned.split("-").filter(Boolean);
  if (parts.length !== 6) return null;
  for (const part of parts) {
    if (!/^[a-z]{3,16}$/.test(part)) return null;
  }
  return parts.join("-");
}

export function hashSyncPasscode(normalizedPasscode: string): string {
  return crypto
    .createHash("sha256")
    .update(`contigo-sync-v1:${normalizedPasscode}`)
    .digest("hex");
}
