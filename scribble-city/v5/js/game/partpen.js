import { penSay, CATS, CAT_ORDER } from './partnet.js';
import { rotorLift, takeoffOf, WING_TOP } from './fusedraw.js';
import { lookOf } from './itemlook.js';
import { designOf, variantOf, DESIGNED } from './itemdesign.js';
import { gearDesign, GEAR_DESIGNED } from './geardesign.js';
import { ITEMS as CAT_ITEMS, CAT_NAME as CAT_NAMES } from './itemcat.js';
import { gunOf } from './partsum.js';
import { INKS } from './freeform.js';
import { clamp } from '../core/util.js';
import { PAR, PAR_ORDER, readPar, parSay, WORLD_PAR, WORLD_NAME, WORLD_ICON, parOpen, PAR_GATE } from './inkparts.js';
import { WORLD_SAY } from './gadgets.js';
import { BLUEPRINTS } from './blueprints.js';
import { worldSay } from '../ui/freedraw.js';
import { gearGone, parGone, isEarly } from './drawlock.js';

import { tr } from '../core/lang.js';
import { DRAWN_FIRST } from './finds.js';
// (ROADMAP 11.25) The part pen: a category said, a thing drawn - the game knows which of them.
//
// The pen out in the car, a row of three: a weapon, something it can do, protection. Over it, what
// the chosen one has, each drawn the way it is drawn. The line stays on the screen under the finger,
// wherever it is drawn; as it is drawn the game says which of them it is (game/partnet.js) - its name
// and its number by the pen ("cannon · damage 154"), it lights in the legend, and its place on the
// car lights up. The pen at rest (or ✓), the ink flies to that place and is the thing. None of them:
// it says so, and nothing goes on. Each category keeps the last one made: three buttons by the
// steering (1-3 on a computer) put it on in a moment, and take it off again.
//
// (ROADMAP 11.26) The thing is the drawing: what it is read as says what it does, the lines say what
// it looks like - each point of the ink flies to its own place on the car, and that is the thing
// (game/itemlook.js), as big as it was drawn by the car on the screen.
//
// (ROADMAP 11.27) The drawing decides: what it is drawn as is what goes on - nothing to tap to make
// it another. Not sure between two when the pen rests: a tip by the drawing, the two as they are
// drawn and what tells them apart ("wheel = cannon · stock = machine gun"), a little longer to draw
// it in - then the likelier of them. Drawn wrong: ↶ or the eraser, and drawn again. And the thing is
// designed (game/itemdesign.js): a machine gun, a cannon, wings, a balloon as such a thing is made,
// its proportions, its parts, its colour, its hand as drawn - the ink flies to the car, straightens
// onto it, and fills.

export const PEN_CATS = CAT_ORDER;
// (round 15, game/drawlock.js) the drawn parts as the pen offers them, 1-9 in this order: the water
// kit's propeller and what flies gone from the story; nothing on the road for a new player till the
// jump off the roof
export function parList(game) {
  return [...PAR_ORDER.filter((t) => !parGone(game, t)), ...(isEarly(game) && !game.lab ? [] : WORLD_PAR)];
}
// how long the pen rests before the drawing goes (ms): another line before that is more of it
export const PEN_REST = 1000;
export const PEN_REST_TOUCH = 1150;
// (ROADMAP 11.26) the two likeliest this near, the second at least this likely: not sure which (game/partnet.js askOf)
export { ASK_GAP, ASK_MIN } from './partnet.js';
// (ROADMAP 11.27) not sure: the tip out this much longer (ms) before the likelier goes on
export const TIP_MS = 1500;
// (R27, the owner's word: "the game recognises what I draw far too fast, before I have finished drawing it - two lines
// and it already recognises"; "two random lines must never be accepted") The pen named the drawing by the finger as
// it was drawn, and a second after any line lifted whatever the network thought likeliest went on the car - a line
// alone was a harpoon, a rotor, a ram (tools/test-partpen.mjs: an unfinished drawing went on three times in four, a
// random line or two nearly half the time). Now by how sure the reading is, and by what of the thing's picture is
// there (game/partnet.js penSay):
//   nothing is named while a line is being drawn, nor till the pen has rested a moment (NAME_REST);
//   sure of it, its picture all there - it is named, and goes on once the pen has rested (PEN_REST), as it did;
//   likely, all there - or sure of it, the drawing the hand's own and not the legend's picture - named with a
//   question, and the pen waits longer (LONG_REST) before it goes on;
//   read as a thing, but not all of its picture there yet (or neither sure nor all there) - named with a question,
//   and nothing goes on by itself, not as the pen is put away either: the rest of it is drawn, or ✓ says "this is it";
//   not sure at all, or a line or two of nothing - no name, and nothing goes on by itself (a line or two of nothing
//   goes on not even with ✓).
// The story's own drawings (force: the turbo, the rotor in the air) and a part chosen and then drawn (the drawn parts)
// are as they were.
export const NAME_REST = 450;
export const NAME_REST_TOUCH = 600;
export const LONG_REST = 2300;
export const LONG_REST_TOUCH = 2700;
// (ROADMAP 11.27) a moment after one went on, the legend says how to put it right
const MADE_MS = 3200;
const CAT_NAME = CAT_NAMES;
const NONE_SAY = { weapon: tr('לא זוהה נשק', 'No weapon recognized'), func: tr('לא זוהה אמצעי תנועה', 'No way of moving recognized'), armor: tr('לא זוהה אמצעי הגנה', 'No protection recognized') };
// (ROADMAP 11.27) what tells each thing from the others as it is drawn - the tip's word for it
const TELL = Object.fromEntries(Object.entries(CAT_ITEMS).map(([id, it]) => [id, it.tell]));
const CAT_ICON = {
  weapon: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7"/><path d="M12 2 V8 M12 16 V22 M2 12 H8 M16 12 H22"/></svg>',
  func: '<svg viewBox="0 0 24 24"><path d="M12 13 L2 9 L3 12 L12 16 L21 12 L22 9 Z"/><circle cx="12" cy="6" r="2.5"/><path d="M12 8.5 V13"/></svg>',
  armor: '<svg viewBox="0 0 24 24"><path d="M12 2 L20 5 V11 C20 16 16.5 19.5 12 22 C7.5 19.5 4 16 4 11 V5 Z"/></svg>',
};
// each thing: its name, the part it is (game/fuse.js), where it goes on the car, its sound, and how
// it is drawn - the legend's picture
// (ROADMAP 11.28: thirty-five of them now - game/itemcat.js)
export const ITEMS = CAT_ITEMS;
// (the star's power lasts; the city's car weighs this, about)
const STAR_T = 10;
const BOOK_KEY = 'scribble-city-v5-pen';
// the ink flying from the screen to its place; how often the drawing is read while drawn (ms)
const FLY_MS = 420;
const LIVE_MS = 90;
// (ROADMAP 11.27) a designed thing's moment: the ink lands (FLY_MS), straightens onto it, its missing
// parts dashed in (TIDY_MS) - then it fills (FILL_MS: game/fuse.js draw, its pop), the ink going
const TIDY_MS = 380;
const FILL_MS = 420;
// (strong enough to read on sand, on the sea, at night: a pale halo under a deep orange line - the
// row's lit button's colour)
const MOUNT_C = [1, 0.42, 0.04];
const HALO_C = [1, 1, 0.97];

const fmt = (x) => (Math.round(x * 10) / 10).toString();
const pct = (k) => `${Math.round(Math.min(k, 3) * 100)}%`;

// ------------------------------------------------------------------ what it is, by its size
// the drawing's size by the car on the screen (F.perPx: a metre there, in px): { L (its long side,
// m), S (its short side, m), w (across the screen), h (up it) }
export function sizeOf(strokes, F) {
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (const L of strokes) {
    for (const [x, y] of L) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
  }
  const k = F.perPx;
  const w = Math.max(1, x1 - x0) * k;
  const h = Math.max(1, y1 - y0) * k;
  return { L: Math.max(w, h), S: Math.min(w, h), w, h };
}

// a thing's numbers (game/fuse.js applyVeh reads them) from how big it was drawn (sizeOf)
export function nOf(id, z) {
  const { L, S } = z;
  switch (id) {
    case 'cannon': return { len: clamp(L * 0.7, 0.6, 2.4), r: clamp(0.11 + S * 0.04, 0.11, 0.24), thick: true };
    case 'mg': return { len: clamp(L * 0.6, 0.5, 2.2), r: clamp(0.04 + S * 0.02, 0.04, 0.1), thick: false };
    case 'flamer': case 'jet': return { len: clamp(L / 1.2, 0.5, 3) };
    case 'bolt': return { size: clamp(L / 1.4, 0.8, 2.5) };
    case 'blades': case 'ram': case 'spikes': return { len: clamp(L / 1.6, 0.4, 3) };
    // (ROADMAP 11.27: a wing out of the side as long as it was drawn, its chord its breadth - as
    // game/itemdesign.js designs it)
    case 'wing': return { span: clamp(L * 0.8, 0.7, 3), chord: clamp(S * 0.45, 0.32, 1.25) };
    case 'balloon': return { d: clamp(S * 1.05, 0.8, 6) };
    case 'rotor': return { span: clamp(L, 0.6, 9) };
    case 'prop': return { size: clamp(L, 0.4, 1.6) };
    case 'spring': return { coils: Math.round(clamp(3 + L * 1.5, 3, 9)), len: clamp(L * 0.5, 0.4, 1.5) };
    case 'chute': return { span: clamp(L, 2.4, 8) };
    case 'armor': return { cover: clamp((L * S) / 4, 0.3, 1) };
    case 'star': return { size: clamp(L, 0.7, 1.5) };
    // (ROADMAP 11.28: a turbo, a jump, a rewind - their level says what they are, not their size)
    default: return { size: clamp(L, 0.4, 3) };
  }
}

// (an old drawing kept with only its numbers and its little picture: about how long it was)
function sizeBack(id, n) {
  switch (id) {
    case 'cannon': return (n.len || 1.2) / 0.7;
    case 'mg': return (n.len || 1) / 0.6;
    case 'flamer': case 'jet': return (n.len || 1) * 1.2;
    case 'bolt': return (n.size || 1) * 1.4;
    case 'blades': case 'ram': case 'spikes': return (n.len || 1) * 1.6;
    case 'wing': return n.span || 1.6;
    case 'balloon': return (n.d || 1.6) * 1.4;
    case 'rotor': case 'chute': return n.span || 2.5;
    case 'prop': case 'star': return n.size || 1;
    case 'spring': return (n.len || 0.6) * 2;
    case 'armor': return Math.sqrt((n.cover || 0.5) * 4) * 1.2;
    default: return 1.2;
  }
}

