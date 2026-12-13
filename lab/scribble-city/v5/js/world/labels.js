import * as THREE from 'three';
import { seeded } from './kit.js';
import { MENUS } from './menus.js';

// (v5, ROADMAP 14.4) What is printed on the things a shop sells, drawn once into one picture: the
// labels round the cans and the bottles, the fronts of the boxes and the bags, the cartons, the
// wrappers at the till, the strips of prices along the shelves, the signs over the aisles, the
// till's screen, the posters, the papers at the door. Each is drawn the way an illustrator letters
// a label in a picture of a shop - a field of colour, a band, the name in a fat hand with an inked
// edge, a little drawing (a fruit, a sun, a wave), lines of small print - so that up close a can
// reads as a can of tomatoes of one maker and not a red cylinder. The names are made up.
//
// The picture is one atlas (2048 x 3072, a few cells a step while the first shop is built:
// world/products.js uses it through the shops' printed pen). A cell is asked for by its name; its
// place comes back as [u0, v0, u1, v1] (v up, as the graphics card has it).

const W = 2048;
// (taller than wide since the eateries' menu boards came: ROADMAP 16.3; ~2250 of it in use)
const H = 3072;
const PAD = 6;

const INK = '#1b1722';
const PAPER = '#f6f0e2';

// the makers on the shelves (made up), what they look like: [name, field, band, letters, drawing]
export const BRANDS = {
  soda: [
    ['FIZZLE', '#c8202b', '#f4efe6', '#ffffff', 'swirl'],
    ['SKETCH-UP', '#2f9a45', '#f2d23b', '#ffffff', 'lemon'],
    ['SUNSET POP', '#f07a1d', '#ffd35a', '#ffffff', 'sun'],
    ['BERRY BLOT', '#6b3591', '#e05a9c', '#ffffff', 'berry'],
    ['MARGIN ZERO', '#1c1c22', '#b9bcc4', '#e8e8ec', 'swirl'],
    ['PAPER PEACH', '#f2a07b', '#fff2df', '#7a2f1c', 'peach'],
  ],
  water: [
    ['INKWELL', '#4f9ad8', '#e9f4fb', '#ffffff', 'mountain'],
    ['BLUE PAGE', '#2d62b5', '#cfe6f7', '#ffffff', 'wave'],
  ],
  energy: [['GRAPHITE', '#141416', '#7cf03a', '#7cf03a', 'bolt'], ['VOLT LINE', '#1d3fa3', '#ffde2a', '#ffde2a', 'bolt']],
  // (ROADMAP 16.4: the pharmacy's - the painkillers, the first-aid kit, the shampoo and the creams)
  pain: [['PAIN-AWAY', '#ffffff', '#2a6fd0', '#2a6fd0', 'cross'], ['EASE-INK', '#eef4fb', '#d0282e', '#d0282e', 'drop']],
  kit: [['FIRST AID', '#d0282e', '#ffffff', '#ffffff', 'cross']],
  care: [
    ['SOFT PAGE', '#f2f6fb', '#7bb3e6', '#2a5f9c', 'drop'],
    ['INK-FRESH', '#e9f7ee', '#2fae63', '#1d6b3e', 'leaf'],
    ['SUN SKETCH', '#ffd65a', '#f07a1d', '#7a3a0a', 'sun'],
    ['MINT MOUTH', '#d9f3f1', '#26a69a', '#0d5c55', 'sparkle'],
  ],
  juice: [
    ['SUNSET SQUEEZE', '#f6a21b', '#fff5d6', '#2b6e2f', 'orange'],
    ['APPLE LINE', '#cf2f2a', '#fdf1d8', '#2d5e22', 'apple'],
  ],
  milk: [
    ['MARGIN MILK', '#f7f7f3', '#2c6fc0', '#2c6fc0', 'cow'],
    ['MARGIN LIGHT', '#f7f7f3', '#3aa0d8', '#3aa0d8', 'cow'],
  ],
  tins: [
    ["PENNY'S", '#c42a22', '#f7e6c4', '#ffffff', 'tomato'],
    ['GRAPHITE BEANS', '#7a4a2a', '#f3d79c', '#ffffff', 'beans'],
    ['CORN DOODLE', '#f2c22b', '#2e7a35', '#2e7a35', 'corn'],
    ['BAYLINE', '#245a9c', '#f5f0e2', '#ffffff', 'fish'],
    ['SOUP', '#d2302d', '#f8f3ea', '#ffffff', 'bowl'],
    ['PEACH HALVES', '#f3a54a', '#fbe8c7', '#7a3216', 'peach'],
  ],
  jars: [
    ['SMUDGE JAM', '#a8202f', '#f9e6d2', '#ffffff', 'berry'],
    ['CRUNCH LINE', '#c9853a', '#f7ead2', '#5a2e12', 'nut'],
    ['DILL DOODLES', '#3f7d2f', '#eef3d2', '#ffffff', 'pickle'],
    ['HONEY NIB', '#e8a623', '#fff1c8', '#6a3a0a', 'bee'],
    ['SALSA SKETCH', '#e0582a', '#fae7c8', '#ffffff', 'pepper'],
  ],
  sauce: [
    ["SKETCHY'S", '#c9211f', '#f6efe2', '#ffffff', 'tomato'],
    ['GOLD LEAF', '#d4a22a', '#f8f1d8', '#3a5a1a', 'olive'],
  ],
  cereal: [
    ["DOODLE-O'S", '#e9a21f', '#c8282f', '#ffffff', 'bowl'],
    ['FOLIO FLAKES', '#2f6cc2', '#f4d33c', '#ffffff', 'sun'],
    ['CHOCO SCRIBBLES', '#5a3420', '#f06aa4', '#ffffff', 'swirl'],
    ['EASEL OATS', '#e5d4a4', '#8a5a2b', '#5a3216', 'wheat'],
  ],
  boxes: [
    ['NIB NOODLES', '#1f5aa8', '#f7d43f', '#ffffff', 'noodle'],
    ['CRAYON CRACKERS', '#d8461e', '#f5d9a1', '#ffffff', 'cracker'],
    ['RULED RICE', '#f4ead6', '#2e6b9a', '#2e6b9a', 'wheat'],
    ['MAC & INK', '#2e5fb0', '#f7c62a', '#f7c62a', 'bowl'],
  ],
  tea: [
    ['EARL GRAPHITE', '#2a4a3a', '#d9b45a', '#f4e7c4', 'leaf'],
    ['CHAMOMILE', '#e8d36a', '#ffffff', '#5a6a1a', 'flower'],
    ['PENCIL PRETZELS', '#9a5320', '#f6dca0', '#ffffff', 'pretzel'],
    ['MINT LINES', '#3fae8f', '#eaf7f0', '#ffffff', 'leaf'],
  ],
  chips: [
    ['CRUNCHLINES', '#f2c321', '#d22e2a', '#d22e2a', 'chip'],
    ['CRUNCHLINES BBQ', '#7a2c1d', '#f29c2b', '#f6d54b', 'chip'],
    ['CRUNCHLINES SOUR', '#2f8a4c', '#e6f0d2', '#ffffff', 'chip'],
    ['PRETZEL LOOPS', '#2b4f8f', '#f1d07c', '#ffffff', 'pretzel'],
  ],
  bags: [
    ['CHARCOAL ROAST', '#2a1d18', '#c9934d', '#f0d39c', 'bean'],
    ['BLANK PAGE FLOUR', '#f4f0e6', '#c7302b', '#c7302b', 'wheat'],
    ['SWEET SKETCH', '#f9f6f0', '#3a7bc8', '#3a7bc8', 'cube'],
    ['RULED RICE', '#e9e2cf', '#b03a28', '#b03a28', 'wheat'],
  ],
  clean: [
    ['BLUE LINE', '#2d6fd0', '#f3f6fb', '#ffffff', 'drop'],
    ['CLOUD 9', '#f4f1fb', '#8d6cc9', '#8d6cc9', 'cloud'],
    ['ERASER CLEAN', '#2fae63', '#fff4c2', '#ffffff', 'sparkle'],
  ],
  candy: [
    ['SMUDGE FUDGE', '#5b2e1c', '#e8b35a', '#f6e1b0'],
    ['NOUGAT NOTE', '#c62d3a', '#f7e3c4', '#ffffff'],
    ['CARAMEL CURL', '#e39a24', '#5a2c12', '#ffffff'],
    ['MINT MARGIN', '#3fb39a', '#e9f8f1', '#ffffff'],
    ['CHEWLINES', '#ef5f9c', '#ffffff', '#ffffff'],
    ['CHEWLINES', '#4a8de0', '#ffffff', '#ffffff'],
  ],
  meds: [
    ['ASPIR-INK', '#f6f6f2', '#d0282e', '#d0282e', 'cross'],
    ['PATCH-IT', '#f2c98d', '#d0282e', '#ffffff', 'cross'],
    ['COUGH CALM', '#5a7fd0', '#f4f7fb', '#ffffff', 'drop'],
    ['VITA-LINE', '#f7b52a', '#ffffff', '#5a3a0a', 'sun'],
  ],
  bread: [
    ['DAILY CRUST', '#f3e7cf', '#b8742e', '#7a3f12', 'wheat'],
    ['SOFT LINE', '#f6f2ea', '#3a7bc8', '#3a7bc8', 'wheat'],
  ],
};

// what each kind of cell is, its size in pixels
const KIND = {
  can: [192, 96],
  bottle: [192, 80],
  jar: [192, 80],
  box: [176, 240],
  side: [56, 240],
  small: [160, 112],
  bag: [176, 240],
  carton: [112, 224],
  jug: [128, 192],
  candy: [160, 40],
  strip: [448, 28],
  header: [448, 72],
  poster: [192, 288],
  paper: [192, 144],
  card: [128, 80],
};

class Atlas {
  constructor() {
    this.c = document.createElement('canvas');
    this.c.width = W;
    this.c.height = H;
    this.g = this.c.getContext('2d');
    this.g.fillStyle = PAPER;
    this.g.fillRect(0, 0, W, H);
    this.cells = new Map();
    this.used = 0;
    this.todo = [];
    this.done = false;
    this.tex = new THREE.CanvasTexture(this.c);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.anisotropy = 8;
    this.tex.generateMipmaps = true;
    this.tex.minFilter = THREE.LinearMipmapLinearFilter;
    this.tex.magFilter = THREE.LinearFilter;
    this.rng = seeded(131313);
  }

  // a cell of w x h pixels asked for (its place is found when they all are: pack)
  place(name, w, h, draw) {
    if (this.cells.has(name)) return this.cells.get(name);
    const cell = { name, x: 0, y: 0, w, h, uv: [0, 0, 1, 1] };
    this.cells.set(name, cell);
    this.todo.push([cell, draw]);
    return cell;
  }

  // every cell put in its place: the tallest first, in rows left to right (cells of a height side by
  // side, so the rows waste little)
  pack() {
    // (shelves: each as tall as the first cell on it; a cell goes on the first shelf it fits on - the
    // short ones into what is left at the ends of the tall ones' shelves)
    const list = [...this.cells.values()].sort((a, b) => b.h - a.h || b.w - a.w);
    const shelves = [];
    let top = PAD;
    for (const c of list) {
      let sh = shelves.find((q) => q.h >= c.h && q.x + c.w + PAD <= W);
      if (!sh) {
        sh = { y: top, h: c.h, x: PAD };
        shelves.push(sh);
        top += c.h + PAD * 2;
        if (top > H) console.warn('labels: atlas full at', c.name);
      }
      c.x = sh.x;
      c.y = Math.min(sh.y, H - c.h - PAD);
      c.uv = [c.x / W, 1 - (c.y + c.h) / H, (c.x + c.w) / W, 1 - c.y / H];
      sh.x += c.w + PAD * 2;
    }
    this.used = top / H;
  }

  // the cells asked for so far, drawn (n at a time: a generator that yields between them)
  *drawSteps(n = 6) {
    let k = 0;
    let group = [];
    while (this.todo.length) {
      const [cell, draw] = this.todo.shift();
      const g = this.g;
      g.save();
      g.beginPath();
      g.rect(cell.x - PAD + 1, cell.y - PAD + 1, cell.w + PAD * 2 - 2, cell.h + PAD * 2 - 2);
      g.clip();
      g.translate(cell.x, cell.y);
      // (a margin of the cell's own edge colour round it, so the smaller copies of the picture do
      // not bleed the next cell in)
      draw(g, cell.w, cell.h, this.rng);
      g.restore();
      group.push(cell);
      if (++k % n === 0) {
        this.bleedAll(group);
        group = [];
        yield;
      }
    }
    this.bleedAll(group);
    // (sent to the card once more only when something new was drawn on it)
    if (k || !this.done) this.tex.needsUpdate = true;
    this.done = true;
    // (the copy the margins were drawn from: let go)
    if (this.copy) {
      this.copy.width = this.copy.height = 0;
      this.copy = null;
    }
  }

