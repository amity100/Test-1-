// (R39, the owner: "it still sticks in the middle of the loading - with the film or without it") The loading as a computer's
// graphics card runs it, which the test browser here never did: on Chrome over Direct3D the card makes shaders alongside the
// page (KHR_parallel_shader_compile - the owner's computer has it, the telemetry says; the software card here has not), so a
// shader asked for is not there yet, and the first thing that draws with it - or asks anything of it - holds the whole page
// (and, in Chrome, every other page's picture) until it is made. Here the extension is put on for the page, and every such
// use of a shader not yet made is written down: which step of the load, which call, from where in the game.
//
//   node tools/perf/shaderwait.mjs            MODE=polls (default): no clock in it - a shader is "made" only once the page has
//                                             asked three times whether it is (waited for it properly); any use before is a hit
//   MODE=timed W=3 C=1500 node ...            a card with W workers, C ms a shader, in a line: a use before its turn waits it
//                                             out (the page really held that long here), and the wait is counted
//   Q='latepens=1' AFTER=20000 PRESS=0 ...    more of the address; ms of play after the press; PRESS=0: no press
// Prints the hits by the load's step, and where each came from. 0 hits: nothing in the load waits for a shader.
import { startServer, launch } from '../shot.mjs';

const MODE = process.env.MODE || 'polls';
const W = +(process.env.W || 3);
const C = +(process.env.C || 1500);
const K = +(process.env.K || 3);
const AFTER = +(process.env.AFTER || 15000);
const PRESS = process.env.PRESS !== '0';
const PHONE = !!process.env.PHONE;

