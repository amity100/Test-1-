// What a drawn change leaves in the air: dust rolling out when a thing lands or rises, pieces of stone and plaster bouncing on the
// street and lying there a while, sparks of ink where a line is cut or a drawing comes alive, the ring of dust a landing pushes
// out along the ground, and the camera's shake. Pools, drawn in one call each.
import * as THREE from 'three';
import { U, paint } from '../render/mats.js';
import { groundHeight } from './layout.js';

const BILL_VERT = /* glsl */ `
attribute vec3 iPos;
attribute vec4 iData;   // size, alpha, rotation, seed
attribute vec3 iCol;
varying vec2 vUv;
varying vec4 vData;
varying vec3 vCol;
varying vec3 vW;
void main() {
  vUv = position.xy;
  vData = iData;
  vCol = iCol;
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  float c = cos(iData.z), s = sin(iData.z);
  vec2 p = vec2(c * position.x - s * position.y, s * position.x + c * position.y) * iData.x;
  vec3 w = iPos + right * p.x + up * p.y;
  vW = w;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`;

const DUST_FRAG = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uFogCool;
uniform vec3 uFogWarm;
uniform float uFogK;
varying vec2 vUv;
varying vec4 vData;
varying vec3 vCol;
varying vec3 vW;
float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  float r = length(vUv);
  if (r > 1.0) discard;
  vec2 q = vUv * 2.2 + vData.w * 17.0;
  float n = vn(q) * 0.6 + vn(q * 2.3) * 0.3 + vn(q * 5.1) * 0.1;
  float a = smoothstep(1.0, 0.15, r + (n - 0.5) * 0.55) * vData.y;
  if (a < 0.01) discard;
  // lit by the dusk: the sun's side warm, the rest the evening's violet
  vec3 dv = vW - cameraPosition;
  float dist = length(dv);
  float sunAmt = pow(clamp(dot(dv / dist, uSunDir), 0.0, 1.0), 6.0);
  vec3 c = vCol * (0.55 + 0.25 * vUv.y + n * 0.3) + uSunCol * vCol * sunAmt * 0.6;
  float f = 1.0 - exp(-dist * uFogK * 0.8);
  c = mix(c, mix(uFogCool, uFogWarm, sunAmt), clamp(f, 0.0, 1.0));
  gl_FragColor = vec4(c, a);
}`;

const SPARK_FRAG = /* glsl */ `
varying vec2 vUv;
varying vec4 vData;
varying vec3 vCol;
void main() {
  float r = length(vUv);
  float a = exp(-r * r * 5.0) * vData.y;
  if (a < 0.01) discard;
  gl_FragColor = vec4(vCol * a * 3.0, a);
}`;

// a pool of camera-facing puffs: dust (soft, alpha) or sparks (light, added)
function billboards(n, frag, additive) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const pos = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
  const data = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
  const col = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
  pos.setUsage(THREE.DynamicDrawUsage);
  data.setUsage(THREE.DynamicDrawUsage);
  col.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('iPos', pos);
  g.setAttribute('iData', data);
  g.setAttribute('iCol', col);
  g.instanceCount = 0;
  const m = new THREE.ShaderMaterial({
    vertexShader: BILL_VERT,
    fragmentShader: frag,
    uniforms: { uSunDir: U.uSunDir, uSunCol: U.uSunCol, uFogCool: U.uFogCool, uFogWarm: U.uFogWarm, uFogK: U.uFogK },
    transparent: true,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.renderOrder = additive ? 12 : 10;
  return { mesh, pos, data, col, n, live: [] };
}

export function buildFx(scene) {
  const dust = billboards(700, DUST_FRAG, false);
  const sparks = billboards(500, SPARK_FRAG, true);
  scene.add(dust.mesh, sparks.mesh);

  // the pieces: rough lumps of the building's own colour, lit like it
  const NDEB = 420;
  const lump = new THREE.DodecahedronGeometry(0.5, 0);
  lump.scale(1, 0.7, 0.85);
  const debMat = paint({ rough: 0.9, key: 'fx-debris' });
  const deb = new THREE.InstancedMesh(lump, debMat, NDEB);
  deb.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  deb.setColorAt(0, new THREE.Color(1, 1, 1));
  deb.count = 0;
  deb.frustumCulled = false;
  deb.castShadow = false;
  deb.receiveShadow = true;
  scene.add(deb);
  const pieces = [];
  let warming = false;

  // the ring of dust a landing pushes along the ground
  const ringMat = new THREE.ShaderMaterial({
    uniforms: { uK: { value: 0 }, uCol: { value: new THREE.Color(0.62, 0.52, 0.55) } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uK; uniform vec3 uCol; varying vec2 vUv;
      void main(){
        float r = length(vUv);
        float band = smoothstep(0.55, 0.92, r) * (1.0 - smoothstep(0.92, 1.0, r));
        float a = band * (1.0 - uK) * 0.55;
        if (a < 0.01) discard;
        gl_FragColor = vec4(uCol, a);
      }`,
    transparent: true,
    depthWrite: false,
  });
  const rings = [];
  for (let i = 0; i < 4; i++) {
    const g = new THREE.CircleGeometry(1, 48);
    g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, ringMat.clone());
    m.visible = false;
    m.renderOrder = 9;
    scene.add(m);
    rings.push({ m, t: 1, life: 1, R: 1 });
  }

  const shake = { amp: 0, t: 0 };
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), p3 = new THREE.Vector3();
  const tmpC = new THREE.Color();

  function puff(pool, x, y, z, o) {
    if (pool.live.length >= pool.n) pool.live.shift();
    pool.live.push({
      x, y, z,
      vx: o.vx || 0, vy: o.vy || 0, vz: o.vz || 0,
      s: o.size || 1, grow: o.grow || 0.6, a: o.alpha ?? 0.8, t: 0, life: o.life || 2,
      rot: Math.random() * 6.28, spin: (Math.random() - 0.5) * 0.6, seed: Math.random(),
      r: o.color ? o.color[0] : 0.6, g: o.color ? o.color[1] : 0.5, b: o.color ? o.color[2] : 0.52,
      drag: o.drag ?? 1.2, rise: o.rise ?? 0.4, gravity: o.gravity || 0,
    });
  }

  function stepPool(pool, dt) {
    let n = 0;
    const P = pool.pos.array, D = pool.data.array, C = pool.col.array;
    const keep = [];
    for (const p of pool.live) {
      p.t += dt;
      if (p.t >= p.life) continue;
      keep.push(p);
      const k = Math.exp(-p.drag * dt);
      p.vx *= k; p.vz *= k; p.vy = p.vy * k + (p.rise - p.gravity) * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.rot += p.spin * dt;
      const u = p.t / p.life;
      P[n * 3] = p.x; P[n * 3 + 1] = p.y; P[n * 3 + 2] = p.z;
      D[n * 4] = p.s * (1 + p.grow * Math.sqrt(p.t));
      D[n * 4 + 1] = p.a * Math.min(1, p.t * 8) * (1 - u) * (1 - u * 0.4);
      D[n * 4 + 2] = p.rot;
      D[n * 4 + 3] = p.seed;
      C[n * 3] = p.r; C[n * 3 + 1] = p.g; C[n * 3 + 2] = p.b;
      n++;
    }
    pool.live = keep;
    pool.mesh.geometry.instanceCount = n;
    pool.mesh.visible = n > 0;
    if (n) {
      pool.pos.needsUpdate = pool.data.needsUpdate = pool.col.needsUpdate = true;
      pool.pos.clearUpdateRanges(); pool.pos.addUpdateRange(0, n * 3);
      pool.data.clearUpdateRanges(); pool.data.addUpdateRange(0, n * 4);
      pool.col.clearUpdateRanges(); pool.col.addUpdateRange(0, n * 3);
    }
  }

  const api = {
    shake,
    // a cloud of dust at a point, rolling out over r metres
    dust(x, y, z, r = 3, n = 20, color = [0.62, 0.52, 0.55], life = 3) {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, d = Math.random() * r * 0.4;
        const sp = (0.6 + Math.random()) * r * 0.55;
        puff(dust, x + Math.cos(a) * d, y + Math.random() * r * 0.25, z + Math.sin(a) * d, {
          vx: Math.cos(a) * sp, vz: Math.sin(a) * sp, vy: Math.random() * r * 0.25,
          size: r * (0.18 + Math.random() * 0.22), grow: 0.9, alpha: 0.55 + Math.random() * 0.3, life: life * (0.6 + Math.random() * 0.6),
          color, drag: 1.4, rise: 0.25,
        });
      }
    },
    // a line of dust along the ground, from a to b (a long thing landing)
    dustLine(ax, az, bx, bz, y = 0.3, n = 40, r = 3, color) {
      for (let i = 0; i < n; i++) {
        const t = Math.random();
        api.dust(ax + (bx - ax) * t, y, az + (bz - az) * t, r, 1, color, 3.5);
      }
    },
    // sparks of ink: a drawn line's light, or a cut
    sparks(x, y, z, n = 12, color = [1.0, 0.78, 0.42], speed = 3, life = 0.9, size = 0.12) {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, b = Math.random() * Math.PI - Math.PI / 2;
        const sp = speed * (0.3 + Math.random());
        puff(sparks, x, y, z, {
          vx: Math.cos(a) * Math.cos(b) * sp, vy: Math.sin(b) * sp + speed * 0.3, vz: Math.sin(a) * Math.cos(b) * sp,
          size: size * (0.6 + Math.random()), grow: -0.2, alpha: 1, life: life * (0.5 + Math.random()), color, drag: 1.8, rise: 0, gravity: 4,
        });
      }
    },
    // the lumps of a broken thing: they fly, bounce and lie on the street a while
    debris(x, y, z, n = 12, color = [0.7, 0.6, 0.55], size = 0.5, speed = 4, life = 18) {
      for (let i = 0; i < n; i++) {
        if (pieces.length >= NDEB) pieces.shift();
        const a = Math.random() * Math.PI * 2;
        const sp = speed * (0.3 + Math.random());
        const s = size * (0.35 + Math.random() * 0.9);
        const c = 0.8 + Math.random() * 0.35;
        pieces.push({
          x: x + (Math.random() - 0.5) * size * 2, y: y + Math.random() * size, z: z + (Math.random() - 0.5) * size * 2,
          vx: Math.cos(a) * sp, vy: 2 + Math.random() * speed, vz: Math.sin(a) * sp,
          rx: Math.random() * 6, ry: Math.random() * 6, rz: Math.random() * 6,
          wx: (Math.random() - 0.5) * 8, wy: (Math.random() - 0.5) * 8, wz: (Math.random() - 0.5) * 8,
          s, t: 0, life: life * (0.6 + Math.random() * 0.6), rest: false,
          c: [color[0] * c, color[1] * c, color[2] * c],
        });
      }
    },
    // the ring of dust out along the ground
    ring(x, z, R = 12, life = 1.4) {
      const r = rings.find((o) => o.t >= o.life) || rings[0];
      r.m.position.set(x, groundHeight(x, z) + 0.12, z);
      r.t = 0;
      r.life = life;
      r.R = R;
      r.m.visible = true;
    },
    addShake(a) {
      shake.amp = Math.min(1.6, shake.amp + a);
    },
    // the camera's offset this frame
    shakeOffset(out, dt) {
      shake.t += dt;
      shake.amp *= Math.exp(-dt * 3.2);
      const a = shake.amp * shake.amp * 0.35;
      out.set(Math.sin(shake.t * 37.1) * a, Math.sin(shake.t * 43.7 + 1.3) * a * 0.8, Math.sin(shake.t * 29.3 + 2.1) * a);
      return out;
    },
    update(dt) {
      // (while the warm-up's are drawn, left as they are: the first update would hide them before they are)
      if (warming) return;
      stepPool(dust, dt);
      stepPool(sparks, dt);
      // the lumps
      let n = 0;
      const keep = [];
      for (const p of pieces) {
        p.t += dt;
        if (p.t >= p.life) continue;
        keep.push(p);
        if (!p.rest) {
          p.vy -= 9.8 * dt;
          p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
          p.rx += p.wx * dt; p.ry += p.wy * dt; p.rz += p.wz * dt;
          const gy = groundHeight(p.x, p.z) + p.s * 0.3;
          if (p.y < gy) {
            p.y = gy;
            if (Math.abs(p.vy) < 1.2) {
              p.rest = true;
            } else {
              p.vy = -p.vy * 0.32;
              p.vx *= 0.55; p.vz *= 0.55;
              p.wx *= 0.5; p.wy *= 0.5; p.wz *= 0.5;
            }
          }
        }
        const fade = Math.min(1, (p.life - p.t) / 1.5);
        e.set(p.rx, p.ry, p.rz);
        q.setFromEuler(e);
        sc.setScalar(p.s * fade);
        m4.compose(p3.set(p.x, p.y, p.z), q, sc);
        deb.setMatrixAt(n, m4);
        deb.setColorAt(n, tmpC.setRGB(p.c[0], p.c[1], p.c[2]));
        n++;
      }
      pieces.length = 0;
      pieces.push(...keep);
      deb.count = n;
      deb.visible = n > 0;
      if (n) {
        deb.instanceMatrix.needsUpdate = true;
        deb.instanceColor.needsUpdate = true;
      }
      for (const r of rings) {
        if (r.t >= r.life) continue;
        r.t += dt;
        const u = Math.min(1, r.t / r.life);
        const s = r.R * (0.15 + 0.85 * (1 - Math.pow(1 - u, 3)));
        r.m.scale.set(s, 1, s);
        r.m.material.uniforms.uK.value = u;
        if (u >= 1) r.m.visible = false;
      }
    },
    // (for building every program before the first frame)
    warm() {
      warming = true;
      deb.count = 1;
      deb.setMatrixAt(0, m4.makeTranslation(0, -50, 0));
      deb.visible = true;
      dust.mesh.visible = sparks.mesh.visible = true;
      dust.mesh.geometry.instanceCount = sparks.mesh.geometry.instanceCount = 1;
      for (const r of rings) r.m.visible = true;
    },
    unwarm() {
      warming = false;
      deb.count = 0;
      deb.visible = false;
      dust.mesh.visible = sparks.mesh.visible = false;
      for (const r of rings) r.m.visible = r.t < r.life;
    },
  };
  return api;
}
