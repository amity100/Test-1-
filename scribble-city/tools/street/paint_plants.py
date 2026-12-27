# The leaves, painted: a palm's frond (its leaflets either side of the stem, the light catching their tips) and a mass of
# bougainvillea (the papery magenta bracts in threes, small green leaves among them), both with the sky cut out round them.
# Usage: python paint_plants.py <out dir>     (writes frond.webp, bougain.webp, bougain_wall.webp)
import math
import os
import random
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT = sys.argv[-1] if len(sys.argv) > 1 else '.'
os.makedirs(OUT, exist_ok=True)
SS = 2  # drawn at twice the size, then halved: soft edges


def col(c, a=255):
    return (int(max(0, min(1, c[0])) * 255), int(max(0, min(1, c[1])) * 255), int(max(0, min(1, c[2])) * 255), a)


def lerp(a, b, t):
    return [a[i] + (b[i] - a[i]) * t for i in range(3)]


# ---------------------------------------------------------------- the frond: 512 x 1024, the stem up the middle, v = 0 its base
def frond(seed, W=512, H=1024, dead=False):
    r = random.Random(seed)
    im = Image.new('RGBA', (W * SS, H * SS), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    cx = W * SS / 2
    dark = [0.1, 0.3, 0.13] if not dead else [0.42, 0.28, 0.14]
    mid = [0.22, 0.5, 0.18] if not dead else [0.62, 0.45, 0.22]
    lit = [0.62, 0.78, 0.3] if not dead else [0.85, 0.66, 0.36]
    n = 112
    for side in (-1, 1):
        for i in range(n):
            t = 0.04 + 0.95 * (i + r.uniform(-0.3, 0.3)) / n
            if r.random() < 0.05:
                continue  # a gap where a leaflet tore away
            y0 = (1 - t) * H * SS  # (the image's top is the tip)
            Lf = (math.sin(math.pi * min(1.0, t ** 0.75)) ** 0.55) * (W * SS * 0.49) * r.uniform(0.82, 1.0)
            if t > 0.9:
                Lf *= (1 - t) / 0.1 * 0.8 + 0.2
            ang = math.radians(r.uniform(32, 48) + t * 12)  # from the stem, toward the tip
            wid = SS * r.uniform(6.0, 9.5) * (1.0 - 0.45 * t)
            # the leaflet: a long thin blade, curved a little, pointed at its end
            pts_l, pts_r = [], []
            seg = 10
            bend = r.uniform(-0.12, 0.12)
            for k in range(seg + 1):
                s = k / seg
                a = ang + bend * s
                x = cx + side * math.sin(a) * Lf * s
                y = y0 - math.cos(a) * Lf * s
                w = wid * (math.sin(math.pi * min(1, s * 1.15)) ** 0.5 if s < 0.87 else max(0.0, (1 - s) / 0.13) * 0.6)
                nx, ny = math.cos(a) * side, math.sin(a)
                pts_l.append((x + nx * w * 0.5, y + ny * w * 0.5))
                pts_r.append((x - nx * w * 0.5, y - ny * w * 0.5))
            sh = r.uniform(0, 1)
            base = lerp(dark, mid, 0.35 + 0.5 * sh)
            d.polygon(pts_l + pts_r[::-1], fill=col(base))
            # its lit half and its tip, where the evening comes through
            hi = lerp(mid, lit, 0.4 + 0.5 * sh)
            pts_m = [((pl[0] + pr[0]) / 2, (pl[1] + pr[1]) / 2) for pl, pr in zip(pts_l, pts_r)]
            d.polygon(pts_l[3:] + pts_m[3:][::-1], fill=col(hi))
            # the midrib of the leaflet
            d.line(pts_m, fill=col(lerp(hi, [0.85, 0.85, 0.5], 0.4), 180), width=max(1, SS))
    # the stem: thick at the base, gone at the tip
    for k in range(60):
        t0, t1 = k / 60, (k + 1) / 60
        w = SS * (9 * (1 - t0) + 2)
        d.line([(cx, (1 - t0) * H * SS), (cx, (1 - t1) * H * SS)], fill=col(lerp([0.55, 0.5, 0.25], [0.35, 0.45, 0.2], t0)), width=int(w))
    im = im.resize((W, H), Image.LANCZOS)
    # a fringe of alpha that the alpha test cuts cleanly: thin edges held a little
    a = np.array(im)
    alpha = a[..., 3].astype(np.float32) / 255
    a[..., 3] = (np.clip((alpha - 0.15) / 0.5, 0, 1) * 255).astype(np.uint8)
    # (the colour bled out under the cut-away parts, so the mips do not darken the edges)
    rgb = Image.fromarray(a[..., :3])
    m = Image.fromarray(a[..., 3])
    bled = rgb.filter(ImageFilter.GaussianBlur(6))
    rgb = Image.composite(rgb, bled, m.point(lambda v: 255 if v > 8 else 0))
    out = Image.merge('RGBA', (*rgb.split(), m))
    return out


f1 = frond(11)
f2 = frond(23, dead=True)
# two in one picture: the living frond on the left, a dead one on the right
atlas = Image.new('RGBA', (1024, 1024))
atlas.paste(f1, (0, 0))
atlas.paste(f2, (512, 0))
atlas.save(os.path.join(OUT, 'frond.webp'), quality=92, method=6)


# ---------------------------------------------------------------- bougainvillea: two pictures side by side, 2048 x 1024
# the left a mass of it (sprays grown together, the leaves dark inside it and the bracts lit on top), the right a spray
# hanging down (its stems from the top middle, the bracts thick toward its tips)
def leaf(d, x, y, a, L, base):
    w = L * 0.55
    pts = []
    for k in range(12):
        th = k / 12 * 2 * math.pi
        px = math.cos(th) * L * 0.5
        py = math.sin(th) * w * 0.5 * (1 - 0.3 * math.cos(th))
        pts.append((x + px * math.cos(a) - py * math.sin(a), y + px * math.sin(a) + py * math.cos(a)))
    d.polygon(pts, fill=col(base))
    # its midrib
    d.line([(x - math.cos(a) * L * 0.4, y - math.sin(a) * L * 0.4), (x + math.cos(a) * L * 0.4, y + math.sin(a) * L * 0.4)],
           fill=col(lerp(base, [0.6, 0.75, 0.4], 0.35), 180), width=max(1, SS))


def bract(d, x, y, L, sh, hue, r):
    a0 = r.uniform(0, 2 * math.pi)
    base = lerp([0.55, 0.04, 0.34], [0.98, 0.14, 0.58], sh)
    base = lerp(base, [0.86, 0.1, 0.72], hue * 0.35)
    hi = lerp(base, [1.0, 0.6, 0.88], 0.45)
    for k in range(3):
        a = a0 + k * 2 * math.pi / 3 + r.uniform(-0.2, 0.2)
        pts = []
        for j in range(10):
            th = j / 10 * 2 * math.pi
            px = (math.cos(th) * 0.5 + 0.5) * L
            py = math.sin(th) * L * 0.42
            pts.append((x + px * math.cos(a) - py * math.sin(a), y + px * math.sin(a) + py * math.cos(a)))
        d.polygon(pts, fill=col(base))
        d.line([(x, y), (x + math.cos(a) * L * 0.85, y + math.sin(a) * L * 0.85)], fill=col(hi, 200), width=max(1, SS))
    d.ellipse([x - SS * 1.5, y - SS * 1.5, x + SS * 1.5, y + SS * 1.5], fill=col([0.98, 0.95, 0.75]))


def finish(im, S):
    im = im.resize(S, Image.LANCZOS)
    a = np.array(im)
    alpha = a[..., 3].astype(np.float32) / 255
    a[..., 3] = (np.clip((alpha - 0.15) / 0.5, 0, 1) * 255).astype(np.uint8)
    rgb = Image.fromarray(a[..., :3])
    m = Image.fromarray(a[..., 3])
    bled = rgb.filter(ImageFilter.GaussianBlur(8))
    rgb = Image.composite(rgb, bled, m.point(lambda v: 255 if v > 8 else 0))
    return Image.merge('RGBA', (*rgb.split(), m))


def mass(seed, S=1024):
    r = random.Random(seed)
    W = S * SS
    im = Image.new('RGBA', (W, W), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    c = W / 2
    lobes = [(r.uniform(-0.42, 0.42), r.uniform(-0.3, 0.38), r.uniform(0.13, 0.22)) for _ in range(9)]

    def place(spread=1.0):
        while True:
            lx, ly, ls = r.choice(lobes)
            x, y = lx + r.gauss(0, ls * spread), ly + r.gauss(0, ls * spread)
            if x * x + y * y < 0.93 * 0.93:
                return x, y
    # the leaves: those deep in the mass first and darkest, the outer ones over them, lighter
    leaves = []
    for i in range(5200):
        x, y = place(1.2)
        rr = math.hypot(x, y)
        leaves.append((rr, x, y))
    leaves.sort()
    for rr, x, y in leaves:
        depth = max(0.0, 1 - rr / 0.8)
        g = r.uniform(0, 1) * (1 - 0.6 * depth)
        base = lerp([0.07, 0.22, 0.09], [0.28, 0.52, 0.2], g)
        base = lerp(base, [0.04, 0.12, 0.06], 0.45 * depth)
        leaf(d, c + x * c, c + y * c, r.uniform(0, 2 * math.pi), SS * r.uniform(12, 22), base)
    # the bracts in clusters, most of them up where the sun is (the top of the picture), fewer low and in the middle
    for i in range(260):
        while True:
            x, y = place(0.95)
            if r.random() < 0.35 + 0.65 * (1 - (y + 1) / 2):
                break
        sh0 = min(1, max(0, 0.75 - 0.6 * (y + 0.4) + r.uniform(-0.2, 0.2)))
        hue0 = r.uniform(0, 1)
        for j in range(r.randrange(3, 9)):
            bract(d, c + x * c + r.gauss(0, SS * 9), c + y * c + r.gauss(0, SS * 9), SS * r.uniform(7, 11),
                  min(1, max(0, sh0 + r.uniform(-0.2, 0.2))), hue0, r)
    return finish(im, (S, S))


def cascade(seed, S=1024):
    r = random.Random(seed)
    W = S * SS
    im = Image.new('RGBA', (W, W), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    stems = []
    for k in range(13):
        x0 = W * (0.5 + r.uniform(-0.22, 0.22))
        L = W * r.uniform(0.45, 0.93)
        bend = r.uniform(-0.2, 0.2)
        pts = []
        for j in range(40):
            t = j / 39
            pts.append((x0 + W * bend * t * t + W * 0.02 * math.sin(t * 7 + k), W * 0.02 + L * t))
        stems.append(pts)
    for pts in stems:
        d.line(pts, fill=col([0.28, 0.2, 0.12]), width=max(1, SS * 2))
    # leaves all along the stems, bracts thick toward the tips
    for pts in stems:
        for j in range(3, len(pts)):
            t = j / (len(pts) - 1)
            x, y = pts[j]
            for q in range(7):
                g = r.uniform(0, 1)
                base = lerp([0.08, 0.24, 0.1], [0.3, 0.54, 0.22], g)
                spread = SS * (16 + 30 * (1 - t))
                leaf(d, x + r.gauss(0, spread), y + r.gauss(0, SS * 10), r.uniform(0, 2 * math.pi), SS * r.uniform(12, 21), base)
    for pts in stems:
        for j in range(6, len(pts)):
            t = j / (len(pts) - 1)
            if r.random() > 0.35 + 0.65 * t:
                continue
            x, y = pts[j]
            sh0, hue0 = r.uniform(0.3, 1), r.uniform(0, 1)
            for q in range(r.randrange(3, 8)):
                bract(d, x + r.gauss(0, SS * (14 + 18 * (1 - t))), y + r.gauss(0, SS * 10), SS * r.uniform(7, 10.5), sh0, hue0, r)
    return finish(im, (S, S))


def bougain(seed):
    out = Image.new('RGBA', (2048, 1024), (0, 0, 0, 0))
    out.paste(mass(seed), (0, 0))
    out.paste(cascade(seed + 1), (1024, 0))
    return out


bougain(7).save(os.path.join(OUT, 'bougain.webp'), quality=92, method=6)


# ---------------------------------------------------------------- the fronts' bougainvillea: four pictures, 2 x 2, 2048 x 2048
# (tools/street/bl_town.py: cell 0 a mass, 1 a spray hanging, 2 a looser mass full of flowers, 3 a long thin spray). Richer than
# the props' pair: the bracts in many more clusters, from a deep wine in the shade to a hot pink where the sun is, a few nearly
# white at the tips; the leaves fewer and darker, showing only between them
def rich_bract(d, x, y, L, sh, hue, r):
    a0 = r.uniform(0, 2 * math.pi)
    base = lerp([0.42, 0.02, 0.22], [1.0, 0.2, 0.6], sh)
    base = lerp(base, [0.82, 0.06, 0.62], hue * 0.45)
    hi = lerp(base, [1.0, 0.72, 0.9], 0.35 + 0.3 * sh)
    lo = lerp(base, [0.25, 0.0, 0.12], 0.45)
    for k in range(3):
        a = a0 + k * 2 * math.pi / 3 + r.uniform(-0.25, 0.25)
        pts = []
        for j in range(12):
            th = j / 12 * 2 * math.pi
            px = (math.cos(th) * 0.5 + 0.5) * L
            py = math.sin(th) * L * 0.44 * (1 - 0.25 * math.cos(th))
            pts.append((x + px * math.cos(a) - py * math.sin(a), y + px * math.sin(a) + py * math.cos(a)))
        d.polygon(pts, fill=col(lo if k == 2 and sh < 0.5 else base))
        # the papery veins, lit
        d.line([(x, y), (x + math.cos(a) * L * 0.9, y + math.sin(a) * L * 0.9)], fill=col(hi, 210), width=max(1, SS))
        b = a + 0.5
        d.line([(x + math.cos(a) * L * 0.3, y + math.sin(a) * L * 0.3), (x + math.cos(a) * L * 0.55 + math.cos(b) * L * 0.18,
                y + math.sin(a) * L * 0.55 + math.sin(b) * L * 0.18)], fill=col(hi, 150), width=max(1, SS // 2))
    d.ellipse([x - SS * 1.6, y - SS * 1.6, x + SS * 1.6, y + SS * 1.6], fill=col([0.99, 0.96, 0.8]))


def rich_mass(seed, S=1024, loose=False):
    r = random.Random(seed)
    W = S * SS
    im = Image.new('RGBA', (W, W), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    c = W / 2
    lobes = [(r.uniform(-0.45, 0.45), r.uniform(-0.35, 0.4), r.uniform(0.12, 0.2)) for _ in range(12 if loose else 9)]

    def place(spread=1.0):
        while True:
            lx, ly, ls = r.choice(lobes)
            x, y = lx + r.gauss(0, ls * spread), ly + r.gauss(0, ls * spread)
            if x * x + y * y < 0.94 * 0.94:
                return x, y
    leaves = []
    for i in range(3600 if loose else 4400):
        x, y = place(1.15)
        leaves.append((math.hypot(x, y), x, y))
    leaves.sort()
    for rr, x, y in leaves:
        depth = max(0.0, 1 - rr / 0.8)
        g = r.uniform(0, 1) * (1 - 0.6 * depth)
        base = lerp([0.05, 0.17, 0.08], [0.24, 0.45, 0.17], g)
        base = lerp(base, [0.03, 0.09, 0.05], 0.5 * depth)
        leaf(d, c + x * c, c + y * c, r.uniform(0, 2 * math.pi), SS * r.uniform(11, 20), base)
    # the bracts: in clusters all over, thickest and brightest at the top (where the sun is), deep in the shade below
    n = 720 if loose else 600
    items = []
    for i in range(n):
        x, y = place(1.0)
        items.append((y, x))
    # (the low ones first, those on top over them)
    items.sort(key=lambda t: -t[0])
    for y, x in items:
        sh0 = min(1, max(0, 0.82 - 0.62 * (y + 0.35) + r.uniform(-0.22, 0.22)))
        hue0 = r.uniform(0, 1)
        for j in range(r.randrange(4, 10)):
            rich_bract(d, c + x * c + r.gauss(0, SS * 10), c + y * c + r.gauss(0, SS * 10), SS * r.uniform(7.5, 12),
                       min(1, max(0, sh0 + r.uniform(-0.18, 0.18))), hue0, r)
    return finish(im, (S, S))


def rich_cascade(seed, S=1024, thin=False):
    r = random.Random(seed)
    W = S * SS
    im = Image.new('RGBA', (W, W), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    stems = []
    for k in range(9 if thin else 15):
        x0 = W * (0.5 + r.uniform(-0.12 if thin else -0.24, 0.12 if thin else 0.24))
        L = W * r.uniform(0.55, 0.95)
        bend = r.uniform(-0.15, 0.15)
        pts = []
        for j in range(44):
            t = j / 43
            pts.append((x0 + W * bend * t * t + W * 0.018 * math.sin(t * 8 + k), W * 0.02 + L * t))
        stems.append(pts)
    for pts in stems:
        d.line(pts, fill=col([0.24, 0.16, 0.1]), width=max(1, SS * 2))
    for pts in stems:
        for j in range(2, len(pts)):
            t = j / (len(pts) - 1)
            x, y = pts[j]
            for q in range(5):
                g = r.uniform(0, 1)
                base = lerp([0.05, 0.18, 0.08], [0.26, 0.48, 0.19], g)
                spread = SS * ((10 if thin else 16) + (18 if thin else 30) * (1 - t))
                leaf(d, x + r.gauss(0, spread), y + r.gauss(0, SS * 10), r.uniform(0, 2 * math.pi), SS * r.uniform(11, 19), base)
    for pts in stems:
        for j in range(3, len(pts)):
            t = j / (len(pts) - 1)
            if r.random() > 0.55 + 0.45 * t:
                continue
            x, y = pts[j]
            sh0, hue0 = min(1, max(0, 0.95 - 0.55 * t + r.uniform(-0.25, 0.2))), r.uniform(0, 1)
            for q in range(r.randrange(4, 9)):
                rich_bract(d, x + r.gauss(0, SS * ((10 if thin else 14) + 16 * (1 - t))), y + r.gauss(0, SS * 10),
                           SS * r.uniform(7.5, 11), sh0, hue0, r)
    return finish(im, (S, S))


def wall_atlas(seed):
    out = Image.new('RGBA', (2048, 2048), (0, 0, 0, 0))
    out.paste(rich_mass(seed), (0, 0))
    out.paste(rich_cascade(seed + 1), (1024, 0))
    out.paste(rich_mass(seed + 2, loose=True), (0, 1024))
    out.paste(rich_cascade(seed + 3, thin=True), (1024, 1024))
    return out


if os.environ.get('WALL_ONLY') or True:
    wall_atlas(11).save(os.path.join(OUT, 'bougain_wall.webp'), quality=90, method=6)
print('ok')
