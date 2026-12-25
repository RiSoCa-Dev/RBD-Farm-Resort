/**
 * Central configuration of the interactive resort.
 *
 * IMPORTANT: this layout is a concept, not a survey. When the real site plan
 * is available, edit the positions, sizes and camera views here: the 3D scene,
 * the tap targets, the labels and the top-down map all read from this file.
 *
 * Units are metres. +x is right, +z is the front of the resort (the road side).
 */
export type FacilitySlug = "public-pool" | "private-pool" | "events" | "room" | "fishpond" | "parking";

export interface FacilityLayout {
  slug: FacilitySlug;
  /** Short label used on the 3D tags, map and buttons. */
  label: string;
  /** Centre on the ground: [x, z]. */
  center: [number, number];
  /** Footprint including deck or garden: [width, depth]. */
  size: [number, number];
  /** Height of the tap target and of the floating label. */
  height: number;
  /** Camera view: angles in degrees, distance in metres, optional look-at height. */
  view: { azimuth: number; elevation: number; distance: number; lookY?: number };
}

export const FACILITIES: FacilityLayout[] = [
  { slug: "public-pool", label: "Public Pool", center: [-11, 4], size: [24, 16], height: 3.4, view: { azimuth: 28, elevation: 27, distance: 34 } },
  { slug: "private-pool", label: "Private Pool", center: [16, 8.5], size: [14, 12], height: 4, view: { azimuth: -24, elevation: 32, distance: 25 } },
  { slug: "events", label: "Event Area", center: [15.5, -9.5], size: [16, 13], height: 8, view: { azimuth: -28, elevation: 15, distance: 34, lookY: 2.2 } },
  { slug: "room", label: "Room", center: [-15.5, -14], size: [13, 11], height: 6.2, view: { azimuth: 32, elevation: 14, distance: 25, lookY: 1.8 } },
  { slug: "fishpond", label: "Fishpond", center: [-1, -15], size: [15, 12], height: 2.4, view: { azimuth: 12, elevation: 32, distance: 25 } },
  { slug: "parking", label: "Parking", center: [-13, 20.5], size: [21, 10], height: 3, view: { azimuth: -30, elevation: 28, distance: 29 } },
];

export const facilityLayout = (slug: string) => FACILITIES.find((f) => f.slug === slug);

/** Entrance gate and the default view of the whole resort. */
export const GATE = { center: [4, 27] as [number, number], width: 7.5 };
export const OVERVIEW = { target: [1.4, 2.5, 0] as [number, number, number], azimuth: 20, elevation: 18, span: 60, portrait: { elevation: 48, span: 47, y: 0 } };

/** Walkways as centre lines, drawn in 3D and on the map. */
export const PATHS: { points: [number, number][]; width: number }[] = [
  { width: 3, points: [[4, 34], [4, 27], [4.1, 18], [3.9, 9], [4, 0], [4.3, -7]] },
  { width: 2, points: [[4, 5], [2.6, 4.6], [1.2, 4.2]] },
  { width: 2, points: [[4, 9.5], [6.4, 9.3], [9.2, 9]] },
  { width: 2, points: [[4.2, -5], [5.6, -6.6], [7.8, -7.8]] },
  { width: 1.8, points: [[4.2, -5.5], [0, -6.8], [-5, -7.6], [-9.5, -8.4], [-13.5, -9.4]] },
  { width: 2.2, points: [[4, 21], [1, 20.8], [-2.6, 20.6]] },
];

/** Swimming pool outlines: rounded rectangle, plus an optional round shallow end. */
export interface PoolShape {
  center: [number, number];
  half: [number, number];
  radius: number;
  lobe?: { center: [number, number]; radius: number };
}
export const PUBLIC_POOL: PoolShape = { center: [-11.6, 3.6], half: [7.6, 4.2], radius: 1.9, lobe: { center: [-4.6, 6], radius: 2.9 } };
export const PRIVATE_POOL: PoolShape = { center: [16, 9.4], half: [3.9, 2.3], radius: 0.7 };

/** Fishpond outline in polar form (shared by the mesh, the water shader and the map). */
export const POND = { center: [-1, -15.4] as [number, number], radius: 5.3 };
export function pondRadius(angle: number) {
  return POND.radius * (1 + 0.13 * Math.sin(2 * angle + 0.9) + 0.07 * Math.sin(3 * angle + 2.1));
}

/** World position of the camera for a view, used by the 3D rig. */
export function viewPosition(target: [number, number, number], view: { azimuth: number; elevation: number; distance: number }): [number, number, number] {
  const az = (view.azimuth * Math.PI) / 180;
  const el = (view.elevation * Math.PI) / 180;
  const flat = Math.cos(el) * view.distance;
  return [target[0] + Math.sin(az) * flat, target[1] + Math.sin(el) * view.distance, target[2] + Math.cos(az) * flat];
}
