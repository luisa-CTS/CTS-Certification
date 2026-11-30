// End-to-end through the real /api/cert routes: register, study, play, fail the exam, cool down, pass,
// certificate + verification, and the managers' talent pool. Uses a temp DATA_DIR and the real template.
import fs from "node:fs";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type {
  CandidateMe, Deliverable, ExamResult, ExamStart, LibraryEntry, LibraryEntrySummary, ModuleContent, PersonView,
  TalentView, VerifyResult, WorldView,
} from "../shared/types";
import { EXAM_STAGE_ID, bossStageId } from "../shared/types";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cts-cert-"));
process.env.DATA_DIR = dir;
// Task files live in their own folder; the test puts a PDF on the Worksets module and a stray file outside.
const filesDir = fs.mkdtempSync(path.join(os.tmpdir(), "cts-files-"));
process.env.TASK_FILES_DIR = filesDir;

let base = "";
let close = () => {};
let cookie = "";

async function call<T>(method: string, url: string, body?: unknown, headers: Record<string, string> = {}) {
  const res = await fetch(base + url, {
    method,
    headers: { "Content-Type": "application/json", cookie, ...headers },
    body: body === undefined ? undefined : body instanceof Buffer ? body : JSON.stringify(body),
  });
  const set = res.headers.get("set-cookie");
  if (set?.startsWith("cts_cand=")) cookie = set.split(";")[0];
  const type = res.headers.get("content-type") ?? "";
  const data = type.includes("json") ? await res.json() : Buffer.from(await res.arrayBuffer());
  return { status: res.status, data: data as T };
}

/** question text → correct option index, for answering the exam in the test */
const answerKey = new Map<string, number>();

beforeAll(async () => {
  const express = (await import("express")).default;
  const { certRouter, talentRouter } = await import("../server/cert/routes");
  const { certModules, certTemplate } = await import("../server/cert/content");
  const { loadTemplate } = await import("../server/template");
  const { quizKey } = await import("../server/mapping");

  // One approved quiz per module, with a unique question each, so the exam bank is big enough.
  const quizzes: Record<string, unknown> = {};
  for (const m of certModules(certTemplate(loadTemplate()))) {
    const q = `What is covered in ${m.name}?`;
    answerKey.set(q, 2);
    quizzes[quizKey(m.name)] = {
      key: quizKey(m.name), taskName: m.name, status: "approved", generatedAt: 0,
      questions: [{ q, options: ["a", "b", "c", "d"], answer: 2 }],
    };
  }
  fs.writeFileSync(path.join(dir, "quizzes.json"), JSON.stringify(quizzes));

  const app = express();
  app.use(express.json());
  app.use("/api/cert", certRouter);
  app.use("/api/talent", talentRouter); // manager auth is tested elsewhere; mounted bare here
  await new Promise<void>((resolve) => {
    const server = app.listen(0, () => {
      base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      close = () => server.close();
      resolve();
    });
  });
});

afterAll(() => close());

const reg = {
  name: "Ana Test", email: "ana.test@example.com", phone: "+55 11 99999-0000", country: "Brazil",
  linkedin: "https://www.linkedin.com/in/ana-test", pin: "4821", consent: true, website: "",
};

