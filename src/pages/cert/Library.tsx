// The onboarding library: CTS standards, SOPs and guides that the modules point to, readable without ClickUp.
import { useEffect, useState } from "react";
import { certApi } from "../../api";
import type { CandidateMe, LibraryCategory, LibraryEntry, LibraryEntrySummary } from "../../../shared/types";
import { CtsMark } from "../Chrome";
import { Markdown } from "./Markdown";

const ORDER: LibraryCategory[] = ["Company", "BIM Standards", "Guides", "SOPs", "Navisworks"];

export function Library({ me, slug }: { me: CandidateMe; slug: string | null }) {
  const [index, setIndex] = useState<LibraryEntrySummary[] | null>(null);
  const [entry, setEntry] = useState<LibraryEntry | null>(null);
  const [q, setQ] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    document.title = "CTS Library";
    certApi.library().then(setIndex).catch((e: Error) => setError(e.message));
  }, []);

  useEffect(() => {
    setEntry(null);
    if (!slug) return;
    certApi.libraryPage(slug).then(setEntry).catch((e: Error) => setError(e.message));
  }, [slug]);

  const filtered = (index ?? []).filter((e) => !q || `${e.title} ${e.aliases.join(" ")}`.toLowerCase().includes(q.toLowerCase()));
  const groups = ORDER.map((c) => ({ c, items: filtered.filter((e) => e.category === c) })).filter((g) => g.items.length);

  return (
    <div className="app library">
      <header className="topbar dark">
        <CtsMark dark />
        <nav className="topnav">
          <span className="cert-badge">CTS LIBRARY</span>
          <a className="btn small ghost" href="/certification">BACK TO THE GAME</a>
          <span className="who">{me.name}</span>
        </nav>
      </header>
      <div className="library-body">
        <aside className="library-nav">
          <input placeholder="Search the library" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search the library" />
          {index && index.length === 0 && <p className="muted">The library is being set up. Check back soon.</p>}
          {groups.map((g) => (
            <div key={g.c}>
              <h4>{g.c}</h4>
              <ul>
                {g.items.map((e) => (
                  <li key={e.slug}>
                    <a className={e.slug === slug ? "active" : ""} href={`/certification/library/${encodeURIComponent(e.slug)}`}>{e.title}</a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </aside>
        <main className="library-page">
          {error && <p className="error">{error}</p>}
          {!slug && (
            <div className="library-intro">
              <p className="eyebrow">CTS ONBOARDING</p>
              <h1 className="headline">The library</h1>
              <p>
                The standards, SOPs and guides the modules refer to. When a module says "Resources", the page is here.
                Pick one on the left.
              </p>
            </div>
          )}
          {slug && !entry && !error && <p className="muted">Loading…</p>}
          {entry && (
            <article>
              <p className="eyebrow">{entry.category}</p>
              <h1 className="headline">{entry.title}</h1>
              <Markdown md={entry.markdown} />
              {entry.media.length > 0 && (
                <section className="media">
                  <h3>Videos and files</h3>
                  <ul>
                    {entry.media.map((m, i) => (
                      <li key={i}>
                        {m.url && m.kind === "video" && <video src={m.url} controls preload="metadata" />}
                        {m.url && m.kind === "image" && <img src={m.url} alt={m.title} />}
                        {m.url && m.kind === "file" && <a href={m.url} target="_blank" rel="noopener">{m.title}</a>}
                        {!m.url && <span className="muted">{m.title} · coming soon</span>}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </article>
          )}
        </main>
      </div>
    </div>
  );
}
