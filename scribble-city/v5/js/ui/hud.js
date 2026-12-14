import { BOUNDS, AVES, STREETS, districtName, WATER_X, PIER, NORTH_EDGE, SOUTH_EDGE, WEST_EDGE, STREET_X0, STREET_X1, PROM_X1, PARK_X1, SAND_X0, NORTH_ON, NORTH_ST, NORTH_END, NORTH_SHORE } from '../world/layout.js';
import { GRADE } from '../game/weapons.js';
import { INKS } from '../game/freeform.js';
import { BLUEPRINTS, drawBlueprint } from '../game/blueprints.js';
import { pin } from './mapglyphs.js';
import { searchArea } from '../game/heli.js';
import { drawSight } from '../game/lose.js';
import { M_AVES, M_STREETS, M_BLOCKS, CAUSEWAYS, SHORE_X, WEST_X, NORTH_Z, BEACH_Z, SEA_Z, PIER_M, JETTY, MARINA } from '../world/mainland/plan.js';
import { ARENA } from '../world/mainland/landmarks.js';

import { tr } from '../core/lang.js';
const $ = (id) => document.getElementById(id);

export class HUD {
  constructor(game) {
    this.game = game;
    this.root = $('hud');
    this.healthFill = document.querySelector('#health .fill');
    this.vehWrap = $('vehicle-hp');
    this.vehFill = document.querySelector('#vehicle-hp .fill');
    // (the tank: ROADMAP 4.6)
    this.fuelEl = $('fuel');
    this.fuelFill = this.fuelEl ? this.fuelEl.querySelector('.fill') : null;
    this.districtEl = $('district');
    this.clockEl = $('clock');
    this.lastClock = -1;
    this.goalsEl = $('goals');
    this.weaponName = $('weapon-name');
    this.weaponAmmo = $('weapon-ammo');
    this.weaponGrade = $('weapon-grade');
    this.weaponIcon = $('weapon-icon');
    this.hiddenTag = $('hidden-tag');
    this.promptEl = $('prompt');
    this.toastsEl = $('toasts');
    this.bigEl = $('bigmsg');
    this.hitEl = $('hitmarker');
    this.damageEl = $('damage');
    this.vignette = $('vignette');
    this.crosshair = $('crosshair');
    this.minimap = $('minimap');
    this.wantedEl = $('wanted');
    this.wantedStars = [...this.wantedEl.children];
    this.splatsEl = $('splats');
    this.wantedLevel = 0;
    this.mctx = this.minimap.getContext('2d');
    this.lastDistrict = '';
    this.prompt = '';
    this.mapCanvas = this.buildMap();
    this.mapScale = 1.1;
    // the city's map lies under the markers and is turned and slid by the browser itself (a
    // transform on the page, nothing drawn): each frame only the markers are drawn
    this.mapCanvas.className = 'minimap-city';
    this.minimap.parentNode.insertBefore(this.mapCanvas, this.minimap);
    this.mapK = 0;
    this.mapKey = '';
    window.addEventListener('resize', () => (this.mapK = 0));
  }

  show() {
    this.root.classList.remove('hidden');
  }

  hide() {
    this.root.classList.add('hidden');
  }

