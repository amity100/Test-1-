// The steady pace (ROADMAP 11.3: a choice in the settings, "קצב הפריימים"). As it always was, a
// frame is drawn at every refresh of the screen, as fast as it can be, and the drawing's resolution
// steps down or up by a tenth when a second of frames was slow or fast (game/game.js loop): fast
// most of the time, then a slow frame now and then, and a step you can see. The steady pace does
// what the biggest games do instead:
//
//  1. A fixed beat. The screen shows a picture at every refresh (60 times a second, 120 on some); a
//     new one is drawn every N of them, always the same N, so each picture stays on the screen as
//     long as the one before (N: what this device keeps up, or what the player picked).
//  2. Even time. Each frame moves the game on by just those N refreshes, not by the clock's jitter,
//     so what moves, moves evenly.
//  3. The drawing's resolution follows how long the frames take, a pixel or two at a time
//     (render/pipeline.js dyn). The pictures it is drawn into are made big enough once: nothing is
//     made anew for it, and nothing the smart drawing has gathered is lost. What is measured is the
//     time from the frame's start to when the graphics card has finished it (a fence put in its
//     queue after the frame), so a frame running long is seen before a frame is late, not after.
//  4. Heavy work spread over more frames: the still city's next shadow map in eight slices, one a
//     frame (render/pipeline.js updateStatic).
// What is far away is not left out more for it: things showing up as you look at them would be a
// jump of their own (the city already leaves out what is too far to make out).

// the screens' refresh rates (Hz), to snap a measured one to
import { tr } from '../core/lang.js';
const SNAP = [24, 30, 48, 50, 60, 72, 75, 85, 90, 100, 120, 144, 165, 180, 240];
// a steady beat is between these (frames a second: 20 for a card that cannot hold 30 even at the
// fewest pixels - a steady 20 is smoother than 30 that keeps missing)
const MAX_FPS = 92;
const MIN_FPS = 19;
// a frame against its time (N refreshes): over HI it has to get lighter, under LO it may get
// heavier, and a change aims at MID
const HI = 0.82;
const MID = 0.72;
const LO = 0.6;
// (the lighter frames, when the fewest pixels are not enough: 1 the mirror under the street at two
// thirds of its share, 2 at half of it - render/pipeline.js; game/pace.js toPipe. Still drawn every
// frame: a mirror drawn every other one slides under the street. With a beat that was chosen, 60
// or 30, then 3 and 4: the drawing a little further down, a step each, for frames that do come
// late - the auto pace takes a slower beat instead. And when even that does not hold, a beat that
// was chosen takes a slower one too: steady first)
export const LITE_MAX = 2;
const LITE_DEEP = 4;
const DEEP_STEP = 0.05;
const DEEP_MIN = 0.38;
export const PACE_MODES = ['free', 'auto', '60', '30'];

// The decisions alone (no browser in them: tools/pace-sim.mjs runs them against a made-up device).
export class PaceControl {
  constructor() {
    // auto: the fastest beat the frames keep; 60, 30: that beat (as near as the screen allows)
    this.mode = 'auto';
    // the screen's refresh (ms), the beat (refreshes a frame), and the beats to choose from
    this.R = 1000 / 60;
    this.N = 1;
    this.level = 0;
    this.choices = [1];
    // the drawing's size against its own (render/pipeline.js dyn): its limits, as wanted, as drawn
    this.lo = 1;
    this.hi = 1;
    this.taa = false;
    this.want = 1;
    this.dyn = 1;
    // the drawn frames counted, and the first whose measure counts since the last change
    this.frame = 0;
    this.changedAt = 0;
    this.reset();
    // (auto) a faster beat not tried again before this (ms), and for how long the last time
    this.retryAt = [];
    this.backoff = [];
    this.upAt = -1e9;
    // the lighter frames (0: none), and when the next step back up may be tried
    this.lite = 0;
    this.liteBack = 0;
    this.liteRetryAt = 0;
    this.liteBackAt = -1e9;
    // (a phone: its processor and its card slow themselves down to fill the time they are given -
    // frames that take 65 ms on a beat of 50, every one of them on time, say nothing of what the
    // faster beat would take, and the faster beat was never gone back to: the owner's phone, 20 a
    // second in a street it draws 40 times a second when left to run. So there a beat that has
    // held for a while, no frame late, is left for the faster one on trial: frames late there
    // bring the slower one back, and the next trial waits longer each time)
    this.governed = false;
    this.held = 0;
    this.onTrial = false;
    this.trials = 0;
    this.trialHeld = 0;
  }

