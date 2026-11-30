// One person in the onboarding, for managers: profile, progress per world, bosses, exam attempts and hand-ins.
import { useEffect, useState } from "react";
import { api } from "../api";
import type { Me, PersonView } from "../../shared/types";
import { TopBar } from "./Chrome";

const fmt = (ms: number) => new Date(ms).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
const size = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export function Person({ id, me, onLogout }: { id: string; me: Me; onLogout: () => void }) {
  const [view, setView] = useState<PersonView | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api.person(id).then(setView).catch((e: Error) => setError(e.message));
  }, [id]);

  const c = view?.row.candidate;
  return (
    <div className="app">
      <TopBar me={me} onLogout={onLogout} />
      <main className="page wide">
        <p className="eyebrow"><a href="#/talent">← PEOPLE</a></p>
        {error && <p className="error">{error}</p>}
        {!view && !error && <p className="muted">Loading…</p>}
        {view && c && (
          <>
            <h1 className="headline">{c.name}</h1>
            <p className="muted">
              {c.kind === "staff" ? "CTS staff" : "Candidate"} · <a href={`mailto:${c.email}`}>{c.email}</a>
              {c.phone && <> · {c.phone}</>}
              {c.country && <> · {c.country}</>}
              {c.linkedin && <> · <a href={c.linkedin} target="_blank" rel="noopener noreferrer">LinkedIn</a></>}
              {c.cvFile && <> · <a href={`/api/talent/${encodeURIComponent(c.id)}/cv`} target="_blank" rel="noopener">CV (PDF)</a></>}
              {c.certificateId && <> · certificate <a href={`/verify/${encodeURIComponent(c.certificateId)}`} target="_blank" rel="noopener">{c.certificateId}</a></>}
            </p>

            <section className="card">
              <h2>Worlds</h2>
              <div className="world-grid">
                {view.worlds.map((w) => (
                  <div key={w.id} className={`world-cell${w.locked ? " locked" : ""}`}>
                    <strong>{w.id} · {w.name}</strong>
                    <div className="meter"><div className="fill" style={{ width: `${w.modulesTotal ? (w.modulesBuilt / w.modulesTotal) * 100 : 0}%` }} /></div>
                    <span className="muted">
                      studied {w.modulesStudied}/{w.modulesTotal} · built {w.modulesBuilt}/{w.modulesTotal}
                    </span>
                    <div className={w.bossCleared ? "ok" : "muted"}>
                      {w.locked ? "locked" : w.bossCleared ? (w.id === view.worlds.length ? "exam passed" : "boss beaten") : w.id === view.worlds.length ? "exam not passed" : "boss not beaten"}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section className="card">
              <h2>Final exam</h2>
              {view.attempts.length === 0 ? <p className="muted">No attempts yet.</p> : (
                <ul className="plain">
                  {view.attempts.map((a, i) => (
                    <li key={i}>{fmt(a.at)} · <strong>{a.pct}%</strong> · {a.passed ? <span className="ok">passed</span> : "not passed"}</li>
                  ))}
                </ul>
              )}
            </section>

            <section className="card">
              <h2>Hand-ins ({view.deliverables.length})</h2>
              {view.deliverables.length === 0 ? <p className="muted">Nothing handed in yet.</p> : (
                <ul className="deliverables">
                  {view.deliverables.map((d) => (
                    <li key={d.id}>
                      <div><strong>{d.taskName}</strong> <span className="muted">· {fmt(d.at)}</span></div>
                      {d.text && <p className="answer">{d.text}</p>}
                      {d.file && (
                        <a href={`/api/talent/${encodeURIComponent(c.id)}/deliverables/${encodeURIComponent(d.id)}`} target="_blank" rel="noopener">
                          {d.file.name} ({size(d.file.size)})
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
