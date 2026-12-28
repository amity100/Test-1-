// Beyond the Outline - the opening street in a new look (a trial, apart from the game: v5 is untouched).
// Boots the renderer, loads the street's pictures and models with a bar that moves, builds the street, and runs it.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { U, AA } from './render/mats.js';
import { makeSky, makeEnv } from './render/sky.js';
import { Mirror, MIRROR_LAYER } from './render/mirror.js';
import { Post } from './render/post.js';
import { LOOK, LIGHT_DIR } from './render/look.js';
import { buildGround } from './world/ground.js';
import { dressHero } from './world/hero.js';
import { buildStreet } from './world/street.js';
import { buildFx } from './world/fx.js';
import { buildEditor } from './world/edit.js';
import { Player } from './game/player.js';
import { buildDraw } from './game/draw.js';
import { buildDrive } from './game/drive.js';
import { audio } from './core/sfx.js';

const qs = new URLSearchParams(location.search);
const touch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
const phone = touch && Math.min(screen.width, screen.height) < 900;
if (touch) document.body.classList.add('touch');
// the quality: the phone's lighter (its own shadows, a smaller mirror, a narrower stroke), and the picture's size follows the
// frame's time (dynamic resolution)
const Q = {
  phone,
  maxDpr: phone ? 1.5 : 1.5,
  scale: phone ? 0.8 : 1.0,
  shadow: phone ? 1024 : 2048,
  mirror: phone ? 0.33 : 0.5,
  msaa: phone ? 0 : 4,
  sky: phone ? 'tex/sky_2k.webp' : 'tex/sky.webp',
  lampLights: phone ? 2 : 4,
  // (the people: the lighter set on a phone)
  crowd: phone ? 'crowd_lo' : 'crowd',
};
if (qs.get('q') === 'low') Object.assign(Q, { scale: 0.7, shadow: 1024, mirror: 0.33, msaa: 0, crowd: 'crowd_lo' });

const $ = (id) => document.getElementById(id);
const setBar = (k, label) => {
  $('barFill').style.width = Math.round(k * 100) + '%';
  if (label) $('step').textContent = label;
};

const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', stencil: false, depth: true });
renderer.setPixelRatio(1);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NoToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.info.autoReset = false;
$('view').appendChild(renderer.domElement);

const scene = new THREE.Scene();
// (a little wide, as the owner's picture is: the houses' upper floors and the painted eye in it with him)
const camera = new THREE.PerspectiveCamera(56, 1, 0.15, 5000);
camera.layers.enable(0);

const mirror = new Mirror(renderer, Q.mirror);
let post = null;

// ---- loading
const texNames = {
  asphalt: 'tex/asphalt.webp', asphaltN: 'tex/asphalt_n.webp', asphaltD: 'tex/asphalt_d.webp', walk: 'tex/walk.jpg', walkN: 'tex/walk_n.jpg',
  prom: 'tex/prom.jpg', promN: 'tex/prom_n.jpg', sand: 'tex/sand.jpg', sandN: 'tex/sand_n.jpg',
  waterN: 'tex/water_n.jpg', puddles: 'tex/puddles.png', brush: 'tex/brush.png', windows: 'tex/windows.jpg', sky: Q.sky, skyEnv: 'tex/sky_env.webp',
  frond: 'tex/frond.webp', bougain: 'tex/bougain.webp', bougainW: 'tex/bougain_wall.webp', livery: 'tex/livery.webp',
  muralEye: 'tex/mural_eye.webp', muralSun: 'tex/mural_sun.webp', muralLetters: 'tex/mural_letters.webp', billboard: 'tex/billboard.webp',
  gantry: 'tex/gantry.webp', chalk: 'tex/chalk.webp',
};
const modelNames = (qs.get('models') || 'street,palms,props,cars,hero,crowd').split(',').filter(Boolean);
// (the people in full near the walker, and further off the lighter set - which is all a phone loads)
if (modelNames.includes('crowd') && Q.crowd === 'crowd') modelNames.push('crowdLo');
const FILES = { crowd: Q.crowd, crowdLo: 'crowd_lo' };
const total = Object.keys(texNames).length + modelNames.length + 3;
let done = 0;
const tick = (label) => setBar(++done / total, label);

// (the pictures and models asked for under the page's own version, as the page's code is: a new version is never mixed with an
// older visit's files)
const V = new URL(import.meta.url).search;

async function loadAll() {
  const tl = new THREE.TextureLoader();
  const tex = {};
  await Promise.all(Object.entries(texNames).map(([k, url]) => tl.loadAsync(url + V).then((t) => {
    tex[k] = t;
    tick('מציירים את הרחוב…');
  })));
  const gl = new GLTFLoader();
  gl.setMeshoptDecoder(MeshoptDecoder);
  const models = {};
  await Promise.all(modelNames.map((n) => gl.loadAsync(`models/${FILES[n] || n}.glb${V}`).then((g) => {
    models[n] = g;
    tick('בונים את הבתים…');
  }).catch((e) => {
    console.warn('model', n, e);
    tick();
  })));
  const json = async (url) => {
    try {
      return await (await fetch(url + V)).json();
    } catch (e) {
      console.warn(url, e);
      return [];
    }
  };
  const [lots, palmInfo, carInfo] = await Promise.all([json('models/lots.json'), json('models/palms.json'), json('models/cars.json')]);
  return { tex, models, lots, palmInfo, carInfo };
}

