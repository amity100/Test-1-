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


def glow(xx, yy, cx, cy, r):
    return np.exp(-(((xx - cx) / r) ** 2 + ((yy - cy) / (r * 2.0)) ** 2))


for k in range(8):
    # (27.12, the owner's picture: every cafe a warm room - amber walls, dark wood, many lamps hung low, the bar's bottles
    # glittering, people at the tables and the counter)
    r = np.random.default_rng(700 + k)
    xx = np.mgrid[0:SH, 0:SW][1] / SW
    yy = np.mgrid[0:SH, 0:SW][0] / SH
    wall = [np.array([1.0, 0.64, 0.34]), np.array([1.0, 0.74, 0.44]), np.array([0.94, 0.5, 0.32]), np.array([1.0, 0.6, 0.48]),
            np.array([0.86, 0.36, 0.28]), np.array([1.0, 0.7, 0.4]), np.array([0.95, 0.56, 0.4]), np.array([1.0, 0.8, 0.52])][k]
    tex = 0.9 + 0.1 * band(SW, 20, 80, 900 + k)[:SH, :SW]
    img = wall[None, None, :] * tex[..., None] * 0.62
    # wallpaper or brick on the upper wall
    if k % 3 == 0:
        bx = (np.floor(yy * 22) % 2) * 0.5
        mortar = ((np.abs(((xx * 26 + bx) % 1) - 0.5) > 0.46) | (np.abs(((yy * 22) % 1) - 0.5) > 0.42))
        img[mortar & (yy < 0.55)] *= 0.72
    elif k % 3 == 1:
        stripe = 0.92 + 0.08 * np.sign(np.sin(xx * 140))
        img[yy < 0.55] *= stripe[yy < 0.55][..., None]
    # the lamps: globes hung low on cords, each a pool of warm light on the wall round it
    nl = int(r.integers(4, 7))
    lamps = [((j + 0.5) / nl + r.uniform(-0.03, 0.03), r.uniform(0.14, 0.26)) for j in range(nl)]
    pool = np.zeros((SH, SW))
    for lx, ly in lamps:
        pool += glow(xx, yy, lx, ly + 0.12, 0.14)
    img = img * (0.5 + 0.95 * np.clip(pool, 0, 1.5)[..., None])
    # the wainscot: dark wood panels below, their frames lit along the top
    wood = np.array([0.32, 0.16, 0.08]) * (0.85 + 0.15 * band(SW, 30, 120, 950 + k)[:SH, :SW])[..., None]
    m = (yy > 0.55) & (yy < 0.86)
    img[m] = wood[m] * (0.8 + 0.5 * np.clip(pool, 0, 1.2)[m][..., None])
    for j in range(9):
        px0 = j / 9 + 0.012
        fr = (yy > 0.6) & (yy < 0.82) & (np.abs(xx - px0 - 0.045) < 0.046) & ~((yy > 0.615) & (yy < 0.805) & (np.abs(xx - px0 - 0.045) < 0.04))
        img[fr] *= 1.35
    img[(yy > 0.545) & (yy < 0.56)] = np.array([0.9, 0.62, 0.3])
    # the floor: tiles, black and white or terracotta
    fl = yy > 0.86
    if k % 2 == 0:
        ch = ((np.floor(xx * 32 + (yy - 0.86) * 40) + np.floor((yy - 0.86) * 40)) % 2)
        img[fl] = (np.array([0.82, 0.74, 0.62]) * ch[..., None] + np.array([0.12, 0.08, 0.07]) * (1 - ch)[..., None])[fl]
    else:
        img[fl] = (np.array([0.62, 0.3, 0.18]) * (0.85 + 0.15 * np.sin(xx * 200)[..., None]))[fl]
    img[fl] *= (0.7 + 0.5 * np.clip(pool, 0, 1.2)[fl])[..., None]
    kind = k % 4
    if kind in (0, 1):
        # the bar: a mirror behind, shelves of bottles glittering in it, the counter in front with its brass rail
        mm = (yy > 0.2) & (yy < 0.52) & (xx > 0.12) & (xx < 0.88)
        img[mm] = img[mm] * 0.55 + np.array([0.35, 0.22, 0.16]) * 0.45
        for row in range(3):
            y0 = 0.27 + row * 0.09
            img[(yy > y0 + 0.06) & (yy < y0 + 0.07) & (xx > 0.12) & (xx < 0.88)] = np.array([0.55, 0.32, 0.16])
            x = 0.13
            while x < 0.87:
                w = r.uniform(0.008, 0.016)
                h = r.uniform(0.04, 0.062)
                col = r.choice([np.array([1.0, 0.62, 0.2]), np.array([0.3, 0.7, 0.35]), np.array([0.95, 0.9, 0.8]), np.array([0.75, 0.22, 0.2]),
                                np.array([0.4, 0.55, 0.85]), np.array([1.0, 0.8, 0.4])])
                m = (xx > x) & (xx < x + w) & (yy > y0 + 0.06 - h) & (yy < y0 + 0.06)
                neck = (xx > x + w * 0.35) & (xx < x + w * 0.65) & (yy > y0 + 0.06 - h - 0.02) & (yy < y0 + 0.06 - h)
                img[m] = col * 0.8
                img[neck] = col * 0.6
                # (a glint down the bottle)
                img[(xx > x + w * 0.2) & (xx < x + w * 0.35) & (yy > y0 + 0.06 - h * 0.85) & (yy < y0 + 0.06 - h * 0.3)] = col * 1.6 + 0.3
                x += w + r.uniform(0.002, 0.008)
        cm = (yy > 0.6) & (yy < 0.86) & (xx > 0.08) & (xx < 0.92)
        img[cm] = np.array([0.22, 0.1, 0.05]) * (0.9 + 0.2 * np.clip(pool, 0, 1.2)[cm][..., None])
        img[(yy > 0.592) & (yy < 0.612) & (xx > 0.07) & (xx < 0.93)] = np.array([1.2, 0.85, 0.42])
    elif kind == 2:
        # a shop: shelves of goods along the back, lit
        for row in range(4):
            y0 = 0.16 + row * 0.1
            img[(yy > y0 + 0.08) & (yy < y0 + 0.09)] = np.array([0.5, 0.3, 0.18])
            x = 0.03
            while x < 0.97:
                w = r.uniform(0.012, 0.03)
                h = r.uniform(0.04, 0.075)
                col = r.choice([np.array([1.0, 0.35, 0.4]), np.array([0.25, 0.7, 0.75]), np.array([1.0, 0.85, 0.3]), np.array([0.6, 0.4, 0.85]),
                                np.array([1.0, 0.55, 0.25]), np.array([0.45, 0.8, 0.45]), np.array([0.95, 0.92, 0.85])])
                m = (xx > x) & (xx < x + w) & (yy > y0 + 0.08 - h) & (yy < y0 + 0.08)
                img[m] = col * (0.7 + 0.4 * np.clip(pool, 0, 1.2)[m][..., None])
                x += w + r.uniform(0.002, 0.01)
    else:
        # a cafe's room: framed pictures, a chalk menu, a big mirror with the lamps in it
        img[(yy > 0.16) & (yy < 0.44) & (xx > 0.06) & (xx < 0.27)] = np.array([0.08, 0.09, 0.08])
        for j in range(6):
            m = (yy > 0.2 + j * 0.04) & (yy < 0.212 + j * 0.04) & (xx > 0.08) & (xx < 0.08 + r.uniform(0.07, 0.17))
            img[m] = np.array([0.95, 0.92, 0.85])
        for j in range(3):
            fx = 0.36 + j * 0.18
            m = (yy > 0.2) & (yy < 0.42) & (xx > fx) & (xx < fx + 0.12)
            img[m] = np.array([0.75, 0.5, 0.2])
            m2 = (yy > 0.215) & (yy < 0.405) & (xx > fx + 0.01) & (xx < fx + 0.11)
            img[m2] = r.choice([np.array([0.95, 0.5, 0.4]), np.array([0.3, 0.5, 0.7]), np.array([0.9, 0.75, 0.4]), np.array([0.5, 0.65, 0.45])])
    # people: at the counter or the tables, dark against the warm room, the light catching the tops of their heads and shoulders
    for j in range(int(r.integers(3, 7))):
        px = r.uniform(0.08, 0.92)
        seated = r.random() < 0.6
        ph = r.uniform(0.5, 0.56) if seated else r.uniform(0.36, 0.42)
        col = r.choice([np.array([0.16, 0.08, 0.08]), np.array([0.3, 0.12, 0.14]), np.array([0.12, 0.12, 0.2]), np.array([0.4, 0.22, 0.14])])
        sc = r.uniform(0.9, 1.15)
        head = disc(xx, yy, px, ph, 0.02 * sc, 0.05 * sc)
        body = disc(xx, yy, px, ph + 0.3 * sc, 0.055 * sc, 0.25 * sc) & (yy > ph + 0.05 * sc)
        img[body & (yy < (0.86 if not seated else 0.78))] = col
        img[head] = col * 1.2
        # (the warm light along the top of the head and the shoulders)
        rim = disc(xx, yy, px, ph - 0.012, 0.02 * sc, 0.045 * sc) & ~disc(xx, yy, px, ph + 0.006, 0.02 * sc, 0.05 * sc)
        img[rim] = np.array([1.3, 0.8, 0.45])
        if seated:
            # a little table before them, a cup on it
            tm = (np.abs(xx - px - 0.05) < 0.05) & (yy > 0.7) & (yy < 0.715)
            img[tm] = np.array([0.6, 0.4, 0.25])
            img[(np.abs(xx - px - 0.05) < 0.005) & (yy > 0.715) & (yy < 0.86)] = np.array([0.1, 0.08, 0.07])
    # plants hanging and standing
    if r.random() < 0.8:
        px = r.choice([0.05, 0.95])
        for j in range(40):
            a = r.uniform(-1.5, 1.5)
            L = r.uniform(0.05, 0.18)
            for t in np.linspace(0, 1, 12):
                cx = px + np.sin(a) * L * t * 0.5
                cy = 0.8 - np.cos(a) * L * t * 2
                img[disc(xx, yy, cx, cy, 0.006, 0.012)] = np.array([0.16, 0.42, 0.18]) * (0.7 + 0.5 * t)
        img[(np.abs(xx - px) < 0.025) & (yy > 0.78) & (yy < 0.88)] = np.array([0.75, 0.38, 0.24])
    # the lamps themselves on their cords: a bright core, a halo round it
    halo = np.zeros((SH, SW))
    for lx, ly in lamps:
        img[(np.abs(xx - lx) < 0.0012) & (yy < ly)] = np.array([0.15, 0.1, 0.08])
        sh = disc(xx, yy, lx, ly, 0.03, 0.05) & (yy < ly + 0.005)
        img[sh] = np.array([0.25, 0.14, 0.08])
        img[disc(xx, yy, lx, ly + 0.012, 0.016, 0.028)] = np.array([2.4, 1.9, 1.2])
        halo += glow(xx, yy, lx, ly + 0.01, 0.035)
    img = img + np.array([1.0, 0.62, 0.3])[None, None, :] * np.clip(halo, 0, 1.0)[..., None] * 0.55
    # (the room darker toward its top and its corners: the lamps hang low)
    img *= (0.72 + 0.28 * smooth(0.0, 0.25, yy))[..., None]
    img *= (0.85 + 0.15 * (1 - np.abs(xx - 0.5) * 2))[..., None]
    img = img * 1.2
    cy, cx = divmod(k, 4)
    atlas[C * 4 + cy * SH:C * 4 + (cy + 1) * SH, cx * SW:(cx + 1) * SW] = img
# the lit ones may be brighter than white: kept as they are scaled to fit, the shader brings them back up (emissive)
save('windows.jpg', np.clip(atlas / 1.6, 0, 1))
