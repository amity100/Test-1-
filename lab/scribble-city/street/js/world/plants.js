// The palms (models/palms.glb from tools/street/bl_palms.py): four of them, each drawn many times over (instanced) along the
// promenade, at the cafes' curb and on the sand. Their fronds sway from the crown and flutter at the tips,
// and glow where the evening shines through them.
import * as THREE from 'three';
import { paint, U } from '../render/mats.js';
import { MIRROR_LAYER } from '../render/mirror.js';
import { decode } from './kit.js';
import { PROM_X1, STREET_X0, STREET_X1, Z0, Z1, beachHeight, crossAt, PIER } from './layout.js';

const C = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);
// the palms' slots: 0 bark, 1 ring, 2 the crown's heart, 3 coconut, 4 frond, 5 dead frond
// (dusk, the reference: the palms nearly dark against the sky, the sun through the fronds' edges)
const PALM = { 0: C(0.6, 0.45, 0.36), 1: C(0.38, 0.28, 0.23), 2: C(0.44, 0.4, 0.2), 3: C(0.5, 0.36, 0.16), 4: C(0.86, 0.9, 0.76), 5: C(0.7, 0.6, 0.44) };

// (the trunk's rings: a groove every 17 cm, darker, and the light turning across it)
const RING_COLOR = /* glsl */ `
{
  float rp = fract(vWPos.y / 0.17);
  float gr = exp(-pow((rp - 0.55) / 0.15, 2.0));
  diffuseColor.rgb *= 1.0 - 0.4 * gr;
}
`;
const RING_NORMAL = /* glsl */ `
{
  float rp = fract(vWPos.y / 0.17);
  float sl = -2.0 * (rp - 0.55) / 0.0225 * exp(-pow((rp - 0.55) / 0.15, 2.0)) * 0.03;
  vec3 upV = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
  normal = normalize(normal + upV * sl);
}
`;
const FROND_SWAY = /* glsl */ `
{
  vec3 fip = modelMatrix[3].xyz;
  #ifdef USE_INSTANCING
    fip += (modelMatrix * vec4(instanceMatrix[3].xyz, 0.0)).xyz;
  #endif
  float fph = dot(fip, vec3(0.31, 0.0, 0.17));
  vec3 fd = transformed - uCrown;
  float frr = length(fd);
  float fk = frr * frr * uFlutter;
  float w2 = sin(uTime * 2.6 + fph * 1.9 + frr * 1.1);
  float w3 = sin(uTime * 4.7 + fph * 0.7 + transformed.x * 1.7 + transformed.z * 1.9);
  transformed.y += (w2 * 0.6 + w3 * 0.3) * fk;
  transformed.x += w2 * fk * 0.3;
  transformed.z += w3 * fk * 0.25;
}
`;
const FROND_GLOW = /* glsl */ `
{
  vec3 Vd = normalize(vWPos - cameraPosition);
  float bk = pow(clamp(dot(Vd, uSunDir), 0.0, 1.0), 3.0);
  outgoingLight += diffuseColor.rgb * uSunCol * bk * uTransK;
  // (the reference's palms against the sunset: the leaflets' edges burning gold where the light comes through them, a warm
  // glow through the rest, the fronds' hearts dark)
  float edge = 1.0 - smoothstep(0.5, 0.85, diffuseColor.a);
  float side = pow(clamp(dot(Vd, uSunDir) * 0.5 + 0.5, 0.0, 1.0), 4.0);
  outgoingLight += vec3(1.0, 0.52, 0.18) * uSunCol * (edge * 0.9 + 0.1) * side * 0.5;
}
`;

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// where the palms stand: [x, z, which, turn, size]
function places() {
  const r = rng(77);
  const out = [];
  const nearCross = (z, pad) => !!crossAt(z, pad);
  // the promenade's row by the curb, and a second, sparser, by its railing
  for (let z = Z1 - 4; z > Z0 + 4; z -= 16 + r() * 6) {
    if (nearCross(z, 4)) continue;
    out.push([STREET_X1 + 1.5 + (r() - 0.5) * 0.3, z, Math.floor(r() * 2), r() * 6.28, 0.95 + r() * 0.15]);
  }
  for (let z = Z1 - 12; z > Z0 + 4; z -= 30 + r() * 18) {
    if (nearCross(z, 4)) continue;
    out.push([PROM_X1 - 1.4 + (r() - 0.5) * 0.3, z, 2 + Math.floor(r() * 2), r() * 6.28, 0.9 + r() * 0.2]);
  }
  // on the cafes' sidewalk by the curb, away from the corners
  for (let z = Z1 - 8; z > Z0 + 4; z -= 18 + r() * 6) {
    if (nearCross(z, 8)) continue;
    out.push([STREET_X0 - 0.95, z, Math.floor(r() * 4), r() * 6.28, 0.85 + r() * 0.2]);
  }
  // on the sand, a few, leaning toward the sea
  for (let z = Z1; z > Z0; z -= 26 + r() * 22) {
    const x = 24 + r() * 20;
    if (Math.abs(z - PIER.z) < PIER.half + 3) continue;
    out.push([x, z + (r() - 0.5) * 10, 2 + Math.floor(r() * 2), r() * 6.28, 0.75 + r() * 0.35]);
  }
  return out;
}

