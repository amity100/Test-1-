// (R39: the load's own report from the device - first, so that it is there from the page's first moment: core/loadlog.js)
import { LL } from './core/loadlog.js';
import * as THREE from 'three';
import { shared, pens, mergeMoving, tier } from './render/materials.js';
import { Settings } from './core/settings.js';
import { Pipeline } from './render/pipeline.js';
import { buildAtlas } from './render/atlas.js';
import { buildCity } from './world/city.js';
import { Mainland } from './world/mainland/index.js';
import { Interiors } from './world/interiors.js';
import { buildGarages } from './world/garages.js';
import { buildStation } from './world/station.js';
import { buildRoofs } from './world/roofs.js';
import { buildPanes } from './world/glass.js';
import { Game } from './game/game.js';
import { prebuildFolkBodies } from './render/folkshapes.js';
import { FOLK, FOLK_PHONE } from './render/folkspec.js';
import { isTouchDevice, GFX } from './core/util.js';
import { initLod } from './render/lod.js';
import { warmPortraitMaps, portraitStandIn } from './render/portrait.js';
import { initProvoke } from './render/provoke.js';
import { cacheUniformArrays } from './render/glcache.js';
import { readMemo } from './render/depthtrial.js';
import { BUILD } from './game/telemetry.js';
import { setupAdmin } from './ui/admin.js';
import { setupStartLang, applyStartLang } from './ui/startlang.js';

// (the game's own folder, v5/ - for its pictures, sounds and data, wherever the code is loaded from:
// these modules one by one, or all of them in one file next to this one - tools/publish-pages.sh)
window.__gameBase = new URL('../', import.meta.url).href;
import { browserName } from './game/perf.js';

import { tr } from './core/lang.js';
// עיר השרבוטים: the first boulevard on the water at sunset, and the whole city around it, drawn
// with coloured pens. Everything you draw becomes real.

const params = new URLSearchParams(location.search);
// (ROADMAP 19.4, the owner's word: "a link that runs the performance test by itself, without entering the game")
// ?perftest: straight into the city - no title page to press, no opening film - and the test route (game/perf.js
// autoBench) begins by itself a few seconds after. With ?newgfx=1, on the parts of the phone's way of drawing
// that are being tried. (?perftest=quick: a few seconds of each part - for trying the link itself)
if (params.has('perftest')) {
  if (!params.has('autostart')) params.set('autostart', '1');
  if (!params.has('prologue')) params.set('prologue', '0');
}

function fatal(err) {
  // (R36: the page is going - loading again in the other language - and its graphics let go: nothing broke)
  if (window.__releasing) return;
  LL.error(err);
  const el = document.getElementById('fatal');
  el.classList.remove('hidden');
  el.textContent = tr('אופס, משהו נשבר:\n', 'Oops, something broke:\n') + (err && (err.stack || err.message) ? err.stack || err.message : String(err));
  console.error(err);
}
window.addEventListener('error', (e) => {
  if (e.error) fatal(e.error);
});
window.addEventListener('unhandledrejection', (e) => fatal(e.reason));

// (how long each step of getting ready takes: logged together when the game is ready - the load's
// own numbers, to see where its time goes on any computer)
// (the first: the page's code itself, every module of it, fetched and read - from the page's start
// until this one runs)
const loadT = [['modules', Math.round(performance.now())]];
let loadAt = performance.now();
// (R35) and how long each step waited for the graphics card itself (gpuBreath): [step, ms, waited ms, longest wait, waits that ran
// out at a second] - the real card's own numbers, on F3 (game/perf.js loadLine)
const gpuW = { ms: 0, max: 0, capped: 0 };
function mark(name) {
  const now = performance.now();
  const row = [name, Math.round(now - loadAt)];
  if (gpuW.ms) row.push(Math.round(gpuW.ms), Math.round(gpuW.max), gpuW.capped);
  loadT.push(row);
  LL.mark(row);
  gpuW.ms = gpuW.max = gpuW.capped = 0;
  loadAt = now;
}

function setStatus(t) {
  const el = document.getElementById('load-status');
  if (el) el.textContent = t;
  // (and the loading screen's line under its bar, index.html #loader)
  const ld = document.getElementById('ld-status');
  if (ld && t) ld.textContent = t;
}

// (v5, ROADMAP 18.9) how far the load has got, 0..1 - the loading screen's bar (index.html #loading):
// each step its share of the whole, as long as they take on a computer; within a step, by its parts
// (R36, the owner: "the loading sticks". Counted here: the upload to the card is the longest step of all - 28 to 66 s of a load of
// 60 to 130 - and it had 3% of the bar: the bar stood at 41-43% for most of a minute, a load that looked stopped. Now each step its
// share as counted)
// (R39: those counts were the test machine's of that week - its "upload" was half a minute, and in the next week's half a second. No
// one machine's counts are another's: the city is the processor's work, the upload and the shaders the card's. So the shares are
// this device's own - how long each step took the last time it loaded the game to its end (kept in the browser's storage, keepShares
// below); the first time, a guess: the processor's steps as counted, and room for the card's)
// (R41: and on Direct3D the city's first draws, a shader at a time, before the title: draws - run, below)
const GUESS = { fonts: 0.02, city: 0.34, mainland: 0.01, upload: 0.06, shadow: 0.12, people: 0.08, nav: 0.01, pens: 0.02, init: 0.13, pictures: 0.07, shaders: 0.14, draws: 0.3 };
const ORDER = Object.keys(GUESS);
const SHARE = {};
const SHARE_KEY = 'sc5-loadshare';
let lastMs = null;
try {
  const last = JSON.parse(localStorage.getItem(SHARE_KEY) || 'null');
  if (last && last.v === 1 && last.ms) lastMs = last.ms;
} catch (e) {
  // (no storage, or not ours: the guess)
}
// (stepped: the shaders and the first draws before the title, the bar showing them - Direct3D's, boot)
function fitShares(stepped) {
  Object.assign(SHARE, GUESS);
  if (lastMs) {
    let sum = 0;
    let ok = true;
    for (const k of ORDER) {
      const v = lastMs[k];
      if (typeof v !== 'number' || !(v >= 0) || !isFinite(v)) ok = false;
      else sum += v;
    }
    // (no step less than a hundredth of the bar: it is seen to pass)
    if (ok && sum > 2000) {
      let all = 0;
      for (const k of ORDER) all += SHARE[k] = Math.max(0.01, lastMs[k] / sum);
      for (const k of ORDER) SHARE[k] /= all;
    }
  }
  // (the shaders are made behind the title, the bar already gone: not a part of it - but where the game starts by itself, the tools')
  if (!(params.has('test') || params.has('autostart') || stepped)) SHARE.shaders = 0;
  if (!stepped) SHARE.draws = 0;
  let all = 0;
  for (const k of ORDER) all += SHARE[k];
  for (const k of ORDER) SHARE[k] /= all;
}
fitShares(false);
let progStep = 'fonts';
let progIn = 0;
// (how long each step took, this load: the next load's shares)
const stepMs = {};
let stepAt = performance.now();
// (a page not in front is slowed by the browser itself: such a load's times are not the device's)
let loadHidden = typeof document !== 'undefined' && document.hidden;
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) loadHidden = true;
  });
}
let sharesKept = false;
function keepShares() {
  if (sharesKept) return;
  sharesKept = true;
  const now = performance.now();
  stepMs[progStep] = (stepMs[progStep] || 0) + now - stepAt;
  if (loadHidden) return;
  try {
    const ms = {};
    for (const k of ORDER) ms[k] = Math.round(stepMs[k] || 0);
    localStorage.setItem(SHARE_KEY, JSON.stringify({ v: 1, ms }));
  } catch (e) {
    // (no storage: the guess again next time)
  }
}
function progress(step, within = 0) {
  if (step && step !== progStep) {
    const now = performance.now();
    if (!sharesKept) stepMs[progStep] = (stepMs[progStep] || 0) + now - stepAt;
    stepAt = now;
    progStep = step;
  }
  // (R36: for the loading screen's "still working" line, index.html)
  window.__loadStep = progStep;
  window.__loadWait = gpuW.ms > 500 ? `gpu ${(gpuW.ms / 1000).toFixed(1)}s/${gpuW.capped}` : '';
  progIn = Math.max(0, Math.min(1, within));
  let p = 0;
  for (const k of ORDER) {
    if (k === progStep) {
      p += SHARE[k] * progIn;
      break;
    }
    p += SHARE[k];
  }
  if (window.__loadProgress) window.__loadProgress(Math.min(1, p));
  LL.at(progStep, Math.min(1, p));
}

