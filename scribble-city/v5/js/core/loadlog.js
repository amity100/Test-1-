// (R39, the owner: "it still sticks in the middle of the loading" - after seven rounds of guessing where, from a test browser
// that has no graphics card.) The load's own report, from the device it runs on: which step it is in and for how long, every
// time the page itself was held (and whether the whole machine was, or only the page), every time the picture on the screen
// stood still and how far behind the card was, how many of the card's shaders are made, every call to the card that took long,
// the memory - written as it goes, so that a load that never finishes still says where it stopped:
//  - on claude.ai (the game published as a page there) into the page's own store, "load" - one document a load, read by whoever
//    works on the game, with no screenshot and nothing for the player to do (as game/telemetry.js keeps the frames' numbers);
//  - everywhere, a line in the browser's own storage, written at once (a tab that dies cannot send anything): the next load
//    reads where the last one stopped, and says so in its own report.
// Nothing here changes what is loaded or drawn. Without the store only the storage line is kept. ?loadlog: the card's calls
// timed too, without the store (for the tools).

const KEY = 'sc5-loadlog';
const W = typeof window !== 'undefined' ? window : null;
const hasStore = !!(W && W.claude && typeof W.claude.use === 'function');
const Q = W ? new URLSearchParams(location.search) : new URLSearchParams();
// (the card's calls timed: only where the report can be read)
const deep = hasStore || Q.has('loadlog');
const r0 = (v) => Math.round(v);
const now = () => performance.now();

function deviceKey() {
  try {
    const k = localStorage.getItem('sc5-device');
    if (k) return [k, false];
  } catch (e) {
    // (no storage: this load's own name)
  }
  // (the device's key is not made here: game/telemetry.js makes it, from the game's own dice - one draw of them here, before the
  // city is built, would change every draw the city makes after it, and with it the city. This load's own name until then, from
  // the browser's other dice)
  let n = '';
  try {
    const a = new Uint32Array(2);
    crypto.getRandomValues(a);
    n = a[0].toString(36) + a[1].toString(36);
  } catch (e) {
    n = Date.now().toString(36);
  }
  return ['n' + n.slice(0, 8), true];
}

// which build: the one-file game is named by the commit it was made from (tools/publish-lab.sh)
function buildName() {
  try {
    const m = String(import.meta.url).match(/main\.bundle\.([0-9a-z]+)\.js/);
    if (m) return m[1];
  } catch (e) {
    // (no name: the files one by one)
  }
  return W && W.SC_BUILD ? String(W.SC_BUILD) : 'files';
}

const [DEV, DEV_TEMP] = deviceKey();
const S = {
  dev: DEV,
  devTemp: DEV_TEMP,
  sess: Date.now().toString(36),
  started: new Date().toISOString(),
  wall0: Date.now(),
  build: buildName(),
  step: 'modules',
  stepAt: 0,
  pct: 0,
  steps: [],
  gaps: [],
  screen: [],
  bar: [],
  card: [],
  cardBy: {},
  glSlow: [],
  glBy: {},
  progs: [],
  heap: [],
  events: {},
  errors: [],
  prev: null,
  device: null,
  ctxLost: null,
  // (the page seen or not, each time it changed: a page not in front is slowed by the browser itself)
  seen: [[0, typeof document !== 'undefined' && document.hidden ? 0 : 1]],
  locked: false,
  play: null,
  done: false,
  worker: [],
  renderer: null,
  gl: null,
  dirty: false,
  db: null,
  ref: null,
  writing: false,
  again: false,
  lastWrite: -1e9,
  status: hasStore ? 'wait' : 'off',
};

