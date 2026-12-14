import * as THREE from 'three';
import { provokeFirst, provokeLast } from './provoke.js';
import { GFX } from '../core/util.js';
import { HEAD, FUNCS, SURF_VERT, SURF_FRAG, SKY_VERT, SKY_FRAG, DEPTH_VERT, DEPTH_FRAG, LINE_VERT, LINE_FRAG, SPRITE_BATCH_VERT, SPRITE_BATCH_FRAG, MAX_LIGHTS, MAX_HOLES, MAX_OWNERS, MAX_SPOTS } from './glsl.js';

// The pens every material draws with, and the light of the sunset they draw by.

export const KIND = { wall: 0, ground: 1, street: 2, cyl: 3, box: 4, uv: 5, glass: 6, leaf: 7, neon: 8, water: 9, skin: 10, paint: 11 };

// colours are given in sRGB (as an artist picks them) and lit in linear light
export const srgb = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);
export const hex = (h) => new THREE.Color(h);
// [r, g, b] in sRGB 0..1 -> linear array (for vertex colours)
export const lin3 = (r, g, b) => {
  const c = srgb(r, g, b);
  return [c.r, c.g, c.b];
};
export const hexLin = (h) => {
  const c = new THREE.Color(h);
  return [c.r, c.g, c.b];
};

function noiseTexture() {
  const n = 256;
  const d = new Uint8Array(n * n * 4);
  let s = 12345;
  for (let i = 0; i < d.length; i++) {
    s = (s * 16807) % 2147483647;
    d[i] = s & 255;
  }
  const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}

const blank = (() => {
  const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  t.needsUpdate = true;
  return t;
})();
export const BLANK = blank;

// removable props: one texel per prop id (r: rubbed out 0..1), see world/objects.js
function objMask() {
  const t = new THREE.DataTexture(new Uint8Array(256 * 64 * 4), 256, 64, THREE.RGBAFormat);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}

// people: the holes rubbed into each one (xyz world, w radius) and how far the drawing faded
function holeTexture() {
  const t = new THREE.DataTexture(new Float32Array((MAX_HOLES + 1) * MAX_OWNERS * 4), MAX_HOLES + 1, MAX_OWNERS, THREE.RGBAFormat, THREE.FloatType);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}

// the layers beyond the default one: what the mirror under the street never shows, and what
// only the sun sees (a car's parts in one shape, for its shadow)
// (v5: AUX, what only the sun's view and the wet street's mirror see: the people's simple shapes
// for those of them drawn in full in the picture, render/people.js)
// (v5: WALLS, the still city's double-sided walls, whose depth is drawn alone before the picture,
// render/pipeline.js setWalls; no camera sees it but for that)
export const LAYERS = { MIRRORLESS: 1, SUN: 2, AUX: 3, WALLS: 4 };

// the table of the pens that share draws (see mergedSurface): a row of 6 texels per pen
const TAB_W = 6;
const TAB_ROWS = 256;
function penTable() {
  const t = new THREE.DataTexture(new Float32Array(TAB_W * TAB_ROWS * 4), TAB_W, TAB_ROWS, THREE.RGBAFormat, THREE.FloatType);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}

// the evening's sky pens (sRGB): low over the horizon, in the middle, high up (four of each)
export const SKY_PENS = [
  [1.0, 0.84, 0.36], [1.0, 0.6, 0.22], [1.0, 0.45, 0.32], [1.0, 0.95, 0.78],
  [1.0, 0.52, 0.22], [1.0, 0.36, 0.4], [0.9, 0.3, 0.62], [1.0, 0.72, 0.3],
  [0.58, 0.3, 0.82], [0.9, 0.36, 0.62], [0.34, 0.36, 0.84], [1.0, 0.5, 0.36],
];

// uniforms shared by reference between every material
// a vec4[n] uniform kept flat, its slots set like vectors (slots[i].set(x, y, z, w))
function flat4(n, x = 0, y = 0, z = 0, w = 0) {
  const a = new Float32Array(n * 4);
  const slots = [];
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    const set = (sx, sy, sz, sw) => {
      a[o] = sx;
      a[o + 1] = sy;
      a[o + 2] = sz;
      a[o + 3] = sw;
    };
    set(x, y, z, w);
    slots.push({ set });
  }
  return { value: a, slots };
}

