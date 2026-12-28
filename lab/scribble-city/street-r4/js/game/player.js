// The one walking down the street, and the camera over his shoulder: keys or a stick on the left of a phone's screen to walk
// (Shift to run), the mouse or the right of the screen to look round; the camera kept out of the hotels' walls.
import * as THREE from 'three';
import { groundHeight, blocked } from '../world/layout.js';

const WALK = 1.55, RUN = 4.6;
const _v = new THREE.Vector3();

export class Player {
  constructor(camera, dom, opts = {}) {
    this.cam = camera;
    this.dom = dom;
    this.pos = new THREE.Vector3(opts.x ?? -5, 0, opts.z ?? 8);
    this.pos.y = groundHeight(this.pos.x, this.pos.z);
    this.heading = opts.heading ?? 0; // forward is (-sin, -cos): 0 faces -z, down the boulevard to the sun
    this.yaw = this.heading;
    // (behind him at his shoulder's height, as the owner's picture has it: from his head to his feet, two thirds of the picture's
    // height, left of the middle; the street, the cafes and the car ahead on the right all in view past him)
    this.pitch = -0.03;
    this.dist = 2.75;
    this.speed = 0;
    this.vel = new THREE.Vector2();
    this.keys = new Set();
    this.colliders = []; // {x, z, r}
    this.root = new THREE.Group();
    this.root.name = 'hero';
    this.model = null;
    this.mixer = null;
    this.acts = {};
    this.camPos = new THREE.Vector3();
    this.camLook = new THREE.Vector3();
    this.first = true;
    this.touch = { move: null, look: null };
    this.stick = { x: 0, y: 0 };
    this.locked = false;
    this.bind();
  }

  setModel(gltf) {
    const m = gltf.scene;
    this.model = m;
    this.root.add(m);
    this.mixer = new THREE.AnimationMixer(m);
    for (const clip of gltf.animations) {
      const a = this.mixer.clipAction(clip);
      a.play();
      a.setEffectiveWeight(0);
      this.acts[clip.name] = a;
    }
    if (this.acts.idle) this.acts.idle.setEffectiveWeight(1);
  }