// ------------------------------------------------------------------ the line in the browser's own storage
function crumb() {
  try {
    localStorage.setItem(KEY, JSON.stringify({ sess: S.sess, build: S.build, at0: S.wall0, alive: Date.now(), step: S.step, pct: +S.pct.toFixed(3), inStep: r0(now() - S.stepAt), total: r0(now()), title: !!S.events.title, done: S.done }));
  } catch (e) {
    // (no storage: the store alone)
  }
}
try {
  const p = JSON.parse(localStorage.getItem(KEY) || 'null');
  // (a load before this one that never got to its end: where it stood when it was last alive)
  if (p && !p.done) S.prev = { sess: p.sess, build: p.build, step: p.step, pct: p.pct, inStep: p.inStep, total: p.total, aliveS: r0((p.alive - p.at0) / 1000), agoS: r0((Date.now() - p.alive) / 1000), title: !!p.title };
} catch (e) {
  S.prev = null;
}
crumb();
// (the first step: the page's code itself fetched and read, until this runs - and how long the one file of it took to come)
S.steps.push(['modules', r0(now())]);
try {
  const e = performance.getEntriesByType('resource').find((x) => /main\.bundle/.test(x.name));
  if (e) S.events['code:'] = { ms: r0(e.duration), kb: r0((e.encodedBodySize || 0) / 1024), from: e.transferSize === 0 ? 'cache' : 'net' };
} catch (e) {
  // (no such list here)
}

