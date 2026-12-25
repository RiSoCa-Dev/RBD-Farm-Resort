import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export type Surface = "grass" | "paving" | "wood" | "thatch" | "metalroof" | "crop" | "plaster" | "stone" | "fabric" | "metal" | "glass" | "glow" | "paint" | "leaves" | "blossom";

type Vec3 = [number, number, number];
interface Placement {
  at?: Vec3;
  rot?: Vec3;
  scale?: Vec3 | number;
  color?: string;
  /** Texture repeats per metre for this part. */
  tile?: number;
  /** Keep the geometry's own UVs instead of projecting from world space. */
  keepUv?: boolean;
}

const TILE: Partial<Record<Surface, number>> = { grass: 0.22, paving: 0.42, wood: 0.55, thatch: 0.45, metalroof: 0.4, crop: 0.12, plaster: 0.4, stone: 0.6 };

/**
 * Collects primitives and merges them into one mesh per surface, so the whole
 * resort renders in a handful of draw calls. Colours are stored per vertex and
 * textures are projected from world space, so every part stays to scale.
 */
export class Kit {
  private parts = new Map<Surface, THREE.BufferGeometry[]>();
  private origin = new THREE.Matrix4();

  /** Runs `build` with a local coordinate system. */
  group(at: Vec3, rotY: number, build: () => void) {
    const saved = this.origin.clone();
    this.origin.multiply(new THREE.Matrix4().makeRotationY(rotY).setPosition(...at));
    build();
    this.origin.copy(saved);
  }

