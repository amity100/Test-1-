// After the scene: the light that spills round everything bright (bloom: a chain of smaller and smaller pictures, then back up),
// then one last pass that paints it and draws it - the strokes of a brush (a Kuwahara filter: each pixel takes the calmest of the
// four patches round it, which is what turns a render into something painted), then the pencil over everything (the owner, 27.12:
// the whole city as if someone drew it, wonderfully, in pencil - and as real as a new AAA game): strokes laid on each surface in
// its own plane, found again from the depth (so they stay on the wall as the camera moves), closer and crossed the darker it is;
// lines where one thing stands before another and where a surface turns, gone over twice as a hand does; then the film's curve,
// the colour grade, the corners, the canvas.
import * as THREE from 'three';
import { LOOK } from './look.js';

const VS = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const PREFILTER = /* glsl */ `
uniform sampler2D src;
uniform vec2 texel;
uniform float thr;
varying vec2 vUv;
vec3 tap(vec2 o) { return texture2D(src, vUv + o * texel).rgb; }
void main() {
  // (13 taps, weighted so that one bright pixel cannot flicker: Jimenez's karis average on the first step)
  vec3 a = tap(vec2(-1.0, -1.0)), b = tap(vec2(1.0, -1.0)), c = tap(vec2(-1.0, 1.0)), d = tap(vec2(1.0, 1.0));
  vec3 e = tap(vec2(0.0));
  float wa = 1.0 / (1.0 + dot(a, vec3(0.2126, 0.7152, 0.0722)));
  float wb = 1.0 / (1.0 + dot(b, vec3(0.2126, 0.7152, 0.0722)));
  float wc = 1.0 / (1.0 + dot(c, vec3(0.2126, 0.7152, 0.0722)));
  float wd = 1.0 / (1.0 + dot(d, vec3(0.2126, 0.7152, 0.0722)));
  float we = 1.0 / (1.0 + dot(e, vec3(0.2126, 0.7152, 0.0722)));
  vec3 col = (a * wa + b * wb + c * wc + d * wd + e * we * 2.0) / (wa + wb + wc + wd + we * 2.0);
  // a soft knee: everything gives a little, only the bright gives much
  float l = max(col.r, max(col.g, col.b));
  float k = thr * 0.6;
  float soft = clamp(l - thr + k, 0.0, 2.0 * k);
  soft = soft * soft / (4.0 * k + 1e-4);
  float w = max(soft, l - thr) / max(l, 1e-4);
  gl_FragColor = vec4(col * max(w, 0.0) + col * 0.02, 1.0);
}`;

const DOWN = /* glsl */ `
uniform sampler2D src;
uniform vec2 texel;
varying vec2 vUv;
void main() {
  vec3 s = texture2D(src, vUv).rgb * 4.0;
  s += texture2D(src, vUv + vec2(-1.0, -1.0) * texel).rgb;
  s += texture2D(src, vUv + vec2(1.0, -1.0) * texel).rgb;
  s += texture2D(src, vUv + vec2(-1.0, 1.0) * texel).rgb;
  s += texture2D(src, vUv + vec2(1.0, 1.0) * texel).rgb;
  gl_FragColor = vec4(s / 8.0, 1.0);
}`;

const UP = /* glsl */ `
uniform sampler2D src;
uniform vec2 texel;
uniform float k;
varying vec2 vUv;
void main() {
  vec3 s = texture2D(src, vUv + vec2(-2.0, 0.0) * texel).rgb;
  s += texture2D(src, vUv + vec2(-1.0, 1.0) * texel).rgb * 2.0;
  s += texture2D(src, vUv + vec2(0.0, 2.0) * texel).rgb;
  s += texture2D(src, vUv + vec2(1.0, 1.0) * texel).rgb * 2.0;
  s += texture2D(src, vUv + vec2(2.0, 0.0) * texel).rgb;
  s += texture2D(src, vUv + vec2(1.0, -1.0) * texel).rgb * 2.0;
  s += texture2D(src, vUv + vec2(0.0, -2.0) * texel).rgb;
  s += texture2D(src, vUv + vec2(-1.0, -1.0) * texel).rgb * 2.0;
  gl_FragColor = vec4(s / 12.0 * k, 1.0);
}`;

