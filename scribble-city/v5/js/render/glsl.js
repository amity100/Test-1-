import { NECK_GLSL } from './neckbend.js';
// The scribble-art look. Every surface is drawn with coloured pens: thin strokes stuck to
// the world, wandering a little, tapering at their ends, each in its own colour - a pen
// for where the sun hits, a cooler one for the shade, a neighbouring hue now and then,
// dark ink pressed into the deepest places. The outlines are drawn afterwards over the
// whole picture (pipeline.js).
//
// The city is much bigger than the first boulevard, so the same surfaces also come in batches:
// colours per vertex, many copies of a part in one draw (people, cars, palms), props that can
// be rubbed out (a mask per prop), holes rubbed into walls and into people, and the warm light
// of the rooms behind the shop windows.

export const MAX_LIGHTS = 12;
export const MAX_HOLES = 10;
export const MAX_OWNERS = 192;
export const MAX_SPOTS = 16;
// (11.5, drawPens: ?pensunrolled draws the five pens written out one by one, as they were)
const PENS_UNROLLED = typeof location !== 'undefined' && new URLSearchParams(location.search).has('pensunrolled');

// uniforms shared by every material (see materials.js: shared)
export const HEAD = /* glsl */ `
#define MAX_LIGHTS ${MAX_LIGHTS}
#define MAX_HOLES ${MAX_HOLES}
${PENS_UNROLLED ? '#define PENS_UNROLLED' : ''}
#define MAX_SPOTS ${MAX_SPOTS}
uniform sampler2D uNoise;
uniform float uTime;
uniform float uBoil;
uniform float uPR;
uniform vec2 uResolution;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uSkyTop;
uniform vec3 uSkyMid;
uniform vec3 uSkyHorizon;
uniform vec3 uSkySun;
uniform vec3 uBounce;
uniform vec3 uPaper;
uniform float uFogDensity;
uniform sampler2D uShadowMap;
uniform mat4 uShadowMatrix;
uniform float uShadowTexel;
uniform float uShadowOn;
uniform sampler2D uShadowFar;
uniform mat4 uShadowFarMatrix;
uniform vec2 uShadowFarTexel;
uniform float uShadowFarOn;
uniform sampler2D uShadowStatic;
uniform mat4 uShadowStaticMatrix;
uniform vec2 uShadowStaticTexel;
uniform float uShadowStaticBias;
uniform float uShadowStaticOn;
uniform sampler2D uShadowOld;
uniform mat4 uShadowOldMatrix;
uniform float uShadowOldMode;
uniform float uShadowOldK;
uniform vec4 uLightPos[MAX_LIGHTS];
uniform vec4 uLightCol[MAX_LIGHTS];
uniform float uLightN;
uniform float uQuality;
uniform float uPenLite;
// (ROADMAP 20: how much of the new look there is here, 0..1 - render/look.js)
uniform float uLook;
uniform float uLookLow;
uniform vec4 uFilmKey;
uniform float uMirror;
uniform sampler2D uObjMask;
uniform vec4 uWErase[MAX_SPOTS];
uniform float uWEraseN;
uniform sampler2D uHoles;
uniform vec3 uWind;
uniform vec3 uSunDisc;
uniform float uLitK;
uniform float uOvercast;
uniform float uRain;
uniform float uWet;
uniform float uMist;
uniform float uFlash;
uniform float uDepthOnly;
// (the graphics card's own test, game/perf.js: parts of the drawing left out, one at a time, to time
// each one - 1 the pens, 2 the sun's shadow, 4 the lamps, 8 the haze, 16 all but the colour, 32 the
// mirror image in the street. Always 0 but then)
uniform float uProbe;
// (R28, a phone's own tier - render/materials.js shared.uTier, bits: 1 the sun's shadow looked up twice a map, not four times)
uniform float uTier;
// (ROADMAP 18.9: how busy the pens are over everything - render/materials.js)
uniform float uPenDens;
uniform float uPxK;
uniform float uMipBias;
uniform float uPRo;
uniform mat4 uPrevVP;
uniform vec2 uJitNdc;
uniform highp sampler2D uPrevInst;
uniform vec2 uMotion;
`;

