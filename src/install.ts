// Adding the app to the home screen. Android browsers that support it can install the app from our own
// button; iPhones and iPads can't, so there the user is told where Safari keeps "Add to Home Screen".

import { useSyncExternalStore } from "react";

// How this phone can add the app: our button, the steps for iPhone, the steps for another Android
// browser, or not at all (already added, or a computer).
export type InstallWay = "button" | "iphone" | "android-menu" | null;

// Chrome's install event (not in TypeScript's built-in types).
interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let promptEvent: InstallPromptEvent | null = null;
let justInstalled = false;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

// Called once at start-up: the browser offers installing only once, often before the app has drawn.
export function listenForInstall(): void {
  window.addEventListener("beforeinstallprompt", (e) => {
    // Stops the browser's own small install bar; our banner offers it instead.
    e.preventDefault();
    promptEvent = e as InstallPromptEvent;
    changed();
  });
  window.addEventListener("appinstalled", () => {
    promptEvent = null;
    justInstalled = true;
    changed();
  });
}

// Opened from the home screen, not in a browser tab.
export function isInstalled(): boolean {
  return (
    window.matchMedia?.("(display-mode: standalone)").matches === true ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function installWay(): InstallWay {
  if (justInstalled || isInstalled()) return null;
  if (promptEvent) return "button";
  const ua = navigator.userAgent;
  // iPads say they're Macs; a Mac has no touch screen.
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "iphone";
  if (/Android/.test(ua)) return "android-menu";
  return null;
}

export function useInstallWay(): InstallWay {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    installWay,
  );
}

// Shows the browser's install box. True if the user added the app.
export async function installNow(): Promise<boolean> {
  if (!promptEvent) return false;
  const event = promptEvent;
  promptEvent = null;
  await event.prompt();
  const { outcome } = await event.userChoice;
  if (outcome !== "accepted") changed();
  return outcome === "accepted";
}
