// The city at the boulevard's far end, as in the owner's reference picture: the hotels' row going on into the haze, and past it
// the towers of downtown standing round the street's vanishing point, the sun setting beside them - their windows lit, a few
// crowned with neon, all of it violet in the evening's haze and gold where the sun is behind. One mesh, its windows drawn by the
// shader (no textures): cheap enough to be in the wet street's reflection too.
import * as THREE from 'three';
import { U } from '../render/mats.js';
import { MIRROR_LAYER } from '../render/mirror.js';
import { WALK_X0, Z0 } from './layout.js';

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const VERT = /* glsl */ `
attribute vec2 aFace;
attribute vec4 aInfo;
varying vec2 vFace;
varying vec4 vInfo;
varying vec3 vW;
varying vec3 vN;
void main() {
  vFace = aFace;
  vInfo = aInfo;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  vN = normal;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const FRAG = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uFogCool;
uniform vec3 uFogWarm;
uniform float uTime;
varying vec2 vFace;
varying vec4 vInfo;
varying vec3 vW;
varying vec3 vN;
float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  float seed = vInfo.x, kind = vInfo.y, top = vInfo.z, tint = vInfo.w;
  vec3 dv = vW - cameraPosition;
  float dist = length(dv);
  vec3 dir = dv / dist;
  // the wall: deep violet in the shade, a little lighter lower down where the haze lies; the old row along the boulevard keeps a
  // little of its pastel
  float hy = clamp(vW.y / max(top, 1.0), 0.0, 1.0);
  vec3 wall = mix(vec3(0.075, 0.06, 0.16), vec3(0.12, 0.08, 0.2), 1.0 - hy);
  vec3 pastel = 0.5 + 0.5 * cos(6.2832 * (tint + vec3(0.0, 0.33, 0.67)));
  wall = mix(wall, wall * 1.4 + pastel * 0.05, step(0.5, kind) * step(kind, 1.5));
  // the sun's light along the faces turned toward it, and its edge on the faces at the side
  float ndl = dot(vN, uSunDir);
  wall += uSunCol * 0.25 * clamp(ndl, 0.0, 1.0);
  // the windows: a grid on every face, about a third of them lit, warm; when a window is less than a pixel, its average
  vec2 cs = kind < 0.5 ? vec2(3.2, 3.6) : vec2(4.0, 3.4);
  vec2 cell = vFace / cs;
  vec2 fw = fwidth(cell);
  float detail = clamp(1.6 - max(fw.x, fw.y) * 2.2, 0.0, 1.0);
  vec2 id = floor(cell);
  vec2 f = fract(cell);
  float rnd = h21(id + seed * 13.1);
  float litFrac = kind < 0.5 ? 0.26 : 0.4;
  float lit = step(rnd, litFrac);
  // (whole floors lit together now and then, as offices are)
  lit = max(lit, step(h21(vec2(id.y, seed)), 0.07));
  vec2 m = smoothstep(vec2(0.18) - fw, vec2(0.18) + fw, f) * (1.0 - smoothstep(vec2(0.82) - fw, vec2(0.82) + fw, f));
  float win = m.x * m.y;
  vec3 warm = mix(vec3(1.0, 0.62, 0.32), vec3(1.0, 0.82, 0.55), h21(id * 1.7 + seed));
  vec3 litC = warm * mix(1.4, 2.6, h21(id + 3.3));
  vec3 darkC = vec3(0.1, 0.09, 0.2);
  vec3 winC = mix(darkC, litC, lit) * win;
  vec3 avgC = mix(darkC, warm * 2.0, litFrac + 0.04) * 0.12;
  // (no windows on the roof, nor right at the bottom where the shops would be)
  float face = step(0.5, abs(vN.y)) < 0.5 ? 1.0 : 0.0;
  vec3 c = wall + mix(avgC, winC, detail) * face;
  // a neon band round the top of some
  float crown = step(0.78, h21(vec2(seed, 7.7)));
  float band = smoothstep(top - 6.0, top - 5.0, vW.y) * (1.0 - smoothstep(top - 3.5, top - 2.5, vW.y));
  vec3 neon = mix(vec3(1.0, 0.25, 0.7), vec3(0.3, 0.85, 1.0), step(0.5, h21(vec2(seed, 2.2))));
  c += neon * band * crown * face * 2.2;
  // the haze: violet away from the sun, gold toward it; thicker low down
  float hk = exp(-max(vW.y, 0.0) * 0.006);
  float fog = 1.0 - exp(-dist * 0.0005 * hk);
  float sa = pow(clamp(dot(dir, uSunDir), 0.0, 1.0), 60.0);
  // (darker than the sky behind them: the towers stand against it, as in the reference)
  vec3 fc = mix(vec3(0.07, 0.045, 0.16), vec3(0.32, 0.14, 0.16), sa);
  c = mix(c, fc, clamp(fog, 0.0, 0.75));
  // (far off, the picture shows these as they are, not through the film, which would have darkened them: darker here)
  gl_FragColor = vec4(c * 0.6, 1.0);
}`;