  reset() {
    // the frame's time to the card's end (ms) and the processor's part of it: quick to rise, slow
    // to fall (a heavy frame counts at once, light ones little by little)
    this.ema = 0;
    this.cpuE = 0;
    // (measures over the frame's time one after another, and late frames lately: one alone is a
    // hiccup - a pause of the page, a frame the card took long over - and fewer pixels would not
    // have helped it; two close together are the load)
    this.hot = 0;
    this.lateHeat = 0;
    this.calm = 0;
    this.strain = 0;
    this.ease = 0;
    this.boost = 0;
    this.cpuBound = false;
    this.liteStrain = 0;
    this.liteEase = 0;
  }

  setRefresh(R) {
    this.R = R;
    this.pickBeat();
  }

  pickBeat() {
    const R = this.R;
    // (60 or 30: the beat of the screen's nearest to it, the faster one if between two - and the
    // slower ones after it, for a device that cannot keep it even at the fewest pixels: a steady
    // pace first, 20 that holds rather than 30 that keeps missing)
    const fixed = (fps) => Math.max(1, Math.floor(1000 / fps / R + 0.15));
    const top = this.mode === '60' ? fixed(60) : this.mode === '30' ? fixed(30) : 1;
    const c = [];
    for (let n = top; n <= 10; n++) {
      const f = 1000 / (n * R);
      if (f <= MAX_FPS + 0.5 && f >= MIN_FPS) c.push(n);
    }
    if (!c.length) c.push(top);
    this.choices = c;
    this.level = Math.min(this.level, c.length - 1);
    this.N = c[this.level];
  }

  // the lighter frames as far as they go: the auto pace takes a slower beat sooner (game/pace.js
  // LITE_MAX), a beat that was chosen goes on to the drawing further down first
  get liteMost() {
    return this.mode === 'auto' ? LITE_MAX : LITE_DEEP;
  }

  // frames that do come late (or a card ever further behind): close to the frame's time, the beat
  // still holds - the card works on one frame while the processor makes the next
  get trouble() {
    return this.lateHeat > 0.5 || this.ema > 3 * this.N * this.R;
  }

  // the drawing's floor as it is now: its own, or a step or two under it (the lighter frames 3, 4)
  get floorLo() {
    const deep = Math.max(0, this.lite - LITE_MAX) * DEEP_STEP;
    const f = deep > 0 ? Math.max(Math.min(this.lo, DEEP_MIN), this.lo - deep) : this.lo;
    // (R30: never under the hard floor, deeper steps or not - a phone's 1.2 drawing pixels a CSS pixel, main.js)
    return Math.max(this.hardLo || 0, f);
  }

  // the drawing's limits (render/pipeline.js), and whether it is the smart drawing
  setLimits(lo, hi, taa) {
    this.lo = lo;
    this.hi = hi;
    this.taa = taa;
    this.want = Math.min(hi, Math.max(this.floorLo, this.want));
    if (this.apply()) this.changedAt = this.frame + 1;
  }

  // the size drawn, from the size wanted: with the smart drawing just that (a pixel or two less or
  // more each frame, gathered over the frames, is nothing you can see); without it in steps of
  // 2.5%, so the picture does not swim while the size moves. True if it changed
  apply() {
    let d = this.want;
    if (!this.taa) {
      const lo = this.floorLo;
      const q = Math.min(this.hi, Math.max(lo, Math.round(d * 40) / 40));
      const atEnd = (d <= lo + 1e-6 && this.dyn > lo + 1e-6) || (d >= this.hi - 1e-6 && this.dyn < this.hi - 1e-6);
      d = Math.abs(d - this.dyn) >= 0.02 || atEnd ? q : this.dyn;
    }
    if (d === this.dyn) return false;
    this.dyn = d;
    return true;
  }

