# The boulevard's cars, all of them our own: a low wedge of a sports car in its racing paint (twin stripes over it, a
# stripe down each side), a big two-tone sedan with chrome down its flanks, and a convertible with its top down, its seats
# and wheel showing. Each body is lofted: cross sections along its length, each a curve from the sill up the flank to the
# roof, their heights and widths following the car's lines in profile and plan, the wheel arches cut round the wheels.
# Each car's wheel is its own model, its hub at its origin and its axle along x, for the page to turn.
# Usage: bpyenv/bin/python bl_cars.py <out dir>        (writes cars.glb, cars.json)
import json
import math
import os
import sys

import bpy  # (first: it brings bmesh and mathutils with it)
import bmesh
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bl_common import Geo, bake_ao, build, export, g2b, reset  # noqa: E402

OUT = sys.argv[-1]
# the cars' paint slots (street/js/world/cars.js has their colours, a set for each paint job)
PAINT, STRIPE, STRIPE2, TRIM, GLASS, CHROME, LIGHT_F, LIGHT_R, GRILLE, SEAM, SEAT, DASH, TYRE, RIM, DISC, CALIPER, \
    PLATE, WALL = range(18)


def smooth(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def table(pts, t):
    """A curve through (t, value) points, eased between them."""
    if t <= pts[0][0]:
        return pts[0][1]
    for (t0, v0), (t1, v1) in zip(pts, pts[1:]):
        if t <= t1:
            u = (t - t0) / (t1 - t0)
            u = u * u * (3 - 2 * u)
            return v0 + (v1 - v0) * u
    return pts[-1][1]


def catmull(pts, counts):
    """Points along a Catmull-Rom curve through pts, counts[i] samples from pts[i] (inclusive) toward pts[i+1]; the last
    point appended. Each sample tagged with the interval it is in."""
    out = []
    n = len(pts)
    for i in range(n - 1):
        p0 = pts[max(i - 1, 0)]
        p1, p2 = pts[i], pts[i + 1]
        p3 = pts[min(i + 2, n - 1)]
        for k in range(counts[i]):
            u = k / counts[i]
            u2, u3 = u * u, u * u * u
            q = [0.5 * ((2 * p1[c]) + (-p0[c] + p2[c]) * u + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * u2 +
                        (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * u3) for c in range(2)]
            out.append((q[0], q[1], i))
    out.append((pts[-1][0], pts[-1][1], n - 2))
    return out


# the section's control points, bottom middle to top middle on the right side, and what each interval is
SEG = ['bottom', 'bottom', 'rocker', 'side', 'side', 'side', 'green', 'green', 'roof', 'roof']
CNT = [2, 2, 2, 2, 3, 2, 3, 3, 2, 2]
CNT_LO = [1, 1, 1, 1, 2, 1, 1, 2, 1, 1]
# (the far version of each car: the same shapes, built from fewer rows and fewer points round each section)
LO = [False]


def section(sp, t):
    w = table(sp['w'], t)
    yb = table(sp['yb'], t)
    yh = table(sp['yh'], t)
    ys = yb + (yh - yb) * table(sp['ys'], t)
    cab = sp['cab'][0] < t < sp['cab'][1]
    yr = table(sp['roof'], t) if cab else yh
    yr = max(yr, yh)
    gw = table(sp.get('gw', [(0, 0.66), (1, 0.66)]), t)
    pts = [(0.0, yb), (0.5 * w, yb), (0.86 * w, yb + 0.005), (0.97 * w, yb + 0.08), (w, ys), (0.985 * w, yh - 0.05),
           (0.93 * w, yh)]
    if yr > yh + 0.02:
        pts += [(0.8 * w, yh + 0.38 * (yr - yh)), (gw * w, yr - 0.035), (0.33 * w, yr), (0.0, yr + 0.008)]
    else:
        crown = sp.get('crown', 0.05)
        # (the supercar's hips: its fenders standing over the wheels, the hood and the deck between them lower)
        hip = table(sp['hips'], t) if 'hips' in sp else 0.0
        pts += [(0.84 * w, yh + 0.3 * crown - 0.2 * hip), (gw * w, yh + 0.6 * crown - 0.75 * hip), (0.33 * w, yh + 0.9 * crown - hip),
                (0.0, yh + crown - hip)]
    return catmull(pts, CNT_LO if LO[0] else CNT), dict(w=w, yb=yb, yh=yh, ys=ys, yr=yr, cab=cab)


def loft(g, sp):
    L = sp['L']
    nt = 26 if LO[0] else sp['nt']
    ts = sorted(set([i / nt for i in range(nt + 1)] + sp.get('extra_t', [])))
    rings, info = [], []
    for t in ts:
        half, inf = section(sp, t)
        z = -L / 2 + t * L
        right = [(x, y, z, SEG[seg]) for (x, y, seg) in half]
        left = [(-x, y, z, SEG[seg]) for (x, y, seg) in reversed(half[1:-1])]
        rings.append(right + left)
        info.append(inf)
    # the wheel arches: what lies inside an arch's circle (seen from the side) on the outer part of the body is cut away;
    # the corners at the cut's edge moved onto the circle; the arch lined, its inner wall closed
    n = len(rings[0])
    P = [[Vector(r[:3]) for r in ring] for ring in rings]
    inside = [[False] * n for _ in rings]
    for i, ring in enumerate(rings):
        w = info[i]['w']
        for j, (x, y, z, seg) in enumerate(ring):
            for (wz, ar, ay) in sp['arches']:
                dz, dy = z - wz, y - ay
                d = math.hypot(dz, dy)
                if d < ar and abs(x) > 0.55 * w:
                    inside[i][j] = True
                    if d < 1e-6:
                        dz, dy, d = 0.0, 1.0, 1.0
                    k = ar / d
                    P[i][j] = Vector((x, ay + dy * k, wz + dz * k))
    # the surface's own normals, from its grid
    N = []
    for i in range(len(rings)):
        row = []
        for j in range(n):
            a = P[min(i + 1, len(rings) - 1)][j] - P[max(i - 1, 0)][j]
            b = P[i][(j + 1) % n] - P[i][(j - 1) % n]
            nv = b.cross(a)
            if nv.length < 1e-9:
                nv = Vector((P[i][j].x, 0.3, 0))
            nv.normalize()
            c = Vector((0, info[i]['yb'] + 0.3, P[i][j].z))
            if nv.dot(P[i][j] - c) < 0:
                nv = -nv
            row.append(nv)
        N.append(row)
    key = ('loft', id(sp))
    for i in range(len(rings) - 1):
        for j in range(n):
            j2 = (j + 1) % n
            corners = ((i, j), (i, j2), (i + 1, j2), (i + 1, j))
            if all(inside[a][b] for a, b in corners):
                continue
            a, b, c, d = (P[x][y] for x, y in corners)
            mid = (a + b + c + d) / 4
            t = (ts[i] + ts[i + 1]) / 2
            seg = rings[i][j][3]
            # (the convertible's cockpit: the deck left open over it)
            if 'tub' in sp and sp['tub'][0] < t < sp['tub'][1] and seg in ('green', 'roof') and abs(mid.x) < 0.8 * info[i]['w']:
                continue
            slot, mat = sp['paint_of'](sp, t, seg, mid, info[i])
            idx = []
            for (ii, jj) in corners:
                vi = g.svert((key, ii, jj, slot), tuple(P[ii][jj]), slot)
                g.N[vi] = tuple(N[ii][jj])
                idx.append(vi)
            g.face(idx, mat, None, True)
    for (wz, ar, ay) in sp['arches']:
        t = (wz + L / 2) / L
        w = table(sp['w'], t)
        yb = table(sp['yb'], t)
        th0 = math.asin(max(-1.0, min(1.0, (yb - 0.01 - ay) / ar)))
        m = 20
        arc = [th0 + (math.pi - 2 * th0) * k / m for k in range(m + 1)]
        for s in (1, -1):
            xo, xi = s * w * 1.03, s * 0.55 * w
            # the lining: the arch's roof, facing down and in toward the wheel
            for k in range(m):
                a0, a1 = arc[k], arc[k + 1]
                p = [Vector((xo, ay + math.sin(a0) * ar, wz + math.cos(a0) * ar)), Vector((xo, ay + math.sin(a1) * ar, wz + math.cos(a1) * ar)),
                     Vector((xi, ay + math.sin(a1) * ar, wz + math.cos(a1) * ar)), Vector((xi, ay + math.sin(a0) * ar, wz + math.cos(a0) * ar))]
                cen = Vector((0, ay, wz))
                nrm = (p[1] - p[0]).cross(p[3] - p[0])
                if nrm.dot(Vector((0, cen.y, cen.z)) - Vector((0, p[0].y, p[0].z))) < 0:
                    p.reverse()
                g.poly(p, 'rubber', TRIM)
            # the inner wall, facing out
            pts = [Vector((xi, ay + math.sin(a) * ar, wz + math.cos(a) * ar)) for a in arc]
            pts.append(Vector((xi, yb - 0.01, wz)))
            nrm = Vector((0, 0, 0))
            for k in range(len(pts)):
                p0, p1 = pts[k], pts[(k + 1) % len(pts)]
                nrm += Vector(((p0.y - p1.y) * (p0.z + p1.z), (p0.z - p1.z) * (p0.x + p1.x), (p0.x - p1.x) * (p0.y + p1.y)))
            if nrm.x * s < 0:
                pts.reverse()
            g.poly(pts, 'rubber', TRIM)
    # the nose and the tail: each end closed by a cap
    for (i, cap_slot, sign) in ((0, sp['nose'], -1), (len(rings) - 1, sp['tail'], 1)):
        pts = [tuple(q) for q in P[i]]
        idx = [g.vert(q, cap_slot) for q in pts]
        nrm = Vector((0, 0, 0))
        for k in range(len(pts)):
            p0, p1 = Vector(pts[k]), Vector(pts[(k + 1) % len(pts)])
            nrm += Vector(((p0.y - p1.y) * (p0.z + p1.z), (p0.z - p1.z) * (p0.x + p1.x), (p0.x - p1.x) * (p0.y + p1.y)))
        if nrm.z * sign < 0:
            idx.reverse()
        mat = 'rubber' if cap_slot in (TRIM, GRILLE) else 'carpaint'
        g.face(idx, mat, None, False)
    return info


# ---------------------------------------------------------------- how each car is painted, face by face
def gt_paint(sp, t, seg, p, inf):
    x, y, z = p
    ax = abs(x)
    w = inf['w']
    if seg == 'bottom':
        return TRIM, 'rubber'
    if seg == 'rocker':
        return TRIM, 'rubber'
    if seg == 'side':
        if t < 0.07 and y > inf['yh'] - 0.12 and ax > 0.45 * w:
            return LIGHT_F, 'neon'
        if t > 0.955 and y > inf['yh'] - 0.15 and y < inf['yh'] - 0.04:
            return LIGHT_R, 'neon'
        # the side stripe, rising toward the back like the car's wedge
        ys = inf['ys'] + 0.06 + 0.1 * t
        if 0.1 < t < 0.93 and abs(y - ys) < 0.035:
            return STRIPE2, 'carpaint'
        for td in sp['doors']:
            if abs(t - td) < 0.0022 and y > inf['yb'] + 0.12:
                return SEAM, 'rubber'
        if t < 0.03 and y < inf['yb'] + 0.13:
            return GRILLE, 'rubber'
        return PAINT, 'carpaint'
    a, b = sp['cab']
    if seg == 'green' and inf['cab']:
        if a + 0.012 < t < b - 0.015 and not (abs(t - sp['bpillar']) < 0.012):
            return GLASS, 'glass'
        return TRIM, 'rubber'
    if seg == 'roof' and inf['cab']:
        if a + 0.012 < t < sp['ws'] or sp['rw'] < t < b - 0.015:
            return GLASS, 'glass'
    if 0.07 < ax < 0.25 and 0.02 < t < 0.985:
        return STRIPE, 'carpaint'
    # the vents on the hood, behind the engine's air
    if seg == 'roof' and 0.2 < t < 0.3 and 0.3 < ax / w < 0.55:
        return GRILLE, 'rubber'
    return PAINT, 'carpaint'


def hyper_paint(sp, t, seg, p, inf):
    x, y, z = p
    ax = abs(x)
    w = inf['w']
    if seg in ('bottom', 'rocker'):
        return TRIM, 'rubber'
    if seg == 'side':
        # the headlights: thin slits at the nose's corners
        if t < 0.06 and y > inf['yh'] - 0.1 and ax > 0.5 * w:
            return LIGHT_F, 'neon'
        # the tail, as the owner's picture has it: painted like the rest, a blade of light at each corner reaching in, the black
        # panel low under them (the exhausts, the diffuser)
        if t > 0.97 and inf['yh'] - 0.23 < y < inf['yh'] - 0.15 and ax > 0.5 * w:
            return LIGHT_R, 'neon'
        if t > 0.965 and y < inf['yb'] + 0.2:
            return TRIM, 'rubber'
        # the intake cut into the flank behind the door, its mouth black
        if 0.6 < t < 0.7 and inf['ys'] - 0.05 < y < inf['ys'] + 0.12 and ax > 0.9 * w:
            return GRILLE, 'rubber'
        for td in sp['doors']:
            if abs(t - td) < 0.0022 and y > inf['yb'] + 0.12:
                return SEAM, 'rubber'
        if t < 0.035 and y < inf['yb'] + 0.12:
            return GRILLE, 'rubber'
        return PAINT, 'carpaint'
    a, b = sp['cab']
    if seg == 'green' and inf['cab']:
        if a + 0.012 < t < b - 0.02:
            return GLASS, 'glass'
        return TRIM, 'rubber'
    if seg == 'roof' and inf['cab']:
        if a + 0.012 < t < sp['ws']:
            return GLASS, 'glass'
        # the engine's cover behind the cabin: louvres in it
        if sp['rw'] < t < b - 0.01 and ax < 0.55 * w:
            return GRILLE, 'rubber'
    if seg == 'roof' and 0.12 < t < 0.24 and 0.25 < ax / w < 0.6:
        return GRILLE, 'rubber'
    return PAINT, 'carpaint'


def sedan_paint(sp, t, seg, p, inf):
    x, y, z = p
    ax = abs(x)
    w = inf['w']
    if seg == 'bottom':
        return TRIM, 'rubber'
    if seg == 'rocker':
        return CHROME, 'chrome'
    if seg == 'side':
        if t < 0.04 and y > inf['yh'] - 0.14 and ax > 0.5 * w:
            return LIGHT_F, 'neon'
        if t < 0.035 and y > inf['yb'] + 0.08:
            return CHROME, 'chrome'
        if t > 0.965 and y > inf['yh'] - 0.16 and y < inf['yh'] - 0.03:
            return LIGHT_R, 'neon'
        if t < 0.025 or t > 0.975:
            return CHROME, 'chrome'
        # the chrome strake down the flank; the lower body the second colour (two tone)
        if abs(y - (inf['ys'] - 0.02)) < 0.012 and 0.04 < t < 0.96:
            return CHROME, 'chrome'
        for td in sp['doors']:
            if abs(t - td) < 0.0022 and y > inf['yb'] + 0.12:
                return SEAM, 'rubber'
        if y < inf['ys'] - 0.02:
            return STRIPE2, 'carpaint'
        return PAINT, 'carpaint'
    a, b = sp['cab']
    if seg == 'green' and inf['cab']:
        pill = any(abs(t - q) < 0.011 for q in sp['pillars'])
        if a + 0.012 < t < b - 0.012 and not pill:
            return GLASS, 'glass'
        return CHROME if seg == 'green' and not pill else STRIPE, ('chrome' if not pill else 'carpaint')
    if seg == 'roof' and inf['cab']:
        if a + 0.012 < t < sp['ws'] or sp['rw'] < t < b - 0.012:
            return GLASS, 'glass'
        return STRIPE, 'carpaint'
    return PAINT, 'carpaint'


def conv_paint(sp, t, seg, p, inf):
    x, y, z = p
    ax = abs(x)
    w = inf['w']
    if seg == 'bottom':
        return TRIM, 'rubber'
    if seg == 'rocker':
        return CHROME, 'chrome'
    if seg == 'side':
        if t < 0.045 and y > inf['yh'] - 0.13 and ax > 0.45 * w:
            return LIGHT_F, 'neon'
        if t > 0.96 and y > inf['yh'] - 0.2 and ax > 0.55 * w:
            return LIGHT_R, 'neon'
        if t < 0.025 or t > 0.98:
            return CHROME, 'chrome'
        if abs(y - (inf['yh'] - 0.035)) < 0.01 and 0.05 < t < 0.95:
            return CHROME, 'chrome'
        for td in sp['doors']:
            if abs(t - td) < 0.0022 and y > inf['yb'] + 0.12:
                return SEAM, 'rubber'
        return PAINT, 'carpaint'
    # the open cockpit: no roof; the deck round it the paint, the tub inside it trimmed
    if sp['tub'][0] < t < sp['tub'][1] and ax < 0.8 * w:
        return SEAT, 'leather'
    return PAINT, 'carpaint'


# ---------------------------------------------------------------- the three cars
GT = dict(
    name='gt', L=4.45, nt=70, track=1.64, R=0.335, tw=0.25, axles=(0.215, 0.805), paint_of=gt_paint, nose=GRILLE, tail=TRIM,
    w=[(0, 0.74), (0.05, 0.87), (0.2, 0.97), (0.4, 0.93), (0.56, 0.925), (0.77, 0.985), (0.93, 0.95), (1, 0.86)],
    yb=[(0, 0.25), (0.07, 0.165), (0.93, 0.165), (1, 0.27)],
    yh=[(0, 0.44), (0.05, 0.6), (0.2, 0.7), (0.36, 0.77), (0.42, 0.81), (0.8, 0.9), (0.95, 0.9), (1, 0.84)],
    ys=[(0, 0.55), (1, 0.45)],
    cab=(0.375, 0.87), roof=[(0.375, 0.79), (0.5, 1.15), (0.6, 1.18), (0.72, 1.1), (0.87, 0.9)],
    gw=[(0, 0.6), (0.5, 0.6), (1, 0.66)], ws=0.535, rw=0.69, bpillar=0.63, doors=[0.4, 0.665], crown=0.045,
    extra_t=[0.3978, 0.4, 0.4022, 0.6628, 0.665, 0.6672],
)
HYPER = dict(
    name='hyper', L=4.6, nt=80, track=1.72, R=0.35, tw=0.3, axles=(0.2, 0.79), paint_of=hyper_paint, nose=GRILLE, tail=PAINT,
    w=[(0, 0.8), (0.05, 0.93), (0.18, 1.0), (0.4, 0.95), (0.55, 0.93), (0.72, 1.04), (0.82, 1.06), (0.93, 1.0), (1, 0.86)],
    yb=[(0, 0.22), (0.06, 0.14), (0.94, 0.14), (1, 0.26)],
    yh=[(0, 0.4), (0.06, 0.55), (0.2, 0.66), (0.33, 0.74), (0.4, 0.78), (0.72, 0.86), (0.86, 0.89), (0.95, 0.87), (1, 0.78)],
    hips=[(0, 0.02), (0.08, 0.06), (0.3, 0.07), (0.36, 0.05), (0.86, 0.07), (0.92, 0.11), (1, 0.12)],
    ys=[(0, 0.5), (0.5, 0.42), (1, 0.48)],
    cab=(0.36, 0.86), roof=[(0.36, 0.78), (0.48, 1.08), (0.58, 1.13), (0.68, 1.08), (0.86, 0.9)],
    gw=[(0, 0.6), (0.5, 0.56), (1, 0.62)], ws=0.55, rw=0.68, bpillar=0.62, doors=[0.4, 0.63], crown=0.05,
    extra_t=[0.3978, 0.4, 0.4022, 0.6278, 0.63, 0.6322],
)
SEDAN = dict(
    name='sedan', L=4.9, nt=70, track=1.6, R=0.34, tw=0.22, axles=(0.2, 0.775), paint_of=sedan_paint, nose=GRILLE, tail=STRIPE2,
    w=[(0, 0.84), (0.05, 0.92), (0.2, 0.95), (0.5, 0.95), (0.8, 0.95), (0.95, 0.93), (1, 0.88)],
    yb=[(0, 0.28), (0.06, 0.2), (0.94, 0.2), (1, 0.3)],
    yh=[(0, 0.66), (0.05, 0.76), (0.3, 0.82), (0.36, 0.86), (0.7, 0.92), (0.8, 0.93), (0.97, 0.9), (1, 0.84)],
    ys=[(0, 0.5), (1, 0.5)],
    cab=(0.34, 0.76), roof=[(0.34, 0.86), (0.45, 1.36), (0.66, 1.38), (0.74, 1.12), (0.76, 0.93)],
    gw=[(0, 0.72), (1, 0.72)], ws=0.44, rw=0.68, pillars=[0.555], doors=[0.36, 0.555, 0.735], crown=0.035,
    extra_t=[0.3578, 0.36, 0.3622, 0.5528, 0.555, 0.5572, 0.7328, 0.735, 0.7372],
)
CONV = dict(
    name='conv', L=4.7, nt=70, track=1.58, R=0.34, tw=0.21, axles=(0.21, 0.78), paint_of=conv_paint, nose=GRILLE, tail=PAINT,
    w=[(0, 0.8), (0.05, 0.9), (0.2, 0.93), (0.5, 0.92), (0.8, 0.94), (0.95, 0.9), (1, 0.82)],
    yb=[(0, 0.27), (0.06, 0.2), (0.94, 0.2), (1, 0.29)],
    yh=[(0, 0.62), (0.06, 0.74), (0.32, 0.8), (0.4, 0.82), (0.75, 0.84), (0.93, 0.86), (1, 0.8)],
    ys=[(0, 0.55), (1, 0.55)],
    cab=(2, 2), roof=[(0, 0), (1, 0)], tub=(0.4, 0.8), doors=[0.4, 0.62], crown=0.03,
    extra_t=[0.3978, 0.4, 0.4022, 0.6178, 0.62, 0.6222],
)


def windscreen(g, sp, t0, t1, top, slot=GLASS):
    """The convertible's windscreen and its chrome frame, standing up from the deck at t0, leaning back to t1."""
    L = sp['L']
    z0, z1 = -L / 2 + t0 * L, -L / 2 + t1 * L
    i0 = section(sp, t0)[1]
    w = i0['w'] * 0.82
    yb = i0['yh'] + 0.02
    a, b = Vector((-w, yb, z0)), Vector((w, yb, z0))
    c, d = Vector((w * 0.92, top, z1)), Vector((-w * 0.92, top, z1))
    g.poly([a, b, c, d], 'glass', slot)
    g.poly([d, c, b, a], 'glass', slot)
    for p, q in ((a, d), (b, c), (d, c)):
        g.tube([p, q], 0.016, n=6, mat='chrome', slot=CHROME)


def interior(g, sp):
    """Seats, a dashboard and a steering wheel in the convertible's cockpit."""
    L = sp['L']
    t0, t1 = sp['tub']
    z0, z1 = -L / 2 + t0 * L, -L / 2 + t1 * L
    inf = section(sp, (t0 + t1) / 2)[1]
    floor = inf['yb'] + 0.12
    w = inf['w'] * 0.8
    g.box((-w, floor - 0.02, z0), (w, floor, z1), 0.0, 1, 'leather', SEAT)
    for zc in (z0 + 0.62 * (z1 - z0), z0 + 0.95 * (z1 - z0) - 0.18):
        for s in (-1, 1):
            g.box((s * 0.42 - 0.23, floor, zc - 0.24), (s * 0.42 + 0.23, floor + 0.26, zc + 0.22), 0.06, 3, 'leather', SEAT)
            g.box((s * 0.42 - 0.22, floor + 0.2, zc + 0.16), (s * 0.42 + 0.22, floor + 0.64, zc + 0.27), 0.05, 3, 'leather', SEAT)
            g.box((s * 0.42 - 0.11, floor + 0.64, zc + 0.18), (s * 0.42 + 0.11, floor + 0.8, zc + 0.26), 0.04, 3, 'leather', SEAT)
    # the dashboard, the steering wheel before the left seat
    g.box((-w, inf['yh'] - 0.12, z0 - 0.02), (w, inf['yh'] + 0.02, z0 + 0.22), 0.05, 2, 'leather', DASH)
    ring = []
    cz = z0 + 0.36
    for k in range(25):
        a = 2 * math.pi * k / 24
        ring.append((-0.42 + math.cos(a) * 0.19, inf['yh'] + 0.02 + math.sin(a) * 0.19 * 0.9, cz + math.sin(a) * 0.08))
    g.tube(ring, 0.016, n=6, mat='leather', slot=DASH, caps=False)
    g.cyl((-0.42, inf['yh'] - 0.02, cz - 0.04), (-0.42, inf['yh'] - 0.18, cz - 0.24), 0.025, n=6, mat='chrome', slot=CHROME)


def mirrors(g, sp):
    L = sp['L']
    t = sp['cab'][0] + 0.03 if sp['cab'][0] < 1 else 0.41
    inf = section(sp, t)[1]
    z = -L / 2 + t * L
    for s in (-1, 1):
        x = s * (inf['w'] * 0.93)
        y = inf['yh'] + 0.05
        g.cyl((x, y, z), (x + s * 0.1, y + 0.03, z + 0.02), 0.012, n=6, mat='carpaint', slot=PAINT)
        g.box((x + s * 0.08, y - 0.03, z - 0.035), (x + s * 0.24, y + 0.075, z + 0.06), 0.03, 2, 'carpaint', PAINT)
        g.box((x + s * 0.085 + (0 if s > 0 else 0.0), y - 0.02, z - 0.04), (x + s * 0.235, y + 0.065, z - 0.03), 0.0, 1, 'chrome', CHROME)


def details(g, sp):
    """Plates, the GT's wing and exhausts, the bumpers' chrome on the others."""
    L = sp['L']
    i1 = section(sp, 1.0)[1]
    i0 = section(sp, 0.0)[1]
    zt, zf = L / 2, -L / 2
    g.box((-0.26, i1['yb'] + 0.12, zt - 0.01), (0.26, i1['yb'] + 0.25, zt + 0.012), 0.01, 1, 'paint', PLATE)
    g.box((-0.26, i0['yb'] + 0.03, zf - 0.012), (0.26, i0['yb'] + 0.15, zf + 0.01), 0.01, 1, 'paint', PLATE)
    if sp['name'] == 'hyper':
        zw = -L / 2 + 0.95 * L
        yh = section(sp, 0.95)[1]['yh']
        # the swan necks: rising from the deck, curving back over to hold the wing from above
        for sx in (-0.42, 0.42):
            # (from the deck, which lies lower than the fenders' line between them)
            pts = [(sx, yh - 0.12, zw - 0.28), (sx, yh + 0.16, zw - 0.18), (sx, yh + 0.36, zw - 0.02), (sx, yh + 0.38, zw + 0.1)]
            for (a0, a1) in zip(pts, pts[1:]):
                g.box((sx - 0.018, min(a0[1], a1[1]) - 0.03, min(a0[2], a1[2]) - 0.03), (sx + 0.018, max(a0[1], a1[1]) + 0.03,
                      max(a0[2], a1[2]) + 0.03), 0.01, 1, 'rubber', TRIM)
        # the wing: a curved blade, its end plates
        for k in range(6):
            u0, u1 = k / 6, (k + 1) / 6
            za, zb = zw - 0.1 + 0.42 * u0, zw - 0.1 + 0.42 * u1
            ya, yb2 = yh + 0.3 + 0.07 * math.sin(u0 * math.pi) - 0.05 * u0, yh + 0.3 + 0.07 * math.sin(u1 * math.pi) - 0.05 * u1
            g.box((-0.98, min(ya, yb2) - 0.012, za), (0.98, max(ya, yb2) + 0.012, zb), 0.004, 1, 'carpaint', STRIPE)
        for sx in (-1, 1):
            g.box((sx * 0.98 - 0.012, yh + 0.18, zw - 0.14), (sx * 0.98 + 0.012, yh + 0.44, zw + 0.36), 0.008, 1, 'carpaint', STRIPE2)
        # the diffuser: fins under the tail
        for k in range(7):
            x = -0.6 + k * 0.2
            g.box((x - 0.012, i1['yb'] - 0.05, zt - 0.45), (x + 0.012, i1['yb'] + 0.14, zt + 0.02), 0.004, 1, 'rubber', TRIM)
        for sx in (-1, 1):
            for k in (0, 1):
                x = sx * (0.1 + 0.13 * k)
                g.cyl((x, i1['yb'] + 0.17, zt - 0.2), (x, i1['yb'] + 0.17, zt + 0.03), 0.045, n=14, mat='chrome', slot=CHROME)
                g.cyl((x, i1['yb'] + 0.17, zt + 0.031), (x, i1['yb'] + 0.17, zt + 0.032), 0.034, n=14, mat='rubber', slot=TRIM, caps=True)
        # the lip under the nose
        g.box((-0.9, i0['yb'] - 0.03, zf - 0.05), (0.9, i0['yb'] + 0.0, zf + 0.35), 0.01, 1, 'rubber', TRIM)
        # the lights, as the reference has them: one thin bar right across the tail, a blade at each corner, a hair proud
        yl = i1['yh'] - 0.16
        g.box((-0.78, yl - 0.012, zt - 0.02), (0.78, yl + 0.012, zt + 0.008), 0.004, 1, 'neon', LIGHT_R)
        # (the tail under the lights black, as the reference's: the diffuser's housing, the exhausts in it; a black band over the
        # lights too, the deck's lip)
        g.box((-0.8, i1['yb'] - 0.03, zt - 0.03), (0.8, yl - 0.045, zt + 0.004), 0.01, 1, 'rubber', TRIM)
        g.box((-0.74, yl + 0.03, zt - 0.03), (0.74, yl + 0.075, zt + 0.003), 0.006, 1, 'rubber', TRIM)
        for sx in (-1, 1):
            g.box((min(sx * 0.8, sx * 0.5), yl - 0.03, zt - 0.03), (max(sx * 0.8, sx * 0.5), yl + 0.025, zt + 0.01), 0.008, 1, 'neon', LIGHT_R)
    elif sp['name'] == 'gt':
        # the rear wing on two uprights, the exhausts under the tail
        zw = -L / 2 + 0.94 * L
        yh = section(sp, 0.94)[1]['yh']
        for s in (-1, 1):
            g.box((s * 0.55 - 0.03, yh, zw - 0.06), (s * 0.55 + 0.03, yh + 0.2, zw + 0.06), 0.01, 1, 'rubber', TRIM)
        g.box((-0.9, yh + 0.2, zw - 0.16), (0.9, yh + 0.235, zw + 0.14), 0.015, 2, 'carpaint', STRIPE)
        for s in (-1, 1):
            g.box((s * 0.9 - 0.012, yh + 0.13, zw - 0.18), (s * 0.9 + 0.012, yh + 0.29, zw + 0.18), 0.008, 1, 'rubber', TRIM)
        for s in (-1, 1):
            for k in (0, 1):
                x = s * (0.32 + 0.11 * k)
                g.cyl((x, i1['yb'] + 0.06, zt - 0.2), (x, i1['yb'] + 0.06, zt + 0.04), 0.042, n=12, mat='chrome', slot=CHROME)
                g.cyl((x, i1['yb'] + 0.06, zt + 0.041), (x, i1['yb'] + 0.06, zt + 0.042), 0.03, n=12, mat='rubber', slot=TRIM, caps=True)
    else:
        for (zz, inf, d) in ((zt, i1, 1), (zf, i0, -1)):
            g.box((-inf['w'] * 0.98, inf['yb'] + 0.02, zz - d * 0.06), (inf['w'] * 0.98, inf['yb'] + 0.11, zz + d * 0.05), 0.04, 3, 'chrome', CHROME)


def wheel(sp):
    """One wheel, its hub at the origin, its outer face toward +x: the tyre, the rim and its spokes, the disc and caliper."""
    g = Geo()
    R, tw = sp['R'], sp['tw']
    rr = R * 0.66
    key = ('tyre', 0)
    prof = [(rr * 0.98, -tw / 2), (R * 0.9, -tw / 2 - 0.006), (R * 0.985, -tw / 2 + 0.02), (R, -tw / 4), (R, tw / 4),
            (R * 0.985, tw / 2 - 0.02), (R * 0.9, tw / 2 + 0.006), (rr * 0.98, tw / 2)]
    n = 12 if LO[0] else 26
    if LO[0]:
        prof = [prof[0], prof[2], prof[3], prof[4], prof[5], prof[7]]
    rings = []
    for k, (r, x) in enumerate(prof):
        ring = []
        for i in range(n):
            a = 2 * math.pi * i / n
            slot = WALL if sp['name'] == 'conv' and k in (5, 6) else TYRE
            ring.append(g.svert((key, k, i, slot), (x, math.cos(a) * r, math.sin(a) * r), slot))
        rings.append(ring)
    for k in range(len(rings) - 1):
        for i in range(n):
            j = (i + 1) % n
            g.face([rings[k][i], rings[k][j], rings[k + 1][j], rings[k + 1][i]], 'rubber', None, True)
    # the rim: its barrel, its lip, five spokes and a cap
    face_x = tw / 2 - 0.02
    g.cyl((face_x, 0, 0), (-tw / 2 + 0.02, 0, 0), rr, n=n, mat='chrome', slot=RIM, caps=False)
    g.cyl((face_x + 0.012, 0, 0), (face_x - 0.005, 0, 0), rr + 0.012, rr, n=n, mat='chrome', slot=RIM, caps=False)
    if LO[0]:
        # (far off: the rim's dish alone, and its cap)
        g.cyl((face_x - 0.01, 0, 0), (face_x - 0.06, 0, 0), rr * 0.98, rr * 0.4, n=n, mat='chrome', slot=RIM, caps=True)
        g.cyl((-tw / 2 + 0.02, 0, 0), (-tw / 2 + 0.021, 0, 0), rr, n=n, mat='rubber', slot=TYRE, caps=True)
        return g
    if sp['name'] == 'conv':
        # a wire wheel's look: a chrome dish with many fine spokes
        g.cyl((face_x - 0.01, 0, 0), (face_x - 0.06, 0, 0), rr * 0.98, rr * 0.4, n=n, mat='chrome', slot=RIM, caps=False)
        for k in range(24):
            a = 2 * math.pi * k / 24
            g.cyl((face_x - 0.055, math.cos(a) * rr * 0.4, math.sin(a) * rr * 0.4),
                  (face_x - 0.012, math.cos(a + 0.3) * rr * 0.95, math.sin(a + 0.3) * rr * 0.95), 0.0045, n=4, mat='chrome', slot=RIM, caps=False)
    else:
        for k in range(5):
            a = 2 * math.pi * k / 5
            for da in (-0.13, 0.13):
                p0 = Vector((face_x - 0.03, math.cos(a + da * 0.5) * rr * 0.28, math.sin(a + da * 0.5) * rr * 0.28))
                p1 = Vector((face_x - 0.005, math.cos(a + da) * rr * 0.96, math.sin(a + da) * rr * 0.96))
                g.cyl(p0, p1, 0.02, 0.016, n=5, mat='chrome', slot=RIM, caps=False)
    g.cyl((face_x - 0.04, 0, 0), (face_x + 0.004, 0, 0), rr * 0.3, rr * 0.22, n=16, mat='chrome', slot=RIM)
    g.cyl((face_x + 0.004, 0, 0), (face_x + 0.006, 0, 0), rr * 0.12, rr * 0.1, n=12, mat='paint', slot=CALIPER if sp['name'] in ('gt', 'hyper') else RIM)
    # the disc behind the spokes, and (the GT's) a red caliper over it
    g.cyl((face_x - 0.07, 0, 0), (face_x - 0.09, 0, 0), rr * 0.82, n=28, mat='metal', slot=DISC)
    if sp['name'] in ('gt', 'hyper'):
        g.box((face_x - 0.1, rr * 0.45, -0.07), (face_x - 0.05, rr * 0.8, 0.07), 0.012, 1, 'paint', CALIPER)
    # the inner side, dark
    g.cyl((-tw / 2 + 0.02, 0, 0), (-tw / 2 + 0.021, 0, 0), rr, n=n, mat='rubber', slot=TYRE, caps=True)
    return g


def tub_walls(g, sp):
    """The convertible's cockpit walls, round the opening in its deck, down to its floor, facing in."""
    L = sp['L']
    t0, t1 = sp['tub']
    n = 16
    floor = section(sp, (t0 + t1) / 2)[1]['yb'] + 0.1
    edge = []
    for k in range(n + 1):
        t = t0 + (t1 - t0) * k / n
        inf = section(sp, t)[1]
        edge.append((0.79 * inf['w'], inf['yh'] + 0.004, -L / 2 + t * L))
    for k in range(n):
        (xa, ya, za), (xb, yb, zb) = edge[k], edge[k + 1]
        for s in (1, -1):
            q = [Vector((s * xa, ya, za)), Vector((s * xb, yb, zb)), Vector((s * xb, floor, zb)), Vector((s * xa, floor, za))]
            g.poly(q if s < 0 else list(reversed(q)), 'leather', SEAT)
    for (x, y, z), d in ((edge[0], 1), (edge[-1], -1)):
        q = [Vector((-x, y, z)), Vector((x, y, z)), Vector((x, floor, z)), Vector((-x, floor, z))]
        g.poly(q if d > 0 else list(reversed(q)), 'leather', SEAT)


# ------------------------------------------------------------------------------------------------ the motorbike
# (the reference has one in the traffic: a rider on a sports bike, leaning into its bars) - its front toward -z like the cars',
# its two wheels on the middle line (track 0: the page puts one wheel on each axle), the rider part of it
MOTO = dict(name='moto', L=2.1, R=0.31, tw=0.15, track=0.0, axles=(0.162, 0.838))


def blob(g, c, r, slot, mat='paint', seg=12, rings=8, xf=None):
    """An ellipsoid at c, its radii r (x, y, z) - turned by xf (a 3 x 3) if given - shaded smooth."""
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=1.0)
    for v in bm.verts:
        q = Vector((v.co.x * r[0], v.co.z * r[1], v.co.y * r[2]))
        if xf is not None:
            q = xf @ q
        v.co = Vector(c) + q
    for f in bm.faces:
        f.smooth = True
    g.add_bm(bm, mat, slot)
    bm.free()


def moto(sp):
    g = Geo()
    lo = LO[0]
    n = 8 if lo else 14
    R = sp['R']
    zf, zr = -0.71, 0.71
    V = Vector
    # the frame: twin spars from the steering head down round the engine to the swingarm's pivot
    for s in (-1, 1):
        g.tube([V((s * 0.03, 0.93, -0.42)), V((s * 0.12, 0.8, -0.26)), V((s * 0.14, 0.62, -0.02)), V((s * 0.12, 0.44, 0.14))],
               0.026, n=6, mat='metal', slot=TRIM, caps=False)
    # the engine: its block, the cylinders leaning forward, their fins; the radiator in front of it
    g.box((-0.15, 0.24, -0.3), (0.15, 0.5, 0.1), 0.03, 2, 'metal', DISC)
    for k in range(3 if lo else 6):
        y = 0.52 + k * 0.035 * (2 if lo else 1)
        g.box((-0.13, y, -0.34 + k * 0.012), (0.13, y + 0.018, -0.08 + k * 0.008), 0.004, 1, 'metal', CHROME if k % 2 else DISC)
    g.box((-0.17, 0.42, -0.43), (0.17, 0.74, -0.385), 0.012, 1, 'rubber', GRILLE)
    # the tank, long and rounded, from behind the steering head to the seat; a belly pan under the engine
    blob(g, (0, 0.88, -0.19), (0.17, 0.115, 0.27), PAINT, 'carpaint', seg=n + 4, rings=n // 2 + 3)
    blob(g, (0, 0.27, -0.12), (0.17, 0.08, 0.3), PAINT, 'carpaint', seg=n, rings=n // 2 + 1)
    # the seat stepping up to the pillion's; the tail's shell under it, rising to its light; the plate on its hugger
    g.box((-0.13, 0.83, -0.02), (0.13, 0.895, 0.36), 0.03, 1 if lo else 2, 'leather', SEAT)
    g.box((-0.1, 0.86, 0.34), (0.1, 0.94, 0.55), 0.028, 1 if lo else 2, 'leather', SEAT)
    blob(g, (0, 0.83, 0.42), (0.13, 0.075, 0.37), PAINT, 'carpaint', seg=n, rings=n // 2 + 1)
    g.box((-0.065, 0.83, 0.775), (0.065, 0.875, 0.8), 0.008, 1, 'neon', LIGHT_R)
    g.box((-0.02, 0.62, 0.62), (0.02, 0.8, 0.7), 0.006, 1, 'rubber', TRIM)
    g.box((-0.09, 0.6, 0.7), (0.09, 0.7, 0.712), 0.006, 1, 'paint', PLATE)
    # the fork: two legs raked back from the top clamp to the front axle, chrome above, black sliders below; the clamps
    top, ax = V((0, 1.0, -0.4)), V((0, R, zf))
    for s in (-1, 1):
        o = V((s * 0.085, 0, 0))
        mid = top + (ax - top) * 0.55
        g.cyl(top + o, mid + o, 0.024, n=n, mat='chrome', slot=CHROME, caps=True)
        g.cyl(mid + o, ax + o + V((0, 0.03, 0)), 0.033, n=n, mat='rubber', slot=TRIM, caps=True)
    g.box((-0.12, 0.97, -0.43), (0.12, 1.01, -0.37), 0.01, 1, 'metal', DISC)
    # the front guard over the wheel, an arc of it
    pts = []
    for k in range(9):
        a = math.radians(60 + 95 * k / 8)
        pts.append((R + (R + 0.05) * math.sin(a), zf + (R + 0.05) * math.cos(a)))
    for (ya, za), (yb, zb) in zip(pts, pts[1:]):
        g.poly([V((-0.075, ya, za)), V((0.075, ya, za)), V((0.075, yb, zb)), V((-0.075, yb, zb))], 'carpaint', PAINT, smooth=True)
        g.poly([V((-0.075, yb, zb)), V((0.075, yb, zb)), V((0.075, ya, za)), V((-0.075, ya, za))], 'carpaint', PAINT, smooth=True)
    # the headlight in its chrome shell, the small screen over it, the clocks
    g.cyl((0, 0.97, -0.54), (0, 0.97, -0.63), 0.085, 0.092, n=n + 2, mat='chrome', slot=CHROME, caps=False)
    g.cyl((0, 0.97, -0.631), (0, 0.97, -0.633), 0.082, n=n + 2, mat='neon', slot=LIGHT_F, caps=True)
    g.box((-0.12, 1.06, -0.6), (0.12, 1.2, -0.585), 0.01, 1, 'glass', GLASS)
    g.box((-0.07, 1.03, -0.5), (0.07, 1.07, -0.44), 0.01, 1, 'rubber', TRIM)
    # the bars, their grips, the mirrors
    g.tube([V((-0.34, 1.075, -0.44)), V((-0.15, 1.04, -0.43)), V((0.15, 1.04, -0.43)), V((0.34, 1.075, -0.44))], 0.013, n=6,
           mat='chrome', slot=CHROME, caps=True)
    for s in (-1, 1):
        g.cyl((s * 0.27, 1.068, -0.44), (s * 0.37, 1.08, -0.445), 0.02, n=8, mat='rubber', slot=TRIM)
        g.cyl((s * 0.22, 1.06, -0.44), (s * 0.27, 1.26, -0.47), 0.007, n=5, mat='chrome', slot=CHROME, caps=False)
        blob(g, (s * 0.29, 1.28, -0.475), (0.055, 0.035, 0.015), TRIM, 'rubber', seg=8, rings=5)
    # the exhaust: its pipe down from the cylinders under the engine and up to the silencer by the tail, on the right
    g.tube([V((0.08, 0.5, -0.36)), V((0.13, 0.25, -0.3)), V((0.16, 0.2, -0.05)), V((0.17, 0.3, 0.25)), V((0.18, 0.42, 0.4))],
           0.028, n=7, mat='chrome', slot=CHROME, caps=False)
    g.cyl((0.18, 0.41, 0.36), (0.195, 0.53, 0.7), 0.062, 0.05, n=n, mat='chrome', slot=CHROME, caps=True)
    g.cyl((0.195, 0.531, 0.701), (0.196, 0.533, 0.705), 0.035, n=n, mat='rubber', slot=TRIM, caps=True)
    # the swingarm to the rear axle, the shock and its red spring, the chain down the left, the pegs
    for s in (-1, 1):
        g.box((s * 0.1 - 0.025, 0.3, 0.14), (s * 0.1 + 0.025, 0.4, zr + 0.03), 0.012, 1, 'metal', DISC)
    g.cyl((0, 0.46, 0.22), (0, 0.8, 0.1), 0.022, n=8, mat='chrome', slot=CHROME)
    g.cyl((0, 0.52, 0.2), (0, 0.72, 0.13), 0.035, n=8, mat='paint', slot=CALIPER, caps=False)
    g.box((-0.15, 0.27, -0.02), (-0.13, 0.36, zr), 0.005, 1, 'rubber', TRIM)
    for s in (-1, 1):
        g.cyl((s * 0.14, 0.43, 0.08), (s * 0.24, 0.43, 0.08), 0.015, n=6, mat='metal', slot=DISC)

    # the rider: leaning into the bars, his knees against the tank, his boots on the pegs - a helmet, a leather jacket, jeans
    hip, sh = V((0, 0.99, 0.19)), V((0, 1.42, -0.1))
    d = (sh - hip).normalized()
    xf = Matrix.Rotation(math.atan2(d.z, d.y), 3, 'X')
    seg, rg = (10, 7) if lo else (16, 10)
    blob(g, hip, (0.175, 0.1, 0.135), STRIPE2, 'paint', seg=seg, rings=rg, xf=xf)
    blob(g, hip + (sh - hip) * 0.35, (0.165, 0.15, 0.12), DASH, 'leather', seg=seg, rings=rg, xf=xf)
    blob(g, hip + (sh - hip) * 0.78, (0.2, 0.17, 0.13), DASH, 'leather', seg=seg, rings=rg, xf=xf)
    g.cyl((0, 1.44, -0.11), (0, 1.52, -0.15), 0.055, n=8, mat='rubber', slot=TRIM)
    blob(g, (0, 1.61, -0.17), (0.135, 0.145, 0.155), STRIPE, 'carpaint', seg=seg, rings=rg)
    blob(g, (0, 1.595, -0.265), (0.105, 0.055, 0.06), GLASS, 'glass', seg=seg, rings=rg)
    for s in (-1, 1):
        shp, elb, wr = V((s * 0.19, 1.39, -0.09)), V((s * 0.3, 1.2, -0.26)), V((s * 0.33, 1.08, -0.42))
        g.tube([shp, (shp + elb) / 2, elb], lambda t: 0.062 - 0.012 * t, n=8, mat='leather', slot=DASH, caps=True)
        g.tube([elb, (elb + wr) / 2, wr], lambda t: 0.05 - 0.01 * t, n=8, mat='leather', slot=DASH, caps=True)
        blob(g, (s * 0.335, 1.075, -0.445), (0.042, 0.036, 0.055), TRIM, 'rubber', seg=8, rings=5)
        hp, kn, an = V((s * 0.11, 0.95, 0.16)), V((s * 0.19, 0.87, -0.2)), V((s * 0.2, 0.48, 0.02))
        g.tube([hp, (hp + kn) / 2, kn], lambda t: 0.08 - 0.02 * t, n=8, mat='paint', slot=STRIPE2, caps=True)
        g.tube([kn, (kn + an) / 2, an], lambda t: 0.056 - 0.014 * t, n=8, mat='paint', slot=STRIPE2, caps=True)
        g.box((s * 0.2 - 0.048, 0.38, -0.03), (s * 0.2 + 0.048, 0.52, 0.12), 0.02, 1, 'rubber', TRIM)
    return g


def car(sp):
    g = Geo()
    L = sp['L']
    sp['arches'] = [(-L / 2 + a * L, sp['R'] + 0.055, sp['R']) for a in sp['axles']]
    info = loft(g, sp)
    if 'tub' in sp:
        tub_walls(g, sp)
    mirrors(g, sp)
    details(g, sp)
    if sp['name'] == 'conv':
        windscreen(g, sp, 0.385, 0.41, section(sp, 0.39)[1]['yh'] + 0.38)
        interior(g, sp)
    return g


def main():
    reset()
    objs, offs, meta = [], [], {}
    k = 0
    for lo, sp in [(False, x) for x in (GT, SEDAN, CONV, HYPER, MOTO)] + [(True, x) for x in (GT, SEDAN, CONV, HYPER, MOTO)]:
        LO[0] = lo
        sfx = '_lo' if lo else ''
        body = (lambda sp=sp: moto(sp)) if sp['name'] == 'moto' else (lambda sp=sp: car(sp))
        for name, mk in ((sp['name'] + sfx, body), (sp['name'] + '_wheel' + sfx, lambda sp=sp: wheel(sp))):
            g = mk()
            off = (k * 12.0, 0, 0)
            k += 1
            g.V = [(v[0] + off[0], v[1], v[2]) for v in g.V]
            ob = build(g, name)
            objs.append(ob)
            offs.append(off)
            print(name, 'faces', len(g.F))
        L = sp['L']
        meta[sp['name']] = dict(L=L, R=sp['R'], track=sp['track'], width=2 * max(v for _, v in sp['w']) if 'w' in sp else 0.8,
                                axles=[-L / 2 + sp['axles'][0] * L, -L / 2 + sp['axles'][1] * L])
    bake_ao(objs, samples=int(os.environ.get('AO_SAMPLES', '48')), dist=0.6, ground_y=0.0)
    for ob, off in zip(objs, offs):
        ob.data.transform(Matrix.Translation(Vector(g2b((-off[0], 0, 0)))))
        ob.data.update()
    os.makedirs(OUT, exist_ok=True)
    export(os.path.join(OUT, 'cars.glb'), objs)
    with open(os.path.join(OUT, 'cars.json'), 'w') as f:
        json.dump(meta, f, indent=1)


main()
