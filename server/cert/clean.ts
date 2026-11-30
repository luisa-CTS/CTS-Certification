// Text clean-up for what players read: the certification is a public training, so internal links, reviewer-only
// sections, notes about CTS's own unfinished SOPs and internal paths/accounts are taken out or reworded.
// Rules live in config/certification.json so a re-export of the ClickUp template keeps them.
import certConfig from "../../config/certification.json";

export interface RewriteRule {
  find: string;
  replace: string;
  /** RegExp flags; default "gim". */
  flags?: string;
}

type LinkResolver = (url: string) => string | null;

/**
 * Removes links to internal hosts. A markdown link keeps its text, and when `resolve` knows where that page lives
 * in the app (e.g. a ClickUp doc that's in the library), it becomes a link there instead. Embedded internal images
 * that weren't brought into the app are dropped.
 */
export function stripInternalLinks(text: string, hosts: string[] = certConfig.stripLinks, resolve: LinkResolver = () => null): string {
  if (!hosts.length || !text) return text;
  const host = hosts.map((h) => h.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
  const url = `https?://(?:[\\w-]+\\.)*(?:${host})[^\\s)\\]>]*`;
  return text
    .replace(new RegExp(`!\\[[^\\]]*\\]\\(${url}\\)`, "gi"), "")
    .replace(new RegExp(`\\[([^\\]]*)\\]\\((${url})\\)`, "gi"), (_m, label: string, href: string) => {
      const to = resolve(href);
      return to ? `[${label}](${to})` : label;
    })
    .replace(new RegExp(`<?\\(?${url}\\)?>?`, "gi"), "")
    .replace(/[ \t]+\n/g, "\n");
}

const headingKey = (s: string) => s.replace(/[^\p{L}\p{N} ]+/gu, " ").replace(/\s+/g, " ").trim().toLowerCase();
const RULE_LINE = /^\s*(?:\* \* \*|-{3,}|\*{3,}|_{3,})\s*$/;

/** Drops markdown sections by heading text (emoji and bold ignored), up to the next heading of the same level or a rule. */
export function dropSections(md: string, titles: string[]): string {
  if (!titles.length || !md) return md;
  const drop = new Set(titles.map(headingKey));
  const out: string[] = [];
  let skipLevel = 0;
  for (const line of md.split("\n")) {
    const h = line.match(/^(#{1,6})\s+(.*)$/);
    if (skipLevel) {
      if (!((h && h[1].length <= skipLevel) || RULE_LINE.test(line))) continue;
      skipLevel = 0;
    }
    if (h && drop.has(headingKey(h[2]))) {
      skipLevel = h[1].length;
      continue;
    }
    out.push(line);
  }
  return out.join("\n");
}

/** Drops "> ⚠️ …" blockquotes: notes to CTS about its own missing SOPs and open decisions. */
export function dropWarningNotes(md: string): string {
  if (!md) return md;
  const out: string[] = [];
  let skipping = false;
  for (const line of md.split("\n")) {
    if (/^>\s*⚠/.test(line)) {
      skipping = true;
      continue;
    }
    if (skipping && /^>/.test(line)) continue;
    skipping = false;
    out.push(line);
  }
  return out.join("\n");
}

const compiled = new WeakMap<RewriteRule[], { re: RegExp; replace: string }[]>();

export function applyRewrites(text: string, rules: RewriteRule[]): string {
  if (!text || !rules.length) return text;
  let list = compiled.get(rules);
  if (!list) {
    list = rules.map((r) => ({ re: new RegExp(r.find, r.flags ?? "gim"), replace: r.replace }));
    compiled.set(rules, list);
  }
  return list.reduce((s, r) => s.replace(r.re, r.replace), text);
}

/** Trailing rules, empty trailing headings and runs of blank lines left behind by the drops. */
function tidy(md: string): string {
  const lines = md.split("\n");
  const junk = (l: string) => !l.trim() || RULE_LINE.test(l) || /^#{1,6}\s/.test(l);
  while (lines.length && junk(lines[lines.length - 1])) lines.pop();
  return lines.join("\n").replace(/\n{3,}/g, "\n\n");
}

/** Plain text of a (cleaned) markdown text, for places that show or use the description. */
export const markdownToPlain = (md: string) =>
  md
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*(?:\* \* \*|-{3,})\s*$/gm, "")
    .replace(/\*\*|__|`/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

export interface CleanConfig {
  stripLinks: string[];
  dropSections?: string[];
  dropWarningNotes?: boolean;
  rewrite?: RewriteRule[];
}

/** Everything a module's text goes through before a player sees it. */
export function cleanModuleText(text: string, cfg: CleanConfig, resolve: LinkResolver = () => null): string {
  if (!text) return text;
  let s = stripInternalLinks(text, cfg.stripLinks, resolve);
  s = dropSections(s, cfg.dropSections ?? []);
  if (cfg.dropWarningNotes) s = dropWarningNotes(s);
  s = applyRewrites(s, cfg.rewrite ?? []);
  return tidy(s);
}

/** Library pages only get the rewrites (e.g. trade-partner names), not the section drops. */
export const cleanLibraryText = (md: string) => applyRewrites(md, certConfig.rewrite);
export const libraryExcluded = new Set<string>(certConfig.libraryExclude);