// (v5, ROADMAP 18.9) a breath for the page while it loads: after some 40 ms of work, the thread given
// back for a moment - the loading screen moves, the computer under it is not held up. Called between
// the parts of a long step (world/city.js, render/folkshapes.js): null when it is not yet time
let breathAt = performance.now();
let breathN = 0;
// (R41) when the page was last drawn. A page that is not shown and yet not "hidden" - its panel closed in the app, another of the
// app's views in front - gets no frames, and its timers are held to about one a second (the owner's third load: no frame for 97 s
// from the 13th second, every timer late by 750 ms, document.hidden false all along). Three seconds with no frame: treated as hidden
// - the waits by a message (breathe, pause, gpuSettle). A second with none is a shader being made on Direct3D, the page seen
let frameAt = performance.now();
if (typeof requestAnimationFrame === 'function') {
  const drawn = () => {
    frameAt = performance.now();
    requestAnimationFrame(drawn);
  };
  requestAnimationFrame(drawn);
}
const unseen = () => document.hidden || performance.now() - frameAt > 3000;
function breathe(label) {
  breathN++;
  const now = performance.now();
  if (now - breathAt < 40) return null;
  // (what still held the page long, before this breath: the test route reads it)
  if (now - breathAt > 250) (window.__slowBreaths = window.__slowBreaths || []).push([label, Math.round(now - breathAt)]);
  if (label === 'block' || label === 'ground' || label === 'boulevard' || label === 'blocks' || label === 'ocean' || label === 'streets' || label === 'extra' || label === 'hills' || label === 'towers' || label === 'landmarks' || label === 'north' || label === 'pens' || label === 'meshes' || label === 'rooms') progress('city', Math.min(0.98, breathN / 30));
  // (R28, the loading shorter: a breath by a message, not by a timer - a timer inside a timer waits 4 ms at the least, some 25
  // times a second of the loading; every eighth by the timer still, for what only timers let through)
  return new Promise((r) => {
    const done = () => {
      breathAt = performance.now();
      r();
    };
    // (R39: and by a message alone while the page is not in front - pause, below. R41: nor shown - unseen, above)
    if (!breathPort || (breathN % 8 === 0 && !unseen())) setTimeout(done, 0);
    else {
      breathQ.push(done);
      breathPort.postMessage(0);
    }
  });
}
const breathQ = [];
let breathPort = null;
try {
  const ch = new MessageChannel();
  ch.port1.onmessage = () => {
    const d = breathQ.shift();
    if (d) d();
  };
  breathPort = ch.port2;
} catch (e) {
  breathPort = null;
}

// (v5, ROADMAP 18.9) the city's meshes sent up to the graphics card a few at a time, before anything
// needs them all at once (the sun's view of the whole city, next): each drawn once, alone, by a
// stand-in sharing its geometry into a speck of a picture - its buffers up on the card - some 16 MB
// a breath. All at once they held the card, and the computer with it, for seconds
// (R34: what it draws with - made before the city's pens are asked for, so that its shader is first in the card's line)
function uploadKit() {
  return { rt: new THREE.WebGLRenderTarget(4, 4), sc: new THREE.Scene(), basic: new THREE.MeshBasicMaterial(), cam: new THREE.OrthographicCamera(-1e6, 1e6, 1e6, -1e6, -1e6, 1e6) };
}

// (R39, the owner: "it still sticks in the middle of the loading". A computer's graphics card makes shaders alongside the page
// (Chrome on Direct3D: KHR_parallel_shader_compile - the owner's computer has it; the test browser's software card never had, so
// nothing here ever showed it): a shader asked for is not made yet, and the first draw with it - or the first question about it
// - holds the whole page, and in Chrome every page's picture, until it is. With the extension put on for the test browser
// (tools/perf/shaderwait.mjs), three places in the load did just that: the city's upload (its plain pen), the sun's view of the
// whole city (two of the sun's pens - "The sun is setting over the city…", the middle of the bar), and the first frame behind the
// title (two more, asked for but never waited for). Now each waits here first - a question that does not wait, asked again
// every 40 ms, the page alive and the bar saying so. only: just these shaders; none given: every one asked for so far.
// Where the card makes a shader as it is asked (no extension) there is nothing to wait for. Returns the ms waited)
async function pensMade(renderer, only = null, onWait = null) {
  if (!renderer.extensions.has('KHR_parallel_shader_compile')) return 0;
  const t0 = performance.now();
  for (;;) {
    const L = only || renderer.info.programs || [];
    let left = 0;
    for (const p of L) if (p && !p.isReady()) left++;
    const waited = performance.now() - t0;
    // (never more than two minutes: then what draws next makes what is left, as before)
    if (!left || waited > 120000) return waited;
    if (onWait) onWait(L.length - left, L.length, waited);
    await new Promise((r) => setTimeout(r, 40));
  }
}

async function uploadGradually(renderer, group, step, kit = uploadKit()) {
  const list = [];
  group.traverse((o) => {
    if ((o.isMesh || o.isLineSegments || o.isPoints) && o.geometry && o.geometry.attributes && o.geometry.attributes.position) list.push(o);
  });
  const { rt, sc, basic, cam } = kit;
  const keep = renderer.getRenderTarget();
  // (drawn with none of their points: three.js sends a shape's buffers up as it is put in the
  // picture, before it looks how many of its points to draw - so the card is given the buffers and
  // nothing to draw with them)
  const bytes = (g) => {
    let n = g.index ? g.index.array.byteLength : 0;
    for (const k in g.attributes) n += g.attributes[k].array ? g.attributes[k].array.byteLength : 0;
    return n;
  };
  const seen = new Set();
  let budget = 0;
  let held = [];
  for (let i = 0; i < list.length; i++) {
    const g = list[i].geometry;
    if (!seen.has(g)) {
      seen.add(g);
      const stand = new THREE.Mesh(g, basic);
      stand.frustumCulled = false;
      sc.add(stand);
      held.push([g, g.drawRange.start, g.drawRange.count]);
      g.setDrawRange(0, 0);
      budget += bytes(g);
    }
    // (R35: 8 MB a go, not 16 - counted, a go then reached 32 MB, sent while the card's whole picture waited)
    if (budget > 8e6 || i === list.length - 1) {
      try {
        renderer.setRenderTarget(rt);
        renderer.render(sc, cam);
      } catch (e) {
        // (whatever could not go up now goes up when it is first drawn, as before)
      }
      for (const [hg, a, n] of held) hg.setDrawRange(a, n);
      held = [];
      renderer.setRenderTarget(keep);
      sc.clear();
      budget = 0;
      progress(step, (i + 1) / list.length);
      // (R36: a plain breath - these parts draw nothing, and waiting for the card after each added a quarter second of nothing to
      // each of some thirty, here; they are kept small, 8 MB)
      await pause(0);
    }
  }
  rt.dispose();
  basic.dispose();
}

