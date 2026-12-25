import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { FACILITIES, GATE, PATHS, POND, PRIVATE_POOL, PUBLIC_POOL, pondRadius, type PoolShape } from "@/lib/resort-layout";
import { Kit, softNormals } from "./kit";
import { seeded } from "./textures";

const C = {
  stone: "#d8cbb2",
  deck: "#e6dcc8",
  path: "#cdbf9f",
  timber: "#8a5f3c",
  timberDark: "#573b28",
  plaster: "#f3ede0",
  roof: "#a58d68",
  gold: "#d9bd82",
  green: "#123d30",
  ivory: "#f6f4ec",
  cushion: "#e9e1cf",
  hedge: "#9cb878",
  shrub: "#a9c487",
};

const center = (slug: string) => FACILITIES.find((f) => f.slug === slug)!;

function roundedRect(cx: number, cz: number, hx: number, hz: number, r: number) {
  const s = new THREE.Shape();
  // Shape space is (x, -z).
  const y = -cz;
  s.moveTo(cx - hx + r, y - hz);
  s.lineTo(cx + hx - r, y - hz);
  s.absarc(cx + hx - r, y - hz + r, r, -Math.PI / 2, 0, false);
  s.lineTo(cx + hx, y + hz - r);
  s.absarc(cx + hx - r, y + hz - r, r, 0, Math.PI / 2, false);
  s.lineTo(cx - hx + r, y + hz);
  s.absarc(cx - hx + r, y + hz - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(cx - hx, y - hz + r);
  s.absarc(cx - hx + r, y - hz + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}

/** Outline of a pool grown by `grow` metres, traced from its distance field so any lobe blends in. */
export function poolOutline(p: PoolShape, grow = 0): THREE.Vector2[] {
  const dist = (x: number, z: number) => {
    const qx = Math.abs(x - p.center[0]) - p.half[0] + p.radius;
    const qz = Math.abs(z - p.center[1]) - p.half[1] + p.radius;
    let d = Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - p.radius;
    if (p.lobe) d = Math.min(d, Math.hypot(x - p.lobe.center[0], z - p.lobe.center[1]) - p.lobe.radius);
    return d - grow;
  };
  const pts: THREE.Vector2[] = [];
  const n = 160;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    let lo = 0;
    let hi = 40;
    // March outward to the last crossing.
    for (let r = 40; r > 0; r -= 0.4) {
      if (dist(p.center[0] + Math.cos(a) * r, p.center[1] + Math.sin(a) * r) < 0) {
        lo = r;
        hi = r + 0.4;
        break;
      }
    }
    for (let k = 0; k < 14; k++) {
      const mid = (lo + hi) / 2;
      if (dist(p.center[0] + Math.cos(a) * mid, p.center[1] + Math.sin(a) * mid) < 0) lo = mid;
      else hi = mid;
    }
    pts.push(new THREE.Vector2(p.center[0] + Math.cos(a) * lo, -(p.center[1] + Math.sin(a) * lo)));
  }
  return pts;
}

export function pondOutline(grow = 0): THREE.Vector2[] {
  return Array.from({ length: 96 }, (_, i) => {
    const a = (i / 96) * Math.PI * 2;
    const r = pondRadius(a) + grow;
    return new THREE.Vector2(POND.center[0] + Math.cos(a) * r, -(POND.center[1] + Math.sin(a) * r));
  });
}

export function flatShape(points: THREE.Vector2[], y: number) {
  const g = new THREE.ShapeGeometry(new THREE.Shape(points), 1);
  g.rotateX(-Math.PI / 2);
  g.translate(0, y, 0);
  return g;
}

function ring(outer: THREE.Vector2[], inner: THREE.Vector2[]) {
  const s = new THREE.Shape(outer);
  s.holes.push(new THREE.Path(inner));
  return s;
}

function lounger(kit: Kit, x: number, z: number, rot: number) {
  kit.group([x, 0.16, z], rot, () => {
    for (const [lx, lz] of [[-0.27, -0.8], [0.27, -0.8], [-0.27, 0.75], [0.27, 0.75]]) kit.box("wood", [0.06, 0.28, 0.06], [lx, 0.14, lz], C.timber);
    kit.box("wood", [0.68, 0.06, 1.95], [0, 0.3, 0], C.timber);
    kit.box("fabric", [0.62, 0.11, 1.28], [0, 0.38, 0.3], C.ivory);
    kit.box("fabric", [0.62, 0.11, 0.74], [0, 0.59, -0.63], C.ivory, { rot: [0.66, 0, 0] });
    kit.box("fabric", [0.46, 0.1, 0.2], [0, 0.83, -0.8], C.gold, { rot: [0.66, 0, 0] });
  });
}

function umbrella(kit: Kit, x: number, z: number, color = C.ivory, size = 1.55) {
  kit.cylinder("wood", 0.035, 0.045, 2.7, [x, 1.5, z], C.timberDark, { sides: 8 });
  const g = new THREE.ConeGeometry(size, 0.62, 8, 1, true);
  kit.add("fabric", g, { at: [x, 2.78, z], rot: [0, Math.PI / 8, 0], color });
  const rim = new THREE.CylinderGeometry(size, size * 0.985, 0.15, 8, 1, true);
  kit.add("fabric", rim, { at: [x, 2.4, z], rot: [0, Math.PI / 8, 0], color });
  kit.cylinder("metal", 0.02, 0.05, 0.18, [x, 3.15, z], C.gold, { sides: 6 });
  kit.cylinder("stone", 0.32, 0.36, 0.14, [x, 0.22, z], "#b8ae98", { sides: 14 });
}

function sideTable(kit: Kit, x: number, z: number) {
  kit.cylinder("wood", 0.26, 0.26, 0.05, [x, 0.55, z], C.timber, { sides: 14 });
  kit.cylinder("wood", 0.04, 0.12, 0.4, [x, 0.35, z], C.timberDark, { sides: 8 });
  kit.cylinder("glass", 0.045, 0.035, 0.15, [x + 0.07, 0.65, z], "#d8f3ee", { sides: 8 });
}

function planter(kit: Kit, x: number, z: number, rnd: () => number) {
  kit.cylinder("stone", 0.46, 0.34, 0.62, [x, 0.42, z], "#cfc4ad", { sides: 16 });
  kit.hedge([1, 0.8, 1], [x, 1.08, z], C.shrub, rnd, 9);
}

function lamp(kit: Kit, x: number, z: number) {
  kit.box("metal", [0.16, 0.7, 0.16], [x, 0.38, z], "#3a3d36");
  kit.box("glow", [0.17, 0.13, 0.17], [x, 0.62, z], "#ffd999");
}

function poolside(kit: Kit, rnd: () => number) {
  const pub = center("public-pool");
  // Deck with the pool cut out, raised coping and timber sun terrace.
  const deck = roundedRect(pub.center[0], pub.center[1], pub.size[0] / 2 - 0.6, pub.size[1] / 2 - 0.6, 2.2);
  deck.holes.push(new THREE.Path(poolOutline(PUBLIC_POOL, 0.02)));
  kit.slab("paving", deck, -0.5, 0.16, C.deck);
  kit.slab("plaster", ring(poolOutline(PUBLIC_POOL, 0.42), poolOutline(PUBLIC_POOL)), -0.4, 0.25, "#f7f1e4");
  const [cx, cz] = PUBLIC_POOL.center;
  for (let i = 0; i < 5; i++) {
    const x = cx - 6.4 + i * 3.1;
    lounger(kit, x - 0.55, cz - 5.9, 0);
    lounger(kit, x + 0.6, cz - 5.9, 0);
    if (i % 2 === 0) umbrella(kit, x + 1.55, cz - 6.2, i === 2 ? C.gold : C.ivory);
    else sideTable(kit, x + 1.55, cz - 6);
  }
  for (let i = 0; i < 3; i++) {
    lounger(kit, cx - 6 + i * 3.4, cz + 6, Math.PI);
    if (i < 2) umbrella(kit, cx - 4.3 + i * 3.4, cz + 6.3, i ? C.gold : C.ivory, 1.4);
  }
  // Handrails into the water.
  for (const z of [cz - 1.4, cz + 1.4])
    for (const dz of [-0.28, 0.28]) {
      const t = new THREE.TorusGeometry(0.42, 0.032, 8, 18, Math.PI);
      kit.add("metal", t, { at: [cx - PUBLIC_POOL.half[0], 0.38, z + dz], color: "#dfe4e2" });
    }
  for (const [x, z] of [[-21.6, -2.6], [-21.6, 10.4], [-1, -2.4]]) planter(kit, x, z, rnd);
  kit.hedge([0.9, 1, 12], [-22.7, 0.45, 4], C.hedge, rnd, 8);
  kit.hedge([17, 0.95, 0.9], [-13, 0.42, 12.1], C.hedge, rnd, 8);
  kit.hedge([8, 0.8, 0.7], [-17, 0.4, -4.4], "#c3cf95", rnd, 6, "blossom");
}

function privatePool(kit: Kit, rnd: () => number) {
  const f = center("private-pool");
  const [cx, cz] = f.center;
  const [w, d] = f.size;
  const deck = roundedRect(cx, cz, w / 2 - 0.5, d / 2 - 0.5, 0.5);
  deck.holes.push(new THREE.Path(poolOutline(PRIVATE_POOL, 0.02)));
  kit.slab("wood", deck, -0.5, 0.17, "#b98d62");
  kit.slab("stone", ring(poolOutline(PRIVATE_POOL, 0.38), poolOutline(PRIVATE_POOL)), -0.4, 0.25, "#d5cdbd");
  // Slatted privacy screens with planting behind them; the front stays open to the view.
  const x0 = cx - w / 2 + 0.3;
  const x1 = cx + w / 2 - 0.3;
  const z0 = cz - d / 2 + 0.3;
  const z1 = cz + d / 2 - 0.3;
  const screen = (ax: number, az: number, bx: number, bz: number, h = 2.1) => {
    const len = Math.hypot(bx - ax, bz - az);
    const rot = Math.atan2(-(bz - az), bx - ax);
    kit.group([(ax + bx) / 2, 0.1, (az + bz) / 2], rot, () => {
      for (let i = 0; i < 9; i++) kit.box("wood", [len, 0.13, 0.04], [0, 0.22 + (i * (h - 0.2)) / 9, 0], "#9c6f48");
      const posts = Math.max(2, Math.round(len / 2.2));
      for (let i = 0; i <= posts; i++) kit.box("wood", [0.12, h + 0.12, 0.12], [-len / 2 + (i * len) / posts, h / 2, 0], C.timberDark);
    });
  };
  screen(x0, z0, x1, z0);
  screen(x1, z0, x1, z1);
  screen(x0, z0, x0, cz - 1.2);
  screen(x0, cz + 1.4, x0, z1, 1.1);
  kit.hedge([w - 0.6, 1.5, 0.9], [cx, 0.9, z0 - 0.7], C.hedge, rnd, 7);
  kit.hedge([0.9, 1.5, d - 0.8], [x1 + 0.75, 0.9, cz], C.hedge, rnd, 7);
  kit.hedge([w - 3, 0.6, 0.7], [cx + 0.8, 0.3, z1 + 0.4], C.shrub, rnd, 8);
  // Shaded cabana at the back.
  kit.group([cx + 2.2, 0.17, cz - 3.9], 0, () => {
    for (const [x, z] of [[-2, -1], [2, -1], [-2, 1], [2, 1]]) kit.box("wood", [0.15, 2.5, 0.15], [x, 1.25, z], C.timberDark);
    kit.roof("thatch", 5.2, 3.1, 1.15, 2.2, [0, 2.45, 0], C.roof);
    kit.box("wood", [4.4, 0.13, 2.4], [0, 2.42, 0], C.timber);
    kit.box("wood", [3, 0.34, 1.1], [0, 0.18, -0.35], C.timber);
    kit.box("fabric", [2.9, 0.2, 1], [0, 0.44, -0.35], C.cushion);
    for (const x of [-1.05, -0.35, 0.35, 1.05]) kit.box("fabric", [0.52, 0.46, 0.17], [x, 0.74, -0.74], x > 0.2 && x < 1 ? C.gold : C.ivory, { rot: [-0.2, 0, 0] });
    for (const x of [-1.96, 1.96]) kit.box("fabric", [0.13, 2.2, 0.5], [x, 1.2, 0.9], "#fbf7ec");
    kit.box("wood", [1.1, 0.3, 0.6], [0, 0.16, 0.72], C.timberDark);
  });
  lounger(kit, cx - 5.1, cz + 0.4, -Math.PI / 2);
  lounger(kit, cx - 5.1, cz + 1.9, -Math.PI / 2);
  umbrella(kit, cx - 5.3, cz - 0.6, C.ivory, 1.35);
  for (const x of [x0 + 0.8, x1 - 0.8]) planter(kit, x, z0 + 0.9, rnd);
  lamp(kit, x0 - 0.5, cz + 1.6);
  lamp(kit, x0 - 0.5, cz - 1);
}

function eventPavilion(kit: Kit, rnd: () => number, detail: number) {
  const f = center("events");
  const [cx, cz] = f.center;
  kit.group([cx, 0, cz], 0, () => {
    kit.slab("paving", roundedRect(0, 0, 7.6, 6, 0.4), 0, 0.22, "#ddd0b8");
    kit.slab("wood", roundedRect(0, -0.4, 6.5, 4.6, 0.1), 0.2, 0.34, "#a97e56");
    const xs = [-6, -2, 2, 6];
    for (const x of xs)
      for (const z of [-4.6, 3.8]) {
        kit.box("wood", [0.28, 3.7, 0.28], [x, 2.1, z], C.timberDark);
        kit.box("stone", [0.56, 0.7, 0.56], [x, 0.55, z], C.stone);
        for (const s of [-1, 1]) if (Math.abs(x + s) < 7) kit.box("wood", [0.13, 1.15, 0.13], [x + s * 0.42, 3.55, z], C.timber, { rot: [0, 0, s * -0.78] });
      }
    for (const z of [-4.6, 3.8]) kit.box("wood", [12.7, 0.3, 0.24], [0, 3.98, z], C.timber);
    for (const x of xs) kit.box("wood", [0.24, 0.28, 8.8], [x, 4.02, -0.4], C.timber);
    kit.roof("thatch", 15.4, 11.4, 3.1, 6.2, [0, 4.12, -0.4], C.roof);
    kit.box("wood", [15.2, 0.14, 11.2], [0, 4.1, -0.4], C.timberDark);
    kit.box("wood", [6.4, 0.22, 0.42], [0, 7.24, -0.4], C.timberDark);
    // Backdrop with drapes: the setup area for a stage, cake table or band.
    kit.box("wood", [6.2, 0.26, 1.9], [0, 0.46, -3.6], C.timber);
    for (let i = 0; i < 13; i++) kit.cylinder("fabric", 0.22, 0.26, 2.5, [-2.7 + i * 0.45, 1.85, -4.35], i % 4 === 0 ? C.gold : "#fbf6ea", { sides: 8 });
    kit.box("fabric", [2.4, 0.72, 0.7], [0, 0.94, -3.2], C.ivory);
    // Round guest tables.
    for (const [x, z] of [[-4.2, -1], [0, -0.6], [4.2, -1], [-4.2, 2], [0, 2.2], [4.2, 2]]) {
      kit.cylinder("fabric", 0.8, 0.88, 0.72, [x, 0.7, z], "#fbf7ec", { sides: 20 });
      kit.cylinder("leaves", 0.01, 0.12, 0.24, [x, 1.17, z], "#dfe9c0", { sides: 6 });
      kit.cylinder("glow", 0.045, 0.045, 0.16, [x + 0.2, 1.14, z + 0.1], "#ffe2ac", { sides: 6 });
      const seats = detail > 1 ? 6 : 4;
      for (let i = 0; i < seats; i++) {
        const a = (i / seats) * Math.PI * 2 + 0.3;
        kit.group([x + Math.cos(a) * 1.18, 0.34, z + Math.sin(a) * 1.18], -a - Math.PI / 2, () => {
          kit.box("wood", [0.4, 0.05, 0.4], [0, 0.42, 0], C.timber);
          kit.box("wood", [0.4, 0.5, 0.05], [0, 0.72, -0.18], C.timber);
          for (const [lx, lz] of [[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]]) kit.box("wood", [0.04, 0.42, 0.04], [lx, 0.21, lz], C.timberDark);
        });
      }
    }
    // Festoon lights along the eaves and under the roof.
    const bulbs = detail > 1 ? 15 : 9;
    for (const z of [3.9, 0.2, -3.2])
      for (let i = 0; i < bulbs; i++) {
        const t = i / (bulbs - 1);
        const sag = Math.sin(((t * 3) % 1) * Math.PI) * 0.34;
        kit.add("glow", new THREE.SphereGeometry(0.075, 6, 5), { at: [-6 + t * 12, 3.76 - sag, z], color: "#ffdc9c" });
      }
    for (let i = 0; i < 2; i++) kit.box("paving", [3.2, 0.1, 0.5], [0, 0.05 + i * 0.07, 6.6 - i * 0.4], "#ddd0b8");
  });
  kit.hedge([4.6, 0.8, 0.9], [cx - 4.9, 0.4, cz + 6.7], C.shrub, rnd, 8);
  kit.hedge([4.6, 0.8, 0.9], [cx + 4.9, 0.4, cz + 6.7], C.shrub, rnd, 8);
  for (const x of [cx - 2.2, cx + 2.2]) lamp(kit, x, cz + 7);
}

function room(kit: Kit, rnd: () => number) {
  const f = center("room");
  kit.group([f.center[0], 0, f.center[1]], 0.24, () => {
    kit.slab("stone", roundedRect(0, 0.4, 4.9, 4.1, 0.1), 0, 0.42, "#d0c5b0");
    kit.box("wood", [9.2, 0.08, 2.9], [0, 0.44, 2.9], "#a97e56");
    // Walls: warm plaster with a timber feature wall and a wide glazed front.
    kit.box("plaster", [8.4, 3, 0.24], [0, 1.95, -3.2], C.plaster);
    kit.box("plaster", [0.24, 3, 4.7], [-4.08, 1.95, -0.9], C.plaster);
    kit.box("plaster", [0.24, 3, 4.7], [4.08, 1.95, -0.9], C.plaster);
    kit.box("wood", [2.7, 3, 0.24], [-2.85, 1.95, 1.4], "#a47549");
    kit.box("plaster", [0.7, 3, 0.24], [3.85, 1.95, 1.4], C.plaster);
    kit.box("plaster", [5, 0.5, 0.24], [1, 3.2, 1.4], C.plaster);
    kit.box("glow", [4.9, 2.45, 0.05], [1, 1.7, 1.12], "#e8b872");
    kit.box("glass", [4.9, 2.45, 0.06], [1, 1.7, 1.38], "#cfe6df");
    for (const x of [-1.4, 0.2, 1.8, 3.45]) kit.box("wood", [0.09, 2.5, 0.12], [x, 1.7, 1.44], C.timberDark);
    kit.box("wood", [5, 0.1, 0.13], [1, 2.94, 1.44], C.timberDark);
    // Curtains and bed glimpsed through the glass.
    for (const x of [-1.05, 3.1]) kit.box("fabric", [0.5, 2.35, 0.05], [x, 1.7, 1.26], "#fbf5e8");
    kit.box("fabric", [2.1, 0.36, 0.06], [1.3, 0.92, 1.2], C.ivory);
    kit.box("wood", [2.3, 0.75, 0.04], [1.3, 1.32, 1.16], "#7c4f31");
    kit.box("glass", [0.05, 1.1, 1.6], [4.2, 2.1, -1], "#cfe6df");
    kit.box("wood", [0.06, 1.24, 1.74], [4.19, 2.1, -1], C.timberDark);
    kit.roof("thatch", 11, 9.6, 2.5, 3.6, [0, 3.5, 0.3], "#97815f");
    kit.box("wood", [10.8, 0.14, 9.4], [0, 3.48, 0.3], C.timberDark);
    kit.box("wood", [3.8, 0.2, 0.36], [0, 6.02, 0.3], C.timberDark);
    for (const x of [-4.2, -1.4, 1.4, 4.2]) kit.box("wood", [0.17, 3.05, 0.17], [x, 1.95, 4], C.timberDark);
    for (const s of [-1, 1]) {
      kit.box("wood", [2.8, 0.07, 0.07], [s * 2.8, 1.32, 4], C.timber);
      for (let i = 0; i < 9; i++) kit.box("wood", [0.04, 0.85, 0.04], [s * 2.8 - 1.2 + i * 0.3, 0.9, 4], C.timber);
    }
    kit.box("stone", [2.6, 0.2, 0.5], [0, 0.1, 4.95], "#c9beaa");
    // Porch chairs.
    for (const x of [2.2, 3.4]) {
      kit.box("fabric", [0.72, 0.18, 0.7], [x, 0.84, 2.8], C.cushion);
      kit.box("wood", [0.8, 0.3, 0.76], [x, 0.62, 2.8], C.timber);
      kit.box("fabric", [0.72, 0.6, 0.16], [x, 1.16, 2.46], C.cushion, { rot: [-0.18, 0, 0] });
    }
    kit.add("glow", new THREE.SphereGeometry(0.13, 8, 6), { at: [0, 3.05, 3.2], color: "#ffdca0" });
  });
  const [cx, cz] = f.center;
  kit.hedge([3, 0.8, 0.9], [cx - 3, 0.4, cz + 5.7], C.shrub, rnd, 9);
  kit.hedge([2.4, 0.7, 0.8], [cx + 4.4, 0.4, cz + 4.6], "#c3cf95", rnd, 9, "blossom");
  kit.hedge([0.9, 1.2, 7], [cx - 6, 0.6, cz], C.hedge, rnd, 7);
  lamp(kit, cx + 2.6, cz + 5.5);
}

function pond(kit: Kit, rnd: () => number) {
  const [cx, cz] = POND.center;
  kit.slab("grass", ring(pondOutline(1.1), pondOutline(0.05)), -0.3, 0.09, "#8f9a62");
  // Natural boulders around the edge.
  for (let i = 0; i < 46; i++) {
    const a = (i / 46) * Math.PI * 2 + rnd() * 0.08;
    if (a > 1.05 && a < 1.9) continue; // opening for the viewing deck
    const r = pondRadius(a) + 0.2 + rnd() * 0.35;
    const s = 0.22 + rnd() * 0.38;
    const g = new THREE.SphereGeometry(s, 9, 6);
    const p = g.getAttribute("position");
    for (let k = 0; k < p.count; k++) {
      const n = 0.86 + 0.24 * Math.sin(p.getX(k) * 9 + i) * Math.cos(p.getZ(k) * 7 + i * 2);
      p.setXYZ(k, p.getX(k) * n, p.getY(k) * n * 0.7, p.getZ(k) * n);
    }
    g.computeVertexNormals();
    const v = 0.72 + rnd() * 0.3;
    kit.add("plaster", g, { at: [cx + Math.cos(a) * r, 0.1, cz + Math.sin(a) * r], rot: [0, rnd() * 6, 0], color: `#${new THREE.Color(0.52 * v, 0.49 * v, 0.42 * v).getHexString()}`, tile: 1.4 });
  }
  // Timber viewing deck reaching over the water.
  kit.group([cx + 0.4, 0, cz + 4.9], 0, () => {
    kit.box("wood", [3.6, 0.14, 4.4], [0, 0.42, 0], "#b0865c");
    for (const x of [-1.72, 1.72]) {
      kit.box("wood", [0.08, 0.08, 4.4], [x, 1.32, 0], C.timber);
      for (let i = 0; i < 6; i++) kit.box("wood", [0.08, 0.95, 0.08], [x, 0.85, -2.1 + i * 0.84], C.timberDark);
    }
    kit.box("wood", [3.5, 0.08, 0.08], [0, 1.32, -2.12], C.timber);
    kit.box("wood", [3.4, 0.05, 0.05], [0, 0.95, -2.12], C.timber);
    kit.box("wood", [1.7, 0.09, 0.45], [0, 0.88, 0.9], C.timber);
    for (const x of [-0.7, 0.7]) kit.box("wood", [0.1, 0.4, 0.4], [x, 0.66, 0.9], C.timberDark);
  });
  // Lily pads.
  for (let i = 0; i < 24; i++) {
    const a = 2.6 + rnd() * 2.6;
    const r = 1.6 + rnd() * 2.7;
    kit.add("fabric", new THREE.CircleGeometry(0.2 + rnd() * 0.24, 14, rnd() * 6, 5.7), {
      at: [cx + Math.cos(a) * r, 0.035 + rnd() * 0.01, cz + Math.sin(a) * r],
      rot: [-Math.PI / 2, 0, rnd() * 6],
      color: rnd() > 0.5 ? "#5f8a44" : "#74994f",
    });
  }
  for (let i = 0; i < 5; i++) {
    const a = 2.8 + rnd() * 2.2;
    const r = 2 + rnd() * 2;
    kit.add("fabric", new THREE.SphereGeometry(0.12, 7, 4, 0, 7, 0, 1.6), { at: [cx + Math.cos(a) * r, 0.05, cz + Math.sin(a) * r], color: "#f4c6d6" });
  }
  // Reeds.
  for (const a of [3.5, 4.1, 5.4, 0.3]) kit.hedge([1.3, 1.1, 1.1], [cx + Math.cos(a) * 6, 0.5, cz + Math.sin(a) * 6], "#b7c987", rnd, 9);
}

function car(kit: Kit, x: number, z: number, rot: number, color: string, tall = false) {
  kit.group([x, 0.08, z], rot, () => {
    // Side profile extruded across the width.
    const h = tall ? 1.62 : 1.36;
    const body = new THREE.Shape();
    body.moveTo(-2.05, 0.26);
    body.lineTo(2.02, 0.26);
    body.quadraticCurveTo(2.14, 0.5, 2.02, 0.72);
    body.quadraticCurveTo(1.7, 0.86, 1.02, 0.9);
    body.lineTo(-1.98, 0.92);
    body.quadraticCurveTo(-2.16, 0.6, -2.05, 0.26);
    const g = new THREE.ExtrudeGeometry(body, { depth: 1.62, bevelEnabled: true, bevelSize: 0.07, bevelThickness: 0.07, bevelSegments: 2, curveSegments: 6 });
    g.translate(0, 0, -0.81);
    kit.add("paint", g, { color });
    const cab = new THREE.Shape();
    cab.moveTo(-1.8, 0.9);
    cab.lineTo(1.05, 0.9);
    cab.quadraticCurveTo(0.6, h - 0.06, 0.12, h);
    cab.lineTo(tall ? -1.6 : -1.05, h);
    cab.quadraticCurveTo(tall ? -1.8 : -1.5, h - 0.04, -1.8, 0.9);
    const w = new THREE.ExtrudeGeometry(cab, { depth: 1.42, bevelEnabled: false, curveSegments: 6 });
    w.translate(0, 0, -0.71);
    kit.add("glass", w, { color: "#26343a" });
    kit.box("paint", [tall ? 1.72 : 1.2, 0.05, 1.36], [tall ? -0.72 : -0.46, h + 0.01, 0], color);
    for (const wx of [-1.28, 1.3])
      for (const wz of [-0.8, 0.8]) {
        kit.cylinder("fabric", 0.34, 0.34, 0.22, [wx, 0.33, wz], "#1b1c1b", { rot: [Math.PI / 2, 0, 0], sides: 16 });
        kit.cylinder("metal", 0.19, 0.19, 0.235, [wx, 0.33, wz], "#b8bcbb", { rot: [Math.PI / 2, 0, 0], sides: 10 });
      }
    for (const wz of [-0.6, 0.6]) {
      kit.box("glow", [0.05, 0.13, 0.32], [2.09, 0.66, wz], "#f7efd8");
      kit.box("fabric", [0.05, 0.14, 0.3], [-2.12, 0.72, wz], "#9c2f24");
    }
  });
}

function parking(kit: Kit, rnd: () => number) {
  const f = center("parking");
  const [cx, cz] = f.center;
  const [w, d] = f.size;
  kit.slab("paving", roundedRect(cx, cz, w / 2, d / 2 - 0.3, 0.8), 0, 0.075, "#b7b0a0");
  const bays = 7;
  const bay = (w - 3) / bays;
  for (let i = 0; i <= bays; i++) kit.box("plaster", [0.1, 0.02, 4.8], [cx - w / 2 + 1 + i * bay, 0.085, cz - 1.6], "#fdfaf2");
  const cars: [number, string, boolean][] = [[0, "#e9e6df", true], [1, "#1f4d3e", false], [3, "#a9adac", false], [5, "#7d2b25", true]];
  for (const [i, color, tall] of cars) car(kit, cx - w / 2 + 1 + (i + 0.5) * bay, cz - 1.5, Math.PI / 2 + (rnd() - 0.5) * 0.04, color, tall);
  for (let i = 0; i < bays; i++) kit.box("stone", [1.5, 0.14, 0.18], [cx - w / 2 + 1 + (i + 0.5) * bay, 0.13, cz - 4.05], "#cfc6b4");
  kit.hedge([w - 1, 0.8, 0.8], [cx, 0.4, cz - d / 2 - 0.3], C.hedge, rnd, 8);
  kit.hedge([0.8, 0.8, d - 1], [cx - w / 2 - 0.5, 0.4, cz], C.hedge, rnd, 8);
  // Drive from the road.
  kit.ribbon("paving", [[cx + 2, 34], [cx + 2, 29], [cx + 2, cz + 4]], 5, 0.05, "#b7b0a0");
}

function gate(kit: Kit, rnd: () => number) {
  const [gx, gz] = GATE.center;
  const h = GATE.width / 2;
  for (const s of [-1, 1]) {
    kit.box("stone", [1.25, 4.1, 1.25], [gx + s * h, 2.05, gz], "#cbbfa8");
    kit.box("plaster", [1.55, 0.2, 1.55], [gx + s * h, 4.2, gz], C.ivory);
    kit.box("glow", [0.34, 0.5, 0.34], [gx + s * h, 4.6, gz], "#ffd894");
    kit.box("metal", [0.5, 0.07, 0.5], [gx + s * h, 4.88, gz], "#3a3d36");
    // Low walls either side with planting.
    const len = s > 0 ? 13 : 3.2;
    kit.box("stone", [len, 1.15, 0.45], [gx + s * (h + 0.6 + len / 2), 0.57, gz], "#cbbfa8");
    kit.box("plaster", [len + 0.1, 0.1, 0.62], [gx + s * (h + 0.6 + len / 2), 1.2, gz], C.ivory);
    kit.hedge([len, 0.8, 0.9], [gx + s * (h + 0.6 + len / 2), 0.4, gz + 0.8], C.shrub, rnd, 7);
    kit.hedge([2.2, 0.8, 1.1], [gx + s * (h + 1.4), 0.5, gz + 1.5], "#c3cf95", rnd, 8, "blossom");
  }
  kit.box("wood", [GATE.width + 2.2, 0.34, 0.4], [gx, 5.05, gz], C.timberDark);
  kit.box("wood", [GATE.width + 1.4, 0.2, 0.3], [gx, 3.72, gz], C.timberDark);
  kit.box("wood", [GATE.width - 1.2, 1.02, 0.16], [gx, 4.4, gz], C.green);
  kit.roof("thatch", GATE.width + 3.4, 2.5, 0.95, GATE.width, [gx, 5.2, gz], C.roof);
}

/** Merged static geometry for the whole resort. */
export function buildResort(detail: 1 | 2) {
  const kit = new Kit();
  const rnd = seeded(2026);
  for (const p of PATHS) {
    kit.ribbon("paving", p.points, p.width + 0.36, 0.045, "#8f8a70");
    kit.ribbon("paving", p.points, p.width, 0.065, C.path);
  }
  // Road at the front.
  kit.box("plaster", [180, 0.05, 6], [0, 0, 36.6], "#6f6c64");
  for (let x = -80; x < 80; x += 5) kit.box("plaster", [2.2, 0.02, 0.13], [x, 0.04, 36.6], "#e8e0cc");
  poolside(kit, rnd);
  privatePool(kit, rnd);
  eventPavilion(kit, rnd, detail);
  room(kit, rnd);
  pond(kit, rnd);
  parking(kit, rnd);
  gate(kit, rnd);
  for (const [x, z] of [[2.1, 14], [5.9, 14], [2, 2], [5.8, 2], [5.8, 19], [2.3, -3]]) lamp(kit, x, z);
  for (const [x, z, w] of [[6.6, 14.5, 3], [1.2, 14.8, 2.2], [6.7, 3, 2.4], [0.9, -3, 1.8]]) kit.hedge([1, 0.7, w], [x, 0.35, z], w > 2.3 ? "#c3cf95" : C.shrub, rnd, 8, w > 2.3 ? "blossom" : "leaves");
  return kit.build();
}

/** Curved coconut palm: trunk and crown share one vertex-coloured geometry per material. */
export function palmGeometry(seed: number) {
  const rnd = seeded(seed);
  const H = 7.4;
  const lean = 0.9 + rnd() * 0.8;
  const at = (t: number) => new THREE.Vector3(lean * t * t, H * t, 0);
  const trunk = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([0, 0.33, 0.66, 1].map(at)), 14, 0.16, 7, false);
  const tp = trunk.getAttribute("position");
  // Taper and add growth rings.
  for (let i = 0; i < tp.count; i++) {
    const t = tp.getY(i) / H;
    const c = at(Math.min(1, Math.max(0, t)));
    const k = (1.35 - 0.62 * t) * (1 + 0.07 * Math.sin(t * 90)) + Math.max(0, 0.1 - t) * 5;
    tp.setX(i, c.x + (tp.getX(i) - c.x) * k);
    tp.setZ(i, tp.getZ(i) * k);
  }
  trunk.computeVertexNormals();
  const top = at(1);
  const fronds: THREE.BufferGeometry[] = [];
  const count = 17;
  for (let i = 0; i < count; i++) {
    const layer = i / count;
    const a = i * 2.399 + rnd() * 0.3;
    const len = 3.3 + rnd() * 0.8;
    const rise = 1.05 - layer * 1.25;
    const g = new THREE.PlaneGeometry(1.25, len, 2, 7);
    g.translate(0, len / 2, 0);
    const p = g.getAttribute("position");
    const n = g.getAttribute("normal");
    for (let k = 0; k < p.count; k++) {
      const t = p.getY(k) / len;
      const side = p.getX(k);
      const out = len * (t - 0.18 * t * t);
      const y = rise * out * 0.62 - (1.5 + layer * 0.5) * t * t * 1.35 - Math.abs(side) * (0.35 + 0.35 * t);
      p.setXYZ(k, side, y, out);
      n.setXYZ(k, side * 0.5, 0.8, t * 0.6);
    }
    g.rotateY(a);
    g.translate(top.x, top.y, top.z);
    fronds.push(g.toNonIndexed());
  }
  return { trunk, crown: mergeGeometries(fronds)! };
}

