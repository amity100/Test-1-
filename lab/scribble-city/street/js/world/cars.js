// The cars (models/cars.glb from tools/street/bl_cars.py): parked in the stalls along both curbs, each in one of its model's
// paint jobs, and a few driving the boulevard both ways, their wheels turning, their lights on, stopping for the walker.
import * as THREE from 'three';
import { sfx } from '../core/sfx.js';
import { paint, physical } from '../render/mats.js';
import { MIRROR_LAYER } from '../render/mirror.js';
import { decode, neonMat } from './kit.js';
import { Z0, Z1, crossAt, LANE_N, LANE_S, PARK_X } from './layout.js';

const C = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);
// paint, stripe, second stripe (or lower body), trim, glass, chrome, head and tail lights, grille, seams, seats, dashboard,
// tyre, rim, disc, caliper, plate, white wall
function job(paintC, stripe, stripe2, seat = C(0.93, 0.87, 0.76), lit = true) {
  return {
    0: paintC, 1: stripe, 2: stripe2, 3: C(0.06, 0.06, 0.07), 4: C(0.1, 0.09, 0.14), 5: C(0.95, 0.95, 0.97),
    6: lit ? C(1.0, 0.9, 0.72) : C(0.3, 0.29, 0.27), 7: lit ? C(1.0, 0.07, 0.1) : C(0.32, 0.04, 0.05), 8: C(0.04, 0.04, 0.05),
    9: C(0.05, 0.05, 0.06), 10: seat, 11: C(0.2, 0.12, 0.1), 12: C(0.06, 0.06, 0.065), 13: C(0.86, 0.87, 0.9),
    14: C(0.42, 0.42, 0.44), 15: C(0.9, 0.12, 0.12), 16: C(0.95, 0.93, 0.84), 17: C(0.96, 0.95, 0.92),
  };
}
const WHITE = C(0.97, 0.95, 0.91);
const JOBS = {
  gt: [[C(1.0, 0.22, 0.52), WHITE, C(0.08, 0.74, 0.78)], [C(1.0, 0.5, 0.12), C(0.2, 0.1, 0.28), C(1.0, 0.86, 0.3)],
    [C(0.06, 0.6, 0.68), WHITE, C(1.0, 0.3, 0.6)], [C(0.98, 0.96, 0.92), C(0.95, 0.2, 0.45), C(0.1, 0.7, 0.75)]],
  sedan: [[C(0.6, 0.88, 0.8), WHITE, C(0.98, 0.94, 0.86)], [C(0.75, 0.66, 0.95), WHITE, C(0.95, 0.92, 0.98)],
    [C(1.0, 0.62, 0.55), C(0.98, 0.95, 0.88), C(0.98, 0.94, 0.86)], [C(0.55, 0.78, 0.98), WHITE, C(0.95, 0.97, 1.0)],
    [C(1.0, 0.86, 0.5), WHITE, C(0.98, 0.95, 0.86)]],
  conv: [[C(0.86, 0.1, 0.18), WHITE, WHITE], [C(0.2, 0.78, 0.76), WHITE, WHITE, C(0.97, 0.95, 0.9)],
    [C(1.0, 0.62, 0.72), WHITE, WHITE, C(0.97, 0.95, 0.9)], [C(0.98, 0.96, 0.9), WHITE, WHITE, C(0.8, 0.16, 0.2)]],
  // (the supercar of the owner's picture: deep magenta under its graffiti, the wing black, its end plates pink)
  hyper: [[C(0.5, 0.08, 0.46), C(0.1, 0.07, 0.12), C(1.0, 0.3, 0.66), C(0.15, 0.12, 0.14)]],
  // (the motorbike and its rider: the bike's paint, the helmet, the jeans, the seat - his jacket brown leather in every one)
  moto: [[C(0.08, 0.08, 0.1), C(0.95, 0.95, 0.97), C(0.16, 0.2, 0.34), C(0.06, 0.06, 0.07)],
    [C(0.78, 0.06, 0.1), C(0.1, 0.1, 0.12), C(0.13, 0.13, 0.16), C(0.06, 0.06, 0.07)]],
};

