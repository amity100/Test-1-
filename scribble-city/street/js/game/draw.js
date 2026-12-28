// The pen: whatever is drawn over the street becomes part of it. Three tools - the pencil builds what is drawn (a closed outline
// stands up where it was drawn, in the sky it falls; a line along the ground becomes a wall), the eraser rubs out what it is
// scrubbed over (a house, a car, a palm, a drawn thing), the scissors cut through what the line crosses (its top falls).
// E (or the pen's button) to take up the pen and put it down; 1, 2, 3 for the tools; while a stroke is drawn the street slows.
import * as THREE from 'three';
import { sfx, audio } from '../core/sfx.js';

const UP = new THREE.Vector3(0, 1, 0);
const COLORS = [
  [0.86, 0.79, 0.68],
  [0.96, 0.47, 0.64],
  [0.32, 0.74, 0.78],
  [0.97, 0.74, 0.32],
  [0.68, 0.33, 0.25],
  [0.42, 0.4, 0.5],
];
const css = (c, a = 1) => `rgba(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)},${a})`;

const ICON = {
  build: '<svg viewBox="0 0 24 24"><path d="M4 20l1.2-4.6L15.6 5a2 2 0 012.8 0l.6.6a2 2 0 010 2.8L8.6 18.8z" fill="#ffd36b" stroke="#2a1a14" stroke-width="1.4" stroke-linejoin="round"/><path d="M4 20l1.2-4.6 3.4 3.4z" fill="#f4e3c8" stroke="#2a1a14" stroke-width="1.2" stroke-linejoin="round"/><path d="M4 20l.5-1.9 1.4 1.4z" fill="#2a1a14"/></svg>',
  erase: '<svg viewBox="0 0 24 24"><path d="M3.5 15.5l8.6-8.6a2 2 0 012.8 0l3.7 3.7a2 2 0 010 2.8l-5.4 5.4H9z" fill="#ff8fb3" stroke="#2a1a14" stroke-width="1.4" stroke-linejoin="round"/><path d="M3.5 15.5L7.2 11.8 12.4 17 11.2 18.8H9z" fill="#f4e3c8" stroke="#2a1a14" stroke-width="1.2" stroke-linejoin="round"/><path d="M13 20h7" stroke="#f4e3c8" stroke-width="1.6" stroke-linecap="round"/></svg>',
  cut: '<svg viewBox="0 0 24 24"><circle cx="6.5" cy="17.5" r="3" fill="none" stroke="#f4e3c8" stroke-width="1.8"/><circle cx="17.5" cy="17.5" r="3" fill="none" stroke="#f4e3c8" stroke-width="1.8"/><path d="M8.6 15.3L18.5 3.5M15.4 15.3L5.5 3.5" stroke="#cfd8e6" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="11.6" r="1" fill="#2a1a14"/></svg>',
};
const HINT = {
  build: 'לצייר צורה סגורה – והיא קמה ברחוב. בשמיים – היא נופלת. עיגול – כדור שמתגלגל. קו לאורך הרצפה – חומה.',
  erase: 'לשפשף על בניין, מכונית או דקל – והם נמחקים.',
  cut: 'להעביר קו דרך בניין או דקל – והם נחתכים, והחלק העליון נופל.',
};