// what it will do, by its numbers - as game/fuse.js applyVeh works it out: { text, ok }. top: the
// car's top speed
export function statOf(id, n, mass, top = 28) {
  switch (id) {
    case 'cannon': case 'mg': {
      const gun = gunOf({ r: n.r, len: n.len });
      return { text: tr(`נזק ${gun.dmg} · טווח ${gun.range} מ׳`, `Damage ${gun.dmg} · range ${gun.range} m`), ok: true };
    }
    case 'flamer': return { text: tr(`טווח ${Math.round(clamp(6 + n.len * 4, 7, 18))} מ׳`, `Range ${Math.round(clamp(6 + n.len * 4, 7, 18))} m`), ok: true };
    case 'bolt': return { text: tr(`טווח ${Math.round(clamp(9 + n.size * 2, 9, 14))} מ׳`, `Range ${Math.round(clamp(9 + n.size * 2, 9, 14))} m`), ok: true };
    case 'blades': return { text: tr(`נזק ${Math.round(clamp(30 + n.len * 24, 30, 90))}`, `Damage ${Math.round(clamp(30 + n.len * 24, 30, 90))}`), ok: true };
    case 'wing': {
      // (ROADMAP 11.26: wings lift it off - as fast as that, for how big they are)
      const v0 = takeoffOf(n, mass);
      return v0 <= top * WING_TOP ? { text: tr(`ממריאה ב־${Math.round(v0 * 3.6)} קמ״ש`, `Takes off at ${Math.round(v0 * 3.6)} km/h`), ok: true } : { text: tr('קטנות מדי להמריא · גדולות יותר', 'Too small to take off · bigger'), ok: false };
    }
    case 'balloon': {
      const k = clamp((n.d ** 3 * 0.32) / mass, 0.1, 3);
      return k >= 1 ? { text: tr(`הרמה ${pct(k)} ✓`, `Lift ${pct(k)} ✓`), ok: true } : { text: tr(`הרמה ${pct(k)} · גדול יותר`, `Lift ${pct(k)} · bigger`), ok: false };
    }
    case 'rotor': {
      const k = rotorLift(n, mass);
      return k >= 1 ? { text: tr(`הרמה ${pct(k)} ✓`, `Lift ${pct(k)} ✓`), ok: true } : { text: tr(`הרמה ${pct(k)} · גדול יותר`, `Lift ${pct(k)} · bigger`), ok: false };
    }
    case 'prop': return { text: tr('שטה במים · עד 14 מ׳/ש', 'Sails on water · up to 14 m/s'), ok: true };
    case 'jet': return { text: tr(`כוח ×${fmt(clamp(0.85 + n.len * 0.32, 0.9, 1.9))}`, `Power ×${fmt(clamp(0.85 + n.len * 0.32, 0.9, 1.9))}`), ok: true };
    case 'spring': return { text: tr(`קפיצה ${fmt(clamp(6 + n.coils * 0.85 + n.len * 1.6, 7, 16) ** 2 / 40)} מ׳`, `A ${fmt(clamp(6 + n.coils * 0.85 + n.len * 1.6, 7, 16) ** 2 / 40)} m jump`), ok: true };
    case 'chute': return { text: tr('בנפילה נפתח', 'Opens as you fall'), ok: true };
    case 'armor': return { text: tr(`סופג ${Math.round(clamp(0.25 + n.cover * 0.55, 0.25, 0.65) * 100)}% · כבד יותר`, `Soaks up ${Math.round(clamp(0.25 + n.cover * 0.55, 0.25, 0.65) * 100)}% · heavier`), ok: true };
    case 'ram': return { text: tr(`הדיפה ×${fmt(clamp(1.6 + n.len * 0.6, 1.6, 3.4))}`, `Knockback ×${fmt(clamp(1.6 + n.len * 0.6, 1.6, 3.4))}`), ok: true };
    case 'star': return { text: tr(`${STAR_T} שניות בלי פגע`, `${STAR_T} seconds untouchable`), ok: true };
    case 'smoke': return { text: tr('6 שניות עשן', '6 seconds of smoke'), ok: true };
    case 'spikes': return { text: tr('ניידת שנצמדת — נהרסת', 'A police car that rams you — wrecked'), ok: true };
    default: return { text: (ITEMS[id] && ITEMS[id].does) || '', ok: true };
  }
}

// where a thing goes on the car (ctx: game/fuse.js drawCtx), in its frame (x to its left, z to its
// nose): { at (where it holds), to: [the point(s) the ink flies to - a pair, both sides] }
export function mountOf(id, ctx) {
  const D = ctx.D;
  const K = ctx.K;
  const roof = K ? K.roofY : D.h;
  const clear = K ? K.clear : 0.25;
  const mid = clamp(roof * 0.55, 0.45, roof - 0.1);
  let at;
  switch (ITEMS[id].at) {
    case 'roof': at = [0, roof, 0]; break;
    case 'above': at = [0, roof + 1.5, 0]; break;
    case 'hood': at = [0, K && K.hood ? K.hood.y : D.h * 0.55, K && K.hood ? K.hood.z : D.hl * 0.6]; break;
    case 'nose': at = [0, clear + 0.3, D.hl + 0.05]; break;
    case 'tail': at = [0, Math.max(0.45, clear + 0.3), -D.hl - 0.05]; break;
    case 'under': at = [0, 0.15, 0]; break;
    case 'body': at = [D.hw, mid, 0]; break;
    // (ROADMAP 11.28: at the wheels, on the dashboard, on the boot, on a roof rack; nowhere - the decoy)
    case 'wheels': at = [D.hw + 0.05, ctx.r0 || 0.34, ctx.spots && ctx.spots.length ? ctx.spots[0].z : D.hl * 0.6]; break;
    case 'dash': at = [0, (K && K.hood ? K.hood.y : D.h * 0.55) + 0.2, (K && K.hood ? K.hood.z : D.hl * 0.6) - 0.7]; break;
    case 'trunk': at = [0, Math.max(0.6, clear + 0.55), -D.hl + 0.25]; break;
    case 'rack': at = [0, roof + 0.12, -0.3]; break;
    case 'none': at = [D.hw + 1.5, 0.6, 0]; break;
    default: at = [D.hw + 0.1, mid, -0.1];
  }
  // (ROADMAP 29.5: a ride that is not a car - its frame where it is on it, game/fuse.js rideFrame)
  const o = ctx.off;
  if (o) at = [at[0] + o[0], at[1] + o[1], at[2] + o[2]];
  const pair = ITEMS[id].at === 'sides' || ITEMS[id].at === 'body' || ITEMS[id].at === 'wheels';
  return { at, to: pair ? [at, [-at[0], at[1], at[2]]] : [at] };
}

// (ROADMAP 29.5) a point of a ride's frame, on the ride (ctx.off: where that frame is on it)
const shift = (q, o) => [q[0] + o[0], q[1] + o[1], q[2] + o[2]];

// ------------------------------------------------------------------ the drawing, kept
// (ROADMAP 11.26) the drawing as drawn, in metres by the car on the screen (x to the right, y up the
// screen), and which side of the car it was drawn on: { M, side } - what the thing is made of
export function drawnOf(strokes, F) {
  const k = F.perPx;
  let sx = 0;
  let n = 0;
  for (const L of strokes) {
    for (const [x] of L) {
      sx += x;
      n++;
    }
  }
  const side = sx / Math.max(1, n) >= F.box.cx ? 1 : -1;
  return { M: strokes.map((L) => L.map(([x, y]) => [x * k, -y * k])), side };
}

// (kept: about its middle, to the centimetre, 40 points a line at most)
function compact(d, flip) {
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (const L of d.M) {
    for (const [x, y] of L) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
  }
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const r = (x) => Math.round(x * 100) / 100;
  const M = d.M.map((L) => {
    const step = Math.max(1, Math.ceil(L.length / 40));
    const out = [];
    for (let i = 0; i < L.length; i += step) out.push([r(L[i][0] - cx), r(L[i][1] - cy)]);
    const e = L[L.length - 1];
    out.push([r(e[0] - cx), r(e[1] - cy)]);
    return out;
  });
  return { M, side: d.side, flip: flip || 0 };
}

// (one kept before 11.26, with only its little picture: that, as big as its numbers say it was)
function fromPic(it) {
  if (!it.pic || !it.pic.length) return null;
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (const L of it.pic) {
    for (const [x, y] of L) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
  }
  const k = sizeBack(it.item, it.n || {}) / Math.max(1, x1 - x0, y1 - y0);
  return { M: it.pic.map((L) => L.map(([x, y]) => [(x - x0) * k, -(y - y0) * k])), side: 1 };
}

// the part itself (game/fuse.js), made of one of the things, its numbers and its drawing d ({ M, side,
// flip }: its look - none, the game's own): { part, L (game/itemlook.js lookOf: where each point of it
// went) }
export function itemPart(id, n, ctx, inkI, time, d = null, lv = 1) {
  const it = ITEMS[id];
  const has = d && d.M && d.M.length;
  // (ROADMAP 11.27: the machine gun, the cannon, wings, the balloon - designed from the drawing; the
  // rest its own lines, as drawn. ROADMAP 11.28: and every other thing - game/gearlook.js - at its level)
  const o = { side: d && d.side, flip: d && d.flip, ink: INKS[inkI], n, lv };
  const L = has ? (DESIGNED.has(id) && designOf(id, d.M, ctx, o)) || (GEAR_DESIGNED.has(id) && gearDesign(id, d.M, ctx, o)) || lookOf(id, d.M, ctx, { side: d.side, flip: d.flip }) : null;
  // (ROADMAP 29.5) on a ride that is not a car: made in the frame of where it goes there (game/fuse.js rideFrame), and set
  // where that is on it - the model by off (game/fuse.js buildVeh), where it holds and where the ink flies to with it; up
  // on a mast from where that is (post)
  const off = ctx.off && (ctx.off[0] || ctx.off[1] || ctx.off[2]) ? ctx.off : null;
  if (L && off) {
    L.at = shift(L.at, off);
    for (const k of ['P3', 'T3', 'dash']) if (L[k]) L[k] = L[k].map((ln) => ln.map((q) => shift(q, off)));
    if (L.focus && L.focus.at) L.focus = { ...L.focus, at: shift(L.focus.at, off) };
  }
  const part = { type: it.type, v: it.v, n: { ...n, ...((L && L.n) || {}) }, at: L ? L.at : mountOf(id, ctx).at.slice(), ink: inkI, t0: time, cost: 0, item: id, lv, id: Math.random().toString(36).slice(2, 8) };
  if (L) part.shape = L.shape;
  if (L && off) part.off = off.slice();
  if (ctx.post !== undefined && ctx.K) part.post = [part.at[0], ctx.post + (off ? off[1] : 0), part.at[2], ctx.K.roofY + (off ? off[1] : 0) - 0.01];
  if (id === 'star') part.until = time + STAR_T;
  if (id === 'prop') {
    // (the floats it rides on: as long as the car - a propeller makes a boat of it)
    part.n.len = clamp(ctx.D.hl * 2 * 0.86, 2, 6);
    part.n.w = 0.6;
  }
  return { part, L };
}

export function partOfItem(id, n, ctx, inkI, time, d = null) {
  return itemPart(id, n, ctx, inkI, time, d).part;
}