let player = null, world = null, sky = null, sun = null, fx = null, editor = null, draw = null;
// (the street's own clock: it slows while a stroke is drawn)
let gameT = 0, warmFrames = -1, drive = null;
const _shake = new THREE.Vector3();
const clock = new THREE.Clock();
const stats = { fps: 0, ms: 0, n: 0, acc: 0, show: qs.has('fps') };
let scale = Q.scale, lastScaleChange = 0;

function resize() {
  const w = innerWidth, h = innerHeight;
  const dpr = Math.min(devicePixelRatio || 1, Q.maxDpr) * scale;
  const pw = Math.max(2, Math.round(w * dpr)), ph = Math.max(2, Math.round(h * dpr));
  renderer.setSize(pw, ph, false);
  renderer.domElement.style.width = w + 'px';
  renderer.domElement.style.height = h + 'px';
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  if (post) post.setSize(pw, ph);
  mirror.setSize(pw, ph);
}
addEventListener('resize', resize);

async function boot() {
  setBar(0.02, 'טוען…');
  const { tex, models, lots, palmInfo, carInfo } = await loadAll();
  U.uBrush.value = tiledBrush(tex.brush);
  // the sky, and its light from every side
  sky = makeSky(tex.sky);
  sky.layers.enable(MIRROR_LAYER);
  scene.add(sky);
  tick('מדליקים את השקיעה…');
  scene.environment = makeEnv(renderer, tex.skyEnv);
  scene.environmentIntensity = LOOK.envK;
  // the sun, and the one shadow it casts, following the walker
  sun = new THREE.DirectionalLight(LOOK.sun, LOOK.sunK);
  sun.castShadow = true;
  sun.shadow.mapSize.set(Q.shadow, Q.shadow);
  const sc = sun.shadow.camera;
  sc.left = -55; sc.right = 55; sc.top = 55; sc.bottom = -55; sc.near = 1; sc.far = 420;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  sun.layers.enable(MIRROR_LAYER);
  scene.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight(LOOK.hemiSky, LOOK.hemiGround, LOOK.hemiK);
  hemi.layers.enable(MIRROR_LAYER);
  scene.add(hemi);
  // the street
  scene.add(buildGround(tex));
  AA.a2c = Q.msaa > 0;
  world = buildStreet(scene, models, tex, { renderer, Q, lots, palmInfo, carInfo });
  tick('מכינים את הציור…');
  // the walker
  player = new Player(camera, renderer.domElement, { x: 1.2, z: 6 });
  // (as the owner's picture is framed: he walks the road's left lane, the cafes along the left, the graffiti car ahead on the
  // right by the promenade, the street's end just right of the middle)
  player.yaw = 0.04;
  player.pitch = -0.03;
  player.wantLock = !touch;
  player.colliders = world.colliders;
  if (models.hero) player.setModel(dressHero(models.hero));
  else {
    const cap = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 1.2, 6, 12), new THREE.MeshStandardMaterial({ color: 0x553322 }));
    cap.position.y = 0.88;
    cap.castShadow = true;
    player.root.add(cap);
  }
  player.root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.layers.enable(MIRROR_LAYER); } });
  scene.add(player.root);
  // (for looking at the street without him: ?nohero)
  if (qs.has('nohero')) player.root.visible = false;
  const cam = qs.get('cam');
  if (cam) {
    const [x, z, yaw, pitch, dist, heading] = cam.split(',').map(Number);
    player.pos.set(x, 0, z);
    player.yaw = player.heading = yaw || 0;
    if (heading !== undefined && !isNaN(heading)) player.heading = heading;
    if (pitch !== undefined && !isNaN(pitch)) player.pitch = pitch;
    if (dist) player.dist = dist;
  }
  // the pen: the street's houses, cars and palms can be rubbed out, cut and drawn on
  fx = buildFx(scene);
  if (world.cars) world.cars.fx = fx;
  editor = buildEditor(scene, {
    lots, meshes: world.streetMeshes, palettes: world.palettes, wallMat: world.wallMat, fx, cars: world.cars, palms: world.palms,
    colliders: world.colliders, events: world.events, camera, signs: world.signs, props: world.props,
  });
  if (world.crowd) world.crowd.sights = editor.solids;
  post = new Post(renderer, { samples: Q.msaa, canvas: U.uBrush.value, pencilFrac: Q.phone ? 0.011 : 0.0085 });
  draw = buildDraw({ camera, editor, player, post, touch });
  drive = buildDrive({ camera, player, cars: world.cars, fx, events: world.events, touch, onShake: (k) => fx.addShake && fx.addShake(k) });
  // (?pencil=0: the street without its pencil, to compare)
  if (qs.get('pencil') === '0') post.final.uniforms.uPencilK.value = post.final.uniforms.uInkK.value = 0;
  resize();
  // every program built before the first frame is shown (no stall the first time a thing comes into view)
  player.update(0.016);
  placeSun();
  // (the pen's pieces too: one of each, out of sight, for the first frames)
  fx.warm();
  editor.warm();
  // (built for the picture they are drawn into - the frame's own, not the screen: a program made for the screen is another one, of
  // no use, and costs as much)
  renderer.setRenderTarget(post.main);
  renderer.compile(scene, camera);
  await renderer.compileAsync?.(scene, camera).catch?.(() => {});
  renderer.setRenderTarget(null);
  tick('מוכנים');
  setBar(1, 'מוכנים');
  $('go').hidden = false;
  window.__street = { ready: true, frames: 0, scene, camera, player, renderer, world, post, Q, fx, editor, draw, drive };
  warmFrames = 0;
  $('go').onclick = () => {
    $('load').classList.add('gone');
    $('hint').hidden = false;
    // (the sounds start with the first click: a browser plays none before one)
    audio();
    draw.show();
    drive.show();
    setTimeout(() => { $('hint').style.opacity = '0.55'; }, 9000);
  };
  if (qs.has('go')) $('go').onclick();
  requestAnimationFrame(frame);
}

