# The boulevard's palms: coconut palms, each a trunk ringed with the scars of old fronds, leaning and curving back toward the
# light, a crown of fronds arching out and drooping (the leaflets painted in tex/frond.png, cut out by its alpha), a few dead
# fronds hanging under the living ones, coconuts. Built in the game's own coordinates (y up), each palm standing at its origin.
# Usage: bpyenv/bin/python bl_palms.py <out dir>     (writes palms.glb and palms.json: each palm's crown)
import json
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
S_BARK, S_RING, S_CROWN, S_NUT, S_FROND, S_DEAD = 0, 1, 2, 3, 4, 5


def ellipsoid(g, c, rx, ry, rz, slot, seg=10, rings=7, mat='paint'):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=1.0)
    for v in bm.verts:
        v.co = Vector((c[0] + v.co.x * rx, c[1] + v.co.z * ry, c[2] + v.co.y * rz))
    for f in bm.faces:
        f.smooth = True
    g.add_bm(bm, mat, slot)
    bm.free()


def palm(seed, H, lean, nfr=22, ndead=2):
    r = random.Random(seed)
    g, gf = Geo(), Geo()
    az = r.uniform(0, 2 * math.pi)
    lx, lz = math.cos(az) * lean, math.sin(az) * lean

    def spine(t):
        # out with the lean, then back up near the top: a palm grown toward the light
        bend = t ** 1.4 - 0.35 * t ** 3
        wob = 0.12 * math.sin(t * 5.0 + seed)
        return Vector((lx * bend + wob * lz * 0.3, H * t, lz * bend - wob * lx * 0.3))

    # the trunk: thicker at its foot, a flare into the ground (its rings, every 17 cm, are drawn by the page's shader)
    # (rows close together at the foot, where it flares, and far apart up the smooth trunk)
    n = 8
    rows = 18
    rings = []
    prev = None
    for k in range(rows + 1):
        t = (k / rows) ** 1.6
        p = spine(t)
        tng = (spine(min(1.0, t + 1.0 / rows)) - spine(max(0.0, t - 1.0 / rows))).normalized()
        if prev is None:
            a = tng.cross(Vector((1, 0, 0))).normalized()
        else:
            a = (prev - tng * prev.dot(tng)).normalized()
        b = tng.cross(a).normalized()
        prev = a
        h = H * t
        ph = (h / 0.17) % 1.0
        groove = math.exp(-((ph - 0.5) / 0.13) ** 2)
        rad = (0.2 - 0.06 * t) + 0.17 * math.exp(-h / 0.32)
        slot = S_BARK
        ring = []
        for i in range(n):
            th = 2 * math.pi * i / n
            rr = rad * (1 + 0.035 * math.sin(th * 3 + k * 0.37))
            ring.append(g.svert(('tr', k, i), p + (a * math.cos(th) + b * math.sin(th)) * rr, slot))
        rings.append(ring)
    for k in range(rows):
        r0, r1 = rings[k], rings[k + 1]
        for i in range(n):
            j = (i + 1) % n
            g.face([r0[i], r0[j], r1[j], r1[i]], 'paint', None, True)
    top = spine(1.0)
    # the crown's heart: the bases of the fronds wrapped round one another
    ellipsoid(g, top + Vector((0, 0.28, 0)), 0.36, 0.55, 0.36, S_CROWN, seg=8, rings=6)
    ellipsoid(g, top + Vector((0, 0.62, 0)), 0.22, 0.32, 0.22, S_CROWN, seg=7, rings=5)
    # coconuts, hung in a bunch under the crown
    for k in range(r.randrange(5, 10)):
        a = r.uniform(0, 2 * math.pi)
        d = r.uniform(0.25, 0.4)
        c = top + Vector((math.cos(a) * d, r.uniform(-0.05, 0.25), math.sin(a) * d))
        ellipsoid(g, c, 0.12, 0.14, 0.12, S_NUT, seg=6, rings=4)

    # the fronds: a spiral (the golden angle) from the youngest, nearly upright, to the oldest, drooping
    crown = top + Vector((0, 0.5, 0))
    golden = math.pi * (3 - math.sqrt(5))
    a0 = r.uniform(0, 2 * math.pi)

    def frond(base, az, el, L, droop, width, dead, twist):
        segs = 14
        d = Vector((math.cos(el) * math.cos(az), math.sin(el), math.cos(el) * math.sin(az)))
        p = Vector(base)
        rowsv = []
        up = Vector((0, 1, 0))
        for k in range(segs + 1):
            s = k / segs
            # the stem bends down, more toward its end
            ang = droop * s ** 1.6
            hor = Vector((d.x, 0, d.z)).normalized()
            e = math.atan2(d.y, Vector((d.x, d.z)).length) - ang
            dirk = Vector((hor.x * math.cos(e), math.sin(e), hor.z * math.cos(e)))
            sv = dirk.cross(up)
            if sv.length < 1e-4:
                sv = Vector((1, 0, 0))
            sv.normalize()
            nv = sv.cross(dirk).normalized()
            # (the frond's leaves fold down from the stem, a V; it turns a little along its length)
            tw = twist * s
            svt = sv * math.cos(tw) + nv * math.sin(tw)
            nvt = nv * math.cos(tw) - sv * math.sin(tw)
            fold = math.radians(40 + 22 * s)
            w = width * (0.55 + 0.45 * math.sin(math.pi * min(1.0, 0.15 + s * 0.95)))
            Lp = p - svt * w * math.cos(fold) - nvt * w * math.sin(fold)
            Rp = p + svt * w * math.cos(fold) - nvt * w * math.sin(fold)
            u0 = 0.5 if dead else 0.0
            slot = S_DEAD if dead else S_FROND
            iL = gf.vert(Lp, slot)
            iC = gf.vert(p, slot)
            iR = gf.vert(Rp, slot)
            rowsv.append((iL, iC, iR, s, u0))
            p = p + dirk * (L / segs)
        for k in range(segs):
            (L0, C0, R0, s0, u0), (L1, C1, R1, s1, _) = rowsv[k], rowsv[k + 1]
            gf.face([L0, C0, C1, L1], 'leaf', [(u0, s0), (u0 + 0.25, s0), (u0 + 0.25, s1), (u0, s1)], True)
            gf.face([C0, R0, R1, C1], 'leaf', [(u0 + 0.25, s0), (u0 + 0.5, s0), (u0 + 0.5, s1), (u0 + 0.25, s1)], True)

    for j in range(nfr):
        f = j / (nfr - 1)
        azj = a0 + j * golden
        el = math.radians(68 - 88 * f + r.uniform(-6, 6))
        L = r.uniform(4.4, 5.4) * (0.8 + 0.35 * math.sin(math.pi * min(1.0, 0.25 + f)))
        droop = math.radians(45 + 70 * f + r.uniform(-10, 10))
        base = crown + Vector((math.cos(azj) * 0.12, 0.15 - 0.45 * f, math.sin(azj) * 0.12))
        frond(base, azj, el, L, droop, r.uniform(0.95, 1.12), False, math.radians(r.uniform(-18, 18)))
    for j in range(ndead):
        azj = r.uniform(0, 2 * math.pi)
        base = top + Vector((math.cos(azj) * 0.25, 0.05, math.sin(azj) * 0.25))
        frond(base, azj, math.radians(-70 - r.uniform(0, 12)), r.uniform(2.2, 2.8), math.radians(6), 0.45, True,
              math.radians(r.uniform(-30, 30)))
    return g, gf, crown


