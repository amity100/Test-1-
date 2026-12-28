// Every surface of the street drawn by three.js's own physical material, with a little more laid into it (onBeforeCompile):
// the brush's strokes over the colour, the light the corners keep from it (ambient occlusion baked in Blender, the _ao attribute),
// a warm edge where the sun is behind, the evening's haze, the palms and the flowers moving in the wind, and - on the street and
// the sidewalks - the water lying in patches and the city upside down in it (render/mirror.js).
import * as THREE from 'three';
import { LOOK, SUN_DIR } from './look.js';
import { STREET_X0, STREET_X1, WALK_X0 } from '../world/layout.js';

const F1 = (v) => v.toFixed(2);

export const U = {
  uTime: { value: 0 },
  uSunDir: { value: SUN_DIR.clone() },
  uSunCol: { value: LOOK.sun.clone() },
  uFogCool: { value: LOOK.fogCool.clone() },
  uFogWarm: { value: LOOK.fogWarm.clone() },
  uFogK: { value: LOOK.fogK },
  uFogH: { value: LOOK.fogH },
  uBrush: { value: null },
  uBrushK: { value: LOOK.brushK },
  uRimK: { value: LOOK.rimK },
  uMirror: { value: null },
  uMirrorMat: { value: new THREE.Matrix4() },
  uMirrorOn: { value: 0 },
  uMirrorLod: { value: 5 },
  uPuddles: { value: null },
  uWet: { value: 1 },
  uWinK: { value: LOOK.winK },
  uSpillK: { value: 1.0 },
};

const VERT_HEAD = /* glsl */ `
varying vec3 vWPos;
varying vec3 vWNrm;
#ifdef USE_AO_ATTR
attribute float _ao;
varying float vAO;
#endif
#ifdef USE_SWAY
uniform float uTime;
uniform float uSwayK;
uniform float uSwayBase;
#endif
`;

const VERT_SWAY = /* glsl */ `
#ifdef USE_SWAY
{
  vec3 ip = modelMatrix[3].xyz;
  #ifdef USE_INSTANCING
    ip += (modelMatrix * vec4(instanceMatrix[3].xyz, 0.0)).xyz;
  #endif
  float ph = dot(ip, vec3(0.31, 0.0, 0.17));
  float h = max(transformed.y - uSwayBase, 0.0);
  float k = h * h * uSwayK;
  transformed.x += sin(uTime * 1.1 + ph) * k + sin(uTime * 2.9 + ph * 1.7 + transformed.y * 0.7) * k * 0.22;
  transformed.z += cos(uTime * 0.83 + ph * 1.3) * k * 0.6;
}
#endif
`;

const VERT_WORLD = /* glsl */ `
{
  vec4 sWP = vec4(transformed, 1.0);
  vec3 sN = objectNormal;
  #ifdef USE_INSTANCING
    sWP = instanceMatrix * sWP;
    sN = mat3(instanceMatrix) * sN;
  #endif
  sWP = modelMatrix * sWP;
  vWPos = sWP.xyz;
  vWNrm = normalize(mat3(modelMatrix) * sN);
  #ifdef USE_AO_ATTR
    vAO = _ao;
  #endif
}
`;

const FRAG_HEAD = /* glsl */ `
varying vec3 vWPos;
varying vec3 vWNrm;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uFogCool;
uniform vec3 uFogWarm;
uniform float uFogK;
uniform float uFogH;
uniform sampler2D uBrush;
uniform float uBrushK;
uniform float uRimK;
uniform float uWinK;
uniform float uSpillK;
#ifdef USE_AO_ATTR
varying float vAO;
#endif
#ifdef USE_WET
uniform sampler2D uMirror;
uniform mat4 uMirrorMat;
uniform float uMirrorOn;
uniform float uMirrorLod;
uniform sampler2D uPuddles;
uniform float uWet;
uniform float uWetK;
uniform float uTime;
#endif
// the drops of a light rain on the water: rings growing and fading, one at a time in each cell of the street
vec2 dripRing(vec2 p, float t) {
  vec2 c = floor(p / 1.3);
  vec2 f = fract(p / 1.3) - 0.5;
  float h = fract(sin(dot(c, vec2(12.9898, 78.233))) * 43758.5453);
  vec2 o = vec2(fract(h * 7.13), fract(h * 13.71)) - 0.5;
  vec2 d = f - o * 0.55;
  float r = length(d) * 1.3;
  float ph = fract(t * 0.45 + h);
  float rr = ph * 0.55;
  float ring = sin((r - rr) * 70.0) * exp(-abs(r - rr) * 36.0) * (1.0 - ph) * (1.0 - ph);
  return d / max(length(d), 1e-3) * ring;
}
float brushT(vec3 p, vec3 n, float s) {
  vec3 w = pow(abs(n), vec3(4.0));
  w /= (w.x + w.y + w.z + 1e-4);
  return texture2D(uBrush, p.zy * s).r * w.x + texture2D(uBrush, p.xz * s).r * w.y + texture2D(uBrush, p.xy * s).r * w.z;
}
`;