export const FUNCS = /* glsl */ `
float h11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}
float hash11(float p) { return h11(p); }
float vnoise(vec2 p) { return textureLod(uNoise, (p + 0.5) / 256.0, 0.0).r; }
float n2(vec2 p) { return textureLod(uNoise, (p + 0.5) / 256.0, 0.0).r; }
float vnoiseG(vec2 p) { return textureLod(uNoise, (p + 0.5) / 256.0, 0.0).g; }
float fbm(vec2 p) { return vnoise(p) * 0.55 + vnoise(p * 2.13 + 17.0) * 0.3 + vnoise(p * 4.7 + 41.0) * 0.15; }
float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 toLin(vec3 c) { return c * c * (c * 0.3 + 0.7); } // about sRGB -> linear

// turn a colour around the grey axis (a pen of a neighbouring hue)
vec3 hueShift(vec3 c, float a) {
  const vec3 k = vec3(0.57735);
  float ca = cos(a);
  return max(c * ca + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - ca), 0.0);
}
vec3 saturateC(vec3 c, float s) {
  float l = lum(c);
  return max(vec3(l) + (c - vec3(l)) * s, 0.0);
}

// ------------------------------------------------------------------ rubbing out
// a prop being rubbed out (its id's texel in the mask: 0 here .. 1 gone)
float objGone(float id) {
  if (id < 0.5) return 0.0;
  int i = int(id + 0.5);
  return texelFetch(uObjMask, ivec2(i % 256, i / 256), 0).r;
}

// 0..1: how much of the city drawing has been rubbed out at p, with a rough hand-made rim
float erasedAt(vec3 p) {
  float e = 0.0;
  for (int i = 0; i < MAX_SPOTS; i++) {
    if (float(i) >= uWEraseN) break;
    vec4 s = uWErase[i];
    vec3 d = p - s.xyz;
    float dd = dot(d, d);
    if (dd > s.w * s.w * 1.6) continue;
    float l = sqrt(dd);
    float fi = float(i) * 7.31;
    float wob = n2(p.xz * 1.9 + p.y * 1.3 + fi) * 0.32 + n2(vec2(p.z - p.x, p.y) * 5.3 + fi) * 0.14;
    e = max(e, 1.0 - smoothstep(s.w * (0.7 + wob), s.w * (0.8 + wob), l));
  }
  return e;
}

// a person rubbed through (holes that follow their body), or the whole drawing fading out
bool inPersonHole(float owner, vec3 p) {
  int ow = int(owner - 0.5);
  for (int i = 0; i < MAX_HOLES; i++) {
    vec4 h = texelFetch(uHoles, ivec2(i, ow), 0);
    if (h.w <= 0.0) continue;
    vec3 d = p - h.xyz;
    float r = h.w * (0.82 + 0.3 * n2(p.xy * 61.0 + p.z * 23.0 + float(i) * 5.0));
    if (dot(d, d) < r * r) return true;
  }
  float dis = texelFetch(uHoles, ivec2(MAX_HOLES, ow), 0).r;
  if (dis > 0.0) {
    float n = n2(p.xy * 23.0 + p.z * 11.0) * 0.7 + n2(p.zy * 61.0) * 0.3;
    if (n < dis * 1.15 - 0.06) return true;
  }
  return false;
}

// the sunset: deep violet above, magenta and pink lower down, burning orange along the horizon
vec3 skyColor(vec3 dir) {
  float el = dir.y;
  float s = max(dot(dir, uSunDisc), 0.0);
  vec3 c = mix(uSkyHorizon, uSkyMid, smoothstep(0.02, 0.2, el));
  c = mix(c, uSkyTop, smoothstep(0.17, 0.56, el));
  float az = max(dot(normalize(dir.xz + vec2(1e-5)), normalize(uSunDisc.xz)), 0.0);
  float band = (1.0 - smoothstep(0.0, 0.24, abs(el))) * (0.25 + 0.75 * pow(az, 4.0));
  c = mix(c, uSkySun, band * 0.5);
  // (the look, round 12 - the owner's word: the sun far too strong)
  // (round 13, the owner's picture: a warm sun, soft and wide - about a third more than round 12 left of it, not the glare of round 10)
  c += uSkySun * (pow(s, 16.0) * 0.55 + pow(s, 260.0) * 1.4) * (1.0 - 0.58 * uLook);
  if (el < 0.0) c = mix(c, uSkyHorizon * 0.5, smoothstep(0.0, -0.25, el));
  return c;
}

// the haze takes the colour of the sky low down in that direction
vec3 applyFog(vec3 col, vec3 wp) {
  vec3 d = wp - cameraPosition;
  float dist = length(d);
  vec3 dir = d / max(dist, 1e-4);
  float k = 1.0 - exp(-dist * uFogDensity);
  k *= mix(1.0, 0.6, smoothstep(15.0, 160.0, wp.y));
  vec3 fc = mix(skyColor(normalize(vec3(dir.x, max(dir.y, 0.0) * 0.3 + 0.05, dir.z))), uSkyTop, 0.62) * 0.85;
  // (the look, round 13 - the owner's picture: what lies toward the low sun melts into its warm haze, the further the more - the
  // light is in the air, not only in the sky)
  if (uLook > 0.0) {
    float ts = pow(max(dot(normalize(vec3(dir.x, 0.0, dir.z) + vec3(1e-5)), normalize(vec3(uSunDisc.x, 0.0, uSunDisc.z))), 0.0), 5.0) * uLook * smoothstep(-0.05, 0.02, uSunDisc.y);
    fc = mix(fc, uSkySun * 1.05, ts * 0.75);
    k += ts * (1.0 - exp(-dist * 0.007)) * 0.3;
  }
  return mix(col, fc, clamp(k, 0.0, 1.0));
}

// the sun's own view of the street around you (every frame) and of the whole city (now and then)
float farTaps(sampler2D map, mat4 m, vec3 wp, vec3 n) {
  vec4 sc = m * vec4(wp + n * 0.15, 1.0);
  vec3 s = sc.xyz / sc.w * 0.5 + 0.5;
  if (s.x <= 0.0 || s.x >= 1.0 || s.y <= 0.0 || s.y >= 1.0 || s.z >= 1.0) return 1.0;
  vec2 t = uShadowFarTexel;
  float v = 0.0;
  v += step(s.z - 0.0009, textureLod(map, s.xy + vec2(-0.6, -0.6) * t, 0.0).r);
  v += step(s.z - 0.0009, textureLod(map, s.xy + vec2(0.6, -0.6) * t, 0.0).r);
  v += step(s.z - 0.0009, textureLod(map, s.xy + vec2(-0.6, 0.6) * t, 0.0).r);
  v += step(s.z - 0.0009, textureLod(map, s.xy + vec2(0.6, 0.6) * t, 0.0).r);
  return v * 0.25;
}
float sunShadowFar(vec3 wp, vec3 n) {
  if (uShadowFarOn < 0.5) return 1.0;
  float v = farTaps(uShadowFar, uShadowFarMatrix, wp, n);
  // (the map of a moment ago, fading out as the sun goes over)
  if (uShadowOldMode > 1.5) v = mix(v, farTaps(uShadowOld, uShadowOldMatrix, wp, n), uShadowOldK);
  return v;
}

float sunShadow(vec3 wp, vec3 n) {
  if (uShadowOn < 0.5) return 1.0;
  vec4 sc = uShadowMatrix * vec4(wp + n * 0.06, 1.0);
  vec3 s = sc.xyz / sc.w * 0.5 + 0.5;
  if (s.x <= 0.0 || s.x >= 1.0 || s.y <= 0.0 || s.y >= 1.0 || s.z >= 1.0) return sunShadowFar(wp, n);
  float t = uShadowTexel;
  float v = 0.0;
  if (uTier > 0.5) {
    // (the phone's tier: each map looked up twice, corner to corner, not four times. Once was tried: a thin shadow - a person's
    // at dusk - went from a soft grey to full black, and the far map's own squares showed)
    vec2 q0 = vec2(-0.6, -0.6);
    vec2 q1 = vec2(0.6, 0.6);
    float b0 = 1.0;
    float b1 = 1.0;
    // (R32: the still city's map being drawn anew, after a cut - its far map meanwhile, render/pipeline.js updateStatic)
    if (uShadowStaticOn > 1.5) {
      b0 = sunShadowFar(wp, n);
      b1 = b0;
    } else if (uShadowStaticOn > 0.5) {
      vec4 scT = uShadowStaticMatrix * vec4(wp + n * 0.06, 1.0);
      vec3 sT = scT.xyz / scT.w * 0.5 + 0.5;
      float zT = sT.z - uShadowStaticBias;
      b0 = step(zT, textureLod(uShadowStatic, sT.xy + q0 * uShadowStaticTexel, 0.0).r);
      b1 = step(zT, textureLod(uShadowStatic, sT.xy + q1 * uShadowStaticTexel, 0.0).r);
    }
    if (b0 + b1 > 0.0) {
      v += step(s.z - 0.0012, textureLod(uShadowMap, s.xy + q0 * t, 0.0).r) * b0;
      v += step(s.z - 0.0012, textureLod(uShadowMap, s.xy + q1 * t, 0.0).r) * b1;
    }
    v *= 0.5;
    vec2 eT = min(s.xy, 1.0 - s.xy);
    float fadeT = smoothstep(0.0, 0.08, min(eT.x, eT.y));
    if (fadeT >= 1.0) return v;
    return mix(sunShadowFar(wp, n), v, fadeT);
  }
  vec2 o0 = vec2(-0.6, -0.6);
  vec2 o1 = vec2(0.6, -0.6);
  vec2 o2 = vec2(-0.6, 0.6);
  vec2 o3 = vec2(0.6, 0.6);
  if (uShadowStaticOn > 1.5) {
    // (R32: the still city's map being drawn anew over a few frames, after a cut or a camera that outran it: the city's far map
    // meanwhile - coarser, never a hole and never another place's - render/pipeline.js updateStatic)
    float a = sunShadowFar(wp, n);
    if (a > 0.0) {
      v += step(s.z - 0.0012, textureLod(uShadowMap, s.xy + o0 * t, 0.0).r);
      v += step(s.z - 0.0012, textureLod(uShadowMap, s.xy + o1 * t, 0.0).r);
      v += step(s.z - 0.0012, textureLod(uShadowMap, s.xy + o2 * t, 0.0).r);
      v += step(s.z - 0.0012, textureLod(uShadowMap, s.xy + o3 * t, 0.0).r);
      v *= a;
    }
  } else if (uShadowStaticOn > 0.5) {
    // what moves (around you, every frame) and the still city (its own bigger map, the same size
    // of texel on the same grid): in shadow where either one is in the way
    vec4 sc2 = uShadowStaticMatrix * vec4(wp + n * 0.06, 1.0);
    vec3 s2 = sc2.xyz / sc2.w * 0.5 + 0.5;
    vec2 t2 = uShadowStaticTexel;
    float z2 = s2.z - uShadowStaticBias;
    float a0 = step(z2, textureLod(uShadowStatic, s2.xy + o0 * t2, 0.0).r);
    float a1 = step(z2, textureLod(uShadowStatic, s2.xy + o1 * t2, 0.0).r);
    float a2 = step(z2, textureLod(uShadowStatic, s2.xy + o2 * t2, 0.0).r);
    float a3 = step(z2, textureLod(uShadowStatic, s2.xy + o3 * t2, 0.0).r);
    if (uShadowOldMode > 0.5 && uShadowOldMode < 1.5) {
      // (the still city's map of a moment ago, fading out as the sun goes over)
      vec4 sco = uShadowOldMatrix * vec4(wp + n * 0.06, 1.0);
      vec3 so = sco.xyz / sco.w * 0.5 + 0.5;
      float zo = so.z - uShadowStaticBias;
      a0 = mix(a0, step(zo, textureLod(uShadowOld, so.xy + o0 * t2, 0.0).r), uShadowOldK);
      a1 = mix(a1, step(zo, textureLod(uShadowOld, so.xy + o1 * t2, 0.0).r), uShadowOldK);
      a2 = mix(a2, step(zo, textureLod(uShadowOld, so.xy + o2 * t2, 0.0).r), uShadowOldK);
      a3 = mix(a3, step(zo, textureLod(uShadowOld, so.xy + o3 * t2, 0.0).r), uShadowOldK);
    }
    if (a0 + a1 + a2 + a3 > 0.0) {
      v += step(s.z - 0.0012, textureLod(uShadowMap, s.xy + o0 * t, 0.0).r) * a0;
      v += step(s.z - 0.0012, textureLod(uShadowMap, s.xy + o1 * t, 0.0).r) * a1;
      v += step(s.z - 0.0012, textureLod(uShadowMap, s.xy + o2 * t, 0.0).r) * a2;
      v += step(s.z - 0.0012, textureLod(uShadowMap, s.xy + o3 * t, 0.0).r) * a3;
    }
  } else {
    v += step(s.z - 0.0012, textureLod(uShadowMap, s.xy + o0 * t, 0.0).r);
    v += step(s.z - 0.0012, textureLod(uShadowMap, s.xy + o1 * t, 0.0).r);
    v += step(s.z - 0.0012, textureLod(uShadowMap, s.xy + o2 * t, 0.0).r);
    v += step(s.z - 0.0012, textureLod(uShadowMap, s.xy + o3 * t, 0.0).r);
  }
  // the edge of the box blends into the city's own shadow so it never shows
  vec2 e = min(s.xy, 1.0 - s.xy);
  float fade = smoothstep(0.0, 0.08, min(e.x, e.y));
  // (v5: well inside the box the city's far map is not looked up at all: it would be mixed in by 0)
  if (fade >= 1.0) return v * 0.25;
  return mix(sunShadowFar(wp, n), v * 0.25, fade);
}

// sky light (violet from above, warm bounce from the street) and the sunset low on the horizon
vec3 ambientLight(vec3 n) {
  vec3 a = mix(uBounce, uSkyTop * 1.2, n.y * 0.5 + 0.5) * 1.1;
  vec2 h = normalize(n.xz + vec2(1e-5));
  float toSun = max(dot(h, normalize(uSunDisc.xz)), 0.0) * (1.0 - abs(n.y));
  vec3 c = a + uSkyHorizon * 0.45 * toSun + uSkyMid * 0.16 * (1.0 - abs(n.y));
  // a flash of lightning lights everything for a moment, most of all what faces the sky
  if (uFlash > 0.0) c += vec3(0.62, 0.68, 0.9) * uFlash * (0.4 + 0.4 * max(n.y, 0.0));
  // (the look, round 10 - the owner's pictures are lit from behind: what the low sun and the lamps do not reach is deep violet, and
  // the light is in the windows, the lamps, the sky and the wet street. The shade was as bright as the light)
  c = mix(c, c * vec3(0.8, 0.7, 0.95), uLook);
  return c;
}

// the neon signs and lamps glow on what is near them
vec3 pointLights(vec3 wp, vec3 n) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < MAX_LIGHTS; i++) {
    if (float(i) >= uLightN) break;
    vec4 lp = uLightPos[i];
    vec3 d = lp.xyz - wp;
    if (dot(d, d) >= lp.w * lp.w) continue;
    float l = length(d);
    float fall = 1.0 - smoothstep(0.0, lp.w, l);
    float ndl = max(dot(n, d / max(l, 1e-4)) * 0.75 + 0.25, 0.0);
    sum += uLightCol[i].rgb * uLightCol[i].w * fall * fall * ndl;
  }
  return sum;
}

// ---------------------------------------------------------------- the pens
// One family of strokes at a spacing sp (metres): parallel rows, each row broken into strokes
// of random length that wander a little and taper at the ends. mppA / mppL are metres per
// pixel across / along the strokes. Returns the coverage and the stroke's own random number.
// The strokes are stuck to the world and never move on their own.
float gZig = 0.0; // > 0: the pen zigzags back and forth along the stroke (a scribble)
// 0 near .. 1 far away: an artist draws the far end of a street with fewer, calmer strokes (a
// wash of its colour), so a far window, a far palm, a far face still reads as what it is
float gFar = 0.0;
// (round 24, the player's word: mouths black when open, Lily's and others') how much of the open
// mouth's inside this is - its own warm red, lit as the lips round it are, never a hole
float gMouthK = 0.0;
// (round 24) the line weight this pixel is marked with for the outlines (render/pipeline.js edgeAt):
// < 0 its own (uLine); a face's eyes and the inside of its mouth 243/255 (drawn big) or 241/255
// (small) - drawn there with a fine warm line, not the body's black one (that, round an open mouth,
// filled it black). Whole steps of 1/255: an 8-bit picture keeps them apart
float gLineW = -1.0;
vec2 strokeFamily(vec2 p, vec2 d, vec2 n, float sp, float mppA, float mppL, float wpx, float seed, float lenK) {
  float along = dot(p, d) / sp;
  float across = dot(p, n) / sp;
  float row = floor(across);
  float r1 = h11(row * 0.7548 + seed);
  float r2 = h11(row * 1.3791 + seed * 1.31 + 7.0);
  float L = (5.0 + 15.0 * r2) * lenK;
  float a = along + r1 * 61.0;
  float sid = floor(a / L);
  float t = a / L - sid;
  float rs = h11(sid * 2.7113 + row * 5.1372 + seed * 0.71 + 3.0);
  float wob = (vnoise(vec2(along * 0.31 + r1 * 91.0, row * 7.31 + seed * 3.0)) - 0.5) * 0.62 + (rs - 0.5) * 0.55 * (t - 0.5);
  if (gZig > 0.0) wob += sin(along * (1.3 + 1.1 * rs) + rs * 40.0) * gZig;
  // (the wobble stays inside its own row, so no stroke is ever clipped by the next one)
  float c = abs(fract(across) - 0.5 - clamp(wob * 0.4, -0.24, 0.24));
  float pxRow = sp / mppA;
  float taper = smoothstep(0.0, 0.12, t) * smoothstep(1.0, 0.8, t);
  float w = wpx * (0.6 + 0.55 * r2) * (0.45 + 0.55 * taper);
  float cov = clamp(w * 0.5 + 0.5 - c * pxRow, 0.0, 1.0);
  // the ends of the stroke: a small gap between one stroke and the next, smooth on screen
  float lenPx = L * sp / mppL;
  float tpx = 1.0 / max(lenPx, 1e-3);
  float ends = smoothstep(0.0, tpx * 1.2, t - tpx * 0.6) * smoothstep(0.0, tpx * 1.2, 1.0 - tpx * 0.6 - t);
  cov *= mix(1.0, ends, smoothstep(6.0, 12.0, lenPx));
  // seen end-on, strokes would shrink to dots: the pen gives way to the wash instead
  cov *= smoothstep(4.0, 11.0, lenPx);
  return vec2(cov, rs);
}

// A layer of strokes with a steady density on the page: the spacing level follows the pixel
// footprint. Between two levels each stroke fades in or out on its own over a short range of
// distance, so walking about nothing ever pops or swims.
vec2 penLayer(vec2 p, vec2 dpx, vec2 dpy, float ang, float gapPx, float wpx, float seed, float lenK) {
  vec2 d = vec2(cos(ang), sin(ang));
  vec2 n = vec2(-d.y, d.x);
  float mppA = max(length(vec2(dot(dpx, n), dot(dpy, n))), 1e-7);
  float mppL = max(length(vec2(dot(dpx, d), dot(dpy, d))), 1e-7);
  float lv = log2(mppA * gapPx * uPRo / 0.0015);
  float l0 = floor(lv);
  float f = lv - l0;
  float s0 = 0.0015 * exp2(l0);
  vec2 A = strokeFamily(p, d, n, s0, mppA, mppL, wpx * uPRo, seed + l0 * 13.7, lenK);
  vec2 B = strokeFamily(p, d, n, s0 * 2.0, mppA, mppL, wpx * uPRo, seed + (l0 + 1.0) * 13.7, lenK);
  // each stroke's own moment to come and go, kept inside the level so the levels join up
  float ta = 0.12 + 0.76 * fract(A.y * 13.37);
  float tb = 0.12 + 0.76 * fract(B.y * 13.37);
  float ca = A.x * (1.0 - smoothstep(ta - 0.12, ta + 0.12, f));
  float cb = B.x * smoothstep(tb - 0.12, tb + 0.12, f);
  return ca >= cb ? vec2(ca, A.y) : vec2(cb, B.y);
}

// (the five pens written out one by one, as they were before 11.5: ?pensunrolled)
#ifdef PENS_UNROLLED
vec3 drawPensUnrolled(vec2 p, vec2 dpx, vec2 dpy, vec3 lit, vec3 shade, float light, float hi, float dens, float ang, float wash, float onGround) {
  vec3 mid = mix(shade, lit, light);
  float far = gFar;
  // the paper shows between the strokes only where the drawing is light; the shade is built up dark
  float paperK = (1.0 - wash) * 0.55 * smoothstep(0.08, 0.9, lum(mid)) * (1.0 - 0.55 * far);
  vec3 col = mix(mid, uPaper * 0.97, paperK);
  float wpx = 1.9;
  // on the ground the layers stay close to one direction: strokes turned towards the eye would
  // be foreshortened into ticks
  float spread = mix(1.0, 0.32, onGround);
  // A: the local colour; each stroke is a pen of the light or a pen of the shade (far away the
  // pens are closer to each other in colour and in strength)
  vec2 A = penLayer(p, dpx, dpy, ang, 4.2, wpx, 11.0, 1.0);
  vec3 pa = fract(A.y * 3.77) < light ? lit : shade;
  pa = hueShift(saturateC(pa, 1.15), (fract(A.y * 5.31) - 0.5) * mix(0.8, 0.3, far)) * mix(0.66 + 0.7 * fract(A.y * 9.71), 1.0, far * 0.65);
  col = mix(col, pa, A.x * step(fract(A.y * 7.13), 0.95 * dens) * (1.0 - 0.5 * far));
  // B: cross-strokes deepening the shade, in a cooler pen
  vec2 B = penLayer(p, dpx, dpy, ang + 0.62 * spread, 4.6, wpx, 23.0, 0.85);
  vec3 pb = hueShift(shade * 0.7, -0.38 + (fract(B.y * 5.31) - 0.5) * 0.45);
  col = mix(col, pb, B.x * step(fract(B.y * 7.13), ((1.0 - light) * 0.78 + 0.06) * dens) * (1.0 - 0.7 * far));
  // C: a neighbouring colour now and then
  if (uQuality > 0.5 && far < 0.95) {
    vec2 C = penLayer(p, dpx, dpy, ang - 0.4 * spread, 5.4, wpx, 37.0, 0.7);
    vec3 pc = hueShift(mid, fract(C.y * 5.31) > 0.5 ? 0.85 : -0.85) * 1.08;
    col = mix(col, pc, C.x * step(fract(C.y * 7.13), 0.2 * dens) * (1.0 - far));
  }
  // D: dark ink pressed into the deepest places
  float dk = smoothstep(0.3, 0.035, lum(mid)) * mix(1.0, 0.35, onGround) * (1.0 - 0.75 * far);
  if (dk > 0.0) {
    vec2 D = penLayer(p, dpx, dpy, ang - 1.22 * spread, 3.8, wpx * 1.1, 51.0, 1.2);
    col = mix(col, vec3(0.022, 0.016, 0.04), D.x * step(fract(D.y * 7.13), dk * 0.92 * min(1.0, dens * 1.8)));
  }
  // E: where the low sun catches an edge, quick strokes of a light, warm pen; and in the full
  // sun a few strokes of almost white, as if the paper showed through
  float hiAll = max(hi, smoothstep(0.55, 1.0, light) * 0.12 * (1.0 - onGround)) * (1.0 - 0.6 * far);
  if (hiAll > 0.02) {
    vec2 E = penLayer(p, dpx, dpy, ang + 0.2, 4.4, wpx, 67.0, 0.9);
    vec3 pe = fract(E.y * 3.1) < 0.5 ? mix(lit, uSunCol, 0.45) * 1.25 : mix(uPaper * 1.2, lit, 0.25);
    col = mix(col, pe, E.x * step(fract(E.y * 7.13), hiAll * min(1.0, dens * 1.8)));
  }
  return col;
}
#endif

// The artist at work on one surface: a light wash of its colour on the paper, then the pens.
//  lit / shade: the colour where the sun hits and in the shade, light: how much sun is here,
//  hi: where the low sun catches an edge, dens: how busy the pens are, ang: stroke direction
//
// (ROADMAP 11.5) The five pens one after another in one loop, each with its own direction, spacing,
// colour and say in where it goes - the same strokes and the same colours as five pens written out
// one by one (drawPensUnrolled, ?pensunrolled). Written out, the graphics card's compiler keeps
// room for the working out of all five at once: on a phone's card (Adreno 660, Mesa's compiler)
// 32 registers a pixel, so 4 groups of pixels at work at a time; as one loop 16, and 8 groups -
// twice as many pixels to switch to while one waits. (The loop's length is not known to the
// compiler - uQuality is never below -1 - so it cannot write it out again)
vec3 drawPens(vec2 p, vec2 dpx, vec2 dpy, vec3 lit, vec3 shade, float light, float hi, float dens, float ang, float wash, float onGround) {
#ifdef PENS_UNROLLED
  return drawPensUnrolled(p, dpx, dpy, lit, shade, light, hi, dens, ang, wash, onGround);
#else
  vec3 mid = mix(shade, lit, light);
  float far = gFar;
  // the paper shows between the strokes only where the drawing is light; the shade is built up dark
  // (ROADMAP 20, the look: the colour laid full under the strokes - little of the paper between them)
  float paperK = (1.0 - wash) * 0.55 * smoothstep(0.08, 0.9, lum(mid)) * (1.0 - 0.55 * far) * (1.0 - 0.72 * uLook);
  vec3 col = mix(mid, uPaper * 0.97, paperK);
  float wpx = 1.9;
  // on the ground the layers stay close to one direction: strokes turned towards the eye would
  // be foreshortened into ticks
  float spread = mix(1.0, 0.32, onGround);
  // (D's and E's say in where they go)
  float dk = smoothstep(0.3, 0.035, lum(mid)) * mix(1.0, 0.35, onGround) * (1.0 - 0.75 * far);
  // (the look: the dark ink hatched into whatever is in the shade, not only into what is dark itself)
  dk = max(dk, uLook * (1.0 - uLookLow) * (1.0 - light) * 0.3 * (1.0 - 0.8 * far) * mix(1.0, 0.4, onGround));
  float hiAll = max(hi, smoothstep(0.55, 1.0, light) * 0.12 * (1.0 - onGround)) * (1.0 - 0.6 * far);
  int pensN = uQuality > -1.0 ? 5 : 0;
  // (ROADMAP 19.7, phones only - uPenLite, render/pipeline.js) far down a street fewer pens, as an artist draws the far end of it:
  // the cross-strokes, the dark ink and the light edges fade out between 30% and 55% of the way to "far" (some 60 to 110 m), and
  // the main pen too between 75% and 92% (some 140 to 175 m) - beyond that the colour's own wash. Each fades, nothing pops; and a
  // pen faded out is not worked out at all: those pixels cost a fraction of what they did
  // (ROADMAP 19.13: uPenLite 2, the phone's light version - far is smoothstep(32, 190) of the distance: the cross-strokes, the dark ink
  // and the light edges fade out from some 45 to 65 m, and the main pen from 88 to 116 m - where the others used to)
  float liteS = clamp(uPenLite - 1.0, 0.0, 1.0);
  float liteB = uPenLite > 0.5 ? 1.0 - smoothstep(mix(0.3, 0.03, liteS), mix(0.55, 0.12, liteS), far) : 1.0;
  float liteA = uPenLite > 0.5 ? 1.0 - smoothstep(mix(0.75, 0.3, liteS), mix(0.92, 0.55, liteS), far) : 1.0;
  for (int i = 0; i < pensN; i++) {
    if (i == 0 ? liteA <= 0.0 : liteB <= 0.0) continue;
    // the pen: its direction, the spacing of its strokes (pixels), their width, its own dice, their length
    float a = ang;
    float gap = 4.2;
    float w = wpx;
    float seed = 11.0;
    float lenK = 1.0;
    if (i == 1) {
      // (R31, a phone's tier 3: no cross-strokes - the shade is the main pen's and the dark ink's. Farther than some 30 m the phone's
      // light version had them out already (uPenLite 2); this is the near ones: a third of a near pixel's pens)
      if (uTier > 2.5) continue;
      a = ang + 0.62 * spread;
      gap = 4.6;
      seed = 23.0;
      lenK = 0.85;
    } else if (i == 2) {
      if (!(uQuality > 0.5 && far < 0.95)) continue;
      a = ang - 0.4 * spread;
      gap = 5.4;
      seed = 37.0;
      lenK = 0.7;
    } else if (i == 3) {
      if (!(dk > 0.0)) continue;
      a = ang - 1.22 * spread;
      gap = 3.8;
      w = wpx * 1.1;
      seed = 51.0;
      lenK = 1.2;
    } else if (i == 4) {
      // (R28, a phone's tier 2: without the light pen's quick strokes where the low sun catches a wall)
      if (!(hiAll > 0.02) || uTier > 1.5) continue;
      a = ang + 0.2;
      gap = 4.4;
      seed = 67.0;
      lenK = 0.9;
    }
    // (ROADMAP 20, the look: the cross-strokes and the dark ink scribbled - the pen going back and forth a little along each, a hand's)
    gZig = (i == 1 || i == 3) ? 0.16 * uLook * (1.0 - uLookLow) : 0.0;
    vec2 L = penLayer(p, dpx, dpy, a, gap, w, seed, lenK);
    gZig = 0.0;
    vec3 pc;
    float k;
    if (i == 0) {
      // A: the local colour; each stroke is a pen of the light or a pen of the shade (far away the
      // pens are closer to each other in colour and in strength)
      pc = fract(L.y * 3.77) < light ? lit : shade;
      // (the look: the strokes nearer the colour itself - fuller, less of a scatter of hues and of light and dark)
      pc = hueShift(saturateC(pc, 1.15 + 0.3 * uLook), (fract(L.y * 5.31) - 0.5) * mix(0.8, 0.3, far) * (1.0 - 0.45 * uLook)) * mix(mix(0.66 + 0.7 * fract(L.y * 9.71), 1.0, far * 0.65), 0.86 + 0.28 * fract(L.y * 9.71), uLook);
      k = L.x * step(fract(L.y * 7.13), 0.95 * dens) * (1.0 - 0.5 * far);
    } else if (i == 1) {
      // B: cross-strokes deepening the shade, in a cooler pen
      pc = hueShift(shade * mix(0.7, 0.62, uLook), -0.38 + (fract(L.y * 5.31) - 0.5) * 0.45);
      k = L.x * step(fract(L.y * 7.13), ((1.0 - light) * 0.78 + 0.06) * dens * (1.0 + 0.3 * uLook)) * (1.0 - 0.7 * far);
    } else if (i == 2) {
      // C: a neighbouring colour now and then
      pc = hueShift(mid, fract(L.y * 5.31) > 0.5 ? 0.85 : -0.85) * 1.08;
      k = L.x * step(fract(L.y * 7.13), 0.2 * dens) * (1.0 - far);
    } else if (i == 3) {
      // D: dark ink pressed into the deepest places
      pc = vec3(0.022, 0.016, 0.04);
      // (a drawing of its own under the pens - the hero's face, render/heroink.js - takes only a little
      // of the dark ink: its density low; every other surface, 0.56 and up, all of it)
      k = L.x * step(fract(L.y * 7.13), dk * 0.92 * min(1.0, dens * 1.8));
    } else {
      // E: where the low sun catches an edge, quick strokes of a light, warm pen; and in the full
      // sun a few strokes of almost white, as if the paper showed through
      pc = fract(L.y * 3.1) < 0.5 ? mix(lit, uSunCol, 0.45) * 1.25 : mix(uPaper * 1.2, lit, 0.25);
      k = L.x * step(fract(L.y * 7.13), hiAll * min(1.0, dens * 1.8));
    }
    col = mix(col, pc, k * (i == 0 ? liteA : liteB));
  }
  return col;
#endif
}
`;

