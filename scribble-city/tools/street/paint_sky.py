# The street trial's sky (scribble-city/street): an evening sky drawn line by line, as in the owner's reference picture - tens of
# thousands of fine strokes, each a few pixels wide, laid in bundles that flow together: long sweeps rising across the sky, a
# few slow whirls, puffs of cloud drawn round with short curling strokes, blue among the pink and violet overhead, rose and
# magenta lower down, gold and cream round the sun at the end of the boulevard. Written to an equirectangular picture as three.js
# reads one (top row the zenith; u = atan2(z, x) / 2pi + 0.5, so the boulevard's far end, -z, is a quarter of the way across).
# Only the half above the horizon is kept at full size (rows from the zenith down to the horizon: street/js/render/sky.js reads
# it so); the light from every side gets its own small whole picture. All of it made here, by this script: nothing taken from
# elsewhere.
#   python paint_sky.py <out dir> [width] [preview.png]
#     writes sky.webp (width x width/4), sky_2k.webp (half that), sky_env.webp (1024 x 512, the whole sphere)
import math
import os
import sys

import cv2
import numpy as np
from PIL import Image

outdir = sys.argv[1]
W = int(sys.argv[2]) if len(sys.argv) > 2 else 8192
H = W // 2
S = W / 8192
HY = H // 2
# (the canvas: the sky from the zenith to a little under the horizon)
HC = int(H * 0.53)
rng = np.random.default_rng(31)

# the sun: just over the horizon, down the boulevard and a little to the sea's side (render: SUN_DIR in street/js/render/look.js)
SUN = np.array([0.13, 0.065, -1.0])
SUN /= np.linalg.norm(SUN)
SUN_AZ = math.atan2(SUN[2], SUN[0])
SUN_EL = math.asin(SUN[1])
sunPX = (SUN_AZ / (2 * math.pi) + 0.5) * W
sunPY = HY - SUN_EL / (math.pi / 2) * HY

# the colours, from the night overhead to the sun itself (sRGB): a deep blue-violet, periwinkle, violet, magenta, rose, coral,
# orange, gold, cream
STOPS = [
    (0.00, (38, 34, 110)), (0.12, (62, 58, 160)), (0.24, (96, 84, 200)), (0.36, (140, 90, 205)), (0.47, (192, 84, 190)),
    (0.57, (228, 90, 168)), (0.66, (244, 112, 150)), (0.74, (250, 132, 112)), (0.81, (252, 152, 78)), (0.88, (255, 186, 80)),
    (0.94, (255, 220, 130)), (1.00, (255, 246, 214)),
]
ST_T = np.array([s[0] for s in STOPS], np.float32)
ST_C = np.array([s[1] for s in STOPS], np.float32)


def pal(t):
    t = np.clip(np.asarray(t, np.float32), 0, 1)
    return np.stack([np.interp(t, ST_T, ST_C[..., k]) for k in range(3)], -1)


# ---- the canvas's places: where each pixel looks
ys, xs = np.mgrid[0:HC, 0:W].astype(np.float32)
el = (0.5 - (ys + 0.5) / H) * math.pi
az = ((xs + 0.5) / W - 0.5) * 2 * math.pi
dx = np.cos(el) * np.cos(az)
dz = np.cos(el) * np.sin(az)
dy = np.sin(el)
cosSun = np.clip(dx * SUN[0] + dy * SUN[1] + dz * SUN[2], -1, 1)
ang = np.arccos(cosSun).astype(np.float32)
del dx, dz, dy, cosSun
daz = ((az - SUN_AZ + math.pi) % (2 * math.pi) - math.pi).astype(np.float32)
e = np.clip(el / (math.pi / 2), 0, 1).astype(np.float32)


