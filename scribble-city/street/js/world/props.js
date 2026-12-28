// What stands on the boulevard (models/props.glb from tools/street/bl_props.py), set out along it: the art deco lamps at both
// curbs and their light near the player, the cafes' tables, chairs and umbrellas on the terraces in front of every cafe, planters
// and masses of bougainvillea on the hotels' walls, benches, bins and hydrants, the lifeguards' huts on the beach, the ferris
// wheel turning at the end of the boulevard, the blimp drifting over it.
import * as THREE from 'three';
import { paint, physical, U } from '../render/mats.js';
import { MIRROR_LAYER } from '../render/mirror.js';
import { LOOK } from '../render/look.js';
import { decode, neonMat } from './kit.js';
import { CURB, PROM_X1, STREET_X0, STREET_X1, WALK_X0, Z0, Z1, beachHeight, crossAt, PIER, beachSpots } from './layout.js';
import { mergeGeometries } from '../lib/utils/BufferGeometryUtils.js';

const C = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);
// the props' slots (tools/street/bl_props.py): iron, brass, marble, rattan, umbrella A and B, terracotta, stone, wood, glow,
// bin, hydrant, the hut's wall, roof and trim, the wheel's white, three cabin colours, the blimp's white and its band, soil,
// cushions, the wheel's two neons
const PROPS = [C(0.14, 0.17, 0.16), C(0.85, 0.66, 0.32), C(0.96, 0.94, 0.9), C(0.82, 0.62, 0.36), C(1.0, 1.0, 1.0),
  C(0.84, 0.8, 0.86), C(0.8, 0.45, 0.32), C(0.86, 0.8, 0.74), C(0.62, 0.42, 0.28), C(1.0, 0.86, 0.62), C(0.18, 0.42, 0.34),
  C(0.86, 0.16, 0.14), C(0.55, 0.86, 0.84), C(1.0, 0.55, 0.6), C(0.98, 0.96, 0.92), C(0.97, 0.96, 0.95), C(1.0, 0.5, 0.55),
  C(0.4, 0.8, 0.85), C(1.0, 0.85, 0.4), C(0.93, 0.93, 0.95), C(0.9, 0.25, 0.4), C(0.25, 0.17, 0.12), C(0.9, 0.35, 0.4),
  C(1.0, 0.25, 0.65), C(0.3, 0.9, 1.0)];
const PAL = Object.fromEntries(PROPS.map((c, i) => [i, c]));
// (the cafes' umbrellas, chairs' cushions: a few colour pairs, one to a cafe)
const UMB = [[C(0.42, 0.2, 0.56), C(0.5, 0.26, 0.64)], [C(0.66, 0.16, 0.44), C(0.74, 0.22, 0.5)], [C(0.12, 0.38, 0.44), C(0.16, 0.46, 0.52)],
  [C(0.34, 0.16, 0.5), C(0.86, 0.7, 0.5)], [C(0.6, 0.14, 0.36), C(0.86, 0.7, 0.5)]];