// (ROADMAP 11.4: the pens once a pixel, DEFERRED - render/pipeline.js drawPens) In the drawing's own
// pass a surface does not draw its pens: it writes what they need into three more pictures, and the
// pens are drawn over the whole picture afterwards, once a pixel (PENS_FRAG). Into gColor the colour
// where the sun hits and how much sun there is. gWhere, whole numbers: where on the surface the pen
// is and its direction, exactly (the bits of the floats: a pen's stroke is a hair's breadth across
// a street of hundreds of metres), and in two halves how busy it is and 1 + how much of the paper
// shows, negative where the surface lies flat (0: no pens here, gColor is the colour as it is - the
// sky, a picture, the paper itself). gShade, in halves: the colour in the shade and the low sun's
// rim, how far the pen's place moves from one pixel to the next. gOwn: the surface's own light and
// the rain's rings on it. Whatever draws into the picture says so (NO_PENS).
const DEFER_OUT = /* glsl */ `
#ifdef DEFERRED
layout(location = 3) out uvec4 gWhere;
layout(location = 4) out uvec4 gShade;
layout(location = 5) out vec4 gOwn;
#define NO_PENS() gWhere = uvec4(0u); gShade = uvec4(0u); gOwn = vec4(0.0)
#endif
`;

// ---------------------------------------------------------------- surfaces
// Optional parts (defines): USE_COLOR (a colour per vertex), USE_INSTANCING (+ USE_INSTANCING_COLOR,
// and iX: owner / part id, iClip: a plane cutting the part), USE_OBJ (aObj: a prop's id),
// SWAY_ATTR (aSway: how far a frond reaches from its crown, for batched palms).
export const SURF_VERT = /* glsl */ `
in float aId;
out vec3 vWP;
out vec3 vN;
out vec2 vUv;
out vec3 vLP;
out vec3 vLN;
out float vId;
out vec4 vRefl;
out vec3 vCol;
out float vGone;
flat out vec4 vX;
flat out vec4 vClip;
#ifdef USE_ATLAS
flat out float vTile;
out float vMouth;
#endif
uniform mat4 uReflMatrix;
uniform float uSway;
uniform float uMatOn;   // a drawing turning into a thing (game/materialize.js)
uniform vec4 uMatFlat;  // the plane it was drawn on (n, c)
uniform float uMatK;    // how much of its depth it has: 0.03 flat as the paper .. 1 whole
#ifdef SWAY_ATTR
in float aSway;
#endif
#ifdef USE_OBJ
in float aObj;
#endif
#ifdef USE_INSTANCING
in vec4 iX;
in vec4 iClip;
#endif
#ifdef USE_DENTS
// a car's dents (game/damage.js): two points of its own frame and how deep, the skin pressed in
// round them (none: nothing moves)
in vec4 iDent0;
in vec4 iDent1;
// (burnt out: its lamps dark; iDent1.w carries 10 more)
out float vBurnt;
vec3 dentAt(vec3 p, vec3 n, vec4 D) {
  if (D.w <= 0.0) return p;
  vec3 d = p - D.xyz;
  // (a harder knock: wider; the skin crumpled, not smooth)
  float f = exp(-dot(d, d) * 3.5 / (1.0 + D.w * 8.0));
  float crumple = 0.75 + 0.25 * sin(p.x * 23.0 + p.y * 7.0) * sin(p.z * 19.0);
  return p - (n * 0.85 + vec3(0.0, 0.3, 0.0)) * (D.w * f * crumple);
}
#endif
#ifdef USE_MATTAB
in float aMat;
flat out float vMat;
#endif
#ifdef USE_TINT
in float aTint; // (a car's shell: only the body takes the car's colour)
#endif
#ifdef USE_PREV
// (the smart drawing, render/motion.js) how far this point has gone on the screen since the last
// frame (its part's matrix then, the camera then), and 1 for an instance of a thing that moves
// on its own
out vec3 vVel;
#endif
#ifdef USE_PULL
// the people's parts: every shape in one texture (two texels a point: position and u, normal and
// v), each instance saying which shape it is, how many points it has, its pen, and what it is
// left out of (1: the mirror, 2: the sun's view)
uniform highp sampler2D uShapes;
in vec4 iS;
// (a neck - iS.w's 8: twisted and bent with the head it carries, its move in iClip - render/
// neckbend.js)
${NECK_GLSL}
#endif
#ifdef PORTRAIT
// (ROADMAP 14.1) a portrait's face (render/portrait.js): thirty moves of its muscles, each as far as
// it is made (uAU), every point's and its normal's move in two textures (uAUNv points a move, uAUW
// texels a row); its part (0 the head, 1 the upper teeth, 2 the lower, 3 the tongue, 4 and 5 the
// eyes) and how deep in the mouth it is
uniform highp sampler2D uAUPos;
uniform highp sampler2D uAUNor;
uniform float uAU[30];
uniform int uAUW;
uniform int uAUNv;
uniform vec3 uEyeC[2];
uniform vec4 uGaze;
// (its neck, part 7: made in the neck's frame, twisted and bent as the rig's (uNeckD - render/
// neckbend.js), then carried into the head's frame (uNeckToHead))
uniform vec4 uNeckD;
uniform mat4 uNeckToHead;
#ifndef USE_PULL
${NECK_GLSL}
#endif
in float aPart;
in float aMouth;
flat out float vPart;
out float vNeckP;
out float vMouthP;
// (round 17) an eye's point on its ball from its middle - as it was made (A), and as it is turned (B)
out vec3 vEyeA;
out vec3 vEyeB;
void portraitMove(inout vec3 P, inout vec3 N) {
  vEyeA = vec3(0.0);
  vEyeB = vec3(0.0);
  if (aPart > 6.5) {
    neckBend(P, N, uNeckD);
    P = (uNeckToHead * vec4(P, 1.0)).xyz;
    N = normalize(mat3(uNeckToHead) * N);
    return;
  }
  if (aPart > 3.5) {
    // an eye: turned in its socket to where it looks
    int e = aPart > 4.5 ? 1 : 0;
    vec3 c = uEyeC[e];
    vec2 g = e == 0 ? uGaze.xy : uGaze.zw;
    float cy = cos(g.x);
    float sy = sin(g.x);
    float cp = cos(-g.y);
    float sp = sin(-g.y);
    mat3 R = mat3(cy, 0.0, -sy, 0.0, 1.0, 0.0, sy, 0.0, cy) * mat3(1.0, 0.0, 0.0, 0.0, cp, sp, 0.0, -sp, cp);
    vEyeA = P - c;
    vEyeB = R * vEyeA;
    P = c + vEyeB;
    N = dot(N, N) > 1e-6 ? R * N : normalize(P - c);
    return;
  }
  vec3 N0 = N;
  for (int e = 0; e < 30; e++) {
    float w = uAU[e];
    if (abs(w) < 0.002) continue;
    int aw = max(uAUW, 1);
    int t = e * uAUNv + gl_VertexID;
    ivec2 tc = ivec2(t % aw, t / aw);
    P += w * texelFetch(uAUPos, tc, 0).xyz;
    N += w * texelFetch(uAUNor, tc, 0).xyz;
  }
  // (a lid's normal in a blink can all but vanish: never one made from nothing)
  N = dot(N, N) > 1e-6 ? normalize(N) : N0;
}
#endif
#ifdef USE_EXPR
// (ROADMAP 13.7) a face's expression: how far each of its moves is made (the jaw open, a smile, the
// mouth's corners down, the brows up, the brows down, each eye shut, the mouth wide) - two to a
// number, each in a byte (render/people.js DrawClass.push: the attributes a draw may have are few) -
// the moves themselves in the shapes' texture from uExprBase, uExprN points each
in vec4 iE;
uniform float uExprBase;
uniform float uExprN;
#endif
void main() {
#ifdef USE_PULL
  // (past the shape's own points, or left out of this pass: nothing)
  if (float(gl_VertexID) >= iS.y || (uMirror > 0.5 && mod(iS.w, 2.0) > 0.5)) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  // (the shapes one after another in the texture, row after row: iS.x where this one starts)
  int sw = textureSize(uShapes, 0).x;
  int st = int(iS.x) + gl_VertexID * 2;
  ivec2 sc = ivec2(st % sw, st / sw);
  vec4 s0 = texelFetch(uShapes, sc, 0);
  vec4 s1 = texelFetch(uShapes, sc + ivec2(1, 0), 0);
  vec3 sPos = s0.xyz;
  vec3 sNor = s1.xyz;
  vec2 sUv = vec2(s0.w, s1.w);
  float sId = 0.0;
#ifdef USE_ATLAS
  // (the inside of the mouth: its points' normals longer by how deep in it they are -
  // render/folkshapes.js base)
  vMouth = max(0.0, length(sNor) - 1.0);
  sNor = normalize(sNor);
#endif
#ifdef USE_EXPR
  // (a face: its expression's moves, each as far as it is made)
  if (mod(floor(iS.w / 4.0), 2.0) > 0.5) {
    int eb = int(uExprBase);
    int en = int(uExprN);
    for (int e = 0; e < 4; e++) {
      float f = iE[e];
      float hi = floor(f / 256.0);
      float w0 = (f - hi * 256.0 - 128.0) / 127.0;
      float w1 = (hi - 128.0) / 127.0;
      if (abs(w0) > 0.004) {
        int t = eb + 2 * e * en + gl_VertexID;
        sPos += w0 * texelFetch(uShapes, ivec2(t % sw, t / sw), 0).xyz;
      }
      if (abs(w1) > 0.004) {
        int t = eb + (2 * e + 1) * en + gl_VertexID;
        sPos += w1 * texelFetch(uShapes, ivec2(t % sw, t / sw), 0).xyz;
      }
    }
  }
#endif
  // (a neck: as the head it carries is turned - render/neckbend.js; its move is in iClip, so it is
  // no plane cutting it)
  bool neckPart = mod(floor(iS.w / 8.0), 2.0) > 0.5;
  if (neckPart) neckBend(sPos, sNor, iClip);
#else
  vec3 sPos = position;
  vec3 sNor = normal;
  vec2 sUv = uv;
  float sId = aId;
#endif
#ifdef PORTRAIT
  portraitMove(sPos, sNor);
  // (the neck is the face's skin)
  vPart = aPart > 6.5 ? 0.0 : aPart;
  vNeckP = aPart > 6.5 ? 1.0 : 0.0;
  vMouthP = aMouth;
#endif
  vec3 pos = sPos;
#ifdef USE_DENTS
  vBurnt = step(9.0, iDent1.w);
  pos = dentAt(dentAt(pos, sNor, iDent0), sNor, vec4(iDent1.xyz, iDent1.w - 10.0 * vBurnt));
#endif
#ifdef USE_MATTAB
#ifdef USE_PULL
  vMat = iS.z;
#else
  vMat = aMat;
#endif
#endif
  mat4 M = modelMatrix;
#ifdef USE_INSTANCING
  M = modelMatrix * instanceMatrix;
#endif
  vec4 wp = M * vec4(pos, 1.0);
  if (uSway > 0.0) {
    // palm fronds move in the evening breeze
#ifdef SWAY_ATTR
    float k = uSway * aSway;
#else
    float k = uSway * length(pos.xz);
#endif
    wp.x += sin(uTime * 1.3 + wp.z * 0.21 + wp.x * 0.07) * 0.06 * k;
    wp.y += sin(uTime * 1.7 + wp.x * 0.3) * 0.04 * k;
    if (uWind.z > 0.0) {
      // in a strong wind (game/weather.js: its direction in xy, how strong in z) they stream
      // away from it in gusts, and thrash
      float g = uWind.z * k;
      wp.xz += uWind.xy * g * (1.6 + 0.8 * sin(uTime * 2.1 + wp.x * 0.11 + wp.z * 0.07));
      wp.x += sin(uTime * 4.3 + wp.z * 0.9 + wp.y * 1.7) * 0.5 * g;
      wp.z += sin(uTime * 3.7 + wp.x * 0.8 + wp.y * 1.3) * 0.5 * g;
      wp.y -= 0.4 * g;
    }
  }
  // a drawing turning into a thing: pressed flat onto the plane it was drawn on, puffing up
  if (uMatOn > 0.5) wp.xyz -= uMatFlat.xyz * (dot(wp.xyz, uMatFlat.xyz) - uMatFlat.w) * (1.0 - uMatK);
  vWP = wp.xyz;
#ifdef USE_INSTANCING
  // (parts are stretched along their length: the normals need the inverse transpose)
  vN = normalize(transpose(inverse(mat3(M))) * sNor);
#else
  vN = normalize(mat3(M) * sNor);
#endif
  // (pressed flat, every face turns towards the plane)
  if (uMatOn > 0.5) vN = normalize(vN + uMatFlat.xyz * dot(vN, uMatFlat.xyz) * (1.0 / max(uMatK, 0.03) - 1.0));
  vUv = sUv;
  vLP = pos;
  vLN = sNor;
  vId = sId;
  vCol = vec3(1.0);
#ifdef USE_COLOR
  vCol *= color.rgb;
#endif
#ifdef USE_INSTANCING_COLOR
#ifdef USE_TINT
  vCol *= mix(vec3(1.0), instanceColor, aTint);
#else
  vCol *= instanceColor;
#endif
#endif
  vX = vec4(0.0);
  vClip = vec4(0.0);
#ifdef USE_INSTANCING
  vX = iX;
  vClip = iClip;
  vId += iX.y;
#ifdef USE_PULL
  if (neckPart) vClip = vec4(0.0);
#endif
#endif
#ifdef USE_ATLAS
  // (which of the city's people: their pictures' place in the atlases - ROADMAP 13.7)
  vTile = floor(iS.w / 16.0);
#endif
  vGone = 0.0;
#ifdef USE_OBJ
  vGone = objGone(aObj);
  if (vGone > 0.999) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
#endif
  vRefl = uReflMatrix * wp;
  gl_Position = projectionMatrix * viewMatrix * wp;
#ifdef USE_PREV
#ifdef USE_INSTANCING
  vec4 pw = wp;
  if (uMotion.y > 0.5) {
    int row = int(uMotion.x + 0.5) + gl_InstanceID;
    ivec2 t = ivec2((row & 1023) * 3, row >> 10);
    vec4 lp = vec4(pos, 1.0);
    pw = modelMatrix * vec4(dot(texelFetch(uPrevInst, t, 0), lp), dot(texelFetch(uPrevInst, t + ivec2(1, 0), 0), lp), dot(texelFetch(uPrevInst, t + ivec2(2, 0), 0), lp), 1.0);
  }
  vec4 pc = uPrevVP * pw;
  vVel = vec3((gl_Position.xy / max(gl_Position.w, 0.05) - uJitNdc) - pc.xy / max(pc.w, 0.05), 1.0);
#else
  vVel = vec3(0.0);
#endif
#endif
}
`;