  // (R39, the owner: "it still sticks in the middle of the loading") the margins of these cells, each from a copy of the picture
  // made for all of them. Until now each cell's margin was drawn from the picture onto the picture itself, four times a cell: a
  // browser cannot read a picture it is drawing on, so each of those took a copy of the whole picture first - 25 MB, some 1,800
  // times over, in one go when the city's first shop was built. The page stood still for all of it: 14 s on the test machine,
  // and seconds on any (on a computer whose card keeps the picture, the card - and with it the whole window). The cells' own
  // places do not touch, so a copy has every cell of the group as it was drawn. Two copies, in the order the margins were always
  // drawn - above and below first, then left and right from the picture with those on it (the corners come from them) - so the
  // picture comes out the same, pixel for pixel
  bleedAll(cells) {
    if (!cells.length) return;
    let y0 = H;
    let y1 = 0;
    for (const c of cells) {
      y0 = Math.min(y0, c.y - PAD);
      y1 = Math.max(y1, c.y + c.h + PAD);
    }
    y0 = Math.max(0, y0);
    y1 = Math.min(H, y1);
    if (!this.copy) {
      this.copy = document.createElement('canvas');
      this.copy.width = W;
      this.copy.height = H;
    }
    const from = this.copy;
    const cg = from.getContext('2d');
    // the rows these cells are in, as they are now - in place of whatever the copy had there
    const take = () => {
      cg.save();
      cg.beginPath();
      cg.rect(0, y0, W, y1 - y0);
      cg.clip();
      cg.globalCompositeOperation = 'copy';
      cg.drawImage(this.c, 0, y0, W, y1 - y0, 0, y0, W, y1 - y0);
      cg.restore();
    };
    const g = this.g;
    const p = PAD - 1;
    take();
    for (const c of cells) {
      g.drawImage(from, c.x, c.y, c.w, 1, c.x, c.y - p, c.w, p);
      g.drawImage(from, c.x, c.y + c.h - 1, c.w, 1, c.x, c.y + c.h, c.w, p);
    }
    take();
    for (const c of cells) {
      g.drawImage(from, c.x, c.y - p, 1, c.h + p * 2, c.x - p, c.y - p, p, c.h + p * 2);
      g.drawImage(from, c.x + c.w - 1, c.y - p, 1, c.h + p * 2, c.x + c.w, c.y - p, p, c.h + p * 2);
    }
  }

  // every cell asked for so far, drawn now (the first shop of the new kind built with its block)
  drawNow() {
    if (!this.todo.length) return;
    const it = this.drawSteps(1e9);
    while (!it.next().done);
  }
}

let ATLAS = null;
export function labels() {
  if (!ATLAS) {
    ATLAS = new Atlas();
    defineAll(ATLAS);
    ATLAS.pack();
  }
  return ATLAS;
}

// the uv box of a cell by its name (null: none such)
export function cellUV(name) {
  const c = labels().cells.get(name);
  return c ? c.uv : null;
}

// ------------------------------------------------------------------ the hand that letters them
function font(px, fam = 'Rubik', wt = 800) {
  return `${wt} ${px}px "${fam}", "Arial Black", sans-serif`;
}

// the name in a fat hand: its letters filled, an inked edge round them, fitted into w
function title(g, text, x, y, w, px, fill, o = {}) {
  g.save();
  g.font = font(px, o.fam, o.wt);
  const m = g.measureText(text).width;
  const s = Math.min(1, w / Math.max(1, m));
  g.translate(x, y);
  if (o.rot) g.rotate(o.rot);
  g.scale(s * (o.sx || 1), 1);
  g.textAlign = o.align || 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  if (o.edge !== false) {
    g.strokeStyle = o.edge || INK;
    g.lineWidth = Math.max(2, px * 0.16) / s;
    g.strokeText(text, 0, 0);
  }
  g.fillStyle = fill;
  g.fillText(text, 0, 0);
  g.restore();
}

// small print: grey lines standing in for the words nobody reads
function print(g, x, y, w, n, col = 'rgba(30,25,35,0.55)', gap = 5, rng = Math.random) {
  g.strokeStyle = col;
  g.lineWidth = 1.4;
  for (let i = 0; i < n; i++) {
    const l = w * (0.55 + rng() * 0.45);
    g.beginPath();
    g.moveTo(x, y + i * gap);
    g.lineTo(x + l, y + i * gap);
    g.stroke();
  }
}

// a line drawn by hand: twice, a little apart
function hand(g, pts, col = INK, w = 2.2, rng = Math.random) {
  g.strokeStyle = col;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (let p = 0; p < 2; p++) {
    g.lineWidth = p ? w * 0.55 : w;
    g.beginPath();
    pts.forEach(([px, py], i) => {
      const jx = (rng() - 0.5) * (p ? 1.6 : 0.8);
      const jy = (rng() - 0.5) * (p ? 1.6 : 0.8);
      if (i) g.lineTo(px + jx, py + jy);
      else g.moveTo(px + jx, py + jy);
    });
    g.stroke();
  }
}

// a ring drawn by hand
function ring(g, x, y, r, col = INK, w = 2, rng = Math.random, ry = r) {
  const pts = [];
  for (let i = 0; i <= 24; i++) {
    const a = (i / 24) * Math.PI * 2 + 0.2;
    pts.push([x + Math.cos(a) * r, y + Math.sin(a) * ry]);
  }
  hand(g, pts, col, w, rng);
}

// shading put in with the pen inside a shape (the path given): diagonal strokes
function hatch(g, path, col, gap = 4, ang = 0.8, w = 1.2) {
  g.save();
  path();
  g.clip();
  g.strokeStyle = col;
  g.lineWidth = w;
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  for (let k = -400; k < 400; k += gap) {
    g.beginPath();
    g.moveTo(k * c - 400 * s, k * s + 400 * c);
    g.lineTo(k * c + 400 * s, k * s - 400 * c);
    g.stroke();
  }
  g.restore();
}

function blob(g, x, y, r, fill, rng, ry = r) {
  g.fillStyle = fill;
  g.beginPath();
  g.ellipse(x, y, r, ry, 0, 0, Math.PI * 2);
  g.fill();
  hatch(g, () => {
    g.beginPath();
    g.ellipse(x + r * 0.25, y + ry * 0.25, r * 0.85, ry * 0.85, 0, 0, Math.PI * 2);
  }, 'rgba(20,10,25,0.28)', 3.5, 0.9, 1.1);
  g.fillStyle = 'rgba(255,255,255,0.55)';
  g.beginPath();
  g.ellipse(x - r * 0.35, y - ry * 0.4, r * 0.22, ry * 0.14, -0.6, 0, Math.PI * 2);
  g.fill();
  ring(g, x, y, r, INK, 2, rng, ry);
}

function leafAt(g, x, y, s, rot, col, rng) {
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  g.fillStyle = col;
  g.beginPath();
  g.moveTo(0, 0);
  g.quadraticCurveTo(s * 0.6, -s * 0.45, s * 1.2, 0);
  g.quadraticCurveTo(s * 0.6, s * 0.45, 0, 0);
  g.fill();
  hand(g, [[0, 0], [s * 0.6, -s * 0.36], [s * 1.2, 0], [s * 0.6, s * 0.36], [0, 0]], INK, 1.6, rng);
  hand(g, [[s * 0.1, 0], [s * 1.0, 0]], INK, 1, rng);
  g.restore();
}

