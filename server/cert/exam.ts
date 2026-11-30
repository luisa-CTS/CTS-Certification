// Final-exam rules: who may start an attempt, which questions they get, and how it's scored.
// Pure functions; the routes do the I/O.
import crypto from "node:crypto";
import type { ExamAttempt, ExamStatus } from "../../shared/types";
import { cert, type BankQuestion, type CertConfig } from "./content";

type ExamCfg = CertConfig["exam"];

const HOUR = 3_600_000;

export function examStatus(
  attempts: ExamAttempt[],
  modulesCleared: number,
  modulesTotal: number,
  certificateId: string | null,
  now = Date.now(),
  cfg: ExamCfg = cert.exam,
): ExamStatus {
  const submitted = attempts.filter((a) => a.submittedAt);
  const passed = submitted.some((a) => a.passed) || Boolean(certificateId);
  const last = submitted.reduce<ExamAttempt | null>((m, a) => (!m || a.submittedAt! > m.submittedAt! ? a : m), null);
  const cooldownUntil = last ? last.submittedAt! + cfg.cooldownHours * HOUR : 0;
  const pcts = submitted.map((a) => a.pct ?? 0);
  return {
    unlocked: modulesTotal > 0 && modulesCleared >= modulesTotal,
    modulesCleared,
    modulesTotal,
    questions: cfg.questions,
    passPct: cfg.passPct,
    maxAttempts: cfg.maxAttempts,
    attemptsUsed: submitted.length,
    nextAttemptAt: !passed && cooldownUntil > now ? cooldownUntil : null,
    bestPct: pcts.length ? Math.max(...pcts) : null,
    passed,
    certificateId,
    inProgress: attempts.some((a) => !a.submittedAt),
  };
}

/** Null when a new attempt may start, otherwise the reason it can't. */
export function blockReason(s: ExamStatus, poolSize: number, cfg: ExamCfg = cert.exam): string | null {
  if (s.passed) return "You already passed. Your certificate is ready.";
  if (!s.unlocked) return `Clear every module first (${s.modulesCleared}/${s.modulesTotal}).`;
  if (s.attemptsUsed >= s.maxAttempts) return "No attempts left. Contact CTS if you want another try.";
  if (s.nextAttemptAt) return `Next attempt opens ${new Date(s.nextAttemptAt).toUTCString()}.`;
  if (poolSize < cfg.minPool) return "The exam isn't ready yet. Please check back soon.";
  return null;
}

/** Picks the attempt's questions at random (Fisher-Yates with crypto randomness). */
export function drawQuestions(bank: BankQuestion[], n: number): BankQuestion[] {
  const a = [...bank];
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a.slice(0, Math.min(n, a.length));
}

export function score(questions: (BankQuestion | undefined)[], answers: number[], passPct = cert.exam.passPct) {
  const total = questions.length;
  const correct = questions.filter((q, i) => q && answers[i] === q.answer).length;
  const pct = total ? Math.round((correct / total) * 100) : 0;
  return { correct, total, pct, passed: total > 0 && pct >= passPct };
}

/** Certificate ids look like CTS-C-2026-7K3QX9 (no 0/O/1/I to keep them easy to read aloud). */
export function newCertificateId(now = new Date(), taken: Set<string> = new Set()): string {
  const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  for (;;) {
    let code = "";
    for (let i = 0; i < 6; i++) code += alphabet[crypto.randomInt(alphabet.length)];
    const id = `CTS-C-${now.getUTCFullYear()}-${code}`;
    if (!taken.has(id)) return id;
  }
}
