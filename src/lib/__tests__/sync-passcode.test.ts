import assert from "node:assert/strict";
import test from "node:test";
import {
  generateSyncPasscode,
  hashSyncPasscode,
  normalizeSyncPasscode,
} from "../sync-passcode.ts";

test("generateSyncPasscode produces a valid 6-word lowercase dash-separated code", () => {
  const code = generateSyncPasscode();
  assert.equal(code.split("-").length, 6);
  assert.equal(normalizeSyncPasscode(code), code);
  assert.notEqual(generateSyncPasscode(), generateSyncPasscode());
});

test("normalizeSyncPasscode accepts spaces or hyphens and rejects wrong word counts", () => {
  assert.equal(
    normalizeSyncPasscode("  Velvet Cinema, Moon  Spark_River-Gold "),
    "velvet-cinema-moon-spark-river-gold"
  );
  assert.equal(normalizeSyncPasscode("only-five-words-right-here"), null);
  assert.equal(normalizeSyncPasscode("one-two-three-four-five-six-seven"), null);
  assert.equal(normalizeSyncPasscode("velvet-cinema-123-spark-river-gold"), null);
});

test("hashSyncPasscode is deterministic and 64-char hex", () => {
  const h1 = hashSyncPasscode("velvet-cinema-moon-spark-river-gold");
  const h2 = hashSyncPasscode("velvet-cinema-moon-spark-river-gold");
  assert.equal(h1, h2);
  assert.equal(h1.length, 64);
  assert.notEqual(h1, hashSyncPasscode("amber-cinema-moon-spark-river-gold"));
});