// the little drawings on the labels
function drawing(g, kind, x, y, r, rng, accent = '#f2c22b') {
  switch (kind) {
    case 'lemon':
      blob(g, x, y, r, '#f3dc3a', rng, r * 0.78);
      leafAt(g, x + r * 0.5, y - r * 0.7, r * 0.6, -0.6, '#3f9a3a', rng);
      break;
    case 'orange':
      blob(g, x, y, r, '#f39a1d', rng);
      leafAt(g, x + r * 0.2, y - r * 0.95, r * 0.6, -0.9, '#3f9a3a', rng);
      break;
    case 'apple':
      blob(g, x, y, r, '#d52e2a', rng);
      hand(g, [[x, y - r * 0.8], [x + r * 0.15, y - r * 1.25]], '#5a3216', 2.4, rng);
      leafAt(g, x + r * 0.15, y - r * 1.1, r * 0.55, -0.4, '#3f9a3a', rng);
      break;
    case 'peach':
      blob(g, x, y, r, '#f6a77a', rng);
      leafAt(g, x, y - r * 0.9, r * 0.55, -1.1, '#4f8a3a', rng);
      break;
    case 'tomato':
      blob(g, x, y, r, '#d8312a', rng, r * 0.86);
      for (let i = 0; i < 5; i++) leafAt(g, x, y - r * 0.78, r * 0.38, -Math.PI / 2 + (i - 2) * 0.7, '#3f8a2f', rng);
      break;
    case 'berry':
      for (let i = 0; i < 3; i++) blob(g, x + (i - 1) * r * 0.7, y + (i % 2) * r * 0.4, r * 0.55, '#7a2a7a', rng);
      leafAt(g, x, y - r * 0.6, r * 0.5, -1.4, '#3f8a2f', rng);
      break;
    case 'sun': {
      g.fillStyle = '#ffd23a';
      g.beginPath();
      g.arc(x, y, r * 0.55, 0, Math.PI * 2);
      g.fill();
      ring(g, x, y, r * 0.55, INK, 2, rng);
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        hand(g, [[x + Math.cos(a) * r * 0.72, y + Math.sin(a) * r * 0.72], [x + Math.cos(a) * r, y + Math.sin(a) * r]], INK, 2, rng);
      }
      break;
    }
    case 'swirl': {
      g.strokeStyle = 'rgba(255,255,255,0.9)';
      g.lineWidth = r * 0.18;
      g.beginPath();
      g.moveTo(x - r * 1.6, y + r * 0.4);
      g.bezierCurveTo(x - r * 0.5, y - r * 0.9, x + r * 0.5, y + r * 0.9, x + r * 1.6, y - r * 0.4);
      g.stroke();
      hand(g, [[x - r * 1.6, y + r * 0.62], [x - r * 0.6, y - r * 0.2], [x + r * 0.6, y + r * 0.5], [x + r * 1.6, y - r * 0.18]], INK, 1.2, rng);
      break;
    }
    case 'mountain':
      g.fillStyle = '#e9f4fb';
      g.beginPath();
      g.moveTo(x - r * 1.4, y + r * 0.6);
      g.lineTo(x - r * 0.3, y - r * 0.7);
      g.lineTo(x + r * 0.2, y - r * 0.1);
      g.lineTo(x + r * 0.6, y - r * 0.5);
      g.lineTo(x + r * 1.4, y + r * 0.6);
      g.closePath();
      g.fill();
      hand(g, [[x - r * 1.4, y + r * 0.6], [x - r * 0.3, y - r * 0.7], [x + r * 0.2, y - r * 0.1], [x + r * 0.6, y - r * 0.5], [x + r * 1.4, y + r * 0.6]], INK, 2, rng);
      hatch(g, () => {
        g.beginPath();
        g.moveTo(x - r * 0.3, y - r * 0.7);
        g.lineTo(x + r * 0.2, y + r * 0.6);
        g.lineTo(x + r * 1.4, y + r * 0.6);
        g.lineTo(x + r * 0.6, y - r * 0.5);
        g.closePath();
      }, 'rgba(40,90,150,0.6)', 3.2, 0.5);
      break;
    case 'wave':
      for (let k = 0; k < 3; k++) {
        const pts = [];
        for (let i = 0; i <= 16; i++) pts.push([x - r * 1.5 + (i / 16) * r * 3, y + (k - 1) * r * 0.45 + Math.sin(i * 0.9 + k) * r * 0.16]);
        hand(g, pts, k === 1 ? '#ffffff' : '#bfe3f7', 3, rng);
      }
      break;
    case 'bolt':
      g.fillStyle = accent;
      g.beginPath();
      g.moveTo(x + r * 0.2, y - r);
      g.lineTo(x - r * 0.5, y + r * 0.15);
      g.lineTo(x - r * 0.02, y + r * 0.1);
      g.lineTo(x - r * 0.25, y + r);
      g.lineTo(x + r * 0.55, y - r * 0.2);
      g.lineTo(x + r * 0.05, y - r * 0.15);
      g.closePath();
      g.fill();
      hand(g, [[x + r * 0.2, y - r], [x - r * 0.5, y + r * 0.15], [x - r * 0.02, y + r * 0.1], [x - r * 0.25, y + r], [x + r * 0.55, y - r * 0.2], [x + r * 0.05, y - r * 0.15], [x + r * 0.2, y - r]], '#0a0a0a', 2, rng);
      break;
    case 'cow': {
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.ellipse(x, y, r * 1.1, r * 0.8, 0, 0, Math.PI * 2);
      g.fill();
      for (let i = 0; i < 4; i++) blobFlat(g, x + (rng() - 0.5) * r * 1.2, y + (rng() - 0.5) * r * 0.8, r * (0.18 + rng() * 0.12), '#1c1c22');
      ring(g, x, y, r * 1.1, INK, 2, rng, r * 0.8);
      g.fillStyle = '#f2a7b8';
      g.beginPath();
      g.ellipse(x, y + r * 0.45, r * 0.45, r * 0.24, 0, 0, Math.PI * 2);
      g.fill();
      ring(g, x, y + r * 0.45, r * 0.45, INK, 1.5, rng, r * 0.24);
      break;
    }
    case 'beans':
      for (let i = 0; i < 6; i++) blob(g, x + ((i % 3) - 1) * r * 0.62, y + (Math.floor(i / 3) - 0.5) * r * 0.6, r * 0.32, '#9a5a2a', rng, r * 0.22);
      break;
    case 'corn': {
      g.fillStyle = '#f6d43a';
      g.beginPath();
      g.ellipse(x, y, r * 0.42, r * 1.05, 0.3, 0, Math.PI * 2);
      g.fill();
      hatch(g, () => {
        g.beginPath();
        g.ellipse(x, y, r * 0.42, r * 1.05, 0.3, 0, Math.PI * 2);
      }, 'rgba(160,110,10,0.65)', 5, 0.3);
      ring(g, x, y, r * 0.42, INK, 2, rng, r * 1.05);
      leafAt(g, x - r * 0.2, y + r * 0.7, r * 0.9, -2.2, '#3f8a2f', rng);
      break;
    }
    case 'fish': {
      g.fillStyle = '#9fc9e8';
      g.beginPath();
      g.ellipse(x, y, r * 1.1, r * 0.5, 0, 0, Math.PI * 2);
      g.fill();
      g.beginPath();
      g.moveTo(x + r * 0.95, y);
      g.lineTo(x + r * 1.55, y - r * 0.45);
      g.lineTo(x + r * 1.55, y + r * 0.45);
      g.closePath();
      g.fill();
      ring(g, x, y, r * 1.1, INK, 2, rng, r * 0.5);
      hand(g, [[x + r * 0.95, y], [x + r * 1.55, y - r * 0.45], [x + r * 1.55, y + r * 0.45], [x + r * 0.95, y]], INK, 2, rng);
      g.fillStyle = INK;
      g.beginPath();
      g.arc(x - r * 0.65, y - r * 0.1, r * 0.08, 0, Math.PI * 2);
      g.fill();
      break;
    }
    case 'bowl': {
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.moveTo(x - r * 1.2, y - r * 0.1);
      g.quadraticCurveTo(x, y + r * 1.3, x + r * 1.2, y - r * 0.1);
      g.closePath();
      g.fill();
      for (let i = 0; i < 7; i++) blob(g, x + (i - 3) * r * 0.32, y - r * 0.18 - (i % 2) * r * 0.16, r * 0.2, accent, rng);
      hand(g, [[x - r * 1.2, y - r * 0.1], [x - r * 0.6, y + r * 0.5], [x, y + r * 0.62], [x + r * 0.6, y + r * 0.5], [x + r * 1.2, y - r * 0.1]], INK, 2.2, rng);
      hand(g, [[x - r * 1.2, y - r * 0.1], [x + r * 1.2, y - r * 0.1]], INK, 2, rng);
      break;
    }
    case 'wheat':
      for (let k = -1; k <= 1; k++) {
        hand(g, [[x + k * r * 0.3, y + r], [x + k * r * 0.55, y - r * 0.6]], '#8a5a20', 2, rng);
        for (let i = 0; i < 4; i++) {
          const yy = y - r * 0.2 - i * r * 0.22;
          blobFlat(g, x + k * r * 0.5 - r * 0.12, yy, r * 0.12, '#d9a64a');
          blobFlat(g, x + k * r * 0.5 + r * 0.12, yy, r * 0.12, '#d9a64a');
        }
      }
      break;
    case 'noodle':
      for (let k = 0; k < 5; k++) {
        const pts = [];
        for (let i = 0; i <= 12; i++) pts.push([x - r * 1.2 + (i / 12) * r * 2.4, y + (k - 2) * r * 0.25 + Math.sin(i * 1.3 + k) * r * 0.12]);
        hand(g, pts, '#f2d27a', 3, rng);
      }
      break;
    case 'cracker':
      for (let i = 0; i < 3; i++) {
        const xx = x + (i - 1) * r * 0.75;
        g.fillStyle = '#e8b25a';
        g.fillRect(xx - r * 0.4, y - r * 0.4 + i * 4, r * 0.8, r * 0.8);
        hand(g, [[xx - r * 0.4, y - r * 0.4 + i * 4], [xx + r * 0.4, y - r * 0.4 + i * 4], [xx + r * 0.4, y + r * 0.4 + i * 4], [xx - r * 0.4, y + r * 0.4 + i * 4], [xx - r * 0.4, y - r * 0.4 + i * 4]], INK, 1.8, rng);
        g.fillStyle = INK;
        for (let d = 0; d < 4; d++) g.fillRect(xx - r * 0.2 + (d % 2) * r * 0.4, y - r * 0.2 + Math.floor(d / 2) * r * 0.4 + i * 4, 2, 2);
      }
      break;
    case 'leaf':
      leafAt(g, x - r * 0.9, y + r * 0.4, r * 1.2, -0.5, '#4f9a4a', rng);
      leafAt(g, x - r * 0.4, y + r * 0.5, r * 1.0, -1.2, '#6fb25a', rng);
      break;
    case 'flower':
      for (let i = 0; i < 6; i++) blob(g, x + Math.cos(i) * r * 0.5, y + Math.sin(i) * r * 0.5, r * 0.36, '#ffffff', rng);
      blob(g, x, y, r * 0.32, '#f2c22b', rng);
      break;
    case 'pretzel': {
      g.strokeStyle = '#9a5320';
      g.lineWidth = r * 0.28;
      g.beginPath();
      g.arc(x - r * 0.35, y, r * 0.45, 0, Math.PI * 2);
      g.arc(x + r * 0.35, y, r * 0.45, Math.PI, Math.PI * 3);
      g.stroke();
      ring(g, x - r * 0.35, y, r * 0.6, INK, 1.4, rng);
      ring(g, x + r * 0.35, y, r * 0.6, INK, 1.4, rng);
      break;
    }
    case 'chip':
      for (let i = 0; i < 4; i++) {
        g.save();
        g.translate(x + (i - 1.5) * r * 0.55, y + (i % 2) * r * 0.25);
        g.rotate(i * 0.7);
        blobFlat(g, 0, 0, r * 0.45, '#f3c64a', r * 0.32);
        hatch(g, () => {
          g.beginPath();
          g.ellipse(r * 0.08, r * 0.08, r * 0.4, r * 0.28, 0, 0, Math.PI * 2);
        }, 'rgba(140,80,10,0.5)', 3, 0.6);
        ring(g, 0, 0, r * 0.45, INK, 1.6, rng, r * 0.32);
        g.restore();
      }
      break;
    case 'bean':
      for (let i = 0; i < 5; i++) {
        const xx = x + Math.cos(i * 1.3) * r * 0.6;
        const yy = y + Math.sin(i * 1.3) * r * 0.5;
        blob(g, xx, yy, r * 0.3, '#6a3a1e', rng, r * 0.22);
        hand(g, [[xx - r * 0.22, yy], [xx + r * 0.22, yy]], '#2a1408', 1.4, rng);
      }
      break;
    case 'cube':
      for (let i = 0; i < 3; i++) {
        const xx = x + (i - 1) * r * 0.65;
        g.fillStyle = '#ffffff';
        g.fillRect(xx - r * 0.28, y - r * 0.28, r * 0.56, r * 0.56);
        hand(g, [[xx - r * 0.28, y - r * 0.28], [xx + r * 0.28, y - r * 0.28], [xx + r * 0.28, y + r * 0.28], [xx - r * 0.28, y + r * 0.28], [xx - r * 0.28, y - r * 0.28]], INK, 1.6, rng);
      }
      break;
    case 'drop':
      g.fillStyle = '#bfe0ff';
      g.beginPath();
      g.moveTo(x, y - r);
      g.quadraticCurveTo(x + r * 0.9, y + r * 0.2, x, y + r * 0.8);
      g.quadraticCurveTo(x - r * 0.9, y + r * 0.2, x, y - r);
      g.fill();
      hand(g, [[x, y - r], [x + r * 0.55, y], [x + r * 0.4, y + r * 0.55], [x, y + r * 0.8], [x - r * 0.4, y + r * 0.55], [x - r * 0.55, y], [x, y - r]], INK, 2, rng);
      break;
    case 'cloud':
      for (let i = 0; i < 4; i++) blob(g, x + (i - 1.5) * r * 0.5, y + (i % 2 ? -r * 0.2 : r * 0.1), r * 0.42, '#ffffff', rng);
      break;
    case 'sparkle':
      for (let i = 0; i < 3; i++) star(g, x + (i - 1) * r * 0.7, y + (i % 2) * r * 0.3, r * (0.35 + (i % 2) * 0.15), '#ffffff', rng);
      break;
    case 'cross':
      g.fillStyle = accent;
      g.fillRect(x - r * 0.25, y - r * 0.75, r * 0.5, r * 1.5);
      g.fillRect(x - r * 0.75, y - r * 0.25, r * 1.5, r * 0.5);
      hand(g, [[x - r * 0.25, y - r * 0.75], [x + r * 0.25, y - r * 0.75], [x + r * 0.25, y - r * 0.25], [x + r * 0.75, y - r * 0.25], [x + r * 0.75, y + r * 0.25], [x + r * 0.25, y + r * 0.25], [x + r * 0.25, y + r * 0.75], [x - r * 0.25, y + r * 0.75], [x - r * 0.25, y + r * 0.25], [x - r * 0.75, y + r * 0.25], [x - r * 0.75, y - r * 0.25], [x - r * 0.25, y - r * 0.25], [x - r * 0.25, y - r * 0.75]], INK, 1.6, rng);
      break;
    case 'nut':
      for (let i = 0; i < 4; i++) blob(g, x + (i - 1.5) * r * 0.5, y + (i % 2) * r * 0.3, r * 0.34, '#d49a52', rng, r * 0.42);
      break;
    case 'pickle':
      blob(g, x, y, r * 1.1, '#5a9a3a', rng, r * 0.45);
      for (let i = 0; i < 6; i++) g.fillRect(x - r * 0.8 + i * r * 0.3, y - 2 + (i % 2) * 6, 3, 3);
      break;
    case 'bee':
      blob(g, x, y, r * 0.75, '#f2c22b', rng, r * 0.55);
      for (let i = 0; i < 3; i++) {
        g.fillStyle = INK;
        g.fillRect(x - r * 0.4 + i * r * 0.32, y - r * 0.5, r * 0.12, r * 1.0);
      }
      blob(g, x - r * 0.2, y - r * 0.75, r * 0.32, 'rgba(255,255,255,0.85)', rng);
      blob(g, x + r * 0.25, y - r * 0.75, r * 0.32, 'rgba(255,255,255,0.85)', rng);
      break;
    case 'pepper':
      blob(g, x, y, r * 0.9, '#d8312a', rng, r * 0.6);
      leafAt(g, x - r * 0.9, y - r * 0.2, r * 0.5, -2.6, '#3f8a2f', rng);
      break;
    case 'olive':
      for (let i = 0; i < 3; i++) blob(g, x + (i - 1) * r * 0.6, y, r * 0.32, '#6a7a2a', rng, r * 0.44);
      leafAt(g, x - r * 1.0, y - r * 0.5, r * 0.9, -0.3, '#5a8a3a', rng);
      break;
    default:
      break;
  }
}

function blobFlat(g, x, y, r, fill, ry = r) {
  g.fillStyle = fill;
  g.beginPath();
  g.ellipse(x, y, r, ry, 0, 0, Math.PI * 2);
  g.fill();
}

function star(g, x, y, r, fill, rng) {
  const pts = [];
  for (let i = 0; i <= 8; i++) {
    const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
    const rr = i % 2 ? r * 0.38 : r;
    pts.push([x + Math.cos(a) * rr, y + Math.sin(a) * rr]);
  }
  g.fillStyle = fill;
  g.beginPath();
  pts.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py)));
  g.fill();
  hand(g, pts, INK, 1.6, rng);
}