async function loadFonts() {
  if (!document.fonts || !document.fonts.load) return;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    await Promise.race([
      Promise.all([
        document.fonts.load('40px "Gveret Levin"', 'אבג'),
        document.fonts.load('700 40px "Rubik"', 'אבג'),
        document.fonts.load('400 20px "Rubik"', 'אבג'),
        document.fonts.load('40px "Permanent Marker"', 'ABC'),
        // (the ads in the city are English: the Latin letters of Rubik too)
        document.fonts.load('800 40px "Rubik"', 'ABC'),
        document.fonts.load('600 40px "Rubik"', 'ABC'),
        document.fonts.load('400 40px "Rubik"', 'ABC'),
        document.fonts.load('700 40px "Caveat"', 'ABC'),
        // (ROADMAP 13.2: BAYVIEW MALL's boards, the couture houses' letters)
        document.fonts.load('600 40px "Cinzel"', 'ABC'),
        document.fonts.load('700 40px "Cinzel"', 'ABC'),
        document.fonts.load('500 40px "Rubik"', 'ABC'),
      ]),
      wait(4000),
    ]);
  } catch (e) {
    // fonts are optional
  }
}

// (R39) A pause in the load that the browser cannot stretch. A page that is not in front - another tab chosen, the window covered
// or put away - has its timers held to one a second (Chrome and the others, to save the battery), and the load has hundreds of
// them: a breath after each part of the city, of the upload, of the shaders. Seconds became minutes - a load that looked stopped
// in its middle to whoever came back to it. While the page is hidden the pause is a message instead, which is not held; seen, a
// timer as before
function pause(ms = 0) {
  return new Promise((r) => {
    if (breathPort && unseen()) {
      breathQ.push(r);
      breathPort.postMessage(0);
    } else setTimeout(r, ms);
  });
}
const frame = () => pause(10);
// (R35) a breath that waits for the graphics card itself: a task's end is only where its work was handed over - five parts handed over
// in 60 ms reach the card all at once all the same.
// (R36, the owner: "the loading sticks, and it is slow". R35 waited for the card to finish each part before the next was even made:
// the page and the card took turns, each idle while the other worked - the upload here went from 28 to 66 s. Now one part waits only
// for the part before it: the card always has the next one in hand, and never more than two at once. At most a quarter of a second)
let gpuGL = null;
let gpuPrev = null;
async function gpuBreath(gap = 10) {
  const gl = gpuGL;
  if (gl && gl.fenceSync) {
    try {
      const s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const prev = gpuPrev;
      gpuPrev = s;
      if (prev) {
        const t0 = performance.now();
        for (;;) {
          if (gl.clientWaitSync(prev, 0, 0) !== gl.TIMEOUT_EXPIRED) break;
          if (performance.now() - t0 > 250) {
            gpuW.capped++;
            break;
          }
          await pause(2);
        }
        const w = performance.now() - t0;
        gpuW.ms += w;
        gpuW.max = Math.max(gpuW.max, w);
        gl.deleteSync(prev);
      }
    } catch (e) {
      // (as before: the timer alone)
    }
  }
  await pause(gap);
}

// (R41) a breath that waits for the graphics card to finish everything it was given, however long that is, and then for the page to be
// drawn once: on Direct3D a shader is made again, in the card's own thread, the first time it draws into several pictures at once -
// a second on the owner's computer, the whole computer's picture waiting - and a next one handed over meanwhile holds it on, the
// loading page never drawn between (run, below)
async function gpuSettle(max = 15000) {
  const gl = gpuGL;
  if (gl && gl.fenceSync) {
    try {
      if (gpuPrev) {
        gl.deleteSync(gpuPrev);
        gpuPrev = null;
      }
      const s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const t0 = performance.now();
      while (gl.clientWaitSync(s, 0, 0) === gl.TIMEOUT_EXPIRED && performance.now() - t0 < max) await pause(4);
      const w = performance.now() - t0;
      gpuW.ms += w;
      gpuW.max = Math.max(gpuW.max, w);
      gl.deleteSync(s);
    } catch (e) {
      // (the timer alone)
    }
  }
  // (not shown: no frame to wait for, and the timer below held to a second - each of the thirty steps two seconds instead of one)
  if (unseen()) return pause(0);
  await new Promise((r) => {
    let done = false;
    const go = () => {
      if (done) return;
      done = true;
      r();
    };
    requestAnimationFrame(go);
    setTimeout(go, 120);
  });
}

