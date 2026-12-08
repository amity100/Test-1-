import { measure, proposeLine, evaluate, setupMessage } from './analyze.js';

// On-device segmentation model (hair / skin / clothes / background). Optional:
// without it the tool still works from colour alone.
const MP_VERSION = '1.3.0';
const MP_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}`;
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite';

const WORK_W = 320;      // analysis resolution (width in pixels)
const ANALYZE_MS = 66;   // ~15 analyses per second
const params = new URLSearchParams(location.search);
const DEBUG = params.has('debug');

const $ = (id) => document.getElementById(id);
const view = $('view');
const ctx = view.getContext('2d');
const work = document.createElement('canvas');
const wctx = work.getContext('2d', { willReadFrequently: true });
const overlay = document.createElement('canvas');
const octx = overlay.getContext('2d');

const state = {
  source: null,
  stream: null,
  style: 'taper',
  locked: false,
  lockPxPerCm: 0,
  line: null,
  offsetMm: 0,
  voice: true,
  torch: false,
  seg: null,
  segIds: null,
  meas: null,
  ev: null,
  setup: null,
  lastAnalyze: 0,
  ts: 0,
  msg: '',
  msgSince: 0,
  spoken: '',
  lastSpeak: 0,
  running: false,
  interval: ANALYZE_MS,
  segMs: 0,
  lastSeg: 0,
  lastMask: null,
  perf: { seg: 0, total: 0 },
};
window.__neckline = state; // handy for debugging

// ---------- model ----------

let modelPromise = null;
function loadModel() {
  if (modelPromise) return modelPromise;
  modelPromise = (async () => {
    setModelStatus('טוען מודל זיהוי…');
    try {
      const vision = await import(`${MP_URL}/vision_bundle.mjs`);
      const fileset = await vision.FilesetResolver.forVisionTasks(`${MP_URL}/wasm`);
      const opts = (delegate) => ({
        baseOptions: { modelAssetPath: MODEL_URL, delegate },
        runningMode: 'VIDEO',
        outputCategoryMask: true,
        outputConfidenceMasks: false,
      });
      let seg;
      try {
        seg = await vision.ImageSegmenter.createFromOptions(fileset, opts('GPU'));
      } catch (e) {
        console.warn('GPU delegate failed, using CPU', e);
        seg = await vision.ImageSegmenter.createFromOptions(fileset, opts('CPU'));
      }
      const labels = (seg.getLabels() || []).map((s) => String(s).toLowerCase());
      const find = (k) => labels.findIndex((l) => l.includes(k));
      let ids = { bg: find('back'), hair: find('hair'), body: find('body'), face: find('face'), clothes: find('cloth') };
      if (Object.values(ids).some((v) => v < 0)) ids = { bg: 0, hair: 1, body: 2, face: 3, clothes: 4 };
      state.segIds = ids;
      state.seg = seg;
      setModelStatus('');
      console.log('segmentation model ready', labels);
    } catch (e) {
      console.warn('segmentation model unavailable', e);
      setModelStatus('מצב בסיסי (זיהוי לפי צבע)');
    }
  })();
  return modelPromise;
}

function setModelStatus(t) { $('modelStatus').textContent = t; }

function resampleNearest(src, sw, sh, dw, dh) {
  const out = new Uint8Array(dw * dh);
  for (let y = 0; y < dh; y++) {
    const sy = Math.min(sh - 1, Math.floor((y * sh) / dh));
    for (let x = 0; x < dw; x++) out[y * dw + x] = src[sy * sw + Math.min(sw - 1, Math.floor((x * sw) / dw))];
  }
  return out;
}

// ---------- sources ----------

async function startCamera() {
  $('startErr').hidden = true;
  if (!navigator.mediaDevices?.getUserMedia) {
    return showStartError('הדפדפן לא מאפשר גישה למצלמה. צריך לפתוח את הדף בכתובת https בכרום או בספארי.');
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
    });
    const video = $('video');
    video.srcObject = stream;
    await video.play();
    state.stream = stream;
    state.source = video;
    const track = stream.getVideoTracks()[0];
    const caps = track.getCapabilities ? track.getCapabilities() : {};
    $('torchBtn').hidden = !caps.torch;
    enterLive();
  } catch (e) {
    console.warn(e);
    showStartError('אין גישה למצלמה. צריך לאשר הרשאת מצלמה לדפדפן ולנסות שוב.');
  }
}

function startImage(file) {
  const img = new Image();
  img.onload = () => {
    stopCamera();
    state.source = img;
    $('torchBtn').hidden = true;
    enterLive();
  };
  img.onerror = () => showStartError('לא הצלחתי לפתוח את התמונה.');
  img.src = URL.createObjectURL(file);
}

function stopCamera() {
  if (state.stream) state.stream.getTracks().forEach((t) => t.stop());
  state.stream = null;
  state.torch = false;
}

function showStartError(t) {
  $('startErr').textContent = t;
  $('startErr').hidden = false;
}

function enterLive() {
  $('start').hidden = true;
  $('hud').hidden = false;
  $('bar').hidden = false;
  state.line = null;
  state.locked = false;
  state.offsetMm = 0;
  state.meas = state.ev = state.setup = null;
  updateControls();
  speak('מתחילים. כווני את המצלמה אל העורף.', true);
  loadModel();
  if (!state.running) {
    state.running = true;
    requestAnimationFrame(tick);
  }
}

function leaveLive() {
  stopCamera();
  state.source = null;
  $('start').hidden = false;
  $('hud').hidden = true;
  $('bar').hidden = true;
  window.speechSynthesis?.cancel();
}

// ---------- main loop ----------

function sourceSize(src) {
  return [src.videoWidth || src.naturalWidth || 0, src.videoHeight || src.naturalHeight || 0];
}

function tick(now) {
  requestAnimationFrame(tick);
  const src = state.source;
  if (!src) return;
  const [sw, sh] = sourceSize(src);
  if (!sw || !sh) return;
  resizeView();
  if (now - state.lastAnalyze >= state.interval) {
    state.lastAnalyze = now;
    analyze(src, sw, sh);
  }
  render(src, sw, sh);
}

function analyze(src, sw, sh) {
  const ww = WORK_W, wh = Math.round((WORK_W * sh) / sw);
  if (work.width !== ww || work.height !== wh) {
    work.width = overlay.width = ww;
    work.height = overlay.height = wh;
    state.line = null;
    state.locked = false;
    updateControls();
  }
  wctx.drawImage(src, 0, 0, ww, wh);
  const img = wctx.getImageData(0, 0, ww, wh);

  const t0 = performance.now();
  let ml = null;
  // On slow phones the model is the expensive part: run it less often and
  // reuse its last mask in between (it only guides the colour analysis).
  const segDue = t0 - state.lastSeg >= (state.segMs > 60 ? state.segMs * 2 : 0);
  if (state.seg && !segDue && state.lastMask && state.lastMask.length === ww * wh) {
    ml = { mask: state.lastMask, ids: state.segIds };
  } else if (state.seg) {
    try {
      let ts = performance.now();
      if (ts <= state.ts) ts = state.ts + 1;
      state.ts = ts;
      const res = state.seg.segmentForVideo(work, ts);
      const cm = res.categoryMask;
      if (cm) {
        let arr = cm.getAsUint8Array();
        if (cm.width !== ww || cm.height !== wh) arr = resampleNearest(arr, cm.width, cm.height, ww, wh);
        else arr = new Uint8Array(arr);
        ml = { mask: arr, ids: state.segIds };
        state.lastMask = arr;
      }
      res.close();
      state.lastSeg = performance.now();
      state.segMs = state.segMs ? 0.8 * state.segMs + 0.2 * (state.lastSeg - t0) : state.lastSeg - t0;
    } catch (e) {
      console.warn('segmentation failed', e);
    }
  }

  let meas = measure(img.data, ww, wh, ml);
  // If the model's view of the frame breaks the measurement, trust colour alone.
  if (!meas.ok && ml) meas = measure(img.data, ww, wh, null);
  state.meas = meas;
  state.setup = setupMessage(meas);
  if (meas.ok) {
    if (!state.locked) state.line = smoothLine(state.line, proposeLine(meas, state.style), ww);
    state.ev = evaluate(meas, state.line, offsetPx(meas.pxPerCm));
  } else {
    state.ev = null;
  }
  drawOverlay();
  updateMessage();
  const total = performance.now() - t0;
  state.perf = { seg: Math.round(state.segMs), total: Math.round(total) };
  state.interval = Math.min(400, Math.max(ANALYZE_MS, total * 1.3));
}

function offsetPx(pxPerCm) {
  return (state.offsetMm * pxPerCm) / 10;
}

// Exponential smoothing keeps the line steady while the phone shakes a little.
function smoothLine(prev, next, w) {
  if (!prev || prev.style !== next.style || prev.ys.length !== next.ys.length ||
      Math.abs(prev.xa - next.xa) > 0.15 * w || Math.abs(prev.xb - next.xb) > 0.15 * w) {
    return { ...next, ys: Float32Array.from(next.ys) };
  }
  const a = 0.3;
  const ys = new Float32Array(next.ys.length);
  for (let i = 0; i < ys.length; i++) ys[i] = prev.ys[i] + a * (next.ys[i] - prev.ys[i]);
  return { style: next.style, xa: prev.xa + a * (next.xa - prev.xa), xb: prev.xb + a * (next.xb - prev.xb), ys };
}

// ---------- drawing ----------

function resizeView() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const W = Math.round(window.innerWidth * dpr), H = Math.round(window.innerHeight * dpr);
  if (view.width !== W || view.height !== H) { view.width = W; view.height = H; }
}

function drawOverlay() {
  const { meas, ev } = state;
  const ow = overlay.width, oh = overlay.height;
  const od = octx.createImageData(ow, oh);
  const d = od.data;
  if (ev) {
    const z = ev.zone;
    for (let i = 0, j = 0; i < z.length; i++, j += 4) {
      if (z[i] === 1) { d[j] = 255; d[j + 1] = 82; d[j + 2] = 82; d[j + 3] = 46; }
      else if (z[i] === 2) { d[j] = 255; d[j + 1] = 23; d[j + 2] = 68; d[j + 3] = 245; }
    }
  }
  if (DEBUG && meas && meas.ok) {
    for (let i = 0, j = 0; i < meas.hair.length; i++, j += 4) {
      if (d[j + 3]) continue;
      if (meas.hair[i]) { d[j] = 40; d[j + 1] = 120; d[j + 2] = 255; d[j + 3] = 90; }
      else if (meas.skin[i]) { d[j] = 0; d[j + 1] = 255; d[j + 2] = 120; d[j + 3] = 40; }
    }
  }
  octx.putImageData(od, 0, 0);
}

function render(src, sw, sh) {
  const W = view.width, H = view.height;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);
  const s = Math.min(W / sw, H / sh);
  const dw = sw * s, dh = sh * s, ox = (W - dw) / 2, oy = (H - dh) / 2;
  ctx.drawImage(src, ox, oy, dw, dh);
  if (!work.width) return;
  const k = dw / work.width;
  const meas = state.meas;
  const showLine = state.line && (state.locked || (meas && meas.ok));
  const dpr = W / window.innerWidth;

  if (meas && meas.ok) ctx.drawImage(overlay, ox, oy, dw, dh);

  if (!showLine) {
    // Framing guide: where the hairline should sit.
    const gy = oy + dh * 0.45;
    ctx.save();
    ctx.setLineDash([14 * dpr, 10 * dpr]);
    ctx.strokeStyle = 'rgba(255,255,255,.7)';
    ctx.lineWidth = 2 * dpr;
    ctx.beginPath();
    ctx.moveTo(ox + dw * 0.18, gy);
    ctx.lineTo(ox + dw * 0.82, gy);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    ctx.font = `600 ${15 * dpr}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('קו השיער בערך כאן', ox + dw / 2, gy - 10 * dpr);
    ctx.restore();
    return;
  }

  const line = state.line;
  const pxPerCm = meas && meas.ok ? meas.pxPerCm : state.lockPxPerCm;
  const off = offsetPx(pxPerCm);
  const pts = [];
  for (let i = 0; i < line.ys.length; i++) {
    const x = line.xa + ((line.xb - line.xa) * i) / (line.ys.length - 1);
    pts.push([ox + x * k, oy + (line.ys[i] + off) * k]);
  }
  const shifted = (dy) => pts.map(([x, y]) => [x, y - dy * k]);
  const poly = (p, color, width, dash) => {
    ctx.save();
    ctx.lineJoin = ctx.lineCap = 'round';
    if (dash) ctx.setLineDash(dash.map((v) => v * dpr));
    ctx.strokeStyle = 'rgba(0,0,0,.55)';
    ctx.lineWidth = (width + 3) * dpr;
    ctx.beginPath(); p.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
    ctx.strokeStyle = color;
    ctx.lineWidth = width * dpr;
    ctx.stroke();
    ctx.restore();
  };
  const label = (text, x, y, color) => {
    ctx.save();
    ctx.font = `700 ${13 * dpr}px system-ui, sans-serif`;
    ctx.textAlign = 'right';
    ctx.lineWidth = 3 * dpr;
    ctx.strokeStyle = 'rgba(0,0,0,.75)';
    ctx.strokeText(text, x, y);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
    ctx.restore();
  };

  if (line.style === 'taper') {
    const b1 = shifted(1.0 * pxPerCm), b2 = shifted(2.5 * pxPerCm);
    poly(b2, '#ffd600', 2, [8, 7]);
    poly(b1, '#ffd600', 2, [8, 7]);
    const [ex, ey1] = b1[b1.length - 1], [, ey2] = b2[b2.length - 1];
    label('מסרק 1 עד כאן', ex - 8 * dpr, ey1 - 6 * dpr, '#ffd600');
    label('מסרק 2 עד כאן', ex - 8 * dpr, ey2 - 6 * dpr, '#ffd600');
  }
  // Side guides: from the corners up about 3 cm, toward the ears.
  const sideUp = 3 * pxPerCm * k;
  for (const [x, y] of [pts[0], pts[pts.length - 1]]) poly([[x, y], [x, y - sideUp]], '#00e676', 2, [6, 6]);
  poly(pts, state.locked ? '#00e5ff' : '#00e676', 4);
  const [lx, ly] = pts[pts.length - 1];
  label(state.locked ? 'קו נעול' : 'עד כאן מורידים', lx - 8 * dpr, ly + 20 * dpr, state.locked ? '#00e5ff' : '#00e676');
}