// a burst with a word in it: NEW, SALE, 2 FOR 1
function burst(g, x, y, r, fill, text, rng) {
  const pts = [];
  for (let i = 0; i <= 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const rr = i % 2 ? r * 0.8 : r;
    pts.push([x + Math.cos(a) * rr, y + Math.sin(a) * rr]);
  }
  g.fillStyle = fill;
  g.beginPath();
  pts.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py)));
  g.fill();
  hand(g, pts, INK, 1.5, rng);
  title(g, text, x, y, r * 1.5, r * 0.62, '#ffffff', { edge: INK });
}

function barcode(g, x, y, w, h, rng) {
  g.fillStyle = '#ffffff';
  g.fillRect(x - 2, y - 2, w + 4, h + 4);
  g.fillStyle = INK;
  let xx = x;
  while (xx < x + w) {
    const bw = rng() < 0.5 ? 1 : 2;
    if (rng() < 0.62) g.fillRect(xx, y, bw, h);
    xx += bw + 1;
  }
}

// the paper's own grain on a cell: a few strokes of the pencil over all of it
function grain(g, w, h, rng, a = 0.08) {
  g.strokeStyle = `rgba(30,20,40,${a})`;
  g.lineWidth = 1;
  for (let i = 0; i < (w * h) / 900; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const l = 6 + rng() * 14;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + l, y - l * 0.35);
    g.stroke();
  }
}

// ------------------------------------------------------------------ the kinds of label
// a label round a can, a bottle or a jar: [name, field, band, letters, drawing]; the front of it is
// the middle of the cell (the seam at the back)
function wrapLabel(b, o = {}) {
  return (g, w, h, rng) => {
    const [name, field, band, letters, pic] = b;
    g.fillStyle = field;
    g.fillRect(0, 0, w, h);
    // the band across it, a thin rule either side
    const by = h * (o.bandY || 0.68);
    g.fillStyle = band;
    g.fillRect(0, by, w, h * 0.2);
    g.fillStyle = INK;
    g.fillRect(0, by - 2, w, 2);
    g.fillRect(0, by + h * 0.2, w, 2);
    // a darker strip top and bottom (the rims' shadow)
    g.fillStyle = 'rgba(0,0,0,0.18)';
    g.fillRect(0, 0, w, 3);
    g.fillRect(0, h - 3, w, 3);
    // the drawing to the left of the front, the name across the front
    if (pic) drawing(g, pic, w * 0.32, h * 0.42, h * 0.22, rng, band);
    title(g, name, w * 0.56, h * 0.4, w * 0.36, h * 0.26, letters, { edge: o.edge });
    print(g, w * 0.5 - w * 0.12, by + h * 0.07, w * 0.24, 2, 'rgba(30,25,35,0.6)', 5, rng);
    // the back: the small print and the code
    print(g, w * 0.86, h * 0.2, w * 0.1, 6, 'rgba(30,25,35,0.45)', 6, rng);
    print(g, w * 0.03, h * 0.2, w * 0.08, 6, 'rgba(30,25,35,0.45)', 6, rng);
    barcode(g, w * 0.88, h * 0.62, w * 0.09, h * 0.22, rng);
    if (o.burst) burst(g, w * 0.78, h * 0.32, h * 0.18, o.burst[0], o.burst[1], rng);
    grain(g, w, h, rng);
  };
}

// the front of a box: [name, field, band, letters, drawing]
function boxFront(b, o = {}) {
  return (g, w, h, rng) => {
    const [name, field, band, letters, pic] = b;
    g.fillStyle = field;
    g.fillRect(0, 0, w, h);
    // a panel of the band's colour at the top, the name on it
    g.fillStyle = band;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(w, 0);
    g.lineTo(w, h * 0.3);
    g.quadraticCurveTo(w * 0.5, h * 0.4, 0, h * 0.3);
    g.closePath();
    g.fill();
    hand(g, [[0, h * 0.3], [w * 0.25, h * 0.345], [w * 0.5, h * 0.35], [w * 0.75, h * 0.345], [w, h * 0.3]], INK, 2, rng);
    title(g, name, w / 2, h * 0.16, w * 0.88, w * 0.2, letters);
    // the big drawing in the middle, on a lighter round
    g.fillStyle = 'rgba(255,255,255,0.35)';
    g.beginPath();
    g.ellipse(w / 2, h * 0.62, w * 0.36, h * 0.2, 0, 0, Math.PI * 2);
    g.fill();
    if (pic) drawing(g, pic, w / 2, h * 0.62, w * 0.2, rng, band);
    if (o.burst) burst(g, w * 0.78, h * 0.44, w * 0.14, o.burst[0], o.burst[1], rng);
    // the weight, the line along the bottom
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.fillRect(0, h * 0.9, w, h * 0.1);
    print(g, w * 0.08, h * 0.94, w * 0.3, 1, 'rgba(255,255,255,0.8)', 5, rng);
    grain(g, w, h, rng);
  };
}

// the side of a box: what is in it, in a table
function boxSide(field) {
  return (g, w, h, rng) => {
    g.fillStyle = field;
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffffff';
    g.fillRect(w * 0.12, h * 0.12, w * 0.76, h * 0.5);
    g.strokeStyle = INK;
    g.lineWidth = 1.5;
    g.strokeRect(w * 0.12, h * 0.12, w * 0.76, h * 0.5);
    print(g, w * 0.18, h * 0.18, w * 0.62, 18, 'rgba(30,25,35,0.6)', 6.5, rng);
    barcode(g, w * 0.16, h * 0.72, w * 0.68, h * 0.12, rng);
    grain(g, w, h, rng);
  };
}

// a bag (chips, coffee, flour): the crimp across the top and the bottom, the name, the window
function bagFront(b, o = {}) {
  return (g, w, h, rng) => {
    const [name, field, band, letters, pic] = b;
    g.fillStyle = field;
    g.fillRect(0, 0, w, h);
    // the crimped seals
    for (const y0 of [0, h - h * 0.07]) {
      g.fillStyle = 'rgba(0,0,0,0.22)';
      g.fillRect(0, y0, w, h * 0.07);
      g.strokeStyle = 'rgba(255,255,255,0.4)';
      g.lineWidth = 1;
      for (let x = 2; x < w; x += 5) {
        g.beginPath();
        g.moveTo(x, y0 + 1);
        g.lineTo(x, y0 + h * 0.07 - 1);
        g.stroke();
      }
    }
    // a slanting band with the name on it
    g.save();
    g.translate(w / 2, h * 0.3);
    g.rotate(-0.12);
    g.fillStyle = band;
    g.fillRect(-w * 0.7, -h * 0.09, w * 1.4, h * 0.18);
    g.fillStyle = INK;
    g.fillRect(-w * 0.7, -h * 0.09 - 2, w * 1.4, 2);
    g.fillRect(-w * 0.7, h * 0.09, w * 1.4, 2);
    g.restore();
    title(g, name, w / 2, h * 0.3, w * 0.86, w * 0.17, letters, { rot: -0.12 });
    if (pic) drawing(g, pic, w / 2, h * 0.62, w * 0.22, rng, band);
    if (o.burst) burst(g, w * 0.8, h * 0.78, w * 0.12, o.burst[0], o.burst[1], rng);
    // the shine of the foil, two pale strokes
    g.strokeStyle = 'rgba(255,255,255,0.35)';
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(w * 0.12, h * 0.15);
    g.lineTo(w * 0.05, h * 0.85);
    g.stroke();
    grain(g, w, h, rng, 0.06);
  };
}

// a carton (milk, juice): the drawing big, the name down it
function cartonFront(b) {
  return (g, w, h, rng) => {
    const [name, field, band, letters, pic] = b;
    g.fillStyle = field;
    g.fillRect(0, 0, w, h);
    g.fillStyle = band;
    g.fillRect(0, h * 0.05, w, h * 0.16);
    g.fillRect(0, h * 0.86, w, h * 0.06);
    hand(g, [[0, h * 0.21], [w, h * 0.21]], INK, 1.8, rng);
    title(g, name.split(' ')[0], w / 2, h * 0.13, w * 0.9, w * 0.22, field === '#f7f7f3' ? '#ffffff' : letters);
    if (name.split(' ')[1]) title(g, name.split(' ')[1], w / 2, h * 0.3, w * 0.8, w * 0.16, band === '#ffffff' ? INK : band, { edge: false, wt: 700 });
    if (pic) drawing(g, pic, w / 2, h * 0.56, w * 0.3, rng, band);
    print(g, w * 0.15, h * 0.76, w * 0.7, 3, 'rgba(30,25,35,0.55)', 5, rng);
    grain(g, w, h, rng);
  };
}

// a wrapper at the till: the name long across it
function wrapper(b) {
  return (g, w, h, rng) => {
    const [name, field, band, letters] = b;
    g.fillStyle = field;
    g.fillRect(0, 0, w, h);
    g.fillStyle = band;
    g.fillRect(0, 0, w * 0.12, h);
    g.fillRect(w * 0.88, 0, w * 0.12, h);
    for (const x of [w * 0.12, w * 0.88]) hand(g, [[x, 0], [x, h]], INK, 1.4, rng);
    title(g, name, w / 2, h / 2, w * 0.7, h * 0.56, letters);
  };
}

// the strip along a shelf's edge: a ticket for every product, the price big
function priceStrip(col) {
  return (g, w, h, rng) => {
    g.fillStyle = col;
    g.fillRect(0, 0, w, h);
    let x = 4;
    while (x < w - 50) {
      const tw = 46 + Math.floor(rng() * 16);
      g.fillStyle = '#ffffff';
      g.fillRect(x, 3, tw, h - 6);
      g.strokeStyle = 'rgba(30,25,35,0.6)';
      g.lineWidth = 1;
      g.strokeRect(x, 3, tw, h - 6);
      const p = `${Math.floor(1 + rng() * 6)}.${['19', '29', '49', '79', '99', '09'][Math.floor(rng() * 6)]}`;
      g.fillStyle = '#c42a22';
      g.font = font(17, 'Rubik', 800);
      g.textBaseline = 'middle';
      g.fillText(p, x + 4, h / 2 + 1);
      print(g, x + 4, 7, tw * 0.5, 1, 'rgba(30,25,35,0.6)', 4, rng);
      g.fillStyle = INK;
      g.fillRect(x + tw - 10, h - 9, 6, 4);
      x += tw + 6 + Math.floor(rng() * 20);
    }
  };
}

// the sign over an aisle or over the fridges
function header(text, field, letters, o = {}) {
  return (g, w, h, rng) => {
    g.fillStyle = field;
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,0.18)';
    g.fillRect(0, 0, w, h * 0.35);
    hand(g, [[3, 3], [w - 3, 3], [w - 3, h - 3], [3, h - 3], [3, 3]], INK, 2.5, rng);
    title(g, text, w / 2, h * 0.52, w * 0.86, h * 0.56, letters, { fam: o.fam || 'Rubik' });
    if (o.pic) {
      drawing(g, o.pic, h * 0.55, h * 0.5, h * 0.3, rng);
      drawing(g, o.pic, w - h * 0.55, h * 0.5, h * 0.3, rng);
    }
  };
}

// a poster on the wall: the brand's ad
function poster(b, line) {
  return (g, w, h, rng) => {
    const [name, field, band, letters, pic] = b;
    const grd = g.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0, band);
    grd.addColorStop(1, field);
    g.fillStyle = grd;
    g.fillRect(0, 0, w, h);
    // big drawing, a sun of rays behind it
    g.strokeStyle = 'rgba(255,255,255,0.3)';
    g.lineWidth = 8;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      g.beginPath();
      g.moveTo(w / 2, h * 0.42);
      g.lineTo(w / 2 + Math.cos(a) * w, h * 0.42 + Math.sin(a) * w);
      g.stroke();
    }
    if (pic) drawing(g, pic, w / 2, h * 0.42, w * 0.26, rng, band);
    title(g, name, w / 2, h * 0.12, w * 0.86, w * 0.17, letters);
    title(g, line, w / 2, h * 0.78, w * 0.86, w * 0.1, '#ffffff', { fam: 'Caveat', wt: 700 });
    hand(g, [[2, 2], [w - 2, 2], [w - 2, h - 2], [2, h - 2], [2, 2]], INK, 3, rng);
    grain(g, w, h, rng, 0.1);
  };
}

