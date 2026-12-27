# The street trial's sky (scribble-city/street): an evening sky painted stroke by stroke - violet at the top going to magenta, coral
# and gold at the horizon where the sun sets at the end of the boulevard, swirls above, banks of cloud low down lit on their edges.
# Written to an equirectangular picture as three.js reads one (top row the zenith; u = atan2(z, x) / 2pi + 0.5, so the boulevard's
# far end, -z, is a quarter of the way across). All of it made here, by this script: nothing taken from elsewhere.
#   python paint_sky.py <out.webp> [width]
import sys, math
import numpy as np
import cv2

out = sys.argv[1]
W = int(sys.argv[2]) if len(sys.argv) > 2 else 4096
H = W // 2
rng = np.random.default_rng(7)

# the sun: just over the horizon, down the boulevard and a little to the sea's side (render: SUN in street/js/sky.js)
SUN = np.array([0.13, 0.065, -1.0]); SUN /= np.linalg.norm(SUN)

def lin(c):
    return np.array(c, np.float32)

ZEN = lin([0.16, 0.12, 0.42])
HIGH = lin([0.42, 0.22, 0.66])
MID = lin([0.95, 0.4, 0.62])
LOW = lin([1.0, 0.55, 0.42])
HOR = lin([1.0, 0.74, 0.4])
GOLD = lin([1.0, 0.9, 0.58])
BACK = lin([0.66, 0.34, 0.7])

ys, xs = np.mgrid[0:H, 0:W].astype(np.float32)
u = (xs + 0.5) / W
v = 1.0 - (ys + 0.5) / H           # 1 at the top
el = (v - 0.5) * math.pi            # elevation, radians
az = (u - 0.5) * 2 * math.pi        # atan2(z, x)
dx = np.cos(el) * np.cos(az); dz = np.cos(el) * np.sin(az); dy = np.sin(el)
cosSun = dx * SUN[0] + dy * SUN[1] + dz * SUN[2]
# how much the sun's side of the sky this is (1 facing it, 0 behind)
side = np.clip(np.cos(az - math.atan2(SUN[2], SUN[0])) * 0.5 + 0.5, 0, 1) ** 1.6
e = np.clip(el / (math.pi / 2), 0, 1)

def ramp(t, stops):
    t = np.clip(t, 0, 1)
    res = np.zeros(t.shape + (3,), np.float32)
    for i in range(len(stops) - 1):
        a, ca = stops[i]; b, cb = stops[i + 1]
        m = (t >= a) & (t <= b)
        k = ((t - a) / (b - a))[..., None]
        res = np.where(m[..., None], ca * (1 - k) + cb * k, res)
    return res

# the ground of the painting: the gradient the strokes are laid over (and take their colours from)
t = e ** 0.75
front = ramp(t, [(0, HOR), (0.2, LOW), (0.46, MID), (0.76, HIGH), (1, ZEN)])
behind = ramp(t, [(0, lin([0.98, 0.56, 0.6])), (0.2, lin([0.84, 0.4, 0.66])), (0.5, BACK), (1, ZEN)])
base = front * side[..., None] + behind * (1 - side[..., None])
glow = np.clip((cosSun - 0.35) / 0.65, 0, 1) ** 2.0
base = base * (1 - glow[..., None] * 0.7) + GOLD * glow[..., None] * 0.7
# ---- the clouds: a layer of them overhead, seen from below. Each direction meets the layer at p = (x, z) / (y + 0.05): clouds far
# off crowd toward the horizon, flattened, as they do. Their shapes from noise on that plane; the edges that face the sun lit
# gold and rose, the rest violet in shade
def noise_tex(seed, n=512):
    # (blurred as a tile: three by three, the middle kept; then a border of one wrapped round, for the lookups at its edge)
    g = np.random.default_rng(seed).random((n, n)).astype(np.float32)
    big = cv2.GaussianBlur(np.tile(g, (3, 3)), (0, 0), 1.2)[n:2 * n, n:2 * n]
    return np.pad(big, 1, mode='wrap')

NT = [noise_tex(100 + k) for k in range(6)]

