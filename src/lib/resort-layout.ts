/**
 * Central configuration of the interactive resort.
 *
 * Positions follow the resort's site plan picture (December 2026), traced at
 * about 14 pixels to the metre. Proportions are right, exact metres are
 * estimates: edit them here and the 3D scene, the tap targets, the labels and
 * the top-down map all follow.
 *
 * Units are metres. +x is right (east side of the plan), -z is the road and
 * the gate, so the map reads the same way up as the site plan.
 */
/** Raise when the built-in pictures in /images/facilities are remade, so phones and image caches fetch the new ones. */
export const PICTURES = "2";
export const picture = (path: string) => (path.startsWith("/images/facilities/") && !path.includes("?") ? `${path}?v=${PICTURES}` : path);

export type FacilitySlug = "public-pool" | "private-pool" | "events" | "room" | "fishpond" | "parking";

type Point = [number, number];

export interface FacilityLayout {
  slug: FacilitySlug;
  /** Short label used on the 3D tags, map and buttons. */
  label: string;
  /** Centre on the ground: [x, z]. */
  center: Point;
  /** Footprint including deck or garden: [width, depth]. */
  size: Point;
  /** Height of the tap target and of the floating label. */
  height: number;
  /** Where the floating label stands, when the centre would hide something. */
  tag?: Point;
  /** Camera view: angles in degrees, distance in metres, optional look-at height. */
  view: { azimuth: number; elevation: number; distance: number; lookY?: number };
}

export const FACILITIES: FacilityLayout[] = [
  { slug: "public-pool", label: "Public Pool", center: [-9.4, 3.2], size: [19.4, 29], height: 2.6, tag: [-7.6, 2], view: { azimuth: -62, elevation: 34, distance: 44 } },
  { slug: "private-pool", label: "Private Pool", center: [15.6, -3.2], size: [14.8, 7.8], height: 4, view: { azimuth: -14, elevation: 42, distance: 27 } },
  { slug: "events", label: "Event Hall", center: [15.9, -21.3], size: [16.6, 27.6], height: 7.4, tag: [15.9, -16], view: { azimuth: -22, elevation: 24, distance: 42, lookY: 2 } },
  { slug: "room", label: "Guest House", center: [-14.2, 28.6], size: [18.6, 16.8], height: 7, view: { azimuth: -24, elevation: 24, distance: 36, lookY: 1.8 } },
  { slug: "fishpond", label: "Fish Farm", center: [15.2, 11.3], size: [14, 21.4], height: 2.4, view: { azimuth: -22, elevation: 47, distance: 40 } },
  { slug: "parking", label: "Parking", center: [-5.8, -31.6], size: [17.6, 17.6], height: 3, view: { azimuth: -38, elevation: 42, distance: 38 } },
];

export const facilityLayout = (slug: string) => FACILITIES.find((f) => f.slug === slug);

/** Places that help guests find their way but are not booked on their own. `y` is the label height. */
export interface Landmark {
  id: string;
  label: string;
  at: Point;
  y: number;
}
export const LANDMARKS: Landmark[] = [
  { id: "gate", label: "Gate", at: [-9.3, -43], y: 6.4 },
  { id: "outside-parking", label: "Outside Parking", at: [9.6, -41.2], y: 2.4 },
  { id: "reception", label: "Reception", at: [-7.1, -16.8], y: 7 },
  { id: "function-room", label: "Function Room", at: [14, -31.5], y: 6.6 },
  { id: "kids-pool", label: "Kids Pool", at: [-7.6, -7], y: 0.6 },
  { id: "adult-pool", label: "Adult Pool", at: [-7.7, 11.6], y: 0.6 },
  { id: "cottages", label: "Cottages", at: [3.5, 4.5], y: 4.6 },
  { id: "kiddie-pool", label: "Kiddie Pool", at: [-0.5, 25.4], y: 3.6 },
];

/** Entrance gate and the default view of the whole resort. */
export const GATE = { center: [-9.3, -43] as Point, width: 6.6 };
export const OVERVIEW = { target: [-1, 3, 1] as [number, number, number], azimuth: -60, elevation: 34, span: 110, portrait: { azimuth: -9, elevation: 50, span: 56, y: 2 } };

