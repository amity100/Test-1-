// (R31) every frame's buffer updates (bufferSubData / bufferData) on a phone, put down to the game's own function that asked for them
import { open } from './lib.mjs';
const { pg, where, close } = await open();
const r = await pg.evaluate(() => {
  const P = WebGL2RenderingContext.prototype;
  const by = new Map();
  let calls = 0, bytes = 0;
  const wrap = (n) => {
    const o = P[n];
    P[n] = function (...a) {
      calls++;
      const src = a[2];
      const b = n === 'bufferSubData' ? (a[4] && src && src.BYTES_PER_ELEMENT ? a[4] * src.BYTES_PER_ELEMENT : src && src.byteLength ? src.byteLength : 0) : src && src.byteLength ? src.byteLength : 0;
      bytes += b;
      const st = (new Error().stack || '').split('\n').slice(2).map((l) => l.trim()).filter((l) => /\/v5\/js\/(?!vendor)/.test(l)).slice(0, 2).map((l) => l.replace(/^at /, '').replace(/https?:\/\/[^/]+\/v5\/js\//, '').replace(/:\d+\)?$/, '').replace(/\(/, ' ')).join(' < ') || '(three only)';
      const e = by.get(st) || [0, 0];
      e[0]++; e[1] += b;
      by.set(st, e);
      return o.apply(this, a);
    };
    return () => { P[n] = o; };
  };
  const u1 = wrap('bufferSubData'), u2 = wrap('bufferData');
  const N = 30;
  for (let i = 0; i < N; i++) window.__frame(1);
  u1(); u2();
  return { perFrame: { calls: +(calls / N).toFixed(1), KB: Math.round(bytes / N / 1024) }, top: [...by].sort((a, b) => b[1][1] - a[1][1]).slice(0, 25).map(([k, [n, b]]) => `${(n / N).toFixed(1).padStart(6)} calls ${String(Math.round(b / N / 1024)).padStart(5)} KB/f  ${k}`) };
});
console.log(where, JSON.stringify(r.perFrame));
for (const l of r.top) console.log(l);
if (process.env.OUT) { await pg.evaluate(() => window.__frame(1)); await pg.screenshot({ path: process.env.OUT }); }
await close();