async function boot() {
  const touch = isTouchDevice();
  if (touch) document.body.classList.add('touch');
  // (ROADMAP 19.2, a phone's: the people's lighter shapes, made beforehand - render/lod.js: asked for now, awaited
  // before the game builds its people)
  const lodReady = GFX.folkLod ? initLod() : null;
  // (round 16: the start screen's language choice, and its words in it - ui/startlang.js)
  setupStartLang();
  setStatus(tr('מחדדים את העטים…', 'Sharpening the pens…'));
  progress('fonts', 0.2);
  await loadFonts();
  progress('city', 0);

  const low = touch || params.has('low');
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: params.has('test') });
  gpuGL = renderer.getContext();
  // (R39: what card this is, into the load's report - and, where the report can be read, its calls timed: core/loadlog.js)
  LL.renderer(renderer);
  // (R36: a graphics card lost while loading - said on the loading screen, index.html; not when the page lets it go itself)
  renderer.domElement.addEventListener('webglcontextlost', () => {
    if (!window.__releasing) window.__glLost = true;
  });
  // (R36: before the page loads again in another language, what this one gave the graphics card let go at once - ui/startlang.js)
  window.__releaseGpu = () => {
    window.__releasing = true;
    try {
      renderer.dispose();
    } catch (e) {
      // (the context goes all the same, below)
    }
    const ext = gpuGL && gpuGL.getExtension('WEBGL_lose_context');
    if (ext) ext.loseContext();
  };
  // the screen at (up to) twice its CSS pixels; the drawing itself is made at its own scale of
  // that and brought up sharp (see Pipeline.scale), so a phone shows crisp lines
  const pr = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(pr);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setClearColor(0x000000, 0);
  document.getElementById('viewport').appendChild(renderer.domElement);
  shared.uQuality.value = low ? 0 : 1;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(touch ? 62 : 55, window.innerWidth / window.innerHeight, 0.1, 3000);
  camera.rotation.order = 'YXZ';
  const pipe = new Pipeline(renderer, scene, camera, { low });
  // drawing pixels per CSS pixel: 1.75 on a phone, 1.5 on a computer (less if the screen has less)
  // (R28, the owner on his phone: "everything looks so blurred, most of all far away - grainy, in bits". The light version drew
  // at 1.45 and the steady pace brought it down to 1.2 of a CSS pixel on a screen of 2.6: now 1.75 as before the light version,
  // and never under 1.65 - a slow moment is not paid for with the sharpness any more (the owner: "don't take from the sharpness, take from
  // something else"). ?pr=1.45: as it was)
  // (R30, the owner: "make the phone run smoothly - lower what is needed, a little less quality is fine": counted on his phone's
  // reports, the drawing pass is paid by the pixel, and the steady pace had almost no room - from 1.75 down to 1.65 of a CSS pixel,
  // then a slower beat. So a phone starts at 1.5, climbs back to 1.75 by itself when its frames have time to spare, and comes down to
  // 1.2 in a heavy moment and never under it, the steady pace's deeper steps or not (before, those went further down and it was
  // grainy far away). tools/pace-sim.mjs owner30lo: a device like his phone's reports holds a steady 30 there. ?phone28: as it was)
  const p28 = params.has('phone28');
  // (R31, the owner: "still nothing substantial, and at the start it sticks a lot - make a big change on the phone, lower the quality,
  // bring results": a phone starts at 1.25 drawing pixels a CSS pixel (half the pixels of 1.75), climbs to 1.5 with time to spare,
  // comes down to 1.0 at the very most; and its pens lighter, tier 3 (render/materials.js). ?phone30: R30's 1.5 / 1.75 / 1.2)
  const p30 = params.has('phone30');
  const pdeep = low && !p28 && !p30 && !params.has('pr');
  const want = params.has('pr') ? +params.get('pr') : low ? (p28 ? 1.75 : p30 ? 1.5 : 1.25) : 1.5;
  pipe.scale = Math.min(1, want / pr);
  // (the test route is drawn at this, whatever the resolution has come down to: game/perf.js)
  pipe.defaultScale = pipe.scale;
  // (never coarser than this: a drawing made at too few pixels turns to mush in the distance. v5,
  // ROADMAP 11.43: higher than it was - the game looks as it should all the time; what is least
  // seen is given up first, game.js applyDetail)
  pipe.minScale = Math.min(pipe.scale, low ? Math.max(0.6, (params.has('pr') ? 1.4 : p28 ? 1.65 : p30 ? 1.3 : 1.1) / pr) : 0.85);
  // (the steady pace, when it is chosen, may come down a little further on a computer: a weak
  // graphics card that cannot keep the beat otherwise; game/pace.js)
  // (round 22b, a phone: a steady 30 first - the drawing may come down a little further for a heavy
  // moment than the free pace's, as the big games' own dynamic resolution does, before the beat would
  // come down to 20; sharpened as it does, game/pace.js, render/pipeline.js)
  pipe.minScaleSteady = low ? Math.min(pipe.scale, Math.max(0.45, (params.has('pr') ? 1.2 : p28 ? 1.65 : p30 ? 1.2 : 1.0) / pr)) : Math.min(pipe.scale, 0.8);
  // (R30: and never under it, the steady pace's deeper steps or not - game/pace.js floorLo)
  if (low && !p28 && !params.has('pr')) pipe.minScaleHard = pipe.minScaleSteady;
  // which graphics card draws (where the browser tells): none, in software (SwiftShader, llvmpipe,
  // the basic render driver), and every frame takes seconds
  const gl0 = renderer.getContext();
  // (11.5) the surfaces' flat values from a triangle's first corner, where the browser lets the game
  // choose: on Windows that takes the geometry shader the browser put in front of every triangle
  // out of the drawing and the mirror (render/provoke.js; ?provokelast: as it was). And again if the
  // graphics context is lost and comes back
  initProvoke(gl0, params.has('provokelast'));
  // (v5, ROADMAP 11.39) the shared arrays sent to a shader only when they changed (render/glcache.js;
  // ?nouniformcache: as it was)
  if (!params.has('nouniformcache')) cacheUniformArrays(gl0);
  renderer.domElement.addEventListener('webglcontextrestored', () => initProvoke(renderer.getContext(), params.has('provokelast')));
  const dbg = gl0.getExtension('WEBGL_debug_renderer_info');
  pipe.gpuName = String((dbg && gl0.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) || gl0.getParameter(gl0.RENDERER) || '');
  pipe.software = /swiftshader|llvmpipe|softpipe|basic render|software rasterizer/i.test(pipe.gpuName);
  // (R41, the owner: "it still sticks in the middle of the loading". Their computer's own count (core/loadlog.js): Direct3D - Windows'
  // browsers draw WebGL through it - makes a shader once more, in the card's own thread with the whole computer's picture waiting,
  // the first time it draws into several pictures at once: the city's 40 pens a second each, in the first draws behind the title, 30
  // and 12 s of a picture standing still; and 32 more for the other way of drawing, 18 s more. On Direct3D now: the other way not
  // made (pensKnown, below), the pens' twins not made (solid, below), and the first draws a shader at a time before the title, the
  // loading bar moving between (stepped: run). ?d3d=1 / ?d3d=0: as if it were, or were not, Direct3D; ?nostep: the draws as before)
  pipe.d3d = params.get('d3d') === '1' || (params.get('d3d') !== '0' && /direct3d|\bd3d(9|1[01])\b/i.test(pipe.gpuName));
  // (?stepped: under the tools too - test, autostart - for the pictures of the city drawn this way: tools/lookcam.mjs)
  const stepped = pipe.d3d && !params.has('nostep') && !params.has('wholepreroll') && (params.has('stepped') || (!params.has('test') && !params.has('autostart')));
  if (stepped) fitShares(true);
  // (and the device's report says which way it went: core/loadlog.js)
  if (pipe.d3d) LL.event(stepped ? 'stepped' : 'd3d');
  if (pipe.software) {
    const note = document.getElementById('gpu-note');
    note.textContent = tr('הדפדפן מצייר את המשחק בלי כרטיס המסך, ולכן הוא איטי מאוד. כדי שירוץ חלק מדליקים בהגדרות של הדפדפן את "האצת החומרה" (בכרום: הגדרות ← מערכת), ופותחים את הדפדפן מחדש.', 'Your browser is drawing the game without the graphics card, so it is very slow. To make it run smoothly, turn on "hardware acceleration" in the browser\'s settings (in Chrome: Settings → System) and restart the browser.');
    note.classList.remove('hidden');
    const ldNote = document.getElementById('ld-note');
    if (ldNote) {
      ldNote.textContent = note.textContent;
      ldNote.classList.remove('hidden');
    }
  }
  // (R30: a phone climbs back no higher than its old sharpness, 1.75 of a CSS pixel - the pictures are made for the most it may be)
  pipe.maxScale = low && !p28 && !params.has('pr') ? Math.min(1, Math.max(pipe.scale, (p30 ? 1.75 : 1.5) / pr)) : 1;
  // (R30: a computer's resolution steps without making the drawing's pictures anew - render/pipeline.js freeCorner. Off unless asked
  // for, ?freecorner: in 150 s of the real loop here the resolution never stepped, so it answers nothing seen yet, and the computer's
  // picture stays exactly as it was)
  if (!low && params.has('freecorner')) {
    pipe.freeCorner = true;
    pipe.cornerBase = pipe.scale;
  }
  if (params.has('taafrac')) pipe.taaFrac = Math.min(1, Math.max(0.4, +params.get('taafrac') || 0.67));
  // (the steady pace begins from these, game/pace.js)
  pipe.defaultTaaFrac = pipe.taaFrac;
  if (params.has('norefl')) pipe.reflections = false;
  if (params.has('mirrorpens')) pipe.mirrorPlain = false;
  if (params.has('depth') || params.has('nodepth')) {
    pipe.depthFirst = params.has('depth');
    pipe.depthFixed = true;
  }
  // (11.5) what trying the ways in play chose here before, in this build of the game and this
  // browser: kept, and not tried again (render/depthtrial.js readMemo). ?trials: tried again
  // (ROADMAP 19.7: without the browser's version - each update of the browser forgot what was tried, and it began again the slow way)
  const trialDev = `${pipe.gpuName}|${browserName().replace(/\s+[\d.]+$/, '')}`;
  const memo = params.has('trials') ? null : readMemo(BUILD, trialDev);
  pipe.trialMemo = { build: BUILD, dev: trialDev, kept: memo };
  const memoOf = (k) => (memo && typeof memo[k] === 'boolean' ? memo[k] : null);
  if (!pipe.depthFixed && memoOf('depth') !== null) {
    pipe.depthFirst = memoOf('depth');
    pipe.depthFixed = true;
  }
  // (the mirror under the street every frame; a phone every other one, as it always was)
  // (R28: a phone's tier - the six nearest lamps, the sun's shadow in one tap: render/materials.js tier)
  tier.on = GFX.phone && !params.has('notier') && !params.has('oldgfx');
  tier.deep = tier.on && pdeep;
  pipe.reflEvery = low ? 2 : 1;
  pipe.reflEveryDefault = pipe.reflEvery;
  shared.uPR.value = pipe.pixelsPerCss;
  // (ROADMAP 11.4) the drawing in two passes - the surfaces, then the pens over the whole picture,
  // once a pixel - on a computer whose graphics card writes six pictures at once, in float
  // colours: as the player chose it (the settings: 'auto' tries it in play against the one pass,
  // render/depthtrial.js; 'two'; 'one', as it always was), decided before the city's pens are made.
  // ?pens=auto, two or one decides instead; ?pens=off: the pens' shaders exactly as they were
  // (11.5: a phone too - it begins in one pass, as it always was, and tries the two in play. Its
  // compiler keeps the pens' work far apart from the rest's there: on a Mali the surfaces' pass
  // spills nothing to memory and the pens' own pass little. Six pictures a pixel are much for a
  // phone's memory, so only the trial decides)
  {
    const pp = params.get('pens');
    pens.can = pipe.hdr && pp !== 'off' && gl0.getParameter(gl0.MAX_DRAW_BUFFERS) >= 6 && gl0.getParameter(gl0.MAX_COLOR_ATTACHMENTS) >= 6;
    const ways = ['auto', 'two', 'one'];
    const kept = new Settings().get('pens');
    const mode = ways.includes(pp) ? pp : ways.includes(kept) ? kept : 'auto';
    pipe.pensMode = pens.can ? mode : 'one';
    // (the two ways tried here before: the one kept, from the start - render/depthtrial.js)
    const was = memoOf('pens');
    if (pipe.pensMode === 'auto' && was !== null) pipe.pensKnown = true;
    // (R41: Direct3D - the way it begins in is the way it stays: the other way's 32 pens are not made behind the title, nor tried in play)
    if (pipe.d3d && pipe.pensMode === 'auto') pipe.pensKnown = true;
    // (ROADMAP 19.7, GFX.pens2: a phone begins in two passes - the owner's phone: the drawing 58 ms in two, 76 in one - and the trial
    // in play still decides on its own device)
    pipe.setPens(pipe.pensMode === 'two' || (pipe.pensMode === 'auto' && (was !== null ? was : !low || GFX.pens2)));
  }

  setStatus(tr('מציירים את העיר…', 'Drawing the city…'));
  await frame();
  const atlas = buildAtlas();
  const t0 = performance.now();
  // (not with ?classic: the service station on Flamingo Ave, ROADMAP 4.6; the police station on the
  // fountain plaza, ROADMAP 6.3; the roofs to climb onto, ROADMAP 5.1)
  const extra = (ctx) => {
    buildGarages(ctx);
    buildStation(ctx);
    buildRoofs(ctx);
    // (the shop windows' panes, last: ROADMAP 8.3)
    buildPanes(ctx);
  };
  mark('before city');
  // (the block 5th Street Garage stands on left empty for it: not in the lab, where the prologue's
  // pieces are not built - game/prologue/carpark.js)
  const vacate = !params.has('lab') && !window.SC_LAB;
  // (R34, the owner's word: "the computer must load much faster". On a computer whose card makes shaders alongside the page (Chrome
  // on Direct3D) the city's pens were asked for only once the whole city was built - ten seconds here - and then waited for. Now
  // asked for the moment their pens exist, before the first block: made while the city is built. ?latepens: as it was)
  // (and first of all the plain pen the city goes up to the card with - uploadGradually: first in the card's line)
  const up = uploadKit();
  try {
    const st = new THREE.Mesh(new THREE.BoxGeometry(), up.basic);
    up.sc.add(st);
    renderer.setRenderTarget(up.rt);
    renderer.compile(up.sc, up.cam);
    up.sc.clear();
  } catch (e) {
    // (no matter: as it was)
  }
  renderer.setRenderTarget(null);
  let cityProgs = [];
  const onMaterials = params.has('latepens') ? null : (M) => {
    const cat = penCatalog({ ctx: { M } }, pipe);
    if (!cat) return;
    scene.add(cat);
    try {
      cityProgs = pipe.precompile() || [];
    } finally {
      scene.remove(cat);
    }
  };
  const world = await buildCity(scene, params.has('classic') ? { low, breathe, onMaterials } : { low, extra, neonRows: 56, roofs: true, glass: true, fences: false, vacate, breathe, onMaterials });
  console.log('city built', Math.round(performance.now() - t0), 'ms', JSON.stringify(world.stats));
  mark('city');
  // (v5, ROADMAP 11.17) the mainland across the bay: built near you as you go (its far bodies
  // from the bake, world/mainland/far.json, when it is there)
  if (world.ctx.mainland) {
    let farData = null;
    try {
      const res = await fetch(new URL('js/world/mainland/far.json', window.__gameBase));
      if (res.ok) farData = await res.json();
    } catch (e) {
      farData = null;
    }
    world.mainland = new Mainland(world, { renderer, pipe, low, farData });
  }
  mark('mainland');
  progress('mainland', 1);
  // (v5, ROADMAP 11.18) what is on the shops' shelves, built near you (the island's rooms now, each
  // block's with it)
  world.interiors = new Interiors(world, { pipe, low, warm: world.mainland ? (m) => world.mainland.warm(m) : null });
  world.interiors.addAll(world.stockRecs);
  mark('interiors');
  // (R28, the loading shorter: the city's pens asked of the graphics card now, not after the city has gone up, the shadows and
  // the people are made - the card makes them alongside all that (where it can), and the wait for them at the end is that
  // much shorter. Asked for again later with the rest: the ones made now are there already)
  let earlyProgs = [];
  // (R34: the plain pen the city goes up to the graphics card with (uploadGradually) asked for first - where the card makes shaders
  // in a line, alongside the page (Chrome on Direct3D), it stood behind all the city's pens asked now, and the upload waited for
  // all of them, the page held: counted with a slow card's line, 7 seconds of nothing. First, it is ready at once)
  try {
    earlyProgs = [...cityProgs, ...(pipe.precompile() || [])];
  } catch (e) {
    earlyProgs = [];
  }
  mark('pens asked');

  // (ROADMAP 18.9: the city up on the graphics card a little at a time, first)
  setStatus(tr('מעלים את העיר…', 'Raising the city…'));
  // (R39: the upload's own plain pen made first - asked for before all the others, so it is the first the card makes)
  {
    const bp = renderer.properties.get(up.basic).currentProgram;
    const w = bp ? await pensMade(renderer, [bp]) : 0;
    if (w > 50) LL.event('wait_upload', Math.round(w));
  }
  await uploadGradually(renderer, world.group, 'upload', up);
  mark('upload');
  setStatus(tr('השמש שוקעת על העיר…', 'The sun is setting over the city…'));
  progress('shadow', 0.1);
  await frame();
  // the sun's view of the whole city, made once (the long evening shadows across every street)
  world.bakeShadows = () => pipe.bakeFarShadows(world.group, new THREE.Box3(new THREE.Vector3(-262, -1, -600), new THREE.Vector3(36, 95, 345)), low ? 2048 : 4096);
  // (R39: the sun's own pens made before its view draws with them - pensMade, above; the bar moves with them, and after half a
  // second of waiting the line under it counts them. Only those: every piece of the city drawn in its depth pen (pipeline.js
  // swapDepth). The city's other pens go on being made by the card alongside the next steps, as before - waiting for them all
  // here would have the page stand idle for what used to be made meanwhile)
  {
    const said = tr('השמש שוקעת על העיר…', 'The sun is setting over the city…');
    const depth = new Set();
    world.group.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      const u = o.material.userData || {};
      // (as swapDepth has them: left out of the sun's view, drawn in their depth pen - or, with none, in their own)
      if (u.depth === null || o.userData.noShadow || o.userData.indoor) return;
      depth.add(u.depth || o.material);
    });
    const sunPens = [];
    for (const d of depth) {
      const pr = renderer.properties.get(d).programs;
      if (pr) for (const p of pr.values()) sunPens.push(p);
    }
    const w = await pensMade(renderer, sunPens, (made, n, ms) => {
      progress('shadow', 0.1 + (0.4 * made) / Math.max(1, n));
      if (ms > 500) setStatus(tr(`מכינים את העטים… ${made}/${n}`, `Getting the pens ready… ${made}/${n}`));
    });
    if (w > 500) setStatus(said);
    if (w > 50) LL.event('wait_shadow', Math.round(w));
    progress('shadow', 0.5);
  }
  // (R35: the first one two slices at a time, a breath between - pipe.bakeFarGradually; ?wholepreroll: in one go, as it was)
  try {
    if (params.has('wholepreroll')) world.bakeShadows();
    else await pipe.bakeFarGradually(world.group, new THREE.Box3(new THREE.Vector3(-262, -1, -600), new THREE.Vector3(36, 95, 345)), low ? 2048 : 4096, gpuBreath);
  } catch (err) {
    console.warn('shadow bake failed', err);
  }
  mark('shadow bake');
  // (ROADMAP 18.9: the city's people's bodies made now, a few at a time - not all at once inside the
  // game's own start: render/folkshapes.js prebuildFolkBodies)
  setStatus(tr('מציירים את האנשים…', 'Drawing the people…'));
  {
    const nK = touch ? FOLK_PHONE : FOLK.length;
    let made = 0;
    await prebuildFolkBodies(nK, (label) => {
      made += 4;
      progress('people', made / nK);
      return breathe(label);
    });
  }
  mark('people');
  // the still city's own map of the sun's view around you (drawn again only when you have gone far
  // enough, or a prop was rubbed out): each frame only what moves is drawn for the sun
  if (!params.has('noshadowcache')) pipe.setStatic(world.group, { cull: (p) => world.cull(p), version: () => world.objects.castVersion });
  mark('static shadow');
  // what is behind the buildings' bodies is not drawn (the city's still pieces, not the moving ones)
  if (!params.has('noocclusion')) {
    const skip = new Set(pipe.staticSkip || []);
    const pieces = world.group.children.filter((o) => o.isMesh && !skip.has(o));
    pipe.setOcclusion(world.occluders, pieces, () => world.objects.spots);
  }
  mark('occlusion');
  // (v5) the walls' depth first, alone: their backs and what is behind them are not worked out
  // with the pens (render/pipeline.js setWalls: off for now, timed by the test route; ?walls: on)
  pipe.setWalls(world.group);
  // (the sea, the bay and the pools: the mirror is drawn only while some of them is in sight, or
  // the streets are wet - render/pipeline.js setWaters; ?mirroralways: every frame, as it was)
  pipe.setWaters(world.group);
  if (params.has('mirroralways')) pipe.mirrorAlways = true;
  mark('walls, waters');
  // (ROADMAP 11.32) a mall's great hall: the mirror is its polished floor's, the floor the camera is
  // over (a hair over its stone); ?nofloormirror: the hall's light in the floor instead, as a phone
  if (!params.has('nofloormirror')) {
    pipe.floorAt = (p) => {
      for (const m of world.malls || []) {
        if (!m.mega) continue;
        // (its arcade over the avenue: one floor, the first)
        const a = m.arcade;
        if (a && p.x > a.x0 && p.x < a.x1 && p.z > a.z0 && p.z < a.z1 && p.y > a.y + 0.2 && p.y < a.y + a.top) return { y: a.y + 0.03, box: [a.x0 - 2, a.z0 - 2, a.x1 + 2, a.z1 + 2, a.y + a.top + 2] };
        const h = m.hall;
        if (!h || p.x < h.x0 || p.x > h.x1 || p.z < h.z0 || p.z > h.z1) continue;
        const rel = p.y - h.y;
        if (rel < 0.2 || rel > h.top) continue;
        let k = 0;
        for (let i = 1; i < m.levels.length; i++) if (m.levels[i] < rel - 0.3) k = i;
        const r = m.rect;
        return { y: h.y + m.levels[k] + 0.03, box: [r.x0 - 2, r.z0 - 2, r.x1 + 2, r.z1 + 2, m.height || h.y + h.top + 20] };
      }
      return null;
    };
  }
  // (11.5: the mirror drawn only where the water in sight reads it; ?mirrorfull: all of it, as it was)
  if (params.has('mirrorfull')) pipe.mirrorPartOn = false;
  // (R32: the still city's shadow map after a cut drawn over a few frames - render/pipeline.js updateStatic; ?wholecut: as it was)
  pipe.wholeCut = params.has('wholecut');
  // (the walls' depth first: tried in play, render/depthtrial.js; ?walls / ?nowalls: fixed, no trying)
  if (params.has('walls') || params.has('nowalls')) {
    pipe.wallsFirst = params.has('walls');
    pipe.wallsFixed = true;
  } else if (memoOf('walls') !== null) {
    pipe.wallsFirst = memoOf('walls');
    pipe.wallsFixed = true;
  }
  // (v5) and the still city's pens without their scissors wherever nothing of them is rubbed out
  // or crumbling: the graphics card leaves out what is hidden before the pens are worked out
  // (render/solid.js; ?nosolid: as it was)
  // (R41: not on Direct3D - there each twin is one more shader made again at its first draw, 14 of them, a second each on the owner's
  // computer; what they are for, the card leaving out what is hidden before the pens are worked out, matters most to a phone's card.
  // ?solid: made there too)
  if (!params.has('nosolid') && (!pipe.d3d || params.has('solid'))) pipe.setSolid(world.group, () => world.objects.spots, () => world.objects.fading.length > 0);
  mark('solid');
  setStatus(tr('מסמנים דרכים…', 'Marking the roads…'));
  progress('nav', 0);
  await frame();
  world.buildNav();
  mark('nav');
  progress('pens', 0);
  await frame();
  // every pen of the city made ready now, not in the middle of the first walk down the street
  // (the graphics card compiles them side by side where it can, and the page stays alive): asked
  // for now, while the game's people and cars are made; theirs after, and all of them waited for
  // (11.5: render/pipeline.js precompile - made as the frames draw with them)
  setStatus(tr('מכינים את העטים…', 'Getting the pens ready…'));
  // (ROADMAP 11.47) and every pen the city may yet draw with - the mainland's blocks, the malls, the
  // shops' goods - as the blocks will wear them (shared, and the still city's twin of each), made
  // now with the rest: a shader first made in play stops the picture while it is made, on a phone
  // a second or more each time (?nocatalog: as it was)
  const catalog = params.has('nocatalog') ? null : penCatalog(world, pipe);
  if (catalog) scene.add(catalog);
  const progs = pipe.precompile();
  for (const p of earlyProgs) progs.push(p);
  if (catalog) scene.remove(catalog);
  mark('precompile');

  const resize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    shared.uPR.value = pipe.pixelsPerCss;
    const portrait = touch && h > w;
    document.getElementById('rotate-hint').classList.toggle('hidden', !portrait);
  };
  window.addEventListener('resize', resize);
  resize();

  if (lodReady) await lodReady;
  const game = new Game({ renderer, scene, camera, pipe, world, atlas, touch, params });
  window.__game = game;
  if (params.has('test')) {
    window.__shared = shared;
    window.__THREE = THREE;
  }
  progress('init', 0);
  await frame();
  // (R41: the people first, made a part at a time - f, how far they are - in the first two thirds of the step; the rest as before)
  game.breathe = (label, f) => {
    progress('init', f !== undefined ? 0.65 * f : Math.min(0.95, 0.65 + (0.3 * (game.__inits = (game.__inits || 0) + 1)) / 9));
    return breathe(label);
  };
  await game.init();
  game.breathe = null;
  mark('game init');
  // (round 22b: the maps every face drawn as a portrait shares, made now - the first face that came near
  // made them in the middle of play, the game standing still for a second on a phone - and sent up)
  try {
    const it = warmPortraitMaps();
    let r = it.next();
    while (!r.done) {
      const b = breathe('portraits');
      if (b) await b;
      r = it.next();
    }
    for (const t of r.value || []) if (t) renderer.initTexture(t);
  } catch (e) {
    console.warn('portrait maps', e);
  }
  mark('portrait maps');
  // (ROADMAP 18.9: and every picture they are drawn with sent up, one at a time)
  progress('pictures', 0);
  await picturesUp(renderer, scene);
  mark('pictures');
  progress('shaders', 0);
  // (round 22b: a face drawn as a portrait - its shader made now with the rest, by a stand-in nobody sees;
  // the first one near was made in the middle of the opening film, the picture standing still for it)
  const pst = portraitStandIn();
  if (pst) scene.add(pst);
  for (const p of pipe.precompile()) progs.push(p);
  if (pst) scene.remove(pst);
  const startBtn = document.getElementById('start-btn');
  // (R37, the owner: "when you come to press 'Into the city' it is super stuck". The button is open before the game can run - the
  // graphics card still making its shaders, then the city's first draws (run, below) - so that the title is up sooner. Pressed in that
  // time, the loading page went at once, the mouse was taken, and the screen stayed black: counted here, pressed the moment it opened,
  // 40 s of black with nothing moving before the game drew a frame. Now a press then is held: the loading page stays, the button says
  // how far ("Starting… 63%"), and the game goes in by itself the moment it is ready. What only a click may do - the sound, the mouse
  // taken, a phone's full screen - is done at the press itself)
  let gameReady = false;
  let held = null;
  let heldTick = 0;
  const holdEarly = (e) => {
    if (gameReady) return;
    const b = e.target && e.target.closest ? e.target.closest('#start-btn, #continue-btn') : null;
    if (!b || b.disabled) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    if (held) return;
    held = b;
    LL.event('heldPress');
    try {
      game.audio.init();
    } catch (err) {
      // (the sound starts with the game, as before)
    }
    try {
      if (touch) {
        if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
        if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => {});
      } else game.input.requestLock(true);
    } catch (err) {
      // (asked again as the game begins)
    }
    document.body.classList.add('start-held');
    const label = b.firstChild && b.firstChild.nodeType === 3 ? b.firstChild : null;
    const was = label ? label.textContent : b.textContent;
    const show = () => {
      const pc = Math.min(99, Math.round((window.__startProg || 0) * 100));
      const t = tr(`מתחילים… ${pc}%`, `Starting… ${pc}%`);
      if (label) label.textContent = t;
      else b.textContent = t;
    };
    show();
    heldTick = setInterval(show, 250);
    held.restore = () => {
      if (label) label.textContent = was;
      else b.textContent = was;
    };
  };
  window.addEventListener('click', holdEarly, true);
  // (run's end: a held press goes in now)
  const letIn = () => {
    gameReady = true;
    window.removeEventListener('click', holdEarly, true);
    if (!held) return;
    clearInterval(heldTick);
    held.restore();
    document.body.classList.remove('start-held');
    const b = held;
    held = null;
    b.click();
  };
  const open = () => {
    setStatus('');
    progress(stepped ? 'draws' : 'shaders', 1);
    if (window.__langHome) window.__langHome();
    if (window.__loadDone) window.__loadDone();
    startBtn.disabled = false;
    LL.event('title');
    // (round 16: in the language chosen on the start screen - ui/startlang.js)
    applyStartLang();
  };
  // (R35, the owner: "it freezes the whole computer at the start". Counted here: this moment gave the graphics card, in one task of
  // the page, the first frame's pictures made (350 MB), the catalog's two frames and the whole still city twice - twelve of the
  // title's frames in one go, the whole computer's picture waiting for it. Now each its own task, a breath between, and the city
  // a part at a time: pipe.prerollGradually. ?wholepreroll: as it was)
  const whole = params.has('wholepreroll');
  const run = async () => {
    mark('shaders ready');
    // (R39: the bar's steps are done - how long each took kept for this device's next load. Stepped: once the draws are, below)
    if (!stepped) keepShares();
    LL.phase('first draws');
    const cv = renderer.domElement;
    const vis = cv.style.opacity;
    const box = cv.parentElement;
    const boxBg = box ? box.style.background : '';
    // (what is drawn meanwhile is not a picture to be seen - a part of the city - should the loading page be gone already: black
    // behind it, as the canvas was before anything was drawn in it)
    if (!whole) {
      cv.style.opacity = '0';
      if (box) box.style.background = '#000';
    }
    // (R41, Direct3D: the first draws a shader at a time, the loading page drawn between - see boot, pipe.d3d. The frame first with
    // nothing in it (its own pictures made, its own shaders), then each piece of the city that brings a shader not yet drawn with, alone
    // - the pen catalog's specks first, a shader each - then the rest as everywhere)
    if (stepped) {
      progress('draws', 0);
      setStatus(tr('מכינים את הציור…', 'Getting the drawing ready…'));
      try {
        game.update(1 / 60);
        // (the scene itself hidden, not its pieces: the frame shows what is near the camera again - world.cull - and the first try,
        // its pieces hidden, drew 12 of the city's shaders in this frame)
        pipe.holdStatic = true;
        scene.visible = false;
        try {
          game.renderFrame();
        } finally {
          scene.visible = true;
          pipe.holdStatic = false;
        }
        await gpuSettle();
        const back = catalog ? showCatalog(game, catalog) : null;
        try {
          if (game.lastCenter)
            await pipe.prerollGradually(
              game.lastCenter,
              (i, k) => {
                if (i === 1) LL.event('steps', k);
                progress('draws', (0.75 * i) / Math.max(1, k));
                setStatus(tr(`מכינים את הציור… ${i}/${k}`, `Getting the drawing ready… ${i}/${k}`));
                return gpuSettle();
              },
              900000,
              true,
            );
        } finally {
          if (back) back();
        }
      } catch (e) {
        console.warn('stepped draws', e);
      }
      progress('draws', 0.78);
    }
    if (!whole) {
      try {
        game.update(1 / 60);
        game.renderFrame();
      } catch (e) {
        console.warn('first frame', e);
      }
      await gpuBreath();
    }
    window.__startProg = 0.72;
    if (catalog && !stepped) await warmCatalog(game, catalog, !whole);
    window.__startProg = 0.75;
    // (and shown with the frame's numbers, F3: game/perf.js - the whole of it from the page's start)
    game.loadSteps = loadT;
    // (R28: the whole still city drawn once behind the loading page - render/pipeline.js preroll; ?nopreroll: as it was)
    // (a computer's: what it is for is Direct3D's first draw; on a phone it would only lengthen the loading)
    if (!params.has('nopreroll') && !GFX.phone) {
      try {
        if (whole) {
          game.update(1 / 60);
          game.renderFrame();
          if (game.lastCenter) pipe.preroll(game.lastCenter);
        } else {
          await gpuBreath();
          if (game.lastCenter)
            game.prerollParts = await pipe.prerollGradually(game.lastCenter, (i, k) => {
              window.__startProg = 0.75 + (0.25 * i) / Math.max(1, k);
              if (stepped) progress('draws', 0.8 + (0.2 * i) / Math.max(1, k));
              return gpuBreath();
            });
        }
      } catch (e) {
        console.warn('preroll', e);
      }
      mark('first draws');
    }
    if (stepped) keepShares();
    cv.style.opacity = vis;
    if (box) box.style.background = boxBg;
    game.loadTotal = Math.round(performance.now());
    game.loop();
    if (params.has('autostart')) game.start();
    // (?perftest: the start screen goes by itself - nobody pressed its button - and the test route's card is
    // put up over the city, game/perf.js)
    if (params.has('perftest')) {
      if (window.__loadLeave) window.__loadLeave();
      const pt = params.get('perftest') || '';
      game.perf.autoBench(/quick$/.test(pt) && pt !== '' , pt.startsWith('focus') ? 'focus' : pt.startsWith('island') ? 'island' : 'route');
    }
    window.__ready = true;
    LL.ready();
    letIn();
    console.log('load steps (ms)', JSON.stringify(loadT));
    // (the pens' shaders for the other way of drawing, made ready in the background a little after
    // the game begins - for trying the two in play: render/pipeline.js prepareOtherPens)
    pipe.otherAt = performance.now() + 1500;
  };
  if (params.has('test') || params.has('autostart')) {
    await shadersReady(renderer);
    open();
    await run();
    if (!params.has('autostart')) game.showContinue();
    return;
  }
  // (R41, Direct3D: the title once the game can run - the loading page, its bar moving, until then; see stepped)
  if (stepped) {
    // (as below: the draws whether or not the wait for the shaders went well)
    try {
      await shadersReady(renderer);
    } catch (e) {
      console.warn('shaders ready', e);
    }
    await run();
    open();
    game.showContinue();
    try {
      setupAdmin(game);
    } catch (e) {
      console.warn('admin', e);
    }
    return;
  }
  // (ROADMAP 18.9, round 9: the loading shorter - the title page as soon as the city and the game are
  // made; the graphics card makes its shaders behind it, while it is read and its button pressed, and
  // the city comes up behind it once they are made. A game begun before that waits the moment out
  // behind the prologue's black)
  open();
  game.showContinue();
  // (the maker's door on the start screen: the prologue's films, behind a password - ui/admin.js)
  try {
    setupAdmin(game);
  } catch (e) {
    console.warn('admin', e);
  }
  shadersReady(renderer).then(run, run).catch(fatal);
}

