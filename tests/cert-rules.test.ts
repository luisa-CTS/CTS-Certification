import type { Request } from "express";
import { describe, expect, it } from "vitest";
import { currentUser } from "../server/auth";
import { allow, clearPinFailures, lockedFor, recordPinFailure, signCandidate, verifyCandidate } from "../server/cert/auth";
import {
  certModules, certTemplate, certWorlds, examBank, examKey, moduleContent, stripInternalLinks, wantsDeliverable,
} from "../server/cert/content";
import { blockReason, drawQuestions, examStatus, newCertificateId, score } from "../server/cert/exam";
import { quizKey } from "../server/mapping";
import { EXAM_STAGE_ID, bossStageId, type ExamAttempt, type Quiz, type TemplateTask } from "../shared/types";

const task = (id: string, name: string, extra: Partial<TemplateTask> = {}): TemplateTask => ({
  id, name, description: "", priority: null, parentId: null, orderindex: 0, category: null, day: 1, url: "", ...extra,
});

const TEMPLATE: TemplateTask[] = [
  task("a", "CTS Mindset", { description: "See https://ctsbim.clickup.com/t/123 and [the doc](https://t9.p.clickup-attachments.com/x.pdf) or https://studio.bluebeam.com/x" }),
  task("a1", "Mindset topic", { parentId: "a" }),
  task("b", "Rippling Setup & Collaborator Onboarding"),
  task("b1", "Rippling subtask", { parentId: "b" }),
  task("c", "W4.10 30-Day Gate Review", { day: 20 }),
  task("d", "W2.3 Worksets Setup", { day: 7 }),
  task("e", "Welcome to the Team", { category: "Culture & Company" }),
  task("f", "CTS Introduction"),
];

