/** A short tap of feedback on phones that support it. Silent everywhere else. */
export function haptic(kind: "tap" | "success" | "error" = "tap") {
  if (typeof navigator === "undefined" || !("vibrate" in navigator)) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  // Browsers only allow this right after a tap, and ignore it otherwise.
  try {
    navigator.vibrate(kind === "tap" ? 8 : kind === "success" ? [12, 60, 18] : [30, 40, 30]);
  } catch {
    // Not supported.
  }
}
