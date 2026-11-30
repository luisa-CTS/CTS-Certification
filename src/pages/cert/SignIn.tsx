import { useState } from "react";
import { certApi } from "../../api";
import type { CandidateMe } from "../../../shared/types";

export function SignIn({ onSignedIn }: { onSignedIn: (me: CandidateMe) => void }) {
  const [email, setEmail] = useState("");
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      onSignedIn(await certApi.login(email, pin));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="cert-form" onSubmit={submit}>
      <h2>CLOCK BACK IN</h2>
      <label>Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required /></label>
      <label>PIN<input type="password" inputMode="numeric" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value)} autoComplete="current-password" required /></label>
      {error && <p className="error">{error}</p>}
      <button className="btn" disabled={busy}>{busy ? "SIGNING IN…" : "SIGN IN"}</button>
      <p className="muted small">Forgot your PIN? Email your CTS contact and we'll send you a temporary one.</p>
    </form>
  );
}
