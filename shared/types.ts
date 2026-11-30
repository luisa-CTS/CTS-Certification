// Types shared by the Express server and the browser game.

export type Priority = "urgent" | "high" | "normal" | "low" | null;

/** One task of the onboarding template, exported once from ClickUp into config/template.json. */
export interface TemplateTask {
  id: string;
  name: string;
  description: string;
  priority: Priority;
  parentId: string | null;
  orderindex: number;
  category: string | null;
  day: number | null;
  url: string;
  /** The description as markdown, with its links (exported from ClickUp). Falls back to `description` when absent. */
  markdown?: string;
  /** Files attached to the task in ClickUp, stored under files/tasks/<id>/. */
  files?: TaskFile[];
}

/** A file that belongs to a task: attached in ClickUp or dropped into files/tasks/<taskId>/ by CTS. */
export interface TaskFile {
  name: string;
  title: string;
  size: number;
  mime: string;
  /** Shown inside the text (an image or a link in the description) rather than only as a download. */
  embedded: boolean;
}

export type ReviewStatus = "pending" | "approved" | "rejected";

/** A player saying "I did this task", which a manager then reviews. */
export interface CheckIn {
  at: number;
  status: ReviewStatus;
  reviewedBy?: string;
  reviewedAt?: number;
}

/** A template task as seen by one player: done means checked in and not rejected. */
export interface OTask extends TemplateTask {
  done: boolean;
  review: ReviewStatus | null;
  dateClosed: number | null;
}

export type WorldSource = "prefix" | "day" | "category" | "keyword" | "default";

export interface Block {
  taskId: string;
  name: string;
  description: string;
  done: boolean;
  review: ReviewStatus | null;
}

export interface Stage {
  taskId: string;
  name: string;
  description: string;
  world: number;
  worldSource: WorldSource;
  category: string | null;
  priority: Priority;
  isCastle: boolean;
  /** Task is checked in (and not rejected), so the stage can be played. */
  unlocked: boolean;
  review: ReviewStatus | null;
  /** Player already reached the flag. */
  cleared: boolean;
  coinValue: number;
  blocks: Block[];
  quizKey: string;
  hasQuiz: boolean;
}

export interface World {
  id: number;
  name: string;
  theme: string;
  stages: Stage[];
  /** The previous world's boss isn't beaten yet: modules can be studied, stages can't be played. */
  locked: boolean;
  /** Module stages (bosses and the exam not counted). */
  modulesTotal: number;
  modulesStudied: number;
  modulesBuilt: number;
  /** Every module stage is built, so the world's boss is open. */
  bossReady: boolean;
  bossCleared: boolean;
}

/** Task id of a world's boss stage (worlds 1–3; world 4 ends with the final exam). */
export const bossStageId = (world: number) => `boss-w${world}`;
export const isBossStageId = (id: string) => /^boss-w\d+$/.test(id);

export interface PowerUp {
  category: string;
  name: string;
  icon: string;
  earned: boolean;
  done: number;
  total: number;
}

/** A signed-in CTS Google user (staff). Managers get the dashboard; everyone else plays. */
export interface Me {
  email: string;
  name: string;
  picture?: string;
  isManager: boolean;
}

export interface StageResult {
  coins: number;
  quizCorrect: number;
  quizTotal: number;
  at: number;
}

export interface HireProgress {
  cleared: Record<string, StageResult>;
  checkins: Record<string, CheckIn>;
  /** Bolts from stages that were reset: a reset never takes away bolts already earned. */
  banked?: number;
  /** Bolts spent in the gear shop. */
  spent?: number;
  /** Gear bought in the shop (item ids from shared/gear.ts). */
  owned?: string[];
  /** Gear worn, per slot. */
  wearing?: Partial<Record<"hat" | "vest" | "boots" | "extra", string>>;
  /** Last time the player pressed SAVE. */
  savedAt?: number;
}

/** The player's bolt wallet and gear, shown on the job site and in the shop. */
export interface Locker {
  /** Bolts to spend: everything earned (including from reset stages) minus what the shop took. */
  bolts: number;
  owned: string[];
  wearing: Record<"hat" | "vest" | "boots" | "extra", string>;
  savedAt: number | null;
}

export interface Totals {
  coins: number;
  stagesCleared: number;
  stagesUnlocked: number;
  stagesTotal: number;
  tasksDone: number;
  tasksTotal: number;
  quizCorrect: number;
  quizTotal: number;
}

export interface WorldView {
  player: { id: string; name: string };
  worlds: World[];
  powerUps: PowerUp[];
  totals: Totals;
  fetchedAt: number;
  exam: ExamStatus;
  locker: Locker;
}

// ---------- CTS Certification ----------

/** Task id of the synthetic final-exam castle that closes the certification's last world. */
export const EXAM_STAGE_ID = "cts-cert-final-exam";

