// Renders markdown (module descriptions, library pages) safely: marked → DOMPurify. Links open in a new tab.
// With a `library`, lines that name a library page (e.g. under "Resources") become links to it.
import DOMPurify from "dompurify";
import { marked } from "marked";
import { useMemo } from "react";
import type { LibraryEntrySummary } from "../../../shared/types";

DOMPurify.addHook("afterSanitizeAttributes", (node) => {
  if (node.tagName === "A") {
    node.setAttribute("target", "_blank");
    node.setAttribute("rel", "noopener noreferrer");
  }
});

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Turns plain lines that name a library page into links to it (lines that already have a link are left alone). */
export function linkLibrary(md: string, library: LibraryEntrySummary[]): string {
  if (!library.length) return md;
  const names = library.flatMap((e) => [e.title, ...e.aliases].map((n) => ({ n: norm(n), slug: e.slug }))).filter((x) => x.n.length >= 6);
  return md.split("\n").map((line) => {
    if (/\]\(|https?:\/\//.test(line)) return line;
    const m = line.match(/^(\s*(?:[-*+]|\d+[.)]|#{1,6})?\s*)(.+?)\s*$/);
    if (!m) return line;
    const text = m[2].replace(/\*\*/g, "");
    // Only short lines (list items, "Resources" entries), never whole paragraphs that mention a page in passing.
    if (text.length > 120) return line;
    const l = norm(text);
    const hit = names.filter((x) => l.includes(x.n)).sort((a, b) => b.n.length - a.n.length)[0];
    return hit ? `${m[1]}[${text}](/certification/library/${hit.slug})` : line;
  }).join("\n");
}

const BULLET = /^(\s*)([*+-]|\d+[.)])\s+(.*)$/;

/**
 * Smooths over how ClickUp writes markdown so it renders like it looks in ClickUp:
 * - "*   *   text" (an empty item holding a sub-list) becomes a plain item, and its indented siblings follow it out;
 * - indented items under a paragraph (which markdown would read as a code block) lose their indentation;
 * - indented items under a list item keep one level of nesting per 4 spaces, written as 2.
 * Fenced code blocks are left alone. Single line breaks are kept by rendering with `breaks`.
 */
export function normalizeClickUp(md: string): string {
  const out: string[] = [];
  let inFence = false;
  let prevIsItem = false;
  let flatten = false; // inside a "double bullet" group: its indented siblings become top-level items
  for (const raw of md.replace(/\r\n/g, "\n").split("\n")) {
    if (/^\s*```/.test(raw)) { inFence = !inFence; out.push(raw.trimStart()); prevIsItem = false; continue; }
    if (inFence) { out.push(raw); continue; }
    const dbl = raw.match(/^(\s*)[*+-]\s+[*+-]\s+(.*)$/);
    if (dbl) { out.push(`- ${dbl[2]}`); prevIsItem = true; flatten = true; continue; }
    const m = raw.match(BULLET);
    if (m) {
      const indent = m[1].replace(/\t/g, "    ").length;
      const marker = /\d/.test(m[2]) ? m[2] : "-";
      if (indent === 0) flatten = false;
      const level = flatten || !prevIsItem ? 0 : Math.floor(indent / 4);
      out.push(`${"  ".repeat(level)}${marker} ${m[3]}`);
      prevIsItem = true;
      continue;
    }
    if (raw.trim()) {
      // A plain line right after a list starts a new paragraph instead of continuing the last item.
      if (prevIsItem) out.push("");
      flatten = false;
      prevIsItem = false;
      out.push(raw.replace(/^\s{4,}/, ""));
    }
    else { out.push(""); prevIsItem = false; flatten = false; }
  }
  return out.join("\n");
}

export function Markdown({ md, library = [], className = "md", clickup = false }: {
  md: string; library?: LibraryEntrySummary[]; className?: string;
  /** Text exported from ClickUp: normalize its quirks and keep single line breaks. */
  clickup?: boolean;
}) {
  const html = useMemo(() => {
    const src = linkLibrary(clickup ? normalizeClickUp(md) : md, library);
    return DOMPurify.sanitize(marked.parse(src, { async: false, breaks: clickup }) as string);
  }, [md, library, clickup]);
  return <div className={className} dangerouslySetInnerHTML={{ __html: html }} />;
}
