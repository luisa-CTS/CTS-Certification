// The onboarding template, exported once from ClickUp into config/template.json (no ClickUp token needed at runtime).
import fs from "node:fs";
import path from "node:path";
import { demoTemplate } from "./demo";
import type { TemplateTask } from "../shared/types";

const FILE = path.resolve("config/template.json");
let cache: { mtimeMs: number; tasks: TemplateTask[] } | null = null;

export function templateIsDemo() {
  return !fs.existsSync(FILE);
}

export function loadTemplate(): TemplateTask[] {
  let stat: fs.Stats;
  try {
    stat = fs.statSync(FILE);
  } catch {
    return demoTemplate();
  }
  if (cache?.mtimeMs !== stat.mtimeMs) {
    cache = { mtimeMs: stat.mtimeMs, tasks: JSON.parse(fs.readFileSync(FILE, "utf8")) as TemplateTask[] };
  }
  return cache.tasks;
}
