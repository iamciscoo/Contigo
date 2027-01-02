import assert from "node:assert/strict";
import test from "node:test";
import { findActiveCueText, parseSubtitleFile } from "../subtitles.ts";

test("parseSubtitleFile parses SRT and strips formatting tags cleanly", () => {
  const srt = `\uFEFF1
00:00:01,500 --> 00:00:04,200
<i>Hello there</i>, partner!

2
00:00:05,000 --> 00:00:08,500
Ready for movie night?
`;
  const cues = parseSubtitleFile(srt);
  assert.equal(cues.length, 2);
  assert.equal(cues[0].startSec, 1.5);
  assert.equal(cues[0].endSec, 4.2);
  assert.equal(cues[0].text, "Hello there, partner!");
  assert.equal(findActiveCueText(cues, 2.0), "Hello there, partner!");
  assert.equal(findActiveCueText(cues, 4.5), null);
  assert.equal(findActiveCueText(cues, 4.5, 1.0), "Ready for movie night?");
});

test("parseSubtitleFile parses WebVTT timestamps with cue settings", () => {
  const vtt = `WEBVTT

NOTE comment block

00:12.000 --> 00:15.500 align:center
First line
Second line
`;
  const cues = parseSubtitleFile(vtt);
  assert.equal(cues.length, 1);
  assert.equal(cues[0].startSec, 12);
  assert.equal(cues[0].endSec, 15.5);
  assert.equal(cues[0].text, "First line\nSecond line");
  assert.equal(findActiveCueText(cues, 13.2), "First line\nSecond line");
});
