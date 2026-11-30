// Managers' view of the CTS Certification talent pool: everyone who registered, how far they got, and the certified.
import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../api";
import type { Me, PlayerKind, TalentRow, TalentStatus, TalentView } from "../../shared/types";
import { TopBar } from "./Chrome";

const STATUS: Record<TalentStatus, string> = { registered: "Registered", in_progress: "In progress", certified: "Certified" };
const fmtDate = (ms: number | null) => (ms ? new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "—");

export function Talent({ me, onLogout }: { me: Me; onLogout: () => void }) {
  const [view, setView] = useState<TalentView | null>(null);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [status, setStatus] = useState<TalentStatus | "all">("all");
  const [kind, setKind] = useState<PlayerKind | "all">("all");
  const [country, setCountry] = useState("all");
  const [q, setQ] = useState("");

  const load = useCallback(() => {
    api.talent().then(setView).catch((e: Error) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  const countries = useMemo(
    () => [...new Set(view?.rows.map((r) => r.candidate.country).filter(Boolean) ?? [])].sort(),
    [view],
  );
  const rows = (view?.rows ?? []).filter((r) =>
    (status === "all" || r.status === status) &&
    (kind === "all" || r.candidate.kind === kind) &&
    (country === "all" || r.candidate.country === country) &&
    (!q || `${r.candidate.name} ${r.candidate.email}`.toLowerCase().includes(q.toLowerCase())),
  );
  const count = (s: TalentStatus) => view?.rows.filter((r) => r.status === s).length ?? 0;

  const act = async (fn: () => Promise<unknown>, done: string) => {
    setError("");
    setInfo("");
    try {
      await fn();
      setInfo(done);
      load();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const resetPin = async (r: TalentRow) => {
    if (!window.confirm(`Give ${r.candidate.name} a new temporary PIN? Their current PIN stops working.`)) return;
    setError("");
    try {
      const { pin } = await api.resetPin(r.candidate.id);
      setInfo(`New PIN for ${r.candidate.name} (${r.candidate.email}): ${pin}. Send it to them; they sign in with it.`);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className="app">
      <TopBar me={me} onLogout={onLogout} />
      <main className="page wide">
        <div className="page-head">
          <div>
            <p className="eyebrow">01 · CTS ONBOARDING</p>
            <h1 className="headline">People</h1>
          </div>
          <div className="actions">
            <a className="btn ghost" href="/certification" target="_blank" rel="noopener">OPEN PUBLIC PAGE</a>
            <a className="btn" href="/api/talent/export.csv">EXPORT CSV</a>
          </div>
        </div>
        <p className="muted">
          Public link to share with candidates: <code>{window.location.origin}/certification</code>
        </p>
        {view && view.examPool < view.examQuestions && (
          <p className="notice">
            The exam bank has <strong>{view.examPool}</strong> approved questions; the exam asks {view.examQuestions}.
            Approve more quizzes or generate the exam bank on the <a href="#/quizzes">Quizzes</a> page. Until then the exam uses
            every approved question it has.
          </p>
        )}
        {info && <p className="info">{info}</p>}
        {error && <p className="error">{error}</p>}
        {!view && !error && <p className="muted">Loading…</p>}

        {view && (
          <section className="card">
            <div className="filters">
              <div className="tabs compact">
                <button className={status === "all" ? "tab active" : "tab"} onClick={() => setStatus("all")}>All ({view.rows.length})</button>
                {(Object.keys(STATUS) as TalentStatus[]).map((s) => (
                  <button key={s} className={status === s ? "tab active" : "tab"} onClick={() => setStatus(s)}>{STATUS[s]} ({count(s)})</button>
                ))}
              </div>
              <select value={kind} onChange={(e) => setKind(e.target.value as PlayerKind | "all")} aria-label="Type">
                <option value="all">Candidates + CTS staff</option>
                <option value="candidate">Candidates</option>
                <option value="staff">CTS staff</option>
              </select>
              <select value={country} onChange={(e) => setCountry(e.target.value)} aria-label="Country">
                <option value="all">All countries</option>
                {countries.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <input placeholder="Search name or email" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <table className="table">
              <thead>
                <tr>
                  <th>Candidate</th>
                  <th>Status</th>
                  <th>Progress</th>
                  <th>Exam</th>
                  <th>Certificate</th>
                  <th>Country</th>
                  <th>Links</th>
                  <th>Dates</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.candidate.id}>
                    <td>
                      <a href={`#/talent/${encodeURIComponent(r.candidate.id)}`}><strong>{r.candidate.name}</strong></a>
                      {r.candidate.kind === "staff" && <span className="badge staff">CTS</span>}
                      <div className="muted"><a href={`mailto:${r.candidate.email}`}>{r.candidate.email}</a></div>
                      <div className="muted">{r.candidate.phone}</div>
                    </td>
                    <td><span className={`badge ${r.status === "certified" ? "approved" : r.status === "in_progress" ? "pending" : ""}`}>{STATUS[r.status]}</span></td>
                    <td>
                      <div className="meter"><div className="fill" style={{ width: `${r.modulesTotal ? (r.modulesCleared / r.modulesTotal) * 100 : 0}%` }} /></div>
                      <span className="muted">{r.modulesCleared}/{r.modulesTotal} built · bosses {r.bossesBeaten}/4</span>
                      {r.deliverables > 0 && <div className="muted">{r.deliverables} hand-in{r.deliverables > 1 ? "s" : ""}</div>}
                    </td>
                    <td>{r.attemptsUsed ? <>{r.bestPct}% best<div className="muted">{r.attemptsUsed} attempt{r.attemptsUsed > 1 ? "s" : ""}</div></> : "—"}</td>
                    <td>
                      {r.candidate.certificateId
                        ? <a href={`/verify/${encodeURIComponent(r.candidate.certificateId)}`} target="_blank" rel="noopener">{r.candidate.certificateId}</a>
                        : "—"}
                    </td>
                    <td>{r.candidate.country}</td>
                    <td>
                      {r.candidate.linkedin && <div><a href={r.candidate.linkedin} target="_blank" rel="noopener noreferrer">LinkedIn</a></div>}
                      {r.candidate.cvFile && <div><a href={`/api/talent/${encodeURIComponent(r.candidate.id)}/cv`} target="_blank" rel="noopener">CV (PDF)</a></div>}
                    </td>
                    <td className="recent">
                      <div>registered {fmtDate(r.candidate.createdAt)}</div>
                      {r.candidate.certifiedAt && <div>certified {fmtDate(r.candidate.certifiedAt)}</div>}
                      <div>active {fmtDate(r.lastActivity)}</div>
                    </td>
                    <td className="row-actions">
                      {!r.candidate.certificateId && r.attemptsUsed > 0 && (
                        <button className="link" onClick={() => act(() => api.resetExam(r.candidate.id), `${r.candidate.name} can take the exam again right away.`)}>reset exam</button>
                      )}
                      {r.candidate.kind === "candidate" && <button className="link" onClick={() => resetPin(r)}>reset PIN</button>}
                      <button
                        className="link"
                        onClick={() =>
                          window.confirm(`Delete ${r.candidate.name}, their CV, progress and certificate? This can't be undone.`) &&
                          act(() => api.removeCandidate(r.candidate.id), `${r.candidate.name} was deleted.`)}
                      >
                        delete
                      </button>
                    </td>
                  </tr>
                ))}
                {rows.length === 0 && (
                  <tr><td colSpan={9} className="muted">{view.rows.length ? "No one matches these filters." : "No candidates yet. Share the public link to get started."}</td></tr>
                )}
              </tbody>
            </table>
          </section>
        )}
      </main>
    </div>
  );
}
