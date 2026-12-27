// The opening street of the game (v5/js/world/layout.js), its measures kept as they are, so that whatever this trial teaches
// goes back into the game without moving a thing: Ocean Drive along z, the hotels' fronts at x = -15, their terraces and the
// sidewalk to the curb at x = -3, the road to x = 13, the promenade under the palms to 21, the park to 43, the dunes, the sand,
// the sea at x = 108. The sun sets at the boulevard's far end, toward -z.
export const CURB = 0.15;
export const STREET_X0 = -3;
export const STREET_X1 = 13;
export const WALK_X0 = -15;
export const PROM_X1 = 21;
export const PARK_X1 = 43;
export const SAND_X0 = 52;
export const SAND_TOP = 0.3;
export const WATER_X = 108;
export const BEACH_WALK = [31, 35.5];
// the cross streets that meet the boulevard from the west
export const CROSS = [
  { z: -243, half: 6, walk: 5 },
  { z: -107, half: 6, walk: 5 },
  { z: 29, half: 6, walk: 5 },
];
// how far the trial's street runs
export const Z0 = -470;
export const Z1 = 150;

export function crossAt(z, pad = 0) {
  for (const c of CROSS) if (Math.abs(z - c.z) < c.half + pad) return c;
  return null;
}

function duneK(z) {
  return 0.7 + 0.3 * Math.sin(z * 0.021 + 0.6);
}

export function beachHeight(x, z) {
  if (x <= PARK_X1) return CURB;
  if (x < SAND_X0) {
    const t = (x - PARK_X1) / (SAND_X0 - PARK_X1);
    const amp = 0.62 + 0.26 * Math.sin(z * 0.11) + 0.14 * Math.sin(z * 0.37 + 1.3);
    return CURB + (SAND_TOP - CURB) * t + Math.sin(t * Math.PI) * amp * duneK(z);
  }
  return SAND_TOP - ((SAND_TOP + 0.8) * (x - SAND_X0)) / (WATER_X - SAND_X0);
}

export function onRoad(x, z) {
  if (x >= STREET_X0 && x <= STREET_X1) return true;
  if (x < STREET_X0 && crossAt(z)) return true;
  return false;
}

export function groundHeight(x, z) {
  if (x > PROM_X1) {
    if (x > WATER_X) return -0.8;
    return beachHeight(x, z);
  }
  if (onRoad(x, z)) return 0;
  return CURB;
}

// where nobody can walk: inside the hotels (between the cross streets, west of their fronts) and the sea
export function blocked(x, z) {
  if (x < WALK_X0 + 0.35 && !crossAt(z, 5 - 0.35)) return true;
  if (x > WATER_X - 3) return true;
  return false;
}