  // a drawn frame finished on the graphics card, L ms after it began, cpu of them the processor's
  // (frameNo: which frame; now: ms). True when the drawing's size or the beat changed
  measure(frameNo, L, cpu, now) {
    this.lateHeat *= 0.95;
    if (frameNo < this.changedAt) return false;
    const up = (e, x) => (e <= 0 ? x : x > e ? e + 0.5 * (x - e) : e + 0.08 * (x - e));
    this.ema = up(this.ema, L);
    this.cpuE = up(this.cpuE, cpu);
    this.hot = L > HI * this.N * this.R ? this.hot + 1 : 0;
    return this.decide(now);
  }

  decide(now) {
    const B = this.N * this.R;
    // the graphics card's part beyond the processor's: the part the pixels make
    const card = Math.max(0.3, this.ema - this.cpuE);
    const over = this.ema > HI * B && this.hot >= 2;
    let w = this.want;
    // (the processor alone fills the frame's time: fewer pixels would not make it shorter. Not
    // when the card is far behind it: frames waiting on the card make the processor wait too, in
    // the drawing's own calls, and that time is the card's)
    this.cpuBound = this.cpuE > HI * B * 0.92 && card < 0.4 * B;
    if (over) {
      this.calm = 0;
      // (the card's part made as short as leaves the frame at MID, or at least a tenth of it; a
      // bigger step while the frames take twice their time, late as they are anyway)
      const room = Math.max(MID * B, this.cpuE + 0.1 * B) - this.cpuE;
      if (!this.cpuBound) w *= Math.max(this.ema > 2 * B ? 0.85 : 0.92, Math.min(0.99, Math.sqrt(room / card)));
    } else {
      this.calm++;
      // (more pixels only after a while of frames with room to spare, and slowly: while the frame
      // they would make still has room in it - more room left over the drawing's own size)
      if (this.calm > 20) {
        let w2 = Math.min(this.hi, w * (this.boost > 0 ? 1.015 : this.taa ? 1.004 : 1.003));
        // (to the drawing's own size first, then over it)
        if (w < 1 && w2 > 1) w2 = 1;
        const pred = this.cpuE + card * (w2 / this.dyn) ** 2;
        if (pred < (w2 > 1 + 1e-6 ? LO : MID) * B) w = w2;
      }
    }
    if (this.boost > 0) this.boost--;
    this.want = Math.min(this.hi, Math.max(this.floorLo, w));
    const lite = this.liteStep(now, over, B);
    const beat = this.beatStep(now, card, over);
    const changed = this.apply() || beat || lite;
    if (changed) this.changedAt = this.frame + 1;
    return changed;
  }

  // (the fewest pixels and still over the frame's time, the card the reason: a lighter frame, the
  // way the biggest games turn down a costly effect before they give up the beat. Back to the full
  // frame once the drawing has come all the way back up with room to spare, for a good while - a
  // step back that does not hold is not tried again for longer each time)
  liteStep(now, over, B) {
    const floor = this.want <= this.floorLo + 1e-3;
    const most = this.liteMost;
    // (the drawing itself further down only for frames that do come late)
    const need = this.lite < LITE_MAX || this.trouble;
    // (far over it: the next one sooner)
    if (over && floor && !this.cpuBound && need) this.liteStrain += this.ema > 1.25 * B ? 2 : 1;
    else this.liteStrain = Math.max(0, this.liteStrain - 1);
    if (this.liteStrain >= 24 && this.lite < most) {
      this.lite++;
      this.liteStrain = 0;
      this.liteEase = 0;
      // (stepped back down soon after going up: the next try waits longer)
      if (now - this.liteBackAt < 15000) this.liteBack = Math.min(240000, (this.liteBack || 15000) * 2);
      this.liteRetryAt = now + (this.liteBack || 15000);
      return true;
    }
    const full = this.want >= Math.min(1, this.hi) - 1e-3;
    if (this.lite > 0 && full && !over && this.ema < MID * B && now >= this.liteRetryAt) {
      if (++this.liteEase >= 180) {
        this.lite--;
        this.liteEase = 0;
        this.liteBackAt = now;
        return true;
      }
    } else this.liteEase = 0;
    return false;
  }

  // (a new beat: the frames as full as they were drawn, the lighter ones found again if need be)
  liteReset() {
    this.lite = 0;
    this.liteStrain = 0;
    this.liteEase = 0;
  }

