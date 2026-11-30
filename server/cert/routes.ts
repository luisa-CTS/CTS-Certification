// Public certification API (/api/cert) and the managers' talent pool (/api/talent).
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import express, { type Request, type Response } from "express";
import { config as gameConfig } from "../mapping";
import { completeStage, PlayError, stageQuiz } from "../play";
import { getQuizzes } from "../store";
import { loadTemplate } from "../template";
import {
  EXAM_STAGE_ID, type Candidate, type CandidateMe, type ExamAttempt, type ExamResult, type ExamStart,
  type PersonView, type TalentRow, type TalentView, type VerifyResult, type WorldView,
} from "../../shared/types";
import {
  allow, clearPinFailures, currentPlayer, endCandidateSession, lockedFor, recordPinFailure, requireCandidate,
  startCandidateSession,
} from "./auth";
import { certificatePdf } from "./certificate";
import { cert, certModules, certTemplate, certWorlds, examBank, moduleContent } from "./content";
import { blockReason, drawQuestions, examStatus, newCertificateId, score } from "./exam";
import { inlineable, mimeOf, taskFilePath } from "./files";
import { libraryEntry, libraryIndex } from "./library";
import {
  CertStoreError, addCandidate, addDeliverable, authenticate, cvPath, deliverableFile, getAttempts, getCandidate,
  getCandidateProgress, getCandidates, getCertificate, getCertificates, getDeliverables, isValidPin, issueCertificate,
  buyGear, markSaved, markStudied, removeCandidate, resetAttempts, resetProgress, saveAttempts, saveCandidateStageResult,
  saveCv, setPin, walletOf, wearGear,
} from "./store";
import { approvedQuizKeys } from "../store";
import { rootOf } from "../mapping";
import { gearById, wornGear } from "../../shared/gear";

type Handler = (req: Request, res: Response) => unknown;
const wrap = (fn: Handler) => (req: Request, res: Response) => {
  Promise.resolve()
    .then(() => fn(req, res))
    .catch((err: Error) => {
      const status = err instanceof CertStoreError ? 400 : err instanceof PlayError ? err.status : 500;
      if (status === 500) console.error(err);
      res.status(status).json({ error: status === 500 ? "Something went wrong. Please try again." : err.message });
    });
};

const tasks = () => certTemplate(loadTemplate());
const ip = (req: Request) => req.ip ?? "unknown";
const baseUrl = (req: Request) => process.env.PUBLIC_URL || `${req.protocol}://${req.get("host")}`;
const meOf = (c: Candidate): CandidateMe => ({
  id: c.id, kind: c.kind, name: c.name, email: c.email, hasCv: Boolean(c.cvFile), certificateId: c.certificateId,
});

export function candidateView(c: Candidate): WorldView {
  const progress = getCandidateProgress(c.id);
  const attempts = getAttempts(c.id);
  const built = certWorlds(tasks(), progress, approvedQuizKeys(), (cleared, total) =>
    examStatus(attempts, cleared, total, c.certificateId));
  const owned = (progress.owned ?? []).filter((id) => gearById(id));
  return {
    player: { id: c.id, name: c.name },
    worlds: built.worlds,
    powerUps: built.powerUps,
    totals: built.totals,
    exam: built.exam,
    fetchedAt: Date.now(),
    locker: {
      bolts: Math.max(0, walletOf(progress)),
      owned,
      wearing: wornGear(progress.wearing, owned),
      savedAt: progress.savedAt ?? null,
    },
  };
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const clean = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);

// =====================================================================================
// Public certification API
// =====================================================================================

export const certRouter = express.Router();

/** Landing-page summary: what the certification covers and the exam rules. */
certRouter.get("/info", (_req, res) => {
  const modules = certModules(tasks());
  const view = certWorlds(tasks(), { cleared: {}, checkins: {} }, new Set(), (c, t) => examStatus([], c, t, null));
  res.json({
    title: cert.title,
    contactEmail: cert.contactEmail ?? null,
    exam: { questions: cert.exam.questions, passPct: cert.exam.passPct, maxAttempts: cert.exam.maxAttempts, cooldownHours: cert.exam.cooldownHours },
    modules: modules.length,
    worlds: view.worlds.map((w) => ({ id: w.id, name: w.name, modules: w.stages.filter((s) => !s.isCastle).map((s) => s.name) })),
  });
});

