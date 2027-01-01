import assert from "node:assert/strict";
import test from "node:test";
import { formatPlayerError } from "../player-errors.ts";
import { detectInstallPlatform } from "../pwa-install.ts";

test("formatPlayerError translates raw subtitle errors into friendly copy", () => {
  const subErr = formatPlayerError("Unsupported or malformed subtitle response");
  assert.ok(subErr);
  assert.equal(subErr.kind, "subtitle");
  assert.equal(subErr.title, "Subtitle track unavailable");

  const netErr = formatPlayerError("HLS manifest network timeout");
  assert.ok(netErr);
  assert.equal(netErr.kind, "stream");
  assert.equal(netErr.title, "Stream connection hiccup");

  assert.equal(formatPlayerError(""), null);
});

test("detectInstallPlatform classifies iPhone, iPadOS desktop UA, Android, and desktop", () => {
  assert.equal(
    detectInstallPlatform(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15",
      5
    ),
    "ios"
  );
  assert.equal(
    detectInstallPlatform(
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15",
      5
    ),
    "ios"
  );
  assert.equal(
    detectInstallPlatform(
      "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36",
      5
    ),
    "android"
  );
  assert.equal(
    detectInstallPlatform(
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
      0
    ),
    "desktop"
  );
});
