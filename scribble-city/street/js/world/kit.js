// The models made in Blender (tools/street/*.py) put to work: each vertex carries in its one colour the light its corner keeps
// (red), its paint slot (green) and its lot (blue); here those become the _ao the materials read and the colour from each
// lot's palette, and each of Blender's materials becomes one of ours.
import * as THREE from 'three';
import { paint, physical, U } from '../render/mats.js';
import { MIRROR_LAYER } from '../render/mirror.js';

const C = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);
const hex = (h) => new THREE.Color(h);

// slots: 0 wall, 1 trim, 2 accent, 3 base, 4 frame, 5 awning A, 6 awning B, 7 metal, 8 neon A, 9 neon B, 10 sign board,
// 11 glass, 12 roof, 13 door, 14 letters, 15 relief
const WHITE = C(0.97, 0.95, 0.92);
function pal(wall, trim, accent, awnA, awnB, neonA, neonB, letters, extra = {}) {
  return Object.assign({
    0: wall, 1: trim, 2: accent, 3: C(0.62, 0.55, 0.58), 4: WHITE, 5: awnA, 6: awnB, 7: C(0.9, 0.92, 0.94),
    8: neonA, 9: neonB, 10: C(0.12, 0.09, 0.16), 11: C(0.2, 0.2, 0.25), 12: C(0.55, 0.52, 0.55), 13: C(0.3, 0.2, 0.18),
    14: letters, 15: trim,
  }, extra);
}
const PINK = C(1.0, 0.22, 0.62), CYAN = C(0.2, 0.9, 1.0), LAV = C(0.62, 0.42, 1.0), ORANGE = C(1.0, 0.58, 0.18);
const MINTN = C(0.3, 1.0, 0.62), GOLD = C(1.0, 0.8, 0.35);
export const PALETTES = {
  // the game's first street (v5/js/world/first.js)
  sunset: pal(C(0.66, 0.42, 0.46), C(1, 0.95, 0.9), C(0.18, 0.72, 0.72), C(0.66, 0.16, 0.44), C(0.56, 0.12, 0.38), PINK, CYAN, PINK),
  bay: pal(C(0.4, 0.56, 0.56), C(0.98, 0.96, 0.92), C(0.98, 0.45, 0.55), C(0.42, 0.2, 0.56), C(0.34, 0.15, 0.48), CYAN, PINK, CYAN),
  tacos: pal(C(0.76, 0.62, 0.42), C(0.98, 0.5, 0.42), C(0.45, 0.32, 0.72), C(0.45, 0.32, 0.72), C(0.36, 0.24, 0.6), ORANGE, LAV, ORANGE),
  palms: pal(C(0.72, 0.68, 0.7), C(0.66, 0.55, 0.92), C(0.3, 0.75, 0.6), C(0.12, 0.38, 0.44), C(0.09, 0.3, 0.36), PINK, LAV, PINK),
  neonbar: pal(C(0.7, 0.48, 0.42), C(0.32, 0.72, 0.78), C(0.95, 0.3, 0.4), C(0.6, 0.14, 0.36), C(0.5, 0.1, 0.3), LAV, PINK, LAV),
  // the rest of the boulevard
  mint: pal(C(0.46, 0.6, 0.55), WHITE, C(1.0, 0.55, 0.62), C(0.42, 0.2, 0.56), C(0.34, 0.15, 0.48), PINK, MINTN, PINK),
  lemon: pal(C(0.78, 0.7, 0.48), C(0.36, 0.7, 0.86), C(1.0, 0.55, 0.4), C(0.66, 0.16, 0.44), C(0.56, 0.12, 0.38), CYAN, ORANGE, CYAN),
  lilac: pal(C(0.58, 0.5, 0.68), WHITE, C(0.3, 0.8, 0.78), C(0.34, 0.16, 0.5), C(0.27, 0.12, 0.42), LAV, CYAN, PINK),
  coral: pal(C(0.72, 0.46, 0.44), C(1.0, 0.97, 0.92), C(0.2, 0.62, 0.7), C(0.12, 0.38, 0.44), C(0.09, 0.3, 0.36), PINK, GOLD, GOLD),
  peach: pal(C(0.76, 0.6, 0.5), C(0.95, 0.45, 0.55), C(0.3, 0.7, 0.75), C(0.6, 0.14, 0.36), C(0.5, 0.1, 0.3), ORANGE, PINK, PINK),
  sky: pal(C(0.5, 0.58, 0.7), WHITE, C(1.0, 0.62, 0.42), C(0.42, 0.2, 0.56), C(0.34, 0.15, 0.48), CYAN, ORANGE, ORANGE),
};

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
      emissiveK: 1.25, env: 1.0, room: true, key: 'kit-glass',
    }),
    neon: neonMat(),
  };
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
  const c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    ao[i] = col.getX(i);
    const slot = Math.round(col.getY(i) * 255);
    const lot = Math.round(col.getZ(i) * 255);
    const p = palettes(lot);
    c.copy(p[slot] || p[0]);
    // (the colours are given in sRGB: Color keeps them linear inside)
    rgb[i * 3] = c.r;
    rgb[i * 3 + 1] = c.g;
    rgb[i * 3 + 2] = c.b;
  }
  geo.setAttribute('_ao', new THREE.BufferAttribute(ao, 1));
  geo.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
}

// a model from Blender, its meshes given our materials, the corners' light and the palette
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
