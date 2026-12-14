// (R30) the steady pace engaged on a phone: its limits, and its floor at the deepest step (EXTRA: phone28=1 for as it was)
import { open } from './lib.mjs';
const { pg, where, close } = await open();
const r = await pg.evaluate(() => {
  const g = window.__game; const p = g.pipe; const P = g.pace; const c = P.ctl;
  P.engage(true);
  const a = { lo: c.lo, hi: c.hi, hardLo: c.hardLo, floor: c.floorLo, scale: p.scale, dynMax: p.dynMax };
  c.lite = 4;
  const deep = c.floorLo;
  c.lite = 0;
  window.__frame(1);
  const sz = [p.size.x, p.size.y, p.alloc.x, p.alloc.y];
  P.engage(false);
  return { ...a, deepFloor: deep, deepPxPerCss: +(deep * p.scale * 2).toFixed(3), loPx: +(a.lo * p.scale * 2).toFixed(3), hiPx: +(a.hi * p.scale * 2).toFixed(3), size: sz };
});
console.log(where, JSON.stringify(r));
await close();
