import { StrictMode, useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { api } from "./api";
import type { Me } from "../shared/types";
import { Login } from "./pages/Login";
import { Person } from "./pages/Person";
import { QuizReview } from "./pages/QuizReview";
import { Talent } from "./pages/Talent";
import { CertApp } from "./pages/cert/CertApp";
import "./styles.css";

/** The onboarding itself lives on /certification (and /verify); "/" is the staff sign-in and the managers' dashboard. */
const isOnboarding = () => /^\/(certification|verify)(\/|$)/.test(window.location.pathname);

function useHash() {
  const [hash, setHash] = useState(window.location.hash);
  useEffect(() => {
    const on = () => setHash(window.location.hash);
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return hash;
}

function StaffApp() {
  const hash = useHash();
  const [me, setMe] = useState<Me | null | undefined>(undefined);

  const loadMe = useCallback(() => {
    api.me().then(setMe).catch(() => setMe(null));
  }, []);
  useEffect(loadMe, [loadMe]);

  // CTS staff who aren't managers play the same onboarding as everyone else.
  useEffect(() => {
    if (me && !me.isManager) window.location.replace("/certification");
  }, [me]);

  const logout = async () => {
    await api.logout().catch(() => undefined);
    window.location.hash = "#/";
    setMe(null);
  };

  if (me === undefined || (me && !me.isManager)) return <div className="splash">LOADING…</div>;
  if (me === null) return <Login onSignedIn={loadMe} />;

  const person = hash.match(/^#\/talent\/(.+)$/);
  if (person) return <Person id={decodeURIComponent(person[1])} me={me} onLogout={logout} />;
  if (hash === "#/quizzes") return <QuizReview me={me} onLogout={logout} />;
  return <Talent me={me} onLogout={logout} />;
}

/** Free demo hosting has no disk: say so, so nobody is surprised when their sign-up is gone tomorrow. */
function DemoBanner() {
  const [demo, setDemo] = useState(false);
  const [full, setFull] = useState(true);
  useEffect(() => {
    api.authConfig().then((c) => setDemo(Boolean(c.demo))).catch(() => undefined);
    const t = window.setTimeout(() => setFull(false), 12_000); // then shrink to a small tag
    return () => window.clearTimeout(t);
  }, []);
  if (!demo) return null;
  return (
    <div className="demo-banner" role="status" title="Sign-ups and progress reset when the server restarts.">
      <b>DEMO</b>{full && " Sign-ups and progress reset when the server restarts."}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {isOnboarding() ? <CertApp /> : <StaffApp />}
    <DemoBanner />
  </StrictMode>,
);
