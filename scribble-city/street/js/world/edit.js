// The street as a drawing that can be changed: a building rubbed out back to the paper under it, cut through with scissors along
// the line drawn (its top tips over into the street and breaks there), and whatever is drawn made real - its outline turned into a
// solid thing standing where it was drawn, a building with lit windows if it is drawn big, dropped from the sky if drawn there.
//
// The houses come from Blender merged, many to a mesh; each corner knows its house (its lot, in the colour's blue - kit.js keeps it).
// At load every mesh's triangles are sorted by lot, so a house's triangles are one run of the index: to take a house out, that run
// is copied to a mesh of its own (the same vertices, nothing copied but the index) and zeroed in the merged one. The house's own
// meshes are then drawn with the same materials and a little more: cut away by planes, rubbed away, and their insides - where a
// cut or a gap shows them - blank paper.
import * as THREE from 'three';
import { paint, physical, U } from '../render/mats.js';
import { MIRROR_LAYER } from '../render/mirror.js';
import { WALK_X0, CURB, Z0, Z1, groundHeight, OPEN, crossAt, blocked, PROM_X1, PIER } from './layout.js';
import { sfx } from '../core/sfx.js';

const UP = new THREE.Vector3(0, 1, 0);
const PAPER = new THREE.Color().setRGB(0.93, 0.9, 0.83, THREE.SRGBColorSpace);
const NOCUT = () => new THREE.Vector4(0, 0, 0, 1e9);

// ---- what is added to a material to be cut, rubbed out, and paper inside
const OPEN_VERT_HEAD = /* glsl */ `
uniform mat4 uRest;
varying vec3 vRest;
`;
const OPEN_VERT = /* glsl */ `
vRest = (uRest * vec4(transformed, 1.0)).xyz;
`;
const NOISE = /* glsl */ `
float oHash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
float oNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = mix(mix(oHash(i), oHash(i + vec3(1, 0, 0)), f.x), mix(oHash(i + vec3(0, 1, 0)), oHash(i + vec3(1, 1, 0)), f.x), f.y);
  float b = mix(mix(oHash(i + vec3(0, 0, 1)), oHash(i + vec3(1, 0, 1)), f.x), mix(oHash(i + vec3(0, 1, 1)), oHash(i + vec3(1, 1, 1)), f.x), f.y);
  return mix(a, b, f.z);
}
`;
const OPEN_FRAG_HEAD = /* glsl */ `
varying vec3 vRest;
uniform vec4 uCut0;
uniform vec4 uCut1;
uniform float uErase;
uniform vec2 uSpanY;
uniform float uCutGlow;
uniform vec3 uPaper;
float oEdge = 0.0;
` + NOISE;
// (in the colour's place: a cut away side is not drawn; a rubbed out part neither, the eraser going down from the top in a ragged
// edge, the colour going to pencil grey before it, and to the paper's white at its edge)
const OPEN_CUTS = /* glsl */ `
{
  if (dot(uCut0.xyz, vRest) > uCut0.w) discard;
  if (dot(uCut1.xyz, vRest) > uCut1.w) discard;
  if (uErase > 0.0) {
    float hN = clamp((vRest.y - uSpanY.x) / max(uSpanY.y - uSpanY.x, 1.0), 0.0, 1.0);
    float n = oNoise(vRest * 0.42) * 0.62 + oNoise(vRest * 1.9) * 0.38;
    float front = hN * 0.55 + n * 0.45;
    float thr = 1.0 - uErase * 1.3;
    if (front > thr) discard;
    oEdge = smoothstep(0.07, 0.0, thr - front);
  }
}
`;
const OPEN_DISCARD = OPEN_CUTS + /* glsl */ `
if (uErase > 0.0) {
  float g = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(g * 1.05), min(uErase * 2.5, 1.0) * 0.75);
}
`;
// (in the end: the inside of a house - the back of its walls - blank paper with the pencil's guide lines on it; the cut's line glowing
// a moment; the eraser's edge paper)
const OPEN_FINAL = /* glsl */ `
{
#ifndef NO_PAPER
  if (!gl_FrontFacing) {
    float s = (vRest.x * 0.8 + vRest.y * 1.3 + vRest.z * 0.55) * 1.4;
    float ln = 1.0 - smoothstep(0.0, 0.07, abs(fract(s) - 0.5));
    float s2 = (vRest.x * -0.6 + vRest.y * 0.9 + vRest.z * 1.1) * 0.37;
    float ln2 = 1.0 - smoothstep(0.0, 0.03, abs(fract(s2) - 0.5));
    outgoingLight = uPaper * (0.42 - 0.1 * ln - 0.12 * ln2);
  }
#endif
  float cd = min(abs(dot(uCut0.xyz, vRest) - uCut0.w), abs(dot(uCut1.xyz, vRest) - uCut1.w));
  outgoingLight += vec3(1.0, 0.75, 0.42) * uCutGlow * smoothstep(0.4, 0.0, cd) * 6.0;
  outgoingLight = mix(outgoingLight, uPaper * 1.1, oEdge * 0.9);
}
`;

// ---- a drawn thing's own: it is inked into the world from the ground up, a gold line where the ink is; drawn big it has floors and
// windows, half of them lit
const DRAWN_HEAD = /* glsl */ `
uniform float uBuild;
uniform vec3 uSize;
uniform float uWin;
uniform float uSeed;
uniform vec3 uInk;
uniform float uBall;
float dEdge = 0.0;
float dWin = 0.0;
float dLit = 0.0;
`;
const DRAWN_COLOR = /* glsl */ `
{
  vec3 fn = normalize(cross(dFdx(vRest), dFdy(vRest)));
  float bH = uBuild * (uSize.y + 2.5) - 1.0;
  float bn = oNoise(vRest * vec3(1.1, 0.5, 1.1) + 3.1) * 1.4;
  if (vRest.y > bH + bn) discard;
  dEdge = smoothstep(1.1, 0.0, (bH + bn) - vRest.y) * step(uBuild, 0.999);
  if (uBall > 0.5) {
    // (a ball: its seams drawn in ink - two round it one way, one the other, as a ball is drawn - so that it is seen to roll)
    float R = uSize.y * 0.5;
    vec3 bp = (vRest - vec3(0.0, R, 0.0)) / R;
    float lw = 0.035;
    float seam = 1.0 - smoothstep(lw * 0.5, lw, abs(bp.x));
    seam = max(seam, 1.0 - smoothstep(lw * 0.5, lw, abs(bp.y + 0.35 * sin(atan(bp.z, bp.x) * 2.0))));
    float shade = 0.92 + 0.08 * oNoise(vRest * (3.0 / max(R, 0.5)));
    diffuseColor.rgb = mix(diffuseColor.rgb * shade, vec3(0.06, 0.045, 0.07), seam * 0.85);
  }
  if (uWin > 0.5 && abs(fn.y) < 0.45) {
    float hx = abs(fn.z) > abs(fn.x) ? vRest.x : vRest.z;
    float fl = floor(vRest.y / 3.3);
    float cx = floor(hx / 2.6);
    vec2 cell = vec2(fract(hx / 2.6), fract(vRest.y / 3.3));
    float inW = fl < 0.5
      ? step(0.06, cell.x) * step(cell.x, 0.94) * step(0.12, cell.y) * step(cell.y, 0.78)
      : step(0.24, cell.x) * step(cell.x, 0.76) * step(0.27, cell.y) * step(cell.y, 0.8);
    float frame = fl < 0.5 ? 0.0 : (step(0.2, cell.x) * step(cell.x, 0.8) * step(0.23, cell.y) * step(cell.y, 0.84)) - inW;
    float hh = fract(sin(dot(vec3(fl, cx, uSeed), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
    dWin = inW;
    dLit = fl < 0.5 ? 1.0 : step(0.48, hh);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.25 + 0.08, frame);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.04, 0.04, 0.06), inW);
    // (a band at each floor, a cornice under the top, a darker base: drawn as a house is)
    float fy = fract(vRest.y / 3.3);
    float band = (1.0 - step(0.07, fy)) * step(3.0, vRest.y) * (1.0 - inW);
    float top = smoothstep(uSize.y - 1.1, uSize.y - 0.7, vRest.y) * (1.0 - smoothstep(uSize.y - 0.35, uSize.y - 0.2, vRest.y));
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.35 + 0.06, max(band * 0.8, top));
    diffuseColor.rgb *= 1.0 - (1.0 - smoothstep(0.0, 0.6, vRest.y)) * 0.35;
  }
}
`;
const DRAWN_FINAL = /* glsl */ `
{
  vec3 warm = mix(vec3(1.0, 0.72, 0.42), vec3(1.0, 0.86, 0.6), fract(uSeed * 3.7));
  // (lit windows warm, as the street's are - not white)
  outgoingLight = mix(outgoingLight, mix(outgoingLight * 0.5 + vec3(0.02, 0.025, 0.05), warm * vec3(1.5, 1.2, 0.95), dLit), dWin * float(gl_FrontFacing));
  outgoingLight += uInk * dEdge * 4.0;
}
`;

function openUniforms(rest) {
  return {
    uRest: { value: rest ? rest.clone() : new THREE.Matrix4() },
    uCut0: { value: NOCUT() },
    uCut1: { value: NOCUT() },
    uErase: { value: 0 },
    uSpanY: { value: new THREE.Vector2(0, 30) },
    uCutGlow: { value: 0 },
    uPaper: { value: PAPER },
  };
}

// a material the same as one of the street's, drawn so that it can be cut and rubbed out (its own uniforms: one house's)
function openVariant(src, uni) {
  if (src.isShaderMaterial) return openNeon(src, uni);
  const o = Object.assign({}, src.userData.opts || {});
  o.defines = [...(o.defines || []), 'OPENED'];
  // (leaves and awnings are two-sided already: their backs are not insides)
  if (src.side === THREE.DoubleSide) o.defines.push('NO_PAPER');
  o.uniforms = Object.assign({}, o.uniforms || {}, src.userData.own || {}, uni);
  o.vertHead = (o.vertHead || '') + OPEN_VERT_HEAD;
  o.vertCode = (o.vertCode || '') + OPEN_VERT;
  o.fragHead = (o.fragHead || '') + OPEN_FRAG_HEAD;
  o.colorCode = OPEN_DISCARD + (o.colorCode || '');
  o.finalCode = (o.finalCode || '') + OPEN_FINAL;
  o.side = THREE.DoubleSide;
  o.key = (o.key || 'm') + '-open';
  const m = src.userData.ctor === 'physical' ? physical(o) : paint(o);
  return m;
}