  // a slower beat when even the fewest pixels and the lightest frames do not keep the frames on it
  // (the auto pace, and a beat that was chosen as well); a faster one, up to the one chosen, when
  // they would fit it with most of the pixels, for a few seconds on end
  beatStep(now, card, over) {
    const c = this.choices;
    const floor = this.want <= this.floorLo + 1e-3 && this.lite >= this.liteMost;
    if (over && (floor || this.cpuBound) && this.trouble) this.strain++;
    else this.strain = Math.max(0, this.strain - 2);
    if (this.strain >= 40 && this.level < c.length - 1) {
      // (a faster beat tried a moment ago that did not hold: not again for a while, longer each time)
      if (now - this.upAt < (this.onTrial ? 25000 : 8000)) {
        const b = (this.backoff[this.level] = Math.min(300000, (this.backoff[this.level] || 10000) * 2));
        this.retryAt[this.level] = now + b;
      }
      if (this.onTrial) this.trialHeld = now - this.upAt;
      this.onTrial = false;
      this.held = 0;
      this.level++;
      this.N = c[this.level];
      this.strain = 0;
      this.ease = 0;
      this.calm = 0;
      // (the pixels come back quicker after it, and the full frames)
      this.boost = 90;
      this.liteReset();
      return true;
    }
    if (this.level > 0 && now >= (this.retryAt[this.level - 1] || 0)) {
      const Bf = c[this.level - 1] * this.R;
      const d = Math.max(this.floorLo, 0.8);
      const pred = this.cpuE + card * (d / this.dyn) ** 2;
      this.ease = pred < MID * Bf ? this.ease + 1 : 0;
      // (the trial: ten seconds of frames on their beat, none late)
      this.held = this.governed && this.lateHeat < 0.3 ? this.held + 1 : 0;
      const trial = this.ease < 150 && this.held >= 200;
      if (this.ease >= 150 || trial) {
        this.onTrial = trial;
        if (trial) this.trials++;
        this.held = 0;
        this.level--;
        this.N = c[this.level];
        // (the drawing as big as the faster beat leaves room for, and no bigger than it was)
        const room = Math.max(0.05, MID * Bf - this.cpuE);
        this.want = Math.max(this.floorLo, Math.min(this.want, this.dyn * Math.sqrt(room / card)));
        this.ease = 0;
        this.strain = 0;
        this.calm = 0;
        this.upAt = now;
        return true;
      }
    } else {
      this.ease = 0;
      this.held = 0;
    }
    // (a trial that has held two minutes is the beat: the next one after a fall waits no longer)
    if (this.onTrial && now - this.upAt > 120000) {
      this.onTrial = false;
      this.trialHeld = 0;
      this.backoff[this.level] = 0;
    }
    return false;
  }

  // a drawn frame came k refreshes after its beat (the one before ran long, or the page held it up)
  lateFrame(k) {
    this.calm = 0;
    this.lateHeat += 1;
    if (this.lateHeat < 1.6) return;
    if (!this.cpuBound && this.want > this.floorLo) {
      this.want = Math.max(this.floorLo, this.want * 0.97);
      if (this.apply()) this.changedAt = this.frame + 1;
    }
    // (on trial, a phone: late frames one after another end it within half a second)
    if ((this.want <= this.floorLo + 1e-3 && this.lite >= this.liteMost) || this.cpuBound || this.onTrial) this.strain += 4 * Math.min(k, 3);
  }
}

