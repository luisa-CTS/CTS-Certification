// The certification's slice of the onboarding template: internal-only tasks removed, internal links stripped,
// and a final-exam castle added at the end of the last world. Pure functions so they stay testable.
import certConfig from "../../config/certification.json";
import { buildWorlds, config as gameConfig, powerUps, quizKey, rootOf, tasksFor, totals } from "../mapping";
import {
  EXAM_STAGE_ID, bossStageId, type ExamStatus, type HireProgress, type ModuleContent, type Quiz, type Stage,
  type TemplateTask, type World,
} from "../../shared/types";
import { cleanModuleText, markdownToPlain, type RewriteRule } from "./clean";
import { fileUrl, taskFiles } from "./files";
import { libraryLinkFor } from "./library";

export { stripInternalLinks } from "./clean";

export type CertConfig = Omit<typeof certConfig, "overrides" | "categoryRename" | "rewrite"> & {
  overrides?: Record<string, { name?: string; markdown?: string }>;
  categoryRename?: Record<string, string>;
  rewrite?: RewriteRule[];
};
export const cert: CertConfig = certConfig;

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

type LinkResolver = (url: string) => string | null;

/**
 * The template tasks a candidate sees: excluded roots (and everything under them) dropped, internal links,
 * reviewer-only sections and internal notes cleaned out, and the few tasks written for CTS staff replaced
 * by their public version (`overrides`, keyed by the ClickUp task name).
 */
export function certTemplate(template: TemplateTask[], cfg: CertConfig = cert, resolve: LinkResolver = libraryLinkFor): TemplateTask[] {
  const excluded = new Set(cfg.exclude.map(norm));
  const roots = rootOf(template);
  const byId = new Map(template.map((t) => [t.id, t]));
  return template
    .filter((t) => !excluded.has(norm(byId.get(roots.get(t.id)!)!.name)))
    .map((t) => {
      const o = cfg.overrides?.[t.name];
      const markdown = o?.markdown ?? (t.markdown !== undefined ? cleanModuleText(t.markdown, cfg, resolve) : undefined);
      return {
        ...t,
        name: o?.name ?? t.name,
        category: t.category ? cfg.categoryRename?.[t.category] ?? t.category : t.category,
        // The plain description follows the cleaned markdown, so no reviewer note survives in either.
        description: markdown !== undefined ? markdownToPlain(markdown) : cleanModuleText(t.description, cfg),
        ...(markdown !== undefined ? { markdown } : {}),
      };
    });
}

/** Top-level tasks of the certification: each one is a module (a stage). */
export const certModules = (tasks: TemplateTask[]) => tasks.filter((t) => !t.parentId);

/** World bosses, in world order. The last one guards the final exam. */
export const BOSSES = [
  { name: "The Paperwork Bull", attack: "Dodge the flying RFIs" },
  { name: "The Spool Bull", attack: "Jump the rolling pipe spools" },
  { name: "The Clash Bull", attack: "Mind the steam vents" },
  { name: "The Big Bull", attack: "Three rounds. Watch for falling beams" },
];

export const BOSS_COINS = gameConfig.coins.base * 3 + gameConfig.coins.castleBonus;

function castleStage(taskId: string, world: number, name: string, description: string): Stage {
  return {
    taskId,
    name,
    description,
    world,
    worldSource: "default",
    category: null,
    priority: "urgent",
    isCastle: true,
    unlocked: false,
    review: null,
    cleared: false,
    coinValue: BOSS_COINS,
    blocks: [],
    quizKey: "",
    hasQuiz: false,
  };
}

export function bossStage(world: number): Stage {
  const b = BOSSES[world - 1] ?? BOSSES[0];
  return castleStage(
    bossStageId(world), world, `Boss: ${b.name}`,
    `${b.name} guards the way to the next world. ${b.attack}, stomp it until it drops, then reach the flag.`,
  );
}

export function examStage(status: ExamStatus, cfg: CertConfig = cert): Stage {
  const s = castleStage(
    EXAM_STAGE_ID, gameConfig.worlds.length, cfg.exam.name,
    `Beat ${BOSSES[BOSSES.length - 1].name}, then take the final exam: ${cfg.exam.questions} questions drawn from every ` +
      `module. Score ${cfg.exam.passPct}% or more to earn the ${cfg.title} certificate. ${cfg.exam.maxAttempts} attempts, ` +
      `${cfg.exam.cooldownHours} hours apart.`,
  );
  return { ...s, unlocked: status.unlocked, cleared: status.passed };
}

