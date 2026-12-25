import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { ADULT_POOL, BRIDGE, COTTAGES, FACILITIES, FISH_POND, GATE, GAZEBO, KIDDIE_POOL, KIDS_POOL, OUTSIDE_PARKING, PARKING_BAYS, PATHS, PRIVATE_POOL, ROAD, WALL, building, type Building, type PoolShape } from "@/lib/resort-layout";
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

/** Outline of a pool grown by `grow` metres. */
export function poolOutline(p: PoolShape, grow = 0): THREE.Vector2[] {
  return roundedRect(p.center[0], p.center[1], p.half[0] + grow, p.half[1] + grow, p.radius + grow).getPoints(6).slice(0, -1);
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

/** Straight white boundary wall with pillars and warm lights on top. */
function wall(kit: Kit, a: [number, number], b: [number, number], rnd: () => number) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const rot = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
  kit.group([(a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2], rot, () => {
    kit.box("plaster", [len, 0.5, 0.22], [0, 0.25, 0], "#efeadf");
    kit.box("plaster", [len, 0.1, 0.2], [0, 1.32, 0], "#fbf8f1");
    const n = Math.max(1, Math.round(len / 3.4));
    for (let i = 0; i <= n; i++) {
      const x = -len / 2 + (i * len) / n;
      kit.box("plaster", [0.34, 1.62, 0.34], [x, 0.8, 0], "#fbf8f1");
      kit.box("plaster", [0.46, 0.1, 0.46], [x, 1.65, 0], "#ffffff");
      if (i % 2 === 0) kit.add("glow", new THREE.SphereGeometry(0.15, 7, 5), { at: [x, 1.84, 0], color: "#ffd999" });
    }
    const bars = Math.round(len / 0.42);
    for (let i = 0; i < bars; i++) kit.box("plaster", [0.07, 0.8, 0.07], [-len / 2 + ((i + 0.5) * len) / bars, 0.88, 0], "#f6f2e8");
    for (let x = -len / 2 + 3; x < len / 2 - 2; x += 6.4) kit.hedge([4.4, 0.7, 0.8], [x + rnd(), 0.36, len > 3 ? -0.8 : 0], rnd() > 0.7 ? "#c3cf95" : C.hedge, rnd, 5, rnd() > 0.72 ? "blossom" : "leaves");
  });
}

/** Coping and paved surround for a pool cut into the ground. */
function poolEdge(kit: Kit, p: PoolShape, coping = 0.42) {
  kit.slab("plaster", ring(poolOutline(p, coping), poolOutline(p)), -0.4, 0.25, "#f7f1e4");
}

function publicPools(kit: Kit, rnd: () => number) {
  const f = center("public-pool");
  const [cx, cz] = f.center;
  const [w, d] = f.size;
  const deck = roundedRect(cx, cz, w / 2 - 0.4, d / 2 - 0.4, 0.5);
  for (const p of [KIDS_POOL, ADULT_POOL]) deck.holes.push(new THREE.Path(poolOutline(p, 0.02)));
  kit.slab("paving", deck, -0.5, 0.16, C.deck);
  poolEdge(kit, KIDS_POOL);
  poolEdge(kit, ADULT_POOL);
  // Loungers and umbrellas along the west side, facing the water.
  for (let i = 0; i < 8; i++) {
    const z = -8.6 + i * 3.3;
    const x = -16.9;
    lounger(kit, x, z - 0.55, Math.PI / 2);
    lounger(kit, x, z + 0.55, Math.PI / 2);
    if (i !== 3) umbrella(kit, x - 0.9, z + 1.65, i % 3 === 1 ? C.gold : C.ivory, 1.4);
    if (i % 2) sideTable(kit, x + 0.2, z + 1.6);
  }
  // Arched timber bridge between the kids and adult pools.
  const [bx, bz] = BRIDGE.center;
  const seg = 14;
  const L = BRIDGE.length;
  const rise = (t: number) => 0.24 + Math.sin(t * Math.PI) * 0.85;
  for (let i = 0; i < seg; i++) {
    const t = (i + 0.5) / seg;
    const slope = Math.atan2(rise((i + 1) / seg) - rise(i / seg), L / seg);
    const x = bx - L / 2 + t * L;
    kit.box("wood", [L / seg + 0.03, 0.1, BRIDGE.width], [x, rise(t), bz], "#a9713f", { rot: [0, 0, slope] });
    for (const s of [-1, 1]) {
      kit.box("wood", [L / seg + 0.05, 0.1, 0.1], [x, rise(t) + 0.92, bz + s * (BRIDGE.width / 2 - 0.06)], C.timber, { rot: [0, 0, slope] });
      kit.box("wood", [0.07, 0.9, 0.07], [x, rise(t) + 0.46, bz + s * (BRIDGE.width / 2 - 0.06)], C.timberDark);
    }
  }
  for (const x of [bx - 4.4, bx + 4.6]) planter(kit, x, bz, rnd);
  // Handrails into the water.
  for (const p of [KIDS_POOL, ADULT_POOL])
    for (const dz of [-0.28, 0.28]) kit.add("metal", new THREE.TorusGeometry(0.42, 0.032, 8, 18, Math.PI), { at: [p.center[0] - p.half[0], 0.38, p.center[1] + p.half[1] - 2 + dz], color: "#dfe4e2" });
  // Small slide in the kids pool.
  kit.group([KIDS_POOL.center[0] + 4.2, 0, KIDS_POOL.center[1] - 4.4], 0, () => {
    for (const [x, z] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) kit.box("paint", [0.1, 1.9, 0.1], [x, 0.95, z], "#f2c14e");
    kit.box("paint", [1.2, 0.1, 1.2], [0, 1.72, 0], "#2f8fb5");
    kit.box("paint", [0.8, 0.08, 2.9], [0, 0.92, 1.75], "#e2574c", { rot: [0.56, 0, 0] });
    for (const x of [-0.42, 0.42]) kit.box("paint", [0.08, 0.3, 2.9], [x, 1.02, 1.75], "#f2c14e", { rot: [0.56, 0, 0] });
    kit.roof("paint", 1.7, 1.7, 0.7, 0.1, [0, 2.7, 0], "#f2c14e");
    for (const [x, z] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) kit.box("paint", [0.07, 1, 0.07], [x, 2.2, z], "#f2c14e");
  });
  kit.hedge([0.9, 0.9, d - 2], [cx - w / 2 - 0.5, 0.42, cz], C.hedge, rnd, 6);
  kit.hedge([w - 3, 0.9, 1.2], [cx, 0.42, cz + d / 2 + 0.5], C.shrub, rnd, 6);
  kit.hedge([5, 0.8, 0.8], [cx + 5, 0.4, cz + d / 2 - 1], "#c3cf95", rnd, 6, "blossom");
}

interface HouseOptions {
  /** Roof height above the ground and height of the ridge above that. */
  eave: number;
  rise: number;
  walls: string;
  /** Distance the walls sit inside the roof edge. */
  inset?: number;
  /** Depth of an open porch on the south side. */
  porch?: number;
  /** South side windows, evenly spread; 0 for a plain wall. */
  windows?: number;
}

/** A hip-roofed building: plinth, walls, lit windows on the south side and ribbed metal roofing. */
function house(kit: Kit, id: Building["id"], o: HouseOptions) {
  const b = building(id);
  const [w, d] = b.roof;
  const inset = o.inset ?? 0.7;
  const porch = o.porch ?? 0;
  const ww = w - inset * 2;
  const wd = d - inset * 2 - porch;
  const wz = -porch / 2;
  const front = wz + wd / 2;
  kit.group([b.center[0], 0, b.center[1]], 0, () => {
    kit.slab("paving", roundedRect(0, 0, w / 2 - 0.2, d / 2 - 0.2, 0.2), 0, 0.2, "#dccfb8");
    kit.box("plaster", [ww, o.eave - 0.15, wd], [0, 0.15 + (o.eave - 0.15) / 2, wz], o.walls);
    kit.box("stone", [ww + 0.08, 0.6, wd + 0.08], [0, 0.45, wz], "#b9ad98");
    const n = o.windows ?? 0;
    for (let i = 0; i < n; i++) {
      const x = -ww / 2 + ((i + 0.5) * ww) / n;
      const door = i === Math.floor(n / 2);
      const h = door ? 2.2 : 1.35;
      const y = door ? 1.35 : 1.75;
      const width = Math.min(1.7, (ww / n) * 0.66);
      kit.box("wood", [width + 0.2, h + 0.2, 0.06], [x, y, front + 0.03], C.timberDark);
      kit.box("glow", [width, h, 0.06], [x, y, front + 0.06], "#eebf7c");
      kit.box("glass", [width, h, 0.05], [x, y, front + 0.1], "#cfe6df");
      kit.box("wood", [0.06, h, 0.05], [x, y, front + 0.14], C.timberDark);
    }
    // Side and back windows.
    for (const s of [-1, 1])
      for (let i = 0; i < Math.max(1, Math.floor(wd / 3.4)); i++) {
        const z = wz - wd / 2 + ((i + 0.5) * wd) / Math.max(1, Math.floor(wd / 3.4));
        kit.box("wood", [0.06, 1.3, 1.5], [s * (ww / 2 + 0.03), 1.85, z], C.timberDark);
        kit.box("glow", [0.06, 1.1, 1.3], [s * (ww / 2 + 0.06), 1.85, z], "#e3b67a");
        kit.box("glass", [0.05, 1.1, 1.3], [s * (ww / 2 + 0.1), 1.85, z], "#cfe6df");
      }
    if (porch) {
      const posts = Math.max(3, Math.round(w / 3.4));
      for (let i = 0; i < posts; i++) kit.box("plaster", [0.26, o.eave, 0.26], [-ww / 2 + (i * ww) / (posts - 1), o.eave / 2, d / 2 - inset], "#fbf8f1");
      for (let i = 0; i < posts - 1; i++) kit.add("glow", new THREE.SphereGeometry(0.13, 7, 5), { at: [-ww / 2 + ((i + 0.5) * ww) / (posts - 1), o.eave - 0.35, front + porch / 2], color: "#ffdca0" });
    }
    kit.box("plaster", [w, 0.2, d], [0, o.eave - 0.02, 0], "#f1ebdf");
    kit.roof("metalroof", w + 0.3, d + 0.3, o.rise, Math.max(0.4, Math.abs(w - d) + 0.6), [0, o.eave + 0.08, 0], b.color, w < d);
  });
}

function reception(kit: Kit, rnd: () => number) {
  house(kit, "reception", { eave: 3.3, rise: 2.3, walls: "#f1dcb4", porch: 1.8, windows: 5 });
  const { center: [x, z], roof: [w, d] } = building("reception");
  kit.box("wood", [3.6, 0.62, 0.12], [x, 2.85, z + d / 2 + 0.2], C.green);
  for (const s of [-1, 1]) {
    planter(kit, x + s * 3.4, z + d / 2 + 0.5, rnd);
    kit.hedge([1, 0.9, d - 1], [x + s * (w / 2 + 0.7), 0.45, z], C.shrub, rnd, 6);
  }
  kit.hedge([w - 2, 0.9, 1], [x, 0.45, z - d / 2 - 0.9], C.hedge, rnd, 6);
}

function eventBuildings(kit: Kit, rnd: () => number, detail: number) {
  house(kit, "function-room", { eave: 3.9, rise: 2.5, walls: "#efe6d4", windows: 0 });
  // The hall: solid sides, glazed gable front and an open terrace with tables.
  const hall = building("event-hall");
  const [hx, hz] = hall.center;
  const [w, d] = hall.roof;
  const eave = 4.6;
  kit.group([hx, 0, hz], 0, () => {
    kit.slab("paving", roundedRect(0, 1.6, w / 2 - 0.1, d / 2 + 1.8, 0.2), 0, 0.22, "#e5dac4");
    for (const s of [-1, 1]) {
      kit.box("plaster", [0.25, eave, d - 3.6], [s * (w / 2 - 0.6), eave / 2, -1.3], "#efe6d4");
      for (let i = 0; i < 3; i++) {
        kit.box("wood", [0.32, 2.2, 1.9], [s * (w / 2 - 0.6), 1.9, -5 + i * 3.2], C.timberDark);
        kit.box("glow", [0.36, 2, 1.7], [s * (w / 2 - 0.6), 1.9, -5 + i * 3.2], "#e8bd80");
      }
    }
    kit.box("plaster", [w - 1.2, eave, 0.25], [0, eave / 2, -d / 2 + 0.5], "#efe6d4");
    for (let i = 0; i < 6; i++) kit.box("metal", [0.22, eave, 0.22], [-w / 2 + 0.6 + (i * (w - 1.2)) / 5, eave / 2, d / 2 - 0.5], "#33363a");
    kit.box("metal", [w - 1, 0.24, 0.24], [0, eave - 0.1, d / 2 - 0.5], "#33363a");
    // Stage and drapes at the back.
    kit.box("wood", [8, 0.4, 2.4], [0, 0.42, -d / 2 + 2], C.timber);
    for (let i = 0; i < 17; i++) kit.cylinder("fabric", 0.24, 0.28, 3, [-3.8 + i * 0.475, 2.1, -d / 2 + 0.95], i % 4 === 0 ? C.gold : "#fbf6ea", { sides: 7 });
    // Gable front: ribbed roof with a glazed triangle, as on the plan.
    kit.gable("metalroof", w + 0.4, d + 0.6, 2.7, [0, eave, 0], hall.color);
    const tri = new THREE.Shape([new THREE.Vector2(-w / 2 + 0.5, 0), new THREE.Vector2(w / 2 - 0.5, 0), new THREE.Vector2(0, 2.45)]);
    kit.add("glass", new THREE.ShapeGeometry(tri), { at: [0, eave, d / 2 - 0.45], color: "#d8e6e2" });
    kit.add("plaster", new THREE.ShapeGeometry(tri), { at: [0, eave, -d / 2 + 0.4], rot: [0, Math.PI, 0], color: "#efe6d4" });
    for (const x of [-4, 0, 4]) kit.box("metal", [0.12, 2.4 * (1 - Math.abs(x) / (w / 2)), 0.12], [x, eave + 1.2 * (1 - Math.abs(x) / (w / 2)), d / 2 - 0.42], "#33363a");
    const tables: [number, number][] = [[-5, -2], [0, -2], [5, -2], [-5, 1.8], [0, 1.8], [5, 1.8], [-4.4, 6.4], [4.4, 6.4]];
    for (const [x, z] of tables) guestTable(kit, x, z, detail);
    const bulbs = detail > 1 ? 17 : 9;
    for (const z of [d / 2 - 0.6, 2, -2.4])
      for (let i = 0; i < bulbs; i++) {
        const t = i / (bulbs - 1);
        kit.add("glow", new THREE.SphereGeometry(0.09, 6, 5), { at: [-w / 2 + 1 + t * (w - 2), eave - 0.4 - Math.sin(((t * 4) % 1) * Math.PI) * 0.4, z], color: "#ffdc9c" });
      }
  });
  for (const s of [-1, 1]) planter(kit, hx + s * 6.9, hz + d / 2 + 2.6, rnd);
  kit.hedge([1, 0.9, 24], [hx - w / 2 - 0.8, 0.45, -23], C.hedge, rnd, 5);
}

function guestTable(kit: Kit, x: number, z: number, detail: number) {
  kit.cylinder("fabric", 0.8, 0.88, 0.72, [x, 0.6, z], "#fbf7ec", { sides: 18 });
  kit.cylinder("leaves", 0.01, 0.12, 0.24, [x, 1.07, z], "#dfe9c0", { sides: 6 });
  kit.cylinder("glow", 0.045, 0.045, 0.16, [x + 0.2, 1.04, z + 0.1], "#ffe2ac", { sides: 6 });
  const seats = detail > 1 ? 6 : 4;
  for (let i = 0; i < seats; i++) {
    const a = (i / seats) * Math.PI * 2 + 0.3;
    kit.group([x + Math.cos(a) * 1.18, 0.22, z + Math.sin(a) * 1.18], -a - Math.PI / 2, () => {
      kit.box("fabric", [0.42, 0.44, 0.42], [0, 0.22, 0], "#fdfaf2");
      kit.box("fabric", [0.42, 0.5, 0.06], [0, 0.68, -0.18], "#fdfaf2");
    });
  }
}

function privatePool(kit: Kit, rnd: () => number) {
  const f = center("private-pool");
  const [cx, cz] = f.center;
  const [w, d] = f.size;
  const deck = roundedRect(cx, cz, w / 2 - 0.2, d / 2 - 0.2, 0.3);
  deck.holes.push(new THREE.Path(poolOutline(PRIVATE_POOL, 0.02)));
  kit.slab("paving", deck, -0.5, 0.17, C.deck);
  poolEdge(kit, PRIVATE_POOL, 0.36);
  house(kit, "pool-house", { eave: 2.8, rise: 0.9, walls: "#efe6d4", inset: 0.4, windows: 1 });
  const [px, pz] = PRIVATE_POOL.center;
  lounger(kit, px + 5, pz - 1.6, -Math.PI / 2);
  lounger(kit, px + 5, pz + 1.6, -Math.PI / 2);
  umbrella(kit, px + 5.1, pz, C.gold, 1.2);
  // Slatted privacy screen with planting on the walkway side.
  kit.group([cx - w / 2 + 0.2, 0.1, cz - 1.2], Math.PI / 2, () => {
    for (let i = 0; i < 8; i++) kit.box("wood", [4.6, 0.13, 0.05], [0, 0.22 + i * 0.21, 0], "#9c6f48");
    for (const x of [-2.3, 0, 2.3]) kit.box("wood", [0.12, 1.95, 0.12], [x, 0.95, 0], C.timberDark);
  });
  kit.hedge([w - 6, 0.8, 0.8], [cx - 2, 0.4, cz + d / 2 + 0.3], C.shrub, rnd, 7);
  for (const x of [px - 3, px + 0.4, px + 3.6]) lamp(kit, x, cz + d / 2 - 0.6);
}

function cottages(kit: Kit, rnd: () => number) {
  const { x, from, step, count, size } = COTTAGES;
  kit.slab("paving", roundedRect(x, from + ((count - 1) * step) / 2, size[0] / 2 - 0.1, (count * step) / 2 + 0.1, 0.2), 0, 0.18, "#d9cbb2");
  for (let i = 0; i < count; i++)
    kit.group([x, 0, from + i * step], 0, () => {
      const hx = size[0] / 2 - 0.5;
      const hz = size[1] / 2 - 0.4;
      kit.box("wood", [size[0] - 0.7, 0.12, size[1] - 0.5], [0, 0.24, 0], "#b0865c");
      for (const px of [-hx, hx]) for (const pz of [-hz, hz]) kit.box("wood", [0.16, 2.5, 0.16], [px, 1.5, pz], C.timberDark);
      // Half walls at the ends, a table and two benches.
      for (const s of [-1, 1]) {
        kit.box("wood", [size[0] - 1, 0.75, 0.07], [0, 0.72, s * hz], "#a47549");
        kit.box("wood", [size[0] - 1.6, 0.08, 0.42], [0, 0.72, s * 1.05], C.timber);
        kit.box("wood", [size[0] - 1.9, 0.36, 0.1], [0, 0.5, s * 1.05], C.timberDark);
      }
      kit.box("wood", [size[0] - 1.8, 0.09, 0.95], [0, 1, 0], "#b98d62");
      kit.box("wood", [0.14, 0.7, 0.6], [0, 0.65, 0], C.timberDark);
      kit.gable("thatch", size[1] + 0.3, size[0] + 0.5, 1.35, [0, 2.7, 0], "#b06a45", true);
      kit.add("glow", new THREE.SphereGeometry(0.14, 7, 5), { at: [0, 2.45, 0], color: "#ffdca0" });
    });
  for (let i = 0; i < count; i += 2) kit.hedge([0.7, 0.6, 1.6], [x + 2.7, 0.3, from + i * step + 2.2], i % 4 ? C.shrub : "#c3cf95", rnd, 7, i % 4 ? "leaves" : "blossom");
}

function fishFarm(kit: Kit, rnd: () => number) {
  const [cx, cz] = FISH_POND.center;
  const [hx, hz] = FISH_POND.half;
  kit.slab("paving", ring(poolOutline(FISH_POND, 0.95), poolOutline(FISH_POND)), -0.4, 0.2, "#d9cdb6");
  // Timber walkway to the gazebo over the water.
  const [gx, gz] = GAZEBO.center;
  const s = GAZEBO.size;
  const top = cz - hz;
  const run = gz - s / 2 - top + 0.8;
  kit.box("wood", [1.3, 0.12, run], [gx, 0.4, top - 0.4 + run / 2], "#b0865c");
  for (const x of [-0.6, 0.6]) {
    kit.box("wood", [0.07, 0.07, run], [gx + x, 1.3, top - 0.4 + run / 2], C.timber);
    for (let i = 0; i <= 3; i++) kit.box("wood", [0.07, 0.95, 0.07], [gx + x, 0.85, top - 0.2 + (i * (run - 0.4)) / 3], C.timberDark);
  }
  kit.group([gx, 0, gz], 0, () => {
    const h = s / 2 - 0.35;
    kit.box("wood", [s - 0.4, 0.14, s - 0.4], [0, 0.42, 0], "#b0865c");
    for (const x of [-h, h]) for (const z of [-h, h]) kit.box("plaster", [0.17, 2.6, 0.17], [x, 1.75, z], "#fbf8f1");
    kit.box("wood", [h * 2, 0.08, 0.08], [0, 1.3, h], C.timber);
    for (const x of [-h, h]) kit.box("wood", [0.08, 0.08, h * 2], [x, 1.3, 0], C.timber);
    for (let i = 0; i < 9; i++) {
      const t = -h + (i / 8) * h * 2;
      kit.box("wood", [0.05, 0.85, 0.05], [t, 0.88, h], C.timberDark);
      for (const x of [-h, h]) kit.box("wood", [0.05, 0.85, 0.05], [x, 0.88, t], C.timberDark);
    }
    for (const x of [-1, 1]) kit.box("wood", [0.4, 0.42, 2.2], [x, 0.7, 0], C.timber);
    kit.roof("metalroof", s + 0.6, s + 0.6, 1.3, 0.1, [0, 3.05, 0], "#8a93a6");
    kit.add("glow", new THREE.SphereGeometry(0.15, 7, 5), { at: [0, 2.8, 0], color: "#ffdca0" });
  });
  for (let i = 0; i < 7; i++) for (const side of [-1, 1]) if (i % 2 === 0) lamp(kit, cx + side * (hx + 0.65), cz - hz + 0.6 + (i * (hz * 2 - 1.2)) / 6);
  for (let i = 0; i < 14; i++) {
    const side = i % 2 ? 1 : -1;
    kit.add("fabric", new THREE.CircleGeometry(0.22 + rnd() * 0.24, 14, rnd() * 6, 5.7), { at: [cx + side * (hx - 0.6 - rnd() * 1.4), 0.075, cz + 1 + rnd() * (hz - 2)], rot: [-Math.PI / 2, 0, rnd() * 6], color: rnd() > 0.5 ? "#5f8a44" : "#74994f" });
  }
  kit.hedge([0.8, 0.7, hz * 2], [cx + hx + 1.7, 0.36, cz], C.hedge, rnd, 5);
}

function guestHouse(kit: Kit, rnd: () => number) {
  house(kit, "guest-house", { eave: 3.5, rise: 3, walls: "#f3e6cb", porch: 2.4, windows: 7 });
  const { center: [x, z], roof: [w, d] } = building("guest-house");
  // Lower wing on the west side.
  kit.box("plaster", [2.6, 2.7, d - 2.4], [x - w / 2 - 0.4, 1.35, z - 0.4], "#efe1c4");
  kit.box("metalroof", [3.1, 0.14, d - 1.8], [x - w / 2 - 0.5, 2.85, z - 0.4], "#646e88", { rot: [0, 0, 0.1] });
  for (const dx of [-5.4, -2, 3.4]) {
    kit.box("wood", [0.72, 0.12, 0.7], [x + dx, 0.6, z + d / 2 - 1.5], C.timber);
    kit.box("fabric", [0.66, 0.14, 0.62], [x + dx, 0.72, z + d / 2 - 1.5], C.cushion);
    kit.box("wood", [0.72, 0.6, 0.1], [x + dx, 0.95, z + d / 2 - 1.84], C.timber);
  }
  kit.slab("paving", roundedRect(x, z + d / 2 + 0.9, w / 2 - 1, 0.9, 0.2), 0, 0.12, "#d9cbb2");
  for (const dx of [-6.4, -2.6, 2.8, 6.4]) kit.hedge([2.4, 0.8, 0.9], [x + dx, 0.4, z + d / 2 + 2.3], dx > 5 || dx < -5 ? "#c3cf95" : C.shrub, rnd, 8, dx > 5 || dx < -5 ? "blossom" : "leaves");
  for (const dx of [-4.4, 0, 4.4]) lamp(kit, x + dx, z + d / 2 + 2.2);
}

function kiddiePool(kit: Kit, rnd: () => number) {
  const [x, z] = KIDDIE_POOL.center;
  const deck = roundedRect(x, z + 0.3, 4, 4, 0.5);
  deck.holes.push(new THREE.Path(poolOutline(KIDDIE_POOL, 0.02)));
  kit.slab("paving", deck, -0.5, 0.16, C.deck);
  poolEdge(kit, KIDDIE_POOL, 0.34);
  // Mushroom fountain.
  kit.cylinder("plaster", 0.16, 0.24, 2.2, [x, 1.1, z - 0.5], "#fdfaf2", { sides: 14 });
  const cap = new THREE.SphereGeometry(1.25, 22, 9, 0, Math.PI * 2, 0, Math.PI / 2);
  kit.add("paint", cap, { at: [x, 2.05, z - 0.5], scale: [1, 0.62, 1], color: "#d8322b" });
  kit.cylinder("plaster", 1.22, 1.1, 0.08, [x, 2.02, z - 0.5], "#fdf1e4", { sides: 22 });
  for (let i = 0; i < 11; i++) {
    const a = i * 2.4;
    const e = 0.35 + (i % 3) * 0.38;
    const n = new THREE.Vector3(Math.cos(a) * Math.sin(e), Math.cos(e) * 0.62, Math.sin(a) * Math.sin(e)).multiplyScalar(1.24);
    kit.add("paint", new THREE.SphereGeometry(0.15, 8, 6), { at: [x + n.x, 2.05 + n.y, z - 0.5 + n.z], color: "#ffffff" });
  }
  // Falling water around the cap.
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    kit.cylinder("glass", 0.025, 0.05, 1.95, [x + Math.cos(a) * 1.22, 1.02, z - 0.5 + Math.sin(a) * 1.22], "#dff6f7", { sides: 5 });
  }
  house(kit, "hut", { eave: 2.5, rise: 1.2, walls: "#efe6d4", inset: 0.4, windows: 1 });
  kit.hedge([1, 0.7, 5], [x + 4.5, 0.35, z], "#c3cf95", rnd, 7, "blossom");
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

const CARS = ["#e9e6df", "#a51f22", "#d6d8d6", "#1f4d3e", "#f4f3ee", "#39424c"];

function parkingAreas(kit: Kit, rnd: () => number) {
  const f = center("parking");
  const [cx, cz] = f.center;
  const [w, d] = f.size;
  kit.slab("paving", roundedRect(cx, cz, w / 2 - 0.2, d / 2 - 0.1, 0.4), 0, 0.075, "#a29c90");
  const { half, depth, count, step, from } = PARKING_BAYS;
  for (const s of [-1, 1])
    for (let i = 0; i <= count; i++) kit.box("plaster", [depth, 0.02, 0.11], [cx + s * (half - depth / 2), 0.085, from + i * step], "#fdfaf2");
  for (const [side, bay, color, tall] of [[-1, 0, 0, true], [-1, 1, 4, false], [-1, 4, 1, false], [1, 2, 2, true], [1, 4, 3, false]] as const)
    car(kit, cx + side * (half - depth / 2), from + (bay + 0.5) * step, (side > 0 ? 0 : Math.PI) + (rnd() - 0.5) * 0.05, CARS[color], tall);
  // Drive through the gate to the road.
  kit.ribbon("paving", [[GATE.center[0], -48], [GATE.center[0], -43], [GATE.center[0], -38]], 5.6, 0.06, "#a29c90");
  kit.hedge([w - 3, 0.9, 1], [cx, 0.45, cz + d / 2 + 0.5], C.hedge, rnd, 6);
  // Bays outside the wall, along the road.
  const o = OUTSIDE_PARKING;
  kit.group([o.center[0], 0, o.center[1]], o.angle, () => {
    kit.box("paving", [o.count * o.step + 0.8, 0.07, o.depth + 0.6], [0, 0.03, 0], "#a29c90");
    for (let i = 0; i <= o.count; i++) kit.box("plaster", [0.11, 0.02, o.depth], [(i - o.count / 2) * o.step, 0.08, 0], "#fdfaf2");
    for (const [bay, color, tall] of [[0, 0, true], [2, 1, false], [4, 4, false], [5, 2, true], [7, 1, true]] as const) car(kit, (bay + 0.5 - o.count / 2) * o.step, 0, Math.PI / 2, CARS[color], tall);
  });
}

function gate(kit: Kit, rnd: () => number) {
  const [gx, gz] = GATE.center;
  const h = GATE.width / 2;
  for (const s of [-1, 1]) {
    kit.box("plaster", [1.3, 4, 1.3], [gx + s * h, 2, gz], "#f3e6c9");
    kit.box("stone", [1.4, 1, 1.4], [gx + s * h, 0.5, gz], "#cbbfa8");
    kit.box("plaster", [1.6, 0.22, 1.6], [gx + s * h, 4.1, gz], "#ffffff");
    for (const f of [-1, 1]) kit.box("glow", [0.5, 1.7, 0.06], [gx + s * h, 2.5, gz + f * 0.67], "#ffd894");
    kit.hedge([1.6, 0.9, 1.2], [gx + s * (h + 1), 0.45, gz - 1.2], "#c3cf95", rnd, 8, "blossom");
  }
  // Sliding steel gate, left open enough to drive in.
  for (let i = 0; i < 11; i++) kit.box("metal", [0.07, 2, 0.07], [gx - h + 0.9 + i * 0.24, 1.15, gz + 0.2], "#2b2f2c");
  for (const y of [0.25, 1.2, 2.1]) kit.box("metal", [2.6, 0.09, 0.09], [gx - h + 2.1, y, gz + 0.2], "#2b2f2c");
  // Curved arch with the name board.
  const arch = new THREE.Shape();
  arch.moveTo(-h - 0.5, 0);
  arch.lineTo(h + 0.5, 0);
  arch.lineTo(h + 0.5, 0.95);
  arch.quadraticCurveTo(0, 2, -h - 0.5, 0.95);
  const g = new THREE.ExtrudeGeometry(arch, { depth: 0.34, bevelEnabled: false, curveSegments: 16 });
  g.translate(0, 0, -0.17);
  kit.add("plaster", g, { at: [gx, 4.2, gz], color: C.green });
}

function shed(kit: Kit) {
  const b = building("shed");
  const [x, z] = b.center;
  const [w, d] = b.roof;
  kit.box("paving", [w, 0.14, d], [x, 0.07, z], "#cfc3ac");
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) kit.box("plaster", [0.2, 2.6, 0.2], [x - w / 2 + 0.4 + (i * (w - 0.8)) / 4, 1.3, z + s * (d / 2 - 0.4)], "#f3ede0");
  kit.box("plaster", [w - 0.8, 2.5, 0.16], [x, 1.25, z - d / 2 + 0.4], "#efe6d4");
  kit.box("metalroof", [w + 0.4, 0.14, d + 0.4], [x, 2.85, z], b.color, { rot: [0.09, 0, 0] });
  for (const dx of [-4.5, 0, 4.5]) {
    kit.box("wood", [2.2, 0.08, 0.8], [x + dx, 0.85, z + 0.4], "#b98d62");
    for (const s of [-1, 1]) kit.box("wood", [2.2, 0.07, 0.32], [x + dx, 0.52, z + 0.4 + s * 0.75], C.timber);
    kit.box("wood", [1.6, 0.7, 0.1], [x + dx, 0.45, z + 0.4], C.timberDark);
  }
}

