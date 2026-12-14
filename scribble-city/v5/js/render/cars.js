import * as THREE from 'three';
import { makeSurface, srgb, lin3, LAYERS, mergedSurface, penRow, sortDefines } from './materials.js';
import { motion, motionRows, bindMotion, rowsOf, sameAsLast } from './motion.js';
import { GFX } from '../core/util.js';
import { lathe, rod, pipe } from '../game/armkit.js';

// (ROADMAP 19.1, the phone's own way of drawing - GFX.carLod, phones only) A car far off, in fewer
// points. Every car was drawn with all of its 4,700 triangles out to 260 m, where it is ten pixels
// long: on the island that is about 4% of a frame's triangles (the people are the big part there, and
// more cars on a street full of them). Three makes of each kind now, chosen by how big a metre of
// it is in the picture (pixels a metre, so a long lens or a bigger screen keeps the full one
// further): the full one; from LOD_MID a body in a third of the points (its glasshouse, lamps and
// trims the same - the windows and their pillars exactly as they are); from LOD_FAR the sun's own
// lean body and glasshouse. Each is taken where it differs from the full one by under a pixel.
// A car keeps the make it had a frame ago until it is 8% past the line (LOD_HOLD): a car standing
// by a line does not flicker between two makes as the camera moves a little. One draw of the glass for
// all the makes of a kind, and the wheels in fewer points only from the far one: each make costs a draw.
const LOD_MID = 26;
const LOD_FAR = 9;
const LOD_LINES = [LOD_MID, LOD_FAR];
const LOD_HOLD = 0.08;

// The cars of the city: the first boulevard's low sports car (glossy paint full of the sunset, a
// bar of red light across the back), and its family - a sedan, a taxi, a police cruiser with its
// light bar, a van. Every kind of part is one batch for all the cars, so the streets can be full.
//
// A car's own frame: x to the right, y up, z forward (the nose). Its wheels touch y = 0.

// ---- the shapes: every car is lofted from cross-sections along its length, the way a real body
// is drawn - a lower body (sills, wheel arches, the hood and the deck) and a glasshouse on top
// of it (the windscreen, the side windows and their pillars, the rear glass, a painted roof).
// t runs along the car from the tail (0) to the nose (1).

// a smooth curve through [t, value] knots (Catmull-Rom, the ends held)
function curve(knots) {
  return (t) => {
    const n = knots.length;
    if (t <= knots[0][0]) return knots[0][1];
    if (t >= knots[n - 1][0]) return knots[n - 1][1];
    let i = 1;
    while (knots[i][0] < t) i++;
    const p0 = knots[Math.max(0, i - 2)];
    const p1 = knots[i - 1];
    const p2 = knots[i];
    const p3 = knots[Math.min(n - 1, i + 1)];
    const k = (t - p1[0]) / (p2[0] - p1[0]);
    const d1 = ((p2[1] - p0[1]) / Math.max(1e-6, p2[0] - p0[0])) * (p2[0] - p1[0]);
    const d2 = ((p3[1] - p1[1]) / Math.max(1e-6, p3[0] - p1[0])) * (p2[0] - p1[0]);
    const k2 = k * k;
    const k3 = k2 * k;
    return (2 * k3 - 3 * k2 + 1) * p1[1] + (k3 - 2 * k2 + k) * d1 + (-2 * k3 + 3 * k2) * p2[1] + (k3 - k2) * d2;
  };
}

const se = (c, n) => Math.sign(c) * Math.pow(Math.abs(c), 2 / n);

const KINDS = {
  // a low sports coupe, wide over its rear wheels, a long nose, a bar of red light across the tail
  sports: {
    len: 4.55, W: 1.98, r: 0.35, wheels: [0.2, 0.79], clear: 0.22, n: 3.4,
    halfW: [[0, 0.8], [0.06, 0.95], [0.2, 0.99], [0.36, 0.97], [0.6, 0.94], [0.79, 0.96], [0.93, 0.9], [1, 0.7]],
    belt: [[0, 0.6], [0.04, 0.8], [0.16, 0.86], [0.3, 0.84], [0.6, 0.8], [0.8, 0.7], [0.95, 0.6], [1, 0.48]],
    glass: { tA: 0.17, tB: 0.36, tC: 0.5, tD: 0.66, R: 1.16, w0: 0.9, w1: 0.64, pillars: [0.43] },
    tail: { y: -0.13, w: 0.92 }, head: { y: -0.1, w: 0.36, h: 0.07 },
  },
  sedan: {
    len: 4.75, W: 1.86, r: 0.34, wheels: [0.19, 0.8], clear: 0.25, n: 3.2,
    halfW: [[0, 0.82], [0.05, 0.91], [0.2, 0.93], [0.5, 0.93], [0.8, 0.93], [0.95, 0.88], [1, 0.76]],
    belt: [[0, 0.84], [0.04, 0.97], [0.22, 1.0], [0.3, 0.98], [0.66, 0.94], [0.85, 0.9], [0.97, 0.84], [1, 0.7]],
    glass: { tA: 0.21, tB: 0.33, tC: 0.56, tD: 0.69, R: 1.47, w0: 0.92, w1: 0.72, pillars: [0.45] },
    tail: { y: -0.12, w: 0.9 }, head: { y: -0.1, w: 0.4, h: 0.08 },
  },
  suv: {
    len: 4.8, W: 1.95, r: 0.38, wheels: [0.19, 0.81], clear: 0.34, n: 4,
    halfW: [[0, 0.88], [0.05, 0.96], [0.5, 0.97], [0.9, 0.95], [1, 0.85]],
    belt: [[0, 0.98], [0.04, 1.1], [0.3, 1.12], [0.72, 1.08], [0.9, 1.02], [1, 0.86]],
    glass: { tA: 0.03, tB: 0.08, tC: 0.61, tD: 0.72, R: 1.8, w0: 0.94, w1: 0.84, pillars: [0.24, 0.47] },
    tail: { y: -0.16, w: 0.86 }, head: { y: -0.12, w: 0.4, h: 0.1 },
  },
  // a delivery van: the box behind, the cab in front
  van: {
    len: 5.0, W: 2.0, r: 0.36, wheels: [0.17, 0.82], clear: 0.3, n: 5,
    halfW: [[0, 0.98], [0.03, 1.0], [0.85, 1.0], [0.95, 0.94], [1, 0.84]],
    belt: [[0, 2.06], [0.02, 2.12], [0.56, 2.12], [0.585, 1.25], [0.75, 1.2], [0.88, 1.12], [0.97, 1.0], [1, 0.84]],
    glass: { tA: 0.6, tB: 0.62, tC: 0.73, tD: 0.86, R: 2.12, w0: 0.99, w1: 0.95, pillars: [] },
    tail: { y: -1.3, w: 0.8, low: 0.95 }, head: { y: -0.12, w: 0.42, h: 0.1 },
  },
  // a city bus: a long box, a band of windows along each side, a big windscreen
  bus: {
    len: 11.6, W: 2.5, r: 0.5, wheels: [0.2, 0.82], clear: 0.32, n: 6,
    halfW: [[0, 1.2], [0.01, 1.25], [0.99, 1.25], [1, 1.2]],
    belt: [[0, 1.2], [0.01, 1.28], [0.99, 1.28], [1, 1.2]],
    glass: { tA: 0.004, tB: 0.012, tC: 0.975, tD: 0.997, R: 3.05, w0: 1.0, w1: 0.99, pillars: [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.85], frame: 0.06 },
    tail: { y: -0.4, w: 0.8, low: 0.7 }, head: { y: -0.4, w: 0.36, h: 0.12 },
  },
  // (ROADMAP 4.1: the rest of the street's traffic)
  // a box truck: a tall box behind, the cab in front, two axles at the back
  truck: {
    len: 7.4, W: 2.35, r: 0.46, wheels: [0.14, 0.27, 0.84], clear: 0.36, n: 6,
    halfW: [[0, 1.17], [0.01, 1.18], [0.97, 1.16], [1, 1.06]],
    belt: [[0, 3.1], [0.01, 3.18], [0.68, 3.18], [0.695, 1.42], [0.8, 1.4], [0.92, 1.32], [0.97, 1.18], [1, 0.98]],
    glass: { tA: 0.705, tB: 0.72, tC: 0.83, tD: 0.93, R: 2.72, w0: 0.99, w1: 0.95, pillars: [] },
    tail: { y: -2.5, w: 0.8, low: 0.95 }, head: { y: -0.16, w: 0.44, h: 0.13 },
  },
  // a garbage truck: the rounded body of the compactor, the cab in front
  garbage: {
    len: 8.2, W: 2.45, r: 0.5, wheels: [0.13, 0.27, 0.85], clear: 0.4, n: 3.4,
    halfW: [[0, 1.16], [0.02, 1.22], [0.97, 1.2], [1, 1.1]],
    belt: [[0, 2.7], [0.03, 3.1], [0.72, 3.2], [0.735, 1.5], [0.86, 1.46], [0.95, 1.36], [1, 1.1]],
    glass: { tA: 0.745, tB: 0.76, tC: 0.86, tD: 0.95, R: 2.75, w0: 0.99, w1: 0.95, pillars: [] },
    tail: { y: -2.2, w: 0.85, low: 0.9 }, head: { y: -0.18, w: 0.46, h: 0.14 },
  },
  // a stretched limousine: a long run of dark windows
  limo: {
    len: 7.1, W: 1.96, r: 0.35, wheels: [0.13, 0.87], clear: 0.22, n: 3.4,
    halfW: [[0, 0.84], [0.04, 0.93], [0.15, 0.96], [0.5, 0.96], [0.85, 0.96], [0.96, 0.9], [1, 0.78]],
    belt: [[0, 0.82], [0.03, 0.95], [0.15, 0.98], [0.3, 0.97], [0.75, 0.95], [0.9, 0.9], [0.98, 0.84], [1, 0.7]],
    glass: { tA: 0.14, tB: 0.22, tC: 0.71, tD: 0.8, R: 1.44, w0: 0.92, w1: 0.74, pillars: [0.33, 0.46, 0.6] },
    tail: { y: -0.12, w: 0.9 }, head: { y: -0.1, w: 0.4, h: 0.08 },
  },
  // a fifties cruiser: a long hood, a short deck with fins, round everywhere
  classic: {
    len: 5.4, W: 2.0, r: 0.36, wheels: [0.19, 0.78], clear: 0.2, n: 2.6,
    halfW: [[0, 0.86], [0.04, 0.96], [0.2, 0.98], [0.5, 0.97], [0.8, 0.97], [0.95, 0.92], [1, 0.8]],
    belt: [[0, 0.98], [0.035, 1.04], [0.11, 0.92], [0.3, 0.86], [0.6, 0.86], [0.82, 0.83], [0.96, 0.78], [1, 0.62]],
    glass: { tA: 0.29, tB: 0.37, tC: 0.54, tD: 0.63, R: 1.42, w0: 0.9, w1: 0.74, pillars: [0.46] },
    tail: { y: -0.22, w: 0.5 }, head: { y: -0.16, w: 0.3, h: 0.14 },
  },
  // an ambulance: the box of the back, the cab in front
  ambulance: {
    len: 6.1, W: 2.2, r: 0.38, wheels: [0.17, 0.82], clear: 0.32, n: 5,
    halfW: [[0, 1.07], [0.02, 1.1], [0.88, 1.08], [0.96, 1.0], [1, 0.88]],
    belt: [[0, 2.5], [0.02, 2.6], [0.66, 2.6], [0.675, 1.3], [0.8, 1.24], [0.9, 1.14], [0.97, 1.0], [1, 0.84]],
    glass: { tA: 0.69, tB: 0.71, tC: 0.8, tD: 0.9, R: 2.25, w0: 0.99, w1: 0.95, pillars: [] },
    tail: { y: -1.9, w: 0.8, low: 0.95 }, head: { y: -0.12, w: 0.42, h: 0.1 },
  },
  // a fire engine: a long red body, the crew cab in front, the ladder on top
  firetruck: {
    len: 8.6, W: 2.5, r: 0.5, wheels: [0.14, 0.28, 0.84], clear: 0.42, n: 6,
    halfW: [[0, 1.2], [0.01, 1.25], [0.97, 1.23], [1, 1.12]],
    belt: [[0, 2.15], [0.02, 2.3], [0.7, 2.3], [0.715, 1.62], [0.88, 1.56], [0.96, 1.42], [1, 1.16]],
    glass: { tA: 0.725, tB: 0.74, tC: 0.9, tD: 0.965, R: 2.95, w0: 0.99, w1: 0.96, pillars: [0.82] },
    tail: { y: -1.4, w: 0.85, low: 0.95 }, head: { y: -0.2, w: 0.46, h: 0.14 },
  },
  // (v5, ROADMAP 11.41) the catalog's own cars, drawn from nothing (game/blueprints.js) - none of
  // them in the traffic. A hypercar: as low as a knee, wide over its wheels, the cockpit a bubble
  // forward of the engine
  hyper: {
    len: 4.7, W: 2.06, r: 0.36, wheels: [0.18, 0.8], clear: 0.13, n: 3.9,
    halfW: [[0, 0.84], [0.05, 1.0], [0.18, 1.04], [0.34, 0.97], [0.55, 0.93], [0.8, 1.0], [0.93, 0.94], [1, 0.64]],
    belt: [[0, 0.8], [0.04, 0.86], [0.2, 0.88], [0.36, 0.84], [0.6, 0.72], [0.8, 0.6], [0.94, 0.48], [1, 0.36]],
    glass: { tA: 0.24, tB: 0.42, tC: 0.56, tD: 0.74, R: 1.13, w0: 0.84, w1: 0.6, pillars: [] },
    tail: { y: -0.16, w: 0.96 }, head: { y: -0.06, w: 0.44, h: 0.045 },
  },
  // a muscle car: a long hood (a scoop on it), a fastback sloping all the way to a ducktail
  muscle: {
    len: 4.9, W: 2.0, r: 0.37, wheels: [0.18, 0.8], clear: 0.19, n: 3.5,
    halfW: [[0, 0.86], [0.04, 0.97], [0.18, 1.0], [0.4, 0.96], [0.62, 0.95], [0.82, 0.97], [0.95, 0.93], [1, 0.84]],
    belt: [[0, 0.96], [0.03, 1.0], [0.2, 0.98], [0.4, 0.95], [0.66, 0.93], [0.86, 0.91], [0.97, 0.86], [1, 0.74]],
    glass: { tA: 0.1, tB: 0.42, tC: 0.53, tD: 0.66, R: 1.36, w0: 0.9, w1: 0.68, pillars: [0.48] },
    tail: { y: -0.14, w: 0.92 }, head: { y: -0.12, w: 0.3, h: 0.12 },
  },
  // a monster truck: a pickup's body high over tyres as tall as a man, wide ones, standing out
  // from it (tw: the tyres' width, wx: out from the body)
  monster: {
    len: 5.3, W: 2.0, r: 0.95, wheels: [0.19, 0.8], clear: 1.12, n: 4.6, tw: 2.5, wx: 0.56,
    halfW: [[0, 0.96], [0.03, 1.0], [0.97, 1.0], [1, 0.92]],
    belt: [[0, 1.86], [0.02, 1.95], [0.45, 1.95], [0.47, 2.0], [0.74, 2.02], [0.78, 1.96], [0.96, 1.86], [1, 1.66]],
    glass: { tA: 0.47, tB: 0.5, tC: 0.66, tD: 0.75, R: 2.72, w0: 0.97, w1: 0.9, pillars: [0.6] },
    tail: { y: -0.14, w: 0.86 }, head: { y: -0.12, w: 0.44, h: 0.13 },
  },
  // an armoured SWAT truck: a steel box on big wheels, a steel nose sloping down, slits of windows
  armored: {
    len: 5.8, W: 2.32, r: 0.52, wheels: [0.19, 0.8], clear: 0.5, n: 8,
    halfW: [[0, 1.1], [0.02, 1.14], [0.9, 1.14], [0.97, 1.08], [1, 0.98]],
    belt: [[0, 1.72], [0.02, 1.8], [0.6, 1.8], [0.64, 1.82], [0.78, 1.6], [0.9, 1.46], [0.98, 1.3], [1, 1.12]],
    glass: { tA: 0.03, tB: 0.05, tC: 0.66, tD: 0.73, R: 2.62, w0: 0.99, w1: 0.96, pillars: [0.14, 0.26, 0.38, 0.5], frame: 0.09 },
    tail: { y: -0.5, w: 0.7, low: 1.0 }, head: { y: -0.1, w: 0.34, h: 0.1 },
  },
  // (ROADMAP 28.3) the start's own: a grand tourer - a long hood, its cabin set back, a fastback roof down to the tail,
  // wide over its rear wheels
  coupe: {
    len: 4.85, W: 1.96, r: 0.36, wheels: [0.19, 0.8], clear: 0.2, n: 3.5,
    halfW: [[0, 0.8], [0.05, 0.96], [0.2, 1.0], [0.38, 0.96], [0.6, 0.93], [0.8, 0.97], [0.94, 0.9], [1, 0.72]],
    belt: [[0, 0.78], [0.04, 0.9], [0.2, 0.94], [0.36, 0.9], [0.6, 0.84], [0.82, 0.78], [0.95, 0.7], [1, 0.56]],
    glass: { tA: 0.08, tB: 0.36, tC: 0.5, tD: 0.64, R: 1.26, w0: 0.9, w1: 0.66, pillars: [0.45] },
    tail: { y: -0.12, w: 0.94 }, head: { y: -0.1, w: 0.3, h: 0.06 },
  },
  // a 4x4: a square box high over big tyres, an upright screen, a flat roof to its square tail
  trail: {
    len: 4.6, W: 1.98, r: 0.46, wheels: [0.18, 0.8], clear: 0.46, n: 5,
    halfW: [[0, 0.94], [0.03, 1.0], [0.95, 1.0], [1, 0.92]],
    belt: [[0, 1.22], [0.02, 1.3], [0.62, 1.3], [0.66, 1.26], [0.9, 1.22], [0.98, 1.14], [1, 1.0]],
    glass: { tA: 0.04, tB: 0.08, tC: 0.58, tD: 0.68, R: 2.0, w0: 0.97, w1: 0.9, pillars: [0.3] },
    tail: { y: -0.2, w: 0.86 }, head: { y: -0.12, w: 0.4, h: 0.1 },
  },
};
// (only ever drawn by the player: a few of each)
const DRAWN_ONLY = new Set(['hyper', 'muscle', 'monster', 'armored', 'coupe', 'trail']);

