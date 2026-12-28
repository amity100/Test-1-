// The boulevard's people (models/crowd.glb, from tools/street/bl_people.py; crowd_lo.glb on a phone): diners at the cafes'
// tables, people walking the hotels' sidewalk and the promenade, a few standing at the promenade's edge looking out to sea.
// Six kinds of people, each built whole in Blender - a man in a T-shirt and jeans, a man in a shirt and chinos, a man in an
// open jacket, a woman in a summer dress, a woman in a blouse and a skirt, a woman in a top and jeans - sitting two ways,
// standing, and in ten steps of a walk. Every vertex keeps a slot of a person's colours, and a small table of colours, a row
// per person, dresses each one differently (the person's row in the instance colour's red).
import * as THREE from 'three';
import { paint } from '../render/mats.js';
import { CURB, PROM_X1, STREET_X0, STREET_X1, WALK_X0, Z0, Z1, CROSS, crossAt, blocked, groundHeight, beachHeight, beachSpots } from './layout.js';

// (the ground under a person: the sidewalks' and the promenade's height, the road's, the paper's where a house was)
const groundY = (x, z) => Math.max(0, groundHeight(x, z));

// a slot (bl_people.py's, as the hero's) -> [the column of the person's colours it takes, what that colour is multiplied by]
// columns: 0 skin, 1 hair, 2 top (an open jacket, or the shirt itself), 3 shirt, 4 trousers, 5 shoes and belt, 6 white (the
// slot's own colour), 7 beard, 8 the beard's thin edge
const lin = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);
const ONE = [1, 1, 1];
const SLOT = {
  0: [0, ONE], 1: [0, [0.82, 0.62, 0.6]], 2: [1, ONE], 3: [1, [0.8, 0.8, 0.8]], 4: [2, ONE], 5: [2, [0.7, 0.7, 0.7]],
  6: [3, ONE], 7: [4, ONE], 8: [4, [1.12, 1.12, 1.12]], 9: [4, [0.82, 0.82, 0.82]], 10: [5, ONE], 11: [6, [0.86, 0.68, 0.34]],
  12: [5, [0.85, 0.85, 0.85]], 13: [5, [0.4, 0.4, 0.4]], 14: [5, [0.7, 0.7, 0.7]], 15: [6, [0.82, 0.82, 0.84]], 16: [7, ONE],
  17: [8, ONE], 18: [3, ONE], 19: [5, ONE], 20: [2, [0.9, 0.9, 0.9]], 21: [1, [1.25, 1.25, 1.25]], 22: [6, [0.88, 0.85, 0.8]],
  23: [6, [0.2, 0.12, 0.07]],
};
const COLS = 9;

// the kinds of people, and how many of each
const KINDS = { ma: 0.2, mb: 0.16, mc: 0.13, fa: 0.19, fb: 0.15, fc: 0.17 };
const NAME = /^(?:[mf][a-c]_)?(?:sit_[ab]|stand|walk\d)$/;

const SKIN = [[0.93, 0.76, 0.63], [0.87, 0.65, 0.51], [0.77, 0.56, 0.42], [0.63, 0.43, 0.31], [0.47, 0.31, 0.22], [0.34, 0.22, 0.16]];
const HAIR = [[0.09, 0.06, 0.05], [0.2, 0.13, 0.08], [0.34, 0.21, 0.12], [0.55, 0.38, 0.2], [0.78, 0.63, 0.4], [0.6, 0.58, 0.56], [0.05, 0.04, 0.04], [0.45, 0.16, 0.08]];
// (a summer evening's clothes: bright, light and a few dark)
const TOPS = [[0.93, 0.91, 0.87], [0.88, 0.42, 0.36], [0.18, 0.55, 0.56], [0.15, 0.2, 0.36], [0.93, 0.77, 0.3], [0.9, 0.5, 0.64],
  [0.08, 0.08, 0.09], [0.42, 0.45, 0.26], [0.46, 0.63, 0.84], [0.72, 0.12, 0.16], [0.63, 0.52, 0.8], [0.93, 0.52, 0.2],
  [0.97, 0.96, 0.94], [0.3, 0.32, 0.38], [0.85, 0.3, 0.55], [0.2, 0.4, 0.75]];
const SHIRTS = [[0.95, 0.94, 0.9], [0.86, 0.88, 0.92], [0.97, 0.9, 0.8], [0.15, 0.15, 0.17]];
const BOTTOMS = [[0.22, 0.3, 0.46], [0.12, 0.12, 0.14], [0.63, 0.56, 0.41], [0.87, 0.85, 0.8], [0.4, 0.4, 0.43], [0.46, 0.56, 0.7],
  [0.3, 0.22, 0.16], [0.18, 0.22, 0.3]];
const SHOES = [[0.3, 0.18, 0.1], [0.08, 0.07, 0.07], [0.88, 0.87, 0.85], [0.45, 0.3, 0.18]];
// (each kind's own clothes)
const BUTTONED = [[0.95, 0.94, 0.9], [0.7, 0.8, 0.92], [0.93, 0.75, 0.75], [0.95, 0.9, 0.78], [0.45, 0.55, 0.7], [0.16, 0.2, 0.33],
  [0.45, 0.47, 0.3], [0.12, 0.12, 0.13], [0.85, 0.78, 0.65], [0.75, 0.4, 0.3]];
const JACKETS = [[0.14, 0.17, 0.28], [0.2, 0.21, 0.23], [0.07, 0.07, 0.08], [0.62, 0.5, 0.35], [0.32, 0.35, 0.22], [0.4, 0.12, 0.15],
  [0.72, 0.56, 0.36], [0.62, 0.63, 0.64], [0.3, 0.4, 0.55], [0.3, 0.18, 0.1]];