describe("certification flow", () => {
  it("validates registration and refuses bots and duplicates", async () => {
    expect((await call("POST", "/api/cert/register", { ...reg, consent: false })).status).toBe(400);
    expect((await call("POST", "/api/cert/register", { ...reg, pin: "12" })).status).toBe(400);
    expect((await call("POST", "/api/cert/register", { ...reg, website: "spam" })).status).toBe(400);
    const ok = await call<CandidateMe>("POST", "/api/cert/register", reg);
    expect(ok.status).toBe(200);
    expect(ok.data).toMatchObject({ name: "Ana Test", hasCv: false, certificateId: null });
    expect(cookie).toMatch(/^cts_cand=/);
    expect((await call("POST", "/api/cert/register", { ...reg, website: "" })).status).toBe(400);
  });

  it("uploads a PDF CV and rejects other files", async () => {
    const bad = await call("POST", "/api/cert/cv", Buffer.from("hello"), { "Content-Type": "application/pdf" });
    expect(bad.status).toBe(400);
    const pdf = Buffer.from("%PDF-1.4\n%fake test cv\n");
    const ok = await call<CandidateMe>("POST", "/api/cert/cv", pdf, { "Content-Type": "application/pdf" });
    expect(ok.data.hasCv).toBe(true);
  });

  it("signs out and back in with email + PIN", async () => {
    await call("POST", "/api/cert/logout");
    cookie = "";
    expect((await call("GET", "/api/cert/world")).status).toBe(401);
    expect((await call("POST", "/api/cert/login", { email: reg.email, pin: "0000" })).status).toBe(401);
    const ok = await call<CandidateMe>("POST", "/api/cert/login", { email: "ANA.test@example.com", pin: reg.pin });
    expect(ok.status).toBe(200);
  });

  it("goes world by world: study anywhere, play only open worlds, bosses open the next world", async () => {
    let world = (await call<WorldView>("GET", "/api/cert/world")).data;
    const modules = world.worlds.flatMap((w) => w.stages).filter((s) => !s.isCastle);
    expect(modules.length).toBeGreaterThan(40);
    expect(world.locker).toMatchObject({ bolts: 0, owned: [], savedAt: null, wearing: { hat: "hat-white" } });
    expect(modules.some((s) => /Rippling|ClickUp for Beginners|Confirm CTS Platforms/.test(s.name))).toBe(false);
    expect(modules.some((s) => /Welcome to the Team|CTS Introduction|Code of Conduct|Quality Check Training Day/.test(s.name))).toBe(false);
    expect(modules.some((s) => /Package Self-Review/.test(s.name))).toBe(true);
    expect(world.worlds.map((w) => w.locked)).toEqual([false, true, true, true]);
    expect(world.worlds.slice(0, 3).map((w) => w.stages.at(-1)!.taskId)).toEqual([bossStageId(1), bossStageId(2), bossStageId(3)]);

    // Playing before studying is refused.
    expect((await call("POST", `/api/cert/stage/${modules[0].taskId}/complete`, { answers: [2] })).status).toBe(403);
    expect((await call<ExamStart>("POST", "/api/cert/exam/start")).data.reason).toMatch(/Clear every module/);

    // Studying works in every world, locked or not.
    const set = Object.fromEntries(modules.flatMap((s) => [s.taskId, ...s.blocks.map((b) => b.taskId)]).map((id) => [id, true]));
    world = (await call<WorldView>("POST", "/api/cert/checkins", { set })).data;
    expect(world.worlds.flatMap((w) => w.stages).filter((s) => !s.isCastle).every((s) => s.unlocked)).toBe(true);

    const quiz = await call<{ questions: { q: string; options: string[] }[] }>("GET", `/api/cert/stage/${modules[0].taskId}/quiz`);
    expect(quiz.data.questions).toHaveLength(1);
    expect(JSON.stringify(quiz.data)).not.toContain("answer");

    // A locked world's stage can't be played yet.
    const w2stage = world.worlds[1].stages.find((s) => !s.isCastle)!;
    const locked = await call<{ error: string }>("POST", `/api/cert/stage/${w2stage.taskId}/complete`, { answers: [] });
    expect(locked.status).toBe(403);
    expect(locked.data.error).toMatch(/boss/);

    for (let wi = 0; wi < world.worlds.length; wi++) {
      const w = world.worlds[wi];
      const boss = w.stages.find((s) => s.isCastle)!;
      // The boss is closed until the whole world is built.
      if (w.modulesTotal > 0 && boss.taskId !== EXAM_STAGE_ID) {
        expect((await call("POST", `/api/cert/stage/${boss.taskId}/complete`, {})).status).toBe(403);
      }
      for (const s of w.stages.filter((x) => !x.isCastle)) {
        const r = await call("POST", `/api/cert/stage/${s.taskId}/complete`, { collected: 5, answers: [2] });
        expect(r.status).toBe(200);
      }
      if (boss.taskId === EXAM_STAGE_ID) break;
      const beat = await call("POST", `/api/cert/stage/${boss.taskId}/complete`, { collected: 20 });
      expect(beat.status).toBe(200);
      world = (await call<WorldView>("GET", "/api/cert/world")).data;
      expect(world.worlds[wi].bossCleared).toBe(true);
      expect(world.worlds[wi + 1].locked).toBe(false);
    }
    world = (await call<WorldView>("GET", "/api/cert/world")).data;
    expect(world.exam).toMatchObject({ unlocked: true, modulesCleared: modules.length, passed: false });
    expect(world.locker.bolts).toBe(world.totals.coins);
  });

  it("saves, spends bolts on gear, and resets a world without taking bolts or gear away", async () => {
    const saved = await call<WorldView>("POST", "/api/cert/save");
    expect(saved.data.locker.savedAt).toBeGreaterThan(0);
    const before = saved.data.locker.bolts;

    const bought = await call<WorldView>("POST", "/api/cert/gear/buy", { item: "hat-orange" });
    expect(bought.data.locker).toMatchObject({ bolts: before - 60, owned: ["hat-orange"], wearing: { hat: "hat-orange" } });
    // Buying it again costs nothing; wearing the free hat and the bought one again works.
    expect((await call<WorldView>("POST", "/api/cert/gear/buy", { item: "hat-orange" })).data.locker.bolts).toBe(before - 60);
    expect((await call<WorldView>("POST", "/api/cert/gear/wear", { item: "hat-white" })).data.locker.wearing.hat).toBe("hat-white");
    expect((await call("POST", "/api/cert/gear/wear", { item: "vest-navy" })).status).toBe(400);
    expect((await call("POST", "/api/cert/gear/buy", { item: "jetpack" })).status).toBe(404);

    // Reset world 4: its modules are unstudied and unbuilt, the exam closes; bolts and gear stay.
    const reset = (await call<WorldView>("POST", "/api/cert/reset", { world: 4 })).data;
    const w4 = reset.worlds[3];
    expect(w4).toMatchObject({ modulesBuilt: 0, modulesStudied: 0, locked: false });
    expect(reset.worlds[0].modulesBuilt).toBe(reset.worlds[0].modulesTotal);
    expect(reset.exam.unlocked).toBe(false);
    expect(reset.locker).toMatchObject({ bolts: before - 60, owned: ["hat-orange"] });

    // Do world 4 again: the exam opens again and the replay adds bolts on top.
    const mods = w4.stages.filter((s) => !s.isCastle);
    const set = Object.fromEntries(mods.flatMap((s) => [s.taskId, ...s.blocks.map((b) => b.taskId)]).map((id) => [id, true]));
    await call("POST", "/api/cert/checkins", { set });
    for (const s of mods) expect((await call("POST", `/api/cert/stage/${s.taskId}/complete`, { collected: 5, answers: [2] })).status).toBe(200);
    const again = (await call<WorldView>("GET", "/api/cert/world")).data;
    expect(again.exam.unlocked).toBe(true);
    expect(again.locker.bolts).toBeGreaterThan(before - 60);
  });

  it("takes hand-ins (text and files) without blocking anything", async () => {
    const tasks = (await call<WorldView>("GET", "/api/cert/world")).data.worlds.flatMap((w) => w.stages).filter((s) => !s.isCastle);
    const worksets = tasks.find((s) => /Worksets Setup/.test(s.name))!;
    const mod = await call<ModuleContent>("GET", `/api/cert/module/${worksets.taskId}`);
    expect(mod.data.wantsDeliverable).toBe(true);

    expect((await call("POST", `/api/cert/deliverable/${worksets.taskId}`, { text: "" })).status).toBe(400);
    const t = await call<Deliverable>("POST", `/api/cert/deliverable/${worksets.taskId}`, { text: "Z- worksets done" });
    expect(t.data).toMatchObject({ taskName: worksets.name, text: "Z- worksets done", file: null });

    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);
    const f = await call<Deliverable>("POST", `/api/cert/deliverable/${worksets.taskId}/file?name=worksets.png`, png, { "Content-Type": "image/png" });
    expect(f.data.file).toMatchObject({ name: "worksets.png", type: "image/png" });
    const bad = await call("POST", `/api/cert/deliverable/${worksets.taskId}/file?name=x.exe`, Buffer.from("MZ not allowed here"), { "Content-Type": "image/png" });
    expect(bad.status).toBe(400);

    const again = await call<ModuleContent>("GET", `/api/cert/module/${worksets.taskId}`);
    expect(again.data.deliverables).toHaveLength(2);
    const file = await call<Buffer>("GET", `/api/cert/deliverable-file/${f.data.id}`);
    expect(file.status).toBe(200);
    expect(file.data.subarray(0, 4).toString("latin1")).toBe("\x89PNG");
  });

  it("lists a module's files and serves them only to signed-in players, only from the task's folder", async () => {
    const tasks = (await call<WorldView>("GET", "/api/cert/world")).data.worlds.flatMap((w) => w.stages).filter((s) => !s.isCastle);
    const worksets = tasks.find((s) => /Worksets Setup/.test(s.name))!;
    fs.mkdirSync(path.join(filesDir, worksets.taskId), { recursive: true });
    fs.writeFileSync(path.join(filesDir, worksets.taskId, "Area10_Training.pdf"), "%PDF-1.4 training drawings");
    fs.writeFileSync(path.join(filesDir, "secret.txt"), "outside any task");

    const mod = await call<ModuleContent>("GET", `/api/cert/module/${worksets.taskId}`);
    const f = mod.data.files.find((x) => x.name === "Area10_Training.pdf")!;
    expect(f).toMatchObject({ taskId: worksets.taskId, mime: "application/pdf", embedded: false });

    const got = await call<Buffer>("GET", f.url);
    expect(got.status).toBe(200);
    expect(got.data.toString()).toContain("training drawings");
    expect((await call("GET", `/api/cert/files/${worksets.taskId}/..%2Fsecret.txt`)).status).toBe(404);
    expect((await call("GET", `/api/cert/files/${worksets.taskId}/nope.pdf`)).status).toBe(404);
    const saved = cookie;
    cookie = "";
    expect((await call("GET", f.url)).status).toBe(401);
    cookie = saved;
  });

  it("serves the library to signed-in players only, without ClickUp links", async () => {
    const index = await call<LibraryEntrySummary[]>("GET", "/api/cert/library");
    expect(index.status).toBe(200);
    expect(index.data.length).toBeGreaterThan(0);
    const page = await call<LibraryEntry>("GET", `/api/cert/library/${index.data[0].slug}`);
    expect(page.data.markdown.length).toBeGreaterThan(0);
    // SOPs may name ClickUp as a tool, but never link into CTS's workspace.
    expect(JSON.stringify(page.data)).not.toMatch(/clickup\.com|clickup-attachments/i);
    expect(index.data.some((e) => /code-of-conduct|bim-engineer/.test(e.slug))).toBe(false);
    const saved = cookie;
    cookie = "";
    expect((await call("GET", "/api/cert/library")).status).toBe(401);
    cookie = saved;
  });

  let firstAttempt = "";

  it("serves exam questions without answers and fails a bad attempt", async () => {
    const start = await call<ExamStart>("POST", "/api/cert/exam/start");
    expect(start.data.attempt?.questions).toHaveLength(30);
    expect(JSON.stringify(start.data)).not.toMatch(/"answer"/);
    firstAttempt = start.data.attempt!.id;

    // Starting again hands back the same open attempt.
    const again = await call<ExamStart>("POST", "/api/cert/exam/start");
    expect(again.data.attempt?.id).toBe(firstAttempt);

    const r = await call<ExamResult>("POST", "/api/cert/exam/submit", { attemptId: firstAttempt, answers: new Array(30).fill(0) });
    expect(r.data).toMatchObject({ pct: 0, passed: false, certificateId: null });
    expect(r.data.status.attemptsUsed).toBe(1);
    expect(JSON.stringify(r.data)).not.toMatch(/"answer"/);

    expect((await call("POST", "/api/cert/exam/submit", { attemptId: firstAttempt, answers: [] })).status).toBe(409);
    const cooling = await call<ExamStart>("POST", "/api/cert/exam/start");
    expect(cooling.data.attempt).toBeUndefined();
    expect(cooling.data.reason).toMatch(/Next attempt/);
  });

  it("passes after the cooldown and issues a verifiable certificate", async () => {
    // Move the failed attempt 25 hours into the past.
    const file = path.join(dir, "exam-attempts.json");
    const attempts = JSON.parse(fs.readFileSync(file, "utf8"));
    for (const list of Object.values(attempts) as { submittedAt?: number }[][]) {
      for (const a of list) if (a.submittedAt) a.submittedAt -= 25 * 3_600_000;
    }
    fs.writeFileSync(file, JSON.stringify(attempts));

    const start = await call<ExamStart>("POST", "/api/cert/exam/start");
    const answers = start.data.attempt!.questions.map((q) => answerKey.get(q.q)!);
    answers[0] = (answers[0] + 1) % 4; // one wrong: 29/30 still passes
    const r = await call<ExamResult>("POST", "/api/cert/exam/submit", { attemptId: start.data.attempt!.id, answers });
    expect(r.data).toMatchObject({ correct: 29, total: 30, pct: 97, passed: true });
    expect(r.data.certificateId).toMatch(/^CTS-C-\d{4}-/);

    const me = await call<CandidateMe>("GET", "/api/cert/me");
    expect(me.data.certificateId).toBe(r.data.certificateId);

    const v = await call<VerifyResult>("GET", `/api/cert/verify/${r.data.certificateId!.toLowerCase()}`);
    expect(v.data).toMatchObject({ valid: true, name: "Ana Test", pct: 97 });
    expect(JSON.stringify(v.data)).not.toContain("example.com");
    expect((await call<VerifyResult>("GET", "/api/cert/verify/CTS-C-2026-NOPE00")).data.valid).toBe(false);

    const pdf = await call<Buffer>("GET", "/api/cert/certificate.pdf");
    expect(pdf.status).toBe(200);
    expect(pdf.data.subarray(0, 5).toString()).toBe("%PDF-");
    fs.writeFileSync(path.join(dir, "certificate-sample.pdf"), pdf.data);

    const world = (await call<WorldView>("GET", "/api/cert/world")).data;
    expect(world.worlds.at(-1)!.stages.at(-1)).toMatchObject({ taskId: EXAM_STAGE_ID, cleared: true });
  });

  it("lists the candidate in the talent pool, exports CSV, and deletes on request", async () => {
    const t = await call<TalentView>("GET", "/api/talent");
    expect(t.data.rows).toHaveLength(1);
    expect(t.data.rows[0]).toMatchObject({ status: "certified", attemptsUsed: 2, bestPct: 97, bossesBeaten: 4, deliverables: 2 });
    expect(t.data.rows[0].candidate.kind).toBe("candidate");
    expect(JSON.stringify(t.data)).not.toContain("pinHash");

    const person = await call<PersonView>("GET", `/api/talent/${t.data.rows[0].candidate.id}`);
    expect(person.data.worlds.every((w) => w.bossCleared && !w.locked)).toBe(true);
    expect(person.data.attempts.map((a) => a.passed)).toEqual([false, true]);
    expect(person.data.deliverables).toHaveLength(2);
    const fileHandIn = person.data.deliverables.find((d) => d.file)!;
    expect((await call<Buffer>("GET", `/api/talent/${t.data.rows[0].candidate.id}/deliverables/${fileHandIn.id}`)).status).toBe(200);

    const csv = (await call<Buffer>("GET", "/api/talent/export.csv")).data.toString("utf8");
    expect(csv).toContain("ana.test@example.com");
    expect(csv).toContain("certified");

    const id = t.data.rows[0].candidate.id;
    expect((await call<Buffer>("GET", `/api/talent/${id}/cv`)).status).toBe(200);
    const { pin } = (await call<{ pin: string }>("POST", `/api/talent/${id}/reset-pin`)).data;
    expect(pin).toMatch(/^\d{6}$/);
    expect((await call("POST", "/api/cert/login", { email: reg.email, pin })).status).toBe(200);

    await call("DELETE", `/api/talent/${id}`);
    expect((await call<TalentView>("GET", "/api/talent")).data.rows).toHaveLength(0);
    expect(fs.existsSync(path.join(dir, "cvs", `${id}.pdf`))).toBe(false);
    expect(fs.existsSync(path.join(dir, "deliverables", id))).toBe(false);
    expect((await call<VerifyResult>("GET", `/api/cert/verify/CTS`)).data.valid).toBe(false);
  });

  it("lets CTS staff play the same onboarding with their Google session (no PIN)", async () => {
    const { startSession } = await import("../server/auth");
    let staffCookie = "";
    startSession({ setHeader: (_k: string, v: string) => { staffCookie = v.split(";")[0]; } } as never, { email: "new.hire@ctsbim.com", name: "New Hire" });
    cookie = staffCookie;

    const me = await call<CandidateMe>("GET", "/api/cert/me");
    expect(me.status).toBe(200);
    expect(me.data).toMatchObject({ kind: "staff", name: "New Hire", email: "new.hire@ctsbim.com" });
    const world = await call<WorldView>("GET", "/api/cert/world");
    expect(world.data.worlds[1].locked).toBe(true);

    // No bolts yet: the shop refuses. Build a stage, reset everything: the bolts stay, the stage is gone.
    expect((await call<{ error: string }>("POST", "/api/cert/gear/buy", { item: "hat-gold" })).data.error).toMatch(/Not enough bolts/);
    const first = world.data.worlds[0].stages[0];
    await call("POST", "/api/cert/checkins", { set: { [first.taskId]: true } });
    await call("POST", `/api/cert/stage/${first.taskId}/complete`, { collected: 3, answers: [2] });
    const built = (await call<WorldView>("GET", "/api/cert/world")).data;
    expect(built.worlds[0].modulesBuilt).toBe(1);
    const wiped = (await call<WorldView>("POST", "/api/cert/reset", {})).data;
    expect(wiped.worlds[0]).toMatchObject({ modulesBuilt: 0, modulesStudied: 0 });
    expect(wiped.locker.bolts).toBe(built.locker.bolts);

    // Same record on every visit, listed as CTS staff, and no PIN to reset or sign in with.
    expect((await call<CandidateMe>("GET", "/api/cert/me")).data.id).toBe(me.data.id);
    const rows = (await call<TalentView>("GET", "/api/talent")).data.rows;
    expect(rows.map((r) => r.candidate.kind)).toEqual(["staff"]);
    expect((await call("POST", `/api/talent/${me.data.id}/reset-pin`)).status).toBe(400);
    cookie = "";
    expect((await call("POST", "/api/cert/login", { email: "new.hire@ctsbim.com", pin: "" })).status).toBe(401);
  });
});
