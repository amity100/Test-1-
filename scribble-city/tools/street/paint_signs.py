# The street's painted things: murals for the blank walls the tall hotels show over their lower neighbours (an eye and a heart,
# a retro sun with palms, bubble letters, waves and a flamingo-pink moon), a billboard (a radio station's), the green sign over
# the road, the cafes' chalkboards. All drawn here, by this script, with shapes, gradients and spray; the lettering in the
# free fonts the hotels' signs use (SIL Open Font License).
#   python paint_signs.py <fonts dir> <out dir>
import math
import os
import sys

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

FONTS, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(31)


def font(name, size):
    return ImageFont.truetype(os.path.join(FONTS, name), size)


def fit(name, txt, size, width):
    """The font at the size given, or smaller, so that txt is no wider than width."""
    while size > 10:
        f = font(name, size)
        x0, _y0, x1, _y1 = ImageDraw.Draw(Image.new('L', (8, 8))).textbbox((0, 0), txt, font=f)
        if x1 - x0 <= width:
            return f
        size = int(size * 0.94)
    return font(name, size)


def vgrad(h, w, stops):
    """A vertical gradient through the stops [(t, (r, g, b))...], float 0..255."""
    t = np.linspace(0, 1, h, dtype=np.float32)
    ts = np.array([s[0] for s in stops], np.float32)
    cs = np.array([s[1] for s in stops], np.float32)
    col = np.stack([np.interp(t, ts, cs[:, k]) for k in range(3)], -1)
    return np.repeat(col[:, None, :], w, 1)


def noise(h, w, scale, seed):
    g = np.random.default_rng(seed).random((max(2, h // scale + 2), max(2, w // scale + 2))).astype(np.float32)
    return cv2.resize(g, (w, h), interpolation=cv2.INTER_CUBIC)


def wall(h, w, base, seed):
    """Stucco under the paint: a little mottling and grit."""
    img = np.zeros((h, w, 3), np.float32) + np.array(base, np.float32)
    n = noise(h, w, 40, seed) * 0.6 + noise(h, w, 9, seed + 1) * 0.3 + np.random.default_rng(seed + 2).random((h, w)).astype(np.float32) * 0.1
    return img * (0.86 + 0.24 * n[..., None])


def put(img, mask, col, a=1.0):
    """Paint col where mask (0..1) is."""
    m = np.clip(mask, 0, 1)[..., None] * a
    c = np.array(col, np.float32) if not isinstance(col, np.ndarray) else col
    img[:] = img * (1 - m) + c * m


def spray(img, mask, col, amt, seed, soft=6):
    """Sprayed paint: speckled at the edge of a soft mask."""
    m = cv2.GaussianBlur(mask.astype(np.float32), (0, 0), soft)
    grain = np.random.default_rng(seed).random(mask.shape).astype(np.float32)
    put(img, (m > grain * 0.9) * m * amt + m * 0.25 * amt, col)


def stroke_mask(h, w, pts, width, taper=False):
    m = np.zeros((h, w), np.uint8)
    pts = np.asarray(pts, np.float32)
    for i in range(len(pts) - 1):
        k = (1 - i / max(1, len(pts) - 1)) if taper else 1.0
        wd = max(1, int(width * (0.25 + 0.75 * k)))
        cv2.line(m, tuple(int(v) for v in pts[i]), tuple(int(v) for v in pts[i + 1]), 255, wd, cv2.LINE_AA)
    return m.astype(np.float32) / 255


def outline(mask, px):
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * px + 1, 2 * px + 1))
    return np.clip(cv2.dilate(mask, k) - mask, 0, 1)


def grow(mask, px):
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * px + 1, 2 * px + 1))
    return cv2.dilate(mask, k)


def drips(img, mask, col, n, seed, length=(30, 120)):
    r = np.random.default_rng(seed)
    h, w = mask.shape
    ys, xs = np.nonzero(mask > 0.5)
    if not len(ys):
        return
    m = np.zeros((h, w), np.float32)
    for _ in range(n):
        i = r.integers(len(ys))
        x, y = int(xs[i]), int(ys[i])
        # (from the bottom of the paint: down from there)
        while y + 1 < h and mask[y + 1, x] > 0.5:
            y += 1
        L = int(r.uniform(*length))
        wd = int(r.uniform(4, 9))
        cv2.line(m, (x, y), (x, min(h - 1, y + L)), 1.0, wd, cv2.LINE_AA)
        cv2.circle(m, (x, min(h - 1, y + L)), int(wd * 0.8), 1.0, -1, cv2.LINE_AA)
    put(img, m, col)


