// Neckline analysis: pure functions, no DOM. Runs on every camera frame.
//
// Pipeline:
//   measure()     -> classify each pixel as hair / skin, find the natural
//                    hairline and the neck edges.
//   proposeLine() -> build the cut line from barber rules for a chosen style.
//   evaluate()    -> mark the zone below the line and the hairs left in it,
//                    and produce a Hebrew instruction for whoever is cutting.

// Average adult neck width seen from behind. Used only to turn pixels into
// centimetres for the taper bands and the tolerance below the line.
export const NECK_WIDTH_CM = 12;
export const LINE_SAMPLES = 49;

// ---------- small helpers ----------

function histMedian(hist, total) {
  let acc = 0;
  const half = total / 2;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (acc >= half) return v;
  }
  return 255;
}

function integral(a, w, h) {
  const W = w + 1;
  const I = new Int32Array(W * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    const src = y * w;
    const dst = (y + 1) * W;
    const up = y * W;
    for (let x = 0; x < w; x++) {
      row += a[src + x];
      I[dst + x + 1] = I[up + x + 1] + row;
    }
  }
  return I;
}

function boxMean(I, w, h, x, y, r) {
  const x0 = x - r < 0 ? 0 : x - r;
  const x1 = x + r > w - 1 ? w - 1 : x + r;
  const y0 = y - r < 0 ? 0 : y - r;
  const y1 = y + r > h - 1 ? h - 1 : y + r;
  const W = w + 1;
  const s =
    I[(y1 + 1) * W + x1 + 1] - I[y0 * W + x1 + 1] - I[(y1 + 1) * W + x0] + I[y0 * W + x0];
  return s / ((x1 - x0 + 1) * (y1 - y0 + 1));
}

function median(arr) {
  const a = arr.filter((v) => Number.isFinite(v)).sort((p, q) => p - q);
  if (!a.length) return NaN;
  return a[Math.floor(a.length / 2)];
}

function percentile(arr, p) {
  const a = Array.from(arr).filter(Number.isFinite).sort((x, y) => x - y);
  if (!a.length) return NaN;
  return a[Math.min(a.length - 1, Math.max(0, Math.round(p * (a.length - 1))))];
}

function odd(n) {
  n = Math.max(1, Math.round(n));
  return n % 2 ? n : n + 1;
}

function fillGaps(a) {
  const n = a.length;
  let first = -1;
  for (let i = 0; i < n; i++) if (Number.isFinite(a[i])) { first = i; break; }
  if (first < 0) return false;
  for (let i = 0; i < first; i++) a[i] = a[first];
  let last = first;
  for (let i = first + 1; i < n; i++) {
    if (Number.isFinite(a[i])) {
      for (let k = last + 1; k < i; k++) a[k] = a[last] + ((a[i] - a[last]) * (k - last)) / (i - last);
      last = i;
    }
  }
  for (let i = last + 1; i < n; i++) a[i] = a[last];
  return true;
}

function medianFilter(a, win) {
  const half = (win - 1) >> 1;
  const out = new Float32Array(a.length);
  const buf = [];
  for (let i = 0; i < a.length; i++) {
    buf.length = 0;
    for (let k = i - half; k <= i + half; k++) buf.push(a[Math.min(a.length - 1, Math.max(0, k))]);
    buf.sort((p, q) => p - q);
    out[i] = buf[half];
  }
  return out;
}

function boxFilter(a, win) {
  const half = (win - 1) >> 1;
  const out = new Float32Array(a.length);
  for (let i = 0; i < a.length; i++) {
    let s = 0;
    for (let k = i - half; k <= i + half; k++) s += a[Math.min(a.length - 1, Math.max(0, k))];
    out[i] = s / win;
  }
  return out;
}

function sampleArray(a, x) {
  if (x <= 0) return a[0];
  if (x >= a.length - 1) return a[a.length - 1];
  const i = Math.floor(x);
  const t = x - i;
  return a[i] * (1 - t) + a[i + 1] * t;
}