export class Pace {
  constructor(game) {
    this.game = game;
    this.pipe = game.pipe;
    const gl = (this.gl = game.renderer.getContext());
    this.fenceOk = typeof gl.fenceSync === 'function';
    this.ctl = new PaceControl();
    this.ctl.governed = !!game.touch;
    this.mode = 'free';
    // the pipeline in the steady pace (not during the test route: game.js loop)
    this.engaged = false;
    this.justFreed = false;
    this.frozen = false;
    // the screen's refresh, measured between two animation frames with none drawn in between (the
    // one left out is quick: the gap is the screen's own)
    this.pure = new Float64Array(24);
    this.sorted = new Float64Array(24);
    this.pureN = 0;
    this.pureI = 0;
    this.pureNew = 0;
    this.lastTs = 0;
    this.lastDrawTs = 0;
    this.cb = 0;
    this.skipped = false;
    // (drawn every other refresh for a few frames, to measure it: when it is turned on, and when the
    // time between frames stops matching it; idleSkip: the card had nothing to do at the frame
    // left out)
    this.calib = 0;
    this.calibAt = -1e9;
    this.idleSkip = false;
    this.gotGap = false;
    this.drift = 1;
    this.lateRun = 0;
    // the real time from the last drawn frame to this one (ms), refreshes it was late by, and on
    // the average (the panel: how many frames a second there really are)
    this.interval = 1000 / 60;
    this.late = 0;
    this.ivE = 0;
    // (the free pace's frames: how long they take, ms - where the auto pace begins)
    this.freeMs = 0;
    // the fences in the card's queue (records kept for reuse: nothing made each frame)
    this.q = [];
    this.pool = [];
    this.pollT = 0;
    this.pollFn = () => this.poll();
    this.lastL = 0;
    // (the panel: of the last 240 frames, how many came on their beat)
    this.onTime = new Uint8Array(240);
    this.otI = 0;
    this.otN = 0;
    this.otSum = 0;
  }

  get on() {
    return this.mode !== 'free';
  }

  // the measured cost of a frame for the depth trial (render/depthtrial.js), s
  get cost() {
    return this.lastL > 0 ? this.lastL / 1000 : this.interval / 1000;
  }

  setMode(m) {
    if (!PACE_MODES.includes(m)) m = 'free';
    if (m === this.mode) return;
    this.mode = m;
    const c = this.ctl;
    const ms = c.ema;
    const at = c.dyn;
    c.mode = m === 'free' ? 'auto' : m;
    c.level = 0;
    c.retryAt.length = 0;
    c.backoff.length = 0;
    c.upAt = -1e9;
    c.pickBeat();
    // (the beat begins afresh, measured again, from the resolution it was at)
    if (this.engaged) {
      this.begin(at);
      this.startLevel(ms, at);
    }
  }

  // a frame of the free pace (s): how long they take
  freeFrame(dt) {
    const ms = dt * 1000;
    if (ms > 0 && ms < 1000) this.freeMs = this.freeMs ? this.freeMs + (ms - this.freeMs) * 0.05 : ms;
  }

  // (auto) the beat to begin with: the fastest one that frames taking ms at the drawing's size at
  // would keep at the fewest pixels. A weak card is not first made to fall behind at 60 a second
  // (none known: the fastest; the auto pace tries a faster one when it would hold)
  startLevel(ms, at) {
    const c = this.ctl;
    if (c.mode !== 'auto' || !(ms > 0) || !(at > 0)) return;
    const least = ms * Math.min(1, (c.floorLo / at) ** 2);
    let i = 0;
    while (i < c.choices.length - 1 && least > c.choices[i] * c.R) i++;
    if (i === c.level) return;
    c.level = i;
    c.N = c.choices[i];
    this.toPipe();
  }

  // the pipeline in the steady pace, or as it always was (each animation frame, game.js loop)
  engage(on) {
    if (on === this.engaged) return;
    this.engaged = on;
    const p = this.pipe;
    if (on) {
      // (the drawing at its own size, at the resolution the free pace had come to to begin with: a
      // weak card is not first given the full drawing again. The steady pace moves it from there)
      const from = (p.defaultScale ? p.scale / p.defaultScale : 1) * (p.taa && p.defaultTaaFrac ? p.taaFrac / p.defaultTaaFrac : 1);
      if (p.defaultScale) p.scale = p.defaultScale;
      if (p.defaultTaaFrac) p.taaFrac = p.defaultTaaFrac;
      p.steady = true;
      this.begin(from);
      this.startLevel(this.freeMs, from);
    } else {
      p.steady = false;
      p.dyn = 1;
      p.reflShare = 1;
      if (p.reflEveryDefault) p.reflEvery = p.reflEveryDefault;
      this.justFreed = true;
      this.drain();
    }
  }

  // (start: the drawing's size to begin with, against its own)
  begin(start = 1) {
    const c = this.ctl;
    c.want = start > 0 ? start : 1;
    c.dyn = 1;
    c.lite = 0;
    c.liteBack = 0;
    c.liteRetryAt = 0;
    c.reset();
    c.changedAt = c.frame + 1;
    this.pipe.dyn = 1;
    this.limits();
    this.calib = 6;
    this.gotGap = false;
    this.pureN = 0;
    this.pureNew = 0;
    this.lastDrawTs = 0;
    this.ivE = 0;
    this.drift = 1;
    this.lateRun = 0;
    this.otN = 0;
    this.otSum = 0;
    this.otI = 0;
  }