def text_mask(h, w, txt, fnt, xy, anchor='mm'):
    im = Image.new('L', (w, h), 0)
    ImageDraw.Draw(im).text(xy, txt, font=fnt, fill=255, anchor=anchor)
    return np.asarray(im, np.float32) / 255


def heart_mask(h, w, cx, cy, s):
    ys, xs = np.mgrid[0:h, 0:w].astype(np.float32)
    x = (xs - cx) / s
    y = -(ys - cy) / s + 0.25
    v = (x * x + y * y - 1) ** 3 - x * x * y ** 3
    return np.clip(-v * 40, 0, 1)


def sparkle(img, cx, cy, s, col):
    h, w = img.shape[:2]
    m = np.zeros((h, w), np.float32)
    pts = []
    for k in range(8):
        a = k * math.pi / 4
        r = s if k % 2 == 0 else s * 0.22
        pts.append((cx + math.cos(a) * r, cy + math.sin(a) * r))
    cv2.fillPoly(m, [np.array(pts, np.int32)], 1.0, cv2.LINE_AA)
    put(img, cv2.GaussianBlur(m, (0, 0), 1.0), col)


def save(img, name, q=88):
    Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)).save(os.path.join(OUT, name), quality=q, method=6)
    print(name, img.shape[1], img.shape[0])