const FINAL = /* glsl */ `
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform sampler2D tBloom;
uniform sampler2D tCanvas;
uniform vec2 texel;
uniform vec2 res;
uniform float uBloomK;
uniform float uExposure;
uniform float uSat;
uniform float uContrast;
uniform float uPaintK;
uniform float uInkK;
uniform float uNear;
uniform float uFar;
uniform float uTime;
uniform vec3 uShadowT;
uniform vec3 uLightT;
uniform vec3 uLift;
uniform float uSkySat;
uniform vec3 uSkyT;
uniform mat4 uProjInv;
uniform mat4 uCamWorld;
uniform float uPencilK;
uniform float uPencilPx;
varying vec2 vUv;

float linZ(float d) { return uNear * uFar / (uFar - d * (uFar - uNear)); }
vec3 comp(vec3 c) { return c / (1.0 + c); }
vec3 aces(vec3 x) {
  const float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}
vec3 toSRGB(vec3 c) {
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float hash11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
vec3 worldAt(vec2 uv, float d) {
  vec4 p = uProjInv * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  return (uCamWorld * vec4(p.xyz / p.w, 1.0)).xyz;
}

// how strongly a line is drawn at uv: where one thing stands before another (a gap in the depth, against the depth round it), and
// where a surface turns (the depth buffer is flat across any plane, so its second difference against its first finds the corners)
float edgeAt(vec2 uv) {
  float d0 = texture2D(tDepth, uv).r;
  float dr = texture2D(tDepth, uv + vec2(texel.x, 0.0)).r;
  float dl = texture2D(tDepth, uv - vec2(texel.x, 0.0)).r;
  float du = texture2D(tDepth, uv + vec2(0.0, texel.y)).r;
  float dd = texture2D(tDepth, uv - vec2(0.0, texel.y)).r;
  float z0 = linZ(d0);
  float ex = abs(linZ(dr) + linZ(dl) - 2.0 * z0), ey = abs(linZ(du) + linZ(dd) - 2.0 * z0);
  float gap = smoothstep(0.03, 0.1, max(ex, ey) / max(z0, 0.5)) * (1.0 - smoothstep(500.0, 2600.0, z0));
  float sx = abs(dr + dl - 2.0 * d0), sy = abs(du + dd - 2.0 * d0);
  float c = max(sx / (abs(dr - dl) + 1e-9), sy / (abs(du - dd) + 1e-9));
  // (only where the turn is well above the depth buffer's own steps, and not far off, where those steps are all there is)
  float crease = smoothstep(0.22, 0.6, c) * smoothstep(3e-7, 1.5e-6, max(sx, sy)) * (1.0 - smoothstep(60.0, 260.0, z0));
  return max(gap, crease * 0.85) * step(d0, 0.99999);
}

// one set of a pencil's strokes over a surface: parallel lines at angle ang in the surface's own plane (p, in metres; axp and ayp
// what one pixel across and one up cover of it), as far apart on the screen as uPencilPx however far off the wall is - the set
// doubles its spacing as it recedes, every other line fading out on the way (so nothing crawls); each line wavering a little as
// a hand does, broken into strokes a metre or so long that taper at both ends, pressed harder in places
float strokes(vec2 p, vec2 axp, vec2 ayp, float ang, float seed, float off, float lenK) {
  vec2 dir = vec2(cos(ang), sin(ang)), nr = vec2(-dir.y, dir.x);
  float fpn = max(length(vec2(dot(nr, axp), dot(nr, ayp))), 1e-6);
  float lv = log2(fpn * uPencilPx / 0.02);
  float L = floor(lv), fL = lv - L;
  float s = 0.02 * exp2(L);
  float v = dot(p, dir);
  float u = dot(p, nr) / s + off;
  // (each line wavers its own way)
  float h0 = hash11(floor(u + 0.5) * s * 7.31 + seed * 17.0);
  u += sin(v * 1.3 + h0 * 6.28) * 0.14 + sin(v * 3.9 + h0 * 19.0) * 0.05;
  float k = floor(u + 0.5);
  float dpx = abs(u - k) * s / fpn;
  float h = hash11(k * s * 7.31 + seed * 17.0);
  float w = mod(k, 2.0) > 0.5 ? 1.0 - fL : 1.0;
  // the strokes along it: 35 to 90 cm, a gap between, staggered from the next line's, each pressed its own way
  float sv = v / ((0.35 + 0.55 * h) * lenK) + h * 5.3;
  float g = fract(sv);
  float taper = smoothstep(0.0, 0.12, g) * smoothstep(0.8, 0.6, g);
  float press = 0.45 + 0.55 * hash11(floor(sv) * 3.17 + h * 41.0);
  float width = 0.4 + 0.7 * press;
  return (1.0 - smoothstep(width - 0.5, width + 0.5, dpx)) * w * taper * press;
}

void main() {
  vec2 uv = vUv;
  float d0 = texture2D(tDepth, uv).r;
  float z0 = linZ(d0);
  // ---- the brush: four overlapping patches round the pixel, the calmest wins (blended, so its edges do not crawl)
  vec3 sharp = comp(texture2D(tColor, uv).rgb);
  vec3 cc = sharp;
  if (uPaintK > 0.001) {
  vec3 m[4]; vec3 s2[4];
  for (int k = 0; k < 4; k++) { m[k] = vec3(0.0); s2[k] = vec3(0.0); }
  // (the stroke is wider near, finer far: a distant facade keeps its windows)
  float rad = mix(1.0, 1.6, clamp(1.0 - z0 / 60.0, 0.0, 1.0)) * uPaintK;
  for (int j = -2; j <= 2; j++) {
    for (int i = -2; i <= 2; i++) {
      vec3 c = comp(texture2D(tColor, uv + vec2(float(i), float(j)) * texel * rad).rgb);
      vec3 c2 = c * c;
      if (i <= 0 && j <= 0) { m[0] += c; s2[0] += c2; }
      if (i >= 0 && j <= 0) { m[1] += c; s2[1] += c2; }
      if (i <= 0 && j >= 0) { m[2] += c; s2[2] += c2; }
      if (i >= 0 && j >= 0) { m[3] += c; s2[3] += c2; }
    }
  }
  vec3 acc = vec3(0.0); float wsum = 0.0;
  for (int k = 0; k < 4; k++) {
    vec3 mu = m[k] / 9.0;
    vec3 v = abs(s2[k] / 9.0 - mu * mu);
    float var = v.r + v.g + v.b;
    float w = 1.0 / (1e-6 + pow(var * 40.0, 3.0));
    acc += mu * w; wsum += w;
  }
  vec3 painted = acc / wsum;
  cc = mix(sharp, painted, clamp(uPaintK, 0.0, 1.0));
  }
  vec3 col = cc / max(1.0 - cc, vec3(1e-3));

  // ---- the pencil's shading: the surface found again from the depth (its place in the world, and which way it faces, from the
  // pixel and its nearer neighbours), the strokes laid in its plane - one set where it is in half shade, crossed where darker,
  // crossed again in the deepest shade; a warm pencil between them in the light
  if (uPencilK > 0.001 && d0 < 0.99999) {
    vec2 tx = vec2(texel.x, 0.0), ty = vec2(0.0, texel.y);
    vec3 P = worldAt(uv, d0);
    vec3 Pr = worldAt(uv + tx, texture2D(tDepth, uv + tx).r), Pl = worldAt(uv - tx, texture2D(tDepth, uv - tx).r);
    vec3 Pu = worldAt(uv + ty, texture2D(tDepth, uv + ty).r), Pd = worldAt(uv - ty, texture2D(tDepth, uv - ty).r);
    vec3 ax = length(Pr - P) < length(P - Pl) ? Pr - P : P - Pl;
    vec3 ay = length(Pu - P) < length(P - Pd) ? Pu - P : P - Pd;
    vec3 an = abs(normalize(cross(ax, ay)));
    vec2 pp, axp, ayp;
    bool floorP = an.y > max(an.x, an.z);
    // (on the ground the strokes are long: short ones, foreshortened, read as paving)
    float lenK = floorP ? 3.2 : 1.0;
    if (floorP) { pp = P.xz; axp = ax.xz; ayp = ay.xz; }
    else if (an.x > an.z) { pp = P.zy; axp = ax.zy; ayp = ay.zy; }
    else { pp = P.xy; axp = ax.xy; ayp = ay.xy; }
    float lum = dot(col, vec3(0.2126, 0.7152, 0.0722)) * uExposure;
    float tone = 1.0 - exp(-lum * 2.0);
    float fade = (1.0 - smoothstep(260.0, 900.0, z0)) * uPencilK * clamp(texture2D(tColor, uv).a, 0.0, 1.0);
    // (the first set over everything but the brightest light - the pencil's grain in the colour, as in the owner's picture -
    // pressed harder as it darkens; crossed in the shade, crossed again in the deepest)
    float c1 = strokes(pp, axp, ayp, 0.95, 1.0, 0.0, lenK) * mix(0.3, 1.0, smoothstep(0.7, 0.28, tone));
    float c2 = strokes(pp, axp, ayp, -0.62, 7.3, 0.0, lenK) * smoothstep(0.38, 0.14, tone);
    float c3 = strokes(pp, axp, ayp, 0.2, 3.7, 0.0, lenK) * smoothstep(0.15, 0.04, tone);
    // (the ground drawn lighter: the wet street is its reflections more than its stone)
    float dark = (1.0 - (1.0 - c1) * (1.0 - c2) * (1.0 - c3)) * (floorP ? 0.6 : 1.0);
    col = mix(col, col * vec3(0.52, 0.47, 0.72), clamp(dark * fade, 0.0, 1.0));
    float lt = strokes(pp, axp, ayp, 0.95, 1.0, 0.5, lenK) * smoothstep(0.35, 0.8, tone);
    col += col * vec3(0.5, 0.3, 0.08) * lt * fade * 0.8;
  }

  // ---- the pencil's lines: where one thing stands before another, and where a surface turns - gone over twice, the second time
  // a little off the first, pressed harder in places
  float e1 = edgeAt(uv);
  vec2 jit = (vec2(vnoise(uv * res / 31.0), vnoise(uv * res / 31.0 + 7.7)) - 0.5) * 2.4 * texel;
  float e2 = edgeAt(uv + jit);
  float press = 0.55 + 0.45 * vnoise(uv * res / 7.0 + 3.1);
  float ink = max(e1, e2 * 0.7) * press;
  vec3 inkCol = vec3(0.13, 0.08, 0.15) * (0.4 + 0.6 * comp(col));
  col = mix(col, inkCol, ink * uInkK);

  // ---- the light that spills
  col += texture2D(tBloom, uv).rgb * uBloomK;
  vec3 raw = col;

  // ---- the film, the grade
  col *= uExposure;
  col = aces(col * 0.62);
  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(luma), col, uSat);
  // (round the film's middle grey, as a power: a contrast round 0.5 of linear light pushed every dark below black)
  col = 0.18 * pow(max(col, vec3(0.0)) / 0.18, vec3(uContrast));
  col *= mix(uShadowT, uLightT, smoothstep(0.08, 0.75, luma));
  // (the reference's darkest is a deep violet, never black: the paint's own darks, lifted)
  col = col * (1.0 - uLift * 4.0) + uLift;
  // (the sky, and what stands far off in its haze: as the painter laid it, not through the film - the film would turn its blues
  // violet and flatten its strokes)
  float farK = smoothstep(220.0, 1400.0, z0);
  vec3 lite = raw * uExposure;
  lite = lite / (1.0 + max(lite - vec3(0.75), vec3(0.0)) * 0.8);
  float lla = dot(lite, vec3(0.2126, 0.7152, 0.0722));
  lite = mix(vec3(lla), lite, uSkySat) * uSkyT;
  // (the reference's sky is laid in strong contrasts: its deep violets deeper, its lights as they are)
  lite = pow(max(lite, vec3(0.0)), vec3(1.14)) * 1.07;
  col = mix(col, clamp(lite, 0.0, 1.0), farK);
  // the corners: a violet dusk round the edge of the picture
  vec2 q = uv - 0.5;
  float vig = smoothstep(0.85, 0.25, length(q * vec2(1.0, 0.85)));
  col *= mix(vec3(0.8, 0.77, 0.86), vec3(1.0), vig);
  col = clamp(col, 0.0, 1.0);
  // the canvas under the paint, and a little grain against banding
  float cv = texture2D(tCanvas, uv * res / 512.0).r - 0.5;
  col *= 1.0 + cv * 0.07;
  col = toSRGB(clamp(col, 0.0, 1.0));
  col += (hash(uv * res + fract(uTime) * 61.0) - 0.5) / 255.0;
  gl_FragColor = vec4(col, 1.0);
}`;