def fbm(px, pz, octaves=5, stretch=1.0):
    acc = np.zeros(px.shape, np.float32)
    amp, tot = 1.0, 0.0
    for k in range(octaves):
        f = 2.0 ** k
        mx = ((px * f * stretch) % 512 + 1).astype(np.float32)
        mz = ((pz * f) % 512 + 1).astype(np.float32)
        acc += cv2.remap(NT[k], mx, mz, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE) * amp
        tot += amp
        amp *= 0.52
    return acc / tot

up = np.maximum(dy, 0.0)
cpx = dx / (up + 0.05) * 4.0 + 40.0
cpz = dz / (up + 0.05) * 4.0 + 70.0
n1 = fbm(cpx, cpz)
dens = np.clip((n1 - 0.47) / 0.11, 0, 1) ** 1.2
# (fewer straight overhead; none right at the horizon, where they melt into the glow)
dens *= np.clip((e - 0.012) / 0.05, 0, 1) * (1 - np.clip((e - 0.55) / 0.35, 0, 1) * 0.85)
# high streaks of cirrus, drawn out along one way
n2 = fbm(cpx * 0.5 + 300.0, cpz * 0.5, 4, stretch=0.18)
streak = np.clip((n2 - 0.55) / 0.1, 0, 1) * np.clip((e - 0.15) / 0.2, 0, 1) * 0.55
# the lit edges: where the cloud thins toward the sun
sunAz = math.atan2(SUN[2], SUN[0])
sx, sz = math.cos(sunAz) * 0.35, math.sin(sunAz) * 0.35
n1s = fbm(cpx + sx, cpz + sz)
dens_s = np.clip((n1s - 0.47) / 0.11, 0, 1) ** 1.2
edge = np.clip((dens - dens_s) * 2.2 + 0.15, 0, 1)
near = np.clip((cosSun + 0.2) / 1.2, 0, 1) ** 2
shade = lin([0.46, 0.24, 0.58]) * (0.85 + 0.15 * (1 - e[..., None]))
litFar = lin([1.0, 0.5, 0.66])
litNear = lin([1.0, 0.72, 0.42])
lit = litFar * (1 - near[..., None]) + litNear * near[..., None]
rimc = lin([1.0, 0.93, 0.72])
cl = shade * (1 - edge[..., None]) + lit * edge[..., None]
cl = cl + (rimc - cl) * (np.clip(edge - 0.6, 0, 1) / 0.4 * near)[..., None] * 0.8
base = base * (1 - dens[..., None] * 0.92) + cl * dens[..., None] * 0.92
sc_ = lin([1.0, 0.7, 0.8]) * (1 - near[..., None]) + lin([1.0, 0.85, 0.6]) * near[..., None]
base = base * (1 - streak[..., None]) + (base * 0.5 + sc_ * 0.5) * streak[..., None]
DENS = dens
if len(sys.argv) > 3:
    print('n1', float(n1.min()), float(n1.mean()), float(n1.max()), 'dens>0.5', float((dens > 0.5).mean()), 'edge', float(edge.mean()))

# below the horizon (only ever seen in a mirror): the same, deeper
below = el < 0
mirror = np.flip(base, axis=0)
base = np.where(below[..., None], mirror * 0.55 + lin([0.2, 0.08, 0.2]) * 0.2, base)

canvas = (np.clip(base, 0, 1) * 255).astype(np.uint8)
if len(sys.argv) > 3:
    from PIL import Image as _I
    _I.fromarray(canvas).resize((1024, 512)).save(sys.argv[3])
canvas = cv2.cvtColor(canvas, cv2.COLOR_RGB2BGR)
baseB = canvas.copy()

# the flow the strokes follow: level near the horizon, gently waving higher up, and round the clouds along their outlines
Dsm = cv2.GaussianBlur(DENS, (0, 0), 6)
gy, gx = np.gradient(Dsm)
gmag = np.sqrt(gx * gx + gy * gy)
# (the outline's way: across the gradient; turned so it never runs against the level flow)
ox, oy = -gy, gx
flip = np.where(ox < 0, -1.0, 1.0)
ox, oy = ox * flip, oy * flip
wk = np.clip(gmag / 0.01, 0, 1) * 0.6
FLOWA = np.arctan2(-oy * wk, (1 - wk) + ox * wk).astype(np.float32)