function paper(name, head) {
  return (g, w, h, rng) => {
    g.fillStyle = '#f1ece0';
    g.fillRect(0, 0, w, h);
    g.fillStyle = INK;
    g.font = '700 24px "Cinzel", Georgia, serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const m = g.measureText(name).width;
    g.save();
    g.translate(w / 2, h * 0.13);
    g.scale(Math.min(1, (w * 0.92) / m), 1);
    g.fillText(name, 0, 0);
    g.restore();
    g.fillRect(6, h * 0.24, w - 12, 2);
    g.font = font(15, 'Rubik', 800);
    g.textAlign = 'left';
    g.fillText(head, 8, h * 0.33);
    g.fillStyle = '#9a9a96';
    g.fillRect(8, h * 0.42, w * 0.42, h * 0.4);
    hatch(g, () => {
      g.beginPath();
      g.rect(8, h * 0.42, w * 0.42, h * 0.4);
    }, 'rgba(20,20,20,0.5)', 4, 0.7);
    print(g, w * 0.5, h * 0.44, w * 0.44, 9, 'rgba(30,25,35,0.6)', 6, rng);
    print(g, 8, h * 0.88, w * 0.9, 2, 'rgba(30,25,35,0.6)', 6, rng);
  };
}

function card(text, sub, col = '#ffffff', ink = INK) {
  return (g, w, h, rng) => {
    g.fillStyle = col;
    g.fillRect(0, 0, w, h);
    hand(g, [[3, 3], [w - 3, 3], [w - 3, h - 3], [3, h - 3], [3, 3]], ink, 2, rng);
    title(g, text, w / 2, h * 0.36, w * 0.86, h * 0.34, ink, { edge: false, fam: 'Caveat', wt: 700 });
    if (sub) title(g, sub, w / 2, h * 0.72, w * 0.8, h * 0.32, '#c42a22', { edge: false, fam: 'Rubik', wt: 800 });
  };
}

