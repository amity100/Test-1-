# The boulevard's asphalt, made stone by stone: the aggregate (thousands of small stones, each its own grey, set in the dark
# binder), the cracks that open in an old road (long ones down the lanes, others across, branching; a patch of it crazed like
# a lizard's skin), black tar run along some of them, a repair patch, oil and tyre stains - and, for close by, the stones again
# ten times finer. Every picture tiles. Nothing here is taken from anywhere: noise, geometry and arithmetic.
#   python paint_asphalt.py <out dir>
#     asphalt.webp    2048 x 2048, 8 m: the colour
#     asphalt_n.webp  2048 x 2048, 8 m: the normal (the stones up, the cracks down)
#     asphalt_d.webp  1024 x 1024, 1.2 m: the stones close up - colour around mid grey (the page multiplies the road by it near
#                     the eye) and height in alpha
import math
import os
import sys

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

OUT = sys.argv[1] if len(sys.argv) > 1 else '.'
os.makedirs(OUT, exist_ok=True)


def band(n, lo, hi, seed):
    """Periodic noise with its energy between lo and hi cycles across the picture, unit variance."""
    r = np.random.default_rng(seed)
    f = np.fft.fftfreq(n) * n
    fx, fy = np.meshgrid(f, f)
    rad = np.sqrt(fx * fx + fy * fy)
    m = np.exp(-((np.log(rad + 1e-6) - math.log(math.sqrt(lo * hi))) ** 2) / (2 * (0.35 * math.log(hi / lo + 1.0) + 0.3) ** 2))
    m[0, 0] = 0
    z = np.real(np.fft.ifft2(np.fft.fft2(r.normal(size=(n, n))) * m))
    return ((z - z.mean()) / (z.std() + 1e-9)).astype(np.float32)


