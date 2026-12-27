# The street trial's surfaces (scribble-city/street/tex): asphalt with its puddles, the sidewalk's stone tiles, the promenade's, grass,
# sand, the sea's waves, a brush's strokes laid over every painted wall, and the windows' rooms. Every one tiles (made periodic in
# frequency space), every one made here from noise and arithmetic: nothing taken from elsewhere.
#   python paint_textures.py <out dir>
import sys, os, math
import numpy as np
from PIL import Image

out = sys.argv[1]
os.makedirs(out, exist_ok=True)
rng = np.random.default_rng(11)

def band(n, lo, hi, seed=None, aniso=(1.0, 1.0), ch=1):
    # periodic noise with its energy between wavelengths n/lo .. n/hi pixels (lo < hi in cycles per picture)
    r = np.random.default_rng(seed) if seed is not None else rng
    f = np.fft.fftfreq(n) * n
    fx, fy = np.meshgrid(f * aniso[0], f * aniso[1])
    rad = np.sqrt(fx * fx + fy * fy)
    m = np.exp(-((np.log(rad + 1e-6) - np.log(math.sqrt(lo * hi))) ** 2) / (2 * (0.35 * math.log(hi / lo + 1.0) + 0.3) ** 2))
    m[0, 0] = 0
    res = []
    for c in range(ch):
        w = r.normal(size=(n, n))
        z = np.real(np.fft.ifft2(np.fft.fft2(w) * m))
        z = (z - z.mean()) / (z.std() + 1e-9)
        res.append(z)
    return res[0] if ch == 1 else np.stack(res, -1)

def smooth(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)

