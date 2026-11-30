import { useState } from "react";
import { certApi, type Registration } from "../../api";
import type { CandidateMe } from "../../../shared/types";

const EMPTY: Registration = { name: "", email: "", phone: "", country: "", linkedin: "", pin: "", consent: false, website: "" };

export function Register({ onRegistered, contactEmail }: { onRegistered: (me: CandidateMe) => void; contactEmail: string | null }) {
  const [form, setForm] = useState<Registration>(EMPTY);
  const [pin2, setPin2] = useState("");
  const [cv, setCv] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const set = <K extends keyof Registration>(k: K, v: Registration[K]) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!/^\d{4,6}$/.test(form.pin)) return setError("Your PIN must be 4 to 6 digits.");
    if (form.pin !== pin2) return setError("The two PINs don't match.");
    if (!cv) return setError("Please attach your CV as a PDF.");
    if (cv.type !== "application/pdf" && !cv.name.toLowerCase().endsWith(".pdf")) return setError("Your CV must be a PDF file.");
    if (cv.size > 5 * 1024 * 1024) return setError("Your CV is too large (5 MB max).");
    setBusy(true);
    try {
      let me = await certApi.register(form);
      try {
        me = await certApi.uploadCv(cv);
      } catch (err) {
        // The account exists already; they can upload the CV again from the game page.
        window.alert(`You're registered, but the CV upload failed: ${(err as Error).message}\nYou can upload it again from the top bar.`);
      }
      onRegistered(me);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="cert-form" onSubmit={submit}>
      <h2>JOIN THE CREW</h2>
      <label>Full name<input value={form.name} onChange={(e) => set("name", e.target.value)} autoComplete="name" required /></label>
      <label>Email<input type="email" value={form.email} onChange={(e) => set("email", e.target.value)} autoComplete="email" required /></label>
      <div className="row">
        <label>Phone<input type="tel" value={form.phone} onChange={(e) => set("phone", e.target.value)} autoComplete="tel" placeholder="+1 555 123 4567" required /></label>
        <label>Country<input value={form.country} onChange={(e) => set("country", e.target.value)} autoComplete="country-name" required /></label>
      </div>
      <label>LinkedIn profile <span className="muted">(optional)</span>
        <input type="url" value={form.linkedin} onChange={(e) => set("linkedin", e.target.value)} placeholder="https://www.linkedin.com/in/…" />
      </label>
      <label>CV <span className="muted">(PDF, 5 MB max)</span>
        <input type="file" accept="application/pdf,.pdf" onChange={(e) => setCv(e.target.files?.[0] ?? null)} required />
      </label>
      <div className="row">
        <label>Choose a PIN<input type="password" inputMode="numeric" pattern="\d{4,6}" maxLength={6} value={form.pin} onChange={(e) => set("pin", e.target.value)} autoComplete="new-password" required /></label>
        <label>Repeat PIN<input type="password" inputMode="numeric" pattern="\d{4,6}" maxLength={6} value={pin2} onChange={(e) => setPin2(e.target.value)} autoComplete="new-password" required /></label>
      </div>
      <p className="muted small">4 to 6 digits. You'll sign in with your email and this PIN to continue later.</p>
      {/* Honeypot: hidden from people, bots tend to fill it in. */}
      <input className="hp" tabIndex={-1} autoComplete="off" aria-hidden="true" value={form.website} onChange={(e) => set("website", e.target.value)} />
      <label className="consent">
        <input type="checkbox" checked={form.consent} onChange={(e) => set("consent", e.target.checked)} required />
        <span>
          I agree that CTS stores my details, CV and certification results to assess me for current and future
          modeling roles. I can ask CTS to delete them at any time
          {contactEmail ? <> by writing to <a href={`mailto:${contactEmail}`}>{contactEmail}</a>.</> : "."}
        </span>
      </label>
      {error && <p className="error">{error}</p>}
      <button className="btn" disabled={busy}>{busy ? "REGISTERING…" : "REGISTER AND START"}</button>
    </form>
  );
}
