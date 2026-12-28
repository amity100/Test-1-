# The supercar's graffiti (street/tex/livery.webp, 2048 x 1024): sprayed over its paint - clouds of colour, big strokes outlined
# in black, lightning, drips running from them, a spatter of dots, abstract tags. The top half of the picture is laid along its
# sides (u along its length, v up from the ground to 1.3 m), the bottom half over its top (u along it, v across it). No crowns,
# stars or smileys (the owner's word, 27.12). Made here from arithmetic: nothing taken from elsewhere.
#   python paint_livery.py <out dir>
import math
import os
import random
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT = sys.argv[-1] if len(sys.argv) > 1 else '.'
os.makedirs(OUT, exist_ok=True)
W, H = 2048, 1024
SS = 2
r = random.Random(27)

PINK = (255, 70, 175)
HOT = (255, 30, 120)
YELLOW = (255, 210, 50)
VIOLET = (130, 60, 230)
CYAN = (60, 210, 245)
WHITE = (255, 245, 235)
INK = (18, 8, 24)


def spray(layer, cx, cy, rad, col, n=260, a=70):
    d = ImageDraw.Draw(layer)
    for i in range(n):
        ang = r.uniform(0, 2 * math.pi)
        rr = abs(r.gauss(0, rad * 0.5))
        x, y = cx + math.cos(ang) * rr, cy + math.sin(ang) * rr
        s = r.uniform(2, 7) * SS
        d.ellipse([x - s, y - s, x + s, y + s], fill=col + (a,))


def curve(p0, p1, p2, p3, n=40):
    out = []
    for i in range(n + 1):
        t = i / n
        mt = 1 - t
        out.append((mt ** 3 * p0[0] + 3 * mt * mt * t * p1[0] + 3 * mt * t * t * p2[0] + t ** 3 * p3[0],
                    mt ** 3 * p0[1] + 3 * mt * mt * t * p1[1] + 3 * mt * t * t * p2[1] + t ** 3 * p3[1]))
    return out


def stroke(d, pts, w, col, outline=True):
    if outline:
        d.line(pts, fill=INK + (255,), width=int(w + 7 * SS), joint='curve')
        for p in (pts[0], pts[-1]):
            d.ellipse([p[0] - (w / 2 + 3.5 * SS), p[1] - (w / 2 + 3.5 * SS), p[0] + (w / 2 + 3.5 * SS), p[1] + (w / 2 + 3.5 * SS)], fill=INK + (255,))
    d.line(pts, fill=col + (255,), width=int(w), joint='curve')
    for p in (pts[0], pts[-1]):
        d.ellipse([p[0] - w / 2, p[1] - w / 2, p[0] + w / 2, p[1] + w / 2], fill=col + (255,))
    # the light along its top edge
    hi = tuple(min(255, int(c * 0.6 + 255 * 0.4)) for c in col)
    d.line([(x, y - w * 0.28) for x, y in pts], fill=hi + (200,), width=max(1, int(w * 0.16)), joint='curve')


def drip(d, x, y, L, w, col):
    d.line([(x, y), (x, y + L)], fill=col + (255,), width=int(w))
    d.ellipse([x - w * 0.8, y + L - w * 0.8, x + w * 0.8, y + L + w * 0.8], fill=col + (255,))


def bolt(d, x, y, s, col):
    pts = [(0, 0), (0.55, 0.0), (0.3, 0.42), (0.7, 0.42), (0.1, 1.15), (0.28, 0.58), (-0.05, 0.58)]
    P = [(x + px * s, y + py * s) for px, py in pts]
    d.polygon(P, fill=col + (255,), outline=INK + (255,), width=int(4 * SS))


def tag(d, x, y, s, col):
    # an abstract tag: a loop, a long underline with a flick (letters nobody can read)
    pts = []
    for i in range(60):
        t = i / 59
        a = t * math.pi * 5.2
        pts.append((x + t * s * 3.2 + math.cos(a) * s * 0.32, y + math.sin(a) * s * 0.45 - t * s * 0.25))
    d.line(pts, fill=col + (255,), width=int(5 * SS), joint='curve')
    d.line([(x - s * 0.2, y + s * 0.7), (x + s * 3.6, y + s * 0.45), (x + s * 3.9, y + s * 0.1)], fill=col + (255,), width=int(4 * SS), joint='curve')


