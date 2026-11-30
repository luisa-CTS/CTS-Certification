// Shared CTS page chrome: logo mark and top bar.
import type { ReactNode } from "react";
import type { Me } from "../../shared/types";

export function CtsMark({ dark = false }: { dark?: boolean }) {
  return (
    <a className={`cts-mark${dark ? " dark" : ""}`} href="#/">
      <span className="cts-box">cts</span>
      <span className="cts-type">CONSTRUCTION<br />TECHNOLOGY<br />STUDIO</span>
    </a>
  );
}

export function TopBar({ me, onLogout, children }: { me: Me; onLogout: () => void; children?: ReactNode }) {
  return (
    <header className="topbar">
      <CtsMark />
      <nav className="topnav">
        {children}
        {me.isManager && (
          <>
            <a href="#/talent">People</a>
            <a href="#/quizzes">Quizzes</a>
            <a href="/certification" target="_blank" rel="noopener">Play</a>
          </>
        )}
        <span className="who">
          {me.picture && <img src={me.picture} alt="" referrerPolicy="no-referrer" />}
          {me.email}
        </span>
        <button className="link" onClick={onLogout}>Sign out</button>
      </nav>
    </header>
  );
}