// the colours of the city's cars (sRGB), and which kinds they come in
export const CAR_COLORS = [
  [0.42, 0.18, 0.6], [0.86, 0.12, 0.16], [0.95, 0.95, 0.96], [0.1, 0.55, 0.62], [1.0, 0.75, 0.25], [0.2, 0.22, 0.3],
  [0.98, 0.45, 0.62], [0.3, 0.75, 0.55], [0.35, 0.5, 0.92], [0.98, 0.62, 0.3], [0.62, 0.86, 0.95], [0.85, 0.85, 0.82],
  [0.08, 0.08, 0.1], [0.55, 0.56, 0.6],
];

export const TAXI_YELLOW = [1.0, 0.78, 0.18];
const VAN_COLORS = [[0.95, 0.95, 0.96], [0.62, 0.86, 0.95], [1.0, 0.75, 0.25], [0.86, 0.12, 0.16], [0.3, 0.75, 0.55], [0.35, 0.5, 0.92]];

// what drives around the city: sedans, taxis, SUVs, some vans and low sports cars
export function randomCarSpec(r = Math.random) {
  const pickR = (l) => l[Math.floor(r() * l.length)];
  const k = r();
  if (k < 0.18) return { kind: 'sedan', color: TAXI_YELLOW, taxi: true };
  if (k < 0.33) return { kind: 'sports', color: pickR(CAR_COLORS) };
  if (k < 0.44) return { kind: 'van', color: pickR(VAN_COLORS) };
  if (k < 0.62) return { kind: 'suv', color: pickR(CAR_COLORS) };
  return { kind: 'sedan', color: pickR(CAR_COLORS) };
}

// the body below the windows: closed rounded sections (sills, wheel arches, hood, deck)
// (lo, v5: the same body in a third of the sections and half the points round each, for the sun's
// view: a texel of 12 cm, where the two cast the same shadow)
// (lo 'mid', ROADMAP 19.1: half the sections and two thirds of the points round each - a car some
// way off, the same to within three centimetres)
function lowerBody(K, lo = false) {
  const L = K.len;
  const hw = curve(K.halfW);
  const belt = curve(K.belt);
  const arch = (z) => {
    let b = K.clear;
    for (const t of K.wheels) {
      const dz = (z - (t * L - L / 2)) / (K.r * 1.22);
      if (Math.abs(dz) < 1) b = Math.max(b, K.r * 1.12 * Math.sqrt(1 - dz * dz) + K.r * 0.15);
    }
    return b;
  };
  // the sections: closer together round the wheels, so the arches come out round
  const ts = [];
  const mid = lo === 'mid';
  const NS = mid ? 22 : lo ? 14 : 44;
  const NW = mid ? 3 : lo ? 2 : 6;
  for (let i = 0; i <= NS; i++) ts.push(i / NS);
  for (const t of K.wheels) for (let k = -NW; k <= NW; k++) ts.push(t + (k / NW) * ((K.r * 1.3) / L));
  ts.sort((a, b) => a - b);
  const uniq = ts.filter((t, i) => t >= 0 && t <= 1 && (i === 0 || t - ts[i - 1] > 1e-4));
  const N = mid ? 14 : lo ? 10 : 22;
  const pos = [];
  for (const t of uniq) {
    const z = t * L - L / 2;
    const a = hw(t);
    const top = belt(t);
    const bot = Math.min(arch(z), top - 0.08);
    const yc = (top + bot) / 2;
    const hb = (top - bot) / 2;
    for (let k = 0; k < N; k++) {
      const th = (k / N) * Math.PI * 2;
      // (a little narrower at the sills than at the shoulder)
      const yy = Math.sin(th);
      const x = a * se(Math.cos(th), K.n) * (yy < 0 ? 1 - 0.06 * -yy : 1);
      pos.push(x, yc + hb * se(yy, K.n), z);
    }
  }
  const idx = [];
  const S = uniq.length;
  for (let i = 0; i + 1 < S; i++) {
    for (let k = 0; k < N; k++) {
      const a = i * N + k;
      const b = i * N + ((k + 1) % N);
      const c = (i + 1) * N + k;
      const d = (i + 1) * N + ((k + 1) % N);
      idx.push(a, b, c, b, d, c);
    }
  }
  // the end caps
  const cap = (i, flip) => {
    const c = pos.length / 3;
    let cx = 0;
    let cy = 0;
    let cz = 0;
    for (let k = 0; k < N; k++) {
      cx += pos[(i * N + k) * 3];
      cy += pos[(i * N + k) * 3 + 1];
      cz += pos[(i * N + k) * 3 + 2];
    }
    pos.push(cx / N, cy / N, cz / N + (flip ? 0.04 : -0.04));
    for (let k = 0; k < N; k++) {
      const a = i * N + k;
      const b = i * N + ((k + 1) % N);
      if (flip) idx.push(c, a, b);
      else idx.push(c, b, a);
    }
  };
  cap(0, false);
  cap(S - 1, true);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  // (v5, ROADMAP 18) its top between the windscreen and the back window, inside the sills - the
  // cabin's floor-high lid - marked v = 1 like the windows: in the car you drive it is open, and
  // what is in the cabin (the seats, the people in them) is seen down to the floor, not cut off at
  // the sills (render/glsl.js USE_CABIN)
  if (!lo && K.glass) {
    const zr = K.glass.tA * L - L / 2 + 0.06;
    const zf = K.glass.tD * L - L / 2 - 0.06;
    const n = pos.length / 3;
    const uv = new Float32Array(n * 2);
    for (let i = 0; i < S * N; i++) {
      const k = i % N;
      const z = pos[i * 3 + 2];
      if (z > zr && z < zf && Math.sin((k / N) * Math.PI * 2) > 0.8) uv[i * 2 + 1] = 1;
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  }
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// the glasshouse: one surface from sill to sill over the roof; its quads go to the glass or to
// the paint (the roof, the frames round the windows, the pillars)
function glassHouse(K, lo = false) {
  const L = K.len;
  const G = K.glass;
  const hw = curve(K.halfW);
  const belt = curve(K.belt);
  const roofAt = (t) => {
    if (t <= G.tA || t >= G.tD) return 0;
    if (t < G.tB) {
      const k = (t - G.tA) / (G.tB - G.tA);
      return Math.sin(k * Math.PI * 0.5);
    }
    if (t > G.tC) {
      const k = (G.tD - t) / (G.tD - G.tC);
      return Math.sin(k * Math.PI * 0.5);
    }
    return 1;
  };
  const NT = lo ? 8 : 26;
  const NH = lo ? 6 : 14;
  const ts = [];
  for (let i = 0; i <= NT; i++) ts.push(G.tA + ((G.tD - G.tA) * i) / NT);
  const pos = [];
  const tw = 0.36; // the band of side windows: theta from 0 up to tw (and its mirror)
  for (const t of ts) {
    const z = t * L - L / 2;
    const yb = belt(t) - 0.04;
    const yr = Math.max(yb + 0.02, yb + (G.R - yb) * roofAt(t));
    const h = yr - yb;
    const a = hw(t);
    for (let j = 0; j <= NH; j++) {
      const th = (j / NH) * Math.PI;
      const sy = Math.pow(Math.abs(Math.sin(th)), 2 / 3);
      const y = yb + h * sy;
      const w = a * (G.w0 + (G.w1 - G.w0) * sy);
      pos.push(w * se(Math.cos(th), 3), y, z);
    }
  }
  const glass = [];
  const sideFlags = [];
  const paint = [];
  const frames = [];
  const sillFlags = [];
  const fr = G.frame || 0.035;
  for (let i = 0; i < NT; i++) {
    const tm = (ts[i] + ts[i + 1]) / 2;
    for (let j = 0; j < NH; j++) {
      const thm = ((j + 0.5) / NH) * Math.PI;
      const side = thm < Math.PI * tw || thm > Math.PI * (1 - tw);
      const roof = tm > G.tB + 0.01 && tm < G.tC - 0.01 && !side;
      // the frame along the top of the side windows, the pillars between them
      const edge = Math.abs(thm - Math.PI * tw) < Math.PI / NH * 0.6 || Math.abs(thm - Math.PI * (1 - tw)) < Math.PI / NH * 0.6;
      const pillar = side && (G.pillars || []).some((p) => Math.abs(tm - p) < fr * 0.5);
      const sill = j === 0 || j === NH - 1;
      const a = i * (NH + 1) + j;
      const b = a + 1;
      const c = a + NH + 1;
      const d = c + 1;
      // (the roof in the body's colour, the frames round the glass in black trim)
      const to = roof ? paint : edge || pillar || sill ? frames : glass;
      to.push(a, b, c, b, d, c);
      if (to === glass) for (let q = 0; q < 6; q++) sideFlags.push(side ? 1 : 0);
      else if (to === frames) for (let q = 0; q < 6; q++) sillFlags.push(sill && !edge && !pillar ? 1 : 0);
    }
  }
  const make = (idx) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g.toNonIndexed();
  };
  // (ROADMAP 4.5) the side windows, wound down in the car you drive, and the band of trim under
  // them (deep on a van's tall windows): v = 1 in their uv, which nothing else of a car reads
  const flagged = (idx, flags) => {
    const g = make(idx);
    const uv = new Float32Array(flags.length * 2);
    for (let i = 0; i < flags.length; i++) uv[i * 2 + 1] = flags[i];
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    return g;
  };
  // (the roof again, for the inside of the car: build)
  const inRoof = make(paint);
  return { glass: flagged(glass, sideFlags), roof: make(paint), frames: flagged(frames, sillFlags), inRoof };
}

const box = (w, h, d, x, y, z, rx = 0) => {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx) g.rotateX(rx);
  g.translate(x, y, z);
  return g.toNonIndexed();
};

