"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { CameraControls, CameraControlsImpl, PerformanceMonitor } from "@react-three/drei";
import { FACILITIES, FISH_POND, GATE, LANDMARKS, OVERVIEW, POOLS, viewPosition, type FacilitySlug } from "@/lib/resort-layout";
import { CONTACTS, buildResort, flatShape, hillsGeometry, palmGeometry, planting, poolOutline, terrainGeometry, treeGeometry, type Plant } from "./model";
import { SUN, createMaterials, highlightMaterial, skyMaterial, uTime, waterMaterial } from "./materials";
import { createTextures } from "./textures";
import type { QualityTier } from "./quality";

export interface StageProps {
  tier: QualityTier;
  selected: FacilitySlug | null;
  onSelect: (slug: FacilitySlug | null) => void;
  /** "hero" leaves vertical swipes and the mouse wheel to the page; "explore" takes every gesture. */
  mode: "hero" | "explore";
  /** Pause all rendering (off screen, hidden tab). */
  paused: boolean;
  reducedMotion: boolean;
  /** Increments when the visitor asks for the default view again. */
  resetKey: number;
  /** Zoom buttons: positive moves closer. */
  zoom: { id: number; by: number };
  onReady: () => void;
  /** Share of the canvas covered by an open panel, so the facility is framed in the free part. */
  inset: { bottom: number; right: number };
  /** Elements to keep pinned above each facility. They live outside the canvas as real buttons. */
  tags?: React.RefObject<Partial<Record<string, HTMLElement | null>>>;
}

/** Everything heavy is created once and disposed with the scene. */
function useResort(tier: QualityTier) {
  const resort = useMemo(() => {
    const detail = tier === "low" ? 1 : 2;
    const rich = tier === "high";
    const textures = createTextures(tier === "low" ? 256 : 512);
    const materials = createMaterials(textures, rich);
    return {
      detail: detail as 1 | 2,
      materials,
      textures,
      parts: buildResort(detail),
      palms: [palmGeometry(3), palmGeometry(9)],
      trees: [treeGeometry(5, tier === "low" ? 70 : 130), treeGeometry(12, tier === "low" ? 70 : 130)],
      plants: planting(detail),
      terrain: terrainGeometry(detail),
      hills: hillsGeometry(),
      water: [...POOLS, FISH_POND].map((p) => ({
        geometry: flatShape(poolOutline(p, 0.03), 0.06),
        material: waterMaterial(p === FISH_POND ? "pond" : "pool", p, rich),
      })),
    };
  }, [tier]);
  useEffect(
    () => () => {
      Object.values(resort.textures).forEach((t) => t.dispose());
      Object.values(resort.materials.surfaces).forEach((m) => m.dispose());
      resort.parts.forEach((p) => p.geometry.dispose());
      [resort.terrain, resort.hills, ...resort.water.map((w) => w.geometry)].forEach((g) => g.dispose());
      [...resort.palms, ...resort.trees].forEach((t) => (t.trunk.dispose(), t.crown.dispose()));
    },
    [resort],
  );
  return resort;
}

function Plants({ plants, geometry, crown, trunk, shadows }: { plants: Plant[]; geometry: { trunk: THREE.BufferGeometry; crown: THREE.BufferGeometry }; crown: THREE.Material; trunk: THREE.Material; shadows: boolean }) {
  const a = useRef<THREE.InstancedMesh>(null);
  const b = useRef<THREE.InstancedMesh>(null);
  const depth = useMemo(() => {
    const m = crown as THREE.MeshStandardMaterial;
    return new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: m.map, alphaTest: 0.42, side: THREE.DoubleSide });
  }, [crown]);
  useLayoutEffect(() => {
    const o = new THREE.Object3D();
    const c = new THREE.Color();
    plants.forEach((p, i) => {
      o.position.set(p.x, -0.03, p.z);
      o.rotation.set(0, p.r, 0);
      o.scale.setScalar(p.s);
      o.updateMatrix();
      const v = 0.86 + ((i * 37) % 100) / 360;
      for (const mesh of [a.current!, b.current!]) mesh.setMatrixAt(i, o.matrix);
      b.current!.setColorAt(i, c.setRGB(v * (0.94 + ((i * 53) % 10) / 70), v, v * 0.9));
    });
    for (const mesh of [a.current!, b.current!]) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
    if (b.current!.instanceColor) b.current!.instanceColor.needsUpdate = true;
  }, [plants]);
  return (
    <>
      <instancedMesh ref={a} args={[geometry.trunk, trunk, plants.length]} castShadow={shadows} receiveShadow={shadows} raycast={() => null} />
      <instancedMesh ref={b} args={[geometry.crown, crown, plants.length]} castShadow={shadows} customDepthMaterial={depth} raycast={() => null} />
    </>
  );
}