/**
 * Builds a player's worlds. Modules open when studied (any world). A world's stages can only be played once the
 * previous world's boss is beaten; a boss opens when every module stage of its world is built. The last world
 * ends with the final exam instead of a boss.
 */
export function certWorlds(
  tasks: TemplateTask[],
  progress: HireProgress,
  approvedQuizKeys: Set<string>,
  examStatus: (modulesCleared: number, modulesTotal: number) => ExamStatus,
) {
  const otasks = tasksFor(tasks, progress);
  // No real task becomes a castle: every world gets its own boss instead.
  const worlds: World[] = buildWorlds(otasks, progress, approvedQuizKeys, { ...gameConfig, castlePatterns: [] });
  const modules = worlds.flatMap((w) => w.stages);
  const cleared = modules.filter((s) => s.cleared).length;

  let previousBossBeaten = true;
  worlds.forEach((w, i) => {
    w.locked = !previousBossBeaten;
    w.bossReady = !w.locked && w.modulesBuilt === w.modulesTotal;
    if (i === worlds.length - 1) return;
    const boss = bossStage(w.id);
    boss.unlocked = w.bossReady;
    boss.cleared = Boolean(progress.cleared[boss.taskId]);
    w.bossCleared = boss.cleared;
    w.stages.push(boss);
    previousBossBeaten = boss.cleared;
  });

  const last = worlds[worlds.length - 1];
  const exam = examStatus(cleared, modules.length);
  exam.unlocked = exam.unlocked && last.bossReady;
  last.stages.push(examStage(exam));
  last.bossCleared = exam.passed;
  const pu = powerUps(otasks).filter((p) => p.total > 0);
  return { worlds, powerUps: pu, totals: totals(otasks, worlds, progress), exam };
}

/** The world a stage belongs to, for the "can this be played?" check. */
export const worldOfStage = (worlds: World[], taskId: string) => worlds.find((w) => w.stages.some((s) => s.taskId === taskId));

/** Full reading for one module: the root task plus its subtasks as topics. */
export function moduleContent(tasks: TemplateTask[], taskId: string): ModuleContent | null {
  const root = tasks.find((t) => t.id === taskId && !t.parentId);
  if (!root) return null;
  const roots = rootOf(tasks);
  const topicTasks = tasks
    .filter((t) => t.id !== root.id && roots.get(t.id) === root.id)
    .sort((a, b) => a.orderindex - b.orderindex);
  const topics = topicTasks.map((t) => ({ name: t.name, description: t.description, markdown: t.markdown ?? "" }));
  const text = [root.description, ...topics.map((t) => t.description)].join("\n");
  // Every file of the module and its topics; the page shows the ones not already inside the text as downloads.
  const files = [root, ...topicTasks].flatMap((t) => taskFiles(t).map((f) => ({ ...f, taskId: t.id, url: fileUrl(t.id, f.name) })));
  return {
    taskId: root.id, name: root.name, description: root.description, markdown: root.markdown ?? "", files, topics,
    wantsDeliverable: wantsDeliverable(text), deliverables: [],
  };
}

/** Modules whose text asks the person to hand something in. */
export const wantsDeliverable = (text: string) =>
  /\bdeliverables?\b|hand[- ]in|in the comments|comments? section|screenshot|answer the following|upload|attach/i.test(text);

export interface BankQuestion {
  id: string;
  q: string;
  options: string[];
  answer: number;
}

/** Approved questions the final exam can draw from: module quizzes plus the exam-only bank. */
export function examBank(tasks: TemplateTask[], quizzes: Record<string, Quiz>): BankQuestion[] {
  const out: BankQuestion[] = [];
  for (const m of certModules(tasks)) {
    for (const key of [quizKey(m.name), examKey(m.name)]) {
      const quiz = quizzes[key];
      if (quiz?.status !== "approved") continue;
      quiz.questions.forEach((q, i) => {
        if (q.options.length >= 2 && q.answer >= 0 && q.answer < q.options.length) {
          out.push({ id: `${key}#${i}`, q: q.q, options: q.options, answer: q.answer });
        }
      });
    }
  }
  return out;
}

export const examKey = (taskName: string) => `exam:${quizKey(taskName)}`;
