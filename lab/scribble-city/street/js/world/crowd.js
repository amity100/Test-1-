// The boulevard's people (models/crowd.glb, from tools/street/bl_people.py; crowd_lo.glb on a phone): diners at the cafes'
// tables, people walking the hotels' sidewalk and the promenade, a few standing at the promenade's edge looking out to sea.
// Six kinds of people, each built whole in Blender - a man in a T-shirt and jeans, a man in a shirt and chinos, a man in an
// open jacket, a woman in a summer dress, a woman in a blouse and a skirt, a woman in a top and jeans - sitting two ways,
// standing, and in ten steps of a walk. Every vertex keeps a slot of a person's colours, and a small table of colours, a row
// per person, dresses each one differently (the person's row in the instance colour's red).
import * as THREE from 'three';
import { paint } from '../render/mats.js';
import { CURB, PROM_X1, STREET_X1, WALK_X0, Z0, Z1, crossAt } from './layout.js';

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
  outgoingLight += diffuseColor.rgb * vec3(1.0, 0.6, 0.34) * (0.25 + 0.55 * near) * max(dot(fN, normalize(vec3(-0.7, 0.4, 0.5))) * 0.7 + 0.3, 0.0);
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

  // ---- walking: along the hotels' sidewalk, between the terraces and the curb's palms, and along the promenade between its
  // two rows of palms; each its own pace, either way
  const walkers = [];
  const lanes = [[WALK_X0 + 3.5, WALK_X0 + 5.0, Q.phone ? 40 : 70], [STREET_X1 + 3.2, STREET_X1 + 5.6, Q.phone ? 36 : 64]];
  for (const [xa, xb, n] of lanes) {
    for (let i = 0; i < n; i++) {
      const dir = r() < 0.5 ? -1 : 1;
      const speed = 1.1 + r() * 0.5;
      walkers.push(person({ x: xa + r() * (xb - xa), ox: 0, z: Z0 + r() * (Z1 - Z0), dir, speed, ph: r(), s: 0.95 + r() * 0.1 }));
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
        const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
        if (d2 >= FAR * FAR) continue;
        const S = !B.lo || d2 < NEAR * NEAR ? B.hi : B.lo;
        setAt(S.im, S.n++, p.x, p.y, p.z, p.rot, p.s, p.who, S.m);
      }
      fin(B.hi);
      if (B.lo) fin(B.lo);
    }
  };

  // the walkers: a mesh per kind and step of the walk, its instances given out again every frame
  const steps = new Map();
  for (const kd of kinds.length ? kinds : [null]) {
    const n = walkers.filter((w) => w.kind === kd).length;
    if (!n) continue;
    const list = [];
    for (let k = 0; k < 10; k++) {
      const key = keyOf(kd, 'walk' + k);
      if (!pose[key]) continue;
      const S = batch(pose[key], n, true);
      S.lo = poseLo && poseLo[key] ? batch(poseLo[key], n, false) : null;
      for (const B of S.lo ? [S, S.lo] : [S]) {
        for (let i = 0; i < n; i++) setAt(B.im, i, 0, -100, 0, 0, 1, 0, B.m);
        B.im.count = 0;
      }
      list.push(S);
    }
    if (list.length) steps.set(kd, list);
  }
  const WFAR = Q.phone ? 100 : 150;
  const span = Z1 - Z0;

  out.update = (dt, t, cam, player) => {
    if (!cam) return;
    const cx = cam.position.x, cz = cam.position.z;
    if ((cx - lastX) ** 2 + (cz - lastZ) ** 2 > 16) {
      gather(cx, cz);
      lastX = cx;
      lastZ = cz;
    }
    if (!steps.size) return;
    for (const list of steps.values()) {
      for (const S of list) {
        S.n = 0;
        if (S.lo) S.lo.n = 0;
      }
    }
    const px = player ? player.pos.x : 1e9, pz = player ? player.pos.z : 1e9;
    const dtc = Math.min(dt, 0.1);
    for (const w of walkers) {
      w.z += w.dir * w.speed * dtc;
      if (w.z < Z0) w.z += span;
      else if (w.z > Z1) w.z -= span;
      w.ph += (w.speed / 1.55) * dtc;
      // (out of the hero's way: a step aside while he is close in front)
      const dz = (pz - w.z) * w.dir, dx = px - (w.x + w.ox);
      const want = dz > -0.5 && dz < 3.5 && Math.abs(dx) < 1.0 ? (dx > 0 ? -1.1 : 1.1) : 0;
      w.ox += (want - w.ox) * Math.min(1, dtc * 2.5);
      const ddx = w.x - cx, ddz = w.z - cz;
      if (ddx * ddx + ddz * ddz > WFAR * WFAR) continue;
      const list = steps.get(w.kind);
      if (!list) continue;
      let S = list[Math.floor((w.ph % 1) * list.length) % list.length];
      if (S.lo && ddx * ddx + ddz * ddz > NEAR * NEAR) S = S.lo;
      setAt(S.im, S.n++, w.x + w.ox, CURB, w.z, w.dir < 0 ? 0 : Math.PI, w.s, w.who, S.m);
    }
    for (const list of steps.values()) {
      for (const S of list) {
        fin(S);
        if (S.lo) fin(S.lo);
      }
    }
  };
  return out;
}