function build(kind) {
  const K = KINDS[kind];
  const L = K.len;
  const off = L / 2;
  const hw = curve(K.halfW);
  const belt = curve(K.belt);
  const lower = lowerBody(K).toNonIndexed();
  const gh = glassHouse(K);
  const body = merge([lower, gh.roof]);
  // the lamps: a bar of red light across the tail, the headlamps, a grille, the plates, mirrors
  const tb = belt(0.02);
  const tailY = (K.tail.low !== undefined ? K.tail.low : tb + K.tail.y);
  const tail = box(hw(0.02) * 2 * K.tail.w, 0.07, 0.05, 0, tailY, -off + 0.015);
  const heads = [];
  const hb = belt(0.98);
  for (const sd of [-1, 1]) heads.push(box(K.head.w, K.head.h, 0.08, sd * (hw(0.98) - K.head.w / 2 - 0.1), hb + K.head.y, off - 0.03, 0.3));
  const trimParts = [gh.frames];
  // the grille and the bumpers' dark lips
  trimParts.push(box(hw(1) * 1.1, Math.min(0.16, hb * 0.25), 0.04, 0, hb * 0.55, off + 0.005));
  trimParts.push(box(hw(1) * 1.5, 0.06, 0.06, 0, K.clear + 0.06, off - 0.02));
  trimParts.push(box(hw(0) * 1.5, 0.06, 0.06, 0, K.clear + 0.06, -off + 0.02));
  // the wheel wells: dark under the arches, so you never see through under a fender
  for (const t of K.wheels) {
    const z = t * L - off;
    const top = K.r * 1.27 + K.r * 0.12;
    const inset = hw(t) - 0.34;
    trimParts.push(box(inset * 2, top - K.clear + 0.06, K.r * 2.5, 0, (top + K.clear) / 2, z));
  }
  // the mirrors at the foot of the windscreen
  if (kind !== 'bus') {
    const tm = K.glass.tD - 0.01;
    for (const sd of [-1, 1]) trimParts.push(box(0.16, 0.1, 0.2, sd * (hw(tm) + 0.08), belt(tm) + 0.12, tm * L - off - 0.05));
  }
  const plates = [box(0.52, 0.12, 0.02, 0, tailY - 0.2, -off - 0.01), box(0.52, 0.12, 0.02, 0, hb * 0.38, off + 0.01)];
  // (ROADMAP 28.23) what a real car has on it, on the full make only: bright work - the bars of its grille, the
  // lamps' bezels, a strip along each bumper and along the waist, the door handles, the pipes at the back - and dark:
  // the seams of its doors, the lips of its wheel arches, the sill's line, the filler's flap, an aerial; by its kind,
  // a wing on its tail, a scoop on its hood, rails on its roof. All of it on the shell: it dents with the body.
  const chromeParts = [];
  const trimX = [];
  const big = K.len > 6.5;
  const SP = (z, y, sd) => sidePoint(kind, z, y, sd);
  // (a line along its side, lying on the skin: from (z0, y0) to (z1, y1) in n pieces, r thick)
  const sideLine = (list, z0, y0, z1, y1, r, n = 5, sides = [1, -1]) => {
    for (const sd of sides) {
      let prev = null;
      for (let i = 0; i <= n; i++) {
        const p = SP(z0 + ((z1 - z0) * i) / n, typeof y0 === 'function' ? y0(i / n) : y0 + ((y1 - y0) * i) / n, sd);
        if (p && prev) list.push(rod(prev, p, r, r, 4));
        prev = p;
      }
    }
  };
  const G0 = K.glass;
  const zOf = (t) => t * L - off;
  if (!big) {
    // the grille's bars and its surround; a badge over it; the lamps' bezels; the fog lamps
    const gw = hw(1) * 1.1;
    const gh2 = Math.min(0.16, hb * 0.25);
    for (let i = 0; i < 3; i++) chromeParts.push(box(gw * 0.96, 0.012, 0.03, 0, hb * 0.55 - gh2 * 0.3 + i * gh2 * 0.3, off + 0.02));
    chromeParts.push(box(gw + 0.03, 0.014, 0.03, 0, hb * 0.55 + gh2 / 2 + 0.006, off + 0.012));
    chromeParts.push(box(gw + 0.03, 0.014, 0.03, 0, hb * 0.55 - gh2 / 2 - 0.006, off + 0.012));
    chromeParts.push(lathe([[off + 0.004, 0.0], [off + 0.004, 0.04], [off + 0.02, 0.036], [off + 0.024, 0.0]], { y: hb * 0.55 + gh2 / 2 + 0.07, segs: 10 }));
    for (const sd of [-1, 1]) {
      chromeParts.push(box(K.head.w + 0.036, K.head.h + 0.036, 0.06, sd * (hw(0.98) - K.head.w / 2 - 0.1), hb + K.head.y, off - 0.046, 0.3));
      heads.push(box(0.13, 0.05, 0.04, sd * hw(0.98) * 0.62, K.clear + 0.15, off - 0.03));
      chromeParts.push(box(0.16, 0.076, 0.03, sd * hw(0.98) * 0.62, K.clear + 0.15, off - 0.046));
    }
    // a bright strip along each bumper; the pipes; a frame round each plate
    chromeParts.push(box(hw(1) * 1.56, 0.026, 0.03, 0, K.clear + 0.115, off + 0.004));
    chromeParts.push(box(hw(0) * 1.56, 0.026, 0.03, 0, K.clear + 0.115, -off - 0.004));
    for (const sd of [-1, 1]) {
      chromeParts.push(lathe([[-off - 0.07, 0.03], [-off - 0.07, 0.042], [-off + 0.12, 0.042]], { x: sd * hw(0.04) * 0.52, y: K.clear + 0.03, segs: 8 }));
      trimX.push(lathe([[-off - 0.066, 0.03], [-off - 0.066, 0.0]], { x: sd * hw(0.04) * 0.52, y: K.clear + 0.03, segs: 8 }));
    }
    trimX.push(box(0.57, 0.17, 0.016, 0, tailY - 0.2, -off - 0.002));
    trimX.push(box(0.57, 0.17, 0.016, 0, hb * 0.38, off + 0.002));
    chromeParts.push(box(hw(0.02) * 2 * K.tail.w + 0.04, 0.012, 0.03, 0, tailY - 0.044, -off + 0.012));
  }
  // the doors: the seam behind and ahead of each, the handles; the waist's bright line; the sill's line
  const cabT0 = G0.tA + 0.035;
  const cabT1 = G0.tD - 0.02;
  if (!big && cabT1 - cabT0 > 0.2) {
    const seams = [cabT1];
    const pl = (G0.pillars || []).filter((p) => p > cabT0 + 0.08 && p < cabT1 - 0.08);
    if (pl.length) seams.push(pl[0]);
    if (pl.length && pl[0] - cabT0 > 0.15) seams.push(cabT0);
    for (const t of seams) sideLine(trimX, zOf(t), K.clear + 0.1, zOf(t) - 0.02, belt(t) - 0.03, 0.007, 6);
    for (const t of pl.length ? [pl[0] + 0.035, ...(pl[0] - cabT0 > 0.15 ? [cabT0 + 0.035] : [])] : [cabT0 + 0.06]) {
      for (const sd of [1, -1]) {
        const a = SP(zOf(t), belt(t) - 0.15, sd);
        const b = SP(zOf(t) + 0.16, belt(t + 0.03) - 0.15, sd);
        if (a && b) chromeParts.push(rod([a[0] + sd * 0.008, a[1], a[2]], [b[0] + sd * 0.008, b[1], b[2]], 0.012, 0.012, 5));
      }
    }
    sideLine(chromeParts, zOf(G0.tA), (u) => belt(G0.tA + (G0.tD - G0.tA) * u) - 0.034, zOf(G0.tD), 0, 0.008, 10);
    sideLine(trimX, zOf(K.wheels[0]) + K.r * 1.5, K.clear + 0.085, zOf(K.wheels[K.wheels.length - 1]) - K.r * 1.5, K.clear + 0.085, 0.008, 6);
    // (the filler's flap, on its left)
    const fc = SP(zOf(Math.max(0.06, G0.tA - 0.03)), belt(G0.tA) - 0.24, 1);
    if (fc) trimX.push(lathe([[0.0, 0.05], [0.0, 0.06], [0.006, 0.06], [0.006, 0.05]], { axis: 'x', y: fc[1], z: fc[2], segs: 10 }).translate(fc[0] - 0.004, 0, 0));
  }
  // the lips of the wheel arches
  if (!big) {
    for (const t of K.wheels) {
      const zc = zOf(t);
      for (const sd of [1, -1]) {
        let prev = null;
        for (let i = 0; i <= 8; i++) {
          const a = 0.2 + (i / 8) * (Math.PI - 0.4);
          const p = SP(zc + Math.cos(a) * K.r * 1.22, K.r * 1.12 * Math.sin(a) + K.r * 0.15 + 0.045, sd);
          if (p && prev) trimX.push(rod(prev, p, 0.011, 0.011, 4));
          prev = p;
        }
      }
    }
  }
  // by its kind: a wing on the tail, a scoop on the hood, rails along the roof; an aerial
  if (kind === 'sports' || kind === 'hyper' || kind === 'coupe') {
    const wy = belt(0.05) + (kind === 'hyper' ? 0.2 : 0.15);
    trimX.push(box(hw(0.06) * 1.76, 0.026, 0.24, 0, wy, -off + 0.24, -0.12));
    for (const sd of [-1, 1]) {
      trimX.push(box(0.03, wy - belt(0.07) + 0.03, 0.14, sd * hw(0.06) * 0.6, (wy + belt(0.07)) / 2 - 0.01, -off + 0.26));
      trimX.push(box(0.016, 0.1, 0.3, sd * hw(0.06) * 0.88, wy + 0.02, -off + 0.24));
    }
  }
  if (kind === 'muscle') {
    const hz = (zOf(G0.tD) + off) / 2;
    trimX.push(box(0.5, 0.09, 0.62, 0, belt((G0.tD + 1) / 2) + 0.04, hz));
    trimX.push(box(0.44, 0.05, 0.02, 0, belt((G0.tD + 1) / 2) + 0.05, hz + 0.31));
    for (const sd of [-1, 1]) chromeParts.push(rod([sd * (hw(0.5) + 0.03), K.clear + 0.05, zOf(0.3)], [sd * (hw(0.5) + 0.03), K.clear + 0.05, zOf(0.62)], 0.04, 0.04, 8));
  }
  if (kind === 'suv' || kind === 'trail' || kind === 'van') {
    for (const sd of [-1, 1]) {
      const x = sd * hw((G0.tB + G0.tC) / 2) * G0.w1 * 0.86;
      trimX.push(rod([x, G0.R + 0.05, zOf(G0.tB) + 0.1], [x, G0.R + 0.05, zOf(G0.tC) - 0.1], 0.016, 0.016, 5));
      for (const t of [G0.tB + 0.04, (G0.tB + G0.tC) / 2, G0.tC - 0.04]) trimX.push(box(0.03, 0.06, 0.05, x, G0.R + 0.02, zOf(t)));
    }
  }
  if (!big) trimX.push(rod([hw(G0.tB) * 0.5, G0.R - 0.02, zOf(G0.tB) + 0.06], [hw(G0.tB) * 0.5, G0.R + 0.42, zOf(G0.tB) - 0.16], 0.006, 0.004, 4));
  const EMPTY = box(0.0001, 0.0001, 0.0001, 0, K.clear + 0.3, 0);
  const chrome = chromeParts.length ? merge(chromeParts) : EMPTY;
  const wheels = K.wheels.flatMap((t) => [-1, 1].map((sd) => ({ z: t * L - off, x: sd * (hw(t) - 0.16 + (K.wx || 0)), r: K.r, sd, tw: K.tw || 1 })));
  K.roofY = K.glass.R;
  // where the turn signals blink: the front and back corners (ROADMAP 4.3)
  K.sig = { fx: hw(0.97) - 0.14, fy: hb + K.head.y, fz: off - 0.05, rx: hw(0.03) - 0.14, ry: tailY, rz: -off + 0.05 };
  // (ROADMAP 4.5) where the one at the wheel sits: under the top of the windscreen, inside the
  // cab (a van's, a truck's: up front), as high as its sills (u forward of the middle, y the seat
  // under the figure's feet, s out to the side); and the cab's extent, for the seats seen through
  // the windows of the car you drive
  const G = K.glass;
  const zr = G.tA * L - off;
  const zf = G.tD * L - off;
  const u = Math.max(zr + 0.5, G.tC * L - off - 0.4);
  const ts = (u + off) / L;
  K.seat = { u, y: belt(ts) - 0.97, s: hw(ts) * 0.45 };
  K.cab = { zr, zf };
  // (the hood's middle, for a scoop: ROADMAP 4.6)
  K.hood = { z: (zf + off) / 2, y: belt((G.tD + 1) / 2) };
  // the inside: the body's skin again, a little in from it, seen from within (dark, the seats'
  // colour; it dents with the body)
  const inside = merge([lower, gh.inRoof]);
  shrink(inside, 0.965);
  // (v5) what the sun sees of it: the body and the glasshouse in fewer points (lowerBody's lo); the
  // lamps, the trims and the plates are inside its shadow by less than a texel
  const ghLo = glassHouse(K, true);
  const sunBody = merge([lowerBody(K, true).toNonIndexed(), ghLo.roof, ghLo.frames, ghLo.glass]);
  // (ROADMAP 19.1) the same car from further off: [the full one, some way off, far off] - the parts
  // of its shell that change, and its glass
  const lod = [null];
  if (GFX.carLod) {
    // (further off: none of the bright work, none of the seams)
    lod.push({ body: merge([lowerBody(K, 'mid').toNonIndexed(), gh.roof]), glass: gh.glass, trim: merge(trimParts), chrome: EMPTY });
    lod.push({ body: merge([lowerBody(K, true).toNonIndexed(), ghLo.roof]), trim: merge([ghLo.frames, ...trimParts.slice(1)]), chrome: EMPTY });
  }
  return { body, glass: gh.glass, tail, head: merge(heads), trim: merge([...trimParts, ...trimX]), chrome, plate: merge(plates), wheels, K, inside, sunBody, lod };
}