function shader(frag, uniforms) {
  return new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false });
}

export class Post {
  constructor(renderer, opts = {}) {
    this.r = renderer;
    this.samples = opts.samples || 0;
    this.levels = opts.levels || 6;
    const rtOpts = { type: THREE.HalfFloatType, depthBuffer: true, samples: this.samples };
    this.main = new THREE.WebGLRenderTarget(2, 2, rtOpts);
    this.main.depthTexture = new THREE.DepthTexture(2, 2);
    this.main.depthTexture.type = THREE.UnsignedIntType;
    this.main.texture.name = 'main';
    this.mips = [];
    for (let i = 0; i < this.levels; i++) {
      const t = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: false });
      t.texture.minFilter = THREE.LinearFilter;
      this.mips.push(t);
    }
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    this.quad = new THREE.Mesh(g, null);
    this.quad.frustumCulled = false;
    this.scene = new THREE.Scene();
    this.scene.add(this.quad);
    this.pre = shader(PREFILTER, { src: { value: null }, texel: { value: new THREE.Vector2() }, thr: { value: LOOK.bloomThr } });
    this.down = shader(DOWN, { src: { value: null }, texel: { value: new THREE.Vector2() } });
    this.up = shader(UP, { src: { value: null }, texel: { value: new THREE.Vector2() }, k: { value: 1 } });
    this.up.blending = THREE.AdditiveBlending;
    this.up.transparent = true;
    this.final = shader(FINAL, {
      tColor: { value: this.main.texture },
      tDepth: { value: this.main.depthTexture },
      tBloom: { value: this.mips[0].texture },
      tCanvas: { value: opts.canvas || null },
      texel: { value: new THREE.Vector2() },
      res: { value: new THREE.Vector2() },
      uBloomK: { value: LOOK.bloomK },
      uExposure: { value: LOOK.exposure },
      uSat: { value: LOOK.sat },
      uContrast: { value: LOOK.contrast },
      uPaintK: { value: LOOK.paintK },
      uInkK: { value: LOOK.inkK },
      uProjInv: { value: new THREE.Matrix4() },
      uCamWorld: { value: new THREE.Matrix4() },
      uPencilK: { value: LOOK.pencilK },
      uPencilPx: { value: 4.6 },
      uNear: { value: 0.1 },
      uFar: { value: 5000 },
      uTime: { value: 0 },
      uShadowT: { value: LOOK.shadowT },
      uLightT: { value: LOOK.lightT },
      uLift: { value: LOOK.lift },
      uSkySat: { value: LOOK.skySat },
      uSkyT: { value: LOOK.skyT || new THREE.Vector3(1, 1, 1) },
    });
    this.w = 2;
    this.h = 2;
    // (the pencil's strokes as far apart as this much of the picture's height: wider on a phone's small screen)
    this.pencilFrac = opts.pencilFrac || 0.0064;
  }

  setSize(w, h) {
    this.w = w;
    this.h = h;
    this.main.setSize(w, h);
    let mw = w, mh = h;
    for (let i = 0; i < this.levels; i++) {
      mw = Math.max(1, mw >> 1);
      mh = Math.max(1, mh >> 1);
      this.mips[i].setSize(mw, mh);
    }
    this.final.uniforms.texel.value.set(1 / w, 1 / h);
    this.final.uniforms.res.value.set(w, h);
    this.final.uniforms.uPencilPx.value = Math.max(2.6, h * this.pencilFrac);
  }

  blit(mat, target) {
    this.quad.material = mat;
    this.r.setRenderTarget(target);
    this.r.render(this.scene, this.cam);
  }

  // the scene is drawn into this.main by the caller; then:
  finish(camera, time) {
    const r = this.r;
    const prevAuto = r.autoClear;
    // bloom: down
    this.pre.uniforms.src.value = this.main.texture;
    this.pre.uniforms.texel.value.set(1 / this.w, 1 / this.h);
    this.blit(this.pre, this.mips[0]);
    for (let i = 1; i < this.levels; i++) {
      const s = this.mips[i - 1];
      this.down.uniforms.src.value = s.texture;
      this.down.uniforms.texel.value.set(1 / s.width, 1 / s.height);
      this.blit(this.down, this.mips[i]);
    }
    // and back up, each level added into the one above it
    r.autoClear = false;
    for (let i = this.levels - 1; i > 0; i--) {
      const s = this.mips[i];
      this.up.uniforms.src.value = s.texture;
      this.up.uniforms.texel.value.set(1 / s.width, 1 / s.height);
      this.up.uniforms.k.value = 1.0;
      this.blit(this.up, this.mips[i - 1]);
    }
    r.autoClear = prevAuto;
    const u = this.final.uniforms;
    u.uNear.value = camera.near;
    u.uFar.value = camera.far;
    u.uProjInv.value.copy(camera.projectionMatrixInverse);
    u.uCamWorld.value.copy(camera.matrixWorld);
    u.uTime.value = time;
    this.blit(this.final, null);
  }
}
