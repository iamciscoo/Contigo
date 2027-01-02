import assert from "node:assert/strict";
import test from "node:test";
import {
  createAdminToken,
  verifyAdminPassword,
  verifyAdminToken,
} from "../admin-auth.ts";

test("verifyAdminPassword matches exact secret and rejects short or wrong input", () => {
  assert.equal(verifyAdminPassword("super-secret-123", "super-secret-123"), true);
  assert.equal(verifyAdminPassword("wrong-password", "super-secret-123"), false);
  assert.equal(verifyAdminPassword("short", "short"), false);
  assert.equal(verifyAdminPassword("", "super-secret-123"), false);
});

test("createAdminToken and verifyAdminToken accept valid token and reject tampered or expired", () => {
  const secret = "contigo-test-secret-999";
  const now = 1_800_000_000_000;
  const token = createAdminToken(secret, now);

  assert.equal(verifyAdminToken(token, secret, now + 1000), true);
  assert.equal(verifyAdminToken(token, "other-secret-999", now + 1000), false);
  assert.equal(verifyAdminToken(`${token}x`, secret, now + 1000), false);
  assert.equal(verifyAdminToken(token, secret, now + 8 * 24 * 60 * 60 * 1000), false);
});