// ---------- 1. measure ----------

/**
 * @param {Uint8ClampedArray} rgba  frame pixels (w*h*4)
 * @param {number} w
 * @param {number} h
 * @param {{mask: Uint8Array, ids: {bg:number, hair:number, body:number, face:number, clothes:number}}|null} ml
 *        optional category mask from the on-device segmentation model, same size as the frame
 */
export function measure(rgba, w, h, ml) {
  const n = w * h;
  const Y = new Uint8ClampedArray(n);
  const Cb = new Uint8ClampedArray(n);
  const Cr = new Uint8ClampedArray(n);
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    const r = rgba[j], g = rgba[j + 1], b = rgba[j + 2];
    Y[i] = 0.299 * r + 0.587 * g + 0.114 * b;
    Cb[i] = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
    Cr[i] = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
  }

  // Use the model only when it clearly sees a person with hair and skin.
  let mlOk = false;
  let mask = null, ids = null;
  if (ml && ml.mask && ml.mask.length === n) {
    mask = ml.mask;
    ids = ml.ids;
    let cBg = 0, cHair = 0, cSkin = 0, cCl = 0;
    for (let i = 0; i < n; i++) {
      const m = mask[i];
      if (m === ids.bg) cBg++;
      else if (m === ids.hair) cHair++;
      else if (m === ids.body || m === ids.face) cSkin++;
      else if (m === ids.clothes) cCl++;
    }
    mlOk = n - cBg - cCl > 0.15 * n && cHair > 0.02 * n && cSkin > 0.02 * n;
  }

  // Colour prototypes for hair and skin.
  const hH = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)];
  const hS = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)];
  let nH = 0, nS = 0;
  if (mlOk) {
    for (let i = 0; i < n; i++) {
      const m = mask[i];
      if (m === ids.hair) { hH[0][Y[i]]++; hH[1][Cb[i]]++; hH[2][Cr[i]]++; nH++; }
      else if (m === ids.body || m === ids.face) { hS[0][Y[i]]++; hS[1][Cb[i]]++; hS[2][Cr[i]]++; nS++; }
    }
  }
  if (!mlOk || nH < 50 || nS < 50) {
    // No model (or it is unsure): skin = skin-toned chroma in the centre band,
    // hair = pixels clearly darker than that skin.
    hH.forEach((a) => a.fill(0));
    hS.forEach((a) => a.fill(0));
    nH = 0; nS = 0;
    const x0 = Math.floor(0.2 * w), x1 = Math.ceil(0.8 * w);
    const y0 = Math.floor(0.03 * h), y1 = Math.floor(0.92 * h);
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const i = y * w + x;
        if (Cr[i] >= 135 && Cr[i] <= 180 && Cb[i] >= 78 && Cb[i] <= 130 && Y[i] > 70) {
          hS[0][Y[i]]++; hS[1][Cb[i]]++; hS[2][Cr[i]]++; nS++;
        }
      }
    }
    if (nS < 50) return { ok: false, reason: 'noneck', w, h, mlOk };
    const skinY = histMedian(hS[0], nS);
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const i = y * w + x;
        if (Y[i] < skinY - 45 && Y[i] < 120) { hH[0][Y[i]]++; hH[1][Cb[i]]++; hH[2][Cr[i]]++; nH++; }
      }
    }
    mlOk = false;
  }
  if (nH < 0.01 * n || nH < 50) return { ok: false, reason: 'nohair', w, h, mlOk };
  if (nS < 50) return { ok: false, reason: 'noneck', w, h, mlOk };

  const hairP = { y: histMedian(hH[0], nH), cb: histMedian(hH[1], nH), cr: histMedian(hH[2], nH) };
  const skinP = { y: histMedian(hS[0], nS), cb: histMedian(hS[1], nS), cr: histMedian(hS[2], nS) };
  const lowContrast = skinP.y - hairP.y < 30;

  // Person mask from the model, dilated so stray hairs at its edge still count.
  let person = null;
  if (mlOk) {
    person = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const m = mask[i];
      person[i] = m !== ids.bg && m !== ids.clothes ? 1 : 0;
    }
    const I = integral(person, w, h);
    const rr = Math.max(2, Math.round(w / 80));
    const dil = new Uint8Array(n);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) dil[y * w + x] = boxMean(I, w, h, x, y, rr) > 0 ? 1 : 0;
    person = dil;
  }

  // Per-pixel classification: nearest prototype, chroma weighted up because
  // skin is warm and hair is neutral even when lighting changes brightness.
  const WC = 2.0;
  const T2 = 75 * 75;
  const hair = new Uint8Array(n);
  const skin = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const a = Y[i] - hairP.y, b = (Cb[i] - hairP.cb) * WC, c = (Cr[i] - hairP.cr) * WC;
    const dh = a * a + b * b + c * c;
    const d = Y[i] - skinP.y, e = (Cb[i] - skinP.cb) * WC, f = (Cr[i] - skinP.cr) * WC;
    const ds = d * d + e * e + f * f;
    const inPerson = person ? person[i] === 1 : Math.min(dh, ds) < T2;
    if (!inPerson) continue;
    if (dh < ds) hair[i] = 1;
    else skin[i] = 1;
  }

  const Ih = integral(hair, w, h);
  const Is = integral(skin, w, h);
  const r = Math.max(2, Math.round(w / 64));

  // Bottom of the dense hair mass in one column = the natural hairline there.
  // Thin stray hairs get averaged away by the box filter, so they do not count.
  const gapMax = 3 * r;
  function hairlineAt(x) {
    let started = false, last = -1, gap = 0;
    for (let y = 0; y < h; y++) {
      const dh = boxMean(Ih, w, h, x, y, r);
      if (!started) {
        if (dh > 0.55) { started = true; last = y; }
        else if (y > 0.85 * h) break;
        continue;
      }
      if (dh > 0.5) { last = y; gap = 0; }
      else if (++gap > gapMax) break;
    }
    if (!started) return NaN;
    if (last + 2 * r >= h) return NaN;
    if (boxMean(Is, w, h, x, last + 2 * r, r) < 0.35) return NaN;
    return last;
  }

  const cx0 = Math.round(w / 2);
  const centre = [];
  for (let x = Math.round(0.4 * w); x <= Math.round(0.6 * w); x += 2) centre.push(hairlineAt(x));
  const validCentre = centre.filter(Number.isFinite);
  if (validCentre.length < 0.4 * centre.length) return { ok: false, reason: 'nohairline', w, h, mlOk };
  const hc = median(validCentre);

  // Neck edges: the skin run through the centre, a little below the hairline.
  function skinRun(y) {
    let seed = -1;
    for (let d = 0; d < 0.2 * w && seed < 0; d += 2) {
      if (boxMean(Is, w, h, cx0 + d, y, r) > 0.5) seed = cx0 + d;
      else if (boxMean(Is, w, h, cx0 - d, y, r) > 0.5) seed = cx0 - d;
    }
    if (seed < 0) return null;
    let l = seed, rgt = seed;
    while (l > 0 && boxMean(Is, w, h, l - 1, y, r) > 0.3) l--;
    while (rgt < w - 1 && boxMean(Is, w, h, rgt + 1, y, r) > 0.3) rgt++;
    return [l, rgt];
  }
  const ls = [], rs = [];
  const yb0 = Math.round(hc + 3 * r), yb1 = Math.min(h - 1, Math.round(hc + 3 * r + 0.08 * h));
  for (let y = yb0; y <= yb1; y += 2) {
    const run = skinRun(y);
    if (run) { ls.push(run[0]); rs.push(run[1]); }
  }
  if (ls.length < 3) return { ok: false, reason: 'noneck', w, h, mlOk };
  const L = median(ls), R = median(rs);
  const NW = R - L;
  if (NW < 0.12 * w) return { ok: false, reason: 'noneck', w, h, mlOk };
  const cx = (L + R) / 2;
  const pxPerCm = NW / NECK_WIDTH_CM;

  // Natural hairline across the whole neck.
  const len = R - L + 1;
  let hl = new Float32Array(len);
  let valid = 0;
  for (let k = 0; k < len; k++) {
    const v = hairlineAt(L + k);
    hl[k] = Number.isFinite(v) && Math.abs(v - hc) < 0.3 * NW ? v : NaN;
    if (Number.isFinite(hl[k])) valid++;
  }
  if (valid < 0.4 * len || !fillGaps(hl)) return { ok: false, reason: 'nohairline', w, h, mlOk };
  hl = boxFilter(medianFilter(hl, odd(Math.max(5, NW / 25))), odd(Math.max(5, NW / 18)));

  // Head tilt: slope of the natural hairline over the middle of the neck.
  let sx = 0, sy = 0, sxx = 0, sxy = 0, cnt = 0;
  for (let k = Math.round(0.15 * len); k < Math.round(0.85 * len); k++) {
    const x = k, y = hl[k];
    sx += x; sy += y; sxx += x * x; sxy += x * y; cnt++;
  }
  const slope = cnt > 2 ? (cnt * sxy - sx * sy) / (cnt * sxx - sx * sx || 1) : 0;
  const tiltDeg = (Math.atan(slope) * 180) / Math.PI;

  // Barber rule: both sides level -> mirror the hairline around the neck centre.
  const hs = new Float32Array(len);
  for (let k = 0; k < len; k++) {
    const mirror = 2 * cx - (L + k) - L;
    hs[k] = (hl[k] + sampleArray(hl, mirror)) / 2;
  }

  const framing = [];
  if (L <= 1 || R >= w - 2) framing.push('cut');
  else if (NW < 0.35 * w) framing.push('far');
  if (hc < 0.18 * h) framing.push('aimUp');
  else if (hc > 0.75 * h) framing.push('aimDown');

  return {
    ok: true, w, h, mlOk, hair, skin, Ih, Is, r,
    hairP, skinP, lowContrast,
    hc, L, R, NW, cx, pxPerCm, hl, hs, tiltDeg, framing,
  };
}