export const shared = {
  uNoise: { value: noiseTexture() },
  uTime: { value: 0 },
  uBoil: { value: 0 },
  uPR: { value: 1 },
  uResolution: { value: new THREE.Vector2(1280, 720) },
  uSunDir: { value: new THREE.Vector3(0.3, 0.085, -1).normalize() },
  uSunCol: { value: srgb(1.0, 0.66, 0.4).multiplyScalar(1.75) },
  uSkyTop: { value: srgb(0.42, 0.32, 0.74) },
  uSkyMid: { value: srgb(1.0, 0.5, 0.42) },
  uSkyHorizon: { value: srgb(1.0, 0.62, 0.36) },
  uSkySun: { value: srgb(1.0, 0.82, 0.42) },
  uBounce: { value: srgb(0.74, 0.52, 0.44) },
  uPaper: { value: srgb(0.97, 0.94, 0.88) },
  uFogDensity: { value: 0.0004 },
  uShadowMap: { value: blank },
  uShadowMatrix: { value: new THREE.Matrix4() },
  uShadowTexel: { value: 1 / 2048 },
  uShadowOn: { value: 0 },
  uShadowFar: { value: blank },
  uShadowFarMatrix: { value: new THREE.Matrix4() },
  uShadowFarTexel: { value: new THREE.Vector2(1 / 4096, 1 / 1024) },
  uShadowFarOn: { value: 0 },
  // the still city's own map of the sun's view (bigger, drawn again only when you have gone far)
  uShadowStatic: { value: blank },
  uShadowStaticMatrix: { value: new THREE.Matrix4() },
  uShadowStaticTexel: { value: new THREE.Vector2(1 / 4096, 1 / 2048) },
  uShadowStaticBias: { value: 0.0012 },
  uShadowStaticOn: { value: 0 },
  // a map of the sun's view fading out under its new one as the sun goes over (render/pipeline.js:
  // mode 1 the still city's, 2 the far one; K how much of it is left)
  uShadowOld: { value: blank },
  uShadowOldMatrix: { value: new THREE.Matrix4() },
  uShadowOldMode: { value: 0 },
  uShadowOldK: { value: 0 },
  uLightPos: flat4(MAX_LIGHTS),
  uLightCol: flat4(MAX_LIGHTS),
  uLightN: { value: 0 },
  uQuality: { value: 1 },
  // (ROADMAP 19.7, phones only: far down a street fewer pens - render/glsl.js drawPens; set each frame, render/pipeline.js)
  uPenLite: { value: 0 },
  // (ROADMAP 20: how much of the new look there is here, 0..1 - render/look.js)
  uLook: { value: 0 },
  // (1: the look on a phone - its lighter way: render/look.js)
  uLookLow: { value: 0 },
  // (ROADMAP 23: the film's own key light on its people - xyz the way to it, w how much: game/prologue/director.js tickLook)
  uFilmKey: { value: new THREE.Vector4(0, 1, 0, 0) },
  uMirror: { value: 0 },
  uRefl: { value: blank },
  // (0: no mirror drawn this frame - no water in sight, the streets dry: the water reflects the
  // sky meanwhile, render/pipeline.js mirrorWanted)
  uReflOn: { value: 1 },
  // (ROADMAP 11.32) the height of the mirror's plane: the street's, or a mall's polished floor
  uMirrorY: { value: 0 },
  uReflMatrix: { value: new THREE.Matrix4() },
  // (the steady pace draws the mirror in the corner of its picture, at the drawing's size as it is
  // now: its share of the picture, and half a pixel of it, render/pipeline.js)
  uReflK: { value: new THREE.Vector2(1, 1) },
  uReflLo: { value: new THREE.Vector2(0, 0) },
  uObjMask: { value: objMask() },
  uMatTab: { value: penTable() },
  // the people's shapes, every one in a row (render/people.js)
  uShapes: { value: blank },
  uWErase: flat4(MAX_SPOTS, 0, -1000, 0, 0),
  uWEraseN: { value: 0 },
  uHoles: { value: holeTexture() },
  uWind: { value: new THREE.Vector3(1, 0, 0) },
  // a drawing turning into a thing (game/materialize.js gives that thing its own): off for the rest
  uMatOn: { value: 0 },
  uMatFlat: { value: new THREE.Vector4(0, 1, 0, 0) },
  uMatK: { value: 1 },
  uMatSweep: { value: new THREE.Vector4(1, 0, 0, -1e5) },
  uMatBand: { value: new THREE.Vector4(1, 0, 0, 0) },
  // the hour of the day (game/daynight.js moves these; as they are here, it is the evening the
  // city was drawn in): where the sun is drawn (at night the light comes from the moon), how
  // many windows are lit, the sky's pens in sRGB (low, middle, top: four of each), the clouds
  // (their bellies, their edges in the sun), the sun's disc (core, ring, glow), the moon and the
  // stars
  uSunDisc: { value: new THREE.Vector3(0.3, 0.085, -1).normalize() },
  uSunDiscK: { value: 1 },
  uLitK: { value: 1 },
  uSkyPen: { value: SKY_PENS.map((c) => new THREE.Vector3(c[0], c[1], c[2])) },
  uCloudC: { value: [new THREE.Vector3(0.66, 0.44, 0.74), new THREE.Vector3(1.0, 0.72, 0.4)] },
  uSunCore: { value: new THREE.Vector3(1.0, 0.97, 0.82) },
  uSunRing: { value: new THREE.Vector3(1.0, 0.72, 0.3) },
  uSunGlow: { value: new THREE.Vector3(1.0, 0.75, 0.4) },
  uMoonDir: { value: new THREE.Vector3(-0.3, 0.6, 1).normalize() },
  uMoonK: { value: 0 },
  uStars: { value: 0 },
  // the weather (game/weather.js; all 0 under a clear sky): how grey the sky is (the light comes
  // from all of it), how hard it rains, how wet the ground is (the puddles fill and dry slowly),
  // the fog, a flash of lightning
  uOvercast: { value: 0 },
  uRain: { value: 0 },
  uWet: { value: 0 },
  uMist: { value: 0 },
  uFlash: { value: 0 },
  // (render/pipeline.js) the street's depth first: the shaders only say how near they are
  uDepthOnly: { value: 0 },
  // (ROADMAP 11.4, render/pipeline.js drawMain) the drawing's own pass, the pens drawn after it: the
  // surfaces write what their pens need (pens below; render/glsl.js DEFER_OUT)
  uDefer: { value: 0 },
  // (the graphics card's own test, game/perf.js: parts of the drawing left out to time them)
  uProbe: { value: 0 },
  uTier: { value: 0 },
  // (render/pipeline.js) the smart drawing: the drawing's pixel in the screen's (1: drawn whole),
  // and log2 of it for the pictures; the screen's pixels per CSS pixel; the last frame's view (no
  // shift), how far this frame's samples are shifted; what moves on its own (render/motion.js)
  uPxK: { value: 1 },
  // (ROADMAP 18.9) how busy the pens are over everything, the sky's too: 1 as the city is drawn; less,
  // its colours laid on flatter, as a painter's (the prologue's film - render/pipeline.js paints them)
  uPenDens: { value: 1 },
  uMipBias: { value: 0 },
  uPRo: { value: 1 },
  uPrevVP: { value: new THREE.Matrix4() },
  uJitNdc: { value: new THREE.Vector2() },
  uPrevInst: { value: blank },
  uMotion: { value: new THREE.Vector2() },
};

