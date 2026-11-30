// Files that belong to onboarding tasks: the attachments exported from ClickUp (listed on the task in
// config/template.json) plus anything CTS drops into files/tasks/<taskId>/ by hand (e.g. the Area 10 drawings or the
// training Revit model). They're served only to signed-in players, through /api/cert/files/<taskId>/<name>.
import fs from "node:fs";
import path from "node:path";
import type { TaskFile, TemplateTask } from "../../shared/types";

export const FILES_ROOT = path.resolve(process.env.TASK_FILES_DIR ?? "files/tasks");

const MIME: Record<string, string> = {
  pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp",
  mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime", zip: "application/zip", txt: "text/plain",
  rtf: "application/rtf", doc: "application/msword", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", csv: "text/csv",
};

export const mimeOf = (name: string) => MIME[path.extname(name).slice(1).toLowerCase()] ?? "application/octet-stream";

/** Types the browser may show in place (everything else downloads). Never HTML/SVG, which could run script. */
export const inlineable = (mime: string) => /^(image\/(png|jpeg|gif|webp)|video\/(mp4|webm)|application\/pdf)$/.test(mime);

const taskDir = (taskId: string) => path.join(FILES_ROOT, path.basename(taskId));

/** A task's files: exported metadata first, then any extra file found in its folder. Missing files are left out. */
export function taskFiles(task: TemplateTask): TaskFile[] {
  const dir = taskDir(task.id);
  const onDisk = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => !f.startsWith(".") && !f.endsWith(".tmp")) : [];
  const listed = (task.files ?? []).filter((f) => onDisk.includes(f.name));
  const extra = onDisk
    .filter((f) => !listed.some((l) => l.name === f))
    .map((f): TaskFile => ({ name: f, title: f, size: fs.statSync(path.join(dir, f)).size, mime: mimeOf(f), embedded: false }));
  return [...listed, ...extra];
}

/** Absolute path of a task's file, or null if the task has no such file. */
export function taskFilePath(task: TemplateTask, name: string): string | null {
  const safe = path.basename(name);
  if (safe !== name || !taskFiles(task).some((f) => f.name === safe)) return null;
  return path.join(taskDir(task.id), safe);
}

export const fileUrl = (taskId: string, name: string) =>
  `/api/cert/files/${encodeURIComponent(taskId)}/${encodeURIComponent(name)}`;
