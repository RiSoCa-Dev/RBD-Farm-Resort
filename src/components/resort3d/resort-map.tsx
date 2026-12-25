import { ADULT_POOL, BRIDGE, BUILDINGS, COTTAGES, FACILITIES, FISH_POND, GATE, GAZEBO, KIDDIE_POOL, KIDS_POOL, LANDMARKS, OUTSIDE_PARKING, PARKING_BAYS, PATHS, PRIVATE_POOL, ROAD, WALL, facilityLayout, type Building, type FacilitySlug, type PoolShape } from "@/lib/resort-layout";

/** Rounded-rectangle outline as an SVG path. */
const rect = (cx: number, cz: number, w: number, d: number, r: number) =>
  `M${cx - w / 2 + r} ${cz - d / 2}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${d - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${-(w - 2 * r)}a${r} ${r} 0 0 1 ${-r} ${-r}v${-(d - 2 * r)}a${r} ${r} 0 0 1 ${r} ${-r}z`;

/** Smooth line through the path points (Catmull-Rom as Bézier curves). */
const line = (p: [number, number][]) =>
  p.slice(1).reduce((d, b, i) => {
    const a = p[i];
    const before = p[i - 1] ?? a;
    const after = p[i + 2] ?? b;
    return `${d}C${a[0] + (b[0] - before[0]) / 6} ${a[1] + (b[1] - before[1]) / 6} ${b[0] - (after[0] - a[0]) / 6} ${b[1] - (after[1] - a[1]) / 6} ${b[0]} ${b[1]}`;
  }, `M${p[0][0]} ${p[0][1]}`);

/** The road runs on past the drawn area on wide screens. */
const ROAD_LINE = line([[-260, -70], ...ROAD, [260, 70]]);

const straight = (p: [number, number][]) => `M${p.map((q) => q.join(" ")).join("L")}`;

function Pool({ shape, water = "#45c7cd" }: { shape: PoolShape; water?: string }) {
  const [x, z] = shape.center;
  const [hx, hz] = shape.half;
  return (
    <>
      <path d={rect(x, z, hx * 2 + 1, hz * 2 + 1, shape.radius + 0.5)} fill="#fbf7ec" />
      <path d={rect(x, z, hx * 2, hz * 2, shape.radius)} fill={water} />
      <g fill="none" stroke="#fff" strokeOpacity=".5" strokeWidth=".22" strokeLinecap="round">
        {[-0.55, 0.62].map((t) => (
          <path key={t} d={`M${x - Math.min(hx * 0.6, 2.7)} ${z + hz * t}q.45-.5.9 0t.9 0 .9 0 .9 0`} />
        ))}
      </g>
    </>
  );
}