export const SURF_FRAG = /* glsl */ `
in vec3 vWP;
in vec3 vN;
in vec2 vUv;
in vec3 vLP;
in vec3 vLN;
#ifdef PORTRAIT
// (ROADMAP 14.1) a portrait's face (render/portrait.js): its part, how deep in the mouth; the planes
// of the face (the pens' direction, its hollows, where the light gathers), the lines it makes as it
// moves and how far it makes them, its years
flat in float vPart;
in float vNeckP;
in float vMouthP;
in vec3 vEyeA;
in vec3 vEyeB;
// (round 17) the eye's own colours: its iris (its own, its dark, its light streaks), and how far round
// the ball the iris's edge and the pupil's are (their cosines)
uniform vec3 uIrisA;
uniform vec3 uIrisB;
uniform vec3 uIrisC;
uniform vec2 uIrisR;
uniform sampler2D uPlane;
uniform sampler2D uWrinkle;
uniform vec4 uWrinkleW;
uniform float uAge;
// (the face lab's layers, game/facelab.js: the light, the pencil, the lines it makes, the pencil's
// directions shown in colour)
uniform vec4 uPLayers;
float gWr = 0.0;
// (characters round) how near the face is: 1 near enough for every stroke, 0 a face a few dozen
// pixels high; and how far it has come in (uFade - a screen-door dissolve over the city's face)
float gDet = 1.0;
// (characters round 3) the pencil's own: its first layer from a face 130 pixels high, all of it by 330;
// the layer across it (gPen2) and the dark one pressed into the hollows (gPen3) only on a big face -
// smaller, the strokes are a dark mesh over it, not a drawing
float gPen = 1.0;
float gPen2 = 1.0;
float gPen3 = 1.0;
uniform float uFade;
// (characters round) its parts told apart for the outlines (render/pipeline.js edgeAt: round the eyes,
// the teeth) only while the face is big enough on the screen to draw them whole (render/people.js
// portraitFor): smaller, all of it one thing to the pen
uniform float uIdK;
// (how open its mouth is: render/portrait.js place - its dark inside seen only through an open one)
uniform float uOpen;
// (ROADMAP 18: a gap between the two upper front teeth, a third of one of them wide at 1)
uniform float uGap;
float gThr = 0.0;
#endif
in float vId;
float gIdK = 1.0;
in vec4 vRefl;
in vec3 vCol;
in float vGone;
#ifdef USE_DENTS
in float vBurnt;
#endif
flat in vec4 vX;
flat in vec4 vClip;
#ifdef USE_ATLAS
flat in float vTile;
in float vMouth;
#endif
#ifdef USE_PREV
in vec3 vVel;
#endif
layout(location = 0) out vec4 gColor;
layout(location = 1) out vec4 gAux;
// (the smart drawing, render/pipeline.js) xy: how far it went on the screen since the last frame,
// w: 1 for a thing that moves on its own (0: the camera alone moved it)
layout(location = 2) out vec4 gVel;
${DEFER_OUT}
#ifdef DEFERRED
// (1: the drawing's own pass, what the pens need written for them; 0: the mirror under the street,
// drawn in its colours alone as it always is - render/pipeline.js mirrorPlain)
uniform float uDefer;
#endif

#ifdef USE_MATTAB
// many plain pens in one draw: each vertex carries the row of its pen in the table (the values
// below are read from it at the start of main, materials.js mergedSurface)
flat in float vMat;
uniform highp sampler2D uMatTab;
vec3 uAlbedo;
vec3 uEmissive;
float uKind;
float uAng;
float uDensity;
float uWash;
float uGloss;
float uObj;
float uLine;
float uPartR;
float uLit;
float uWetK;
float uErasable;
float uEmVColor;
float uAlphaTest;
float uLayer;
float uTexSize;
float uUseMap;
void loadPen() {
  int r = int(vMat + 0.5);
  vec4 a = texelFetch(uMatTab, ivec2(0, r), 0);
  vec4 b = texelFetch(uMatTab, ivec2(1, r), 0);
  vec4 c = texelFetch(uMatTab, ivec2(2, r), 0);
  vec4 d = texelFetch(uMatTab, ivec2(3, r), 0);
  vec4 e = texelFetch(uMatTab, ivec2(4, r), 0);
  vec4 f = texelFetch(uMatTab, ivec2(5, r), 0);
  uAlbedo = a.rgb;
  uKind = a.a;
  uEmissive = b.rgb;
  uAng = b.a;
  uDensity = c.x;
  uWash = c.y;
  uGloss = c.z;
  uObj = c.w;
  uLine = d.x;
  uPartR = d.y;
  uLit = d.z;
  uWetK = d.w;
  uErasable = e.x;
  uEmVColor = e.y;
  uAlphaTest = f.x;
  uLayer = f.y;
  uTexSize = f.z;
  uUseMap = f.w;
}
#ifdef USE_MAPSET
// the pictures of the pens that share a draw (up to five), each pen's by its number
uniform sampler2D uMapS0;
uniform sampler2D uMapS1;
uniform sampler2D uMapS2;
uniform sampler2D uMapS3;
uniform sampler2D uMapS4;
#ifdef USE_ATLAS
// (ROADMAP 13.7) the city's people's pictures, each kind of picture an atlas of all of them: tiles
// across and down, from its top left (as its canvas has them: render/heroart.js FolkAtlas); a
// person's tile is their number (vTile, 1 up; 0: none)
uniform vec4 uAtlas[5];
#endif
vec4 penPicture(vec2 uv) {
  vec2 gx = dFdx(uv) * uPxK;
  vec2 gy = dFdy(uv) * uPxK;
  int l = int(uLayer + 0.5);
#ifdef USE_ATLAS
  if (vTile > 0.5) {
    vec4 a = uAtlas[l];
    float k = vTile - 1.0;
    vec2 tile = vec2(mod(k, a.x), floor(k / a.x));
    vec2 c = clamp(uv, vec2(0.004), vec2(0.996));
    uv = (tile + vec2(c.x, 1.0 - c.y)) / a.xy;
    gx = vec2(gx.x, -gx.y) / a.xy;
    gy = vec2(gy.x, -gy.y) / a.xy;
  }
#endif
  if (l == 0) return textureGrad(uMapS0, uv, gx, gy);
  if (l == 1) return textureGrad(uMapS1, uv, gx, gy);
  if (l == 2) return textureGrad(uMapS2, uv, gx, gy);
  if (l == 3) return textureGrad(uMapS3, uv, gx, gy);
  return textureGrad(uMapS4, uv, gx, gy);
}
#endif
#else
uniform vec3 uAlbedo;
uniform vec3 uEmissive;
uniform float uKind;
uniform float uAng;
uniform float uDensity;
uniform float uWash;
uniform float uGloss;
uniform float uObj;
uniform float uLine;
uniform float uPartR;
uniform float uLit;      // windows: a share of them lit from inside
uniform float uWetK;     // how wet the ground is (the bay: 1)
uniform float uErasable; // the eraser can rub holes in it
uniform float uEmVColor; // neon in batches: the vertex colour is the colour of the light too
uniform float uAlphaTest;
uniform float uUseMap;
#endif
uniform sampler2D uMap;
uniform sampler2D uEmMap;
uniform float uUseEmMap;
uniform sampler2D uRefl;
uniform float uReflOn;
uniform float uMirrorY;
uniform vec2 uReflK;
uniform vec2 uReflLo;
uniform float uUseRefl;
uniform float uUvScale;
// (ROADMAP 11.32) > 0: the picture laid on the world in squares of this many metres (the pens' own
// place on the surface), not by its uvs - a stone's courses on boxes of any size
uniform float uWorldMap;
uniform float uIndoor;   // a room under its lamps (no sun, warm light); 2 a mall's hall, 3 a store in it, 4 a dark hall under its neon, 5 a casino's floor under its gold
// (ROADMAP 13.2) a picture sliding over its surface, so many of its widths a second (the mall's waterfall)
uniform vec2 uScroll;
uniform float uCells;    // a texture of stacked cells: v = cell * 64 + v in the cell (shelves of goods)
uniform float uNeonMask; // the neon sign atlas: r is the tube, g its white-hot core
uniform float uMatOn;    // a drawing turning into a thing: the sweep that brings its colours
uniform vec4 uMatSweep;  // (direction, where the sweep is along it)
uniform vec4 uMatBand;   // (width of the band of light, paper ahead of it 0..1, glow, -)
#ifdef USE_ERASEMASK
// (v5, ROADMAP 18) rubbed out as an eraser rubs a page (game/prologue/set.js eraseMask): where it
// has been, in the thing's own upright plane - uEraseMat takes the world there (u, v in 0..1)
uniform sampler2D uEraseMask;
uniform mat4 uEraseMat;
// (ROADMAP 18.9) where the eraser is rubbing now (its mask's u, v) and how far it reaches there
uniform vec3 uEraserAt;
#endif

// raindrops falling into a puddle: a ring spreading from each one (xy: which way it pushes the
// mirror image, z: how much of a ring is at p). Two grids of cells a little over half a metre
// across, a drop now and then in each (more of them the harder it rains), each ring inside its
// own cell.
vec3 rainRings(vec2 p, float dist, float px) {
  vec3 o = vec3(0.0);
  float fade = 1.0 - smoothstep(12.0, 34.0, dist);
  if (fade <= 0.0) return o;
  for (int k = 0; k < 2; k++) {
    vec2 q = p * 1.6 + float(k) * vec2(0.5, 0.37);
    vec2 cell = floor(q);
    float h = h11(cell.x * 91.7 + cell.y * 13.3 + float(k) * 37.0);
    float t = uTime * 2.2 + h * 7.0;
    float n = floor(t);
    float ph = t - n;
    // (a drop falls into only so many of the cells each time round: more, the harder it rains)
    if (h11(n * 3.1 + h * 51.0) > uRain * 0.42) continue;
    vec2 c = cell + 0.5 + (vec2(h11(n + h * 17.0), h11(n * 1.7 + h * 29.0)) - 0.5) * 0.3;
    vec2 d = q - c;
    float l = length(d);
    // a thin ring of the pen, spreading and fading (and a second one inside it)
    float R = 0.04 + ph * 0.3;
    float w = max(0.012, px * 0.7);
    float a = 1.0 - smoothstep(w * 0.5, w * 1.5, abs(l - R));
    a = max(a, (1.0 - smoothstep(w * 0.5, w * 1.5, abs(l - R * 0.55))) * 0.6 * step(0.3, ph));
    a *= (1.0 - ph) * smoothstep(0.0, 0.08, ph) * fade;
    o.xy += d / max(l, 1e-3) * a;
    o.z = max(o.z, a);
  }
  return o;
}

// kinds: 0 wall, 1 ground, 2 wet street, 3 cylinder part, 4 box part, 5 uv, 6 glass,
//        7 leaf, 8 neon, 9 water, 10 skin, 11 car paint
vec2 strokeCoords(vec3 n) {
  float k = uKind;
  if (k < 0.5 || (k > 5.5 && k < 6.5) || (k > 7.5 && k < 8.5)) {
    if (abs(n.y) > 0.75) return vWP.xz;
    vec2 t = normalize(vec2(-n.z, n.x) + vec2(1e-5));
    return vec2(dot(vWP.xz, t), vWP.y);
  }
  if (k < 2.5 || (k > 8.5 && k < 9.5)) return vWP.xz;
  if ((k > 2.5 && k < 3.5) || (k > 9.5 && k < 10.5)) return vec2(atan(vLP.z, vLP.x) * uPartR, vLP.y);
  if ((k > 3.5 && k < 4.5) || k > 10.5) {
    vec3 a = abs(vLN);
    if (a.y > a.x && a.y > a.z) return vLP.xz;
    if (a.x > a.z) return vLP.zy;
    return vLP.xy;
  }
  return vUv * uUvScale;
}

void main() {
#ifdef DEFERRED
  // (no pens here, until the end says otherwise)
  NO_PENS();
#endif
#ifdef USE_MATTAB
  loadPen();
#endif
  // rubbed out: a prop crumbling away, a hole in a wall, a hole in somebody
  // (v5, SOLID: a piece of the still city that has none of these now, render/solid.js: no pixel
  // of it is thrown away, so the graphics card can leave out what is hidden before the pens are
  // worked out. A shader that may throw one away makes most phones work out every pixel of every
  // triangle, hidden or not)
#ifndef SOLID
  if (vGone > 0.0 && n2(vWP.xz * 3.1 + vWP.y * 5.7) * 0.7 + n2(vWP.xy * 9.3) * 0.3 < vGone * 1.12) discard;
  if (uErasable > 0.5 && uWEraseN > 0.5 && erasedAt(vWP) > 0.5) discard;
  if (vX.x > 0.5 && inPersonHole(vX.x, vWP)) discard;
  if (vX.w < 0.5 && dot(vClip.xyz, vClip.xyz) > 0.0 && dot(vWP, vClip.xyz) > vClip.w) discard;
#endif
#ifdef USE_CABIN
  // (the car you drive, iX.z = -1: its side windows down, and the trim under them; both are
  // marked v = 1 in their uv, render/cars.js. ROADMAP 4.5)
  if (vX.z < -0.5 && vUv.y > 0.5) discard;
#endif
  // a drawing turning into a thing: ahead of the sweep still the white paper it was drawn on
  // (its outlines are all there is of it), a band of light where its colours come in, and the
  // real thing behind (the drawn car among the city's cars: in its instance, iX.w = 1 + band)
  float mPaper = 0.0;
  float mGlow = 0.0;
  if (uMatOn > 0.5 || vX.w > 0.5) {
    vec4 sw = vX.w > 0.5 ? vClip : uMatSweep;
    vec4 bd = vX.w > 0.5 ? vec4(vX.w - 1.0, 1.0, 1.0, 0.0) : uMatBand;
    float sb = (dot(vWP, sw.xyz) - sw.w) / max(bd.x, 1e-3);
    mPaper = smoothstep(-0.5, 0.5, sb) * bd.y;
    mGlow = exp(-5.0 * sb * sb) * bd.z;
  }
#ifdef USE_ERASEMASK
  {
    // where the eraser has been once, its colours are gone - the paper comes through and its lines
    // are all that is left of it; where it has been again, its lines go too. The paper's grain
    // makes the rubbing uneven, as it is on a page
    vec4 eq = uEraseMat * vec4(vWP, 1.0);
    float em = 0.0;
    if (eq.x > 0.0 && eq.x < 1.0 && eq.y > 0.0 && eq.y < 1.0) em = textureLod(uEraseMask, eq.xy, 0.0).r;
    float eg = n2(vWP.xy * 5.3 + vWP.z * 2.1) * 0.65 + n2(vWP.zy * 15.0 + 7.0) * 0.35;
    if (em > 0.74 + eg * 0.3) discard;
    mPaper = max(mPaper, smoothstep(0.03, 0.26 + eg * 0.18, em));
    // (ROADMAP 18.9: and under the eraser as it rubs, the paper already coming through, rubbed in
    // streaks - where it is going on is plain to see)
    if (uEraserAt.z > 0.0) {
      float ed = distance(eq.xy, uEraserAt.xy) / uEraserAt.z;
      mPaper = max(mPaper, (1.0 - smoothstep(0.45, 1.0, ed)) * (0.7 + 0.3 * eg));
    }
  }
#endif
  bool inside = uIndoor > 0.5 || vX.z > 0.5;
  // (ROADMAP 11.31) a mall's great hall under its glass roof (2): indoors, but in daylight
  bool hall = (uIndoor > 1.5 && uIndoor < 2.5) || (vX.z > 1.5 && vX.z < 2.5);
  // (ROADMAP 11.42) a store in a mall (3): indoors, under its own white lights
  bool store = uIndoor > 2.5 && uIndoor < 3.5;
  // (ROADMAP 12.7) a dark hall under its own lights (4): the arcade, a club -
  // a little violet light from above, the neon, the screens and the lamps' pools doing the rest
  bool club = uIndoor > 3.5 || vX.z > 2.5;
  // (ROADMAP 12.8) the casino's floor (5): as dark, but its light gold and red - chandeliers, not neon
  bool casino = uIndoor > 4.5 || vX.z > 3.5;
  vec3 Nw = normalize(vN);
  vec2 p = strokeCoords(Nw);
  // (uPxK, render/pipeline.js: the drawing's pixel in the screen's; 1 when it is drawn whole)
  vec2 dpx = dFdx(p) * uPxK;
  vec2 dpy = dFdy(p) * uPxK;
#ifdef PORTRAIT
  // (characters round) coming in (and going) over the city's way of drawing the face, a few pixels at
  // a time - never a pop
  if (uFade < 0.999 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) > uFade) discard;
  // how big the face is on the screen (in the drawing's pixels): a face a few dozen pixels high drawn
  // clean - its colours, its features, its light - its strokes and lines coming in only as it comes
  // near enough to show them (smaller, they would be a grey fuzz on it, moving)
  float facePx = 0.24 / max(length(fwidth(vLP)), 1e-5);
  gDet = smoothstep(80.0, 170.0, facePx);
  gPen = smoothstep(130.0, 330.0, facePx);
  gPen2 = smoothstep(180.0, 400.0, facePx);
  gPen3 = smoothstep(230.0, 460.0, facePx);
  gIdK = uIdK;
  {
    // (ROADMAP 14.1) the strokes laid over the face as it is seen from the front, a millimetre a
    // millimetre of it; round its sides and the back of the head as a drawing goes round the turn
    // of a head - where the one meets the other a little ragged, as a drawing's are
    vec2 pf = vec2((0.5 - vUv.x) * 0.19, (vUv.y - 0.5) * 0.37 - 0.06);
    vec2 ps = vec2(atan(vLP.x, vLP.z) * 0.085, vLP.y);
    vec2 fx = dFdx(pf);
    vec2 fy = dFdy(pf);
    vec2 sx2 = dFdx(ps);
    vec2 sy2 = dFdy(ps);
    float side = smoothstep(0.42, 0.78, abs(vLN.x)) + (h11(dot(floor(vLP.xy * 700.0), vec2(1.0, 57.0))) - 0.5) * 0.25;
    bool useS = side > 0.5 && vPart < 0.5;
    p = useS ? ps : pf;
    dpx = (useS ? sx2 : fx) * uPxK;
    dpy = (useS ? sy2 : fy) * uPxK;
    // (a drawing redrawn as it moves, five times a second as the ink's lines are: its strokes laid
    // again a hair off where they were - the subtle boil of a hand-drawn film)
    float bt = floor(uBoil + 0.37);
    p += (vec2(h11(bt * 1.731 + 0.3), h11(bt * 2.917 + 5.1)) - 0.5) * 0.0006;
  }
#endif
  // (the rain's rings: a pixel's size in their cells, taken here before anything branches. On
  // Windows the browser's translation into Direct3D cannot take it inside a branch: it would have
  // to work the whole branch out for every pixel of every surface)
  float ringPx = length(fwidth(vWP.xz)) * 1.6 * uPxK;
  vec4 tex = vec4(1.0);
  if (uUseMap > 0.5) {
    if (uCells > 0.5) {
      float cell = floor(vUv.y / 64.0);
      vec2 l = vec2(vUv.x, vUv.y - cell * 64.0);
      vec2 g1 = dFdx(vUv) * vec2(1.0, 1.0 / uCells) * uPxK;
      vec2 g2 = dFdy(vUv) * vec2(1.0, 1.0 / uCells) * uPxK;
      tex = textureGrad(uMap, vec2(fract(l.x), (cell + clamp(fract(l.y), 0.01, 0.99)) / uCells), g1, g2);
    } else {
#ifdef USE_MAPSET
      tex = penPicture(vUv);
#ifdef USE_ATLAS
      // (ROADMAP 13.7, 13.11) the inside of the mouth, seen when the jaw drops, as a mouth is: dark,
      // darker the deeper; the upper teeth one band just behind the upper lip - not round the corners,
      // not under the lower lip; the lower ones lower, dimmer, mostly hidden by the lip; the tongue
      // down at the back. Upper or lower told by where the point is on the base face (its uv: render/
      // heroink.js FACE), each side of the line the lips part along (render/folkshapes.js exprMoves)
      if (vMouth > 0.02) {
        float bx = abs((0.5 - vUv.x) * 0.19);
        float by = (vUv.y - 0.5) * 0.37 - 0.06;
        float seam = bx < 0.024 ? -0.0512 : -0.0512 + (bx - 0.024) * 0.62;
        float up = smoothstep(seam - 0.0005, seam + 0.0005, by);
        float mid = 1.0 - smoothstep(0.013, 0.02, bx);
        float d = vMouth;
        // (the lips' wet insides, then dark at once - a mouth is dark a few millimetres in)
        // (round 17: a warm red, the throat a deep maroon - never a black hole: render/glsl.js PORTRAIT)
        // (round 24: brighter again - a mouth's warm pink-red, the throat a red, as an animated film's)
        vec3 inside = mix(vec3(0.66, 0.32, 0.3), vec3(0.5, 0.2, 0.19), smoothstep(0.04, 0.14, d));
        inside = mix(inside, vec3(0.36, 0.12, 0.11), smoothstep(0.3, 0.75, d));
        float tg = smoothstep(0.28, 0.42, d) * (1.0 - smoothstep(0.85, 1.0, d)) * (1.0 - up) * (1.0 - smoothstep(0.011, 0.019, bx));
        inside = mix(inside, vec3(0.36, 0.11, 0.11), tg * 0.75);
        float tU = smoothstep(0.05, 0.09, d) * (1.0 - smoothstep(0.24, 0.32, d)) * up * mid;
        float tL = smoothstep(0.12, 0.16, d) * (1.0 - smoothstep(0.2, 0.25, d)) * (1.0 - up) * mid * 0.25;
        inside = mix(inside, vec3(0.86, 0.83, 0.74), max(tU, tL));
        tex.rgb = mix(tex.rgb, inside, smoothstep(0.015, 0.05, d));
        gMouthK = smoothstep(0.015, 0.05, d) * (1.0 - max(tU, tL));
      }
#ifdef FOLK_HEAD
      // (a face drawn near: its inside, seen only through the open mouth - dark red, as a throat is;
      // round 16: and only there - seen anywhere else (an eye not drawn), the skin's own, in shade:
      // never a black hole for an eye)
      if (!gl_FrontFacing) {
        float thr = step(vLP.y, -0.015) * step(-0.11, vLP.y) * step(abs(vLP.x), 0.035) * step(0.0, vLP.z);
        tex.rgb = mix(tex.rgb * 0.55, vec3(0.36, 0.12, 0.11), thr);
        gMouthK = max(gMouthK, thr);
      }
#endif
#endif
#else
      tex = texture(uMap, uWorldMap > 0.0 ? p / uWorldMap : vUv + uScroll * uTime, uMipBias);
#endif
    }
    if (uNeonMask > 0.5) tex = vec4(mix(vCol, vec3(1.0), tex.g * 0.55), tex.r);
    if (uAlphaTest > 0.0) {
      // far away a leaf's leaflets blur together in the texture's smaller copies, and what is
      // left of them would fall under the cut-off in specks: keep the leaf whole instead
#ifdef USE_MAPSET
      vec2 ts = vec2(uTexSize);
#else
      vec2 ts = vec2(textureSize(uMap, 0));
#endif
      vec2 gx = dFdx(vUv) * ts * uPxK;
      vec2 gy = dFdy(vUv) * ts * uPxK;
      float lod = 0.5 * log2(max(max(dot(gx, gx), dot(gy, gy)), 1e-8));
      tex.a *= 1.0 + max(0.0, lod) * 0.3;
    }
  }
#ifdef PORTRAIT
  if (vPart > 0.5 && vPart < 2.5) {
    // the teeth: ivory, each its own, darker between them and towards the back; the gums over them
    float k = fract(vUv.x * 12.0);
    float gap = smoothstep(0.0, 0.08, k) * smoothstep(1.0, 0.92, k);
    vec3 tt = vec3(0.9, 0.86, 0.76) * mix(0.62, 1.0, gap);
    // (ROADMAP 18: a gap between the upper front teeth - the mouth's dark between them)
    tt = mix(tt, vec3(0.12, 0.035, 0.035), uGap * step(vPart, 1.5) * (1.0 - smoothstep(0.012, 0.021, abs(vUv.x - 0.5))));
    tt = mix(tt, vec3(0.7, 0.34, 0.36), smoothstep(0.78, 0.92, vUv.y));
    // (behind closed lips, a few pixels away: in their shade - not a white line across the mouth)
    tt *= mix(mix(0.5, 1.0, gDet), 1.0, uOpen);
    tex = vec4(tt * mix(1.0, 0.4, smoothstep(0.22, 0.48, abs(vUv.x - 0.5))), 1.0);
  } else if (vPart > 3.5) {
    // (round 17, the player's word: her eyes white now and then, or black ovals) an eye's own picture
    // all the way round its ball - the white, the iris, the pupil, the light in it. The face's picture
    // has the eye only where the lids open on it (its iris cut by them, its skin all round): turned
    // to look up, the painted eye went under the lid and the ball's skin came into the opening - pale
    // in the light, black in the socket's shade
    vec3 ea = normalize(vEyeA + vec3(0.0, 0.0, 1e-7));
    vec3 eb = normalize(vEyeB + vec3(0.0, 0.0, 1e-7));
    float ca = ea.z;
    float aw = max(fwidth(ca), 1e-4) * 1.2;
    float inI = smoothstep(uIrisR.x - aw, uIrisR.x + aw, ca);
    float inP = smoothstep(uIrisR.y - aw, uIrisR.y + aw, ca);
    // (0 at the iris's edge, 1 at the pupil's)
    float it = clamp((ca - uIrisR.x) / max(1e-4, uIrisR.y - uIrisR.x), 0.0, 1.0);
    float ang = dot(ea.xy, ea.xy) > 1e-8 ? atan(ea.y, ea.x) : 0.0;
    float stk = 0.5 + 0.5 * sin(ang * 29.0 + 2.3 * sin(ang * 5.0));
    vec3 ic = mix(uIrisB, uIrisA, smoothstep(0.0, 0.3, it));
    ic = mix(ic, uIrisC, stk * 0.5 * smoothstep(0.12, 0.7, it));
    // (its dark ring at the edge, and darker again round the pupil)
    ic *= mix(0.5, 1.0, smoothstep(0.0, 0.2, it)) * mix(1.0, 0.75, smoothstep(0.75, 1.0, it));
    // (round 24, the player's word: eyes black still - the iris a little lighter, its colour seen)
    ic = min(ic * 1.3, vec3(1.0));
    // the white of it, not white: warm, greyer to the sides, in the lid's shade at the top
    vec3 sc = vec3(0.9, 0.86, 0.81) * mix(0.84, 1.0, smoothstep(0.05, 0.7, ca)) * mix(1.0, 0.86, smoothstep(0.2, 0.8, eb.y));
    vec3 ecol = mix(sc, ic, inI);
    ecol = mix(ecol, vec3(0.03, 0.022, 0.02), inP);
    // (the light in it where the light is, as the eye turns under it)
    // (round 24: a bigger light in it, and a small second one below - eyes alive, not dark beads)
    float hl = smoothstep(0.993, 0.9965, dot(eb, normalize(vec3(-0.32, 0.36, 0.877))));
    hl = max(hl, 0.55 * smoothstep(0.9975, 0.999, dot(eb, normalize(vec3(0.2, -0.22, 0.955)))));
    ecol = mix(ecol, vec3(1.0, 0.98, 0.94), hl * 0.95);
    tex = vec4(ecol, 1.0);
  } else if (vPart > 2.5 && vPart < 3.5) {
    // the tongue: its groove down the middle, darker to the back
    float gr = smoothstep(0.0, 0.06, abs(vUv.x - 0.5));
    tex = vec4(vec3(0.64, 0.28, 0.28) * mix(0.75, 1.0, gr) * mix(0.55, 1.0, smoothstep(0.2, 0.75, vUv.y)), 1.0);
  } else if (vPart < 0.5) {
    // the lines the face makes as it moves (and with the years a little of them at rest)
    vec4 wm = texture(uWrinkle, vUv);
    gWr = clamp(dot(wm, max(uWrinkleW, vec4(uAge * 0.18))), 0.0, 1.0) * uPLayers.z * gDet;
    tex.rgb = mix(tex.rgb, tex.rgb * vec3(0.36, 0.28, 0.26), gWr * 0.9);
    // the inside of the mouth: the lips' wet insides, then dark a few millimetres in
    if (vMouthP > 0.02) {
      // (round 16, the player's word: her open mouth a black hole - a mouth's dark red, deepest at the
      // back, not black)
      // (round 17, the player's word again: still too dark - a child's mouth's warm red, the throat a
      // deep maroon, never black)
      // (round 24, the player's word a third time, with a picture: black still - its colours a little
      // brighter, and below it is lit as the lips are, no pencil in it: gMouthK)
      vec3 ins = mix(vec3(0.68, 0.33, 0.31), vec3(0.52, 0.2, 0.19), smoothstep(0.04, 0.16, vMouthP));
      ins = mix(ins, vec3(0.38, 0.12, 0.11), smoothstep(0.3, 0.75, vMouthP));
      tex.rgb = mix(tex.rgb, ins, smoothstep(0.015, 0.05, vMouthP));
      gMouthK = smoothstep(0.015, 0.05, vMouthP);
    }
    // its inside: seen through the open mouth, dark, as a throat is. Anywhere else it is seen only
    // through a seam a hair wide - round the lids, between closed lips, where the head meets the neck
    // - and a few pixels away a seam is a scatter of black specks: there the skin round it, in a
    // crease's shade (characters round)
    if (!gl_FrontFacing) {
      gThr = step(0.0, vLP.z) * step(abs(vLP.x), 0.034) * step(-0.105, vLP.y) * step(vLP.y, -0.02) * uOpen;
      // (its own place in the picture is no skin's - the cheek's colour, in a crease's shade)
      vec3 skin = textureLod(uMap, vec2(0.316, 0.608), 4.0).rgb * 0.7;
      tex.rgb = mix(skin, vec3(0.38, 0.12, 0.11), gThr);
      gMouthK = max(gMouthK, gThr);
    }
  }
#endif
#ifdef PORTRAIT
  if (vPart > 0.5 || gMouthK > 0.3) gLineW = uLine > 0.96 ? 243.0 / 255.0 : 241.0 / 255.0;
#endif
#ifndef SOLID
  if (tex.a < uAlphaTest) discard;
#endif
  // (the street's depth first, render/pipeline.js: here only how near the surface is counts; its
  // pens are worked out afterwards, once, if it is the one that is seen)
  if (uDepthOnly > 0.5) {
    gColor = vec4(0.0);
    gAux = vec4(0.0);
    gVel = vec4(0.0);
    return;
  }
  vec3 N = gl_FrontFacing ? Nw : -Nw;
  vec3 V = normalize(cameraPosition - vWP);
#ifdef PORTRAIT
  // (characters round) the back of its skin seen through a seam: lit as the skin round it, turned to
  // you - its light, its shadow - not as a surface turned away inside the head
  if (!gl_FrontFacing && vPart < 0.5 && gThr < 0.5) N = V;
#endif
  vec3 alb = uAlbedo * tex.rgb * (uNeonMask > 0.5 || uEmVColor > 0.5 ? vec3(1.0) : vCol);
  float kind = uKind;
  int probe = int(uProbe + 0.5);
  if ((probe & 16) != 0) {
    gColor = vec4(alb, 0.0);
    gAux = vec4(0.5, 0.5, fract(uObj + vId * gIdK * 0.6180339), uLine);
    gVel = vec4(0.0);
    return;
  }

  // light: the sun low over the bay, the violet sky, the neon. (The shadow is not looked up where
  // it changes nothing: indoors, the room's own light; facing away from the sun, the light and
  // the rim both 0 whatever it is; glossy paint's glint still asks)
  float ndl = dot(N, uSunDir);
  float sh = inside || (ndl <= -0.15 && uGloss <= 0.0) || (probe & 2) != 0 ? 1.0 : sunShadow(vWP, N);
  float light = clamp(ndl * 1.7 + 0.06, 0.0, 1.0) * sh;
  // under a grey sky the light comes from all of it: soft, a little more on what faces up
  if (uOvercast > 0.0) light = mix(light, 0.32 + 0.3 * max(N.y, 0.0), uOvercast * 0.85);
  // in the rain what is flat and outdoors gets darker and deeper in colour
  // (the look: the wet stone and asphalt darker and cooler under the lights in them)
  if (uWet > 0.0 && !inside && N.y > 0.6 && kind < 8.5) alb *= mix(vec3(1.0), vec3(1.5, 1.32, 1.8), uLook) * (1.0 - 0.26 * uWet * smoothstep(0.6, 0.95, N.y));
  if (uLook > 0.0 && !inside) {
    // (the look, round 9: the fronts' own colour fuller and a little deeper - lit, they went to the page's white)
    if (kind < 0.5) alb = mix(alb, saturateC(alb, 1.45) * 0.84, uLook);
    // (and cracks in the asphalt, drawn: thin dark lines along the noise's own contours, here and there, near the eye)
    if (kind > 1.5 && kind < 2.5 && uLookLow < 0.5) {
      float cdist = length(cameraPosition - vWP);
      float crack = (1.0 - smoothstep(0.0, 0.011, abs(vnoise(vWP.xz * 0.42 + 31.0) - 0.5))) * step(0.5, vnoise(vWP.xz * 0.09 + 3.0)) * (1.0 - smoothstep(22.0, 55.0, cdist));
      alb *= 1.0 - 0.6 * crack * uLook;
    }
  }
  vec3 amb = ambientLight(N);
  vec3 pts = (probe & 4) != 0 ? vec3(0.0) : pointLights(vWP, N);
  vec3 key = uSunCol;
  if (hall) {
    // (ROADMAP 13.2) BAYVIEW MALL's halls: the golden hour through the tinted glass of its dome -
    // gold from above, a warm rose in the shade, its colours rich; its stone, its brass and its neon
    // their own
    float up = N.y * 0.5 + 0.5;
    alb = saturateC(alb, 1.28);
    amb = mix(vec3(0.54, 0.37, 0.33), vec3(1.0, 0.8, 0.56), up);
    key = vec3(1.0, 0.78, 0.52) * 0.56;
    light = clamp(0.4 + 0.5 * up, 0.0, 1.0);
    // (at night the dome is violet over it: the hall under its own lamps, warm, lower - the stores,
    // their names and the neon glowing out of it. uLitK, the share of the city's windows lit, is
    // how dark it is)
    float nk = smoothstep(0.4, 1.6, uLitK);
    amb *= 1.0 - 0.52 * nk;
    key = mix(key, vec3(1.0, 0.72, 0.46) * 0.34, nk);
    // (its lamps' own pools of light kept)
    pts *= 1.0 - 0.15 * nk;
  } else if (casino) {
    float up = N.y * 0.5 + 0.5;
    amb = mix(vec3(0.26, 0.12, 0.08), vec3(0.62, 0.44, 0.26), up);
    key = vec3(1.0, 0.82, 0.55) * 0.3;
    light = clamp(0.25 + 0.5 * up, 0.0, 1.0);
  } else if (club) {
    float up = N.y * 0.5 + 0.5;
    amb = mix(vec3(0.13, 0.08, 0.2), vec3(0.3, 0.22, 0.42), up);
    key = vec3(0.75, 0.6, 1.0) * 0.22;
    light = clamp(0.2 + 0.5 * up, 0.0, 1.0);
  } else if (store) {
    // a store in a mall, lit the way a real one is: white light from its ceiling, bright and even,
    // the most on what faces up; its colours its own - not a room's dusk seen from the street, and
    // hardly the neon of the signs outside
    float up = N.y * 0.5 + 0.5;
    amb = mix(vec3(0.58, 0.57, 0.58), vec3(0.92, 0.9, 0.87), up);
    key = vec3(1.0, 0.97, 0.91) * 0.58;
    light = clamp(0.42 + 0.48 * up, 0.0, 1.0);
    pts *= 0.25;
  } else if (inside) {
    // a room under its lamps at dusk: warm golden light from above, rosy in the corners, no sun;
    // the colours richer than outside, the way a lit shop window looks from the street
    float up = N.y * 0.5 + 0.5;
    float hgt = clamp((vWP.y - 0.15) / 3.3, 0.0, 1.0);
    alb = saturateC(alb, 1.3) * mix(vec3(1.0), vec3(0.94, 0.78, 0.6), uLook);
    amb = mix(vec3(0.62, 0.3, 0.3), vec3(1.0, 0.66, 0.4), up * 0.6 + hgt * 0.4) * 1.0;
    key = vec3(1.0, 0.68, 0.38) * 1.35;
    // (the look, round 8: the rooms amber from the street, as in the owner's pictures - not a cream page)
    amb = mix(amb, amb * vec3(1.0, 0.74, 0.46), uLook);
    key = mix(key, vec3(1.0, 0.52, 0.2) * 1.35, uLook);
    light = clamp(0.25 + 0.45 * up + 0.3 * hgt, 0.0, 1.0);
  }
  // (cast round 1 - the look on people: the low sun's orange on them half as coloured - skin went red - and a fill of the sky's
  // light on their shaded side, so that a face and a jacket are read and not a dark shape hatched over)
  if (uLook > 0.0 && vX.x > 0.5 && !inside) {
    // (cast round 3: three quarters of the way to a plain warm light, and a little less of it - his skin was a sunburn's orange)
    key = mix(key, vec3(lum(key)) * vec3(1.06, 1.0, 0.92) * 0.86, 0.78 * uLook);
    // (and the sky's fill most of the way to plain: a cream shirt was lilac, a tanned face magenta in the shade)
    amb = mix(amb, mix(amb, vec3(lum(amb)) * vec3(1.02, 0.98, 1.04), 0.6) * 1.3 + vec3(0.05, 0.045, 0.055), uLook);
    // (and against the grade's own warmth and richness, laid over the whole picture after this: skin came out of it an orange)
    alb = mix(alb, saturateC(alb, 0.72) * vec3(0.95, 1.0, 1.1), uLook);
    light = max(light, 0.3 * uLook);
    // (ROADMAP 23: in a shot of the film, the people's key light is the film's own - set for the shot, as a film's is: from
    // the camera's side and a little above, wrapped round the form, so a face has a lit side and a shaded one whichever way
    // the sun is. The sun stays the world's, and the gold line round them: render/pipeline.js rim)
    if (uFilmKey.w > 0.0) {
      float fk = clamp(dot(N, uFilmKey.xyz) * 0.85 + 0.38, 0.0, 1.0);
      light = mix(light, fk * fk * (3.0 - 2.0 * fk), uFilmKey.w);
      key = mix(key, vec3(1.08, 0.94, 0.8) * max(lum(key), 0.75), uFilmKey.w);
    }
  }
  vec3 shade = alb * (amb + pts);
  vec3 lit = alb * (amb + pts + key);
  // (the look, round 10: a room seen from the street is amber - its own white light and its white walls were a blank page)
  if (uLook > 0.0 && (inside || store) && !hall) {
    vec3 roomT = mix(vec3(1.0), vec3(0.96, 0.66, 0.36), uLook);
    shade *= roomT * mix(1.0, 0.78, uLook);
    lit *= roomT * mix(1.0, 0.86, uLook);
  }
  float back = clamp(dot(-V, uSunDir) * 1.3, 0.0, 1.0);
  // the rim the low sun draws on edges turned towards it
  float hi = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0) * back * sh * smoothstep(-0.15, 0.35, ndl) * 0.9;
  if (N.y > 0.7) hi *= 0.25;
  // (the look: the gold edge the sun behind everything draws round it, bolder)
  hi *= 1.0 + (N.y > 0.7 ? 0.0 : 0.5) * uLook;
  if (uOvercast > 0.0) hi *= 1.0 - uOvercast;
  // pictures (shop windows, signs, murals) and glass keep their own light
  if ((kind > 4.5 && kind < 6.5) || inside) hi = 0.0;
  vec3 em = uEmissive * (uUseEmMap > 0.5 ? texture(uEmMap, vUv + uScroll * uTime, uMipBias).rgb : vec3(1.0));
  // a room glows a little out into the evening
  if (inside) em += alb * (hall || store ? vec3(0.07) : casino ? vec3(0.06, 0.04, 0.02) : club ? vec3(0.03, 0.02, 0.05) : mix(vec3(0.32, 0.2, 0.1), vec3(0.44, 0.22, 0.07), uLook));
  if (uNeonMask > 0.5) em = uEmissive * tex.rgb;
  else if (uEmVColor > 0.5) em *= vCol;
#ifdef USE_DENTS
  // (a burnt-out car's lamps are out)
  em *= 1.0 - vBurnt;
#endif
  // (round 24: the open mouth's inside a little of its own light, as the lips' - never below a warm red)
  if (gMouthK > 0.0) em += alb * gMouthK * 0.22;
  float ang = uAng;
  float dens = uDensity * uPenDens;
  float wash = uWash;
#ifdef PORTRAIT
  if (vPart > 3.5) {
    // (round 16, the player's word: Lily's eyes black on some screens - the eyes their own picture,
    // softly lit and never in the dark, no pencil over them, nothing undefined in them)
    light = mix(0.72, 1.0, clamp(light, 0.0, 1.0));
    lit = max(lit, tex.rgb * 0.9);
    shade = max(shade, tex.rgb * 0.72);
  } else if (vPart < 0.5) {
    // (ROADMAP 14.1) A portrait's own pencil, not the city's pens (a face drawn with a wall's
    // strokes is a scratched face): its colour and the light as they are, and over them fine
    // strokes of a sepia pencil laid along the planes of the face (render/portrait.js planes) -
    // across the forehead, round the eyes, down the nose, along the cheekbones, round the mouth -
    // only where the light falls away from it: a second layer across them deeper in the shade, and
    // close dark strokes pressed into its hollows (the sockets, under the nose, the corners of the
    // mouth, under the jaw). The lines it makes as it moves are in its picture (uWrinkle)
    vec4 pl = texture(uPlane, vUv);
    // (round 16: atan(0, 0) is undefined in GLSL - black on some graphics cards where the strokes'
    // direction blends to nothing, round the eyes and the mouth)
    vec2 pd = vec2(pl.r * 2.0 - 1.0, pl.g * 2.0 - 1.0);
    float a2 = dot(pd, pd) > 1e-6 ? atan(pd.y, pd.x) : 0.0;
    bool sideS = smoothstep(0.42, 0.78, abs(vLN.x)) > 0.5;
    float fa = sideS ? (vLP.y > -0.04 ? 1.35 : 0.6) * sign(vLP.x + 1e-4) : 0.5 * a2;
    ang = fa;
    float ao = pl.b;
    // (the neck: in the jaw's shade just under it, open lower down)
    ao = mix(ao, mix(0.6, 0.94, smoothstep(-0.11, -0.17, vLP.y)), vNeckP);
    light *= mix(mix(0.84, 0.62, gDet), 1.0, ao);
    light = clamp(light + pl.a * 0.1 * (1.0 - gWr), 0.0, 1.0);
    light = mix(1.0, light, uPLayers.x);
    float tone = clamp(max((1.0 - light) * 0.92, (1.0 - ao) * 1.15) + gWr * 0.4, 0.0, 1.0);
    tone = mix(tone, 0.6, uPLayers.w);
    vec3 hk = vec3(1.0);
    vec2 h1 = penLayer(p, dpx, dpy, fa, 3.4, 0.95, 101.0, 1.7);
    hk *= mix(vec3(1.0), vec3(0.66, 0.56, 0.52), h1.x * step(fract(h1.y * 7.13), smoothstep(0.16, 0.72, tone)));
    vec2 h2 = penLayer(p, dpx, dpy, fa + 0.95, 3.8, 0.85, 131.0, 1.3);
    hk *= mix(vec3(1.0), vec3(0.6, 0.52, 0.52), h2.x * step(fract(h2.y * 7.13), smoothstep(0.46, 0.9, tone) * 0.95) * max(gPen2, uPLayers.w));
    vec2 h3 = penLayer(p, dpx, dpy, fa - 0.4, 3.0, 1.0, 157.0, 1.0);
    hk *= mix(vec3(1.0), vec3(0.42, 0.33, 0.32), h3.x * step(fract(h3.y * 7.13), smoothstep(0.64, 1.0, tone) * 0.7) * max(gPen3, uPLayers.w));
    hk = mix(vec3(1.0), hk, max(uPLayers.y * gPen, uPLayers.w));
    if (uPLayers.w > 0.5) {
      vec3 fc = clamp(abs(fract(a2 / 6.2832 + vec3(0.0, 0.6667, 0.3333)) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
      lit = mix(lit, fc, 0.5);
      shade = mix(shade, fc * 0.85, 0.5);
    }
    // (round 24: the open mouth's inside lit as the lips round it are, and no pencil over it - the
    // strokes pressed into the hollows made a black hole of it)
    hk = mix(hk, vec3(1.0), gMouthK * 0.92);
    light = mix(light, max(light, 0.5), gMouthK);
    lit *= hk;
    shade *= hk;
  } else {
    // (inside the mouth: in the lips' shade - round 24: a little, not dark grey teeth in a black hole)
    light *= 0.62;
    lit *= 0.88;
  }
#endif

  if (uGloss > 0.0) {
    // glossy paint and glass: the sunset in them
    vec3 R = reflect(-V, N);
    float fr = mix(0.08, 1.0, pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 4.0)) * uGloss;
    vec3 env = skyColor(R);
    if (hall) env = mix(vec3(0.62, 0.42, 0.38), vec3(1.0, 0.86, 0.62), R.y * 0.5 + 0.5) * (1.0 - 0.6 * smoothstep(0.4, 1.6, uLitK));
    else if (store) env = mix(vec3(0.62, 0.62, 0.64), vec3(1.0, 0.99, 0.96), R.y * 0.5 + 0.5);
    else if (casino) env = mix(vec3(0.3, 0.14, 0.06), vec3(1.0, 0.8, 0.5), R.y * 0.5 + 0.5);
    else if (club) env = mix(vec3(0.12, 0.08, 0.22), vec3(0.55, 0.35, 0.8), R.y * 0.5 + 0.5);
    else if (inside) env = mix(vec3(0.9, 0.62, 0.42), vec3(1.0, 0.9, 0.7), R.y * 0.5 + 0.5);
    shade = mix(shade, env * 0.8, fr);
    lit = mix(lit, env, fr);
    if (!inside) em += uSunCol * pow(max(dot(R, uSunDir), 0.0), 220.0) * 5.0 * uGloss * sh;
  }
  if (kind > 5.5 && kind < 6.5) {
    // windows: dark glass, the sky in it, some lit from inside
    float on = step(h11(vId * 17.31 + uObj * 91.0), uLit * uLitK);
    vec3 warm = mix(vec3(1.0, 0.62, 0.3), vec3(1.0, 0.82, 0.5), h11(vId * 7.7 + 3.0));
    // (the look: the lit windows amber, and brighter against the darker fronts)
    warm = mix(warm, warm * vec3(1.0, 0.84, 0.6), uLook);
    em += warm * on * (1.25 + 0.15 * uLook);
    lit = mix(lit, warm * 1.4, on * 0.8);
    shade = mix(shade, warm * 1.1, on * 0.8);
  }
  vec3 rings = vec3(0.0);
  // the street is asphalt, not glass: dry, it holds no mirror image at all - a sheen of the sky at
  // a low angle, no more (and the mirror is not looked up, nor drawn for it: render/pipeline.js).
  // In the rain its puddles spread and hold the city upside down, the more the wetter. The bay,
  // the sea and the pools are water: the mirror always
  bool street = kind < 8.5;
  if (uUseRefl > 1.5 && (probe & 32) == 0) {
    // (ROADMAP 11.32) polished stone, a mall's great hall's floor: the hall upside down in it, a
    // little soft, the more the lower you look across it, and the pens lighter over it. The mirror
    // is this floor's only while the camera is over it (render/pipeline.js floorMirror: on a
    // computer); otherwise the hall's light in it - the golden glass over it, the stores' darker band
    // low across it
    float fr = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 4.0);
    vec3 r;
    float k;
    if (uReflOn > 0.5 && uMirror < 0.5 && abs(vWP.y - uMirrorY) < 0.15) {
      vec2 ruv = vRefl.xy / vRefl.w;
      r = vec3(0.0);
      for (int i = 0; i < 4; i++) {
        vec2 o = (vec2(float(i & 1), float(i >> 1)) - 0.5) * 0.002;
        r += textureLod(uRefl, clamp(ruv + o, uReflLo, 1.0 - uReflLo) * uReflK, 0.0).rgb;
      }
      r *= 0.25;
      k = 0.4 + 0.5 * fr;
    } else {
      vec3 R = reflect(-V, N);
      float nk = smoothstep(0.4, 1.6, uLitK);
      r = mix(vec3(0.52, 0.37, 0.36), vec3(1.0, 0.86, 0.62), smoothstep(0.05, 0.85, R.y)) * (1.0 - 0.6 * nk);
      k = 0.12 + 0.5 * fr;
    }
    lit = mix(lit, r, k);
    shade = mix(shade, r * 0.85, k);
    dens *= 1.0 - 0.75 * k;
  } else if (uUseRefl > 0.5 && street && uWet <= 0.0 && (probe & 32) == 0) {
    vec3 sky = skyColor(reflect(-V, N));
    float sk = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 5.0) * 0.12;
    lit = mix(lit, sky, sk);
    shade = mix(shade, sky * 0.8, sk * 0.7);
  } else if (uUseRefl > 0.5 && (probe & 32) == 0) {
    // the wet street and the bay: the city upside down, smeared into streaks
    vec2 ruv = vRefl.xy / vRefl.w;
    float rip = street ? 0.004 : 0.012;
    vec2 wob = (vec2(vnoise(vWP.xz * vec2(0.9, 0.25) + uTime * vec2(0.0, 0.3)), vnoise(vWP.xz * 0.6 + 7.0)) - 0.5) * rip;
    // (a wet street: puddles, wider the wetter, and between them a thin film)
    float pud = street ? smoothstep(0.3 - 0.3 * uWet, 0.72 - 0.34 * uWet, vnoise(vWP.xz * vec2(0.21, 0.09))) : 1.0;
    // (the look, round 14 - the owner's picture of a street in a light rain: water lies in patches, long ones along the street, and
    // between them the asphalt is only damp)
    if (street && uLook > 0.0) pud = mix(pud, smoothstep(0.4, 0.57, vnoise(vWP.xz * vec2(0.21, 0.09)) + (vnoise(vWP.xz * 0.9 + 4.0) - 0.5) * 0.14), uLook);
    // (ROADMAP 20, the look: between the puddles the damp stone is rough - what it holds of the lights is scattered, not a mirror's picture)
    if (street && uLook > 0.0 && uLookLow < 0.5) wob += (vec2(vnoise(vWP.xz * 7.0), vnoise(vWP.xz * 7.0 + 5.0)) - 0.5) * 0.03 * uLook * (1.0 - pud);
    if (uRain > 0.0) {
      // the rain falling into it: rings that push the mirror image about
      rings = rainRings(vWP.xz, length(cameraPosition - vWP), ringPx);
      // (the look: the drops' rings where the water lies)
      if (street) rings *= mix(1.0, smoothstep(0.3, 0.8, pud), uLook);
      wob += rings.xy * 0.006;
    }
    vec3 r = vec3(0.0);
    // (vRefl.w: a point behind the mirror's eye has no place in its picture - never so with the mirror drawn, and so close under
    // a phone's eye looking down, whose mirror is the frame before: render/pipeline.js fakeMirror)
    if (uReflOn > 0.5 && vRefl.w > 0.0) {
      // (textureLod: the mirror's picture has one size only, so it is the very same colour; but a
      // loop that asks for the plain texture() is one that the browser's translation into Direct3D,
      // on Windows, has to work out for every pixel of every surface, mirror or not - its branches
      // all flattened)
      // (the look on a phone: two readings of the mirror, wider apart, for the five)
      int taps = uLookLow > 0.5 ? 2 : 5;
      for (int i = 0; i < taps; i++) {
        // (the look: the lights drawn down into longer streaks)
        float o = (uLookLow > 0.5 ? (float(i) - 0.5) * 2.4 : float(i) - 2.0) * (street ? (0.012 + 0.012 * uLook) : 0.006);
        r += textureLod(uRefl, clamp(ruv + wob + vec2(0.0, o), uReflLo, 1.0 - uReflLo) * uReflK, 0.0).rgb;
      }
      r /= float(taps);
    } else r = skyColor(reflect(-V, N)) * 0.9;
    // (the look: as wet asphalt holds the light - almost nothing looking down at it, more the lower you look across it, never a sheet of ice)
    // (as water on a road holds the light: next to nothing looking down at it, much of it far down the street - and the puddles hold
    // it, the damp asphalt between them only a sheen)
    float fr = mix(0.05 - 0.01 * uLook, street ? 0.72 - 0.1 * uLook : 0.92, pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 4.0 + 1.0 * uLook));
    float wetK = street ? uWetK * mix(uWet * (0.25 + 0.75 * pud), 0.22 + 0.76 * pud, uLook) : uWetK;
    // under the pens, the street holds the mirror image; the pens take their colours from it
    float k = fr * wetK;
    lit = mix(lit, r, k * 0.8);
    shade = mix(shade, r * 0.8, k * 0.8);
    light = mix(light, 0.5, k * 0.6);
    // (the look: where the street holds the mirror image the pens are fewer - the picture in it reads)
    dens *= 1.0 - (0.4 * k + 0.3 * pud * step(0.5, float(street))) * uLook;
  }
  if (kind > 7.5 && kind < 8.5) {
    // neon tubes: almost no pen, just light
    dens *= 0.35;
    wash = 0.9;
  }

  if (mPaper + mGlow > 0.0) {
    // the paper: white, a little pencil shading; the band: a warm light where the colours come in
    lit = mix(lit, uPaper * 1.1, mPaper);
    shade = mix(shade, uPaper * 0.62, mPaper);
    light = mix(light, 0.45 + 0.5 * light, mPaper);
    hi *= 1.0 - mPaper;
    em *= 1.0 - mPaper;
    em += vec3(1.0, 0.84, 0.58) * mGlow * 1.5;
  }
#ifdef DEFERRED
  if (uDefer > 0.5) {
    // what the pens need, for PENS_FRAG (see DEFER_OUT)
    gColor = vec4(lit, light);
    gWhere = uvec4(floatBitsToUint(p.x), floatBitsToUint(p.y), floatBitsToUint(ang), packHalf2x16(vec2(dens, (1.0 + wash) * (N.y >= 0.7 ? -1.0 : 1.0))));
    gShade = uvec4(packHalf2x16(shade.rg), packHalf2x16(vec2(shade.b, hi)), packHalf2x16(dpx), packHalf2x16(dpy));
    gOwn = vec4(em, rings.z);
    vec3 vn = normalize((viewMatrix * vec4(N, 0.0)).xyz);
    gAux = vec4(vn.xy * 0.5 + 0.5, fract(uObj + vId * gIdK * 0.6180339), gLineW >= 0.0 ? gLineW : uLine);
#ifdef USE_PREV
    gVel = vec4(vVel.xy, 0.0, vVel.z);
#else
    gVel = vec4(0.0, 0.0, kind > 8.5 && kind < 9.5 ? 0.6 : 0.0, 0.0);
#endif
    return;
  }
  // (the mirror under the street: its colours, without the pens)
  vec3 col = mix(shade, lit, light);
#else
  gFar = smoothstep(32.0, 190.0, length(cameraPosition - vWP));
  vec3 col = (probe & 1) != 0 ? mix(shade, lit, light) : drawPens(p, dpx, dpy, lit, shade, light, hi, dens, ang, wash, step(0.7, N.y));
#endif
  // the rings on the puddles: a pale pen, the sky caught in their slopes
  if (rings.z > 0.0) col = mix(col, mix(uPaper, skyColor(vec3(0.0, 1.0, 0.0)), 0.5) * 0.9, rings.z * mix(0.42, 0.2, uLook));
  col += em;
  if ((probe & 8) == 0) col = applyFog(col, vWP);
  gColor = vec4(col, clamp(lum(em) * 0.3 - 0.15, 0.0, 1.0));
  vec3 vn = normalize((viewMatrix * vec4(N, 0.0)).xyz);
  gAux = vec4(vn.xy * 0.5 + 0.5, fract(uObj + vId * gIdK * 0.6180339), gLineW >= 0.0 ? gLineW : uLine);
#ifdef USE_PREV
  gVel = vec4(vVel.xy, 0.0, vVel.z);
#else
  // (z: what changes by itself, the water's ripples)
  gVel = vec4(0.0, 0.0, kind > 8.5 && kind < 9.5 ? 0.6 : 0.0, 0.0);
#endif
}
`;