def main():
    reset()
    specs = [(3, 10.5, 0.9), (8, 12.5, 0.35), (15, 8.2, 1.3), (21, 11.5, 1.8)]
    objs, info = [], []
    for i, (seed, H, lean) in enumerate(specs):
        g, gf, crown = palm(seed, H, lean)
        # (apart from one another while the light is baked: moved back after)
        off = Vector((i * 30.0, 0, 0))
        for geo in (g, gf):
            geo.V = [(v[0] + off.x, v[1], v[2]) for v in geo.V]
        t = build(g, f'palm{i}_trunk', with_uv=False)
        fr = build(gf, f'palm{i}_fronds', with_uv=True)
        objs += [t, fr]
        info.append(dict(name=f'palm{i}', H=H, crown=[crown.x, crown.y, crown.z], faces=len(g.F) + len(gf.F)))
        print('palm', i, 'faces', len(g.F), len(gf.F))
    bake_ao(objs, samples=int(os.environ.get('AO_SAMPLES', '64')), dist=1.6, ground_y=0.0)
    for k, ob in enumerate(objs):
        i = k // 2
        ob.data.transform(Matrix.Translation(Vector(g2b((-i * 30.0, 0, 0)))))
        ob.data.update()
    os.makedirs(OUT, exist_ok=True)
    export(os.path.join(OUT, 'palms.glb'), objs)
    json.dump(info, open(os.path.join(OUT, 'palms.json'), 'w'), indent=1)


main()