function shade(hex: string, k: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${[16, 8, 0].map((s) => Math.min(255, Math.round(((n >> s) & 255) * k))).join(" ")})`;
}

/** Hipped roof seen from above, lit from the west like the 3D view. */
function Roof({ center, roof: [w, d], color }: Pick<Building, "center" | "roof" | "color">) {
  const [x, y] = [w / 2, d / 2];
  const rx = Math.max(0.2, x - Math.min(x, y));
  const ry = Math.max(0.2, y - Math.min(x, y));
  return (
    <g transform={`translate(${center[0]} ${center[1]})`}>
      <rect x={-x + 0.5} y={-y + 0.7} width={w} height={d} fill="#0a1713" opacity=".22" />
      <path d={`M${-x} ${y}L${x} ${y}L${rx} ${ry}L${-rx} ${ry}z`} fill={shade(color, 1.08)} />
      <path d={`M${-x} ${-y}L${x} ${-y}L${rx} ${-ry}L${-rx} ${-ry}z`} fill={shade(color, 0.82)} />
      <path d={`M${-x} ${-y}L${-rx} ${-ry}L${-rx} ${ry}L${-x} ${y}z`} fill={shade(color, 1.2)} />
      <path d={`M${x} ${-y}L${rx} ${-ry}L${rx} ${ry}L${x} ${y}z`} fill={shade(color, 0.7)} />
    </g>
  );
}

function Tree({ x, z, r = 1.3 }: { x: number; z: number; r?: number }) {
  return (
    <g>
      <circle cx={x + 0.3} cy={z + 0.35} r={r} fill="#0a1713" opacity=".18" />
      <circle cx={x} cy={z} r={r} fill="#2d6b4b" />
      <circle cx={x - r * 0.25} cy={z - r * 0.28} r={r * 0.62} fill="#448a5c" />
      <circle cx={x - r * 0.35} cy={z - r * 0.4} r={r * 0.28} fill="#6faa6d" />
    </g>
  );
}

const TREES: [number, number, number?][] = [
  [-13.2, -22.6], [-9, -22.5], [-4.6, -22.6], [-0.6, -22.6], [1.4, -18], [1.4, -14.4], [-16.6, -17.4], [-16.4, -13],
  [-16.2, 19.2], [-12.6, 19.3], [-9, 19.2], [-5.4, 19.3], [-1.8, 19.2], [-24.2, 20.4], [-24.4, 37.4, 1.1], [-19, 38, 1.1], [-12, 38.2, 1.1], [-5.4, 37.8, 1.1], [3.4, 23, 1.1],
  [9.4, 32.4, 1.6], [12.4, 35.4, 1.7], [17.6, 33.4, 1.6], [20.2, 36, 1.5], [22, 1.8, 1], [-15.4, -45, 1.2], [-3.2, -44.6, 1.1], [-31, 6, 1.6], [-33, 30, 1.8], [30, -20, 1.6], [31, 24, 1.8],
];

const roofs = (...ids: Building["id"][]) => ids.map((id) => <Roof key={id} {...BUILDINGS.find((b) => b.id === id)!} />);

const ART: Record<FacilitySlug, React.ReactNode> = {
  "public-pool": (
    <>
      <path d={rect(...facilityLayout("public-pool")!.center, 18.8, 28.4, 0.6)} fill="#e9dfc9" />
      <Pool shape={KIDS_POOL} />
      <Pool shape={ADULT_POOL} />
      <rect x={BRIDGE.center[0] - BRIDGE.length / 2} y={BRIDGE.center[1] - 1.1} width={BRIDGE.length} height="2.2" rx=".3" fill="#a9713f" stroke="#573b28" strokeWidth=".25" />
      {[-7, -3.7, 2.9, 6.2, 9.5, 12.8].map((z, i) => (
        <circle key={z} cx={-17.2} cy={z} r="1.05" fill={i % 3 === 1 ? "#d9bd82" : "#fff"} stroke="#0a1713" strokeOpacity=".15" strokeWidth=".15" />
      ))}
    </>
  ),
  "private-pool": (
    <>
      <path d={rect(...facilityLayout("private-pool")!.center, 14.4, 7.4, 0.4)} fill="#e9dfc9" />
      <Pool shape={PRIVATE_POOL} />
      {roofs("pool-house")}
    </>
  ),
  events: (
    <>
      <path d={rect(15.9, -10.2, 15.6, 5, 0.3)} fill="#e5dac4" />
      {[11.5, 20.3].map((x) => (
        <circle key={x} cx={x} cy={-9.6} r="1" fill="#fff" stroke="#cbb994" strokeWidth=".3" />
      ))}
      {roofs("function-room", "event-hall")}
    </>
  ),
  room: roofs("guest-house"),
  fishpond: (
    <>
      <Pool shape={FISH_POND} water="#1b5c50" />
      <rect x={GAZEBO.center[0] - 0.6} y={FISH_POND.center[1] - FISH_POND.half[1] - 0.4} width="1.2" height="4" fill="#b0865c" />
      <Roof center={GAZEBO.center} roof={[4.4, 4.4]} color="#8a93a6" />
      {[[12, 15.6, "#e2703a"], [16.4, 17, "#f3ede0"], [17.4, 14.6, "#d9892f"], [13.6, 18.4, "#e2703a"]].map(([x, z, c]) => (
        <path key={String(x)} d={`M${x} ${z}q.8-.6 1.5 0q-.7.6-1.5 0l-.6-.4v.8z`} fill={String(c)} />
      ))}
    </>
  ),
  parking: (
    <>
      <path d={rect(...facilityLayout("parking")!.center, 17.2, 17.4, 0.4)} fill="#a9a498" />
      <g stroke="#fbf7ec" strokeWidth=".18">
        {[-1, 1].flatMap((s) =>
          Array.from({ length: PARKING_BAYS.count + 1 }, (_, i) => {
            const x = facilityLayout("parking")!.center[0] + s * PARKING_BAYS.half;
            return <path key={`${s}${i}`} d={`M${x} ${PARKING_BAYS.from + i * PARKING_BAYS.step}h${-s * PARKING_BAYS.depth}`} />;
          }),
        )}
      </g>
      {([[-1, 0, "#fff"], [-1, 1, "#e9e6df"], [-1, 4, "#a51f22"], [1, 2, "#d6d8d6"], [1, 4, "#1f4d3e"]] as const).map(([s, i, c]) => (
        <rect key={`${s}${i}`} x={facilityLayout("parking")!.center[0] + s * (PARKING_BAYS.half - PARKING_BAYS.depth / 2) - 1.9} y={PARKING_BAYS.from + (i + 0.5) * PARKING_BAYS.step - 0.85} width="3.8" height="1.7" rx=".55" fill={c} />
      ))}
    </>
  ),
};

/** Where each label sits, so it doesn't hide the drawing underneath. */
const LABEL_Z: Record<FacilitySlug, number> = { "public-pool": 1.5, "private-pool": -3.2, events: -18.6, room: 28, fishpond: 12.4, parking: -31.6 };

/** Landmarks named on the map; the gate has its own sign. */
const NAMES = LANDMARKS.filter((l) => l.id !== "gate");

/**
 * Simplified top-down map, drawn from the same layout file as the 3D scene.
 * Works without WebGL and doubles as the fallback view.
 */
export function ResortMap({ selected, onSelect, className }: { selected: FacilitySlug | null; onSelect: (slug: FacilitySlug) => void; className?: string }) {
  const o = OUTSIDE_PARKING;
  return (
    <svg viewBox="-28.5 -55 54.5 97" className={className} role="group" aria-label="Map of the resort" preserveAspectRatio="xMidYMid meet">
      <defs>
        <pattern id="crop-rows" width="2" height="2" patternUnits="userSpaceOnUse" patternTransform="rotate(6)">
          <rect width="2" height="2" fill="#6f9a5c" />
          <rect width=".9" height="2" fill="#649052" />
        </pattern>
      </defs>
      <rect x="-150" y="-120" width="300" height="260" fill="url(#crop-rows)" />
      <path d={line([[-20.6, -52], [-22, -44], [-25.5, -14], [-30.5, 24], [-33, 60]])} fill="none" stroke="#b39a72" strokeWidth="2.4" />
      <path d={ROAD_LINE} fill="none" stroke="#77736a" strokeWidth="6" />
      <path d={ROAD_LINE} fill="none" stroke="#efe7d2" strokeWidth=".2" strokeDasharray="2 2.5" />
      <path d={`${straight([...WALL, WALL[0]])}z`} fill="#7fab68" />
      <path d={`M${GATE.center[0]} -48V-38`} stroke="#a9a498" strokeWidth="5.6" />
      <g transform={`translate(${o.center[0]} ${o.center[1]}) rotate(${(-o.angle * 180) / Math.PI})`}>
        <rect x={(-o.count * o.step) / 2 - 0.4} y={-o.depth / 2 - 0.3} width={o.count * o.step + 0.8} height={o.depth + 0.6} fill="#a9a498" />
        {Array.from({ length: o.count + 1 }, (_, i) => (
          <path key={i} d={`M${(i - o.count / 2) * o.step} ${-o.depth / 2}v${o.depth}`} stroke="#fbf7ec" strokeWidth=".18" />
        ))}
      </g>
      <g fill="none" stroke="#e6d9b8" strokeLinecap="round">
        {PATHS.map((p, i) => (
          <path key={i} d={line(p.points)} strokeWidth={p.width} />
        ))}
      </g>
      <path d={straight(WALL)} fill="none" stroke="#fdfaf2" strokeWidth=".55" strokeLinejoin="round" />
      {roofs("reception", "shed", "hut")}
      <path d={rect(KIDDIE_POOL.center[0], KIDDIE_POOL.center[1], 7.6, 7.4, 0.5)} fill="#e9dfc9" />
      <Pool shape={KIDDIE_POOL} />
      <circle cx={KIDDIE_POOL.center[0]} cy={KIDDIE_POOL.center[1] - 0.5} r="1.15" fill="#d8322b" />
      {[[-0.5, -0.3], [0.4, -0.5], [0, 0.4], [0.6, 0.3]].map(([dx, dz]) => (
        <circle key={dx} cx={KIDDIE_POOL.center[0] + dx} cy={KIDDIE_POOL.center[1] - 0.5 + dz} r=".17" fill="#fff" />
      ))}
      {Array.from({ length: COTTAGES.count }, (_, i) => {
        const y = COTTAGES.from + i * COTTAGES.step;
        const [w, d] = COTTAGES.size;
        return (
          <g key={i}>
            <rect x={COTTAGES.x - w / 2} y={y - d / 2} width={w} height={d / 2} fill="#8f5335" />
            <rect x={COTTAGES.x - w / 2} y={y} width={w} height={d / 2} fill="#b06a45" />
          </g>
        );
      })}
      {TREES.map(([x, z, r]) => (
        <Tree key={`${x},${z}`} x={x} z={z} r={r} />
      ))}
      <g>
        <rect x={GATE.center[0] - GATE.width / 2 - 0.9} y={GATE.center[1] - 1.2} width={GATE.width + 1.8} height="2.4" rx=".5" fill="#123d30" />
        <text x={GATE.center[0]} y={GATE.center[1] + 0.62} textAnchor="middle" fontSize="1.75" fontWeight="600" fill="#ecd7a6">Gate</text>
      </g>
      {FACILITIES.map((x) => {
        const on = selected === x.slug;
        const width = x.label.length * 1.13 + 2.6;
        const [cx, cz] = x.center;
        const ly = LABEL_Z[x.slug];
        return (
          <g
            key={x.slug}
            role="button"
            tabIndex={0}
            aria-pressed={on}
            aria-label={x.label}
            className="group cursor-pointer outline-none"
            onClick={() => onSelect(x.slug)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onSelect(x.slug);
              }
            }}
          >
            <path d={rect(cx, cz, x.size[0] + 0.6, x.size[1] + 0.6, 0.8)} fill="transparent" stroke={on ? "#f3dca8" : "transparent"} strokeWidth=".6" className="group-focus-visible:stroke-champagne" />
            {ART[x.slug]}
            <rect x={cx - width / 2} y={ly - 1.7} width={width} height="3.4" rx="1.7" fill={on ? "#d9bd82" : "#0a1713"} fillOpacity={on ? 1 : 0.84} />
            <text x={cx} y={ly + 0.7} textAnchor="middle" fontSize="2.05" fontWeight="600" fill={on ? "#0a1713" : "#f6f4ec"}>{x.label}</text>
          </g>
        );
      })}
      <g pointerEvents="none" fontSize="1.7" fontWeight="600" textAnchor="middle" fill="#fff" stroke="#0a1713" strokeOpacity=".72" strokeWidth=".55" paintOrder="stroke" strokeLinejoin="round">
        {NAMES.map((l) => (
          <text key={l.id} transform={`translate(${l.at[0]} ${l.at[1] + 0.6})${l.id === "cottages" ? " rotate(-90)" : l.id === "outside-parking" ? ` rotate(${(-o.angle * 180) / Math.PI})` : ""}${l.id === "kiddie-pool" ? " translate(0 3.2)" : ""}`}>{l.label}</text>
        ))}
      </g>
    </svg>
  );
}
