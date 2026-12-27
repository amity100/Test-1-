# What stands on the boulevard and round it, each a model of its own for the page to set out many times: the art deco street
# lamps (one lantern, and two on the promenade), the cafes' tables, chairs and umbrellas, planters of bougainvillea, a mass of
# it for the walls, benches, bins, a hydrant, the lifeguards' huts on the beach, a ferris wheel at the end of the boulevard
# and a blimp over it. All made here, from these numbers. Built in the game's coordinates (y up, metres), each at its origin.
# Usage: bpyenv/bin/python bl_props.py <out dir>     (writes props.glb)
import math
import os
import random
import sys

import bpy  # (first: it brings bmesh and mathutils with it)
import bmesh
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bl_common import Geo, bake_ao, build, export, g2b, reset  # noqa: E402

OUT = sys.argv[-1]
# the props' paint slots (street/js/world/props.js has their colours)
IRON, BRASS, MARBLE, RATTAN, UMB_A, UMB_B, TERRA, STONE, WOOD, GLOW, BIN, HYD, HUT_W, HUT_R, HUT_T, WHEEL_W, CAB_A, \
    CAB_B, CAB_C, BLIMP, BLIMP_F, SOIL, CUSHION, NEON_P, NEON_C = range(25)


def lathe(g, profile, n=16, slot=0, mat='paint', c=(0, 0, 0), smooth=True, rmod=None, cap0=False, cap1=False, key=None):
    """A solid of revolution round the y axis: profile [(r, y)] from bottom to top."""
    cx, cy, cz = c
    key = key or ('lathe', len(g.V))
    rings = []
    for k, (r, y) in enumerate(profile):
        ring = []
        for i in range(n):
            th = 2 * math.pi * i / n
            rr = r * (rmod(th, y) if rmod else 1.0)
            ring.append(g.svert((key, k, i), (cx + math.cos(th) * rr, cy + y, cz + math.sin(th) * rr), slot))
        rings.append(ring)
    for k in range(len(rings) - 1):
        a, b = rings[k], rings[k + 1]
        for i in range(n):
            j = (i + 1) % n
            g.face([a[i], b[i], b[j], a[j]], mat, None, smooth)
    if cap0:
        g.face(list(rings[0]), mat, None, False)
    if cap1:
        g.face(list(reversed(rings[-1])), mat, None, False)


def sphere(g, c, r, slot, seg=12, rings=8, mat='paint', sy=1.0):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=1.0)
    for v in bm.verts:
        v.co = Vector((c[0] + v.co.x * r, c[1] + v.co.z * r * sy, c[2] + v.co.y * r))
    for f in bm.faces:
        f.smooth = True
    g.add_bm(bm, mat, slot)
    bm.free()


def card(g, o, u, v, mat='petal', slot=0, half=0):
    """A picture card (the plants' pictures): o its bottom-left, u across, v up; half 0 the left picture of the pair, 1 the right."""
    o, u, v = Vector(o), Vector(u), Vector(v)
    u0, u1 = 0.5 * half, 0.5 * half + 0.5
    g.poly([o, o + u, o + u + v, o + v], mat, slot, [(u0, 0), (u1, 0), (u1, 1), (u0, 1)], True)


# ---------------------------------------------------------------- the street lamps
def lamp_base(g, top=3.7):
    flute = lambda th, y: 1.0 + (0.12 * (1 if math.sin(th * 8) > 0 else -0.4) if 0.95 < y < top - 0.15 else 0.0)
    lathe(g, [(0.0, 0.0), (0.25, 0.0), (0.25, 0.09), (0.21, 0.13), (0.19, 0.45), (0.22, 0.5), (0.22, 0.56), (0.14, 0.64),
              (0.1, 0.72), (0.085, 0.82), (0.07, 0.95), (0.065, top - 0.15), (0.095, top - 0.1), (0.095, top - 0.02),
              (0.06, top + 0.02), (0.05, top + 0.2)], n=16, slot=IRON, mat='metal', rmod=flute, cap0=True)
    # a brass band near the foot
    lathe(g, [(0.225, 0.44), (0.232, 0.47), (0.232, 0.53), (0.225, 0.56)], n=16, slot=BRASS, mat='metal')