  // dyn's limits: those of the resolution the drawing may come down to and go up to (main.js)
  limits() {
    const p = this.pipe;
    // (the steady pace may come down further than the free one: a steady beat first, main.js)
    const lo = p.taa ? p.taaMin / p.taaFrac : (p.minScaleSteady || p.minScale || p.scale) / p.scale;
    const hi = p.taa ? p.taaMax / p.taaFrac : (p.maxScale || p.scale) / p.scale;
    this.ctl.hardLo = p.minScaleHard && !p.taa ? Math.min(1, p.minScaleHard / p.scale) : 0;
    this.ctl.setLimits(Math.min(1, lo), Math.max(1, hi), p.taa);
    p.dynMax = this.ctl.hi;
    this.toPipe();
  }

  toPipe() {
    const p = this.pipe;
    const c = this.ctl;
    p.dyn = c.dyn;
    // (the mirror under the street every frame when there is time for it: a phone draws it every
    // other one at 60 a second, main.js; and with the lighter frames, smaller)
    if (p.reflEveryDefault) p.reflEvery = c.N * c.R >= 25 ? 1 : p.reflEveryDefault;
    p.reflShare = c.lite >= 2 ? 0.5 : c.lite >= 1 ? 0.67 : 1;
  }

  // Each animation frame (ts: its time, ms): 0 to leave it out, else the game's step for it (s)
  beat(ts) {
    const iv = this.lastTs ? ts - this.lastTs : 0;
    this.lastTs = ts;
    // (the card's answers looked at here too, between the quick looks after each frame)
    if (this.q.length && !this.pollT) this.poll();
    // (the gap since an animation frame left out is the screen's own only if the card had nothing
    // left to do meanwhile: a card behind holds the animation frames back, and a gap of 30 ms is
    // then the card's, not the screen's)
    const idle = this.q.length === 0;
    if (this.skipped && this.idleSkip && idle && iv > 2 && iv < 70) {
      this.refresh(iv);
      this.gotGap = true;
    }
    this.idleSkip = false;
    const c = this.ctl;
    const R = c.R;
    if (!this.lastDrawTs || ts - this.lastDrawTs > 1000) {
      // the first frame, or back from a pause in the browser (another tab): drawn at once, the
      // game moved on as it always was (at most a twentieth of a second)
      const el = this.lastDrawTs ? ts - this.lastDrawTs : R;
      this.lastDrawTs = ts;
      this.cb = 0;
      this.skipped = false;
      this.interval = el;
      this.late = 0;
      c.frame++;
      return Math.min(0.05, el / 1000);
    }
    this.cb++;
    const el = ts - this.lastDrawTs;
    // refreshes since the last drawn frame (counted, or by the time, if the page held some up)
    const vb = Math.max(this.cb, Math.floor(el / R + 0.3));
    const n = this.calib > 0 ? 2 : c.N;
    // (while the screen is measured, a frame only once a gap was measured since the last one: a
    // frame left out with the card at nothing, and the animation frame after it. Half a second at
    // most: a card that is never done is left to it)
    if (vb < n || (this.calib > 0 && !this.gotGap && el < 500)) {
      this.skipped = true;
      this.idleSkip = idle;
      return 0;
    }
    this.gotGap = false;
    this.skipped = false;
    if (this.calib > 0) this.calib--;
    this.lastDrawTs = ts;
    this.cb = 0;
    this.interval = el;
    this.ivE = this.ivE ? this.ivE + (el - this.ivE) * 0.1 : el;
    this.late = vb - n;
    c.frame++;
    this.limits();
    // (the time between frames not what the refreshes say: the screen's refresh is not what was
    // measured, measured again. Or frames late one after another with time to spare in them: the
    // browser itself gives fewer frames than the screen shows - a phone saving its battery)
    this.drift += (el / (vb * R) - this.drift) * 0.05;
    this.lateRun = this.late > 0 && c.ema < 0.5 * n * R ? this.lateRun + 1 : 0;
    // (not again and again: a card that keeps falling behind moves the time between frames too)
    if (this.calib === 0 && ts - this.calibAt > 20000 && (this.drift < 0.85 || this.drift > 1.18 || this.lateRun > 30)) {
      this.calib = 6;
      this.calibAt = ts;
      this.drift = 1;
      this.lateRun = 0;
      this.pureN = 0;
      this.pureNew = 0;
    }
    if (this.calib === 0) {
      const ok = this.late === 0 ? 1 : 0;
      if (this.otN < this.onTime.length) this.otN++;
      else this.otSum -= this.onTime[this.otI];
      this.onTime[this.otI] = ok;
      this.otSum += ok;
      this.otI = (this.otI + 1) % this.onTime.length;
      if (this.late > 0 && !this.frozen) {
        c.lateFrame(this.late);
        this.toPipe();
      }
    }
    return Math.min(0.05, (vb * R) / 1000);
  }