function tiledBrush(t) {
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

const _sp = new THREE.Vector3();
function placeSun() {
  // the shadow's box follows the walker, snapped to its texels so the edges do not crawl as he moves
  const p = player.pos;
  const texel = (sun.shadow.camera.right - sun.shadow.camera.left) / sun.shadow.mapSize.x;
  _sp.set(Math.round(p.x / texel) * texel, 0, Math.round((p.z - 18) / texel) * texel);
  sun.target.position.copy(_sp);
  sun.position.copy(_sp).addScaledVector(LIGHT_DIR, 200);
  sun.target.updateMatrixWorld();
}

function frame() {
  requestAnimationFrame(frame);
  renderer.info.reset();
  const rdt = Math.min(clock.getDelta(), 0.1);
  // (slowed while a stroke is drawn)
  const ts = draw ? draw.update(rdt) : 1;
  const dt = rdt * ts;
  gameT += dt;
  const t = gameT;
  U.uTime.value = t;
  // (in a car, the car drives and the camera rides behind it; on foot, the walker)
  if (!drive || !drive.update(dt)) player.update(dt);
  world.update(dt, t, camera, player);
  editor.update(dt);
  fx.update(dt);
  // (the warm-up's pieces drawn for the first frames - their programs, and their shadows', built - then let go of)
  if (warmFrames >= 0 && ++warmFrames > 24) {
    warmFrames = -1;
    fx.unwarm();
    editor.unwarm();
  }
  // the ground's shake when something big comes down
  fx.shakeOffset(_shake, rdt);
  camera.position.add(_shake);
  placeSun();
  sky.position.copy(camera.position);
  mirror.render(scene, camera);
  const m0 = renderer.info.render.triangles, c0 = renderer.info.render.calls;
  renderer.setRenderTarget(post.main);
  renderer.clear();
  renderer.render(scene, camera);
  window.__street.pass = { mirror: [c0, m0], rest: [renderer.info.render.calls - c0, renderer.info.render.triangles - m0] };
  post.finish(camera, t);
  camera.position.sub(_shake);
  window.__street.frames++;
  // the frame's time, and the picture's size following it
  stats.acc += rdt;
  stats.n++;
  if (stats.acc > 1) {
    stats.fps = stats.n / stats.acc;
    stats.ms = (stats.acc / stats.n) * 1000;
    stats.n = 0;
    stats.acc = 0;
    if (!qs.has('fixed') && clock.elapsedTime - lastScaleChange > 3) {
      let ns = scale;
      if (stats.ms > 30) ns = Math.max(0.55, scale - 0.1);
      else if (stats.ms < 17 && scale < Q.scale) ns = Math.min(Q.scale, scale + 0.05);
      if (ns !== scale) {
        scale = ns;
        lastScaleChange = clock.elapsedTime;
        resize();
      }
    }
    if (stats.show) {
      const info = renderer.info;
      $('fps').hidden = false;
      $('fps').textContent = `${stats.fps.toFixed(0)} fps  ${stats.ms.toFixed(1)} ms\nscale ${scale.toFixed(2)}  ${renderer.domElement.width}x${renderer.domElement.height}\ncalls ${info.render.calls}  tris ${(info.render.triangles / 1000).toFixed(0)}k\nprograms ${info.programs.length}`;
    }
  }
}
addEventListener('keydown', (e) => {
  if (e.code === 'F3') {
    stats.show = !stats.show;
    $('fps').hidden = !stats.show;
    e.preventDefault();
  }
  if (e.code === 'KeyH') $('hint').hidden = !$('hint').hidden;
});

boot().catch((e) => {
  console.error(e);
  $('step').textContent = 'משהו השתבש בטעינה: ' + (e && e.message ? e.message : e);
});
