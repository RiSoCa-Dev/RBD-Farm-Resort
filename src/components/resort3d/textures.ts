import * as THREE from "three";

/** Small deterministic random generator so the resort looks the same on every visit. */
export function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvas(w: number, h = w) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return { c, g: c.getContext("2d")! };
}

function finish(c: HTMLCanvasElement, opts: { repeat?: boolean; color?: boolean; anisotropy?: number } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (opts.repeat !== false) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (opts.color !== false) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = opts.anisotropy ?? 4;
  return t;
}

/** Fine, seamless speckle over a base tone. All surface maps are near-white so vertex colours tint them. */
function speckle(g: CanvasRenderingContext2D, size: number, rnd: () => number, count: number, alpha: number, r: [number, number]) {
  for (let i = 0; i < count; i++) {
    const v = rnd() > 0.5 ? 255 : 0;
    g.fillStyle = `rgba(${v},${v},${v},${rnd() * alpha})`;
    const rad = r[0] + rnd() * (r[1] - r[0]);
    const x = rnd() * size;
    const y = rnd() * size;
    for (const dx of [0, -size, size]) for (const dy of [0, -size, size]) {
      if (x + dx < -rad || x + dx > size + rad || y + dy < -rad || y + dy > size + rad) continue;
      g.beginPath();
      g.arc(x + dx, y + dy, rad, 0, 7);
      g.fill();
    }
  }
}

function grass(size: number) {
  const { c, g } = canvas(size);
  const rnd = seeded(11);
  g.fillStyle = "#c9cfbb";
  g.fillRect(0, 0, size, size);
  speckle(g, size, rnd, 260, 0.05, [size / 40, size / 10]);
  g.lineCap = "round";
  for (let i = 0; i < size * 14; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const l = size * (0.008 + rnd() * 0.02);
    const a = -Math.PI / 2 + (rnd() - 0.5) * 1.8;
    const v = rnd();
    g.strokeStyle = v > 0.55 ? `rgba(246,250,215,${0.12 + rnd() * 0.3})` : `rgba(58,74,40,${0.1 + rnd() * 0.32})`;
    g.lineWidth = size / 460 + rnd();
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    g.stroke();
  }
  return finish(c);
}

/** Large-format stone paving with staggered joints. */
function paving(size: number) {
  const { c, g } = canvas(size);
  const rnd = seeded(23);
  g.fillStyle = "#9a9486";
  g.fillRect(0, 0, size, size);
  const rows = 4;
  const h = size / rows;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * (size / 4);
    for (let k = -1; k < 2; k++) {
      const x = k * (size / 2) + off;
      const v = 226 + rnd() * 26;
      g.fillStyle = `rgb(${v},${v - 3},${v - 9})`;
      const w = size / 2;
      g.fillRect(x + 1.5, r * h + 1.5, w - 3, h - 3);
      if (x < 0) g.fillRect(x + size + 1.5, r * h + 1.5, w - 3, h - 3);
    }
  }
  speckle(g, size, rnd, size * 5, 0.09, [0.4, 1.9]);
  return finish(c);
}

function wood(size: number) {
  const { c, g } = canvas(size);
  const rnd = seeded(37);
  const planks = 6;
  const h = size / planks;
  for (let p = 0; p < planks; p++) {
    const v = 206 + rnd() * 46;
    g.fillStyle = `rgb(${v},${v - 5},${v - 14})`;
    g.fillRect(0, p * h, size, h);
    for (let i = 0; i < 26; i++) {
      const y = p * h + rnd() * h;
      g.strokeStyle = `rgba(70,42,20,${rnd() * 0.2})`;
      g.lineWidth = 0.5 + rnd() * 1.3;
      g.beginPath();
      g.moveTo(0, y);
      const w = (rnd() - 0.5) * 7;
      g.bezierCurveTo(size * 0.3, y + w, size * 0.7, y - w, size, y);
      g.stroke();
    }
    g.fillStyle = "rgba(38,22,12,.55)";
    g.fillRect(0, p * h, size, 2);
  }
  return finish(c);
}

