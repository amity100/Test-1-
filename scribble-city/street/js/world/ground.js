// The ground of the street: the road with its lines worn into it and the water lying on it, the curbs, the terraces' stone
// tiles before the cafes, the promenade's pale pavers under the palms, its wall over the beach, the sand, the pier's planks, and
// the sea out to the horizon with the sunset's road of gold on it.
import * as THREE from 'three';
import { paint, tiled, U } from '../render/mats.js';
import { SUN_DIR } from '../render/look.js';
import {
  CURB, STREET_X0, STREET_X1, WALK_X0, PROM_X1, SAND_X0, SAND_TOP, WATER_X, CROSS, Z0, Z1, beachHeight, CENTER_X, PARK_LINE_X, PIER,
} from './layout.js';

const FAR = -2600;

// a flat strip of ground, its uv the world's own metres over `tile`
function strip(x0, x1, z0, z1, y, tile, segZ = 1) {
  const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0, 1, segZ);
  g.rotateX(-Math.PI / 2);
  g.translate((x0 + x1) / 2, y, (z0 + z1) / 2);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / tile, -p.getZ(i) / tile);
  return g;
}

// the curb's edge: a face 15 cm high with a rounded lip, along z at x, facing +x (dir 1) or -x (dir -1)
function curbZ(x, z0, z1, dir) {
  const prof = [[0, 0], [0, CURB - 0.035], [0.012, CURB - 0.012], [0.035, CURB]];
  const pos = [], nrm = [], uv = [], idx = [];
  for (let i = 0; i < prof.length; i++) {
    const [ox, oy] = prof[i];
    const nx = i === 0 ? 1 : i === prof.length - 1 ? 0.2 : 0.7;
    const ny = i === 0 ? 0 : i === prof.length - 1 ? 1 : 0.7;
    for (const z of [z0, z1]) {
      pos.push(x - dir * ox, oy, z);
      nrm.push(nx * dir, ny, 0);
      uv.push(z / 2, oy * 4);
    }
  }
  for (let i = 0; i < prof.length - 1; i++) {
    const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
    if (dir > 0) idx.push(a, c, b, b, c, d);
    else idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

// the same along x at z, facing +z (dir 1) or -z (dir -1)
function curbX(z, x0, x1, dir) {
  const g = curbZ(0, x0, x1, -dir);
  // (built along z at x = 0, turned a quarter round: z -> x, x -> -z)
  g.rotateY(Math.PI / 2);
  g.translate(0, 0, z);
  return g;
}

// the road's lines, worn: a broken white line down the middle, the white of the parking lane and its stalls, the zebra crossings
// at each cross street (a mask worked out from the world position, sharp at any distance)
const ROAD_LINES = /* glsl */ `
#ifdef ROAD_LINES
{
  float x = vWPos.x, z = vWPos.z;
  float fx = max(fwidth(x), 1e-4), fz = max(fwidth(z), 1e-4);
  float yel = 0.0, wht = 0.0;
  if (x > ${STREET_X0.toFixed(2)} && x < ${STREET_X1.toFixed(2)}) {
    // (the owner's picture: a white line down the middle, broken - 3.6 m of paint, 5.4 m of road)
    float ph = fract(z / 9.0);
    float fp = fz / 9.0;
    float dash = smoothstep(0.0, fp * 1.5, ph) * (1.0 - smoothstep(0.4 - fp * 1.5, 0.4, ph));
    float ctr = (1.0 - smoothstep(0.07 - fx, 0.07 + fx, abs(x - ${CENTER_X.toFixed(2)}))) * dash;
    float edge = 1.0 - smoothstep(0.065 - fx, 0.065 + fx, abs(x - ${PARK_LINE_X.toFixed(2)}));
    // the parking stalls, a tick every 6.5 m
    float tick = (1.0 - smoothstep(0.05 - fz, 0.05 + fz, abs(fract(z / 6.5 + 0.5) - 0.5) * 6.5));
    float inPark = step(${PARK_LINE_X.toFixed(2)}, x) * step(x, ${(STREET_X1 - 0.35).toFixed(2)});
    wht = max(max(edge, tick * inPark), ctr);
  }
  // the crossings: bars along the road, 0.5 m wide, 0.5 m apart, 3 m long, at both sides of each cross street
  ${CROSS.map((c) => `{
    float dz = abs(abs(z - (${c.z.toFixed(1)})) - ${(c.half + 1.9).toFixed(1)});
    float bar = 1.0 - smoothstep(0.25 - fx, 0.25 + fx, abs(fract(x / 1.0) - 0.5));
    float inZ = 1.0 - smoothstep(1.5 - fz, 1.5 + fz, dz);
    wht = max(wht, bar * inZ * step(${STREET_X0.toFixed(1)}, x) * step(x, ${STREET_X1.toFixed(1)}));
    // and across the cross street's mouth, along the boulevard's sidewalk
    float dx = abs(x - (${((WALK_X0 + STREET_X0) / 2).toFixed(1)}));
    float bar2 = 1.0 - smoothstep(0.25 - fz, 0.25 + fz, abs(fract(z / 1.0) - 0.5));
    float inX = (1.0 - smoothstep(1.5 - fx, 1.5 + fx, dx)) * step(abs(z - (${c.z.toFixed(1)})), ${c.half.toFixed(1)});
    wht = max(wht, bar2 * inX);
  }`).join('\n')}
  float wr = texture2D(uBrush, vWPos.xz * 0.31).r + texture2D(uBrush, vWPos.xz * 0.043 + 0.37).r * 0.6;
  float wear = 0.35 + 0.65 * smoothstep(0.3, 0.62, wr);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.98, 0.66, 0.12), yel * wear);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 0.93, 0.92), wht * wear);
  // (paint is smoother than the stone)
  lineK = max(yel, wht) * wear;
}
#endif
`;

// the stones close by: the fine picture (1.2 m) over the road's own (8 m), fading out with distance, where the coarse one holds
const ROAD_DETAIL = /* glsl */ `
#ifdef ROAD_DETAIL
{
  float rdD = length(vWPos - cameraPosition);
  float rdK = 1.0 - smoothstep(7.0, 26.0, rdD);
  vec3 rdC = texture2D(uAsphD, vWPos.xz / 1.2).rgb;
  diffuseColor.rgb *= mix(vec3(1.0), rdC * 2.0, rdK * 0.8);
}
#endif
`;
// the cracks in the asphalt, as the reference's street has them drawn: long wandering grooves, branching, in patches where the
// road is older; through the paint of the lines too, and dark in what the wet road reflects (FRAG_FINAL reads the diffuse)
const ROAD_CRACK_HEAD = /* glsl */ `
vec2 crackH2(vec2 p) { p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p) * 43758.5453); }
// (the distance to the nearest edge of a cell pattern: its edges are the cracks)
float crackEdge(vec2 x) {
  vec2 n = floor(x), f = fract(x);
  vec2 mg = vec2(0.0), mr = vec2(0.0);
  float md = 8.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j));
    vec2 r = g + crackH2(n + g) * 0.85 - f;
    float d = dot(r, r);
    if (d < md) { md = d; mr = r; mg = g; }
  }
  md = 8.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = mg + vec2(float(i), float(j));
    vec2 r = g + crackH2(n + g) * 0.85 - f;
    vec2 dr = r - mr;
    if (dot(dr, dr) > 1e-5) md = min(md, dot(0.5 * (mr + r), normalize(dr)));
  }
  return md;
}
`;
const ROAD_CRACKS = /* glsl */ `
#ifdef ROAD_DETAIL
{
  vec2 cq = vWPos.xz;
  // (what the branch needs, read before it: the footprint of a pixel, and the brush picture that wanders the cracks and lays
  // them in patches)
  vec2 cfq = fwidth(cq);
  vec2 cw = vec2(texture2D(uBrush, cq * 0.07).r, texture2D(uBrush, cq * 0.07 + 0.5).r) - 0.5;
  float cpa = texture2D(uBrush, cq * 0.021 + 0.13).r;
  float cpb = texture2D(uBrush, cq * 0.05 + 0.71).r;
  float cwv = texture2D(uBrush, cq * 0.3).r;
  float ckD = length(vWPos - cameraPosition);
  if (ckD < 60.0) {
    vec2 wq = cq + cw * 1.7;
    float e1 = crackEdge(wq / 2.3) * 2.3;
    float e2 = crackEdge(wq / 0.75 + 7.3) * 0.75;
    float patchA = smoothstep(0.4, 0.6, cpa);
    float patchB = smoothstep(0.48, 0.66, cpb) * patchA;
    float fw = max(length(cfq) * 0.6, 1e-4);
    float w1 = 0.03 * (0.5 + 1.0 * cwv);
    float w2 = 0.011;
    float c1 = (1.0 - smoothstep(w1 - fw, w1 + fw, e1)) * min(1.0, w1 * 2.5 / fw) * patchA;
    float c2 = (1.0 - smoothstep(w2 - fw, w2 + fw, e2)) * min(1.0, w2 * 2.5 / fw) * patchB;
    float ck = max(c1, c2 * 0.75) * (1.0 - smoothstep(28.0, 60.0, ckD));
    diffuseColor.rgb *= 1.0 - ck * 0.88;
  }
}
#endif
`;
// and their relief: the fine picture's height (its alpha) turned into a tilt of the normal, near only; drowned where water lies
const ROAD_BUMP = /* glsl */ `
#ifdef ROAD_DETAIL
{
  float rbD = length(vWPos - cameraPosition);
  float rbK = (1.0 - smoothstep(4.0, 16.0, rbD)) * (1.0 - wWater * 0.85);
  if (rbK > 0.001) {
    vec2 rq = vWPos.xz / 1.2;
    float e = 1.0 / 1024.0;
    float h0 = texture2D(uAsphD, rq).a;
    float hx = texture2D(uAsphD, rq + vec2(e, 0.0)).a;
    float hz = texture2D(uAsphD, rq + vec2(0.0, e)).a;
    vec3 tilt = vec3(-(hx - h0), 0.0, -(hz - h0)) * 1.4 * rbK;
    normal = normalize(normal + (viewMatrix * vec4(tilt, 0.0)).xyz);
  }
}
#endif
`;

const SEA_HEAD = /* glsl */ `
uniform vec3 uSunDisc;
`;

export function buildGround(tex) {
  const group = new THREE.Group();
  group.name = 'ground';
  const asph = tiled(tex.asphalt), asphN = tiled(tex.asphaltN, false);
  // (a factor round mid grey, not a colour: read as it was written)
  const asphD = tex.asphaltD ? tiled(tex.asphaltD, false) : null;
  const walk = tiled(tex.walk), walkN = tiled(tex.walkN, false);
  const prom = tiled(tex.prom), promN = tiled(tex.promN, false);
  const sand = tiled(tex.sand), sandN = tiled(tex.sandN, false);
  tiled(tex.puddles, false);
  U.uPuddles.value = tex.puddles;

  const road = paint({
    map: asph, normalMap: asphN, normalScale: 0.7, rough: 0.82, wet: 1.0, defines: asphD ? ['ROAD_LINES', 'ROAD_DETAIL'] : ['ROAD_LINES'],
    // (the stones and cracks of tools/street/paint_asphalt.py, and the stones again ten times finer near the eye; a violet grey
    // as the reference's street is, its grain and cracks seen even in the wet)
    fragHead: '#define STREAK_N 5\nfloat lineK = 0.0;\nuniform sampler2D uAsphD;\n' + ROAD_CRACK_HEAD, colorCode: ROAD_DETAIL + ROAD_LINES + ROAD_CRACKS, normalCode: ROAD_BUMP,
    uniforms: { uAsphD: { value: asphD } }, key: 'road', color: new THREE.Color(1.3, 1.2, 1.52),
  });
  const walkM = paint({ map: walk, normalMap: walkN, normalScale: 0.7, rough: 0.7, wet: 0.55, key: 'walk', color: new THREE.Color().setRGB(0.84, 0.82, 0.86, THREE.SRGBColorSpace) });
  const promM = paint({ map: prom, normalMap: promN, normalScale: 0.6, rough: 0.66, wet: 0.45, key: 'prom' });
  const curbM = paint({ color: new THREE.Color().setRGB(0.78, 0.72, 0.74, THREE.SRGBColorSpace), rough: 0.75, wet: 0.5, key: 'curb' });
  const sandM = paint({ map: sand, normalMap: sandN, normalScale: 0.28, rough: 0.92, key: 'sand' });

  const add = (geo, mat, name, shadow = true) => {
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    m.receiveShadow = shadow;
    m.matrixAutoUpdate = false;
    m.updateMatrix();
    group.add(m);
    return m;
  };

  // ---- the road, out to the horizon (the far part plain: the haze has it)
  add(strip(STREET_X0, STREET_X1, FAR, Z1, 0, 8, 8), road, 'road');
  for (const c of CROSS) add(strip(-120, STREET_X0, c.z - c.half, c.z + c.half, 0, 8), road, 'cross-road');
  // ---- the terraces and sidewalk on the hotels' side, cut by the cross streets
  const cuts = [...CROSS].sort((a, b) => a.z - b.z);
  let zPrev = FAR;
  const walkGeos = [], curbGeos = [];
  for (const c of cuts.concat([{ z: Z1 + 1e6, half: 0 }])) {
    const za = zPrev, zb = Math.min(c.z - c.half, Z1);
    if (zb > za) {
      walkGeos.push(strip(WALK_X0 - 0.5, STREET_X0, za, zb, CURB, 4));
      curbGeos.push(curbZ(STREET_X0, za, zb, 1));
    }
    if (c.half) {
      // the sidewalks along the cross street, both sides, out west past the hotels
      walkGeos.push(strip(-120, STREET_X0, c.z - c.half - c.walk, c.z - c.half, CURB, 4));
      walkGeos.push(strip(-120, STREET_X0, c.z + c.half, c.z + c.half + c.walk, CURB, 4));
      curbGeos.push(curbX(c.z - c.half, -120, STREET_X0, 1));
      curbGeos.push(curbX(c.z + c.half, -120, STREET_X0, -1));
    }
    zPrev = c.z + c.half;
  }
  for (const g of walkGeos) add(g, walkM, 'walk');
  // ---- the promenade, its curb, its wall over the beach (the coping the railing stands on, the wall's face down to the sand)
  add(strip(STREET_X1, PROM_X1, FAR, Z1, CURB, 6, 4), promM, 'promenade');
  curbGeos.push(curbZ(STREET_X1, FAR, Z1, -1));
  for (const g of curbGeos) add(g, curbM, 'curb');
  {
    const wallM = paint({ color: new THREE.Color().setRGB(0.74, 0.68, 0.66, THREE.SRGBColorSpace), rough: 0.85, key: 'seawall' });
    add(strip(PROM_X1, SAND_X0, FAR, Z1, CURB + 0.08, 2, 4), wallM, 'coping');
    const face = new THREE.PlaneGeometry(Z1 - FAR, CURB + 0.08 - (SAND_TOP - 0.25), 1, 1);
    face.rotateY(Math.PI / 2);
    face.translate(SAND_X0, (CURB + 0.08 + SAND_TOP - 0.25) / 2, (FAR + Z1) / 2);
    add(face, wallM, 'seawall');
    const lip = new THREE.PlaneGeometry(Z1 - FAR, 0.08, 1, 1);
    lip.rotateY(-Math.PI / 2);
    lip.translate(PROM_X1, CURB + 0.04, (FAR + Z1) / 2);
    add(lip, wallM, 'coping-lip');
  }
  // ---- the pier's planks, out over the sand and the water
  {
    const pierM = paint({ map: walk, normalMap: walkN, normalScale: 0.5, color: new THREE.Color().setRGB(0.62, 0.46, 0.36, THREE.SRGBColorSpace), rough: 0.8, wet: 0.35, key: 'pier' });
    add(strip(SAND_X0, PIER.x1, PIER.z - PIER.half, PIER.z + PIER.half, CURB + 0.08, 3, 1), pierM, 'pier');
  }

  // ---- the sand, from the wall down to the water
  {
    const nx = 40, nz = 220;
    const x0 = SAND_X0, x1 = WATER_X + 6, z0 = -900, z1 = Z1;
    const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0, nx, nz);
    g.rotateX(-Math.PI / 2);
    g.translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
    const p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      p.setY(i, beachHeight(Math.max(x, SAND_X0 + 0.01), z));
      uv.setXY(i, x / 4, -z / 4);
    }
    g.computeVertexNormals();
    add(g, sandM, 'sand');
    // the far beach: flat, under the haze
    add(strip(x0, x1, FAR, z0, SAND_TOP - 0.2, 4), sandM, 'sand-far', false);
  }

  // ---- the sea: the sky in it (the scene's environment, smooth), its waves in a normal map, and the sun's road of gold
  const waterN = tiled(tex.waterN, false, 4);
  waterN.repeat.set(1, 1);
  const sea = new THREE.MeshStandardMaterial({
    color: new THREE.Color().setRGB(0.1, 0.16, 0.3, THREE.SRGBColorSpace),
    roughness: 0.1,
    metalness: 0.0,
    normalMap: waterN,
    normalScale: new THREE.Vector2(0.35, 0.35),
    envMapIntensity: 1.2,
  });
  sea.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.uTime;
    sh.uniforms.uSunDisc = { value: SUN_DIR };
    sh.uniforms.uSunCol = U.uSunCol;
    sh.uniforms.uFogCool = U.uFogCool;
    sh.uniforms.uFogWarm = U.uFogWarm;
    sh.uniforms.uFogK = U.uFogK;
    sh.vertexShader = 'varying vec3 vSeaW;\n' + sh.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvSeaW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    // (the sand's height under the water, as world/layout.js beachHeight has it: how deep the sea is over it)
    const BEACH_H = `
      float beachH(vec2 p) {
        float t = clamp((p.x - ${SAND_X0.toFixed(2)}) / ${(WATER_X - SAND_X0).toFixed(2)}, 0.0, 1.0);
        float dune = sin(t * 3.14159) * (0.18 + 0.1 * sin(p.y * 0.07) + 0.06 * sin(p.y * 0.23 + 1.3));
        return ${SAND_TOP.toFixed(2)} - 0.35 * t + dune - max(p.x - ${WATER_X.toFixed(1)}, 0.0) * 0.04;
      }
    `;
    sh.fragmentShader = 'varying vec3 vSeaW;\nuniform float uTime;\nuniform vec3 uSunDisc;\nuniform vec3 uSunCol;\nuniform vec3 uFogCool;\nuniform vec3 uFogWarm;\nuniform float uFogK;\n' + BEACH_H + sh.fragmentShader
      .replace('#include <normal_fragment_maps>', `
        vec2 suv1 = vSeaW.xz / 37.0 + vec2(uTime * 0.011, uTime * 0.004);
        vec2 suv2 = vSeaW.xz / 13.0 + vec2(-uTime * 0.017, uTime * 0.013);
        vec3 sn1 = texture2D(normalMap, suv1).xyz * 2.0 - 1.0;
        vec3 sn2 = texture2D(normalMap, suv2).xyz * 2.0 - 1.0;
        vec3 sn = normalize(vec3((sn1.xy + sn2.xy) * normalScale, 1.0));
        vec3 wN = normalize(vec3(sn.x, sn.z, -sn.y));
        normal = normalize((viewMatrix * vec4(wN, 0.0)).xyz);`)
      .replace('#include <opaque_fragment>', `
        {
          // the shallows: the sand showing warm through them; the waves coming in, lines of foam that break as they near the
          // shore, the wash at its very edge
          float depth = -0.8 - beachH(vSeaW.xz);
          float shw = 1.0 - smoothstep(0.0, 0.22, depth);
          outgoingLight = mix(outgoingLight, vec3(0.42, 0.3, 0.3), shw * 0.5);
          float ph = depth * 42.0 + uTime * 0.9 + sin(vSeaW.z * 0.045) * 1.6 + sin(vSeaW.z * 0.13 + 2.0) * 0.6;
          float wline = smoothstep(0.84, 0.98, sin(ph));
          float zone = smoothstep(0.0, 0.03, depth) * (1.0 - smoothstep(0.12, 0.35, depth));
          float edge = 1.0 - smoothstep(0.0, 0.025, depth);
          float brk = 0.55 + 0.45 * sin(vSeaW.z * 0.9 + vSeaW.x * 0.3 + uTime * 0.6) * sin(vSeaW.z * 2.3 - uTime * 0.4);
          float foam = clamp((wline * zone + edge * (0.65 + 0.35 * sin(uTime * 0.8 + vSeaW.z * 0.07))) * brk, 0.0, 1.0);
          outgoingLight = mix(outgoingLight, vec3(0.95, 0.8, 0.8), foam * 0.8);
        }
        {
          vec3 Vw = normalize(cameraPosition - vSeaW);
          vec3 Rw = reflect(-Vw, wN);
          float g = pow(max(dot(Rw, uSunDisc), 0.0), 700.0) * 30.0 + pow(max(dot(Rw, uSunDisc), 0.0), 60.0) * 1.2;
          outgoingLight += uSunCol * g;
          float dist = length(vSeaW - cameraPosition);
          vec3 dir = (vSeaW - cameraPosition) / dist;
          float sunAmt = pow(clamp(dot(dir, uSunDisc), 0.0, 1.0), 5.0);
          vec3 fc = mix(uFogCool, uFogWarm, sunAmt) * (1.0 + sunAmt * 0.6);
          outgoingLight = mix(outgoingLight, fc, clamp(1.0 - exp(-dist * uFogK * 0.6), 0.0, 1.0) * 0.85);
        }
        #include <opaque_fragment>`);
  };
  {
    const g = new THREE.PlaneGeometry(7000, 7000, 1, 1);
    g.rotateX(-Math.PI / 2);
    g.translate(WATER_X - 30 + 3500, -0.8, -1500);
    add(g, sea, 'sea', false);
  }
  return group;
}