// ------------------------------------------------------------------ lights near you
// The city has hundreds of neon signs and lamps; the shaders take the ones nearest the camera.
const staticLights = [];
export function addLight(x, y, z, radius, color, intensity) {
  const l = { x, y, z, r: radius, c: color.clone ? color.clone() : new THREE.Color(color[0], color[1], color[2]), i: intensity, on: true, d: 0, owner: lightOwner };
  lastPick = { x: 1e9, z: 1e9 };
  // (v5, ROADMAP 11.17) a light of a block being built in the background: off until it is shown,
  // and in the place of one let go of, if there is one
  if (lightOwner) {
    l.on = false;
    if (freeLights.length) {
      const i = freeLights.pop();
      staticLights[i] = l;
      lightOwner.lights.push(i);
      return i;
    }
    lightOwner.lights.push(staticLights.length);
  }
  staticLights.push(l);
  return staticLights.length - 1;
}
// (v5, ROADMAP 11.17) whose lights are being made now (a block of the mainland: { lights: [] }),
// and the places of the ones let go of
let lightOwner = null;
const freeLights = [];
export function setLightOwner(o) {
  lightOwner = o;
}
export function showLights(o, on) {
  for (const i of o.lights) if (staticLights[i] && staticLights[i].owner === o) staticLights[i].on = on;
  lastPick = { x: 1e9, z: 1e9 };
}
export function releaseLights(o) {
  for (const i of o.lights) {
    const l = staticLights[i];
    if (!l || l.owner !== o) continue;
    l.on = false;
    l.owner = null;
    l.dead = true;
    freeLights.push(i);
  }
  o.lights.length = 0;
  lastPick = { x: 1e9, z: 1e9 };
}
export function setLightOn(i, on) {
  if (staticLights[i]) staticLights[i].on = on;
}
export function lightList() {
  return staticLights;
}
const dynLights = [];
// a light of the moment (a muzzle flash, a police car's light bar): cleared each frame
export function flashLight(x, y, z, radius, color, intensity) {
  dynLights.push({ x, y, z, r: radius, c: color, i: intensity });
}
let lastPick = { x: 1e9, z: 1e9 };
let near = [];
// how bright the city's lamps and neon light their surroundings at this hour (1: the evening)
let lampK = 1;
export function setLampK(k) {
  lampK = k;
}
// The lights nearest the camera go to the shaders; one about to be dropped for a nearer one
// fades out first, so nothing ever pops.
// (R28, the phone's tier - the owner: "take something else down a little, not the sharpness"; his phone's own report: the six
// lamps nearest instead of twelve 5 ms of a 63 ms drawing, the sun's shadow looked up once a map 4 ms (twice here: once made thin shadows black and blocky). The lamps fade in and
// out at the edge of the six as they did at the edge of the twelve: nothing pops. on: main.js, a phone; ?notier: as it was)
// (auto: game/game.js applyDetail - a computer that cannot keep up takes the tier too, while it cannot)
// (R31, the owner: "make a big change on the phone so it runs smoothly - lower the quality": deep, tier 3 - the cross-strokes only on what
// is near, render/glsl.js drawPens; main.js, a phone; ?phone30: as it was)
export const tier = { on: false, auto: false, lamps: 6, deep: false };