def pnoise(shape_y, shape_x, cyc_x, cyc_y, seed, octaves=3):
    """Noise periodic across the picture's width (the sky goes round), smooth; cyc_* features across the canvas."""
    r = np.random.default_rng(seed)
    acc = np.zeros((shape_y, shape_x), np.float32)
    amp, tot = 1.0, 0.0
    for o in range(octaves):
        gx, gy = int(cyc_x * 2 ** o), max(2, int(cyc_y * 2 ** o))
        g = r.normal(size=(gy + 3, gx)).astype(np.float32)
        g = np.concatenate([g, g[:, :3]], 1)
        big = cv2.resize(g, ((gx + 3) * 16, (gy + 3) * 16), interpolation=cv2.INTER_CUBIC)
        big = big[16:16 + gy * 16, : gx * 16]
        acc += cv2.resize(big, (shape_x, shape_y), interpolation=cv2.INTER_LINEAR) * amp
        tot += amp
        amp *= 0.5
    acc /= tot
    return (acc - acc.mean()) / (acc.std() + 1e-6)


# ---- the colour each place is painted in: an index into the colours above
front = np.cos(daz) * 0.5 + 0.5
T = 0.665 - 0.72 * e ** 0.6 + 0.06 * (front - 0.5)
T += 0.3 * np.exp(-(ang / 0.07) ** 2) + 0.13 * np.exp(-(ang / 0.22) ** 2) + 0.05 * np.exp(-(ang / 0.8) ** 2)
# banks of colour along the flow, as the reference's: a rose stream, a blue one beside it
bank = pnoise(HC, W, 10, 6, 7)
T += 0.11 * bank * (1 - np.exp(-(ang / 0.12) ** 2))
# (and the reference's great bands across the whole sky: a broad stream of hot pink, a broad one of blue-violet above it, laid
# slanting with the wind - the sky's big shapes, under all the strokes)
bank2 = pnoise(HC, W, 4, 3, 8, 2)
T += 0.2 * np.minimum(bank2, 0.5) * (1 - np.exp(-(ang / 0.16) ** 2)) * np.clip(e * 3.0, 0, 1)
T = np.clip(T, 0, 1).astype(np.float32)

# ---- the clouds: puffs here and there, low over the sea and up in the evening's middle
cl = pnoise(HC, W, 18, 10, 11, 4)
cl2 = pnoise(HC, W, 40, 22, 12, 2)
band_ = np.exp(-((e - 0.09) / 0.05) ** 2) * 0.8 + np.exp(-((e - 0.22) / 0.1) ** 2) * 0.9 + np.exp(-((e - 0.45) / 0.12) ** 2) * 0.5
cloud = np.clip((cl * 0.85 + cl2 * 0.35 - 0.95 + band_ * 0.95) * 1.9, 0, 1) * (1 - np.exp(-(ang / 0.05) ** 2))
cloud = cv2.GaussianBlur(cloud.astype(np.float32), (0, 0), 3 * S)

# ---- the way the strokes go
# (in the canvas: x along the sky, y down. A stroke's angle is in the canvas's frame: 0 right, positive up)
PX = daz * np.cos(el)
PY = el
ang_f = np.full(PX.shape, 0.0, np.float32)
vx = np.ones_like(PX)
vy = np.zeros_like(PX)
# the long sweeps: rising across the sky to the right, as the reference's wind is (steeper on the boulevard's left, flatter on
# its right, over the sun), steeper higher up; level right by the horizon
sweep = np.clip(PY / 0.12, 0, 1)
fan = np.tanh(PX * 1.4)
vy += (0.7 + 0.3 * e) * sweep * (0.85 - 0.45 * fan)
vy += 0.42 * pnoise(HC, W, 6, 4, 17) * sweep
# the whirls: a few where the eye looks, more round the rest of the sky
VORT = [(-0.55, 0.42, 0.16, 1), (0.62, 0.58, 0.12, -1), (-1.15, 0.3, 0.14, 1), (0.42, 0.33, 0.13, -1), (0.05, 0.42, 0.1, 1),
        (-0.3, 0.22, 0.09, -1)]
