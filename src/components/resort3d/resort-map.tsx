import { FACILITIES, GATE, PATHS, POND, PRIVATE_POOL, PUBLIC_POOL, pondRadius, type FacilityLayout, type FacilitySlug, type PoolShape } from "@/lib/resort-layout";

/** Rounded-rectangle outline as an SVG path. */
const rect = (cx: number, cz: number, w: number, d: number, r: number) =>
  `M${cx - w / 2 + r} ${cz - d / 2}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${d - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${-(w - 2 * r)}a${r} ${r} 0 0 1 ${-r} ${-r}v${-(d - 2 * r)}a${r} ${r} 0 0 1 ${r} ${-r}z`;

const pondPath = `M${Array.from({ length: 48 }, (_, i) => {
  const a = (i / 48) * Math.PI * 2;
  return `${(POND.center[0] + Math.cos(a) * pondRadius(a)).toFixed(2)} ${(POND.center[1] + Math.sin(a) * pondRadius(a)).toFixed(2)}`;
}).join("L")}z`;

/** Smooth line through the path points (Catmull-Rom as Bézier curves). */
const line = (p: [number, number][]) =>
  p.slice(1).reduce((d, b, i) => {
    const a = p[i];
    const before = p[i - 1] ?? a;
    const after = p[i + 2] ?? b;
    return `${d}C${a[0] + (b[0] - before[0]) / 6} ${a[1] + (b[1] - before[1]) / 6} ${b[0] - (after[0] - a[0]) / 6} ${b[1] - (after[1] - a[1]) / 6} ${b[0]} ${b[1]}`;
  }, `M${p[0][0]} ${p[0][1]}`);

function Pool({ shape }: { shape: PoolShape }) {
  const [x, z] = shape.center;
  return (
    <>
      <g fill="#fbf7ec">
        <path d={rect(x, z, shape.half[0] * 2 + 1, shape.half[1] * 2 + 1, shape.radius + 0.5)} />
        {shape.lobe ? <circle cx={shape.lobe.center[0]} cy={shape.lobe.center[1]} r={shape.lobe.radius + 0.5} /> : null}
      </g>
      <g fill="#45c7cd">
        <path d={rect(x, z, shape.half[0] * 2, shape.half[1] * 2, shape.radius)} />
        {shape.lobe ? <circle cx={shape.lobe.center[0]} cy={shape.lobe.center[1]} r={shape.lobe.radius} /> : null}
      </g>
      <g fill="none" stroke="#fff" strokeOpacity=".6" strokeWidth=".22" strokeLinecap="round">
        {[-0.4, 0.05, 0.5].map((t, i) => (
          <path key={t} d={`M${x - shape.half[0] * (0.62 - i * 0.12)} ${z + shape.half[1] * t}q.9-.7 1.8 0t1.8 0 1.8 0`} />
        ))}
      </g>
    </>
  );
}

function Roof({ f, w, d, rot = 0, ridge }: { f: FacilityLayout; w: number; d: number; rot?: number; ridge: number }) {
  const [x, y] = [w / 2, d / 2];
  const r = ridge / 2;
  return (
    <g transform={`translate(${f.center[0]} ${f.center[1]}) rotate(${rot})`}>
      <path d={`M${-x} ${y}L${x} ${y}L${r} 0L${-r} 0z`} fill="#b98f5f" />
      <path d={`M${-x} ${-y}L${x} ${-y}L${r} 0L${-r} 0z`} fill="#94703f" />
      <path d={`M${-x} ${-y}L${-r} 0L${-x} ${y}z`} fill="#c49c6d" />
      <path d={`M${x} ${-y}L${r} 0L${x} ${y}z`} fill="#83622f" />
      <path d={`M${-r} 0H${r}`} stroke="#5f4526" strokeWidth=".3" />
    </g>
  );
}

function Tree({ x, z, r = 1.5 }: { x: number; z: number; r?: number }) {
  return (
    <g>
      <circle cx={x + 0.35} cy={z + 0.4} r={r} fill="#0a1713" opacity=".16" />
      <circle cx={x} cy={z} r={r} fill="#2d6b4b" />
      <circle cx={x - r * 0.25} cy={z - r * 0.28} r={r * 0.62} fill="#448a5c" />
      <circle cx={x - r * 0.35} cy={z - r * 0.4} r={r * 0.28} fill="#6faa6d" />
    </g>
  );
}

const TREES: [number, number, number?][] = [
  [-27, -21, 2.2], [-22, -22, 1.8], [-8, -23, 2], [-3, -24, 1.6], [7, -22, 2.1], [13, -21, 1.7], [19, -22, 2.1], [26, -20, 2], [27, -13, 1.8], [27, -5, 1.6], [27, 3, 1.9], [27, 12, 1.6], [26, 21, 2],
  [-28, -13, 1.9], [-27, -5, 1.6], [-27, 4, 1.7], [-27, 12, 1.5], [-28, 22, 1.9], [8.4, 1, 1.1], [-7, -10.4, 1.1], [7.6, -14.6, 1.2], [0.6, 15, 1.1], [7.4, 16, 1.2], [14, 20, 1.6], [20, 22, 1.4], [-0.6, 25, 1], [11, 25, 1.2],
];

/**
 * Simplified top-down map, drawn from the same layout file as the 3D scene.
 * Works without WebGL and doubles as the fallback view.
 */