// (ROADMAP 4.6) a point on a car's side, from a picture of it from the side: z along it (forward),
// y up - x on its skin there (side 1: its left, -1: its right), a hair out of it; null where the
// side is not the body (the windows, the wheels, above or below it)
const _sideCurves = new Map();
export function sidePoint(kind, z, y, side = 1) {
  const K = KINDS[kind] || KINDS.sedan;
  let C = _sideCurves.get(K);
  if (!C) {
    C = { hw: curve(K.halfW), belt: curve(K.belt) };
    _sideCurves.set(K, C);
  }
  const L = K.len;
  const t = (z + L / 2) / L;
  if (t < 0.015 || t > 0.985) return null;
  const top = C.belt(t);
  let b = K.clear;
  for (const tw of K.wheels) {
    const dz = (z - (tw * L - L / 2)) / (K.r * 1.22);
    if (Math.abs(dz) < 1) b = Math.max(b, K.r * 1.12 * Math.sqrt(1 - dz * dz) + K.r * 0.15);
  }
  const bot = Math.min(b, top - 0.08);
  if (y < bot + 0.03 || y > top - 0.015) return null;
  const yc = (top + bot) / 2;
  const hb = (top - bot) / 2;
  const s = (y - yc) / hb;
  const sn = Math.sign(s) * Math.pow(Math.abs(s), K.n / 2);
  const cs = Math.sqrt(Math.max(0, 1 - sn * sn));
  const x = C.hw(t) * Math.pow(cs, 2 / K.n) * (sn < 0 ? 1 - 0.06 * -sn : 1);
  // (out along the skin's normal, about: sideways where it is upright, up where it rounds over)
  return [side * (x + 0.016 + 0.01 * cs), y + 0.016 * Math.max(0, sn), z];
}

// (ROADMAP 11.21) where a ray first meets a car's skin, in the car's own frame (x to its left, y up
// from the ground, z to its nose): o, d [x, y, z] (d of length 1), from t0 to t1 along it -
// { t, p, n (the skin's way out there) } or null. Its body below the belt and its glass house over
// it, as built (the wheels' arches and the mirrors aside) - ink drawn on a car lies on its paint
const _skins = new Map();
function skinOf(K) {
  let S = _skins.get(K);
  if (!S) {
    const G = K.glass;
    S = {
      hw: curve(K.halfW), belt: curve(K.belt),
      roof: (t) => {
        if (t <= G.tA || t >= G.tD) return 0;
        if (t < G.tB) return Math.sin(((t - G.tA) / (G.tB - G.tA)) * Math.PI * 0.5);
        if (t > G.tC) return Math.sin(((G.tD - t) / (G.tD - G.tC)) * Math.PI * 0.5);
        return 1;
      },
    };
    _skins.set(K, S);
  }
  return S;
}
// (how far in a point is: below 0 inside - its body's section, a rounded box from under it to its
// belt, or its glass house's over that)
function skinF(K, S, x, y, z) {
  const t = (z + K.len / 2) / K.len;
  if (t < 0 || t > 1) return 1;
  const top = S.belt(t);
  const a = S.hw(t);
  let f = 1;
  if (y >= K.clear && y <= top) {
    const hb = (top - K.clear) / 2;
    f = (Math.abs(x) / a) ** K.n + (Math.abs(y - K.clear - hb) / hb) ** K.n - 1;
  }
  const G = K.glass;
  const yb = top - 0.04;
  if (t > G.tA && t < G.tD && y >= yb) {
    const yr = Math.max(yb + 0.02, yb + (G.R - yb) * S.roof(t));
    const s = (y - yb) / (yr - yb);
    if (s <= 1) f = Math.min(f, (Math.abs(x) / (a * (G.w0 + (G.w1 - G.w0) * s))) ** 3 + s * s * s - 1);
  }
  return f;
}
export function skinHit(kind, o, d, t0, t1) {
  const K = KINDS[kind];
  if (!K) return null;
  const S = skinOf(K);
  const at = (t) => skinF(K, S, o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t);
  let prev = t0;
  // (steps of 6 cm: nothing of a car is thinner; then halved down to a few millimetres)
  for (let t = t0; t <= t1 + 1e-6; t += 0.06) {
    if (at(t) > 0) {
      prev = t;
      continue;
    }
    let lo = prev;
    let hi = t;
    for (let i = 0; i < 9; i++) {
      const mid = (lo + hi) / 2;
      if (at(mid) <= 0) hi = mid;
      else lo = mid;
    }
    const p = [o[0] + d[0] * hi, o[1] + d[1] * hi, o[2] + d[2] * hi];
    // (its way out: which way it gets less inside, fastest)
    const e = 0.012;
    let nx = skinF(K, S, p[0] + e, p[1], p[2]) - skinF(K, S, p[0] - e, p[1], p[2]);
    let ny = skinF(K, S, p[0], p[1] + e, p[2]) - skinF(K, S, p[0], p[1] - e, p[2]);
    let nz = skinF(K, S, p[0], p[1], p[2] + e) - skinF(K, S, p[0], p[1], p[2] - e);
    let l = Math.hypot(nx, ny, nz);
    // (and never into the ray's own way: it is seen, so it faces the eye)
    if (!(l > 1e-9)) {
      nx = -d[0];
      ny = -d[1];
      nz = -d[2];
      l = 1;
    }
    nx /= l;
    ny /= l;
    nz /= l;
    if (nx * d[0] + ny * d[1] + nz * d[2] > 0) {
      nx = -d[0];
      ny = -d[1];
      nz = -d[2];
    }
    return { t: hi, p, n: [nx, ny, nz] };
  }
  return null;
}

// the outline of a car from the side (for the paint shop's sheet): the body's top and bottom
// along it, the windows' band and the roof, the wheels
export function sideProfile(kind) {
  const K = KINDS[kind] || KINDS.sedan;
  const hw = curve(K.halfW);
  const belt = curve(K.belt);
  const L = K.len;
  const G = K.glass;
  const body = [];
  const N = 80;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const z = t * L - L / 2;
    let b = K.clear;
    for (const tw of K.wheels) {
      const dz = (z - (tw * L - L / 2)) / (K.r * 1.22);
      if (Math.abs(dz) < 1) b = Math.max(b, K.r * 1.12 * Math.sqrt(1 - dz * dz) + K.r * 0.15);
    }
    body.push({ z, top: belt(t), bot: Math.min(b, belt(t) - 0.08) });
  }
  const roof = [];
  const roofAt = (t) => {
    if (t <= G.tA || t >= G.tD) return 0;
    if (t < G.tB) return Math.sin(((t - G.tA) / (G.tB - G.tA)) * Math.PI * 0.5);
    if (t > G.tC) return Math.sin(((G.tD - t) / (G.tD - G.tC)) * Math.PI * 0.5);
    return 1;
  };
  for (let i = 0; i <= 40; i++) {
    const t = G.tA + ((G.tD - G.tA) * i) / 40;
    const yb = belt(t) - 0.04;
    roof.push({ z: t * L - L / 2, y: Math.max(yb + 0.02, yb + (G.R - yb) * roofAt(t)), yb });
  }
  void hw;
  return { L, R: G.R, body, roof, wheels: K.wheels.map((tw) => ({ z: tw * L - L / 2, r: K.r })), pillars: (G.pillars || []).map((p) => p * L - L / 2) };
}

// a shape drawn in from its skin a little (its inside faces are the ones drawn: BackSide)
function shrink(g, k) {
  const p = g.attributes.position.array;
  for (let i = 0; i < p.length; i += 3) {
    p[i] *= k;
    p[i + 1] = p[i + 1] * k + 0.02;
    p[i + 2] *= k;
  }
}

// (v5) A shape of triangles that each have three corners of their own, made into one drawn by its
// corners: the corners that are the same in everything (the place, the direction, the picture,
// the part) are one, worked out once by the graphics card instead of once for every triangle they
// are in. The same triangles, the same picture.
function byCorners(g) {
  if (g.index) return g;
  const names = Object.keys(g.attributes);
  const views = names.map((k) => {
    const a = g.attributes[k];
    return { a, w: a.itemSize, u: a.array instanceof Float32Array ? new Uint32Array(a.array.buffer, a.array.byteOffset, a.array.length) : null };
  });
  if (views.some((v) => !v.u || v.a.isInterleavedBufferAttribute)) return g;
  const n = g.attributes.position.count;
  const first = new Map();
  const remap = new Uint32Array(n);
  const keep = [];
  const same = (i, j) => {
    for (const v of views) for (let k = 0; k < v.w; k++) if (v.u[i * v.w + k] !== v.u[j * v.w + k]) return false;
    return true;
  };
  for (let i = 0; i < n; i++) {
    let h = 2166136261;
    for (const v of views) for (let k = 0; k < v.w; k++) h = Math.imul(h ^ v.u[i * v.w + k], 16777619);
    const list = first.get(h);
    let j = -1;
    if (list) {
      for (const c of list) {
        if (same(keep[c], i)) {
          j = c;
          break;
        }
      }
    }
    if (j < 0) {
      j = keep.length;
      keep.push(i);
      if (list) list.push(j);
      else first.set(h, [j]);
    }
    remap[i] = j;
  }
  if (keep.length === n) return g;
  const out = new THREE.BufferGeometry();
  names.forEach((k, ai) => {
    const { a, w } = views[ai];
    const arr = new Float32Array(keep.length * w);
    for (let j = 0; j < keep.length; j++) for (let q = 0; q < w; q++) arr[j * w + q] = a.array[keep[j] * w + q];
    out.setAttribute(k, new THREE.BufferAttribute(arr, w, a.normalized));
  });
  out.setIndex(new THREE.BufferAttribute(keep.length > 65535 ? remap : Uint16Array.from(remap), 1));
  return out;
}