for i in range(6):
    VORT.append((rng.uniform(-math.pi, math.pi), rng.uniform(0.3, 1.1), rng.uniform(0.1, 0.22), 1 if rng.random() < 0.5 else -1))
for cx, cy, R, sense in VORT:
    rx = PX - cx * np.cos(PY) / max(0.2, math.cos(cy))
    rx = (rx + math.pi) % (2 * math.pi) - math.pi
    ry = PY - cy
    r = np.sqrt(rx * rx + ry * ry) + 1e-6
    w = 1.6 * np.exp(-(r / R) ** 2) * np.clip(r / (R * 0.3), 0, 1)
    vx += (-ry / r * sense + rx / r * 0.25) * w
    vy += (rx / r * sense + ry / r * 0.25) * w
# round the clouds: the strokes follow their edges
gy_, gx_ = np.gradient(cv2.GaussianBlur(cloud, (0, 0), 8 * S))
gn = np.sqrt(gx_ ** 2 + gy_ ** 2) + 1e-6
k = np.clip(gn / (0.004 / S), 0, 1) * 0.55
vx += gy_ / gn * k
vy += gx_ / gn * k
# the rings round the sun
rx = PX
ry = PY - SUN_EL
r = np.sqrt(rx * rx + ry * ry) + 1e-6
w = 0.9 * np.exp(-(r / 0.1) ** 2)
vx += -ry / r * w
vy += rx / r * w * 0.4
# (level by the horizon)
lev = np.exp(-(PY / 0.08) ** 2)
vx = vx * (1 - lev) + np.sign(vx + 1e-6) * np.sqrt(vx * vx + vy * vy) * lev
vy = vy * (1 - lev)
FLOW = np.arctan2(vy, vx).astype(np.float32)
del vx, vy, PX, gx_, gy_, gn, rx, ry, r, w, sweep, fan, lev, front, bank, cl, cl2, band_
COS = np.cos(FLOW)
SIN = np.sin(FLOW)

# ---- the ground the strokes are laid over: the colours, softened
canvas = pal(T + 0.03 * pnoise(HC, W, 60, 30, 5, 2))
canvas = cv2.GaussianBlur(canvas, (0, 0), 4 * S).astype(np.float32)
cloud_col = pal(np.clip(T + 0.2, 0, 1)) * 0.55 + np.array([255, 226, 168], np.float32) * 0.45
canvas = canvas * (1 - cloud[..., None] * 0.8) + cloud_col * cloud[..., None] * 0.8
del cloud_col


