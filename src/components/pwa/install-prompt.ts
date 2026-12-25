"use client";
import { useSyncExternalStore } from "react";

interface InstallEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/** Android and desktop browsers hand us one install event, so it is kept until the guest asks for it. */
let saved: InstallEvent | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    saved = e as InstallEvent;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    saved = null;
    notify();
  });
}

type Mode = "none" | "prompt" | "ios";
function mode(): Mode {
  if (matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone) return "none";
  if (saved) return "prompt";
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  return ios ? "ios" : "none";
}
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => void listeners.delete(cb);
};
/** How this device can install the app, if at all. */
export const useInstall = () => useSyncExternalStore(subscribe, mode, () => "none" as Mode);

export async function promptInstall() {
  const event = saved;
  if (!event) return;
  await event.prompt();
  await event.userChoice;
  saved = null; // Browsers allow each prompt to be used once.
  notify();
}
