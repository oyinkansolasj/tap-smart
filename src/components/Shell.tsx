// The frame every screen sits in (logo, setup step, footer), and the icons the screens use.

import { useContext, type ReactNode } from "react";
import { CatalogueContext } from "../catalogueContext.ts";

// "2026-12-07" -> "7 Dec 2026". A phone that hasn't picked up an update yet shows an older date.
function formatBuiltOn(builtOn: string): string {
  return new Date(`${builtOn}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

const iconPaths = {
  arrow: "M5 12h14M13 6l6 6-6 6",
  back: "M19 12H5m6 6-6-6 6-6",
  check: "m5 12 4 4L19 6",
  chevron: "m9 18 6-6-6-6",
  search: "m21 21-4.35-4.35m2.35-5.65a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z",
  globe:
    "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0 0c2.2-2.46 3.33-5.46 3.38-9C15.33 8.46 14.2 5.46 12 3m0 18c-2.2-2.46-3.33-5.46-3.38-9C8.67 8.46 9.8 5.46 12 3M3.6 9h16.8M3.6 15h16.8",
  card: "M3 7h18v11H3V7Zm0 4h18M7 15h3",
  lock: "M6 11h12v9H6v-9Zm2.5 0V8a3.5 3.5 0 0 1 7 0v3",
  close: "M6 6l12 12M18 6 6 18",
  phone: "M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Zm3 15h2",
  share: "M12 15V3m-4 4 4-4 4 4M7 10H5v11h14V10h-2",
  spark:
    "m12 3 1.2 4.1a5 5 0 0 0 3.4 3.4l4.1 1.2-4.1 1.2a5 5 0 0 0-3.4 3.4L12 20.4l-1.2-4.1a5 5 0 0 0-3.4-3.4l-4.1-1.2 4.1-1.2a5 5 0 0 0 3.4-3.4L12 3Z",
};

export function Icon({ name, size = 20 }: { name: keyof typeof iconPaths; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={iconPaths[name]} />
    </svg>
  );
}

function Logo() {
  return (
    <div className="logo" aria-label="Which card?">
      <span className="logo-mark">
        <Icon name="card" size={19} />
      </span>
      <span>Which card?</span>
    </div>
  );
}

export function Shell({ step, children }: { step?: number; children: ReactNode }) {
  const catalogue = useContext(CatalogueContext);
  return (
    <main className="app-shell">
      <header className="topbar">
        <Logo />
        {step && (
          <div className="step-marker" aria-label={`Setup step ${step} of 2`}>
            <span className={step >= 1 ? "active" : ""} />
            <span className={step >= 2 ? "active" : ""} />
            <b>{step}/2</b>
          </div>
        )}
      </header>
      {children}
      <footer>
        {"Rewards estimates are for guidance only." +
          (catalogue ? ` Card rules from ${formatBuiltOn(catalogue.builtOn)} · version ${catalogue.version}` : "")}
      </footer>
    </main>
  );
}