describe("certification content", () => {
  it("drops the CTS-account and company-internal modules (with their subtasks); deliveries stay as normal modules", () => {
    const ids = certTemplate(TEMPLATE).map((t) => t.id);
    expect(ids).toEqual(["a", "a1", "c", "d"]);
    const status = (c: number, t: number) => examStatus([], c, t, null);
    const { worlds } = certWorlds(certTemplate(TEMPLATE), { cleared: {}, checkins: {} }, new Set(), status);
    const gate = worlds.flatMap((w) => w.stages).find((s) => s.taskId === "c")!;
    expect(gate.isCastle).toBe(false);
    // The 30-day gate (a CTS review) becomes the candidate's own self-review.
    expect(gate.name).toBe("W4.10 Package Self-Review");
  });

  it("takes reviewer-only sections, notes about CTS's own SOP gaps and internal paths out of what players read", () => {
    const md = [
      "### Steps",
      "1. Confirm the `G:` drive is mapped on your machine.",
      "2. Post in the comments and tag your reviewer.",
      "### Reviewer check",
      "Compare against the sister area.",
      "* * *",
      "> ⚠️ **No SOP exists for this step.** Captured from the BIM Manager.",
      "> It should become a written SOP.",
      "- [x] **Download Evolve**",
      "Write the answers in the comments.",
    ].join("\n");
    const [t] = certTemplate([task("w", "W2.6 Load the CTS Fabrication Database", { markdown: md, description: md })]);
    expect(t.markdown).not.toMatch(/Reviewer check|sister area|No SOP|G:|tag your reviewer|in the comments|\[x\]/);
    expect(t.markdown).toContain("Files for this module");
    expect(t.markdown).toContain("- [ ] **Download Evolve**");
    expect(t.markdown).toContain("in your hand-in");
    expect(t.description).not.toMatch(/Reviewer check/);
    expect(wantsDeliverable(t.markdown!)).toBe(true);
  });

  it("strips internal links but keeps external ones and link text", () => {
    const text = certTemplate(TEMPLATE)[0].description;
    expect(text).not.toMatch(/clickup/);
    expect(text).toContain("the doc");
    expect(text).toContain("https://studio.bluebeam.com/x");
    expect(stripInternalLinks("go (https://ctsbim.clickup.com/t/1) now")).toBe("go  now");
  });

  it("gives every world a boss, opens a boss when its world is built, and opens the next world when it's beaten", () => {
    const tasks = certTemplate(TEMPLATE);
    const status = (c: number, t: number) => examStatus([], c, t, null);
    const r = { coins: 10, quizCorrect: 0, quizTotal: 0, at: 1 };
    const build = (ids: string[]) =>
      certWorlds(tasks, { cleared: Object.fromEntries(ids.map((id) => [id, r])), checkins: {} }, new Set(), status);
    const boss = (v: ReturnType<typeof build>, w: number) => v.worlds[w - 1].stages.find((s) => s.isCastle)!;

    // Worlds: 1 = [a, boss], 2 = [d, boss], 3 = [boss], 4 = [c (gate review), exam].
    const fresh = build([]);
    expect(fresh.worlds.map((w) => w.locked)).toEqual([false, true, true, true]);
    expect(boss(fresh, 1)).toMatchObject({ taskId: bossStageId(1), isCastle: true, unlocked: false });
    expect(boss(fresh, 4)).toMatchObject({ taskId: EXAM_STAGE_ID, unlocked: false });

    expect(boss(build(["a"]), 1).unlocked).toBe(true);
    const afterBoss1 = build(["a", bossStageId(1)]);
    expect(afterBoss1.worlds.map((w) => w.locked)).toEqual([false, false, true, true]);
    expect(afterBoss1.worlds[0].bossCleared).toBe(true);

    // A world with no modules opens its boss as soon as the world opens.
    expect(boss(build(["a", bossStageId(1), "d", bossStageId(2)]), 3).unlocked).toBe(true);

    const all = build(["a", bossStageId(1), "d", bossStageId(2), bossStageId(3), "c"]);
    expect(all.worlds[3].locked).toBe(false);
    expect(all.exam.unlocked).toBe(true);
    expect(boss(all, 4).unlocked).toBe(true);

    // Built everything but skipped a boss: the exam stays shut.
    expect(build(["a", "d", "c"]).exam.unlocked).toBe(false);
  });

  it("asks for a hand-in only where the module text does", () => {
    expect(wantsDeliverable("Deliverable\nWorksets organized. A screenshot of the workset list in the comments.")).toBe(true);
    expect(wantsDeliverable("Answer the following questions in the comments section:")).toBe(true);
    expect(wantsDeliverable("Watch the video and read the standard.")).toBe(false);
  });

  it("keeps external links in markdown, sends known ClickUp pages to the library and drops the rest", () => {
    const md = "Go to [16Personalities](https://www.16personalities.com/free-personality-test).\n" +
      "Read the [Code of Conduct](https://ctsbim.clickup.com/docs/9014580481/p/h/8cmz581-3314/7a5c) first.\n" +
      "See [the A-Team space](https://ctsbim.clickup.com/9014580481/v/li/901407147069).\n" +
      "![shot](https://t9014580481.p.clickup-attachments.com/t9014580481/abc/image.png)";
    const out = stripInternalLinks(md, undefined, (url) => (url.includes("8cmz581-3314") ? "/certification/library/cts-code-of-conduct" : null));
    expect(out).toContain("[16Personalities](https://www.16personalities.com/free-personality-test)");
    expect(out).toContain("[Code of Conduct](/certification/library/cts-code-of-conduct)");
    expect(out).toContain("See the A-Team space.");
    expect(out).not.toMatch(/clickup/i);
  });

  it("gives the full reading of a module with its topics", () => {
    const m = moduleContent(certTemplate(TEMPLATE), "a");
    expect(m?.topics.map((t) => t.name)).toEqual(["Mindset topic"]);
    expect(moduleContent(certTemplate(TEMPLATE), "b")).toBeNull();
  });

  it("builds the exam bank from approved module quizzes and exam-only questions", () => {
    const tasks = certTemplate(TEMPLATE);
    const q = (key: string, status: Quiz["status"]): Quiz => ({
      key, taskName: key, status, generatedAt: 0, questions: [{ q: key, options: ["1", "2", "3", "4"], answer: 1 }],
    });
    const quizzes = {
      [quizKey("CTS Mindset")]: q(quizKey("CTS Mindset"), "approved"),
      [examKey("CTS Mindset")]: q(examKey("CTS Mindset"), "approved"),
      [quizKey("W2.3 Worksets Setup")]: q(quizKey("W2.3 Worksets Setup"), "pending"),
      [quizKey("Rippling Setup & Collaborator Onboarding")]: q("rippling", "approved"),
    };
    expect(certModules(tasks)).toHaveLength(3);
    expect(examBank(tasks, quizzes).map((b) => b.id)).toEqual(["cts mindset#0", "exam:cts mindset#0"]);
  });
});