# ---------------------------------------------------------------- the eye and the heart (a graffiti mural, the reference's own idea)
def mural_eye():
    H, W = 1024, 1024
    img = vgrad(H, W, [(0, (92, 38, 128)), (0.55, (176, 62, 146)), (1, (236, 98, 128))])
    img *= wall(H, W, (1, 1, 1), 5) / 1.0
    # clouds of sprayed colour behind
    for (x, y, r, c) in [(250, 300, 260, (70, 170, 210)), (760, 260, 220, (250, 190, 80)), (300, 800, 240, (250, 110, 170)), (820, 720, 200, (120, 70, 200))]:
        m = np.zeros((H, W), np.float32)
        cv2.circle(m, (x, y), r, 1.0, -1)
        spray(img, m, c, 0.55, x + y, soft=40)
    cx, cy, EW, A, B = 450, 430, 340, 175, 125
    ys, xs = np.mgrid[0:H, 0:W].astype(np.float32)
    u = np.clip(1 - ((xs - cx) / EW) ** 2, 0, 1)
    upper = cy - A * u ** 0.9
    lower = cy + B * u ** 0.9
    eye = ((ys > upper) & (ys < lower) & (np.abs(xs - cx) < EW)).astype(np.float32)
    eye = cv2.GaussianBlur(eye, (0, 0), 1.2)
    # the white, shaded toward the lids
    dlid = np.minimum(ys - upper, lower - ys) / 60
    white = np.stack([248 - 40 * np.exp(-dlid), 242 - 50 * np.exp(-dlid), 252 - 20 * np.exp(-dlid)], -1)
    put(img, eye, white)
    # the iris: teal to deep blue, rayed, a dark ring; the pupil; the light in it
    ix, iy, IR = cx + 25, cy + 8, 132
    rr = np.sqrt((xs - ix) ** 2 + (ys - iy) ** 2) / IR
    ang = np.arctan2(ys - iy, xs - ix)
    iris = np.clip((1 - rr) * 40, 0, 1) * eye
    ray = 0.5 + 0.5 * np.sin(ang * 46 + noise(H, W, 6, 9) * 6)
    c_in = np.array([70, 215, 210], np.float32)
    c_out = np.array([24, 70, 170], np.float32)
    icol = c_in * (1 - rr[..., None]) + c_out * rr[..., None]
    icol = icol * (0.8 + 0.35 * ray[..., None])
    icol = icol * (1 - 0.65 * np.clip((rr[..., None] - 0.82) / 0.18, 0, 1))
    put(img, iris, icol)
    put(img, np.clip((0.45 - rr) * 40, 0, 1) * eye, (12, 8, 24))
    for (hx, hy, hr) in [(ix - 38, iy - 46, 30), (ix + 46, iy + 34, 11)]:
        m = np.zeros((H, W), np.float32)
        cv2.circle(m, (hx, hy), hr, 1.0, -1, cv2.LINE_AA)
        put(img, m, (255, 255, 255))
    # the lids: a thick black line above with a wing at the outer corner, a thinner one below; the lashes
    up_pts = [(cx + EW * t, cy - A * max(0.0, 1 - t * t) ** 0.9) for t in np.linspace(-1, 1, 60)]
    up_pts += [(cx + EW + 60, cy - 70)]
    put(img, stroke_mask(H, W, up_pts, 22), (16, 10, 26))
    lo_pts = [(cx + EW * t, cy + B * max(0.0, 1 - t * t) ** 0.9) for t in np.linspace(-1, 1, 60)]
    put(img, stroke_mask(H, W, lo_pts, 9), (16, 10, 26))
    for k in range(10):
        t = -0.85 + k * 0.19
        x0, y0 = cx + EW * t, cy - A * (1 - t * t) ** 0.9
        nx, ny = -2 * t * A * 0.9 / EW, -1.0
        nl = math.hypot(nx, ny)
        nx, ny = nx / nl, ny / nl
        L = 70 + 30 * (1 - abs(t))
        pts = [(x0 + nx * L * s + (t * 40 + 25) * s * s, y0 + ny * L * s) for s in np.linspace(0, 1, 8)]
        put(img, stroke_mask(H, W, pts, 12, taper=True), (16, 10, 26))
    # the brow, and a pink lick of light along it
    br = [(cx - 300 + 600 * t, cy - 250 - 70 * math.sin(math.pi * t)) for t in np.linspace(0, 1, 40)]
    put(img, stroke_mask(H, W, br, 30, taper=False), (52, 18, 60))
    put(img, stroke_mask(H, W, [(x, y - 7) for (x, y) in br[6:30]], 7), (255, 130, 200))
    # the heart: red to deep pink, outlined, a glow of yellow round it, a light on it, drips
    hm = heart_mask(H, W, 790, 790, 150)
    spray(img, grow(hm, 22), (255, 214, 90), 0.8, 77, soft=14)
    hcol = vgrad(H, W, [(0, (255, 90, 140)), (0.75, (255, 52, 108)), (1, (190, 20, 84))])
    put(img, hm, hcol)
    put(img, outline(hm, 10), (16, 10, 26))
    hl = [(700 + 30 * math.cos(a), 740 + 40 * math.sin(a)) for a in np.linspace(3.3, 4.6, 12)]
    put(img, stroke_mask(H, W, hl, 12, taper=True), (255, 235, 240))
    drips(img, hm, (230, 40, 100), 5, 4, (40, 140))
    for (x, y, s) in [(140, 140, 38), (900, 120, 30), (150, 640, 26), (620, 930, 30), (950, 520, 22)]:
        sparkle(img, x, y, s, (255, 248, 210))
    # (a frame of the wall's own colour round it: painted on the wall, not stuck to it)
    edge = np.zeros((H, W), np.float32)
    cv2.rectangle(edge, (0, 0), (W - 1, H - 1), 1.0, 26)
    spray(img, edge, (196, 140, 150), 0.9, 12, soft=10)
    save(img, 'mural_eye.webp')