// (ROADMAP 11.47) a stand-in for every pen of the city, as the blocks will wear it: the pen itself,
// the shared pen it is merged into (world/city.js merge, mergeObj) and their twins without the
// scissors (render/solid.js) - hidden, for render/pipeline.js precompile to make their shaders
function penCatalog(world, pipe) {
  const M = world.ctx && world.ctx.M;
  if (!M) return null;
  const pens = new Set();
  const look = (o) => {
    for (const k of Object.keys(o)) {
      const v = o[k];
      if (v && v.isShaderMaterial) pens.add(v);
    }
  };
  look(M);
  if (M.store) look(M.store);
  if (world.mainM) look(world.mainM);
  const all = new Set();
  for (const m of pens) {
    if (!m.uniforms || !m.uniforms.uKind) continue;
    // (and the pen of what moves - a mall's fountain, its lifts: render/materials.js mergeMoving)
    for (const v of [m, world.merge && world.merge(m), world.mergeObj && world.mergeObj(m), mergeMoving(m)]) {
      if (!v) continue;
      all.add(v);
      const t = pipe.solid ? pipe.solid.twinFor(v) : null;
      if (t) all.add(t);
    }
  }
  const geo = new THREE.BufferGeometry();
  const n = 3;
  geo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0.01, 0, 0, 0, 0.01, 0], 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 3).fill(1), 3));
  for (const [name, w] of [['aId', 1], ['aObj', 1], ['aMat', 1], ['aSway', 1]]) geo.setAttribute(name, new THREE.Float32BufferAttribute(new Float32Array(n * w), w));
  const g = new THREE.Group();
  g.name = 'pen catalog';
  for (const m of all) {
    const mesh = new THREE.Mesh(geo, m);
    mesh.frustumCulled = false;
    mesh.position.y = -500;
    g.add(mesh);
  }
  return g;
}

