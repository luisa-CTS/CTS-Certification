// Renders a ClickUp task description (plain text, short section titles, one step per line) as readable HTML,
// without innerHTML: blank-line separated blocks, a short first line becomes a heading, multi-line bodies a list.
// Lines that name a page of the onboarding library (e.g. under "Resources") link to it.
import type { ReactNode } from "react";
import type { LibraryEntrySummary } from "../../../shared/types";

const URL_SPLIT = /(https?:\/\/[^\s)]+)/g;
const HAS_URL = /https?:\/\//;

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

function linkify(line: string): ReactNode[] {
  return line.split(URL_SPLIT).map((part, i) =>
    i % 2 ? <a key={i} href={part} target="_blank" rel="noopener noreferrer">{part}</a> : part.replace(/\*\*/g, ""),
  );
}

/** The library page a line refers to, if any (longest matching name wins). */
function libraryMatch(line: string, library: LibraryEntrySummary[]): LibraryEntrySummary | null {
  const l = norm(line);
  let best: { e: LibraryEntrySummary; len: number } | null = null;
  for (const e of library) {
    for (const name of [e.title, ...e.aliases]) {
      const n = norm(name);
      if (n.length >= 6 && l.includes(n) && (!best || n.length > best.len)) best = { e, len: n.length };
    }
  }
  return best?.e ?? null;
}

const headingLike = (line: string) =>
  line.length <= 48 && !/[.,;!?]$/.test(line) && !HAS_URL.test(line) && /^[A-Z0-9]/.test(line);

const unbullet = (line: string) => line.replace(/^([-*•]|\d+[.)])\s+/, "");

export function ModuleText({ text, library = [] }: { text: string; library?: LibraryEntrySummary[] }) {
  const line = (l: string): ReactNode => {
    const clean = unbullet(l);
    const hit = libraryMatch(clean, library);
    if (!hit) return linkify(clean);
    return (
      <a className="lib-link" href={`/certification/library/${encodeURIComponent(hit.slug)}`} target="_blank" rel="noopener">
        {clean}<span className="lib-tag">LIBRARY</span>
      </a>
    );
  };

  const blocks = text.replace(/\r/g, "").split(/\n\s*\n/).map((b) => b.split("\n").map((l) => l.trim()).filter(Boolean)).filter((b) => b.length);
  const out: ReactNode[] = [];
  blocks.forEach((block, bi) => {
    let lines = block;
    if (headingLike(lines[0]) && (lines.length > 1 || bi < blocks.length - 1)) {
      out.push(<h4 key={`h${bi}`}>{lines[0].replace(/:$/, "")}</h4>);
      lines = lines.slice(1);
    }
    // Inside a block, short "Label:" lines are sub-headings; the lines between them read as a paragraph or a list.
    let run: string[] = [];
    const flush = (k: string) => {
      if (run.length === 1) out.push(<p key={k}>{line(run[0])}</p>);
      else if (run.length > 1) out.push(<ul key={k}>{run.map((l, i) => <li key={i}>{line(l)}</li>)}</ul>);
      run = [];
    };
    lines.forEach((l, li) => {
      if (l.endsWith(":") && headingLike(l.slice(0, -1))) {
        flush(`r${bi}-${li}`);
        out.push(<h5 key={`s${bi}-${li}`}>{l.slice(0, -1)}</h5>);
      } else {
        run.push(l);
      }
    });
    flush(`r${bi}-end`);
  });
  return <div className="module-text">{out}</div>;
}