export function pickLights(cam) {
  const tierOn = (tier.on || tier.auto) && !GFX.off;
  // (2: a phone's own - the finishing passes lighter too, render/pipeline.js INK_FRAG, render/glsl.js drawPens; 1: a computer
  // that cannot keep up - the lamps and the sun's shadow only)
  shared.uTier.value = tierOn ? (tier.on ? (tier.deep ? 3 : 2) : 1) : 0;
  const MAXN = tierOn ? Math.min(MAX_LIGHTS, tier.lamps) : MAX_LIGHTS;
  const cx = cam ? cam.x : 0;
  const cz = cam ? cam.z : 0;
  if (!cam || Math.hypot(cx - lastPick.x, cz - lastPick.z) > 6) {
    lastPick = { x: cx, z: cz };
    near = staticLights.filter((l) => Math.abs(l.x - cx) < 160 && Math.abs(l.z - cz) < 160);
  }
  const P = shared.uLightPos.slots;
  const C = shared.uLightCol.slots;
  let n = 0;
  for (const l of dynLights) {
    if (n >= Math.max(2, MAXN - 4)) break;
    P[n].set(l.x, l.y, l.z, l.r);
    C[n].set(l.c.r !== undefined ? l.c.r : l.c[0], l.c.g !== undefined ? l.c.g : l.c[1], l.c.b !== undefined ? l.c.b : l.c[2], l.i);
    n++;
  }
  dynLights.length = 0;
  for (const l of near) l.d = l.on ? Math.hypot(l.x - cx, l.z - cz) - l.r * 0.5 : 1e9;
  near.sort((a, b) => a.d - b.d);
  const room = MAXN - n;
  const cut = near.length > room ? near[room].d : 1e9;
  for (let k = 0; k < near.length && n < MAXN; k++) {
    const l = near[k];
    if (l.d > 1e8) break;
    const fade = Math.min(1, Math.max(0, (cut - l.d) / 10));
    if (fade <= 0) break;
    P[n].set(l.x, l.y, l.z, l.r);
    C[n].set(l.c.r, l.c.g, l.c.b, l.i * fade * lampK);
    n++;
  }
  shared.uLightN.value = n;
}