// (ROADMAP 11.47) the catalog drawn once in the frame's own passes - a speck of each pen just in
// front of the camera, behind the loading page: some graphics cards finish a shader only when it is
// first drawn with, and for each kind of picture it is drawn into
async function warmCatalog(game, catalog, apart) {
  const back = showCatalog(game, catalog);
  // (R35: the two a breath apart - together they were 3 million triangles at once)
  try {
    game.renderFrame();
    if (apart) await gpuBreath();
    game.renderFrame();
    if (apart) await gpuBreath();
  } catch (e) {
    console.warn('pen catalog warm failed', e);
  }
  back();
}
// (the catalog in the scene, in front of the camera; and what is drawn over the ink only now and then - the rain, its splashes - shown,
// a drop or two of each. Gives back what puts it all back. R41: the stepped first draws' too, main.js run)
function showCatalog(game, catalog) {
  const cam = game.camera;
  cam.updateMatrixWorld();
  const fwd = cam.getWorldDirection(new THREE.Vector3());
  const right = new THREE.Vector3().crossVectors(fwd, cam.up).normalize();
  const up = new THREE.Vector3().crossVectors(right, fwd).normalize();
  catalog.children.forEach((m, i) => {
    m.position.copy(cam.position).addScaledVector(fwd, 2.5).addScaledVector(right, ((i % 24) - 12) * 0.03).addScaledVector(up, (Math.floor(i / 24) - 4) * 0.03);
  });
  game.scene.add(catalog);
  const after = [];
  for (const m of game.pipe.afterInk.children) {
    after.push([m, m.visible, m.geometry && m.geometry.instanceCount]);
    m.visible = true;
    if (m.geometry && m.geometry.instanceCount === 0) m.geometry.instanceCount = 1;
  }
  return () => {
    for (const [m, v, n] of after) {
      m.visible = v;
      if (n !== undefined && m.geometry) m.geometry.instanceCount = n;
    }
    game.scene.remove(catalog);
  };
}