// ------------------------------------------------------------------ the page held, and the machine
// (a timer of the page's own: a tick that comes late is the page held - a long piece of its own work, or a call to the card that
// waited. A helper thread's timer beside it: late too, and the whole machine was held (its processor all taken, its memory on
// the disk) - not only the page)
let beat = now();
// (the step the load was in at the last tick: a hold is that step's, whatever step it ended in)
let beatStep = 'modules';
let beatHidden = false;
let workerOk = false;
let helper = null;
// (only where the report can be read: elsewhere nothing asks whether the machine was held)
if (W && deep) {
  try {
    const src = 'let l=Date.now(),m=0;setInterval(()=>{const n=Date.now(),g=n-l-100;if(g>m)m=g;l=n},100);setInterval(()=>{postMessage([Date.now(),m]);m=0},1000)';
    const w = (helper = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' }))));
    w.onmessage = (e) => {
      workerOk = true;
      S.worker.push(e.data);
      if (S.worker.length > 600) S.worker.splice(0, 300);
    };
    w.onerror = () => {
      workerOk = false;
    };
  } catch (e) {
    workerOk = false;
  }
}
// the helper's longest late tick while the page was held from wall time a to b (ms; -1: no helper)
function machineGap(a, b) {
  if (!workerOk) return -1;
  let m = 0;
  for (const [t, g] of S.worker) if (t >= a - 200 && t <= b + 1500 && g > m) m = g;
  return r0(m);
}

let lastSample = 0;
let lastCrumb = 0;
function tick() {
  const t = now();
  const gap = t - beat - 250;
  beat = t;
  // (a page not in front has its timers held by the browser itself - a late tick there is no hold of the page's)
  const hid = document.hidden;
  if (gap > 400 && !hid && !beatHidden) {
    const wallEnd = Date.now();
    // (the helper's ticks for those seconds come in after this: filled in when the report is written)
    S.gaps.push({ at: r0(t - gap), ms: r0(gap), step: beatStep === S.step ? S.step : `${beatStep}>${S.step}`, w0: wallEnd - gap, w1: wallEnd });
    if (S.gaps.length > 60) S.gaps.splice(40, 1);
    S.dirty = true;
  }
  // (the bar itself, as it moved: where it stood still is what whoever waits sees)
  {
    const last = S.bar[S.bar.length - 1];
    if (!S.done && (!last || Math.abs(S.pct - last[1]) >= 0.01) && S.bar.length < 160) S.bar.push([r0(t), +S.pct.toFixed(2), S.step]);
  }
  if (probe && gap > 100) probe.held += gap;
  cardProbe(t, hid || beatHidden);
  beatStep = S.step;
  beatHidden = hid;
  // (the line in the browser's storage: while the game loads - once it is loaded, its last word is written, ready below)
  if (!S.done && t - lastCrumb > 1000) {
    lastCrumb = t;
    crumb();
  }
  if (t - lastSample > 1000) {
    lastSample = t;
    sample();
  }
  if (S.dirty && t - S.lastWrite > 3000) write();
  // (a long step with nothing new to say: still alive, every 10 s)
  else if (!S.done && t - S.lastWrite > 10000) write();
}
const ticker = W ? setInterval(tick, 250) : 0;

// ------------------------------------------------------------------ the picture on the screen, and the card behind it
// (the page's own thread can be free - its timers on time - while nothing on the screen moves: the card's side of the browser is
// what is held (a shader made at its first draw, a big piece sent), and in Chrome that side draws every page and the window
// itself. Two more clocks for that:
//  - the browser's frame clock while the game loads: a frame that comes late is a picture that stood still, whatever held it;
//  - a mark sent to the card once a second, and how long until the card says it got there: how far behind the card is. With the
//    page's own hold in those same moments beside it, so that a late answer the page itself was too busy to hear is not the card's)
let probe = null;
let probeAt = 0;
let raw = null;
function cardProbe(t, hidden) {
  const gl = S.gl;
  if (!gl || !raw) return;
  if (probe) {
    let st = gl.SIGNALED;
    try {
      if (!gl.isContextLost()) st = raw.getSyncParameter.call(gl, probe.s, gl.SYNC_STATUS);
    } catch (e) {
      st = gl.SIGNALED;
    }
    if (st !== gl.SIGNALED) {
      if (hidden) probe.hidden = true;
      return;
    }
    const d = t - probe.t;
    try {
      raw.deleteSync.call(gl, probe.s);
    } catch (e) {
      // (the card is gone: nothing to let go)
    }
    // (a page not in front hears late whatever the card does)
    if (!probe.hidden && !hidden) {
      const b = S.cardBy[probe.step] || (S.cardBy[probe.step] = { n: 0, ms: 0, max: 0 });
      b.n++;
      b.ms += d;
      if (d > b.max) b.max = d;
      // (heard at the next tick at the soonest, 250 ms: more than two of them is the card behind)
      if (d > 600) {
        S.card.push([r0(probe.t), r0(d), probe.step, r0(probe.held)]);
        if (S.card.length > 60) S.card.splice(40, 1);
        S.dirty = true;
      }
    }
    probe = null;
  }
  if (S.stopProgs) {
    S.gl = null;
    return;
  }
  if (t - probeAt < 1000 || hidden) return;
  probeAt = t;
  try {
    if (gl.isContextLost()) return;
    const s = raw.fenceSync.call(gl, gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!s) return;
    raw.flush.call(gl);
    probe = { s, t, step: S.step, held: 0, hidden: false };
  } catch (e) {
    S.gl = null;
  }
}
// the frames while the game loads and the title is up (after the first press: watchFrames, below)
if (W && W.requestAnimationFrame) {
  let last = now();
  let lastStep = 'modules';
  let skip = true;
  document.addEventListener('visibilitychange', () => {
    skip = true;
  });
  const f = () => {
    const t = now();
    const d = t - last;
    last = t;
    if (d > 400 && !skip && !document.hidden) {
      S.screen.push([r0(t - d), r0(d), lastStep === S.step ? S.step : `${lastStep}>${S.step}`]);
      if (S.screen.length > 60) S.screen.splice(40, 1);
      S.dirty = true;
    }
    skip = false;
    lastStep = S.step;
    // (until the press - and no longer than five minutes of a title nobody presses)
    if (S.events.pressed === undefined && t < (S.events.title || 1e12) + 300000) W.requestAnimationFrame(f);
  };
  W.requestAnimationFrame(f);
}

// ------------------------------------------------------------------ the shaders, the memory
function sample() {
  const t = r0(now());
  const r = S.renderer;
  if (r && r.info && r.info.programs && !S.stopProgs) {
    const L = r.info.programs;
    let ready = 0;
    try {
      for (const p of L) if (p.isReady()) ready++;
    } catch (e) {
      ready = -1;
    }
    const last = S.progs[S.progs.length - 1];
    if (!last || last[1] !== L.length || last[2] !== ready) {
      S.progs.push([t, L.length, ready]);
      if (S.progs.length > 120) S.progs.splice(60, 1);
      S.dirty = true;
    }
  }
}

// (the page's own memory, as the browser tells it: a number it works out the first time it is asked and then keeps for many
// minutes - so not asked for at all before the game is loaded, when it says most: used, held, and the most a page may have)
function heap(label) {
  const m = performance.memory;
  if (m && m.usedJSHeapSize) S.heap.push([label, r0(now()), r0(m.usedJSHeapSize / 1048576), r0(m.totalJSHeapSize / 1048576), r0(m.jsHeapSizeLimit / 1048576)]);
}

// ------------------------------------------------------------------ the card's calls, timed
// (each call to the card on the renderer's own context, while the game loads and for its first half minute: how long the page
// waited in it. A call that waits is where the card - or the browser's line to it - held the page: a shader not yet made, a
// picture or a shape sent, a question that needs everything before it done)
const GL_FNS = ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'drawRangeElements', 'multiDrawElementsWEBGL', 'bufferData', 'bufferSubData', 'texImage2D', 'texSubImage2D', 'texStorage2D', 'texImage3D', 'texSubImage3D', 'texStorage3D', 'generateMipmap', 'useProgram', 'linkProgram', 'compileShader', 'getProgramParameter', 'getProgramInfoLog', 'getShaderParameter', 'getShaderInfoLog', 'getUniformLocation', 'getActiveUniform', 'getActiveAttrib', 'getAttribLocation', 'getError', 'readPixels', 'clientWaitSync', 'finish', 'flush', 'checkFramebufferStatus', 'getParameter', 'clear', 'blitFramebuffer', 'getQueryParameter', 'getSyncParameter', 'bindFramebuffer', 'createVertexArray', 'renderbufferStorage', 'renderbufferStorageMultisample', 'framebufferTexture2D'];
let unwrap = null;
function wrapGl(gl) {
  const mine = {};
  let timing = true;
  for (const fn of GL_FNS) {
    const f = gl[fn];
    if (typeof f !== 'function') continue;
    // (arguments, not a list made for each call: these are called a thousand times a frame)
    mine[fn] = gl[fn] = function () {
      if (!timing) return f.apply(gl, arguments);
      const t = now();
      const r = f.apply(gl, arguments);
      const d = now() - t;
      const b = S.glBy[S.step] || (S.glBy[S.step] = { all: 0, calls: 0, ms: 0, max: 0, maxFn: '', n: 0, fns: {} });
      // (all of them together: how much of the step the page spent inside calls to the card)
      b.all += d;
      b.calls++;
      if (d > 2) {
        b.ms += d;
        b.n++;
        b.fns[fn] = (b.fns[fn] || 0) + d;
        if (d > b.max) {
          b.max = d;
          b.maxFn = fn;
        }
        if (d > 150) {
          S.glSlow.push([r0(t), fn, r0(d), S.step]);
          if (S.glSlow.length > 80) S.glSlow.splice(50, 1);
          S.dirty = true;
        }
      }
      return r;
    };
  }
  // (taken off: only where it is still this one - the game's own tools put theirs over a call for a moment, game/perf.js - and
  // one of these left under another's only passes the call on)
  unwrap = () => {
    timing = false;
    for (const fn in mine) if (gl[fn] === mine[fn]) delete gl[fn];
    unwrap = null;
  };
}

