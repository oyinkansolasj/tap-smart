// "Add to your home screen": a banner at the bottom of "Which card?", so people who opened a shared link
// know they can keep the app on their phone. Not shown once it's added, on a computer, or after ✕.

import { useEffect, useState } from "react";
import { installNow, useInstallWay } from "../install.ts";
import { Icon } from "./Shell.tsx";

const DISMISSED = "install-banner-dismissed";

export function InstallBanner() {
  const way = useInstallWay();
  const [dismissed, setDismissed] = useState(() => localStorage.getItem(DISMISSED) === "1");
  // Hidden while the user types, so it never sits over the keyboard or the field.
  const [typing, setTyping] = useState(false);

  useEffect(() => {
    const isField = (t: EventTarget | null) => t instanceof HTMLElement && t.matches("input, select, textarea");
    const onIn = (e: FocusEvent) => isField(e.target) && setTyping(true);
    const onOut = (e: FocusEvent) => isField(e.target) && setTyping(false);
    document.addEventListener("focusin", onIn);
    document.addEventListener("focusout", onOut);
    return () => {
      document.removeEventListener("focusin", onIn);
      document.removeEventListener("focusout", onOut);
    };
  }, []);

  if (!way || dismissed) return null;

  const dismiss = () => {
    localStorage.setItem(DISMISSED, "1");
    setDismissed(true);
  };

  return (
    <>
      {/* Room at the bottom of the page, so the banner never covers the last links. */}
      <div className="install-spacer" aria-hidden="true" />
      <aside className={typing ? "install-banner hidden" : "install-banner"} aria-label="Add to your home screen">
        <span className="install-icon">
          <Icon name="phone" size={22} />
        </span>
        <div className="install-text">
          <strong>Add to your home screen</strong>
          {way === "button" && <span>Open it like an app, right when you're at the till.</span>}
          {way === "iphone" && (
            <>
              <span>
                Tap <span className="install-share" aria-label="Share"><Icon name="share" size={15} /></span> then{" "}
                <b>Add to Home Screen</b>.
              </span>
              <small>Can't see it? Tap <b>⋯</b> first.</small>
            </>
          )}
          {way === "android-menu" && (
            <span>
              Open your browser's menu <b>⋮</b>, then <b>Add to Home screen</b> or <b>Install app</b>.
            </span>
          )}
        </div>
        {way === "button" && (
          <button type="button" className="install-add" onClick={() => void installNow().then((ok) => ok && dismiss())}>
            Add
          </button>
        )}
        <button type="button" className="install-close" aria-label="Not now" onClick={dismiss}>
          <Icon name="close" size={16} />
        </button>
      </aside>
    </>
  );
}