// (11.5) the shaders asked for (render/pipeline.js precompile) all made, where the graphics card
// makes them alongside the game - counted on the loading page; elsewhere they were made as asked.
// Never more than two minutes: then the frames make what is left, as before
// (ROADMAP 18.9: where the card cannot say whether a shader is made without waiting for it, each is
// waited for by itself, a breath between - the page alive, not held for all of them at once in the
// first frame)
// (R39: every shader the renderer was asked for - renderer.info.programs - and not only the list precompile gave: that was the
// last shader each pen was given, and a pen made for two kinds of thing (the sun's pen for what moves, say) had another, asked
// for and never waited for; the first frame behind the title drew with two such, the page held until they were made)
async function shadersReady(renderer) {
  const all = () => renderer.info.programs || [];
  if (!renderer.extensions.has('KHR_parallel_shader_compile')) {
    for (let i = 0; i < all().length; i++) {
      const n = all().length;
      try {
        all()[i].getUniforms();
      } catch (e) {
        // (one that will not make: the frame says why, as before)
      }
      setStatus(tr(`מכינים את העטים… ${i + 1}/${n}`, `Getting the pens ready… ${i + 1}/${n}`));
      progress('shaders', (i + 1) / n);
      window.__startProg = (0.7 * (i + 1)) / n;
      await pause(0);
    }
    return;
  }
  const w = await pensMade(renderer, null, (made, n) => {
    progress('shaders', made / Math.max(1, n));
    window.__startProg = (0.7 * made) / Math.max(1, n);
    setStatus(tr(`מכינים את העטים… ${made}/${n}`, `Getting the pens ready… ${made}/${n}`));
  });
  progress('shaders', 1);
  window.__startProg = 0.7;
  if (w > 50) LL.event('wait_shaders', Math.round(w));
}