// ---------- messages & voice ----------

function updateMessage() {
  let msg, level;
  if (state.setup) ({ message: msg, level } = state.setup);
  else if (state.ev) ({ message: msg, level } = state.ev);
  else { msg = 'מחפש עורף…'; level = 'setup'; }
  const el = $('msg');
  if (el.textContent !== msg) el.textContent = msg;
  el.dataset.level = level;

  const meas = state.meas;
  const subs = [];
  if (meas && meas.ok && meas.lowContrast) subs.push('טיפ: אור חזק יותר ישפר את הזיהוי');
  if (DEBUG && meas) subs.push(`AI:${meas.mlOk ? 'כן' : 'לא'}${meas.ok ? ` · צוואר ${Math.round(meas.NW)}px · הטיה ${meas.tiltDeg.toFixed(1)}°` : ''} · ${state.perf.total}ms (מודל ${state.perf.seg}ms)`);
  $('sub').textContent = subs.join(' · ');

  const now = performance.now();
  if (msg !== state.msg) { state.msg = msg; state.msgSince = now; }
  const stable = now - state.msgSince > 1200;
  const repeat = level === 'todo' && msg === state.spoken && now - state.lastSpeak > 12000;
  if (stable && (msg !== state.spoken || repeat) && now - state.lastSpeak > 3500) {
    speak(msg);
    state.spoken = msg;
    state.lastSpeak = now;
  }
}