def lantern(g, c, s=1.0):
    x, y, z = c
    lathe(g, [(0.0, -0.02 * s), (0.06 * s, -0.02 * s), (0.17 * s, 0.1 * s), (0.19 * s, 0.14 * s), (0.16 * s, 0.16 * s)],
          n=16, slot=IRON, mat='metal', c=(x, y, z), cap0=True)
    sphere(g, (x, y + 0.38 * s, z), 0.23 * s, GLOW, seg=16, rings=10, mat='light')
    lathe(g, [(0.12 * s, 0.56 * s), (0.2 * s, 0.6 * s), (0.2 * s, 0.63 * s), (0.08 * s, 0.73 * s), (0.03 * s, 0.8 * s)],
          n=16, slot=IRON, mat='metal', c=(x, y, z), cap1=True)
    sphere(g, (x, y + 0.84 * s, z), 0.04 * s, BRASS, seg=8, rings=5, mat='metal')


def lamp():
    g = Geo()
    lamp_base(g, 3.75)
    lantern(g, (0, 3.95, 0))
    return g


def lamp2():
    """The promenade's: two lanterns on a scrolled cross-arm."""
    g = Geo()
    lamp_base(g, 3.55)
    for side in (-1, 1):
        pts = []
        for k in range(13):
            t = k / 12
            pts.append((side * (0.05 + 0.62 * t), 3.7 + 0.32 * math.sin(t * math.pi * 0.5) - 0.12 * t * t, 0))
        g.tube(pts, 0.03, n=8, mat='metal', slot=IRON)
        # its scroll under the arm
        sc = [(side * (0.12 + 0.18 * math.cos(a) * (1 - a / 9)), 3.62 + 0.14 * math.sin(a) * (1 - a / 9), 0) for a in [i * 0.45 for i in range(15)]]
        g.tube(sc, 0.016, n=6, mat='metal', slot=IRON, caps=False)
        lantern(g, (side * 0.67, 3.92, 0), 0.85)
    lantern(g, (0, 3.85, 0), 0.7)
    return g


# ---------------------------------------------------------------- the cafes
def table():
    g = Geo()
    lathe(g, [(0.0, 0.0), (0.28, 0.0), (0.28, 0.02), (0.22, 0.03), (0.06, 0.07), (0.035, 0.12), (0.028, 0.66), (0.05, 0.7),
              (0.09, 0.72)], n=14, slot=IRON, mat='metal', cap0=True)
    lathe(g, [(0.0, 0.72), (0.35, 0.72), (0.36, 0.735), (0.36, 0.755), (0.35, 0.765), (0.0, 0.765)], n=24, slot=MARBLE,
          mat='gloss', cap0=False)
    return g


def chair(cushion=False):
    g = Geo()
    sh = 0.46
    # four legs splayed a little
    for sx in (-1, 1):
        for sz in (-1, 1):
            g.tube([(sx * 0.2, 0, sz * 0.2), (sx * 0.17, sh, sz * 0.17)], 0.014, n=5, mat='metal', slot=IRON, caps=False)
    # the rattan seat, rounded at its edges
    g.box((-0.21, sh, -0.21), (0.21, sh + 0.05, 0.2), 0.02, 2, 'fabric', RATTAN)
    if cushion:
        g.box((-0.19, sh + 0.05, -0.19), (0.19, sh + 0.09, 0.18), 0.03, 2, 'fabric', CUSHION)
    # the back: a hoop and its weave
    arc = [(math.sin(a) * 0.21, sh + 0.06 + 0.42 * (1 - (a / 1.25) ** 2 * 0.25), -0.2 - 0.06 * math.cos(a)) for a in [(-1.25 + 2.5 * k / 14) for k in range(15)]]
    g.tube(arc, 0.016, n=6, mat='metal', slot=IRON, caps=True)
    for sx in (-1, 1):
        g.tube([(sx * 0.2, sh + 0.04, -0.2), (sx * 0.2, sh + 0.36, -0.22)], 0.016, n=6, mat='metal', slot=IRON)
    for k in range(5):
        x = -0.14 + 0.07 * k
        g.box((x - 0.022, sh + 0.12, -0.23), (x + 0.022, sh + 0.42, -0.215), 0.0, 1, 'fabric', RATTAN, skip=((0, -1, 0),))
    g.box((-0.19, sh + 0.24, -0.235), (0.19, sh + 0.3, -0.212), 0.0, 1, 'fabric', RATTAN)
    return g


