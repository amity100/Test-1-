# The street trial's sky (scribble-city/street): an evening sky painted stroke by stroke, as in the owner's reference picture -
# long strokes laid level like the evening's streaks of cloud, curling only here and there, pink beside blue beside gold, deep blue overhead, magenta and rose lower down, and the sun setting at the
# end of the boulevard with the strokes going round it in gold. Written to an equirectangular picture as three.js reads one (top
# row the zenith; u = atan2(z, x) / 2pi + 0.5, so the boulevard's far end, -z, is a quarter of the way across). Only the half above
# the horizon is kept at full size (rows from the zenith down to the horizon: street/js/render/sky.js reads it so) - the strokes
# twice as sharp for the same memory; the light from every side gets its own small whole picture. All of it made here, by this
# script: nothing taken from elsewhere.
#   python paint_sky.py <out dir> [width] [preview.png]
#     writes sky.webp (width x width/4), sky_2k.webp (half that), sky_env.webp (1024 x 512, the whole sphere)
import sys, os, math
import numpy as np
import cv2
from PIL import Image

outdir = sys.argv[1]
W = int(sys.argv[2]) if len(sys.argv) > 2 else 8192
H = W // 2
S = W / 4096
# (the canvas: the sky from the zenith to a little under the horizon; the fields the strokes follow, at most 4096 across)
HC = int(H * 0.53)
FS = max(1, W // 4096)
FW, FH = W // FS, HC // FS
rng = np.random.default_rng(23)

# the sun: just over the horizon, down the boulevard and a little to the sea's side (render: SUN_DIR in street/js/render/look.js)
SUN = np.array([0.13, 0.065, -1.0]); SUN /= np.linalg.norm(SUN)
SUN_AZ = math.atan2(SUN[2], SUN[0])
SUN_EL = math.asin(SUN[1])

# the painter's colours, from the night overhead to the sun itself (sRGB)
# (deeper and stronger than a pastel: the reference's night overhead is near ink, its magenta and its orange are pure)
STOPS = [
    (0.00, (14, 14, 62)), (0.12, (28, 34, 118)), (0.24, (62, 48, 156)), (0.36, (118, 52, 170)), (0.48, (184, 54, 162)),
    (0.58, (232, 66, 142)), (0.67, (248, 102, 138)), (0.75, (252, 128, 98)), (0.82, (253, 146, 66)), (0.89, (255, 180, 70)),
    (0.95, (255, 218, 112)), (1.00, (255, 244, 200)),
]
ST_T = np.array([s[0] for s in STOPS], np.float32)
ST_C = np.array([s[1] for s in STOPS], np.float32)

def pal(t):
    t = np.clip(np.asarray(t, np.float32), 0, 1)
    return np.stack([np.interp(t, ST_T, ST_C[:, k]) for k in range(3)], -1)

# ---- where every pixel of the fields looks
ys, xs = np.mgrid[0:FH, 0:FW].astype(np.float32)
el = (0.5 - (ys * FS + 0.5) / H) * math.pi
az = ((xs * FS + 0.5) / W - 0.5) * 2 * math.pi
dx = np.cos(el) * np.cos(az); dz = np.cos(el) * np.sin(az); dy = np.sin(el)
cosSun = np.clip(dx * SUN[0] + dy * SUN[1] + dz * SUN[2], -1, 1)
ang = np.arccos(cosSun)
# (the angle round the sky from the sun's side, -pi..pi)
daz = (az - SUN_AZ + math.pi) % (2 * math.pi) - math.pi
# a plane laid over the sky round the sun: X along the horizon, Y up (radians); far round the back it is only an index
PX = daz * np.cos(el)
PY = el

def tile_noise(seed, n=256, blur=1.0):
    g = np.random.default_rng(seed).random((n, n)).astype(np.float32)
    big = cv2.GaussianBlur(np.tile(g, (3, 3)), (0, 0), blur)[n:2 * n, n:2 * n]
    big = (big - big.mean()) / (big.std() + 1e-6)
    return np.pad(big, 1, mode='wrap')

NT = [tile_noise(300 + k) for k in range(5)]

def fbm(u, v, octaves=4):
    # (u, v in tiles: the noise repeats every 1; sampled with wrap)
    acc = np.zeros(u.shape, np.float32); amp = 1.0; tot = 0.0
    for k in range(octaves):
        f = 2.0 ** k
        mx = ((u * f * 256) % 256 + 1).astype(np.float32)
        my = ((v * f * 256) % 256 + 1).astype(np.float32)
        acc += cv2.remap(NT[k], mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP) * amp
        tot += amp; amp *= 0.5
    return acc / tot

# ---- the colour each place of the sky is painted in: an index into the colours above
e = np.clip(el / (math.pi / 2), 0, 1)
front = np.cos(daz) * 0.5 + 0.5
T = 0.65 - 0.66 * e ** 0.62 + 0.05 * (front - 0.5)
T += 0.34 * np.exp(-(ang / 0.065) ** 2) + 0.12 * np.exp(-(ang / 0.2) ** 2) + 0.05 * np.exp(-(ang / 0.7) ** 2)
# masses of colour, as the painter blocks them in: a rose bank here, a violet one there (fewer right by the sun)
mass = fbm((az / (2 * math.pi)) * 3.0, e * 1.1 + 0.3, 3)
T += 0.1 * mass * (1 - np.exp(-(ang / 0.14) ** 2)) * (0.4 + 0.6 * np.clip(1 - e * 1.2, 0, 1))
T = np.clip(T, 0, 1).astype(np.float32)

# ---- the way the strokes go: level by the horizon, round in swirls higher up, round the sun in rings
vx = np.ones_like(PX) * 1.5
vy = np.zeros_like(PX)
# (the level strokes of the horizon)
lev = 1.2 * np.exp(-(PY / 0.07) ** 2)
vx += lev
# a gentle wave over the whole sky
wv = 0.35 * np.sin(PX * 5.0 + PY * 3.0) + 0.2 * np.sin(PX * 11.0 - PY * 7.0)
vy += wv * np.clip(PY / 0.1, 0, 1)
# the swirls: a few where the eye looks, down the boulevard, and more round the rest of the sky
VORT = [(-0.48, 0.34, 0.15, 1), (0.36, 0.42, 0.17, -1), (-0.06, 0.55, 0.13, 1), (0.78, 0.24, 0.13, 1), (-0.9, 0.2, 0.14, -1),
        (0.12, 0.26, 0.09, -1), (-0.25, 0.18, 0.08, 1), (0.6, 0.6, 0.15, 1), (-0.7, 0.62, 0.16, 1)]
VORT = VORT[:4]
for i in range(5):
    VORT.append((rng.uniform(-math.pi, math.pi), rng.uniform(0.25, 1.1), rng.uniform(0.12, 0.24), 1 if rng.random() < 0.5 else -1))
for cx, cy, R, sense in VORT:
    rx = PX - cx * np.cos(PY) / max(0.2, math.cos(cy)); ry = PY - cy
    r = np.sqrt(rx * rx + ry * ry) + 1e-6
    # (a spiral, not rings: a little outward with the turning; and the turning weaker right at the heart)
    w = 1.15 * np.exp(-(r / R) ** 2) * (0.35 + 0.65 * np.clip(r / (R * 0.45), 0, 1))
    vx += (-ry / r * sense + rx / r * 0.4) * w
    vy += (rx / r * sense + ry / r * 0.4) * w
# the rings round the sun
rx = PX; ry = PY - SUN_EL
r = np.sqrt(rx * rx + ry * ry) + 1e-6
w = 2.0 * np.exp(-(r / 0.13) ** 2)
vx += -ry / r * w
vy += rx / r * w
# (and a little turbulence)
n1 = fbm(az / (2 * math.pi) * 6.0, e * 3.0, 3)
gy_, gx_ = np.gradient(cv2.GaussianBlur(n1, (0, 0), 6 * S / FS))
cn = np.sqrt(gx_ ** 2 + gy_ ** 2) + 1e-6
vx += gy_ / cn * 0.35
vy += -gx_ / cn * 0.35
# (the image's y runs down; the strokes' angle is measured up from the right)
FLOW = np.arctan2(vy, vx).astype(np.float32)

# ---- the ground the strokes are laid over
canvas = pal(T + 0.03 * fbm(az / (2 * math.pi) * 24, e * 12, 2)).astype(np.float32)
if FS > 1:
    canvas = cv2.resize(canvas, (W, HC), interpolation=cv2.INTER_LINEAR)
canvas = cv2.GaussianBlur(canvas, (0, 0), 2.0 * S).astype(np.float32)

def stroke(px, py, length, width, col, bristles, step=3.0):
    pts = []
    x, y = px, py
    sgn = 1 if rng.random() < 0.5 else -1
    for i in range(int(length / step)):
        yy = int(min(max(y, 0), HC - 1)) // FS; xx = int(x % W) // FS
        if y < 0 or y > H * 0.52:
            break
        a = float(FLOW[min(yy, FH - 1), min(xx, FW - 1)]) + rng.normal(0, 0.015)
        cel = max(0.12, math.cos((0.5 - (y + 0.5) / H) * math.pi))
        x += sgn * math.cos(a) * step / cel
        y -= sgn * math.sin(a) * step
        pts.append((x, y))
    if len(pts) < 3:
        return
    P = np.array(pts, np.float32)
    d = np.gradient(P, axis=0)
    n = np.stack([-d[:, 1], d[:, 0]], 1)
    n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-6
    taper = np.sin(np.linspace(0.2, math.pi - 0.2, len(P))) ** 0.6
    for b in range(bristles):
        off = (b / max(1, bristles - 1) - 0.5) * width
        q = P + n * (off * taper)[:, None]
        bc = np.clip(col * rng.uniform(0.86, 1.1) + rng.normal(0, 11, 3), 0, 255)
        thick = max(1, int(round(width / bristles * rng.uniform(1.0, 1.7))))
        for shift in (0, W, -W):
            qq = q.copy(); qq[:, 0] += shift
            if qq[:, 0].max() < 0 or qq[:, 0].min() > W:
                continue
            cv2.polylines(canvas, [np.round(qq * 4).astype(np.int32)], False, tuple(float(v) for v in bc), thick, cv2.LINE_AA, shift=2)

HY = H / 2
# (where the eye looks: down the boulevard, the first 40 degrees up; strokes placed there more densely)
def place_point(focus):
    if rng.random() < focus:
        X = rng.normal(0, 0.55)
        Y = abs(rng.normal(0, 0.32)) + 0.005
        azp = SUN_AZ + X / max(0.3, math.cos(Y))
        px = ((azp / (2 * math.pi) + 0.5) % 1.0) * W
        py = HY - Y / (math.pi / 2) * HY
    else:
        px = rng.uniform(0, W)
        py = HY - (rng.uniform(0, 1) ** 0.8) * HY
    return px, py

def tAt(px, py):
    return float(T[min(int(min(max(py, 0), HC - 1)) // FS, FH - 1), min(int(px % W) // FS, FW - 1)])

def pass_(n, lmin, lmax, wmin, wmax, jit, acc_p, acc_amt, focus, brist=(4, 8)):
    for i in range(int(n)):
        px, py = place_point(focus)
        t = tAt(px, py) + rng.normal(0, jit)
        if rng.random() < acc_p:
            # a stroke of a colour beside it on the wheel: blue among the rose, rose among the blue, gold among the violet
            t += (acc_amt if rng.random() < 0.5 else -acc_amt) * rng.uniform(0.6, 1.2)
        col = pal(t)
        stroke(px, py, rng.uniform(lmin, lmax) * S, rng.uniform(wmin, wmax) * S, col, int(rng.integers(*brist)))

# big strokes over everything; then smaller and denser where the eye looks; then the light ones on top
pass_(4200 * S, 140, 340, 16, 28, 0.03, 0.12, 0.18, 0.35)
pass_(16000 * S, 60, 180, 8, 15, 0.05, 0.3, 0.22, 0.6)
pass_(26000 * S, 30, 95, 4, 8, 0.06, 0.35, 0.25, 0.8, (3, 6))
# the highlights: pale gold, light rose, a little sky blue - short, on top, where the eye looks
for i in range(int(1600 * S)):
    px, py = place_point(0.9)
    t0 = tAt(px, py)
    r = rng.random()
    if t0 > 0.6:
        col = np.array([255, 230, 150], np.float32) if r < 0.5 else np.array([255, 180, 205], np.float32)
    elif t0 > 0.4:
        col = np.array([255, 160, 200], np.float32) if r < 0.6 else np.array([140, 170, 255], np.float32)
    else:
        col = np.array([120, 150, 245], np.float32) if r < 0.6 else np.array([220, 120, 210], np.float32)
    col = col * 0.35 + pal(t0) * 0.65
    stroke(px, py, rng.uniform(16, 55) * S, rng.uniform(2.5, 5) * S, col, int(rng.integers(2, 4)))

# round the sun: rings of short gold strokes, white nearest it
sunPX = (SUN_AZ / (2 * math.pi) + 0.5) * W
sunPY = HY - SUN_EL / (math.pi / 2) * HY
for i in range(int(5000 * S)):
    rr = abs(rng.normal(0, 0.06)) + 0.004
    a = rng.uniform(0, math.pi)
    X = math.cos(a) * rr * (1.0 if rng.random() < 0.5 else -1.0)
    Y = SUN_EL + math.sin(a) * rr * 0.75
    if Y < 0.002:
        continue
    px = sunPX + X / math.cos(Y) / (2 * math.pi) * W
    py = HY - Y / (math.pi / 2) * HY
    k = math.exp(-(rr / 0.04) ** 2)
    col = pal(0.86 + 0.14 * k + rng.normal(0, 0.03))
    stroke(px, py, rng.uniform(20, 70) * S, rng.uniform(3, 7) * S, col, int(rng.integers(3, 5)))

canvas = np.clip(canvas, 0, 255)
sky = canvas[: H // 2].astype(np.uint8)
os.makedirs(outdir, exist_ok=True)
Image.fromarray(sky).save(os.path.join(outdir, 'sky.webp'), quality=90, method=6)
Image.fromarray(sky).resize((W // 2, H // 4), Image.LANCZOS).save(os.path.join(outdir, 'sky_2k.webp'), quality=88, method=6)
# the whole sphere, small, for the light from every side: the part below the horizon the painted part mirrored, darker and violet
top = cv2.resize(canvas[: H // 2], (1024, 256), interpolation=cv2.INTER_AREA)
below = np.flip(top, axis=0) * 0.6 + np.array([40, 16, 50], np.float32) * 0.3
env = np.concatenate([top, below], 0)
Image.fromarray(np.clip(env, 0, 255).astype(np.uint8)).save(os.path.join(outdir, 'sky_env.webp'), quality=88, method=6)
if len(sys.argv) > 3:
    # a preview of what the camera sees down the boulevard
    x0 = int(((SUN_AZ - 0.75) / (2 * math.pi) + 0.5) * W); x1 = int(((SUN_AZ + 0.75) / (2 * math.pi) + 0.5) * W)
    y0 = int(HY - 0.7 / (math.pi / 2) * HY)
    Image.fromarray(canvas[y0:H // 2 + 10, x0:x1].astype(np.uint8)).save(sys.argv[3])
print('sky', outdir, W, H // 2)