def sm(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def stones(N, cell, seed, rmin, rmax, warp=0.0):
    """Round-ish stones on a jittered grid (periodic): for each pixel the nearest stone's distance (in its own radii), its
    tone, and which way it lies from the stone's middle."""
    rng = np.random.default_rng(seed)
    G = N // cell
    px = (np.arange(G)[None, :] + rng.random((G, G))) * cell
    py = (np.arange(G)[:, None] + rng.random((G, G))) * cell
    rad = rng.uniform(rmin, rmax, (G, G)) * cell
    tone = rng.random((G, G)).astype(np.float32)
    hue = rng.random((G, G)).astype(np.float32)
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
    if warp:
        xx = xx + band(N, N / (cell * 3), N / cell, seed + 1) * warp
        yy = yy + band(N, N / (cell * 3), N / cell, seed + 2) * warp
    gx = np.floor(xx / cell).astype(np.int64)
    gy = np.floor(yy / cell).astype(np.int64)
    best = np.full((N, N), 1e9, np.float32)
    bt = np.zeros((N, N), np.float32)
    bh = np.zeros((N, N), np.float32)
    bdx = np.zeros((N, N), np.float32)
    bdy = np.zeros((N, N), np.float32)
    for oy in (-1, 0, 1):
        for ox in (-1, 0, 1):
            cx = (gx + ox) % G
            cy = (gy + oy) % G
            ppx = px[cy, cx] + ((gx + ox) - cx) * cell
            ppy = py[cy, cx] + ((gy + oy) - cy) * cell
            rr = rad[cy, cx]
            dx, dy = xx - ppx, yy - ppy
            d = np.sqrt(dx * dx + dy * dy) / rr
            m = d < best
            best[m] = d[m]
            bt[m] = tone[cy, cx][m]
            bh[m] = hue[cy, cx][m]
            bdx[m] = (dx / rr)[m]
            bdy[m] = (dy / rr)[m]
    return best, bt, bh, bdx, bdy


def stone_layer(N, cell, seed, rmin, rmax, warp, cover=1.0):
    d, t, h, dx, dy = stones(N, cell, seed, rmin, rmax, warp)
    inside = (1.0 - sm(0.82, 1.0, d)) * (t < cover)
    dome = np.sqrt(np.clip(1.0 - d * d, 0.0, 1.0))
    # (lit from the top left, a little: the stone's round shoulder)
    shade = np.clip(0.78 + 0.32 * (-dx * 0.6 - dy * 0.6) * dome + 0.12 * dome, 0.4, 1.25)
    return inside.astype(np.float32), dome.astype(np.float32), (t / max(cover, 1e-3)).astype(np.float32), h, shade.astype(np.float32)


def draw_wrapped(N, SS, paths, widths, fill=255):
    """Polylines drawn on a periodic canvas (each drawn again shifted by the picture's size), antialiased by drawing larger."""
    im = Image.new('L', (N * SS, N * SS), 0)
    d = ImageDraw.Draw(im)
    for pts, w in zip(paths, widths):
        for oy in (-N, 0, N):
            for ox in (-N, 0, N):
                q = [((x + ox) * SS, (y + oy) * SS) for x, y in pts]
                d.line(q, fill=fill, width=max(1, int(round(w * SS))), joint='curve')
    return np.asarray(im.resize((N, N), Image.LANCZOS)).astype(np.float32) / 255.0


def crack_paths(N, rng):
    """The cracks: long ones down the lanes (down the picture), some across, each wandering and branching."""
    paths, widths = [], []

    def walk(x, y, ang, L, step, wig, w):
        pts = [(x, y)]
        a = ang
        n = int(L / step)
        for i in range(n):
            a += rng.normal(0, wig)
            a = a * 0.85 + ang * 0.15
            x += math.cos(a) * step
            y += math.sin(a) * step
            pts.append((x, y))
            if rng.random() < 0.035 and L > 60:
                # a branch, off at an angle, thinner
                br = a + rng.choice([-1, 1]) * rng.uniform(0.6, 1.2)
                walk(x, y, br, L * rng.uniform(0.08, 0.25), step, wig * 1.3, w * 0.6)
        paths.append(pts)
        widths.append(w)

    # (down the road: x in the picture is across it, y along it)
    for k in range(3):
        walk(rng.uniform(0, N), rng.uniform(0, N), math.pi / 2 + rng.normal(0, 0.08), rng.uniform(0.6, 1.1) * N, 5, 0.22,
             rng.uniform(1.4, 2.2))
    for k in range(4):
        walk(rng.uniform(0, N), rng.uniform(0, N), rng.choice([0, math.pi]) + rng.normal(0, 0.12), rng.uniform(0.15, 0.45) * N, 5,
             0.25, rng.uniform(1.2, 1.9))
    for k in range(14):
        walk(rng.uniform(0, N), rng.uniform(0, N), rng.uniform(0, 2 * math.pi), rng.uniform(0.03, 0.12) * N, 4, 0.35,
             rng.uniform(0.9, 1.4))
    return paths, widths


def alligator(N, rng, cx, cy, R):
    """A patch crazed into small plates: the edges of a cellular pattern, only within a soft blob."""
    paths, widths = [], []
    pts = []
    n = int((R * 2 / 26) ** 2 * 1.3)
    for _ in range(n):
        a = rng.uniform(0, 2 * math.pi)
        rr = R * math.sqrt(rng.random())
        pts.append((cx + math.cos(a) * rr, cy + math.sin(a) * rr * 0.7))
    pts = np.array(pts)
    # the plates' edges: the segments between neighbours, cut at their middle (a cheap Voronoi): drawn as short wobbly strokes
    tree_d = ((pts[:, None, :] - pts[None, :, :]) ** 2).sum(-1)
    for i in range(len(pts)):
        nb = np.argsort(tree_d[i])[1:5]
        for j in nb:
            if j < i:
                continue
            m = (pts[i] + pts[j]) / 2
            dv = pts[j] - pts[i]
            L = np.linalg.norm(dv)
            if L > 60:
                continue
            perp = np.array([-dv[1], dv[0]]) / max(L, 1e-6)
            h = L * 0.55
            a0 = m - perp * h * 0.5
            seg = [tuple(a0 + perp * h * t + rng.normal(0, 1.2, 2)) for t in np.linspace(0, 1, 5)]
            paths.append(seg)
            widths.append(rng.uniform(0.9, 1.4))
    return paths, widths


def plates(N, rng, seed, cell=26):
    """Alligator cracking: the borders of a cellular pattern (where the nearest two cell points are nearly as near), in a
    soft blob somewhere on the tile."""
    G = N // cell
    r2 = np.random.default_rng(seed + 50)
    px = (np.arange(G)[None, :] + r2.random((G, G))) * cell
    py = (np.arange(G)[:, None] + r2.random((G, G))) * cell
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
    wx = xx + band(N, N / 120, N / 30, seed + 51) * 4.0
    wy = yy + band(N, N / 120, N / 30, seed + 52) * 4.0
    gx = np.floor(wx / cell).astype(np.int64)
    gy = np.floor(wy / cell).astype(np.int64)
    f1 = np.full((N, N), 1e9, np.float32)
    f2 = np.full((N, N), 1e9, np.float32)
    for oy in (-1, 0, 1):
        for ox in (-1, 0, 1):
            cx = (gx + ox) % G
            cy = (gy + oy) % G
            d = np.hypot(wx - (px[cy, cx] + ((gx + ox) - cx) * cell), wy - (py[cy, cx] + ((gy + oy) - cy) * cell))
            m1 = d < f1
            f2 = np.where(m1, f1, np.minimum(f2, d))
            f1 = np.where(m1, d, f1)
    edge = 1.0 - sm(0.5, 1.7, f2 - f1)
    # the blob: one patch on the tile (periodic distance to its middle)
    cx0, cy0 = rng.uniform(0, N), rng.uniform(0, N)
    dx = (xx - cx0 + N / 2) % N - N / 2
    dy = (yy - cy0 + N / 2) % N - N / 2
    blob = 1.0 - sm(0.55, 1.0, np.sqrt((dx / (0.16 * N)) ** 2 + (dy / (0.1 * N)) ** 2) + band(N, 3, 10, seed + 53) * 0.12)
    return (edge * blob * 0.9).astype(np.float32)


def macro(N=2048, seed=5):
    rng = np.random.default_rng(seed)
    # ---- the stones: three sizes, the big ones fewer
    i1, d1, t1, h1, s1 = stone_layer(N, 9, seed + 10, 0.32, 0.5, 1.6, cover=0.7)
    i2, d2, t2, h2, s2 = stone_layer(N, 5, seed + 20, 0.3, 0.52, 1.0)
    i3, d3, t3, h3, s3 = stone_layer(N, 3, seed + 30, 0.25, 0.5, 0.6, cover=0.8)
    # the binder: near black, warm-violet grey; wearing paler in broad patches
    blot = band(N, 2, 7, seed + 1)
    mid = band(N, 8, 30, seed + 2)
    grit = band(N, 300, 900, seed + 3)
    wear = sm(-0.4, 1.3, blot) * 0.55 + sm(0.3, 1.6, mid) * 0.25
    binder = np.array([0.105, 0.098, 0.115], np.float32)
    binder_w = np.array([0.165, 0.157, 0.172], np.float32)
    alb = binder + (binder_w - binder) * wear[..., None]
    alb = alb * (1.0 + grit[..., None] * 0.08)

    def stone_col(t, h, shade):
        # greys from dark to pale, some warm (granite, sandstone), some cool
        g = 0.13 + 0.34 * t
        warm = np.stack([g * 1.06, g * 0.98, g * 0.9], -1)
        cool = np.stack([g * 0.95, g * 0.98, g * 1.06], -1)
        c = np.where((h > 0.55)[..., None], warm, cool)
        c = np.where((h > 0.9)[..., None], np.stack([g * 1.12, g * 0.9, g * 0.82], -1), c)
        return c * shade[..., None]

    # (the stones stand out of a worn road more, are covered more where the road is fresher)
    expose = (0.45 + 0.55 * sm(-0.5, 1.2, blot))[..., None]
    for ins, t, h, s, k in ((i3, t3, h3, s3, 0.32), (i2, t2, h2, s2, 0.58), (i1, t1, h1, s1, 0.85)):
        c = stone_col(t, h, s)
        a = (ins * k)[..., None] * expose
        alb = alb * (1 - a) + c * a
    height = i1 * d1 * 0.9 + i2 * d2 * 0.6 + i3 * d3 * 0.35 + grit * 0.04

    # ---- a repair patch: newer, darker, finer; its edge a seam
    px0, py0 = rng.uniform(0.1, 0.6) * N, rng.uniform(0.1, 0.6) * N
    pw, ph = rng.uniform(0.15, 0.22) * N, rng.uniform(0.1, 0.16) * N
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
    wob = band(N, 20, 60, seed + 7) * 3.0
    inx = sm(px0 - 2, px0 + 2, xx + wob) * (1 - sm(px0 + pw - 2, px0 + pw + 2, xx + wob))
    iny = sm(py0 - 2, py0 + 2, yy + wob) * (1 - sm(py0 + ph - 2, py0 + ph + 2, yy + wob))
    patch = (inx * iny).astype(np.float32)
    newc = np.array([0.1, 0.096, 0.108], np.float32) * (1 + grit[..., None] * 0.1) + (s3[..., None] - 0.8) * 0.06 * i3[..., None]
    alb = alb * (1 - patch[..., None] * 0.85) + newc * patch[..., None] * 0.85
    height = height * (1 - patch * 0.7)
    seam = np.clip(np.abs(ndimage.sobel(patch, 0)) + np.abs(ndimage.sobel(patch, 1)), 0, 1)

    # ---- the cracks, and the tar run into some of them
    paths, widths = crack_paths(N, rng)
    crack = draw_wrapped(N, 2, paths, widths)
    crack = np.clip(crack * 1.4, 0, 1)
    crack = np.maximum(crack, plates(N, rng, seed))
    # (the edges of a crack broken away a little: paler)
    halo = np.clip(ndimage.gaussian_filter(crack, 1.6) * 2.2 - crack, 0, 1)
    tar_idx = [i for i in range(len(paths)) if rng.random() < 0.3 and len(paths[i]) > 30]
    tar = draw_wrapped(N, 2, [paths[i] for i in tar_idx], [rng.uniform(7, 11) for _ in tar_idx])
    tar = np.clip(ndimage.gaussian_filter(tar, 0.8) * 1.3, 0, 1) * sm(-1.2, 0.6, band(N, 30, 90, seed + 9))
    tarc = np.array([0.04, 0.038, 0.045], np.float32)
    alb = alb * (1 - tar[..., None] * 0.92) + tarc * tar[..., None] * 0.92
    height = height * (1 - tar * 0.8) + tar * 0.15
    alb = alb * (1 + halo[..., None] * 0.18 * (1 - tar[..., None]))
    alb = alb * (1 - crack[..., None] * 0.78 * (1 - tar[..., None] * 0.6))
    alb = alb * (1 - seam[..., None] * 0.35)
    height = height - crack * 1.2 * (1 - tar) - seam * 0.4

    # ---- oil and tyres: dark soft stains
    st = sm(1.3, 2.4, band(N, 6, 20, seed + 11)) * 0.35 + sm(1.6, 2.6, band(N, 20, 60, seed + 12)) * 0.25
    alb = alb * (1 - st[..., None] * 0.5)
    return np.clip(alb, 0, 1), height


def detail(N=1024, seed=41):
    """The stones close up (1.2 m): colour around mid grey, height in alpha."""
    i1, d1, t1, h1, s1 = stone_layer(N, 14, seed + 1, 0.34, 0.5, 2.5, cover=0.75)
    i2, d2, t2, h2, s2 = stone_layer(N, 8, seed + 2, 0.3, 0.5, 1.6)
    i3, d3, t3, h3, s3 = stone_layer(N, 4, seed + 3, 0.28, 0.5, 0.8, cover=0.85)
    grit = band(N, 200, 500, seed + 4)
    base = 0.32 * (1 + grit * 0.1)
    g = base.copy()
    for ins, t, s, k in ((i3, t3, s3, 0.6), (i2, t2, s2, 0.85), (i1, t1, s1, 0.95)):
        c = (0.45 + 0.75 * t) * s
        g = g * (1 - ins * k) + c * ins * k
    g = g / g.mean() * 0.5
    h = i1 * d1 * 1.0 + i2 * d2 * 0.65 + i3 * d3 * 0.35 + grit * 0.05
    h = (h - h.min()) / (h.max() - h.min() + 1e-6)
    # (a faint warm-cool difference between the stones, as the colour of the road itself)
    rgb = np.stack([g * 1.01, g, g * 0.99], -1)
    return np.clip(rgb, 0, 1), h


def normal_from(h, k):
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5 * k
    gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 0.5 * k
    n = np.stack([-gx, gy, np.ones_like(h)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return n * 0.5 + 0.5


def save(name, a, mode='RGB', q=88):
    a = np.clip(a, 0, 1)
    im = Image.fromarray((a * 255 + 0.5).astype(np.uint8), mode)
    p = os.path.join(OUT, name)
    im.save(p, quality=q, method=6, alpha_quality=90) if name.endswith('.webp') else im.save(p)
    print(name, im.size, os.path.getsize(p) // 1024, 'KB', flush=True)


alb, h = macro()
# (the colour as painted: sRGB)
srgb = np.where(alb <= 0.0031308, alb * 12.92, 1.055 * np.power(alb, 1 / 2.4) - 0.055)
save('asphalt.webp', srgb, q=86)
save('asphalt_n.webp', normal_from(ndimage.gaussian_filter(h, 0.6), 2.2), q=86)
d, dh = detail()
save('asphalt_d.webp', np.concatenate([d, dh[..., None]], -1), mode='RGBA', q=88)
print('mean sRGB', srgb.reshape(-1, 3).mean(0).round(3))
