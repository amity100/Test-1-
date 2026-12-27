// The ground of the street: the road with its lines worn into it and the water lying on it, the curbs, the terraces' stone
// tiles before the hotels, the promenade's pale pavers under the palms, the park's grass and the walk through it, the dunes, the
// sand, and the sea out to the horizon with the sunset's road of gold on it.
import * as THREE from 'three';
import { paint, tiled, U } from '../render/mats.js';
import { SUN_DIR } from '../render/look.js';
import {
  CURB, STREET_X0, STREET_X1, WALK_X0, PROM_X1, PARK_X1, WATER_X, BEACH_WALK, CROSS, Z0, Z1, beachHeight,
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

// the road's lines, worn: the double yellow down the middle, the white of the parking lanes and their stalls, the zebra
// crossings at each cross street (a mask worked out from the world position, sharp at any distance)
const ROAD_LINES = /* glsl */ `
#ifdef ROAD_LINES
{
  float x = vWPos.x, z = vWPos.z;
  float fx = max(fwidth(x), 1e-4), fz = max(fwidth(z), 1e-4);
  float yel = 0.0, wht = 0.0;
  if (x > ${STREET_X0.toFixed(1)} && x < ${STREET_X1.toFixed(1)}) {
    yel = max(1.0 - smoothstep(0.055 - fx, 0.055 + fx, abs(x - 4.86)), 1.0 - smoothstep(0.055 - fx, 0.055 + fx, abs(x - 5.14)));
    float edge = max(1.0 - smoothstep(0.06 - fx, 0.06 + fx, abs(x + 0.5)), 1.0 - smoothstep(0.06 - fx, 0.06 + fx, abs(x - 10.5)));
    // the parking stalls, a tick every 6.5 m
    float tick = (1.0 - smoothstep(0.05 - fz, 0.05 + fz, abs(fract(z / 6.5 + 0.5) - 0.5) * 6.5));
    float inPark = step(x, -0.5) * step(-2.6, x) + step(10.5, x) * step(x, 12.6);
    // the lanes' dashes: 3 m of white, 6 m of none, between the two lanes each way
    float dash = 1.0 - smoothstep(1.5 - fz, 1.5 + fz, abs(fract(z / 9.0) - 0.5) * 9.0);
    float lanes = max(1.0 - smoothstep(0.06 - fx, 0.06 + fx, abs(x - 2.15)), 1.0 - smoothstep(0.06 - fx, 0.06 + fx, abs(x - 7.9)));
    wht = max(max(edge, tick * inPark), lanes * dash);
  }
  // the crossings: bars along the road, 0.5 m wide, 0.5 m apart, 3 m long, at both sides of each cross street
  ${CROSS.map((c) => `{
    float dz = abs(abs(z - (${c.z.toFixed(1)})) - ${(c.half + 1.9).toFixed(1)});
    float bar = 1.0 - smoothstep(0.25 - fx, 0.25 + fx, abs(fract(x / 1.0) - 0.5));
    float inZ = 1.0 - smoothstep(1.5 - fz, 1.5 + fz, dz);
    wht = max(wht, bar * inZ * step(${STREET_X0.toFixed(1)}, x) * step(x, ${STREET_X1.toFixed(1)}));
    // and across the cross street's mouth, along the boulevard's sidewalk
    float dx = abs(x - (-9.0));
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

const SEA_HEAD = /* glsl */ `
uniform vec3 uSunDisc;
`;

export function buildGround(tex) {
  const group = new THREE.Group();
  group.name = 'ground';
  const asph = tiled(tex.asphalt), asphN = tiled(tex.asphaltN, false);
  const walk = tiled(tex.walk), walkN = tiled(tex.walkN, false);
  const prom = tiled(tex.prom), promN = tiled(tex.promN, false);
  const grass = tiled(tex.grass), sand = tiled(tex.sand), sandN = tiled(tex.sandN, false);
  tiled(tex.puddles, false);
  U.uPuddles.value = tex.puddles;

  const road = paint({
    map: asph, normalMap: asphN, normalScale: 0.9, rough: 0.82, wet: 1.0, defines: ['ROAD_LINES'],
    fragHead: 'float lineK = 0.0;\n', colorCode: ROAD_LINES, key: 'road', color: 0xffffff,
  });
  const walkM = paint({ map: walk, normalMap: walkN, normalScale: 0.7, rough: 0.7, wet: 0.55, key: 'walk' });
  const promM = paint({ map: prom, normalMap: promN, normalScale: 0.6, rough: 0.66, wet: 0.45, key: 'prom' });
  const curbM = paint({ color: new THREE.Color().setRGB(0.78, 0.72, 0.74, THREE.SRGBColorSpace), rough: 0.75, wet: 0.5, key: 'curb' });
  const grassM = paint({ map: grass, rough: 0.95, key: 'grass' });
  const sandM = paint({ map: sand, normalMap: sandN, normalScale: 0.8, rough: 0.92, key: 'sand' });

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
  // ---- the promenade, the park, the beach walk
  add(strip(STREET_X1, PROM_X1, FAR, Z1, CURB, 6, 4), promM, 'promenade');
  curbGeos.push(curbZ(STREET_X1, FAR, Z1, -1));
  for (const g of curbGeos) add(g, curbM, 'curb');
  add(strip(PROM_X1, BEACH_WALK[0], FAR, Z1, CURB, 3), grassM, 'park');
  add(strip(BEACH_WALK[1], PARK_X1 + 0.6, FAR, Z1, CURB, 3), grassM, 'park');
  add(strip(BEACH_WALK[0], BEACH_WALK[1], FAR, Z1, CURB + 0.005, 6), promM, 'beachwalk');

  // ---- the dunes and the sand, down to the water
  {
    const nx = 52, nz = 220;
    const x0 = PARK_X1, x1 = WATER_X + 6, z0 = -900, z1 = Z1;
    const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0, nx, nz);
    g.rotateX(-Math.PI / 2);
    g.translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
    const p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      p.setY(i, beachHeight(x, z) + (x < PARK_X1 + 0.7 ? -0.02 : 0));
      uv.setXY(i, x / 4, -z / 4);
    }
    g.computeVertexNormals();
    add(g, sandM, 'sand');
    // the far beach: flat, under the haze
    add(strip(x0, x1, FAR, z0, 0.2, 4), sandM, 'sand-far', false);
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
    sh.fragmentShader = 'varying vec3 vSeaW;\nuniform float uTime;\nuniform vec3 uSunDisc;\nuniform vec3 uSunCol;\nuniform vec3 uFogCool;\nuniform vec3 uFogWarm;\nuniform float uFogK;\n' + sh.fragmentShader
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
