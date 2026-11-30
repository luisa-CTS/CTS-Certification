import { useEffect, useRef, useState } from "react";
import { certApi } from "../../api";
import { certBackend, startGame } from "../../game";
import type { CandidateMe, Deliverable, LibraryEntrySummary, ModuleContent, Stage } from "../../../shared/types";
import { CtsMark } from "../Chrome";
import { Markdown } from "./Markdown";
import { ModuleText } from "./ModuleText";

interface Study {
  stage: Stage;
  resolve: (read: boolean) => void;
}

export function CertPlay({ me, onChange, onLogout }: { me: CandidateMe; onChange: (me: CandidateMe) => void; onLogout: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [study, setStudy] = useState<Study | null>(null);
  const [library, setLibrary] = useState<LibraryEntrySummary[]>([]);
  const [contact, setContact] = useState<string | null>(null);

  useEffect(() => {
    certApi.library().then(setLibrary).catch(() => undefined);
    certApi.info().then((i) => setContact(i.contactEmail)).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!ref.current) return;
    const backend = certBackend({
      study: (stage) => new Promise<boolean>((resolve) => setStudy({ stage, resolve })),
      onCertified: () => certApi.me().then(onChange).catch(() => undefined),
    });
    return startGame(ref.current, backend);
    // The game lives for the whole session; it must not restart when `me` changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const close = (read: boolean) => {
    study?.resolve(read);
    setStudy(null);
  };

  return (
    <div className="play">
      <header className="topbar dark">
        <CtsMark dark />
        <nav className="topnav">
          <span className="cert-badge">CTS ONBOARDING</span>
          <a className="btn small ghost" href="/certification/library" target="_blank" rel="noopener">LIBRARY</a>
          {contact && (
            <a className="btn small ghost" href={`mailto:${contact}?subject=${encodeURIComponent("CTS Certification question")}`} title={contact}>HELP</a>
          )}
          {me.certificateId && (
            <a className="btn small" href="/api/cert/certificate.pdf" target="_blank" rel="noopener">MY CERTIFICATE</a>
          )}
          {me.kind === "candidate" && !me.hasCv && <CvUpload onUploaded={onChange} />}
          <span className="who">{me.name}{me.kind === "staff" && " · CTS"}</span>
          <button className="link" onClick={onLogout}>Sign out</button>
        </nav>
      </header>
      <div className="game" ref={ref} />
      <p className="hint">
        <b>ARROWS / WASD</b> move · <b>SPACE</b> jump · <b>X</b> nail gun · <b>↓</b> enter pipes · <b>ENTER</b> study or play ·{" "}
        <b>C</b> continue · <b>S</b> save · <b>G</b> gear shop · <b>M</b> sound · <b>ESC</b> back
      </p>
      {study && <StudyModal stage={study.stage} library={library} onClose={close} />}
    </div>
  );
}

function StudyModal({ stage, library, onClose }: { stage: Stage; library: LibraryEntrySummary[]; onClose: (read: boolean) => void }) {
  const [content, setContent] = useState<ModuleContent | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    certApi.module(stage.taskId).then(setContent).catch((e: Error) => setError(e.message));
  }, [stage.taskId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="study-backdrop" role="dialog" aria-modal="true" aria-label={stage.name}>
      <article className="study">
        <header>
          <p className="eyebrow">STUDY · WORLD {stage.world}</p>
          <h2>{stage.name}</h2>
          <button className="study-x" onClick={() => onClose(false)} aria-label="Close">×</button>
        </header>
        <div className="study-body">
          {error && <p className="error">{error}</p>}
          {!content && !error && <p className="muted">Loading the module…</p>}
          {content && (
            <>
              {content.markdown
                ? <Markdown md={content.markdown} library={library} className="md module-md" clickup />
                : content.description
                  ? <ModuleText text={content.description} library={library} />
                  : <p className="muted">This module has no extra reading. Its title says it all.</p>}
              {content.topics.length > 0 && (
                <section className="topics">
                  <h3>Topics in this module</h3>
                  {content.topics.map((t) => (
                    <div key={t.name} className="topic">
                      <h4>{t.name}</h4>
                      {t.markdown
                        ? <Markdown md={t.markdown} library={library} className="md module-md" clickup />
                        : t.description && <ModuleText text={t.description} library={library} />}
                    </div>
                  ))}
                </section>
              )}
              <TaskFiles files={content.files} />
              {content.wantsDeliverable && (
                <HandIn taskId={content.taskId} initial={content.deliverables} />
              )}
            </>
          )}
        </div>
        <footer>
          <span className="muted small">Questions from this module can show up in the final exam.</span>
          <button className="btn" disabled={!content} onClick={() => onClose(true)} autoFocus>
            {stage.unlocked ? "BACK TO THE MAP" : "I'VE READ IT · OPEN THE STAGE"}
          </button>
        </footer>
      </article>
    </div>
  );
}