describe("final exam rules", () => {
  const H = 3_600_000;
  const now = 1_000 * H;
  const att = (pct: number, hoursAgo: number): ExamAttempt => ({
    id: String(Math.random()), startedAt: now - hoursAgo * H - 1, questionIds: [],
    submittedAt: now - hoursAgo * H, correct: pct, total: 100, pct, passed: pct >= 80,
  });

  it("passes at exactly 80% and fails just below", () => {
    const qs = Array.from({ length: 10 }, (_, i) => ({ id: String(i), q: "", options: ["a", "b"], answer: 1 }));
    expect(score(qs, [1, 1, 1, 1, 1, 1, 1, 1, 0, 0])).toMatchObject({ correct: 8, pct: 80, passed: true });
    expect(score(qs, [1, 1, 1, 1, 1, 1, 1, 0, 0, 0])).toMatchObject({ correct: 7, pct: 70, passed: false });
    expect(score([], [])).toMatchObject({ passed: false });
  });

  it("enforces the 24 h cooldown and the 3-attempt limit", () => {
    const s1 = examStatus([att(60, 2)], 5, 5, null, now);
    expect(s1.nextAttemptAt).toBe(now - 2 * H + 24 * H);
    expect(blockReason(s1, 100)).toMatch(/Next attempt/);

    const s2 = examStatus([att(60, 30)], 5, 5, null, now);
    expect(s2.nextAttemptAt).toBeNull();
    expect(blockReason(s2, 100)).toBeNull();

    const s3 = examStatus([att(60, 80), att(70, 50), att(75, 26)], 5, 5, null, now);
    expect(s3.attemptsUsed).toBe(3);
    expect(blockReason(s3, 100)).toMatch(/No attempts left/);
    expect(s3.bestPct).toBe(75);
  });

  it("stays locked until all modules are cleared, and won't run on a tiny bank", () => {
    expect(blockReason(examStatus([], 4, 5, null, now), 100)).toMatch(/Clear every module/);
    expect(blockReason(examStatus([], 5, 5, null, now), 3)).toMatch(/isn't ready/);
  });

  it("draws distinct questions and never more than the bank holds", () => {
    const bank = Array.from({ length: 40 }, (_, i) => ({ id: String(i), q: "", options: [], answer: 0 }));
    const drawn = drawQuestions(bank, 30);
    expect(new Set(drawn.map((d) => d.id)).size).toBe(30);
    expect(drawQuestions(bank.slice(0, 5), 30)).toHaveLength(5);
  });

  it("makes unique, readable certificate ids", () => {
    const id = newCertificateId(new Date("2026-11-27T00:00:00Z"));
    expect(id).toMatch(/^CTS-C-2026-[2-9A-HJ-NP-Z]{6}$/);
    const taken = new Set<string>();
    for (let i = 0; i < 500; i++) taken.add(newCertificateId(new Date(), taken));
    expect(taken.size).toBe(500);
  });
});

describe("candidate sessions and limits", () => {
  it("verifies candidate tokens and rejects tampering", () => {
    const token = signCandidate("abc");
    expect(verifyCandidate(token)).toBe("abc");
    const [body, mac] = token.split(".");
    expect(verifyCandidate(`${body}x.${mac}`)).toBeNull();
    expect(verifyCandidate(signCandidate("abc", Date.now() - 40 * 24 * 3600 * 1000))).toBeNull();
  });

  it("a candidate cookie never passes as a staff session", () => {
    const req = { headers: { cookie: `cts_session=${signCandidate("abc")}; cts_cand=${signCandidate("abc")}` } } as Request;
    expect(currentUser(req)).toBeNull();
  });

  it("locks an email for 15 minutes after 5 wrong PINs", () => {
    const t = 5_000_000;
    for (let i = 0; i < 4; i++) recordPinFailure("x@y.com", t);
    expect(lockedFor("x@y.com", t)).toBe(0);
    recordPinFailure("X@Y.com", t);
    expect(lockedFor("x@y.com", t)).toBe(15 * 60_000);
    expect(lockedFor("x@y.com", t + 15 * 60_000 + 1)).toBe(0);
    clearPinFailures("x@y.com");
  });

  it("rate-limits within a sliding window", () => {
    expect([1, 2, 3].map(() => allow("k", 2, 1000, 10))).toEqual([true, true, false]);
    expect(allow("k", 2, 1000, 2000)).toBe(true);
  });
});