const FRAG_BRUSH = /* glsl */ `
#ifndef NO_BRUSH
{
  vec3 bn = normalize(vWNrm);
  // the strokes a hand leaves (about a metre long), and the slow drift of the paint's mix over a wall
  float b1 = brushT(vWPos, bn, 0.8) - 0.5;
  float b2 = brushT(vWPos + vec3(3.1, 1.7, 5.3), bn, 0.11) - 0.5;
  float bk = uBrushK;
  diffuseColor.rgb *= 1.0 + (b1 * 0.9 + b2 * 0.45) * bk;
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.08, 0.97, 0.9), clamp(b2 * 2.0, 0.0, 1.0) * bk);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.92, 0.95, 1.08), clamp(-b2 * 2.0, 0.0, 1.0) * bk);
}
#endif
`;

// A window's room, given depth: the picture behind the glass (tex/windows.jpg, its cells) taken as the back wall of a box set into
// the building, the ray from the eye followed in; where it meets a side wall, the floor or the ceiling first, the picture's edge
// drawn out toward the glass, in shade. The box's frame comes from how the picture lies on the glass (its derivatives), so it
// works on any wall, whichever way it faces
const FRAG_ROOM = /* glsl */ `
#ifdef USE_EMISSIVEMAP
{
  vec2 ruv = vEmissiveMapUv;
  float row = floor(ruv.y * 6.0);
  float cols = row >= 4.0 ? 4.0 : 8.0;
  vec2 c0 = vec2(floor(ruv.x * cols) / cols, row / 6.0) + 0.004;
  vec2 c1 = c0 + vec2(1.0 / cols, 1.0 / 6.0) - 0.008;
  vec3 q0 = dFdx(vWPos), q1 = dFdy(vWPos);
  vec2 s0 = dFdx(ruv), s1 = dFdy(ruv);
  float det = s0.x * s1.y - s1.x * s0.y;
  det = abs(det) < 1e-12 ? 1e-12 : det;
  vec3 dPdu = (q0 * s1.y - q1 * s0.y) / det;
  vec3 dPdv = (q1 * s0.x - q0 * s1.x) / det;
  float lu = max(length(dPdu), 1e-4), lv = max(length(dPdv), 1e-4);
  vec3 Tu = dPdu / lu, Tv = dPdv / lv;
  vec3 Nin = normalize(cross(Tu, Tv));
  vec3 R = normalize(vWPos - cameraPosition);
  float rn = max(dot(R, Nin), 0.02);
  vec2 dir = vec2(dot(R, Tu), dot(R, Tv));
  vec2 sz = (c1 - c0) * vec2(lu, lv);
  vec2 pm = clamp((ruv - c0) * vec2(lu, lv), vec2(0.0), sz);
  float D = row >= 4.0 ? 5.5 : 3.0;
  float tx = dir.x > 1e-4 ? (sz.x - pm.x) / dir.x : (dir.x < -1e-4 ? -pm.x / dir.x : 1e6);
  float ty = dir.y > 1e-4 ? (sz.y - pm.y) / dir.y : (dir.y < -1e-4 ? -pm.y / dir.y : 1e6);
  float tb = D / rn;
  float t = min(tb, min(tx, ty));
  vec2 hit = clamp(pm + dir * t, vec2(0.0), sz);
  float depth = clamp(rn * t / D, 0.0, 1.0);
  vec3 room;
  float shade = 1.0;
  if (t < tb - 1e-3) {
    // (which: a side wall, or the floor - v runs down the glass - or the ceiling. Their colour the room's own, softened: the back
    // wall's picture dragged along them would streak)
    // (a room's walls in its own colour - the back wall's, taken at its middle, soft; a cafe's dark wood, lit warm from the lamps
    // under its ceiling and dim toward the floor)
    float fy = clamp(hit.y / sz.y, 0.0, 1.0);
    vec3 shopWall = mix(vec3(0.42, 0.25, 0.12), vec3(0.09, 0.05, 0.03), smoothstep(0.0, 0.85, fy));
    room = row >= 4.0 ? shopWall : textureLod(emissiveMap, mix(c0, c1, vec2(0.5, 0.4)), 5.0).rgb * vec3(0.9, 0.72, 0.56);
    shade = tx < ty ? 0.55 + 0.45 * depth : (dir.y > 0.0 ? 0.3 + 0.3 * depth : 0.45 + 0.3 * depth);
  } else {
    room = textureGrad(emissiveMap, c0 + hit / vec2(lu, lv), s0, s1).rgb;
    // (a cafe's back wall in the warm of its lamps, as the reference paints it: the bottles' colours gone gold, not a shelf of
    // coloured squares)
    if (row >= 4.0) room = mix(room, vec3(dot(room, vec3(0.3, 0.59, 0.11))) * vec3(1.3, 0.86, 0.5), 0.85);
  }
  totalEmissiveRadiance *= room * shade;
  // (dusk: about half the rooms lit, warm, the rest dim with the evening; the shops below - the atlas's big cells - always lit.
  // Which window this is: its own corner, found back from where the pixel lies on it)
  vec3 wC = vWPos - Tu * (pm.x - sz.x * 0.5) - Tv * (pm.y - sz.y * 0.5);
  vec3 wid = floor(wC * 0.8);
  float wh = fract(sin(dot(wid, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
  float shop = row >= 4.0 ? 1.0 : 0.0;
  float litW = max(shop, step(0.3, wh));
  vec3 warmT = mix(vec3(1.0, 0.74, 0.46), vec3(1.0, 0.86, 0.62), fract(wh * 7.3));
  totalEmissiveRadiance *= mix(vec3(0.16, 0.13, 0.24), warmT * mix(3.0, 4.8, shop), litW) * uWinK;
}
#endif
`;