def strokes(n, lmin, lmax, wmin, wmax, focus, colour, step=2.0, bristles=(1, 3), alpha=1.0):
    """n strokes: placed (more where the eye looks), traced along the flow together, then drawn one by one."""
    # places
    f = rng.random(n) < focus
    X = rng.normal(0, 0.62, n)
    Y = np.abs(rng.normal(0, 0.34, n)) + 0.004
    azp = SUN_AZ + X / np.maximum(0.3, np.cos(Y))
    px = np.where(f, ((azp / (2 * math.pi) + 0.5) % 1.0) * W, rng.uniform(0, W, n))
    py = np.where(f, HY - Y / (math.pi / 2) * HY, HY - (rng.uniform(0, 1, n) ** 0.85) * HY)
    py = np.clip(py, 0, HY - 1)
    L = rng.uniform(lmin, lmax, n) * S
    K = int(lmax * S / step) + 1
    sgn = np.where(rng.random(n) < 0.5, 1.0, -1.0)
    P = np.zeros((K, n, 2), np.float32)
    x, y = px.copy(), py.copy()
    for k in range(K):
        P[k, :, 0] = x
        P[k, :, 1] = y
        yi = np.clip(y.astype(np.int64), 0, HC - 1)
        xi = (x.astype(np.int64)) % W
        c, s = COS[yi, xi], SIN[yi, xi]
        cel = np.maximum(0.15, np.cos((0.5 - (y + 0.5) / H) * math.pi))
        x = x + sgn * c * step / cel
        y = y - sgn * s * step
    nk = np.clip((L / step).astype(np.int64), 3, K)
    cols = colour(px, py)
    wid = rng.uniform(wmin, wmax, n) * S
    for i in range(n):
        q = P[: nk[i], i]
        q = q[q[:, 1] < HC - 2]
        if len(q) < 3:
            continue
        br = int(rng.integers(*bristles)) if bristles[1] > bristles[0] else bristles[0]
        d = np.gradient(q, axis=0)
        nn = np.stack([-d[:, 1], d[:, 0]], 1)
        nn /= np.linalg.norm(nn, axis=1, keepdims=True) + 1e-6
        taper = np.sin(np.linspace(0.25, math.pi - 0.25, len(q))) ** 0.5
        for b in range(br):
            off = ((b + 0.5) / br - 0.5) * wid[i]
            qq = q + nn * (off * taper)[:, None]
            bc = np.clip(cols[i] * rng.uniform(0.92, 1.08) + rng.normal(0, 6, 3), 0, 255)
            th = max(1, int(round(wid[i] / br)))
            for shift in (0.0, W, -W):
                q2 = qq.copy()
                q2[:, 0] += shift
                if q2[:, 0].max() < -4 or q2[:, 0].min() > W + 4:
                    continue
                if alpha >= 1.0:
                    cv2.polylines(canvas, [np.round(q2 * 4).astype(np.int32)], False, tuple(float(v) for v in bc), th, cv2.LINE_AA, shift=2)
                else:
                    # (a lighter touch: drawn on a copy of its own box and laid over)
                    x0, y0 = int(max(0, q2[:, 0].min() - 4)), int(max(0, q2[:, 1].min() - 4))
                    x1, y1 = int(min(W, q2[:, 0].max() + 5)), int(min(HC, q2[:, 1].max() + 5))
                    if x1 <= x0 or y1 <= y0:
                        continue
                    box = canvas[y0:y1, x0:x1]
                    tmp = box.copy()
                    q3 = q2 - np.array([x0, y0], np.float32)
                    cv2.polylines(tmp, [np.round(q3 * 4).astype(np.int32)], False, tuple(float(v) for v in bc), th, cv2.LINE_AA, shift=2)
                    box[:] = box * (1 - alpha) + tmp * alpha


def at(arr, px, py):
    return arr[np.clip(py.astype(np.int64), 0, HC - 1), px.astype(np.int64) % W]


def main_colour(jit, acc_p, acc_amt):
    def f(px, py):
        n = len(px)
        t = at(T, px, py) + rng.normal(0, jit, n)
        acc = rng.random(n) < acc_p
        t = t + np.where(acc, np.where(rng.random(n) < 0.5, 1, -1) * acc_amt * rng.uniform(0.6, 1.3, n), 0)
        c = pal(t)
        # (blue among the pink and violet: the reference's sky is never one colour in a place)
        blue = (rng.random(n) < 0.1 * np.clip(1.4 - at(T, px, py) * 1.6, 0, 1))[:, None]
        deep = rng.random((n, 1))
        bc = np.array([104, 122, 236], np.float32) * (1 - deep) + np.array([58, 62, 178], np.float32) * deep
        c = np.where(blue, bc * rng.uniform(0.8, 1.1, (n, 1)), c)
        # (in a cloud: lighter, warmer)
        cv = at(cloud, px, py)[:, None]
        c = c * (1 - cv * 0.55) + (pal(np.clip(at(T, px, py) + 0.22, 0, 1)) * 0.55 + np.array([255, 232, 210]) * 0.45) * cv * 0.55
        return c
    return f


def light_colour(px, py):
    n = len(px)
    t0 = at(T, px, py)
    r = rng.random(n)
    hi = np.where((t0 > 0.62)[:, None], np.where((r < 0.6)[:, None], [[255, 232, 160]], [[255, 186, 206]]),
                  np.where((t0 > 0.42)[:, None], np.where((r < 0.55)[:, None], [[255, 170, 214]], [[150, 176, 255]]),
                           np.where((r < 0.6)[:, None], [[132, 156, 250]], [[214, 132, 226]])))
    return hi * 0.66 + pal(t0) * 0.34