// the graffiti sprayed over the supercar (tex/livery.webp, tools/street/paint_livery.py): the top half of the picture laid along
// its sides, the bottom half over its top, in the car's own space - so it rides with the car
const GFX_VERT_HEAD = 'varying vec3 vLoc;\nvarying vec3 vLocN;\n';
const GFX_VERT = 'vLoc = position;\nvLocN = normal;\n';
const GFX_FRAG_HEAD = 'varying vec3 vLoc;\nvarying vec3 vLocN;\nuniform sampler2D uLivery;\nvec3 gfxGlow = vec3(0.0);\n';
const GFX_COLOR = `
{
  vec3 ln = normalize(vLocN);
  vec3 an = abs(ln);
  float u = vLoc.z / 4.6 + 0.5;
  vec4 ls = texture2D(uLivery, vec2(ln.x > 0.0 ? u : 1.0 - u, 0.5 + clamp(vLoc.y / 1.3, 0.0, 1.0) * 0.5));
  vec4 lt = texture2D(uLivery, vec2(u, clamp(0.5 + vLoc.x / 2.3, 0.0, 1.0) * 0.5));
  float wS = an.x * an.x, wT = an.y * an.y + an.z * an.z * 0.5;
  vec4 l = (ls * wS + lt * wT) / max(wS + wT, 1e-4);
  diffuseColor.rgb = mix(diffuseColor.rgb, l.rgb * l.rgb, l.a);
  // (sprayed paint as the picture has it: bright even where the sun is behind the car)
  gfxGlow = diffuseColor.rgb * mix(0.12, 0.3, l.a);
}
`;
const GFX_FINAL = 'outgoingLight += gfxGlow;\n';

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function buildCars(scene, gltf, meta, colliders, Q, tex = {}) {
  if (!gltf || !meta) return { update() {} };
  const M = {
    carpaint: physical({ vcol: true, ao: true, rough: 0.3, coat: 1.0, coatRough: 0.035, env: 1.15, pencil: 0.3, key: 'car-paint' }),
    glass: physical({ vcol: true, ao: true, rough: 0.03, coat: 1.0, env: 1.4, pencil: 0.2, key: 'car-glass' }),
    chrome: physical({ vcol: true, ao: true, rough: 0.1, metal: 1.0, env: 1.5, pencil: 0.2, key: 'car-chrome' }),
    rubber: paint({ vcol: true, ao: true, rough: 0.72, brush: false, key: 'car-rubber' }),
    leather: paint({ vcol: true, ao: true, rough: 0.5, brush: false, key: 'car-leather' }),
    metal: paint({ vcol: true, ao: true, rough: 0.35, metal: 0.8, brush: false, key: 'car-metal' }),
    paint: paint({ vcol: true, ao: true, rough: 0.6, brush: false, key: 'car-plain' }),
    neon: neonMat(2.4),
  };
  if (tex.livery) {
    tex.livery.colorSpace = THREE.NoColorSpace;
    tex.livery.anisotropy = 8;
    M.gfx = physical({
      vcol: true, ao: true, rough: 0.28, coat: 1.0, coatRough: 0.03, env: 1.15, pencil: 0.3, key: 'car-gfx',
      uniforms: { uLivery: { value: tex.livery } }, vertHead: GFX_VERT_HEAD, vertCode: GFX_VERT, fragHead: GFX_FRAG_HEAD, colorCode: GFX_COLOR,
      finalCode: GFX_FINAL,
    });
  }
  const matOf = (model, name) => (model === 'hyper' && name === 'carpaint' && M.gfx) || M[name] || M.paint;
  // each model's parts (one per material), as Blender made them
  const src = {};
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    const owner = o.parent && o.parent !== gltf.scene ? o.parent.name : o.name;
    (src[owner] = src[owner] || []).push({ geo: o.geometry, mat: (o.material && o.material.name) || 'paint' });
  });
  // a model in one paint job: its parts' geometry copied, coloured with that job
  const cache = new Map();
  function parts(model, j, lit) {
    const k = model + ':' + j + ':' + lit;
    if (cache.has(k)) return cache.get(k);
    const spec = JOBS[model][j];
    const pal = job(spec[0], spec[1], spec[2], spec[3], lit);
    const out = (src[model] || []).map((p) => {
      const g = p.geo.clone();
      decode(g, () => pal);
      g.computeBoundingSphere();
      return { geo: g, mat: matOf(model, p.mat), name: p.mat };
    });
    const wheel = (src[model + '_wheel'] || []).map((p) => {
      const g = p.geo.clone();
      decode(g, () => pal);
      g.computeBoundingSphere();
      return { geo: g, mat: M[p.mat] || M.paint, name: p.mat };
    });
    const v = { body: out, wheel };
    cache.set(k, v);
    return v;
  }
  const r = rng(4242);
  const models = ['gt', 'sedan', 'sedan', 'conv', 'gt', 'sedan', 'conv'];

  // ---- parked: in the stalls of the parking lane by the promenade (a tick every 6.5 m), about half of them taken
  const parked = [];
  for (const side of [{ x: PARK_X, rot: 0 }]) {
    for (let k = Math.floor(Z0 / 6.5); k < Math.ceil(Z1 / 6.5); k++) {
      const z = k * 6.5 + 3.25;
      // (the two stalls ahead of where the walker starts: the supercar's)
      if (k === -1 || k === 0) { r(); continue; }
      if (crossAt(z, 9) || r() < 0.52) continue;
      const model = models[Math.floor(r() * models.length)];
      const j = Math.floor(r() * JOBS[model].length);
      parked.push({ x: side.x + (r() - 0.5) * 0.12, z: z + (r() - 0.5) * 0.5, rot: side.rot + (r() - 0.5) * 0.04, model, j });
    }
  }
  // (each model's parked cars are drawn together, near ones in full and far ones in the simpler version: each car's paint,
  // stripes and seats are its own instance colour on white geometry; which car is drawn how is sorted again as the walker goes)
  for (const p of parked) {
    const fx = -Math.sin(p.rot), fz = -Math.cos(p.rot);
    for (const d of [-1.15, 0, 1.15]) colliders.push({ x: p.x + fx * d, z: p.z + fz * d, r: 0.85 });
  }
  const TINT = [0, 1, 2, 10];
  const WHITE1 = new THREE.Color(1, 1, 1);
  // a part's triangles of the given slots only (each corner of a face is in the face's slot: Blender split them so)
  function sub(geo, pred) {
    const col = geo.attributes.color;
    const idx = geo.index ? geo.index.array : null;
    const n = idx ? idx.length : geo.attributes.position.count;
    const keep = [];
    for (let t = 0; t < n; t += 3) {
      const v = idx ? idx[t] : t;
      if (pred(Math.round(col.getY(v) * 255))) {
        if (idx) keep.push(idx[t], idx[t + 1], idx[t + 2]);
        else keep.push(t, t + 1, t + 2);
      }
    }
    if (!keep.length) return null;
    const g = geo.clone();
    g.setIndex(keep);
    return g;
  }
  function stillParts(model, sfx) {
    const spec = JOBS[model][0];
    const pal = job(spec[0], spec[1], spec[2], spec[3], false);
    for (const s of TINT) pal[s] = WHITE1;
    const out = [];
    for (const p of src[model + sfx] || []) {
      for (const s of [-1, ...TINT]) {
        const g = sub(p.geo, s < 0 ? (k) => !TINT.includes(k) : (k) => k === s);
        if (!g) continue;
        decode(g, () => pal);
        g.computeBoundingSphere();
        out.push({ geo: g, mat: M[p.mat] || M.paint, name: p.mat, tint: s, wheel: false });
      }
    }
    for (const p of src[model + '_wheel' + sfx] || []) {
      const g = p.geo.clone();
      decode(g, () => pal);
      g.computeBoundingSphere();
      out.push({ geo: g, mat: M[p.mat] || M.paint, name: p.mat, tint: -1, wheel: true });
    }
    return out;
  }
  const SEAT = C(0.93, 0.87, 0.76);
  const q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), pos = new THREE.Vector3();
  const flip = new THREE.Matrix4().makeRotationY(Math.PI);
  const NEAR = Q.phone ? 40 : 60, FAR = Q.phone ? 120 : 210;
  const fleets = [];
  for (const model of ['gt', 'sedan', 'conv']) {
    const cars = parked.filter((p) => p.model === model);
    if (!cars.length || !src[model]) continue;
    const md = meta[model];
    // each car's place, and its four wheels'
    for (const p of cars) {
      q.setFromAxisAngle(up, p.rot);
      p.m = new THREE.Matrix4().compose(pos.set(p.x, 0, p.z), q, one);
      p.w = [];
      for (const az of md.axles) {
        for (const sd of [1, -1]) {
          const w4 = new THREE.Matrix4().makeTranslation((sd * md.track) / 2, md.R, az);
          if (sd < 0) w4.multiply(flip);
          p.w.push(new THREE.Matrix4().multiplyMatrices(p.m, w4));
        }
      }
      const spec = JOBS[model][p.j];
      p.tint = { 0: spec[0], 1: spec[1], 2: spec[2], 10: spec[3] || SEAT };
    }
    const mk = (parts, near) => parts.map((part) => {
      const im = new THREE.InstancedMesh(part.geo, part.mat, cars.length * (part.wheel ? 4 : 1));
      im.count = 0;
      im.frustumCulled = false;
      if (part.tint >= 0) im.setColorAt(0, WHITE1);
      im.castShadow = near && part.name !== 'neon' && part.name !== 'glass';
      im.receiveShadow = part.name !== 'neon';
      if (!part.wheel && part.name !== 'neon') im.layers.enable(MIRROR_LAYER);
      scene.add(im);
      return { im, part };
    });
    fleets.push({ cars, hi: mk(stillParts(model, ''), true), lo: mk(stillParts(model, src[model + '_lo'] ? '_lo' : ''), false) });
  }
  let sortT = 1e9;
  const lastCam = new THREE.Vector3(1e9, 0, 0);
  function sortFleets(cam) {
    for (const f of fleets) {
      const nearCars = [], farCars = [];
      for (const p of f.cars) {
        const dx = p.x - cam.position.x, dz = p.z - cam.position.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < NEAR * NEAR) nearCars.push(p);
        else if (d2 < FAR * FAR) farCars.push(p);
      }
      for (const [set, list] of [[f.hi, nearCars], [f.lo, farCars]]) {
        for (const { im, part } of set) {
          let n = 0;
          for (const p of list) {
            if (part.wheel) {
              for (const w of p.w) im.setMatrixAt(n++, w);
            } else {
              im.setMatrixAt(n, p.m);
              if (part.tint >= 0) im.setColorAt(n, p.tint[part.tint]);
              n++;
            }
          }
          im.count = n;
          im.visible = n > 0;
          im.instanceMatrix.needsUpdate = true;
          if (im.instanceColor) im.instanceColor.needsUpdate = true;
        }
      }
    }
  }

  // ---- driving: a lane each way, a few cars, round and round the length of the street
  const LANES = [{ x: LANE_S, dir: -1 }, { x: LANE_N, dir: 1 }];
  const movers = [];
  const plan = [['gt', 0, 0, -40], ['sedan', 1, 1, -160], ['conv', 0, 0, -110], ['gt', 2, 1, -300], ['sedan', 3, 0, -380], ['conv', 1, 1, 80]];
  // (a busier street, as the reference's: more of them between, both ways - fewer on a phone)
  const more = [['sedan', 2, 0, -205], ['conv', 2, 1, -60], ['gt', 1, 0, -290], ['sedan', 0, 1, -235], ['conv', 3, 0, 40], ['gt', 3, 1, -400]];
  plan.push(...(Q && Q.phone ? more.slice(0, 2) : more));
  // (and a motorbike or two among them, as the reference has one, its rider leaning into the bars)
  if (src.moto && meta.moto) plan.push(...(Q && Q.phone ? [['moto', 0, 0, -75]] : [['moto', 0, 0, -75], ['moto', 1, 1, -140]]));
  function carGroup(model, j, lit) {
    const P = parts(model, j, lit);
    const md = meta[model];
    const g = new THREE.Group();
    for (const part of P.body) {
      const m = new THREE.Mesh(part.geo, part.mat);
      m.castShadow = part.name !== 'neon' && part.name !== 'glass';
      m.receiveShadow = part.name !== 'neon';
      m.layers.enable(MIRROR_LAYER);
      g.add(m);
    }
    const wheels = [];
    for (const az of md.axles) {
      // (a motorbike's one wheel to an axle, on its middle line)
      for (const s of md.track > 0.01 ? [1, -1] : [1]) {
        const hub = new THREE.Group();
        hub.position.set((s * md.track) / 2, md.R, az);
        const spin = new THREE.Group();
        if (s < 0) spin.rotation.y = Math.PI;
        hub.add(spin);
        const turn = new THREE.Group();
        spin.add(turn);
        for (const part of P.wheel) {
          const m = new THREE.Mesh(part.geo, part.mat);
          m.castShadow = true;
          m.layers.enable(MIRROR_LAYER);
          turn.add(m);
        }
        g.add(hub);
        wheels.push({ turn, s, hub, az });
      }
    }
    return { g, wheels, md };
  }
  // ---- the supercar of the owner's picture, in the stalls just ahead of where the walker starts, its tail to him
  const statics = [];
  if (src.hyper && meta.hyper) {
    const { g, wheels, md } = carGroup('hyper', 0, true);
    g.position.set(PARK_X + 0.05, 0, -1.2);
    g.rotation.y = 0.02;
    scene.add(g);
    const cs = [];
    for (const d of [-1.2, 0, 1.2]) {
      const c = { x: PARK_X + 0.05, z: -1.2 + d, r: 0.9 };
      colliders.push(c);
      cs.push(c);
    }
    statics.push({ g, wheels, md, cs, hyper: true, len: md.L, R: md.R });
  }
  for (const [model, j, lane, z] of plan) {
    const { g, wheels, md } = carGroup(model, j, true);
    const L = LANES[lane];
    g.position.set(L.x, 0, z);
    g.rotation.y = L.dir < 0 ? 0 : Math.PI;
    scene.add(g);
    movers.push({ g, wheels, lane: L, v: 9 + r() * 3, vmax: 9 + r() * 3, R: md.R, len: md.L, honkT: 0, md, model });
  }
  // (a still row of the three, side on, for looking at them closely: ?carlab)
  if (/[?&]carlab/.test(location.search)) {
    movers.slice(0, 3).forEach((c, i) => {
      c.lane = LANES[0];
      c.g.position.set(LANES[0].x, 0, 14 + i * 7);
      c.g.rotation.y = 0;
      c.v = c.vmax = 0;
    });
    movers.splice(3);
  }

  // ---- what the drawing does to cars: picked by a ray, rubbed out, flattened by what falls on them
  const _b = new THREE.Box3(), _c = new THREE.Vector3(), _s = new THREE.Vector3(), _hit = new THREE.Vector3();
  const carBox = (x, z, rot, len = 4.6) => {
    const hl = len / 2, hw = 1.05;
    const c = Math.abs(Math.cos(rot)), sn = Math.abs(Math.sin(rot));
    const ex = hw * c + hl * sn, ez = hl * c + hw * sn;
    return _b.set(_c.set(x - ex, 0, z - ez), _s.set(x + ex, 1.5, z + ez));
  };
  function removeColliders(x, z, r = 3) {
    for (let k = colliders.length - 1; k >= 0; k--) {
      const c = colliders[k];
      if (!c.drawn && Math.abs(c.x - x) < 1.2 && Math.abs(c.z - z) < r) colliders.splice(k, 1);
    }
  }
  function poof(g, fx, onDone) {
    // (rubbed out: it shrinks into the paper's dust)
    const t0 = performance.now();
    const s0 = g.scale.clone();
    const step = () => {
      const k = Math.min(1, (performance.now() - t0) / 450);
      g.scale.set(s0.x * (1 - k), s0.y * (1 - k * 0.6), s0.z * (1 - k));
      if (k < 1) requestAnimationFrame(step);
      else onDone();
    };
    step();
  }
  const api = {
    fx: null,
    // (the moving ones, for the people waiting at a crossing: world/crowd.js)
    movers,
    pick(ray) {
      let best = null;
      const test = (x, z, rot, len, ref) => {
        const t = ray.intersectBox(carBox(x, z, rot, len), _hit);
        if (!t) return;
        const d = ray.origin.distanceTo(_hit);
        if (!best || d < best.dist) best = { kind: 'car', ref, dist: d, point: _hit.clone() };
      };
      for (const c of movers) test(c.g.position.x, c.g.position.z, c.g.rotation.y, c.len || 4.6, { mover: c });
      for (const c of statics) if (!c.gone) test(c.g.position.x, c.g.position.z, c.g.rotation.y, c.len || 4.6, { stat: c });
      for (const f of fleets) for (const p of f.cars) if (!p.gone) test(p.x, p.z, p.rot, 4.6, { parked: p, fleet: f });
      return best;
    },
    erase(hit) {
      const fx = api.fx;
      const ref = hit.ref;
      sfx.rub(0.6);
      if (ref.mover) {
        const c = ref.mover;
        if (c.gone) return false;
        c.gone = true;
        if (fx) fx.dust(c.g.position.x, 0.8, c.g.position.z, 2.5, 14, [0.86, 0.8, 0.78], 2);
        poof(c.g, fx, () => {
          scene.remove(c.g);
          movers.splice(movers.indexOf(c), 1);
        });
        return true;
      }
      if (ref.stat) {
        const c = ref.stat;
        if (c.gone) return false;
        c.gone = true;
        if (fx) fx.dust(c.g.position.x, 0.8, c.g.position.z, 2.5, 14, [0.86, 0.8, 0.78], 2);
        poof(c.g, fx, () => scene.remove(c.g));
        for (const cc of c.cs) {
          const k = colliders.indexOf(cc);
          if (k >= 0) colliders.splice(k, 1);
        }
        return true;
      }
      if (ref.parked) {
        const p = ref.parked;
        if (p.gone) return false;
        p.gone = true;
        ref.fleet.cars.splice(ref.fleet.cars.indexOf(p), 1);
        removeColliders(p.x, p.z, 2.4);
        if (fx) fx.dust(p.x, 0.8, p.z, 2.5, 14, [0.86, 0.8, 0.78], 2);
        sortT = 1e9;
        lastCam.set(1e9, 0, 0);
        return true;
      }
      return false;
    },
    // flattened: a car under something that fell - squashed, tipped, smoking, stopped for good
    crushOne(hit) {
      const fx = api.fx;
      const ref = hit.ref || hit;
      const squash = (g, x, z) => {
        g.scale.y *= 0.38;
        g.rotation.z = (Math.random() - 0.5) * 0.2;
        g.rotation.x = (Math.random() - 0.5) * 0.12;
        if (fx) {
          fx.dust(x, 0.6, z, 2.5, 10, [0.32, 0.3, 0.34], 4);
          fx.sparks(x, 0.8, z, 14, [1.0, 0.7, 0.35], 4, 0.6, 0.12);
        }
      };
      if (ref.mover) {
        const c = ref.mover;
        if (c.wreck) return false;
        c.wreck = true;
        c.v = c.vmax = 0;
        squash(c.g, c.g.position.x, c.g.position.z);
        colliders.push({ x: c.g.position.x, z: c.g.position.z, r: 1.2, wreck: true });
        return true;
      }
      if (ref.stat) {
        const c = ref.stat;
        if (c.wreck) return false;
        c.wreck = true;
        squash(c.g, c.g.position.x, c.g.position.z);
        return true;
      }
      if (ref.parked) {
        const p = ref.parked;
        if (p.wreck) return false;
        p.wreck = true;
        const sq = new THREE.Matrix4().makeScale(1, 0.38, 1);
        p.m.multiply(sq);
        for (const w of p.w) w.multiply(new THREE.Matrix4().makeScale(1, 0.6, 1));
        if (fx) {
          fx.dust(p.x, 0.6, p.z, 2.5, 10, [0.32, 0.3, 0.34], 4);
          fx.sparks(p.x, 0.8, p.z, 14, [1.0, 0.7, 0.35], 4, 0.6, 0.12);
        }
        sortT = 1e9;
        lastCam.set(1e9, 0, 0);
        return true;
      }
      return false;
    },
    crush(box) {
      let n = 0;
      const inside = (x, z) => x > box.min.x - 0.8 && x < box.max.x + 0.8 && z > box.min.z - 1.5 && z < box.max.z + 1.5;
      for (const c of [...movers]) if (inside(c.g.position.x, c.g.position.z) && api.crushOne({ mover: c })) n++;
      for (const c of statics) if (!c.gone && inside(c.g.position.x, c.g.position.z) && api.crushOne({ stat: c })) n++;
      for (const f of fleets) for (const p of f.cars) if (inside(p.x, p.z) && api.crushOne({ parked: p, fleet: f })) n++;
      return n;
    },
    movers,
    statics,
    // ---- driving one: the car taken out of the street's own ways (the traffic, the parked rows), given to whoever drives it;
    // and given back where it is left
    nearest(x, z, maxD = 4) {
      let best = null, bd = maxD * maxD;
      const test = (cx, cz, ref) => {
        const d = (cx - x) ** 2 + (cz - z) ** 2;
        if (d < bd) { bd = d; best = ref; }
      };
      // (not a motorbike: it has its own rider)
      for (const c of movers) if (!c.wreck && c.model !== 'moto') test(c.g.position.x, c.g.position.z, { mover: c });
      for (const c of statics) if (!c.gone && !c.wreck && !c.driven) test(c.g.position.x, c.g.position.z, { stat: c });
      for (const f of fleets) for (const p of f.cars) if (!p.gone && !p.wreck) test(p.x, p.z, { parked: p, fleet: f });
      return best;
    },
    take(ref) {
      if (ref.mover) {
        const c = ref.mover;
        movers.splice(movers.indexOf(c), 1);
        return { g: c.g, wheels: c.wheels, R: c.R, len: c.len, md: c.md, v: c.v, vmax: c.model === 'gt' ? 30 : 24 };
      }
      if (ref.stat) {
        const c = ref.stat;
        c.driven = true;
        for (const cc of c.cs) {
          const k = colliders.indexOf(cc);
          if (k >= 0) colliders.splice(k, 1);
        }
        c.cs.length = 0;
        statics.splice(statics.indexOf(c), 1);
        return { g: c.g, wheels: c.wheels, R: c.R || c.md.R, len: c.len || c.md.L, md: c.md, v: 0, vmax: c.hyper ? 38 : 26 };
      }
      if (ref.parked) {
        const p = ref.parked;
        const { g, wheels, md } = carGroup(p.model, p.j, true);
        g.position.set(p.x, 0, p.z);
        g.rotation.y = p.rot;
        scene.add(g);
        p.gone = true;
        ref.fleet.cars.splice(ref.fleet.cars.indexOf(p), 1);
        removeColliders(p.x, p.z, 2.4);
        sortT = 1e9;
        lastCam.set(1e9, 0, 0);
        return { g, wheels, R: md.R, len: md.L, md, v: 0, vmax: p.model === 'gt' ? 30 : 24 };
      }
      return null;
    },
    park(veh) {
      const g = veh.g;
      const fx = -Math.sin(g.rotation.y), fz = -Math.cos(g.rotation.y);
      const cs = [];
      for (const d of [-1.2, 0, 1.2]) {
        const c = { x: g.position.x + fx * d, z: g.position.z + fz * d, r: 0.9 };
        colliders.push(c);
        cs.push(c);
      }
      statics.push({ g, wheels: veh.wheels, md: veh.md, cs, len: veh.len, R: veh.R });
    },
    // another car where the driven one is going: the first whose body (three circles along it) a circle touches
    hit(x, z, r, self) {
      const near = (cx, cz, rot, len) => {
        const fx = -Math.sin(rot), fz = -Math.cos(rot);
        for (const d of [-len * 0.32, 0, len * 0.32]) {
          const dx = x - (cx + fx * d), dz = z - (cz + fz * d);
          if (dx * dx + dz * dz < (r + 0.95) ** 2) return true;
        }
        return false;
      };
      for (const c of movers) if (c.g !== self && near(c.g.position.x, c.g.position.z, c.g.rotation.y, c.len || 4.6)) return { mover: c };
      return null;
    },
  };
  return Object.assign(api, {
    update(dt, t, cam, player) {
      sortT += dt;
      if (cam && (sortT > 0.3 || cam.position.distanceToSquared(lastCam) > 100)) {
        if (cam.position.distanceToSquared(lastCam) > 1 || sortT > 2) sortFleets(cam);
        lastCam.copy(cam.position);
        sortT = 0;
      }
      for (const c of movers) {
        const L = c.lane;
        // slow for the car ahead in the lane, and for the walker on the road before it
        let want = c.vmax;
        const z = c.g.position.z;
        for (const o of movers) {
          if (o === c || o.lane !== L) continue;
          const ahead = (o.g.position.z - z) * L.dir;
          if (ahead > 0 && ahead < 14) want = Math.min(want, Math.max(0, (ahead - 7) * 1.2));
        }
        let playerAhead = false;
        if (player) {
          const px = player.pos.x, pz = player.pos.z;
          const ahead = (pz - z) * L.dir;
          if (Math.abs(px - L.x) < 2.2 && ahead > 0 && ahead < 16) {
            want = Math.min(want, Math.max(0, (ahead - 5) * 1.0));
            // (stood in front of it: it waits, and lets him know)
            if (ahead < 10) playerAhead = true;
          }
        }
        // (and for the people who have run out into the road)
        if (api.peds) {
          for (const p of api.peds) {
            const ahead = (p.z - z) * L.dir;
            if (Math.abs(p.x - L.x) < 1.9 && ahead > 0 && ahead < 14) want = Math.min(want, Math.max(0, (ahead - 4) * 1.0));
          }
        }
        // (and for what stands in the lane: a drawn thing, a wreck - it waits, and sounds its horn now and then)
        let blockedAhead = false;
        for (const o of colliders) {
          if (!o.drawn && !o.wreck) continue;
          if (Math.abs(o.x - L.x) > o.r + 1.3) continue;
          const ahead = (o.z - z) * L.dir - o.r;
          if (ahead > 0 && ahead < 22) {
            want = Math.min(want, Math.max(0, (ahead - 4) * 0.9));
            if (ahead < 12) blockedAhead = true;
          }
        }
        if (c.wreck) want = 0;
        c.honkT -= dt;
        if ((blockedAhead || playerAhead) && c.v < 0.5 && c.honkT <= 0 && !c.wreck) {
          c.honkT = 3 + Math.random() * 5;
          if (cam && cam.position.distanceToSquared(c.g.position) < 60 * 60) sfx.honk(0.9 + Math.random() * 0.25);
        }
        c.v += (want - c.v) * (1 - Math.exp(-dt * (want < c.v ? 3.5 : 0.8)));
        if (c.wreck) continue;
        c.g.position.z += L.dir * c.v * dt;
        if (L.dir < 0 && c.g.position.z < Z0 - 40) c.g.position.z = Z1 + 30;
        if (L.dir > 0 && c.g.position.z > Z1 + 30) c.g.position.z = Z0 - 40;
        const a = (c.v * dt) / c.R;
        // (the left wheels are turned round on their hubs: their axle the other way)
        for (const w of c.wheels) w.turn.rotation.x -= a * w.s;
      }
    },
  });
  return api;
}
