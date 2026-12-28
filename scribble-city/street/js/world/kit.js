// The models made in Blender (tools/street/*.py) put to work: each vertex carries in its one colour the light its corner keeps
// (red), its paint slot (green) and its lot (blue); here those become the _ao the materials read and the colour from each
// lot's palette, and each of Blender's materials becomes one of ours.
import * as THREE from 'three';
import { paint, physical, U } from '../render/mats.js';
import { MIRROR_LAYER } from '../render/mirror.js';

const C = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);
const hex = (h) => new THREE.Color(h);

// slots: 0 wall, 1 trim (the carved stone), 2 accent (shutters), 3 base, 4 window frames, 5 awning, 6 awning's trim, 7 iron,
// 8 neon A, 9 neon B, 10 fascia board, 11 glass, 12 roof (zinc), 13 the shopfronts' wood, 14 the names' gilt, 15 the stone's
// joints, 16 the lanterns' glow, 17 leaves, 18 terracotta, 19 the flowers (their picture's own colour)
const PINK = C(1.0, 0.22, 0.62), CYAN = C(0.2, 0.9, 1.0), LAV = C(0.62, 0.42, 1.0), ORANGE = C(1.0, 0.58, 0.18);
const GOLD = C(1.0, 0.78, 0.42), WARM = C(1.0, 0.9, 0.72);
function pal(o) {
  return {
    0: o.wall, 1: o.trim, 2: o.shut, 3: o.base || C(0.42, 0.38, 0.37), 4: o.frame, 5: o.awn, 6: o.awn2, 7: C(0.07, 0.07, 0.08),
    8: o.neonA || PINK, 9: o.neonB || CYAN, 10: o.board, 11: C(0.2, 0.2, 0.25), 12: C(0.4, 0.43, 0.48), 13: o.wood,
    14: o.letters || GOLD, 15: o.joint || o.wall.clone().multiplyScalar(0.72), 16: C(1.0, 0.68, 0.36), 17: C(0.2, 0.36, 0.16),
    18: C(0.64, 0.32, 0.22), 19: C(1, 1, 1),
  };
}
export const PALETTES = {
  cream: pal({ wall: C(0.8, 0.71, 0.6), trim: C(0.9, 0.84, 0.75), shut: C(0.22, 0.34, 0.3), frame: C(0.93, 0.91, 0.86),
    awn: C(0.45, 0.08, 0.24), awn2: C(0.92, 0.78, 0.62), board: C(0.08, 0.16, 0.13), wood: C(0.13, 0.22, 0.17) }),
  ochre: pal({ wall: C(0.8, 0.57, 0.33), trim: C(0.93, 0.87, 0.75), shut: C(0.14, 0.33, 0.36), frame: C(0.95, 0.93, 0.9),
    awn: C(0.36, 0.1, 0.33), awn2: C(0.96, 0.84, 0.66), board: C(0.28, 0.1, 0.08), wood: C(0.3, 0.15, 0.09), neonA: ORANGE }),
  brick: pal({ wall: C(0.56, 0.27, 0.2), trim: C(0.86, 0.81, 0.74), shut: C(0.2, 0.22, 0.25), frame: C(0.09, 0.09, 0.1),
    awn: C(0.1, 0.27, 0.3), awn2: C(0.9, 0.84, 0.72), board: C(0.05, 0.05, 0.06), wood: C(0.07, 0.07, 0.08), joint: C(0.42, 0.19, 0.15), neonA: LAV }),
  rose: pal({ wall: C(0.78, 0.52, 0.52), trim: C(0.95, 0.9, 0.85), shut: C(0.3, 0.42, 0.5), frame: C(0.96, 0.95, 0.92),
    awn: C(0.52, 0.11, 0.32), awn2: C(0.98, 0.86, 0.84), board: C(0.16, 0.1, 0.2), wood: C(0.2, 0.13, 0.24), letters: WARM }),
  terra: pal({ wall: C(0.7, 0.4, 0.3), trim: C(0.92, 0.85, 0.72), shut: C(0.2, 0.32, 0.2), frame: C(0.94, 0.9, 0.82),
    awn: C(0.4, 0.07, 0.26), awn2: C(0.96, 0.72, 0.84), board: C(0.22, 0.1, 0.07), wood: C(0.24, 0.12, 0.08) }),
  stone: pal({ wall: C(0.64, 0.58, 0.53), trim: C(0.82, 0.78, 0.71), shut: C(0.28, 0.2, 0.18), frame: C(0.13, 0.1, 0.09),
    awn: C(0.42, 0.1, 0.38), awn2: C(0.95, 0.62, 0.84), board: C(0.08, 0.06, 0.06), wood: C(0.15, 0.09, 0.07) }),
  grey: pal({ wall: C(0.6, 0.6, 0.63), trim: C(0.85, 0.85, 0.85), shut: C(0.17, 0.23, 0.32), frame: C(0.92, 0.92, 0.92),
    awn: C(0.1, 0.17, 0.32), awn2: C(0.86, 0.8, 0.7), board: C(0.09, 0.11, 0.18), wood: C(0.1, 0.12, 0.18), neonA: CYAN, neonB: PINK }),
};
PALETTES.mint = PALETTES.cream;

// the flowers' own light: the bracts glow magenta in the dusk, the sun through them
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
  float occ = mix(0.12, 1.0, pow(clamp(vAO, 0.0, 1.0), 1.6));
#else
  float occ = 1.0;