// ------------------------------------------------------------------ the report
function report() {
  if (S.devTemp) {
    try {
      const k = localStorage.getItem('sc5-device');
      if (k) {
        S.dev = k;
        S.devTemp = false;
      }
    } catch (e) {
      // (no storage: this load's own name)
    }
  }
  const by = {};
  for (const k in S.glBy) {
    const b = S.glBy[k];
    const top = Object.entries(b.fns)
      .sort((x, y) => y[1] - x[1])
      .slice(0, 4)
      .map(([f, ms]) => `${f} ${r0(ms)}`);
    by[k] = { all: r0(b.all), calls: b.calls, ms: r0(b.ms), n: b.n, max: r0(b.max), maxFn: b.maxFn, top };
  }
  return {
    v: 1,
    build: S.build,
    dev: S.dev,
    sess: S.sess,
    started: S.started,
    updated: new Date().toISOString(),
    host: location.host,
    framed: W.top !== W,
    deep,
    done: S.done,
    now: { step: S.step, pct: +S.pct.toFixed(3), inStep: r0(now() - S.stepAt), total: r0(now()) },
    device: S.device,
    prev: S.prev,
    steps: S.steps,
    events: S.events,
    gaps: S.gaps.map((g) => [g.at, g.ms, g.step, machineGap(g.w0, g.w1)]),
    helper: workerOk,
    screen: S.screen,
    bar: S.bar,
    card: S.card,
    cardBy: Object.fromEntries(Object.entries(S.cardBy).map(([k, c]) => [k, [c.n, r0(c.ms / Math.max(1, c.n)), r0(c.max)]])),
    progs: S.progs,
    gl: by,
    glSlow: S.glSlow,
    heap: S.heap,
    ctxLost: S.ctxLost,
    seen: S.seen,
    hidden: document.hidden,
    play: S.play,
    errors: S.errors,
  };
}