  // the city from above, once: the bay, the roads, the parks, every building (from its walls)
  buildMap() {
    const pad = 60;
    // (v5, ROADMAP 11.17: with the mainland, the whole world, half a pixel a metre)
    const ml = this.game.world.mainland && this.game.world.mainland.on;
    const x0 = ml ? WEST_X - 60 : BOUNDS.minX - pad;
    const x1 = PIER.x1 + pad;
    const z0 = ml ? NORTH_Z - 80 : BOUNDS.minZ - pad;
    const z1 = ml ? SEA_Z + 80 : BOUNDS.maxZ + pad;
    const px = ml ? 0.5 : 1;
    this.mapPx = px;
    const W = Math.ceil((x1 - x0) * px);
    const H = Math.ceil((z1 - z0) * px);
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const g = c.getContext('2d');
    const ox = -x0;
    const oz = -z0;
    this.mapOrigin = [ox, oz];
    g.setTransform(px, 0, 0, px, 0, 0);
    const R = (ax, az, bx, bz, col) => {
      g.fillStyle = col;
      g.fillRect(ax + ox, az + oz, bx - ax, bz - az);
    };
    if (ml) {
      // the bay and the ocean round it all; the mainland's ground, its hills, its beach
      R(x0, z0, x1, z1, '#34307a');
      R(WEST_X - 60, NORTH_Z - 80, SHORE_X, BEACH_Z, '#d9b9c4');
      R(WEST_X - 60, NORTH_Z - 80, SHORE_X, -1212, '#a9b98a');
      R(WEST_X - 60, -1212, -1884, BEACH_Z, '#a9b98a');
      R(WEST_X - 60, BEACH_Z, SHORE_X, SEA_Z, '#f0d9a8');
      for (const b of M_BLOCKS) {
        const r = b.rect;
        const green = b.kind === 'park' || b.kind === 'domino';
        R(r.x0, r.z0, r.x1, r.z1, green ? '#7fc485' : b.kind === 'plaza' ? '#f2c9a0' : '#e8cdd6');
      }
      R(M_AVES[0].x + M_AVES[0].half + M_AVES[0].walk, NORTH_Z, SHORE_X, BEACH_Z, '#8cc98a');
      const road = '#4a4258';
      for (const a of M_AVES) R(a.x - a.half, a.z0 - 6, a.x + a.half, a.z1 + 6, road);
      for (const st of M_STREETS) R(st.x0 - 7, st.z - st.half, st.x1 + 3, st.z + st.half, road);
      for (const cw of CAUSEWAYS) R(cw.x0, cw.z - cw.half, cw.x1 + 30, cw.z + cw.half, road);
      // every building's body (the bake), the towers darker
      const far = this.game.world.mainland.far && this.game.world.mainland.far.data;
      g.strokeStyle = '#1b1430';
      g.lineWidth = 1;
      for (const id in far || {}) {
        if (id === 'plots' || id === 'stands') continue;
        for (const [bx0, bz0, bx1, bz1, top] of far[id]) {
          g.fillStyle = top > 30 ? '#8e7fd0' : '#f4e6ec';
          g.fillRect(bx0 + ox, bz0 + oz, bx1 - bx0, bz1 - bz0);
          g.strokeRect(bx0 + ox + 0.5, bz0 + oz + 0.5, Math.max(0, bx1 - bx0 - 1), Math.max(0, bz1 - bz0 - 1));
        }
      }
      for (const t of this.game.world.ctx.mainTowers || []) {
        g.fillStyle = '#6f5fbf';
        g.fillRect(t.x - t.w / 2 + ox, t.z - t.d / 2 + oz, t.w, t.d);
        g.strokeRect(t.x - t.w / 2 + ox, t.z - t.d / 2 + oz, t.w, t.d);
      }
      // (the pier, the jetty and its lighthouse, the marina's docks, the arena)
      for (const r of PIER_M.parts) R(r.x0, r.z0, r.x1, r.z1, '#c99a78');
      for (const r of MARINA.docks) R(r.x0, r.z0, r.x1, r.z1, '#c99a78');
      R(JETTY.x - JETTY.half - 2, JETTY.z0, JETTY.x + JETTY.half + 2, JETTY.z1, '#b8b2aa');
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.arc(JETTY.light[0] + ox, JETTY.light[1] + oz, 5, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#eef2f8';
      g.beginPath();
      g.ellipse(ARENA.x + ox, ARENA.z + oz, ARENA.a, ARENA.b, 0, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    }
    // the land (pavers), the bay to the east and the sea to the south
    // (v5: with the north end, the island up to its tip and its sea wall, the water beyond)
    const tip = ml && NORTH_ON;
    if (ml) R(BOUNDS.minX - pad, tip ? NORTH_SHORE : BOUNDS.minZ - pad, x1, BOUNDS.maxZ + pad, '#d9b9c4');
    else R(x0, z0, x1, z1, '#d9b9c4');
    R(WATER_X, z0, x1, z1, '#34307a');
    R(x0, SOUTH_EDGE + 36, x1, z1, '#34307a');
    // (v5) the bay to the west
    R(ml ? BOUNDS.minX - pad : x0, ml ? BOUNDS.minZ - pad : z0, WEST_EDGE - 30, SOUTH_EDGE + 36, '#34307a');
    if (ml) for (const cw of CAUSEWAYS) R(cw.x0, cw.z - cw.half, WEST_EDGE, cw.z + cw.half, '#4a4258');
    R(WEST_EDGE - 40, SOUTH_EDGE + 4, WATER_X, SOUTH_EDGE + 36, '#f0d9a8');
    // the sidewalk on the park's side, the park, the dunes, the beach
    R(STREET_X1, tip ? NORTH_SHORE : NORTH_EDGE - 60, PROM_X1, SOUTH_EDGE + 4, '#efc9b4');
    R(PROM_X1, tip ? NORTH_SHORE : NORTH_EDGE - 60, PARK_X1, SOUTH_EDGE + 4, '#8cc98a');
    R(PARK_X1, tip ? NORTH_SHORE : z0, SAND_X0, SOUTH_EDGE + 4, '#d8d39a');
    R(SAND_X0, tip ? NORTH_SHORE : z0, WATER_X, SOUTH_EDGE + 36, '#f0d9a8');
    // (the park at the tip: its lawns, the promenade along the sea wall)
    if (tip) {
      R(WEST_EDGE - 30, NORTH_SHORE + 8, STREET_X1, NORTH_END, '#8cc98a');
      R(WEST_EDGE - 30, NORTH_SHORE, PROM_X1, NORTH_SHORE + 8, '#efc9b4');
    }
    R(PIER.x0, PIER.z0, PIER.x1, PIER.z1, '#c98f68');
    // the roads
    const road = '#4a4258';
    // (v5: with the north end, on to 17th Street, and it across)
    const za = tip ? NORTH_ST.z - NORTH_ST.half : NORTH_EDGE;
    for (const a of AVES) {
      if (a.blvd) R(STREET_X0, tip ? za : NORTH_EDGE - 60, STREET_X1, SOUTH_EDGE + 30, road);
      else R(a.x - a.half, za, a.x + a.half, SOUTH_EDGE, road);
    }
    for (const st of tip ? [NORTH_ST, ...STREETS] : STREETS) R(WEST_EDGE - 6, st.z - st.half, STREET_X0, st.z + st.half, road);
    // parks, plazas, the market
    const w = this.game.world;
    for (const p of w.parks || []) R(p.x0, p.z0, p.x1, p.z1, '#7fc485');
    for (const p of w.plazas || []) R(p.x0, p.z0, p.x1, p.z1, '#f2c9a0');
    for (const p of w.markets || []) R(p.x0, p.z0, p.x1, p.z1, '#f2c9a0');
    // the buildings, from their walls
    g.strokeStyle = '#1b1430';
    g.lineWidth = 1;
    for (const b of w.collision.boxes) {
      if (b.tag !== 'wall' || b.y1 - b.y0 < 3) continue;
      if (b.x1 - b.x0 > 120 || b.z1 - b.z0 > 120) continue;
      g.fillStyle = b.y1 > 30 ? '#8e7fd0' : '#f4e6ec';
      g.fillRect(b.x0 + ox, b.z0 + oz, b.x1 - b.x0, b.z1 - b.z0);
      g.strokeRect(b.x0 + ox + 0.5, b.z0 + oz + 0.5, b.x1 - b.x0 - 1, b.z1 - b.z0 - 1);
    }
    return c;
  }

  update(dt) {
    const game = this.game;
    const p = game.player;
    // (R30, the phone's report: the HUD 2 ms a frame - every bar and class written each frame, each write a style change for the
    // browser to work out. Now only what changed is written: the same screen)
    const C = this._w || (this._w = {});
    const hpW = `${Math.max(0, (p.hp / p.maxHp) * 100).toFixed(1)}%`;
    if (C.hp !== hpW) this.healthFill.style.width = C.hp = hpW;
    const v = p.inVehicle;
    if (C.veh !== !!v) this.vehWrap.classList.toggle('hidden', !(C.veh = !!v));
    if (v) {
      const vw = `${Math.max(0, (v.hp / v.maxHp) * 100).toFixed(1)}%`;
      if (C.vhp !== vw) this.vehFill.style.width = C.vhp = vw;
    }
    if (this.fuelEl) {
      const f = v && v.fuel !== undefined ? v.fuel : -1;
      const q = f < 0 ? -1 : Math.round(f * 100);
      if (q !== this.fuelQ) {
        this.fuelQ = q;
        this.fuelEl.classList.toggle('hidden', q < 0);
        if (q >= 0) {
          this.fuelFill.style.width = `${q}%`;
          this.fuelEl.classList.toggle('low', q < 15);
        }
      }
    }
    const pos = v ? v.pos : p.pos;
    const dn = districtName(pos.x, pos.z);
    if (dn !== this.lastDistrict) {
      this.lastDistrict = dn;
      this.districtEl.textContent = dn || '…';
      this.districtEl.classList.toggle('hidden', !dn);
    }
    // the hour in the city (written only when the minute changes)
    const dnc = game.daynight;
    if (dnc && this.clockEl) {
      const m = Math.floor(dnc.hour * 60);
      if (m !== this.lastClock) {
        this.lastClock = m;
        this.clockEl.textContent = dnc.clock;
      }
    }
    if (C.hid !== !!p.hidden) {
      C.hid = !!p.hidden;
      this.hiddenTag.classList.toggle('hidden', !C.hid);
      this.vignette.classList.toggle('on', C.hid);
    }
    const dmgA = Math.max(0, 1 - (game.time - p.lastHurt) / 0.6);
    const op = Math.max(dmgA * 0.9, p.hp < 30 ? 0.35 + Math.sin(game.time * 6) * 0.15 : 0).toFixed(2);
    if (C.op !== op) this.damageEl.style.opacity = C.op = op;
    // (ROADMAP 28.25: as far apart as the shots go, closer aimed in; red on somebody - game/gunhold.js)
    {
      const W = game.weapons;
      const H = W.hold;
      const cur = W.current;
      // (R27: a gun drawn on the car he drives, turned by where he looks - its crosshair, as wide as it throws; not in the
      // story's chase, where the gun finds them by itself. game/vehicles.js drawnGuns)
      const SP = game.prologue;
      const ride = v && v.turrets && v.turrets.length && (v.drawn || v.fuseGuns) && !(SP && SP.chaseGun && SP.gunAim) ? v : null;
      this.rideGun = ride;
      this.crosshair.classList.toggle('melee', !ride && (cur.def.kind === 'melee' || cur.def.kind === 'fists'));
      const isGun = !!ride || cur.def.kind === 'gun' || cur.def.kind === 'beam';
      // (ROADMAP 28.29: a gun out - the crosshair is shown in the opening story too, game/prologue/ui.js)
      if (isGun !== this.crossGun) {
        this.crossGun = isGun;
        this.crosshair.classList.toggle('gun', isGun);
      }
      const kick = isGun ? Math.max(0, 1 - (game.time - W.lastFire) / 0.18) : 0;
      const gap = Math.round(H.crossGap(cur, kick, ride ? ride.turretSpread(ride.turrets[0]) : null) * 2) / 2;
      if (gap !== this.crossGap) {
        this.crossGap = gap;
        this.crosshair.style.setProperty('--gap', `${gap}px`);
      }
      const ads = isGun && !ride && H.ads;
      if (ads !== this.crossAds) {
        this.crossAds = ads;
        this.crosshair.classList.toggle('ads', ads);
      }
      const on = isGun && !!W.aimHitEnemy;
      if (on !== this.crossOn) {
        this.crossOn = on;
        this.crosshair.classList.toggle('enemy', on);
      }
      // (what it is on is out of the gun's turn - one on the hood turns only a little either way: dimmed)
      const off = !!(ride && ride.aimOff);
      if (off !== this.crossOff) {
        this.crossOff = off;
        this.crosshair.classList.toggle('off', off);
      }
    }
    // (in a car: while a gun is out of the window, ROADMAP 4.7 - and with a gun drawn on it, R27)
    // (on a boat, in the plane: nothing to aim, ROADMAP 4.8)
    const xd = (p.mode === 'foot' && !game.inBar) || (v && v.kind !== 'car' && v.kind !== 'boat' && v.kind !== 'plane') || game.weapons.shootOut || this.rideGun ? '' : 'none';
    if (C.xd !== xd) this.crosshair.style.display = C.xd = xd;
    // the minimap looks further around the faster you go (and closer again on foot)
    const sp = v ? v.speedAbs || Math.abs(v.speed || 0) : 0;
    if (sp > 9) this.mapFar = true;
    else if (sp < 5) this.mapFar = false;
    const want = this.mapFar ? 0.62 : 1.1;
    if (this.mapScale !== want) {
      this.mapScale += (want - this.mapScale) * (1 - Math.exp(-dt * 1.6));
      if (Math.abs(want - this.mapScale) < 0.002) this.mapScale = want;
    }
    // (a phone: the minimap drawn every other frame)
    this.mapN = (this.mapN || 0) + 1;
    if (!(this.game.pipe && this.game.pipe.low) || this.mapN % 2 === 0) this.drawMinimap();
  }

  // (round 16, the player's word: driving, "E — out" was big over the road - small: a key's reminder
  // low in the corner of the picture, not a sign)
  setPrompt(text, small = false) {
    this.promptEl.classList.toggle('small', !!small);
    if (text === this.prompt) return;
    this.prompt = text;
    // (with a gamepad in hand, its buttons instead of the keys)
    const pad = this.game.pad;
    this.promptEl.textContent = (pad ? pad.text(text) : text) || '';
    this.promptEl.classList.toggle('hidden', !text);
  }

  // (v5) a word on the screen: small, near the top, and seldom - the same words are not said again for
  // half a minute, a passing note waits its turn (one every 6 s), and never more than two on the screen
  toast(text, kind = 'info', life = 2.6) {
    const now = performance.now() / 1000;
    const seen = this.toastSeen || (this.toastSeen = new Map());
    if (now - (seen.get(text) ?? -1e9) < 30) return;
    if (kind === 'info' && now - (this.toastInfoAt ?? -1e9) < 6) return;
    seen.set(text, now);
    if (seen.size > 60) for (const [k, t] of seen) if (now - t > 30) seen.delete(k);
    if (kind === 'info') this.toastInfoAt = now;
    life = Math.min(life, 2.4);
    const el = document.createElement('div');
    el.className = `toast ${kind}`;
    el.textContent = text;
    el.style.setProperty('--life', `${life}s`);
    this.toastsEl.appendChild(el);
    while (this.toastsEl.children.length > 2) this.toastsEl.firstChild.remove();
    setTimeout(() => el.remove(), (life + 0.6) * 1000);
  }

  // the car radio's line (the station's name, what the DJ says, an ad); null hides it. The words
  // said on the air (kind given) are subtitles: they show only while subtitles are on.
  radio(text, kind = null) {
    const el = this.radioEl || (this.radioEl = document.getElementById('radio'));
    if (!el) return;
    if (!text || (kind && this.subtitles === false)) {
      el.classList.add('hidden');
      return;
    }
    el.textContent = text;
    el.classList.toggle('ad', kind === 'ad');
    el.classList.remove('hidden');
  }

  // a quiet word that the game saved itself
  saving() {
    const el = this.savingEl || (this.savingEl = document.getElementById('saving'));
    if (!el) return;
    el.classList.remove('hidden');
    el.classList.remove('on');
    void el.offsetWidth;
    el.classList.add('on');
    clearTimeout(this.savingT);
    this.savingT = setTimeout(() => el.classList.add('hidden'), 2200);
  }

  big(text, ms = 1600) {
    this.bigEl.textContent = text;
    this.bigEl.classList.remove('hidden');
    clearTimeout(this.bigT);
    this.bigT = setTimeout(() => this.bigEl.classList.add('hidden'), ms);
  }

  hitMarker() {
    this.hitEl.classList.add('on');
    clearTimeout(this.hitT);
    this.hitT = setTimeout(() => this.hitEl.classList.remove('on'), 90);
  }

  hurtFlash() {
    this.damageEl.style.opacity = '0.9';
    if (this._w) this._w.op = '0.90';
  }

  // police stars; blinking while they have lost sight of you
  setWanted(level, searching) {
    this.wantedEl.classList.toggle('hidden', level <= 0);
    this.wantedEl.classList.toggle('search', !!searching);
    this.wantedStars.forEach((s, i) => s.classList.toggle('on', i < level));
    if (level > this.wantedLevel) {
      this.wantedEl.classList.remove('bump');
      void this.wantedEl.offsetWidth;
      this.wantedEl.classList.add('bump');
    }
    this.wantedLevel = level;
  }

  // a paint ball or ink blot hit you: a blob on the screen that drips and fades
  splat(color) {
    const el = document.createElement('div');
    el.className = 'splat';
    const s = 70 + Math.random() * 110;
    el.style.width = `${s}px`;
    el.style.height = `${s * (0.75 + Math.random() * 0.4)}px`;
    el.style.left = `${15 + Math.random() * 65}%`;
    el.style.top = `${15 + Math.random() * 55}%`;
    el.style.background = `rgb(${color.map((c) => Math.round(c * 255)).join(',')})`;
    this.splatsEl.appendChild(el);
    while (this.splatsEl.children.length > 6) this.splatsEl.firstChild.remove();
    setTimeout(() => el.remove(), 2400);
  }

  updateWeapon() {
    const s = this.game.weapons.current;
    const d = s.def;
    // (only drawing for now: the pencil is a pencil - game.canErase)
    const drawOnly = d.id === 'pencil' && !this.game.canErase;
    this.weaponName.textContent = drawOnly ? tr('עיפרון', 'Pencil') : d.name;
    // (the bare fists, ROADMAP 5.4: how the combo goes)
    this.weaponAmmo.textContent = d.bare ? (this.game.touch ? tr('שלוש מכות ברצף — בעיטה', 'Three hits in a row — a kick') : tr('שלוש ברצף — בעיטה · קליק ימני — הגנה', 'Three in a row — a kick · right-click — block'))
      : d.block && s.uses !== undefined ? tr(`המגן יחזיק עוד ${s.uses} מכות`, `The shield will take ${s.uses} more hits`)
      : s.uses !== undefined ? tr(`נשארו ${s.uses} מחיקות`, `${s.uses} erasures left`)
      : d.kind === 'beam' ? tr(`${Math.ceil(s.ammo)} שניות של אור`, `${Math.ceil(s.ammo)} seconds of light`)
      : d.projectile === 'scissors' ? (s.out ? tr('באוויר… חוזרים אליך', 'In the air… coming back to you') : tr('זורקים — וחוזרים', 'Throw it — and it comes back'))
      : d.projectile === 'inkbomb' ? tr(`${s.ammo} בקבוקי דיו`, `${s.ammo} ink bottles`)
      : drawOnly ? (this.game.touch ? tr('לצייר: כפתור העיפרון', 'To draw: the pencil button') : tr('לצייר: Q', 'To draw: Q'))
      : s.ammo === Infinity ? tr('תמיד איתך', 'Always with you') : (this.game.arsenal && this.game.arsenal.ammoText(s)) || tr(`${s.ammo} יריות`, `${s.ammo} shots`);
    this.weaponGrade.className = s.def.id === 'pencil' || s.def.gear || d.bare || d.free ? '' : s.grade;
    // (one drawn freehand, ROADMAP 11.6: no blueprint to measure it by)
    this.weaponGrade.textContent = s.def.id === 'pencil' || d.bare ? '' : s.def.gear ? tr('ציוד משטרה שנאסף', 'Police gear, picked up') : d.free ? tr('ציור חופשי', 'Free drawing') : tr(`ציור ${GRADE[s.grade].label}${s.score !== undefined ? ` · ${s.score}` : ''}`, `${GRADE[s.grade].label} drawing${s.score !== undefined ? ` · ${s.score}` : ''}`);
    const c = this.weaponIcon;
    const g = c.getContext('2d');
    g.clearRect(0, 0, c.width, c.height);
    this.drawIcon(g, s, c.width, c.height);
  }

  // a weapon's picture (the HUD's; the weapon wheel's, ROADMAP 6.6)
  drawIcon(g, s, w, h) {
    const d = s.def;
    if (s.def.id === 'pencil') {
      g.save();
      g.translate(w / 2, h / 2);
      g.rotate(-0.25);
      g.fillStyle = '#e6cf7a';
      g.fillRect(-44, -7, 70, 14);
      g.fillStyle = '#e3aab8';
      g.fillRect(26, -7, 14, 14);
      g.fillStyle = '#e3cdb2';
      g.beginPath();
      g.moveTo(-44, -7);
      g.lineTo(-58, 0);
      g.lineTo(-44, 7);
      g.fill();
      g.strokeStyle = '#141418';
      g.lineWidth = 2;
      g.strokeRect(-44, -7, 84, 14);
      g.beginPath();
      g.moveTo(-44, -7);
      g.lineTo(-58, 0);
      g.lineTo(-44, 7);
      g.stroke();
      g.restore();
    } else if (d.bare) {
      drawFist(g, w, h);
    } else if (s.def.gear) {
      drawGearIcon(g, s.def.id, w, h, s.uses !== undefined ? s.uses / s.def.uses : 1);
    } else if (d.free) {
      // (drawn freehand: its drawing, in its inks - once it is there, ui/freedraw.js)
      if (s.free) this.drawStrokesInto(g, s.free.s.map((o) => o.p), w, h, s.free.s.map((o) => INKS[o.c] || INKS[0]));
    } else if (s.strokes) {
      this.drawStrokesInto(g, s.strokes, w, h);
    } else {
      drawBlueprint(g, BLUEPRINTS[s.def.id], 0, 0, w, h, { width: 2 });
    }
  }

  // (inks: each line's own, game/freeform.js INKS)
  drawStrokesInto(g, strokes, w, h, inks = null) {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const s of strokes) for (const [x, y] of s) {
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
    const sc = Math.min((w * 0.9) / Math.max(1, x1 - x0), (h * 0.9) / Math.max(1, y1 - y0));
    const ox = (w - (x1 - x0) * sc) / 2 - x0 * sc;
    const oy = (h - (y1 - y0) * sc) / 2 - y0 * sc;
    g.strokeStyle = '#1c2650';
    g.lineWidth = 2;
    g.lineCap = 'round';
    strokes.forEach((s, k) => {
      g.beginPath();
      s.forEach(([x, y], i) => (i ? g.lineTo(x * sc + ox, y * sc + oy) : g.moveTo(x * sc + ox, y * sc + oy)));
      if (inks) {
        const ink = inks[k];
        g.strokeStyle = ink.pencil ? '#1c2650' : ink.css === '#f4efe4' ? '#b9b2a2' : ink.css;
        g.shadowColor = ink.css;
        g.shadowBlur = ink.neon ? 6 : 0;
      }
      g.stroke();
    });
    g.shadowBlur = 0;
  }

  drawRoute(g, route, p, s) {
    const pts = route.pts;
    g.lineJoin = 'round';
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(pts[0][0] - p.x, pts[0][1] - p.z);
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0] - p.x, pts[i][1] - p.z);
    g.strokeStyle = '#1b1430';
    g.lineWidth = 8 / s;
    g.stroke();
    g.strokeStyle = '#ff4fa3';
    g.lineWidth = 5 / s;
    g.stroke();
    // (on foot to the road, and from the road to the place: dots)
    g.setLineDash([0.1, 7 / s]);
    g.lineWidth = 4.5 / s;
    g.beginPath();
    if (route.lead > 2) {
      g.moveTo(route.from[0] - p.x, route.from[1] - p.z);
      g.lineTo(pts[0][0] - p.x, pts[0][1] - p.z);
    }
    if (route.tail > 2) {
      const e = pts[pts.length - 1];
      g.moveTo(e[0] - p.x, e[1] - p.z);
      g.lineTo(route.to[0] - p.x, route.to[1] - p.z);
    }
    g.stroke();
    g.setLineDash([]);
  }