/** Broadleaf tree: branching trunk with leaf cards arranged on several soft clumps. */
export function treeGeometry(seed: number, cards: number) {
  const rnd = seeded(seed);
  const limbs: THREE.BufferGeometry[] = [];
  const limb = (a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number) => {
    const d = b.clone().sub(a);
    const g = new THREE.CylinderGeometry(r1, r0, d.length(), 6);
    g.translate(0, d.length() / 2, 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
    g.translate(a.x, a.y, a.z);
    limbs.push(g);
  };
  const fork = new THREE.Vector3(0.1, 1.9, 0);
  limb(new THREE.Vector3(), fork, 0.24, 0.17);
  const clumps: { c: THREE.Vector3; r: number }[] = [{ c: new THREE.Vector3(0.1, 4.7, 0), r: 1.5 }];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + rnd();
    const c = new THREE.Vector3(Math.cos(a) * (1.3 + rnd() * 0.5), 3.2 + rnd() * 1.1, Math.sin(a) * (1.3 + rnd() * 0.5));
    clumps.push({ c, r: 1.05 + rnd() * 0.4 });
    limb(fork, c, 0.12, 0.04);
  }
  const g: THREE.BufferGeometry[] = [];
  for (let i = 0; i < cards; i++) {
    const cl = clumps[i % clumps.length];
    const dir = new THREE.Vector3(rnd() - 0.5, rnd() - 0.38, rnd() - 0.5).normalize();
    const p = cl.c.clone().addScaledVector(dir, cl.r * (0.62 + rnd() * 0.42));
    const s = 1.05 + rnd() * 0.5;
    const q = new THREE.PlaneGeometry(s, s);
    q.rotateZ(rnd() * 6.3);
    q.lookAt(dir.clone().add(new THREE.Vector3((rnd() - 0.5) * 1.3, (rnd() - 0.5) * 1.3, (rnd() - 0.5) * 1.3)));
    q.translate(p.x, p.y, p.z);
    softNormals(q, p.clone().sub(new THREE.Vector3(0, 3.4, 0)).normalize().add(dir));
    g.push(q.toNonIndexed());
  }
  return { trunk: mergeGeometries(limbs.map((l) => l.toNonIndexed()))!, crown: mergeGeometries(g)! };
}