export class PartPen {
  constructor(fz) {
    this.fz = fz;
    this.game = fz.game;
    // the category the pen draws in now (ROADMAP 15.3: 'par' - a part chosen, then drawn: this.par)
    this.cat = 'func';
    this.par = 'wing';
    this.isOpen = false;
    // the last of each category made: { weapon, func, armor, last } (the slots)
    this.book = this.loadBook();
    if (this.book.last && (PEN_CATS.includes(this.book.last) || this.book.last === 'par')) this.cat = this.book.last;
    if (this.book.par && PAR[this.book.par]) this.par = this.book.par;
    // the ink flying to its place: { v, from (px lines), to (the car's frame, a point for each), side,
    // c, t0, part, ms } - and ink that was none of them, going: { from, c, t0 }
    this.flights = [];
    // what the drawing is now, read as it is drawn: { item, p, none, ranked, ask, n, text, ok } or null
    this.live = null;
    this.liveAt = 0;
    this.liveTip = null;
    this.uiSig = '';
    this.legSig = '';
    this.slotSig = '';
    this.tipSig = '';
    // (ROADMAP 11.27) the pen rested not sure which of two: the tip out by the drawing, a little longer
    this.tipping = false;
    // the one just made: { v, cat, item, read, part, d, z, inkI, P3, side, rt }
    this.made = null;
    // (ROADMAP 11.27) a designed thing taking shape: what the camera leans in on - { v, at, t0, ms }
    this.focus = null;
    // what was drawn and what it was: made, and of those not sure of (the tip out)
    this.tally = { made: 0, asked: 0 };
    // (the things whose use was told this time)
    this.told = new Set();
    // (ROADMAP 11.27) what a designed one does, to say once it has taken shape: { at, item, res }
    this.later = null;
    this.ui();
    if (typeof window !== 'undefined') {
      // (on a computer, at the wheel: 1-3 the kept ones on or off - not the weapons)
      window.addEventListener('keydown', (e) => {
        if (e.repeat || !this.slotsShown) return;
        const m = /^(Digit|Numpad)([1-3])$/.exec(e.code);
        if (!m) return;
        this.game.input.pressed.delete(e.code);
        this.toggle(PEN_CATS[+m[2] - 1]);
      });
    }
  }

  // the part pen, or the pen as it was in 11.22 (?draw=old, or the settings): reading what is drawn
  active() {
    const g = this.game;
    if (g.params && g.params.get('draw') === 'old') return false;
    return !g.settings || g.settings.get('carPen') !== 'old';
  }

  // ------------------------------------------------------------------ the pen out, and away
  // (game/freedraw.js show) the row out; the category the world asks for (the mission's hint), or as
  // before
  open(cat = null) {
    this.isOpen = true;
    const H = this.game.mission && this.game.mission.hint;
    if (cat && PEN_CATS.includes(cat)) this.cat = cat;
    else if (H && H.cat && !this.book[H.cat]) this.cat = H.cat;
    // (round 15: a part gone from the story, or not open yet - the turbo instead)
    if (!parList(this.game).includes(this.par)) this.par = 'jet';
    this.live = null;
    this.made = null;
    this.tipping = false;
    this.showRow();
    this.showLegend();
    this.showLive();
  }

  close() {
    this.isOpen = false;
    this.live = null;
    this.made = null;
    this.tipping = false;
    this.showRow();
    this.showLegend();
    this.showLive();
  }

  // the category to draw in: tapped, or 1-3. The drawing still wet is read in it now
  pick(cat) {
    if (!PEN_CATS.includes(cat) && cat !== 'par') return;
    const changed = cat !== this.cat;
    this.cat = cat;
    this.book.last = cat;
    this.saveBook();
    this.made = null;
    this.tipping = false;
    this.game.audio.play('click', 0.4);
    const fd = this.game.freedraw;
    if (fd && fd.group.length) {
      // (more time to see what it is now)
      fd.groupAt = performance.now() + (this.game.touch ? PEN_REST_TOUCH : PEN_REST);
      if (changed) this.feel(fd.group.map((s) => s.P), null, true);
    }
    this.showRow();
    this.showLegend();
    // (the pen's line over the street: how this category is drawn)
    if (fd && fd.isOpen) fd.info();
  }

  // (ROADMAP 15.3) the part to draw, of the drawn parts: wings, a turbo, a rotor... (a touch, or 1-6)
  choosePar(type) {
    if (!PAR[type] && !WORLD_PAR.includes(type)) return;
    if (!parList(this.game).includes(type)) return;
    // (ROADMAP 15.5: not open yet in the story - where it is to be had)
    if (PAR[type] && !parOpen(this.game, type)) {
      const play = this.game.gear && this.game.gear.play;
      this.game.hud.toast(tr(`${PAR[type].name} עוד נעול — ${play ? play.lockSay(PAR_GATE[type]) : ''}`, `${PAR[type].name} is still locked — ${play ? play.lockSay(PAR_GATE[type]) : ''}`), 'info', 3);
      this.game.audio.play('click', 0.3);
      return;
    }
    this.par = type;
    this.book.par = type;
    if (this.cat !== 'par') this.pick('par');
    else this.saveBook();
    this.game.audio.play('click', 0.4);
    this.made = null;
    this.legSig = '';
    this.showLegend();
    const fd = this.game.freedraw;
    if (fd && fd.group.length) this.feel(fd.group.map((st) => st.P), null, true);
  }

  // ------------------------------------------------------------------ the drawing, read
  // the car you drive on the screen now: { v, t, F, ctx, mass, top } or null
  own() {
    const g = this.game;
    const v = g.player.inVehicle;
    if (!v || v.dead || typeof window === 'undefined') return null;
    const t = this.fz.vehTarget(v);
    const F = this.fz.frameOf(t);
    if (!F) return null;
    return { v, t, F, ctx: this.fz.drawCtx(v), mass: this.fz.vehMass(v), top: (v.handling && v.handling.top) || 28 };
  }

  // the drawing (lines of screen px) as one of the category's things: readItem's, and if it is one,
  // its numbers and what they do - or null (nothing drawn). ask: the two it could be, not sure which
  // (the likelier first)
  read(strokes, o, cat = this.cat, quick = false) {
    const lines = strokes.filter((L) => L && L.length >= 2);
    if (!lines.length) return null;
    // (R27: and how sure it is - tier: 'sure', 'likely', 'more', 'wait'; plain: a line or two of nothing. quick: a
    // line being drawn - whether its picture is all there is looked at once the pen is up)
    const r = penSay(lines, cat, quick);
    const z = sizeOf(lines, o.F);
    const R = { ...r, cat, z, quick };
    if (!r.item) return R;
    const n = nOf(r.item, z);
    const st = statOf(r.item, n, o.mass, o.top);
    // (ROADMAP 11.27: drawn pointing up, a mortar; three barrels, a minigun; feathers - said as drawn)
    const vr = variantOf(r.item, lines);
    return { ...R, n, ...st, vname: vr ? vr.name : null, text: vr ? `${vr.say} · ${st.text}` : st.text };
  }

  // (game/freedraw.js, as it is drawn) the drawing so far: what it is, by the pen (tip: screen px,
  // null - over the drawing)
  feel(strokes, tip, now = false) {
    const t = performance.now();
    this.liveTip = tip || null;
    // (R27: nothing is said of it while the pen is down, nor till it has rested a moment since - said)
    if (tip) this.restAt = Infinity;
    else if (now) this.restAt = t + (this.game.touch ? NAME_REST_TOUCH : NAME_REST);
    this.waiting = false;
    // (the tip out, and more drawn or a line taken back: read again - the pen rests again first)
    if (this.tipping && (tip || now)) {
      this.tipping = false;
      const fd = this.game.freedraw;
      if (!tip && fd && fd.group.length) fd.groupAt = t + (this.game.touch ? PEN_REST_TOUCH : PEN_REST);
      this.showTip();
    }
    if (!now && t - this.liveAt < LIVE_MS) {
      this.place(strokes);
      return;
    }
    this.liveAt = t;
    const o = this.own();
    this.live = o && strokes.length ? (this.cat === 'par' ? { par: this.par, item: null, text: PAR[this.par] ? PAR[this.par].how : WORLD_SAY[this.par], ok: true } : this.read(strokes, o, this.cat, !!tip)) : null;
    this.showLive(strokes);
    this.showLegend();
  }

  // (game/freedraw.js, the pen rested) not sure which of two: the tip by the drawing, and a little longer
  // to draw in what tells them apart - true; else (or the tip out that long already) it is done now
  // (R27) and by how sure the reading is (game/partnet.js penSay): sure of it, its picture all there - it is done now;
  // likely (or not sure which of two), all there - the pen waits the longer rest, once, and then it goes on; not all
  // of its picture there yet, or not sure at all - it waits, and nothing goes on by itself
  holds() {
    const fd = this.game.freedraw;
    let L = this.live;
    if (!L || !this.isOpen || !fd || fd.cur || !fd.group.length) return false;
    // (the story's own drawing, whatever it is read as: as ever - the tip a moment if it is not sure which of two, and
    // then it goes on as the thing the story says)
    if (this.force) {
      if (this.tipping || !L.ask) return false;
      this.tipping = true;
      this.tipLen = TIP_MS;
      fd.groupAt = performance.now() + TIP_MS;
      this.showTip();
      return true;
    }
    // (read while a line was being drawn, and that line let go of: read in full now)
    if (L.quick) {
      this.feel(fd.group.map((s) => s.P), null, true);
      L = this.live;
      if (!L) return false;
    }
    // (a part chosen and then drawn; and one it is sure of: done now)
    if (L.par || L.tier === 'sure') return false;
    if (L.tier === 'likely') {
      if (this.tipping) return false;
      this.tipping = true;
      this.tipLen = L.ask ? TIP_MS : (this.game.touch ? LONG_REST_TOUCH - PEN_REST_TOUCH : LONG_REST - PEN_REST);
      fd.groupAt = performance.now() + this.tipLen;
      this.showTip();
      return true;
    }
    // (not all of its picture there yet, or not sure at all: it waits - for more of it, or for ✓)
    if (!this.waiting) {
      this.waiting = true;
      // (not sure which of two: what tells them apart, by the drawing, while it waits)
      if (L.tier === 'more' && L.ask) this.tipping = true;
      this.showLive(fd.group.map((s) => s.P));
    }
    return true;
  }

  // (R27) what of the drawing is said now - its name by it, its place lit on the car, its picture lit in the legend:
  // nothing while a line is being drawn, nor till the pen has rested a moment (the story's own drawing, and a part
  // chosen first, as ever)
  said() {
    const L = this.live;
    if (!L) return null;
    if (this.force || L.par) return L;
    const fd = this.game.freedraw;
    if ((fd && fd.cur) || performance.now() < (this.restAt || 0)) return null;
    return L;
  }