// ---------------------------------------------------------------- the sky
export const SKY_VERT = /* glsl */ `
out vec3 vWP;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWP = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
  gl_Position.z = gl_Position.w * 0.99999;
}
`;

export const SKY_FRAG = /* glsl */ `
in vec3 vWP;
layout(location = 0) out vec4 gColor;
layout(location = 1) out vec4 gAux;
layout(location = 2) out vec4 gVel;
${DEFER_OUT}// the hour's pens (sRGB: low, middle, top, four of each), the clouds (bellies, edges in the sun),
// the sun's disc (core, ring, glow), the moon and the stars (game/daynight.js)
uniform vec3 uSkyPen[12];
uniform vec3 uCloudC[2];
uniform vec3 uSunCore;
uniform vec3 uSunRing;
uniform vec3 uSunGlow;
uniform float uSunDiscK;
uniform vec3 uMoonDir;
uniform float uMoonK;
uniform float uStars;

vec3 lin(vec3 c) { return c * c * (c * 0.3 + 0.7); } // about sRGB -> linear

// the pens the artist reaches for at this height of the sky (r picks one)
vec3 skyPen(float el, float r, float toSun) {
  float a = smoothstep(0.03, 0.2, el - toSun * 0.06);
  float b = smoothstep(0.26, 0.55, el);
  int i = r < 0.3 ? 0 : r < 0.58 ? 1 : r < 0.84 ? 2 : 3;
  return mix(mix(lin(uSkyPen[i]), lin(uSkyPen[4 + i]), a), lin(uSkyPen[8 + i]), b);
}

// the sky's strokes over col, for one way of laying the sky out flat (p: where on that page, dpx, dpy: a pixel's step on it)
vec3 skyStrokes(vec3 col, vec2 p, vec2 dpx, vec2 dpy, float el, float toSun, float cl, vec3 cloudCol, float cl2, float clEdge, float boost) {
  // A: the main scribble, diagonal, every stroke its own pen
  gZig = 0.26;
  vec2 A = penLayer(p, dpx, dpy, 0.38, 3.6, 2.5, 5.0, 1.8);
  vec3 pa = skyPen(el + (fract(A.y * 3.77) - 0.5) * 0.08, fract(A.y * 5.31), toSun);
  pa = mix(pa, lin(uCloudC[0]), cl * step(0.5, fract(A.y * 2.3)) * (1.0 - toSun * 0.6) * 0.8);
  pa *= (0.78 + 0.44 * fract(A.y * 9.71)) * boost;
  // (the look's clouds: the strokes over them in their own colours)
  pa = mix(pa, cloudCol * (0.8 + 0.4 * fract(A.y * 9.71)), cl2 * 0.85);
  col = mix(col, pa, A.x * step(fract(A.y * 7.13), 0.9 * uPenDens));
  // B: across it, looser
  gZig = 0.38;
  vec2 B = penLayer(p, dpx, dpy, -0.22, 4.4, 2.1, 9.0, 1.4);
  vec3 pb = skyPen(el + (fract(B.y * 3.77) - 0.5) * 0.12, fract(B.y * 5.31), toSun) * (0.8 + 0.4 * fract(B.y * 9.71)) * boost;
  pb = mix(pb, lin(uCloudC[1]) * 1.3, cl * toSun * step(0.5, fract(B.y * 2.9)));
  col = mix(col, pb, B.x * step(fract(B.y * 7.13), (0.62 + 0.3 * cl) * uPenDens));
  if (uQuality > 0.5) {
    // C: a few steep accents in a darker pen
    gZig = 0.18;
    vec2 C = penLayer(p, dpx, dpy, 1.05, 5.0, 1.6, 13.0, 1.0);
    vec3 pc = skyPen(el + 0.12, fract(C.y * 5.31), toSun) * 0.7;
    col = mix(col, pc, C.x * step(fract(C.y * 7.13), (0.22 + 0.3 * cl) * uPenDens));
    // (the look's clouds: their edges scribbled in a dark pen)
    col = mix(col, lin(uCloudC[0]) * 0.3, min(1.0, C.x * 1.6) * clEdge);
  }
  return col;
}

void main() {
  if (uDepthOnly > 0.5) discard;
#ifdef DEFERRED
  // (the sky draws its own pens: its colour is done)
  NO_PENS();
#endif
  vec3 dir = normalize(vWP - cameraPosition);
  float az = atan(dir.x, -dir.z);
  float el = asin(clamp(dir.y, -1.0, 1.0));
  vec2 p = vec2(az, el) * 220.0;
  vec2 dpx = dFdx(p) * uPxK;
  vec2 dpy = dFdy(p) * uPxK;
  if (abs(dpx.x) > 100.0) dpx.x = 0.0;
  if (abs(dpy.x) > 100.0) dpy.x = 0.0;
  vec2 p2 = vec2(atan(-dir.x, dir.z) + 9.0, el) * 220.0;
  vec2 dpx2 = dFdx(p2) * uPxK;
  vec2 dpy2 = dFdy(p2) * uPxK;
  if (abs(dpx2.x) > 100.0) dpx2.x = 0.0;
  if (abs(dpy2.x) > 100.0) dpy2.x = 0.0;
  float seamK = smoothstep(2.9, 3.1, abs(az));
  vec3 sky = skyColor(dir);
  float toSun = pow(max(dot(normalize(dir.xz + vec2(1e-5)), normalize(uSunDisc.xz)), 0.0), 2.0);
  // clouds: long bands over the horizon, dark bellies, bright where they face the sun
  float cn = fbm(vec2(az * 2.4 + uTime * 0.004, el * 13.0)) * 0.7 + fbm(vec2(az * 7.0, el * 34.0) + 3.0) * 0.3;
  float cl = smoothstep(0.5, 0.66, cn) * smoothstep(0.03, 0.08, el) * (1.0 - smoothstep(0.22, 0.45, el));
  // (the look: the old bands, laid along the sky's page, end before the line where it meets itself)
  cl *= 1.0 - seamK * step(0.001, uLook);
  if (uOvercast > 0.0) {
    // a grey sky (game/weather.js): the clouds close over all of it, lumpy, drifting
    float cv = fbm(vec2(az * 1.3 + uTime * 0.01, el * 4.2) + 11.0) * 0.6 + cn * 0.4;
    cl = max(cl, smoothstep(0.62 - 0.4 * uOvercast, 0.8 - 0.36 * uOvercast, cv) * smoothstep(0.0, 0.05, el) * uOvercast);
  }
  // (ROADMAP 20, the look: heaped clouds up the evening sky - their bellies in the shade's colour, their undersides and the side to the
  // sun in its light, a scribbled dark line where each ends)
  float cl2 = 0.0;
  float clEdge = 0.0;
  float clLit = 0.0;
  if (uLook > 0.0) {
    // (on a flat layer over the city, seen from under it: the same all the way round, no line where the sky's page meets itself)
    vec2 cq = dir.xz / (max(dir.y, 0.0) + 0.3);
    // (on a phone, uLookLow: each from one reading of the noise, not three)
    float n1 = uLookLow > 0.5 ? vnoise(cq * 1.1 + vec2(uTime * 0.003, 21.0)) : fbm(cq * 0.85 + vec2(uTime * 0.003, 21.0));
    float n2 = uLookLow > 0.5 ? vnoise(cq * 3.4 + 7.0) : fbm(cq * 2.9 + 7.0);
    float cm = n1 * 0.72 + n2 * 0.28;
    float band = smoothstep(0.06, 0.16, el) * (1.0 - smoothstep(0.55, 0.95, el));
    cl2 = smoothstep(0.455, 0.52, cm) * band * uLook;
    clEdge = smoothstep(0.425, 0.455, cm) * (1.0 - smoothstep(0.455, 0.5, cm)) * band * uLook;
    // (lit from below and from the sun's side: the lower part of each heap, more toward the sun)
    float under = (uLookLow > 0.5 ? vnoise(cq * 1.07 * 1.1 + vec2(uTime * 0.003, 21.0)) : fbm(cq * 1.07 * 0.85 + vec2(uTime * 0.003, 21.0))) * 0.72 + n2 * 0.28;
    clLit = clamp((cm - under) * 14.0 + 0.3 + 0.45 * toSun, 0.0, 1.0);
  }
  // the page shows between the strokes, tinted by the sky
  // (the pens fewer - uPenDens: the sky itself, laid on, less of the page between)
  vec3 col = mix(uPaper * 0.97, sky, mix(0.97, 0.62, clamp(uPenDens, 0.0, 1.0)));
  vec3 cloudCol = mix(lin(uCloudC[0]), lin(uCloudC[1]) * 1.2, clLit);
  col = mix(col, cloudCol, cl2 * 0.92);
  float boost = 1.0 + 0.5 * exp(-acos(clamp(dot(dir, uSunDisc), -1.0, 1.0)) * 6.0);
  // (the graphics card's own test: the sky's pens left out, game/perf.js)
  if ((int(uProbe + 0.5) & 1) == 0) {
    vec3 base = col;
    col = skyStrokes(base, p, dpx, dpy, el, toSun, cl, cloudCol, cl2, clEdge, boost);
    // (ROADMAP 20, the owner's word: "the sky looks cut, as if two sides of a page were joined") the page the sky is laid out on
    // meets itself due south, and the strokes of its two ends did not: towards that line the strokes of a second page, joined on
    // the other side of the sky, come in over the first's - across the line itself they are all the second's, unbroken
    if (uLook > 0.0 && seamK > 0.0) col = mix(col, skyStrokes(base, p2, dpx2, dpy2, el, toSun, cl, cloudCol, cl2, clEdge, boost), seamK);
  }
  gZig = 0.0;
  if (uStars > 0.01 && el > 0.03) {
    // the stars: little pen crosses scattered over the night, none in the clouds, few low down
    vec2 q = vec2(az, el) * 57.3;
    vec2 cell = floor(q);
    float r = h11(cell.x * 157.31 + cell.y * 113.97);
    if (r > 0.86) {
      vec2 f = fract(q) - 0.5 - (vec2(h11(r * 71.3), h11(r * 33.7)) - 0.5) * 0.5;
      float px = max(length(vec2(dpx.y, dpy.y)) / 220.0 * 57.3, 1e-4);
      float sz = (0.06 + 0.12 * h11(r * 19.1)) * (r > 0.985 ? 1.8 : 1.0);
      float w = px * 0.9;
      float arm = (1.0 - smoothstep(w * 0.5, w * 1.5, abs(f.y))) * (1.0 - smoothstep(sz, sz + w, abs(f.x)));
      arm = max(arm, (1.0 - smoothstep(w * 0.5, w * 1.5, abs(f.x))) * (1.0 - smoothstep(sz, sz + w, abs(f.y))));
      float k = uStars * smoothstep(0.03, 0.2, el) * (1.0 - cl * 0.9) * (0.55 + 0.45 * sin(uTime * (1.0 + 3.0 * h11(r * 5.3)) + r * 40.0));
      vec3 sc = mix(vec3(1.0, 0.95, 0.8), vec3(0.75, 0.85, 1.0), h11(r * 9.9));
      col = mix(col, sc * 1.6, arm * k);
    }
  }
  if (uMoonK > 0.01) {
    // the moon: a pale disc, hatched where its seas are, with a cool halo
    float md = acos(clamp(dot(dir, uMoonDir), -1.0, 1.0));
    float MR = 0.026;
    vec3 mx = normalize(vec3(-uMoonDir.z, 0.0, uMoonDir.x));
    vec3 my = cross(uMoonDir, mx);
    vec2 mv = vec2(dot(dir, mx), dot(dir, my)) / MR;
    float disc = 1.0 - smoothstep(MR, MR + 0.003, md);
    float seas = smoothstep(0.45, 0.6, vnoise(mv * 2.6 + 11.0));
    float hatch = step(0.45, fract((mv.x + mv.y) * 4.5));
    vec3 mc = mix(vec3(1.0, 0.97, 0.88), vec3(0.55, 0.6, 0.74), seas * (0.55 + 0.35 * hatch)) * 1.25;
    col = mix(col, mc, disc * uMoonK);
    col += vec3(0.42, 0.5, 0.75) * exp(-md * 18.0) * 0.35 * uMoonK;
  }
  if (uMist > 0.0) {
    // fog: the page washed over in the colour of the haze, most of all low down (the sun shows
    // through it as a pale disc)
    vec3 fc = mix(skyColor(normalize(vec3(dir.x, max(dir.y, 0.0) * 0.3 + 0.05, dir.z))), uSkyTop, 0.62) * 0.85;
    col = mix(col, fc, uMist * (0.92 - 0.5 * smoothstep(0.05, 0.9, el)));
  }
  // the sun: a white-hot disc, a ring of strokes around it, its glow
  float sd = acos(clamp(dot(dir, uSunDisc), -1.0, 1.0));
  vec2 sv = vec2(dot(dir - uSunDisc, normalize(vec3(-uSunDisc.z, 0.0, uSunDisc.x))), dir.y - uSunDisc.y);
  float ringN = (vnoise(vec2(atan(sv.y, sv.x) * 7.0, 3.0)) - 0.5) * 0.006;
  // (the look: a bigger sun, and its gold wide over the end of the street)
  float R = 0.03 + 0.008 * uLook;
  // (the look: its edge soft, as a sun through warm air)
  float disc = (1.0 - smoothstep(R + ringN * (1.0 - uLook), R + 0.004 + 0.014 * uLook + ringN * (1.0 - uLook), sd)) * uSunDiscK;
  vec3 sunC = mix(lin(uSunRing), lin(uSunCore), 1.0 - smoothstep(R * 0.3, R, sd));
  col = mix(col, sunC * mix(2.6, 2.0, uLook), disc);
  // (a tight glow round the disc, and a wide soft one - warm air round the sun, no hard edge to it)
  col += lin(uSunGlow) * (exp(-sd * 20.0) * 0.45 * (1.0 - 0.6 * uLook) + uLook * (exp(-sd * 5.0) * 0.27 + exp(-sd * 1.7) * 0.1)) * uSunDiscK;
  float glow = (disc * 0.6 + exp(-sd * 40.0) * 0.25 * uSunDiscK) * (1.0 - 0.66 * uLook);
  // a flash of lightning: the clouds light up from inside
  if (uFlash > 0.0) col += vec3(0.62, 0.68, 0.95) * uFlash * (0.25 + 0.5 * cl);
  gColor = vec4(col, clamp(glow, 0.0, 1.0));
  gAux = vec4(0.5, 0.5, 0.0, 0.0);
  gVel = vec4(0.0);
}
`;