  setGoals(goals) {
    const html = [tr('<h4>מה עושים עכשיו?</h4>', '<h4>What now?</h4>')];
    for (const g of goals) html.push(`<div class="g ${g.done ? 'done' : ''}"><span class="box"></span><span>${g.text}</span></div>`);
    this.goalsEl.innerHTML = html.join('');
  }

  drawMinimap() {
    const game = this.game;
    const c = this.minimap;
    const g = this.mctx;
    const W = c.width;
    const H = c.height;
    const p = game.player.inVehicle ? game.player.inVehicle.pos : game.player.pos;
    const yaw = game.camRig.yaw;
    const s = this.mapScale;
    // (page pixels per pixel of the markers' canvas: measured again after a resize)
    if (!this.mapK) this.mapK = this.minimap.clientWidth / W || 1;
    const k = this.mapK;
    const [ox, oz] = this.mapOrigin;
    // the city's map: the camera's forward points up
    const px = this.mapPx || 1;
    const key = `translate(${((W / 2) * k).toFixed(2)}px, ${((H / 2) * k).toFixed(2)}px) rotate(${(Math.PI + yaw).toFixed(4)}rad) scale(${((s * k) / px).toFixed(4)}) translate(${(-(p.x + ox) * px).toFixed(2)}px, ${(-(p.z + oz) * px).toFixed(2)}px)`;
    if (key !== this.mapKey) {
      this.mapKey = key;
      this.mapCanvas.style.transform = key;
    }
    g.clearRect(0, 0, W, H);
    g.save();
    g.translate(W / 2, H / 2);
    g.rotate(Math.PI + yaw);
    g.scale(s, s);
    // markers in world coords
    const dot = (x, z, r, fill, stroke) => {
      g.beginPath();
      g.arc(x - p.x, z - p.z, r / s, 0, Math.PI * 2);
      if (fill) {
        g.fillStyle = fill;
        g.fill();
      }
      if (stroke) {
        g.strokeStyle = stroke;
        g.lineWidth = 1.5 / s;
        g.stroke();
      }
    };
    for (const h of game.world.hideSpots) {
      if (h.gone || Math.abs(h.x - p.x) > 110 || Math.abs(h.z - p.z) > 110) continue;
      dot(h.x, h.z, 3, null, '#3a6ad6');
    }
    // the way to the destination (game/gps.js), a highlighter's pink over an ink line
    const route = game.gps && game.gps.target ? game.gps.route : null;
    if (route) this.drawRoute(g, route, p, s);
    // (the farthest a marker of up to 8 pixels can be and still touch the canvas)
    const reach = (Math.hypot(W, H) / 2 + 8) / s;
    // (ROADMAP 29.5: while drawings are found in the city, the boards are no longer what is looked for)
    const boards = game.finds && game.finds.rules ? [] : game.world.billboards;
    for (const b of boards) {
      if (Math.abs(b.x - p.x) > reach || Math.abs(b.z - p.z) > reach) continue;
      const got = game.album.has(b.id);
      g.save();
      g.translate(b.x - p.x, b.z - p.z);
      g.fillStyle = got ? '#9aa0b0' : '#ffd400';
      g.strokeStyle = '#141418';
      g.lineWidth = 1.5 / s;
      g.fillRect(-5 / s, -4 / s, 10 / s, 8 / s);
      g.strokeRect(-5 / s, -4 / s, 10 / s, 8 / s);
      g.restore();
    }
    // (ROADMAP 11.28: the blueprint pages near you - game/gearpages.js)
    if (game.gear) game.gear.pages.mini(g, p, s);
    const barShop = this.barShop || (this.barShop = (game.world.shops || []).find((sh) => sh.kind === 'bar') || null);
    const bar = barShop ? { x: barShop.door[0], z: barShop.door[2] } : null;
    if (bar) {
      // a little martini glass for The Inkwell
      g.save();
      g.translate(bar.x - p.x, bar.z - p.z);
      g.rotate(-(Math.PI + yaw)); // keep the glass upright on the rotating map
      g.strokeStyle = '#e0408a';
      g.fillStyle = '#ff9cc8';
      g.lineWidth = 2 / s;
      g.beginPath();
      g.moveTo(-6 / s, -6 / s);
      g.lineTo(6 / s, -6 / s);
      g.lineTo(0, 1 / s);
      g.closePath();
      g.fill();
      g.stroke();
      g.beginPath();
      g.moveTo(0, 1 / s);
      g.lineTo(0, 6 / s);
      g.moveTo(-3.5 / s, 6 / s);
      g.lineTo(3.5 / s, 6 / s);
      g.stroke();
      g.restore();
    }
    // (their eyes while they search, the helicopter's light: ROADMAP 6.4)
    if (!game.classic) drawSight(game, g, p);
    // (where the police are looking for you: ROADMAP 6.2)
    const sa = searchArea(game);
    if (sa) {
      g.save();
      g.beginPath();
      g.arc(sa.x - p.x, sa.z - p.z, sa.r, 0, Math.PI * 2);
      g.fillStyle = 'rgba(226, 51, 95, 0.16)';
      g.fill();
      g.setLineDash([6 / s, 5 / s]);
      g.strokeStyle = '#e2335f';
      g.lineWidth = 2 / s;
      g.stroke();
      g.restore();
    }
    for (const v of game.vehicles.list) if (Math.abs(v.pos.x - p.x) <= reach && Math.abs(v.pos.z - p.z) <= reach) dot(v.pos.x, v.pos.z, 4, '#5f8be8', '#141418');
    // (ROADMAP 16.6: the police's radio - a scanner for ten minutes, a laptop for good - their cars and
    // their officers, wherever they are on the minimap; red and blue, blinking)
    const P = game.player;
    if (P.copRadio || P.scannerT > 0) {
      const on = Math.floor(game.time * 3) % 2;
      for (const c of game.traffic.list) {
        if (!c.police || c.wrecked || Math.abs(c.pos.x - p.x) > reach || Math.abs(c.pos.z - p.z) > reach) continue;
        dot(c.pos.x, c.pos.z, 5, on ? '#e2335f' : '#3a6ad6', '#141418');
      }
      for (const e of game.enemies.list) {
        if (!e.alive || e.faction !== 'police' || Math.abs(e.pos.x - p.x) > reach || Math.abs(e.pos.z - p.z) > reach) continue;
        dot(e.pos.x, e.pos.z, 3.2, on ? '#3a6ad6' : '#e2335f', '#141418');
      }
    }
    for (const e of game.enemies.list) {
      if (!e.alive) continue;
      const d = Math.hypot(e.pos.x - p.x, e.pos.z - p.z);
      if (d > 70) continue;
      dot(e.pos.x, e.pos.z, e.hostile ? 3.4 : 2.4, e.hostile ? '#c81e24' : '#d98a8a', null);
    }
    g.restore();
    // player arrow (always up)
    g.save();
    g.translate(W / 2, H / 2);
    const rel = (game.player.inVehicle ? game.player.inVehicle.yaw : game.player.yaw) - yaw;
    g.rotate(-rel);
    g.fillStyle = '#c81e24';
    g.strokeStyle = '#141418';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(0, -9);
    g.lineTo(6, 7);
    g.lineTo(0, 3);
    g.lineTo(-6, 7);
    g.closePath();
    g.fill();
    g.stroke();
    g.restore();
    // the destination's pin: where it is, or at the edge in its direction
    const tg = game.gps && game.gps.target;
    if (tg) {
      const a = Math.PI + yaw;
      const dx = (tg.x - p.x) * s;
      const dz = (tg.z - p.z) * s;
      let x = dx * Math.cos(a) - dz * Math.sin(a);
      let y = dx * Math.sin(a) + dz * Math.cos(a);
      const R = W / 2 - 16;
      const d = Math.hypot(x, y);
      const out = d > R;
      if (out) {
        x *= R / d;
        y *= R / d;
      }
      pin(g, W / 2 + x, H / 2 + y + (out ? 8 : 0), out ? 0.62 : 0.75);
    }
    // north marker
    g.save();
    g.translate(W / 2, H / 2);
    const nr = W / 2 - 14;
    g.font = 'bold 16px Rubik, sans-serif';
    g.fillStyle = '#ffd23f';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('N', -Math.sin(yaw) * nr, Math.cos(yaw) * nr);
    g.restore();
  }
}