  // ------------------------------------------------------------------ made
  // (game/freedraw.js finishGroup) the drawing done: what it is, on the car - the ink flies there
  // first. None of the category's things: it says so, and the ink goes. strokes: lines of screen px,
  // inkI its ink. true if something went on
  // (R27) by: 'rest' - the pen rested (game/freedraw.js update, once holds lets it); 'close' - the pen put away with
  // the drawing still wet; else asked for (✓, Enter, a right click)
  make(strokes, inkI = 1, caps = null, by = 'ask') {
    const g = this.game;
    const fz = this.fz;
    if (this.cat === 'par') return this.makePar(strokes, inkI, caps);
    this.tipping = false;
    this.waiting = false;
    this.showTip();
    this.live = null;
    this.showLive();
    this.showLegend();
    const o = this.own();
    const lines = strokes.filter((L) => L && L.length >= 2);
    if (!o || !lines.length) return false;
    const R = this.read(lines, o);
    if (!R) return false;
    // (ROADMAP 11.27: not sure of two - the likelier of them, the tip said what tells them apart; so
    // too when not sure it is one of them at all: what the tip showed is what goes on)
    // (the tests: what it is made as, whatever it was read as)
    let item = this.force || R.item || (R.ask ? R.ask[0] : null);
    // (R27: a line or two of nothing is none of them, whoever asks; and what the pen is not sure of at all goes on
    // when it is asked for - not by itself as the pen is put away)
    // (and what the pen asked about - named with a question, not all of it there or not sure of it - goes on with ✓
    // alone: not as the pen is put away)
    const asked = !this.force && !R.plain && R.tier === 'more' && by !== 'ask' ? item : null;
    if (!this.force && (R.plain || ((R.tier === 'wait' || R.tier === 'more') && by !== 'ask'))) item = null;
    this.force = null;
    if (!item) {
      this.flights.push({ v: null, from: lines.map((L) => L.map((q) => q.slice())), c: inkI, t0: performance.now() });
      g.audio.play('rubber', 0.5);
      if (asked) g.hud.toast(tr(`${ITEMS[asked].name}? הציור לא הושלם — לא הורכב. ציירו את כולו, או ✓`, `${ITEMS[asked].name}? The drawing was not finished — nothing put on. Draw all of it, or ✓`), 'bad', 3);
      else g.hud.toast(tr(`${NONE_SAY[R.cat]} — נסו כמו בציורים שמעל הכפתורים`, `${NONE_SAY[R.cat]} — try it like in the drawings above the buttons`), 'bad', 2.6);
      return false;
    }
    // (ROADMAP 11.28: not open yet - blueprint pages to find first, game/gearplay.js: the ink goes)
    const play = g.gear && g.gear.play;
    if (play && !play.isOpen(item)) {
      this.flights.push({ v: null, from: lines.map((L) => L.map((q) => q.slice())), c: inkI, t0: performance.now() });
      g.audio.play('fail', 0.5);
      g.hud.toast(tr(`${ITEMS[item].name} עוד נעול — ${play.lockSay(item)}`, `${ITEMS[item].name} is still locked — ${play.lockSay(item)}`), 'bad', 2.8);
      return false;
    }
    const v = o.v;
    const d = drawnOf(lines, o.F);
    const n = item === R.item && R.n ? R.n : nOf(item, R.z);
    const got = this.putOn(v, item, n, d, inkI, FLY_MS);
    if (!got) return false;
    const { part, L, res } = got;
    fz.stats.made++;
    fz.stats.byType[part.type] = (fz.stats.byType[part.type] || 0) + 1;
    fz.stats.onto.veh = (fz.stats.onto.veh || 0) + 1;
    fz.last = { kind: 'veh', ref: v, part, t: g.time, rt: performance.now(), alts: [], M: null };
    const side = this.fly(v, lines, L, inkI, part);
    this.keep(R.cat, part, compact(d, L ? L.flip : 0), lines);
    this.tally.made++;
    if (R.ask) this.tally.asked++;
    this.made = { v, cat: R.cat, item, read: R.item, part, d, z: R.z, inkI, P3: L ? L.P3 : null, side, rt: performance.now(), traits: (L && L.traits) || null };
    g.audio.play('magic', 0.4);
    // (ROADMAP 11.27: a designed one - what it does, said once it has taken shape, not over it)
    if (L && L.T3) this.later = { at: performance.now() + FLY_MS + TIDY_MS + FILL_MS, item, res };
    else this.tell(item, res);
    this.legSig = '';
    this.showLegend();
    return true;
  }

  // (ROADMAP 15.3) the part chosen, as drawn: as big as the lines are in metres, where they meet the
  // car, the way they go (game/inkparts.js) - the game's own model of it made so, the ink flying there.
  // Said at once: what it does now, and what it makes with what is on already
  makePar(strokes, inkI, caps) {
    const g = this.game;
    const fz = this.fz;
    this.live = null;
    this.showLive();
    const lines = strokes.filter((L) => L && L.length >= 2);
    const o = this.own();
    if (!o || !lines.length) return false;
    const type = this.par;
    const from = lines.map((L) => L.map((q) => q.slice()));
    // (ROADMAP 15.4) a ramp, a bridge, a barrier: the line on the road, not on the car
    if (WORLD_PAR.includes(type)) return this.makeWorld(type, lines, from, inkI);
    const cs = (caps || []).filter(Boolean);
    const part = cs.length ? readPar(type, cs, o.ctx, inkI, g.time) : null;
    if (!part || part.why) {
      this.flights.push({ v: null, from, c: inkI, t0: performance.now() });
      g.audio.play('rubber', 0.5);
      g.hud.toast(part && part.why ? part.why : `${PAR[type].name}: ${PAR[type].how}`, 'bad', 3.2);
      return false;
    }
    fz.justAdded = part;
    fz.popDelay = FLY_MS;
    const res = fz.onVehicle(o.v, part);
    fz.justAdded = null;
    fz.popDelay = 0;
    if (!res) return false;
    fz.stats.made++;
    fz.stats.byType[part.type] = (fz.stats.byType[part.type] || 0) + 1;
    fz.last = { kind: 'veh', ref: o.v, part, t: g.time, rt: performance.now(), alts: [], M: null };
    this.flights.push({ v: o.v, from, at: part.at.slice(), c: inkI, t0: performance.now(), part, a: 1 });
    const say = parSay(part, o.v);
    g.hud.toast(`${say.name}: ${say.text}${say.combo ? ` · ✦ ${say.combo}` : ''}`, 'good', 4.4);
    g.audio.play('magic', 0.4);
    this.made = { v: o.v, cat: 'par', item: null, par: type, part, rt: performance.now() };
    this.tally.made++;
    this.legSig = '';
    this.showLegend();
    return true;
  }

  // (ROADMAP 15.5) the car as it is now - its drawn parts, their sizes, places and ways - kept as an
  // invention under a name (one it has already: its next version); made again from the pen on foot
  saveInvention(name = null) {
    const g = this.game;
    const v = g.player.inVehicle;
    const INV = g.inventions;
    if (!v || !INV) return false;
    const done = (n) => {
      const r = INV.store(n, v);
      if (!r.ok) {
        g.hud.toast(r.why, 'bad', 3);
        return;
      }
      g.audio.play('cheer', 0.5);
      g.hud.toast(tr(`✦ נשמרה: ${r.o.name}${r.o.v > 1 ? ` (גרסה ${r.o.v})` : ''} — ${g.touch ? 'העיפרון' : 'Q'} ← "המצאות", ונגיעה בה מביאה אותה עם כל החלקים`, `✦ Saved: ${r.o.name}${r.o.v > 1 ? tr(` (גרסה ${r.o.v})`, ` (version ${r.o.v})`) : ''} — ${g.touch ? tr('העיפרון', 'the pencil') : 'Q'} → "Inventions", and a tap on it brings it with all its parts`), 'good', 4.4);
      this.legSig = '';
      this.showLegend();
    };
    if (name) return done(name), true;
    const names = INV.names(v);
    const choices = names.map((n) => ({ label: n, fn: () => done(n) }));
    choices.push({
      label: tr('שם משלכם…', 'Your own name…'),
      fn: () => {
        let n = null;
        try {
          n = window.prompt(tr('איך לקרוא להמצאה?', 'What should the invention be called?'), names[0] || '');
        } catch (e) {
          n = null;
        }
        if (n) done(n);
      },
    });
    const same = INV.list.filter((o) => o.base && v.bp && o.base.bp === v.bp.id).slice(0, 1);
    for (const o of same) choices.push({ label: tr(`גרסה חדשה של "${o.name}"`, `A new version of "${o.name}"`), fn: () => done(o.name) });
    // (kept: the drawing is done - the pen closes, and the name is chosen over the road, by touch, a
    // click or its number)
    if (g.freedraw && g.freedraw.isOpen) g.freedraw.close();
    g.dialog.show(tr('המצאה חדשה', 'A new invention'), tr('איך לקרוא לה?', 'What should it be called?'), choices);
    return true;
  }

  // (ROADMAP 15.4) a ramp, a bridge, a barrier drawn from the car: its last line laid on the world -
  // there it goes up, for its ink; the city still slow a moment
  makeWorld(type, lines, from, inkI) {
    const g = this.game;
    const G = g.gadgets;
    if (!G) return false;
    const r = G.fromLine(type, G.lineOnWorld(lines[lines.length - 1]));
    if (!r.ok) {
      this.flights.push({ v: null, from, c: inkI, t0: performance.now() });
      g.audio.play('rubber', 0.5);
      g.hud.toast(r.why, 'bad', 3.2);
      return false;
    }
    const bp = BLUEPRINTS[type];
    const cost = bp ? 6 + (bp.difficulty || 1) * 3 : 9;
    if (g.ink && g.ink.level < cost) {
      g.hud.toast(tr(`ל${WORLD_NAME[type]} צריך ${cost} דיו, ויש ${Math.floor(g.ink.level)}`, `${WORLD_NAME[type]} needs ${cost} ink and you have ${Math.floor(g.ink.level)}`), 'bad', 3);
      return false;
    }
    if (g.ink) g.ink.spend(cost);
    G.raise(r.id, r.s, 1.6);
    g.audio.play('magic', 0.45);
    g.hud.toast(worldSay(r), 'good', 3.4);
    this.made = { v: null, cat: 'par', item: null, par: type, rt: performance.now() };
    this.legSig = '';
    this.showLegend();
    return true;
  }

