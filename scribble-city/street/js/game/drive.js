// Driving: by a car - one in the traffic, one parked, the hyper car - F (or the car button on a phone) gets in; W/S or the
// stick's up and down are the gas and the brake (held, the brake backs it up), A/D or the stick's sides steer; F again gets out
// where it stands. The camera rides behind it. What it runs into stops it - a house, a palm, a lamp, something drawn, another car
// (a hard knock crushes that one) - and the people in its way see it coming and get out of it.
import * as THREE from 'three';
import { blocked, groundHeight } from '../world/layout.js';
import { sfx } from '../core/sfx.js';

const _f = new THREE.Vector3(), _c = new THREE.Vector3(), _l = new THREE.Vector3();

export function buildDrive({ camera, player, cars, fx, events, touch, onShake }) {
  const api = { active: false, veh: null, near: null, update() { return false; }, show() {} };
  if (!cars || !cars.nearest) return api;

  // ---- the prompt and the phone's button
  const btn = document.createElement('button');
  btn.id = 'carBtn';
  btn.type = 'button';
  btn.hidden = true;
  btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 11l1.6-4.2A2 2 0 0 1 8.5 5.5h7a2 2 0 0 1 1.9 1.3L19 11m-14 0h14a1.5 1.5 0 0 1 1.5 1.5V16H3.5v-3.5A1.5 1.5 0 0 1 5 11zm1.5 5v2m11-2v2M7 13.6h.01M17 13.6h.01" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg><span></span>';
  document.body.appendChild(btn);
  const label = btn.querySelector('span');
  let shown = false;
  const setBtn = () => {
    const show = shown && (api.active || !!api.near);
    btn.hidden = !show;
    label.textContent = api.active ? (touch ? 'לצאת' : 'F · לצאת') : touch ? 'לנהוג' : 'F · לנהוג';
  };
  btn.addEventListener('pointerdown', (e) => e.stopPropagation());
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    toggle();
  });
  addEventListener('keydown', (e) => {
    if (e.code === 'KeyF' && shown && !e.repeat) toggle();
  });

  // ---- in and out
  let engine = null, dangerT = 0, nearT = 0, crashT = 0;
  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
  let yawOff = 0, lastYaw = 0;
  function enter() {
    const ref = cars.nearest(player.pos.x, player.pos.z, 3.6);
    if (!ref) return false;
    const veh = cars.take(ref);
    if (!veh) return false;
    const axles = (veh.md && veh.md.axles) || [-1.3, 1.3];
    veh.base = Math.abs(axles[axles.length - 1] - axles[0]) || 2.6;
    veh.h = veh.g.rotation.y;
    veh.steer = 0;
    veh.v = veh.v || 0;
    // (a crushed one is not given)
    api.veh = veh;
    api.active = true;
    player.root.visible = false;
    camPos.copy(camera.position);
    camLook.copy(veh.g.position);
    lastYaw = player.yaw;
    yawOff = 0;
    engine = sfx.engine();
    sfx.tap();
    setBtn();
    return true;
  }
  function exit() {
    const veh = api.veh;
    if (!veh) return;
    if (Math.abs(veh.v) > 2.5) {
      // (too fast to step out: it brakes first)
      veh.braking = true;
      return;
    }
    const h = veh.h, p = veh.g.position;
    // the driver's door, on the left; or the other, or in front, or behind
    const lx = -Math.cos(h), lz = Math.sin(h), fx2 = -Math.sin(h), fz2 = -Math.cos(h);
    const tries = [[lx * 1.7, lz * 1.7], [-lx * 1.7, -lz * 1.7], [fx2 * 3.2, fz2 * 3.2], [-fx2 * 3.2, -fz2 * 3.2], [lx * 2.6, lz * 2.6]];
    let ok = null;
    for (const [dx, dz] of tries) if (player.free(p.x + dx, p.z + dz)) { ok = [p.x + dx, p.z + dz]; break; }
    if (!ok) return;
    veh.v = 0;
    cars.park(veh);
    player.pos.set(ok[0], groundHeight(ok[0], ok[1]), ok[1]);
    player.heading = h;
    player.yaw = h + yawOff;
    player.speed = 0;
    player.first = true;
    player.root.visible = true;
    api.veh = null;
    api.active = false;
    if (engine) engine.stop();
    engine = null;
    sfx.tap();
    setBtn();
  }
  function toggle() {
    if (api.active) exit();
    else enter();
  }

  // ---- what is in the way: the street's fixed things, the drawn ones, the wrecks; the houses; another car
  const colliders = player.colliders;
  const hitAt = (x, z, r) => {
    if (blocked(x, z)) return { wall: true };
    for (const c of colliders) {
      const dx = x - c.x, dz = z - c.z, rr = c.r + r;
      if (dx * dx + dz * dz < rr * rr) return { c };
    }
    return null;
  };

  api.show = () => {
    shown = true;
    setBtn();
  };

  // ---- each frame while driving: true (the player's own update not wanted then)
  api.update = (dt) => {
    // (by a car, the prompt: looked for now and then)
    if (!api.active) {
      nearT -= dt;
      if (nearT <= 0 && shown) {
        nearT = 0.25;
        const n = cars.nearest(player.pos.x, player.pos.z, 3.6);
        if (!!n !== !!api.near) {
          api.near = n;
          setBtn();
        }
        api.near = n;
      }
      return false;
    }
    const veh = api.veh;
    const k = player.keys;
    let thr = 0, st = 0;
    if (k.has('KeyW') || k.has('ArrowUp')) thr += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) thr -= 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) st += 1;
    if (k.has('KeyD') || k.has('ArrowRight')) st -= 1;
    if (player.stick.x || player.stick.y) {
      thr = THREE.MathUtils.clamp(-player.stick.y * 1.25, -1, 1);
      st = THREE.MathUtils.clamp(-player.stick.x * 1.2, -1, 1);
    }
    const hand = k.has('Space');
    if (veh.braking) {
      thr = 0;
      if (Math.abs(veh.v) < 2.5) {
        veh.braking = false;
        exit();
        if (!api.active) return false;
      }
    }
    // the speed: the gas (weaker near the top speed), the brake, then backing up; let go, it rolls on and slows
    let v = veh.v;
    const vmax = veh.vmax || 26;
    if (veh.braking || hand) v -= Math.sign(v) * Math.min(Math.abs(v), 22 * dt);
    else if (thr > 0) v += v < 0 ? 20 * dt : thr * 10.5 * (1 - Math.max(0, v) / vmax) * dt;
    else if (thr < 0) v += v > 0.4 ? -20 * dt : thr * 6 * dt * (v > -7 ? 1 : 0);
    else v *= Math.exp(-dt * 0.35);
    if (!thr && Math.abs(v) < 0.08) v = 0;
    // the steering: less of it the faster it goes
    const maxSteer = 0.58 / (1 + Math.abs(v) / 11);
    veh.steer += (st * maxSteer - veh.steer) * (1 - Math.exp(-dt * 9));
    const w = (v * Math.tan(veh.steer)) / veh.base;
    veh.h += w * dt;
    const fx0 = -Math.sin(veh.h), fz0 = -Math.cos(veh.h);
    const p = veh.g.position;
    const nx = p.x + fx0 * v * dt, nz = p.z + fz0 * v * dt;
    // (three circles along it, at the new place)
    const half = (veh.len || 4.5) * 0.36;
    let hit = null;
    for (const d of [half, 0, -half]) {
      hit = hitAt(nx + fx0 * d, nz + fz0 * d, 0.92);
      if (hit) break;
    }
    const other = cars.hit(nx + fx0 * half * Math.sign(v || 1), nz + fz0 * half * Math.sign(v || 1), 0.9, veh.g);
    crashT -= dt;
    if (hit || other) {
      const sp = Math.abs(v);
      if (sp > 3 && crashT <= 0) {
        crashT = 0.6;
        const cx = nx + fx0 * half * Math.sign(v), cz = nz + fz0 * half * Math.sign(v);
        sfx.crash(Math.min(1.5, sp / 12), 0);
        if (onShake) onShake(Math.min(0.6, sp / 30));
        if (fx) {
          fx.dust(cx, 0.6, cz, 1.6 + sp * 0.08, 8, [0.4, 0.37, 0.4], 3);
          fx.sparks(cx, 0.7, cz, 10 + sp, [1.0, 0.75, 0.4], 4, 0.6, 0.1);
        }
        if (events) {
          events.push({ kind: 'crash', x: cx, z: cz, r: 3, power: Math.min(2, sp / 10), t: performance.now() / 1000 });
          if (events.length > 40) events.shift();
        }
        // (a hard knock: the other car crushed)
        if (other && sp > 8) cars.crushOne(other);
      }
      // (it stops, and gives back a little)
      v = -v * 0.18;
    } else {
      p.x = nx;
      p.z = nz;
    }
    veh.v = v;
    p.y += (Math.max(0, groundHeight(p.x, p.z)) - p.y) * (1 - Math.exp(-dt * 14));
    veh.g.rotation.y = veh.h;
    veh.g.rotation.z = THREE.MathUtils.clamp(w * Math.abs(v) * 0.006, -0.05, 0.05);
    veh.g.updateMatrix();
    // the wheels: rolling, the front ones turned
    const roll = (v * dt) / (veh.R || 0.34);
    for (const wh of veh.wheels) {
      wh.turn.rotation.x -= roll * wh.s;
      if (wh.hub && wh.az !== undefined && wh.az < 0) wh.hub.rotation.y = veh.steer;
    }
    if (engine) engine.set(v, Math.max(0, thr));
    // (fast toward people: they see it coming)
    dangerT -= dt;
    if (events && Math.abs(v) > 4 && dangerT <= 0) {
      dangerT = 0.25;
      const ahead = Math.min(14, Math.abs(v) * 0.9) * Math.sign(v);
      events.push({ kind: 'car', x: p.x + fx0 * ahead, z: p.z + fz0 * ahead, r: 2.2 + Math.abs(v) * 0.08, power: 0, t: performance.now() / 1000 });
      if (events.length > 40) events.shift();
    }
    // the walker rides along: the traffic, the shadow and the people go by where he is
    player.pos.set(p.x, p.y, p.z);
    player.heading = veh.h;
    // the camera behind, a little above; the mouse or a finger turns it round the car for a while
    yawOff += player.yaw - lastYaw;
    lastYaw = player.yaw;
    if (!player.locked && !player.touch.look) yawOff *= Math.exp(-dt * 1.2);
    const cy = veh.h + yawOff;
    const back = 6.6 + Math.min(2.5, Math.abs(v) * 0.07);
    _c.set(p.x + Math.sin(cy) * back, p.y + 2.3 + Math.min(0.8, Math.abs(v) * 0.02), p.z + Math.cos(cy) * back);
    for (let i = 0; i < 16 && blocked(_c.x, _c.z); i++) {
      _c.x = p.x + (_c.x - p.x) * 0.85;
      _c.z = p.z + (_c.z - p.z) * 0.85;
    }
    _l.set(p.x - Math.sin(cy) * 5, p.y + 1.1, p.z - Math.cos(cy) * 5);
    camPos.lerp(_c, 1 - Math.exp(-dt * 7));
    camLook.lerp(_l, 1 - Math.exp(-dt * 10));
    camera.position.copy(camPos);
    camera.lookAt(camLook);
    return true;
  };
  return api;
}