/** Koi gliding just under the surface of the pond. */
function Koi({ count, still }: { count: number; still: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const geometry = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(0.34, 0);
    s.quadraticCurveTo(0.12, 0.13, -0.18, 0.03);
    s.lineTo(-0.36, 0.13);
    s.lineTo(-0.3, 0);
    s.lineTo(-0.36, -0.13);
    s.lineTo(-0.18, -0.03);
    s.quadraticCurveTo(0.12, -0.13, 0.34, 0);
    const g = new THREE.ShapeGeometry(s, 5);
    g.rotateX(-Math.PI / 2);
    return g;
  }, []);
  useLayoutEffect(() => {
    const colors = ["#e2703a", "#f3ede0", "#d9892f", "#f0b98a", "#c94f2b"].map((c) => new THREE.Color(c));
    for (let i = 0; i < count; i++) ref.current!.setColorAt(i, colors[i % colors.length]);
  }, [count]);
  const o = useMemo(() => new THREE.Object3D(), []);
  const place = (time: number) => {
    for (let i = 0; i < count; i++) {
      const dir = i % 2 ? 1 : -1;
      const a = dir * time * (0.12 + (i % 5) * 0.022) + i * 2.4;
      const r = 1.3 + (i % 4) * 0.75 + Math.sin(time * 0.3 + i) * 0.3;
      o.position.set(FISH_POND.center[0] + Math.cos(a) * r, 0.075, FISH_POND.center[1] + 3.6 + Math.sin(a) * r * 1.25);
      o.rotation.y = -a - (dir * Math.PI) / 2 + Math.sin(time * 5 + i * 2) * 0.13;
      o.scale.setScalar(1.25 + (i % 3) * 0.3);
      o.updateMatrix();
      ref.current!.setMatrixAt(i, o.matrix);
    }
    ref.current!.instanceMatrix.needsUpdate = true;
  };
  useFrame(() => place(still ? 4 : uTime.value));
  return (
    <instancedMesh ref={ref} args={[geometry, undefined, count]} frustumCulled={false} raycast={() => null}>
      <meshBasicMaterial transparent opacity={0.72} depthWrite={false} />
    </instancedMesh>
  );
}

function Highlight({ slug, still }: { slug: FacilitySlug | null; still: boolean }) {
  const material = useMemo(() => highlightMaterial(), []);
  const mesh = useRef<THREE.Mesh>(null);
  const invalidate = useThree((s) => s.invalidate);
  const last = useRef<FacilitySlug | null>(null);
  useEffect(() => {
    if (slug) last.current = slug;
    invalidate();
  }, [slug, invalidate]);
  useFrame((_, dt) => {
    const f = FACILITIES.find((x) => x.slug === (slug ?? last.current));
    if (!f || !mesh.current) return;
    const u = material.uniforms;
    const goal = slug ? 1 : 0;
    u.uOpacity.value = still ? goal : THREE.MathUtils.damp(u.uOpacity.value, goal, 5, Math.min(dt, 0.1));
    u.uSize.value.set(f.size[0], f.size[1]);
    mesh.current.position.set(f.center[0], 0.3, f.center[1]);
    mesh.current.visible = u.uOpacity.value > 0.01;
  });
  return (
    <mesh ref={mesh} material={material} visible={false} raycast={() => null} frustumCulled={false}>
      <planeGeometry args={[1, 1]} onUpdate={(g) => { if (!g.userData.flat) { g.rotateX(-Math.PI / 2); g.userData.flat = true; } }} />
    </mesh>
  );
}