/** "candidate" registered on the public form (email + PIN); "staff" signs in with their CTS Google account. */
export type PlayerKind = "candidate" | "staff";

export interface Candidate {
  id: string;
  kind: PlayerKind;
  name: string;
  email: string;
  phone: string;
  country: string;
  linkedin: string;
  /** File name of the uploaded CV inside DATA_DIR/cvs, or null. */
  cvFile: string | null;
  createdAt: number;
  consentAt: number;
  certificateId: string | null;
  certifiedAt: number | null;
}

/** What the signed-in candidate's browser gets about themself. */
export interface CandidateMe {
  id: string;
  kind: PlayerKind;
  name: string;
  email: string;
  hasCv: boolean;
  certificateId: string | null;
}

export interface ExamStatus {
  /** All modules cleared, so the exam castle is open. */
  unlocked: boolean;
  modulesCleared: number;
  modulesTotal: number;
  questions: number;
  passPct: number;
  maxAttempts: number;
  attemptsUsed: number;
  /** Earliest time a new attempt can start (cooldown), or null when it can start now. */
  nextAttemptAt: number | null;
  bestPct: number | null;
  passed: boolean;
  certificateId: string | null;
  /** An attempt was started and not submitted yet. */
  inProgress: boolean;
}

export interface ExamAttempt {
  id: string;
  startedAt: number;
  /** "<quiz key>#<question index>" for each question served, in order. */
  questionIds: string[];
  submittedAt?: number;
  correct?: number;
  total?: number;
  pct?: number;
  passed?: boolean;
}

export interface ExamStart {
  status: ExamStatus;
  /** Present when the candidate may answer now. Answers stay on the server. */
  attempt?: { id: string; questions: { q: string; options: string[] }[] };
  /** Why no attempt was handed out. */
  reason?: string;
}

export interface ExamResult {
  correct: number;
  total: number;
  pct: number;
  passed: boolean;
  certificateId: string | null;
  status: ExamStatus;
}

export interface Certificate {
  id: string;
  candidateId: string;
  name: string;
  pct: number;
  issuedAt: number;
}

export interface VerifyResult {
  valid: boolean;
  id: string;
  name?: string;
  pct?: number;
  issuedAt?: number;
  /** The title the certificate grants (config/certification.json). */
  title?: string;
}

/** Something a player handed in for a module: a text answer and/or a file. Kept for managers; never reviewed. */
export interface Deliverable {
  id: string;
  taskId: string;
  taskName: string;
  at: number;
  text: string;
  file: { name: string; size: number; type: string } | null;
}

export interface ModuleContent {
  taskId: string;
  name: string;
  description: string;
  /** Markdown with links; empty when the task only has plain text. */
  markdown: string;
  /** Downloads for this module (its own files and its topics'). */
  files: (TaskFile & { taskId: string; url: string })[];
  topics: { name: string; description: string; markdown: string }[];
  /** The module asks for something to hand in (a screenshot, a sheet, answers…). */
  wantsDeliverable: boolean;
  /** What this player already handed in for the module. */
  deliverables: Deliverable[];
}

export type LibraryCategory = "Company" | "BIM Standards" | "SOPs" | "Navisworks" | "Guides";

export interface LibraryMedia {
  title: string;
  kind: "video" | "image" | "file";
  /** Local URL once the file is in the app; null while it hasn't been brought over yet. */
  url: string | null;
}

export interface LibraryEntrySummary {
  slug: string;
  title: string;
  category: LibraryCategory;
  aliases: string[];
}

export interface LibraryEntry extends LibraryEntrySummary {
  markdown: string;
  media: LibraryMedia[];
}

export type TalentStatus = "registered" | "in_progress" | "certified";

export interface TalentRow {
  candidate: Candidate;
  status: TalentStatus;
  modulesCleared: number;
  modulesTotal: number;
  /** Bosses beaten (worlds 1–3) + 1 if the final exam is passed. */
  bossesBeaten: number;
  attemptsUsed: number;
  bestPct: number | null;
  deliverables: number;
  lastActivity: number;
}

/** A manager's view of one player. */
export interface PersonView {
  row: TalentRow;
  worlds: {
    id: number;
    name: string;
    locked: boolean;
    modulesTotal: number;
    modulesStudied: number;
    modulesBuilt: number;
    bossCleared: boolean;
  }[];
  attempts: { at: number; pct: number; passed: boolean }[];
  deliverables: Deliverable[];
}

export interface TalentView {
  rows: TalentRow[];
  examPool: number;
  examQuestions: number;
}

export interface QuizQuestion {
  q: string;
  options: string[];
  answer: number;
}

export type QuizStatus = "pending" | "approved" | "rejected" | "no_content";

export interface Quiz {
  key: string;
  taskName: string;
  status: QuizStatus;
  questions: QuizQuestion[];
  generatedAt: number;
}