  // a thing made of drawing d on the car v - the one of its kind there before off: { part, L, res } or null
  putOn(v, item, n, d, inkI, pop) {
    const fz = this.fz;
    const G = this.game.gear;
    // (ROADMAP 11.28: as many of a category on the car at once as the game has opened up - the oldest of
    // them off: game/gearplay.js slots)
    if (G && v.fuse) {
      const cat = ITEMS[item].cat;
      const mine = v.fuse.parts.filter((q) => q.item && q.item !== item && ITEMS[q.item] && ITEMS[q.item].cat === cat);
      while (mine.length && mine.length >= G.play.slots(cat)) fz.removeVeh(v, mine.shift(), true);
    }
    // (ROADMAP 28: the tray's nitro is the bottle and the exhausts - the big engine is a part of its own: lvCap)
    const { part, L } = itemPart(item, n, fz.drawCtx(v, item), inkI, this.game.time, d, Math.min(G ? G.level(item) : 1, this.lvCap || 3));
    // (ROADMAP 23.19: in the story's chase a machine gun goes on the roof and turns all the way round - they are behind him;
    // on the hood it turns only a little, ahead: game/fuse.js arc)
    if (item === 'mg' && this.game.prologue && this.game.prologue.chaseGun) {
      part.v = 'turret';
      part.at[0] = 0;
      part.at[2] = 0;
    }
    fz.justAdded = part;
    // (ROADMAP 11.27: designed, flown to - it fills once its ink has straightened onto it)
    fz.popDelay = L && L.T3 && pop >= FLY_MS ? pop + TIDY_MS : pop;
    const res = fz.onVehicle(v, part);
    fz.justAdded = null;
    fz.popDelay = 0;
    return res ? { part, L, res } : null;
  }

  // (what it does and how - once of each: no tag by the car to draw over by mistake)
  tell(item, res) {
    if (this.told.has(item)) return;
    this.told.add(item);
    const say = [res.rule, res.use].filter(Boolean).join(' · ');
    if (say) this.game.hud.toast(`${ITEMS[item].name}: ${say}`, 'info', 3.4);
  }

  // (a pair: the ink to the side of the car nearer where it was drawn) 1 or -1
  sideFor(v, strokes, L) {
    if (!L || !L.mirror) return 1;
    let sx = 0;
    let sy = 0;
    let n = 0;
    let X = 0;
    let Y = 0;
    let Z = 0;
    for (let i = 0; i < strokes.length; i++) {
      for (let j = 0; j < strokes[i].length; j++) {
        sx += strokes[i][j][0];
        sy += strokes[i][j][1];
        X += L.P3[i][j][0];
        Y += L.P3[i][j][1];
        Z += L.P3[i][j][2];
        n++;
      }
    }
    const a = this.proj(v, X / n, Y / n, Z / n);
    const b = this.proj(v, -X / n, Y / n, Z / n);
    return a && b && Math.hypot(b.x - sx / n, b.y - sy / n) < Math.hypot(a.x - sx / n, a.y - sy / n) ? -1 : 1;
  }

  // the ink from the screen to its place on the car: each point to where it is on the thing (ROADMAP
  // 11.26) - a pair, to the side nearer the drawing, the other a little fainter. Returns that side
  fly(v, strokes, L, inkI, part) {
    const from = strokes.map((A) => A.map((q) => q.slice()));
    const t0 = performance.now();
    if (!L) {
      // (no drawing to go by: shrinking into its place)
      const M = mountOf(part.item, this.fz.drawCtx(v, part.item));
      M.to.forEach((to, i) => this.flights.push({ v, from, at: to, c: inkI, t0, part: i ? null : part, a: i ? 0.55 : 1 }));
      return 1;
    }
    const side = this.sideFor(v, strokes, L);
    // (ROADMAP 11.27: designed - then onto the thing, its added parts dashed in, and it fills; the
    // camera leans in on it the while - game/fuse.js sketchCam)
    const tidy = L.T3 ? { tidy: L.T3, fade: L.fade, dash: L.dash } : {};
    if (L.T3) {
      this.focus = { v, at: L.focus ? L.focus.at : L.at, k: L.focus ? L.focus.k : 0.38, fit: endsOf(L), t0, ms: FLY_MS + TIDY_MS + FILL_MS + 600 };
      // (a gun on a turret stays as it was drawn till it has taken shape - the ink lands on it - then
      // turns after the look: game/vehicles.js drawnGuns)
      part.shaping = t0 + FLY_MS + TIDY_MS + FILL_MS;
    }
    this.flights.push({ v, from, to: L.P3, side, c: inkI, t0, part, a: 1, ...tidy });
    if (L.mirror) this.flights.push({ v, from, to: L.P3, side: -side, c: inkI, t0, part: null, a: 0.55, ...tidy });
    return side;
  }

  // a point in a car's frame (x to its left, z to its nose), on the screen - { x, y } or null
  proj(v, x, y, z) {
    const c = Math.cos(v.yaw);
    const s = Math.sin(v.yaw);
    const y0 = (v.pos.y || 0) + ((v.fz && v.fz.lift) || 0) + (v.fzDip || 0);
    const q = this.fz.screen(v.pos.x + x * c + z * s, y0 + y, v.pos.z - x * s + z * c);
    return q.front ? q : null;
  }

  // landed: its own sound as it grows into its place - the car takes its weight
  landed(v, part) {
    const g = this.game;
    g.audio.play((ITEMS[part.item] && ITEMS[part.item].snd) || 'glue', 0.55);
    try {
      if (g.touch && navigator.vibrate) navigator.vibrate([14, 40, 24]);
    } catch (err) {
      // (no buzz: no matter)
    }
    v.fzDipT = performance.now();
    const [ax, ay, az] = part.at || [0, 1, 0];
    const c = Math.cos(v.yaw);
    const s = Math.sin(v.yaw);
    g.fx.sparks(v.pos.x + ax * c + az * s, (v.pos.y || 0) + ay, v.pos.z - ax * s + az * c, 8, [1, 0.86, 0.4]);
  }

  // ------------------------------------------------------------------ the slots
  // (a slot, 1-3) the category's kept thing on the car you drive - or off it, if it is on. Nothing
  // kept of it: the pen, to draw one
  toggle(cat) {
    const g = this.game;
    const fz = this.fz;
    const v = g.player.inVehicle;
    if (!v || v.dead || v.kind !== 'car') return false;
    const it = this.book[cat];
    if (!it) {
      if (g.freedraw && !g.freedraw.isOpen) {
        this.cat = cat;
        g.freedraw.show();
      }
      return false;
    }
    const on = v.fuse && v.fuse.parts.find((p) => p.item === it.item);
    if (on) {
      fz.removeVeh(v, on, true);
      if (fz.last && fz.last.part === on) fz.last = null;
      const [ax, ay, az] = on.at || [0, 1, 0];
      const c = Math.cos(v.yaw);
      const s = Math.sin(v.yaw);
      g.fx.crumbs(v.pos.x + ax * c + az * s, (v.pos.y || 0) + ay, v.pos.z - ax * s + az * c, 10, 1.8);
      g.audio.play('rubber', 0.45);
      this.slotSig = '';
      return true;
    }
    // (ROADMAP 11.28: kept in the lab, not open yet in this game - game/gearplay.js)
    const play = g.gear && g.gear.play;
    if (play && !play.isOpen(it.item)) {
      g.hud.toast(tr(`${ITEMS[it.item].name} עוד נעול — ${play.lockSay(it.item)}`, `${ITEMS[it.item].name} is still locked — ${play.lockSay(it.item)}`), 'bad', 2.4);
      return false;
    }
    // (as it was drawn - one kept before its drawing was: from its little picture)
    const got = this.putOn(v, it.item, it.n, it.d || fromPic(it), it.ink, 120);
    if (!got) return false;
    this.landed(v, got.part);
    fz.last = { kind: 'veh', ref: v, part: got.part, t: g.time, rt: performance.now(), alts: [], M: null };
    this.slotSig = '';
    return true;
  }

  // ------------------------------------------------------------------ the sketchbook
  loadBook() {
    const out = { weapon: null, func: null, armor: null, last: null };
    try {
      const o = JSON.parse(localStorage.getItem(BOOK_KEY) || 'null');
      if (o && typeof o === 'object') {
        for (const c of PEN_CATS) if (o[c] && ITEMS[o[c].item]) out[c] = o[c];
        out.last = o.last || null;
      }
    } catch (err) {
      // (none kept)
    }
    return out;
  }

  saveBook() {
    try {
      localStorage.setItem(BOOK_KEY, JSON.stringify(this.book));
    } catch (err) {
      // (not kept: no matter)
    }
  }

  // the thing just made, kept as its category's - its drawing (d: compact's), and its look as drawn,
  // small (its slot's picture)
  keep(cat, part, d, strokes) {
    this.book[cat] = { item: part.item, n: part.n, ink: part.ink, pic: picOf(strokes), d };
    this.book.last = cat;
    this.saveBook();
    this.slotSig = '';
  }

  // ------------------------------------------------------------------ each frame
  update(rdt) {
    const g = this.game;
    const now = performance.now();
    // (a designed one's word, once it has taken shape - on the game's clock, as the shape is)
    if (this.later && now >= this.later.at) {
      const q = this.later;
      this.later = null;
      this.tell(q.item, q.res);
    }
    // (the car taking a new part's weight: down a little on its springs, and back)
    const v = g.player.inVehicle;
    if (v && v.fzDipT) {
      const t = (now - v.fzDipT) / 1000;
      if (t > 1.3) {
        v.fzDipT = 0;
        v.fzDip = 0;
      } else v.fzDip = t < 0 ? 0 : -0.09 * Math.exp(-4.2 * t) * Math.cos(t * 15);
    }
    const fd = g.freedraw;
    if (this.isOpen && !(fd && fd.isOpen && fd.carOpen)) this.close();
    if (this.isOpen) {
      // (the drawing waiting to go: the bar under its name runs down)
      if (this.liveEl && this.live && fd && fd.group.length && !fd.cur) {
        const len = this.tipping ? this.tipLen || TIP_MS : g.touch ? PEN_REST_TOUCH : PEN_REST;
        const k = this.waiting ? 0 : clamp((fd.groupAt - now) / len, 0, 1);
        this.dryEl.style.transform = `scaleX(${k.toFixed(3)})`;
      } else if (this.dryEl) this.dryEl.style.transform = 'scaleX(1)';
      // (R27: the pen has rested since the last line - what the drawing is, said now)
      const say = this.said() ? 1 : 0;
      if (say !== this.saidWas) {
        this.saidWas = say;
        this.showLive(fd && fd.group.length ? fd.group.map((s) => s.P) : undefined);
        this.showLegend();
      }
      // (the word on putting right the one just made, a moment)
      if (this.made && !this.made.old && now - this.made.rt > MADE_MS) {
        this.made.old = true;
        this.showLegend();
      }
      this.showRow();
    }
    this.showSlots();
  }

  // (the ink in flight, over everything - once the camera has moved this frame, game/game.js: the
  // camera leans in on a thing taking shape, and the ink stays on it)
  late() {
    if (this.flights.length || this.flyDrawn) this.drawFlights(performance.now());
  }

