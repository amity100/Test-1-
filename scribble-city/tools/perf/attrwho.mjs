// (R31) which attributes change every frame (their version moves) - by object and attribute name; and the GL target of the updates
import { open } from './lib.mjs';
const { pg, where, close } = await open();
const r = await pg.evaluate(() => {
  const g = window.__game;
  const P = WebGL2RenderingContext.prototype;
  const tg = new Map();
  const o = P.bufferSubData;
  P.bufferSubData = function (...a) { tg.set(a[0], (tg.get(a[0]) || 0) + 1); return o.apply(this, a); };
  const snap = () => {
    const m = new Map();
    g.scene.traverse((ob) => {
      const geo = ob.geometry;
      if (geo && geo.attributes) for (const [k, at] of Object.entries(geo.attributes)) m.set(at, { v: at.version, k, ob });
      if (ob.isInstancedMesh) { m.set(ob.instanceMatrix, { v: ob.instanceMatrix.version, k: 'instanceMatrix', ob }); if (ob.instanceColor) m.set(ob.instanceColor, { v: ob.instanceColor.version, k: 'instanceColor', ob }); }
      if (geo && geo.index) m.set(geo.index, { v: geo.index.version, k: 'index', ob });
    });
    return m;
  };
  window.__frame(1);
  const s0 = snap();
  const N = 10;
  for (let i = 0; i < N; i++) window.__frame(1);
  P.bufferSubData = o;
  const by = new Map();
  for (const [at, e] of s0) {
    const dv = at.version - e.v;
    if (dv <= 0) continue;
    let name = e.ob.name || '';
    let p = e.ob.parent;
    for (let k = 0; k < 3 && p && !name; k++) { name = p.name || ''; p = p.parent; }
    const key = `${name || e.ob.type}|${e.k}`;
    const x = by.get(key) || { n: 0, upd: 0, KB: 0 };
    x.n++; x.upd += dv / N; x.KB += (dv / N) * (at.array ? at.array.byteLength : 0) / 1024;
    by.set(key, x);
  }
  return { targets: Object.fromEntries([...tg].map(([k, v]) => [k, +(v / N).toFixed(1)])), top: [...by].sort((a, b) => b[1].upd - a[1].upd).slice(0, 25).map(([k, x]) => `${x.upd.toFixed(1).padStart(6)} upd/f ${String(Math.round(x.KB)).padStart(5)} KB/f  x${x.n}  ${k}`) };
});
console.log(where, 'GL targets per frame', JSON.stringify(r.targets));
for (const l of r.top) console.log(l);
await close();