const FRAG_WET_ROUGH = /* glsl */ `
#ifdef USE_WET
  vec3 wetM = texture2D(uPuddles, vWPos.xz / 64.0).rgb;
  #ifdef ROAD_LINES
    // (the gutters along the curbs hold the water longest)
    float gut = max(1.0 - smoothstep(0.15, 0.9, vWPos.x - (${F1(STREET_X0)})), 1.0 - smoothstep(0.15, 0.9, ${F1(STREET_X1)} - vWPos.x));
    wetM.r = max(wetM.r, gut * 0.95);
    wetM.g = max(max(wetM.g, gut), 0.85);
  #endif
  float wWater = smoothstep(0.15, 0.85, wetM.r) * uWet * uWetK;
  float wDamp = wetM.g * uWet * uWetK;
  #ifdef ROAD_LINES
    // (the road wet all over, as the reference's: no pools with edges on it, a film of water over all of it)
    wWater = mix(0.42 * uWet * uWetK, wWater, 0.3);
  #endif
  roughnessFactor = mix(roughnessFactor, mix(roughnessFactor * 0.7, 0.06, wWater), max(wWater, wDamp * 0.5));
#endif
`;

const FRAG_WET_NORMAL = /* glsl */ `
#ifdef USE_WET
{
  // water lies flat: the stone's bumps drown in it; and the rain's rings on it
  normal = normalize(mix(normal, nonPerturbedNormal, wWater * 0.9));
  vec2 rp = dripRing(vWPos.xz, uTime) + dripRing(vWPos.xz * 1.37 + 5.1, uTime * 1.13) * 0.7;
  normal = normalize(normal + (viewMatrix * vec4(rp.x, 0.0, rp.y, 0.0)).xyz * 0.35 * wWater);
}
#endif
`;