function Resort({ tier, selected, onSelect, reducedMotion }: Pick<StageProps, "tier" | "selected" | "onSelect" | "reducedMotion">) {
  const r = useResort(tier);
  const shadows = tier !== "low";
  const { gl, scene } = useThree();
  const [hovered, setHovered] = useState<FacilitySlug | null>(null);

  // Sky reflections are baked once into a small environment map.
  const sky = useMemo(() => skyMaterial(tier !== "low"), [tier]);
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const s = new THREE.Scene();
    s.add(new THREE.Mesh(new THREE.SphereGeometry(50, 24, 16), skyMaterial(false)));
    const target = pmrem.fromScene(s, 0.02);
     
    scene.environment = target.texture;
    scene.environmentIntensity = 0.62;
    return () => {
      scene.environment = null;
      target.dispose();
      pmrem.dispose();
    };
  }, [gl, scene]);

  // Nothing that casts a shadow moves far, so the shadow map is rendered once.
  useEffect(() => {
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;
  }, [gl, r]);

  useEffect(() => {
    document.body.style.cursor = hovered ? "pointer" : "";
    return () => {
      document.body.style.cursor = "";
    };
  }, [hovered]);

  const half = (list: Plant[], k: number) => list.filter((_, i) => i % 2 === k);
  const groups = useMemo(() => ({ palms: [half(r.plants.palms, 0), half(r.plants.palms, 1)], trees: [half(r.plants.trees, 0), half(r.plants.trees, 1)] }), [r]);
  const tap = (slug: FacilitySlug) => (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 8) return; // a drag, not a tap
    e.stopPropagation();
    onSelect(slug);
  };

  return (
    <>
      <mesh material={sky} raycast={() => null} frustumCulled={false}>
        <sphereGeometry args={[400, 32, 20]} />
      </mesh>
      <hemisphereLight args={["#cfe6ee", "#6d7547", 0.75]} />
      <directionalLight
        position={[SUN.x * 90, SUN.y * 90, SUN.z * 90]}
        intensity={3.3}
        color="#ffdfae"
        castShadow={shadows}
        shadow-mapSize={tier === "high" ? [4096, 4096] : [2048, 2048]}
        shadow-camera-left={-62}
        shadow-camera-right={62}
        shadow-camera-top={56}
        shadow-camera-bottom={-56}
        shadow-camera-near={1}
        shadow-camera-far={190}
        shadow-bias={-0.0004}
        shadow-normalBias={0.05}
        shadow-radius={3}
      />
      <mesh geometry={r.terrain} material={r.materials.surfaces.grass} receiveShadow={shadows} raycast={() => null} />
      <mesh geometry={r.hills} material={r.materials.hills} raycast={() => null} />
      {r.parts.map((p) => (
        <mesh key={p.surface} geometry={p.geometry} material={r.materials.surfaces[p.surface]} castShadow={shadows && p.surface !== "glow" && p.surface !== "glass"} receiveShadow={shadows} raycast={() => null} />
      ))}
      {r.water.map((w, i) => (
        <mesh key={i} geometry={w.geometry} material={w.material} receiveShadow={shadows} raycast={() => null} />
      ))}
      {!shadows
        ? CONTACTS.map(([x, z, w, d]) => (
            <mesh key={`${x},${z}`} position={[x, 0.01, z]} rotation={[-Math.PI / 2, 0, 0]} material={r.materials.contact} raycast={() => null}>
              <planeGeometry args={[w, d]} />
            </mesh>
          ))
        : null}
      <Koi count={tier === "low" ? 8 : 14} still={reducedMotion} />
      {[0, 1].map((k) => (
        <Plants key={`p${k}`} plants={groups.palms[k]} geometry={r.palms[k]} crown={r.materials.palm} trunk={r.materials.trunk} shadows={shadows} />
      ))}
      {[0, 1].map((k) => (
        <Plants key={`t${k}`} plants={groups.trees[k]} geometry={r.trees[k]} crown={r.materials.tree} trunk={r.materials.trunk} shadows={shadows} />
      ))}
      {[0.1, -0.1].map((dz) => (
        <mesh key={dz} position={[GATE.center[0], 4.95, GATE.center[1] + dz * 1.8]} rotation={[0, dz > 0 ? 0 : Math.PI, 0]} material={r.materials.sign} raycast={() => null}>
          <planeGeometry args={[GATE.width - 0.9, 0.86]} />
        </mesh>
      ))}
      <Highlight slug={selected ?? hovered} still={reducedMotion} />
      {FACILITIES.map((f) => (
        <group key={f.slug} position={[f.center[0], 0, f.center[1]]}>
          <mesh position={[0, f.height / 2, 0]} onClick={tap(f.slug)} onPointerOver={(e) => { e.stopPropagation(); if (e.pointerType === "mouse") setHovered(f.slug); }} onPointerOut={() => setHovered(null)}>
            <boxGeometry args={[f.size[0], f.height, f.size[1]]} />
            <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
          </mesh>
        </group>
      ))}
    </>
  );
}