# ---------------------------------------------------------------- a retro sun over the sea, two palms
def sun_scene(H, W, cx, cy, R, seed):
    img = vgrad(H, W, [(0, (38, 20, 92)), (0.35, (112, 40, 150)), (0.6, (236, 84, 140)), (0.75, (255, 150, 110)), (1, (60, 30, 110))])
    img *= wall(H, W, (1, 1, 1), seed)
    ys, xs = np.mgrid[0:H, 0:W].astype(np.float32)
    horizon = int(cy + R * 0.45)
    # the sun: striped, yellow to orange to pink, the stripes thicker toward the sea
    d = np.sqrt((xs - cx) ** 2 + (ys - cy) ** 2)
    disc = np.clip((R - d) / 2.0, 0, 1)
    t = np.clip((ys - (cy - R)) / (2 * R), 0, 1)
    sc = np.stack([np.interp(t, [0, 0.5, 1], [255, 255, 250]), np.interp(t, [0, 0.5, 1], [236, 150, 70]), np.interp(t, [0, 0.5, 1], [120, 70, 140])], -1)
    gap = np.zeros((H, W), np.float32)
    # (eight bands cut across its lower half, each wider than the one above)
    for k in range(8):
        y = cy - R * 0.02 + R * (k * 0.13 + 0.004 * k * k)
        g = R * (0.012 + 0.011 * k)
        gap[int(y):int(y + g), :] = 1
    put(img, cv2.GaussianBlur(disc * (1 - gap), (0, 0), 0.8), sc)
    glow = np.clip(1 - d / (R * 1.8), 0, 1) ** 2 * (1 - disc)
    img += glow[..., None] * np.array([90, 40, 50], np.float32)
    # the sea: dark violet, the sun's path across it in broken strokes
    sea = (ys > horizon).astype(np.float32)
    put(img, sea, vgrad(H, W, [(0, (70, 30, 110)), (1, (24, 12, 56))]))
    r = np.random.default_rng(seed)
    m = np.zeros((H, W), np.float32)
    for yy in range(horizon + 6, H, 9):
        spread = (yy - horizon) * 0.9 + R * 0.4
        for _ in range(3):
            x0 = cx + r.uniform(-spread, spread)
            L = r.uniform(20, 70) * (1 - abs(x0 - cx) / (spread + 1))
            cv2.line(m, (int(x0 - L), yy), (int(x0 + L), yy), 1.0, 3, cv2.LINE_AA)
    put(img, m, (255, 180, 120), 0.85)

    def palm(bx, by, hgt, lean, s):
        dark = (20, 10, 34)
        trunk = [(bx + lean * (t ** 1.6) * hgt + 0.03 * hgt * math.sin(t * 3.0), by - hgt * t) for t in np.linspace(0, 1, 40)]
        m = np.zeros((H, W), np.float32)
        for i in range(len(trunk) - 1):
            wd = int((30 - 14 * i / len(trunk)) * s)
            cv2.line(m, tuple(int(v) for v in trunk[i]), tuple(int(v) for v in trunk[i + 1]), 1.0, wd, cv2.LINE_AA)
        put(img, m, dark)
        tx, ty = trunk[-1]
        m = np.zeros((H, W), np.float32)
        angs = list(np.linspace(-math.pi + 0.25, -0.25, 9)) + [0.35, math.pi - 0.35, 0.05, math.pi - 0.05]
        for a in angs:
            a += r.uniform(-0.12, 0.12)
            L = hgt * (0.36 + 0.1 * r.random()) * s / max(s, 1e-3)
            ca, sa = math.cos(a), math.sin(a)
            # (the more level the frond leaves the crown, the more it bows down)
            droop = 0.25 + 0.55 * (1 - abs(sa))
            rib = []
            for u in np.linspace(0, 1, 24):
                rib.append((tx + ca * L * u, ty + sa * L * u * 0.8 + droop * L * u * u))
            for i in range(len(rib) - 1):
                wd = max(1, int((7 - 5 * i / len(rib)) * s))
                cv2.line(m, tuple(int(v) for v in rib[i]), tuple(int(v) for v in rib[i + 1]), 1.0, wd, cv2.LINE_AA)
            for i in range(3, len(rib) - 1):
                u = i / len(rib)
                x0, y0 = rib[i]
                dx, dy = rib[i + 1][0] - x0, rib[i + 1][1] - y0
                dl = math.hypot(dx, dy) + 1e-6
                dx, dy = dx / dl, dy / dl
                ll = L * 0.2 * (1 - 0.55 * u) * (0.8 + 0.4 * r.random())
                for side in (-1, 1):
                    # (each leaflet off the rib toward the tip, hanging)
                    lx, ly = dx * 0.55 - dy * side * 0.8, dy * 0.55 + dx * side * 0.8 + 0.6
                    ln = math.hypot(lx, ly)
                    x1, y1 = x0 + lx / ln * ll, y0 + ly / ln * ll
                    cv2.line(m, (int(x0), int(y0)), (int(x1), int(y1)), 1.0, max(1, int(3 * s)), cv2.LINE_AA)
        put(img, m, dark)
    return img, palm, horizon


def mural_sun():
    H, W = 768, 1024
    img, palm, hz = sun_scene(H, W, 512, 340, 230, 21)
    palm(170, H + 10, 560, 0.18, 1.0)
    palm(880, H + 10, 470, -0.2, 0.85)
    edge = np.zeros((H, W), np.float32)
    cv2.rectangle(edge, (0, 0), (W - 1, H - 1), 1.0, 22)
    spray(img, edge, (190, 150, 150), 0.9, 13, soft=9)
    save(img, 'mural_sun.webp')


