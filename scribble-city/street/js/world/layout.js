// The opening street, laid out as the owner's picture has it (27.12): narrow and close, the cafes' row on the west side with
// their terraces on a 6 m sidewalk, a road of three lanes (one each way, and the parking lane by the promenade), the promenade
// under its palms and lanterns, its railing over the beach, the sand, the pier and the sea. The sun sets at the far end, -z.
//   x: -9 the fronts of the buildings, -3 their curb, 7.5 the promenade's curb, 16 the promenade's railing, then the beach
export const CURB = 0.15;
export const STREET_X0 = -3;
export const STREET_X1 = 7.5;
export const WALK_X0 = -9;
export const PROM_X1 = 16;
// (no park now: the beach begins at the promenade's wall)
export const PARK_X1 = PROM_X1;
export const SAND_X0 = PROM_X1 + 0.5;
export const SAND_TOP = -0.55;
export const WATER_X = 64;
// the lanes: the yellow down the middle, the white line of the parking lane, and where the cars drive and park
export const CENTER_X = 0.6;
export const PARK_LINE_X = 4.3;
export const LANE_N = -1.2;
export const LANE_S = 2.45;
export const PARK_X = 5.95;
// the cross streets that meet the boulevard from the west
export const CROSS = [
  { z: -243, half: 6, walk: 5 },
  { z: -107, half: 6, walk: 5 },
  { z: 29, half: 6, walk: 5 },
];
// how far the trial's street runs
export const Z0 = -470;
export const Z1 = 150;
// the pier: out over the sand and the water, the ferris wheel at its end
export const PIER = { z: -150, x0: PROM_X1, x1: 130, half: 6 };

export function crossAt(z, pad = 0) {
  for (const c of CROSS) if (Math.abs(z - c.z) < c.half + pad) return c;
  return null;
}

// the sand: a metre under the promenade at its wall, down to the water, a few low dunes
export function beachHeight(x, z) {
  if (x <= PROM_X1) return CURB;
  const t = Math.min(1, Math.max(0, (x - SAND_X0) / (WATER_X - SAND_X0)));
  const dune = Math.sin(t * Math.PI) * (0.18 + 0.1 * Math.sin(z * 0.07) + 0.06 * Math.sin(z * 0.23 + 1.3));
  return SAND_TOP - 0.35 * t + dune - (x > WATER_X ? (x - WATER_X) * 0.04 : 0);
}

export function onRoad(x, z) {
  if (x >= STREET_X0 && x <= STREET_X1) return true;
  if (x < STREET_X0 && crossAt(z)) return true;
  return false;
}

export function groundHeight(x, z) {
  if (x > PROM_X1) {
    if (Math.abs(z - PIER.z) < PIER.half && x < PIER.x1) return CURB;
    return beachHeight(x, z);
  }
  if (onRoad(x, z)) return 0;
  return CURB;
}

// the houses rubbed out (world/edit.js): where one stood, the paper's ground, open to walk on
export const OPEN = [];
function openAt(x, z) {
  for (const o of OPEN) if (z > o.z0 && z < o.z1 && x > o.x0) return true;
  return false;
}

// where nobody can walk: inside the buildings (between the cross streets, west of their fronts), over the promenade's railing
// (but along the pier), and the sea
export function blocked(x, z) {
  if (x < WALK_X0 + 0.35 && !crossAt(z, 5 - 0.35) && !openAt(x, z)) return true;
  if (x > PROM_X1 - 0.4 && !(Math.abs(z - PIER.z) < PIER.half - 0.5 && x < PIER.x1 - 1)) return true;
  return false;
}

// the beach's life: umbrellas over towels and loungers, set out along the sand (world/props.js builds them, world/crowd.js sits
// people on the loungers and stands others at the water's edge) - the same for both, from one seed
let SPOTS = null;
export function beachSpots() {
  if (SPOTS) return SPOTS;
  let seed = 9173;
  const r = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  SPOTS = { umbrellas: [], towels: [], loungers: [], waders: [] };
  for (let z = Z1 - 18; z > Z0 + 20; z -= 7 + r() * 11) {
    if (Math.abs(z - PIER.z) < 14) continue;
    // (not over the lifeguards' huts: x 40, every 140 m from the far end, and the one before the wheel)
    let nearHut = Math.abs(z + 45) < 7;
    for (let hz = Z1 - 30; hz > Z0 - 200; hz -= 140) if (Math.abs(z - hz) < 7) nearHut = true;
    const x = 22 + r() * 24;
    if (nearHut && x > 33 && x < 46) continue;
    const rot = (r() - 0.5) * 0.8;
    const hue = Math.floor(r() * 6);
    SPOTS.umbrellas.push({ x, z, tilt: (r() - 0.5) * 0.12, hue });
    const ca = Math.cos(rot), sa = Math.sin(rot);
    if (r() < 0.55) {
      // two loungers side by side under it, facing the sea
      for (const d of [-0.45, 0.45]) SPOTS.loungers.push({ x: x - 0.4 * ca - d * sa, z: z + d * ca - 0.4 * sa, rot: Math.PI / 2 + rot, taken: r() < 0.5 });
    } else {
      const n = r() < 0.5 ? 1 : 2;
      for (let k = 0; k < n; k++) SPOTS.towels.push({ x: x + 1.3 + k * 0.2, z: z + (k ? 1.1 : -0.2) + (r() - 0.5) * 0.4, rot: rot + (r() - 0.5) * 0.5, hue: Math.floor(r() * 7) });
    }
  }
  // people at the water's edge, alone or two or three together, looking out to sea or along it
  for (let z = Z1 - 10; z > Z0 + 10; z -= 10 + r() * 26) {
    if (Math.abs(z - PIER.z) < 12) continue;
    const n = 1 + Math.floor(r() * 3);
    const x = 53.5 + r() * 3;
    for (let k = 0; k < n; k++) SPOTS.waders.push({ x: x + (r() - 0.5) * 0.6, z: z + k * 0.8, rot: -Math.PI / 2 + (r() - 0.5) * 1.2 });
  }
  return SPOTS;
}