function merge(list0) {
  // (each in its own points first: a turned part or a rod comes with its points shared - ROADMAP 28.23)
  const list = list0.map((g0) => (g0.index ? g0.toNonIndexed() : g0));
  let n = 0;
  for (const g of list) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3);
  const nor = new Float32Array(n * 3);
  const uv = new Float32Array(n * 2);
  let k = 0;
  for (const g of list) {
    if (!g.attributes.normal) g.computeVertexNormals();
    const c = g.attributes.position.count;
    pos.set(g.attributes.position.array, k * 3);
    nor.set(g.attributes.normal.array, k * 3);
    if (g.attributes.uv) uv.set(g.attributes.uv.array, k * 2);
    k += c;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

// (the smart drawing, render/motion.js) the car being put down: how it has moved since the last
// frame (its parts were where this takes them back to)
const _carD = new THREE.Matrix4();
const _carInv = new THREE.Matrix4();
const _carPm = new THREE.Matrix4();
let _carDOn = false;

class Pool {
  constructor(scene, geo, mat, cap, dents = false) {
    this.cap = cap;
    const g0 = geo.index ? geo.toNonIndexed() : geo;
    if (!g0.attributes.aId) g0.setAttribute('aId', new THREE.Float32BufferAttribute(new Float32Array(g0.attributes.position.count), 1));
    const g = byCorners(g0);
    this.iX = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.iClip = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iX', this.iX);
    g.setAttribute('iClip', this.iClip);
    // (a car's shell and glass: its dents, game/damage.js)
    this.iD0 = null;
    this.iD1 = null;
    if (dents) {
      this.iD0 = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage);
      this.iD1 = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('iDent0', this.iD0);
      g.setAttribute('iDent1', this.iD1);
    }
    this.mesh = new THREE.InstancedMesh(g, mat, cap);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3).setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.userData.dynamic = true;
    // (v5: the cars are drawn before the city, as the people are: render/people.js)
    this.mesh.renderOrder = -1;
    scene.add(this.mesh);
    this.n = 0;
    // (the smart drawing: where each was a frame ago)
    mat.defines.USE_PREV = '';
    sortDefines(mat);
    this.prev = new Float32Array(cap * 12);
    this.motionBase = 0;
    this.motionGen = -1;
    bindMotion(this.mesh, this);
  }

  // rv: a drawn car still turning from the drawing into the car ({ sweep: [x, y, z, front], band })
  push(m, color, part = 0, rv = null, dmg = null, flag = 0) {
    if (this.n >= this.cap) return;
    const i = this.n++;
    if (this.iD0) {
      const a = this.iD0.array;
      const b = this.iD1.array;
      const d0 = dmg && dmg.d0;
      const d1 = dmg && dmg.d1;
      for (let k = 0; k < 4; k++) {
        a[i * 4 + k] = d0 ? d0[k] : 0;
        b[i * 4 + k] = d1 ? d1[k] : 0;
      }
      // (burnt out: the shader turns its lamps off)
      if (dmg && dmg.burnt) b[i * 4 + 3] += 10;
    }
    m.toArray(this.mesh.instanceMatrix.array, i * 16);
    if (motion.on) rowsOf((_carDOn ? _carPm.multiplyMatrices(_carD, m) : m).elements, this.prev, i * 12);
    const c = this.mesh.instanceColor.array;
    c[i * 3] = color[0];
    c[i * 3 + 1] = color[1];
    c[i * 3 + 2] = color[2];
    this.iX.array[i * 4 + 1] = part;
    // (iX.z: 1 a thing indoors, under the lamps; -1 the glass of the car you drive, its side
    // windows down)
    this.iX.array[i * 4 + 2] = flag;
    this.iX.array[i * 4 + 3] = rv ? 1 + rv.band : 0;
    const k = this.iClip.array;
    if (rv) {
      k[i * 4] = rv.sweep[0];
      k[i * 4 + 1] = rv.sweep[1];
      k[i * 4 + 2] = rv.sweep[2];
      k[i * 4 + 3] = rv.sweep[3];
    } else k[i * 4] = k[i * 4 + 1] = k[i * 4 + 2] = k[i * 4 + 3] = 0;
  }

  end() {
    this.mesh.count = this.n;
    // (nothing of this kind on the screen: no draw call at all)
    this.mesh.visible = this.n > 0;
    const ats = this._ats || (this._ats = this.iD0 ? [this.mesh.instanceMatrix, this.mesh.instanceColor, this.iX, this.iClip, this.iD0, this.iD1] : [this.mesh.instanceMatrix, this.mesh.instanceColor, this.iX, this.iClip]);
    for (let i = 0; i < ats.length; i++) {
      const at = ats[i];
      // (round 22b: its range object made once, not each a frame)
      const rg = at._rg || (at._rg = { start: 0, count: 0 });
      rg.start = 0;
      rg.count = Math.max(1, this.n) * at.itemSize;
      // (R31: not the places - they move; the rest only when it changed - render/motion.js sameAsLast)
      if (i > 0 && sameAsLast(at, rg.count)) continue;
      at.clearUpdateRanges();
      at.updateRanges.push(rg);
      at.needsUpdate = true;
    }
    if (motion.on && this.n) {
      this.motionBase = motionRows(this.prev, this.n);
      this.motionGen = motion.gen;
    }
    this.n = 0;
  }
}

// the lights and trims (the same arrays every frame)
const TAXI_LIGHT = [0.85, 0.7, 0.22];
const TAXI_BUSY = [0.32, 0.27, 0.12];
const AMBER_ON = [3.2, 1.7, 0.25];
const HAZARD_SIDES = [-1, 1];
const LEFT_SIDE = [1];
const RIGHT_SIDE = [-1];
const AMBER_OFF = [0.45, 0.28, 0.08];
// the glass of a car that was hit (game/damage.js): crazed white, or gone (the dark inside)
const GLASS_CRACKED = [3.1, 3.0, 2.5];
const GLASS_BROKEN = [0.3, 0.3, 0.32];
const RED_OFF = [0.5, 0.06, 0.08];
const RED_ON = [3.2, 0.25, 0.3];
const BEACON_IDLE = [0.1, 0.2, 0.95];
const BLUE_OFF = [0.08, 0.12, 0.5];
const BLUE_ON = [0.3, 0.5, 3.2];
const POLICE_STRIPE = [0.04, 0.05, 0.1];
const BUS_BAND = [0.97, 0.96, 0.92];
const BUS_SIGN = [1.6, 1.2, 0.3];
const BUS_DOOR = [0.2, 0.22, 0.28];
const VAN_RACK = [0.25, 0.25, 0.3];
const AMB_RED = [0.86, 0.1, 0.14];
const AMB_ORANGE = [1.0, 0.55, 0.12];
const WHITE_ON = [3.0, 3.0, 2.9];
const WHITE_OFF = [0.5, 0.5, 0.52];
const STEEL_BAR = [0.78, 0.8, 0.84];
const CHROME = [0.9, 0.91, 0.95];
const FIRE_BAND = [0.97, 0.95, 0.88];
const GARBAGE_DARK = [0.05, 0.05, 0.06];
const GARBAGE_STRIPE = [0.98, 0.84, 0.2];
// (ROADMAP 11.41: the hypercar's neon under it, the armoured truck's plates)
const NEON_UNDER = [0.35, 2.6, 2.9];
const ARMOR_PLATE = [0.15, 0.16, 0.18];
const _m = new THREE.Matrix4();
const _w = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3(1, 1, 1);
const WHITE = [1, 1, 1];
// (the inside of the car you drive)
const SEAT = [0.09, 0.085, 0.1];
const SEAT_EDGE = [0.13, 0.12, 0.13];
const DASH = [0.05, 0.05, 0.06];
const DASH_HI = [0.16, 0.16, 0.18];
// (the dials' faces, lit a little)
const DIALS = [0.55, 0.62, 0.7];
const _r = new THREE.Matrix4();
const _s2 = new THREE.Vector3();

// ---- the wipers (in the rain): two pen strokes sweeping the windscreen, pivoting at its foot
const wiperRigs = {};
function wiperRig(kind) {
  if (wiperRigs[kind]) return wiperRigs[kind];
  const K = KINDS[kind] || KINDS.sedan;
  const G = K.glass;
  const belt = curve(K.belt);
  const hw = curve(K.halfW);
  const L = K.len;
  // the windscreen runs from its foot (tD) up to the roof (tC)
  const zD = G.tD * L - L / 2;
  const yD = belt(G.tD) - 0.04;
  const zC = G.tC * L - L / 2;
  const S = Math.hypot(zD - zC, G.R - yD);
  const half = hw(G.tD) * G.w0;
  const rig = { zD, yD, zC, yC: G.R, S, len: Math.min(0.62, half * 0.62), x0: [-half * 0.55, half * 0.08] };
  wiperRigs[kind] = rig;
  return rig;
}
const _wa = new THREE.Vector3();
const _wb = new THREE.Vector3();
const WIPER = [0.05, 0.05, 0.07];
// (the light caught along the blade: on the dark glass a black line alone would not show)
const WIPER_GLINT = [0.78, 0.82, 0.92];
// a point of the windscreen: x across it, s metres up its slope (in the car's own frame)
function onGlass(rig, x, s, out) {
  const k = Math.max(0, Math.min(1, s / rig.S));
  out.set(x, rig.yD + (rig.yC - rig.yD) * Math.sin(k * Math.PI * 0.5) + 0.03, rig.zD - (rig.zD - rig.zC) * k);
  return out;
}
// how far up the glass the wipers are at time t in this rain: in a drizzle a sweep now and then,
// in the rain back and forth all the time (quicker the harder it rains)
export function wiperSweep(t, rain, off) {
  if (rain < 0.45) {
    const f = (t * 0.45 + off) % 1;
    return f < 0.5 ? Math.sin(2 * Math.PI * f) : 0;
  }
  return 0.5 - 0.5 * Math.cos(2 * Math.PI * (t * (0.55 + 0.6 * rain) + off));
}

/**
 * A car's wipers (fr: game/figure.js lines), at the car's place and heading; sweep: 0 lying at
 * the foot of the glass .. 1 standing up it
 */
export function drawWipers(fr, kind, x, y, z, yaw, sweep, seed) {
  const rig = wiperRig(kind);
  const c = Math.cos(yaw);
  const sn = Math.sin(yaw);
  const th = sweep * 1.45;
  const ct = Math.cos(th);
  const st = Math.sin(th);
  const toWorld = (v) => v.set(x + v.x * c + v.z * sn, y + v.y, z - v.x * sn + v.z * c);
  for (let i = 0; i < 2; i++) {
    const x0 = rig.x0[i];
    const s0 = 0.06;
    // the blade, in two strokes so it follows the glass's curve, and the light along its top
    for (let pass = 0; pass < 2; pass++) {
      const lift = pass ? 0.025 : 0;
      toWorld(onGlass(rig, x0 - st * lift, s0 + ct * lift, _wa));
      for (let j = 1; j <= 2; j++) {
        const r = (rig.len * j) / 2;
        toWorld(onGlass(rig, x0 + r * ct - st * lift, s0 + r * st + ct * lift, _wb));
        if (pass) fr.lineXYZ(_wa.x, _wa.y, _wa.z, _wb.x, _wb.y, _wb.z, WIPER_GLINT, 1.3, seed + i * 3 + j + 40, 0.8, 0.005, 0.01);
        else fr.lineXYZ(_wa.x, _wa.y, _wa.z, _wb.x, _wb.y, _wb.z, WIPER, 3.4, seed + i * 3 + j, 1, 0.005, 0.01);
        _wa.copy(_wb);
      }
    }
  }
}

const NO_WHEELS = [];

