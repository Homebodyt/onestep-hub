import crypto from 'node:crypto';
import type { UserRole } from '../src/types/portal.ts';

const EPHEMERAL_SESSION_SECRET = crypto.randomBytes(32).toString('hex');

export function resolveSessionSecret(dbSecret?: string): string {
  const fromEnv = process.env.SESSION_SECRET?.trim();
  if (fromEnv && fromEnv.length >= 16) return fromEnv;
  if (dbSecret && dbSecret.length >= 16) return dbSecret;
  return EPHEMERAL_SESSION_SECRET;
}

export function generateRandomSecret(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function hashSecret(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifySecret(plain: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(plain, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function timingSafeEqualText(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export interface SessionPayload {
  userId: number;
  role: UserRole;
  loginId: string;
  exp: number;
}

export const SESSION_COOKIE_NAME = 'hicampus_session';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 14; // 14 days
const SESSION_TTL_MS = SESSION_TTL_SECONDS * 1000;

export function signSessionToken(
  input: {
    userId: number;
    role: UserRole;
    loginId: string;
  },
  dbSecret?: string
): string {
  const secret = resolveSessionSecret(dbSecret);
  const payload: SessionPayload = {
    ...input,
    exp: Date.now() + SESSION_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', secret)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(
  token: string,
  dbSecret?: string
): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;
  const secret = resolveSessionSecret(dbSecret);
  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(encoded)
    .digest('base64url');
  if (!timingSafeEqualText(providedSig, expectedSig)) {
    return null;
  }
  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as SessionPayload;
    if (
      typeof parsed.userId !== 'number' ||
      typeof parsed.loginId !== 'string' ||
      typeof parsed.exp !== 'number' ||
      parsed.exp < Date.now()
    ) {
      return null;
    }
    if (
      parsed.role !== 'admin' &&
      parsed.role !== 'homeroom' &&
      parsed.role !== 'student'
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function parseCookieValue(
  cookieHeader: string | undefined,
  name: string
): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(';');
  for (const raw of parts) {
    const idx = raw.indexOf('=');
    if (idx === -1) continue;
    const key = raw.slice(0, idx).trim();
    if (key === name) {
      const val = raw.slice(idx + 1).trim();
      return val ? decodeURIComponent(val) : null;
    }
  }
  return null;
}

export function buildSessionCookie(token: string, isHttps: boolean): string {
  const base = `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; Max-Age=${SESSION_TTL_SECONDS}`;
  return isHttps ? `${base}; SameSite=None; Secure` : `${base}; SameSite=Lax`;
}

export function buildClearSessionCookie(isHttps: boolean): string {
  const base = `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; Max-Age=0`;
  return isHttps ? `${base}; SameSite=None; Secure` : `${base}; SameSite=Lax`;
}

export interface ParsedStudentId {
  studentId: string;
  grade: number;
  classNum: number;
  studentNum: number;
}

/**
 * Validates a 5-digit Korean high school student ID:
 * - Digit 1: Grade (1-3)
 * - Digits 2-3: Class (01-20)
 * - Digits 4-5: Student number (01-50)
 */
export function parseStudentId(raw: string): ParsedStudentId | null {
  const cleaned = raw.trim();
  if (!/^\d{5}$/.test(cleaned)) return null;
  const grade = Number(cleaned.slice(0, 1));
  const classNum = Number(cleaned.slice(1, 3));
  const studentNum = Number(cleaned.slice(3, 5));
  if (grade < 1 || grade > 3) return null;
  if (classNum < 1 || classNum > 20) return null;
  if (studentNum < 1 || studentNum > 50) return null;
  return {
    studentId: cleaned,
    grade,
    classNum,
    studentNum,
  };
}

export function sanitizeHttpUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}
