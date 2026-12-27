// After the scene: the light that spills round everything bright (bloom: a chain of smaller and smaller pictures, then back up),
// then one last pass that paints it - the strokes of a brush (a Kuwahara filter: each pixel takes the calmest of the four
// patches round it, which is what turns a render into something painted), a thin coloured ink where one thing stands before
// another (the game's drawn world), the film's curve, the colour grade, the corners, the canvas.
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

  // ---- ink, where one thing stands before another
  float zr = linZ(texture2D(tDepth, uv + vec2(texel.x, 0.0)).r);
  float zl = linZ(texture2D(tDepth, uv - vec2(texel.x, 0.0)).r);
  float zu = linZ(texture2D(tDepth, uv + vec2(0.0, texel.y)).r);
  float zd = linZ(texture2D(tDepth, uv - vec2(0.0, texel.y)).r);
  // (a gap against the depth around, not across a slope: the second difference)
  float ex = abs(zr + zl - 2.0 * z0), ey = abs(zu + zd - 2.0 * z0);
  float e = max(ex, ey) / max(z0, 0.5);
  float ink = smoothstep(0.035, 0.12, e) * (1.0 - smoothstep(25.0, 140.0, z0)) * step(d0, 0.99999);
  vec3 inkCol = vec3(0.2, 0.09, 0.24) * (0.45 + 0.55 * comp(col));
  col = mix(col, inkCol, ink * uInkK);

  // ---- the light that spills
  col += texture2D(tBloom, uv).rgb * uBloomK;
  vec3 raw = col;

  // ---- the film, the grade
  col *= uExposure;
  col = aces(col * 0.62);
  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(luma), col, uSat);
  col = (col - 0.5) * uContrast + 0.5;
  col *= mix(uShadowT, uLightT, smoothstep(0.08, 0.75, luma));
  // (the sky, and what stands far off in its haze: as the painter laid it, not through the film - the film would turn its blues
  // violet and flatten its strokes)
  float farK = smoothstep(220.0, 1400.0, z0);
  vec3 lite = raw * uExposure;
  lite = lite / (1.0 + max(lite - vec3(0.75), vec3(0.0)) * 0.8);
  float lla = dot(lite, vec3(0.2126, 0.7152, 0.0722));
  lite = mix(vec3(lla), lite, 1.06);
  col = mix(col, clamp(lite, 0.0, 1.0), farK);
  // the corners: a violet dusk round the edge of the picture
  vec2 q = uv - 0.5;
  float vig = smoothstep(0.85, 0.25, length(q * vec2(1.0, 0.85)));
  col *= mix(vec3(0.8, 0.74, 0.88), vec3(1.0), vig);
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
      uInkK: { value: 0.6 },
      uNear: { value: 0.1 },
      uFar: { value: 5000 },
      uTime: { value: 0 },
      uShadowT: { value: LOOK.shadowT },
      uLightT: { value: LOOK.lightT },
    });
    this.w = 2;
    this.h = 2;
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
    u.uTime.value = time;
    this.blit(this.final, null);
  }
}
