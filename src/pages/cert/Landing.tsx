import { useEffect, useState } from "react";
import { certApi, type CertInfo } from "../../api";
import type { CandidateMe } from "../../../shared/types";
import { CtsMark } from "../Chrome";
import { Register } from "./Register";
import { SignIn } from "./SignIn";

export function Landing({ onSignedIn }: { onSignedIn: (me: CandidateMe) => void }) {
  const [info, setInfo] = useState<CertInfo | null>(null);
  const [tab, setTab] = useState<"register" | "signin">("register");

  useEffect(() => {
    certApi.info().then(setInfo).catch(() => undefined);
  }, []);

  return (
    <main className="login cert-landing">
      <div className="login-top"><CtsMark dark /></div>
      <section className="login-hero cert-hero">
        <div className="cert-pitch">
          <p className="eyebrow">CTS ONBOARDING · CERTIFICATION</p>
          <h1 className="stencil">
            <span>NO BULL</span>
            <span className="orange">JUST BUILD<sup>™</sup></span>
          </h1>
          <p className="lead">
            Want to model with CTS? Learn how we build, play it as a game, pass the final exam and earn the{" "}
            <strong>{info?.title ?? "CTS Certified BIM Modeler"}</strong> certificate. Certified modelers join our talent pool.
          </p>

          <ol className="cert-steps">
            <li><b>Register</b> with your contact details and CV, and pick a PIN to come back any time.</li>
            <li><b>Study each module</b> and build its stage: {info ? `${info.modules} modules across ${info.worlds.length} worlds` : "CTS standards, Revit MEP, fabrication, plumbing and delivery"}, with the CTS library to back you up.</li>
            <li><b>Beat each world's boss</b> to open the next world.</li>
            <li>
              <b>Beat the Big Bull and pass the final exam</b>
              {info && <>: {info.exam.questions} questions, {info.exam.passPct}% to pass, {info.exam.maxAttempts} attempts, {info.exam.cooldownHours} h apart</>}.
            </li>
            <li><b>Download your certificate</b> with a public verification link for your LinkedIn.</li>
          </ol>
          <p className="muted small cert-software">
            You'll need a computer that runs Revit. Revit, Navisworks, eVolve Mechanical and Bluebeam Revu all have free
            trials, and every course in the certification is free.
            {info?.contactEmail && <> Questions? Write to <a href={`mailto:${info.contactEmail}`}>{info.contactEmail}</a>.</>}
          </p>

          {info && (
            <details className="cert-syllabus">
              <summary>See the syllabus</summary>
              {info.worlds.map((w) => (
                <div key={w.id}>
                  <h4>World {w.id} · {w.name}</h4>
                  <ul>{w.modules.map((m) => <li key={m}>{m}</li>)}</ul>
                </div>
              ))}
            </details>
          )}
        </div>

        <div className="login-card cert-card">
          <div className="tabs compact">
            <button className={tab === "register" ? "tab active" : "tab"} onClick={() => setTab("register")}>REGISTER</button>
            <button className={tab === "signin" ? "tab active" : "tab"} onClick={() => setTab("signin")}>SIGN IN</button>
          </div>
          {tab === "register" ? <Register onRegistered={onSignedIn} contactEmail={info?.contactEmail ?? null} /> : <SignIn onSignedIn={onSignedIn} />}
          <p className="staff-link">
            Already with CTS? <a href="/">Sign in with your CTS Google account</a> and play the same onboarding.
          </p>
        </div>
      </section>
    </main>
  );
}