export interface Plant {
  x: number;
  z: number;
  s: number;
  r: number;
}

/** Hand-placed feature palms plus scattered planting that keeps clear of facilities, paths and views. */
export function planting(detail: 1 | 2): { palms: Plant[]; trees: Plant[] } {
  const rnd = seeded(77);
  const p = (x: number, z: number, s = 1, r = rnd() * 6.3): Plant => ({ x, z, s, r });
  // Kept clear of the camera's line of sight to each facility.
  const palms = [
    p(-0.9, 28.2, 1, 2.6), p(-23.6, -2.2, 1.1), p(-23.4, 11.6, 0.95), p(-5.6, -9.9, 0.92, 2.4), p(-8.2, -19.6, 1.06),
    p(24.4, 1, 1.08), p(24.6, 14.6, 1.02), p(24.8, -3.6, 1.1), p(-22.6, -19.2, 1.05), p(8.8, -18.4, 1.12), p(20.6, -18.8, 1), p(-25.4, 17.6, 1), p(23, 22.8, 1.05),
  ];
  const trees = [p(17, 19.8, 0.62), p(-24.6, -9, 1.1), p(-9.4, -14.6, 0.66), p(6.2, -13.2, 0.66), p(-1.9, 24.8, 0.7), p(-21.4, 13.6, 0.72), p(21.4, 18.4, 0.66), p(24.8, -8, 1.05)];
  // Tree belt that frames the property and hides the horizon.
  const belt = detail > 1 ? 74 : 40;
  for (let i = 0; i < belt; i++) {
    const t = i / belt;
    const a = Math.PI * (0.86 + t * 1.28);
    const k = 1 + rnd() * 0.42;
    trees.push(p(Math.cos(a) * 32 * k + 1, Math.sin(a) * 25 * k - 3, 1.05 + rnd() * 0.85));
  }
  for (let i = 0; i < (detail > 1 ? 16 : 8); i++) {
    const a = Math.PI * (0.95 + rnd() * 1.1);
    palms.push(p(Math.cos(a) * (31 + rnd() * 10), Math.sin(a) * (24 + rnd() * 9) - 3, 1.1 + rnd() * 0.5));
  }
  return { palms, trees };
}