  drawFlights(now) {
    const cv = this.flyCv;
    if (!cv) return;
    const g = cv.getContext('2d');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = Math.round(window.innerWidth * dpr);
    const H = Math.round(window.innerHeight * dpr);
    if (cv.width !== W || cv.height !== H) {
      cv.width = W;
      cv.height = H;
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, W, H);
    this.flyDrawn = false;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.lineCap = 'round';
    g.lineJoin = 'round';
    const ease = (k) => (k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2);
    for (let i = this.flights.length - 1; i >= 0; i--) {
      const f = this.flights[i];
      const T1 = f.ms || FLY_MS;
      const el = now - f.t0;
      // (ROADMAP 11.27, a designed thing: it lands, straightens onto the thing, and as the thing fills
      // the ink goes)
      const all = f.tidy ? T1 + TIDY_MS + FILL_MS : T1;
      if (el >= all || (f.v && f.v.dead)) {
        this.flights.splice(i, 1);
        if (!f.tidy && f.v && !f.v.dead && f.part) this.landed(f.v, f.part);
        continue;
      }
      if (f.tidy && !f.popped && el >= T1 + TIDY_MS) {
        f.popped = true;
        if (f.v && !f.v.dead && f.part) this.landed(f.v, f.part);
      }
      const k = clamp(el / T1, 0, 1);
      const e = ease(k);
      const e2 = f.tidy ? ease(clamp((el - T1) / TIDY_MS, 0, 1)) : 0;
      const k3 = f.tidy ? clamp((el - T1 - TIDY_MS) / FILL_MS, 0, 1) : 0;
      const ink = INKS[f.c] || INKS[1];
      // (the drawing's middle and size - where it goes on the screen, and how small, without points to
      // go to; none of them: it crumbles where it was)
      let pt = null;
      if (!f.to) {
        let x0 = Infinity;
        let x1 = -Infinity;
        let y0 = Infinity;
        let y1 = -Infinity;
        for (const A of f.from) {
          for (const q of A) {
            x0 = Math.min(x0, q[0]);
            x1 = Math.max(x1, q[0]);
            y0 = Math.min(y0, q[1]);
            y1 = Math.max(y1, q[1]);
          }
        }
        const cx = (x0 + x1) / 2;
        const cy = (y0 + y1) / 2;
        let tx = cx;
        let ty = cy + 40 * e;
        let s = 1 + 0.15 * e;
        if (f.v) {
          const q = this.proj(f.v, f.at[0], f.at[1], f.at[2]);
          tx = q ? q.x : cx;
          ty = q ? q.y : cy;
          s = 1 - 0.7 * e;
        }
        pt = (q) => [cx + (tx - cx) * e + (q[0] - cx) * s, cy + (ty - cy) * e + (q[1] - cy) * s];
      }
      const a0 = f.v ? (f.tidy ? 1 - k3 : k > 0.85 ? (1 - k) / 0.15 : 1) * (f.a ?? 1) : 1 - e;
      const halo = ink.css === '#f4efe4' ? 'rgba(40, 36, 48, 0.75)' : 'rgba(255, 252, 244, 0.85)';
      for (let a = 0; a < f.from.length; a++) {
        const A = f.from[a];
        const B = f.to ? f.to[a] : null;
        const T = f.tidy ? f.tidy[a] : null;
        g.globalAlpha = a0 * (f.fade && f.fade[a] ? 1 - e2 : 1);
        if (g.globalAlpha <= 0.01) continue;
        g.beginPath();
        for (let j = 0; j < A.length; j++) {
          let x;
          let y;
          if (B) {
            const q = this.proj(f.v, B[j][0] * f.side, B[j][1], B[j][2]);
            x = q ? A[j][0] + (q.x - A[j][0]) * e : A[j][0];
            y = q ? A[j][1] + (q.y - A[j][1]) * e : A[j][1];
            // (straightening onto the thing: each point to its own place on its lines - the line it goes
            // onto has fewer points than were drawn, game/itemdesign.js tidy: the one as far along it)
            const Tj = T && e2 > 0 ? T[T.length === A.length ? j : Math.round((j * (T.length - 1)) / Math.max(1, A.length - 1))] : null;
            if (Tj) {
              const r = this.proj(f.v, Tj[0] * f.side, Tj[1], Tj[2]);
              if (r) {
                x += (r.x - x) * e2;
                y += (r.y - y) * e2;
              }
            }
          } else [x, y] = pt(A[j]);
          if (j) g.lineTo(x, y);
          else g.moveTo(x, y);
        }
        const w = 4 * (1 - 0.35 * e) * (1 - 0.25 * e2);
        g.strokeStyle = halo;
        g.lineWidth = w + 3.4;
        g.stroke();
        g.strokeStyle = ink.css;
        g.lineWidth = w;
        g.stroke();
      }
      // (what it must have and was not drawn: dashed in as the ink straightens)
      if (f.dash && e2 > 0) {
        g.globalAlpha = e2 * (1 - k3) * (f.a ?? 1);
        g.setLineDash([7, 6]);
        g.lineDashOffset = -el / 40;
        for (const P of f.dash) {
          g.beginPath();
          let on = false;
          for (let j = 0; j < P.length; j++) {
            const q = this.proj(f.v, P[j][0] * f.side, P[j][1], P[j][2]);
            if (!q) continue;
            if (on) g.lineTo(q.x, q.y);
            else g.moveTo(q.x, q.y);
            on = true;
          }
          g.strokeStyle = halo;
          g.lineWidth = 4.6;
          g.stroke();
          g.strokeStyle = ink.css;
          g.lineWidth = 2.2;
          g.stroke();
        }
        g.setLineDash([]);
      }
      g.globalAlpha = 1;
      this.flyDrawn = true;
    }
    // (nothing in flight: the layer away as well - no last picture of the ink left on the screen)
    const show = this.flyDrawn ? '' : 'hidden';
    if (cv.style.visibility !== show) cv.style.visibility = show;
  }

  // ------------------------------------------------------------------ drawn in the world
  // the place on the car of what the drawing is now, lit while the pen draws it
  draw(fr) {
    const S = this.isOpen ? this.said() : null;
    if (!S || !S.item || (S.tier === 'wait' && !this.force)) return;
    const g = this.game;
    const v = g.player.inVehicle;
    if (!v || v.dead) return;
    const now = performance.now();
    const f = frameOf(v);
    const a = 0.85 + 0.15 * Math.sin(now / 170);
    const w = 1 + 0.18 * Math.sin(now / 170);
    for (const [n, L] of mountLines(this.live.item, this.fz.drawCtx(v, this.live.item)).entries()) {
      runIn(fr, f, L, HALO_C, 16 * w, 9600 + n * 7, a * 0.8);
      runIn(fr, f, L, MOUNT_C, 9 * w, 9600 + n * 7, a);
    }
  }