/** Layered natural roofing, drawn so courses run horizontally. */
function thatch(size: number) {
  const { c, g } = canvas(size);
  const rnd = seeded(41);
  g.fillStyle = "#b9ad98";
  g.fillRect(0, 0, size, size);
  const rows = 8;
  const h = size / rows;
  for (let r = 0; r < rows; r++) {
    for (let i = 0; i < size * 0.9; i++) {
      const x = rnd() * size;
      const v = 150 + rnd() * 105;
      g.strokeStyle = `rgba(${v},${v - 10},${v - 32},.65)`;
      g.lineWidth = 0.8 + rnd() * 1.6;
      g.beginPath();
      g.moveTo(x, r * h);
      g.lineTo(x + (rnd() - 0.5) * 5, (r + 0.94 + rnd() * 0.08) * h);
      g.stroke();
    }
    const grad = g.createLinearGradient(0, r * h, 0, r * h + h * 0.4);
    grad.addColorStop(0, "rgba(30,20,10,.55)");
    grad.addColorStop(1, "rgba(30,20,10,0)");
    g.fillStyle = grad;
    g.fillRect(0, r * h, size, h * 0.4);
  }
  return finish(c);
}

/** Ribbed metal roofing: seams run from ridge to eave. */
function metalroof(size: number) {
  const { c, g } = canvas(size);
  g.fillStyle = "#e4e6ea";
  g.fillRect(0, 0, size, size);
  const ribs = 8;
  const w = size / ribs;
  for (let i = 0; i < ribs; i++) {
    const grad = g.createLinearGradient(i * w, 0, i * w + w, 0);
    grad.addColorStop(0, "rgba(255,255,255,.75)");
    grad.addColorStop(0.1, "rgba(20,24,34,.42)");
    grad.addColorStop(0.2, "rgba(20,24,34,.05)");
    grad.addColorStop(0.92, "rgba(20,24,34,.02)");
    grad.addColorStop(1, "rgba(255,255,255,.7)");
    g.fillStyle = grad;
    g.fillRect(i * w, 0, w, size);
  }
  speckle(g, size, seeded(59), size * 2, 0.035, [0.5, 2.5]);
  return finish(c, { anisotropy: 8 });
}

/** Rows of young crops with soil between them. */
function crop(size: number) {
  const { c, g } = canvas(size);
  const rnd = seeded(61);
  g.fillStyle = "#7c7156";
  g.fillRect(0, 0, size, size);
  const rows = 8;
  const w = size / rows;
  for (let r = 0; r < rows; r++)
    for (let i = 0; i < size * 1.6; i++) {
      const x = (r + 0.5) * w + (rnd() + rnd() - 1) * w * 0.42;
      const y = rnd() * size;
      const v = 120 + rnd() * 120;
      g.strokeStyle = `rgba(${v * 0.92},${v},${v * 0.62},.8)`;
      g.lineWidth = size / 300 + rnd();
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + (rnd() - 0.5) * w * 0.7, y - rnd() * w * 0.35);
      g.stroke();
    }
  return finish(c, { anisotropy: 8 });
}

function plaster(size: number) {
  const { c, g } = canvas(size);
  g.fillStyle = "#f2f0ec";
  g.fillRect(0, 0, size, size);
  speckle(g, size, seeded(53), size * 5, 0.045, [0.5, 3]);
  return finish(c);
}

/** Rough stacked stone for pillars, planters and the pond edge. */
function stone(size: number) {
  const { c, g } = canvas(size);
  const rnd = seeded(67);
  g.fillStyle = "#4b473e";
  g.fillRect(0, 0, size, size);
  const rows = 7;
  const h = size / rows;
  for (let r = 0; r < rows; r++) {
    let x = -rnd() * 30;
    const first = x;
    // Each course ends exactly one texture width after it starts, so it tiles.
    while (x < size + first - 1) {
      const w = Math.min(size / 7 + rnd() * (size / 5), size + first - x);
      const v = 150 + rnd() * 90;
      g.fillStyle = `rgb(${v},${v - 6},${v - 18})`;
      g.beginPath();
      g.roundRect(x + 1.5, r * h + 1.5, Math.max(4, w - 3), h - 3, 5);
      if (x < 0) g.roundRect(x + size + 1.5, r * h + 1.5, Math.max(4, w - 3), h - 3, 5);
      g.fill();
      x += w;
    }
  }
  speckle(g, size, rnd, size * 4, 0.12, [0.5, 2.4]);
  return finish(c);
}

