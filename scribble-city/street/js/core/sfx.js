// The street's sounds, made here (no recordings): the pencil scratching while one draws, the scissors' snip, the eraser's rub, the
// rumble of a thing drawn rising, the crash of a building's top landing, a horn. All from noise and a few oscillators through
// filters, so nothing to download; started by the first click (a browser plays nothing before one).
let ctx = null, out = null, noise = null;

export function audio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    out = ctx.createDynamicsCompressor();
    out.threshold.value = -14;
    out.knee.value = 10;
    out.ratio.value = 5;
    const g = ctx.createGain();
    g.gain.value = 0.85;
    out.connect(g);
    g.connect(ctx.destination);
    const n = ctx.sampleRate * 2;
    noise = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = noise.getChannelData(0);
    // (brown-ish: white noise with a little of the last sample kept, so the low rumbles have body)
    let last = 0;
    for (let i = 0; i < n; i++) {
      const w = Math.random() * 2 - 1;
      last = last * 0.6 + w * 0.4;
      d[i] = last * 1.6;
    }
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

const now = () => ctx.currentTime;

function src(rate = 1) {
  const s = ctx.createBufferSource();
  s.buffer = noise;
  s.loop = true;
  s.playbackRate.value = rate;
  s.start(now(), Math.random() * 1.5);
  return s;
}
function filt(type, f, q = 0.8) {
  const b = ctx.createBiquadFilter();
  b.type = type;
  b.frequency.value = f;
  b.Q.value = q;
  return b;
}
function env(g, a, peak, hold, rel, t0 = now()) {
  g.gain.cancelScheduledValues(t0);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t0 + a);
  g.gain.setValueAtTime(Math.max(peak, 0.0002), t0 + a + hold);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + a + hold + rel);
  return t0 + a + hold + rel;
}
function chain(...nodes) {
  for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]);
  nodes[nodes.length - 1].connect(out);
  return nodes;
}
function stopAt(s, t) {
  try { s.stop(t + 0.05); } catch (e) { /* (already stopped) */ }
}