def umbrella(n=8, R=1.4, H=2.45):
    g = Geo()
    g.cyl((0, 0, 0), (0, H + 0.1, 0), 0.026, n=8, mat='metal', slot=WOOD)
    lathe(g, [(0.0, 0.0), (0.22, 0.0), (0.22, 0.06), (0.05, 0.1)], n=12, slot=IRON, mat='metal', cap0=True)
    # the canopy's panels, striped: each panel its own vertices, so its colour stops at its seam
    rings = [(0.0, H + 0.08), (R * 0.35, H - 0.05), (R * 0.7, H - 0.22), (R, H - 0.42)]
    for k in range(n):
        a0, a1 = 2 * math.pi * k / n, 2 * math.pi * (k + 1) / n
        slot = UMB_A if k % 2 == 0 else UMB_B
        prev = None
        for (r, y) in rings:
            # (the panel sags a little between its ribs)
            sub = 4
            row = []
            for s in range(sub + 1):
                a = a0 + (a1 - a0) * s / sub
                sag = math.sin(math.pi * s / sub) * 0.05 * (r / R)
                row.append(g.vert((math.cos(a) * r * (1 - 0.02 * math.sin(math.pi * s / sub)), y - sag, math.sin(a) * r * (1 - 0.02 * math.sin(math.pi * s / sub))), slot))
            if prev is not None:
                for s in range(sub):
                    g.face([prev[s], row[s], row[s + 1], prev[s + 1]], 'fabric', None, True)
            prev = row
        # the valance, scalloped
        val = []
        for s in range(5):
            a = a0 + (a1 - a0) * s / 4
            val.append((g.vert((math.cos(a) * R, H - 0.42, math.sin(a) * R), slot),
                        g.vert((math.cos(a) * R, H - 0.6 + 0.07 * math.sin(math.pi * s / 4) - (0.06 if s in (1, 3) else 0), math.sin(a) * R), slot)))
        for s in range(4):
            g.face([val[s][0], val[s + 1][0], val[s + 1][1], val[s][1]], 'fabric', None, True)
        # the rib under its seam
        g.tube([(0, H - 0.1, 0), (math.cos(a0) * R * 0.98, H - 0.45, math.sin(a0) * R * 0.98)], 0.008, n=4, mat='metal', slot=WOOD, caps=False)
    sphere(g, (0, H + 0.14, 0), 0.04, WOOD, seg=8, rings=5)
    return g


# ---------------------------------------------------------------- flowers
def clump(g=None, o=(0, 0, 0), s=1.0, hang=True):
    """A mass of bougainvillea against a wall (the wall behind it toward -x): cards fanned out from the wall in a half dome,
    one over its top, and (hang) a spray falling from it (tex/bougain.png)."""
    g = g or Geo()
    ox, oy, oz = o
    # fanned round the vertical, all of them turned toward the street (+x)
    for k in range(4):
        a = -1.1 + k * 0.73
        u = Vector((math.sin(a) * 0.55, 0, math.cos(a))) * 1.6 * s
        card(g, (ox + 0.25 * s - u.x / 2, oy - 0.65 * s, oz - u.z / 2), u, (0.08 * s, 1.3 * s, 0), 'petal', 0)
    # leaning out from the wall, and one lying over the top
    for k in range(2):
        u = Vector((0, 0, 1.5 * s))
        v = Vector((0.75 * s, 0.75 * s if k == 0 else -0.45 * s, 0))
        card(g, (ox + 0.05, oy + (0.05 if k == 0 else 0.35) * s, oz - u.z / 2 + 0.2 * k), u, v, 'petal', 0)
    if hang:
        spray(g, (ox + 0.45 * s, oy - 0.25 * s, oz + 0.3 * s), 0.85 * s)
    return g


