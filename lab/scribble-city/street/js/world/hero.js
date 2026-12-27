// The hero, Danny Cruz (models/hero.glb from tools/street/bl_hero.py), dressed as his character sheet has him: each vertex's
// slot becomes his colour (the navy field jacket, the linen shirt, the grey-brown trousers, the leather strap, his skin, his
// hair and beard), each of Blender's materials ours.
import * as THREE from 'three';
import { paint, physical } from '../render/mats.js';
import { MIRROR_LAYER } from '../render/mirror.js';
import { decode } from './kit.js';

const C = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);
// skin, lips, hair, brows, jacket, its edges, shirt, trousers (and their lighter fronts, darker pockets), belt, buckle, shoes,
// soles, the watch's strap and face, beard (and its thinner part), the shirt's cuffs, the strap and bag, the pockets' flaps,
// the hair's lighter streaks, the eyes' whites, the irises
const HERO = [C(0.8, 0.58, 0.45), C(0.66, 0.42, 0.37), C(0.25, 0.16, 0.1), C(0.15, 0.1, 0.07), C(0.27, 0.31, 0.44),
  C(0.18, 0.21, 0.3), C(0.93, 0.9, 0.82), C(0.46, 0.41, 0.36), C(0.5, 0.45, 0.39), C(0.38, 0.34, 0.3), C(0.42, 0.25, 0.13),
  C(0.86, 0.68, 0.34), C(0.18, 0.11, 0.07), C(0.08, 0.07, 0.06), C(0.13, 0.1, 0.08), C(0.82, 0.82, 0.84), C(0.24, 0.16, 0.11),
  C(0.52, 0.37, 0.29), C(0.95, 0.93, 0.86), C(0.55, 0.33, 0.17), C(0.22, 0.26, 0.37), C(0.42, 0.28, 0.17), C(0.88, 0.85, 0.8),
  C(0.2, 0.12, 0.07)];
const PAL = Object.fromEntries(HERO.map((c, i) => [i, c]));
// (the warm light of the cafes and lamps on his side toward the hotels, a little of the sky's violet from where the camera is)
const FILL = /* glsl */ `
{
  vec3 fV = normalize(cameraPosition - vWPos);
  vec3 fN = normalize(vWNrm);
  vec3 fL = normalize(vec3(-0.65, 0.45, 0.6));
  outgoingLight += diffuseColor.rgb * (vec3(1.0, 0.6, 0.34) * 0.55 * max(dot(fN, fL), 0.0) + vec3(0.45, 0.38, 0.85) * 0.16 * max(dot(fN, fV), 0.0));
}
`;

export function dressHero(gltf) {
  const M = {
    skin: paint({ vcol: true, ao: true, rough: 0.55, brush: false, finalCode: FILL, key: 'hero-skin' }),
    leather: physical({ vcol: true, ao: true, rough: 0.42, coat: 0.35, coatRough: 0.3, env: 0.9, finalCode: FILL, key: 'hero-leather' }),
    // (both sides: the jacket's open skirt shows its inside)
    cloth: paint({ vcol: true, ao: true, rough: 0.88, brush: false, side: THREE.DoubleSide, finalCode: FILL, key: 'hero-cloth' }),
    hair: paint({ vcol: true, ao: true, rough: 0.45, env: 0.6, brush: false, finalCode: FILL, key: 'hero-hair' }),
    gloss: physical({ vcol: true, ao: true, rough: 0.06, metal: 0.2, coat: 1.0, env: 1.3, key: 'hero-gloss' }),
  };
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    decode(o.geometry, () => PAL);
    const name = (o.material && o.material.name) || 'cloth';
    o.material = M[name] || M.cloth;
    o.castShadow = true;
    o.receiveShadow = true;
    // (a skinned body's box is its rest pose's; he is never so far out of it that he should vanish)
    o.frustumCulled = false;
    o.layers.enable(MIRROR_LAYER);
  });
  return gltf;
}