export const sfx = {
  // the pencil on paper while a stroke is drawn: its loudness follows the hand's speed
  pencil() {
    if (!audio()) return { set() {}, stop() {} };
    const s = src(1.0);
    const hp = filt('highpass', 1800, 0.7);
    const bp = filt('bandpass', 3800, 0.9);
    const g = ctx.createGain();
    g.gain.value = 0.0001;
    chain(s, hp, bp, g);
    return {
      set(speed) {
        const v = Math.min(1, speed / 1600);
        g.gain.setTargetAtTime(0.02 + v * 0.16, now(), 0.03);
        bp.frequency.setTargetAtTime(3000 + v * 2600, now(), 0.05);
      },
      stop() {
        g.gain.setTargetAtTime(0.0001, now(), 0.04);
        stopAt(s, now() + 0.3);
      },
    };
  },
  // a car's engine while one drives: two saws a fifth apart through a low filter, their pitch and the filter following the
  // speed and the foot on the throttle, and the tyres' hiss on the road
  engine() {
    if (!audio()) return { set() {}, stop() {} };
    const o1 = ctx.createOscillator(), o2 = ctx.createOscillator();
    o1.type = 'sawtooth';
    o2.type = 'sawtooth';
    const lp = filt('lowpass', 420, 2.2);
    const g = ctx.createGain();
    g.gain.value = 0.0001;
    o1.connect(lp);
    o2.connect(lp);
    lp.connect(g);
    g.connect(out);
    const hiss = src(0.7), hp = filt('bandpass', 900, 0.5), hg = ctx.createGain();
    hg.gain.value = 0.0001;
    chain(hiss, hp, hg);
    o1.start();
    o2.start();
    return {
      set(speed, throttle) {
        const v = Math.abs(speed);
        // (the gears: the revs climb in each, then drop)
        const gear = Math.min(5, Math.floor(v / 8));
        const rev = 0.25 + (v - gear * 8) / 8 * 0.75 + throttle * 0.25;
        const f = 38 + gear * 6 + rev * 62;
        o1.frequency.setTargetAtTime(f, now(), 0.06);
        o2.frequency.setTargetAtTime(f * 1.5, now(), 0.06);
        lp.frequency.setTargetAtTime(300 + rev * 900 + throttle * 500, now(), 0.08);
        g.gain.setTargetAtTime(0.035 + throttle * 0.05 + Math.min(v, 30) * 0.0012, now(), 0.08);
        hg.gain.setTargetAtTime(Math.min(v, 30) * 0.004, now(), 0.1);
      },
      stop() {
        g.gain.setTargetAtTime(0.0001, now(), 0.1);
        hg.gain.setTargetAtTime(0.0001, now(), 0.1);
        stopAt(o1, now() + 0.6);
        stopAt(o2, now() + 0.6);
        stopAt(hiss, now() + 0.6);
      },
    };
  },
  // the scissors: two blades meeting, a click and a little ring of steel
  snip() {
    if (!audio()) return;
    for (const [dt, f] of [[0, 5200], [0.075, 4300]]) {
      const t0 = now() + dt;
      const s = src(1.4);
      const g = ctx.createGain();
      chain(s, filt('highpass', f, 1.2), g);
      stopAt(s, env(g, 0.002, 0.5, 0.012, 0.05, t0));
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = 2300 + Math.random() * 300;
      const og = ctx.createGain();
      chain(o, og);
      o.start(t0);
      stopAt(o, env(og, 0.002, 0.05, 0.0, 0.14, t0));
    }
  },
  // the eraser rubbed hard on the paper
  rub(len = 0.9) {
    if (!audio()) return;
    const s = src(0.7);
    const lp = filt('lowpass', 1100, 0.6);
    const g = ctx.createGain();
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 11;
    const lg = ctx.createGain();
    lg.gain.value = 0.12;
    lfo.connect(lg);
    lg.connect(g.gain);
    chain(s, lp, g);
    lfo.start();
    const end = env(g, 0.04, 0.22, len, 0.25);
    stopAt(s, end);
    stopAt(lfo, end);
  },
  // something drawn coming into the world: a rising breath of air and a shimmer
  whoosh(size = 1) {
    if (!audio()) return;
    const s = src(1.0);
    const bp = filt('bandpass', 300, 1.4);
    bp.frequency.setValueAtTime(260, now());
    bp.frequency.exponentialRampToValueAtTime(2400, now() + 0.7);
    const g = ctx.createGain();
    chain(s, bp, g);
    stopAt(s, env(g, 0.08, 0.28 * Math.min(1.4, 0.6 + size * 0.2), 0.35, 0.5));
    for (let i = 0; i < 5; i++) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = 900 + Math.random() * 1800;
      const og = ctx.createGain();
      chain(o, og);
      const t0 = now() + 0.15 + i * 0.09;
      o.start(t0);
      stopAt(o, env(og, 0.005, 0.035, 0.0, 0.3, t0));
    }
  },
  // the ground shaking as a thing rises out of it, or settles; size 0..3
  rumble(size = 1, len = 1.4) {
    if (!audio()) return;
    const s = src(0.35);
    const g = ctx.createGain();
    chain(s, filt('lowpass', 140 + size * 30, 0.7), g);
    stopAt(s, env(g, 0.12, Math.min(0.9, 0.25 + size * 0.22), len, 0.9));
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(48, now());
    o.frequency.exponentialRampToValueAtTime(34, now() + len + 0.8);
    const og = ctx.createGain();
    chain(o, og);
    o.start();
    stopAt(o, env(og, 0.2, Math.min(0.6, 0.15 + size * 0.15), len * 0.6, 0.9));
  },
  // a building's top, or a drawn thing, hitting the street: the thump, the crunch, the rubble settling
  crash(size = 1, dist = 20) {
    if (!audio()) return;
    const k = Math.min(1, 26 / Math.max(dist, 6)) * Math.min(1.3, 0.5 + size * 0.3);
    const t0 = now();
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(90, t0);
    o.frequency.exponentialRampToValueAtTime(32, t0 + 0.5);
    const og = ctx.createGain();
    chain(o, og);
    o.start(t0);
    stopAt(o, env(og, 0.004, 0.9 * k, 0.05, 0.6, t0));
    const s = src(0.8);
    const lp = filt('lowpass', 2200, 0.5);
    lp.frequency.setValueAtTime(2600, t0);
    lp.frequency.exponentialRampToValueAtTime(300, t0 + 1.6);
    const g = ctx.createGain();
    chain(s, lp, g);
    stopAt(s, env(g, 0.006, 0.75 * k, 0.12, 1.4 + size * 0.4, t0));
    // (the crunch: pieces falling after it, here and there)
    for (let i = 0; i < 9; i++) {
      const ti = t0 + 0.1 + Math.random() * (0.6 + size * 0.4);
      const c = src(1.2 + Math.random());
      const cg = ctx.createGain();
      chain(c, filt('bandpass', 600 + Math.random() * 2200, 1.5), cg);
      stopAt(c, env(cg, 0.003, (0.12 + Math.random() * 0.2) * k, 0.01, 0.08 + Math.random() * 0.12, ti));
    }
  },
  // a car's horn, two notes
  honk(pitch = 1) {
    if (!audio()) return;
    const t0 = now();
    for (const f of [392 * pitch, 494 * pitch]) {
      const o = ctx.createOscillator();
      o.type = 'square';
      o.frequency.value = f;
      const g = ctx.createGain();
      chain(o, filt('lowpass', 1400, 0.8), g);
      o.start(t0);
      stopAt(o, env(g, 0.01, 0.05, 0.32, 0.06, t0));
    }
  },
  // a soft paper sound for the tools: a tap
  tap() {
    if (!audio()) return;
    const s = src(1.6);
    const g = ctx.createGain();
    chain(s, filt('bandpass', 2600, 1.1), g);
    stopAt(s, env(g, 0.002, 0.12, 0.0, 0.06));
  },
};