  bind() {
    const k = this.keys;
    addEventListener('keydown', (e) => {
      if (e.code === 'Tab') e.preventDefault();
      k.add(e.code);
    });
    addEventListener('keyup', (e) => k.delete(e.code));
    addEventListener('blur', () => k.clear());
    const d = this.dom;
    let drag = null;
    d.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') return;
      drag = { x: e.clientX, y: e.clientY };
      if (!this.locked && d.requestPointerLock && this.wantLock) {
        try {
          const p = d.requestPointerLock();
          if (p && p.catch) p.catch(() => {});
        } catch (err) { /* (not offered here) */ }
      }
    });
    addEventListener('pointerup', (e) => { if (e.pointerType !== 'touch') drag = null; });
    addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      if (this.locked) {
        this.look(e.movementX, e.movementY, 0.0024);
      } else if (drag) {
        this.look(e.clientX - drag.x, e.clientY - drag.y, 0.0045);
        drag.x = e.clientX;
        drag.y = e.clientY;
      }
    });
    document.addEventListener('pointerlockchange', () => { this.locked = document.pointerLockElement === d; });
    d.addEventListener('wheel', (e) => {
      this.dist = THREE.MathUtils.clamp(this.dist * (e.deltaY > 0 ? 1.08 : 1 / 1.08), 1.6, 9);
      e.preventDefault();
    }, { passive: false });
    // touch: the left half walks (a stick where the finger lands), the right half looks
    const st = document.getElementById('stick');
    d.addEventListener('touchstart', (e) => {
      for (const t of e.changedTouches) {
        if (t.clientX < innerWidth * 0.45 && !this.touch.move) {
          this.touch.move = { id: t.identifier, x0: t.clientX, y0: t.clientY };
          if (st) {
            st.hidden = false;
            st.style.left = t.clientX + 'px';
            st.style.top = t.clientY + 'px';
            st.firstElementChild.style.transform = 'translate(0,0)';
          }
        } else if (!this.touch.look) {
          this.touch.look = { id: t.identifier, x: t.clientX, y: t.clientY };
        }
      }
      e.preventDefault();
    }, { passive: false });
    d.addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) {
        const m = this.touch.move, l = this.touch.look;
        if (m && t.identifier === m.id) {
          let dx = (t.clientX - m.x0) / 55, dy = (t.clientY - m.y0) / 55;
          const len = Math.hypot(dx, dy);
          if (len > 1) { dx /= len; dy /= len; }
          this.stick.x = dx;
          this.stick.y = dy;
          if (st) st.firstElementChild.style.transform = `translate(${dx * 38}px,${dy * 38}px)`;
        } else if (l && t.identifier === l.id) {
          this.look(t.clientX - l.x, t.clientY - l.y, 0.006);
          l.x = t.clientX;
          l.y = t.clientY;
        }
      }
      e.preventDefault();
    }, { passive: false });
    const end = (e) => {
      for (const t of e.changedTouches) {
        if (this.touch.move && t.identifier === this.touch.move.id) {
          this.touch.move = null;
          this.stick.x = this.stick.y = 0;
          if (st) st.hidden = true;
        }
        if (this.touch.look && t.identifier === this.touch.look.id) this.touch.look = null;
      }
    };
    d.addEventListener('touchend', end);
    d.addEventListener('touchcancel', end);
  }

  look(dx, dy, k) {
    this.yaw -= dx * k;
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy * k, -0.75, 0.42);
  }

  free(x, z) {
    if (blocked(x, z)) return false;
    for (const c of this.colliders) {
      const dx = x - c.x, dz = z - c.z;
      if (dx * dx + dz * dz < (c.r + 0.3) * (c.r + 0.3)) return false;
    }
    return true;
  }

  update(dt) {
    const k = this.keys;
    let ix = 0, iz = 0;
    if (k.has('KeyW') || k.has('ArrowUp')) iz += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) iz -= 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) ix -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) ix += 1;
    let run = k.has('ShiftLeft') || k.has('ShiftRight');
    if (this.stick.x || this.stick.y) {
      ix = this.stick.x;
      iz = -this.stick.y;
      run = Math.hypot(ix, iz) > 0.92;
    }
    const il = Math.hypot(ix, iz);
    if (il > 1) { ix /= il; iz /= il; }
    // relative to where the camera looks
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    const rx = -fz, rz = fx;
    const wx = fx * iz + rx * ix, wz = fz * iz + rz * ix;
    const want = Math.min(1, Math.hypot(wx, wz)) * (run ? RUN : WALK);
    this.speed += (want - this.speed) * (1 - Math.exp(-dt * (want > this.speed ? 5 : 7)));
    if (il > 0.05) {
      const target = Math.atan2(-wx, -wz);
      let dh = target - this.heading;
      dh = Math.atan2(Math.sin(dh), Math.cos(dh));
      this.heading += dh * (1 - Math.exp(-dt * 9));
    }
    const sx = -Math.sin(this.heading) * this.speed * dt, sz = -Math.cos(this.heading) * this.speed * dt;
    const p = this.pos;
    if (this.free(p.x + sx, p.z + sz)) { p.x += sx; p.z += sz; }
    else if (this.free(p.x + sx, p.z)) p.x += sx;
    else if (this.free(p.x, p.z + sz)) p.z += sz;
    else this.speed *= 0.5;
    const gy = groundHeight(p.x, p.z);
    p.y += (gy - p.y) * (1 - Math.exp(-dt * 18));
    this.root.position.copy(p);
    this.root.rotation.y = this.heading;

    // the walk's weight between idle, walk and run
    if (this.mixer) {
      const s = this.speed;
      const wIdle = Math.max(0, 1 - s / 0.6);
      const wRun = THREE.MathUtils.clamp((s - WALK) / (RUN - WALK), 0, 1);
      const wWalk = Math.max(0, 1 - wIdle - wRun);
      if (this.acts.idle) this.acts.idle.setEffectiveWeight(wIdle);
      if (this.acts.walk) {
        this.acts.walk.setEffectiveWeight(wWalk);
        this.acts.walk.timeScale = Math.max(0.6, s / WALK);
      }
      if (this.acts.run) {
        this.acts.run.setEffectiveWeight(wRun);
        this.acts.run.timeScale = Math.max(0.7, s / RUN);
      }
      this.mixer.update(dt);
    }

    // the camera: behind and over the shoulder, kept out of the walls
    const cy = Math.cos(this.pitch), sy = Math.sin(this.pitch);
    const look = _v.set(p.x, p.y + 1.55, p.z);
    const bx = Math.sin(this.yaw) * cy, bz = Math.cos(this.yaw) * cy;
    // (the camera a little to his right, at his shoulder's height: he walks left of the middle, as the owner's picture has him,
    // his head over the street's far end)
    const sh = -0.19 * this.dist;
    let d = this.dist;
    const tx = look.x - Math.cos(this.yaw) * sh, tz = look.z + Math.sin(this.yaw) * sh;
    for (let i = 0; i < 24; i++) {
      const cx = tx + bx * d, cz = tz + bz * d;
      if (!blocked(cx, cz)) break;
      d *= 0.88;
    }
    const want3 = new THREE.Vector3(tx + bx * d, look.y - sy * d - 0.12, tz + bz * d);
    const gmin = groundHeight(want3.x, want3.z) + 0.35;
    if (want3.y < gmin) want3.y = gmin;
    const lookAt = new THREE.Vector3(tx - bx * 6, look.y + sy * 6 - 0.05, tz - bz * 6);
    if (this.first) {
      this.camPos.copy(want3);
      this.camLook.copy(lookAt);
      this.first = false;
    } else {
      const a = 1 - Math.exp(-dt * 10);
      this.camPos.lerp(want3, a);
      this.camLook.lerp(lookAt, 1 - Math.exp(-dt * 14));
    }
    this.cam.position.copy(this.camPos);
    this.cam.lookAt(this.camLook);
  }
}
