import "dotenv/config";
import express from "express";
import fs from "node:fs";
import path from "node:path";
import {
  AuthError, DOMAIN, currentUser, devLoginEnabled, endSession, googleClientId, isCtsEmail, isManager,
  requireManager, startSession, verifyGoogleCredential,
} from "./auth";
import { StoreError, getQuizzes, saveQuiz } from "./store";
import { loadTemplate, templateIsDemo } from "./template";
import { generateMissing, generateMissingExamBank } from "./quiz";
import { PlayError } from "./play";
import { certRouter, talentRouter } from "./cert/routes";
import { CertStoreError } from "./cert/store";
import { certModules, certTemplate } from "./cert/content";
import type { Me, Quiz } from "../shared/types";

// One onboarding for everyone: candidates (email + PIN) and CTS staff (Google) both play through /api/cert.
// The staff Google session here is for signing in and for the managers' dashboard.

const app = express();
app.set("trust proxy", 1); // behind the hosting provider's HTTPS proxy
app.use(express.json());

type Handler = (req: express.Request, res: express.Response) => Promise<unknown>;
const wrap = (fn: Handler) => (req: express.Request, res: express.Response) =>
  fn(req, res).catch((err: Error) => {
    const status = err instanceof AuthError ? 401
      : err instanceof StoreError || err instanceof CertStoreError ? 400
      : err instanceof PlayError ? err.status
      : 500;
    if (status === 500) console.error(err);
    res.status(status).json({ error: err.message });
  });

// ---------- staff auth (CTS Google accounts) ----------

app.get("/api/auth/config", (_req, res) => {
  // demo: free hosting without a disk, so sign-ups and progress vanish on restart. The app shows a banner saying so.
  res.json({ googleClientId: googleClientId(), devLogin: devLoginEnabled(), domain: DOMAIN, demo: process.env.DEMO_MODE === "1" });
});

app.post("/api/auth/google", wrap(async (req, res) => {
  const user = await verifyGoogleCredential(String(req.body?.credential ?? ""));
  startSession(res, user, req);
  res.json({ ok: true });
}));

app.post("/api/auth/dev", (req, res) => {
  // Local testing only: typed email, no verification. Never enable DEV_LOGIN on a shared machine.
  if (!devLoginEnabled()) return res.status(404).json({ error: "Not found" });
  const email = String(req.body?.email ?? "").trim().toLowerCase();
  if (!isCtsEmail(email)) return res.status(403).json({ error: `Only @${DOMAIN} emails can sign in.` });
  startSession(res, { email, name: email.split("@")[0] }, req);
  res.json({ ok: true });
});

app.post("/api/auth/logout", (req, res) => {
  endSession(res, req);
  res.json({ ok: true });
});

app.get("/api/me", (req, res) => {
  const user = currentUser(req);
  if (!user) return res.status(401).json({ error: "Sign in with your CTS account." });
  const me: Me = { email: user.email, name: user.name, picture: user.picture, isManager: isManager(user.email) };
  res.json(me);
});

// ---------- manager: quizzes ----------

const onboardingTasks = () => certTemplate(loadTemplate());

app.get("/api/quizzes", requireManager, (_req, res) => {
  res.json(Object.values(getQuizzes()).sort((a, b) => a.taskName.localeCompare(b.taskName)));
});

app.post("/api/quizzes/generate", requireManager, wrap(async (_req, res) => {
  if (!process.env.ANTHROPIC_API_KEY) {
    return res.status(400).json({ error: "ANTHROPIC_API_KEY is not set in .env" });
  }
  res.json(await generateMissing(onboardingTasks()));
}));

/** Extra, exam-only questions for every module (reviewed here like any other quiz). */
app.post("/api/quizzes/generate-exam", requireManager, wrap(async (_req, res) => {
  if (!process.env.ANTHROPIC_API_KEY) {
    return res.status(400).json({ error: "ANTHROPIC_API_KEY is not set in .env" });
  }
  res.json(await generateMissingExamBank(certModules(onboardingTasks())));
}));

app.put("/api/quizzes/:key", requireManager, (req, res) => {
  const current = getQuizzes()[req.params.key];
  if (!current) return res.status(404).json({ error: "Quiz not found." });
  const { status, questions } = req.body as Partial<Quiz>;
  const next: Quiz = { ...current, status: status ?? current.status, questions: questions ?? current.questions };
  saveQuiz(next);
  res.json(next);
});

// ---------- the onboarding (players) and the talent pool (managers) ----------

app.use("/api/cert", certRouter);
app.use("/api/talent", requireManager, talentRouter);

// ---------- static app (production build) ----------

const DIST = path.resolve("dist");
if (fs.existsSync(DIST)) {
  app.use(express.static(DIST));
  app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(path.join(DIST, "index.html")));
}

// API_PORT locally (Vite owns PORT in dev); hosting providers set PORT.
const port = Number(process.env.API_PORT ?? process.env.PORT ?? 3001);
app.listen(port, () => {
  console.log(`Server ready on http://localhost:${port}`);
  if (templateIsDemo()) console.log("config/template.json missing: using the built-in demo template.");
  if (!googleClientId()) console.log("GOOGLE_CLIENT_ID missing: Google Sign-In is disabled.");
  if (devLoginEnabled()) console.log("DEV_LOGIN=1: unverified email sign-in is ON. Local testing only.");
  keepDemoAwake();
});

/**
 * Render's free plan stops the server after 15 minutes without visits, and the restart wipes `data/`.
 * In the demo the server visits its own public address every 10 minutes so it stays up between visits.
 * Render sets RENDER_EXTERNAL_URL; locally neither URL is set, so nothing runs.
 */
function keepDemoAwake() {
  const url = process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL;
  if (process.env.DEMO_MODE !== "1" || !url) return;
  const ping = () => fetch(new URL("/api/auth/config", url)).catch(() => undefined);
  setInterval(ping, 10 * 60_000).unref();
  console.log(`DEMO_MODE: visiting ${url} every 10 minutes so the free instance doesn't sleep.`);
}