def save(name, a, mode='RGB', q=90):
    a = np.clip(a, 0, 1)
    im = Image.fromarray((a * 255 + 0.5).astype(np.uint8), mode)
    p = os.path.join(out, name)
    if name.endswith('.jpg'):
        im.save(p, quality=q, optimize=True)
    else:
        im.save(p, optimize=True)
    print(name, im.size, os.path.getsize(p) // 1024, 'KB')

def normal_from(h, k):
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5 * k
    gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 0.5 * k
    n = np.stack([-gx, gy, np.ones_like(h)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return n * 0.5 + 0.5

def lerp(a, b, t):
    return a + (b - a) * t

# ---------------------------------------------------------------- asphalt: 1024 px = 8 m
N = 1024
grain = band(N, 180, 480, 1)
fine = band(N, 300, 512, 2)
blot = band(N, 3, 12, 3)
mid = band(N, 12, 40, 4)
cr = band(N, 20, 60, 5)
# cracks: thin lines where a band noise crosses zero, only in some places
crack = (1 - smooth(0.0, 0.09, np.abs(cr))) * smooth(0.6, 1.3, band(N, 2, 6, 6))
stones = smooth(1.1, 1.9, grain) * 0.6 + smooth(1.6, 2.4, fine) * 0.4
base = np.array([0.27, 0.24, 0.3])
tar = np.array([0.17, 0.15, 0.21])
worn = np.array([0.38, 0.35, 0.4])
k = smooth(-0.6, 1.0, blot)[..., None]
alb = lerp(base, worn, k * 0.55) + (mid[..., None] * 0.025)
alb = lerp(alb, tar, (smooth(0.8, 1.6, -mid) * 0.5)[..., None])
alb = alb + stones[..., None] * np.array([0.12, 0.11, 0.12])
alb = alb * (1 - crack[..., None] * 0.55)
save('asphalt.jpg', alb)
h = stones * 0.6 - crack * 1.0 + grain * 0.08 + mid * 0.05
save('asphalt_n.jpg', normal_from(h, 3.0))
# the puddles, on their own larger tiling (64 m): r water, g damp (around the water), b drops' noise
N2 = 512
p0 = band(N2, 4, 14, 7) + 0.5 * band(N2, 14, 40, 8)
water = smooth(0.95, 1.25, p0)
damp = smooth(-0.1, 0.95, p0)
save('puddles.png', np.stack([water, damp, (band(N2, 60, 200, 9) * 0.25 + 0.5)], -1))

# ---------------------------------------------------------------- the sidewalk: square stone tiles, 1024 px = 4 m (tiles 0.5 m)
N = 1024
tile = N // 8
yy, xx = np.mgrid[0:N, 0:N]
tx, ty = xx // tile, yy // tile
fx, fy = (xx % tile) / tile, (yy % tile) / tile
edge = np.minimum(np.minimum(fx, 1 - fx), np.minimum(fy, 1 - fy))
grout = 1 - smooth(0.015, 0.035, edge)
bevel = smooth(0.015, 0.08, edge)
tr_ = np.random.default_rng(12)
tv = tr_.uniform(-1, 1, (8, 8, 3))
tcol = tv[ty % 8, tx % 8]
stone = np.array([0.8, 0.72, 0.68]) + tcol * np.array([0.045, 0.04, 0.04])
speck = band(N, 150, 400, 13)
cloud = band(N, 6, 20, 14)
alb = stone * (0.94 + 0.06 * cloud[..., None]) + speck[..., None] * 0.02
alb = alb * (1 - (smooth(0.7, 1.5, band(N, 3, 9, 15)) * 0.12)[..., None])   # wear
alb = lerp(alb, np.array([0.5, 0.44, 0.46]), grout[..., None] * 0.7)
save('walk.jpg', alb)
h = bevel * 1.0 + speck * 0.03 + cloud * 0.02
save('walk_n.jpg', normal_from(h, 6.0))

# ---------------------------------------------------------------- the promenade: long pale pavers in a running bond, 1024 px = 6 m
N = 1024
pw, ph = N // 4, N // 16
yy, xx = np.mgrid[0:N, 0:N]
row = yy // ph
xo = (xx + (row % 2) * (pw // 2)) % N
fx, fy = (xo % pw) / pw, (yy % ph) / ph
edge = np.minimum(np.minimum(fx * pw / ph, (1 - fx) * pw / ph), np.minimum(fy, 1 - fy))
grout = 1 - smooth(0.03, 0.07, edge)
bevel = smooth(0.03, 0.16, edge)
idx = (row % 16) * 4 + (xo // pw) % 4
pv = np.random.default_rng(16).uniform(-1, 1, (64, 3))[idx]
stone = np.array([0.93, 0.84, 0.76]) + pv * np.array([0.04, 0.04, 0.05])
alb = stone * (0.95 + 0.05 * band(N, 6, 20, 17)[..., None]) + band(N, 150, 400, 18)[..., None] * 0.015
alb = lerp(alb, np.array([0.48, 0.38, 0.4]), grout[..., None] * 0.8)
save('prom.jpg', alb)
save('prom_n.jpg', normal_from(bevel + band(N, 150, 400, 19) * 0.02, 5.0))

# ---------------------------------------------------------------- grass: 512 px = 3 m, painted, not photographed
N = 512
g1 = band(N, 40, 160, 20, aniso=(1.0, 0.35))
g2 = band(N, 4, 16, 21)
g3 = band(N, 100, 256, 22)
light = smooth(-1.0, 1.5, g1 * 0.7 + g3 * 0.5)
dark = np.array([0.1, 0.27, 0.12]); lite = np.array([0.36, 0.56, 0.18]); warm = np.array([0.6, 0.58, 0.2])
alb = lerp(dark, lite, light[..., None])
alb = lerp(alb, warm, (smooth(0.5, 1.8, g2) * 0.4)[..., None])
save('grass.jpg', alb)

# ---------------------------------------------------------------- sand: 512 px = 4 m, with wind ripples
N = 512
yy, xx = np.mgrid[0:N, 0:N]
warp = band(N, 2, 6, 23) * 9
rip = np.sin((yy + warp) / N * 2 * math.pi * 22) * 0.5 + 0.5
gr = band(N, 140, 256, 24)
cl = band(N, 3, 10, 25)
alb = np.array([0.93, 0.78, 0.6]) * (0.92 + 0.08 * cl[..., None]) + gr[..., None] * 0.025 - (rip[..., None] * 0.035)
save('sand.jpg', alb)
save('sand_n.jpg', normal_from(rip * 0.6 + gr * 0.05, 3.0))

# ---------------------------------------------------------------- the sea: tiling waves (normal map), 512 px
N = 512
w = band(N, 6, 24, 26, aniso=(1.0, 0.55)) * 0.7 + band(N, 24, 80, 27) * 0.3
save('water_n.jpg', normal_from(w, 2.2))

# ---------------------------------------------------------------- the brush: strokes laid over every painted surface (grey about 0.5)
N = 512
rr = np.random.default_rng(28)
acc = np.zeros((N, N)); wsum = np.zeros((N, N)) + 1e-6
yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
for i in range(900):
    cx, cy = rr.uniform(0, N, 2)
    ang = rr.normal(0.0, 0.5) + (math.pi / 2 if rr.random() < 0.3 else 0)
    L = rr.uniform(30, 120); Wd = rr.uniform(5, 16)
    val = rr.normal(0, 1)
    ca, sa = math.cos(ang), math.sin(ang)
    dx = (xx - cx + N / 2) % N - N / 2
    dy = (yy - cy + N / 2) % N - N / 2
    a = dx * ca + dy * sa
    b = -dx * sa + dy * ca
    m = (np.abs(a) < L / 2) & (np.abs(b) < Wd / 2)
    if not m.any():
        continue
    prof = np.cos(np.clip(b / Wd * math.pi, -1.57, 1.57)) * smooth(0, 0.25, 0.5 - np.abs(a / L))
    bris = 0.85 + 0.15 * np.sin(b * (2 * math.pi / rr.uniform(1.6, 3.0)) + rr.uniform(0, 6))
    acc[m] += (val * bris[m]) * prof[m]
    wsum[m] += prof[m]
br = acc / np.maximum(wsum, 0.3)
br = (br - br.mean()) / (br.std() + 1e-9)
save('brush.png', np.clip(0.5 + br * 0.16, 0, 1), mode='L')

# ---------------------------------------------------------------- the windows' rooms: 8 x 4 cells of 256 px, warm lit rooms (cells
# 0..23) and dark ones with the evening on the glass (24..31). Each a back wall, a lamp's pool, a curtain or two, furniture shapes
C = 256
# (rows 0-3 the rooms upstairs, 8 a row; rows 4-5 the shops' rooms, 512 x 256, 4 a row)
atlas = np.zeros((C * 6, C * 8, 3))
for cell in range(32):
    r = np.random.default_rng(100 + cell)
    cy, cx = divmod(cell, 8)
    yy, xx = np.mgrid[0:C, 0:C] / C
    lit = cell < 24
    if lit:
        wall = r.choice([np.array([1.0, 0.72, 0.42]), np.array([1.0, 0.62, 0.5]), np.array([0.98, 0.8, 0.55]), np.array([0.9, 0.55, 0.62])])
        lx, ly = r.uniform(0.25, 0.75), r.uniform(0.15, 0.4)
        pool = np.exp(-(((xx - lx) / 0.35) ** 2 + ((yy - ly) / 0.45) ** 2))
        img = wall * (0.35 + 0.75 * pool[..., None])
        # the floor and a ceiling's shade
        img = img * (1 - smooth(0.72, 0.8, yy)[..., None] * 0.35) * (1 - smooth(0.12, 0.0, yy)[..., None] * 0.3)
        # furniture: a sofa, a shelf, a plant, a lamp - dark shapes against the warm wall
        for j in range(int(r.integers(1, 4))):
            fx0 = r.uniform(0.05, 0.7); fw = r.uniform(0.12, 0.4); fy0 = r.uniform(0.5, 0.75); fh = r.uniform(0.1, 0.35)
            m = (xx > fx0) & (xx < fx0 + fw) & (yy > fy0) & (yy < fy0 + fh)
            img[m] = img[m] * 0.35 + np.array([0.18, 0.08, 0.12]) * 0.65
        if r.random() < 0.6:
            # a hanging lamp
            m = ((xx - lx) ** 2 / 0.003 + (yy - ly + 0.06) ** 2 / 0.002) < 1
            img[m] = np.array([1.6, 1.3, 0.8])
    else:
        sky = np.array([0.5, 0.3, 0.62])
        img = sky * (0.25 + 0.35 * (1 - yy))[..., None] + np.array([0.08, 0.05, 0.1])
        # the room's dim shapes behind the reflection
        img = img * (0.8 + 0.2 * band(C, 2, 6, 200 + cell)[..., None] * 0.3)
    # curtains at the sides (some)
    if r.random() < 0.55:
        cw = r.uniform(0.12, 0.28)
        ccol = r.choice([np.array([0.85, 0.3, 0.45]), np.array([0.95, 0.85, 0.7]), np.array([0.4, 0.6, 0.7]), np.array([0.6, 0.35, 0.65])])
        fold = 0.8 + 0.2 * np.sin(xx * 90 + r.uniform(0, 6))
        for side in (0, 1):
            m = (xx < cw) if side == 0 else (xx > 1 - cw)
            img[m] = (ccol * fold[..., None])[m] * (1.0 if lit else 0.35)
    # blinds (some of the lit ones)
    if lit and r.random() < 0.3:
        img = img * (0.75 + 0.25 * (np.sin(yy * 120) > 0.2)[..., None])
    atlas[cy * C:(cy + 1) * C, cx * C:(cx + 1) * C] = img

# ---------------------------------------------------------------- the shops: a warm room seen through the glass, its back wall
# and what stands against it (shelves of colour, a counter, lamps hung low, a plant, people), brighter than the rooms upstairs
def disc(xx, yy, cx, cy, rx, ry):
    return ((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2 < 1


SW, SH = 512, 256
for k in range(8):
    r = np.random.default_rng(500 + k)
    yy, xx = np.mgrid[0:SH, 0:SW] / np.array([SH, SW])[:, None, None]
    xx = np.mgrid[0:SH, 0:SW][1] / SW
    yy = np.mgrid[0:SH, 0:SW][0] / SH
    wall = [np.array([1.0, 0.8, 0.58]), np.array([0.98, 0.62, 0.55]), np.array([0.55, 0.82, 0.78]), np.array([1.0, 0.88, 0.66]),
            np.array([0.9, 0.62, 0.8]), np.array([0.98, 0.72, 0.48]), np.array([0.7, 0.85, 0.95]), np.array([1.0, 0.7, 0.66])][k]
    img = np.ones((SH, SW, 3)) * wall * 0.75
    # the light: pools under each lamp, warm
    nl = int(r.integers(3, 6))
    lamps = [((j + 0.5) / nl + r.uniform(-0.04, 0.04), r.uniform(0.12, 0.2)) for j in range(nl)]
    pool = np.zeros((SH, SW))
    for lx, ly in lamps:
        pool += np.exp(-(((xx - lx) / 0.16) ** 2 + ((yy - ly - 0.25) / 0.55) ** 2))
    img = img * (0.55 + 0.75 * np.clip(pool, 0, 1.4)[..., None])
    # a band of tiles or wood on the lower wall, the floor
    img[yy > 0.62] = img[yy > 0.62] * np.array([0.9, 0.8, 0.75])
    img[yy > 0.86] = (np.array([0.55, 0.36, 0.3]) * (0.8 + 0.2 * np.sin(xx[yy > 0.86] * 160))[..., None])
    kind = k % 4
    if kind in (0, 2):
        # shelves of colour along the back
        for row in range(3):
            y0 = 0.28 + row * 0.12
            img[(yy > y0 + 0.085) & (yy < y0 + 0.1)] = np.array([0.45, 0.3, 0.25])
            x = 0.04
            while x < 0.96:
                w = r.uniform(0.012, 0.03)
                h = r.uniform(0.04, 0.08)
                col = r.choice([np.array([1.0, 0.3, 0.45]), np.array([0.2, 0.75, 0.8]), np.array([1.0, 0.85, 0.3]), np.array([0.55, 0.4, 0.9]),
                                np.array([1.0, 0.55, 0.25]), np.array([0.4, 0.85, 0.5]), np.array([0.95, 0.95, 0.9])])
                m = (xx > x) & (xx < x + w) & (yy > y0 + 0.085 - h) & (yy < y0 + 0.085)
                img[m] = col * 0.9
                x += w + r.uniform(0.002, 0.012)
    else:
        # a cafe: a long counter, a menu board, framed pictures
        img[(yy > 0.18) & (yy < 0.42) & (xx > 0.08) & (xx < 0.3)] = np.array([0.12, 0.1, 0.12])
        for j in range(5):
            m = (yy > 0.22 + j * 0.04) & (yy < 0.235 + j * 0.04) & (xx > 0.1) & (xx < 0.1 + r.uniform(0.08, 0.18))
            img[m] = np.array([0.95, 0.92, 0.85])
        for j in range(3):
            fx = 0.45 + j * 0.15
            m = (yy > 0.24) & (yy < 0.4) & (xx > fx) & (xx < fx + 0.09)
            img[m] = r.choice([np.array([0.95, 0.5, 0.4]), np.array([0.3, 0.6, 0.8]), np.array([0.9, 0.8, 0.4])])
        m = (yy > 0.6) & (yy < 0.88) & (xx > 0.05) & (xx < 0.95)
        img[m] = np.array([0.5, 0.25, 0.22]) * (0.85 + 0.15 * (yy[m] < 0.63))[..., None]
        img[(yy > 0.6) & (yy < 0.625) & (xx > 0.05) & (xx < 0.95)] = np.array([0.95, 0.9, 0.85])
    # people: dark warm shapes, a head and shoulders above the counter or among the shelves
    for j in range(int(r.integers(1, 4))):
        px = r.uniform(0.15, 0.85)
        ph = r.uniform(0.42, 0.5)
        col = r.choice([np.array([0.25, 0.15, 0.2]), np.array([0.4, 0.2, 0.25]), np.array([0.2, 0.2, 0.3])])
        img[disc(xx, yy, px, ph, 0.022, 0.06)] = col
        m = (np.abs(xx - px) < 0.05 - (yy - ph - 0.05).clip(0, 1) * 0.0) & (yy > ph + 0.05) & (yy < 0.95)
        img[m & disc(xx, yy, px, ph + 0.45, 0.06, 0.4)] = col * 1.1
    # a plant in a pot
    if r.random() < 0.7:
        px = r.choice([0.06, 0.94])
        for j in range(30):
            a = r.uniform(-1.4, 1.4)
            L = r.uniform(0.05, 0.16)
            for t in np.linspace(0, 1, 12):
                cx = px + np.sin(a) * L * t * 0.5
                cy = 0.78 - np.cos(a) * L * t * 2
                img[disc(xx, yy, cx, cy, 0.006, 0.012)] = np.array([0.2, 0.55, 0.3]) * (0.7 + 0.4 * t)
        img[(np.abs(xx - px) < 0.025) & (yy > 0.76) & (yy < 0.86)] = np.array([0.75, 0.4, 0.3])
    # the lamps themselves, hung on cords
    for lx, ly in lamps:
        img[(np.abs(xx - lx) < 0.0015) & (yy < ly)] = np.array([0.2, 0.15, 0.15])
        img[disc(xx, yy, lx, ly, 0.025, 0.035) & (yy > ly)] = np.array([1.9, 1.5, 0.95])
    img = img * 1.15
    cy, cx = divmod(k, 4)
    atlas[C * 4 + cy * SH:C * 4 + (cy + 1) * SH, cx * SW:(cx + 1) * SW] = img
# the lit ones may be brighter than white: kept as they are scaled to fit, the shader brings them back up (emissive)
save('windows.jpg', np.clip(atlas / 1.6, 0, 1))