// (ROADMAP 11.4) How the drawing is made (render/pipeline.js): in one pass, every surface with its
// pens, as it always was; or in two, the surfaces writing what their pens need (DEFERRED,
// render/glsl.js) and the pens drawn over the whole picture after them, once a pixel. can: this
// computer can draw the second way (main.js decides it before the city is built); on: it is drawn
// so now. Every pen that draws into the picture is kept track of: its shader is the one or the
// other, and setPensOn changes all of them at once (the graphics card keeps both, once made).
export const pens = { can: false, on: false };
const pensTracked = new Set();
const pensRef = typeof WeakRef === 'function' ? (m) => new WeakRef(m) : (m) => ({ deref: () => m });
function syncPens(m) {
  const want = pens.can && pens.on;
  const has = m.defines.DEFERRED !== undefined;
  if (want === has) return false;
  if (want) m.defines.DEFERRED = '';
  else delete m.defines.DEFERRED;
  sortDefines(m);
  m.needsUpdate = true;
  return true;
}
// (11.5) A shader's defines in one order, whatever order they were given in. three.js makes a
// program for each different list of them, in the order they come: the same pen with DEFERRED
// taken away and put back (at the end), or two pens with the same defines given in another order,
// had programs of their own, made again from the start - on Windows a second or more each, the
// picture standing still. In place: whoever holds the defines still holds them
export function sortDefines(m) {
  const d = m && m.defines;
  if (!d) return m;
  const keys = Object.keys(d);
  let sorted = true;
  for (let i = 1; i < keys.length && sorted; i++) if (keys[i - 1] > keys[i]) sorted = false;
  if (sorted) return m;
  const vals = keys.map((k) => d[k]);
  for (const k of keys) delete d[k];
  const order = keys.map((k, i) => i).sort((a, b) => (keys[a] < keys[b] ? -1 : 1));
  for (const i of order) d[keys[i]] = vals[i];
  m.needsUpdate = true;
  return m;
}
// (main.js, before every shader is made) every material under root in that order, and its pen for
// the sun's view (render/pipeline.js swapDepth)
export function canonDefines(root) {
  root.traverse((o) => {
    const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of ms) {
      sortDefines(m);
      if (m.userData && m.userData.depth) sortDefines(m.userData.depth);
    }
  });
}
export function trackPens(m) {
  if (!m.defines) m.defines = {};
  syncPens(m);
  sortDefines(m);
  const ref = pensRef(m);
  pensTracked.add(ref);
  m.addEventListener('dispose', () => pensTracked.delete(ref));
  return m;
}
// the one way or the other for every pen (how many changed)
export function setPensOn(on) {
  pens.on = !!on;
  let n = 0;
  for (const ref of pensTracked) {
    const m = ref.deref();
    if (!m) pensTracked.delete(ref);
    else if (syncPens(m)) n++;
  }
  return n;
}

const DEF_ANG = { wall: 1.36, ground: 1.5708, street: 1.5708, cyl: 1.5708, box: 0.6, uv: 1.5708, glass: 0.9, leaf: 0.0, neon: 1.36, water: 0.02, skin: 1.5708, paint: 0.12 };