// one write at a time; another asked for meanwhile goes right after it
async function write() {
  S.dirty = false;
  S.lastWrite = now();
  if (!S.ref) return;
  if (S.writing) {
    S.again = true;
    return;
  }
  S.writing = true;
  try {
    await S.ref.set(report());
    S.status = 'on';
  } catch (e) {
    const code = (e && e.code) || 'unavailable';
    S.status = code;
    // (for good: this view may not keep them; a passing trouble: tried again with the next tick)
    if (code !== 'unavailable' && code !== 'resource_exhausted') S.ref = null;
    else S.dirty = true;
  }
  S.writing = false;
  if (S.again && S.ref) {
    S.again = false;
    write();
  }
}

if (hasStore) {
  // (the store answers a moment after the page starts - or never, where this view cannot have it)
  W.claude
    .use('db')
    .then((db) => {
      if (!db) {
        S.status = 'none';
        return;
      }
      S.db = db;
      S.ref = db.collection('load').doc(`${S.dev}_${S.sess}`);
      write();
    })
    .catch(() => {
      S.status = 'none';
    });
}

if (W) {
  W.addEventListener('error', (e) => {
    if (S.errors.length < 6) S.errors.push([r0(now()), String((e.error && (e.error.stack || e.error.message)) || e.message || 'error').slice(0, 300), S.step]);
    S.dirty = true;
  });
  W.addEventListener('unhandledrejection', (e) => {
    if (S.errors.length < 6) S.errors.push([r0(now()), String((e.reason && (e.reason.stack || e.reason.message)) || e.reason || 'rejection').slice(0, 300), S.step]);
    S.dirty = true;
  });
  // (the page put away or closed: what there is, at once)
  document.addEventListener('visibilitychange', () => {
    if (S.seen.length < 40) S.seen.push([r0(now()), document.hidden ? 0 : 1]);
    S.dirty = true;
    if (document.hidden) {
      crumb();
      write();
    }
  });
  W.addEventListener('pagehide', () => {
    crumb();
    write();
  });
  // (the first press of the start button: from here the frames themselves are watched for half a minute)
  document.addEventListener(
    'click',
    (e) => {
      const b = e.target && e.target.closest ? e.target.closest('#start-btn, #continue-btn') : null;
      if (!b || b.disabled || S.events.pressed !== undefined || S.events.pressedEarly !== undefined) return;
      // (pressed before the game can run - the title stays until it can, main.js holdEarly: the load goes on, and the play is
      // watched from when it goes in, ready below)
      if (!S.done) {
        event('pressedEarly');
        return;
      }
      event('pressed');
      phase('play');
      watchFrames();
    },
    true
  );
}

function mark(name) {
  if (S.events[name] === undefined) S.events[name] = r0(now());
}