const fmtSize = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const extOf = (name: string) => (name.split(".").pop() ?? "").toUpperCase().slice(0, 4);

/** Downloads the module needs (PDFs, Revit files, videos…), apart from images already shown in the text. */
function TaskFiles({ files }: { files: ModuleContent["files"] }) {
  const list = files.filter((f) => !(f.embedded && f.mime.startsWith("image/")));
  if (!list.length) return null;
  return (
    <section className="task-files">
      <h3>Files for this module</h3>
      <ul>
        {list.map((f) => (
          <li key={f.taskId + f.name}>
            <span className="file-ext">{extOf(f.name)}</span>
            <a href={f.url} target="_blank" rel="noopener" download={f.mime.startsWith("video/") || f.mime === "application/pdf" ? undefined : f.title}>
              {f.title}
            </a>
            <span className="muted small">{fmtSize(f.size)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Where a module asks for something (answers, a screenshot, a sheet), the player hands it in here. Never reviewed. */
function HandIn({ taskId, initial }: { taskId: string; initial: Deliverable[] }) {
  const [items, setItems] = useState<Deliverable[]>(initial);
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!text.trim() && !file) return setError("Write your answer or attach a file.");
    if (file && file.size > 20 * 1024 * 1024) return setError("That file is too large (20 MB max).");
    setBusy(true);
    try {
      const d = file ? await certApi.handInFile(taskId, file, text.trim()) : await certApi.handInText(taskId, text.trim());
      setItems((xs) => [...xs, d]);
      setText("");
      setFile(null);
      if (input.current) input.current.value = "";
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="handin">
      <h3>Your hand-in</h3>
      <p className="muted small">
        This module asks you to hand something in (answers, a screenshot, a sheet). Write it here or attach a PDF, PNG, JPG
        or ZIP. CTS can see it on your profile; it doesn't hold up your progress.
      </p>
      {items.length > 0 && (
        <ul className="handin-list">
          {items.map((d) => (
            <li key={d.id}>
              <span className="muted small">{new Date(d.at).toLocaleString()}</span>
              {d.text && <p>{d.text}</p>}
              {d.file && <a href={`/api/cert/deliverable-file/${encodeURIComponent(d.id)}`} target="_blank" rel="noopener">{d.file.name}</a>}
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={submit}>
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} placeholder="Your answer or a note" maxLength={20000} />
        <div className="handin-row">
          <input ref={input} type="file" accept=".pdf,.png,.jpg,.jpeg,.zip,application/pdf,image/png,image/jpeg,application/zip"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          <button className="btn small" disabled={busy}>{busy ? "SENDING…" : "HAND IN"}</button>
        </div>
        {error && <p className="error small">{error}</p>}
      </form>
    </section>
  );
}

function CvUpload({ onUploaded }: { onUploaded: (me: CandidateMe) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const pick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      onUploaded(await certApi.uploadCv(file));
    } catch (e) {
      window.alert((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <button className="btn small ghost" onClick={() => input.current?.click()} disabled={busy}>
        {busy ? "UPLOADING…" : "UPLOAD CV"}
      </button>
      <input ref={input} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => void pick(e.target.files?.[0])} />
    </>
  );
}