/** Farmland around the resort: crop rows with dirt tracks between them. */
function fields(kit: Kit) {
  const patch = (points: [number, number][], color: string) => {
    const g = new THREE.ShapeGeometry(new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, -z))));
    g.rotateX(-Math.PI / 2);
    kit.add("crop", g, { at: [0, 0.012, 0], color });
  };
  patch([[-90, -47], [-26, -44], [-24, -10], [-90, -14]], "#7fae4f");
  patch([[-90, -12], [-27, -8], [-33, 38], [-90, 34]], "#6d9f47");
  patch([[27, -33], [92, -8], [92, 12], [27, 8]], "#76a84b");
  patch([[27, 10], [92, 14], [92, 60], [27, 52]], "#8ab257");
  patch([[-90, 50], [24, 46], [24, 92], [-90, 92]], "#7aa84d");
  patch([[-90, -62], [-30, -58], [-10, -92], [-90, -92]], "#83b053");
  kit.ribbon("plaster", [[-20.6, -50], [-22, -44], [-25.5, -14], [-30.5, 24], [-33, 43], [-60, 47]], 3.2, 0.02, "#a98a62");
  kit.ribbon("plaster", [[-60, 44], [-20, 43.6], [25.4, 43.4], [60, 58]], 2.6, 0.018, "#a98a62");
}