  // a gap between two animation frames with nothing drawn between them (ms): the screen's refresh
  refresh(iv) {
    this.pure[this.pureI] = iv;
    this.pureI = (this.pureI + 1) % this.pure.length;
    if (this.pureN < this.pure.length) this.pureN++;
    if (++this.pureNew < (this.calib > 0 ? 4 : 8)) return;
    this.pureNew = 0;
    // the middle one of them (one held up by the page does not count)
    const a = this.sorted;
    const n = this.pureN;
    for (let i = 0; i < n; i++) {
      const v = this.pure[i];
      let j = i;
      while (j > 0 && a[j - 1] > v) {
        a[j] = a[j - 1];
        j--;
      }
      a[j] = v;
    }
    const med = a[n >> 1];
    // (a screen refreshes 24 to 250 times a second - and a browser saving the battery gives 30
    // animation frames a second, the screen as far as the steady pace goes: a gap outside that is
    // not a screen's)
    if (med < 4 || med > 1000 / 23) return;
    let R = med;
    for (const hz of SNAP) {
      const r = 1000 / hz;
      if (Math.abs(med - r) < r * 0.035) {
        R = r;
        break;
      }
    }
    const c = this.ctl;
    if (Math.abs(R - c.R) > c.R * 0.03) {
      c.setRefresh(R);
      this.toPipe();
    }
  }

