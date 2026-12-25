export type QualityTier = "low" | "medium" | "high";

/**
 * Chooses a rendering tier from what the browser tells us about the device.
 * Returns null when WebGL is missing so the illustrated map is shown instead.
 */
export function detectTier(): QualityTier | null {
  let renderer = "";
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2");
    if (!gl) return null;
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    renderer = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  } catch {
    return null;
  }
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  const memory = nav.deviceMemory ?? 6;
  const cores = nav.hardwareConcurrency ?? 6;
  if (/swiftshader|llvmpipe|software|basic render/i.test(renderer)) return "low";
  if (nav.connection?.saveData || memory <= 3 || cores <= 3) return "low";
  if (/Mali-(4|T|G3|G5[12])|Adreno \(TM\) (3|4|50|51)|PowerVR (SGX|Rogue GE8)/i.test(renderer)) return "low";
  const touch = matchMedia("(pointer: coarse)").matches;
  return touch || cores <= 4 ? "medium" : "high";
}