const FRAG_AO = /* glsl */ `
#ifdef USE_AO_ATTR
{
  float aoA = clamp(vAO, 0.0, 1.0);
  reflectedLight.indirectDiffuse *= aoA;
  reflectedLight.indirectSpecular *= aoA;
  reflectedLight.directDiffuse *= mix(1.0, aoA, 0.3);
}
#endif
#ifdef USE_WET
  // (the sun's own highlight on the water is drawn by the mirror, where the disc is: the light's, a little higher, would be a
  // second sun on the street)
  reflectedLight.directSpecular *= 1.0 - wWater * 0.92;
#endif
`;

const FRAG_FINAL = /* glsl */ `
{
  vec3 Vv = normalize(cameraPosition - vWPos);
  vec3 Nn = normalize(vWNrm);
  float fr = pow(1.0 - clamp(dot(Nn, Vv), 0.0, 1.0), 3.0);
  float back = clamp(dot(-Vv, uSunDir) * 0.5 + 0.5, 0.0, 1.0);
  float facing = clamp(dot(Nn, uSunDir), 0.0, 1.0);
  outgoingLight += uSunCol * diffuseColor.rgb * fr * back * back * back * facing * uRimK;
  // the warm light of the shops and their terraces spilling onto what is in front of them, on the hotels' side - cheaper than
  // lights, and as a painter has it: the sidewalk gold before every cafe, the awnings lit from under, the wall over them
  {
    float sx = vWPos.x - (${F1(WALK_X0)});
    float low = 1.0 - smoothstep(3.6, 7.5, vWPos.y);
    float spill = exp(-max(sx, 0.0) / 3.0) * low * step(-0.5, sx) * step(vWPos.x, ${F1(STREET_X0 + 0.4)});
    float sface = 0.25 + 0.75 * clamp(Nn.x, 0.0, 1.0) + 0.5 * clamp(Nn.y, 0.0, 1.0) + 0.6 * clamp(-Nn.y, 0.0, 1.0) * step(2.4, vWPos.y);
    float upl = clamp(Nn.x, 0.0, 1.0) * step(sx, 0.8) * step(-0.5, sx) * smoothstep(3.4, 4.2, vWPos.y) * exp(-max(vWPos.y - 4.0, 0.0) / 2.6);
    outgoingLight += diffuseColor.rgb * vec3(1.0, 0.6, 0.3) * uSpillK * (spill * sface * 1.1 + upl * 0.7);
  }
#ifdef USE_WET
  // the water lying on the stone: darker where wet, and the city and the sky in it - patches of water, almost nothing looking
  // straight down, more down the street (the owner's word on the game's look, GRAPHICS_ROLLOUT.md)
  float ndv = clamp(Vv.y, 0.0, 1.0);
  // (more than the physics gives: the painter's wet street, bright with what it reflects even close by)
  float F = mix(0.03 + 0.97 * pow(1.0 - ndv, 5.0), 0.1 + 0.9 * pow(1.0 - ndv, 3.0), 0.75);
  outgoingLight *= 1.0 - max(wWater * 0.32, wDamp * 0.2);
  if (uMirrorOn > 0.5) {
    vec4 mc = uMirrorMat * vec4(vWPos.x, 0.0, vWPos.z, 1.0);
    vec2 muv = mc.xy / mc.w;
    // (the normal as the stone's own bumps and the water's ripples turn it, back in the world: it bends the picture in the water)
    vec3 wn = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
    muv += wn.xz * mix(0.05, 0.012, wWater) * vec2(1.0, 0.6);
    muv = clamp(muv, vec2(0.001), vec2(0.999));
    #ifdef ROAD_LINES
      // (the road wet all over, as the reference has it: the city in it nearly as sharp as in the water, drawn out longer)
      float lod = mix(uMirrorLod * 0.36, 0.6, wWater);
      float st = mix(0.05, 0.012, wWater);
    #else
      float lod = mix(uMirrorLod * 0.62, 0.6, wWater);
      float st = mix(0.035, 0.012, wWater);
    #endif
    // drawn out along the street, as the lights on a wet road are: taps up and down the picture
    vec3 refl = textureLod(uMirror, muv, lod).rgb * 0.3;
    refl += textureLod(uMirror, muv + vec2(0.0, st), lod).rgb * 0.2;
    refl += textureLod(uMirror, muv - vec2(0.0, st), lod).rgb * 0.2;
    refl += textureLod(uMirror, muv + vec2(0.0, st * 2.2), lod + 0.5).rgb * 0.15;
    refl += textureLod(uMirror, muv - vec2(0.0, st * 2.2), lod + 0.5).rgb * 0.15;
    #ifdef ROAD_LINES
      float amt = min(F * 1.25 + 0.06, 0.9) * mix(wDamp * 0.7, 1.0, wWater);
    #else
      float amt = F * mix(wDamp * 0.85, 1.0, wWater);
    #endif
    #ifdef ROAD_LINES
      // the reference's wet road: dark, the sky in it dimmer and greyer than itself, and every light in it drawn out long,
      // down the picture toward the eye - the lamps, the shops, the cars' lights each a streak of colour on the dark
      {
        float rl = dot(refl, vec3(0.2126, 0.7152, 0.0722));
        float hiK = smoothstep(0.8, 2.6, rl);
        refl = mix(mix(vec3(rl) * vec3(0.86, 0.84, 1.18), refl, 0.6) * 0.5, refl, hiK);
        vec3 hot = vec3(0.0);
        // (each tap a little blurred, so that one runs into the next: a streak, not a row of beads)
        for (int i = 1; i <= STREAK_N; i++) {
          float o = st * 1.7 * float(i);
          float w = exp(-float(i) * (2.2 / float(STREAK_N)));
          hot = max(hot, max(textureLod(uMirror, muv + vec2(0.0, o), lod + 2.2).rgb - 0.55, 0.0) * w);
          hot = max(hot, max(textureLod(uMirror, muv - vec2(0.0, o * 0.6), lod + 2.2).rgb - 0.55, 0.0) * w);
        }
        refl += hot * 0.8;
      }
      // (the painted lines stand out of the wet: the paint is lighter than the asphalt, and the water runs off it)
      amt *= 1.0 - lineK * 0.7 * (1.0 - wWater * 0.6);
      // (the road's own stones and cracks through what it reflects, as the reference's: a crack is a dark groove in the
      // reflection too, the pale stones break it; only where no deep water lies over them)
      float aL = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)) / 0.15;
      refl *= mix(1.0, clamp(aL, 0.25, 1.7), 0.75 * (1.0 - wWater * 0.7));
    #endif
    outgoingLight = mix(outgoingLight, refl, clamp(amt, 0.0, 0.92));
  }
#endif
}
`;