def dark_colour(px, py):
    t0 = at(T, px, py)
    return pal(np.clip(t0 - 0.22, 0, 1)) * 0.74


# the under-painting: broad, soft; then the main strokes, fine and many; then darks between them, then the light ones on top
# (a loaded brush, as the owner's picture is painted: each stroke a hand's width on the screen, its bristles showing in it)
strokes(int(16000 * S), 160, 420, 6, 10, 0.35, main_colour(0.025, 0.08, 0.12), step=3.0, bristles=(3, 5))
strokes(int(60000 * S), 120, 380, 3.0, 6.0, 0.6, main_colour(0.035, 0.14, 0.16), step=2.5, bristles=(2, 4))
strokes(int(26000 * S), 70, 240, 1.5, 3.0, 0.75, dark_colour, bristles=(1, 2))
strokes(int(50000 * S), 80, 260, 2.0, 4.0, 0.8, main_colour(0.04, 0.2, 0.2), bristles=(1, 3))
strokes(int(14000 * S), 40, 140, 1.2, 2.6, 0.85, light_colour, bristles=(1, 2))

# the clouds: short light strokes inside them, and their edge drawn round in a darker line, broken here and there
def in_cloud(n):
    xs_, ys_ = [], []
    while sum(len(v) for v in xs_) < n:
        px = rng.uniform(0, W, n * 4)
        py = HY - (rng.uniform(0, 1, n * 4) ** 0.85) * HY
        ok = at(cloud, px, py) > rng.uniform(0.25, 1.0, n * 4)
        xs_.append(px[ok])
        ys_.append(py[ok])
    return np.concatenate(xs_)[:n], np.concatenate(ys_)[:n]


def cloud_strokes(n):
    px, py = in_cloud(n)
    L = rng.uniform(40, 120, n) * S
    for i in range(n):
        x, y = px[i], py[i]
        # (along the flow, as the rest: the clouds are painted in the same strokes, lighter - not scribbled across them)
        aa = float(FLOW[int(min(max(y, 0), HC - 1)), int(x) % W]) + rng.normal(0, 0.08)
        t = float(at(T, np.array([x]), np.array([y]))[0])
        col = pal(min(1.0, t + 0.16 + rng.normal(0, 0.05))) * 0.68 + np.array([255, 228, 206]) * 0.32
        # (by the sun the clouds burn gold, as the owner's picture has them)
        col = col * (1 - t ** 3) + np.array([255, 206, 120]) * t ** 3
        # (and close to what is under them: a cloud lighter than the sky round it, not lines drawn on it)
        under = canvas[int(min(max(y, 0), HC - 1)), int(x) % W]
        col = (col * 0.6 + under * 0.4) * rng.uniform(0.94, 1.04)
        q = np.array([[x - math.cos(aa) * L[i] / 2, y + math.sin(aa) * L[i] / 2],
                      [x + rng.normal(0, 1.5), y + rng.normal(0, 1.5)],
                      [x + math.cos(aa) * L[i] / 2, y - math.sin(aa) * L[i] / 2]], np.float32)
        cv2.polylines(canvas, [np.round(q * 4).astype(np.int32)], False, tuple(float(v) for v in col),
                      max(1, int(round(rng.uniform(1.2, 3.0) * S))), cv2.LINE_AA, shift=2)