// ---------------------------------------------------------------- shadows (depth only)
export const DEPTH_VERT = /* glsl */ `
out vec2 vUv;
#ifdef USE_OBJ
in float aObj;
#endif
#ifdef USE_PULL
uniform highp sampler2D uShapes;
in vec4 iS;
#endif
void main() {
#ifdef USE_PULL
  if (float(gl_VertexID) >= iS.y || mod(floor(iS.w / 2.0), 2.0) > 0.5) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  int sw = textureSize(uShapes, 0).x;
  int st = int(iS.x) + gl_VertexID * 2;
  vec3 sPos = texelFetch(uShapes, ivec2(st % sw, st / sw), 0).xyz;
  vUv = vec2(0.0);
#else
  vec3 sPos = position;
  vUv = uv;
#endif
  mat4 M = modelMatrix;
#ifdef USE_INSTANCING
  M = modelMatrix * instanceMatrix;
#endif
  gl_Position = projectionMatrix * viewMatrix * M * vec4(sPos, 1.0);
#ifdef USE_OBJ
  if (objGone(aObj) > 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
#endif
}
`;

export const DEPTH_FRAG = /* glsl */ `
in vec2 vUv;
layout(location = 0) out vec4 gColor;
uniform sampler2D uMap;
uniform float uAlphaTest;
void main() {
  if (uAlphaTest > 0.0 && texture(uMap, vUv).a < uAlphaTest) discard;
  gColor = vec4(1.0);
}
`;