  add(surface: Surface, geometry: THREE.BufferGeometry, p: Placement = {}) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    geometry.dispose();
    const scale = typeof p.scale === "number" ? ([p.scale, p.scale, p.scale] as Vec3) : (p.scale ?? [1, 1, 1]);
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(...(p.at ?? [0, 0, 0])),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...(p.rot ?? [0, 0, 0]))),
      new THREE.Vector3(...scale),
    );
    g.applyMatrix4(m.premultiply(this.origin));
    const pos = g.getAttribute("position");
    const nor = g.getAttribute("normal");
    if (!p.keepUv) {
      const k = p.tile ?? TILE[surface] ?? 1;
      const uv = new Float32Array(pos.count * 2);
      for (let i = 0; i < pos.count; i++) {
        const nx = Math.abs(nor.getX(i));
        const ny = Math.abs(nor.getY(i));
        const nz = Math.abs(nor.getZ(i));
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        if (ny >= nx && ny >= nz) uv.set([x * k, z * k], i * 2);
        else if (nx > nz) uv.set([z * k, y * k], i * 2);
        else uv.set([x * k, y * k], i * 2);
      }
      g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    }
    if (!g.getAttribute("color")) {
      const col = new THREE.Color(p.color ?? "#ffffff");
      const colors = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) colors.set([col.r, col.g, col.b], i * 3);
      g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    }
    for (const name of Object.keys(g.attributes)) if (!["position", "normal", "uv", "color"].includes(name)) g.deleteAttribute(name);
    const list = this.parts.get(surface) ?? [];
    list.push(g);
    this.parts.set(surface, list);
  }

  box(surface: Surface, size: Vec3, at: Vec3, color: string, opts: Omit<Placement, "at" | "color"> = {}) {
    this.add(surface, new THREE.BoxGeometry(...size), { ...opts, at, color });
  }

  cylinder(surface: Surface, rTop: number, rBottom: number, h: number, at: Vec3, color: string, opts: Omit<Placement, "at" | "color"> & { sides?: number } = {}) {
    this.add(surface, new THREE.CylinderGeometry(rTop, rBottom, h, opts.sides ?? 12), { ...opts, at, color });
  }

  /** Extrudes a flat outline upward from y0 to y1. Outline coordinates are [x, z]. */
  slab(surface: Surface, shape: THREE.Shape, y0: number, y1: number, color: string, opts: Omit<Placement, "at" | "color"> = {}) {
    const g = new THREE.ExtrudeGeometry(shape, { depth: y1 - y0, bevelEnabled: false, curveSegments: 20 });
    // Shapes are drawn in x/-z so faces wind outward after rotation.
    g.rotateX(-Math.PI / 2);
    this.add(surface, g, { ...opts, at: [0, y0, 0], color });
  }

  /** Flat ribbon following a smooth centre line. */
  ribbon(surface: Surface, points: [number, number][], width: number, y: number, color: string) {
    const curve = new THREE.CatmullRomCurve3(points.map(([x, z]) => new THREE.Vector3(x, 0, z)));
    const n = points.length * 8;
    const pos: number[] = [];
    const quad = (a: THREE.Vector3[], b: THREE.Vector3[]) => {
      for (const v of [a[0], a[1], b[0], b[0], a[1], b[1]]) pos.push(v.x, v.y, v.z);
    };
    let prev: THREE.Vector3[] | null = null;
    for (let i = 0; i <= n; i++) {
      const c = curve.getPoint(i / n);
      const t = curve.getTangent(i / n);
      const side = new THREE.Vector3(t.z, 0, -t.x).normalize().multiplyScalar(width / 2);
      const row = [c.clone().add(side).setY(y), c.clone().sub(side).setY(y)];
      if (prev) quad(prev, row);
      prev = row;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    if (g.getAttribute("normal").getY(0) < 0) {
      for (let i = 0; i < pos.length; i += 9) for (let k = 0; k < 3; k++) [pos[i + 3 + k], pos[i + 6 + k]] = [pos[i + 6 + k], pos[i + 3 + k]];
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.computeVertexNormals();
    }
    this.add(surface, g, { color });
  }

  /** Hipped roof with overhang; `ridge` is the length of the flat top line. */
  roof(surface: Surface, width: number, depth: number, h: number, ridge: number, at: Vec3, color: string, turn = false) {
    const [w, d] = turn ? [depth, width] : [width, depth];
    const x = w / 2;
    const z = d / 2;
    const r = ridge / 2;
    const A = [-x, 0, z], B = [x, 0, z], C = [x, 0, -z], D = [-x, 0, -z], E = [-r, h, 0], F = [r, h, 0];
    const tris = [A, B, F, A, F, E, C, D, E, C, E, F, B, C, F, D, A, E];
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(tris.flat(), 3));
    g.computeVertexNormals();
    // Courses must run parallel to the eaves: map v along the slope, u along the eave.
    const pos = g.getAttribute("position");
    const nor = g.getAttribute("normal");
    const uv: number[] = [];
    const slopeZ = Math.hypot(h, z) / h;
    const slopeX = Math.hypot(h, x - r) / h;
    for (let i = 0; i < pos.count; i++) {
      const front = Math.abs(nor.getZ(i)) > Math.abs(nor.getX(i));
      uv.push((front ? pos.getX(i) : pos.getZ(i)) * 0.4, pos.getY(i) * (front ? slopeZ : slopeX) * 0.4);
    }
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    this.add(surface, g, { at, rot: [0, turn ? Math.PI / 2 : 0, 0], color, keepUv: true });
  }

  /** Two-sided roof with the ridge along z (or along x with `turn`), with a little thickness at the eaves. */
  gable(surface: Surface, w: number, d: number, h: number, at: Vec3, color: string, turn = false) {
    const x = w / 2;
    const z = d / 2;
    const t = 0.16;
    const quad = (a: Vec3, b: Vec3, c: Vec3, e: Vec3) => [...a, ...b, ...c, ...a, ...c, ...e];
    const pos = [
      ...quad([x, 0, z], [x, 0, -z], [0, h, -z], [0, h, z]),
      ...quad([-x, 0, -z], [-x, 0, z], [0, h, z], [0, h, -z]),
      ...quad([x, -t, -z], [x, -t, z], [0, h - t, z], [0, h - t, -z]),
      ...quad([-x, -t, z], [-x, -t, -z], [0, h - t, -z], [0, h - t, z]),
      ...quad([x, -t, z], [x, -t, -z], [x, 0, -z], [x, 0, z]),
      ...quad([-x, -t, -z], [-x, -t, z], [-x, 0, z], [-x, 0, -z]),
      ...[1, -1].flatMap((s) => [...(s > 0 ? quad([-x, -t, z], [0, h - t, z], [0, h, z], [-x, 0, z]) : quad([-x, 0, -z], [0, h, -z], [0, h - t, -z], [-x, -t, -z])), ...(s > 0 ? quad([0, h - t, z], [x, -t, z], [x, 0, z], [0, h, z]) : quad([0, h, -z], [x, 0, -z], [x, -t, -z], [0, h - t, -z]))]),
    ];
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    const slope = Math.hypot(h, x) / h;
    const uv: number[] = [];
    for (let i = 0; i < pos.length; i += 3) uv.push(pos[i + 2] * 0.4, pos[i + 1] * slope * 0.4);
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    this.add(surface, g, { at, rot: [0, turn ? Math.PI / 2 : 0, 0], color, keepUv: true });
  }

  /** Leaf cards filling a box, used for hedges and planting beds. */
  hedge(size: Vec3, at: Vec3, color: string, rnd: () => number, density = 9, surface: "leaves" | "blossom" = "leaves") {
    const count = Math.max(6, Math.round((size[0] * size[1] + size[2] * size[1] + size[0] * size[2]) * density));
    for (let i = 0; i < count; i++) {
      const s = 0.55 + rnd() * 0.35;
      const g = new THREE.PlaneGeometry(s, s);
      const p = new THREE.Vector3((rnd() - 0.5) * size[0], (rnd() - 0.4) * size[1], (rnd() - 0.5) * size[2]);
      g.rotateZ(rnd() * 6.3);
      g.rotateX(-0.2 - rnd() * 1.1);
      g.rotateY(rnd() * 6.3);
      softNormals(g, new THREE.Vector3(p.x / size[0], 0.6 + p.y / size[1], p.z / size[2]));
      const c = new THREE.Color(color).multiplyScalar(0.7 + (p.y / size[1] + 0.5) * 0.5);
      this.add(surface, g, { at: [at[0] + p.x, at[1] + p.y, at[2] + p.z], color: `#${c.getHexString()}`, keepUv: true });
    }
  }

  build(): { surface: Surface; geometry: THREE.BufferGeometry }[] {
    return [...this.parts].map(([surface, list]) => {
      const geometry = mergeGeometries(list, false)!;
      list.forEach((g) => g.dispose());
      return { surface, geometry };
    });
  }
}

/** Points every normal of a leaf card outward, so foliage shades like a soft volume. */
export function softNormals(g: THREE.BufferGeometry, dir: THREE.Vector3) {
  const n = dir.clone().add(new THREE.Vector3(0, 0.25, 0)).normalize();
  const a = g.getAttribute("normal");
  for (let i = 0; i < a.count; i++) a.setXYZ(i, n.x, n.y, n.z);
}