const UNDER = [[0.95, 0.94, 0.91], [0.09, 0.09, 0.1], [0.6, 0.6, 0.62], [0.92, 0.88, 0.8], [0.15, 0.19, 0.3]];
const JEANS = [[0.16, 0.22, 0.38], [0.3, 0.42, 0.6], [0.5, 0.62, 0.78], [0.1, 0.1, 0.12], [0.35, 0.36, 0.4], [0.12, 0.15, 0.25]];
const CHINOS = [[0.7, 0.62, 0.45], [0.16, 0.19, 0.3], [0.38, 0.4, 0.27], [0.88, 0.85, 0.78], [0.45, 0.46, 0.48], [0.38, 0.27, 0.18],
  [0.1, 0.1, 0.11], [0.9, 0.89, 0.85]];
const DRESSES = [[0.95, 0.94, 0.9], [0.9, 0.45, 0.4], [0.95, 0.8, 0.35], [0.5, 0.68, 0.88], [0.75, 0.14, 0.18], [0.15, 0.2, 0.38],
  [0.08, 0.08, 0.09], [0.28, 0.55, 0.4], [0.68, 0.56, 0.82], [0.93, 0.58, 0.7], [0.92, 0.55, 0.25], [0.15, 0.5, 0.52]];
const BLOUSES = [[0.96, 0.95, 0.92], [0.95, 0.9, 0.8], [0.95, 0.78, 0.8], [0.7, 0.82, 0.94], [0.7, 0.88, 0.78], [0.8, 0.72, 0.9],
  [0.97, 0.9, 0.6], [0.1, 0.1, 0.11], [0.92, 0.55, 0.48]];
const SKIRTS = [[0.08, 0.08, 0.09], [0.15, 0.18, 0.3], [0.9, 0.86, 0.78], [0.4, 0.42, 0.28], [0.72, 0.38, 0.28], [0.32, 0.43, 0.6],
  [0.78, 0.7, 0.56], [0.45, 0.12, 0.18], [0.85, 0.65, 0.25], [0.75, 0.15, 0.18]];
const LEATHER = [[0.3, 0.18, 0.1], [0.08, 0.07, 0.07], [0.55, 0.37, 0.2], [0.2, 0.12, 0.07]];
const SNEAKERS = [[0.92, 0.91, 0.88], [0.1, 0.1, 0.11], [0.6, 0.6, 0.62], [0.18, 0.22, 0.35], [0.7, 0.15, 0.15], [0.85, 0.82, 0.75]];
const FLATS = [[0.8, 0.62, 0.5], [0.08, 0.08, 0.09], [0.6, 0.4, 0.25], [0.7, 0.15, 0.18], [0.92, 0.9, 0.86], [0.78, 0.62, 0.35]];

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// each vertex: the light its corner keeps, the column of the person's colours it takes, what multiplies that
function prepare(geo) {
  const col = geo.attributes.color;
  const n = col.count;
  const ao = new Float32Array(n), grp = new Float32Array(n), base = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    ao[i] = col.getX(i);
    const [g, m] = SLOT[Math.round(col.getY(i) * 255)] || SLOT[0];
    grp[i] = g;
    base[i * 3] = m[0];
    base[i * 3 + 1] = m[1];
    base[i * 3 + 2] = m[2];
  }
  geo.setAttribute('_ao', new THREE.BufferAttribute(ao, 1));
  geo.setAttribute('_grp', new THREE.BufferAttribute(grp, 1));
  geo.setAttribute('color', new THREE.BufferAttribute(base, 3));
}

const VERT_HEAD = /* glsl */ `
attribute float _grp;
uniform sampler2D uCrowd;
`;
// (after three's own colour: the person's colour for this vertex's column, times the vertex's own)
const VERT_CODE = /* glsl */ `
{
  int who = 0;
  #ifdef USE_INSTANCING_COLOR
    who = int(instanceColor.r + 0.5);
  #endif
  vColor = color.rgb * texelFetch(uCrowd, ivec2(int(_grp + 0.5), who), 0).rgb;
}
`;
// (the warm light of the cafes and lamps on the people by the hotels, as on the hero)
const FILL = /* glsl */ `
{
  vec3 fN = normalize(vWNrm);
  float sx = vWPos.x - ${WALK_X0.toFixed(1)};
  float near = exp(-max(sx, 0.0) / 6.0) * step(vWPos.x, 0.0);
  // (as the reference paints them: drawn out of the dusk by the cafes' warm light on one side, not lit all round; their colours
  // a little quieter than new paint)
  float wl = max(dot(fN, normalize(vec3(-0.7, 0.4, 0.5))), 0.0);
  outgoingLight += diffuseColor.rgb * vec3(1.0, 0.6, 0.34) * (0.1 + 0.75 * near) * (wl * 0.85 + 0.15);
  float gl = dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722));
  outgoingLight = mix(vec3(gl), outgoingLight, 0.82);
}
`;

