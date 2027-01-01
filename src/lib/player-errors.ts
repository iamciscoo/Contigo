export interface FormattedPlayerError {
  kind: "subtitle" | "stream";
  title: string;
  detail: string;
}

const SUBTITLE_PATTERN =
  /subtitle|caption|opensubtitles|vtt|srt|malformed.*sub|sub.*response/i;
const STREAM_PATTERN =
  /network|timeout|offline|manifest|hls|404|not found|failed to fetch|media/i;

export function formatPlayerError(raw: string | null | undefined): FormattedPlayerError | null {
  const cleaned = (raw ?? "").trim();
  if (!cleaned) return null;

  if (SUBTITLE_PATTERN.test(cleaned)) {
    return {
      kind: "subtitle",
      title: "Subtitle track unavailable",
      detail:
        "This subtitle file could not be loaded right now. Pick another track in the CC menu or turn off auto-subtitles.",
    };
  }

  if (STREAM_PATTERN.test(cleaned)) {
    return {
      kind: "stream",
      title: "Stream connection hiccup",
      detail:
        "The video source could not respond right away. Try again or pick another title.",
    };
  }

  return {
    kind: "stream",
    title: "Playback notice",
    detail: cleaned.slice(0, 180),
  };
}