export function buildSkyline(scene) {
  const r = rng(4242);
  const boxes = [];
  // (x0, x1, z0, z1, height, kind: 0 tower, 1 the boulevard's old row)
  // the boulevard's row going on past the trial's last hotel, into the haze (low: the towers rise over it)
  for (let z = Z0 - 6; z > -1250;) {
    const len = 18 + r() * 26;
    const h = 12 + r() * 22 + (z < -800 ? r() * 16 : 0);
    const back = r() < 0.3 ? 4 + r() * 8 : 0;
    boxes.push([WALK_X0 - 22 - back - r() * 10, WALK_X0 - back, z - len, z, h, 1]);
    z -= len + (r() < 0.25 ? 6 + r() * 10 : 0.5);
  }
  const tower = (x, z, w, d, h) => {
    boxes.push([x - w / 2, x + w / 2, z - d / 2, z + d / 2, h, 0]);
    // (a narrower tier on top of some, a third on a few)
    if (r() < 0.5) {
      const k = 0.55 + r() * 0.25, h2 = h + 12 + r() * 45;
      boxes.push([x - (w * k) / 2, x + (w * k) / 2, z - (d * k) / 2, z + (d * k) / 2, h2, 0, h]);
      if (r() < 0.35) {
        const k2 = k * (0.5 + r() * 0.2), h3 = h2 + 10 + r() * 30;
        boxes.push([x - (w * k2) / 2, x + (w * k2) / 2, z - (d * k2) / 2, z + (d * k2) / 2, h3, 0, h2]);
      }
    }
  };
  // downtown, round the street's vanishing point: the tallest right beside the street's line on the hotels' side (the road
  // itself, x -14..24, kept clear all the way to the horizon)
  for (let i = 0; i < 30; i++) {
    const w = 22 + r() * 30, d = 22 + r() * 30;
    const x = -16 - w / 2 - Math.pow(r(), 1.3) * 130;
    const z = -900 - r() * 1200;
    const near = Math.exp(-Math.pow((x + 30) / 70, 2));
    tower(x, z, w, d, 80 + r() * 100 + near * (80 + r() * 140));
  }
  // (the reference's downtown is near: a crowd of tall towers right where the street ends, both sides of its line, the sun among
  // them - closer than the rest, so they stand big over the boulevard's end)
  for (let i = 0; i < 16; i++) {
    const w = 20 + r() * 22, d = 20 + r() * 22;
    const left = i % 3 !== 2;
    const x = left ? -18 - w / 2 - Math.pow(r(), 1.6) * 70 : 28 + w / 2 + Math.pow(r(), 1.6) * 60;
    const z = -640 - r() * 420;
    tower(x, z, w, d, 110 + r() * 90 + (left ? r() * 120 : r() * 60));
  }
  for (let i = 0; i < 40; i++) {
    const w = 18 + r() * 34, d = 18 + r() * 34;
    const x = -150 - Math.pow(r(), 0.8) * 320;
    tower(x, -820 - r() * 900, w, d, 50 + r() * 140);
  }
  // beyond the beach, where the bay turns: the other side of the street's end
  for (let i = 0; i < 22; i++) {
    const w = 20 + r() * 30, d = 20 + r() * 30;
    const x = 26 + w / 2 + Math.pow(r(), 1.2) * 160;
    tower(x, -1150 - r() * 1100, w, d, 60 + r() * 150);
  }
  // across the bay: lower, further, hazier
  for (let i = 0; i < 26; i++) {
    const w = 20 + r() * 40, d = 20 + r() * 40;
    tower(200 + r() * 300, -1500 - r() * 900, w, d, 30 + r() * 100);
  }
  // a few spires and masts
  const masts = [];
  for (const b of boxes) if (b[5] === 0 && b[4] > 190 && r() < 0.6) masts.push(b);

  const pos = [], nrm = [], face = [], info = [], idx = [];
  let vi = 0;
  const quad = (a, b, c, d, n, fu0, fv0, fu1, fv1, inf) => {
    for (const [p, uv] of [[a, [fu0, fv0]], [b, [fu1, fv0]], [c, [fu1, fv1]], [d, [fu0, fv1]]]) {
      pos.push(...p);
      nrm.push(...n);
      face.push(...uv);
      info.push(...inf);
    }
    idx.push(vi, vi + 1, vi + 2, vi, vi + 2, vi + 3);
    vi += 4;
  };
  boxes.forEach((b, i) => {
    const [x0, x1, z0, z1, h, kind] = b;
    const y0 = b[6] !== undefined ? b[6] : 0;
    const inf = [r() * 100, kind, h, r()];
    // +z (toward the camera), -z, +x, -x, top
    quad([x0, y0, z1], [x1, y0, z1], [x1, h, z1], [x0, h, z1], [0, 0, 1], 0, y0, x1 - x0, h, inf);
    quad([x1, y0, z0], [x0, y0, z0], [x0, h, z0], [x1, h, z0], [0, 0, -1], 0, y0, x1 - x0, h, inf);
    quad([x1, y0, z1], [x1, y0, z0], [x1, h, z0], [x1, h, z1], [1, 0, 0], 0, y0, z1 - z0, h, inf);
    quad([x0, y0, z0], [x0, y0, z1], [x0, h, z1], [x0, h, z0], [-1, 0, 0], 0, y0, z1 - z0, h, inf);
    quad([x0, h, z1], [x1, h, z1], [x1, h, z0], [x0, h, z0], [0, 1, 0], 0, 0, 1, 1, inf);
  });
  for (const b of masts) {
    const cx = (b[0] + b[1]) / 2, cz = (b[2] + b[3]) / 2, h = b[4], mh = 30 + r() * 40, w = 1.2;
    const inf = [r() * 100, 2, h + mh, 0];
    const x0 = cx - w, x1 = cx + w, z0 = cz - w, z1 = cz + w;
    quad([x0, h, z1], [x1, h, z1], [x1, h + mh, z1], [x0, h + mh, z1], [0, 0, 1], 0, 0, 0.1, 0.1, inf);
    quad([x1, h, z1], [x1, h, z0], [x1, h + mh, z0], [x1, h + mh, z1], [1, 0, 0], 0, 0, 0.1, 0.1, inf);
    quad([x0, h, z0], [x0, h, z1], [x0, h + mh, z1], [x0, h + mh, z0], [-1, 0, 0], 0, 0, 0.1, 0.1, inf);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geo.setAttribute('aFace', new THREE.Float32BufferAttribute(face, 2));
  geo.setAttribute('aInfo', new THREE.Float32BufferAttribute(info, 4));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: { uSunDir: U.uSunDir, uSunCol: U.uSunCol, uFogCool: U.uFogCool, uFogWarm: U.uFogWarm, uTime: U.uTime },
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'skyline';
  mesh.layers.enable(MIRROR_LAYER);
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
  scene.add(mesh);
  return { mesh, update() {} };
}
