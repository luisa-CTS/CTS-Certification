// Certification persistence: candidates (talent pool), their game progress, exam attempts, certificates and CVs.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { Candidate, Certificate, Deliverable, ExamAttempt, HireProgress, StageResult } from "../../shared/types";
import { DATA_DIR, dataFile, readJson, writeJson } from "../json";

const CANDIDATES = dataFile("candidates.json");
const PROGRESS = dataFile("candidate-progress.json");
const ATTEMPTS = dataFile("exam-attempts.json");
const CERTIFICATES = dataFile("certificates.json");
export const CV_DIR = path.join(DATA_DIR, "cvs");

export class CertStoreError extends Error {}

/** Player as stored: the PIN hash never leaves this module except for verification. Staff have no PIN (""). */
interface StoredCandidate extends Candidate {
  pinHash: string;
}

const strip = ({ pinHash: _pin, ...c }: StoredCandidate): Candidate => ({ ...c, kind: c.kind ?? "candidate" });
const all = () => readJson<StoredCandidate[]>(CANDIDATES, []);
const saveAll = (list: StoredCandidate[]) => writeJson(CANDIDATES, list);

// ---------- PIN ----------

export const isValidPin = (pin: string) => /^\d{4,6}$/.test(pin);

export function hashPin(pin: string): string {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(pin, salt, 32);
  return `scrypt:${salt.toString("hex")}:${hash.toString("hex")}`;
}

export function checkPin(pin: string, stored: string): boolean {
  const [kind, saltHex, hashHex] = stored.split(":");
  if (kind !== "scrypt" || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, "hex");
  const got = crypto.scryptSync(pin, Buffer.from(saltHex, "hex"), expected.length);
  return crypto.timingSafeEqual(got, expected);
}

// ---------- candidates ----------

export function getCandidates(): Candidate[] {
  return all().map(strip);
}

export function getCandidate(id: string): Candidate | null {
  const c = all().find((x) => x.id === id);
  return c ? strip(c) : null;
}

export interface NewCandidate {
  name: string;
  email: string;
  phone: string;
  country: string;
  linkedin: string;
  pin: string;
}

export function addCandidate(input: NewCandidate): Candidate {
  const list = all();
  const email = input.email.trim().toLowerCase();
  if (list.some((c) => c.email === email)) {
    throw new CertStoreError("This email is already registered. Sign in with your email and PIN instead.");
  }
  const now = Date.now();
  const c: StoredCandidate = {
    id: crypto.randomBytes(9).toString("base64url"),
    kind: "candidate",
    name: input.name.trim(),
    email,
    phone: input.phone.trim(),
    country: input.country.trim(),
    linkedin: input.linkedin.trim(),
    cvFile: null,
    createdAt: now,
    consentAt: now,
    certificateId: null,
    certifiedAt: null,
    pinHash: hashPin(input.pin),
  };
  saveAll([...list, c]);
  return strip(c);
}

/** Returns the candidate when the email + PIN match, otherwise null. Staff (no PIN) never sign in this way. */
export function authenticate(email: string, pin: string): Candidate | null {
  const c = all().find((x) => x.email === email.trim().toLowerCase());
  if (!c || !c.pinHash) {
    hashPin(pin); // same work either way, so timing doesn't reveal which emails exist
    return null;
  }
  return checkPin(pin, c.pinHash) ? strip(c) : null;
}

/** The player record of a CTS staff member signed in with Google, created on their first visit. */
export function ensureStaffPlayer(email: string, name: string): Candidate {
  const list = all();
  const key = email.trim().toLowerCase();
  const found = list.find((x) => x.email === key);
  if (found) return strip(found);
  const now = Date.now();
  const c: StoredCandidate = {
    id: crypto.randomBytes(9).toString("base64url"),
    kind: "staff",
    name: name.trim() || key.split("@")[0],
    email: key,
    phone: "",
    country: "",
    linkedin: "",
    cvFile: null,
    createdAt: now,
    consentAt: now,
    certificateId: null,
    certifiedAt: null,
    pinHash: "",
  };
  saveAll([...list, c]);
  return strip(c);
}