export function buildCrowd(scene, gltf, seats, colliders, Q, gltfLo = null) {
  const out = { update() {} };
  if (!gltf) return out;
  // the poses: each one's mesh (a kind's: 'fa_sit_b'; the older one body: 'sit_b'), and the transform gltfpack put on it (its
  // positions are packed in integers). With a lighter set beside it (crowd_lo.glb), those further than NEAR are drawn in that.
  const readPoses = (g) => {
    const pose = {};
    g.scene.updateMatrixWorld(true);
    g.scene.traverse((o) => {
      if (!o.isMesh) return;
      let n = o;
      while (n && !NAME.test(n.name || '')) n = n.parent;
      if (!n) return;
      prepare(o.geometry);
      pose[n.name] = { geo: o.geometry, m: o.matrixWorld.clone() };
    });
    return pose;
  };
  const pose = readPoses(gltf);
  const poseLo = gltfLo ? readPoses(gltfLo) : null;
  const NEAR = 32;
  const kinds = Object.keys(KINDS).filter((k) => pose[k + '_stand']);
  const keyOf = kinds.length ? (kind, p) => kind + '_' + p : (kind, p) => p;
  if (!pose[keyOf(kinds[0], 'stand')]) return out;

  const r = rng(4417);
  const pick = (a) => a[Math.floor(r() * a.length)];
  let wsum = 0;
  for (const k of kinds) wsum += KINDS[k];
  const kindOf = () => {
    let x = r() * wsum;
    for (const k of kinds) if ((x -= KINDS[k]) <= 0) return k;
    return kinds[kinds.length - 1] || null;
  };
  const people = [];
  // a person: what kind, and its clothes' colours (its row in the table)
  const dress = (kind) => {
    const skin = pick(SKIN), hair = pick(HAIR);
    let top = pick(TOPS), shirt = pick(SHIRTS), bot = pick(BOTTOMS), shoe = pick(SHOES);
    if (kind === 'ma' || kind === 'fc') [top, bot, shoe] = [pick(TOPS), pick(JEANS), pick(SNEAKERS)];
    else if (kind === 'mb') [top, bot, shoe] = [pick(BUTTONED), pick(CHINOS), pick(LEATHER)];
    else if (kind === 'mc') [top, shirt, bot, shoe] = [pick(JACKETS), pick(UNDER), r() < 0.5 ? pick(JEANS) : pick(CHINOS), pick(LEATHER)];
    else if (kind === 'fa') [top, shoe] = [pick(DRESSES), pick(FLATS)];
    else if (kind === 'fb') [top, bot, shoe] = [pick(BLOUSES), pick(SKIRTS), pick(FLATS)];
    const beard = (!kind || kind[0] === 'm') && r() < 0.4;
    const thin = beard ? skin.map((c, i) => c * 0.55 + hair[i] * 0.45) : skin;
    people.push([skin, hair, top, shirt, bot, shoe, ONE, beard ? hair.map((c) => c * 0.85) : skin, thin]);
    return { kind, who: people.length - 1 };
  };
  const person = (o) => Object.assign(o, dress(kindOf()));

  const mat = paint({
    vcol: true, ao: true, rough: 0.78, brush: false, side: THREE.FrontSide,
    vertHead: VERT_HEAD, vertCode: VERT_CODE, finalCode: FILL, uniforms: { uCrowd: { value: null } }, key: 'crowd',
  });
  const m4 = new THREE.Matrix4(), place = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  const pos = new THREE.Vector3(), sc = new THREE.Vector3(), idc = new THREE.Color();
  const setAt = (im, i, x, y, z, rot, s, who, m) => {
    q.setFromAxisAngle(up, rot);
    sc.setScalar(s);
    pos.set(x, y, z);
    place.compose(pos, q, sc);
    m4.multiplyMatrices(place, m);
    im.setMatrixAt(i, m4);
    idc.setRGB(who, 0, 0);
    im.setColorAt(i, idc);
  };

  // ---- sitting at the cafes' tables: at most tables someone, at those most chairs taken
  const statics = [];
  const tableOcc = new Map();
  for (const c of seats || []) {
    const key = c.tx.toFixed(2) + ',' + c.tz.toFixed(2);
    if (!tableOcc.has(key)) tableOcc.set(key, r() < 0.72);
    if (!tableOcc.get(key) || r() < 0.22) continue;
    statics.push(person({ pose: r() < 0.62 ? 'sit_a' : 'sit_b', x: c.x, y: CURB + (c.cushion ? 0.04 : 0), z: c.z, rot: c.rot + Math.PI, s: 0.96 + r() * 0.08 }));
  }
  // ---- standing: at the promenade's railing looking out over the beach to the sea, alone or two together; by the cafes, talking
  for (let z = Z1 - 4; z > Z0; z -= 7 + r() * 16) {
    if (crossAt(z, 4)) continue;
    const n = r() < 0.45 ? 2 : 1;
    for (let k = 0; k < n; k++) {
      statics.push(person({ pose: 'stand', x: PROM_X1 - 0.5 + (r() - 0.5) * 0.3, y: CURB, z: z + k * 0.75, rot: -Math.PI / 2 + (r() - 0.5) * 0.7, s: 0.95 + r() * 0.1 }));
    }
  }
  for (let z = Z1 - 10; z > Z0; z -= 18 + r() * 30) {
    if (crossAt(z, 4)) continue;
    const x = WALK_X0 + 4.3 + r() * 0.5;
    // (two facing each other)
    statics.push(person({ pose: 'stand', x, y: CURB, z, rot: -Math.PI / 2 + (r() - 0.5) * 0.4, s: 0.95 + r() * 0.1 }));
    statics.push(person({ pose: 'stand', x: x + 0.85, y: CURB, z: z + (r() - 0.5) * 0.3, rot: Math.PI / 2 + (r() - 0.5) * 0.4, s: 0.95 + r() * 0.1 }));
  }
  for (const p of statics) if (p.pose === 'stand') colliders.push({ x: p.x, z: p.z, r: 0.3 });
  // ---- the beach (world/layout.js beachSpots): back in the loungers under the umbrellas, a drink in hand; standing at the water's
  // edge looking out to sea, alone or a few together (none of them in anybody's way: the sand is past the railing)
  {
    const B = beachSpots();
    for (const l of B.loungers) {
      if (!l.taken || (Q.phone && r() < 0.5)) continue;
      // (sat back on the seat, just in front of the raised back: the seat 0.35 m over the sand, a chair's 0.51)
      const fx = Math.sin(l.rot), fz = Math.cos(l.rot);
      const x = l.x - fx * 0.05, z = l.z - fz * 0.05;
      statics.push(person({ pose: 'sit_b', x, y: beachHeight(x, z) - 0.165, z, rot: l.rot + Math.PI, s: 0.95 + r() * 0.08, beach: true }));
    }
    for (const w of B.waders) {
      if (Q.phone && r() < 0.4) continue;
      statics.push(person({ pose: 'stand', x: w.x, y: beachHeight(w.x, w.z) - 0.03, z: w.z, rot: w.rot, s: 0.94 + r() * 0.1, beach: true }));
    }
  }

  // ---- walking: along the hotels' sidewalk, between the terraces and the curb's palms, and along the promenade between its
  // two rows of palms; each its own pace, either way
  const walkers = [];
  // (a busy evening on the boulevard, as the reference's: more than one would pass every few seconds)
  const lanes = [[WALK_X0 + 3.5, WALK_X0 + 5.0, Q.phone ? 52 : 95], [STREET_X1 + 3.2, STREET_X1 + 5.6, Q.phone ? 46 : 86]];
  for (const [xa, xb, n] of lanes) {
    for (let i = 0; i < n; i++) {
      const dir = r() < 0.5 ? -1 : 1;
      const speed = 1.1 + r() * 0.5;
      const x = xa + r() * (xb - xa);
      walkers.push(person({ x, lane: x, ox: 0, z: Z0 + r() * (Z1 - Z0), dir, speed, ph: r(), s: 0.95 + r() * 0.1 }));
    }
  }

  // the table of colours: a row per person (linear)
  const W = COLS, H = people.length;
  const data = new Float32Array(W * H * 4);
  const c = new THREE.Color();
  people.forEach((row, y) => row.forEach((rgb, x) => {
    c.setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace);
    const o = (y * W + x) * 4;
    data[o] = c.r; data[o + 1] = c.g; data[o + 2] = c.b; data[o + 3] = 1;
  }));
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.FloatType);
  tex.magFilter = tex.minFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  mat.userData.own.uCrowd.value = tex;

  // the sitting and standing: a batch per kind and pose, holding those near the camera (given out again as it moves)
  const FAR = Q.phone ? 110 : 170;
  const groups = new Map();
  for (const p of statics) {
    const k = keyOf(p.kind, p.pose);
    if (!pose[k]) continue;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(p);
  }
  const batch = (P, n, shadow) => {
    const im = new THREE.InstancedMesh(P.geo, mat, n);
    im.frustumCulled = false;
    im.castShadow = shadow;
    im.receiveShadow = true;
    scene.add(im);
    return { im, m: P.m, n: 0 };
  };
  // (the instances' count given out, and an empty batch not drawn at all: no call for nobody, in the picture, its shadow or the
  // water)
  const fin = (S) => {
    S.im.count = S.n;
    S.im.visible = S.n > 0;
    S.im.instanceMatrix.needsUpdate = true;
    S.im.instanceColor.needsUpdate = true;
  };
  const batches = [];
  for (const [k, ps] of groups) {
    const hi = batch(pose[k], ps.length, true);
    // (far ones: the lighter people, their shadows too far to see)
    const lo = poseLo && poseLo[k] ? batch(poseLo[k], ps.length, false) : null;
    // (every instance set once: its colour must be there before the first picture, or the shader is built without it)
    for (const S of lo ? [hi, lo] : [hi]) ps.forEach((p, i) => setAt(S.im, i, p.x, p.y, p.z, p.rot, p.s, p.who, S.m));
    batches.push({ hi, lo, ps });
  }
  let lastX = 1e9, lastZ = 1e9;
  const gather = (cx, cz) => {
    for (const B of batches) {
      B.hi.n = 0;
      if (B.lo) B.lo.n = 0;
      for (const p of B.ps) {
        if (p.dyn) continue;
        const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
        if (d2 >= FAR * FAR) continue;
        const S = !B.lo || d2 < NEAR * NEAR ? B.hi : B.lo;
        setAt(S.im, S.n++, p.x, p.y, p.z, p.rot, p.s, p.who, S.m);
      }
      fin(B.hi);
      if (B.lo) fin(B.lo);
    }
  };

  // the walkers: a mesh per kind and step of the walk, its instances given out again every frame - and those of the sitting and
  // standing once something has woken them (they can all be up and about: each batch holds a kind's whole number); a mesh per
  // kind for those stopped to look
  const countOf = (kd) => walkers.filter((w) => w.kind === kd).length + statics.filter((p) => p.kind === kd).length;
  const steps = new Map(), stands = new Map();
  const blank = (S, n) => {
    for (const B of S.lo ? [S, S.lo] : [S]) {
      for (let i = 0; i < n; i++) setAt(B.im, i, 0, -100, 0, 0, 1, 0, B.m);
      B.im.count = 0;
      B.im.visible = false;
    }
  };
  for (const kd of kinds.length ? kinds : [null]) {
    const n = countOf(kd);
    if (!n) continue;
    const list = [];
    for (let k = 0; k < 10; k++) {
      const key = keyOf(kd, 'walk' + k);
      if (!pose[key]) continue;
      const S = batch(pose[key], n, true);
      S.lo = poseLo && poseLo[key] ? batch(poseLo[key], n, false) : null;
      blank(S, n);
      list.push(S);
    }
    if (list.length) steps.set(kd, list);
    const sk = keyOf(kd, 'stand');
    if (pose[sk]) {
      const S = batch(pose[sk], n, true);
      S.lo = poseLo && poseLo[sk] ? batch(poseLo[sk], n, false) : null;
      blank(S, n);
      stands.set(kd, S);
    }
  }
  const WFAR = Q.phone ? 100 : 150;
  const span = Z1 - Z0;

  // ---- what they do. Walking their way along the sidewalk or the promenade (out of the hero's way, round a thing drawn in their
  // path, or turning back if it is too wide); seeing something happen - a house rubbed out, a top cut off and coming down, a
  // thing rising out of the street or falling from the sky - each reacts by where they are: under it they run (the sitting
  // jump up first), near they stop and turn to look, some go closer to see, and after a while they go back to their way or to
  // their chair. A thing drawn that stays makes passers-by stop to look at it now and then.
  const r2 = Math.random;
  const RUN = 4.3;
  const agents = [...walkers];
  for (const w of walkers) Object.assign(w, { st: 'lane', rot: w.dir < 0 ? 0 : Math.PI, delay: 0, timer: 0, dyn: true });
  let staticsDirty = false;
  const wake = (p) => {
    if (p.dyn) return;
    p.dyn = true;
    p.home = { x: p.x, z: p.z, rot: p.rot, pose: p.pose };
    p.ph = r2();
    p.ox = 0;
    p.speed = 1.2 + r2() * 0.4;
    p.delay = 0;
    // (a standing one's place in the way is let go of)
    if (p.pose === 'stand') {
      const k = colliders.findIndex((c) => c.x === p.x && c.z === p.z && c.r === 0.3);
      if (k >= 0) colliders.splice(k, 1);
    }
    agents.push(p);
    staticsDirty = true;
  };
  const sleep = (p) => {
    p.dyn = false;
    p.x = p.home.x;
    p.z = p.home.z;
    p.rot = p.home.rot;
    p.pose = p.home.pose;
    if (p.pose === 'stand') colliders.push({ x: p.x, z: p.z, r: 0.3 });
    agents.splice(agents.indexOf(p), 1);
    staticsDirty = true;
  };
  const set = (p, st, o = {}) => {
    p.st = st;
    p.delay = o.delay || 0;
    p.timer = o.time || 0;
    if (o.ex !== undefined) { p.ex = o.ex; p.ez = o.ez; }
    if (o.tx !== undefined) { p.tx = o.tx; p.tz = o.tz; }
  };

  // the street's things in the way, by stretches of 4 m along it (the fixed ones gathered once in a while; the drawn ones and the
  // wrecks looked at as they are)
  let buckets = new Map(), bucketsT = 1e9;
  const BZ = 4;
  const rebucket = () => {
    buckets = new Map();
    for (const c of colliders) {
      if (c.drawn || c.wreck) continue;
      const k = Math.floor(c.z / BZ);
      if (!buckets.has(k)) buckets.set(k, []);
      buckets.get(k).push(c);
    }
  };
  let moving = [];
  const freeAt = (x, z) => {
    if (blocked(x, z)) return false;
    const k = Math.floor(z / BZ);
    for (let j = k - 1; j <= k + 1; j++) {
      const L = buckets.get(j);
      if (!L) continue;
      for (const c of L) {
        const dx = x - c.x, dz = z - c.z, rr = c.r + 0.25;
        if (dx * dx + dz * dz < rr * rr) return false;
      }
    }
    for (const c of moving) {
      const dx = x - c.x, dz = z - c.z, rr = c.r + 0.25;
      if (dx * dx + dz * dz < rr * rr) return false;
    }
    return true;
  };
  const turnTo = (p, rot, dt, k = 9) => {
    let d = rot - p.rot;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    p.rot += d * (1 - Math.exp(-dt * k));
  };
  // a step toward a point, round what is in the way: straight on, or turned a little, then more, either way
  const TRY = [0, 0.4, -0.4, 0.85, -0.85, 1.3, -1.3, 1.8, -1.8, 2.4, -2.4];
  const toward = (p, tx, tz, speed, dt) => {
    let dx = tx - p.x, dz = tz - p.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.15) return true;
    dx /= d;
    dz /= d;
    const L = Math.min(d, speed * dt);
    // (round the obstacle the same way as last time, so as not to dither)
    const sgn = p.side || 1;
    for (const a0 of TRY) {
      const a = a0 * sgn;
      const c = Math.cos(a), sn = Math.sin(a);
      const vx = dx * c - dz * sn, vz = dx * sn + dz * c;
      const nx = p.x + vx * L, nz = p.z + vz * L;
      if (!freeAt(nx, nz)) continue;
      if (a0 !== 0) p.side = Math.sign(a) || 1;
      p.x = nx;
      p.z = nz;
      turnTo(p, Math.atan2(-vx, -vz), dt);
      p.ph += (speed / 1.55) * dt;
      return d <= L + 0.02;
    }
    p.side = -sgn;
    p.stuck = (p.stuck || 0) + dt;
    return false;
  };

  // something happened: who sees it, and what each does
  const react = (e) => {
    // (a car coming: only those in its way, out of it - to the side, not back down the road; nobody stops to watch a car)
    const car = e.kind === 'car';
    const R = car ? e.r + 3.5 : e.r + 22 + (e.power || 1) * 6;
    const danger = e.kind === 'erase' ? 0 : e.kind === 'create' ? e.r + 1.5 : car ? e.r + 3.5 : e.r + 3;
    const near = (p) => {
      const dx = p.x + (p.ox || 0) - e.x, dz = p.z - e.z;
      return Math.hypot(dx, dz);
    };
    for (const p of [...agents, ...statics.filter((q) => !q.dyn && !q.beach)]) {
      const d = near(p);
      if (d > R) continue;
      if (!p.dyn) wake(p);
      if (p.st === 'lane') p.x += p.ox, p.ox = 0;
      // (sound and sight take a moment, and not everyone at once)
      const delay = d / 60 + r2() * 0.4;
      if (car && d < danger) {
        if (p.st === 'flee') continue;
        // (to the nearer sidewalk)
        const tx = p.x < 2.2 ? -4.2 - r2() * 1.5 : 8.6 + r2() * 1.5;
        set(p, 'flee', { delay: 0.05 + r2() * 0.15, time: 3, tx, tz: p.z + (r2() - 0.5) * 3, ex: e.x, ez: e.z });
      } else if (car) {
        continue;
      } else if (d < danger) {
        const ax = p.x - e.x, az = p.z - e.z, al = Math.hypot(ax, az) || 1;
        const far = danger + 6 + r2() * 8;
        set(p, 'flee', { delay: delay * 0.4, time: 6, tx: e.x + (ax / al) * far, tz: e.z + (az / al) * far, ex: e.x, ez: e.z });
      } else if (p.st === 'flee') {
        continue;
      } else if (e.kind !== 'erase' && r2() < 0.3) {
        // (closer, to see: a place at the edge of what happened, on its side)
        const ax = p.x - e.x, az = p.z - e.z, al = Math.hypot(ax, az) || 1;
        const g = e.r + 4 + r2() * 5;
        set(p, 'gather', { delay: delay + 0.6, tx: e.x + (ax / al) * g + (r2() - 0.5) * 3, tz: e.z + (az / al) * g + (r2() - 0.5) * 3, ex: e.x, ez: e.z });
      } else {
        set(p, 'watch', { delay, time: 3 + r2() * 6, ex: e.x, ez: e.z });
      }
    }
  };
  let lastEv = 0;
  out.agents = agents;
  out.statics = statics;
  out.events = null;
  out.sights = null;
  out.onRoad = [];
  // (the traffic's moving cars, from world/street.js: for those waiting at a crossing)
  out.cars = null;
  let sightT = 0;

  // ---- their own lives, besides: two who know each other stop to talk; on the promenade some stop at its wall to watch the sun
  // go down; at the zebra crossings some cross to the other side - to the curb, a look the way the cars come, over when the road
  // is clear; and those standing about turn to look at the hero as he comes by
  let clock = 0, heroT = 0;
  const zb = new Map();
  const ZEB = CROSS.flatMap((c) => [c.z - c.half - 1.9, c.z + c.half + 1.9]);
  // (a moving car coming to the crossing at z, or on it: not yet)
  const roadClear = (z) => {
    if (!out.cars) return true;
    for (const c of out.cars) {
      if (c.wreck || c.v < 0.5) continue;
      const ahead = (z - c.g.position.z) * c.lane.dir;
      if (ahead > -3.5 && ahead < 8 + c.v * 2.4) return false;
    }
    return true;
  };
  const startCross = (w, zz) => {
    const hotel = w.x < STREET_X0;
    const x0 = hotel ? STREET_X0 - 0.45 : STREET_X1 + 0.45, x1 = hotel ? STREET_X1 + 0.6 : STREET_X0 - 0.6;
    let z = null;
    for (const o of [0, 0.6, -0.6, 1.1, -1.1]) if (freeAt(x0, zz + o) && freeAt(x1, zz + o)) { z = zz + o; break; }
    if (z === null) return false;
    w.x += w.ox;
    w.ox = 0;
    w.cross = { x0, x1, z, ph: 0, wait: 0, clear: 0, t: 0, lane: hotel ? STREET_X1 + 3.2 + r2() * 2.4 : WALK_X0 + 3.5 + r2() * 1.5,
      // (looking the way the near lane's cars come from, and a little across)
      look: hotel ? Math.atan2(-0.6, 0.8) : Math.atan2(0.6, -0.8) };
    set(w, 'cross');
    return true;
  };

  out.update = (dt, t, cam, player) => {
    if (!cam) return;
    const cx = cam.position.x, cz = cam.position.z;
    // (what has happened since the last frame)
    if (out.events && out.events.length) {
      for (const e of out.events) {
        if (e.t > lastEv) {
          react(e);
        }
      }
      lastEv = out.events[out.events.length - 1].t;
    }
    bucketsT += dt;
    if (bucketsT > 2) {
      rebucket();
      bucketsT = 0;
    }
    moving = colliders.filter((c) => c.drawn || c.wreck);
    const dtq = Math.min(dt, 0.1);
    clock += dtq;
    // (who is where along the street, by 3 m)
    for (const L of zb.values()) L.length = 0;
    for (const a of agents) {
      const k = Math.floor(a.z / 3);
      let L = zb.get(k);
      if (!L) zb.set(k, (L = []));
      L.push(a);
    }
    for (const w of agents) {
      if (w.st !== 'lane' || w.home || w.delay > 0) continue;
      const nz = w.z + w.dir * w.speed * dtq;
      // a zebra crossing reached: some go over
      let crossed = false;
      for (const zz of ZEB) {
        if ((zz - w.z) * w.dir > 0 && (zz - nz) * w.dir <= 0) {
          if (clock > (w.crossT || 0) && r2() < 0.4) crossed = startCross(w, zz);
          w.crossT = Math.max(w.crossT || 0, clock + 4);
          break;
        }
      }
      if (crossed) continue;
      // on the promenade: now and then, to its wall to look at the sea
      if (w.x > STREET_X1 && clock > (w.gazeT || 0) && r2() < dtq * 0.006) {
        const tx = PROM_X1 - 0.75 - r2() * 0.3, tz = w.z + w.dir * (1.5 + r2() * 2);
        if (freeAt(tx, tz)) {
          w.x += w.ox;
          w.ox = 0;
          w.there = false;
          set(w, 'gaze', { time: 8 + r2() * 14, tx, tz });
          continue;
        }
        w.gazeT = clock + 5;
      }
      // two meeting, coming the other way: once in a while they know each other
      const L = zb.get(Math.floor(w.z / 3));
      for (const o of L) {
        if (o === w || o.st !== 'lane' || o.home || o.dir === w.dir || o.delay > 0) continue;
        const az = (o.z - w.z) * w.dir;
        if (az <= 0 || az > 1.3) continue;
        if (Math.abs(o.x + o.ox - w.x - w.ox) > 1.4 || w.lastMet === o) continue;
        w.lastMet = o;
        o.lastMet = w;
        if (clock > (w.chatT || 0) && clock > (o.chatT || 0) && r2() < 0.14) {
          const T = 5 + r2() * 9;
          for (const [a, b] of [[w, o], [o, w]]) {
            a.x += a.ox;
            a.ox = 0;
            set(a, 'chat', { time: T + r2() * 0.6, ex: b.x, ez: b.z });
            a.mate = b;
          }
        }
        break;
      }
    }
    // those standing about (at the bars, on the promenade) look up at the hero coming by
    heroT += dtq;
    if (player && heroT > 0.3) {
      heroT = 0;
      for (const p of statics) {
        if (p.dyn || p.pose !== 'stand' || clock < (p.lookT || 0)) continue;
        const d2 = (p.x - player.pos.x) ** 2 + (p.z - player.pos.z) ** 2;
        if (d2 > 3.4 * 3.4) continue;
        p.lookT = clock + 14 + r2() * 16;
        wake(p);
        set(p, 'watch', { delay: 0.15 + r2() * 0.4, time: 1.8 + r2() * 2.4, ex: player.pos.x, ez: player.pos.z });
        p.hero = true;
      }
    }
    if (staticsDirty || (cx - lastX) ** 2 + (cz - lastZ) ** 2 > 16) {
      gather(cx, cz);
      lastX = cx;
      lastZ = cz;
      staticsDirty = false;
    }
    if (!steps.size) return;
    for (const list of steps.values()) {
      for (const S of list) {
        S.n = 0;
        if (S.lo) S.lo.n = 0;
      }
    }
    for (const S of stands.values()) {
      S.n = 0;
      if (S.lo) S.lo.n = 0;
    }
    const px = player ? player.pos.x : 1e9, pz = player ? player.pos.z : 1e9;
    const dtc = Math.min(dt, 0.1);
    // (now and then, a passer-by near a thing drawn stops to look at it)
    sightT += dtc;
    const lookNow = sightT > 0.5;
    if (lookNow) sightT = 0;
    out.onRoad.length = 0;
    for (let i = agents.length - 1; i >= 0; i--) {
      const w = agents[i];
      let standing = false;
      if (w.delay > 0) {
        w.delay -= dtc;
        if (w.st !== 'lane' && w.home) standing = true;
      }
      if (w.delay > 0 && w.st === 'lane') {
        // (still walking its way until it has seen)
      }
      const busy = w.delay > 0;
      if (w.st === 'lane' || (busy && !w.home)) {
        if (!w.home) {
          // walking its way: along z, round the hero and what is drawn in the way
          let want = 0;
          const dz = (pz - w.z) * w.dir, dx = px - (w.x + w.ox);
          if (dz > -0.5 && dz < 3.5 && Math.abs(dx) < 1.0) want = dx > 0 ? -1.1 : 1.1;
          // (and the others on the sidewalk: those coming the other way passed on the right, those slower overtaken, those
          // stood still gone round)
          {
            const kz = Math.floor(w.z / 3);
            for (let j = kz - 1; j <= kz + 1; j++) {
              const L = zb.get(j);
              if (!L) continue;
              for (const o of L) {
                if (o === w) continue;
                const az = (o.z - w.z) * w.dir;
                if (az <= 0 || az > 2.8) continue;
                const ax = o.x + (o.st === 'lane' ? o.ox : 0) - (w.x + w.ox);
                if (Math.abs(ax) > 0.75) continue;
                let side;
                if (o.st === 'lane' && o.dir !== w.dir) side = w.dir < 0 ? 0.55 : -0.55;
                else if (o.st === 'lane' && o.speed >= w.speed) continue;
                else side = ax > 0 ? -0.65 : 0.65;
                if (Math.abs(side) > Math.abs(want)) want = side;
              }
            }
          }
          let wall = false;
          for (const c of moving) {
            const az = (c.z - w.z) * w.dir;
            if (az < -0.5 || az > 4 + c.r) continue;
            const ax = c.x - (w.x + w.ox);
            if (Math.abs(ax) > c.r + 0.7) continue;
            const side = ax > 0 ? -(c.r + 0.7 - ax) : c.r + 0.7 + ax;
            if (Math.abs(side) > 2.6) wall = true;
            else if (Math.abs(side) > Math.abs(want)) want = side;
          }
          if (wall && !busy) {
            // (too wide to go round: back the way it came)
            w.dir = -w.dir;
            w.rot = w.dir < 0 ? 0 : Math.PI;
          }
          const nz = w.z + w.dir * w.speed * dtc;
          if (!blocked(w.x + w.ox, nz) || !blocked(w.x + w.ox, w.z)) w.z = nz;
          if (w.z < Z0) w.z += span;
          else if (w.z > Z1) w.z -= span;
          w.ph += (w.speed / 1.55) * dtc;
          w.ox += (want - w.ox) * Math.min(1, dtc * 2.5);
          turnTo(w, w.dir < 0 ? 0 : Math.PI, dtc, 6);
          if (lookNow && out.sights && !busy && r2() < 0.08) {
            for (const S of out.sights) {
              if (S.phase !== 'stand' || !S.mesh) continue;
              const mid = S.wall ? S.wall[Math.floor(S.wall.length / 2)] : null;
              const sx = mid ? mid.x : S.M.elements[12], sz = mid ? mid.z : S.M.elements[14];
              const d2 = (sx - w.x) ** 2 + (sz - w.z) ** 2;
              if (d2 < 22 * 22 && d2 > 9) {
                w.x += w.ox;
                w.ox = 0;
                set(w, 'watch', { time: 2.5 + r2() * 4, ex: sx, ez: sz });
                break;
              }
            }
          }
        } else {
          standing = true;
        }
      } else if (!busy) {
        if (w.st === 'flee') {
          w.timer -= dtc;
          const there = toward(w, w.tx, w.tz, RUN * (0.85 + (w.who % 7) * 0.04), dtc);
          if (there || w.timer <= 0 || (w.stuck || 0) > 1.2) {
            w.stuck = 0;
            // (out of the way: turn round, and look back at it)
            set(w, 'watch', { time: 3 + r2() * 5, ex: w.ex, ez: w.ez });
          }
        } else if (w.st === 'gather') {
          const there = toward(w, w.tx, w.tz, 1.5, dtc);
          if (there || (w.stuck || 0) > 2) {
            w.stuck = 0;
            set(w, 'watch', { time: 5 + r2() * 8, ex: w.ex, ez: w.ez });
          }
        } else if (w.st === 'watch') {
          standing = true;
          w.timer -= dtc;
          if (w.hero && player) {
            w.ex = px;
            w.ez = pz;
          }
          turnTo(w, Math.atan2(-(w.ex - w.x), -(w.ez - w.z)), dtc, 5);
          if (w.timer <= 0) {
            w.hero = false;
            set(w, 'return');
          }
        } else if (w.st === 'chat') {
          standing = true;
          w.timer -= dtc;
          const m = w.mate;
          if (m && m.st === 'chat') {
            w.ex = m.x;
            w.ez = m.z;
          }
          turnTo(w, Math.atan2(-(w.ex - w.x), -(w.ez - w.z)), dtc, 4);
          // (done talking - or the other called away by something: then this one too)
          if (w.timer <= 0 || !m || m.st !== 'chat') {
            w.chatT = clock + 40 + r2() * 50;
            w.mate = null;
            set(w, 'return');
          }
        } else if (w.st === 'gaze') {
          if (!w.there) {
            if (toward(w, w.tx, w.tz, 1.1, dtc)) w.there = true;
            else if ((w.stuck || 0) > 2.5 || (w.timer -= dtc * 0.25) < 0) {
              w.stuck = 0;
              w.gazeT = clock + 30;
              set(w, 'return');
            }
          } else {
            standing = true;
            w.timer -= dtc;
            // (to the sea, and the sun going down over it)
            turnTo(w, -Math.PI / 2, dtc, 3);
            if (w.timer <= 0) {
              w.gazeT = clock + 60 + r2() * 60;
              set(w, 'return');
            }
          }
        } else if (w.st === 'cross') {
          const C = w.cross;
          C.t += dtc;
          if (C.ph === 0) {
            // to the curb at the crossing
            if (toward(w, C.x0, C.z, 1.3, dtc)) C.ph = 1;
            else if ((w.stuck || 0) > 3 || C.t > 12) {
              w.stuck = 0;
              w.cross = null;
              w.crossT = clock + 60;
              set(w, 'return');
            }
          } else if (C.ph === 1) {
            // at the curb: a look the way the cars come, and over when it is clear a moment (or the cars have all stopped)
            standing = true;
            C.wait += dtc;
            C.clear = roadClear(C.z) ? C.clear + dtc : 0;
            turnTo(w, C.look, dtc, 4);
            if (C.clear > 0.7 || C.wait > 15) {
              C.ph = 2;
              C.t = 0;
            }
          } else {
            const there = toward(w, C.x1, C.z, 1.45, dtc);
            if (there || (w.stuck || 0) > 4 || C.t > 14) {
              // (over: its way now along the other side, either way)
              w.stuck = 0;
              w.lane = C.lane;
              w.dir = r2() < 0.5 ? -1 : 1;
              w.crossT = clock + 90 + r2() * 60;
              w.cross = null;
              set(w, 'return');
            }
          }
        } else if (w.st === 'return') {
          if (w.home) {
            // (back to the chair, or the place it stood - and turned again the way it was)
            const there = toward(w, w.home.x, w.home.z, 1.3, dtc);
            if (there) {
              standing = true;
              turnTo(w, w.home.rot, dtc, 6);
            }
            const dr = Math.abs(Math.atan2(Math.sin(w.home.rot - w.rot), Math.cos(w.home.rot - w.rot)));
            if ((there && (dr < 0.08 || w.home.pose !== 'stand')) || (w.stuck || 0) > 6) {
              w.stuck = 0;
              sleep(w);
              continue;
            }
          } else {
            // (back to its way: the lane's middle, the same way as before)
            const lx = w.lane;
            const there = toward(w, lx, w.z + w.dir * 1.5, 1.3, dtc);
            if (there || Math.abs(w.x - lx) < 0.3 || (w.stuck || 0) > 4) {
              w.stuck = 0;
              w.ox = 0;
              set(w, 'lane');
            }
          }
        }
      } else {
        standing = true;
      }
      // (in the road: the cars see it)
      if (w.x > -3.2 && w.x < 7.7) out.onRoad.push(w);
      const ddx = w.x - cx, ddz = w.z - cz;
      if (ddx * ddx + ddz * ddz > WFAR * WFAR) continue;
      let S;
      if (standing) {
        S = stands.get(w.kind);
        if (!S) continue;
      } else {
        const list = steps.get(w.kind);
        if (!list) continue;
        S = list[Math.floor((w.ph % 1) * list.length) % list.length];
      }
      if (S.lo && ddx * ddx + ddz * ddz > NEAR * NEAR) S = S.lo;
      setAt(S.im, S.n++, w.x + (w.st === 'lane' ? w.ox : 0), groundY(w.x, w.z), w.z, w.rot, w.s, w.who, S.m);
    }
    for (const list of steps.values()) {
      for (const S of list) {
        fin(S);
        if (S.lo) fin(S.lo);
      }
    }
    for (const S of stands.values()) {
      fin(S);
      if (S.lo) fin(S.lo);
    }
  };
  return out;
}