// the sun's view only needs to know where things are (and the holes in leaves)
const depthCache = new Map();
function depthMaterial(o) {
  const obj = !!o.objMask;
  if (!o.alphaTest) {
    const key = (obj ? 'obj' : 'plain') + (o.pull ? '+pull' : '');
    if (!depthCache.has(key)) {
      const defines = obj ? { USE_OBJ: '' } : {};
      if (o.pull) defines.USE_PULL = '';
      depthCache.set(key, new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        uniforms: { uMap: { value: blank }, uAlphaTest: { value: 0 }, uObjMask: shared.uObjMask, uShapes: shared.uShapes },
        vertexShader: 'uniform sampler2D uObjMask;\n' + OBJ_FUNC + DEPTH_VERT,
        fragmentShader: DEPTH_FRAG,
        defines,
        side: THREE.DoubleSide,
      }));
    }
    return depthCache.get(key);
  }
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: { uMap: { value: o.map }, uAlphaTest: { value: o.alphaTest }, uObjMask: shared.uObjMask },
    vertexShader: 'uniform sampler2D uObjMask;\n' + OBJ_FUNC + DEPTH_VERT,
    fragmentShader: DEPTH_FRAG,
    defines: obj ? { USE_OBJ: '' } : {},
    side: THREE.DoubleSide,
  });
}
const OBJ_FUNC = /* glsl */ `
float objGone(float id) {
  if (id < 0.5) return 0.0;
  int i = int(id + 0.5);
  return texelFetch(uObjMask, ivec2(i % 256, i / 256), 0).r;
}
`;

let objSeed = 1;
const nextObj = () => {
  objSeed = (objSeed * 16807) % 2147483647;
  return (objSeed % 10000) / 10000;
};

/**
 * A surface drawn with pens.
 * kind: wall | ground | street | cyl | box | uv | glass | leaf | neon | water | skin | paint
 * color (THREE.Color, linear) or map (sRGB canvas texture); emissive; ang (stroke direction)...
 * vcolor: a colour per vertex (multiplies color); objMask: props that can be rubbed out (aObj);
 * erasable: the eraser rubs holes in it; indoor: a room under its lamps ('hall': a mall's great
 * hall under its glass roof, in daylight; 'store': a store in a mall, under its own white light;
 * 'club': a dark hall under its neon - the arcade, a club; 'casino': the casino's floor, under its gold);
 * swayAttr: batched fronds
 */
export function makeSurface(o = {}) {
  const kind = o.kind || 'wall';
  const defines = {};
  if (o.objMask) defines.USE_OBJ = '';
  if (o.swayAttr) defines.SWAY_ATTR = '';
  if (pens.can && pens.on) defines.DEFERRED = '';
  const m = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: {
      ...shared,
      uAlbedo: { value: o.color ? o.color.clone() : new THREE.Color(1, 1, 1) },
      uMap: { value: o.map || blank },
      uUseMap: { value: o.map ? 1 : 0 },
      uEmissive: { value: o.emissive ? o.emissive.clone() : new THREE.Color(0, 0, 0) },
      uEmMap: { value: o.emMap || blank },
      uUseEmMap: { value: o.emMap ? 1 : 0 },
      uKind: { value: KIND[kind] },
      uAng: { value: o.ang !== undefined ? o.ang : DEF_ANG[kind] },
      uDensity: { value: o.density !== undefined ? o.density : 1 },
      uWash: { value: o.wash !== undefined ? o.wash : 0.62 },
      uGloss: { value: o.gloss || 0 },
      uObj: { value: o.obj !== undefined ? o.obj : nextObj() },
      uLine: { value: o.line !== undefined ? o.line : 1 },
      uAlphaTest: { value: o.alphaTest || 0 },
      uUseRefl: { value: o.refl === 2 ? 2 : o.refl ? 1 : 0 },
      uUvScale: { value: o.uvScale || 1 },
      uWorldMap: { value: o.worldMap || 0 },
      uPartR: { value: o.partR || 0.12 },
      uLit: { value: o.lit !== undefined ? o.lit : 0.4 },
      uWetK: { value: o.wet !== undefined ? o.wet : o.refl ? 0.8 : 0 },
      uSway: { value: o.sway || 0 },
      uIndoor: { value: o.indoor === 'hall' ? 2 : o.indoor === 'store' ? 3 : o.indoor === 'club' ? 4 : o.indoor === 'casino' ? 5 : o.indoor ? 1 : 0 },
      uErasable: { value: o.erasable ? 1 : 0 },
      uEmVColor: { value: o.emVColor ? 1 : 0 },
      uCells: { value: o.cells || 0 },
      uNeonMask: { value: o.neonMask ? 1 : 0 },
      uScroll: { value: new THREE.Vector2(o.scroll ? o.scroll[0] : 0, o.scroll ? o.scroll[1] : 0) },
    },
    defines,
    vertexColors: !!o.vcolor,
    vertexShader: HEAD + FUNCS + SURF_VERT,
    fragmentShader: HEAD + FUNCS + SURF_FRAG,
    side: o.side || THREE.FrontSide,
  });
  m.userData.depth = o.noShadow ? null : depthMaterial(o);
  m.userData.reflective = !!o.refl;
  m.userData.kind = kind;
  // (11.5, render/provoke.js: its flat values are the same on a triangle's three corners, so it is
  // drawn with the first corner's, where the browser lets the game choose)
  m.onBeforeRender = provokeFirst;
  return trackPens(m);
}

