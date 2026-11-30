import { useEffect, useRef, useState } from "react";
import { api, type AuthConfig } from "../api";
import { CtsMark } from "./Chrome";

interface GoogleId {
  accounts: {
    id: {
      initialize: (o: { client_id: string; callback: (r: { credential: string }) => void; hd?: string; ux_mode?: string }) => void;
      renderButton: (el: HTMLElement, o: Record<string, unknown>) => void;
    };
  };
}

function loadGoogleScript(): Promise<GoogleId> {
  const w = window as unknown as { google?: GoogleId };
  if (w.google?.accounts) return Promise.resolve(w.google);
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.onload = () => resolve(w.google!);
    s.onerror = () => reject(new Error("Could not load Google Sign-In."));
    document.head.appendChild(s);
  });
}

export function Login({ onSignedIn }: { onSignedIn: () => void }) {
  const [cfg, setCfg] = useState<AuthConfig | null>(null);
  const [error, setError] = useState("");
  const [devEmail, setDevEmail] = useState("");
  const btn = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api.authConfig().then(setCfg).catch((e: Error) => setError(e.message));
  }, []);

  useEffect(() => {
    if (!cfg?.googleClientId || !btn.current) return;
    let cancelled = false;
    loadGoogleScript()
      .then((google) => {
        if (cancelled || !btn.current) return;
        google.accounts.id.initialize({
          client_id: cfg.googleClientId,
          hd: cfg.domain,
          ux_mode: "popup",
          callback: ({ credential }) => {
            setError("");
            api.googleLogin(credential).then(onSignedIn).catch((e: Error) => setError(e.message));
          },
        });
        google.accounts.id.renderButton(btn.current, { theme: "filled_black", size: "large", shape: "pill", text: "signin_with", width: 280 });
      })
      .catch((e: Error) => setError(e.message));
    return () => { cancelled = true; };
  }, [cfg, onSignedIn]);

  const devSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    api.devLogin(devEmail).then(onSignedIn).catch((err: Error) => setError(err.message));
  };

  return (
    <main className="login">
      <div className="login-top"><CtsMark dark /></div>
      <section className="login-hero">
        <h1 className="stencil">
          <span>NO BULL</span>
          <span className="orange">JUST BUILD<sup>™</sup></span>
        </h1>
        <p className="lead">The CTS onboarding, played as a game.</p>

        <div className="login-card">
          <h2>CTS STAFF</h2>
          <p>Sign in with your <strong>@{cfg?.domain ?? "ctsbim.com"}</strong> Google account. Other accounts are blocked.</p>
          {cfg?.googleClientId && <div ref={btn} className="gbtn" />}
          {cfg && !cfg.googleClientId && !cfg.devLogin && (
            <p className="notice">
              Google Sign-In isn't configured yet. Add <code>GOOGLE_CLIENT_ID</code> to <code>.env</code> (see README).
            </p>
          )}
          {cfg?.devLogin && (
            <form className="dev" onSubmit={devSubmit}>
              <span className="dev-tag">DEV MODE · NOT SECURE</span>
              <input type="email" placeholder={`you@${cfg.domain}`} value={devEmail} onChange={(e) => setDevEmail(e.target.value)} />
              <button className="btn">Sign in</button>
            </form>
          )}
          {error && <p className="error">{error}</p>}
        </div>
        <p className="lead small-lead"><a href="/certification">Not with CTS yet? Register and start the onboarding →</a></p>
      </section>
    </main>
  );
}