#endif
  outgoingLight += diffuseColor.rgb * mix(vec3(0.1, 0.035, 0.09), vec3(1.1, 0.26, 1.3), pink) * (0.1 + 2.0 * lift * lift) * occ;
  outgoingLight *= mix(1.0, 0.55 + 0.7 * lift, pink);
  // (and as saturated as the reference's: the lamps' orange does not wash them out)
  float L = dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722));
  outgoingLight = mix(outgoingLight, max(mix(vec3(L), outgoingLight, 1.3), vec3(0.0)), pink);
}
`;

let MATS = null;
function mats(tex) {
  if (MATS) return MATS;
  const win = tex.windows;
  win.colorSpace = THREE.SRGBColorSpace;
  win.flipY = false;
  win.anisotropy = 8;
  win.needsUpdate = true;
  MATS = {
    paint: paint({ vcol: true, ao: true, rough: 0.86, key: 'kit-paint' }),
    gloss: paint({ vcol: true, ao: true, rough: 0.34, env: 0.9, brush: false, key: 'kit-gloss' }),
    metal: paint({ vcol: true, ao: true, rough: 0.3, metal: 0.75, brush: false, key: 'kit-metal' }),
    fabric: paint({ vcol: true, ao: true, rough: 0.92, side: THREE.DoubleSide, key: 'kit-fabric' }),
    glass: physical({
      color: C(0.05, 0.05, 0.07), rough: 0.05, ao: true, emissive: new THREE.Color(1, 1, 1), emissiveMap: win,
      emissiveK: 1.35, env: 0.16, room: true, key: 'kit-glass',
    }),
    neon: neonMat(),
    petal: null,
  };
  const bou = tex.bougainW;
  if (bou) {
    bou.colorSpace = THREE.SRGBColorSpace;
    bou.flipY = false;
    bou.anisotropy = 4;
    bou.needsUpdate = true;
    MATS.petal = paint({ vcol: true, ao: true, map: bou, color: new THREE.Color(1.0, 0.78, 1.55), alphaTest: 0.48, side: THREE.DoubleSide, rough: 0.72, finalCode: LEAF_GLOW, key: 'kit-petal' });
  }
  return MATS;
}

// light itself: the colour of the tube, bright enough for the bloom, in the evening's haze like everything else
export function neonMat(k = 3.2) {
  const m = new THREE.ShaderMaterial({
    uniforms: { uK: { value: k }, uFogCool: U.uFogCool, uFogWarm: U.uFogWarm, uFogK: U.uFogK, uSunDir: U.uSunDir },
    vertexShader: /* glsl */ `
      attribute vec3 color;
      varying vec3 vCol;
      varying vec3 vW;
      #include <common>
      void main() {
        vCol = color;
        vec4 w = modelMatrix * vec4(position, 1.0);
        #ifdef USE_INSTANCING
          w = modelMatrix * instanceMatrix * vec4(position, 1.0);
        #endif
        vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uK;
      uniform vec3 uFogCool, uFogWarm, uSunDir;
      uniform float uFogK;
      varying vec3 vCol;
      varying vec3 vW;
      void main() {
        vec3 c = vCol * uK;
        float dist = length(vW - cameraPosition);
        float f = 1.0 - exp(-dist * uFogK * 0.7);
        vec3 dir = (vW - cameraPosition) / dist;
        float sa = pow(clamp(dot(dir, uSunDir), 0.0, 1.0), 5.0);
        c = mix(c, mix(uFogCool, uFogWarm, sa), clamp(f, 0.0, 1.0));
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  return m;
}

// the vertex colour read and replaced: the corner's light into _ao, the slot and the lot into the palette's colour
export function decode(geo, palettes) {
  const col = geo.attributes.color;
  if (!col || geo.attributes._ao) return;
  const n = col.count;
  const ao = new Float32Array(n);
  const rgb = new Float32Array(n * 3);
  // (each corner's house kept: a house can be taken out of the merged mesh - world/edit.js)
  const lots = new Uint8Array(n);
  const c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    ao[i] = col.getX(i);
    const slot = Math.round(col.getY(i) * 255);
    const lot = Math.round(col.getZ(i) * 255);
    lots[i] = lot;
    const p = palettes(lot);
    c.copy(p[slot] || p[0]);
    // (the colours are given in sRGB: Color keeps them linear inside)
    rgb[i * 3] = c.r;
    rgb[i * 3 + 1] = c.g;
    rgb[i * 3 + 2] = c.b;
  }
  geo.setAttribute('_ao', new THREE.BufferAttribute(ao, 1));
  geo.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
  geo.userData.lot = lots;
}

// a model from Blender, its meshes given our materials, the corners' light and the palette
export function kitMats(tex) {
  return mats(tex);
}

export function adopt(root, tex, palettes, opts = {}) {
  const M = mats(tex);
  const meshes = [];
  root.traverse((o) => {
    if (!o.isMesh) return;
    const name = (o.material && o.material.name) || 'paint';
    decode(o.geometry, palettes);
    const m = (opts.mats && opts.mats[name]) || M[name] || M.paint;
    o.material = m;
    o.castShadow = opts.cast !== false && name !== 'neon' && name !== 'glass';
    o.receiveShadow = name !== 'neon';
    o.layers.enable(MIRROR_LAYER);
    o.matrixAutoUpdate = false;
    o.updateMatrix();
    meshes.push(o);
  });
  root.updateMatrixWorld(true);
  return meshes;
}