  // ------------------------------------------------------------------ the page's own bits
  ui() {
    if (typeof document === 'undefined' || !document.body) return;
    const touch = !!this.game.touch;
    const row = document.createElement('div');
    row.className = 'pp-row';
    row.id = 'pp-row';
    row.innerHTML = tr(`${PEN_CATS.map((c, i) => `<button class="pp-part" data-c="${c}" aria-label="${CAT_NAME[c]}">${CAT_ICON[c]}<b>${CAT_NAME[c]}</b>${touch ? '' : `<kbd>${i + 1}</kbd>`}</button>`).join('')}<button class="pp-part pp-par" data-c="par" aria-label="חלקים לציור חופשי"><svg viewBox="0 0 24 24"><path d="M4 20 L8 19 L19 8 L16 5 L5 16 Z"/><path d="M14 7 L17 10"/></svg><b>חלקים</b>${touch ? '' : '<kbd>4</kbd>'}</button><button class="pp-ok" data-ok="1" aria-label="שימו על המכונית">✓</button>`, `${PEN_CATS.map((c, i) => `<button class="pp-part" data-c="${c}" aria-label="${CAT_NAME[c]}">${CAT_ICON[c]}<b>${CAT_NAME[c]}</b>${touch ? '' : `<kbd>${i + 1}</kbd>`}</button>`).join('')}<button class="pp-part pp-par" data-c="par" aria-label="Parts for free drawing"><svg viewBox="0 0 24 24"><path d="M4 20 L8 19 L19 8 L16 5 L5 16 Z"/><path d="M14 7 L17 10"/></svg><b>Parts</b>${touch ? '' : '<kbd>4</kbd>'}</button><button class="pp-ok" data-ok="1" aria-label="Put it on the car">✓</button>`);
    const act = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      e.preventDefault();
      e.stopPropagation();
      if (b.dataset.ok) {
        const fd = this.game.freedraw;
        if (fd && fd.group.length && !fd.cur) fd.finishGroup();
      } else if (b.dataset.c) this.pick(b.dataset.c);
    };
    row.addEventListener('pointerdown', act);
    const stop = (el) => {
      for (const ev of ['mousedown', 'click', 'touchstart', 'contextmenu']) el.addEventListener(ev, (e) => e.stopPropagation());
    };
    stop(row);
    document.body.appendChild(row);
    // (what the category has, each as it is drawn - to see: ROADMAP 11.27, the drawing decides)
    const leg = document.createElement('div');
    leg.className = 'pp-legend';
    leg.id = 'pp-legend';
    leg.addEventListener('pointerdown', (e) => {
      if (e.target.closest('[data-save]')) {
        e.preventDefault();
        e.stopPropagation();
        this.saveInvention();
        return;
      }
      // (R29, the owner's word: what he has is ready at a tap - a part of the start kit, or one drawn once already, put on the
      // ride with a touch on it here)
      const it = e.target.closest('.pp-it[data-i]');
      if (it && !it.classList.contains('lock')) {
        e.preventDefault();
        e.stopPropagation();
        this.tapPut(it.dataset.i);
        return;
      }
      const b = e.target.closest('[data-par]');
      if (!b) return;
      e.preventDefault();
      e.stopPropagation();
      this.choosePar(b.dataset.par);
    });
    stop(leg);
    document.body.appendChild(leg);
    const live = document.createElement('div');
    live.className = 'pp-live';
    live.id = 'pp-live';
    live.innerHTML = '<b></b><span></span><i></i>';
    document.body.appendChild(live);
    // (ROADMAP 11.27) not sure which of two: the tip - to see, not to tap
    const tipEl = document.createElement('div');
    tipEl.className = 'pp-tip';
    tipEl.id = 'pp-tip';
    document.body.appendChild(tipEl);
    const slots = document.createElement('div');
    slots.className = 'pp-slots';
    slots.id = 'pp-slots';
    slots.addEventListener('pointerdown', (e) => {
      const b = e.target.closest('button[data-c]');
      if (!b) return;
      e.preventDefault();
      e.stopPropagation();
      this.toggle(b.dataset.c);
    });
    stop(slots);
    document.body.appendChild(slots);
    const cv = document.createElement('canvas');
    cv.className = 'pp-fly';
    cv.id = 'pp-fly';
    document.body.appendChild(cv);
    this.rowEl = row;
    this.legEl = leg;
    this.liveEl = live;
    this.tipEl = tipEl;
    this.liveName = live.querySelector('b');
    this.liveText = live.querySelector('span');
    this.dryEl = live.querySelector('i');
    this.slotsEl = slots;
    this.flyCv = cv;
  }

  // (R29) a touch on one of the category's things: his already - on the ride at once (game/buildtray.js attach); not yet - it is
  // drawn on the ride, the pen open for it
  tapPut(id) {
    const g = this.game;
    const T = g.tray;
    const v = g.player.inVehicle;
    if (!T || !v || !T.attach) return false;
    // (R33: one that is drawn once first - the wings: their card opened, drawn over their lines, and on the ride)
    if (!T.knows(id) && DRAWN_FIRST.has(id) && T.trace) {
      T.attach(id, { wheel: true });
      return false;
    }
    if (!T.knows(id)) {
      g.hud.toast(tr(`${ITEMS[id] ? ITEMS[id].name : id}: עוד לא שלכם — ציירו אותו על הרכב פעם אחת`, `${ITEMS[id] ? ITEMS[id].name : id}: not yours yet — draw it on the ride once`), 'info', 2.6);
      g.audio.play('click', 0.3);
      return false;
    }
    if (v.fuse && v.fuse.parts && v.fuse.parts.some((q) => q.item === id)) {
      g.hud.toast(tr(`${ITEMS[id] ? ITEMS[id].name : id} כבר על הרכב`, `${ITEMS[id] ? ITEMS[id].name : id} is on the ride already`), 'info', 1.8);
      return false;
    }
    const got = T.attach(id, {});
    this.legSig = '';
    this.showLegend();
    if (got) g.audio.play('ding', 0.45);
    return !!got;
  }

  showRow() {
    const el = this.rowEl;
    if (!el) return;
    const fd = this.game.freedraw;
    const H = this.game.mission && this.game.mission.hint;
    const wet = !!(fd && fd.group.length);
    const sig = `${this.isOpen}|${this.cat}|${wet}|${H ? H.cat : ''}`;
    if (sig === this.uiSig) return;
    this.uiSig = sig;
    el.classList.toggle('on', this.isOpen);
    el.classList.toggle('wet', wet);
    for (const b of el.querySelectorAll('.pp-part')) {
      b.classList.toggle('on', b.dataset.c === this.cat);
      b.classList.toggle('hint', !!H && b.dataset.c === H.cat && b.dataset.c !== this.cat);
    }
  }

  // the category's things over the row, the one the drawing is now lit; just made, the one it went on
  // as - and a word on how to put it right (ROADMAP 11.27: drawn again, nothing to tap)
  showLegend() {
    const el = this.legEl;
    if (!el) return;
    // (R27: what is said of the drawing now - nothing while it is drawn; no picture lit for one it is not sure of at all)
    const L = this.said();
    const M = this.made && !this.made.old ? this.made : null;
    const lit = L && L.item && (L.tier !== 'wait' || this.force) ? L.item : M ? M.item : '';
    // (ROADMAP 11.28: what is open yet, and at what level - game/gearplay.js)
    const play = this.game.gear && this.game.gear.play;
    const vv = this.game.player.inVehicle;
    const sig = `${this.isOpen}|${this.cat}|${this.par}|${vv && vv.fuse ? vv.fuse.parts.length : 0}|${lit}|${L && L.ask ? L.ask.join() : ''}|${M ? 1 : 0}|${play ? `${play.state.open.length}:${JSON.stringify(play.state.lv)}` : ''}|${this.hint || ''}|${this.game.tray && this.game.tray.store ? Object.keys(this.game.tray.store.learned).length : 0}`;
    if (sig === this.legSig) return;
    this.legSig = sig;
    el.classList.toggle('on', this.isOpen);
    if (!this.isOpen) return;
    // (ROADMAP 15.3) the drawn parts: chosen with a touch (or 1-6), how each is drawn under them
    el.classList.toggle('par', this.cat === 'par');
    if (this.cat === 'par') {
      const touch = !!this.game.touch;
      const all = parList(this.game);
      const its = all.map((t, i) => `<div class="pp-it${t === this.par ? ' on' : ''}${WORLD_PAR.includes(t) ? ' world' : ''}${PAR[t] && !parOpen(this.game, t) ? ' lock' : ''}" data-par="${t}"><svg viewBox="0 0 24 24">${PAR[t] ? PAR[t].icon : WORLD_ICON[t]}</svg><b>${PAR[t] ? PAR[t].name : WORLD_NAME[t]}</b>${touch ? '' : `<kbd>${i + 1}</kbd>`}</div>`).join('');
      const said = M && M.par && PAR[M.par] ? tr('לא יצא כמו שרציתם? ↶ ומציירים שוב — הגודל, המקום והכיוון הם מה שתציירו', 'Didn\'t come out the way you wanted? ↶ and draw it again — the size, the place and the direction are what you get') : PAR[this.par] ? PAR[this.par].how : tr(`${WORLD_NAME[this.par]} על הכביש: ${WORLD_SAY[this.par]}`, `${WORLD_NAME[this.par]} on the road: ${WORLD_SAY[this.par]}`);
      // (ROADMAP 15.5) what is on it now, kept as an invention of yours
      const v = this.game.player.inVehicle;
      const canSave = !!(this.game.inventions && v && v.fuse && v.fuse.parts.some((q) => q.par));
      el.innerHTML = `<div class="pp-say">${said}</div><div class="pp-its">${its}</div>${canSave ? tr('<button class="pp-inv-save" data-save="1">✦ לשמור כהמצאה</button>', '<button class="pp-inv-save" data-save="1">✦ Save as an invention</button>') : ''}`;
      return;
    }
    const say = L && L.ask ? tr('עוד פרט אחד יכריע', 'One more detail will decide it') : M ? tr('לא יצא נכון? ↶ ומציירים שוב', 'Didn\'t come out right? ↶ and draw it again') : tr('נגיעה במה שכבר שלכם — והוא על הרכב · או ציירו, ומה שמציירים זה מה שיוצא', 'Tap what is yours already — and it is on · or draw, and what you draw is what you get');
    // (round 17: a new player's car - the short list alone, the turbo first of its things: none of
    // the locked ones after it)
    // (round 19, the player's word: all of them shown, the ones not open locked - the open first)
    const early = isEarly(this.game) && !!play;
    const list = CATS[this.cat].filter((id) => early || !gearGone(this.game, id));
    const order = play ? [...list.filter((id) => play.isOpen(id)), ...list.filter((id) => !play.isOpen(id))] : list;
    const items = order.map((id) => {
      const shut = play && !play.isOpen(id);
      const lv = play && !shut && !play.all() ? play.level(id) : 0;
      const tap = !shut && this.game.tray && this.game.tray.knows && this.game.tray.knows(id);
      const cls = ['pp-it', lit === id ? 'on' : '', L && L.ask && L.ask.includes(id) ? 'ask' : '', shut ? 'lock' : '', tap ? 'tap' : '', this.hint === id ? 'hint' : ''].filter(Boolean).join(' ');
      const tag = shut ? `<i class="pp-lock" title="${play.lockSay(id)}"><svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg></i>` : lv > 1 ? `<i class="pp-lv">${'●'.repeat(lv)}</i>` : '';
      return `<div class="${cls}" data-i="${id}"><svg viewBox="0 0 24 24">${ITEMS[id].icon}</svg><b>${ITEMS[id].name}</b>${tag}</div>`;
    }).join('');
    el.innerHTML = `<div class="pp-say${M ? ' fix' : ''}">${say}</div><div class="pp-its">${items}</div>`;
  }

  // its name and its number by the pen - or over the drawing, the pen up. Not sure: the likelier, and
  // that a little more of it decides
  showLive(strokes) {
    const el = this.liveEl;
    if (!el) return;
    // (R27: nothing by the pen while it draws, nor till it has rested a moment - said)
    const L = this.said();
    this.saidWas = L ? 1 : 0;
    if (!L || !this.isOpen) {
      el.classList.remove('on');
      this.showTip();
      return;
    }
    const unsure = !this.force && !L.par;
    if (unsure && L.tier === 'wait') {
      // (R27: not sure at all - no name; it waits for more of it, or for ✓)
      this.liveName.textContent = '?';
      this.liveText.textContent = L.plain || !(L.item || L.ask) ? tr('לא זוהה עדיין — ממשיכים לצייר', 'Not recognized yet — keep drawing') : tr('עוד לא בטוח — ממשיכים לצייר, או ✓', 'Not sure yet — keep drawing, or ✓');
      this.liveText.classList.add('bad');
    } else if (L.ask) {
      this.liveName.textContent = `${ITEMS[L.ask[0]].name}?`;
      this.liveText.textContent = tr('עוד פרט אחד יכריע', 'One more detail will decide it');
      this.liveText.classList.add('bad');
    } else if (unsure && L.tier === 'more' && L.item) {
      // (R27: read as it, but not all of its picture is there yet - named with a question; the rest of it, or ✓)
      this.liveName.textContent = `${L.vname || ITEMS[L.item].name}?`;
      this.liveText.textContent = tr('ממשיכים לצייר — או ✓ אם זה זה', 'Keep drawing — or ✓ if that is it');
      this.liveText.classList.add('bad');
    } else if (unsure && L.tier === 'likely' && L.item) {
      // (R27: likely - named with a question; the pen waits a little longer for the rest of it)
      this.liveName.textContent = `${L.vname || ITEMS[L.item].name}?`;
      this.liveText.textContent = L.text;
      this.liveText.classList.toggle('bad', !L.ok);
    } else if (L.par) {
      this.liveName.textContent = PAR[L.par] ? PAR[L.par].name : WORLD_NAME[L.par];
      this.liveText.textContent = L.text;
      this.liveText.classList.remove('bad');
    } else if (L.item) {
      this.liveName.textContent = L.vname || ITEMS[L.item].name;
      this.liveText.textContent = L.text;
      this.liveText.classList.toggle('bad', !L.ok);
    } else {
      this.liveName.textContent = '?';
      this.liveText.textContent = tr('לא זוהה עדיין', 'Not recognized yet');
      this.liveText.classList.add('bad');
    }
    el.classList.toggle('none', (!L.item && !L.par) || !!L.ask || (unsure && L.tier === 'wait'));
    el.classList.add('on');
    this.place(strokes);
    this.showTip();
  }

  // (ROADMAP 11.27) not sure of two, the pen rested: the two as they are drawn and what tells them
  // apart, by the drawing - to see, not to tap (a line begun on it draws)
  showTip() {
    const el = this.tipEl;
    if (!el) return;
    const fd = this.game.freedraw;
    const L = this.live;
    const two = this.tipping && L && L.ask && this.isOpen && fd && !fd.cur && fd.group.length ? L.ask : null;
    const sig = two ? two.join() : '';
    if (sig !== this.tipSig) {
      this.tipSig = sig;
      el.classList.toggle('on', !!two);
      if (two) el.innerHTML = tr(`<div class="pp-tip-h">עוד פרט אחד יכריע</div><div class="pp-tip-two">${two.map((id) => `<span><svg viewBox="0 0 24 24">${ITEMS[id].icon}</svg>${TELL[id]}</span>`).join('<i>·</i>')}</div>`, `<div class="pp-tip-h">One more detail will decide it</div><div class="pp-tip-two">${two.map((id) => `<span><svg viewBox="0 0 24 24">${ITEMS[id].icon}</svg>${TELL[id]}</span>`).join('<i>·</i>')}</div>`);
    }
    if (!two || !this.liveEl) return;
    const [x, y] = this.tipSpot(el.offsetWidth || 220, el.offsetHeight || 56, fd.group.map((s) => s.P));
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
  }

  // where the tip goes (w x h px): by the drawing, never on it nor on its name - nothing of it hidden -
  // and off the pen's row and legend if it can be
  tipSpot(w, h, strokes) {
    const W = window.innerWidth;
    const H = window.innerHeight;
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    for (const L of strokes) {
      for (const q of L) {
        x0 = Math.min(x0, q[0]);
        x1 = Math.max(x1, q[0]);
        y0 = Math.min(y0, q[1]);
        y1 = Math.max(y1, q[1]);
      }
    }
    const pad = 18;
    const r = this.liveEl.getBoundingClientRect();
    // [x0, y0, x1, y1, how bad on it]
    const keep = [[x0 - pad, y0 - pad, x1 + pad, y1 + pad, 4], [r.left, r.top, r.right, r.bottom, 2]];
    for (const e of [this.rowEl, this.legEl]) {
      const q = e ? e.getBoundingClientRect() : null;
      if (q && q.width && q.height) keep.push([q.left, q.top, q.right, q.bottom, 1]);
    }
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    const top = Math.min(r.top, y0 - pad);
    const spots = [[cx - w / 2, top - h - 8], [x1 + pad, cy - h / 2], [x0 - pad - w, cy - h / 2], [cx - w / 2, y1 + pad]];
    let best = null;
    let bad = Infinity;
    for (const [sx, sy] of spots) {
      const x = clamp(sx, 8, W - w - 8);
      const y = clamp(sy, 8, H - h - 8);
      let n = 0;
      for (const [a, b, c, d, k] of keep) n += k * Math.max(0, Math.min(x + w, c) - Math.max(x, a)) * Math.max(0, Math.min(y + h, d) - Math.max(y, b));
      if (n < bad) {
        best = [x, y];
        bad = n;
      }
      if (!n) break;
    }
    return best;
  }

  place(strokes) {
    const el = this.liveEl;
    if (!el || !this.live) return;
    let x;
    let y;
    if (this.liveTip) {
      [x, y] = this.liveTip;
      y -= this.game.touch ? 84 : 58;
    } else if (strokes && strokes.length) {
      let x0 = Infinity;
      let x1 = -Infinity;
      let y0 = Infinity;
      for (const L of strokes) {
        for (const q of L) {
          x0 = Math.min(x0, q[0]);
          x1 = Math.max(x1, q[0]);
          y0 = Math.min(y0, q[1]);
        }
      }
      x = (x0 + x1) / 2;
      y = y0 - 52;
    } else return;
    const w = el.offsetWidth || 140;
    el.style.left = `${clamp(x - w / 2, 8, window.innerWidth - w - 8)}px`;
    el.style.top = `${clamp(y, 8, window.innerHeight - 60)}px`;
  }

  // the three kept things by the steering: at the wheel of a car, the pen away
  showSlots() {
    const el = this.slotsEl;
    if (!el) return;
    const g = this.game;
    const p = g.player;
    const v = p.inVehicle;
    const fd = g.freedraw;
    const shown = this.active() && !!v && !v.dead && v.kind === 'car' && p.mode === 'vehicle' && g.state === 'play' && !(fd && fd.isOpen) && !(g.dialog && g.dialog.open);
    this.slotsShown = shown;
    const H = g.mission && g.mission.hint;
    const on = shown && v.fuse ? PEN_CATS.map((c) => (this.book[c] && v.fuse.parts.some((q) => q.item === this.book[c].item) ? 1 : 0)).join('') : '';
    const sig = `${shown}|${on}|${H ? H.cat : ''}|${PEN_CATS.map((c) => (this.book[c] ? this.book[c].item : '')).join(',')}`;
    if (sig === this.slotSig) return;
    this.slotSig = sig;
    el.classList.toggle('on', shown);
    if (!shown) return;
    const touch = !!g.touch;
    el.innerHTML = PEN_CATS.map((c, i) => {
      const it = this.book[c];
      const name = it ? `${CAT_NAME[c]}: ${ITEMS[it.item].name}` : CAT_NAME[c];
      const cls = ['pp-slot', it ? '' : 'empty', on[i] === '1' ? 'on' : '', H && H.cat === c && on[i] !== '1' ? 'hint' : ''].filter(Boolean).join(' ');
      return `<button class="${cls}" data-c="${c}" aria-label="${name}" title="${name}${touch ? '' : ` (${i + 1})`}">${it && it.pic ? picSvg(it.pic, it.ink) : CAT_ICON[c]}${touch ? '' : `<kbd>${i + 1}</kbd>`}</button>`;
    }).join('');
  }
}