def flow(pu, pe):
    a = 0.1 * math.sin(pu * 2 * math.pi * 3 + pe * 9.0) + 0.06 * math.sin(pu * 2 * math.pi * 7 - pe * 15.0)
    a *= min(1.0, pe * 3.0)
    px = int(pu * W) % W
    py = min(max(int((1.0 - pe) * H / 2), 0), H - 1)
    return a + float(FLOWA[py, px])

def sample(px, py):
    px = int(px) % W; py = min(max(int(py), 0), H - 1)
    return baseB[py, px].astype(np.float32)

def jitter(col, amt, accent=None):
    c = col.copy()
    c += rng.normal(0, amt, 3) * 255
    if accent is not None:
        c = c * 0.45 + accent * 0.55
    return np.clip(c, 0, 255)

def stroke(px, py, length, width, col, bristles, step=3.0, wobble=0.25):
    pts = []
    x, y = px, py
    dirx = 1 if rng.random() < 0.5 else -1
    for i in range(int(length / step)):
        pe = 1.0 - y / (H / 2)
        if pe < -0.05 or pe > 1.0:
            break
        a = flow((x % W) / W, max(0.0, pe)) + rng.normal(0, 0.02)
        stretch = 1.0 / max(0.25, math.cos(max(0.0, pe) * math.pi / 2))
        x += dirx * math.cos(a) * step * stretch
        y -= dirx * math.sin(a) * step
        pts.append((x, y))
    if len(pts) < 3:
        return
    P = np.array(pts, np.float32)
    # the normal of the path, for laying the bristles side by side
    d = np.gradient(P, axis=0)
    n = np.stack([-d[:, 1], d[:, 0]], 1)
    n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-6
    taper = np.sin(np.linspace(0.15, math.pi - 0.15, len(P))) ** 0.5
    for b in range(bristles):
        off = (b / max(1, bristles - 1) - 0.5) * width
        q = P + n * (off * taper)[:, None]
        bc = jitter(col, 0.025)
        thick = max(1, int(round(width / bristles * rng.uniform(0.9, 1.6))))
        for shift in (0, W, -W):
            qq = q.copy(); qq[:, 0] += shift
            if qq[:, 0].max() < 0 or qq[:, 0].min() > W:
                continue
            cv2.polylines(canvas, [np.round(qq * 4).astype(np.int32)], False, tuple(float(x) for x in bc), thick, cv2.LINE_AA, shift=2)

horizonY = H / 2

# (where a cloud's outline is, the strokes are short: long ones would smear the cloud away)
EDGEK = np.clip(gmag / 0.006, 0, 1)
EDGE_PTS = np.argwhere(cv2.dilate((EDGEK > 0.25).astype(np.uint8), np.ones((3, 3), np.uint8)) > 0)

def place(n, emin, emax, lmin, lmax, wmin, wmax, accent_p=0.12, amt=0.05, edges=False):
    for i in range(n):
        if edges:
            py, px = EDGE_PTS[rng.integers(0, len(EDGE_PTS))]
            py, px = float(py) + rng.uniform(-0.5, 0.5), float(px) + rng.uniform(-0.5, 0.5)
            pe = 1.0 - py / horizonY
            if pe < emin or pe > emax:
                continue
        else:
            pe = rng.uniform(emin, emax) ** 1.0
            py = horizonY - pe * horizonY
            px = rng.uniform(0, W)
        ek = float(EDGEK[min(max(int(py), 0), H - 1), int(px) % W])
        col = sample(px, py)
        acc = None
        r = rng.random()
        if r < accent_p:
            # a stroke of a neighbouring colour: violet in the warm, rose and gold in the cool - what makes it read as paint
            warm = col[2] > col[0] * 1.15  # BGR: red over blue
            if warm:
                acc = np.array([170, 60, 240], np.float32) if rng.random() < 0.6 else np.array([80, 190, 255], np.float32)  # magenta, gold
            else:
                acc = np.array([220, 90, 80], np.float32) if rng.random() < 0.5 else np.array([200, 120, 245], np.float32)  # blue, rose-violet
        c = jitter(col, amt, acc)
        stroke(px, py, rng.uniform(lmin, lmax) * (1 - 0.8 * ek), rng.uniform(wmin, wmax) * (1 - 0.4 * ek), c, int(rng.integers(3, 7)))