const server = await startServer();
const browser = await launch();
const ctx = await browser.newContext(PHONE ? { viewport: { width: 882, height: 411 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const pg = await ctx.newPage();
const errs = [];
pg.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
pg.on('console', (m) => {
  const t = m.text();
  if (/load steps/.test(t)) errs.push(t.slice(0, 1200));
  else if (m.type() === 'error' && !/GPU stall/.test(t)) errs.push('console.error ' + t.slice(0, 200));
});
await pg.addInitScript(
  ([MODE, W, C, K]) => {
    const S = (window.__sw = { progs: new Map(), hits: [], linked: 0, byPoll: 0, byHit: 0, lanes: new Array(W).fill(0), blockedMs: 0, polls: 0, asked: {} });
    // (three.js's own calls fill the usual ten lines of a stack before the game's are reached)
    Error.stackTraceLimit = 60;
    const P = WebGL2RenderingContext.prototype;
    const DONE = 0x91b1;
    const EXT = { COMPLETION_STATUS_KHR: DONE };
    const ge = P.getExtension;
    P.getExtension = function (n) {
      return n === 'KHR_parallel_shader_compile' ? EXT : ge.call(this, n);
    };
    const gse = P.getSupportedExtensions;
    P.getSupportedExtensions = function () {
      const a = gse.call(this) || [];
      return a.includes('KHR_parallel_shader_compile') ? a : [...a, 'KHR_parallel_shader_compile'];
    };
    // where in the game: the stack's lines that are the game's own (not three.js, not this)
    const where = () =>
      (new Error().stack || '')
        .split('\n')
        .slice(2)
        .filter((l) => /\/v5\/js\//.test(l))
        .slice(0, 5)
        .map((l) => {
          const m = l.match(/at (?:async )?(\S+)? ?\(?.*\/v5\/js\/([^:)]+):(\d+)/);
          return m ? `${m[2]}:${m[3]}${m[1] && !/^http/.test(m[1]) ? ' ' + m[1] : ''}` : l.trim().slice(0, 80);
        })
        .join(' < ');
    const lp = P.linkProgram;
    P.linkProgram = function (p) {
      const r = lp.call(this, p);
      const now = performance.now();
      let ready = Infinity;
      if (MODE === 'timed') {
        let li = 0;
        for (let i = 1; i < W; i++) if (S.lanes[i] < S.lanes[li]) li = i;
        ready = Math.max(now, S.lanes[li]) + C;
        S.lanes[li] = ready;
      }
      const step = `${window.__phase || 'load'}/${window.__loadStep || 'boot'}`;
      S.asked[step] = (S.asked[step] || 0) + 1;
      S.progs.set(p, { done: false, polls: 0, ready, step, n: S.linked++, at: Math.round(now) });
      return r;
    };
    // a use the card would hold the page for, until the shader is made
    const sync = (p, fn) => {
      const st = S.progs.get(p);
      if (!st || st.done) return;
      const now = performance.now();
      if (MODE === 'timed' && now >= st.ready) {
        st.done = true;
        return;
      }
      let waited = 0;
      if (MODE === 'timed') {
        waited = st.ready - now;
        const end = st.ready;
        while (performance.now() < end) {
          // (the page held, as the card would hold it)
        }
        S.blockedMs += waited;
      }
      st.done = true;
      S.byHit++;
      S.hits.push({ t: Math.round(now), step: window.__loadStep || 'boot', phase: window.__phase || 'load', fn, prog: st.n, askedIn: st.step, askedAt: st.at, waited: Math.round(waited), at: where() });
    };
    const gpp = P.getProgramParameter;
    P.getProgramParameter = function (p, pname) {
      if (pname === DONE) {
        S.polls++;
        const st = S.progs.get(p);
        if (!st || st.done) return true;
        if (MODE === 'timed') {
          if (performance.now() < st.ready) return false;
        } else if (++st.polls < K) return false;
        st.done = true;
        S.byPoll++;
        return true;
      }
      sync(p, 'getProgramParameter');
      return gpp.call(this, p, pname);
    };
    for (const fn of ['getProgramInfoLog', 'getUniformLocation', 'getActiveUniform', 'getActiveAttrib', 'getAttribLocation', 'useProgram', 'getUniformBlockIndex', 'validateProgram']) {
      const f = P[fn];
      if (!f) continue;
      P[fn] = function (p, ...a) {
        if (p) sync(p, fn);
        return f.call(this, p, ...a);
      };
    }
  },
  [MODE, W, C, K]
);
const t0 = Date.now();
await pg.goto(`http://127.0.0.1:${server.address().port}/v5/index.html?look=1${process.env.Q ? '&' + process.env.Q : ''}`);
await pg.waitForFunction('!document.getElementById("start-btn").disabled', null, { timeout: 1500000, polling: 100 });
const tTitle = Math.round((Date.now() - t0) / 1000);
await pg.evaluate(() => { window.__phase = 'title'; });
await pg.waitForFunction('window.__ready === true', null, { timeout: 1500000, polling: 200 });
const tReady = Math.round((Date.now() - t0) / 1000);
if (PRESS) {
  await pg.waitForTimeout(2000);
  await pg.evaluate(() => { window.__phase = 'play'; document.getElementById('start-btn').click(); });
  await pg.waitForTimeout(AFTER);
}
const r = await pg.evaluate(() => {
  const S = window.__sw;
  const left = [...S.progs.values()].filter((x) => !x.done).length;
  return { linked: S.linked, byPoll: S.byPoll, byHit: S.byHit, left, polls: S.polls, blockedMs: Math.round(S.blockedMs), hits: S.hits, asked: S.asked, state: window.__game ? window.__game.state : null };
});
console.log(`MODE ${MODE}${MODE === 'timed' ? ` W=${W} C=${C}` : ` K=${K}`}${PHONE ? ' phone' : ''} - title at ${tTitle} s, ready at ${tReady} s, state ${r.state}`);
console.log(`shaders asked ${r.linked}: waited for properly ${r.byPoll}, USED BEFORE MADE ${r.byHit}, never made ${r.left}${MODE === 'timed' ? `; the page held ${(r.blockedMs / 1000).toFixed(1)} s in all` : ''}`);
console.log('asked for, by the load\'s step:', JSON.stringify(r.asked));
for (const h of r.hits) console.log(`  hit: shader #${h.prog} asked in ${h.askedIn} at ${(h.askedAt / 1000).toFixed(1)} s, used in ${h.phase}/${h.step} at ${(h.t / 1000).toFixed(1)} s${MODE === 'timed' ? `, the page held ${(h.waited / 1000).toFixed(1)} s` : ''} - ${h.fn} < ${h.at}`);
const by = {};
for (const h of r.hits) {
  const k = `${h.phase}/${h.step}`;
  (by[k] = by[k] || { n: 0, waited: 0, from: {} }).n++;
  by[k].waited += h.waited;
  const w = `${h.fn} < ${h.at}`;
  by[k].from[w] = (by[k].from[w] || 0) + 1;
}
for (const [k, v] of Object.entries(by)) {
  console.log(`  ${k}: ${v.n} hits${MODE === 'timed' ? `, held ${(v.waited / 1000).toFixed(1)} s` : ''}`);
  for (const [w, n] of Object.entries(v.from).sort((a, b) => b[1] - a[1]).slice(0, 6)) console.log(`      ${n}x ${w}`);
}
const steps = errs.find((e) => /load steps/.test(e));
if (steps) console.log(steps);
const real = errs.filter((e) => !/load steps/.test(e));
console.log('errors', real.length, JSON.stringify(real.slice(0, 5)));
await browser.close();
server.close();