def bush(g=None, o=(0, 0, 0), s=1.0):
    """A round bush of it, standing free (in the planters, in the park): crossed cards round a heart, two lying over it."""
    g = g or Geo()
    ox, oy, oz = o
    for k in range(3):
        a = k * math.pi / 3
        u = Vector((math.cos(a), 0, math.sin(a))) * 1.5 * s
        card(g, (ox - u.x / 2, oy - 0.6 * s, oz - u.z / 2), u, (0, 1.25 * s, 0), 'petal', 0)
    for k in range(2):
        a = k * math.pi / 2 + 0.4
        u = Vector((math.cos(a), 0, math.sin(a))) * 1.3 * s
        v = Vector((-math.sin(a) * 0.5, 0.15, math.cos(a) * 0.5)).normalized() * 1.0 * s
        card(g, (ox - u.x / 2 - v.x / 2, oy, oz - u.z / 2 - v.z / 2), u, v, 'petal', 0)
    return g


def spray(g=None, o=(0, 0, 0), s=1.0):
    """A spray of bougainvillea hanging from o: two crossed cards of the right-hand picture."""
    g = g or Geo()
    ox, oy, oz = o
    for k in range(2):
        a = 0.5 + k * 1.4
        u = Vector((math.sin(a) * 0.6, 0, math.cos(a))) * 1.1 * s
        card(g, (ox - u.x / 2, oy - 1.9 * s, oz - u.z / 2), u, (0.06 * s, 1.9 * s, 0), 'petal', 0, half=1)
    return g


def planter(long=True):
    g = Geo()
    L = 1.3 if long else 0.6
    g.box((-L / 2, 0, -0.3), (L / 2, 0.55, 0.3), 0.04, 2, 'paint', TERRA)
    g.box((-L / 2 - 0.03, 0.5, -0.33), (L / 2 + 0.03, 0.6, 0.33), 0.025, 2, 'paint', TERRA)
    g.box((-L / 2 + 0.05, 0.6, -0.25), (L / 2 - 0.05, 0.62, 0.25), 0.0, 1, 'paint', SOIL)
    n = 2 if long else 1
    for k in range(n):
        x = -L / 4 + k * L / 2 if long else 0
        bush(g, (x, 1.05, 0), 0.62)
    return g


# ---------------------------------------------------------------- the rest of the street
def bench():
    g = Geo()
    for x in (-0.75, 0.75):
        # scrolled iron sides
        g.box((x - 0.03, 0, -0.25), (x + 0.03, 0.42, 0.22), 0.012, 1, 'metal', IRON)
        g.tube([(x, 0.42, 0.2), (x, 0.85, 0.28), (x, 0.9, 0.3)], 0.025, n=6, mat='metal', slot=IRON)
        g.tube([(x, 0.62, 0.25), (x, 0.66, -0.15), (x, 0.6, -0.3)], 0.022, n=6, mat='metal', slot=IRON)
    for k in range(4):
        z = -0.2 + k * 0.12
        g.box((-0.95, 0.42, z - 0.05), (0.95, 0.46, z + 0.05), 0.012, 1, 'paint', WOOD)
    for k in range(3):
        y = 0.55 + k * 0.12
        g.box((-0.95, y, 0.22 + k * 0.03), (0.95, y + 0.09, 0.25 + k * 0.03), 0.012, 1, 'paint', WOOD)
    return g


