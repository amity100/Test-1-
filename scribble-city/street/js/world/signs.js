// The street's painted things (the pictures from tools/street/paint_signs.py): murals on the blank walls the tall buildings show
// over their lower neighbours, billboards on the beach, the green sign across the road, the cafes' chalkboards on the sidewalk.
import * as THREE from 'three';
import { paint } from '../render/mats.js';
import { neonMat } from './kit.js';
import { MIRROR_LAYER } from '../render/mirror.js';
import { CURB, STREET_X0, STREET_X1, WALK_X0, beachHeight } from './layout.js';

const C = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);

function prep(t, aniso = 8) {
  if (!t) return null;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}

export function buildSigns(scene, tex, lots, colliders, Q) {
  const group = new THREE.Group();
  group.name = 'signs';
  scene.add(group);
  // (the murals by the house they are painted on: rubbed out with it, or carried off with its top when it is cut - world/edit.js)
  const out = { update() {}, murals: [] };
  const own = (m, lot) => {
    m.matrixAutoUpdate = false;
    m.updateMatrix();
    out.murals.push({ mesh: m, lot, c: m.position.clone(), top: m.position.y + m.geometry.parameters.height / 2 });
  };
  const mural = [prep(tex.muralEye), prep(tex.muralSun), prep(tex.muralLetters)].filter(Boolean);
  const steel = paint({ color: C(0.2, 0.21, 0.24), rough: 0.45, metal: 0.6, env: 0.8, brush: false, key: 'sg-steel' });

  // ---- murals: where a hotel stands taller than the one beside it, on the blank part of its side wall above the other's roof
  // (its two windows near the front kept clear)
  const D = 14;
  const muralMat = (t) => paint({ map: t, rough: 0.82, emissive: C(1, 1, 1), emissiveK: 0.3, emissiveMap: t, key: 'sg-mural' });
  // ---- a picture painted on a house's front, as in the owner's picture over the cafes (the eye): its floors there left blank
  // for it (tools/street/bl_town.py, the lot's mural)
  let mi = 0;
  for (const A of lots) {
    if (!A.mural || !mural.length) continue;
    const li = lots.indexOf(A);
    const t = mural[mi++ % mural.length];
    const { za, zb, y0, y1 } = A.mural;
    const s = Math.min((zb - za) / t.image.width, (y1 - y0) / t.image.height);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(t.image.width * s, t.image.height * s), muralMat(t));
    m.position.set(WALK_X0 + 0.03, CURB + (y0 + y1) / 2, (za + zb) / 2);
    m.rotation.y = Math.PI / 2;
    m.receiveShadow = true;
    m.layers.enable(MIRROR_LAYER);
    group.add(m);
    own(m, li);
  }
  const sorted = lots.slice().sort((a, b) => b.z1 - a.z1);
  for (let i = 0; i + 1 < sorted.length && mural.length; i++) {
    const A = sorted[i], B = sorted[i + 1];
    if (Math.abs(A.z0 - B.z1) > 0.5) continue;
    let face = 0, low = 0, high = 0, z = A.z0;
    const hA = A.Hwall || A.H, hB = B.Hwall || B.H;
    if (hA > hB + 5) { face = -1; low = B.H; high = hA; }
    else if (hB > hA + 5) { face = 1; low = A.H; high = hB; }
    else continue;
    const t = mural[mi++ % mural.length];
    const aw = t.image.width, ah = t.image.height;
    const x0 = WALK_X0 - D + 0.8, x1 = WALK_X0 - 0.9;
    const y0 = CURB + low + 0.9, y1 = CURB + high - 1.3;
    const s = Math.min((x1 - x0) / aw, (y1 - y0) / ah);
    const w = aw * s, h = ah * s;
    if (h < 3) continue;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), muralMat(t));
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, z + face * 0.07);
    if (face < 0) m.rotation.y = Math.PI;
    m.receiveShadow = true;
    m.layers.enable(MIRROR_LAYER);
    group.add(m);
    // (on the taller one's side wall)
    own(m, lots.indexOf(face < 0 ? A : B));
  }

  // ---- billboards on the beach, turned toward the street: on two legs, a walkway under, three lamps over
  const bbTex = prep(tex.billboard);
  if (bbTex) {
    // (lit by its own lamps: the picture glows)
    const bbMat = paint({ map: bbTex, rough: 0.6, emissive: C(1, 0.96, 0.9), emissiveK: 0.9, emissiveMap: bbTex, brush: false, key: 'sg-bb' });
    const lampMat = paint({ color: C(1, 0.9, 0.7), emissive: C(1.0, 0.85, 0.6), emissiveK: 4.0, brush: false, key: 'sg-lamp' });
    const W = 13, H = 6.5, BOT = 8.5;
    const legG = new THREE.CylinderGeometry(0.28, 0.34, BOT + 0.5, 10);
    const frameG = new THREE.BoxGeometry(W + 0.5, H + 0.5, 0.35);
    const walkG = new THREE.BoxGeometry(W, 0.12, 1.1);
    const armG = new THREE.BoxGeometry(0.08, 0.08, 1.3);
    const headG = new THREE.BoxGeometry(0.6, 0.18, 0.3);
    for (const [x, z, yaw] of [[23, -78, -0.42], [25, -318, -0.4], [24, -226, Math.PI + 0.42]]) {
      const g = new THREE.Group();
      g.position.set(x, beachHeight(x, z), z);
      g.rotation.y = yaw;
      for (const lx of [-W * 0.3, W * 0.3]) {
        const leg = new THREE.Mesh(legG, steel);
        leg.position.set(lx, (BOT + 0.5) / 2, -0.3);
        leg.castShadow = true;
        g.add(leg);
      }
      const frame = new THREE.Mesh(frameG, steel);
      frame.position.set(0, BOT + H / 2, -0.25);
      frame.castShadow = true;
      g.add(frame);
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(W, H), bbMat);
      panel.position.set(0, BOT + H / 2, -0.06);
      g.add(panel);
      const walk = new THREE.Mesh(walkG, steel);
      walk.position.set(0, BOT - 0.35, 0.35);
      g.add(walk);
      for (const ax of [-W * 0.33, 0, W * 0.33]) {
        const arm = new THREE.Mesh(armG, steel);
        arm.position.set(ax, BOT + H + 0.45, 0.45);
        g.add(arm);
        const head = new THREE.Mesh(headG, lampMat);
        head.position.set(ax, BOT + H + 0.4, 1.05);
        g.add(head);
      }
      g.traverse((o) => o.layers.enable(MIRROR_LAYER));
      group.add(g);
      colliders.push({ x: x + Math.cos(yaw) * W * 0.3, z: z - Math.sin(yaw) * W * 0.3, r: 0.4 }, { x: x - Math.cos(yaw) * W * 0.3, z: z + Math.sin(yaw) * W * 0.3, r: 0.4 });
    }
  }

  // ---- the green sign across the road: two legs on the curbs, a truss, a panel over each way
  const gTex = prep(tex.gantry);
  if (gTex) {
    const signMat = paint({ map: gTex, rough: 0.5, emissive: C(1, 1, 1), emissiveK: 0.4, emissiveMap: gTex, brush: false, key: 'sg-green' });
    const backMat = paint({ color: C(0.34, 0.36, 0.36), rough: 0.6, metal: 0.4, brush: false, key: 'sg-back' });
    const z = -158;
    const g = new THREE.Group();
    const leg = new THREE.CylinderGeometry(0.24, 0.3, 7.6, 10);
    for (const x of [STREET_X0 - 0.6, STREET_X1 + 0.6]) {
      const m = new THREE.Mesh(leg, steel);
      m.position.set(x, CURB + 3.8, z);
      m.castShadow = true;
      g.add(m);
      colliders.push({ x, z, r: 0.4 });
    }
    const span = STREET_X1 - STREET_X0 + 1.2;
    for (const y of [7.0, 7.9]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(span, 0.16, 0.16), steel);
      b.position.set((STREET_X0 + STREET_X1) / 2, CURB + y, z);
      b.castShadow = true;
      g.add(b);
    }
    // (the truss's diagonals)
    for (let x = STREET_X0 - 0.4; x < STREET_X1 + 0.4; x += 1.2) {
      const d = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.08, 0.08), steel);
      d.position.set(x + 0.6, CURB + 7.45, z);
      d.rotation.z = ((Math.round(x / 1.2) % 2) ? 1 : -1) * 0.64;
      g.add(d);
    }
    const PW = 6.6, PH = PW * 384 / 1024;
    const cx = (STREET_X0 + STREET_X1) / 2;
    for (const [x, face] of [[cx, 1], [cx, -1]]) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(PW, PH), signMat);
      p.position.set(x, CURB + 7.45, z + face * 0.2);
      if (face < 0) p.rotation.y = Math.PI;
      g.add(p);
      const back = new THREE.Mesh(new THREE.BoxGeometry(PW, PH, 0.12), backMat);
      back.position.set(x, CURB + 7.45, z + face * 0.12);
      back.castShadow = true;
      g.add(back);
    }
    g.traverse((o) => o.layers.enable(MIRROR_LAYER));
    group.add(g);
  }

  // ---- neon over the cafes, as the reference has its pink crown over the terrace: a crown over one, a heart over the next - each a
  // glass tube bent to the shape, glowing, on the front over the awning (and in the wet street's reflection)
  {
    const shapes = {
      crown: [[-0.9, 0], [0.9, 0], [1.05, 0.95], [0.5, 0.45], [0, 1.15], [-0.5, 0.45], [-1.05, 0.95], [-0.9, 0]],
      heart: Array.from({ length: 33 }, (_, k) => {
        const t = (k / 32) * Math.PI * 2;
        return [0.06 * 16 * Math.pow(Math.sin(t), 3), 0.06 * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) + 0.6];
      }),
    };
    const COLS = { crown: [1.0, 0.22, 0.62], heart: [1.0, 0.3, 0.42] };
    const nm = neonMat(3.4);
    let n = 0;
    lots.forEach((lot, li) => {
      if (!lot.cafe) return;
      for (const sh of lot.shops || []) {
        if (sh.lobby) continue;
        const kind = n++ % 2 ? 'heart' : 'crown';
        const zc = (sh.za + sh.zb) / 2 + (n % 3 - 1) * 2.5;
        // (out from the front, as a blade sign is: seen face on from down the street)
        const S = 1.2;
        const pts = shapes[kind].map(([u, v]) => new THREE.Vector3(WALK_X0 + 0.45 + (u + 1.05) * S * 0.62, CURB + 4.7 + v * S, zc));
        const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', kind === 'crown' ? 0.05 : 0.5);
        const g = new THREE.TubeGeometry(curve, kind === 'crown' ? 64 : 80, 0.045, 6, false);
        const c = COLS[kind];
        const cc = new Float32Array(g.attributes.position.count * 3);
        for (let k = 0; k < cc.length; k += 3) { cc[k] = c[0]; cc[k + 1] = c[1]; cc[k + 2] = c[2]; }
        g.setAttribute('color', new THREE.BufferAttribute(cc, 3));
        const m = new THREE.Mesh(g, nm);
        m.layers.enable(MIRROR_LAYER);
        group.add(m);
        // (goes with its house: world/edit.js)
        m.matrixAutoUpdate = false;
        m.updateMatrix();
        g.computeBoundingBox();
        const ctr = new THREE.Vector3();
        g.boundingBox.getCenter(ctr);
        out.murals.push({ mesh: m, lot: li, c: ctr, top: g.boundingBox.max.y });
      }
    });
  }

  // ---- the cafes' chalkboards: an A-frame on the sidewalk at the end of each terrace, its face toward the people walking
  const cTex = prep(tex.chalk, 4);
  if (cTex) {
    const bMat = paint({ map: cTex, rough: 0.9, brush: false, key: 'sg-chalk' });
    const bG = new THREE.BoxGeometry(0.62, 0.95, 0.035);
    const list = [];
    lots.forEach((lot) => {
      if (!lot.cafe) return;
      for (const s of lot.shops || []) {
        if (s.lobby) continue;
        list.push({ x: WALK_X0 + 3.9, z: Math.max(s.za, s.zb) - 0.5 });
      }
    });
    // (and the reference's own, at the start: by the curb before the first terrace, turned to the street and the one arriving)
    list.push({ x: STREET_X0 - 0.85, z: -2.5, yaw: 0.55 });
    const n = list.length * 2;
    const im = new THREE.InstancedMesh(bG, bMat, n);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
    const qy = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    list.forEach((c, i) => {
      qy.setFromAxisAngle(up, c.yaw || 0);
      for (const side of [0, 1]) {
        // (the two boards leaning on each other, 0.36 m apart at the foot)
        e.set(side ? 0.2 : -0.2, side ? Math.PI : 0, 0);
        q.setFromEuler(e).premultiply(qy);
        p.set(0, 0, side ? -0.09 : 0.09).applyQuaternion(qy);
        p.x += c.x;
        p.y = CURB + 0.46;
        p.z += c.z;
        m4.compose(p, q, one);
        im.setMatrixAt(i * 2 + side, m4);
      }
      colliders.push({ x: c.x, z: c.z, r: 0.4 });
    });
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    im.castShadow = true;
    im.receiveShadow = true;
    group.add(im);
  }
  return out;
}