certRouter.post("/register", wrap((req, res) => {
  const b = req.body ?? {};
  if (clean(b.website, 200)) throw new CertStoreError("Registration failed."); // honeypot: humans never see this field
  if (!allow(`reg:${ip(req)}`, 5, 3_600_000)) {
    return res.status(429).json({ error: "Too many registrations from this network. Try again in an hour." });
  }
  const input = {
    name: clean(b.name, 100), email: clean(b.email, 200).toLowerCase(), phone: clean(b.phone, 40),
    country: clean(b.country, 80), linkedin: clean(b.linkedin, 300), pin: String(b.pin ?? ""),
  };
  if (input.name.length < 2) throw new CertStoreError("Please enter your full name.");
  if (!EMAIL.test(input.email)) throw new CertStoreError("Please enter a valid email.");
  if (!/^[+()\d\s.-]{6,40}$/.test(input.phone)) throw new CertStoreError("Please enter a valid phone number.");
  if (input.country.length < 2) throw new CertStoreError("Please enter your country.");
  if (input.linkedin && !/^https?:\/\/([\w-]+\.)*linkedin\.com\//i.test(input.linkedin)) {
    throw new CertStoreError("LinkedIn must be a link to your linkedin.com profile.");
  }
  if (!isValidPin(input.pin)) throw new CertStoreError("Your PIN must be 4 to 6 digits.");
  if (b.consent !== true) throw new CertStoreError("Please accept the data notice to register.");
  const c = addCandidate(input);
  startCandidateSession(res, req, c.id);
  res.json(meOf(c));
}));

certRouter.post("/login", wrap((req, res) => {
  const email = clean(req.body?.email, 200).toLowerCase();
  const pin = String(req.body?.pin ?? "");
  if (!allow(`login:${ip(req)}`, 30, 10 * 60_000)) {
    return res.status(429).json({ error: "Too many sign-in attempts. Wait a few minutes and try again." });
  }
  const wait = lockedFor(email);
  if (wait) return res.status(429).json({ error: `Too many wrong PINs. Try again in ${Math.ceil(wait / 60_000)} minutes.` });
  const c = authenticate(email, pin);
  if (!c) {
    recordPinFailure(email);
    return res.status(401).json({ error: "Email or PIN is incorrect." });
  }
  clearPinFailures(email);
  startCandidateSession(res, req, c.id);
  res.json(meOf(c));
}));

certRouter.post("/logout", (req, res) => {
  endCandidateSession(res, req);
  res.json({ ok: true });
});

certRouter.get("/me", (req, res) => {
  const c = currentPlayer(req);
  if (!c) return res.status(401).json({ error: "Not signed in." });
  res.json(meOf(c));
});

certRouter.get("/verify/:certId", (req, res) => {
  const c = getCertificate(req.params.certId);
  const body: VerifyResult = c
    ? { valid: true, id: c.id, name: c.name, pct: c.pct, issuedAt: c.issuedAt, title: cert.title }
    : { valid: false, id: req.params.certId };
  res.json(body);
});

// ---------- signed-in candidate ----------

const cand = (res: Response) => res.locals.candidate as Candidate;

certRouter.post("/cv", requireCandidate, express.raw({ type: "application/pdf", limit: "5mb" }), wrap((req, res) => {
  const body = req.body as Buffer;
  if (!Buffer.isBuffer(body) || body.length < 5 || body.subarray(0, 5).toString("latin1") !== "%PDF-") {
    throw new CertStoreError("Your CV must be a PDF file (5 MB max).");
  }
  res.json(meOf(saveCv(cand(res).id, body)));
}));

certRouter.get("/world", requireCandidate, (_req, res) => {
  res.json(candidateView(cand(res)));
});

certRouter.get("/module/:taskId", requireCandidate, (req, res) => {
  const m = moduleContent(tasks(), req.params.taskId);
  if (!m) return res.status(404).json({ error: "Module not found." });
  m.deliverables = getDeliverables(cand(res).id).filter((d) => d.taskId === m.taskId);
  res.json(m);
});

// ---------- deliverables: handed in for the manager to see, never reviewed, never blocking ----------

const moduleTask = (taskId: string) => {
  const t = certModules(tasks()).find((x) => x.id === taskId);
  if (!t) throw new PlayError("Module not found.", 404);
  return t;
};

