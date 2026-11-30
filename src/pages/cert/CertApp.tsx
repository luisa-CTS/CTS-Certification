// The onboarding: /certification (landing, register, sign in, the game), /certification/library[/<page>] and the
// public /verify/<id>. Candidates sign in with email + PIN; CTS staff are recognised by their Google session.
import { useCallback, useEffect, useState } from "react";
import { api, certApi } from "../../api";
import type { CandidateMe } from "../../../shared/types";
import { CertPlay } from "./CertPlay";
import { Landing } from "./Landing";
import { Library } from "./Library";
import { Verify } from "./Verify";

export function CertApp() {
  const verify = window.location.pathname.match(/^\/verify\/?([^/]*)/);
  if (verify) return <Verify initialId={decodeURIComponent(verify[1] ?? "")} />;
  return <PlayerArea />;
}

function PlayerArea() {
  const [me, setMe] = useState<CandidateMe | null | undefined>(undefined);
  const load = useCallback(() => {
    certApi.me().then(setMe).catch(() => setMe(null));
  }, []);
  useEffect(load, [load]);

  useEffect(() => {
    document.title = "CTS Onboarding";
  }, []);

  const logout = async () => {
    // Ends both kinds of session: the candidate cookie and, for staff, the Google one.
    await Promise.all([certApi.logout().catch(() => undefined), api.logout().catch(() => undefined)]);
    setMe(null);
  };

  if (me === undefined) return <div className="splash">LOADING…</div>;
  if (me === null) return <Landing onSignedIn={setMe} />;
  const lib = window.location.pathname.match(/^\/certification\/library\/?([^/]*)/);
  if (lib) return <Library me={me} slug={lib[1] ? decodeURIComponent(lib[1]) : null} />;
  return <CertPlay me={me} onChange={setMe} onLogout={logout} />;
}
