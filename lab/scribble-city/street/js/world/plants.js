// The palms (models/palms.glb from tools/street/bl_palms.py): four of them, each drawn many times over (instanced) along the
// promenade, at the hotels' curb, through the park and over the dunes. Their fronds sway from the crown and flutter at the tips,
// and glow where the evening shines through them.
import * as THREE from 'three';
import { paint, U } from '../render/mats.js';
import { MIRROR_LAYER } from '../render/mirror.js';
import { decode } from './kit.js';
import { CROSS, PROM_X1, STREET_X0, STREET_X1, Z0, Z1, beachHeight, crossAt } from './layout.js';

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
  // the promenade's double row, the boulevard's own
  for (let z = Z1 - 4; z > Z0 + 4; z -= 17 + r() * 6) {
    if (nearCross(z, 4)) continue;
    out.push([16.6 + (r() - 0.5) * 0.6, z, Math.floor(r() * 2), r() * 6.28, 0.95 + r() * 0.15]);
  }
  for (let z = Z1 - 10; z > Z0 + 4; z -= 38 + r() * 24) {
    if (nearCross(z, 4)) continue;
    out.push([20.2 + (r() - 0.5) * 0.6, z, 2 + Math.floor(r() * 2), r() * 6.28, 0.9 + r() * 0.2]);
  }
  // at the hotels' curb, between the parked cars, away from the corners
  for (let z = Z1 - 8; z > Z0 + 4; z -= 17 + r() * 5) {
    if (nearCross(z, 8)) continue;
    out.push([STREET_X0 - 1.1, z, Math.floor(r() * 4), r() * 6.28, 0.85 + r() * 0.2]);
  }
  // the park: in groups of two and three
  for (let z = Z1; z > Z0; z -= 34 + r() * 22) {
    const gx = 26 + r() * 15, gz = z + (r() - 0.5) * 8;
    const n = 1 + Math.floor(r() * 2);
    for (let k = 0; k < n; k++) out.push([gx + (r() - 0.5) * 5, gz + (r() - 0.5) * 5, Math.floor(r() * 4), r() * 6.28, 0.8 + r() * 0.35]);
  }
  // over the dunes, leaning toward the sea
  for (let z = Z1; z > Z0; z -= 20 + r() * 18) out.push([45 + r() * 18, z + (r() - 0.5) * 10, 2 + Math.floor(r() * 2), r() * 6.28, 0.75 + r() * 0.35]);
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
      ps.forEach(([x, z, , turn, s], k) => {
        const y = x > PROM_X1 ? beachHeight(x, z) - 0.05 : 0.1;
        q.setFromAxisAngle(up, turn);
        sc.set(s, s, s);
        pos.set(x, y, z);
        m4.compose(pos, q, sc);
        im.setMatrixAt(k, m4);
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
  for (const [x, z] of list) colliders.push({ x, z, r: 0.35 });
  return { meshes: out, count: list.length, update() {} };
}