/** Gently rolling lawn. Heights stay at zero inside the resort. */
export function terrainGeometry(detail: 1 | 2) {
  const n = detail > 1 ? 110 : 70;
  const g = new THREE.PlaneGeometry(300, 260, n, n);
  g.rotateX(-Math.PI / 2);
  g.translate(0, 0, -45);
  const p = g.getAttribute("position");
  const colors = new Float32Array(p.count * 3);
  const a = new THREE.Color("#8fae5c");
  const b = new THREE.Color("#5f8544");
  const dry = new THREE.Color("#b7b26c");
  const c = new THREE.Color();
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i);
    const out = Math.max(0, Math.hypot(x / 44, (z + 2) / 38) - 1);
    const back = z < 20 ? 1 : 0;
    const hill = back * Math.min(1, out * 0.8) * (3.4 + 4 * Math.sin(x * 0.045 + 1) * Math.cos(z * 0.05) + 5 * Math.max(0, -z - 70) / 60);
    // Dip under the pools and pond so the ground never pokes through the water.
    p.setY(i, Math.max(-0.02, hill));
    const m = 0.5 + 0.5 * Math.sin(x * 0.21 + Math.sin(z * 0.17) * 2) * Math.cos(z * 0.19 + x * 0.05);
    c.copy(b).lerp(a, m).lerp(dry, 0.18 * (0.5 + 0.5 * Math.sin(x * 0.5 + z * 0.33)));
    colors.set([c.r, c.g, c.b], i * 3);
    uv.set([x * 0.2, z * 0.2], i * 2);
  }
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