/** A single palm frond with separate leaflets. */
function frond() {
  const W = 128;
  const H = 512;
  const { c, g } = canvas(W, H);
  const rnd = seeded(71);
  g.fillStyle = "rgba(74,104,44,.012)";
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 74; i++) {
    const t = i / 74;
    const y = H - 16 - t * (H - 40);
    const len = W * 0.49 * Math.sin(Math.PI * Math.min(1, 0.16 + t * 0.86)) ** 0.7;
    for (const side of [-1, 1]) {
      const v = 0.72 + rnd() * 0.5;
      g.fillStyle = `rgb(${112 * v},${138 * v},${58 * v})`;
      g.beginPath();
      const tip = y - 26 - rnd() * 14;
      g.moveTo(W / 2, y + 2.6);
      g.quadraticCurveTo(W / 2 + side * len * 0.6, y - 5, W / 2 + side * len, tip);
      g.quadraticCurveTo(W / 2 + side * len * 0.5, y - 13, W / 2, y - 3.2);
      g.fill();
    }
  }
  g.strokeStyle = "#a9a45e";
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(W / 2, H);
  g.lineTo(W / 2, 16);
  g.stroke();
  return finish(c, { repeat: false, anisotropy: 8 });
}

/** A spray of leaves used on trees, hedges and shrubs. */
function leaves(flower?: string) {
  const S = 256;
  const { c, g } = canvas(S);
  const rnd = seeded(flower ? 97 : 83);
  g.fillStyle = "rgba(70,96,46,.012)";
  g.fillRect(0, 0, S, S);
  const leaf = (x: number, y: number, a: number, l: number, fill: string) => {
    g.save();
    g.translate(x, y);
    g.rotate(a);
    g.fillStyle = fill;
    g.beginPath();
    g.moveTo(0, 0);
    g.quadraticCurveTo(l * 0.45, -l * 0.34, l, 0);
    g.quadraticCurveTo(l * 0.45, l * 0.34, 0, 0);
    g.fill();
    g.strokeStyle = "rgba(230,240,190,.25)";
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(l * 0.9, 0);
    g.stroke();
    g.restore();
  };
  for (let i = 0; i < 135; i++) {
    const a = rnd() * Math.PI * 2;
    const d = Math.sqrt(rnd()) * S * 0.36;
    const v = 0.55 + (i / 135) * 0.6 + rnd() * 0.14;
    leaf(S / 2 + Math.cos(a) * d, S / 2 + Math.sin(a) * d, a + (rnd() - 0.5) * 1.5, 24 + rnd() * 22, `rgb(${92 * v},${122 * v},${58 * v})`);
  }
  if (flower) {
    for (let i = 0; i < 60; i++) {
      const a = rnd() * Math.PI * 2;
      const d = Math.sqrt(rnd()) * S * 0.36;
      g.globalAlpha = 0.8 + rnd() * 0.2;
      for (let p = 0; p < 4; p++) leaf(S / 2 + Math.cos(a) * d, S / 2 + Math.sin(a) * d, (p * Math.PI) / 2 + rnd(), 13, flower);
    }
    g.globalAlpha = 1;
  }
  return finish(c, { repeat: false });
}

/** Soft dark blot that grounds objects without expensive ambient occlusion. */
function contact() {
  const { c, g } = canvas(128);
  const r = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  r.addColorStop(0, "rgba(8,16,8,.75)");
  r.addColorStop(0.5, "rgba(8,16,8,.38)");
  r.addColorStop(1, "rgba(8,16,8,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  return finish(c, { repeat: false });
}

function sign() {
  const { c, g } = canvas(1024, 160);
  g.fillStyle = "#123d30";
  g.fillRect(0, 0, 1024, 160);
  g.strokeStyle = "#d9bd82";
  g.lineWidth = 4;
  g.strokeRect(12, 12, 1000, 136);
  g.fillStyle = "#ecd7a6";
  g.textAlign = "center";
  g.textBaseline = "middle";
  const family = getComputedStyle(document.documentElement).getPropertyValue("--font-marcellus") || "Georgia, serif";
  g.font = `64px ${family}`;
  g.fillText("RBD FARM AND RESORT", 512, 84, 930);
  return finish(c, { repeat: false, anisotropy: 8 });
}

export function createTextures(detail: 256 | 512) {
  return {
    grass: grass(detail),
    paving: paving(detail),
    wood: wood(detail),
    thatch: thatch(detail),
    metalroof: metalroof(256),
    crop: crop(detail),
    plaster: plaster(256),
    stone: stone(detail),
    frond: frond(),
    leaves: leaves(),
    blossom: leaves("#c9447e"),
    contact: contact(),
    sign: sign(),
  };
}
export type ResortTextures = ReturnType<typeof createTextures>;
