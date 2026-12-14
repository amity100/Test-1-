// (R30) The drawing pass's draws and triangles by how far the thing drawn is (its bounding sphere's near side from the camera),
// and the shadow and mirror passes' totals: what a shorter view on a phone would save.  node tools/perf/dist.mjs (WHERE, EXTRA)
import { open } from './lib.mjs';
const { pg, where, close } = await open();
const out = await pg.evaluate(() => {
  const g = window.__game;
  const r = g.renderer;
  const cam = g.camera.position;
  const main = `${g.pipe.size.x}x${g.pipe.size.y}`;
  const bands = [40, 80, 120, 160, 200, 260, 350, 500, 1e9];
  const B = bands.map(() => ({ d: 0, t: 0 }));
  const pass = new Map();
  const big = [];
  const f0 = r.renderBufferDirect;
  const v = new (cam.constructor)();
  r.renderBufferDirect = function (camera, scene, geometry, material, object, group) {
    const rt = r.getRenderTarget();
    const p = rt ? `${rt.width}x${rt.height}` : 'screen';
    let n = group ? group.count : geometry.index ? geometry.index.count : geometry.attributes.position ? geometry.attributes.position.count : 0;
    const dr = geometry.drawRange;
    if (!group && dr && dr.count !== Infinity) n = Math.min(n, dr.count);
    let inst = 1;
    if (object.isInstancedMesh) inst = object.count;
    else if (geometry.isInstancedBufferGeometry) inst = Math.min(geometry.instanceCount, geometry._maxInstanceCount === undefined ? Infinity : geometry._maxInstanceCount);
    if (!isFinite(inst)) inst = 1;
    const tris = (n * inst) / 3;
    const e = pass.get(p) || { d: 0, t: 0 };
    e.d++; e.t += tris; pass.set(p, e);
    if (p === main) {
      if (!geometry.boundingSphere) geometry.computeBoundingSphere();
      const s = geometry.boundingSphere;
      let dist = 0;
      if (s && !object.isInstancedMesh) {
        v.copy(s.center).applyMatrix4(object.matrixWorld);
        const sc = object.matrixWorld.getMaxScaleOnAxis();
        dist = Math.max(0, v.distanceTo(cam) - s.radius * sc);
      }
      const i = bands.findIndex((b) => dist < b);
      B[i].d++; B[i].t += tris;
      if (dist > 120 && tris > 2000) big.push([Math.round(dist), Math.round(tris), object.name || (object.parent && object.parent.name) || '?']);
    }
    return f0.apply(this, arguments);
  };
  window.__frame(1);
  window.__frame(1);
  r.renderBufferDirect = f0;
  big.sort((a, b) => b[1] - a[1]);
  return { main, bands, B, pass: [...pass.entries()], big: big.slice(0, 20), fog: window.__game.pipe ? null : null };
});
console.log('==', where, 'main', out.main);
for (const [p, e] of out.pass) console.log(`  pass ${p}: draws ${e.d} tris ${(e.t / 1000).toFixed(0)}K (two frames)`);
let cd = 0, ct = 0;
const TD = out.B.reduce((s, b) => s + b.d, 0), TT = out.B.reduce((s, b) => s + b.t, 0);
out.B.forEach((b, i) => { cd += b.d; ct += b.t; console.log(`  < ${out.bands[i] > 1e8 ? 'inf' : out.bands[i]} m: draws ${b.d} tris ${(b.t / 1000).toFixed(0)}K   (cum ${(100 * cd / TD).toFixed(0)}% draws, ${(100 * ct / TT).toFixed(0)}% tris)`); });
console.log('  big far:', JSON.stringify(out.big));
await close();
