// CTS-only sign-in: Google ID tokens restricted to the company Workspace domain, kept in a signed cookie.
import crypto from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { OAuth2Client } from "google-auth-library";
import access from "../config/access.json";

export interface SessionUser {
  email: string;
  name: string;
  picture?: string;
}

interface Session extends SessionUser {
  exp: number;
}

const COOKIE = "cts_session";
const MAX_AGE_S = 7 * 24 * 3600;
// Without SESSION_SECRET every restart signs everyone out, which is acceptable for a local prototype.
const SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString("hex");

export const DOMAIN = access.allowedDomain.toLowerCase();
export const googleClientId = () => process.env.GOOGLE_CLIENT_ID ?? "";
export const devLoginEnabled = () => process.env.DEV_LOGIN === "1";

export const isCtsEmail = (email: string) => email.toLowerCase().endsWith("@" + DOMAIN);
export const isManager = (email: string) =>
  access.managers.some((m) => m.toLowerCase() === email.toLowerCase());

const hmac = (data: string) => crypto.createHmac("sha256", SECRET).update(data).digest("base64url");

function sign(session: Session) {
  const body = Buffer.from(JSON.stringify(session)).toString("base64url");
  return `${body}.${hmac(body)}`;
}

function verify(token: string): Session | null {
  const [body, mac] = token.split(".");
  if (!body || !mac) return null;
  const expected = hmac(body);
  if (mac.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expected))) return null;
  try {
    const s = JSON.parse(Buffer.from(body, "base64url").toString()) as Session;
    return s.exp > Date.now() && isCtsEmail(s.email) ? s : null;
  } catch {
    return null;
  }
}

function readCookie(req: Request): string | null {
  const header = req.headers.cookie ?? "";
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === COOKIE) return decodeURIComponent(v.join("="));
  }
  return null;
}

export function currentUser(req: Request): SessionUser | null {
  const token = readCookie(req);
  return token ? verify(token) : null;
}

// Secure cookies whenever the app is served over HTTPS (hosted), plain on localhost.
const flags = (req?: Request) => `HttpOnly; Path=/; SameSite=Lax${req?.secure ? "; Secure" : ""}`;

export function startSession(res: Response, user: SessionUser, req?: Request) {
  const token = sign({ ...user, email: user.email.toLowerCase(), exp: Date.now() + MAX_AGE_S * 1000 });
  res.setHeader("Set-Cookie", `${COOKIE}=${token}; ${flags(req)}; Max-Age=${MAX_AGE_S}`);
}

export function endSession(res: Response, req?: Request) {
  res.setHeader("Set-Cookie", `${COOKIE}=; ${flags(req)}; Max-Age=0`);
}

let client: OAuth2Client | null = null;

/** Verifies a Google Sign-In credential and enforces the CTS Workspace domain. */
export async function verifyGoogleCredential(credential: string): Promise<SessionUser> {
  const audience = googleClientId();
  if (!audience) throw new AuthError("Google Sign-In is not configured (GOOGLE_CLIENT_ID missing).");
  client ??= new OAuth2Client(audience);
  const ticket = await client.verifyIdToken({ idToken: credential, audience });
  const p = ticket.getPayload();
  if (!p?.email || !p.email_verified) throw new AuthError("Google account email is not verified.");
  if (p.hd?.toLowerCase() !== DOMAIN || !isCtsEmail(p.email)) {
    throw new AuthError(`Only @${DOMAIN} accounts can sign in.`);
  }
  return { email: p.email.toLowerCase(), name: p.name ?? p.email, picture: p.picture };
}

export class AuthError extends Error {}

export function requireUser(req: Request, res: Response, next: NextFunction) {
  const user = currentUser(req);
  if (!user) return void res.status(401).json({ error: "Sign in with your CTS account." });
  res.locals.user = user;
  next();
}

export function requireManager(req: Request, res: Response, next: NextFunction) {
  const user = currentUser(req);
  if (!user) return void res.status(401).json({ error: "Sign in with your CTS account." });
  if (!isManager(user.email)) return void res.status(403).json({ error: "Managers only." });
  res.locals.user = user;
  next();
}