function openNeon(src, uni) {
  const m = new THREE.ShaderMaterial({
    uniforms: Object.assign({}, src.uniforms, uni),
    vertexShader: OPEN_VERT_HEAD + src.vertexShader.replace('vCol = color;', 'vCol = color;\n vRest = (uRest * vec4(position, 1.0)).xyz;'),
    fragmentShader: OPEN_FRAG_HEAD + src.fragmentShader.replace('void main() {', 'void main() {\n' + OPEN_CUTS),
  });
  return m;
}

// the shadow of a cut house: its depth drawn with the same cuts
function openDepth(uni) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uni);
    sh.vertexShader = OPEN_VERT_HEAD + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + OPEN_VERT);
    sh.fragmentShader = OPEN_FRAG_HEAD + sh.fragmentShader.replace('void main() {', 'void main() {\n' + OPEN_CUTS);
  };
  m.customProgramCacheKey = () => 'open-depth';
  return m;
}

// ---- the inside of the merged houses sorted: each house's triangles one run of the index
function sortByLot(geo) {
  const lot = geo.userData.lot;
  if (!lot || !geo.index) return null;
  const idx = geo.index.array;
  const nt = idx.length / 3;
  const counts = new Uint32Array(256);
  for (let t = 0; t < nt; t++) counts[lot[idx[t * 3]]]++;
  const start = new Uint32Array(256);
  let acc = 0;
  for (let l = 0; l < 256; l++) {
    start[l] = acc;
    acc += counts[l] * 3;
  }
  const out = new idx.constructor(idx.length);
  const fill = start.slice();
  for (let t = 0; t < nt; t++) {
    const l = lot[idx[t * 3]];
    const o = fill[l];
    out[o] = idx[t * 3];
    out[o + 1] = idx[t * 3 + 1];
    out[o + 2] = idx[t * 3 + 2];
    fill[l] += 3;
  }
  geo.setIndex(new THREE.BufferAttribute(out, 1));
  const ranges = new Map();
  for (let l = 0; l < 256; l++) if (counts[l]) ranges.set(l, [start[l], counts[l] * 3]);
  geo.userData.ranges = ranges;
  return ranges;
}

// ---- the party walls: each house's sides toward its neighbours (inside the row, never seen) - the blank wall a neighbour shows
// when the house beside it is gone
// (a house's side wall, hidden between it and the next one: seen once the next one is gone, and drawn as the rest of what is under
// the street's paint - pencil on paper, its edges outlined, its floors ruled, hatched where the light does not reach)
const PW_VERT_HEAD = /* glsl */ `
attribute vec4 pwUv;
attribute float pwNbr;
varying vec4 vPw;
varying float vNbr;
`;
const PW_VERT = /* glsl */ `
vPw = pwUv;
vNbr = pwNbr;
`;
const PW_FRAG_HEAD = (n) => /* glsl */ `
varying vec4 vPw;
varying float vNbr;
uniform vec3 uPwPaper;
uniform float uOpenL[${n}];
float pwH(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float pwLine(float x, float w) { float d = abs(fract(x) - 0.5); return 1.0 - smoothstep(0.5 - w, 0.5 - w * 0.35, d); }
`;
// (the wall is there only once the house beside it is gone: hidden behind the other's side till then, and drawn as what is under the
// street's paint - pencil on paper in the dusk, its edges outlined, its floors ruled, hatched as it is turned from the sun)
const PW_FINAL = /* glsl */ `
{
  if (uOpenL[int(vNbr + 0.5)] < 0.5) discard;
  vec2 m = vPw.xy * vPw.zw;
  vec2 e = min(m, vPw.zw - m);
  float wob = sin(m.y * 2.1 + m.x * 0.7) * 0.03;
  float edge = 1.0 - smoothstep(0.04, 0.16, min(e.x, e.y) + wob);
  float fl = (m.y - 0.6) / 3.4;
  float floors = pwLine(fl, clamp(fwidth(fl) * 0.9, 0.004, 0.2)) * step(0.9, m.y) * 0.8;
  float lit = clamp(dot(normalize(vWNrm), normalize(uSunDir)) * 0.5 + 0.5, 0.0, 1.0);
  float shade = (1.0 - lit) * 0.9 + (1.0 - clamp(vAO, 0.0, 1.0)) * 0.4;
  float s1 = (vWPos.x * 0.71 + vWPos.y * 1.21 + vWPos.z * 0.53) * 3.1;
  float s2 = (vWPos.x * -0.62 + vWPos.y * 0.93 - vWPos.z * 0.48) * 2.7;
  float jit = pwH(floor(vWPos.xz * 0.7) + floor(vWPos.y * 0.4)) * 0.3;
  float hatch = pwLine(s1 + jit, clamp(fwidth(s1) * 0.8, 0.02, 0.35)) * smoothstep(0.25, 0.6, shade);
  float hatch2 = pwLine(s2 - jit, clamp(fwidth(s2) * 0.8, 0.02, 0.35)) * smoothstep(0.55, 0.85, shade);
  float grain = pwH(floor(m * 9.0)) * 0.06;
  vec3 c = uPwPaper * (0.2 + 0.13 * lit - grain);
  c *= 1.0 - edge * 0.6 - floors * 0.22 - hatch * 0.24 - hatch2 * 0.2;
  outgoingLight = c;
}
`;
function partyWallMat(n, open) {
  return paint({
    ao: true, rough: 0.95, brush: false, key: 'pw-sketch',
    vertHead: PW_VERT_HEAD, vertCode: PW_VERT, fragHead: PW_FRAG_HEAD(n), finalCode: PW_FINAL,
    uniforms: { uPwPaper: { value: PAPER }, uOpenL: open },
  });
}