/** A written answer. */
certRouter.post("/deliverable/:taskId", requireCandidate, wrap((req, res) => {
  const t = moduleTask(req.params.taskId);
  const text = clean(req.body?.text, 20_000);
  if (!text) throw new CertStoreError("Write your answer, or attach a file instead.");
  if (!allow(`deliv:${cand(res).id}`, 30, 3_600_000)) {
    return res.status(429).json({ error: "Too many hand-ins in the last hour. Try again later." });
  }
  res.json(addDeliverable(cand(res).id, { taskId: t.id, taskName: t.name, text, file: null }));
}));

/** File types a deliverable may be, checked by their first bytes rather than the browser's say-so. */
const FILE_KINDS: { ext: string; type: string; magic: (b: Buffer) => boolean }[] = [
  { ext: "pdf", type: "application/pdf", magic: (b) => b.subarray(0, 5).toString("latin1") === "%PDF-" },
  { ext: "png", type: "image/png", magic: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { ext: "jpg", type: "image/jpeg", magic: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { ext: "zip", type: "application/zip", magic: (b) => b.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04])) },
];

/** A file (PDF, PNG, JPG or ZIP, 20 MB max), with an optional note in ?text=. */
certRouter.post(
  "/deliverable/:taskId/file",
  requireCandidate,
  express.raw({ type: () => true, limit: "20mb" }),
  wrap((req, res) => {
    const t = moduleTask(req.params.taskId);
    const data = req.body as Buffer;
    const kind = Buffer.isBuffer(data) && data.length > 8 ? FILE_KINDS.find((k) => k.magic(data)) : undefined;
    if (!kind) throw new CertStoreError("Hand in a PDF, PNG, JPG or ZIP file (20 MB max).");
    if (!allow(`deliv:${cand(res).id}`, 30, 3_600_000)) {
      return res.status(429).json({ error: "Too many hand-ins in the last hour. Try again later." });
    }
    const name = clean(req.query.name, 120).replace(/[\\/:*?"<>|]+/g, "_") || `deliverable.${kind.ext}`;
    res.json(addDeliverable(cand(res).id, {
      taskId: t.id, taskName: t.name, text: clean(req.query.text, 2000),
      file: { name, type: kind.type, ext: kind.ext, data },
    }));
  }),
);

function sendDeliverable(res: Response, playerId: string, deliverableId: string) {
  const f = deliverableFile(playerId, deliverableId);
  if (!f) return res.status(404).json({ error: "File not found." });
  res.setHeader("Content-Type", f.d.file!.type);
  res.setHeader("Content-Disposition", `inline; filename="${f.d.file!.name.replace(/"/g, "")}"`);
  res.setHeader("X-Content-Type-Options", "nosniff");
  fs.createReadStream(f.path).pipe(res);
}

certRouter.get("/deliverable-file/:id", requireCandidate, (req, res) => {
  sendDeliverable(res, cand(res).id, req.params.id);
});

// ---------- task files (ClickUp attachments and files CTS adds) ----------

certRouter.get("/files/:taskId/:name", requireCandidate, (req, res) => {
  const task = tasks().find((t) => t.id === req.params.taskId);
  const file = task ? taskFilePath(task, req.params.name) : null;
  if (!file || !fs.existsSync(file)) return res.status(404).json({ error: "File not found." });
  const mime = mimeOf(file);
  const name = path.basename(file).replace(/"/g, "");
  res.setHeader("Content-Type", inlineable(mime) ? mime : "application/octet-stream");
  res.setHeader("Content-Disposition", `${inlineable(mime) ? "inline" : "attachment"}; filename="${name}"`);
  res.setHeader("X-Content-Type-Options", "nosniff");
  // sendFile handles Range requests, so videos can be scrubbed and large files resumed.
  res.sendFile(file, { headers: { "Cache-Control": "private, max-age=3600" } }, (err) => {
    if (err && !res.headersSent) res.status(404).json({ error: "File not found." });
  });
});

// ---------- library ----------

certRouter.get("/library", requireCandidate, (_req, res) => {
  res.json(libraryIndex());
});

certRouter.get("/library/:slug", requireCandidate, (req, res) => {
  const e = libraryEntry(req.params.slug);
  if (!e) return res.status(404).json({ error: "Page not found." });
  res.json(e);
});

/** "I've read it": marks the module (and its topics) as studied. Studying can't be undone. */
certRouter.post("/checkins", requireCandidate, (req, res) => {
  const c = cand(res);
  const ids = new Set(tasks().map((t) => t.id));
  const set = (req.body?.set ?? {}) as Record<string, boolean>;
  markStudied(c.id, Object.entries(set).filter(([id, on]) => on && ids.has(id)).map(([id]) => id));
  res.json(candidateView(c));
});

// ---------- save, reset and the gear shop ----------

/** SAVE button: progress is stored after every action already; this stamps the save time the job site shows. */
certRouter.post("/save", requireCandidate, (_req, res) => {
  markSaved(cand(res).id);
  res.json(candidateView(cand(res)));
});

/**
 * RESET: { world } starts that world over (its stages and boss; later worlds lock again until the boss is beaten
 * again), no world starts everything over. Studied and built marks go; bolts, gear, hand-ins, exam attempts and
 * the certificate stay.
 */
certRouter.post("/reset", requireCandidate, wrap((req, res) => {
  const c = cand(res);
  const all = tasks();
  const world = req.body?.world === undefined || req.body?.world === null ? null : Number(req.body.world);
  let ids: string[];
  if (world === null) {
    const p = getCandidateProgress(c.id);
    ids = [...Object.keys(p.cleared), ...Object.keys(p.checkins)];
  } else {
    const w = candidateView(c).worlds.find((x) => x.id === world);
    if (!w) throw new PlayError("World not found.", 404);
    const stageIds = new Set(w.stages.map((s) => s.taskId));
    const roots = rootOf(all);
    ids = [...stageIds, ...all.filter((t) => stageIds.has(roots.get(t.id) ?? "")).map((t) => t.id)];
  }
  resetProgress(c.id, ids, new Set([EXAM_STAGE_ID]));
  res.json(candidateView(c));
}));

certRouter.post("/gear/buy", requireCandidate, wrap((req, res) => {
  const c = cand(res);
  const item = gearById(String(req.body?.item ?? ""));
  if (!item) throw new PlayError("That item isn't in the shop.", 404);
  if (item.price > 0) buyGear(c.id, item.id, item.price);
  wearGear(c.id, item.slot, item.id);
  res.json(candidateView(c));
}));

certRouter.post("/gear/wear", requireCandidate, wrap((req, res) => {
  const c = cand(res);
  const item = gearById(String(req.body?.item ?? ""));
  if (!item) throw new PlayError("That item isn't in the shop.", 404);
  const owned = getCandidateProgress(c.id).owned ?? [];
  if (item.price > 0 && !owned.includes(item.id)) throw new CertStoreError("Buy it first.");
  wearGear(c.id, item.slot, item.id);
  res.json(candidateView(c));
}));

certRouter.get("/stage/:taskId/quiz", requireCandidate, (req, res) => {
  res.json(stageQuiz(candidateView(cand(res)).worlds, req.params.taskId));
});

certRouter.post("/stage/:taskId/complete", requireCandidate, wrap((req, res) => {
  const c = cand(res);
  if (req.params.taskId === EXAM_STAGE_ID) throw new PlayError("The final exam is submitted through the exam screen.", 400);
  res.json(completeStage(
    candidateView(c).worlds, req.params.taskId, req.body ?? {},
    (taskId, result) => saveCandidateStageResult(c.id, taskId, result),
    "Study the module first.",
  ));
}));

// ---------- final exam ----------

function bankById() {
  return new Map(examBank(tasks(), getQuizzes()).map((q) => [q.id, q]));
}

/** Hands out the open attempt, or starts a new one when the rules allow. Answers never leave the server. */
certRouter.post("/exam/start", requireCandidate, wrap((_req, res) => {
  const c = cand(res);
  const status = candidateView(c).exam!;
  const bank = bankById();
  let attempts = getAttempts(c.id);
  const open = attempts.find((a) => !a.submittedAt);

  const serve = (a: ExamAttempt): ExamStart => ({
    status: { ...status, inProgress: true },
    attempt: { id: a.id, questions: a.questionIds.map((id) => ({ q: bank.get(id)!.q, options: bank.get(id)!.options })) },
  });

  if (open && !status.passed) {
    // Keep the same questions on reload, unless a manager edited the bank in the meantime.
    if (open.questionIds.every((id) => bank.has(id))) return res.json(serve(open));
    attempts = attempts.filter((a) => a !== open);
    saveAttempts(c.id, attempts);
  }

  const reason = blockReason({ ...status, inProgress: false }, bank.size);
  if (reason) return res.json({ status, reason } satisfies ExamStart);

  const drawn = drawQuestions([...bank.values()], cert.exam.questions);
  const attempt: ExamAttempt = { id: crypto.randomBytes(8).toString("hex"), startedAt: Date.now(), questionIds: drawn.map((q) => q.id) };
  saveAttempts(c.id, [...attempts, attempt]);
  res.json(serve(attempt));
}));

certRouter.post("/exam/submit", requireCandidate, wrap((req, res) => {
  const c = cand(res);
  const attempts = getAttempts(c.id);
  const attempt = attempts.find((a) => a.id === String(req.body?.attemptId ?? "") && !a.submittedAt);
  if (!attempt) throw new PlayError("This exam attempt is no longer open. Go back to the map and start again.", 409);
  const answers = Array.isArray(req.body?.answers) ? (req.body.answers as unknown[]).map((n) => Number(n)) : [];

  const bank = bankById();
  const result = score(attempt.questionIds.map((id) => bank.get(id)), answers);
  Object.assign(attempt, { submittedAt: Date.now(), ...result });
  saveAttempts(c.id, attempts);

  let certificateId = c.certificateId;
  if (result.passed && !certificateId) {
    certificateId = newCertificateId(new Date(), new Set(getCertificates().map((x) => x.id)));
    issueCertificate({ id: certificateId, candidateId: c.id, name: c.name, pct: result.pct, issuedAt: Date.now() });
    const coins = gameConfig.coins.base * 3 + gameConfig.coins.castleBonus;
    saveCandidateStageResult(c.id, EXAM_STAGE_ID, { coins, quizCorrect: result.correct, quizTotal: result.total, at: Date.now() });
  }
  const fresh = getCandidate(c.id)!;
  const body: ExamResult = { ...result, certificateId, status: candidateView(fresh).exam! };
  res.json(body);
}));

certRouter.get("/certificate.pdf", requireCandidate, wrap(async (req, res) => {
  const c = cand(res);
  const certificate = c.certificateId ? getCertificate(c.certificateId) : null;
  if (!certificate) return res.status(404).json({ error: "Pass the final exam to get your certificate." });
  // The hero is drawn as the player has it now, so gear bought after passing still shows up on a re-download.
  const view = candidateView(c);
  const look = { earned: view.powerUps.filter((p) => p.earned).map((p) => p.icon), wearing: view.locker.wearing };
  const pdf = await certificatePdf(certificate, baseUrl(req), look);
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `inline; filename="CTS-Certificate-${certificate.id}.pdf"`);
  res.send(pdf);
}));

// Body-parser errors (e.g. a CV over 5 MB) come back as JSON like every other error.
certRouter.use((err: Error & { status?: number; type?: string }, _req: Request, res: Response, _next: express.NextFunction) => {
  const status = err.status ?? 500;
  if (status === 500) console.error(err);
  res.status(status).json({
    error: err.type === "entity.too.large"
      ? "That file is too large (CV: 5 MB, hand-ins: 20 MB)."
      : status === 500 ? "Something went wrong." : err.message,
  });
});

// =====================================================================================
// Talent pool (mounted behind requireManager)
// =====================================================================================

export const talentRouter = express.Router();

function talentRow(c: Candidate, v: WorldView = candidateView(c)): TalentRow {
  const attempts = getAttempts(c.id);
  const progress = getCandidateProgress(c.id);
  const deliverables = getDeliverables(c.id);
  const touched = [
    c.createdAt,
    ...Object.values(progress.checkins).map((x) => x.at),
    ...Object.values(progress.cleared).map((x) => x.at),
    ...attempts.map((a) => a.submittedAt ?? a.startedAt),
    ...deliverables.map((d) => d.at),
  ];
  const started = Object.keys(progress.checkins).length > 0;
  return {
    candidate: c,
    status: c.certificateId ? "certified" : started ? "in_progress" : "registered",
    modulesCleared: v.exam.modulesCleared,
    modulesTotal: v.exam.modulesTotal,
    bossesBeaten: v.worlds.filter((w) => w.bossCleared).length,
    attemptsUsed: v.exam.attemptsUsed,
    bestPct: v.exam.bestPct,
    deliverables: deliverables.length,
    lastActivity: Math.max(...touched),
  };
}

const talentRows = () => getCandidates().map((c) => talentRow(c)).sort((a, b) => b.lastActivity - a.lastActivity);

talentRouter.get("/", (_req, res) => {
  const body: TalentView = { rows: talentRows(), examPool: examBank(tasks(), getQuizzes()).length, examQuestions: cert.exam.questions };
  res.json(body);
});

/** CSV-safe cell: quoted, and spreadsheet formulas neutralised. */
const csvCell = (v: unknown) => {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};
const iso = (ms: number | null) => (ms ? new Date(ms).toISOString().slice(0, 10) : "");

talentRouter.get("/export.csv", (_req, res) => {
  const header = ["Name", "Type", "Email", "Phone", "Country", "LinkedIn", "Status", "Modules built", "Modules total",
    "Bosses beaten", "Exam attempts", "Best exam %", "Certificate ID", "Certified on", "Registered on", "Last activity",
    "Has CV", "Hand-ins"];
  const lines = talentRows().map((r) => [
    r.candidate.name, r.candidate.kind === "staff" ? "CTS staff" : "Candidate", r.candidate.email, r.candidate.phone,
    r.candidate.country, r.candidate.linkedin, r.status, r.modulesCleared, r.modulesTotal, r.bossesBeaten,
    r.attemptsUsed, r.bestPct ?? "", r.candidate.certificateId ?? "", iso(r.candidate.certifiedAt),
    iso(r.candidate.createdAt), iso(r.lastActivity), r.candidate.cvFile ? "yes" : "no", r.deliverables,
  ].map(csvCell).join(","));
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="cts-talent-pool-${iso(Date.now())}.csv"`);
  res.send("﻿" + [header.map(csvCell).join(","), ...lines].join("\r\n"));
});

/** One person: progress per world, exam attempts and everything they handed in. */
talentRouter.get("/:id", (req, res) => {
  const c = getCandidate(req.params.id);
  if (!c) return res.status(404).json({ error: "Person not found." });
  const v = candidateView(c);
  const body: PersonView = {
    row: talentRow(c, v),
    worlds: v.worlds.map((w) => ({
      id: w.id, name: w.name, locked: w.locked, modulesTotal: w.modulesTotal,
      modulesStudied: w.modulesStudied, modulesBuilt: w.modulesBuilt, bossCleared: w.bossCleared,
    })),
    attempts: getAttempts(c.id)
      .filter((a) => a.submittedAt)
      .map((a) => ({ at: a.submittedAt!, pct: a.pct ?? 0, passed: Boolean(a.passed) })),
    deliverables: [...getDeliverables(c.id)].sort((a, b) => b.at - a.at),
  };
  res.json(body);
});

talentRouter.get("/:id/deliverables/:did", (req, res) => {
  sendDeliverable(res, req.params.id, req.params.did);
});

talentRouter.get("/:id/cv", (req, res) => {
  const c = getCandidate(req.params.id);
  const file = c ? cvPath(c) : null;
  if (!c || !file || !fs.existsSync(file)) return res.status(404).json({ error: "No CV on file." });
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `inline; filename="CV-${c.name.replace(/[^\w.-]+/g, "_")}.pdf"`);
  fs.createReadStream(file).pipe(res);
});

talentRouter.post("/:id/reset-exam", (req, res) => {
  if (!getCandidate(req.params.id)) return res.status(404).json({ error: "Candidate not found." });
  resetAttempts(req.params.id);
  res.json({ ok: true });
});

/** Issues a temporary 6-digit PIN for a candidate who forgot theirs (the manager passes it on). */
talentRouter.post("/:id/reset-pin", wrap((req, res) => {
  if (getCandidate(req.params.id)?.kind === "staff") throw new CertStoreError("CTS staff sign in with Google; they have no PIN.");
  const pin = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
  setPin(req.params.id, pin);
  res.json({ pin });
}));

talentRouter.delete("/:id", (req, res) => {
  removeCandidate(req.params.id);
  res.json({ ok: true });
});