const FRAG_FOG = /* glsl */ `
{
  vec3 dv = vWPos - cameraPosition;
  float dist = length(dv);
  vec3 dir = dv / max(dist, 1e-3);
  float hk = exp(-max(vWPos.y, 0.0) * uFogH);
  float f = 1.0 - exp(-dist * uFogK * hk);
  float sunAmt = pow(clamp(dot(dir, uSunDir), 0.0, 1.0), 60.0);
  vec3 fc = mix(uFogCool, uFogWarm, sunAmt) * (1.0 + sunAmt * 0.6);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fc, clamp(f, 0.0, 1.0));
}
`;

// what makes one program differ from another (three keys its programs by the defines, but onBeforeCompile code is the same
// function for all: the key says which of ours is on)
function patch(m, opts) {
  const defs = [];
  if (opts.ao) defs.push('USE_AO_ATTR');
  if (opts.sway) defs.push('USE_SWAY');
  if (opts.wet) defs.push('USE_WET');
  if (opts.brush === false) defs.push('NO_BRUSH');
  if (opts.defines) for (const d of opts.defines) defs.push(d);
  m.defines = Object.assign(m.defines || {}, Object.fromEntries(defs.map((d) => [d, ''])));
  const own = {};
  if (opts.sway) {
    own.uSwayK = { value: opts.sway.k };
    own.uSwayBase = { value: opts.sway.base || 0 };
  }
  if (opts.wet) own.uWetK = { value: opts.wet };
  if (opts.uniforms) Object.assign(own, opts.uniforms);
  m.userData.own = own;
  // (how it was made, so that a variant of it can be made again: world/edit.js)
  m.userData.opts = opts;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U, own);
    sh.vertexShader = VERT_HEAD + (opts.vertHead || '') + sh.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VERT_SWAY + (opts.vertCode || ''))
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n' + VERT_WORLD);
    sh.fragmentShader = FRAG_HEAD + (opts.fragHead || '') + sh.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + FRAG_BRUSH + (opts.colorCode || ''))
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + FRAG_WET_NORMAL + (opts.normalCode || ''))
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + FRAG_WET_ROUGH)
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\n' + FRAG_AO)
      .replace('#include <opaque_fragment>', FRAG_FINAL + (opts.finalCode || '') + '\n#include <opaque_fragment>'
        // (how hard the pencil goes over this surface, told to the last pass in the picture's alpha: a car's lacquer and glass
        // keep their gloss - the reference draws them with a light hand)
        + (opts.pencil !== undefined ? '\ngl_FragColor.a = ' + Number(opts.pencil).toFixed(3) + ';' : ''))
      .replace('#include <fog_fragment>', FRAG_FOG)
      .replace('#include <emissivemap_fragment>', opts.room ? FRAG_ROOM : '#include <emissivemap_fragment>');
  };
  m.customProgramCacheKey = () => 'st:' + defs.join(',') + (opts.room ? ':room' : '') + (opts.key ? ':' + opts.key : '');
  return m;
}