// ---------------------------------------------------------------- pen lines in the world
// Strokes drawn in the air (the hero's drawings, what people draw for each other), the details
// of held things, sparks: a quad per segment, its width in pixels, bowing a little like a hand.
export const LINE_VERT = /* glsl */ `
in vec3 iA;
in vec3 iB;
in vec4 iCol;
in vec4 iPar; // x: width px, y: seed, z: overshoot (m), w: wobble (relative)
in float iObj; // -1 not part of the city, 0 permanent, > 0 removable prop id

uniform float uWidthScale;
uniform float uNudge;
uniform float uMinWidth;

flat out vec4 vCol;
out float vSidePx;
flat out float vHalfW;
out float vT;
out float vDist;
flat out float vSeed;
flat out float vObj;
flat out float vGone;
out vec3 vWP;

void main() {
  vObj = iObj;
  vGone = objGone(iObj);
  if (vGone > 0.996) {
    gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
    return;
  }
  float t = position.x;
  float side = position.y;
  float seed = iPar.y;
  vec3 A = iA;
  vec3 B = iB;
  vec3 D = B - A;
  float L = length(D);
  vec3 dir = L > 1e-5 ? D / L : vec3(1.0, 0.0, 0.0);
  float os = iPar.z;
  float e0 = os * (hash11(seed * 1.17 + 0.31) * 1.25 - 0.2);
  float e1 = os * (hash11(seed * 2.31 + 0.77) * 1.25 - 0.2);
  A -= dir * e0;
  B += dir * e1;
  vec3 up = abs(dir.y) < 0.95 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
  vec3 n1 = normalize(cross(dir, up));
  vec3 n2v = cross(dir, n1);
  float amp = iPar.w * min(L + e0 + e1, 30.0);
  vec3 vA = (modelViewMatrix * vec4(A, 1.0)).xyz;
  vec3 vB = (modelViewMatrix * vec4(B, 1.0)).xyz;
  vec3 vN1 = (modelViewMatrix * vec4(n1, 0.0)).xyz;
  vec3 vN2 = (modelViewMatrix * vec4(n2v, 0.0)).xyz;
  float nearZ = -0.11;
  if (vA.z > nearZ && vB.z > nearZ) {
    gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
    return;
  }
  float t0 = 0.0;
  float t1 = 1.0;
  if (vA.z > nearZ) t0 = (nearZ - vA.z) / (vB.z - vA.z);
  if (vB.z > nearZ) t1 = (nearZ - vA.z) / (vB.z - vA.z);
  float tc = mix(t0, t1, t);
  vWP = (modelMatrix * vec4(mix(A, B, tc), 1.0)).xyz;
  // a hand-drawn line bows a little (always the same way: it is drawn once)
  float s = sin(tc * 3.14159265);
  float bow = (hash11(seed * 3.7 + 0.1) - 0.5) * 2.0;
  float wig = sin(tc * (6.0 + 7.0 * hash11(seed * 9.1)) + hash11(seed * 5.1) * 6.2832) * 0.25;
  float bow2 = hash11(seed * 6.3) - 0.5;
  vec3 vP = mix(vA, vB, tc) + (vN1 * (bow + wig) + vN2 * bow2) * s * amp;
  float dist = length(vP);
  vP *= (1.0 - uNudge);
  vP.z = min(vP.z + 0.015, nearZ);
  vec4 cP = projectionMatrix * vec4(vP, 1.0);
  vec4 cA = projectionMatrix * vec4(mix(vA, vB, t0), 1.0);
  vec4 cB = projectionMatrix * vec4(mix(vA, vB, t1), 1.0);
  vec2 sA = cA.xy / cA.w * uResolution * 0.5;
  vec2 sB = cB.xy / cB.w * uResolution * 0.5;
  vec2 sd = sB - sA;
  float sl = length(sd);
  vec2 sdir = sl > 1e-4 ? sd / sl : vec2(1.0, 0.0);
  vec2 snrm = vec2(-sdir.y, sdir.x);
  float w = iPar.x * uWidthScale * uPR * 0.8;
  float pressure = (0.8 + 0.4 * hash11(seed * 11.3)) * (0.88 + 0.24 * sin(t * 4.0 + seed * 3.0));
  float taper = mix(0.45, 1.0, smoothstep(0.0, 0.16, t) * smoothstep(1.0, 0.84, t));
  w *= pressure * taper;
  w *= mix(1.0, 0.65, smoothstep(35.0, 260.0, dist));
  w = max(w, uMinWidth * uPR);
  float hw = w * 0.5 + 0.9;
  cP.xy += snrm * side * hw / (uResolution * 0.5) * cP.w;
  gl_Position = cP;
  vSidePx = side * hw;
  vHalfW = w * 0.5;
  vT = t;
  vCol = iCol;
  vDist = dist;
  vSeed = seed;
}
`;

