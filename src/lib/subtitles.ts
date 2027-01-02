export interface SubtitleCue {
  startSec: number;
  endSec: number;
  text: string;
}

function parseTimestamp(raw: string): number | null {
  const clean = raw.trim().replace(",", ".");
  const parts = clean.split(":");
  if (parts.length < 2 || parts.length > 3) return null;
  let hours = 0;
  let minutes = 0;
  let seconds = 0;
  if (parts.length === 3) {
    hours = Number(parts[0]);
    minutes = Number(parts[1]);
    seconds = Number(parts[2]);
  } else {
    minutes = Number(parts[0]);
    seconds = Number(parts[1]);
  }
  if (
    !Number.isFinite(hours) ||
    !Number.isFinite(minutes) ||
    !Number.isFinite(seconds)
  ) {
    return null;
  }
  return hours * 3600 + minutes * 60 + seconds;
}

function cleanCueText(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, "")
    .replace(/\{\\[^}]+\}/g, "")
    .replace(/\r/g, "")
    .trim();
}

export function parseSubtitleFile(content: string): SubtitleCue[] {
  const normalized = content
    .replace(/^\uFEFF/, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n");
  const blocks = normalized.split(/\n{2,}/);
  const cues: SubtitleCue[] = [];

  for (const block of blocks) {
    const lines = block
      .split("\n")
      .map((l) => l.trimEnd())
      .filter((l) => l.trim().length > 0);
    if (lines.length === 0) continue;
    if (/^(WEBVTT|NOTE|STYLE|REGION)\b/i.test(lines[0])) continue;

    const timingIdx = lines.findIndex((line) => line.includes("-->"));
    if (timingIdx === -1) continue;

    const timingLine = lines[timingIdx];
    const [rawStart, rawEndRest] = timingLine.split("-->");
    if (!rawStart || !rawEndRest) continue;

    const rawEnd = rawEndRest.trim().split(/\s+/)[0] ?? "";
    const startSec = parseTimestamp(rawStart);
    const endSec = parseTimestamp(rawEnd);
    if (startSec === null || endSec === null || endSec <= startSec) continue;

    const text = cleanCueText(lines.slice(timingIdx + 1).join("\n"));
    if (!text) continue;

    cues.push({ startSec, endSec, text });
  }

  cues.sort((a, b) => a.startSec - b.startSec);
  return cues;
}

export function findActiveCueText(
  cues: SubtitleCue[],
  timeSec: number,
  offsetSec = 0
): string | null {
  if (cues.length === 0 || !Number.isFinite(timeSec)) return null;
  const target = timeSec + offsetSec;
  if (target < 0) return null;

  // Binary search for the last cue starting at or before target.
  let lo = 0;
  let hi = cues.length - 1;
  let idx = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (cues[mid].startSec <= target) {
      idx = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  if (idx === -1) return null;

  // Check overlapping cues around idx (common in SRT dialogue lines).
  const active: string[] = [];
  for (let i = Math.max(0, idx - 3); i <= idx; i++) {
    if (cues[i].startSec <= target && cues[i].endSec >= target) {
      active.push(cues[i].text);
    }
  }
  return active.length > 0 ? active.join("\n") : null;
}