function patch(id: string, fn: (c: StoredCandidate) => void): Candidate {
  const list = all();
  const c = list.find((x) => x.id === id);
  if (!c) throw new CertStoreError("Candidate not found.");
  fn(c);
  saveAll(list);
  return strip(c);
}

export const setPin = (id: string, pin: string) => patch(id, (c) => { c.pinHash = hashPin(pin); });

export function saveCv(id: string, pdf: Buffer): Candidate {
  fs.mkdirSync(CV_DIR, { recursive: true });
  const file = `${id}.pdf`;
  const tmp = path.join(CV_DIR, file + ".tmp");
  fs.writeFileSync(tmp, pdf);
  fs.renameSync(tmp, path.join(CV_DIR, file));
  return patch(id, (c) => { c.cvFile = file; });
}

export const cvPath = (c: Candidate) => (c.cvFile ? path.join(CV_DIR, path.basename(c.cvFile)) : null);

/** Removes everything CTS holds about a candidate (data-protection request). */
export function removeCandidate(id: string) {
  const c = all().find((x) => x.id === id);
  if (!c) return;
  saveAll(all().filter((x) => x.id !== id));
  const p = readJson<Record<string, HireProgress>>(PROGRESS, {});
  delete p[id];
  writeJson(PROGRESS, p);
  const a = readJson<Record<string, ExamAttempt[]>>(ATTEMPTS, {});
  delete a[id];
  writeJson(ATTEMPTS, a);
  writeJson(CERTIFICATES, getCertificates().filter((x) => x.candidateId !== id));
  const cv = cvPath(c);
  if (cv) fs.rmSync(cv, { force: true });
  const d = readJson<Record<string, Deliverable[]>>(DELIVERABLES, {});
  delete d[id];
  writeJson(DELIVERABLES, d);
  fs.rmSync(path.join(DELIVERABLE_DIR, path.basename(id)), { recursive: true, force: true });
}

// ---------- deliverables (handed in, never reviewed) ----------

const DELIVERABLES = dataFile("deliverables.json");
const DELIVERABLE_DIR = path.join(DATA_DIR, "deliverables");
const MAX_DELIVERABLES = 300;

export function getDeliverables(id: string): Deliverable[] {
  return readJson<Record<string, Deliverable[]>>(DELIVERABLES, {})[id] ?? [];
}

export function addDeliverable(
  id: string,
  input: { taskId: string; taskName: string; text: string; file: { name: string; type: string; ext: string; data: Buffer } | null },
): Deliverable {
  const allD = readJson<Record<string, Deliverable[]>>(DELIVERABLES, {});
  const mine = allD[id] ?? [];
  if (mine.length >= MAX_DELIVERABLES) throw new CertStoreError("You've reached the limit of hand-ins. Contact CTS.");
  const d: Deliverable = {
    id: crypto.randomBytes(8).toString("hex"),
    taskId: input.taskId,
    taskName: input.taskName,
    at: Date.now(),
    text: input.text,
    file: input.file ? { name: input.file.name, size: input.file.data.length, type: input.file.type } : null,
  };
  if (input.file) {
    const dir = path.join(DELIVERABLE_DIR, path.basename(id));
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `${d.id}.${input.file.ext}`), input.file.data);
  }
  allD[id] = [...mine, d];
  writeJson(DELIVERABLES, allD);
  return d;
}

/** Path of a deliverable's file, or null. */
export function deliverableFile(id: string, deliverableId: string): { path: string; d: Deliverable } | null {
  const d = getDeliverables(id).find((x) => x.id === deliverableId);
  if (!d?.file) return null;
  const dir = path.join(DELIVERABLE_DIR, path.basename(id));
  const match = fs.existsSync(dir) ? fs.readdirSync(dir).find((f) => f.startsWith(`${d.id}.`)) : undefined;
  return match ? { path: path.join(dir, match), d } : null;
}

// ---------- progress ----------

