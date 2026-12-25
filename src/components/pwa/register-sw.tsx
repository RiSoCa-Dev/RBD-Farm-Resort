"use client";
import { useEffect } from "react";
import { toast } from "sonner";
import "./install-prompt"; // Listens for the install event from the first page on.

/** Registers the service worker and offers new versions without interrupting a booking. */
export function RegisterServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    let reloading = false;
    const offer = (worker: ServiceWorker) =>
      toast("A new version is ready", {
        id: "app-update",
        duration: Infinity,
        action: {
          label: "Update",
          onClick: () => {
            reloading = true;
            worker.postMessage("skip-waiting");
          },
        },
      });
    const onChange = () => {
      if (reloading) location.reload();
    };
    navigator.serviceWorker.addEventListener("controllerchange", onChange);
    navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .then((reg) => {
        if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
        reg.addEventListener("updatefound", () => {
          const next = reg.installing;
          next?.addEventListener("statechange", () => {
            if (next.state === "installed" && navigator.serviceWorker.controller) offer(next);
          });
        });
      })
      .catch(() => undefined); // The site works the same without it.
    return () => navigator.serviceWorker.removeEventListener("controllerchange", onChange);
  }, []);
  return null;
}