// ------------------------------------------------------------------ every cell, by name
function defineAll(A) {
  const place = (name, kind, draw) => A.place(name, KIND[kind][0], KIND[kind][1], draw);
  BRANDS.soda.forEach((b, i) => {
    place(`can.soda${i}`, 'can', wrapLabel(b, { bandY: 0.66 }));
    place(`bottle.soda${i}`, 'bottle', wrapLabel(b, { bandY: 0.72 }));
  });
  BRANDS.water.forEach((b, i) => place(`bottle.water${i}`, 'bottle', wrapLabel(b, { bandY: 0.7 })));
  BRANDS.energy.forEach((b, i) => place(`can.energy${i}`, 'can', wrapLabel(b, { edge: '#000000' })));
  BRANDS.juice.forEach((b, i) => {
    place(`bottle.juice${i}`, 'bottle', wrapLabel(b));
    place(`carton.juice${i}`, 'carton', cartonFront(b));
  });
  BRANDS.milk.forEach((b, i) => place(`carton.milk${i}`, 'carton', cartonFront(b)));
  BRANDS.tins.forEach((b, i) => place(`can.tin${i}`, 'can', wrapLabel(b, { burst: i === 2 ? ['#d22e2a', 'NEW'] : null })));
  BRANDS.jars.forEach((b, i) => place(`jar.${i}`, 'jar', wrapLabel(b, { bandY: 0.7 })));
  BRANDS.sauce.forEach((b, i) => place(`bottle.sauce${i}`, 'bottle', wrapLabel(b)));
  BRANDS.cereal.forEach((b, i) => place(`box.cereal${i}`, 'box', boxFront(b, { burst: i === 1 ? ['#d22e2a', 'NEW'] : null })));
  BRANDS.boxes.forEach((b, i) => place(`box.dry${i}`, 'box', boxFront(b)));
  place('side.light', 'side', boxSide('#f2ead8'));
  place('side.dark', 'side', boxSide('#c9b48a'));
  BRANDS.tea.forEach((b, i) => place(`small.${i}`, 'small', boxFront(b)));
  BRANDS.meds.forEach((b, i) => place(`small.med${i}`, 'small', boxFront(b)));
  BRANDS.pain.forEach((b, i) => place(`small.pain${i}`, 'small', boxFront(b)));
  BRANDS.kit.forEach((b, i) => place(`small.kit${i}`, 'small', boxFront(b)));
  BRANDS.care.forEach((b, i) => place(`bottle.care${i}`, 'bottle', wrapLabel(b, { bandY: 0.7 })));
  BRANDS.chips.forEach((b, i) => place(`bag.chips${i}`, 'bag', bagFront(b, { burst: i === 0 ? ['#2f6cc2', '2 FOR 1'] : null })));
  BRANDS.bags.forEach((b, i) => place(`bag.dry${i}`, 'bag', bagFront(b)));
  BRANDS.bread.forEach((b, i) => place(`bag.bread${i}`, 'bag', bagFront(b)));
  BRANDS.clean.forEach((b, i) => place(`jug.${i}`, 'jug', cartonFront(b)));
  BRANDS.candy.forEach((b, i) => place(`candy.${i}`, 'candy', wrapper(b)));
  place('strip.yellow', 'strip', priceStrip('#f4e04a'));
  place('strip.white', 'strip', priceStrip('#f4f2ec'));
  const HEAD = [
    ['head.drinks', 'ICE COLD DRINKS', '#2b6fc4', '#ffffff', 'wave'],
    ['head.dairy', 'MILK  •  DAIRY  •  JUICE', '#f4f2ec', '#2b6fc4', null],
    ['head.snacks', 'SNACKS  •  CHIPS  •  CANDY', '#d93a2b', '#ffffff', null],
    ['head.pantry', 'PANTRY  •  CANS  •  PASTA', '#2f8a4c', '#ffffff', null],
    ['head.breakfast', 'BREAKFAST  •  COFFEE  •  TEA', '#e9a21f', '#ffffff', null],
    ['head.home', 'HOME  •  CLEANING', '#6a4fb0', '#ffffff', null],
    ['head.fresh', 'FRESH  PRODUCE', '#3f8a2f', '#fff3c2', 'apple'],
    ['head.bakery', 'BAKERY', '#b8742e', '#fff3d8', 'wheat'],
    ['head.health', 'HEALTH  •  PHARMACY', '#2f8a6c', '#ffffff', null],
    ['head.care', 'CARE  •  BEAUTY', '#d9578f', '#ffffff', null],
    ['head.deli', 'DELI  •  CHEESE  •  MEATS', '#b23a2b', '#fff3d8', null],
    ['head.hot', 'HOT DOGS  •  SLUSH  •  COFFEE', '#e0452b', '#ffffff', null],
  ];
  for (const [n, t, f, l, p] of HEAD) place(n, 'header', header(t, f, l, { pic: p }));
  place('poster.0', 'poster', poster(BRANDS.soda[0], 'Draw the Fizz!'));
  place('poster.1', 'poster', poster(BRANDS.chips[0], 'Crunch every line'));
  place('poster.2', 'poster', poster(BRANDS.juice[0], 'Fresh every morning'));
  place('poster.3', 'poster', poster(BRANDS.cereal[0], 'A bowl of good mornings'));
  place('paper.0', 'paper', paper('THE DAILY SCRIBBLE', 'CITY DRAWS A CROWD'));
  place('paper.1', 'paper', paper('BAYLINE TIMES', 'SUNSET HITS RECORD'));
  const CARDS = [['Apples', '2 for $1'], ['Oranges', '$0.79 ea'], ['Bananas', '$0.59 lb'], ['Lemons', '3 for $1'], ['Tomatoes', '$1.49 lb'], ['Avocados', '$1.29 ea'], ['Onions', '$0.99 lb'], ['Limes', '4 for $1'], ['Peppers', '$1.19 ea'], ['Pears', '$0.89 ea']];
  CARDS.forEach(([a, b], i) => place(`card.${i}`, 'card', card(a, b)));
  place('card.special', 'card', card('Special!', 'Today only', '#ffe14f'));
  // (the till's screen, the reader's keys and screen, the scanner's glass, the doors' signs)
  // (ROADMAP 16.1: each kind of shop's own - a clothes shop's till had the grocery's bill on it)
  const till = (name, title, items, cols) => A.place(name, 176, 132, (g, w, h) => {
    g.fillStyle = cols[0];
    g.fillRect(0, 0, w, h);
    g.fillStyle = cols[1];
    g.fillRect(0, 0, w, 18);
    g.fillStyle = '#ffffff';
    g.font = font(12, 'Rubik', 700);
    g.textBaseline = 'middle';
    g.fillText(title, 6, 9);
    let sum = 0;
    items.forEach(([t, p], i) => {
      g.fillStyle = i % 2 ? cols[2] : cols[0];
      g.fillRect(0, 22 + i * 16, w, 16);
      g.fillStyle = '#eef4ff';
      g.font = font(11, 'Rubik', 500);
      g.fillText(t, 6, 30 + i * 16);
      const ps = p.toFixed(2);
      g.fillText(ps, w - 8 - g.measureText(ps).width, 30 + i * 16);
      sum += p;
    });
    g.fillStyle = cols[3];
    g.fillRect(0, h - 24, w, 24);
    g.fillStyle = cols[0];
    g.font = font(15, 'Rubik', 800);
    g.fillText(`TOTAL  ${sum.toFixed(2)}`, 8, h - 12);
  });
  till('ui.till', 'BAY GROCERY  #2', [['FIZZLE 0.5L', 1.96], ['CRUNCHLINES', 3.6], ['MARGIN MILK', 2.55], ['DOODLE-OS', 2.85], ['APPLES x2', 3.49]], ['#123f6e', '#1f6fb0', '#174b80', '#f4e04a']);
  till('ui.till.wear', 'CHECKOUT  1', [['LINEN SHIRT', 49], ['SLIM CHINOS', 59], ['TEE x2', 38], ['SOCKS 3-PACK', 12], ['TOTE BAG', 15]], ['#2b2730', '#5a4a5e', '#36303c', '#e8c9a0']);
  till('ui.till.tech', 'CHECKOUT  2', [['USB-C CABLE 2M', 19], ['EARBUDS PRO', 129], ['PHONE CASE', 25], ['SCREEN GUARD', 15], ['POWER BANK', 39]], ['#0f2430', '#1d6f8c', '#163646', '#7fe0ff']);
  // (ROADMAP 16.3) an eatery's till: an order rung up
  till('ui.till.food', 'ORDER  #47', [['CAPPUCCINO x2', 8], ['CROISSANT', 3], ['SLICE', 4], ['SODA', 2], ['TIP', 2]], ['#2a1f1a', '#7a3b26', '#3a2a22', '#f2c35a']);
  // (ROADMAP 16.3) an eatery's menu over its kitchen: a chalkboard - the place's name for what it
  // makes, each thing and its price in chalk, a little drawing in the corner
  const BOARD = { cafe: 'COFFEE & PASTRY', bagel: 'FRESH FROM THE OVEN', pizza: 'PIZZA', burger: 'BURGERS & SHAKES', diner: 'DINER CLASSICS', tacos: 'TACOS', noodles: 'NOODLE BAR', sushi: 'SUSHI', juice: 'FRESH JUICE', icecream: 'GELATO', falafel: 'FALAFEL' };
  for (const [kind, items] of Object.entries(MENUS)) {
    A.place(`menu.${kind}`, 256, 144, (g, w, h) => {
      g.fillStyle = '#1f2a24';
      g.fillRect(0, 0, w, h);
      // (the chalk's haze, rubbed out and written over)
      g.globalAlpha = 0.07;
      g.fillStyle = '#ffffff';
      for (let i = 0; i < 26; i++) g.fillRect((i * 97) % w, (i * 53) % h, 40 + (i % 5) * 18, 3);
      g.globalAlpha = 1;
      g.strokeStyle = '#8a6a44';
      g.lineWidth = 6;
      g.strokeRect(3, 3, w - 6, h - 6);
      g.fillStyle = '#f4e9a8';
      g.font = font(19, 'Permanent Marker', 400);
      g.textBaseline = 'middle';
      const t = BOARD[kind] || kind.toUpperCase();
      g.fillText(t, (w - g.measureText(t).width) / 2, 19);
      const rows = items.slice(0, 5);
      const rh = Math.min(22, (h - 40) / rows.length);
      rows.forEach((it, i) => {
        const y = 40 + i * rh + rh / 2;
        g.fillStyle = i % 2 ? '#e9f3ee' : '#ffffff';
        g.font = font(13, 'Caveat', 700);
        g.fillText(it.name, 16, y);
        const ps = `$${it.price}`;
        g.fillStyle = '#ffd46a';
        g.fillText(ps, w - 16 - g.measureText(ps).width, y);
        // (the dots to the price)
        g.fillStyle = 'rgba(255,255,255,0.35)';
        const x0 = 22 + g.measureText(it.name).width;
        for (let x = x0; x < w - 26 - g.measureText(ps).width; x += 7) g.fillRect(x, y + 4, 2, 2);
      });
    });
  }
  // ---- (ROADMAP 16.4) the corner shop open all night, the deli, the pharmacy
  // the security camera's screen behind the till: four views of the shop, grey, the time running
  A.place('ui.cctv', 128, 96, (g, w, h, rng) => {
    g.fillStyle = '#0d0f12';
    g.fillRect(0, 0, w, h);
    for (let k = 0; k < 4; k++) {
      const x = 4 + (k % 2) * 62;
      const y = 4 + Math.floor(k / 2) * 44;
      g.fillStyle = ['#5d6268', '#4f555c', '#585e64', '#626870'][k];
      g.fillRect(x, y, 58, 40);
      // (shelves in perspective, a figure or two)
      g.strokeStyle = 'rgba(20,22,26,0.7)';
      g.lineWidth = 1.5;
      for (let i = 0; i < 3; i++) {
        g.beginPath();
        g.moveTo(x + 4, y + 10 + i * 10);
        g.lineTo(x + 54, y + 6 + i * 12);
        g.stroke();
      }
      g.fillStyle = 'rgba(25,25,30,0.85)';
      const fx = x + 12 + ((k * 17) % 30);
      g.beginPath();
      g.arc(fx, y + 18, 3, 0, Math.PI * 2);
      g.fill();
      g.fillRect(fx - 3, y + 21, 6, 12);
      g.fillStyle = 'rgba(255,255,255,0.08)';
      for (let i = 0; i < 6; i++) g.fillRect(x, y + rng() * 40, 58, 1);
    }
    g.fillStyle = '#ff3a2a';
    g.beginPath();
    g.arc(9, 9, 3, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#f0f0f0';
    g.font = font(8, 'Rubik', 700);
    g.textBaseline = 'top';
    g.fillText('REC', 15, 5);
    g.textAlign = 'right';
    g.fillText('CAM 1-4   23:41:07', w - 6, h - 12);
  });
  // the scratch cards in their dispenser behind the counter: a row of them, each its game
  A.place('tix.scratch', 256, 96, (g, w, h, rng) => {
    const T = [['LUCKY INK', '#e2263a', '$2'], ['GOLD LINES', '#e3a21a', '$5'], ['SKETCH 7', '#2e7bd6', '$2'], ['CASH DOODLE', '#2fae63', '$1'], ['STAR SCRIBBLE', '#7a3fb8', '$5'], ['BIG BRUSH', '#f06a1d', '$10']];
    g.fillStyle = '#1b1a1f';
    g.fillRect(0, 0, w, h);
    const cw = w / T.length;
    T.forEach(([n, c, p], i) => {
      const x = i * cw + 2;
      g.fillStyle = c;
      g.fillRect(x, 4, cw - 4, h - 8);
      g.fillStyle = 'rgba(255,255,255,0.9)';
      g.font = font(9, 'Rubik', 900);
      g.textAlign = 'center';
      g.textBaseline = 'top';
      g.fillText(n.split(' ')[0], x + cw / 2 - 2, 9);
      g.fillText(n.split(' ')[1] || '', x + cw / 2 - 2, 20);
      // (the silver to scratch)
      g.fillStyle = '#c9ccd2';
      g.fillRect(x + 5, 36, cw - 14, 26);
      g.strokeStyle = 'rgba(80,80,90,0.5)';
      for (let k = 0; k < 4; k++) {
        g.beginPath();
        g.moveTo(x + 7, 40 + k * 6);
        g.lineTo(x + cw - 11, 38 + k * 6 + rng() * 2);
        g.stroke();
      }
      g.fillStyle = '#fff4b0';
      g.font = font(14, 'Rubik', 900);
      g.fillText(p, x + cw / 2 - 2, 68);
    });
    void rng;
  });
  // the slush machine's front: its name, the two flavours under it
  A.place('sign.slush', 192, 72, (g, w, h, rng) => {
    g.fillStyle = '#16233f';
    g.fillRect(0, 0, w, h);
    title(g, 'ICY SKETCH', w / 2, h * 0.36, w * 0.86, h * 0.44, '#9fe3ff', { edge: '#0a1530' });
    g.fillStyle = '#e8303e';
    g.fillRect(w * 0.08, h * 0.68, w * 0.38, h * 0.22);
    g.fillStyle = '#2f6fe0';
    g.fillRect(w * 0.54, h * 0.68, w * 0.38, h * 0.22);
    g.fillStyle = '#ffffff';
    g.font = font(10, 'Rubik', 800);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('CHERRY', w * 0.27, h * 0.79);
    g.fillText('BLUE RASP', w * 0.73, h * 0.79);
    void rng;
  });
  A.place('sign.hotdog', 192, 56, (g, w, h, rng) => {
    g.fillStyle = '#f7d23b';
    g.fillRect(0, 0, w, h);
    title(g, 'HOT DOGS 2 FOR $3', w / 2, h / 2, w * 0.9, h * 0.5, '#c42a22', { edge: '#ffffff' });
    hand(g, [[3, 3], [w - 3, 3], [w - 3, h - 3], [3, h - 3], [3, 3]], INK, 2, rng);
  });
  // the deli's board over its counter
  A.place('menu.deli', 256, 144, (g, w, h, rng) => {
    g.fillStyle = '#1f2a24';
    g.fillRect(0, 0, w, h);
    title(g, 'DELI COUNTER', w / 2, 18, w * 0.8, 20, '#ffe08a', { edge: false });
    const L = [['PASTRAMI ON RYE', '$7'], ['TURKEY CLUB', '$6'], ['SWISS CHEESE 1/2 LB', '$4'], ['SALAMI 1/2 LB', '$5'], ['POTATO SALAD', '$3']];
    g.font = font(12, 'Rubik', 700);
    g.textBaseline = 'middle';
    L.forEach(([n, p], i) => {
      const y = 44 + i * 19;
      g.fillStyle = '#f4f0e6';
      g.textAlign = 'left';
      g.fillText(n, 14, y);
      g.textAlign = 'right';
      g.fillStyle = '#ffd36b';
      g.fillText(p, w - 14, y);
      g.strokeStyle = 'rgba(255,255,255,0.18)';
      g.setLineDash([2, 3]);
      g.beginPath();
      g.moveTo(14 + g.measureText(n).width + 6, y + 2);
      g.lineTo(w - 36, y + 2);
      g.stroke();
      g.setLineDash([]);
    });
    hand(g, [[3, 3], [w - 3, 3], [w - 3, h - 3], [3, h - 3], [3, 3]], '#c9a26a', 3, rng);
  });
  // the pharmacy's sign over its counter, the windows of the counter
  A.place('sign.pharmacy', 384, 72, (g, w, h, rng) => {
    g.fillStyle = '#f7f9f8';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#2f8a6c';
    const cx = 40;
    const cy = h / 2;
    g.fillRect(cx - 9, cy - 24, 18, 48);
    g.fillRect(cx - 24, cy - 9, 48, 18);
    title(g, 'PHARMACY', w / 2 + 26, h / 2, w * 0.72, h * 0.56, '#2f8a6c', { edge: false });
    hand(g, [[3, 3], [w - 3, 3], [w - 3, h - 3], [3, h - 3], [3, 3]], INK, 2, rng);
  });
  for (const [n, t, c] of [['sign.pickup', 'PICK UP', '#2f8a6c'], ['sign.dropoff', 'DROP OFF', '#2a6fd0']]) {
    A.place(n, 192, 56, (g, w, h, rng) => {
      g.fillStyle = c;
      g.fillRect(0, 0, w, h);
      title(g, t, w / 2, h / 2, w * 0.8, h * 0.56, '#ffffff', { edge: false });
      void rng;
    });
  }
  // the blood pressure machine's little screen
  A.place('ui.bp', 96, 64, (g, w, h) => {
    g.fillStyle = '#c8e8d8';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#123a2a';
    g.font = font(18, 'Rubik', 800);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('120/80', w / 2, h * 0.38);
    g.font = font(11, 'Rubik', 700);
    g.fillText('♥ 72', w / 2, h * 0.76);
  });
  // the deli's scale: what is on it, by the pound, and what it comes to
  A.place('ui.scale', 96, 48, (g, w, h) => {
    g.fillStyle = '#d9e6c4';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#18240e';
    g.font = font(15, 'Rubik', 800);
    g.textBaseline = 'middle';
    g.textAlign = 'right';
    g.fillText('0.52 lb', w - 6, h * 0.32);
    g.font = font(12, 'Rubik', 800);
    g.fillText('$2.60', w - 6, h * 0.74);
    g.font = font(8, 'Rubik', 700);
    g.textAlign = 'left';
    g.fillText('NET', 5, h * 0.32);
    g.fillText('TOTAL', 5, h * 0.74);
  });
  // a ticket from the deli's number machine
  A.place('tag.number', 48, 32, (g, w, h) => {
    g.fillStyle = '#ffe7e0';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#c42a22';
    g.font = font(16, 'Rubik', 900);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('42', w / 2, h / 2 + 1);
  });
  A.place('ui.keys', 96, 96, (g, w, h) => {
    g.fillStyle = '#2a2a30';
    g.fillRect(0, 0, w, h);
    const cols = ['#e8e6e0', '#e8e6e0', '#e8e6e0', '#f4c43a', '#e8e6e0', '#e8e6e0', '#e8e6e0', '#d84a3a', '#e8e6e0', '#e8e6e0', '#e8e6e0', '#3aa05a'];
    for (let i = 0; i < 12; i++) {
      const x = 6 + (i % 3) * 30;
      const y = 6 + Math.floor(i / 3) * 22;
      g.fillStyle = cols[i];
      g.fillRect(x, y, 26, 18);
      g.strokeStyle = '#111';
      g.strokeRect(x, y, 26, 18);
      g.fillStyle = '#222';
      g.font = font(11, 'Rubik', 700);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(String((i + 1) % 10), x + 13, y + 9);
    }
  });
  A.place('ui.reader', 64, 96, (g, w, h) => {
    g.fillStyle = '#1e1e22';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#7fe0a4';
    g.fillRect(6, 6, w - 12, 26);
    g.fillStyle = '#123';
    g.font = font(10, 'Rubik', 700);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('TAP CARD', w / 2, 19);
    for (let i = 0; i < 12; i++) {
      g.fillStyle = i === 9 ? '#d84a3a' : i === 11 ? '#3aa05a' : '#cfcfcf';
      g.fillRect(8 + (i % 3) * 17, 38 + Math.floor(i / 3) * 14, 14, 11);
    }
  });
  A.place('ui.scanner', 128, 64, (g, w, h) => {
    g.fillStyle = '#20242a';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#ff3a2a';
    g.lineWidth = 2;
    for (const [a, b] of [[[10, 8], [118, 56]], [[10, 56], [118, 8]], [[64, 4], [64, 60]]]) {
      g.beginPath();
      g.moveTo(a[0], a[1]);
      g.lineTo(b[0], b[1]);
      g.stroke();
    }
    g.strokeStyle = 'rgba(200,220,255,0.35)';
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(20, 60);
    g.lineTo(50, 4);
    g.stroke();
  });
  A.place('sign.staff', 192, 56, (g, w, h, rng) => {
    g.fillStyle = '#f4f2ec';
    g.fillRect(0, 0, w, h);
    hand(g, [[3, 3], [w - 3, 3], [w - 3, h - 3], [3, h - 3], [3, 3]], INK, 2, rng);
    title(g, 'STAFF ONLY', w / 2, h / 2, w * 0.86, h * 0.5, '#c42a22', { edge: false });
  });
  A.place('sign.open', 192, 72, (g, w, h, rng) => {
    g.fillStyle = '#16141c';
    g.fillRect(0, 0, w, h);
    title(g, 'OPEN', w / 2, h * 0.5, w * 0.8, h * 0.66, '#ff4fa0', { edge: '#ffd0e8', fam: 'Permanent Marker', wt: 400 });
    void rng;
  });
  A.place('sign.hours', 128, 160, (g, w, h, rng) => {
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, w, h);
    title(g, 'HOURS', w / 2, 18, w * 0.8, 20, INK, { edge: false });
    print(g, 12, 42, w - 24, 7, 'rgba(30,25,35,0.7)', 14, rng);
    hand(g, [[3, 3], [w - 3, 3], [w - 3, h - 3], [3, h - 3], [3, 3]], INK, 2, rng);
  });
  A.place('mat.welcome', 256, 112, (g, w, h, rng) => {
    g.fillStyle = '#2c2a30';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(255,255,255,0.08)';
    for (let y = 4; y < h; y += 4) {
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(w, y);
      g.stroke();
    }
    title(g, 'WELCOME', w / 2, h / 2, w * 0.8, h * 0.4, '#d9d2c2', { edge: false });
    void rng;
  });
  A.place('clock', 128, 128, (g, w, h, rng) => {
    g.fillStyle = '#f7f4ec';
    g.fillRect(0, 0, w, h);
    ring(g, w / 2, h / 2, w * 0.46, INK, 4, rng);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      hand(g, [[w / 2 + Math.cos(a) * w * 0.36, h / 2 + Math.sin(a) * w * 0.36], [w / 2 + Math.cos(a) * w * 0.42, h / 2 + Math.sin(a) * w * 0.42]], INK, 3, rng);
    }
    hand(g, [[w / 2, h / 2], [w / 2 + w * 0.2, h / 2 - w * 0.12]], INK, 4, rng);
    hand(g, [[w / 2, h / 2], [w / 2 - w * 0.05, h / 2 - w * 0.34]], INK, 3, rng);
  });
  // (v5, 14.4: a clothes shop's - the signs over its bays, its bag, the tags, the patterns of cloth)
  for (const [n, t, f, l] of [['head.new', 'NEW SEASON', '#1e1e22', '#f4efe6'], ['head.denim', 'DENIM', '#2a4a78', '#f4efe6'], ['head.knit', 'KNITWEAR', '#6a3a2a', '#f4e7d2'], ['head.shoes', 'SHOES', '#1e1e22', '#e9c46a'], ['head.sale', 'SALE  30% OFF', '#c42a22', '#ffffff'], ['head.fit', 'FITTING ROOMS', '#2a2a30', '#f4efe6']]) {
    place(n, 'header', header(t, f, l, { fam: 'Cinzel' }));
  }
  // (ROADMAP 16.5: the shoe shop's, the sports shop's - over their walls, the treadmill's screen)
  for (const [n, t, f, l] of [['head.run', 'RUNNING', '#16314f', '#ffd23f'], ['head.team', 'TEAM SPORTS', '#b8231f', '#ffffff'], ['head.bikes', 'BIKES', '#1f3a2a', '#f4efe6']]) {
    place(n, 'header', header(t, f, l, { fam: 'Rubik' }));
  }
  A.place('ui.tread', 96, 40, (g, w, h) => {
    g.fillStyle = '#0d1a14';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#5dff9a';
    g.font = font(13, 'Rubik', 800);
    g.textBaseline = 'middle';
    g.textAlign = 'left';
    g.fillText('3.4 MPH', 6, h * 0.32);
    g.textAlign = 'right';
    g.fillText('12:40', w - 6, h * 0.32);
    g.font = font(9, 'Rubik', 700);
    g.fillStyle = '#9fe8bf';
    g.textAlign = 'left';
    g.fillText('INCLINE 2', 6, h * 0.74);
    g.textAlign = 'right';
    g.fillText('♥ 118', w - 6, h * 0.74);
  });
  A.place('bag.chic', 160, 184, (g, w, h, rng) => {
    g.fillStyle = '#f2ece2';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#1e1e22';
    g.lineWidth = 3;
    g.strokeRect(10, 10, w - 20, h - 20);
    title(g, 'Linen & Ink', w / 2, h * 0.45, w * 0.8, 26, '#1e1e22', { edge: false, fam: 'Cinzel', wt: 600 });
    title(g, 'thank you', w / 2, h * 0.66, w * 0.7, 20, '#8a6a3a', { edge: false, fam: 'Caveat', wt: 700 });
    void rng;
  });
  A.place('tag.price', 48, 72, (g, w, h, rng) => {
    g.fillStyle = '#f7f2e6';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#1e1e22';
    g.beginPath();
    g.arc(w / 2, 8, 3, 0, Math.PI * 2);
    g.fill();
    title(g, '$49', w / 2, h * 0.5, w * 0.8, 16, '#1e1e22', { edge: false });
    print(g, 8, h * 0.72, w - 16, 2, 'rgba(30,25,35,0.6)', 5, rng);
  });
  A.place('cloth.stripe', 96, 128, (g, w, h) => {
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(20,24,40,0.85)';
    for (let x = 0; x < w; x += 12) g.fillRect(x, 0, 4, h);
  });
  A.place('cloth.check', 96, 128, (g, w, h) => {
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(30,20,20,0.35)';
    for (let x = 0; x < w; x += 16) g.fillRect(x, 0, 7, h);
    for (let y = 0; y < h; y += 16) g.fillRect(0, y, w, 7);
    g.fillStyle = 'rgba(30,20,20,0.25)';
    for (let x = 0; x < w; x += 16) for (let y = 0; y < h; y += 16) g.fillRect(x, y, 7, 7);
  });
  // (v5, 14.4: an electronics shop's - what is on its screens, the cards by its phones, its signs)
  const pic = (g, w, h, k, rng) => {
    // a picture on a screen: a sunset over the sea, mountains under stars, the city's towers, a
    // phone's grid of apps
    if (k === 3) {
      const grd = g.createLinearGradient(0, 0, 0, h);
      grd.addColorStop(0, '#2a3a8a');
      grd.addColorStop(1, '#a03a8a');
      g.fillStyle = grd;
      g.fillRect(0, 0, w, h);
      const cs = ['#f4c43a', '#3aa05a', '#e05a4a', '#4a9ae0', '#ffffff', '#f07a2a'];
      const n = 4;
      const cw = w / (n + 1);
      for (let i = 0; i < n * 5; i++) {
        const x = cw * (0.6 + (i % n));
        const y = h * 0.12 + Math.floor(i / n) * cw * 1.15;
        if (y > h - cw) break;
        g.fillStyle = cs[i % cs.length];
        g.fillRect(x, y, cw * 0.7, cw * 0.7);
      }
      return;
    }
    const sky = [['#f6c06a', '#e0567a', '#5a3a8a'], ['#0e1a3a', '#2a3a6a', '#4a5a9a'], ['#9ad0f0', '#d8eef8', '#ffffff']][k % 3];
    const grd = g.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0, sky[2]);
    grd.addColorStop(0.6, sky[1]);
    grd.addColorStop(1, sky[0]);
    g.fillStyle = grd;
    g.fillRect(0, 0, w, h);
    if (k % 3 === 0) {
      g.fillStyle = '#ffd25a';
      g.beginPath();
      g.arc(w * 0.62, h * 0.55, h * 0.14, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#2a4a8a';
      g.fillRect(0, h * 0.62, w, h * 0.38);
      g.strokeStyle = 'rgba(255,220,140,0.7)';
      for (let i = 0; i < 6; i++) {
        g.beginPath();
        g.moveTo(w * 0.5, h * (0.66 + i * 0.05));
        g.lineTo(w * 0.74, h * (0.66 + i * 0.05));
        g.stroke();
      }
    } else if (k % 3 === 1) {
      g.fillStyle = '#ffffff';
      for (let i = 0; i < 30; i++) g.fillRect(rng() * w, rng() * h * 0.5, 1.5, 1.5);
      g.fillStyle = '#1a2440';
      g.beginPath();
      g.moveTo(0, h);
      g.lineTo(w * 0.3, h * 0.45);
      g.lineTo(w * 0.5, h * 0.7);
      g.lineTo(w * 0.72, h * 0.38);
      g.lineTo(w, h);
      g.fill();
    } else {
      g.fillStyle = '#5a6a8a';
      for (let i = 0; i < 9; i++) {
        const bw = w * (0.06 + rng() * 0.06);
        const bh = h * (0.25 + rng() * 0.5);
        g.fillRect((i / 9) * w, h - bh, bw, bh);
      }
    }
  };
  for (let k = 0; k < 4; k++) A.place(`ui.phone${k}`, 64, 128, (g, w, h, rng) => pic(g, w, h, k, rng));
  for (let k = 0; k < 3; k++) A.place(`ui.tv${k}`, 224, 128, (g, w, h, rng) => pic(g, w, h, k, rng));
  for (let k = 0; k < 3; k++) A.place(`ui.laptop${k}`, 160, 104, (g, w, h, rng) => pic(g, w, h, (k + 1) % 4, rng));
  A.place('card.spec', 96, 72, (g, w, h, rng) => {
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, w, h);
    title(g, 'NIB 12', w / 2, 14, w * 0.8, 14, INK, { edge: false });
    print(g, 8, 30, w - 16, 4, 'rgba(30,25,35,0.6)', 7, rng);
    title(g, '$599', w / 2, h - 12, w * 0.6, 14, '#c42a22', { edge: false });
  });
  // (ROADMAP 16.6) the cards on the scanners' case by the till: the police scanner, the map of the
  // blueprints' pages
  A.place('card.scan', 96, 72, (g, w, h) => {
    g.fillStyle = '#16233a';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#e2335f';
    g.fillRect(0, 0, w / 2, 6);
    g.fillStyle = '#3a6ad6';
    g.fillRect(w / 2, 0, w / 2, 6);
    title(g, 'POLICE', w / 2, 22, w * 0.86, 15, '#ffffff', { edge: false });
    title(g, 'SCANNER', w / 2, 38, w * 0.86, 13, '#9fd0ff', { edge: false });
    title(g, '$150', w / 2, h - 13, w * 0.6, 15, '#ffd23f', { edge: false });
  });
  A.place('card.mappro', 96, 72, (g, w, h) => {
    g.fillStyle = '#f4efe2';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(47,98,208,0.35)';
    g.lineWidth = 1;
    for (let x = 8; x < w; x += 12) {
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x, h);
      g.stroke();
    }
    g.fillStyle = '#2f62d0';
    g.fillRect(w * 0.7, 8, 12, 15);
    title(g, 'MAP PRO', w * 0.4, 20, w * 0.66, 14, INK, { edge: false });
    title(g, 'every page', w / 2, 40, w * 0.86, 11, '#2f62d0', { edge: false, fam: 'Caveat', wt: 700 });
    title(g, '$60', w / 2, h - 13, w * 0.6, 15, '#c42a22', { edge: false });
  });
  A.place('box.laptop', 128, 96, (g, w, h, rng) => {
    g.fillStyle = '#f4f4f2';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#c8ccd4';
    g.fillRect(w * 0.18, h * 0.22, w * 0.64, h * 0.42);
    pic(g, w * 0.6, h * 0.36, 0, rng);
    title(g, 'FOLIO AIR', w / 2, h * 0.82, w * 0.8, 14, INK, { edge: false });
  });
  // (ROADMAP 16.8) the bookshop's, the record shop's, the toy shop's, the florist's, the hardware
  // store's bands; the bookshop's little boards over its bays; the record sleeves; the toys' boxes
  for (const [n, t, f, l] of [['head.gym', 'TRAIN  HARD', '#141416', '#ffd23f'], ['head.records', 'RECORDS', '#141416', '#ff6fb1'], ['head.toys', 'TOYS  &  GAMES', '#2f62d0', '#ffd23f'], ['head.flowers', 'FRESH  FLOWERS', '#2e5a34', '#fbf6ea'], ['head.paint', 'PAINT', '#c8501c', '#ffffff'], ['head.tools', 'TOOLS  &  FIXINGS', '#202024', '#ffb03a']]) place(n, 'header', header(t, f, l));
  for (const [n, t] of [['head.fiction', 'FICTION'], ['head.mystery', 'MYSTERY'], ['head.art', 'ART'], ['head.travel', 'TRAVEL'], ['head.kids', 'KIDS'], ['head.history', 'HISTORY']]) {
    A.place(n, 160, 34, (g, w, h) => {
      g.fillStyle = '#2a1c14';
      g.fillRect(0, 0, w, h);
      title(g, t, w / 2, h * 0.55, w * 0.84, h * 0.62, '#e8cf8a', { edge: false, fam: 'Rubik', wt: 700 });
    });
  }
  for (let k = 0; k < 6; k++) {
    A.place(`sleeve.${k}`, 96, 96, (g, w, h, rng) => {
      const pal = [['#e2335f', '#ffd23f'], ['#141418', '#e8cf8a'], ['#3a6ad6', '#ffffff'], ['#3fbf7f', '#141418'], ['#ff9a3c', '#2a1c14'], ['#9a6fe0', '#fbf6ea']][k];
      g.fillStyle = pal[0];
      g.fillRect(0, 0, w, h);
      g.fillStyle = pal[1];
      if (k % 3 === 0) {
        g.beginPath();
        g.arc(w / 2, h / 2, w * 0.3, 0, Math.PI * 2);
        g.fill();
      } else if (k % 3 === 1) for (let i = 0; i < 5; i++) g.fillRect(0, (h * i) / 5 + 4, w, h / 12);
      else for (let i = 0; i < 6; i++) g.fillRect(rng() * w, rng() * h, w / 5, w / 5);
      title(g, ['INKWAVE', 'THE SCRIBBLES', 'BAY BEAT', 'PENCIL PUSH', 'GRAPHITE', 'NIGHT SKETCH'][k], w / 2, h * 0.86, w * 0.9, 13, k % 3 === 0 ? '#141418' : '#ffffff', { edge: false, wt: 800 });
    });
  }
  for (let k = 0; k < 4; k++) {
    A.place(`box.toy${k}`, 80, 80, (g, w, h, rng) => {
      g.fillStyle = ['#ffd23f', '#e2335f', '#3a6ad6', '#3fbf7f'][k];
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#ffffff';
      g.fillRect(w * 0.12, h * 0.14, w * 0.76, h * 0.56);
      drawing(g, ['sun', 'bolt', 'cow', 'fish'][k], w / 2, h * 0.42, w * 0.22, rng);
      title(g, ['SUNNY DAYS', 'ROBO BOLT', 'MOO FARM', 'GO FISH'][k], w / 2, h * 0.84, w * 0.86, 11, '#141418', { edge: false });
    });
  }
  // (ROADMAP 26) the arcade of the new kind (world/arcaderoom.js): its band, the prize wall's, the token machine's face; over
  // each cabinet its game's name lit; on each screen its game waiting for a coin
  place('head.arcade', 'header', header('GAME  ZONE', '#1a0f33', '#ffd23f'));
  place('head.prizes', 'header', header('PRIZES', '#e2335f', '#ffffff'));
  A.place('arc.tokens', 96, 64, (g, w, h) => {
    g.fillStyle = '#10223a';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffd23f';
    g.beginPath();
    g.arc(w * 0.22, h * 0.5, h * 0.24, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#10223a';
    g.font = `800 ${Math.round(h * 0.26)}px Rubik, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('$', w * 0.22, h * 0.52);
    title(g, 'TOKENS', w * 0.64, h * 0.36, w * 0.6, 15, '#3fe0ff', { edge: false, wt: 800 });
    title(g, '6 FOR $5', w * 0.64, h * 0.7, w * 0.6, 12, '#ffffff', { edge: false });
  });
  const ARC = [['invaders', 'INK INVADERS', '#3fa9ff'], ['penman', 'PEN-MAN', '#ffd23f'], ['inktris', 'INKTRIS', '#b06cff'], ['snake', 'DOODLE SNAKE', '#4fe08a'], ['pong', 'PAPER PONG', '#f4f4f2'], ['bricks', 'BRICK SKETCH', '#ff8a2a']];
  for (const [k, name, col] of ARC) {
    A.place(`arc.mq.${k}`, 160, 40, (g, w, h) => {
      g.fillStyle = '#0b0714';
      g.fillRect(0, 0, w, h);
      g.fillStyle = col;
      g.fillRect(0, h - 4, w, 4);
      g.fillRect(0, 0, w, 3);
      title(g, name, w / 2, h * 0.54, w * 0.9, h * 0.56, col, { edge: false, wt: 800 });
    });
    A.place(`arc.scr.${k}`, 128, 96, (g, w, h, rng) => {
      g.fillStyle = '#060b1c';
      g.fillRect(0, 0, w, h);
      g.fillStyle = col;
      const px = (x, y, a = 4, b = 4) => g.fillRect(Math.round(x), Math.round(y), a, b);
      if (k === 'invaders') {
        for (let r = 0; r < 3; r++) for (let i = 0; i < 7; i++) { const x = 14 + i * 15; const y = 12 + r * 11; px(x, y, 8, 5); px(x - 2, y + 4, 3, 3); px(x + 7, y + 4, 3, 3); }
        g.fillStyle = '#ffffff';
        px(w / 2 - 6, h - 26, 12, 4);
        px(w / 2 - 1, h - 31, 2, 5);
        px(w / 2 - 1, h - 46, 2, 6);
      } else if (k === 'penman') {
        g.fillStyle = '#2f62d0';
        for (const [x, y, a, b] of [[8, 8, w - 16, 3], [8, h - 30, w - 16, 3], [8, 8, 3, h - 38], [w - 11, 8, 3, h - 38], [34, 28, 24, 3], [70, 28, 24, 3], [50, 42, 28, 3]]) px(x, y, a, b);
        g.fillStyle = '#ffe9a8';
        for (let i = 0; i < 9; i++) px(18 + i * 11, 18, 2, 2);
        g.fillStyle = col;
        g.beginPath();
        g.moveTo(40, 54);
        g.arc(40, 54, 7, 0.6, Math.PI * 2 - 0.6);
        g.fill();
        g.fillStyle = '#ff6fb1';
        px(78, 48, 9, 10);
      } else if (k === 'inktris') {
        const C = ['#b06cff', '#3fa9ff', '#ffd23f', '#4fe08a', '#ff6fb1'];
        for (let r = 0; r < 4; r++) for (let i = 0; i < 10; i++) if (rng() < 0.82) { g.fillStyle = C[Math.floor(rng() * C.length)]; px(14 + i * 10, h - 30 - r * 9, 9, 8); }
        g.fillStyle = col;
        for (const [x, y] of [[54, 12], [64, 12], [74, 12], [64, 21]]) px(x, y, 9, 8);
      } else if (k === 'snake') {
        let x = 20;
        let y = 40;
        for (let i = 0; i < 22; i++) { px(x, y, 5, 5); if (i < 8) x += 5; else if (i < 13) y -= 5; else x += 5; }
        g.fillStyle = '#ff4d4d';
        px(100, 18, 6, 6);
      } else if (k === 'pong') {
        px(10, 26, 4, 22);
        px(w - 14, 38, 4, 22);
        for (let y = 6; y < h - 26; y += 8) px(w / 2 - 1, y, 2, 4);
        px(78, 34, 4, 4);
        title(g, '3   5', w / 2, 12, 60, 10, col, { edge: false });
      } else if (k === 'bricks') {
        const C = ['#ff4d4d', '#ff8a2a', '#ffd23f', '#4fe08a', '#3fa9ff'];
        for (let r = 0; r < 5; r++) for (let i = 0; i < 9; i++) { g.fillStyle = C[r]; px(8 + i * 12.6, 8 + r * 7, 11, 5); }
        g.fillStyle = '#ffffff';
        px(54, h - 32, 22, 3);
        px(70, 50, 4, 4);
      }
      title(g, 'INSERT COIN', w / 2, h - 12, w * 0.8, 10, '#ffffff', { edge: false, wt: 800 });
    });
  }
  A.place('card.new', 96, 64, (g, w, h) => {
    g.fillStyle = '#e2335f';
    g.fillRect(0, 0, w, h);
    title(g, 'NEW', w / 2, h * 0.52, w * 0.7, 30, '#ffffff', { edge: false });
  });
  A.place('card.picks', 96, 64, (g, w, h) => {
    g.fillStyle = '#fbf6ea';
    g.fillRect(0, 0, w, h);
    title(g, 'STAFF', w / 2, h * 0.34, w * 0.8, 18, '#2a1c14', { edge: false });
    title(g, 'PICKS', w / 2, h * 0.7, w * 0.8, 18, '#c42a22', { edge: false });
  });
  // (ROADMAP 16.7) the perfumery's, the optician's, the barber's bands; the eye chart
  for (const [n, t, f, l] of [['head.perfume', 'FRAGRANCE', '#0b0b0d', '#e8cf8a'], ['head.optics', 'EYEWEAR', '#f4f4f2', '#1d2c4a'], ['head.sun', 'SUNGLASSES', '#16181e', '#ffd23f'], ['head.care', 'HAIR  CARE', '#1a1f33', '#f4efe6']]) place(n, 'header', header(t, f, l));
  A.place('ui.eyechart', 96, 140, (g, w, h) => {
    g.fillStyle = '#fbfbf8';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#141418';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const rows = [['E', 30], ['F P', 21], ['T O Z', 15], ['L P E D', 11], ['P E C F D', 8.5], ['E D F C Z P', 7], ['F E L O P Z D', 6]];
    let y = 18;
    for (const [t, s] of rows) {
      g.font = `700 ${s}px Rubik, Arial, sans-serif`;
      g.fillText(t, w / 2, y);
      y += s * 0.75 + 7;
    }
    g.fillStyle = '#c42a22';
    g.fillRect(8, y - 4, w - 16, 1.2);
  });
  for (const [n, t, f, l] of [['head.tv', 'TV  &  CINEMA', '#1e1e22', '#f4efe6'], ['head.laptops', 'LAPTOPS', '#1e1e22', '#9ad0f0'], ['head.sound', 'SOUND', '#1e1e22', '#f4c43a'], ['head.jewels', 'FINE JEWELLERY', '#1a2238', '#e8cf8a']]) place(n, 'header', header(t, f, l));
  // (the paper bag a market gives you, the cardboard box the stock comes in)
  A.place('bag.thanks', 160, 184, (g, w, h, rng) => {
    g.fillStyle = '#c9a274';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(90,60,30,0.35)';
    for (let i = 0; i < 40; i++) {
      const y = rng() * h;
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(w, y + (rng() - 0.5) * 6);
      g.stroke();
    }
    g.fillStyle = 'rgba(255,255,255,0.12)';
    g.fillRect(0, 0, w, 14);
    ring(g, w / 2, h * 0.46, w * 0.28, '#3a6e3a', 3, rng);
    drawing(g, 'apple', w / 2, h * 0.46, w * 0.14, rng);
    title(g, 'THANK YOU', w / 2, h * 0.8, w * 0.8, 20, '#3a6e3a', { edge: false, fam: 'Caveat', wt: 700 });
  });
  A.place('box.stock', 224, 152, (g, w, h, rng) => {
    g.fillStyle = '#c8a26e';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#e6d6b4';
    g.fillRect(w * 0.44, 0, w * 0.12, h);
    hand(g, [[w * 0.44, 0], [w * 0.44, h]], 'rgba(80,50,20,0.6)', 1.4, rng);
    hand(g, [[w * 0.56, 0], [w * 0.56, h]], 'rgba(80,50,20,0.6)', 1.4, rng);
    title(g, 'FIZZLE', w * 0.22, h * 0.32, w * 0.38, 22, '#a8202a', { edge: false });
    print(g, w * 0.06, h * 0.55, w * 0.3, 3, 'rgba(60,40,20,0.7)', 7, rng);
    // (this side up: two arrows)
    for (const x of [w * 0.7, w * 0.82]) hand(g, [[x, h * 0.7], [x, h * 0.3], [x - 8, h * 0.4], [x, h * 0.3], [x + 8, h * 0.4]], '#2a2016', 2.4, rng);
    title(g, '24 x 0.5L', w * 0.76, h * 0.86, w * 0.4, 14, '#2a2016', { edge: false, wt: 700 });
  });
  // (the crates' slats, the baskets' grid, the shelving's slotted uprights)
  A.place('tex.crate', 128, 128, (g, w, h, rng) => {
    g.fillStyle = '#b58a5a';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 4; i++) {
      const y = i * 32;
      g.fillStyle = i % 2 ? '#c99a66' : '#bd8f5c';
      g.fillRect(0, y + 2, w, 26);
      g.strokeStyle = 'rgba(70,40,20,0.5)';
      g.lineWidth = 1;
      for (let k = 0; k < 6; k++) {
        g.beginPath();
        g.moveTo(0, y + 6 + k * 4 + rng() * 2);
        g.bezierCurveTo(w * 0.3, y + 4 + k * 4, w * 0.6, y + 8 + k * 4, w, y + 6 + k * 4 + rng() * 2);
        g.stroke();
      }
      g.fillStyle = '#3a2412';
      g.fillRect(0, y + 28, w, 4);
      g.fillRect(8, y + 12, 3, 3);
      g.fillRect(w - 11, y + 12, 3, 3);
    }
  });
  A.place('tex.basket', 128, 64, (g, w, h) => {
    g.fillStyle = '#d32a2e';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#5a0e12';
    for (let y = 8; y < h - 6; y += 10) for (let x = 6; x < w - 4; x += 10) g.fillRect(x, y, 6, 6);
    g.fillStyle = 'rgba(255,255,255,0.25)';
    g.fillRect(0, 0, w, 4);
  });
  A.place('tex.upright', 32, 256, (g, w, h) => {
    g.fillStyle = '#5a5c64';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#16161a';
    for (let y = 4; y < h; y += 10) g.fillRect(w / 2 - 3, y, 6, 5);
    g.fillStyle = 'rgba(255,255,255,0.18)';
    g.fillRect(2, 0, 3, h);
  });
}