export function getCandidateProgress(id: string): HireProgress {
  const p = readJson<Record<string, Partial<HireProgress>>>(PROGRESS, {})[id] ?? {};
  return { ...p, cleared: p.cleared ?? {}, checkins: p.checkins ?? {} };
}

/** Bolts the player can spend: what the current progress is worth, plus bolts banked by resets, minus purchases. */
export const walletOf = (p: HireProgress) =>
  Object.values(p.cleared).reduce((s, r) => s + r.coins, 0) + (p.banked ?? 0) - (p.spent ?? 0);

/** SAVE: progress is already stored after every action; this records the moment the player saved. */
export function markSaved(id: string): number {
  const p = getCandidateProgress(id);
  p.savedAt = Date.now();
  saveProgress(id, p);
  return p.savedAt;
}

/**
 * RESET: forgets which of these tasks were studied and built, so they can be done again. The bolts they earned
 * stay in the wallet (banked), and so does the gear. The final exam's result is never touched.
 */
export function resetProgress(id: string, taskIds: Iterable<string>, keep: Set<string>) {
  const p = getCandidateProgress(id);
  for (const t of taskIds) {
    if (keep.has(t)) continue;
    if (p.cleared[t]) {
      p.banked = (p.banked ?? 0) + p.cleared[t].coins;
      delete p.cleared[t];
    }
    delete p.checkins[t];
  }
  saveProgress(id, p);
}

export function buyGear(id: string, itemId: string, price: number) {
  const p = getCandidateProgress(id);
  const owned = p.owned ?? [];
  if (owned.includes(itemId)) return;
  if (walletOf(p) < price) throw new CertStoreError("Not enough bolts yet. Build more stages to earn them.");
  p.owned = [...owned, itemId];
  p.spent = (p.spent ?? 0) + price;
  saveProgress(id, p);
}

export function wearGear(id: string, slot: string, itemId: string) {
  const p = getCandidateProgress(id);
  p.wearing = { ...(p.wearing ?? {}), [slot]: itemId };
  saveProgress(id, p);
}

function saveProgress(id: string, p: HireProgress) {
  const allP = readJson<Record<string, HireProgress>>(PROGRESS, {});
  allP[id] = p;
  writeJson(PROGRESS, allP);
}

/** Studying a module is self-certified: it unlocks straight away, with no manager review. */
export function markStudied(id: string, taskIds: string[]) {
  const p = getCandidateProgress(id);
  const now = Date.now();
  for (const t of taskIds) p.checkins[t] ??= { at: now, status: "approved", reviewedBy: "self-study", reviewedAt: now };
  saveProgress(id, p);
}

export function saveCandidateStageResult(id: string, taskId: string, result: StageResult) {
  const p = getCandidateProgress(id);
  const prev = p.cleared[taskId];
  if (!prev || result.coins > prev.coins) p.cleared[taskId] = result;
  saveProgress(id, p);
  return p.cleared[taskId];
}

// ---------- exam attempts ----------

export function getAttempts(id: string): ExamAttempt[] {
  return readJson<Record<string, ExamAttempt[]>>(ATTEMPTS, {})[id] ?? [];
}

export function saveAttempts(id: string, attempts: ExamAttempt[]) {
  const a = readJson<Record<string, ExamAttempt[]>>(ATTEMPTS, {});
  a[id] = attempts;
  writeJson(ATTEMPTS, a);
}

/** Manager reset: clears unpassed attempts so the candidate can try again right away. */
export function resetAttempts(id: string) {
  saveAttempts(id, getAttempts(id).filter((a) => a.passed));
}

// ---------- certificates ----------

export function getCertificates(): Certificate[] {
  return readJson<Certificate[]>(CERTIFICATES, []);
}

export const getCertificate = (certId: string) =>
  getCertificates().find((c) => c.id.toUpperCase() === certId.trim().toUpperCase()) ?? null;

export function issueCertificate(cert: Certificate) {
  writeJson(CERTIFICATES, [...getCertificates(), cert]);
  patch(cert.candidateId, (c) => { c.certificateId = cert.id; c.certifiedAt = cert.issuedAt; });
}
