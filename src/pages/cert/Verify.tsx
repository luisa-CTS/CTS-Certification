import { useEffect, useState } from "react";
import { certApi } from "../../api";
import type { VerifyResult } from "../../../shared/types";
import { CtsMark } from "../Chrome";

export function Verify({ initialId }: { initialId: string }) {
  const [id, setId] = useState(initialId);
  const [result, setResult] = useState<VerifyResult | null>(null);
  const [error, setError] = useState("");

  const check = (certId: string) => {
    setError("");
    setResult(null);
    if (!certId.trim()) return;
    certApi.verify(certId.trim()).then(setResult).catch((e: Error) => setError(e.message));
  };

  useEffect(() => {
    document.title = "Verify a CTS certificate";
    check(initialId);
  }, [initialId]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    window.history.replaceState(null, "", `/verify/${encodeURIComponent(id.trim())}`);
    check(id);
  };

  return (
    <main className="login">
      <div className="login-top"><CtsMark dark /></div>
      <section className="login-hero">
        <p className="eyebrow">CTS CERTIFICATION</p>
        <h1 className="headline light">Verify a certificate</h1>
        <div className="login-card verify-card">
          <form className="verify-form" onSubmit={submit}>
            <input value={id} onChange={(e) => setId(e.target.value)} placeholder="CTS-C-2026-XXXXXX" aria-label="Certificate ID" />
            <button className="btn">CHECK</button>
          </form>
          {error && <p className="error">{error}</p>}
          {result?.valid && (
            <div className="verify-ok">
              <span className="badge approved">VALID</span>
              <h2>{result.name}</h2>
              <p>
                holds the <strong>{result.title ?? "CTS Certification"}</strong> certificate, issued{" "}
                {new Date(result.issuedAt!).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })} with a
                final exam score of {result.pct}%.
              </p>
              <p className="muted">Certificate ID {result.id}</p>
            </div>
          )}
          {result && !result.valid && (
            <div className="verify-bad">
              <span className="badge rejected">NOT FOUND</span>
              <p>No CTS certificate has the ID <strong>{result.id}</strong>. Check the spelling, or contact CTS.</p>
            </div>
          )}
        </div>
        <p className="lead small-lead"><a href="/certification">Want one? Take the CTS Certification →</a></p>
      </section>
    </main>
  );
}
