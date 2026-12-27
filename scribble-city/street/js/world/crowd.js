// The boulevard's people (models/crowd.glb, from tools/street/bl_crowd.py): diners at the cafes' tables, people walking the
// hotels' sidewalk and the promenade, a few standing at the promenade's edge looking out to sea. One body in a few poses; each
// person dressed differently: every vertex keeps the hero's paint slot, and a small table of colours, a row per person,
// dresses it (the person's row in the instance colour's red).
import * as THREE from 'three';
import { paint } from '../render/mats.js';
import { CURB, PROM_X1, STREET_X1, WALK_X0, Z0, Z1, crossAt } from './layout.js';

// a slot of the hero's (bl_hero.py) -> [the column of the person's colours it takes, what that colour is multiplied by]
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

export function buildCrowd(scene, gltf, seats, colliders, Q) {
  const out = { update() {} };
  if (!gltf) return out;
  // the poses: each one's mesh, and the transform gltfpack put on it (its positions are packed in integers)
  const pose = {};
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    let n = o;
    while (n && !/^(sit_|stand|walk)/.test(n.name || '')) n = n.parent;
    if (!n) return;
    prepare(o.geometry);
    pose[n.name] = { geo: o.geometry, m: o.matrixWorld.clone() };
  });
  if (!pose.stand) return out;

  const r = rng(4417);
  const people = [];
  const dress = () => {
    const skin = SKIN[Math.floor(r() * SKIN.length)];
    const hair = HAIR[Math.floor(r() * HAIR.length)];
    const top = TOPS[Math.floor(r() * TOPS.length)];
    // (most in a shirt or a T-shirt alone; some in a jacket over it)
    const shirt = r() < 0.6 ? top : SHIRTS[Math.floor(r() * SHIRTS.length)];
    const bot = BOTTOMS[Math.floor(r() * BOTTOMS.length)];
    const shoe = SHOES[Math.floor(r() * SHOES.length)];
    const beard = r() < 0.28;
    const thin = beard ? skin.map((c, i) => c * 0.55 + hair[i] * 0.45) : skin;
    people.push([skin, hair, top, shirt, bot, shoe, ONE, beard ? hair : skin, thin]);
    return people.length - 1;
  };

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
    statics.push({ pose: r() < 0.62 ? 'sit_a' : 'sit_b', x: c.x, y: CURB + (c.cushion ? 0.04 : 0), z: c.z, rot: c.rot + Math.PI, s: 0.93 + r() * 0.1, who: dress() });
  }
  // ---- standing: at the promenade's railing looking out over the beach to the sea, alone or two together; by the cafes, talking
  for (let z = Z1 - 4; z > Z0; z -= 7 + r() * 16) {
    if (crossAt(z, 4)) continue;
    const n = r() < 0.45 ? 2 : 1;
    for (let k = 0; k < n; k++) {
      statics.push({ pose: 'stand', x: PROM_X1 - 0.5 + (r() - 0.5) * 0.3, y: CURB, z: z + k * 0.75, rot: -Math.PI / 2 + (r() - 0.5) * 0.7, s: 0.92 + r() * 0.1, who: dress() });
    }
  }
  for (let z = Z1 - 10; z > Z0; z -= 18 + r() * 30) {
    if (crossAt(z, 4)) continue;
    const x = WALK_X0 + 4.3 + r() * 0.5;
    // (two facing each other)
    statics.push({ pose: 'stand', x, y: CURB, z, rot: -Math.PI / 2 + (r() - 0.5) * 0.4, s: 0.93 + r() * 0.1, who: dress() });
    statics.push({ pose: 'stand', x: x + 0.85, y: CURB, z: z + (r() - 0.5) * 0.3, rot: Math.PI / 2 + (r() - 0.5) * 0.4, s: 0.93 + r() * 0.1, who: dress() });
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
      walkers.push({ x: xa + r() * (xb - xa), ox: 0, z: Z0 + r() * (Z1 - Z0), dir, speed, ph: r(), s: 0.92 + r() * 0.11, who: dress() });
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

  // the sitting and standing, in pieces along the street: each piece hidden when far, its shadow only near
  const CH = 60, FAR = Q.phone ? 110 : 170, SH = 60;
  const near = [];
  const by = new Map();
  for (const p of statics) {
    const k = p.pose + ':' + Math.floor(p.z / CH);
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(p);
  }
  for (const [k, ps] of by) {
    const P = pose[k.split(':')[0]];
    if (!P) continue;
    const im = new THREE.InstancedMesh(P.geo, mat, ps.length);
    let cz = 0;
    ps.forEach((p, i) => {
      setAt(im, i, p.x, p.y, p.z, p.rot, p.s, p.who, P.m);
      cz += p.z;
    });
    cz /= ps.length;
    im.instanceMatrix.needsUpdate = true;
    im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere();
    im.castShadow = true;
    im.receiveShadow = true;
    scene.add(im);
    near.push({ mesh: im, z: cz });
  }

  // the walkers: a mesh per step of the walk, its instances given out again every frame
  const steps = [];
  for (let k = 0; k < 10; k++) {
    const P = pose['walk' + k];
    if (!P) continue;
    const im = new THREE.InstancedMesh(P.geo, mat, walkers.length);
    for (let i = 0; i < walkers.length; i++) setAt(im, i, 0, -100, 0, 0, 1, 0, P.m);
    im.count = 0;
    im.frustumCulled = false;
    im.castShadow = true;
    im.receiveShadow = true;
    scene.add(im);
    steps.push({ im, m: P.m });
  }
  const WFAR = Q.phone ? 100 : 150;
  const span = Z1 - Z0;

  out.update = (dt, t, cam, player) => {
    if (!cam) return;
    const cx = cam.position.x, cz = cam.position.z;
    for (const n of near) {
      const d = Math.abs(n.z - cz);
      n.mesh.visible = d < FAR + CH * 0.6;
      n.mesh.castShadow = d < SH + CH * 0.6;
    }
    if (!steps.length) return;
    const counts = new Array(steps.length).fill(0);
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
      const k = Math.floor((w.ph % 1) * steps.length) % steps.length;
      const S = steps[k];
      setAt(S.im, counts[k]++, w.x + w.ox, CURB, w.z, w.dir < 0 ? 0 : Math.PI, w.s, w.who, S.m);
    }
    steps.forEach((S, k) => {
      S.im.count = counts[k];
      S.im.instanceMatrix.needsUpdate = true;
      S.im.instanceColor.needsUpdate = true;
    });
  };
  return out;
}