export function buildDraw({ camera, editor, player, post, touch }) {
  // ---- the page's parts: the pen's button, the tools, the sheet one draws on, the line that says what the tool does
  const el = (tag, id, html) => {
    const e = document.createElement(tag);
    if (id) e.id = id;
    if (html) e.innerHTML = html;
    return e;
  };
  const sheet = el('canvas', 'drawc');
  const pen = el('button', 'pen', `${ICON.build}<span>${touch ? 'לצייר' : 'לצייר · E'}</span>`);
  const bar = el('div', 'tools');
  const hint = el('div', 'drawHint');
  const tools = {};
  for (const [k, label, key] of [['build', 'לבנות', '1'], ['erase', 'למחוק', '2'], ['cut', 'לחתוך', '3']]) {
    const b = el('button', null, `${ICON[k]}<span>${label}${touch ? '' : ` <kbd>${key}</kbd>`}</span>`);
    b.dataset.tool = k;
    b.onclick = (e) => {
      e.stopPropagation();
      setTool(k);
    };
    bar.appendChild(b);
    tools[k] = b;
  }
  const chips = el('div', 'chips');
  COLORS.forEach((c, i) => {
    const b = el('button');
    b.style.background = css(c);
    b.onclick = (e) => {
      e.stopPropagation();
      color = i;
      for (const x of chips.children) x.classList.toggle('on', x === b);
      sfx.tap();
    };
    chips.appendChild(b);
  });
  bar.appendChild(chips);
  sheet.hidden = true;
  bar.hidden = true;
  hint.hidden = true;
  pen.hidden = true;
  document.body.append(sheet, bar, hint, pen);
  const g2 = sheet.getContext('2d');
  let dpr = 1;
  const size = () => {
    dpr = Math.min(2, devicePixelRatio || 1);
    sheet.width = Math.round(innerWidth * dpr);
    sheet.height = Math.round(innerHeight * dpr);
  };
  size();
  addEventListener('resize', size);

  // ---- the state
  let active = false, tool = 'build', color = 0;
  let stroke = null; // {pts:[{x,y,t}], tool}
  const fading = []; // strokes let go of: {pts, tool, t, col, closed}
  let timeScale = 1;
  let pencilSnd = null;
  const scrub = new Map(); // what the eraser has been over, and how long: key -> {hit, len}
  const rc = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const rayAt = (p) => {
    ndc.set((p.x / innerWidth) * 2 - 1, -(p.y / innerHeight) * 2 + 1);
    rc.setFromCamera(ndc, camera);
    return rc.ray.clone();
  };
  const base = { sat: null, pencil: null };

  function setTool(k) {
    tool = k;
    for (const [n, b] of Object.entries(tools)) b.classList.toggle('on', n === k);
    chips.hidden = k !== 'build';
    hint.textContent = HINT[k];
    sheet.dataset.tool = k;
    sfx.tap();
  }
  function setActive(on) {
    if (on === active) return;
    active = on;
    audio();
    sheet.hidden = bar.hidden = hint.hidden = !on;
    pen.classList.toggle('on', on);
    pen.querySelector('span').textContent = on ? (touch ? 'לחזור' : 'לחזור · E') : touch ? 'לצייר' : 'לצייר · E';
    if (on) {
      if (document.exitPointerLock && document.pointerLockElement) document.exitPointerLock();
      player.wantLock = false;
      setTool(tool);
    } else {
      player.wantLock = !touch;
      endStroke(true);
    }
    sfx.tap();
  }
  pen.onclick = (e) => {
    e.stopPropagation();
    setActive(!active);
  };
  chips.children[0].classList.add('on');

  addEventListener('keydown', (e) => {
    if (!pen.hidden && e.code === 'KeyE' && !e.repeat) setActive(!active);
    if (!active) return;
    if (e.code === 'Escape') setActive(false);
    if (e.code === 'Digit1') setTool('build');
    if (e.code === 'Digit2') setTool('erase');
    if (e.code === 'Digit3') setTool('cut');
  });
  sheet.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    setActive(false);
  });

  // ---- drawing
  sheet.addEventListener('pointerdown', (e) => {
    if (e.button === 2) return;
    sheet.setPointerCapture(e.pointerId);
    stroke = { pts: [{ x: e.clientX, y: e.clientY, t: performance.now() }], tool, id: e.pointerId, len: 0 };
    scrub.clear();
    pencilSnd = tool === 'cut' ? null : sfx.pencil();
    if (tool === 'erase') scrubAt(stroke.pts[0], 0);
    e.preventDefault();
  });
  sheet.addEventListener('pointermove', (e) => {
    if (!stroke || e.pointerId !== stroke.id) return;
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ev of evs.length ? evs : [e]) {
      const last = stroke.pts[stroke.pts.length - 1];
      const p = { x: ev.clientX, y: ev.clientY, t: performance.now() };
      const d = Math.hypot(p.x - last.x, p.y - last.y);
      if (d < 2.5) continue;
      stroke.pts.push(p);
      stroke.len += d;
      if (stroke.tool === 'erase') scrubAt(p, d);
      if (pencilSnd) pencilSnd.set(d / Math.max(1, p.t - last.t) * 1000);
    }
  });
  const up = (e) => {
    if (!stroke || e.pointerId !== stroke.id) return;
    endStroke(false);
  };
  sheet.addEventListener('pointerup', up);
  sheet.addEventListener('pointercancel', (e) => {
    if (stroke && e.pointerId === stroke.id) endStroke(true);
  });

  // the eraser: what it is over, how far it has been rubbed; rubbed enough and it goes
  const keyOf = (h) => (h.kind === 'lot' ? 'l' + h.i : h.kind === 'palm' ? 'p' + h.i : h.kind === 'solid' ? h.S : h.kind === 'car' ? (h.ref.mover || h.ref.stat || h.ref.parked) : null);
  function scrubAt(p, d) {
    const h = editor.pick(rayAt(p));
    if (!h) return;
    const k = keyOf(h);
    if (!k) return;
    const s = scrub.get(k) || { hit: h, len: 0, done: false };
    s.len += d + 4;
    s.hit = h;
    scrub.set(k, s);
    // (a house wants a good rub, a car or a palm less)
    if (!s.done && s.len > need(h)) {
      s.done = editor.erase(h);
      // (one thing at a time: what else the eraser went over on the way has to be rubbed again)
      if (s.done) for (const v of scrub.values()) if (v !== s && !v.done) v.len = 0;
    }
  }
  const need = (h) => (h.kind === 'lot' ? 70 : 34);

  function endStroke(cancel) {
    if (pencilSnd) {
      pencilSnd.stop();
      pencilSnd = null;
    }
    if (!stroke) return;
    const s = stroke;
    stroke = null;
    if (cancel || s.pts.length < 2) return;
    let closed = false, ok = false;
    if (s.tool === 'build') ({ closed, ok } = build(s.pts));
    else if (s.tool === 'cut') ok = cut(s.pts);
    else if (s.tool === 'erase') {
      // (let go: the thing rubbed most goes too, if it was rubbed nearly enough - only that one)
      let best = null;
      for (const v of scrub.values()) if (!v.done && (!best || v.len > best.len)) best = v;
      if (best && best.len > need(best.hit) * 0.45) best.done = editor.erase(best.hit);
      ok = true;
    }
    fading.push({ pts: s.pts, tool: s.tool, t: 0, col: COLORS[color], closed, ok });
  }

  // ---- the pencil: an outline drawn becomes a thing
  function resample(pts, step) {
    const out = [pts[0]];
    let acc = 0;
    for (let i = 1; i < pts.length; i++) {
      const a = out[out.length - 1], b = pts[i];
      acc = Math.hypot(b.x - a.x, b.y - a.y);
      if (acc >= step) out.push(b);
    }
    if (out[out.length - 1] !== pts[pts.length - 1]) out.push(pts[pts.length - 1]);
    // (no more than so many corners: the outline is a drawing, not a scan)
    while (out.length > 140) {
      for (let i = out.length - 2; i > 0; i -= 2) out.splice(i, 1);
    }
    return out;
  }
  function build(raw) {
    const pts = resample(raw, 6);
    if (pts.length < 3) return { closed: false, ok: false };
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const p of pts) {
      x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x);
      y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y);
    }
    const w = x1 - x0, h = y1 - y0, diag = Math.hypot(w, h);
    if (diag < 24) return { closed: false, ok: false };
    const a = pts[0], b = pts[pts.length - 1];
    const closed = Math.hypot(a.x - b.x, a.y - b.y) < Math.max(36, diag * 0.3);
    const thin = Math.min(w, h) < Math.max(16, Math.max(w, h) * 0.14);
    const col = new THREE.Color().setRGB(...COLORS[color], THREE.SRGBColorSpace);
    // a circle (closed, round, about as wide as it is tall): a ball, that rolls
    if (closed && !thin && pts.length >= 10) {
      let cx = 0, cy = 0, A = 0, P = 0;
      for (const p of pts) { cx += p.x; cy += p.y; }
      cx /= pts.length;
      cy /= pts.length;
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i], n = pts[(i + 1) % pts.length];
        A += p.x * n.y - n.x * p.y;
        P += Math.hypot(n.x - p.x, n.y - p.y);
      }
      const round = (4 * Math.PI * Math.abs(A / 2)) / Math.max(1, P * P);
      if (round > 0.84 && w / h > 0.7 && w / h < 1.45) return ball(pts, cx, cy, w, h, col);
    }
    if (!closed && thin) {
      // a line: along the ground it is a wall
      const path = [];
      for (const p of pts) {
        const g = editor.groundHit(rayAt(p), 220);
        if (g && g.on === 'ground') path.push(g.point.clone());
      }
      if (path.length >= 2 && path[0].distanceTo(path[path.length - 1]) > 1.2) {
        const S = editor.createWall(path, { color: col });
        afterCreate(S);
        return { closed: false, ok: !!S };
      }
      if (h < w * 0.5) return { closed: false, ok: false };
    }
    // the outline's foot: the lowest point drawn, where it meets the ground (or a roof); none - it was drawn in the sky
    let low = pts[0];
    for (const p of pts) if (p.y > low.y) low = p;
    const lowRay = rayAt(low);
    const g = editor.groundHit(lowRay, 420);
    let P, falling = false;
    if (!g || g.dist > 400) {
      falling = true;
      const hd = Math.hypot(lowRay.direction.x, lowRay.direction.z);
      const dist = THREE.MathUtils.clamp(60 + h * 0.08, 50, 110) / Math.max(hd, 0.2);
      P = lowRay.at(dist, new THREE.Vector3());
    } else {
      P = g.point.clone();
    }
    // the plane it is drawn on: upright through its foot, facing the eye
    const nrm = new THREE.Vector3(camera.position.x - P.x, 0, camera.position.z - P.z);
    if (nrm.lengthSq() < 1e-4) camera.getWorldDirection(nrm).negate().setY(0);
    nrm.normalize();
    const right = new THREE.Vector3().crossVectors(UP, nrm).normalize();
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(nrm, P);
    const q = new THREE.Vector3();
    let uv = [];
    for (const p of pts) {
      const r = rayAt(p);
      if (!r.intersectPlane(plane, q)) continue;
      uv.push([q.clone().sub(P).dot(right), q.y - P.y]);
    }
    if (uv.length < 3) return { closed, ok: false };
    let vmin = 1e9, umin = 1e9, umax = -1e9, vmax = -1e9;
    for (const [u, v] of uv) {
      vmin = Math.min(vmin, v); vmax = Math.max(vmax, v);
      umin = Math.min(umin, u); umax = Math.max(umax, u);
    }
    // (as big as a thing can be: 160 m; as small: half a metre)
    const big = Math.max(umax - umin, vmax - vmin);
    const k = big > 160 ? 160 / big : big < 0.5 ? 0.5 / big : 1;
    const uc = (umin + umax) / 2;
    uv = uv.map(([u, v]) => [(u - uc) * k + uc, (v - vmin) * k]);
    // (the corners that fold back on themselves out: the outline round)
    const clean = [];
    for (const p of uv) {
      const l = clean[clean.length - 1];
      if (!l || Math.hypot(p[0] - l[0], p[1] - l[1]) > 0.05 * Math.max(1, big * k / 40)) clean.push(p);
    }
    if (clean.length < 3) return { closed, ok: false };
    const S = editor.createSolid(clean, { origin: P, right, normal: nrm }, { color: col, falling });
    afterCreate(S);
    return { closed, ok: !!S };
  }
  function ball(pts, cx, cy, w, h, col) {
    // its foot: under its middle, where its lowest point meets the ground (from a roof, or drawn in the sky: it falls)
    let lowY = -1e9;
    for (const p of pts) lowY = Math.max(lowY, p.y);
    const lowRay = rayAt({ x: cx, y: lowY });
    const g = editor.groundHit(lowRay, 420);
    let P, falling = false;
    if (!g || g.dist > 400) {
      falling = true;
      const hd = Math.hypot(lowRay.direction.x, lowRay.direction.z);
      P = lowRay.at(60 / Math.max(hd, 0.2), new THREE.Vector3());
    } else {
      P = g.point.clone();
      if (g.on && g.on !== 'ground') falling = true;
    }
    // its size: the circle's, on an upright plane through its foot facing the eye
    const nrm = new THREE.Vector3(camera.position.x - P.x, 0, camera.position.z - P.z);
    if (nrm.lengthSq() < 1e-4) camera.getWorldDirection(nrm).negate().setY(0);
    nrm.normalize();
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(nrm, P);
    const qa = new THREE.Vector3(), qb = new THREE.Vector3(), qc = new THREE.Vector3(), qd = new THREE.Vector3();
    if (!rayAt({ x: cx - w / 2, y: cy }).intersectPlane(plane, qa) || !rayAt({ x: cx + w / 2, y: cy }).intersectPlane(plane, qb)) return { closed: true, ok: false };
    if (!rayAt({ x: cx, y: cy - h / 2 }).intersectPlane(plane, qc) || !rayAt({ x: cx, y: cy + h / 2 }).intersectPlane(plane, qd)) return { closed: true, ok: false };
    const r = (qa.distanceTo(qb) + Math.abs(qc.y - qd.y)) / 4;
    if (!(r > 0.05)) return { closed: true, ok: false };
    // (it rolls away from the eye)
    const S = editor.createBall(P, r, { color: col, falling, dir: nrm.clone().negate() });
    afterCreate(S);
    return { closed: true, ok: !!S };
  }
  // (where a thing now stands the walker cannot be: he steps out of it)
  function afterCreate(S) {
    if (!S || player.free(player.pos.x, player.pos.z)) return;
    for (let r = 0.6; r < 30; r += 0.6) {
      for (let a = 0; a < 16; a++) {
        const x = player.pos.x + Math.cos((a / 16) * Math.PI * 2) * r, z = player.pos.z + Math.sin((a / 16) * Math.PI * 2) * r;
        if (player.free(x, z)) {
          player.pos.x = x;
          player.pos.z = z;
          return;
        }
      }
    }
  }

  // ---- the scissors: the line's two ends and the eye make the cut's plane; what the line crosses is cut by it
  function cut(raw) {
    const a = raw[0], b = raw[raw.length - 1];
    if (Math.hypot(a.x - b.x, a.y - b.y) < 30) return false;
    const ra = rayAt(a), rb = rayAt(b);
    const n = new THREE.Vector3().crossVectors(ra.direction, rb.direction);
    if (n.lengthSq() < 1e-8) return false;
    n.normalize();
    const d = n.dot(camera.position);
    const hits = [];
    const seen = new Set();
    for (let k = 0; k <= 40; k++) {
      const f = k / 40;
      const h = editor.pick(rayAt({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f }));
      if (!h) continue;
      const key = keyOf(h);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      hits.push(h);
    }
    let any = false;
    for (const h of hits.slice(0, 5)) if (editor.cut(h, n, d)) any = true;
    if (!any) sfx.whoosh(0.3);
    return any;
  }

  // ---- the sheet: the stroke being drawn, and those let go of fading
  function path(pts, jitter) {
    g2.beginPath();
    pts.forEach((p, i) => {
      const jx = jitter ? Math.sin(i * 1.7 + p.x * 0.05) * jitter : 0, jy = jitter ? Math.cos(i * 2.3 + p.y * 0.05) * jitter : 0;
      if (i === 0) g2.moveTo((p.x + jx) * dpr, (p.y + jy) * dpr);
      else g2.lineTo((p.x + jx) * dpr, (p.y + jy) * dpr);
    });
  }
  function drawStroke(s, alpha, glow) {
    g2.lineCap = 'round';
    g2.lineJoin = 'round';
    if (s.tool === 'erase') {
      g2.strokeStyle = `rgba(255,248,240,${0.32 * alpha})`;
      g2.lineWidth = 30 * dpr;
      path(s.pts, 0);
      g2.stroke();
      g2.strokeStyle = `rgba(255,255,255,${0.22 * alpha})`;
      g2.lineWidth = 14 * dpr;
      path(s.pts, 2);
      g2.stroke();
      return;
    }
    if (s.tool === 'cut') {
      const a = s.pts[0], b = s.pts[s.pts.length - 1];
      g2.setLineDash([12 * dpr, 9 * dpr]);
      for (const [c, w] of [[`rgba(30,18,26,${0.7 * alpha})`, 5], [`rgba(255,246,236,${0.95 * alpha})`, 2.4]]) {
        g2.strokeStyle = c;
        g2.lineWidth = w * dpr;
        g2.beginPath();
        g2.moveTo(a.x * dpr, a.y * dpr);
        g2.lineTo(b.x * dpr, b.y * dpr);
        g2.stroke();
      }
      g2.setLineDash([]);
      g2.font = `${26 * dpr}px sans-serif`;
      g2.fillStyle = `rgba(255,246,236,${alpha})`;
      g2.fillText('✂', b.x * dpr - 12 * dpr, b.y * dpr + 9 * dpr);
      return;
    }
    // the pencil: a light halo (it reads on any colour), the graphite, and its grain
    const col = s.col || COLORS[color];
    g2.strokeStyle = glow ? `rgba(255,214,120,${0.75 * alpha})` : css([0.5 + col[0] * 0.5, 0.5 + col[1] * 0.5, 0.5 + col[2] * 0.5], 0.5 * alpha);
    g2.lineWidth = (glow ? 9 : 6.5) * dpr;
    path(s.pts, 0);
    if (s.closed) g2.closePath();
    g2.stroke();
    g2.strokeStyle = `rgba(38,30,28,${0.9 * alpha})`;
    g2.lineWidth = 2.6 * dpr;
    path(s.pts, 0);
    if (s.closed) g2.closePath();
    g2.stroke();
    g2.strokeStyle = `rgba(70,58,52,${0.4 * alpha})`;
    g2.lineWidth = 1.2 * dpr;
    path(s.pts, 1.4);
    g2.stroke();
  }
  let dirty = false;
  function paintSheet(dt) {
    if (!active && !fading.length) {
      if (dirty) {
        g2.clearRect(0, 0, sheet.width, sheet.height);
        dirty = false;
      }
      return;
    }
    g2.clearRect(0, 0, sheet.width, sheet.height);
    dirty = true;
    for (let i = fading.length - 1; i >= 0; i--) {
      const f = fading[i];
      f.t += dt;
      const life = f.tool === 'build' && f.ok ? 0.7 : 0.4;
      if (f.t > life) {
        fading.splice(i, 1);
        continue;
      }
      drawStroke(f, 1 - f.t / life, f.tool === 'build' && f.ok && f.t < 0.35);
    }
    if (stroke) drawStroke(stroke, 1, false);
  }

  return {
    get active() {
      return active;
    },
    get drawing() {
      return !!stroke;
    },
    show() {
      pen.hidden = false;
    },
    // the street's pace (slow while a stroke is drawn), the pencil's weight on the picture
    update(dt) {
      const want = stroke ? 0.22 : active ? 0.85 : 1;
      timeScale += (want - timeScale) * (1 - Math.exp(-dt * (want < timeScale ? 10 : 3)));
      paintSheet(dt);
      const u = post && post.final && post.final.uniforms;
      if (u && u.uSat && u.uPencilK) {
        if (base.sat === null) {
          base.sat = u.uSat.value;
          base.pencil = u.uPencilK.value;
        }
        const k = 1 - timeScale;
        u.uSat.value = base.sat * (1 - 0.35 * k);
        u.uPencilK.value = base.pencil * (1 + 0.9 * k);
      }
      return timeScale;
    },
  };
}