const LEAF_GLOW = /* glsl */ `
{
  vec3 Vd = normalize(vWPos - cameraPosition);
  float bk = pow(clamp(dot(Vd, uSunDir), 0.0, 1.0), 3.0);
  outgoingLight += diffuseColor.rgb * uSunCol * bk * 0.5;
  // (the bracts glow as the reference paints them - hot pink even in the shade; the leaves among them stay as they are)
  float pink = smoothstep(0.05, 0.3, diffuseColor.r - diffuseColor.g);
  // (in linear light the bracts' own picture runs from 0.02 to 0.25: the light ones lit up, the gaps between them dark -
  // flowers, not felt; and darker deep in the mass, where the baked shade says)
  float vl = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
  float lift = smoothstep(0.03, 0.2, vl);
#ifdef USE_AO_ATTR
  float occ = mix(0.35, 1.0, clamp(vAO, 0.0, 1.0));
#else
  float occ = 1.0;
#endif
  outgoingLight += diffuseColor.rgb * mix(vec3(0.12, 0.05, 0.11), vec3(1.2, 0.32, 0.95), pink) * (0.2 + 1.3 * lift * lift) * occ;
  outgoingLight *= mix(1.0, 0.75 + 0.45 * lift, pink);
  // (and as saturated as the reference's: the lamps' orange does not wash them out)
  float L = dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722));
  outgoingLight = mix(outgoingLight, max(mix(vec3(L), outgoingLight, 1.3), vec3(0.0)), pink);
}
`;

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function buildProps(scene, gltf, tex, lots, colliders, Q) {
  if (!gltf) return { update() {} };
  const bou = tex.bougain;
  bou.colorSpace = THREE.SRGBColorSpace;
  bou.flipY = false;
  bou.anisotropy = 4;
  bou.needsUpdate = true;
  const M = {
    paint: paint({ vcol: true, ao: true, rough: 0.8, key: 'pr-paint' }),
    gloss: paint({ vcol: true, ao: true, rough: 0.25, env: 1.0, brush: false, key: 'pr-gloss' }),
    metal: paint({ vcol: true, ao: true, rough: 0.38, metal: 0.55, env: 0.9, brush: false, key: 'pr-metal' }),
    fabric: paint({ vcol: true, ao: true, rough: 0.9, side: THREE.DoubleSide, key: 'pr-fabric' }),
    // (a touch toward magenta: in the low red sun the bracts would read as crimson)
    petal: paint({ vcol: false, ao: true, map: bou, color: new THREE.Color(1.0, 0.72, 1.3), alphaTest: 0.45, side: THREE.DoubleSide, rough: 0.75, finalCode: LEAF_GLOW, key: 'pr-petal' }),
    light: paint({ vcol: true, emissive: C(1.0, 0.8, 0.55), emissiveK: 1.0, rough: 0.2, brush: false, key: 'pr-light' }),
    glass: physical({ vcol: true, color: C(0.2, 0.18, 0.22), rough: 0.08, env: 1.0, emissive: new THREE.Color(0.35, 0.22, 0.14), key: 'pr-glass' }),
    neon: neonMat(1.15),
  };
  // the models, by name: each its geometry and material for every part of it
  const src = {};
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    // (a model of several materials is a group of meshes, one each)
    const owner = o.parent && o.parent !== gltf.scene ? o.parent.name : o.name;
    decode(o.geometry, () => PAL);
    (src[owner] = src[owner] || []).push({ geo: o.geometry, mat: (o.material && o.material.name) || 'paint' });
  });
  const groups = [];
  let dropStrings = () => {};
  const near = [];    // [{mesh, x, z, far}]: small things, not drawn past their distance
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(1, 1, 1), pos = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  // a model set out at many places, in stretches of the boulevard (a stretch out of sight is not drawn)
  function many(name, list, opts = {}) {
    const parts = src[name];
    if (!parts || !list.length) return [];
    const CH = opts.chunk || 100;
    const by = new Map();
    for (const p of list) {
      const k = Math.floor(p.z / CH);
      if (!by.has(k)) by.set(k, []);
      by.get(k).push(p);
    }
    const out = [];
    for (const ps of by.values()) {
      let cx = 0, cz = 0;
      for (const p of ps) { cx += p.x; cz += p.z; }
      cx /= ps.length; cz /= ps.length;
      for (const part of parts) {
        const mat = (opts.mats && opts.mats[part.mat]) || M[part.mat] || M.paint;
        const im = new THREE.InstancedMesh(part.geo, mat, ps.length);
        ps.forEach((p, i) => {
          q.setFromAxisAngle(up, p.rot || 0);
          sc.setScalar(p.s || 1);
          pos.set(p.x, p.y !== undefined ? p.y : CURB, p.z);
          m4.compose(pos, q, sc);
          im.setMatrixAt(i, m4);
          if (p.color && opts.tint) im.setColorAt(i, p.color);
        });
        im.instanceMatrix.needsUpdate = true;
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
        if (!part.geo.boundingSphere) part.geo.computeBoundingSphere();
        im.computeBoundingSphere();
        im.castShadow = opts.cast !== false && part.mat !== 'neon' && part.mat !== 'light';
        im.receiveShadow = true;
        // (the small things not in the puddles' reflections: too small there to be missed, and each costs a pass)
        if (opts.mirror !== false) im.layers.enable(MIRROR_LAYER);
        scene.add(im);
        out.push(im);
        if (opts.far) near.push({ mesh: im, x: cx, z: cz, far: opts.far + CH * 0.6, cast: im.castShadow, shadowFar: (opts.shadowFar || 1e5) + CH * 0.6 });
      }
    }
    groups.push(...out);
    return out;
  }
  const r = rng(99);
  const free = (z, pad = 8) => !crossAt(z, pad);

  // ---- the lamps: one lantern at the hotels' curb, two on the promenade's
  const lampsW = [], lampsE = [];
  for (let z = Z1 - 6; z > Z0; z -= 24) {
    if (free(z, 7)) lampsW.push({ x: STREET_X0 - 0.5, z, rot: 0 });
    if (free(z - 12, 2)) lampsE.push({ x: STREET_X1 + 0.75, z: z - 12, rot: 0 });
  }
  many('lamp', lampsW);
  many('lamp2', lampsE.map((p) => ({ ...p, rot: Math.PI / 2 })));
  for (const p of lampsW.concat(lampsE)) colliders.push({ x: p.x, z: p.z, r: 0.3 });
  // the lanterns' heads, where their light is
  const heads = [];
  for (const p of lampsW) heads.push(new THREE.Vector3(p.x, CURB + 4.33, p.z));
  for (const p of lampsE) heads.push(new THREE.Vector3(p.x, CURB + 4.25, p.z));

  // ---- the cafes' terraces: in front of every cafe, two rows of tables, their chairs, umbrellas over the outer row
  const tables = [], chairs = [], umbs = [], plants = [];
  lots.forEach((lot, li) => {
    if (!lot.cafe) return;
    for (const s of lot.shops || []) {
      if (s.lobby) continue;
      const pair = UMB[(li * 3 + s.name.length) % UMB.length];
      const za = Math.min(s.za, s.zb) + 1.4, zb = Math.max(s.za, s.zb) - 1.4;
      let k = 0;
      for (let z = zb; z > za; z -= 2.7, k++) {
        for (const [x, row] of [[WALK_X0 + 1.35, 0], [WALK_X0 + 2.95, 1]]) {
          const tz = z + (row ? 1.0 : 0) + (r() - 0.5) * 0.25, tx = x + (r() - 0.5) * 0.2;
          tables.push({ x: tx, z: tz, rot: r() * 6.28 });
          const nc = 2 + Math.floor(r() * 2);
          for (let c = 0; c < nc; c++) {
            const a = (c / nc) * 6.28 + r() * 0.5 + (row ? 0.4 : 0);
            // (each chair faces its table, not quite square to it)
            chairs.push({ x: tx + Math.cos(a) * 0.62, z: tz + Math.sin(a) * 0.62, rot: -a - Math.PI / 2 + (r() - 0.5) * 0.4, tx, tz });
          }
          if (row === 1 && k % 3 === 1 && lot.umb) umbs.push({ x: tx, z: tz, rot: r() * 6.28, color: pair[0] });
          colliders.push({ x: tx, z: tz, r: 0.75 });
        }
      }
      // planters at the terrace's ends, toward the sidewalk
      plants.push({ x: WALK_X0 + 3.85, z: za - 0.9, rot: Math.PI / 2 });
    }
  });
  const FAR = Q.phone ? 90 : 150;
  const SH = 55;
  many('table', tables, { chunk: 40, far: FAR, mirror: false, shadowFar: SH });
  many('chair', chairs.filter((_, i) => i % 3 !== 0), { chunk: 40, far: FAR, mirror: false, shadowFar: SH });
  many('chair_c', chairs.filter((_, i) => i % 3 === 0), { chunk: 40, far: FAR, mirror: false, shadowFar: SH });
  many('umbrella', umbs, { chunk: 40, far: FAR * 1.6, shadowFar: SH * 2, tint: true });
  many('planter', plants, { chunk: 40, far: FAR, mirror: false, shadowFar: SH });
  for (const p of plants) colliders.push({ x: p.x, z: p.z, r: 0.7 });

  // ---- bougainvillea: masses of it along the tops of the awnings, sprays falling at their ends, some up the corners; round
  // bushes of it low in the park
  const masses = [], sprays = [], ups = [], bushes = [];
  // (the flowers on the fronts are the buildings' own now: tools/street/bl_town.py)
  const FL = Q.phone ? 110 : 190;
  many('clump_s', masses, { cast: false, chunk: 50, far: FL });
  many('clump', ups, { cast: false, chunk: 60, far: FL * 1.3 });
  many('spray', sprays, { cast: false, chunk: 50, far: FL });
  many('bush', bushes, { cast: false, chunk: 60, far: FL });

  // ---- string lights over the cafes' terraces: garlands along the awnings' fronts, and across the terrace to posts at its edge,
  // warm bulbs (the reference: every cafe under its strings of lights)
  {
    const bulbs = [], wire = [], posts = [];
    const AX = WALK_X0 + 2.35, AY = CURB + 2.7, PX = WALK_X0 + 3.8, PY = CURB + 3.0;
    const line = (a, b, n, s) => {
      const pts = [];
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        pts.push(new THREE.Vector3(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t - s * 4 * t * (1 - t), a.z + (b.z - a.z) * t));
      }
      for (let i = 0; i < n; i++) wire.push(pts[i], pts[i + 1]);
      // (a bulb every 45 cm along it)
      let acc = 0.2;
      for (let i = 0; i < n; i++) {
        const seg = pts[i].distanceTo(pts[i + 1]);
        while (acc < seg) {
          bulbs.push(pts[i].clone().lerp(pts[i + 1], acc / seg).add(new THREE.Vector3(0, -0.06, 0)));
          acc += 0.45;
        }
        acc -= seg;
      }
    };
    // (each cafe's own lights, by its house: they go with it - world/edit.js)
    const byLot = new Map();
    lots.forEach((lot, li) => {
      if (!lot.cafe) return;
      const r0 = { b0: bulbs.length, w0: wire.length };
      for (const sh of lot.shops || []) {
        if (sh.lobby) continue;
        const za = Math.min(sh.za, sh.zb) + 0.6, zb = Math.max(sh.za, sh.zb) - 0.6;
        const nsp = Math.max(1, Math.round((zb - za) / 4.2));
        for (let k = 0; k < nsp; k++) {
          line(new THREE.Vector3(AX, AY, za + ((zb - za) * k) / nsp), new THREE.Vector3(AX, AY, za + ((zb - za) * (k + 1)) / nsp), 16, 0.22);
        }
        for (let z = zb; z > za - 0.01; z -= 5.4) {
          posts.push(z);
          line(new THREE.Vector3(AX, AY, z + 1.2), new THREE.Vector3(PX, PY, z), 14, 0.32);
          colliders.push({ x: PX, z, r: 0.15 });
        }
      }
      byLot.set(li, { ...r0, b1: bulbs.length, w1: wire.length });
    });
    if (bulbs.length) {
      const bg = new THREE.IcosahedronGeometry(0.06, 1);
      const cc = new Float32Array(bg.attributes.position.count * 3);
      for (let i = 0; i < cc.length; i += 3) { cc[i] = 1.0; cc[i + 1] = 0.66; cc[i + 2] = 0.34; }
      bg.setAttribute('color', new THREE.BufferAttribute(cc, 3));
      const bm = new THREE.InstancedMesh(bg, neonMat(7.0), bulbs.length);
      bulbs.forEach((p, i) => { m4.makeTranslation(p.x, p.y, p.z); bm.setMatrixAt(i, m4); });
      bm.instanceMatrix.needsUpdate = true;
      bm.computeBoundingSphere();
      bm.layers.enable(MIRROR_LAYER);
      scene.add(bm);
      const wg = new THREE.BufferGeometry().setFromPoints(wire);
      const wl = new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: new THREE.Color(0.05, 0.035, 0.05) }));
      scene.add(wl);
      // a house's lights taken down: its bulbs out of sight, its wires drawn to nothing
      const zero = new THREE.Matrix4().makeScale(0, 0, 0);
      dropStrings = (li) => {
        const r = byLot.get(li);
        if (!r || r.gone) return;
        r.gone = true;
        for (let i = r.b0; i < r.b1; i++) bm.setMatrixAt(i, zero);
        bm.instanceMatrix.needsUpdate = true;
        const pa = wg.attributes.position;
        for (let i = r.w0; i < r.w1; i++) pa.setXYZ(i, 0, -50, 0);
        pa.needsUpdate = true;
      };
      const pg = new THREE.CylinderGeometry(0.035, 0.05, PY - CURB + 0.15, 6);
      pg.translate(0, (PY - CURB + 0.15) / 2, 0);
      const pm = new THREE.InstancedMesh(pg, paint({ color: C(0.09, 0.07, 0.09), rough: 0.45, metal: 0.5, brush: false, key: 'pr-post' }), posts.length);
      posts.forEach((z, i) => { m4.makeTranslation(PX, CURB, z); pm.setMatrixAt(i, m4); });
      pm.instanceMatrix.needsUpdate = true;
      pm.computeBoundingSphere();
      pm.castShadow = true;
      scene.add(pm);
    }
  }

  // ---- the promenade: benches facing the street, bins by them; hydrants at the hotels' curb
  const benches = [], bins = [], hyd = [];
  for (let z = Z1 - 18; z > Z0; z -= 32) {
    if (!free(z, 3)) continue;
    benches.push({ x: PROM_X1 - 1.05, z, rot: -Math.PI / 2 });
    bins.push({ x: PROM_X1 - 1.0, z: z - 1.9, rot: r() * 6.28 });
    colliders.push({ x: PROM_X1 - 1.05, z, r: 1.0 });
  }
  for (let z = Z1 - 40; z > Z0; z -= 70) if (free(z, 8)) hyd.push({ x: STREET_X0 - 0.45, z: z + 4, rot: r() * 6.28 });
  many('bench', benches, { chunk: 60, far: FAR, mirror: false, shadowFar: SH });
  many('bin', bins, { chunk: 60, far: FAR, mirror: false, shadowFar: SH });
  many('hydrant', hyd, { chunk: 60, far: FAR, mirror: false, shadowFar: SH });
  // ---- black iron bollards along the cafes' curb, as in the owner's picture: a turned post, a ball on top, a ring under it
  {
    const prof = [[0, 0], [0.085, 0], [0.085, 0.05], [0.065, 0.08], [0.055, 0.5], [0.07, 0.56], [0.07, 0.6], [0.05, 0.63],
      [0.045, 0.72], [0.065, 0.76], [0.07, 0.8], [0.055, 0.86], [0.02, 0.9], [0, 0.905]].map(([x, y]) => new THREE.Vector2(x, y));
    const bg = new THREE.LatheGeometry(prof, 14);
    const bmat = physical({ color: new THREE.Color().setRGB(0.05, 0.05, 0.06, THREE.SRGBColorSpace), rough: 0.35, metal: 0.7, coat: 0.6, env: 1.2, key: 'bollard' });
    const posts = [];
    for (let z = Z1 - 3; z > Z0; z -= 2.6) {
      if (crossAt(z, 7)) continue;
      if (lampsW.some((p) => Math.abs(p.z - z) < 1.2) || hyd.some((p) => Math.abs(p.z - z) < 1.2)) continue;
      posts.push(z);
    }
    const im = new THREE.InstancedMesh(bg, bmat, posts.length);
    const mm = new THREE.Matrix4();
    posts.forEach((z, i) => {
      im.setMatrixAt(i, mm.makeTranslation(STREET_X0 - 0.3, CURB, z));
      colliders.push({ x: STREET_X0 - 0.3, z, r: 0.15 });
    });
    im.castShadow = true;
    im.receiveShadow = true;
    im.layers.enable(MIRROR_LAYER);
    scene.add(im);
  }

  // ---- the lifeguards' huts down on the sand
  const huts = [];
  for (let z = Z1 - 30; z > Z0 - 200; z -= 140) if (Math.abs(z - PIER.z) > 20) huts.push({ x: 40, y: beachHeight(40, z) - 0.1, z, rot: 0 });
  // (and one where the reference has it: seen from the start, down on the sand before the wheel)
  huts.push({ x: 33, y: beachHeight(33, -45) - 0.1, z: -45, rot: 0 });
  many('hut', huts, { chunk: 1000 });

  // ---- the beach's life (world/layout.js beachSpots): striped umbrellas, towels laid out, loungers under them - the people on
  // them and at the water's edge are world/crowd.js's
  {
    const B = beachSpots();
    const beachM = paint({ rough: 0.86, side: THREE.DoubleSide, key: 'pr-beach' });
    const HUES = [C(0.92, 0.2, 0.42), C(0.12, 0.55, 0.66), C(0.98, 0.62, 0.18), C(0.46, 0.24, 0.66), C(0.9, 0.32, 0.2), C(0.2, 0.62, 0.5),
      C(0.96, 0.82, 0.36)];
    const WHITE = C(0.96, 0.94, 0.9);
    // an umbrella: eight panels, every other one in its colour (the others white), on a pole into the sand
    const panels = (odd) => {
      const pos = [];
      const n = 8, R = 1.2, y0 = 2.0, y1 = 2.34;
      for (let k = 0; k < n; k++) {
        if ((k % 2 === 1) !== odd) continue;
        const a0 = (k / n) * Math.PI * 2, a1 = ((k + 1) / n) * Math.PI * 2;
        // (each panel sagging a little between its ribs)
        const am = (a0 + a1) / 2;
        pos.push(0, y1, 0, Math.cos(a0) * R, y0, Math.sin(a0) * R, Math.cos(am) * R * 0.97, y0 + 0.03, Math.sin(am) * R * 0.97);
        pos.push(0, y1, 0, Math.cos(am) * R * 0.97, y0 + 0.03, Math.sin(am) * R * 0.97, Math.cos(a1) * R, y0, Math.sin(a1) * R);
        // its valance: a short band hanging from the rim
        for (const [b0, b1] of [[a0, am], [am, a1]]) {
          const p0 = [Math.cos(b0) * R, y0, Math.sin(b0) * R], p1 = [Math.cos(b1) * R, y0, Math.sin(b1) * R];
          pos.push(...p0, p0[0], y0 - 0.12, p0[2], ...p1, ...p1, p0[0], y0 - 0.12, p0[2], p1[0], y0 - 0.12, p1[2]);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.computeVertexNormals();
      return g;
    };
    const pole = new THREE.CylinderGeometry(0.025, 0.025, 2.7, 6, 1, true).translate(0, 1.05, 0).toNonIndexed();
    const umbA = panels(false);
    const umbB = mergeGeometries([panels(true), pole.deleteAttribute('uv') && pole]);
    // a towel: a thin cloth on the sand; a lounger: its frame, the seat and the raised back
    const towel = new THREE.BoxGeometry(0.9, 0.02, 1.8).toNonIndexed();
    towel.deleteAttribute('uv');
    const loungerParts = [
      new THREE.BoxGeometry(0.66, 0.05, 1.25).translate(0, 0.36, 0.25),
      new THREE.BoxGeometry(0.66, 0.05, 0.75).rotateX(-0.95).translate(0, 0.62, -0.62),
      ...[[-0.3, 0.75], [0.3, 0.75], [-0.3, -0.3], [0.3, -0.3]].map(([x, z]) => new THREE.BoxGeometry(0.04, 0.36, 0.04).translate(x, 0.18, z)),
    ].map((g) => {
      const n = g.toNonIndexed();
      n.deleteAttribute('uv');
      return n;
    });
    const lounger = mergeGeometries(loungerParts);
    const set = (geo, list, place, colour) => {
      if (!list.length) return;
      const im = new THREE.InstancedMesh(geo, beachM, list.length);
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
      list.forEach((it, i) => {
        const [x, y, z, rx, ry, rz] = place(it);
        q.setFromEuler(e.set(rx, ry, rz));
        im.setMatrixAt(i, m.compose(p.set(x, y, z), q, one));
        im.setColorAt(i, colour(it));
      });
      im.castShadow = true;
      im.receiveShadow = true;
      im.layers.enable(MIRROR_LAYER);
      scene.add(im);
    };
    const umbs = Q.phone ? B.umbrellas.filter((_, i) => i % 2 === 0) : B.umbrellas;
    set(umbA, umbs, (u) => [u.x, beachHeight(u.x, u.z) - 0.2, u.z, u.tilt, u.hue, 0], (u) => HUES[u.hue % HUES.length]);
    set(umbB, umbs, (u) => [u.x, beachHeight(u.x, u.z) - 0.2, u.z, u.tilt, u.hue, 0], () => WHITE);
    set(towel, B.towels, (t) => [t.x, beachHeight(t.x, t.z) + 0.012, t.z, 0, t.rot, 0], (t) => HUES[t.hue % HUES.length]);
    set(lounger, B.loungers, (l) => [l.x, beachHeight(l.x, l.z) - 0.04, l.z, 0, l.rot, 0], () => WHITE);
  }

  // ---- the ferris wheel on the sand at the end of the boulevard, turning; its cabins hang down from it
  const WH = 21.0, WR = 17.0;
  const wheelAt = new THREE.Vector3(PIER.x1 - 34, CURB + 0.6, PIER.z);
  const wheelG = new THREE.Group();
  wheelG.position.copy(wheelAt);
  const spin = new THREE.Group();
  spin.position.y = WH;
  wheelG.add(spin);
  for (const part of src.wheel || []) {
    const m = new THREE.Mesh(part.geo, M[part.mat] || M.paint);
    m.layers.enable(MIRROR_LAYER);
    m.castShadow = false;
    spin.add(m);
  }
  for (const part of src.wheel_stand || []) {
    const m = new THREE.Mesh(part.geo, M[part.mat] || M.paint);
    m.layers.enable(MIRROR_LAYER);
    wheelG.add(m);
  }
  const cabinParts = (src.cabin || []).map((part) => {
    const im = new THREE.InstancedMesh(part.geo, M[part.mat] || M.paint, 24);
    im.layers.enable(MIRROR_LAYER);
    im.frustumCulled = false;
    wheelG.add(im);
    return im;
  });
  // (turned a little toward the boulevard, so it is seen as a wheel, not edge on)
  wheelG.rotation.y = -0.5;
  scene.add(wheelG);
  colliders.push({ x: wheelAt.x, z: wheelAt.z, r: 7 });

  // ---- the blimp, high over the boulevard's end
  const blimp = new THREE.Group();
  // (its skin lit as the reference has it, a warm silver against the sky, though the sun is behind it)
  const blimpM = paint({ vcol: true, ao: true, rough: 0.5, env: 1.0, finalCode: 'outgoingLight += diffuseColor.rgb * vec3(0.5, 0.38, 0.42);', key: 'pr-blimp' });
  for (const part of src.blimp || []) {
    const m = new THREE.Mesh(part.geo, part.mat === 'paint' || part.mat === 'gloss' ? blimpM : M[part.mat] || M.paint);
    m.layers.enable(MIRROR_LAYER);
    blimp.add(m);
  }
  // (where the reference has it: over the boulevard's end, right of the towers, in the start's view)
  blimp.position.set(150, 100, -245);
  scene.add(blimp);

  // ---- sailboats out on the sea, as in the reference beyond the wheel: a white hull, its mast, the mainsail and the jib lit by
  // the sun going down; rocking on the swell
  const boats = [];
  {
    const hullS = new THREE.Shape();
    hullS.moveTo(-3.4, -1.05);
    hullS.lineTo(2.2, -1.05);
    hullS.quadraticCurveTo(3.6, -0.7, 4.2, 0);
    hullS.quadraticCurveTo(3.6, 0.7, 2.2, 1.05);
    hullS.lineTo(-3.4, 1.05);
    hullS.lineTo(-3.4, -1.05);
    const hull = new THREE.ExtrudeGeometry(hullS, { depth: 0.95, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.12, bevelSegments: 2 });
    // (laid flat: its outline in x-z, its depth up)
    hull.rotateX(-Math.PI / 2);
    const tri = (a, b, c) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c], 3));
      g.computeVertexNormals();
      return g;
    };
    const main = tri([-0.15, 1.5, 0], [-0.15, 11.5, 0], [-3.6, 1.5, 0]);
    const jib = tri([0.05, 1.3, 0], [0.05, 10.2, 0], [4.0, 1.2, 0]);
    const mast = new THREE.CylinderGeometry(0.07, 0.09, 11.4, 6);
    mast.translate(-0.05, 6.6, 0);
    const boom = new THREE.CylinderGeometry(0.06, 0.06, 3.6, 5);
    boom.rotateZ(Math.PI / 2);
    boom.translate(-1.9, 1.45, 0);
    const white = paint({ color: new THREE.Color().setRGB(0.92, 0.9, 0.88, THREE.SRGBColorSpace), rough: 0.55, key: 'pr-boat' });
    const sail = paint({ color: new THREE.Color().setRGB(0.98, 0.95, 0.9, THREE.SRGBColorSpace), rough: 0.8, side: THREE.DoubleSide, key: 'pr-sail' });
    const dark = paint({ color: new THREE.Color().setRGB(0.12, 0.1, 0.14, THREE.SRGBColorSpace), rough: 0.5, key: 'pr-mast' });
    // (where the start's view sees the sea open: between the palms by the billboard and the wheel)
    for (const [x, z, yaw, k] of [[105, -275, 0.6, 0], [174, -374, -0.4, 1.7], [254, -491, 1.1, 3.1]]) {
      const b = new THREE.Group();
      b.add(new THREE.Mesh(hull, white), new THREE.Mesh(main, sail), new THREE.Mesh(jib, sail), new THREE.Mesh(mast, dark), new THREE.Mesh(boom, dark));
      b.position.set(x, -1.05, z);
      b.rotation.y = yaw;
      scene.add(b);
      boats.push({ b, x, z, yaw, k });
    }
  }

  // ---- the lamps' light: a few lights, always the same few (a different number would rebuild every shader), moved to the
  // lamps nearest the player
  const NL = Q.lampLights;
  const lights = [];
  for (let i = 0; i < NL; i++) {
    const l = new THREE.PointLight(LOOK.lamp, LOOK.lampK, 22, 2);
    l.layers.enable(MIRROR_LAYER);
    l.castShadow = false;
    scene.add(l);
    lights.push(l);
  }
  const order = heads.map((h, i) => i);
  let lastSort = -1e9;
  const tmp = new THREE.Vector3();
  return {
    groups,
    dropStrings: (li) => dropStrings(li),
    // (the chairs, for the people sitting on them: the ones with cushions a little higher)
    seats: chairs.map((c, i) => ({ ...c, cushion: i % 3 === 0 })),
    update(dt, t, cam) {
      spin.rotation.z = t * 0.035;
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2 + t * 0.035;
        tmp.set(Math.cos(a) * WR, WH + Math.sin(a) * WR, 0);
        m4.makeTranslation(tmp.x, tmp.y, tmp.z);
        for (const im of cabinParts) im.setMatrixAt(i, m4);
      }
      for (const im of cabinParts) im.instanceMatrix.needsUpdate = true;
      blimp.position.x = 150 + Math.sin(t * 0.01) * 7;
      blimp.position.z = -245 + Math.cos(t * 0.008) * 12;
      blimp.position.y = 100 + Math.sin(t * 0.21) * 1.2;
      blimp.rotation.y = -0.35 + Math.sin(t * 0.01) * 0.12;
      for (const B of boats) {
        B.b.position.y = -1.05 + Math.sin(t * 0.8 + B.k) * 0.09;
        B.b.rotation.z = Math.sin(t * 0.62 + B.k) * 0.05;
        B.b.rotation.x = Math.sin(t * 0.47 + B.k * 2) * 0.03;
        // (sailing, slowly, along the coast)
        B.b.position.z = B.z + Math.sin(t * 0.004 + B.k) * 40;
      }
      if (cam) {
        for (const n of near) {
          const dx = n.x - cam.position.x, dz = n.z - cam.position.z;
          const d2 = dx * dx + dz * dz;
          n.mesh.visible = d2 < n.far * n.far;
          n.mesh.castShadow = n.cast && d2 < n.shadowFar * n.shadowFar;
        }
      }
      if (NL && cam && (t - lastSort > 0.5)) {
        lastSort = t;
        order.sort((a, b) => heads[a].distanceToSquared(cam.position) - heads[b].distanceToSquared(cam.position));
        for (let i = 0; i < NL; i++) {
          const h = heads[order[i]];
          if (h) lights[i].position.copy(h);
        }
      }
    },
  };
}