// little drawings of police gear for the weapon card
// the bare fists (ROADMAP 5.4): a fist seen from the front, knuckles up, the thumb across
function drawFist(g, w, h) {
  g.save();
  g.translate(w / 2, h / 2 + 2);
  g.rotate(-0.1);
  g.lineWidth = 2.2;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.strokeStyle = '#141418';
  g.fillStyle = '#efc9a4';
  // the back of the hand and the wrist
  g.beginPath();
  g.moveTo(-20, -14);
  g.quadraticCurveTo(-24, 10, -14, 22);
  g.lineTo(10, 24);
  g.quadraticCurveTo(22, 14, 22, -6);
  g.lineTo(18, -16);
  g.closePath();
  g.fill();
  g.stroke();
  // four curled fingers across the top
  for (let i = 0; i < 4; i++) {
    const x = -20 + i * 10;
    g.beginPath();
    g.ellipse(x + 5, -16, 6, 7.5, 0, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }
  // the thumb folded over them
  g.beginPath();
  g.moveTo(-22, -2);
  g.quadraticCurveTo(-4, 6, 12, -4);
  g.quadraticCurveTo(16, -9, 8, -10);
  g.quadraticCurveTo(-6, -4, -21, -9);
  g.fill();
  g.stroke();
  // the cuff
  g.fillStyle = '#3a5cc6';
  g.beginPath();
  g.moveTo(-14, 22);
  g.lineTo(-13, 32);
  g.lineTo(11, 33);
  g.lineTo(10, 24);
  g.closePath();
  g.fill();
  g.stroke();
  g.restore();
}

function drawGearIcon(g, id, w, h, wear = 1) {
  g.save();
  g.translate(w / 2, h / 2);
  g.rotate(-0.12);
  g.lineWidth = 2;
  g.strokeStyle = '#141418';
  g.lineJoin = 'round';
  const box = (x, y, bw, bh, fill) => {
    g.fillStyle = fill;
    g.fillRect(x, y, bw, bh);
    g.strokeRect(x, y, bw, bh);
  };
  if (id === 'pen') {
    box(-30, -6, 56, 12, '#dfe9f4');
    box(-24, -2, 46, 4, '#3a5cc6');
    box(26, -6, 8, 12, '#3a5cc6');
    box(-26, 6, 12, 22, '#2b2f3d');
    g.beginPath();
    g.moveTo(34, -5);
    g.lineTo(44, 0);
    g.lineTo(34, 5);
    g.stroke();
  } else if (id === 'm4') {
    box(-52, -4, 22, 12, '#5a5b62');
    box(-30, -8, 40, 14, '#43454d');
    box(10, -6, 22, 10, '#5d5f68');
    box(32, -3, 22, 4, '#43454d');
    box(-12, 6, 12, 18, '#ee5a96');
    box(-26, 6, 8, 14, '#43454d');
    box(-20, -14, 24, 6, '#43454d');
  } else {
    const L = 24 + 52 * Math.max(0.2, wear);
    box(-L / 2, -12, L / 2, 24, '#ee8a94');
    box(0, -12, L / 2, 24, '#5d7bd2');
    box(-8, -13, 16, 26, '#f6f3ea');
  }
  g.restore();
}