/** Merged static geometry for the whole resort. */
export function buildResort(detail: 1 | 2) {
  const kit = new Kit();
  const rnd = seeded(2026);
  fields(kit);
  kit.ribbon("paving", ROAD, 7, 0.03, "#b9ad98");
  kit.ribbon("plaster", ROAD, 6, 0.045, "#6f6c68");
  for (const s of [-1, 1]) kit.ribbon("plaster", ROAD.map(([x, z]) => [x, z + s * 2.75] as [number, number]), 0.12, 0.055, "#f1ede2");
  kit.ribbon("plaster", ROAD, 0.14, 0.055, "#f1ede2");
  for (const p of PATHS) {
    kit.ribbon("paving", p.points, p.width + 0.3, 0.045, "#8f8a70");
    kit.ribbon("paving", p.points, p.width, 0.065, C.path);
  }
  for (let i = 0; i < WALL.length - 1; i++) wall(kit, WALL[i], WALL[i + 1], rnd);
  parkingAreas(kit, rnd);
  gate(kit, rnd);
  reception(kit, rnd);
  publicPools(kit, rnd);
  eventBuildings(kit, rnd, detail);
  privatePool(kit, rnd);
  cottages(kit, rnd);
  fishFarm(kit, rnd);
  guestHouse(kit, rnd);
  kiddiePool(kit, rnd);
  shed(kit);
  house(kit, "neighbour", { eave: 3.2, rise: 2.4, walls: "#dfe0d2", windows: 3 });
  for (let z = -34; z < 38; z += 6) {
    const x = z < -14 ? 5.2 : z < 22 ? 7.2 : z < 30 ? 5.6 : 3.2;
    if (z < -14 || z > 22) lamp(kit, x + 1.3, z);
    lamp(kit, x - 1.2, z + 2);
  }
  for (const [x, z, len] of [[3.6, -32, 5], [3.6, -19, 5], [6.6, -30, 5], [6.6, -21, 6]] as const) kit.hedge([0.9, 0.8, len], [x, 0.4, z], z > -22 ? "#c3cf95" : C.shrub, rnd, 6, z > -22 ? "blossom" : "leaves");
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

/** Palms follow the garden beds on the site plan; trees frame the farmland. */
export function planting(detail: 1 | 2): { palms: Plant[]; trees: Plant[] } {
  const rnd = seeded(77);
  const p = (x: number, z: number, s = 0.6 + rnd() * 0.18, r = rnd() * 6.3): Plant => ({ x, z, s, r });
  const spots: [number, number][] = [
    // Gate and road front
    [-13.8, -44.6], [-4.6, -44.4], [-2.6, -42.6], [21.6, -38.6], [-15, -36], [-15.6, -30],
    // Between parking and reception
    [-13, -22.4], [-9.2, -22.3], [-4.6, -22.4], [-0.4, -22.6], [1.8, -18.4], [1.8, -14.6], [-16.6, -17.6], [-15.6, -13],
    // Pools
    [-19.6, -6], [-19.8, 3.4], [-19.4, 13.2], [-0.2, 0.9], [0.2, -10.4],
    [-17.4, 18.9], [-13.6, 19], [-10, 18.9], [-6.4, 19], [-2.6, 18.9], [0.4, 18.4],
    // Guest house and kiddie pool
    [-24, 21], [-24.8, 35.6], [-20.6, 38], [-13.4, 38.3], [-5, 37.6], [-3.4, 34.6], [4.6, 22.8], [2, 34.6], [-4.4, 21.8],
    // Event hall and private pool
    [7.4, -8.4], [22.6, -8.4], [22.4, 0.6], [9.4, 0.9],
  ];
  const palms = spots.map(([x, z]) => p(x, z));
  if (detail > 1) for (const [x, z] of [[-18.6, -25], [2.8, -36], [3.2, -28], [22.5, 22.2], [-23.6, 28], [22.4, 38]]) palms.push(p(x, z));
  // The lawn at the far corner, then hedgerows and woods beyond the fields.
  const trees = [p(9.4, 32.4, 0.5), p(12.4, 35.2, 0.56), p(17.6, 33.6, 0.5), p(20, 36, 0.52), p(-28.6, -48, 0.9), p(-33, -49, 1.1), p(35, -54, 1), p(18, -54, 0.8), p(38, -48, 0.9), p(-36, 20, 0.9), p(-37.5, 23.5, 1.1), p(-37, 41, 1), p(28, 47, 0.9)];
  const belt = detail > 1 ? 96 : 48;
  for (let i = 0; i < belt; i++) {
    const a = (i / belt) * Math.PI * 2;
    const k = 1 + rnd() * 0.3;
    trees.push(p(Math.cos(a) * 98 * k, Math.sin(a) * 100 * k, 1.5 + rnd() * 1.1));
  }
  for (let i = 0; i < (detail > 1 ? 18 : 8); i++) {
    const a = rnd() * Math.PI * 2;
    palms.push(p(Math.cos(a) * (86 + rnd() * 16), Math.sin(a) * (88 + rnd() * 16), 1.2 + rnd() * 0.5));
  }
  return { palms, trees };
}

/** Flat farmland that starts to roll beyond the tree line. */
export function terrainGeometry(detail: 1 | 2) {
  const n = detail > 1 ? 110 : 70;
  const g = new THREE.PlaneGeometry(420, 420, n, n);
  g.rotateX(-Math.PI / 2);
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
    const out = Math.max(0, Math.hypot(x, z) / 105 - 1);
    const hill = Math.min(1, out * 1.6) * (3 + 2.4 * Math.sin(x * 0.045 + 1) * Math.cos(z * 0.05));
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
    for (let k = 0; k < 4; k++) g.push(m.toNonIndexed().rotateY((k * Math.PI) / 2));
  }
  return mergeGeometries(g)!;
}

/** Soft grounding shadows: [x, z, width, depth]. */
export const CONTACTS: [number, number, number, number][] = [
  ...(["reception", "function-room", "event-hall", "guest-house", "pool-house", "shed", "hut"] as const).map((id): [number, number, number, number] => {
    const b = building(id);
    return [b.center[0] + 0.6, b.center[1] - 0.6, b.roof[0] * 1.35, b.roof[1] * 1.35];
  }),
  [COTTAGES.x, COTTAGES.from + 13.8, 8, 38],
  [GATE.center[0], GATE.center[1], 11, 4],
];