export class CarRenderer {
  constructor(scene) {
    const S = (o) => makeSurface(o);
    const mats = {
      paint: S({ kind: 'paint', gloss: 0.55, ang: 0.1 }),
      glass: S({ kind: 'glass', color: srgb(0.24, 0.26, 0.4), gloss: 0.95, lit: 0, line: 0.8, side: THREE.DoubleSide }),
      tyre: S({ kind: 'cyl', color: srgb(0.08, 0.07, 0.1), partR: 0.36, line: 0.9 }),
      rim: S({ kind: 'box', color: srgb(0.75, 0.75, 0.8), gloss: 0.5 }),
      tail: S({ kind: 'neon', color: srgb(1, 0.15, 0.2), emissive: new THREE.Color(5.0, 0.25, 0.3), line: 0.5 }),
      head: S({ kind: 'neon', color: srgb(1, 0.95, 0.85), emissive: new THREE.Color(3.2, 3.0, 2.6), line: 0.5 }),
      light: S({ kind: 'neon', color: srgb(1, 1, 1), emissive: new THREE.Color(3.0, 3.0, 3.0), emVColor: true, line: 0.4 }),
      trim: S({ kind: 'box', gloss: 0.3 }),
      dark: S({ kind: 'box', color: srgb(0.06, 0.06, 0.08), gloss: 0.4, line: 0.7 }),
      plate: S({ kind: 'box', color: srgb(0.95, 0.94, 0.86), line: 0.6 }),
      // (ROADMAP 28.23) its bright work: the grille's bars, the bezels, the handles, the pipes
      chrome: S({ kind: 'box', color: srgb(0.8, 0.81, 0.86), gloss: 0.7, line: 0.55 }),
      // (ROADMAP 4.5) the inside of the car you drive, seen through its open side windows: the
      // body's skin from within, dark (its own number for the ink: it takes none from the rest)
      cabin: S({ kind: 'box', color: srgb(0.27, 0.25, 0.29), gloss: 0.1, line: 0.55, side: THREE.BackSide, obj: 0.7731, noShadow: true }),
    };
    this.mats = mats;
    const cap = 140;
    this.kinds = {};
    // a car's shell (body, lamps, trims, plates) is one shape: each part keeps its own pen (a row
    // of the pen table) and its own number for the ink, and only the body takes the car's colour
    // - a kind of car is two draws (the shell and the glass, which is seen from both sides)
    const shellPen = mergedSurface(mats.paint, { vcolor: false, tint: true });
    // (dents: the shell and the glass pressed in where a car was hit, game/damage.js)
    shellPen.defines.USE_DENTS = '';
    mats.glass.defines.USE_DENTS = '';
    mats.cabin.defines.USE_DENTS = '';
    // (the side windows wound down in the car you drive: ROADMAP 4.5)
    mats.glass.defines.USE_CABIN = '';
    shellPen.defines.USE_CABIN = '';
    for (const m of [shellPen, mats.glass, mats.cabin]) sortDefines(m);
    const shellParts = [['body', mats.paint, 0, 1], ['tail', mats.tail, 0.5, 0], ['head', mats.head, 0.6, 0], ['trim', mats.dark, 0.55, 0], ['plate', mats.plate, 0.65, 0], ['chrome', mats.chrome, 0.7, 0]];
    for (const kind of Object.keys(KINDS)) {
      const b = build(kind);
      const n = kind === 'bus' ? 12 : DRAWN_ONLY.has(kind) ? 8 : cap;
      const shellOf = (src) => {
        const shell = merge(shellParts.map(([k]) => src[k]));
        const cnt = shell.attributes.position.count;
        const ids = new Float32Array(cnt);
        const rows = new Float32Array(cnt);
        const tint = new Float32Array(cnt);
        let o = 0;
        for (const [k, mat, part, t] of shellParts) {
          const c = (src[k].index ? src[k].index.count : src[k].attributes.position.count);
          ids.fill(part, o, o + c);
          rows.fill(penRow(mat), o, o + c);
          tint.fill(t, o, o + c);
          o += c;
        }
        shell.setAttribute('aId', new THREE.BufferAttribute(ids, 1));
        shell.setAttribute('aMat', new THREE.BufferAttribute(rows, 1));
        shell.setAttribute('aTint', new THREE.BufferAttribute(tint, 1));
        return shell;
      };
      // (what the sun sees of a car: its body and glasshouse in one shape, in fewer points (build's
      // sunBody), drawn with the shell's own instances - every part of a car has the car's matrix -
      // so a kind of car is one draw in the sun's view)
      const sun = byCorners(b.sunBody);
      // (ROADMAP 19.1) a make of it for each distance: [the full one, some way off, far off] - each
      // its shell and its glass, and the sun's view of the cars drawn with it
      // (the glass of every make is the full one's - the windows exactly as they are, at the distance
      // where the body is in fewer points - and one draw of it for all the cars of the kind, whatever make
      // their body is: each make added is a draw of its body, no more)
      let glass0 = null;
      const makes = b.lod.map((src, i) => {
        const parts = src ? { ...b, ...src } : b;
        if (!glass0) {
          glass0 = new Pool(scene, parts.glass, mats.glass, n, true);
          glass0.mesh.userData.noShadow = true;
        }
        const L = { shell: new Pool(scene, shellOf(parts), shellPen, n, true), glass: glass0, ownGlass: i === 0, sun: null };
        L.shell.mesh.userData.noShadow = true;
        L.sun = new THREE.InstancedMesh(sun, mats.paint.userData.depth, n);
        L.sun.instanceMatrix = L.shell.mesh.instanceMatrix;
        L.sun.frustumCulled = false;
        L.sun.count = 0;
        L.sun.visible = false;
        L.sun.layers.set(LAYERS.SUN);
        L.sun.userData.dynamic = true;
        scene.add(L.sun);
        return L;
      });
      const P = (this.kinds[kind] = {
        b,
        makes,
        shell: makes[0].shell,
        glass: makes[0].glass,
        sun: makes[0].sun,
        // (only the cars you drive: a few)
        inside: new Pool(scene, b.inside, mats.cabin, 6, true),
      });
      P.inside.mesh.userData.noShadow = true;
      P.inside.mesh.userData.noReflect = true;
    }
    const tyre = new THREE.CylinderGeometry(1, 1, 0.3, 20).rotateZ(Math.PI / 2);
    // (ROADMAP 28.23) the wheel of a car near enough to see it: a tyre with shoulders and two grooves round its
    // tread, a dark disc inside it (the brake, behind the spokes); a rim with its lip, five spokes in pairs, the
    // nuts and the cap. Further off, the plain ones below.
    const tyreFine = merge([
      lathe([[-0.15, 0.62], [-0.15, 0.9], [-0.105, 1.0], [-0.05, 1.0], [-0.044, 0.972], [-0.03, 0.972], [-0.024, 1.0], [0.024, 1.0], [0.03, 0.972], [0.044, 0.972], [0.05, 1.0], [0.105, 1.0], [0.15, 0.9], [0.15, 0.62]], { axis: 'x', segs: 20 }),
      lathe([[-0.154, 0.74], [-0.154, 0.8], [-0.148, 0.8]], { axis: 'x', segs: 20 }),
      lathe([[0.148, 0.8], [0.154, 0.8], [0.154, 0.74]], { axis: 'x', segs: 20 }),
      lathe([[0.0, 0.0], [0.0, 0.62], [0.012, 0.62], [0.012, 0.0]], { axis: 'x', segs: 14 }),
    ]);
    const rimFine = [
      lathe([[-0.07, 0.6], [-0.07, 0.66], [0.07, 0.66], [0.07, 0.6], [0.04, 0.57], [-0.04, 0.57]], { axis: 'x', segs: 18 }),
      lathe([[-0.06, 0.0], [-0.06, 0.13], [-0.03, 0.16], [0.03, 0.16], [0.06, 0.13], [0.06, 0.0]], { axis: 'x', segs: 10 }),
    ];
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      for (const da of [-0.16, 0.16]) rimFine.push(rod([0, Math.cos(a) * 0.12, Math.sin(a) * 0.12], [0, Math.cos(a + da) * 0.6, Math.sin(a + da) * 0.6], 0.045, 0.034, 5));
      rimFine.push(rod([-0.066, Math.cos(a + 0.63) * 0.095, Math.sin(a + 0.63) * 0.095], [0.066, Math.cos(a + 0.63) * 0.095, Math.sin(a + 0.63) * 0.095], 0.02, 0.02, 5));
    }
    // the rim: a dished disc and five spokes
    const rimParts = [new THREE.CylinderGeometry(0.7, 0.7, 0.02, 16).rotateZ(Math.PI / 2).toNonIndexed(), new THREE.CylinderGeometry(0.16, 0.16, 0.06, 10).rotateZ(Math.PI / 2).translate(0.02, 0, 0).toNonIndexed()];
    for (let k = 0; k < 5; k++) {
      const sp = new THREE.BoxGeometry(0.04, 0.6, 0.14);
      sp.translate(0.015, 0.33, 0);
      sp.rotateX((k / 5) * Math.PI * 2);
      rimParts.push(sp.toNonIndexed());
    }
    const rim = merge(rimParts);
    this.tyres = new Pool(scene, tyre, mats.tyre, cap * 4);
    this.rims = new Pool(scene, rim, mats.rim, cap * 4);
    this.tyresFine = new Pool(scene, tyreFine, mats.tyre, 72);
    this.rimsFine = new Pool(scene, merge(rimFine), mats.rim, 72);
    this.rimsFine.mesh.userData.noShadow = true;
    this.rimsFine.mesh.userData.noReflect = true;
    // (ROADMAP 19.1) the wheels of the cars further off: a tyre of twelve sides and of eight, the rim
    // a plain disc (its five spokes are under a pixel there)
    this.tyreMakes = [this.tyres];
    this.rimMakes = [this.rims];
    if (GFX.carLod) {
      this.tyreMakes.push(new Pool(scene, new THREE.CylinderGeometry(1, 1, 0.3, 8).rotateZ(Math.PI / 2), mats.tyre, cap * 4));
      this.rimMakes.push(new Pool(scene, new THREE.CylinderGeometry(0.7, 0.7, 0.02, 6).rotateZ(Math.PI / 2), mats.rim, cap * 4));
    }
    // (a rim's shadow is inside its tyre's; in the mirror it is a smear inside the tyre's)
    for (const r of this.rimMakes) {
      r.mesh.userData.noShadow = true;
      r.mesh.userData.noReflect = true;
    }
    // (the near cars' own wheels: last in the lists, so each frame they are counted and closed with the rest)
    this.tyreMakes.push(this.tyresFine);
    this.rimMakes.push(this.rimsFine);
    // (where this frame's cars are seen from, and the pixels a metre is one metre from there: view)
    this.eye = new THREE.Vector3();
    this.ppmK = Infinity;
    // (the make each car had a frame ago, by where it stands - a parked car, or one that is waiting: a
    // moving one is new every frame and has none - and this frame's)
    this._lodWas = new Map();
    this._lodNow = new Map();
    // a taxi's sign, a police car's light bar and its stripe, a van's roof rack
    this.lightBox = new Pool(scene, new THREE.BoxGeometry(1, 1, 1), mats.light, cap * 3);
    this.trimBox = new Pool(scene, new THREE.BoxGeometry(1, 1, 1), mats.trim, cap * 4);
    this.paintColor = new Map();
  }

  // the box round a car of this kind, in its own frame
  // (ROADMAP 19.1) this frame's eye: the camera, and how tall its picture is in pixels - before the
  // frame's cars are put down (game/game.js)
  view(camera, heightPx) {
    this.eye.copy(camera.position);
    this.ppmK = camera.isPerspectiveCamera && heightPx > 0 ? heightPx / (2 * Math.tan((camera.fov * Math.PI) / 360)) : Infinity;
  }

  // (how many wheels are down so far this frame, of every make: game/traffic.js keeps room by it)
  get wheelsUsed() {
    let n = 0;
    for (const t of this.tyreMakes) n += t.n;
    return n;
  }

  boxOf(kind) {
    const K = (this.kinds[kind] || this.kinds.sedan).b.K;
    return new THREE.Box3(new THREE.Vector3(-K.W / 2, 0, -K.len / 2), new THREE.Vector3(K.W / 2, K.roofY + 0.04, K.len / 2));
  }

  col(c) {
    // (a car's colour array keeps its linear copy: no key to build every frame)
    if (c._carLin) return c._carLin;
    const key = c.join(',');
    let v = this.paintColor.get(key);
    if (!v) {
      v = lin3(c[0], c[1], c[2]);
      this.paintColor.set(key, v);
    }
    c._carLin = v;
    return v;
  }

  /**
   * One car: kind (sports | sedan | van), its colour (sRGB), where it is and where it points.
   * o: { spin (wheel angle), steer, extra: 'taxi' | 'police', siren: 0..1 blink phase, scale,
   *      lift (bounce), tilt, roll, reveal: a drawn car turning from the drawing into the car
   *      ({ pre: world matrix pressing it flat, sweep, band }) }
   */
  draw(kind, color, x, y, z, yaw, o = {}) {
    this.drawCar(kind, color, x, y, z, yaw, o);
    // (what is put down after it is not part of this car)
    _carDOn = false;
  }

  // (the smart drawing, render/motion.js) the same car a frame ago: the nearest of its kind within
  // 4 m of where it is; its parts were where the way it has moved since takes them back to
  carWas(kind, x, y, z) {
    const was = this._was || (this._was = []);
    const now = this._now || (this._now = []);
    const spare = this._spare || (this._spare = []);
    let best = null;
    let bd = 16;
    for (let i = 0; i < was.length; i++) {
      const c = was[i];
      if (c.used || c.kind !== kind) continue;
      const d = (c.x - x) * (c.x - x) + (c.y - y) * (c.y - y) + (c.z - z) * (c.z - z);
      if (d < bd) {
        bd = d;
        best = c;
      }
    }
    const rec = spare.pop() || { kind: '', x: 0, y: 0, z: 0, used: false, m: new THREE.Matrix4() };
    rec.kind = kind;
    rec.x = x;
    rec.y = y;
    rec.z = z;
    rec.used = false;
    rec.m.copy(_m);
    now.push(rec);
    _carDOn = !!best;
    if (best) {
      best.used = true;
      _carD.multiplyMatrices(best.m, _carInv.copy(_m).invert());
    }
  }

  drawCar(kind, color, x, y, z, yaw, o) {
    const P = this.kinds[kind] || this.kinds.sedan;
    const K = P.b.K;
    const s = o.scale || 1;
    const rv = o.reveal || null;
    // (damage, game/damage.js: dents, the glass, a flat tyre that drops its corner)
    const D = o.dmg || null;
    let tilt = o.tilt || 0;
    let roll = o.roll || 0;
    const flat = D && D.flat >= 0 ? P.b.wheels[D.flat] : null;
    if (flat) {
      tilt += flat.z > 0 ? 0.035 : -0.035;
      roll -= flat.sd * 0.04;
    }
    _e.set(tilt, yaw, roll, 'YXZ');
    _q.setFromEuler(_e);
    _m.compose(_p.set(x, y + (o.lift || 0), z), _q, _s.set(s, s * (o.squash || 1), s));
    if (rv) _m.premultiply(rv.pre);
    if (motion.on) this.carWas(kind, x, y, z);
    const part = ((Math.abs(x * 0.37 + z * 0.11) % 1) + 1) % 1;
    // (ROADMAP 19.1) which make of it: by how many pixels a metre of it is in the picture, at its
    // near end. The car you drive, and one still turning from a drawing into a car, the full one
    let lv = 0;
    if (P.makes.length > 1 && !rv && !o.open && !GFX.off) {
      const E = this.eye;
      const d = Math.hypot(x - E.x, y - E.y, z - E.z) - K.len * 0.5 * s;
      const ppm = (this.ppmK * s) / Math.max(0.5, d);
      const key = Math.imul(Math.round(x * 4), 73856093) ^ Math.imul(Math.round(z * 4), 19349663);
      const was = this._lodWas.get(key);
      if (was === undefined) lv = ppm < LOD_FAR ? 2 : ppm < LOD_MID ? 1 : 0;
      else {
        // (farther only once the line is passed by 8%, nearer only once it is passed back by 8%)
        lv = was;
        while (lv < 2 && ppm < LOD_LINES[lv] * (1 - LOD_HOLD)) lv++;
        while (lv > 0 && ppm > LOD_LINES[lv - 1] * (1 + LOD_HOLD)) lv--;
      }
      this._lodNow.set(key, lv);
    }
    const make = P.makes[lv];
    make.shell.push(_m, this.col(color), part, rv, D, o.open ? -1 : 0);
    make.glass.push(_m, D && D.glass ? (D.glass > 1 ? GLASS_BROKEN : GLASS_CRACKED) : WHITE, part + 0.3, rv, D, o.open ? -1 : 0);
    // (the wheels in fewer points only far off: some way off, a car's own are all but as they were, and a draw less)
    // (ROADMAP 28.23: a car near - within some 30 m - on the wheels as a wheel is made, while there is room for them)
    const near = lv === 0 && this.tyresFine.n + 6 <= 72 && Math.hypot(x - this.eye.x, z - this.eye.z) < 30;
    const tyres = near ? this.tyresFine : lv === 2 && this.tyreMakes.length > 1 ? this.tyreMakes[1] : this.tyres;
    const rims = near ? this.rimsFine : lv === 2 && this.rimMakes.length > 1 ? this.rimMakes[1] : this.rims;
    // (ROADMAP 4.5) the car you drive: its side windows down, the inside seen through them
    if (o.open) {
      P.inside.push(_m, WHITE, part + 0.5, null, D);
      this.seats(K, _m);
    }
    // the wheels: they roll, the front ones steer
    // (ROADMAP 11.20: none of its own - wheels drawn onto it go round in their place, game/fuse.js)
    const wheels = o.noWheels ? NO_WHEELS : P.b.wheels;
    for (let wi = 0; wi < wheels.length; wi++) {
      const w = wheels[wi];
      _e.set(o.spin || 0, w.z > 0 ? o.steer || 0 : 0, 0, 'YXZ');
      _q.setFromEuler(_e);
      // (a flat one sits squashed on its rim)
      const wr = w === flat ? w.r * 0.74 : w.r;
      _w.compose(_p.set(w.x, wr, w.z), _q, _s.set(w.tw, wr, w.r));
      _w.premultiply(_m);
      tyres.push(_w, WHITE, part + 0.7, rv);
      // (the plain rim is a disc on the tyre's outer face; the made one sits in the tyre, its lip just proud of the wall)
      _w.compose(_p.set(w.x + w.sd * (near ? 0.15 * w.tw - 0.058 : 0.15 * w.tw + 0.015), wr, w.z), _q, _s.set(1, w.r, w.r));
      _w.premultiply(_m);
      rims.push(_w, o.rim || WHITE, part + 0.8, rv);
    }
    // (ROADMAP 4.6) the car's own frame, for what is drawn on it (game/vehicles.js); the garage's
    // upgrades you can see: a scoop on the hood and pipes, a bull bar, skirts, a roof rack
    if (o.matrixOut) o.matrixOut.copy(_m);
    if (o.mods) this.mods(K, _m, o.mods, rv);
    const top = K.roofY;
    // the turn signal blinking on that side (1: its left, -1: its right)
    if (o.signal) {
      const on = Math.floor(performance.now() / 350) % 2 === 0;
      const S = K.sig;
      // (2: both sides, the hazards)
      for (const sd of o.signal === 2 ? HAZARD_SIDES : o.signal > 0 ? LEFT_SIDE : RIGHT_SIDE) {
        this.box(this.lightBox, _m, sd * S.fx, S.fy, S.fz, 0.16, 0.08, 0.05, on ? AMBER_ON : AMBER_OFF, rv);
        this.box(this.lightBox, _m, sd * S.rx, S.ry, S.rz, 0.16, 0.08, 0.05, on ? AMBER_ON : AMBER_OFF, rv);
      }
    }
    if (o.extra === 'taxi') {
      this.box(this.lightBox, _m, 0, top + 0.13, -0.1, 0.8, 0.24, 0.3, o.busy ? TAXI_BUSY : TAXI_LIGHT, rv);
    } else if (o.extra === 'police') {
      const blink = o.siren !== undefined ? o.siren : -1;
      const red = blink < 0 ? RED_OFF : blink ? RED_ON : RED_OFF;
      const blue = blink < 0 ? BLUE_OFF : blink ? BLUE_OFF : BLUE_ON;
      this.box(this.lightBox, _m, -0.32, top + 0.1, -0.15, 0.6, 0.16, 0.3, red, rv);
      this.box(this.lightBox, _m, 0.32, top + 0.1, -0.15, 0.6, 0.16, 0.3, blue, rv);
      // the black stripe along the doors (the car itself is white)
      for (let sd = -1; sd <= 1; sd += 2) this.box(this.trimBox, _m, sd * (K.W / 2 - 0.02), 0.66, 0, 0.04, 0.3, K.len * 0.5, POLICE_STRIPE, rv);
    } else if (o.extra === 'bus') {
      // the band of colour under the windows, the route sign over the windscreen, the doors
      for (let sd = -1; sd <= 1; sd += 2) this.box(this.trimBox, _m, sd * (K.W / 2 - 0.02), 1.55, -0.2, 0.04, 0.22, K.len * 0.94, BUS_BAND, rv);
      this.box(this.lightBox, _m, 0, 2.86, K.len / 2 - 0.12, 1.5, 0.26, 0.06, BUS_SIGN, rv);
      this.box(this.trimBox, _m, K.W / 2 + 0.005, 1.5, K.len / 2 - 1.4, 0.02, 2.2, 1.1, BUS_DOOR, rv);
      this.box(this.trimBox, _m, K.W / 2 + 0.005, 1.5, -0.4, 0.02, 2.2, 1.1, BUS_DOOR, rv);
    } else if (kind === 'van' && o.extra !== 'plain') {
      this.box(this.trimBox, _m, 0, top + 0.06, -0.3, K.W * 0.8, 0.06, K.len * 0.55, VAN_RACK, rv);
    } else if (o.extra === 'ambulance') {
      // a red band and an orange one along the box, the lights on its front corners and on the cab
      const blink = o.siren !== undefined ? o.siren : -1;
      for (let sd = -1; sd <= 1; sd += 2) {
        this.box(this.trimBox, _m, sd * (K.W / 2 - 0.0), 1.05, -0.35, 0.04, 0.24, K.len * 0.62, AMB_RED, rv);
        this.box(this.trimBox, _m, sd * (K.W / 2 - 0.0), 1.86, -0.35, 0.04, 0.12, K.len * 0.62, AMB_ORANGE, rv);
        this.box(this.lightBox, _m, sd * 0.78, 2.66, K.len * 0.16, 0.34, 0.14, 0.22, blink < 0 ? RED_OFF : (blink ? sd > 0 : sd < 0) ? RED_ON : RED_OFF, rv);
      }
      this.box(this.lightBox, _m, 0, top + 0.08, K.len / 2 - 1.55, 0.9, 0.13, 0.26, blink < 0 ? WHITE_OFF : blink ? WHITE_ON : RED_ON, rv);
    } else if (o.extra === 'fire') {
      // the white band along the body, the ladder on top, the light bar on the cab
      const blink = o.siren !== undefined ? o.siren : -1;
      // (the ladder lies on two supports over the body, out over the cab's roof)
      const ly = top + 0.16;
      const lz = -0.35;
      const ll = K.len * 0.8;
      for (let sd = -1; sd <= 1; sd += 2) {
        this.box(this.trimBox, _m, sd * (K.W / 2 - 0.0), 1.28, -0.4, 0.04, 0.16, K.len * 0.66, FIRE_BAND, rv);
        this.box(this.trimBox, _m, sd * 0.42, ly, lz, 0.08, 0.14, ll, STEEL_BAR, rv);
      }
      const n = 16;
      for (let i = 0; i <= n; i++) this.box(this.trimBox, _m, 0, ly, lz - ll / 2 + (ll * i) / n, 0.84, 0.06, 0.06, STEEL_BAR, rv);
      for (const z of [-K.len * 0.38, K.len * 0.02]) this.box(this.trimBox, _m, 0, (2.3 + ly) / 2, z, 0.5, ly - 2.3, 0.18, GARBAGE_DARK, rv);
      this.box(this.lightBox, _m, -0.36, top + 0.09, K.len * 0.4 - 0.15, 0.62, 0.16, 0.26, blink < 0 ? RED_OFF : blink ? RED_ON : RED_OFF, rv);
      this.box(this.lightBox, _m, 0.36, top + 0.09, K.len * 0.4 - 0.15, 0.62, 0.16, 0.26, blink < 0 ? RED_OFF : blink ? RED_OFF : RED_ON, rv);
    } else if (o.extra === 'garbage') {
      // the hopper at the back, a yellow stripe along the body
      this.box(this.trimBox, _m, 0, 1.25, -K.len / 2 - 0.25, K.W * 0.92, 1.7, 0.5, GARBAGE_DARK, rv);
      this.box(this.trimBox, _m, 0, 0.62, -K.len / 2 - 0.42, K.W * 0.9, 0.08, 0.4, STEEL_BAR, rv);
      for (let sd = -1; sd <= 1; sd += 2) this.box(this.trimBox, _m, sd * (K.W / 2 + 0.01), 1.1, -0.6, 0.04, 0.16, K.len * 0.6, GARBAGE_STRIPE, rv);
    } else if (o.extra === 'classic') {
      // chrome bumpers, a white stripe down the sides
      this.box(this.trimBox, _m, 0, K.clear + 0.2, K.len / 2 + 0.03, K.W * 0.92, 0.13, 0.12, CHROME, rv);
      this.box(this.trimBox, _m, 0, K.clear + 0.2, -K.len / 2 - 0.03, K.W * 0.92, 0.13, 0.12, CHROME, rv);
      for (let sd = -1; sd <= 1; sd += 2) this.box(this.trimBox, _m, sd * (K.W / 2 - 0.01), 0.62, 0.1, 0.03, 0.07, K.len * 0.78, FIRE_BAND, rv);
    } else if (o.extra === 'limo') {
      for (let sd = -1; sd <= 1; sd += 2) this.box(this.trimBox, _m, sd * (K.W / 2 - 0.03), 0.6, 0, 0.03, 0.05, K.len * 0.86, CHROME, rv);
    } else if (o.extra) this.drawnTrim(o.extra, kind, K, P, o, rv);
  }

  // (v5, ROADMAP 11.41) the catalog's cars: what each has on it
  drawnTrim(extra, kind, K, P, o, rv) {
    const L = K.len;
    if (extra === 'hyper') {
      // the wing on two struts over the tail, its end plates; the intakes behind the doors; the
      // diffuser's fins and four pipes; a bar of neon under it
      const zw = -L / 2 + 0.32;
      for (let sd = -1; sd <= 1; sd += 2) {
        this.box(this.trimBox, _m, sd * 0.5, 1.0, zw, 0.06, 0.32, 0.16, GARBAGE_DARK, rv);
        this.box(this.trimBox, _m, sd * K.W * 0.47, 1.22, zw, 0.04, 0.16, 0.42, GARBAGE_DARK, rv);
        this.box(this.trimBox, _m, sd * 0.96, 0.56, -0.25, 0.05, 0.2, 0.7, GARBAGE_DARK, rv);
      }
      this.box(this.trimBox, _m, 0, 1.17, zw, K.W * 0.94, 0.05, 0.4, GARBAGE_DARK, rv);
      for (let k = -1; k <= 1; k++) this.box(this.trimBox, _m, k * 0.45, K.clear + 0.1, -L / 2 + 0.06, 0.04, 0.18, 0.3, GARBAGE_DARK, rv);
      for (const x of [-0.62, -0.46, 0.46, 0.62]) this.box(this.trimBox, _m, x, K.clear + 0.22, -L / 2 - 0.02, 0.11, 0.11, 0.08, CHROME, rv);
      this.box(this.lightBox, _m, 0, 0.07, 0, K.W * 0.78, 0.03, L * 0.66, NEON_UNDER, rv);
    } else if (extra === 'beacon') {
      // (ROADMAP 28.26) an unmarked pursuit car: the one lamp put on its roof, over the driver - what tells it from the
      // family saloon it is built on, on the street and in its drawing. Flashing while it is driven
      const blink = o.siren !== undefined ? o.siren : -1;
      this.box(this.trimBox, _m, 0.34, K.roofY + 0.03, 0.12, 0.26, 0.06, 0.26, GARBAGE_DARK, rv);
      this.box(this.lightBox, _m, 0.34, K.roofY + 0.12, 0.12, 0.17, 0.13, 0.17, blink > 0 ? BLUE_ON : BEACON_IDLE, rv);
    } else if (extra === 'muscle') {
      // a scoop on the hood, its mouth chrome; a ducktail on the deck; pipes along the sills;
      // chrome bumpers; a white stripe down each side
      this.box(this.trimBox, _m, 0, K.hood.y + 0.07, K.hood.z, 0.56, 0.14, 0.9, GARBAGE_DARK, rv);
      this.box(this.trimBox, _m, 0, K.hood.y + 0.1, K.hood.z + 0.46, 0.5, 0.1, 0.03, CHROME, rv);
      this.box(this.trimBox, _m, 0, 1.03, -L / 2 + 0.12, K.W * 0.84, 0.06, 0.24, GARBAGE_DARK, rv);
      this.box(this.trimBox, _m, 0, K.clear + 0.2, L / 2 + 0.03, K.W * 0.9, 0.12, 0.1, CHROME, rv);
      this.box(this.trimBox, _m, 0, K.clear + 0.2, -L / 2 - 0.03, K.W * 0.9, 0.12, 0.1, CHROME, rv);
      for (let sd = -1; sd <= 1; sd += 2) {
        this.box(this.trimBox, _m, sd * (K.W / 2 + 0.02), K.clear + 0.08, 0.1, 0.09, 0.09, L * 0.42, CHROME, rv);
        this.box(this.trimBox, _m, sd * (K.W / 2 - 0.02), 0.7, 0.05, 0.03, 0.08, L * 0.8, FIRE_BAND, rv);
      }
    } else if (extra === 'monster') {
      // a roll bar over the bed, two stacks behind the cab, a bar of lamps on its roof, the
      // shock absorbers down to each wheel
      const bedY = 1.95;
      const zb = -L / 2 + 1.05;
      for (let sd = -1; sd <= 1; sd += 2) {
        this.box(this.trimBox, _m, sd * 0.86, bedY + 0.32, zb, 0.09, 0.64, 0.09, CHROME, rv);
        this.box(this.trimBox, _m, sd * 0.62, bedY + 0.52, K.cab.zr - 0.12, 0.13, 1.05, 0.13, CHROME, rv);
      }
      this.box(this.trimBox, _m, 0, bedY + 0.64, zb, 1.8, 0.09, 0.09, CHROME, rv);
      for (const x of [-0.6, -0.2, 0.2, 0.6]) this.box(this.lightBox, _m, x, K.roofY + 0.09, K.cab.zf - 0.4, 0.3, 0.14, 0.12, WHITE_ON, rv);
      for (const w of P.b.wheels) this.box(this.trimBox, _m, w.sd * 1.06, w.r + 0.3, w.z, 0.08, 0.62, 0.12, STEEL_BAR, rv);
    } else if (extra === 'armored') {
      // a turret on the roof and its gun, a ram before its nose, steel plates along the sides,
      // the red and the blue on the cab blinking as it goes
      const blink = o.siren !== undefined ? o.siren : -1;
      const ty = K.roofY;
      this.box(this.trimBox, _m, 0, ty + 0.2, -0.3, 0.95, 0.38, 1.0, GARBAGE_DARK, rv);
      this.box(this.trimBox, _m, 0, ty + 0.24, 0.6, 0.12, 0.12, 1.1, GARBAGE_DARK, rv);
      this.box(this.trimBox, _m, 0, K.clear + 0.35, L / 2 + 0.16, K.W * 0.96, 0.12, 0.12, STEEL_BAR, rv);
      this.box(this.trimBox, _m, 0, K.clear + 0.75, L / 2 + 0.12, K.W * 0.9, 0.12, 0.12, STEEL_BAR, rv);
      for (let sd = -1; sd <= 1; sd += 2) {
        this.box(this.trimBox, _m, sd * 0.6, K.clear + 0.55, L / 2 + 0.14, 0.12, 0.6, 0.1, STEEL_BAR, rv);
        this.box(this.trimBox, _m, sd * (K.W / 2 + 0.01), 1.15, -0.4, 0.04, 0.7, L * 0.62, ARMOR_PLATE, rv);
        const on = blink > 0 ? sd < 0 : blink === 0 ? sd > 0 : false;
        this.box(this.lightBox, _m, sd * 0.3, ty + 0.06, L * 0.22, 0.5, 0.12, 0.2, sd < 0 ? (on ? RED_ON : RED_OFF) : on ? BLUE_ON : BLUE_OFF, rv);
      }
    }
  }

  mods(K, m, U, rv) {
    const L = K.len;
    if (U.engine >= 1) {
      // (the scoop: black, its mouth chrome from the third step)
      this.box(this.trimBox, m, 0, K.hood.y + 0.035, K.hood.z, 0.46, 0.08, 0.62, GARBAGE_DARK, rv);
      if (U.engine >= 2) this.box(this.trimBox, m, 0, K.hood.y + 0.05, K.hood.z + 0.31, 0.4, 0.05, 0.03, CHROME, rv);
    }
    if (U.engine >= 3) for (let sd = -1; sd <= 1; sd += 2) this.box(this.trimBox, m, sd * 0.42, K.clear + 0.12, -L / 2 - 0.1, 0.13, 0.13, 0.3, CHROME, rv);
    if (U.armor >= 1) {
      for (let sd = -1; sd <= 1; sd += 2) this.box(this.trimBox, m, sd * 0.42, 0.62, L / 2 + 0.14, 0.08, 0.6, 0.08, GARBAGE_DARK, rv);
      this.box(this.trimBox, m, 0, 0.86, L / 2 + 0.14, 1.0, 0.08, 0.08, GARBAGE_DARK, rv);
      this.box(this.trimBox, m, 0, 0.5, L / 2 + 0.14, 1.0, 0.08, 0.08, GARBAGE_DARK, rv);
    }
    if (U.armor >= 2) for (let sd = -1; sd <= 1; sd += 2) this.box(this.trimBox, m, sd * (K.W / 2 - 0.04), K.clear + 0.14, 0, 0.07, 0.16, L * 0.5, GARBAGE_DARK, rv);
    if (U.armor >= 3) {
      const y = K.roofY + 0.09;
      for (let sd = -1; sd <= 1; sd += 2) this.box(this.trimBox, m, sd * 0.45, y, (K.cab.zr + K.cab.zf) / 2, 0.05, 0.05, (K.cab.zf - K.cab.zr) * 0.45, CHROME, rv);
      for (const k of [-1, 0, 1]) this.box(this.trimBox, m, 0, y, (K.cab.zr + K.cab.zf) / 2 + k * (K.cab.zf - K.cab.zr) * 0.18, 0.95, 0.05, 0.05, CHROME, rv);
    }
  }

  // the inside seen through the open windows of the car you drive: the two seats in front - each a
  // cushion between its bolsters and a back raked over it, bolstered too, a headrest on its two posts
  // - the bench behind them if there is room, the wheel (a rim on three spokes, on its column, tilted
  // to the one driving), the dashboard with the hood over the dials, the console between the seats
  // with the gear lever, and the mirror at the top of the windscreen
  seats(K, m) {
    const S = K.seat;
    const C = K.cab;
    const y0 = S.y + 0.42;
    const RAKE = -0.2;
    for (let sd = -1; sd <= 1; sd += 2) {
      const x = sd * S.s;
      this.box(this.trimBox, m, x, y0 - 0.04, S.u - 0.05, 0.42, 0.11, 0.5, SEAT, null);
      for (const b of [-1, 1]) this.box(this.trimBox, m, x + b * 0.22, y0, S.u - 0.04, 0.07, 0.12, 0.5, SEAT_EDGE, null);
      this.boxR(this.trimBox, m, x, y0 + 0.3, S.u - 0.33, 0.4, 0.62, 0.1, RAKE, SEAT);
      for (const b of [-1, 1]) this.boxR(this.trimBox, m, x + b * 0.215, y0 + 0.27, S.u - 0.31, 0.07, 0.56, 0.15, RAKE, SEAT_EDGE);
      this.boxR(this.trimBox, m, x, y0 + 0.76, S.u - 0.44, 0.25, 0.16, 0.09, RAKE, SEAT);
      for (const b of [-1, 1]) this.box(this.trimBox, m, x + b * 0.075, y0 + 0.66, S.u - 0.41, 0.014, 0.07, 0.014, CHROME, null);
    }
    // (kept inside the body where it rounds in under the windows)
    if (S.u - C.zr > 1.25) {
      this.box(this.trimBox, m, 0, S.y + 0.6, C.zr + 0.32, S.s * 2 + 0.3, 0.5, 0.14, SEAT, null);
      this.box(this.trimBox, m, 0, S.y + 0.36, C.zr + 0.55, S.s * 2 + 0.3, 0.12, 0.42, SEAT, null);
    }
    // the wheel, on the driver's side (its left: +x): a rim of twelve, three spokes, the boss, the
    // column into the dash
    const wx = S.s;
    const wy = S.y + 1.0;
    const wz = S.u + 0.58;
    const TILT = 0.45;
    const R = 0.17;
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      _r.makeRotationZ(a + Math.PI / 2).scale(_s2.set(0.095, 0.03, 0.03)).setPosition(Math.cos(a) * R, Math.sin(a) * R, 0);
      this.wheelBit(m, wx, wy, wz, TILT, _r, DASH);
    }
    for (const a of [0, Math.PI, -Math.PI / 2]) {
      _r.makeRotationZ(a).scale(_s2.set(R, 0.035, 0.018)).setPosition(Math.cos(a) * R * 0.5, Math.sin(a) * R * 0.5, 0);
      this.wheelBit(m, wx, wy, wz, TILT, _r, DASH);
    }
    _r.makeScale(0.08, 0.07, 0.05).setPosition(0, 0, 0.01);
    this.wheelBit(m, wx, wy, wz, TILT, _r, DASH_HI);
    _r.makeScale(0.05, 0.05, 0.3).setPosition(0, 0, 0.17);
    this.wheelBit(m, wx, wy, wz, TILT, _r, DASH);
    // the dashboard, the hood over the dials, the console and its lever, the mirror
    const dz = Math.min(S.u + 0.85, C.zf - 0.15);
    this.box(this.trimBox, m, 0, S.y + 0.83, dz, S.s * 2 + 0.2, 0.14, 0.3, DASH, null);
    this.box(this.trimBox, m, wx, S.y + 0.95, dz - 0.08, 0.36, 0.07, 0.18, DASH, null);
    this.box(this.trimBox, m, wx, S.y + 0.9, dz - 0.17, 0.3, 0.1, 0.01, DIALS, null);
    this.box(this.trimBox, m, 0, y0 - 0.02, S.u + 0.12, 0.18, 0.2, 0.7, DASH, null);
    this.box(this.trimBox, m, 0, y0 + 0.14, S.u + 0.3, 0.02, 0.14, 0.02, CHROME, null);
    this.box(this.trimBox, m, 0, y0 + 0.22, S.u + 0.3, 0.045, 0.045, 0.045, DASH_HI, null);
    const zTop = K.glass.tC * K.len - K.len / 2;
    this.box(this.trimBox, m, 0, K.roofY - 0.1, zTop - 0.06, 0.24, 0.07, 0.025, DASH, null);
    this.box(this.trimBox, m, 0, K.roofY - 0.04, zTop - 0.04, 0.02, 0.07, 0.02, DASH, null);
  }

  // a box turned back (about its own x) by rx
  boxR(pool, base, x, y, z, w, h, d, rx, color, rv = null) {
    _w.makeRotationX(rx).scale(_s2.set(w, h, d)).setPosition(x, y, z);
    _w.premultiply(base);
    pool.push(_w, color, 0, rv);
  }

  // one piece of the wheel: L in the wheel's own frame (x across, y up its face, z along the column
  // towards the dash), the wheel at (x, y, z) in the car's, tilted to the driver
  wheelBit(base, x, y, z, tilt, L, color) {
    _w.makeRotationX(tilt).setPosition(x, y, z).multiply(L);
    _w.premultiply(base);
    this.trimBox.push(_w, color, 0, null);
  }

  box(pool, base, x, y, z, w, h, d, color, rv = null) {
    _w.makeScale(w, h, d).setPosition(x, y, z);
    _w.premultiply(base);
    pool.push(_w, color, 0, rv);
  }

  end() {
    const kinds = this._kindList || (this._kindList = Object.values(this.kinds));
    for (let i = 0; i < kinds.length; i++) {
      const P = kinds[i];
      for (let k = 0; k < P.makes.length; k++) {
        const L = P.makes[k];
        L.shell.end();
        if (L.ownGlass) L.glass.end();
        L.sun.count = L.shell.mesh.count;
        L.sun.visible = L.shell.mesh.visible;
      }
      P.inside.end();
    }
    for (let k = 0; k < this.tyreMakes.length; k++) {
      this.tyreMakes[k].end();
      this.rimMakes[k].end();
    }
    this.lightBox.end();
    this.trimBox.end();
    // (ROADMAP 19.1) the makes of this frame's cars are what the next frame's had 'a frame ago'
    const was = this._lodWas;
    this._lodWas = this._lodNow;
    this._lodNow = was;
    was.clear();
    // (the smart drawing: this frame's cars are the last frame's for the next)
    if (this._now) {
      const was = this._was;
      for (let i = 0; i < was.length; i++) this._spare.push(was[i]);
      was.length = 0;
      this._was = this._now;
      this._now = was;
    }
  }
}

export { KINDS };
