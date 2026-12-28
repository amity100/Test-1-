// The painted sky (tools/street/paint_sky.py), round the whole world at its far end, with the sun's disc and glow over it; and
// the same picture as the light that comes from every side (three.js's PMREM: what makes every shadow violet and every wall
// facing the sunset warm).
import * as THREE from 'three';
import { U } from './mats.js';
import { LOOK } from './look.js';

const VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;
}`;

const FRAG = /* glsl */ `
uniform sampler2D uSky;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform float uSkyK;
uniform float uSunK;
uniform float uTime;
varying vec3 vDir;
vec2 eq(vec3 d) { return vec2(atan(d.z, d.x) * 0.15915494 + 0.5, max(asin(clamp(d.y, -1.0, 1.0)) * 0.63661977, 0.0005)); }
void main() {
  vec3 d = normalize(vDir);
  vec3 c = textureLod(uSky, eq(d), 0.0).rgb * uSkyK;
  float cs = dot(d, uSunDir);
  // the disc, soft at its edge, sitting in its own haze; and the glow round it, wide and warm
  float disc = smoothstep(0.99945, 0.99972, cs);
  float glow = pow(max(cs, 0.0), 420.0) * 1.4 + pow(max(cs, 0.0), 80.0) * 0.3 + pow(max(cs, 0.0), 12.0) * 0.08;
  // (the horizon's haze cuts the bottom of the disc)
  float hz = smoothstep(-0.004, 0.02, d.y);
  c += uSunCol * (disc * uSunK * hz + glow);
  gl_FragColor = vec4(c, 1.0);
}`;

export function makeSky(tex) {
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: { uSky: { value: tex }, uSunDir: U.uSunDir, uSunCol: U.uSunCol, uSkyK: { value: LOOK.skyK }, uSunK: { value: 4.2 }, uTime: U.uTime },
    side: THREE.BackSide,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(4000, 64, 32), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  mesh.name = 'sky';
  return mesh;
}

// the light from every side: the sky's picture, calmer (less of its violet, a little warmer): the shadows keep a colour
// of the evening without everything turning purple
export function makeEnv(renderer, tex, desat = 0.45, warm = [0.92, 0.72, 1.0]) {
  const pm = new THREE.PMREMGenerator(renderer);
  // (tex: the whole sphere, small - tex/sky_env.webp)
  const img = tex.image;
  const cv = document.createElement('canvas');
  cv.width = 1024;
  cv.height = 512;
  const cx = cv.getContext('2d');
  cx.drawImage(img, 0, 0, cv.width, cv.height);
  const id = cx.getImageData(0, 0, cv.width, cv.height);
  const d = id.data;
  for (let i = 0; i < d.length; i += 4) {
    const l = 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2];
    d[i] = Math.min(255, (d[i] + (l - d[i]) * desat) * warm[0]);
    d[i + 1] = Math.min(255, (d[i + 1] + (l - d[i + 1]) * desat) * warm[1]);
    d[i + 2] = Math.min(255, (d[i + 2] + (l - d[i + 2]) * desat) * warm[2]);
  }
  cx.putImageData(id, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  const env = pm.fromEquirectangular(t).texture;
  pm.dispose();
  return env;
}