export const LINE_FRAG = /* glsl */ `
flat in vec4 vCol;
in float vSidePx;
flat in float vHalfW;
in float vT;
in float vDist;
flat in float vSeed;
flat in float vObj;
flat in float vGone;
in vec3 vWP;
layout(location = 0) out vec4 gColor;
layout(location = 1) out vec4 gAux;
layout(location = 2) out vec4 gVel;
uniform float uGlow;
void main() {
  if (uDepthOnly > 0.5) discard;
  if (vGone > 0.0 && n2(gl_FragCoord.xy / uPR * 0.45 + vSeed) < vGone * 1.1) discard;
  if (vObj > -0.5 && uWEraseN > 0.5 && erasedAt(vWP) > 0.5) discard;
  float d = abs(vSidePx);
  float a = clamp(vHalfW + 0.5 - d, 0.0, 1.0);
  // ink flows unevenly along the stroke, the odd skip
  float flow = 0.8 + 0.2 * n2(vec2(vT * 5.0 + vSeed * 13.0, vSeed * 3.0));
  a *= flow;
  float k = floor(vT * 11.0);
  a *= 1.0 - 0.45 * step(0.96, hash11(k + vSeed * 19.3));
  a *= vCol.a;
  vec3 c = vCol.rgb;
  // the dark pen is the ink of the outlines; coloured pens keep their colour, a little brighter
  float inkish = 1.0 - smoothstep(0.24, 0.42, lum(c));
  vec3 lc = mix(toLin(saturateC(min(c, vec3(1.0)), 1.25)) * 1.15, vec3(0.03, 0.022, 0.06), inkish);
  // pens brighter than white glow (the highlighter's beam, magic pencils)
  lc += max(c - vec3(1.0), vec3(0.0)) * 0.8;
  lc *= 1.0 + uGlow * (1.0 - inkish);
  lc = applyFog(lc, vWP);
  if (a < 0.015) discard;
  gColor = vec4(lc, a);
  gAux = vec4(0.0);
  // (the smart drawing: a line in the world is here this frame, nothing gathered before is kept
  // under it; blended in by its own cover)
  gVel = vec4(0.0, 0.0, 1.0, a);
}
`;

// ---------------------------------------------------------------- pictures in the world
// Effects (crumbs, splats, smoke, sparks), marks over hiding spots: many quads from the atlas in
// one draw, lit by the same evening.
export const SPRITE_BATCH_VERT = /* glsl */ `
in vec3 iPos;
in vec2 iSize;
in vec4 iRect;
in vec4 iTint;
in vec3 iAxis;
in vec3 iUp;
in vec2 iPivot;
out vec2 vUv;
out vec4 vTint;
out float vDist;
out vec3 vWP;
out vec2 vLoc;

void main() {
  vec2 off = (position.xy - iPivot) * iSize;
  vec3 right;
  vec3 up;
  if (dot(iAxis, iAxis) < 0.01) {
    vec3 toCam = cameraPosition - iPos;
    toCam.y = 0.0;
    float l = length(toCam);
    toCam = l > 1e-4 ? toCam / l : vec3(0.0, 0.0, 1.0);
    right = vec3(toCam.z, 0.0, -toCam.x);
    up = vec3(0.0, 1.0, 0.0);
  } else if (iAxis.x > 1.5) {
    // facing the camera fully (sparks, smoke)
    right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  } else {
    right = iAxis;
    up = dot(iUp, iUp) < 0.01 ? vec3(0.0, 1.0, 0.0) : iUp;
  }
  vec3 wp = iPos + right * off.x + up * off.y;
  vWP = wp;
  vec4 mv = viewMatrix * vec4(wp, 1.0);
  vDist = length(mv.xyz);
  gl_Position = projectionMatrix * mv;
  vUv = iRect.xy + position.xy * iRect.zw;
  vLoc = position.xy;
  vTint = iTint;
}
`;

export const SPRITE_BATCH_FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform float uNoFog;
uniform float uNearFade;
uniform float uLitByEvening;
uniform float uOpaque;
in vec2 vUv;
in vec4 vTint;
in float vDist;
in vec3 vWP;
in vec2 vLoc;
layout(location = 0) out vec4 gColor;
layout(location = 1) out vec4 gAux;
layout(location = 2) out vec4 gVel;
${DEFER_OUT}
void main() {
#ifdef DEFERRED
  // (a picture has no pens: its colour is done)
  NO_PENS();
#endif
  vec4 tex = texture(uMap, vUv, uMipBias);
  float a = tex.a * vTint.a;
  if (uNearFade > 0.0) a *= smoothstep(uNearFade * 0.4, uNearFade, vDist);
  if (uDepthOnly > 0.5) {
    if (uOpaque < 0.5 || a < 0.5) discard;
    gColor = vec4(0.0);
    gAux = vec4(0.0);
    gVel = vec4(0.0);
    return;
  }
  vec3 col = toLin(tex.rgb) * vTint.rgb;
  if (uLitByEvening > 0.5) col *= mix(vec3(1.0), (uSkyHorizon * 0.5 + uSunCol * 0.35 + uSkyTop * 0.3), 0.55);
  if (uNoFog < 0.5) col = applyFog(col, vWP);
  if (uOpaque > 0.5) {
    if (a < 0.5) discard;
    a = 1.0;
  } else if (a < 0.02) discard;
  gColor = vec4(col, a);
  gAux = vec4(0.0);
  // (the smart drawing: smoke and sparks are here this frame, nothing gathered before is kept
  // under them; the opaque pictures stay with the camera's move, as the walls do)
  gVel = uOpaque > 0.5 ? vec4(0.0) : vec4(0.0, 0.0, 1.0, a);
}
`;

// ---------------------------------------------------------------- the pens, once a pixel
// (ROADMAP 11.4, render/pipeline.js drawPens) What each surface wrote for its pens (SURF_FRAG with
// DEFERRED, see DEFER_OUT), drawn over the whole picture in one go: the same pens, the rain's rings,
// the surface's own light and the haze, as the surface draws them itself in one pass. No pixel of
// a surface that another hides, nor of the edge of a small triangle (the graphics card works in
// squares of 2x2 pixels, and a triangle's pixels in the square's other corners are worked out too,
// to be thrown away), is drawn with the pens. The picture's pixels are read one by one at the
// same place (render/pipeline.js: the same size, the same corner).
// (cameraPosition, uCamPos: the camera that drew the picture - the pass's own is not it)
export const PENS_FRAG = /* glsl */ `
layout(location = 0) out vec4 oColor;
uniform highp sampler2D tLit;
uniform highp usampler2D tWhere;
uniform highp usampler2D tShade;
uniform highp sampler2D tOwn;
uniform highp sampler2D tDepth;
uniform mat4 uInvProj;
uniform mat4 uCamWorld;
void main() {
  ivec2 ip = ivec2(gl_FragCoord.xy);
  vec4 g = texelFetch(tLit, ip, 0);
  uvec4 wh = texelFetch(tWhere, ip, 0);
  vec2 dw = unpackHalf2x16(wh.w);
  // (the sky, a picture, the paper: the colour is done)
  if (dw.y == 0.0) {
    oColor = g;
    return;
  }
  uvec4 sh = texelFetch(tShade, ip, 0);
  vec2 s0 = unpackHalf2x16(sh.x);
  vec2 s1 = unpackHalf2x16(sh.y);
  vec4 own = texelFetch(tOwn, ip, 0);
  // where it is in the world: its depth, back through the camera that drew it
  float d = texelFetch(tDepth, ip, 0).r;
  vec4 v = uInvProj * vec4(gl_FragCoord.xy / uResolution * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  v.xyz /= v.w;
  vec3 wp = (uCamWorld * vec4(v.xyz, 1.0)).xyz;
  gFar = smoothstep(32.0, 190.0, length(v.xyz));
  vec3 lit = g.rgb;
  float light = g.a;
  vec3 shade = vec3(s0, s1.x);
  int probe = int(uProbe + 0.5);
  vec2 p = vec2(uintBitsToFloat(wh.x), uintBitsToFloat(wh.y));
  vec3 col = (probe & 1) != 0 ? mix(shade, lit, light) : drawPens(p, unpackHalf2x16(sh.z), unpackHalf2x16(sh.w), lit, shade, light, s1.y, dw.x, uintBitsToFloat(wh.z), abs(dw.y) - 1.0, dw.y < 0.0 ? 1.0 : 0.0);
  // the rings on the puddles, the surface's own light, the haze (as SURF_FRAG)
  if (own.a > 0.0) col = mix(col, mix(uPaper, skyColor(vec3(0.0, 1.0, 0.0)), 0.5) * 0.9, own.a * 0.42);
  col += own.rgb;
  if ((probe & 8) == 0) col = applyFog(col, wp);
  oColor = vec4(col, clamp(lum(own.rgb) * 0.3 - 0.15, 0.0, 1.0));
}
`;