s = W / 4096
# big strokes first, the whole sky; then smaller, then the fine ones near the horizon where the eye looks most
# (each pass laid on thinly over what was there: the clouds' shapes show through the strokes)
def thin(before, k):
    global canvas
    canvas = cv2.addWeighted(before, 1 - k, canvas, k, 0)

c0 = canvas.copy()
place(int(2600 * s), 0.0, 1.0, 90 * s, 220 * s, 9 * s, 18 * s, 0.06, 0.03)
thin(c0, 0.55)
c0 = canvas.copy()
place(int(9000 * s), 0.0, 0.85, 40 * s, 140 * s, 5 * s, 11 * s, 0.09, 0.04)
thin(c0, 0.7)
place(int(12000 * s), 0.0, 0.4, 25 * s, 90 * s, 3 * s, 7 * s, 0.1, 0.04)
# the clouds' outlines, drawn again with small strokes: the lit edges crisp, as a painter lays them last
place(int(24000 * s), 0.0, 0.9, 12 * s, 45 * s, 2.5 * s, 6 * s, 0.05, 0.025, edges=True)

# low banks of cloud, lit gold and rose on the side the sun is, violet beneath
for i in range(0):
    cu = rng.uniform(0, 1)
    ce = rng.uniform(0.02, 0.2) ** 1.2
    wid = rng.uniform(0.04, 0.16)
    thick = rng.uniform(0.012, 0.04)
    for j in range(int(rng.integers(60, 160))):
        pu = cu + rng.normal(0, wid / 2.2)
        pe = ce + abs(rng.normal(0, thick)) * (1 if rng.random() < 0.7 else -0.5)
        px = (pu % 1.0) * W; py = horizonY - pe * horizonY
        top = (pe - ce) / max(1e-4, thick)
        dirv = np.array([math.cos((pu - 0.5) * 2 * math.pi) * math.cos(pe * math.pi / 2), math.sin(pe * math.pi / 2), math.sin((pu - 0.5) * 2 * math.pi) * math.cos(pe * math.pi / 2)])
        lit = max(0.0, float(dirv @ SUN)) ** 3
        body = np.array([140, 50, 150], np.float32) * (1 - lit) + np.array([150, 90, 245], np.float32) * lit
        rim = np.array([170, 120, 255], np.float32) * (1 - lit) + np.array([110, 210, 255], np.float32) * lit
        c = body * (1 - min(1, max(0, top)) * 0.6) + rim * min(1, max(0, top)) * 0.6
        stroke(px, py, rng.uniform(40, 160) * s, rng.uniform(4, 10) * s, jitter(c, 0.04), int(rng.integers(3, 6)), wobble=0.1)

# round the sun: short warm strokes, brightest nearest it
sunU = (math.atan2(SUN[2], SUN[0]) / (2 * math.pi) + 0.5); sunE = math.asin(SUN[1]) / (math.pi / 2)
for i in range(int(2600 * s)):
    rr = abs(rng.normal(0, 0.07))
    ang = rng.uniform(0, 2 * math.pi)
    pu = sunU + math.cos(ang) * rr * 0.5; pe = sunE + math.sin(ang) * rr * 1.2
    if pe < -0.01:
        continue
    px = (pu % 1.0) * W; py = horizonY - pe * horizonY
    k = max(0.0, 1 - rr / 0.2)
    c = np.array([100, 150, 255], np.float32) * (1 - k) + np.array([170, 235, 255], np.float32) * k
    stroke(px, py, rng.uniform(20, 90) * s, rng.uniform(3, 7) * s, jitter(c, 0.03), int(rng.integers(3, 5)))

# the part below the horizon again from the painted part above, so the sea's mirror is painted too
top = canvas[: H // 2].copy()
canvas[H // 2:] = (np.flip(top, axis=0).astype(np.float32) * 0.62 + np.array([40, 18, 40], np.float32) * 0.25).astype(np.uint8)
rgb = cv2.cvtColor(canvas, cv2.COLOR_BGR2RGB)
from PIL import Image
Image.fromarray(rgb).save(out, quality=88, method=6)
print("sky", out, W, H)