def panel(Wp, Hp, side):
    """One half: Wp x Hp at SS, transparent where the car's own paint shows."""
    im = Image.new('RGBA', (Wp, Hp), (0, 0, 0, 0))
    # the clouds of colour first, soft
    mist = Image.new('RGBA', (Wp, Hp), (0, 0, 0, 0))
    for k in range(26):
        spray(mist, r.uniform(0, Wp), r.uniform(Hp * 0.15, Hp * 0.95), r.uniform(80, 220) * SS,
              r.choice([PINK, VIOLET, HOT, VIOLET, CYAN]), n=520, a=95)
    mist = mist.filter(ImageFilter.GaussianBlur(10 * SS))
    im.alpha_composite(mist)
    d = ImageDraw.Draw(im)
    # bubbles: big soft-edged shapes, outlined, a highlight in each
    for k in range(6 if side else 4):
        cx, cy = r.uniform(0.05, 0.95) * Wp, r.uniform(0.35, 0.85) * Hp
        R0 = r.uniform(70, 140) * SS
        col = r.choice([PINK, VIOLET, HOT, PINK, VIOLET, CYAN])
        ph = [r.uniform(0, 6.28) for _ in range(3)]
        pts = []
        for i in range(48):
            a = i / 48 * 2 * math.pi
            rr = R0 * (1 + 0.18 * math.sin(3 * a + ph[0]) + 0.1 * math.sin(5 * a + ph[1]) + 0.06 * math.sin(7 * a + ph[2]))
            pts.append((cx + math.cos(a) * rr * 1.5, cy + math.sin(a) * rr))
        d.polygon(pts, fill=col + (255,), outline=INK + (255,), width=int(6 * SS))
        hi = tuple(min(255, int(c * 0.5 + 255 * 0.5)) for c in col)
        d.ellipse([cx - R0 * 0.9, cy - R0 * 0.75, cx - R0 * 0.3, cy - R0 * 0.45], fill=hi + (220,))
        for j in range(r.randrange(1, 4)):
            q = pts[r.randrange(8, 20)]
            drip(d, q[0], q[1], r.uniform(50, 150) * SS, r.uniform(8, 14) * SS, col)
    # big flowing strokes along the length, rising toward the tail
    for k in range(7 if side else 5):
        y0 = r.uniform(Hp * 0.3, Hp * 0.85)
        x0 = r.uniform(-Wp * 0.1, Wp * 0.4)
        x3 = x0 + r.uniform(Wp * 0.35, Wp * 0.8)
        p = curve((x0, y0), (x0 + Wp * 0.12, y0 - r.uniform(-1, 1) * Hp * 0.75), (x3 - Wp * 0.12, y0 + r.uniform(-1, 1) * Hp * 0.75),
                  (x3, y0 - r.uniform(0, 0.3) * Hp))
        # (the owner's picture: a pink and violet car, the gold only here and there)
        col = r.choice([PINK, VIOLET, HOT, PINK, VIOLET, CYAN, HOT, YELLOW])
        w = r.uniform(45, 100) * SS
        stroke(d, p, w, col)
        # drips from its lowest points
        for j in range(r.randrange(1, 5)):
            q = p[r.randrange(5, len(p) - 5)]
            drip(d, q[0], q[1] + w * 0.3, r.uniform(40, 160) * SS, r.uniform(6, 11) * SS, col)
    # lightning
    for k in range(4 if side else 2):
        bolt(d, r.uniform(0.05, 0.9) * Wp, r.uniform(0.2, 0.6) * Hp, r.uniform(90, 150) * SS, r.choice([YELLOW, YELLOW, CYAN]))
    # tags
    for k in range(3 if side else 2):
        tag(d, r.uniform(0.05, 0.75) * Wp, r.uniform(0.35, 0.8) * Hp, r.uniform(28, 46) * SS, r.choice([WHITE, INK, YELLOW]))
    # spatter
    for k in range(450):
        x, y = r.uniform(0, Wp), r.uniform(0, Hp)
        s = abs(r.gauss(0, 2.2)) * SS + SS
        d.ellipse([x - s, y - s, x + s, y + s], fill=r.choice([PINK, HOT, VIOLET, YELLOW, CYAN]) + (230,))
    return im


img = Image.new('RGBA', (W * SS, H * SS), (0, 0, 0, 0))
img.alpha_composite(panel(W * SS, H * SS // 2, True), (0, 0))
img.alpha_composite(panel(W * SS, H * SS // 2, False), (0, H * SS // 2))
img = img.resize((W, H), Image.LANCZOS)
p = os.path.join(OUT, 'livery.webp')
img.save(p, quality=90, method=6)
print('livery.webp', img.size, os.path.getsize(p) // 1024, 'KB')
