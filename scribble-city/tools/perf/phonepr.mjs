// (R30) the phone's drawing size and the steady pace's range, and a picture (EXTRA: e.g. phone28=1 for as it was). OUT=<png>
import { open } from './lib.mjs';
const { pg, where, close } = await open();
const r = await pg.evaluate(() => {
  const g = window.__game; const p = g.pipe; const c = g.pace && g.pace.ctl;
  return { where: 0, scale: p.scale, defaultScale: p.defaultScale, min: p.minScale, minSteady: p.minScaleSteady, max: p.maxScale, size: [p.size.x, p.size.y], alloc: [p.alloc.x, p.alloc.y], pr: g.renderer.getPixelRatio(), paceMode: g.pace && g.pace.mode, lo: c && c.lo, hi: c && c.hi, steady: p.steady, fc: p.freeCorner };
});
console.log(where, JSON.stringify(r));
if (process.env.OUT) await pg.screenshot({ path: process.env.OUT });
await close();