/** Boundary wall, clockwise from the left gate post. The gap is the gate. */
export const WALL: Point[] = [[-12.9, -43], [-15.6, -40.6], [-26, 40], [23.6, 40], [23.6, -35], [9.5, -37.9], [-3.2, -40.6], [-5.7, -43]];
export const ROAD: Point[] = [[-95, -57], [-50, -53.2], [-20, -50.6], [-5.7, -49.2], [9, -46.8], [24, -42.8], [55, -31], [95, -12]];

/** The garden walkway and its branches, as centre lines. */
export const PATHS: { points: Point[]; width: number }[] = [
  { width: 1.8, points: [[5.2, -38], [5.2, -26], [5.2, -13.5], [7.1, -10], [7.2, 4], [7.2, 20], [6.4, 26], [4.6, 32], [2.4, 39]] },
  { width: 1.6, points: [[2.8, -24], [4.2, -24], [5.2, -24.4]] },
  { width: 1.6, points: [[5.6, -13], [2, -11.6], [0.6, -11]] },
  { width: 1.6, points: [[7, 21.8], [3, 21.4], [-2, 21.2], [-5, 21]] },
  { width: 1.5, points: [[4.8, 31.4], [1.8, 30], [0.6, 29.2]] },
];

/** Swimming pool outlines: rounded rectangles. */
export interface PoolShape {
  center: Point;
  half: Point;
  radius: number;
}
export const KIDS_POOL: PoolShape = { center: [-7.1, -5.2], half: [6.4, 5.4], radius: 0.35 };
export const ADULT_POOL: PoolShape = { center: [-7.7, 9.9], half: [6.9, 7.1], radius: 0.35 };
export const KIDDIE_POOL: PoolShape = { center: [-0.5, 25.4], half: [2.8, 2.6], radius: 0.6 };
export const PRIVATE_POOL: PoolShape = { center: [12.3, -3.2], half: [3.6, 2.5], radius: 0.35 };
export const FISH_POND: PoolShape = { center: [15.2, 11.3], half: [5.9, 9.7], radius: 0.3 };
export const POOLS = [KIDS_POOL, ADULT_POOL, KIDDIE_POOL, PRIVATE_POOL];
export const BRIDGE = { center: [-7.4, 1.5] as Point, length: 6.6, width: 2.2 };
export const GAZEBO = { center: [15.2, 5.6] as Point, size: 4 };

export interface Building {
  id: "reception" | "function-room" | "event-hall" | "guest-house" | "pool-house" | "shed" | "hut" | "neighbour";
  center: Point;
  /** Roof size: [width, depth]. */
  roof: Point;
  color: string;
}
export const BUILDINGS: Building[] = [
  { id: "reception", center: [-7.1, -17], roof: [14.6, 9], color: "#a8503c" },
  { id: "function-room", center: [15.9, -30.2], roof: [15, 9.2], color: "#717c98" },
  { id: "event-hall", center: [15.9, -18.6], roof: [15.8, 13.8], color: "#717c98" },
  { id: "guest-house", center: [-14, 27.6], roof: [16.8, 14.6], color: "#6b7590" },
  { id: "pool-house", center: [20.4, -3.2], roof: [4.4, 7.2], color: "#7c879c" },
  { id: "shed", center: [15, 24.6], roof: [14, 5], color: "#7c879c" },
  { id: "hut", center: [-2, 32.4], roof: [4.2, 3.6], color: "#6b7590" },
  { id: "neighbour", center: [27, -56], roof: [16, 10], color: "#a8b69a" },
];
export const building = (id: Building["id"]) => BUILDINGS.find((b) => b.id === id)!;

/** Row of cottages between the pools and the walkway. */
export const COTTAGES = { x: 3.5, from: -9.2, step: 4.6, count: 7, size: [4.6, 4.3] as Point };

export const PARKING_BAYS = { half: 7.9, depth: 4.6, count: 6, step: 2.7, from: -39.4 };
export const OUTSIDE_PARKING = { center: [9.4, -41.4] as Point, angle: -0.205, count: 8, step: 2.5, depth: 4.4 };

/** World position of the camera for a view, used by the 3D rig. */
export function viewPosition(target: [number, number, number], view: { azimuth: number; elevation: number; distance: number }): [number, number, number] {
  const az = (view.azimuth * Math.PI) / 180;
  const el = (view.elevation * Math.PI) / 180;
  const flat = Math.cos(el) * view.distance;
  return [target[0] + Math.sin(az) * flat, target[1] + Math.sin(el) * view.distance, target[2] + Math.cos(az) * flat];
}