function speak(text, force = false) {
  if (!('speechSynthesis' in window) || (!state.voice && !force)) return;
  const u = new SpeechSynthesisUtterance(text.replace(/[✓–…]/g, ' '));
  u.lang = 'he-IL';
  const v = speechSynthesis.getVoices().find((x) => (x.lang || '').toLowerCase().startsWith('he'));
  if (v) u.voice = v;
  u.rate = 1.05;
  speechSynthesis.cancel();
  speechSynthesis.speak(u);
}

// ---------- controls ----------

function updateControls() {
  document.querySelectorAll('[data-style]').forEach((b) => b.classList.toggle('on', b.dataset.style === state.style));
  const lock = $('lockBtn');
  lock.textContent = state.locked ? '🔒 שחרור קו' : '🔓 נעילת קו';
  lock.classList.toggle('active', state.locked);
  const o = state.offsetMm;
  $('offset').textContent = o === 0 ? 'קו אוטומטי' : `${Math.abs(o)} מ״מ ${o < 0 ? 'למעלה' : 'למטה'}`;
  $('voiceBtn').textContent = state.voice ? '🔊 קול' : '🔇 קול';
  $('torchBtn').classList.toggle('active', state.torch);
}

document.querySelectorAll('[data-style]').forEach((b) =>
  b.addEventListener('click', () => {
    state.style = b.dataset.style;
    state.locked = false;
    state.line = null;
    state.offsetMm = 0;
    updateControls();
  }),
);
$('lockBtn').addEventListener('click', () => {
  if (!state.locked && !state.line) return;
  state.locked = !state.locked;
  if (state.locked) state.lockPxPerCm = state.meas && state.meas.ok ? state.meas.pxPerCm : state.lockPxPerCm || 20;
  speak(state.locked ? 'הקו ננעל' : 'הקו משוחרר', true);
  updateControls();
});
$('upBtn').addEventListener('click', () => { state.offsetMm = Math.max(-15, state.offsetMm - 1); updateControls(); });
$('downBtn').addEventListener('click', () => { state.offsetMm = Math.min(15, state.offsetMm + 1); updateControls(); });
$('voiceBtn').addEventListener('click', () => {
  state.voice = !state.voice;
  if (!state.voice) window.speechSynthesis?.cancel();
  updateControls();
});
$('torchBtn').addEventListener('click', async () => {
  const track = state.stream && state.stream.getVideoTracks()[0];
  if (!track) return;
  try {
    await track.applyConstraints({ advanced: [{ torch: !state.torch }] });
    state.torch = !state.torch;
  } catch (e) { console.warn(e); }
  updateControls();
});
$('camBtn').addEventListener('click', startCamera);
$('fileIn').addEventListener('change', (e) => { const f = e.target.files && e.target.files[0]; if (f) startImage(f); e.target.value = ''; });
$('backBtn').addEventListener('click', leaveLive);
const openHelp = () => { $('help').hidden = false; };
$('helpBtn').addEventListener('click', openHelp);
$('helpBtn0').addEventListener('click', openHelp);
$('helpClose').addEventListener('click', () => { $('help').hidden = true; });

// Start fetching the model early so it is ready by the time the camera opens.
loadModel();
