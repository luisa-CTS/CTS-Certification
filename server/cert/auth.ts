// Candidate sessions for the public certification. Kept apart from the staff session on purpose:
// different cookie, different signing key and payload, so a candidate can never pass requireUser/requireManager.
import crypto from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import type { Candidate } from "../../shared/types";
import { currentUser } from "../auth";
import { ensureStaffPlayer, getCandidate } from "./store";

const COOKIE = "cts_cand";
const MAX_AGE_S = 30 * 24 * 3600;
const SECRET = (process.env.SESSION_SECRET || crypto.randomBytes(32).toString("hex")) + ":candidate";

interface CandSession {
  kind: "candidate";
  cid: string;
  exp: number;
}

const hmac = (data: string) => crypto.createHmac("sha256", SECRET).update(data).digest("base64url");

export function signCandidate(cid: string, now = Date.now()): string {
  const body = Buffer.from(JSON.stringify({ kind: "candidate", cid, exp: now + MAX_AGE_S * 1000 })).toString("base64url");
  return `${body}.${hmac(body)}`;
}

export function verifyCandidate(token: string): string | null {
  const [body, mac] = token.split(".");
  if (!body || !mac) return null;
  const expected = hmac(body);
  if (mac.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expected))) return null;
  try {
    const s = JSON.parse(Buffer.from(body, "base64url").toString()) as CandSession;
    return s.kind === "candidate" && s.exp > Date.now() ? s.cid : null;
  } catch {
    return null;
  }
}

function readCookie(req: Request): string | null {
  for (const part of (req.headers.cookie ?? "").split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === COOKIE) return decodeURIComponent(v.join("="));
  }
  return null;
}

const flags = (req: Request) => `HttpOnly; Path=/; SameSite=Lax${req.secure ? "; Secure" : ""}`;

export function startCandidateSession(res: Response, req: Request, cid: string) {
  res.setHeader("Set-Cookie", `${COOKIE}=${signCandidate(cid)}; ${flags(req)}; Max-Age=${MAX_AGE_S}`);
}

export function endCandidateSession(res: Response, req: Request) {
  res.setHeader("Set-Cookie", `${COOKIE}=; ${flags(req)}; Max-Age=0`);
}

export function currentCandidateId(req: Request): string | null {
  const token = readCookie(req);
  return token ? verifyCandidate(token) : null;
}

/**
 * The player behind this request: a candidate (email + PIN cookie) or a CTS staff member signed in with Google,
 * who gets the same onboarding through a player record created on first visit.
 */
export function currentPlayer(req: Request): Candidate | null {
  const cid = currentCandidateId(req);
  const candidate = cid ? getCandidate(cid) : null;
  if (candidate) return candidate;
  const staff = currentUser(req);
  return staff ? ensureStaffPlayer(staff.email, staff.name) : null;
}

export function requireCandidate(req: Request, res: Response, next: NextFunction) {
  const player = currentPlayer(req);
  if (!player) return void res.status(401).json({ error: "Sign in with your email and PIN." });
  res.locals.candidate = player;
  next();
}

// ---------- brute-force and spam limits (in memory; reset on restart, which is fine at this scale) ----------

const LOCK_AFTER = 5;
const LOCK_MS = 15 * 60_000;
const fails = new Map<string, { count: number; until: number }>();

/** Milliseconds left on a PIN lockout for this email, or 0. */
export function lockedFor(email: string, now = Date.now()): number {
  const f = fails.get(email.toLowerCase());
  return f && f.until > now ? f.until - now : 0;
}

export function recordPinFailure(email: string, now = Date.now()) {
  const key = email.toLowerCase();
  const f = fails.get(key);
  const count = (f && f.until <= now && f.count >= LOCK_AFTER ? 0 : f?.count ?? 0) + 1;
  fails.set(key, { count, until: count >= LOCK_AFTER ? now + LOCK_MS : 0 });
}

export const clearPinFailures = (email: string) => fails.delete(email.toLowerCase());

const hits = new Map<string, number[]>();

/** Sliding-window limiter: true when this key may do one more action. */
export function allow(key: string, max: number, windowMs: number, now = Date.now()): boolean {
  const recent = (hits.get(key) ?? []).filter((t) => t > now - windowMs);
  if (recent.length >= max) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  return true;
}