/** Hazy layered hills behind the property. */
export function hillsGeometry() {
  const g: THREE.BufferGeometry[] = [];
  for (const [z, h, color, k] of [[-150, 20, "#7f9d86", 0.021], [-190, 34, "#9db5a6", 0.015], [-235, 50, "#bccabf", 0.011]] as const) {
    const s = new THREE.Shape();
    s.moveTo(-320, -5);
    for (let x = -320; x <= 320; x += 8) s.lineTo(x, h * (0.62 + 0.26 * Math.sin(x * k + z) + 0.12 * Math.sin(x * k * 2.7 + 1) + 0.035 * Math.sin(x * k * 11)));
    s.lineTo(320, -5);
    const m = new THREE.ShapeGeometry(s);
    m.translate(0, 0, z);
    const col = new THREE.Color(color);
    const n = m.getAttribute("position").count;
    m.setAttribute("color", new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [col.r, col.g, col.b]).flat(), 3));
    g.push(m.toNonIndexed());
  }
  return mergeGeometries(g)!;
}

/** Soft grounding shadows: [x, z, width, depth]. */
export const CONTACTS: [number, number, number, number][] = [
  [15.5, -9.9, 20, 17],
  [-15.5, -13.6, 15, 14],
  [4, 27, 13, 5],
  [16, 8.5, 17, 15],
  [-13, 19.4, 24, 10],
  [-11, 4, 29, 21],
];