const TAGS = [
  ...FACILITIES.map((f) => ({ id: f.slug as string, label: f.label, at: f.tag ?? f.center, y: f.height + 1.2, main: true })),
  ...LANDMARKS.map((l) => ({ ...l, main: false })),
];

/**
 * Moves the HTML tags with the camera without re-rendering React. Facilities
 * always show; landmark names give way when they would overlap another tag.
 */
function Tags({ tags }: { tags: NonNullable<StageProps["tags"]> }) {
  const v = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera, size }) => {
    const taken: [number, number, number][] = [];
    for (const t of TAGS) {
      const el = tags.current?.[t.id];
      if (!el) continue;
      v.set(t.at[0], t.y, t.at[1]).project(camera);
      const px = ((v.x + 1) / 2) * size.width;
      const y = ((1 - v.y) / 2) * size.height;
      // Keep the whole tag on screen when its building is near the edge.
      const half = t.label.length * 3.8 + (t.main ? 20 : 8);
      const x = Math.min(size.width - half, Math.max(half, px));
      let visible = v.z < 1 && px > -60 && px < size.width + 60 && y > 0 && y < size.height;
      if (visible && !t.main) visible = px === x && !taken.some(([ox, oy, oh]) => Math.abs(ox - x) < oh + half + 4 && Math.abs(oy - y) < 38);
      if (visible) taken.push([x, y, half]);
      el.style.visibility = visible ? "visible" : "hidden";
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -100%)`;
    }
  });
  return null;
}

const { ACTION } = CameraControlsImpl;

function Rig({ selected, mode, reducedMotion, resetKey, zoom, inset }: Pick<StageProps, "selected" | "mode" | "reducedMotion" | "resetKey" | "zoom" | "inset">) {
  const controls = useRef<CameraControls>(null);
  const { size, camera, invalidate } = useThree();
  const first = useRef(true);
  const aspect = size.width / Math.max(1, size.height);

  useLayoutEffect(() => {
    // Tall phone screens get a wider lens so the resort is not lost in the distance.
    const cam = camera as THREE.PerspectiveCamera;
     
    cam.fov = aspect < 0.9 ? 42 : 32;
    cam.updateProjectionMatrix();
  }, [aspect, camera]);

  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    c.mouseButtons.left = ACTION.ROTATE;
    c.mouseButtons.right = ACTION.NONE;
    c.mouseButtons.middle = ACTION.NONE;
    c.mouseButtons.wheel = mode === "explore" ? ACTION.DOLLY : ACTION.NONE;
    c.touches.one = ACTION.TOUCH_ROTATE;
    c.touches.two = mode === "explore" ? ACTION.TOUCH_DOLLY_TRUCK : ACTION.TOUCH_DOLLY;
    c.touches.three = ACTION.NONE;
    c.setBoundary(new THREE.Box3(new THREE.Vector3(-25, 0, -44), new THREE.Vector3(23, 4, 39)));
  }, [mode]);

  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    const f = FACILITIES.find((x) => x.slug === selected);
    const tan = Math.tan(((camera as THREE.PerspectiveCamera).fov * Math.PI) / 360);
    const freeAspect = (size.width * (1 - inset.right)) / Math.max(1, size.height * (1 - inset.bottom));
    let target: [number, number, number];
    let view: { azimuth: number; elevation: number; distance: number };
    if (f) {
      target = [f.center[0], f.view.lookY ?? 0.6, f.center[1]];
      // Portrait screens need more distance to keep the whole footprint in view.
      const fit = (Math.max(...f.size) * 1.12) / (2 * tan * Math.min(freeAspect, 1.7));
      view = { ...f.view, distance: Math.max(f.view.distance * 0.8, Math.min(fit, 80)) };
      const lift = view.distance * tan;
      // Shift the look-at point so the facility sits in the uncovered part of the screen.
      target = [target[0], target[1] - lift * inset.bottom * 0.62, target[2] + lift * inset.bottom * 0.55];
    } else {
      const tall = aspect < 0.9;
      target = [OVERVIEW.target[0], tall ? OVERVIEW.portrait.y : OVERVIEW.target[1], OVERVIEW.target[2]];
      // On phones the home page text covers the lower half, so the resort moves up.
      if (tall && mode === "hero") target = [target[0], target[1], target[2] + 17];
      const fit = (tall ? OVERVIEW.portrait.span : OVERVIEW.span) / (2 * tan * aspect);
      view = { azimuth: tall ? OVERVIEW.portrait.azimuth : OVERVIEW.azimuth, distance: THREE.MathUtils.clamp(fit, 70, 175), elevation: tall ? OVERVIEW.portrait.elevation : OVERVIEW.elevation };
    }
    const from = viewPosition(target, view);
    if (first.current && !reducedMotion) {
      // Opening move: settle down from a slightly higher, wider view.
      const start = viewPosition(target, { ...view, azimuth: view.azimuth + 22, elevation: view.elevation + 8, distance: view.distance * 1.16 });
      c.setLookAt(...start, ...target, false);
      c.smoothTime = 1.1;
    } else c.smoothTime = 0.55;
    c.setLookAt(...from, ...target, !reducedMotion);
    if (!f) c.saveState();
    first.current = false;
    invalidate();
  }, [selected, resetKey, aspect, reducedMotion, camera, invalidate, inset.bottom, inset.right, size.width, size.height, mode]);

  useEffect(() => {
    if (zoom.id) controls.current?.dolly(zoom.by, !reducedMotion);
    invalidate();
  }, [zoom, reducedMotion, invalidate]);

  return (
    <CameraControls
      ref={controls}
      makeDefault
      minDistance={14}
      maxDistance={180}
      minPolarAngle={THREE.MathUtils.degToRad(28)}
      maxPolarAngle={THREE.MathUtils.degToRad(83)}
      azimuthRotateSpeed={0.55}
      polarRotateSpeed={mode === "hero" ? 0.12 : 0.45}
      draggingSmoothTime={0.14}
      onStart={() => {
        if (controls.current) controls.current.smoothTime = 0.4;
      }}
    />
  );
}

/** Advances the shared clock and reports the first drawn frame. */
function Clock({ still, onReady }: { still: boolean; onReady: () => void }) {
  const frames = useRef(0);
  useFrame((_, dt) => {
    if (!still) uTime.value += Math.min(dt, 0.1);
    if (++frames.current === 2) onReady();
  });
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    // On-demand rendering still needs the first two frames.
    invalidate(3);
  }, [invalidate]);
  return null;
}

const MAX_DPR: Record<QualityTier, number> = { high: 2, medium: 1.6, low: 1.15 };

export default function ResortScene(props: StageProps) {
  const { tier, paused, reducedMotion, mode, onReady, onSelect } = props;
  const [dpr, setDpr] = useState(() => Math.min(typeof window === "undefined" ? 1 : window.devicePixelRatio, MAX_DPR[tier]));
  return (
    <Canvas
      shadows={tier === "low" ? false : "percentage"}
      dpr={dpr}
      frameloop={paused ? "never" : reducedMotion ? "demand" : "always"}
      camera={{ fov: 32, near: 1, far: 700, position: [30, 40, 70] }}
      gl={{ antialias: true, alpha: false, powerPreference: "high-performance", stencil: false }}
      style={{ touchAction: mode === "hero" ? "pan-y" : "none" }}
      onCreated={({ gl, scene, get }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 0.94;
        scene.fog = new THREE.Fog("#d3dccb", 150, 420);
        if (process.env.NODE_ENV !== "production") Object.assign(window, { __resort: get });
      }}
      onPointerMissed={(e) => {
        if (e.type === "click" && mode === "explore") onSelect(null);
      }}
    >
      <PerformanceMonitor
        bounds={() => [40, 58]}
        flipflops={3}
        onDecline={() => setDpr((d) => Math.max(0.75, d * 0.8))}
        onIncline={() => setDpr((d) => Math.min(MAX_DPR[tier], window.devicePixelRatio, d * 1.15))}
      />
      <Clock still={reducedMotion} onReady={onReady} />
      <Resort tier={tier} selected={props.selected} onSelect={onSelect} reducedMotion={reducedMotion} />
      {props.tags ? <Tags tags={props.tags} /> : null}
      <Rig {...props} />
    </Canvas>
  );
}