// the frames after the press: how they came for the first half minute (the browser's own frame clock - whatever is drawn)
function watchFrames() {
  const P = (S.play = { n: 0, worst: 0, over100: 0, over500: [], p50: 0, s: 0 });
  const t0 = now();
  let last = t0;
  const ms = [];
  let wrote = 0;
  const f = () => {
    const t = now();
    const d = t - last;
    last = t;
    P.n++;
    ms.push(d);
    if (d > P.worst) P.worst = r0(d);
    if (d > 100) P.over100++;
    if (d > 500 && P.over500.length < 12) P.over500.push([r0(t - t0 - d), r0(d)]);
    const el = t - t0;
    P.s = r0(el / 1000);
    if (el > wrote + 10000 || el > 30000) {
      wrote = el;
      const sorted = ms.slice().sort((a, b) => a - b);
      P.p50 = +sorted[sorted.length >> 1].toFixed(1);
      P.p95 = +sorted[Math.floor(sorted.length * 0.95)].toFixed(1);
      S.dirty = true;
      write();
    }
    if (el < 30000) requestAnimationFrame(f);
    else {
      // (the game is in play: no more of this - the card's calls as they were, no clocks, no helper; the last word written)
      if (unwrap) unwrap();
      S.stopProgs = true;
      clearInterval(ticker);
      if (helper) helper.terminate();
      write();
    }
  };
  requestAnimationFrame(f);
}

// (after the bar is done the load's steps go on - the first draws behind the title, the title itself, the play: named here)
function phase(name) {
  S.locked = true;
  S.step = name;
  S.stepAt = now();
  crumb();
  write();
}

function event(name, data) {
  mark(name);
  if (data !== undefined) S.events[name + ':'] = data;
  crumb();
  write();
}

export const LL = {
  state: S,
  // (main.js progress: the step the load is in, and how far the bar is)
  at(step, pct) {
    S.pct = pct || 0;
    if (S.locked || step === S.step) return;
    S.step = step;
    S.stepAt = now();
    crumb();
    write();
  },
  // (main.js mark: a step done - its name, its ms, and what main.js counted in it)
  mark(row) {
    S.steps.push(row.slice());
    S.dirty = true;
  },
  event,
  phase,
  // (main.js: the renderer made - what card this is, and its calls timed from here)
  renderer(renderer) {
    S.renderer = renderer;
    try {
      const gl = renderer.getContext();
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      S.device = {
        gpu: dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '',
        ua: navigator.userAgent,
        cores: navigator.hardwareConcurrency || 0,
        memory: navigator.deviceMemory || 0,
        screen: `${screen.width}x${screen.height}`,
        dpr: W.devicePixelRatio || 1,
        view: `${W.innerWidth}x${W.innerHeight}`,
        touch: 'ontouchstart' in W || navigator.maxTouchPoints > 0,
        lang: document.documentElement.lang || '',
        parallel: !!gl.getExtension('KHR_parallel_shader_compile'),
      };
      renderer.domElement.addEventListener('webglcontextlost', () => {
        S.ctxLost = r0(now());
        write();
      });
      // (the card's lag: only where the report can be read, and only a card that can be asked - WebGL 2)
      if (deep && typeof gl.fenceSync === 'function') {
        raw = { fenceSync: gl.fenceSync, getSyncParameter: gl.getSyncParameter, deleteSync: gl.deleteSync, flush: gl.flush };
        S.gl = gl;
      }
      if (deep) wrapGl(gl);
      try {
        const fp = performance.getEntriesByType('paint').find((x) => x.name === 'first-contentful-paint');
        if (fp) S.events.firstPaint = r0(fp.startTime);
      } catch (e2) {
        // (no such list here)
      }
    } catch (e) {
      S.device = { gpu: '', err: String(e && e.message) };
    }
    write();
  },
  // (main.js run's end: the game can be played - the load is done)
  ready() {
    S.done = true;
    heap('ready');
    event('ready');
    // (pressed while it loaded: the game goes in now, main.js letIn)
    if (S.events.pressedEarly !== undefined && S.events.pressed === undefined) {
      event('pressed');
      phase('play');
      watchFrames();
    } else if (S.events.pressed === undefined) phase('title');
  },
  error(err) {
    if (S.errors.length < 6) S.errors.push([r0(now()), String((err && (err.stack || err.message)) || err).slice(0, 300), S.step]);
    write();
  },
  report,
};
if (W) W.__loadlog = LL;