// (ROADMAP 18.9) every picture the city and its people are drawn with sent up to the graphics card
// one at a time, a breath between - not all of them in the first frame (the people's atlases, the
// city's pens' pictures, the signs')
async function picturesUp(renderer, scene) {
  const texs = new Set();
  const take = (v) => {
    if (v && v.isTexture && !v.isRenderTargetTexture) texs.add(v);
  };
  const look = (m) => {
    if (!m) return;
    for (const k in m) take(m[k]);
    if (m.uniforms)
      for (const k in m.uniforms) {
        const v = m.uniforms[k] && m.uniforms[k].value;
        if (Array.isArray(v)) v.forEach(take);
        else take(v);
      }
  };
  scene.traverse((o) => {
    if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(look);
  });
  const list = [...texs];
  // (R35: and never more than about 24 MB of them between two breaths - counted, a breath by the clock alone let 180 MB go up at once)
  const size = (t) => {
    const im = t.image;
    if (!im) return 0;
    if (im.data && im.data.byteLength) return im.data.byteLength;
    const w = im.width || im.videoWidth || 0;
    const h = im.height || im.videoHeight || 0;
    return w * h * 4 * (im.depth || 1) * (t.generateMipmaps ? 1.34 : 1);
  };
  let sent = 0;
  for (let i = 0; i < list.length; i++) {
    try {
      renderer.initTexture(list[i]);
    } catch (e) {
      // (it goes up when it is first drawn, as before)
    }
    sent += size(list[i]);
    progress('pictures', (i + 1) / list.length);
    if (sent > 24e6) {
      sent = 0;
      await pause(0);
      continue;
    }
    const b = breathe('pictures');
    if (b) {
      sent = 0;
      await b;
    }
  }
}

boot().catch(fatal);
