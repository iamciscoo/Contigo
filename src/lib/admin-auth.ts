import crypto from "node:crypto";

export const ADMIN_COOKIE_NAME = "contigo_admin";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function sha256(value: string): Buffer {
  return crypto.createHash("sha256").update(value, "utf8").digest();
}

export function getAdminSecret(): string {
  return process.env.ADMIN_PASSWORD?.trim() ?? "";
}

export function isAdminConfigured(): boolean {
  return getAdminSecret().length >= 8;
}

export function verifyAdminPassword(candidate: string, secret = getAdminSecret()): boolean {
  if (!secret || secret.length < 8 || !candidate) return false;
  return crypto.timingSafeEqual(sha256(candidate), sha256(secret));
}

function signPayload(payload: string, secret: string): string {
  return crypto
    .createHmac("sha256", sha256(`contigo-admin-v1:${secret}`))
    .update(payload, "utf8")
    .digest("base64url");
}

export function createAdminToken(
  secret = getAdminSecret(),
  nowMs = Date.now()
): string {
  if (!secret) throw new Error("ADMIN_PASSWORD is not configured.");
  const exp = nowMs + SESSION_TTL_MS;
  const nonce = crypto.randomBytes(12).toString("base64url");
  const payload = `${exp}.${nonce}`;
  const sig = signPayload(payload, secret);
  return `${payload}.${sig}`;
}

export function verifyAdminToken(
  token: string | undefined | null,
  secret = getAdminSecret(),
  nowMs = Date.now()
): boolean {
  if (!token || !secret || secret.length < 8) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [expStr, nonce, sig] = parts;
  if (!expStr || !nonce || !sig) return false;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp <= nowMs) return false;
  const expected = signPayload(`${expStr}.${nonce}`, secret);
  const a = Buffer.from(sig, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