def bin_():
    g = Geo()
    lathe(g, [(0.0, 0.0), (0.27, 0.0), (0.28, 0.05), (0.27, 0.85), (0.3, 0.88), (0.3, 0.95), (0.18, 1.02), (0.0, 1.03)],
          n=16, slot=BIN, mat='metal', cap0=True)
    return g


def hydrant():
    g = Geo()
    lathe(g, [(0.0, 0.0), (0.16, 0.0), (0.16, 0.05), (0.12, 0.08), (0.11, 0.5), (0.14, 0.53), (0.14, 0.58), (0.11, 0.62),
              (0.09, 0.72), (0.04, 0.78), (0.0, 0.79)], n=14, slot=HYD, mat='gloss', cap0=True)
    for a in (0, math.pi):
        g.cyl((math.cos(a) * 0.1, 0.42, math.sin(a) * 0.1), (math.cos(a) * 0.2, 0.42, math.sin(a) * 0.2), 0.045, n=10, mat='gloss', slot=HYD)
    g.cyl((0, 0.36, 0.1), (0, 0.36, 0.22), 0.06, n=10, mat='gloss', slot=BRASS)
    return g


def hut():
    """A lifeguards' hut: on stilts, its front rounded, pastel, a ramp down to the sand."""
    g = Geo()
    for x in (-1.3, 1.3):
        for z in (-1.3, 1.3):
            g.box((x - 0.08, 0, z - 0.08), (x + 0.08, 2.2, z + 0.08), 0.02, 1, 'paint', HUT_T)
    g.box((-1.6, 2.2, -1.6), (1.6, 2.35, 1.6), 0.02, 1, 'paint', HUT_T)
    # the walls, a round front toward the sea (+x)
    g.box((-1.2, 2.35, -1.2), (0.6, 4.4, 1.2), 0.06, 2, 'paint', HUT_W)
    lathe(g, [(1.2, 0.0), (1.2, 2.05)], n=24, slot=HUT_W, mat='paint', c=(0.6, 2.35, 0), rmod=lambda th, y: 1.0 if math.cos(th) > 0.05 else 0.001)
    # a band of windows round the front, the roof slab over it all
    lathe(g, [(1.22, 1.0), (1.22, 1.55)], n=24, slot=GLOW, mat='glass', c=(0.6, 2.35, 0), rmod=lambda th, y: 1.0 if math.cos(th) > 0.2 else 0.001)
    g.box((-1.45, 4.4, -1.45), (1.2, 4.58, 1.45), 0.05, 2, 'paint', HUT_R)
    lathe(g, [(1.45, 0.0), (1.45, 0.18)], n=24, slot=HUT_R, mat='paint', c=(0.6, 4.4, 0), rmod=lambda th, y: 1.0 if math.cos(th) > 0.05 else 0.001, cap1=True)
    # rails round the deck
    for z in (-1.55, 1.55):
        g.tube([(-1.55, 3.2, z), (1.55, 3.2, z)], 0.03, n=6, mat='paint', slot=HUT_T)
    # the ramp down to the sand, toward the land (-x)
    g.box((-5.2, 0.05, -0.55), (-1.6, 0.15, 0.55), 0.02, 1, 'paint', WOOD, )
    ramp = Geo()
    ramp.box((-1.8, -0.05, -0.55), (1.8, 0.05, 0.55), 0.02, 1, 'paint', WOOD)
    rot = Matrix.Translation((-3.4, 1.15, 0)) @ Matrix.Rotation(math.atan2(2.2, 3.6), 4, 'Z')
    g.merge(ramp, rot)
    g.L = [0] * len(g.V)
    return g


# ---------------------------------------------------------------- the ferris wheel (its wheel turns: three objects)
WR, WD, WH = 17.0, 1.8, 21.0    # its radius, half its depth, the hub's height