# ---------------------------------------------------------------- bubble letters
def mural_letters():
    H, W = 768, 1024
    img = vgrad(H, W, [(0, (34, 30, 96)), (1, (88, 40, 140))])
    img *= wall(H, W, (1, 1, 1), 44)
    for (x, y, r, c) in [(200, 220, 240, (40, 150, 220)), (820, 520, 260, (220, 60, 160)), (520, 640, 200, (90, 200, 170))]:
        m = np.zeros((H, W), np.float32)
        cv2.circle(m, (x, y), r, 1.0, -1)
        spray(img, m, c, 0.5, x * 3 + y, soft=36)
    f = fit('PermanentMarker-Regular.ttf', 'SCRIBBLE', 210, W - 150)
    ink = (14, 8, 30)
    for (txt, y, seed) in (('SCRIBBLE', 270, 1), ('CITY', 500, 2)):
        tm = text_mask(H, W, txt, f, (W // 2 - 10, y))
        body = grow(tm, 9)
        # the depth: the letters pushed back and down, deep blue
        sh = np.zeros_like(body)
        for k in range(1, 22):
            sh = np.maximum(sh, np.roll(np.roll(body, k, 0), k, 1))
        put(img, grow(sh, 4), ink)
        put(img, sh, (40, 60, 170))
        put(img, outline(body, 8), ink)
        fill = vgrad(H, W, [(0, (255, 236, 90)), (y / H, (255, 140, 80)), (min(1.0, y / H + 0.2), (255, 70, 150)), (1, (200, 40, 160))])
        put(img, body, fill)
        # the shine: a white lick across the top of each letter
        sh2 = body * np.clip(1 - (np.roll(body, 14, 0) > 0.5), 0, 1)
        put(img, sh2, (255, 250, 236), 0.85)
    for (x, y, s) in [(90, 90, 34), (950, 140, 40), (110, 660, 26), (930, 690, 30), (520, 60, 22)]:
        sparkle(img, x, y, s, (255, 248, 210))
    drips(img, text_mask(H, W, 'CITY', f, (W // 2 - 10, 500)), (230, 70, 150), 4, 6, (20, 70))
    save(img, 'mural_letters.webp')


# ---------------------------------------------------------------- the billboard: a radio station's evening
def billboard():
    H, W = 1024, 2048
    img, palm, hz = sun_scene(H, W, 560, 470, 300, 8)
    palm(170, H + 20, 760, 0.16, 1.2)
    palm(980, H + 20, 600, -0.22, 1.0)
    # the right half: the name in neon pink, the number in gold, a line under
    right = np.zeros((H, W), np.float32)
    right[:, 1180:] = 1
    put(img, cv2.GaussianBlur(right, (0, 0), 30), (26, 14, 52), 0.85)
    t1 = text_mask(H, W, 'SUNSET FM', fit('Monoton-Regular.ttf', 'SUNSET FM', 150, 780), (1615, 330))
    glow = cv2.GaussianBlur(t1, (0, 0), 18)
    img += glow[..., None] * np.array([255, 60, 170], np.float32) * 1.4
    put(img, grow(t1, 2), (255, 120, 210))
    put(img, t1, (255, 236, 250))
    t2 = text_mask(H, W, '99.1', font('Pacifico-Regular.ttf', 260), (1610, 600))
    put(img, grow(t2, 10), (28, 10, 40))
    put(img, t2, vgrad(H, W, [(0, (255, 250, 170)), (0.55, (255, 200, 70)), (0.7, (255, 120, 60)), (1, (255, 120, 60))]))
    t3 = text_mask(H, W, 'the sound of the city', font('Caveat[wght].ttf', 92), (1610, 830))
    put(img, t3, (250, 240, 255))
    frame = np.zeros((H, W), np.float32)
    cv2.rectangle(frame, (0, 0), (W - 1, H - 1), 1.0, 18)
    put(img, frame, (24, 16, 30))
    save(img, 'billboard.webp')


# ---------------------------------------------------------------- the green sign over the road
def gantry():
    H, W = 384, 1024
    img = np.zeros((H, W, 3), np.float32) + np.array([10, 96, 62], np.float32)
    img *= 0.92 + 0.12 * noise(H, W, 30, 3)[..., None]
    m = np.zeros((H, W), np.float32)
    cv2.rectangle(m, (14, 14), (W - 15, H - 15), 1.0, 7, cv2.LINE_AA)
    put(img, m, (240, 244, 240))
    m = np.zeros((H, W), np.float32)
    cv2.line(m, (W // 2, 40), (W // 2, H - 40), 1.0, 5, cv2.LINE_AA)
    put(img, m, (240, 244, 240))
    f = fit('Rubik[wght].ttf', 'Sunset Pier', 72, 330)
    for (txt, x, y) in (('Downtown', 150, 150), ('Ocean Dr', 150, 262), ('Sunset Pier', 660, 150), ('Beach', 660, 262)):
        put(img, text_mask(H, W, txt, f, (x, y), anchor='lm'), (246, 248, 244))
    # the arrows: straight on, and right
    m = np.zeros((H, W), np.float32)
    cv2.fillPoly(m, [np.array([(95, 150), (55, 205), (80, 205), (80, 280), (110, 280), (110, 205), (135, 205)], np.int32)], 1.0, cv2.LINE_AA)
    cv2.fillPoly(m, [np.array([(640, 205), (596, 172), (596, 192), (540, 192), (540, 218), (596, 218), (596, 238)], np.int32)], 1.0, cv2.LINE_AA)
    put(img, m, (246, 248, 244))
    save(img, 'gantry.webp')


# ---------------------------------------------------------------- the cafes' chalkboards
def chalk():
    H, W = 512, 384
    img = np.zeros((H, W, 3), np.float32) + np.array([34, 40, 38], np.float32)
    img *= 0.85 + 0.3 * noise(H, W, 24, 61)[..., None]
    # smudges of old chalk
    put(img, cv2.GaussianBlur((noise(H, W, 60, 62) > 0.7).astype(np.float32), (0, 0), 18) * 0.25, (200, 200, 200))
    frame = np.zeros((H, W), np.float32)
    cv2.rectangle(frame, (0, 0), (W - 1, H - 1), 1.0, 30)
    put(img, frame, (120, 76, 44))
    img *= 1 + 0.08 * (noise(H, W, 3, 63) - 0.5)[..., None] * frame[..., None]
    grain = np.random.default_rng(64).random((H, W)).astype(np.float32)

    def chalkput(m, col):
        put(img, m * (0.55 + 0.45 * (grain > 0.35)), col)

    chalkput(text_mask(H, W, 'Coffee', font('Caveat[wght].ttf', 92), (W // 2, 92)), (244, 240, 230))
    # the cup, its saucer, steam
    m = np.zeros((H, W), np.float32)
    cv2.ellipse(m, (W // 2, 250), (70, 14), 0, 0, 360, 1.0, 4, cv2.LINE_AA)
    cv2.line(m, (W // 2 - 70, 250), (W // 2 - 56, 320), 1.0, 4, cv2.LINE_AA)
    cv2.line(m, (W // 2 + 70, 250), (W // 2 + 56, 320), 1.0, 4, cv2.LINE_AA)
    cv2.ellipse(m, (W // 2, 320), (56, 12), 0, 0, 180, 1.0, 4, cv2.LINE_AA)
    cv2.ellipse(m, (W // 2 + 80, 278), (20, 24), 0, -90, 90, 1.0, 4, cv2.LINE_AA)
    cv2.ellipse(m, (W // 2, 338), (100, 14), 0, 0, 360, 1.0, 4, cv2.LINE_AA)
    for dx in (-25, 5, 35):
        pts = [(W // 2 + dx + 10 * math.sin(t * 6), 230 - t * 70) for t in np.linspace(0, 1, 14)]
        m = np.maximum(m, stroke_mask(H, W, pts, 3))
    chalkput(m, (240, 236, 226))
    hm = heart_mask(H, W, W // 2, 420, 34)
    chalkput(outline(hm, 2), (255, 140, 180))
    chalkput(text_mask(H, W, 'cake  ·  gelato', font('Caveat[wght].ttf', 44), (W // 2, 470)), (250, 220, 150))
    save(img, 'chalk.webp')


mural_eye()
mural_sun()
mural_letters()
billboard()
gantry()
chalk()