  // the frame is sent to the graphics card (t0: when it began, t1: now; drawn: the city was drawn):
  // a fence after it in the card's queue, looked at until the card has passed it
  sent(t0, t1, drawn) {
    if (!this.fenceOk || this.q.length >= 6) return;
    const gl = this.gl;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!sync) return;
    gl.flush();
    const f = this.pool.pop() || { sync: null, t0: 0, t1: 0, seen: 0, drawn: false, n: 0 };
    f.sync = sync;
    f.t0 = t0;
    f.t1 = t1;
    f.seen = t1;
    f.drawn = drawn;
    f.n = this.ctl.frame;
    this.q.push(f);
    if (!this.pollT) this.pollT = setTimeout(this.pollFn, 1);
  }

  poll() {
    this.pollT = 0;
    const gl = this.gl;
    const now = performance.now();
    while (this.q.length) {
      const f = this.q[0];
      if (gl.getSyncParameter(f.sync, gl.SYNC_STATUS) !== gl.SIGNALED) {
        f.seen = now;
        break;
      }
      gl.deleteSync(f.sync);
      f.sync = null;
      this.q.shift();
      this.pool.push(f);
      // (finished somewhere between the last look and this one)
      const L = (f.seen + now) / 2 - f.t0;
      this.lastL = L;
      if (f.drawn && !this.frozen && this.engaged && this.ctl.measure(f.n, L, f.t1 - f.t0, now)) this.toPipe();
    }
    // (looked at again soon while the card should be at it; after that, at each animation frame)
    if (this.q.length && now - this.q[0].t1 < this.ctl.N * this.ctl.R * 1.5) this.pollT = setTimeout(this.pollFn, 2);
  }

  drain() {
    if (this.pollT) clearTimeout(this.pollT);
    this.pollT = 0;
    for (const f of this.q) {
      this.gl.deleteSync(f.sync);
      f.sync = null;
      this.pool.push(f);
    }
    this.q.length = 0;
  }

  // the performance panel's line (game/perf.js)
  line() {
    if (!this.on) return tr('קצב: רגיל (כמה שיותר פריימים)', 'Pace: normal (as many frames as possible)');
    if (!this.engaged) return tr('קצב: יציב (עומד בזמן מסלול המבחן)', 'Pace: steady (keeps up with the test route)');
    const c = this.ctl;
    // (a tenth only where there is one: 1000 / (2 * 16.67) is 30, not 30.0)
    const f1 = (v) => {
      const r = v < 50 ? Math.round(v * 10) / 10 : Math.round(v);
      return r % 1 ? r.toFixed(1) : String(r);
    };
    const fps = 1000 / (c.N * c.R);
    const name = { auto: tr('יציב, אוטומטי', 'Steady, automatic'), 60: tr('יציב 60', 'Steady 60'), 30: tr('יציב 30', 'Steady 30') }[this.mode];
    const ot = this.otN ? Math.round((this.otSum / this.otN) * 100) : 100;
    const hz = Math.round(1000 / c.R);
    // (a beat that was chosen, and a slower one kept: it did not hold here)
    const top = 1000 / (c.choices[0] * c.R);
    const held = this.mode !== 'auto' && c.level > 0 ? tr(` (${f1(top)} לא מחזיק במחשב הזה)`, ` (${f1(top)} doesn't hold on this computer)`) : '';
    // (how many frames a second there really are)
    const real = this.ivE > 0 ? tr(` · בפועל ${(1000 / this.ivE).toFixed(1)}`, ` · actually ${(1000 / this.ivE).toFixed(1)}`) : '';
    // (the card not enough: the slowest beat, the fewest pixels and the lightest frames, frames late)
    const floor = !c.cpuBound && c.level >= c.choices.length - 1 && c.want <= c.floorLo + 1e-3 && c.lite >= c.liteMost && c.ema > HI * c.N * c.R && ot < 90;
    const why = c.cpuBound ? tr(' · המעבד מגביל', ' · the CPU is the limit') : floor ? tr(` · כרטיס המסך לא מספיק ל-${Math.round(fps)} גם ברזולוציה הנמוכה ביותר`, ` · the graphics card isn't enough for ${Math.round(fps)} even at the lowest resolution`) : '';
    const lite = c.lite >= 2 ? tr(' · השתקפות ברזולוציה נמוכה מאוד', ' · reflections at very low resolution') : c.lite >= 1 ? tr(' · השתקפות ברזולוציה נמוכה', ' · reflections at low resolution') : '';
    // (the trials of the faster beat, a phone: how many, and how the last one went)
    const tries = c.trials ? tr(` · ניסיונות לקצב מהיר: ${c.trials}${c.onTrial ? ' (בניסיון עכשיו)' : c.trialHeld > 0 ? ` (האחרון החזיק ${(c.trialHeld / 1000).toFixed(0)} שנ׳)` : ' (מחזיק)'}`, ` · tries at a faster pace: ${c.trials}${c.onTrial ? tr(' (בניסיון עכשיו)', ' (trying it now)') : c.trialHeld > 0 ? tr(` (האחרון החזיק ${(c.trialHeld / 1000).toFixed(0)} שנ׳)`, ` (the last one held ${(c.trialHeld / 1000).toFixed(0)} s)`) : tr(' (מחזיק)', ' (holding)')}`) : '';
    return tr(`קצב: ${name} · ${f1(fps)} בשנייה${held}${real} · מסך ${hz}Hz · בזמן ${ot}% · רזולוציה ${Math.round(this.pipe.dyn * 100)}%${lite} · פריים עד סוף הציור ${c.ema.toFixed(1)}ms (מעבד ${c.cpuE.toFixed(1)})${why}${tries}${this.calib > 0 ? ' · מודד את המסך' : ''}`, `Pace: ${name} · ${f1(fps)} a second${held}${real} · screen ${hz}Hz · on time ${ot}% · resolution ${Math.round(this.pipe.dyn * 100)}%${lite} · frame to end of drawing ${c.ema.toFixed(1)}ms (CPU ${c.cpuE.toFixed(1)})${why}${tries}${this.calib > 0 ? tr(' · מודד את המסך', ' · measuring the screen') : ''}`);
  }
}