export function ResortMap({ selected, onSelect, className }: { selected: FacilitySlug | null; onSelect: (slug: FacilitySlug) => void; className?: string }) {
  const f = Object.fromEntries(FACILITIES.map((x) => [x.slug, x])) as Record<FacilitySlug, FacilityLayout>;
  const art: Record<FacilitySlug, React.ReactNode> = {
    "public-pool": (
      <>
        <path d={rect(...f["public-pool"].center, f["public-pool"].size[0] - 1, f["public-pool"].size[1] - 1, 2)} fill="#e9dfc9" />
        <Pool shape={PUBLIC_POOL} />
        {[-17, -13, -9, -5].map((x, i) => (
          <circle key={x} cx={x} cy={-2.2} r=".95" fill={i % 2 ? "#d9bd82" : "#fff"} stroke="#0a1713" strokeOpacity=".12" strokeWidth=".15" />
        ))}
      </>
    ),
    "private-pool": (
      <>
        <path d={rect(...f["private-pool"].center, f["private-pool"].size[0] - 1, f["private-pool"].size[1] - 1, 0.6)} fill="#c89e70" stroke="#6b4a2c" strokeWidth=".35" />
        <Pool shape={PRIVATE_POOL} />
        <rect x="15.6" y="3.2" width="5.2" height="2.9" rx=".3" fill="#94703f" />
      </>
    ),
    events: (
      <>
        <path d={rect(...f.events.center, 16, 13, 0.6)} fill="#e0d4bb" />
        <Roof f={f.events} w={14.6} d={11} ridge={6} />
      </>
    ),
    room: (
      <>
        <path d={rect(...f.room.center, 11.6, 10, 0.6)} fill="#e0d4bb" transform={`rotate(-14 ${f.room.center[0]} ${f.room.center[1]})`} />
        <Roof f={f.room} w={10} d={8.6} ridge={3.4} rot={-14} />
      </>
    ),
    fishpond: (
      <>
        <path d={pondPath} fill="#1d6a63" stroke="#b9b39c" strokeWidth="1" strokeDasharray="1.3 .5" />
        <rect x="-2.4" y="-12.4" width="3.6" height="4.2" fill="#b0865c" />
        {[[-3.4, -17, "#e2703a"], [-0.4, -15.4, "#f3ede0"], [1.4, -17.4, "#d9892f"]].map(([x, z, c]) => (
          <path key={String(x)} d={`M${x} ${z}q.7-.5 1.3 0q-.6.5-1.3 0l-.5-.35v.7z`} fill={String(c)} />
        ))}
      </>
    ),
    parking: (
      <>
        <path d={rect(...f.parking.center, f.parking.size[0], f.parking.size[1] - 0.6, 0.8)} fill="#bdb6a4" />
        <g stroke="#fbf7ec" strokeWidth=".18">
          {Array.from({ length: 8 }, (_, i) => (
            <path key={i} d={`M${-22.5 + i * 2.571} 16.6v4.6`} />
          ))}
        </g>
        {[[0, "#fff"], [1, "#1f4d3e"], [3, "#d6d8d6"], [5, "#7d2b25"]].map(([i, c]) => (
          <rect key={String(i)} x={-22.5 + (Number(i) + 0.5) * 2.571 - 0.85} y="17" width="1.7" height="3.7" rx=".55" fill={String(c)} />
        ))}
      </>
    ),
  };
  return (
    <svg viewBox="-29.5 -26 59 64" className={className} role="group" aria-label="Map of the resort. Conceptual layout." preserveAspectRatio="xMidYMid meet">
      <rect x="-90" y="-90" width="180" height="200" fill="#6f9a5c" />
      <rect x="-30" y="-25.5" width="60" height="58.5" rx="3" fill="#7fab68" />
      <path d="M-90 36.500H90" stroke="#77736a" strokeWidth="6" />
      <path d="M-90 36.500H90" stroke="#efe7d2" strokeWidth=".2" strokeDasharray="2 2.5" />
      <path d="M-11 33.500V25" stroke="#bdb6a4" strokeWidth="5" />
      <g fill="none" stroke="#e6d9b8" strokeLinecap="round">
        {PATHS.map((p, i) => (
          <path key={i} d={line(p.points)} strokeWidth={p.width} />
        ))}
      </g>
      {TREES.map(([x, z, r]) => (
        <Tree key={`${x},${z}`} x={x} z={z} r={r} />
      ))}
      <g>
        <rect x={GATE.center[0] - GATE.width / 2 - 0.9} y={GATE.center[1] - 0.8} width={GATE.width + 1.8} height="1.6" rx=".3" fill="#123d30" />
        <text x={GATE.center[0]} y={GATE.center[1] + 0.42} textAnchor="middle" fontSize="1.15" fontWeight="600" fill="#ecd7a6">Entrance</text>
      </g>
      {FACILITIES.map((x) => {
        const on = selected === x.slug;
        const width = x.label.length * 1.13 + 2.6;
        const [cx, cz] = x.center;
        const ly = x.slug === "public-pool" ? cz + 0.3 : x.slug === "private-pool" ? cz + 0.9 : x.slug === "parking" ? cz + 2.4 : cz + x.size[1] / 2 - 0.4;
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
            <path d={rect(cx, cz, x.size[0] + 1, x.size[1] + 1, 1.5)} fill="transparent" stroke={on ? "#f3dca8" : "transparent"} strokeWidth=".5" className="group-focus-visible:stroke-champagne" />
            {art[x.slug]}
            <rect x={cx - width / 2} y={ly - 1.7} width={width} height="3.4" rx="1.7" fill={on ? "#d9bd82" : "#0a1713"} fillOpacity={on ? 1 : 0.8} />
            <text x={cx} y={ly + 0.7} textAnchor="middle" fontSize="2.05" fontWeight="600" fill={on ? "#0a1713" : "#f6f4ec"}>{x.label}</text>
          </g>
        );
      })}
    </svg>
  );
}