function partyWalls(lots, palettes) {
  const pos = [], nrm = [], col = [], ao = [], lotA = [], idx = [], pwu = [], nbr = [];
  const c = new THREE.Color();
  lots.forEach((L, i) => {
    const pal = palettes(i);
    c.copy(pal[0]).multiplyScalar(0.82);
    const x0 = WALK_X0 - L.D + 0.25, x1 = WALK_X0 - 0.18;
    for (const [z, nz] of [[L.z0 - 0.03, -1], [L.z1 + 0.03, 1]]) {
      // (a corner house's side on a cross street is a front of its own: no blank wall)
      if (crossAt(z + nz * 3, 0)) continue;
      const nb = lots.findIndex((N, k) => k !== i && Math.abs(nz < 0 ? N.z1 - L.z0 : N.z0 - L.z1) < 0.5);
      if (nb < 0) continue;
      const N = lots[nb];
      const h = Math.min(L.Hwall || L.H, (N.Hwall || N.H) + 1.2) + CURB;
      const v = pos.length / 3;
      const quad = nz > 0 ? [[x0, CURB, z], [x1, CURB, z], [x1, h, z], [x0, h, z]] : [[x1, CURB, z], [x0, CURB, z], [x0, h, z], [x1, h, z]];
      const uvs = [[0, 0], [1, 0], [1, 1], [0, 1]];
      quad.forEach((p, q) => {
        pos.push(...p);
        nrm.push(0, 0, nz);
        col.push(c.r, c.g, c.b);
        ao.push(p[1] < 1 ? 0.55 : 1.0);
        lotA.push(i);
        nbr.push(nb);
        pwu.push(uvs[q][0], uvs[q][1], x1 - x0, h - CURB);
      });
      idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('_ao', new THREE.Float32BufferAttribute(ao, 1));
  g.setAttribute('pwUv', new THREE.Float32BufferAttribute(pwu, 4));
  g.setAttribute('pwNbr', new THREE.Float32BufferAttribute(nbr, 1));
  g.setIndex(pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
  g.userData.lot = Uint8Array.from(lotA);
  return g;
}

// ---- the paper under the houses, and the city behind them still a sketch: seen only where a house is gone
const PAPER_GROUND = /* glsl */ `
{
  vec2 p = vWPos.xz;
  float g1 = 1.0 - smoothstep(0.0, 0.03, min(abs(fract(p.x / 2.0) - 0.5), abs(fract(p.y / 2.0) - 0.5)) - 0.47);
  float g2 = 1.0 - smoothstep(0.0, 0.025, min(abs(fract(p.x / 10.0) - 0.5), abs(fract(p.y / 10.0) - 0.5)) - 0.488);
  diffuseColor.rgb *= 1.0 - g1 * 0.08 - g2 * 0.16;
}
`;
const SKETCH_VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vN;
varying vec3 vW;
void main() {
  vUv = uv;
  vN = normal;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const SKETCH_FRAG = /* glsl */ `
uniform vec3 uPaper;
uniform vec3 uSunDir;
uniform vec3 uFogCool;
uniform vec3 uFogWarm;
uniform float uFogK;
varying vec2 vUv;
varying vec3 vN;
varying vec3 vW;
float h1(float x) { return fract(sin(x * 91.17) * 43758.5453); }
float h2(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
// a graphite line across a coordinate: 1 on it, its width in that coordinate's own units (so the same on screen near and far)
float gline(float x, float w) { float d = abs(fract(x) - 0.5); return 1.0 - smoothstep(0.5 - w, 0.5 - w * 0.35, d); }
void main() {
  // the city behind the street, not painted yet: its pencil drawing on paper in the evening's light - each face outlined, its
  // floors ruled, its windows drawn in, hatched where it is turned from the sun, cross-hatched where it is darkest
  vec3 n = normalize(vN);
  vec2 e = min(vUv, 1.0 - vUv);
  vec2 px = fwidth(vUv);
  vec2 wob = vec2(sin(vW.y * 2.3 + vW.z * 0.7), sin(vW.x * 1.9 + vW.z * 1.3)) * 0.004;
  float edge = 1.0 - smoothstep(0.0, 1.8, min((e.x + wob.x) / px.x, (e.y + wob.y) / px.y));
  float lit = clamp(dot(n, uSunDir) * 0.5 + 0.5, 0.0, 1.0);
  // (along the face, in metres)
  float hx = abs(n.z) > abs(n.x) ? vW.x : vW.z;
  float wall = abs(n.y) < 0.5 ? 1.0 : 0.0;
  float fl = vW.y / 3.3;
  float cx = hx / 2.6;
  vec2 cell = vec2(fract(cx), fract(fl));
  float floorN = floor(fl);
  float pxF = fwidth(fl), pxC = fwidth(cx);
  // floors: a ruled line at each, the ground floor's taller; a cornice line under the top
  float floors = gline(fl + 0.5, clamp(pxF * 0.9, 0.004, 0.2)) * step(0.6, vW.y) * wall;
  // windows: a frame drawn twice (the pencil goes round twice, not quite on its own line), the glass hatched dark, some lit
  float inX = step(0.22, cell.x) * step(cell.x, 0.78), inY = step(0.28, cell.y) * step(cell.y, 0.82);
  float frame = 0.0;
  {
    float lx = min(abs(cell.x - 0.22), abs(cell.x - 0.78)) / max(pxC, 1e-4);
    float ly = min(abs(cell.y - 0.28), abs(cell.y - 0.82)) / max(pxF, 1e-4);
    float lx2 = min(abs(cell.x - 0.245), abs(cell.x - 0.755)) / max(pxC, 1e-4);
    float ly2 = min(abs(cell.y - 0.30), abs(cell.y - 0.80)) / max(pxF, 1e-4);
    frame = max(max((1.0 - smoothstep(0.4, 1.3, lx)) * inY, (1.0 - smoothstep(0.4, 1.3, ly)) * inX),
                0.6 * max((1.0 - smoothstep(0.3, 1.0, lx2)) * inY, (1.0 - smoothstep(0.3, 1.0, ly2)) * inX));
  }
  float glass = inX * inY * wall * step(0.9, floorN);
  float win = frame * wall * step(0.9, floorN);
  float lamp = glass * step(0.72, h2(vec2(floor(cx), floorN) + floor(vW.z * 0.02) * 7.0));
  // the shading: lines at a slant, closer where darker; across them where darkest; the paper's grain under it all
  float shade = (1.0 - lit) * (0.55 + 0.45 * wall);
  float s1 = (vW.x * 0.71 + vW.y * 1.21 + vW.z * 0.53) * 3.1;
  float s2 = (vW.x * -0.62 + vW.y * 0.93 - vW.z * 0.48) * 2.7;
  float jit = h2(floor(vW.xz * 0.7) + floor(vW.y * 0.4)) * 0.3;
  float hatch = gline(s1 + jit, clamp(fwidth(s1) * 0.8, 0.02, 0.35)) * smoothstep(0.25, 0.6, shade);
  float hatch2 = gline(s2 - jit, clamp(fwidth(s2) * 0.8, 0.02, 0.35)) * smoothstep(0.55, 0.85, shade);
  float gh = gline(s1 * 2.0 + jit, clamp(fwidth(s1 * 2.0) * 0.8, 0.02, 0.35)) * glass;
  float grain = h2(floor(vW.xy * 9.0) + floor(vW.z * 9.0)) * 0.06;
  // (paper in the dusk: lighter than the painted street, never a glare)
  vec3 c = uPaper * (0.2 + 0.13 * lit - grain);
  c *= 1.0 - edge * 0.62 - floors * 0.26 - win * 0.5 - hatch * 0.24 - hatch2 * 0.2 - glass * 0.12 - gh * 0.25;
  c = mix(c, vec3(1.0, 0.7, 0.4) * 0.5, lamp * 0.55);
  vec3 dv = vW - cameraPosition;
  float dist = length(dv);
  float sunAmt = pow(clamp(dot(dv / dist, uSunDir), 0.0, 1.0), 40.0);
  c = mix(c, mix(uFogCool, uFogWarm, sunAmt), clamp((1.0 - exp(-dist * uFogK)) * 0.85, 0.0, 1.0));
  gl_FragColor = vec4(c, 1.0);
}`;

function sketchRow(lots) {
  // boxes behind each house, as high as the houses or higher: seen only once the house in front is gone
  let pos = [], nrm = [], uv = [], idx = [];
  let seed = 9;
  const r = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const box = (x0, x1, z0, z1, h) => {
    const faces = [
      [[x0, 0, z1], [x1, 0, z1], [x1, h, z1], [x0, h, z1], [0, 0, 1]],
      [[x1, 0, z0], [x0, 0, z0], [x0, h, z0], [x1, h, z0], [0, 0, -1]],
      [[x1, 0, z1], [x1, 0, z0], [x1, h, z0], [x1, h, z1], [1, 0, 0]],
      [[x0, 0, z0], [x0, 0, z1], [x0, h, z1], [x0, h, z0], [-1, 0, 0]],
      [[x0, h, z1], [x1, h, z1], [x1, h, z0], [x0, h, z0], [0, 1, 0]],
    ];
    for (const f of faces) {
      const v = pos.length / 3;
      for (let k = 0; k < 4; k++) {
        pos.push(...f[k]);
        nrm.push(...f[4]);
      }
      uv.push(0, 0, 1, 0, 1, 1, 0, 1);
      idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
    }
  };
  const m = new THREE.ShaderMaterial({
    vertexShader: SKETCH_VERT,
    fragmentShader: SKETCH_FRAG,
    uniforms: { uPaper: { value: PAPER }, uSunDir: U.uSunDir, uFogCool: U.uFogCool, uFogWarm: U.uFogWarm, uFogK: U.uFogK },
  });
  const out = [];
  for (const L of lots) {
    pos = []; nrm = []; uv = []; idx = [];
    const xb = WALK_X0 - L.D - 1.5;
    for (let z = L.z0; z < L.z1 - 2;) {
      const len = Math.min(L.z1 - z, 9 + r() * 14);
      const depth = 10 + r() * 16;
      box(xb - depth, xb, z + 0.4, z + len - 0.4, 12 + r() * 26);
      z += len;
    }
    for (let z = L.z0; z < L.z1 - 2;) {
      const len = Math.min(L.z1 - z, 12 + r() * 16);
      box(xb - 60 - r() * 20, xb - 34, z + 0.5, z + len - 0.5, 20 + r() * 45);
      z += len;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    const mesh = new THREE.Mesh(g, m);
    mesh.matrixAutoUpdate = false;
    mesh.visible = false;
    out.push(mesh);
  }
  return out;
}

// ---- the editor
export function buildEditor(scene, ctx) {
  const { lots = [], meshes = [], palettes, fx, cars, palms, colliders, events } = ctx;
  const lotMeshes = [];
  // what is on a house's walls: its murals, the cafes' lights hung from its awnings
  const murals = (ctx.signs && ctx.signs.murals) || [];
  const muralsOf = (i) => murals.filter((M) => M.lot === i && !M.gone);
  // (which houses are gone or cut: the side walls of the ones beside them shown)
  const pwOpen = { value: lots.map(() => 0) };
  const dropStrings = (i) => ctx.props && ctx.props.dropStrings && ctx.props.dropStrings(i);
  // (the merged houses, and the party walls, their triangles sorted by house)
  for (const m of meshes) {
    if (sortByLot(m.geometry)) lotMeshes.push(m);
  }
  if (lots.length && palettes) {
    const pw = new THREE.Mesh(partyWalls(lots, palettes), partyWallMat(Math.max(1, lots.length), pwOpen));
    sortByLot(pw.geometry);
    pw.castShadow = false;
    pw.receiveShadow = true;
    pw.layers.enable(MIRROR_LAYER);
    pw.matrixAutoUpdate = false;
    scene.add(pw);
    pw.updateMatrixWorld(true);
    lotMeshes.push(pw);
  }
  // the paper under the row, and the sketch behind it
  let sketches = [], paperGround = null;
  const opened = new Set();
  if (lots.length) {
    // (the lots' runs between the cross streets, as one surface: under the houses and behind them, seen only where one is gone)
    const runs = [];
    for (const L of [...lots].sort((a, b) => a.z0 - b.z0)) {
      const last = runs[runs.length - 1];
      if (last && Math.abs(last[1] - L.z0) < 0.5) last[1] = L.z1;
      else runs.push([L.z0, L.z1]);
    }
    const pos = [], idx = [];
    for (const [z0, z1] of runs) {
      const v = pos.length / 3, x0 = WALK_X0 - 140, x1 = WALK_X0 + 0.05, y = CURB - 0.02;
      pos.push(x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z1);
      idx.push(v, v + 2, v + 1, v, v + 3, v + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, k) => (k % 3 === 1 ? 1 : 0)), 3));
    g.setIndex(idx);
    const pm = paint({ color: PAPER.clone().multiplyScalar(0.8), rough: 0.95, colorCode: PAPER_GROUND, key: 'paper-ground' });
    const ground = new THREE.Mesh(g, pm);
    ground.receiveShadow = true;
    ground.matrixAutoUpdate = false;
    ground.visible = false;
    scene.add(ground);
    paperGround = ground;
    sketches = sketchRow(lots);
    for (const m of sketches) scene.add(m);
    ctx.onOpen = (i) => {
      opened.add(i);
      pwOpen.value[i] = 1;
      ground.visible = true;
      if (sketches[i]) sketches[i].visible = true;
    };
  }

  const state = lots.map((L, i) => ({
    i, L, phase: 'whole',
    // the house's box (for picking it): its depth, its front and what stands out over the sidewalk, its height
    box: new THREE.Box3(new THREE.Vector3(WALK_X0 - L.D, 0, L.z0), new THREE.Vector3(WALK_X0 + 1.2, L.H + 1.5, L.z1)),
    bottom: null, // what stands: {meshes, uni, planes}
  }));
  const root = new THREE.Group();
  root.name = 'edits';
  scene.add(root);

  // the house's triangles taken out of the merged meshes into its own (sharing the vertices), drawn with the open materials
  const restOf = new Map();
  function extract(i) {
    const parts = [];
    for (const m of lotMeshes) {
      const geo = m.geometry;
      const rg = geo.userData.ranges && geo.userData.ranges.get(i);
      if (!rg || geo.userData.gone?.[i]) continue;
      const [s, c] = rg;
      const idx = geo.index.array;
      const g = new THREE.BufferGeometry();
      for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]);
      g.setIndex(new THREE.BufferAttribute(idx.slice(s, s + c), 1));
      // (the merged mesh keeps the run, all its corners the first vertex: nothing drawn; only that run sent to the card again)
      idx.fill(0, s, s + c);
      // (added to the runs to send, not in their place: two houses taken in one frame are both sent)
      geo.index.addUpdateRange(s, c);
      geo.index.needsUpdate = true;
      (geo.userData.gone = geo.userData.gone || {})[i] = true;
      parts.push({ g, src: m, rest: m.matrixWorld.clone() });
    }
    return parts;
  }

  // a set of meshes for some of a house (or of a drawn thing): one material per mesh, all with the same uniforms
  function makePiece(parts, planes, spanY) {
    const uni = openUniforms(parts[0] ? parts[0].rest : null);
    uni.uCut0.value.copy(planes[0] || NOCUT());
    uni.uCut1.value.copy(planes[1] || NOCUT());
    uni.uSpanY.value.set(spanY[0], spanY[1]);
    const depth = openDepth(uni);
    const list = [];
    for (const p of parts) {
      // (each part its own rest: the merged meshes' places differ)
      const u = p.rest === parts[0].rest ? uni : Object.assign({}, uni, { uRest: { value: p.rest.clone() } });
      const mat = openVariant(p.src.material, u);
      const mesh = new THREE.Mesh(p.g, mat);
      mesh.matrixAutoUpdate = false;
      mesh.matrix.copy(p.rest);
      mesh.matrixWorld.copy(p.rest);
      mesh.matrixWorldAutoUpdate = false;
      mesh.frustumCulled = false;
      mesh.castShadow = p.src.castShadow;
      mesh.receiveShadow = p.src.receiveShadow;
      mesh.customDepthMaterial = p.rest === parts[0].rest ? depth : openDepth(u);
      mesh.layers.mask = p.src.layers.mask;
      mesh.userData.rest = p.rest;
      mesh.userData.uni = u;
      root.add(mesh);
      list.push(mesh);
    }
    return { meshes: list, uni, planes: planes.map((v) => v.clone()), parts };
  }
  // all of a piece's uniform sets (one per merged mesh's place)
  const unisOf = (piece) => {
    const s = new Set();
    for (const m of piece.meshes) s.add(m.userData.uni);
    return [...s];
  };
  const setU = (piece, name, v) => {
    for (const u of unisOf(piece)) {
      if (u[name].value && u[name].value.copy) u[name].value.copy(v);
      else u[name].value = v;
    }
  };
  // (a piece let go of: out of the scene, its materials freed - their programs stay, the warm-up's materials keep them; its
  // geometry not disposed, it shares the street's vertices: disposing it would free theirs)
  function dropPiece(piece) {
    for (const r of piece.riders || []) r.mesh.visible = false;
    for (const m of piece.meshes) {
      root.remove(m);
      m.material.dispose();
      if (m.customDepthMaterial) m.customDepthMaterial.dispose();
    }
    piece.meshes.length = 0;
  }

  // ---- the things moving: rubbed out, falling, breaking
  const anims = [];
  const now = () => performance.now() / 1000;
  const emit = (e) => {
    e.t = now();
    if (events) {
      events.push(e);
      if (events.length > 40) events.shift();
    }
  };

  function wallColor(i) {
    const c = palettes ? palettes(i)[0] : new THREE.Color(0.7, 0.6, 0.55);
    return [c.r * 1.2, c.g * 1.2, c.b * 1.2];
  }

  // ---- a house rubbed out
  function eraseLot(i) {
    const S = state[i];
    if (!S || S.phase === 'gone' || S.phase === 'erasing') return false;
    if (!S.bottom) S.bottom = makePiece(extract(i), [], [0, S.L.H + 2]);
    S.phase = 'erasing';
    const piece = S.bottom;
    S.bottom = null;
    const L = S.L;
    dropStrings(i);
    const onIt = muralsOf(i);
    for (const M of onIt) M.gone = true;
    sfx.rub(1.3);
    emit({ kind: 'erase', x: WALK_X0 - 4, z: (L.z0 + L.z1) / 2, r: (L.z1 - L.z0) / 2 + 4, power: 2 });
    if (ctx.onOpen) ctx.onOpen(i);
    if (ctx.onLot) ctx.onLot(i, 'gone', S.box);
    anims.push({
      t: 0, dur: 1.6,
      step(a, dt) {
        const k = Math.min(1, a.t / a.dur);
        setU(piece, 'uErase', k);
        // (crumbs of the eraser and the paper's dust where it rubs)
        const y = L.H * (1 - k * 1.15);
        for (const M of onIt) if (CURB + y < M.c.y) M.mesh.visible = false;
        if (y > 0) {
          for (let n = 0; n < 2; n++) {
            fx.dust(WALK_X0 + 0.4, y + Math.random() * 3, L.z0 + Math.random() * (L.z1 - L.z0), 2.2, 1, [0.86, 0.8, 0.78], 2.2);
          }
          if (Math.random() < 0.6) fx.debris(WALK_X0 + 0.2, y, L.z0 + Math.random() * (L.z1 - L.z0), 2, [0.9, 0.68, 0.72], 0.16, 2.5, 6);
        }
        if (k >= 1) {
          dropPiece(piece);
          S.phase = 'gone';
          // (where it stood one can walk now: the paper's ground)
          OPEN.push({ z0: L.z0 + 0.4, z1: L.z1 - 0.4, x0: WALK_X0 - L.D + 0.6 });
          return false;
        }
        return true;
      },
    });
    return true;
  }

  // where a plane crosses the line x = xF at z: its height there
  const planeY = (n, d, x, z) => (Math.abs(n.y) > 1e-4 ? (d - n.x * x - n.z * z) / n.y : NaN);

  // ---- a house cut through: n.p = d the scissors' plane; what is above it tips over into the street
  function cutLot(i, n, d) {
    const S = state[i];
    if (!S || S.phase === 'gone' || S.phase === 'erasing') return false;
    const L = S.L;
    const N = n.clone();
    let D = d;
    if (N.y < 0) { N.negate(); D = -D; }
    const zc = (L.z0 + L.z1) / 2;
    const vertical = N.y < 0.28;
    // (cut a third time, what is left of it crumbles)
    if (S.bottom && S.bottom.planes.length >= 2) return eraseLot(i);
    let keep, fall;
    // the falling part of a cut from the top down: a slice across the house falls if it is the smaller part (the far one, if they
    // are alike); cut along its length, the front falls
    let za = L.z0, zb = L.z1, xa = WALK_X0 - L.D, xb = WALK_X0 + 1;
    if (vertical) {
      const side = (x, y, z) => N.x * x + N.y * y + N.z * z - D;
      const yM = L.H * 0.5, xM = WALK_X0 - L.D * 0.5;
      let fallSign;
      if (Math.abs(N.z) >= 0.35) {
        const zcut = THREE.MathUtils.clamp((D - N.x * xM - N.y * yM) / N.z, L.z0, L.z1);
        const lowLen = zcut - L.z0, highLen = L.z1 - zcut;
        if (Math.min(lowLen, highLen) < 1.2) return eraseLot(i);
        const cam = ctx.camera.position;
        const lowFalls = Math.abs(lowLen - highLen) > 3 ? lowLen < highLen : Math.abs(L.z0 - cam.z) > Math.abs(L.z1 - cam.z);
        fallSign = Math.sign(side(xM, yM, lowFalls ? L.z0 : L.z1)) || 1;
        if (lowFalls) zb = zcut;
        else za = zcut;
      } else {
        const xcut = THREE.MathUtils.clamp((D - N.z * zc - N.y * yM) / N.x, WALK_X0 - L.D, WALK_X0);
        if (WALK_X0 - xcut < 1.0) return eraseLot(i);
        fallSign = Math.sign(side(WALK_X0 + 1, yM, zc)) || 1;
        xa = xcut;
      }
      keep = new THREE.Vector4(N.x * fallSign, N.y * fallSign, N.z * fallSign, D * fallSign);
      fall = new THREE.Vector4(-N.x * fallSign, -N.y * fallSign, -N.z * fallSign, -D * fallSign);
    } else {
      const yF = planeY(N, D, WALK_X0, zc);
      if (!(yF > 0.8) || yF > L.H + 1) return false;
      keep = new THREE.Vector4(N.x, N.y, N.z, D); // discard above
      fall = new THREE.Vector4(-N.x, -N.y, -N.z, -D); // discard below
    }
    let parts, prev = [];
    if (S.bottom) {
      parts = S.bottom.parts;
      prev = S.bottom.planes;
      // (the standing part re-made with its cuts and this one; the old one let go)
      for (const m of S.bottom.meshes) {
        root.remove(m);
        m.material.dispose();
      }
    } else {
      parts = extract(i);
    }
    if (!parts.length) return false;
    // (two cuts at most on a house's standing part)
    const keepPlanes = [prev[0], keep].filter(Boolean);
    const fallPlanes = [prev[0], fall].filter(Boolean);
    S.bottom = makePiece(parts, keepPlanes, [0, L.H + 2]);
    // (the two pieces share the house's triangles: copies of the index, so that one can be let go of without the other)
    const top = makePiece(parts.map((p) => ({ ...p, g: shareGeo(p.g) })), fallPlanes, [0, L.H + 2]);
    S.phase = 'cut';
    // (what is painted on the part that falls goes with it; the cafes' lights come down if the cut is low or through the front)
    top.riders = [];
    for (const M of muralsOf(i)) {
      if (keep.x * M.c.x + keep.y * M.c.y + keep.z * M.c.z > keep.w) {
        M.gone = true;
        top.riders.push({ mesh: M.mesh, rest: M.mesh.matrix.clone() });
      }
    }
    if (vertical || planeY(N, D, WALK_X0, zc) < 4.2) dropStrings(i);
    // the pivot: where the cut meets the front, in the middle of the house; it tips toward the street
    let pivot, size;
    if (vertical) {
      pivot = new THREE.Vector3(WALK_X0 + 0.3, CURB, (za + zb) / 2);
      size = L.H;
    } else {
      const yF = planeY(N, D, WALK_X0, zc);
      pivot = new THREE.Vector3(WALK_X0 + 0.3, yF, zc);
      size = Math.max(1, L.H - yF);
    }
    setU(S.bottom, 'uCutGlow', 1);
    setU(top, 'uCutGlow', 1);
    // its box at rest (the falling part's corners, to know when it is down)
    const ybot = vertical ? 0 : Math.max(0, Math.min(planeY(N, D, WALK_X0, L.z0), planeY(N, D, WALK_X0, L.z1), planeY(N, D, WALK_X0 - L.D, zc)));
    const corners = [];
    for (const x of [xa, xb]) for (const y of [ybot, L.H + 1]) for (const z of [za, zb]) corners.push(new THREE.Vector3(x, y, z));
    sfx.snip();
    // the line of the cut: sparks along the front
    for (let k = 0; k < 26; k++) {
      const z = L.z0 + Math.random() * (L.z1 - L.z0);
      const y = vertical ? Math.random() * L.H : planeY(N, D, WALK_X0 + 0.3, z);
      if (y > 0) fx.sparks(WALK_X0 + 0.5, y, z, 2, [1.0, 0.8, 0.45], 3, 0.7, 0.1);
    }
    emit({ kind: 'cut', x: WALK_X0, z: zc, r: (L.z1 - L.z0) / 2 + 10, power: 2 + size / 10 });
    if (ctx.onOpen) ctx.onOpen(i);
    if (ctx.onLot) ctx.onLot(i, 'cut', S.box, keep);
    // (the cut's light fades)
    const bottom = S.bottom;
    anims.push({
      t: 0, dur: 0.9,
      step(a) {
        const g = Math.max(0, 1 - a.t / a.dur);
        if (bottom.meshes.length) setU(bottom, 'uCutGlow', g);
        return a.t < a.dur;
      },
    });
    fallPiece(top, pivot, new THREE.Vector3(0, 0, -1), corners, size, wallColor(i), 0.06 + Math.random() * 0.05);
    return true;
  }

  // a geometry drawing the same triangles (its own index, so each piece can be let go of alone)
  function shareGeo(g) {
    const n = new THREE.BufferGeometry();
    for (const k in g.attributes) n.setAttribute(k, g.attributes[k]);
    n.setIndex(new THREE.BufferAttribute(g.index.array.slice(), 1));
    return n;
  }

  // ---- a piece tipping over its pivot, then falling free, landing, breaking up
  const _m = new THREE.Matrix4(), _r = new THREE.Matrix4(), _t1 = new THREE.Matrix4(), _t2 = new THREE.Matrix4();
  const _v = new THREE.Vector3(), _q = new THREE.Quaternion();
  function fallPiece(piece, pivot, axis, corners, size, color, theta0 = 0.05, opts = {}) {
    const centroid = new THREE.Vector3();
    for (const c of corners) centroid.add(c);
    centroid.multiplyScalar(1 / corners.length);
    // (the free end: the corners farthest from the pivot - while it tips it is down when they are)
    let far = 0;
    for (const c of corners) far = Math.max(far, c.distanceTo(pivot));
    const ends = corners.filter((c) => c.distanceTo(pivot) > far * 0.6);
    const lever = Math.max(1.5, centroid.distanceTo(pivot));
    const F = new THREE.Matrix4();
    const st = {
      theta: theta0, w: opts.w0 || 0.25, free: false, c: centroid.clone(), v: new THREE.Vector3(), landed: false, t: 0,
    };
    const apply = () => {
      if (!st.free) {
        _t1.makeTranslation(pivot.x, pivot.y, pivot.z);
        _r.makeRotationAxis(axis, st.theta);
        _t2.makeTranslation(-pivot.x, -pivot.y, -pivot.z);
        F.multiplyMatrices(_t1, _r).multiply(_t2);
      } else {
        _t1.makeTranslation(st.c.x, st.c.y, st.c.z);
        _r.makeRotationAxis(axis, st.theta);
        _t2.makeTranslation(-centroid.x, -centroid.y, -centroid.z);
        F.multiplyMatrices(_t1, _r).multiply(_t2);
      }
      for (const m of piece.meshes) {
        m.matrix.multiplyMatrices(F, m.userData.rest);
        m.matrixWorld.copy(m.matrix);
      }
      for (const r of piece.riders || []) {
        r.mesh.matrix.multiplyMatrices(F, r.rest);
        r.mesh.matrixWorld.copy(r.mesh.matrix);
      }
    };
    const lowest = () => {
      let y = 1e9;
      for (const c of st.free ? corners : ends) {
        _v.copy(c).applyMatrix4(F);
        const gy = groundHeight(_v.x, _v.z);
        y = Math.min(y, _v.y - gy);
      }
      return y;
    };
    apply();
    anims.push({
      t: 0,
      step(a, dt) {
        if (!st.landed) {
          const h = Math.min(dt, 1 / 30);
          if (!st.free) {
            const acc = (9.8 / lever) * Math.sin(st.theta + 0.12) * 1.25;
            st.w += acc * h;
            st.theta += st.w * h;
            if (st.theta > 1.05) {
              // (let go of the edge: on, through the air, still turning)
              st.free = true;
              _v.copy(centroid).sub(pivot);
              const at = _v.clone().applyAxisAngle(axis, st.theta).add(pivot);
              const tangential = new THREE.Vector3().crossVectors(axis, _v.clone().applyAxisAngle(axis, st.theta)).multiplyScalar(st.w);
              st.c.copy(at);
              st.v.copy(tangential);
            }
          } else {
            st.v.y -= 9.8 * h;
            st.c.addScaledVector(st.v, h);
            st.theta += st.w * h;
          }
          apply();
          if ((st.theta > 0.25 && lowest() <= 0.02) || st.theta > 2.4) {
            st.landed = true;
            land();
          }
          return true;
        }
        // (down: a moment, then it breaks up into dust)
        st.t += dt;
        if (st.t > 0.7) {
          const k = Math.min(1, (st.t - 0.7) / 2.2);
          setU(piece, 'uErase', k);
          if (k > 0.25) for (const r of piece.riders || []) r.mesh.visible = false;
          if (Math.random() < 0.5) {
            _v.copy(corners[Math.floor(Math.random() * corners.length)]).lerp(centroid, Math.random()).applyMatrix4(F);
            fx.dust(_v.x, Math.max(0.3, _v.y * 0.3), _v.z, 3, 1, [0.62, 0.54, 0.56], 2.5);
          }
          if (k >= 1) {
            dropPiece(piece);
            return false;
          }
        }
        return true;
      },
    });
    function land() {
      // where it lies: its box on the ground
      const box = new THREE.Box3();
      for (const c of corners) box.expandByPoint(_v.copy(c).applyMatrix4(F));
      const cx = (box.min.x + box.max.x) / 2, cz = (box.min.z + box.max.z) / 2;
      const span = Math.max(box.max.x - box.min.x, box.max.z - box.min.z);
      const dist = ctx.camera.position.distanceTo(_v.set(cx, 0, cz));
      sfx.crash(Math.min(3, size / 6), dist);
      fx.addShake(Math.min(1.3, (size / 8) * Math.min(1, 40 / Math.max(dist, 8))));
      fx.dustLine(box.min.x, cz, box.max.x, cz, 0.4, Math.min(60, 12 + span * 2), Math.min(7, 2 + size * 0.3));
      fx.dustLine(cx, box.min.z, cx, box.max.z, 0.4, Math.min(40, 8 + span), Math.min(6, 2 + size * 0.25));
      fx.ring(cx, cz, Math.min(40, 8 + span * 0.8), 1.6);
      const nd = Math.min(70, 16 + Math.round(size * 3));
      for (let k = 0; k < nd; k += 6) {
        fx.debris(box.min.x + Math.random() * (box.max.x - box.min.x), 0.6, box.min.z + Math.random() * (box.max.z - box.min.z), 6, color, 0.22 + Math.min(0.5, size * 0.02), 5, 22);
      }
      if (cars) cars.crush(box);
      emit({ kind: 'crash', x: cx, z: cz, r: span / 2 + 12, power: 3 + size / 8 });
      if (opts.onLand) opts.onLand(box);
    }
    return st;
  }

  // ---- things drawn
  const solids = [];
  const ink = new THREE.Color(1.0, 0.7, 0.32);
  let seedN = 1;
  function drawnMaterial(color, uni, size, win) {
    const own = Object.assign(uni, {
      uBuild: { value: 0 },
      uSize: { value: size.clone() },
      uWin: { value: win ? 1 : 0 },
      uSeed: { value: (seedN++ * 0.6180339) % 1 },
      uInk: { value: ink },
      uBall: { value: 0 },
    });
    return paint({
      color, rough: 0.68, side: THREE.DoubleSide, defines: ['OPENED', 'DRAWN'], uniforms: own,
      vertHead: OPEN_VERT_HEAD, vertCode: OPEN_VERT, fragHead: OPEN_FRAG_HEAD + DRAWN_HEAD,
      colorCode: OPEN_DISCARD + DRAWN_COLOR, finalCode: DRAWN_FINAL + OPEN_FINAL, key: 'drawn',
    });
  }

  // an outline (in metres, u across and v up, closed) made a solid thing: standing on base (or falling from there), facing the eye
  function createSolid(shapePts, frame, opts) {
    const { origin, right, normal } = frame;
    const shape = new THREE.Shape(shapePts.map(([u, v]) => new THREE.Vector2(u, v)));
    let w = 0, h = 0, minU = 1e9, maxU = -1e9;
    for (const [u, v] of shapePts) {
      minU = Math.min(minU, u);
      maxU = Math.max(maxU, u);
      h = Math.max(h, v);
    }
    w = maxU - minU;
    const T = THREE.MathUtils.clamp(0.7 * Math.min(w, h * 1.2), 0.35, 46);
    const bevel = Math.min(0.35, T * 0.06, Math.min(w, h) * 0.05);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: T, bevelEnabled: bevel > 0.02, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelSegments: 2, curveSegments: 2, steps: 1,
    });
    geo.translate(0, 0, -T / 2);
    geo.computeVertexNormals();
    // (its own frame: x across, y up, z toward the eye)
    const basis = new THREE.Matrix4().makeBasis(right, UP, normal);
    const M = new THREE.Matrix4().copy(basis).setPosition(origin);
    const uni = openUniforms(new THREE.Matrix4());
    uni.uSpanY.value.set(0, h + 1);
    // (anything as tall as two floors and as wide as a window is a building: its floors and windows drawn, half of them lit)
    const big = h > 6 && w > 2.2;
    const mat = drawnMaterial(opts.color, uni, new THREE.Vector3(w, h, T), big);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.matrixAutoUpdate = false;
    mesh.matrix.copy(M);
    mesh.matrixWorld.copy(M);
    mesh.matrixWorldAutoUpdate = false;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.layers.enable(MIRROR_LAYER);
    mesh.customDepthMaterial = openDepth(uni);
    mesh.userData.rest = new THREE.Matrix4();
    mesh.userData.uni = uni;
    mesh.userData.restWorld = M.clone();
    root.add(mesh);
    geo.computeBoundingBox();
    const S = {
      mesh, geo, M, uni, w, h, T, minU, maxU, color: opts.color, colliders: [], phase: 'build', planes: [], shapePts,
      piece: { meshes: [mesh], uni, planes: [], parts: [{ g: geo, src: mesh, rest: new THREE.Matrix4() }] },
    };
    solids.push(S);
    const size = Math.max(w, h);
    const center = new THREE.Vector3((minU + maxU) / 2, h / 2, 0).applyMatrix4(M);
    // (built in: the ink rising from the ground up, the thing coming out of the paper toward the eye)
    const dur = THREE.MathUtils.clamp(0.7 + size * 0.025, 0.8, 2.6);
    if (opts.silent) return S;
    sfx.whoosh(Math.min(3, size / 10));
    if (!opts.falling) {
      sfx.rumble(Math.min(3, size / 12), dur);
      fx.addShake(Math.min(0.9, size / 40));
      fx.dust(center.x, origin.y + 0.3, center.z, Math.min(10, 1.5 + size * 0.2), Math.min(40, 8 + Math.round(size)), [0.62, 0.54, 0.56], 3);
    }
    emit({ kind: 'create', x: center.x, z: center.z, r: Math.max(w, T) / 2 + 8, power: 1 + size / 12 });
    const v = { y: 0 };
    anims.push({
      t: 0,
      step(a, dt) {
        const k = Math.min(1, a.t / dur);
        uni.uBuild.value = opts.falling ? Math.min(1, a.t / 0.5) : k;
        // (out of the paper: its depth grows)
        const dz = 0.08 + 0.92 * (1 - Math.pow(1 - Math.min(1, a.t / (dur * 0.6)), 3));
        const Mi = _m.copy(M).multiply(_t1.makeScale(1, 1, opts.falling ? 1 : dz));
        if (opts.falling && a.t > 0.35) {
          v.y -= 9.8 * dt * 1.4;
          M.elements[13] += v.y * dt;
          const gy = groundHeight(M.elements[12], M.elements[14]);
          if (M.elements[13] <= gy) {
            M.elements[13] = gy;
            opts.falling = false;
            const dist = ctx.camera.position.distanceTo(_v.setFromMatrixPosition(M));
            sfx.crash(Math.min(3, size / 6), dist);
            fx.addShake(Math.min(1.4, (size / 7) * Math.min(1, 45 / Math.max(dist, 8))));
            const c2 = new THREE.Vector3((minU + maxU) / 2, 0, 0).applyMatrix4(M);
            fx.ring(c2.x, c2.z, Math.min(45, 8 + size), 1.6);
            fx.dust(c2.x, gy + 0.4, c2.z, Math.min(12, 2 + size * 0.3), Math.min(50, 14 + Math.round(size)), [0.62, 0.54, 0.56], 3.5);
            fx.debris(c2.x, gy + 0.5, c2.z, Math.min(40, 10 + Math.round(size)), [opts.color.r, opts.color.g, opts.color.b], 0.3, 6, 20);
            mesh.matrixWorld.copy(M);
            const box = footBox(S);
            if (cars) cars.crush(box);
            crushLots(box);
            emit({ kind: 'crash', x: c2.x, z: c2.z, r: size / 2 + 12, power: 3 + size / 8 });
            addColliders(S);
            S.phase = 'stand';
            mesh.matrix.copy(M);
            mesh.matrixWorld.copy(M);
            S.restWorld = M.clone();
            mesh.userData.restWorld = M.clone();
            return false;
          }
        }
        mesh.matrix.copy(Mi);
        mesh.matrixWorld.copy(Mi);
        if (k >= 1 && !opts.falling) {
          mesh.matrix.copy(M);
          mesh.matrixWorld.copy(M);
          mesh.userData.restWorld = M.clone();
          S.phase = 'stand';
          return false;
        }
        return true;
      },
    });
    if (!opts.falling) {
      addColliders(S);
      if (cars) cars.crush(footBox(S));
    }
    return S;
  }

  // the ground a drawn thing stands on: its box in the world, a little under its foot
  function footBox(S) {
    if (!S.geo.boundingBox) S.geo.computeBoundingBox();
    const b = S.geo.boundingBox.clone().applyMatrix4(S.M);
    b.max.y = Math.min(b.max.y, b.min.y + 2);
    return b;
  }
  // a house under what fell on it: crumbles
  function crushLots(box) {
    for (const S of state) {
      if (S.phase === 'gone' || S.phase === 'erasing') continue;
      const L = S.L;
      if (box.min.x < WALK_X0 - 0.5 && box.max.x > WALK_X0 - L.D && box.max.z > L.z0 + 1 && box.min.z < L.z1 - 1) eraseLot(S.i);
    }
  }

  // ---- a circle drawn: a ball, as big as it was drawn. It rolls away from the eye down the street - the cars it goes over crushed,
  // the palms in its way knocked down, a house it runs into brought down if it is big enough, the people in its way running from
  // it - slows as it goes, and stays where it stops (to be rubbed out, or cut in two, like anything drawn)
  const ONE = new THREE.Vector3(1, 1, 1), _bv = new THREE.Vector3(), _bt = new THREE.Matrix4(), _bq = new THREE.Quaternion();
  const _bax = new THREE.Vector3(), _bbox = new THREE.Box3();
  function createBall(foot, r, opts) {
    r = THREE.MathUtils.clamp(r, 0.4, 14);
    const geo = new THREE.SphereGeometry(r, 48, 30);
    geo.translate(0, r, 0);
    const uni = openUniforms(new THREE.Matrix4());
    uni.uSpanY.value.set(0, 2 * r + 1);
    const mat = drawnMaterial(opts.color, uni, new THREE.Vector3(2 * r, 2 * r, 2 * r), false);
    uni.uBall.value = 1;
    // (polished, as a ball drawn hard and shaded is: the sky's light on it, so that it reads against the street at dusk)
    mat.roughness = 0.36;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.matrixAutoUpdate = false;
    mesh.matrixWorldAutoUpdate = false;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.layers.enable(MIRROR_LAYER);
    mesh.customDepthMaterial = openDepth(uni);
    mesh.userData.rest = new THREE.Matrix4();
    mesh.userData.uni = uni;
    root.add(mesh);
    geo.computeBoundingBox();
    const M = new THREE.Matrix4();
    const S = {
      mesh, geo, M, uni, w: 2 * r, h: 2 * r, T: 2 * r, minU: -r, maxU: r, color: opts.color, colliders: [], phase: 'build', planes: [],
      shapePts: null, ball: true,
      piece: { meshes: [mesh], uni, planes: [], parts: [{ g: geo, src: mesh, rest: new THREE.Matrix4() }] },
    };
    solids.push(S);
    const pos = foot.clone();
    const q = new THREE.Quaternion();
    const dir = (opts.dir ? opts.dir.clone() : new THREE.Vector3(0, 0, -1)).setY(0);
    if (dir.lengthSq() < 1e-6) dir.set(0, 0, -1);
    dir.normalize();
    const vel = new THREE.Vector3();
    let vy = 0, falling = !!opts.falling, rolling = false;
    const col = { x: pos.x, z: pos.z, r: r * 0.92, drawn: true };
    const place = () => {
      M.compose(_bv.set(pos.x, pos.y + r, pos.z), q, ONE).multiply(_bt.makeTranslation(0, -r, 0));
      mesh.matrix.copy(M);
      mesh.matrixWorld.copy(M);
      col.x = pos.x;
      col.z = pos.z;
    };
    place();
    const size = 2 * r;
    const dur = THREE.MathUtils.clamp(0.6 + r * 0.08, 0.7, 1.6);
    sfx.whoosh(Math.min(3, size / 8));
    if (!falling) {
      fx.addShake(Math.min(0.6, size / 30));
      fx.dust(pos.x, pos.y + 0.3, pos.z, Math.min(8, 1 + r * 0.5), Math.min(30, 6 + Math.round(size)), [0.62, 0.54, 0.56], 3);
    }
    emit({ kind: 'create', x: pos.x, z: pos.z, r: r + 8, power: 1 + size / 12 });
    const start = () => {
      rolling = true;
      vel.copy(dir).multiplyScalar(THREE.MathUtils.clamp(6 + r * 1.3, 6, 22));
      colliders.push(col);
      S.colliders.push(col);
      sfx.rumble(Math.min(3, 0.6 + r / 4), 1.2);
    };
    const land = (gy) => {
      const dist = ctx.camera.position.distanceTo(_bv.set(pos.x, gy, pos.z));
      sfx.crash(Math.min(3, size / 5), dist);
      fx.addShake(Math.min(1.4, (size / 6) * Math.min(1, 45 / Math.max(dist, 8))));
      fx.ring(pos.x, pos.z, Math.min(40, 6 + size), 1.4);
      fx.dust(pos.x, gy + 0.4, pos.z, Math.min(12, 2 + r * 0.6), Math.min(50, 12 + Math.round(size)), [0.62, 0.54, 0.56], 3.5);
      _bbox.min.set(pos.x - r * 0.8, gy, pos.z - r * 0.8);
      _bbox.max.set(pos.x + r * 0.8, gy + 2, pos.z + r * 0.8);
      if (cars && r >= 1) cars.crush(_bbox);
      if (r >= 2.5) crushLots(_bbox);
      emit({ kind: 'crash', x: pos.x, z: pos.z, r: r + 12, power: 2 + size / 8 });
    };
    let tick = 0, rumbleT = 0, dustT = 0, crushT = 0;
    anims.push({
      t: 0,
      step(a, dt) {
        if (S.phase === 'erasing' || S.phase === 'gone' || S.cuts) {
          rolling = false;
          return false;
        }
        if (S.phase === 'build') {
          uni.uBuild.value = falling ? Math.min(1, a.t / 0.45) : Math.min(1, a.t / dur);
          if (uni.uBuild.value >= 1 && (!falling || a.t > 0.35)) {
            S.phase = 'stand';
            if (!falling) start();
          }
          if (!falling) return true;
        }
        const gy = groundHeight(pos.x, pos.z);
        if (falling) {
          vy -= 9.8 * 1.4 * dt;
          pos.y += vy * dt;
          if (pos.y <= gy) {
            pos.y = gy;
            land(gy);
            falling = false;
            vy = 0;
            if (!rolling) start();
            vel.multiplyScalar(0.7);
          }
        } else {
          pos.y += (gy - pos.y) * Math.min(1, dt * 12);
        }
        if (!rolling) {
          place();
          return true;
        }
        const sp = vel.length();
        if (sp > 0.02) {
          pos.addScaledVector(vel, dt);
          _bax.crossVectors(UP, vel).normalize();
          q.premultiply(_bq.setFromAxisAngle(_bax, (sp * dt) / r));
          // (the bigger it is, the further it goes)
          vel.multiplyScalar(Math.max(0, 1 - dt * (0.08 + 0.5 / (1 + r))));
        }
        // the houses on the one side: a big ball brings one down and goes on into it, slower; a small one bounces off
        if (vel.x < 0 && blocked(pos.x - r * 0.9, pos.z) && pos.x - r * 0.9 < WALK_X0 + 0.5) {
          if (r >= 2.5 && sp > 2.5) {
            _bbox.min.set(pos.x - r, 0, pos.z - r * 0.8);
            _bbox.max.set(pos.x + r, 4, pos.z + r * 0.8);
            crushLots(_bbox);
            vel.multiplyScalar(0.55);
            const dist = ctx.camera.position.distanceTo(pos);
            sfx.crash(Math.min(3, size / 6), dist);
            fx.addShake(Math.min(1.2, (size / 8) * Math.min(1, 45 / Math.max(dist, 8))));
          } else {
            vel.x = -vel.x * 0.45;
            pos.x = Math.max(pos.x, WALK_X0 + 0.5 + r * 0.9);
            sfx.crash(Math.min(1.5, size / 6), ctx.camera.position.distanceTo(pos));
          }
        }
        // the promenade's railing on the other (but for the pier)
        const onPier = Math.abs(pos.z - PIER.z) < PIER.half - r;
        if (vel.x > 0 && !onPier && pos.x + r * 0.9 > PROM_X1 - 0.4) {
          vel.x = -vel.x * 0.45;
          pos.x = PROM_X1 - 0.4 - r * 0.9;
          sfx.crash(Math.min(1.5, size / 6), ctx.camera.position.distanceTo(pos));
        }
        if (pos.z < Z0 + r || pos.z > Z1 - r) vel.set(0, 0, 0);
        // the palms in its way: knocked down (a small ball bounces off them)
        if (palms && palms.near) {
          for (const i of palms.near(pos.x, pos.z, r * 0.9 + 0.35)) {
            if (r >= 0.9) {
              palms.cut({ i, point: { y: Math.min(1.2, r) } }, UP, 1, fx, { position: { x: pos.x - vel.x, z: pos.z - vel.z } });
              vel.multiplyScalar(0.88);
            } else {
              vel.negate().multiplyScalar(0.5);
            }
          }
        }
        // the cars under it
        crushT += dt;
        if (cars && crushT > 0.08) {
          crushT = 0;
          if (r >= 1) {
            _bbox.min.set(pos.x - r * 0.7, 0, pos.z - r * 0.7);
            _bbox.max.set(pos.x + r * 0.7, 2, pos.z + r * 0.7);
            const n = cars.crush(_bbox);
            if (n) {
              const dist = ctx.camera.position.distanceTo(pos);
              sfx.crash(Math.min(2.5, 0.8 + n * 0.5), dist);
              fx.addShake(Math.min(0.8, 0.25 * n * Math.min(1, 40 / Math.max(dist, 8))));
              vel.multiplyScalar(r >= 3 ? 0.94 : 0.8);
            }
          } else if (cars.nearest(pos.x, pos.z, r + 1.3)) {
            vel.negate().multiplyScalar(0.5);
          }
        }
        // the people in its way, out of it; its rumble, its dust
        tick += dt;
        if (tick > 0.25 && sp > 1) {
          tick = 0;
          emit({ kind: 'car', x: pos.x + vel.x * 0.6, z: pos.z + vel.z * 0.6, r: r + 1 });
        }
        rumbleT += dt;
        if (rumbleT > 0.6 && sp > 1.5) {
          rumbleT = 0;
          sfx.rumble(Math.min(2.5, (0.3 + r / 5) * Math.min(1, sp / 10)), 0.8);
          const dist = ctx.camera.position.distanceTo(pos);
          if (dist < 60) fx.addShake(Math.min(0.3, (r / 25) * Math.min(1, sp / 10) * (1 - dist / 60)));
        }
        dustT += dt;
        if (dustT > 0.12 && sp > 2) {
          dustT = 0;
          fx.dust(pos.x - (vel.x / sp) * r * 0.8, gy + 0.2, pos.z - (vel.z / sp) * r * 0.8, Math.min(5, 0.6 + r * 0.3), 2, [0.6, 0.54, 0.56], 1.6);
        }
        place();
        if (sp <= 0.25) {
          vel.set(0, 0, 0);
          rolling = false;
          return false;
        }
        return true;
      },
    });
    return S;
  }

  // ---- a line drawn along the ground: a wall there (as high as a man and a half), its own path
  function createWall(path, opts) {
    const H = 2.6, T = 0.5;
    // (the path evened: a point every 0.7 m)
    const pts = [path[0].clone()];
    for (let i = 1; i < path.length; i++) {
      const a = pts[pts.length - 1], b = path[i];
      const d = Math.hypot(b.x - a.x, b.z - a.z);
      if (d > 0.7) pts.push(b.clone());
    }
    if (pts.length < 2) return null;
    const pos = [];
    const side = (i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1;
      return [-dz / l, dx / l];
    };
    const quad = (a, b, c, d) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
    const ring = pts.map((p, i) => {
      const [sx, sz] = side(i);
      const y0 = groundHeight(p.x, p.z) - 0.1, y1 = groundHeight(p.x, p.z) + H;
      return {
        bl: [p.x + sx * T / 2, y0, p.z + sz * T / 2], br: [p.x - sx * T / 2, y0, p.z - sz * T / 2],
        tl: [p.x + sx * T / 2, y1, p.z + sz * T / 2], tr: [p.x - sx * T / 2, y1, p.z - sz * T / 2],
      };
    });
    for (let i = 0; i < ring.length - 1; i++) {
      const a = ring[i], b = ring[i + 1];
      quad(a.bl, b.bl, b.tl, a.tl);
      quad(b.br, a.br, a.tr, b.tr);
      quad(a.tl, b.tl, b.tr, a.tr);
    }
    const f = ring[0], l = ring[ring.length - 1];
    quad(f.br, f.bl, f.tl, f.tr);
    quad(l.bl, l.br, l.tr, l.tl);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.computeVertexNormals();
    geo.computeBoundingBox();
    const uni = openUniforms(new THREE.Matrix4());
    uni.uSpanY.value.set(0, H + 1);
    let len = 0;
    for (let i = 1; i < pts.length; i++) len += pts[i].distanceTo(pts[i - 1]);
    const mat = drawnMaterial(opts.color, uni, new THREE.Vector3(len, H, T), false);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.matrixAutoUpdate = false;
    mesh.matrixWorldAutoUpdate = false;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.layers.enable(MIRROR_LAYER);
    mesh.customDepthMaterial = openDepth(uni);
    mesh.userData.rest = new THREE.Matrix4();
    mesh.userData.uni = uni;
    root.add(mesh);
    const S = {
      mesh, geo, M: new THREE.Matrix4(), uni, w: len, h: H, T, minU: 0, maxU: len, color: opts.color, colliders: [], phase: 'build',
      planes: [], wall: pts, piece: { meshes: [mesh], uni, planes: [], parts: [] },
    };
    solids.push(S);
    for (let i = 0; i < pts.length; i++) {
      const c = { x: pts[i].x, z: pts[i].z, r: 0.45, drawn: true };
      colliders.push(c);
      S.colliders.push(c);
    }
    const mid = pts[Math.floor(pts.length / 2)];
    sfx.whoosh(0.6);
    sfx.rumble(0.6, 0.9);
    fx.dustLine(pts[0].x, pts[0].z, pts[pts.length - 1].x, pts[pts.length - 1].z, 0.3, Math.min(40, 6 + Math.round(len)), 1.6);
    if (cars) cars.crush(footBox(S));
    emit({ kind: 'create', x: mid.x, z: mid.z, r: len / 2 + 6, power: 1 });
    const dur = 0.9;
    anims.push({
      t: 0,
      step(a) {
        uni.uBuild.value = Math.min(1, a.t / dur);
        if (a.t >= dur) {
          S.phase = 'stand';
          return false;
        }
        return true;
      },
    });
    return S;
  }

  // a drawn thing standing: where its foot is on the ground, a row of circles nobody walks or drives through
  function addColliders(S) {
    const pts = S.shapePts || [];
    let u0 = 1e9, u1 = -1e9;
    for (const [u, v] of pts) {
      if (v < 2.0) {
        u0 = Math.min(u0, u);
        u1 = Math.max(u1, u);
      }
    }
    if (!(u1 > u0)) return;
    const r = Math.max(0.4, S.T / 2);
    const n = Math.max(1, Math.ceil((u1 - u0) / (r * 1.1)));
    for (let k = 0; k <= n; k++) {
      const u = u0 + ((u1 - u0) * k) / n;
      const p = new THREE.Vector3(u, 0, 0).applyMatrix4(S.M);
      const c = { x: p.x, z: p.z, r, drawn: true };
      colliders.push(c);
      S.colliders.push(c);
    }
  }
  function dropColliders(S) {
    for (const c of S.colliders) {
      const k = colliders.indexOf(c);
      if (k >= 0) colliders.splice(k, 1);
    }
    S.colliders.length = 0;
  }

  function eraseSolid(S) {
    if (S.phase === 'gone' || S.phase === 'erasing') return false;
    S.phase = 'erasing';
    dropColliders(S);
    sfx.rub(0.9);
    const c = new THREE.Vector3().setFromMatrixPosition(S.mesh.matrixWorld);
    emit({ kind: 'erase', x: c.x, z: c.z, r: Math.max(S.w, S.T) / 2 + 6, power: 1 });
    const pieces = S.pieces || [S.piece];
    anims.push({
      t: 0, dur: 1.2,
      step(a) {
        const k = Math.min(1, a.t / a.dur);
        for (const p of pieces) setU(p, 'uErase', k);
        if (Math.random() < 0.7) {
          if (S.wall) _v.copy(S.wall[Math.floor(Math.random() * S.wall.length)]).setY(S.h * (1 - k));
          else _v.set(S.minU + Math.random() * S.w, S.h * (1 - k), 0).applyMatrix4(S.M);
          fx.dust(_v.x, _v.y, _v.z, 1.6, 1, [0.86, 0.8, 0.78], 2);
        }
        if (k >= 1) {
          for (const p of pieces) dropPiece(p);
          S.phase = 'gone';
          solids.splice(solids.indexOf(S), 1);
          return false;
        }
        return true;
      },
    });
    return true;
  }

  // a drawn thing cut: its rest-space plane from the world's; the top tips away from the eye
  function cutSolid(S, n, d) {
    if (S.wall) return eraseSolid(S);
    if (S.phase !== 'stand' || S.cuts >= 1) return false;
    const inv = new THREE.Matrix4().copy(S.M).invert();
    // (a plane carried into the thing's own frame: n' = Mᵀn, d' = d - n·t)
    const nW = n.clone();
    let dW = d;
    if (nW.y < 0) { nW.negate(); dW = -dW; }
    const nL = nW.clone().transformDirection(inv);
    const pW = nW.clone().multiplyScalar(dW);
    const pL = pW.applyMatrix4(inv);
    const dL = nL.dot(pL);
    if (nL.y < 0.25) return false;
    // (the cut's height at the thing's middle)
    const um = (S.minU + S.maxU) / 2;
    const yc = (dL - nL.x * um) / nL.y;
    if (!(yc > 0.3 && yc < S.h - 0.2)) return false;
    S.cuts = (S.cuts || 0) + 1;
    const keep = new THREE.Vector4(nL.x, nL.y, nL.z, dL);
    const fall = new THREE.Vector4(-nL.x, -nL.y, -nL.z, -dL);
    S.uni.uCut0.value.copy(keep);
    S.uni.uCutGlow.value = 1;
    // (the falling part: the same thing, drawn again with the other side cut away)
    const uni2 = openUniforms(new THREE.Matrix4());
    uni2.uCut0.value.copy(fall);
    uni2.uSpanY.value.copy(S.uni.uSpanY.value);
    uni2.uCutGlow.value = 1;
    const mat2 = drawnMaterial(S.color, uni2, new THREE.Vector3(S.w, S.h, S.T), S.uni.uWin.value > 0.5);
    uni2.uBuild.value = 1;
    uni2.uSeed.value = S.uni.uSeed.value;
    const m2 = new THREE.Mesh(S.geo, mat2);
    m2.matrixAutoUpdate = false;
    m2.matrixWorldAutoUpdate = false;
    m2.frustumCulled = false;
    m2.castShadow = true;
    m2.receiveShadow = true;
    m2.layers.enable(MIRROR_LAYER);
    m2.customDepthMaterial = openDepth(uni2);
    m2.userData.rest = S.M.clone();
    m2.userData.uni = uni2;
    root.add(m2);
    const top = { meshes: [m2], uni: uni2, planes: [fall], parts: [] };
    S.pieces = [S.piece];
    sfx.snip();
    // (it tips away from the eye, over the cut's far edge)
    const toEye = new THREE.Vector3().setFromMatrixColumn(S.M, 2).setY(0).normalize();
    const away = toEye.clone().negate();
    const axis = new THREE.Vector3().crossVectors(UP, away).normalize();
    const pivot = new THREE.Vector3(um, yc, -S.T / 2).applyMatrix4(S.M);
    const corners = [];
    for (const u of [S.minU, S.maxU]) for (const v of [yc, S.h]) for (const z of [-S.T / 2, S.T / 2]) corners.push(new THREE.Vector3(u, v, z).applyMatrix4(S.M));
    for (let k = 0; k < 20; k++) {
      _v.set(S.minU + Math.random() * S.w, yc, (Math.random() - 0.5) * S.T).applyMatrix4(S.M);
      fx.sparks(_v.x, _v.y, _v.z, 2, [1.0, 0.8, 0.45], 3, 0.7, 0.1);
    }
    const c = new THREE.Vector3().setFromMatrixPosition(S.M);
    emit({ kind: 'cut', x: c.x, z: c.z, r: S.w / 2 + 8, power: 1 + S.h / 10 });
    anims.push({
      t: 0, dur: 0.9,
      step(a) {
        S.uni.uCutGlow.value = Math.max(0, 1 - a.t / a.dur);
        return a.t < a.dur;
      },
    });
    // (if cut low, what stands is not in the way any more above its stump: it stays in the way)
    fallPiece(top, pivot, axis, corners, S.h - yc, [S.color.r, S.color.g, S.color.b], 0.08);
    return true;
  }

  // ---- picking: what a ray from the eye meets first
  const _ray = new THREE.Ray(), _p = new THREE.Vector3(), _hit = new THREE.Vector3();
  const caster = new THREE.Raycaster();
  function standsAt(S, p) {
    if (!S.bottom) return true;
    for (const c of S.bottom.planes) if (c.x * p.x + c.y * p.y + c.z * p.z > c.w) return false;
    return true;
  }
  function pick(ray, what = {}) {
    let best = null;
    const consider = (h) => {
      if (h && (!best || h.dist < best.dist)) best = h;
    };
    // houses
    for (const S of state) {
      if (S.phase === 'gone' || S.phase === 'erasing') continue;
      const t0 = ray.intersectBox(S.box, _hit);
      if (!t0) continue;
      // (the first point in the box that is still standing: along the ray through the box)
      const tIn = ray.origin.distanceTo(_hit);
      for (let k = 0; k < 24; k++) {
        const t = tIn + k * 1.2;
        ray.at(t, _p);
        if (!S.box.containsPoint(_p)) break;
        if (standsAt(S, _p)) {
          consider({ kind: 'lot', i: S.i, dist: t, point: _p.clone() });
          break;
        }
      }
    }
    // drawn things
    if (solids.length) {
      caster.ray.copy(ray);
      caster.far = 2000;
      for (const S of solids) {
        if (S.phase !== 'stand' && S.phase !== 'build') continue;
        S.mesh.matrixWorld.copy(S.mesh.matrix);
        const hits = caster.intersectObject(S.mesh, false);
        for (const h of hits) {
          // (above a cut: that part has gone)
          const pl = S.uni.uCut0.value;
          _p.copy(h.point).applyMatrix4(_m.copy(S.M).invert());
          if (pl.x * _p.x + pl.y * _p.y + pl.z * _p.z > pl.w) continue;
          consider({ kind: 'solid', S, dist: h.distance, point: h.point.clone() });
          break;
        }
      }
    }
    if (cars && what.cars !== false) consider(cars.pick(ray));
    if (palms && what.palms !== false) consider(palms.pick(ray));
    return best;
  }

  // where a ray from the eye meets the ground (or a roof, or a drawn thing's top) - for standing a drawing on
  function groundHit(ray, maxD = 420) {
    let best = null;
    // the ground: step along to where the ray goes under it
    if (ray.direction.y < -1e-4) {
      let t = (CURB - ray.origin.y) / ray.direction.y;
      if (t > 0 && t < maxD) {
        ray.at(t, _p);
        const gy = groundHeight(_p.x, _p.z);
        t = (gy - ray.origin.y) / ray.direction.y;
        ray.at(t, _p);
        best = { dist: t, point: _p.clone(), on: 'ground' };
      }
    }
    // a roof
    for (const S of state) {
      if (S.phase !== 'whole') continue;
      const top = new THREE.Plane(UP, -S.L.H);
      const p = ray.intersectPlane(top, new THREE.Vector3());
      if (!p) continue;
      if (p.x < S.box.min.x || p.x > WALK_X0 || p.z < S.L.z0 || p.z > S.L.z1) continue;
      const d = ray.origin.distanceTo(p);
      if (!best || d < best.dist) best = { dist: d, point: p, on: 'roof' };
    }
    // the front of a house: a drawing on it stands on the sidewalk before it
    const front = pick(ray, { cars: false, palms: false });
    if (front && front.kind === 'lot' && (!best || front.dist < best.dist - 0.5)) {
      const p = front.point.clone();
      if (p.y > 1.5) {
        // (drawn on a wall high up: it stands on the roof above)
        best = { dist: front.dist, point: new THREE.Vector3(Math.min(p.x, WALK_X0 - 1), state[front.i].L.H, p.z), on: 'roof' };
      } else {
        best = { dist: front.dist, point: new THREE.Vector3(WALK_X0 + 0.6, CURB, p.z), on: 'ground' };
      }
    }
    return best;
  }

  if (palms) {
    palms.onFall = (tip, f) => {
      const box = new THREE.Box3().setFromPoints([new THREE.Vector3(f.x, 0, f.z), tip]).expandByScalar(1.2);
      if (cars) cars.crush(box);
      sfx.crash(0.5, ctx.camera.position.distanceTo(tip));
      emit({ kind: 'crash', x: tip.x, z: tip.z, r: 10, power: 1.5 });
    };
  }

  // ---- for building every program before the first frame: one triangle of each kind of opened material, out of sight
  const warmers = [];
  function warm() {
    // (the paper and the sketch behind the houses, shown for the first frames: the sketch behind the first house, out of view)
    if (paperGround) {
      paperGround.visible = true;
      paperGround.frustumCulled = false;
    }
    // (out of view as it is: drawn all the same, or its program is not built)
    if (sketches[0]) {
      sketches[0].visible = true;
      sketches[0].frustumCulled = false;
    }
    const kinds = new Map();
    for (const m of lotMeshes) {
      const key = m.material.uuid;
      if (!kinds.has(key)) kinds.set(key, m);
    }
    for (const m of kinds.values()) {
      const g = new THREE.BufferGeometry();
      for (const k in m.geometry.attributes) g.setAttribute(k, m.geometry.attributes[k]);
      const a = m.geometry.index.array;
      g.setIndex(new THREE.BufferAttribute(a.slice(0, 3), 1));
      // (out of sight, far under the street: drawn - and into the shadow - for the first frames, so every program is built)
      const rest = new THREE.Matrix4().makeTranslation(0, -500, 0).multiply(m.matrixWorld);
      const piece = makePiece([{ g, src: m, rest }], [], [0, 10]);
      warmers.push(piece);
    }
    const s = createSolid([[0, 0], [1, 0], [1, 1], [0, 1]], { origin: new THREE.Vector3(WALK_X0 - 30, -20, 0), right: new THREE.Vector3(1, 0, 0), normal: new THREE.Vector3(0, 0, 1) },
      { color: new THREE.Color(0.8, 0.7, 0.6), silent: true });
    s.uni.uBuild.value = 1;
    warmers.push(s.piece);
  }
  function unwarm() {
    if (paperGround) {
      paperGround.visible = opened.size > 0;
      paperGround.frustumCulled = true;
    }
    if (sketches[0]) {
      sketches[0].visible = opened.has(0);
      sketches[0].frustumCulled = true;
    }
    for (const p of warmers) {
      for (const m of p.meshes) root.remove(m);
    }
    warmers.length = 0;
    solids.length = 0;
  }

  return {
    state, solids, pick, groundHit, eraseLot, cutLot, createSolid, createBall, createWall, eraseSolid, cutSolid, warm, unwarm,
    erase(hit) {
      if (!hit) return false;
      if (hit.kind === 'lot') return eraseLot(hit.i);
      if (hit.kind === 'solid') return eraseSolid(hit.S);
      if (hit.kind === 'car' && cars) return cars.erase(hit);
      if (hit.kind === 'palm' && palms) return palms.erase(hit, fx);
      return false;
    },
    cut(hit, n, d) {
      if (!hit) return false;
      if (hit.kind === 'lot') return cutLot(hit.i, n, d);
      if (hit.kind === 'solid') return cutSolid(hit.S, n, d);
      if (hit.kind === 'car' && cars) return cars.crushOne(hit);
      if (hit.kind === 'palm' && palms) return palms.cut(hit, n, d, fx, ctx.camera);
      return false;
    },
    update(dt) {
      for (let k = anims.length - 1; k >= 0; k--) {
        const a = anims[k];
        a.t += dt;
        if (!a.step(a, dt)) anims.splice(k, 1);
      }
    },
  };
}