// ---------- 2. propose a line ----------

/**
 * Styles (barber terms):
 *  taper   - follows the natural hairline, fades upward. Most recommended.
 *  rounded - level line with rounded corners.
 *  square  - level ("blocked") line with sharp corners.
 */
export function proposeLine(meas, style) {
  const { L, R, NW, hs } = meas;
  const inset = 0.04 * NW;
  const xa = L + inset, xb = R - inset;
  const ys = new Float32Array(LINE_SAMPLES);
  const xsAt = (i) => xa + ((xb - xa) * i) / (LINE_SAMPLES - 1);
  for (let i = 0; i < LINE_SAMPLES; i++) ys[i] = sampleArray(hs, xsAt(i) - L);
  if (style === 'rounded' || style === 'square') {
    // Level line where most of the natural hairline ends, so the shape is
    // full without cutting deep into the dense hair.
    const base = percentile(ys, 0.65);
    const halfW = (xb - xa) / 2;
    const rr = (style === 'rounded' ? 0.4 : 0.08) * halfW;
    const mid = (xa + xb) / 2;
    for (let i = 0; i < LINE_SAMPLES; i++) {
      const dx = Math.abs(xsAt(i) - mid);
      const t = dx - (halfW - rr);
      ys[i] = t > 0 ? base - (rr - Math.sqrt(Math.max(0, rr * rr - t * t))) : base;
    }
  }
  return { xa, xb, ys, style };
}