// a painted surface: colour (or the vertex colours from Blender), how rough, the brush on or off
// (where the picture is drawn with several samples to a pixel, the leaves' and flowers' cut edges are smoothed by them: alpha
// to coverage - main.js sets it before the street is built)
export const AA = { a2c: false };

export function paint(o = {}) {
  const m = new THREE.MeshStandardMaterial({
    color: o.color !== undefined ? o.color : 0xffffff,
    roughness: o.rough !== undefined ? o.rough : 0.8,
    metalness: o.metal || 0,
    map: o.map || null,
    normalMap: o.normalMap || null,
    vertexColors: !!o.vcol,
    emissive: o.emissive || 0x000000,
    emissiveIntensity: o.emissiveK !== undefined ? o.emissiveK : 1,
    emissiveMap: o.emissiveMap || null,
    side: o.side || THREE.FrontSide,
    alphaTest: o.alphaTest || 0,
    transparent: !!o.transparent,
    depthWrite: o.depthWrite !== undefined ? o.depthWrite : true,
    envMapIntensity: o.env !== undefined ? o.env : 1,
  });
  if (o.normalScale) m.normalScale.set(o.normalScale, o.normalScale);
  if (o.alphaTest && AA.a2c) m.alphaToCoverage = true;
  m.userData.ctor = 'paint';
  return patch(m, o);
}

// glass, chrome, the cars' paint: the physical material's clear coat
export function physical(o = {}) {
  const m = new THREE.MeshPhysicalMaterial({
    color: o.color !== undefined ? o.color : 0xffffff,
    roughness: o.rough !== undefined ? o.rough : 0.3,
    metalness: o.metal || 0,
    clearcoat: o.coat || 0,
    clearcoatRoughness: o.coatRough !== undefined ? o.coatRough : 0.08,
    vertexColors: !!o.vcol,
    map: o.map || null,
    transparent: !!o.transparent,
    opacity: o.opacity !== undefined ? o.opacity : 1,
    envMapIntensity: o.env !== undefined ? o.env : 1,
    emissive: o.emissive || 0x000000,
    emissiveMap: o.emissiveMap || null,
    emissiveIntensity: o.emissiveK !== undefined ? o.emissiveK : 1,
  });
  m.userData.ctor = 'physical';
  return patch(m, Object.assign({ brush: false }, o));
}

// a texture that tiles, in the colour space it was painted in
export function tiled(tex, srgb = true, aniso = 8) {
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = aniso;
  return tex;
}