def wheel():
    g = Geo()
    nsp = 24
    for side in (-1, 1):
        zc = side * WD
        ring = [(math.cos(2 * math.pi * k / 72) * WR, math.sin(2 * math.pi * k / 72) * WR, zc) for k in range(73)]
        g.tube(ring, 0.22, n=8, mat='paint', slot=WHEEL_W, caps=False)
        ring2 = [(math.cos(2 * math.pi * k / 72) * (WR - 1.4), math.sin(2 * math.pi * k / 72) * (WR - 1.4), zc) for k in range(73)]
        g.tube(ring2, 0.12, n=6, mat='paint', slot=WHEEL_W, caps=False)
        for k in range(nsp):
            a = 2 * math.pi * k / nsp
            g.tube([(0, 0, zc * 0.4), (math.cos(a) * WR, math.sin(a) * WR, zc)], 0.07, n=5, mat='paint', slot=WHEEL_W, caps=False)
            a2 = a + math.pi / nsp
            g.tube([(math.cos(a) * (WR - 1.4), math.sin(a) * (WR - 1.4), zc), (math.cos(a2) * WR, math.sin(a2) * WR, zc)], 0.05, n=4, mat='paint', slot=WHEEL_W, caps=False)
    # its lights: a ring of them on each side, in two colours by turns, and along the spokes
    for side in (-1, 1):
        zc = side * (WD + 0.25)
        for k in range(144):
            a = 2 * math.pi * k / 144
            sphere(g, (math.cos(a) * WR, math.sin(a) * WR, zc), 0.16, NEON_P if (k // 3) % 2 == 0 else NEON_C, seg=5, rings=3, mat='neon')
        for k in range(nsp):
            a = 2 * math.pi * k / nsp
            for j in range(1, 8):
                r = WR * j / 8
                sphere(g, (math.cos(a) * r, math.sin(a) * r, zc * 0.95), 0.1, NEON_C if k % 2 else NEON_P, seg=4, rings=3, mat='neon')
    # the axles across, where the cabins hang
    for k in range(nsp):
        a = 2 * math.pi * k / nsp
        g.cyl((math.cos(a) * WR, math.sin(a) * WR, -WD), (math.cos(a) * WR, math.sin(a) * WR, WD), 0.06, n=6, mat='metal', slot=IRON, caps=False)
    g.cyl((0, 0, -WD - 0.6), (0, 0, WD + 0.6), 0.9, n=16, mat='metal', slot=WHEEL_W)
    return g


def wheel_stand():
    g = Geo()
    for side in (-1, 1):
        zc = side * (WD + 1.1)
        for sx in (-1, 1):
            g.tube([(sx * 9.5, 0, zc + side * 2.5), (0, WH, zc)], 0.5, n=8, mat='paint', slot=WHEEL_W)
        g.tube([(-6.5, 7.5, zc + side * 1.7), (6.5, 7.5, zc + side * 1.7)], 0.25, n=6, mat='paint', slot=WHEEL_W)
    g.cyl((0, WH, -WD - 1.6), (0, WH, WD + 1.6), 0.55, n=14, mat='metal', slot=IRON)
    # the platform where people get on
    g.box((-6, 0, -5), (6, 1.0, 5), 0.1, 2, 'paint', STONE)
    return g


def cabin():
    """One cabin, hung from its axle at the origin: a rounded gondola with a roof and windows."""
    g = Geo()
    g.cyl((0, 0, 0), (0, -0.9, 0), 0.05, n=6, mat='metal', slot=IRON, caps=False)
    g.box((-0.95, -2.9, -1.0), (0.95, -1.3, 1.0), 0.28, 3, 'paint', CAB_A)
    g.box((-1.02, -1.35, -1.08), (1.02, -1.05, 1.08), 0.15, 3, 'paint', CAB_B)
    lathe(g, [(0.9, -1.05), (0.6, -0.92), (0.1, -0.86)], n=12, slot=CAB_B, mat='paint', cap1=True)
    g.box((-0.97, -2.3, -0.75), (0.97, -1.55, 0.75), 0.05, 1, 'glass', GLOW)
    g.box((-0.75, -2.3, -1.02), (0.75, -1.55, 1.02), 0.05, 1, 'glass', GLOW)
    return g


def blimp():
    g = Geo()
    L, R = 30.0, 6.0
    prof = []
    for k in range(25):
        t = k / 24
        x = -L / 2 + L * t
        r = R * (math.sin(math.pi * t) ** 0.6) * (1 - 0.12 * t)
        prof.append((x, max(r, 0.05)))
    key = ('blimp', 0)
    rings = []
    n = 24
    for k, (x, r) in enumerate(prof):
        ring = []
        for i in range(n):
            th = 2 * math.pi * i / n
            band = abs(x + 2.5) < 2.2
            slot = BLIMP_F if band else BLIMP
            ring.append(g.svert((key, k, i), (x, math.cos(th) * r, math.sin(th) * r), slot))
        rings.append(ring)
    for k in range(len(rings) - 1):
        a, b = rings[k], rings[k + 1]
        for i in range(n):
            j = (i + 1) % n
            g.face([a[i], a[j], b[j], b[i]], 'gloss', None, True)
    for a in (0, math.pi / 2, math.pi, 3 * math.pi / 2):
        ca, sa = math.cos(a), math.sin(a)
        fin = [(-L / 2 + 1.2, ca * 1.2, sa * 1.2), (-L / 2 + 5.5, ca * 2.6, sa * 2.6), (-L / 2 + 6.5, ca * 2.9, sa * 2.9),
               (-L / 2 + 4.0, ca * 7.0, sa * 7.0), (-L / 2 + 0.6, ca * 6.5, sa * 6.5)]
        tg = Geo()
        tg.poly([Vector(p) for p in fin], 'paint', BLIMP_F)
        tg.poly([Vector(p) for p in reversed(fin)], 'paint', BLIMP_F)
        g.merge(tg)
    g.box((-2.5, -R - 1.4, -1.0), (3.5, -R + 0.4, 1.0), 0.45, 3, 'paint', BLIMP)
    g.box((-2.0, -R - 1.0, -1.02), (3.0, -R - 0.4, 1.02), 0.08, 1, 'glass', GLOW)
    g.L = [0] * len(g.V)
    return g


def main():
    reset()
    makers = [('lamp', lamp), ('lamp2', lamp2), ('table', table), ('chair', chair), ('chair_c', lambda: chair(True)),
              ('umbrella', umbrella), ('clump', clump), ('clump_s', lambda: clump(hang=False)), ('spray', spray), ('bush', bush),
              ('planter', planter), ('planter_s', lambda: planter(False)),
              ('bench', bench), ('bin', bin_), ('hydrant', hydrant), ('hut', hut), ('wheel', wheel), ('wheel_stand', wheel_stand),
              ('cabin', cabin), ('blimp', blimp)]
    objs, offs = [], []
    for i, (name, mk) in enumerate(makers):
        g = mk()
        # (apart from one another while their light is baked)
        off = (i * 60.0, 0, 0)
        g.V = [(v[0] + off[0], v[1], v[2]) for v in g.V]
        ob = build(g, name)
        objs.append(ob)
        offs.append(off)
        print(name, 'faces', len(g.F))
    FLOWERS = ('blimp', 'clump', 'clump_s', 'spray', 'bush')
    bake_ao([o for o in objs if o.name not in FLOWERS], samples=int(os.environ.get('AO_SAMPLES', '64')), dist=1.2, ground_y=0.0)
    # (the blimp and the flowers have no ground under them, their light open all round)
    for o in objs:
        if o.name in FLOWERS:
            bake_ao([o], samples=8, dist=0.3, ground_y=None)
    for ob, off in zip(objs, offs):
        ob.data.transform(Matrix.Translation(Vector(g2b((-off[0], 0, 0)))))
        ob.data.update()
    os.makedirs(OUT, exist_ok=True)
    export(os.path.join(OUT, 'props.glb'), objs)


main()
