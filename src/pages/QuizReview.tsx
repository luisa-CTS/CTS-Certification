import { useEffect, useState } from "react";
import { api } from "../api";
import type { Me, Quiz, QuizQuestion, QuizStatus } from "../../shared/types";
import { TopBar } from "./Chrome";

const STATUS_LABEL: Record<QuizStatus, string> = {
  pending: "Needs review",
  approved: "Approved",
  rejected: "Rejected",
  no_content: "No content",
};

export function QuizReview({ me, onLogout }: { me: Me; onLogout: () => void }) {
  const [quizzes, setQuizzes] = useState<Quiz[] | null>(null);
  const [filter, setFilter] = useState<QuizStatus | "all">("pending");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [generating, setGenerating] = useState(false);

  const load = () => api.quizzes().then(setQuizzes).catch((e: Error) => setError(e.message));
  useEffect(() => { void load(); }, []);

  const generate = async (kind: "stage" | "exam") => {
    setGenerating(true);
    setError("");
    setInfo(kind === "exam"
      ? "Generating the certification exam bank with Claude… this can take a few minutes."
      : "Generating quizzes with Claude… this can take a few minutes.");
    try {
      const r = kind === "exam" ? await api.generateExamBank() : await api.generateQuizzes();
      setInfo(`${r.generated} quizzes generated, ${r.noContent} tasks without enough description.` +
        (r.failed.length ? ` ${r.failed.length} failed.` : ""));
      if (r.failed.length) setError(r.failed.join("\n"));
      await load();
    } catch (e) {
      setError((e as Error).message);
      setInfo("");
    } finally {
      setGenerating(false);
    }
  };

  const save = async (quiz: Quiz, patch: Partial<Quiz>) => {
    const next = await api.updateQuiz(quiz.key, patch);
    setQuizzes((qs) => qs?.map((q) => (q.key === next.key ? next : q)) ?? null);
  };

  const shown = quizzes?.filter((q) => filter === "all" || q.status === filter) ?? [];
  const count = (s: QuizStatus) => quizzes?.filter((q) => q.status === s).length ?? 0;

  return (
    <div className="app">
      <TopBar me={me} onLogout={onLogout} />
      <main className="page wide">
        <div className="page-head">
          <div>
            <p className="eyebrow">03 · SUBMITTAL REVIEW</p>
            <h1 className="headline">Quizzes</h1>
          </div>
          <div className="actions">
            <button className="btn" onClick={() => generate("stage")} disabled={generating}>
              {generating ? "GENERATING…" : "GENERATE MISSING QUIZZES"}
            </button>
            <button className="btn ghost" onClick={() => generate("exam")} disabled={generating}>
              GENERATE EXAM BANK
            </button>
          </div>
        </div>
        <p className="muted">
          Quizzes are drafted from each template task's description. They only show up in the game after you approve them.
          The certification's final exam draws from the approved stage quizzes of its modules plus the <strong>[EXAM]</strong>{" "}
          questions, which are never shown as stage quizzes.
        </p>
        {info && <p className="info">{info}</p>}
        {error && <pre className="error">{error}</pre>}

        <div className="tabs">
          {(["pending", "approved", "rejected", "no_content", "all"] as const).map((s) => (
            <button key={s} className={filter === s ? "tab active" : "tab"} onClick={() => setFilter(s)}>
              {s === "all" ? `All (${quizzes?.length ?? 0})` : `${STATUS_LABEL[s]} (${count(s)})`}
            </button>
          ))}
        </div>

        {quizzes && shown.length === 0 && <p className="muted">Nothing here.</p>}
        {shown.map((q) => (
          <QuizCard key={q.key} quiz={q} onSave={(patch) => save(q, patch)} />
        ))}
      </main>
    </div>
  );
}

function QuizCard({ quiz, onSave }: { quiz: Quiz; onSave: (patch: Partial<Quiz>) => Promise<void> }) {
  const [questions, setQuestions] = useState<QuizQuestion[]>(quiz.questions);
  const [busy, setBusy] = useState(false);
  useEffect(() => setQuestions(quiz.questions), [quiz.questions]);

  const edit = (qi: number, patch: Partial<QuizQuestion>) =>
    setQuestions((qs) => qs.map((q, i) => (i === qi ? { ...q, ...patch } : q)));
  const editOption = (qi: number, oi: number, value: string) =>
    edit(qi, { options: questions[qi].options.map((o, i) => (i === oi ? value : o)) });

  const act = async (patch: Partial<Quiz>) => {
    setBusy(true);
    try { await onSave(patch); } finally { setBusy(false); }
  };

  return (
    <section className={`card quiz ${quiz.status}`}>
      <div className="quiz-head">
        <h2>{quiz.taskName}</h2>
        <span className={`badge ${quiz.status}`}>{STATUS_LABEL[quiz.status]}</span>
      </div>
      {questions.map((q, qi) => (
        <div key={qi} className="question">
          <input className="q" value={q.q} onChange={(e) => edit(qi, { q: e.target.value })} />
          {q.options.map((o, oi) => (
            <label key={oi} className="option">
              <input type="radio" name={`${quiz.key}-${qi}`} checked={q.answer === oi} onChange={() => edit(qi, { answer: oi })} />
              <input value={o} onChange={(e) => editOption(qi, oi, e.target.value)} />
            </label>
          ))}
          <button className="link" onClick={() => setQuestions((qs) => qs.filter((_, i) => i !== qi))}>remove question</button>
        </div>
      ))}
      {quiz.status !== "no_content" && (
        <div className="actions">
          <button className="btn" disabled={busy || !questions.length} onClick={() => act({ status: "approved", questions })}>APPROVE</button>
          <button className="btn ghost" disabled={busy} onClick={() => act({ questions })}>SAVE EDITS</button>
          <button className="btn danger" disabled={busy} onClick={() => act({ status: "rejected" })}>REJECT</button>
        </div>
      )}
    </section>
  );
}