// ------------------------------------------------------------------ many pens, one draw
// The city's plain pens (no picture of their own) share draws: a chunk's walls, glass, neon, trims
// and props become a few draws instead of thirty. Each vertex carries the row of its pen in a
// small table (uMatTab); the pens' own uniforms are written there once (penRow), and again with
// refreshPen if a pen changes (a light at night).
let penRows = 0;
export function penRow(m) {
  if (m.userData.penRow === undefined) {
    if (penRows >= TAB_ROWS) throw new Error('pen table full');
    m.userData.penRow = penRows++;
    refreshPen(m);
  }
  return m.userData.penRow;
}

export function refreshPen(m) {
  const r = m.userData.penRow;
  if (r === undefined) return;
  const u = m.uniforms;
  const t = shared.uMatTab.value;
  const d = t.image.data;
  const o = r * TAB_W * 4;
  const al = u.uAlbedo.value;
  const em = u.uEmissive.value;
  const pic = m.userData.picture || { layer: 0, size: 1 };
  d.set([al.r, al.g, al.b, u.uKind.value, em.r, em.g, em.b, u.uAng.value, u.uDensity.value, u.uWash.value, u.uGloss.value, u.uObj.value, u.uLine.value, u.uPartR.value, u.uLit.value, u.uWetK.value, u.uErasable.value, u.uEmVColor.value, 0, 0, u.uAlphaTest.value, pic.layer, pic.size, u.uUseMap.value], o);
  t.needsUpdate = true;
}

// the shared pen for a group of plain pens like m (same side, same kind of room, same mirror):
// its own uniforms are the group's; the rest come from each vertex's row. obj: the group has
// props the eraser can rub out (aObj)
export function mergedSurface(m, { obj = false, pictures = null, vcolor = true, tint = false, pull = false } = {}) {
  const defines = { ...m.defines, USE_MATTAB: '' };
  if (obj) defines.USE_OBJ = '';
  if (pictures) defines.USE_MAPSET = '';
  if (tint) defines.USE_TINT = '';
  if (pull) defines.USE_PULL = '';
  const c = new THREE.ShaderMaterial({
    glslVersion: m.glslVersion,
    uniforms: { ...m.uniforms },
    defines,
    vertexColors: vcolor,
    vertexShader: m.vertexShader,
    fragmentShader: m.fragmentShader,
    side: m.side,
  });
  c.userData = { ...m.userData, merged: true };
  delete c.userData.penRow;
  delete c.userData.picture;
  if (pictures) pictures.forEach((t, i) => (c.uniforms[`uMapS${i}`] = { value: t }));
  if (m.userData.depth !== null) c.userData.depth = depthMaterial({ objMask: obj, pull });
  // (as makeSurface's: drawn with the first corner's flat values, render/provoke.js)
  c.onBeforeRender = provokeFirst;
  return trackPens(c);
}