cloud_strokes(int(40000 * S))
m = (cloud > 0.42).astype(np.uint8)
cnts, _ = cv2.findContours(m, cv2.RETR_LIST, cv2.CHAIN_APPROX_NONE)
# (the clouds' edges no longer drawn round in a line: the owner's picture paints them, it doesn't outline them)
cnts = []
for c in cnts:
    if len(c) < 40 * S:
        continue
    c = c[:, 0, :].astype(np.float32)
    for rep in range(1):
        # (the outline in pieces: each a little off the edge, as a hand goes round twice)
        j = c + rng.normal(0, 0.8, c.shape)
        i0 = 0
        while i0 < len(j) - 6:
            ln = int(rng.uniform(20, 90) * S)
            seg = j[i0:i0 + ln]
            i0 += ln + int(rng.uniform(0, 40) * S)
            if len(seg) < 4:
                continue
            yy, xx = int(min(max(seg[:, 1].mean(), 0), HC - 1)), int(seg[:, 0].mean()) % W
            col = pal(max(0.0, float(T[yy, xx]) - 0.1)) * 0.86
            cv2.polylines(canvas, [np.round(seg * 4).astype(np.int32)], False, tuple(float(v) for v in col),
                          max(1, int(round(1.6 * S))), cv2.LINE_AA, shift=2)

# round the sun: short gold strokes in rings, white nearest it
nS = int(14000 * S)
rr = np.abs(rng.normal(0, 0.08, nS)) + 0.004
a = rng.uniform(0, math.pi, nS)
Xs = np.cos(a) * rr * np.where(rng.random(nS) < 0.5, 1.0, -1.0)
Ys = SUN_EL + np.sin(a) * rr * 0.75
keep = Ys > 0.002
for i in np.nonzero(keep)[0]:
    px = sunPX + Xs[i] / math.cos(Ys[i]) / (2 * math.pi) * W
    py = HY - Ys[i] / (math.pi / 2) * HY
    kk = math.exp(-(rr[i] / 0.04) ** 2)
    col = pal(0.86 + 0.14 * kk + rng.normal(0, 0.025))
    yi, xi = int(min(max(py, 0), HC - 1)), int(px) % W
    aa = float(FLOW[yi, xi]) * 0.25
    L = rng.uniform(20, 70) * S
    q = np.array([[px - math.cos(aa) * L / 2, py + math.sin(aa) * L / 2], [px, py + rng.normal(0, 1.2)],
                  [px + math.cos(aa) * L / 2, py - math.sin(aa) * L / 2]], np.float32)
    cv2.polylines(canvas, [np.round(q * 4).astype(np.int32)], False, tuple(float(v) for v in col), max(1, int(rng.uniform(1.5, 3.5) * S)),
                  cv2.LINE_AA, shift=2)

canvas = np.clip(canvas, 0, 255)
sky = canvas[:HY].astype(np.uint8)
os.makedirs(outdir, exist_ok=True)
# (the fine strokes cost bytes: at 76 the full-size sky is the size the old, coarser one was - 3.7 MB - and looks the same on the
# screen; the phone's half-size one at 84)
Image.fromarray(sky).save(os.path.join(outdir, 'sky.webp'), quality=76, method=6)
Image.fromarray(sky).resize((W // 2, H // 4), Image.LANCZOS).save(os.path.join(outdir, 'sky_2k.webp'), quality=84, method=6)
# the whole sphere, small, for the light from every side: below the horizon the painted part mirrored, darker and violet
top = cv2.resize(canvas[:HY], (1024, 256), interpolation=cv2.INTER_AREA)
below = np.flip(top, axis=0) * 0.6 + np.array([40, 16, 50], np.float32) * 0.3
env = np.concatenate([top, below], 0)
Image.fromarray(np.clip(env, 0, 255).astype(np.uint8)).save(os.path.join(outdir, 'sky_env.webp'), quality=88, method=6)
if len(sys.argv) > 3:
    # a preview of what the camera sees down the boulevard
    x0 = int(((SUN_AZ - 0.75) / (2 * math.pi) + 0.5) * W)
    x1 = int(((SUN_AZ + 0.75) / (2 * math.pi) + 0.5) * W)
    y0 = int(HY - 0.7 / (math.pi / 2) * HY)
    Image.fromarray(canvas[y0:HY + 10, x0:x1].astype(np.uint8)).save(sys.argv[3])
print('sky', outdir, W, HY)