export function buildPalms(scene, gltf, info, tex, colliders) {
  if (!gltf) return { update() {} };
  const frondTex = tex.frond;
  frondTex.colorSpace = THREE.SRGBColorSpace;
  frondTex.flipY = false;
  frondTex.anisotropy = 4;
  frondTex.needsUpdate = true;
  const trunkMat = paint({
    vcol: true, ao: true, rough: 0.9, sway: { k: 0.0011, base: 0 }, colorCode: RING_COLOR, normalCode: RING_NORMAL, key: 'palm-trunk',
    // (in the reference the trunks against the sunset keep their bark: a warm light from the evening round them, its rings showing)
    finalCode: 'outgoingLight += diffuseColor.rgb * vec3(0.42, 0.3, 0.26);',
  });
  const meshes = {};
  gltf.scene.traverse((o) => {
    if (o.isMesh) meshes[o.name] = o;
  });
  // (the glTF names a mesh for its object; a mesh of several materials comes as a group of primitives)
  gltf.scene.traverse((o) => {
    if (o.isGroup || o.isObject3D) {
      if (!o.isMesh && /^palm\d_(trunk|fronds)$/.test(o.name)) o.traverse((c) => { if (c.isMesh) meshes[o.name + ':' + c.material.name] = c; });
    }
  });
  const list = places();
  // (by which palm, and in stretches of 90 m of the boulevard: a stretch out of sight is not drawn, nor its shadow)
  const CH = 90;
  const groups = new Map();
  for (const p of list) {
    const key = (p[2] % info.length) + ':' + Math.floor(p[1] / CH);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(p);
  }
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pos = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const out = [];
  // (each palm: where it is drawn - which instanced meshes, which instance - so that it can be rubbed out or felled)
  const where = list.map(() => []);
  const idxOf = new Map(list.map((p, i) => [p, i]));
  const frondMats = info.map((pi) => paint({
      vcol: true, ao: true, map: frondTex, alphaTest: 0.45, side: THREE.DoubleSide, rough: 0.7, env: 0.6,
      sway: { k: 0.0011, base: 0 }, vertCode: FROND_SWAY, finalCode: FROND_GLOW,
      uniforms: { uCrown: { value: new THREE.Vector3(...pi.crown) }, uFlutter: { value: 0.006 }, uTransK: { value: 1.6 } },
      vertHead: 'uniform vec3 uCrown;\nuniform float uFlutter;\n', fragHead: 'uniform float uTransK;\n', key: 'palm-frond',
  }));
  for (const [key, ps] of groups) {
    const i = +key.split(':')[0];
    for (const [part, mat] of [['trunk', trunkMat], ['fronds', frondMats[i]]]) {
      const src = meshes[`palm${i}_${part}`];
      if (!src) continue;
      const geo = src.geometry;
      decode(geo, () => PALM);
      if (!geo.boundingSphere) geo.computeBoundingSphere();
      const im = new THREE.InstancedMesh(geo, mat, ps.length);
      ps.forEach((pp, k) => {
        const [x, z, , turn, s] = pp;
        const y = x > PROM_X1 ? beachHeight(x, z) - 0.05 : 0.1;
        q.setFromAxisAngle(up, turn);
        sc.set(s, s, s);
        pos.set(x, y, z);
        m4.compose(pos, q, sc);
        im.setMatrixAt(k, m4);
        where[idxOf.get(pp)].push({ im, k, part, m: m4.clone(), mat });
      });
      im.instanceMatrix.needsUpdate = true;
      im.castShadow = true;
      im.receiveShadow = true;
      im.layers.enable(MIRROR_LAYER);
      im.computeBoundingSphere();
      im.frustumCulled = true;
      scene.add(im);
      out.push(im);
    }
  }
  const cols = list.map(([x, z]) => {
    const c = { x, z, r: 0.35 };
    colliders.push(c);
    return c;
  });

  // ---- what the drawing does to a palm: picked by a ray, rubbed out, or cut through - it falls
  const gone = new Uint8Array(list.length);
  const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
  const hide = (i) => {
    for (const w of where[i]) {
      w.im.setMatrixAt(w.k, ZERO);
      w.im.instanceMatrix.needsUpdate = true;
    }
    const c = colliders.indexOf(cols[i]);
    if (c >= 0) colliders.splice(c, 1);
    gone[i] = 1;
  };
  const heightOf = (i) => (info[list[i][2] % info.length].H || 10) * list[i][4];
  const _b = new THREE.Box3(), _h = new THREE.Vector3();
  const falling = [];
  const _t1 = new THREE.Matrix4(), _r = new THREE.Matrix4(), _t2 = new THREE.Matrix4();
  const api = {
    meshes: out,
    count: list.length,
    pick(ray) {
      let best = null;
      for (let i = 0; i < list.length; i++) {
        if (gone[i]) continue;
        const [x, z] = list[i];
        const H = heightOf(i);
        // (the trunk, and the crown round its top)
        for (const [r, y0, y1] of [[0.45, 0, H - 1.5], [2.6, H - 2.2, H + 1.2]]) {
          _b.min.set(x - r, y0, z - r);
          _b.max.set(x + r, y1, z + r);
          const t = ray.intersectBox(_b, _h);
          if (!t) continue;
          const d = ray.origin.distanceTo(_h);
          if (!best || d < best.dist) best = { kind: 'palm', i, dist: d, point: _h.clone() };
        }
      }
      return best;
    },
    // the palms standing within R of a point
    near(x, z, R) {
      const out = [];
      for (let i = 0; i < list.length; i++) {
        if (gone[i]) continue;
        const dx = list[i][0] - x, dz = list[i][1] - z;
        if (dx * dx + dz * dz < R * R) out.push(i);
      }
      return out;
    },
    erase(hit, fx) {
      const i = hit.i;
      if (gone[i]) return false;
      const [x, z] = list[i];
      const H = heightOf(i);
      hide(i);
      if (fx) {
        for (let k = 0; k < 10; k++) fx.dust(x, Math.random() * H, z, 1.6, 1, [0.86, 0.8, 0.78], 2);
        fx.debris(x, H - 1, z, 14, [0.3, 0.45, 0.22], 0.14, 3, 5);
      }
      return true;
    },
    // cut: it falls, away from where the cut was seen from, from the height of the cut
    cut(hit, n, d, fx, cam) {
      const i = hit.i;
      if (gone[i]) return false;
      const [x, z] = list[i];
      const H = heightOf(i);
      const ws = where[i];
      hide(i);
      // (the felled palm: a one-palm copy of its meshes, same materials, the same programs)
      const g = new THREE.Group();
      g.matrixAutoUpdate = false;
      for (const w of ws) {
        const im = new THREE.InstancedMesh(w.im.geometry, w.im.material, 1);
        im.setMatrixAt(0, w.m);
        im.userData.m0 = w.m;
        im.castShadow = true;
        im.receiveShadow = true;
        im.frustumCulled = false;
        im.matrixAutoUpdate = false;
        g.add(im);
      }
      scene.add(g);
      const away = new THREE.Vector3(x - (cam ? cam.position.x : x - 1), 0, z - (cam ? cam.position.z : z)).normalize();
      if (!(away.lengthSq() > 0)) away.set(1, 0, 0);
      // (by the houses it does not fall into them: into the street)
      if (x < STREET_X0 && away.x < 0) away.x = -away.x;
      const axis = new THREE.Vector3().crossVectors(up, away).normalize();
      const pivot = new THREE.Vector3(x, Math.max(0.3, Math.min(H * 0.7, hit.point.y)), z);
      falling.push({ g, axis, pivot, th: 0.03, w: 0.15, H, t: 0, landed: false, x, z, fx });
      if (fx) fx.sparks(x, pivot.y, z, 10, [1.0, 0.8, 0.45], 3, 0.6, 0.08);
      return true;
    },
    update(dt) {
      for (let k = falling.length - 1; k >= 0; k--) {
        const f = falling[k];
        f.t += dt;
        if (!f.landed) {
          const lever = Math.max(1.5, (f.H - f.pivot.y) * 0.6);
          f.w += (9.8 / lever) * Math.sin(f.th + 0.1) * dt;
          f.th += f.w * dt;
          // (its top reaches the ground: the crown's height over the pivot, turned)
          const topY = f.pivot.y + (f.H - f.pivot.y) * Math.cos(f.th);
          if (f.th > 1.5 || topY < 1.0) {
            f.landed = true;
            f.t = 0;
            const tip = new THREE.Vector3(0, f.H - f.pivot.y, 0).applyAxisAngle(f.axis, f.th).add(f.pivot);
            if (f.fx) {
              f.fx.dust(tip.x, 0.5, tip.z, 3.5, 18, [0.62, 0.56, 0.5], 2.5);
              f.fx.debris(tip.x, 0.6, tip.z, 16, [0.32, 0.46, 0.2], 0.16, 4, 8);
              f.fx.addShake(0.25);
            }
            if (api.onFall) api.onFall(tip, f);
          }
        } else if (f.t > 2.2) {
          // (lying there a while, then the paper takes it back)
          const s = Math.max(0, 1 - (f.t - 2.2) / 0.8);
          // (shrunk where it lies: about its own foot, in its instance)
          _t2.makeScale(s, s, s);
          for (const im of f.g.children) {
            im.setMatrixAt(0, _r.multiplyMatrices(im.userData.m0, _t2));
            im.instanceMatrix.needsUpdate = true;
          }
          if (s <= 0) {
            scene.remove(f.g);
            for (const im of f.g.children) im.dispose();
            falling.splice(k, 1);
            continue;
          }
        }
        _t1.makeTranslation(f.pivot.x, f.pivot.y, f.pivot.z);
        _r.makeRotationAxis(f.axis, f.th);
        f.g.matrix.copy(_t1).multiply(_r).multiply(_t2.makeTranslation(-f.pivot.x, -f.pivot.y, -f.pivot.z));
        f.g.matrixWorldNeedsUpdate = true;
        for (const im of f.g.children) {
          im.updateMatrix();
          im.matrixWorldNeedsUpdate = true;
        }
      }
    },
  };
  return api;
}