// The things that move (a boat, a gondola of the big wheel, the blimp) share their draws as the
// city's pieces do: their plain pens (no picture of their own, nothing that sways or cuts out)
// of the same side, room and mirror draw together, with the props the eraser rubs out (the
// others' parts mark no prop). One draw a thing instead of one a pen.
const movingPens = new Map();
export function mergeMoving(mat) {
  const u = mat.uniforms;
  if (!u || !u.uUseMap || u.uUseMap.value || u.uUseEmMap.value || u.uAlphaTest.value || u.uSway.value || u.uCells.value || u.uNeonMask.value) return null;
  if (mat.transparent || mat.polygonOffset || (mat.defines && mat.defines.SWAY_ATTR !== undefined)) return null;
  const key = [mat.side, u.uIndoor.value, u.uUseRefl.value, u.uUvScale.value, mat.userData.depth === null].join('|');
  if (!movingPens.has(key)) movingPens.set(key, mergedSurface(mat, { obj: true }));
  return movingPens.get(key);
}

// The pictures of pens that share a draw (up to five, see USE_MAPSET): each pen learns its number
// and its picture's size
export function penPictures(pens) {
  if (pens.length > 5) throw new Error('at most five pictures share a pen');
  return pens.map((p, i) => {
    const t = p.uniforms.uMap.value;
    p.userData.picture = { layer: i, size: t.image.width };
    return t;
  });
}

// A surface's private copy for one thing's moment (a drawing turning into it): the same pens and
// the same shader program, the shared uniforms still shared, a few of its own (extra).
export function surfaceVariant(m, extra) {
  const c = new THREE.ShaderMaterial({
    glslVersion: m.glslVersion,
    uniforms: { ...m.uniforms, ...extra },
    defines: { ...m.defines },
    vertexColors: m.vertexColors,
    vertexShader: m.vertexShader,
    fragmentShader: m.fragmentShader,
    side: m.side,
    transparent: m.transparent,
    depthWrite: m.depthWrite,
    depthTest: m.depthTest,
  });
  c.userData = { ...m.userData, depth: null };
  return trackPens(c);
}

export function makeSky() {
  const m = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: { ...shared },
    vertexShader: HEAD + SKY_VERT,
    fragmentShader: HEAD + FUNCS + SKY_FRAG,
    side: THREE.BackSide,
    depthWrite: false,
  });
  m.userData.depth = null;
  return trackPens(m);
}

// pen lines in the world (LineBatch): blended over the drawing, never in the sun's view
export function makeLineMaterial(o = {}) {
  const m = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: {
      ...shared,
      uWidthScale: { value: o.widthScale || 1 },
      uNudge: { value: o.nudge !== undefined ? o.nudge : 0.0008 },
      uMinWidth: { value: o.minWidth !== undefined ? o.minWidth : 0.8 },
      uGlow: { value: o.glow || 0 },
    },
    vertexShader: HEAD + FUNCS + LINE_VERT,
    fragmentShader: HEAD + FUNCS + LINE_FRAG,
    transparent: true,
    depthWrite: false,
    depthTest: o.depthTest !== undefined ? o.depthTest : true,
    blending: THREE.CustomBlending,
    blendSrc: THREE.SrcAlphaFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
    side: THREE.DoubleSide,
  });
  m.userData.depth = null;
  // (a line's corners differ in their flat values - its width, tapering along it: the last corner's,
  // as WebGL has it, render/provoke.js)
  m.onBeforeRender = provokeLast;
  return m;
}

// pictures from an atlas (SpriteBatch)
export function makeSpriteBatchMaterial(texture, o = {}) {
  const m = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: {
      ...shared,
      uMap: { value: texture },
      uNoFog: { value: o.noFog ? 1 : 0 },
      uNearFade: { value: o.nearFade || 0 },
      uLitByEvening: { value: o.lit === false ? 0 : 1 },
      uOpaque: { value: o.opaque ? 1 : 0 },
    },
    vertexShader: HEAD + FUNCS + SPRITE_BATCH_VERT,
    fragmentShader: HEAD + FUNCS + SPRITE_BATCH_FRAG,
    transparent: !o.opaque,
    depthWrite: !!o.opaque,
    blending: o.opaque ? THREE.NoBlending : THREE.CustomBlending,
    blendSrc: THREE.SrcAlphaFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
    side: THREE.DoubleSide,
  });
  m.userData.depth = null;
  return o.opaque ? trackPens(m) : m;
}

// sRGB canvas -> texture
export function canvasTexture(c, { repeat = false, mips = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (!mips) {
    t.generateMipmaps = false;
    t.minFilter = THREE.LinearFilter;
  }
  return t;
}
