// Pure functions that turn onboarding tasks into game worlds. No I/O here so it stays testable.
import gameConfig from "../config/game.json";
import type {
  Block, HireProgress, OTask, PowerUp, Stage, TemplateTask, Totals, World, WorldSource,
} from "../shared/types";

export type GameConfig = typeof gameConfig;
export const config: GameConfig = gameConfig;

const DESCRIPTION_CHARS = 900;

/** The template as one player sees it: done = checked in and not rejected by a manager. */
export function tasksFor(template: TemplateTask[], progress: HireProgress): OTask[] {
  return template.map((t) => {
    const c = progress.checkins[t.id];
    const done = Boolean(c) && c.status !== "rejected";
    return { ...t, done, review: c?.status ?? null, dateClosed: done ? c.at : null };
  });
}

// ---------- classification ----------

export const quizKey = (name: string) => name.trim().toLowerCase().replace(/\s+/g, " ");

const weekPrefix = (name: string) => name.match(/^W(\d)\.(\d+)/i);

export function worldFor(task: TemplateTask, cfg: GameConfig = config): { world: number; source: WorldSource } {
  const prefix = weekPrefix(task.name);
  if (prefix) return { world: clampWorld(Number(prefix[1])), source: "prefix" };
  if (task.day) return { world: clampWorld(Math.ceil(task.day / 5)), source: "day" };
  const catWorld = task.category ? (cfg.categoryWorld as Record<string, number>)[task.category] : undefined;
  if (catWorld) return { world: catWorld, source: "category" };
  for (const k of cfg.keywordWorld) {
    if (new RegExp(k.pattern, "i").test(task.name)) return { world: k.world, source: "keyword" };
  }
  return { world: 1, source: "default" };
}

const clampWorld = (n: number) => Math.min(4, Math.max(1, n));

export const isCastle = (name: string, cfg: GameConfig = config) =>
  cfg.castlePatterns.some((p) => new RegExp(p, "i").test(name));

export function coinValue(task: TemplateTask, castle: boolean, cfg: GameConfig = config): number {
  const mult = (cfg.coins.multiplier as Record<string, number>)[task.priority ?? ""] ?? 1;
  return cfg.coins.base * mult + (castle ? cfg.coins.castleBonus : 0);
}

// ---------- build worlds ----------

/** Top-level ancestor id for every task (subtasks of subtasks collapse into the root). */
export function rootOf(tasks: TemplateTask[]): Map<string, string> {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const roots = new Map<string, string>();
  for (const t of tasks) {
    let cur = t;
    const seen = new Set<string>();
    while (cur.parentId && byId.has(cur.parentId) && !seen.has(cur.id)) {
      seen.add(cur.id);
      cur = byId.get(cur.parentId)!;
    }
    roots.set(t.id, cur.id);
  }
  return roots;
}

function stageOrder(a: Stage & { _t: OTask }, b: Stage & { _t: OTask }): number {
  // Castles always close their world.
  if (a.isCastle !== b.isCastle) return a.isCastle ? 1 : -1;
  const pa = weekPrefix(a.name), pb = weekPrefix(b.name);
  if (pa && pb) return Number(pa[2]) - Number(pb[2]);
  if (pa !== pb) return pa ? 1 : -1; // un-prefixed (training) stages come before W-numbered work
  const da = a._t.day ?? 99, db = b._t.day ?? 99;
  if (da !== db) return da - db;
  return a._t.orderindex - b._t.orderindex;
}

const short = (s: string) => (s.length > DESCRIPTION_CHARS ? s.slice(0, DESCRIPTION_CHARS - 1) + "…" : s);

export function buildWorlds(
  tasks: OTask[],
  progress: HireProgress,
  approvedQuizKeys: Set<string>,
  cfg: GameConfig = config,
): World[] {
  const roots = rootOf(tasks);
  const stages = new Map<string, Stage & { _t: OTask }>();

  for (const t of tasks) {
    if (roots.get(t.id) !== t.id) continue;
    const { world, source } = worldFor(t, cfg);
    const castle = isCastle(t.name, cfg);
    const key = quizKey(t.name);
    stages.set(t.id, {
      _t: t,
      taskId: t.id,
      name: t.name,
      description: short(t.description),
      world,
      worldSource: source,
      category: t.category,
      priority: t.priority,
      isCastle: castle,
      unlocked: t.done,
      review: t.review,
      cleared: Boolean(progress.cleared[t.id]),
      coinValue: coinValue(t, castle, cfg),
      blocks: [],
      quizKey: key,
      hasQuiz: approvedQuizKeys.has(key),
    });
  }
  for (const t of tasks) {
    const root = roots.get(t.id)!;
    if (root === t.id) continue;
    const block: Block = { taskId: t.id, name: t.name, description: short(t.description), done: t.done, review: t.review };
    stages.get(root)?.blocks.push(block);
  }

  return cfg.worlds.map((w) => {
    const list = [...stages.values()]
      .filter((s) => s.world === w.id)
      .sort(stageOrder)
      .map(({ _t, ...s }) => s);
    const modules = list.filter((s) => !s.isCastle);
    const modulesBuilt = modules.filter((s) => s.cleared).length;
    return {
      ...w,
      stages: list,
      locked: false,
      modulesTotal: modules.length,
      modulesStudied: modules.filter((s) => s.unlocked).length,
      modulesBuilt,
      bossReady: modulesBuilt === modules.length,
      bossCleared: false,
    };
  });
}

export function powerUps(tasks: OTask[], cfg: GameConfig = config): PowerUp[] {
  return Object.entries(cfg.powerUps).map(([category, p]) => {
    const inCat = tasks.filter((t) => t.category === category);
    const done = inCat.filter((t) => t.done).length;
    return { category, name: p.name, icon: p.icon, earned: inCat.length > 0 && done === inCat.length, done, total: inCat.length };
  });
}

export function totals(tasks: OTask[], worlds: World[], progress: HireProgress): Totals {
  const all = worlds.flatMap((w) => w.stages);
  const results = Object.values(progress.cleared);
  return {
    coins: results.reduce((s, r) => s + r.coins, 0),
    stagesCleared: all.filter((s) => s.cleared).length,
    stagesUnlocked: all.filter((s) => s.unlocked).length,
    stagesTotal: all.length,
    tasksDone: tasks.filter((t) => t.done).length,
    tasksTotal: tasks.length,
    quizCorrect: results.reduce((s, r) => s + r.quizCorrect, 0),
    quizTotal: results.reduce((s, r) => s + r.quizTotal, 0),
  };
}

/** Day of the 30-day journey (1-based, capped at 30). */
export function journeyDay(startDate: string, now = Date.now()): number {
  const start = new Date(startDate + "T00:00:00").getTime();
  const d = Math.floor((now - start) / 86_400_000) + 1;
  return Math.min(30, Math.max(1, d));
}

/** Coins awarded for clearing a stage, computed server-side so the client can't inflate it. */
export function stageReward(stage: Stage, collected: number, quizCorrect: number, cfg: GameConfig = config): number {
  const blocksDone = stage.blocks.filter((b) => b.done).length;
  // Room for a full run: every bolt on the way, secret crates and the bonus room.
  const maxCollected = ((cfg.coins as { maxCollected?: number }).maxCollected ?? 40) + blocksDone * cfg.coins.blockCoin;
  return stage.coinValue + Math.min(Math.max(0, collected), maxCollected) + quizCorrect * cfg.coins.quizCorrect;
}