// ------------------------------------------------------------------ helpers
// a car of yours: from its frame to the world (x to its left, z to its nose)
function frameOf(v) {
  const c = Math.cos(v.yaw);
  const s = Math.sin(v.yaw);
  const y0 = (v.pos.y || 0) + ((v.fz && v.fz.lift) || 0) + (v.fzDip || 0);
  return { c, s, x: v.pos.x, y: y0, z: v.pos.z };
}

// a line in a car's frame, inked
function runIn(fr, f, pts, col, w, seed, a) {
  let px = 0;
  let py = 0;
  let pz = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x, y, z] = pts[i];
    const wx = f.x + x * f.c + z * f.s;
    const wy = f.y + y;
    const wz = f.z - x * f.s + z * f.c;
    if (i) fr.lineXYZ(px, py, pz, wx, wy, wz, col, w, seed + i, a, 0.004, 0);
    px = wx;
    py = wy;
    pz = wz;
  }
}

function ring(cx, cy, cz, r, plane = 'y', n = 20) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    if (plane === 'y') out.push([cx + Math.cos(a) * r, cy, cz + Math.sin(a) * r]);
    else out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r, cz]);
  }
  return out;
}

// (ROADMAP 11.27) a designed thing's far ends, in the car's frame - its highest and lowest, foremost
// and hindmost, and out to each side (both sides: a pair, or the ink on the side it flew to) - what
// the camera keeps in the picture as it takes shape (game/fuse.js sketchCam)
function endsOf(L) {
  const pts = [...(L.T3 || []).flat(), ...(L.dash || []).flat()];
  if (!pts.length) return null;
  const all = pts.concat(pts.map(([x, y, z]) => [-x, y, z]));
  const out = [];
  for (let a = 0; a < 3; a++) {
    let lo = all[0];
    let hi = all[0];
    for (const q of all) {
      if (q[a] < lo[a]) lo = q;
      if (q[a] > hi[a]) hi = q;
    }
    out.push(lo, hi);
  }
  return out;
}

// where the thing goes, lit on the car while it is drawn: lines in its frame
function mountLines(id, ctx) {
  // (ROADMAP 29.5: on a ride that is not a car, drawn in its frame and set where that is on it)
  if (ctx.off) return mountLines(id, { ...ctx, off: null }).map((ln) => ln.map((q) => shift(q, ctx.off)));
  const D = ctx.D;
  const M = mountOf(id, ctx);
  const [, y, z] = M.at;
  switch (ITEMS[id].at) {
    case 'roof': return [ring(0, y + 0.02, 0, 0.36), [[0, y + 0.02, -0.36], [0, y + 0.02, 0.36]]];
    case 'above': return [[[0, D.h, 0], [0, y - 0.55, 0]], ring(0, y, 0, 0.55)];
    case 'hood': return [[[-0.45, y + 0.04, z], [0.45, y + 0.04, z]], [[0, y + 0.04, z], [0, y + 0.04, z + 0.5]]];
    case 'nose': return [[[-D.hw * 0.9, y, z], [D.hw * 0.9, y, z]], [[-0.3, y, z + 0.1], [0, y, z + 0.45], [0.3, y, z + 0.1]]];
    case 'tail': return [ring(0, y, z, 0.3, 'z'), [[0, y, z], [0, y, z - 0.45]]];
    case 'under': return [ring(0, y, 0, 0.55)];
    case 'dash': return [ring(0, y, z, 0.16, 'z')];
    case 'trunk': return [[[-D.hw * 0.8, y, z], [D.hw * 0.8, y, z]], [[0, y, z], [0, y + 0.4, z]]];
    case 'rack': return [[[-0.5, y, -0.5], [0.5, y, -0.5], [0.5, y, 0.5], [-0.5, y, 0.5], [-0.5, y, -0.5]]];
    case 'none': return [ring(D.hw + 1.5, 0.05, 0, 0.9)];
    case 'wheels': {
      const out = [];
      const r = (ctx.r0 || 0.34) * 1.05;
      for (const s of ctx.spots || []) out.push(Array.from({ length: 21 }, (_, i) => [s.x + Math.sign(s.x) * 0.12, r + Math.sin((i / 20) * Math.PI * 2) * r, s.z + Math.cos((i / 20) * Math.PI * 2) * r]));
      return out;
    }
    case 'body': {
      const yy = y;
      return [[[D.hw + 0.04, yy, -D.hl * 0.8], [D.hw + 0.04, yy, D.hl * 0.8], [-D.hw - 0.04, yy, D.hl * 0.8], [-D.hw - 0.04, yy, -D.hl * 0.8], [D.hw + 0.04, yy, -D.hl * 0.8]]];
    }
    default: {
      const out = [];
      for (const sd of [1, -1]) {
        const xx = sd * (D.hw + 0.04);
        out.push([[xx, y, -D.hl * 0.45], [xx, y, D.hl * 0.35]]);
        for (const zz of [-D.hl * 0.3, 0, D.hl * 0.25]) out.push([[xx + sd * 0.25, y, zz + 0.13], [xx + sd * 0.48, y, zz], [xx + sd * 0.25, y, zz - 0.13]]);
      }
      return out;
    }
  }
}

// the drawing as drawn, small: its lines in a 40×28 box
function picOf(strokes) {
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (const L of strokes) {
    for (const [x, y] of L) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
  }
  const s = Math.min(34 / Math.max(1, x1 - x0), 22 / Math.max(1, y1 - y0));
  const ox = (40 - (x1 - x0) * s) / 2;
  const oy = (28 - (y1 - y0) * s) / 2;
  return strokes.map((L) => {
    const step = Math.max(1, Math.floor(L.length / 40));
    const out = [];
    for (let i = 0; i < L.length; i += step) out.push([Math.round((ox + (L[i][0] - x0) * s) * 10) / 10, Math.round((oy + (L[i][1] - y0) * s) * 10) / 10]);
    const e = L[L.length - 1];
    out.push([Math.round((ox + (e[0] - x0) * s) * 10) / 10, Math.round((oy + (e[1] - y0) * s) * 10) / 10]);
    return out;
  });
}

function picSvg(pic, inkI) {
  const ink = INKS[inkI] || INKS[1];
  const col = ink.pencil || ink.css === '#f4efe4' ? '#2a2a33' : ink.css;
  const paths = pic.map((L) => `<polyline points="${L.map(([x, y]) => `${x},${y}`).join(' ')}"/>`).join('');
  return `<svg viewBox="0 0 40 28" fill="none" stroke="${col}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
}