export function lineAt(line, x, offsetPx = 0) {
  const { xa, xb, ys } = line;
  const u = ((x - xa) / (xb - xa)) * (ys.length - 1);
  return sampleArray(ys, u) + offsetPx;
}

// ---------- 3. evaluate against a line ----------

const SIDE = { left: 'בצד שמאל', center: 'באמצע', right: 'בצד ימין' };

/**
 * zone values: 0 = outside, 1 = should be clean (below the line), 2 = hair to remove.
 * Left/right are as seen on screen. With the back camera this is also the
 * person's own left/right.
 */
export function evaluate(meas, line, offsetPx = 0) {
  const { w, h, hair, skin, Is, r, L, R, NW, cx, pxPerCm } = meas;
  const n = w * h;
  const zone = new Uint8Array(n);
  const counts = { left: 0, center: 0, right: 0 };
  const tol = Math.max(1, Math.round(0.15 * pxPerCm)); // ~1.5 mm grace under the line
  // Only between the neck edges: beyond them is head hair, ears or background.
  const edge = Math.ceil(r / 2) + 1;
  const x0 = Math.max(1, Math.ceil(L) + edge), x1 = Math.min(w - 2, Math.floor(R) - edge);
  const minCollar = Math.round(1.5 * pxPerCm);
  const collarRun = Math.max(3, Math.round(0.8 * pxPerCm));

  for (let x = x0; x <= x1; x++) {
    const ly = lineAt(line, x, offsetPx);
    const yStart = Math.max(1, Math.ceil(ly + tol));
    // Stop at the collar: a long run without skin, well below the line.
    let yEnd = h - 1, run = 0;
    for (let y = Math.ceil(ly + minCollar); y < h - 1; y++) {
      if (boxMean(Is, w, h, x, y, r) < 0.25) {
        if (++run >= collarRun) { yEnd = y - run + 1 - r; break; }
      } else run = 0;
    }
    const rel = (x - cx) / (NW / 2);
    const region = rel < -0.33 ? 'left' : rel > 0.33 ? 'right' : 'center';
    for (let y = yStart; y < yEnd; y++) {
      const i = y * w + x;
      if (hair[i]) {
        // Ignore lone speckles: a real hair has hair-coloured neighbours.
        const nb = hair[i - 1] + hair[i + 1] + hair[i - w] + hair[i + w] +
          hair[i - w - 1] + hair[i - w + 1] + hair[i + w - 1] + hair[i + w + 1];
        if (nb >= 1) { zone[i] = 2; counts[region]++; }
        else zone[i] = 1;
      } else if (skin[i]) zone[i] = 1;
    }
  }

  const thr = Math.max(8, 0.04 * pxPerCm * pxPerCm);
  const regions = Object.keys(counts).filter((k) => counts[k] > thr).sort((a, b) => counts[b] - counts[a]);
  let message, level;
  if (regions.length) {
    const where = regions.length === 3 ? 'בכל הרוחב' : regions.map((k) => SIDE[k]).join(' ו');
    message = `נשארו שערות מתחת לקו – ${where}`;
    level = 'todo';
  } else {
    message = 'מעולה! מתחת לקו נקי ✓';
    level = 'done';
  }
  return { zone, counts, thr, regions, message, level };
}

// ---------- 4. framing / setup messages ----------

const REASON = {
  nohair: 'לא רואה שיער – כווני את המצלמה אל העורף',
  nohairline: 'כווני כך שקו השיער יהיה באמצע המסך',
  noneck: 'לא מזהה את הצוואר – צריך לראות עור מתחת לקו השיער',
};
const FRAMING = {
  cut: 'התרחקי קצת – צריך לראות את שני צידי הצוואר',
  far: 'התקרבי קצת לעורף',
  aimUp: 'הזיזי את המצלמה קצת למעלה',
  aimDown: 'הזיזי את המצלמה קצת למטה',
};

export function setupMessage(meas) {
  if (!meas.ok) return { message: REASON[meas.reason] || REASON.nohair, level: 'setup' };
  if (meas.framing.length) return { message: FRAMING[meas.framing[0]], level: 'setup' };
  if (Math.abs(meas.tiltDeg) > 6) return { message: 'הראש מוטה – בקשי ממנו ליישר את הראש', level: 'setup' };
  return null;
}
