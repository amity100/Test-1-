# The leaves, built leaf by leaf and photographed: a coconut palm's frond (and a dead one), and bougainvillea - each made in
# Blender as real geometry (every leaflet folded and drooping, every flower three papery bracts round a small white star,
# every leaf with its midrib) and rendered by Cycles from straight above, orthographic, under an even sky with a soft sun
# from the top of the picture: so each leaf keeps its own colour and the shade the leaves round it cast. The page lays these
# pictures on its cards (alpha-tested), as before - same layouts as tools/street/paint_plants.py, which they replace:
#   frond.webp        1024 x 1024: the living frond on the left half, a dead one on the right; the stem up the middle of each,
#                     its tip at the top of the picture
#   bougain.webp      2048 x 1024: a mass (left), a spray hanging from the top (right)
#   bougain_wall.webp 2048 x 2048: a mass, a spray / a loose mass, a thin spray
# Usage: bpyenv/bin/python -I bl_cards.py <out dir> [frond] [bougain] [wall]     (all three with none named)
import math
import os
import random
import sys

import bpy  # (first: it brings mathutils with it)
import numpy as np
from mathutils import Vector
from PIL import Image
from scipy import ndimage

ARGS = [a for a in sys.argv[1:] if not a.endswith('.py')]
OUT = ARGS[0] if ARGS else '.'
WHICH = set(ARGS[1:]) or {'frond', 'bougain', 'wall'}
SS = 2  # rendered at twice the size, then brought down
SAMPLES = int(os.environ.get('CARD_SAMPLES', '40'))


def lerp(a, b, t):
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))


def mul(a, k):
    return tuple(c * k for c in a)


# ------------------------------------------------------------------------------------------------ the studio
def studio():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = SAMPLES
    sc.cycles.use_adaptive_sampling = True
    try:
        sc.cycles.use_denoising = True
        sc.cycles.denoiser = 'OPENIMAGEDENOISE'
    except Exception:
        pass
    sc.cycles.max_bounces = 4
    sc.cycles.diffuse_bounces = 2
    sc.cycles.glossy_bounces = 1
    sc.cycles.transmission_bounces = 1
    sc.render.film_transparent = True
    sc.view_settings.view_transform = 'Standard'
    sc.view_settings.look = 'None'
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    sc.render.image_settings.color_depth = '8'
    w = bpy.data.worlds.new('sky')
    sc.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes['Background']
    bg.inputs['Color'].default_value = (1.0, 1.0, 1.0, 1.0)
    bg.inputs['Strength'].default_value = 0.78
    # a soft sun from the top of the picture, a little toward the camera: the leaves turned up to it a little lighter
    sun = bpy.data.lights.new('sun', 'SUN')
    sun.energy = 1.1
    sun.angle = math.radians(12)
    so = bpy.data.objects.new('sun', sun)
    sc.collection.objects.link(so)
    d = Vector((0.25, -0.55, -0.8)).normalized()
    so.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    cd = bpy.data.cameras.new('cam')
    cd.type = 'ORTHO'
    cd.clip_start = 0.1
    cd.clip_end = 400
    co = bpy.data.objects.new('cam', cd)
    sc.collection.objects.link(co)
    sc.camera = co
    return sc


def material(name, rough=0.6, spec=0.0, sheen=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    a = nt.nodes.new('ShaderNodeAttribute')
    a.attribute_name = 'Col'
    nt.links.new(a.outputs['Color'], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = rough
    b.inputs['Specular IOR Level'].default_value = spec
    if sheen:
        b.inputs['Sheen Weight'].default_value = sheen
    return m


class Mesh:
    """Faces with a colour at every corner (linear RGB)."""

    def __init__(self):
        self.V, self.C, self.F = [], [], []

    def v(self, p, c):
        self.V.append((float(p[0]), float(p[1]), float(p[2])))
        self.C.append(c)
        return len(self.V) - 1

    def f(self, *idx):
        if len(set(idx)) >= 3:
            self.F.append(tuple(idx))

    def make(self, name, mat):
        me = bpy.data.meshes.new(name)
        me.from_pydata(self.V, [], self.F)
        me.update()
        ca = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
        col = np.ones((len(self.C), 4), dtype=np.float32)
        col[:, :3] = np.array(self.C, dtype=np.float32)
        ca.data.foreach_set('color', col.ravel())
        me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), dtype=bool))
        me.materials.append(mat)
        ob = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(ob)
        return ob


def clear():
    for ob in list(bpy.data.objects):
        if ob.type == 'MESH':
            me = ob.data
            bpy.data.objects.remove(ob, do_unlink=True)
            bpy.data.meshes.remove(me)


def strip(M, rows, colfn, close=False):
    """Quads between consecutive rows of corners (each row a list of (point, colour) across the strip)."""
    ids = [[M.v(p, c) for p, c in row] for row in rows]
    for k in range(len(ids) - 1):
        a, b = ids[k], ids[k + 1]
        for j in range(len(a) - 1):
            M.f(a[j], a[j + 1], b[j + 1], b[j])
    return ids


def shoot(sc, W, H, cx, cy, extent, tmp):
    """Photograph the scene from above: W x H pixels (rendered SS times bigger), the larger side covering extent."""
    sc.render.resolution_x = W * SS
    sc.render.resolution_y = H * SS
    sc.render.resolution_percentage = 100
    cam = sc.camera
    cam.location = (cx, cy, 100.0)
    cam.rotation_euler = (0.0, 0.0, 0.0)
    cam.data.ortho_scale = extent
    sc.render.filepath = tmp
    bpy.ops.render.render(write_still=True)
    im = Image.open(tmp).convert('RGBA')
    # (down through premultiplied colour, so the edges keep their colour)
    im = im.convert('RGBa').resize((W, H), Image.LANCZOS).convert('RGBA')
    return finish(im)


def finish(im, cut=0.12, soft=0.45):
    """The alpha sharpened for the page's alpha test, and the colour carried out under the cut-away parts (so the mips do
    not darken or lighten the leaves' edges)."""
    a = np.asarray(im).astype(np.float32) / 255.0
    rgb, al = a[..., :3], a[..., 3]
    out_a = np.clip((al - cut) / soft, 0.0, 1.0)
    fill = rgb.copy()
    known = al > 0.02
    for sig in (3, 9, 27, 81):
        w = ndimage.gaussian_filter(al * known, sig)
        c = np.stack([ndimage.gaussian_filter(rgb[..., i] * al * known, sig) for i in range(3)], -1)
        est = c / np.maximum(w, 1e-5)[..., None]
        need = ~known & (w > 1e-4)
        fill[need] = est[need]
        known = known | need
    rgb = np.where((al > 0.02)[..., None], rgb, fill)
    o = np.concatenate([rgb, out_a[..., None]], -1)
    return Image.fromarray((np.clip(o, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGBA')


# ------------------------------------------------------------------------------------------------ the frond
# Drawn in the card's own units: x across (-0.5 .. 0.5), y along the stem from its base (0) to its tip (2); 512 pixels a unit.
LEAF_DARK = (0.020, 0.050, 0.013)
LEAF_MID = (0.062, 0.135, 0.028)
LEAF_YEL = (0.150, 0.170, 0.035)
LEAF_DRY = (0.170, 0.095, 0.032)
DEAD_DARK = (0.060, 0.034, 0.016)
DEAD_MID = (0.200, 0.125, 0.052)
DEAD_LIT = (0.330, 0.225, 0.100)


def leaflet(M, r, base, side, ang, Lf, wmax, droop, curl, col, tipcol, tipk, dead):
    """One leaflet: a long blade from the stem, folded along its midrib (a V opening to the sky), drooping and curling a
    little, pointed at its end."""
    seg = 11
    rows = []
    a0 = ang
    bend = r.uniform(-0.18, 0.18)
    split = (r.random() < (0.12 if not dead else 0.3))
    fold = math.tan(math.radians(r.uniform(22, 38) if not dead else r.uniform(8, 25)))
    mid = lerp(col, (0.24, 0.25, 0.09) if not dead else (0.42, 0.3, 0.15), 0.42)
    for k in range(seg + 1):
        s = k / seg
        a = a0 + bend * s * s
        d = Vector((side * math.sin(a), math.cos(a), 0.0))
        p = Vector(base) + d * (Lf * s)
        p.z -= droop * Lf * s ** 1.6
        perp = Vector((-d.y, d.x, 0.0))
        # (twisted a little along its length as it hangs)
        tw = curl * s * s
        perp = Vector((perp.x * math.cos(tw), perp.y * math.cos(tw), math.sin(tw)))
        up = d.cross(perp).normalized()
        if up.z < 0:
            up = -up
        w = wmax * min(1.0, s / 0.06) * max(0.0, 1.0 - s ** 2.3) ** 0.75
        if split and s > 0.55:
            w *= 0.55
        c = col
        if s > 1.0 - tipk:
            c = lerp(col, tipcol, min(1.0, (s - (1.0 - tipk)) / max(tipk, 1e-3)))
        cm = lerp(c, mid, 0.9)
        row = []
        for kk, cc in ((-1.0, c), (-0.2, c), (0.0, cm), (0.2, c), (1.0, c)):
            q = p + perp * (kk * w * 0.5) + up * (abs(kk) * w * 0.5 * fold)
            row.append((q, mul(cc, 0.92 + 0.16 * abs(kk)) if kk else cc))
        rows.append(row)
    strip(M, rows, None)
    if split:
        # the tear: the outer part of the blade a second, thinner ribbon beside the first
        rows2 = []
        a1 = a0 + side * 0.0 - 0.09
        for k in range(5, seg + 1):
            s = k / seg
            d = Vector((side * math.sin(a1), math.cos(a1), 0.0))
            p = Vector(base) + d * (Lf * s * 0.93)
            p.z -= droop * Lf * s ** 1.6 + 0.004
            perp = Vector((-d.y, d.x, 0.0))
            w = wmax * 0.45 * max(0.0, 1.0 - s ** 2.3) ** 0.75
            rows2.append([(p - perp * w * 0.5, col), (p, mid), (p + perp * w * 0.5, col)])
        strip(M, rows2, None)


def frond(r, dead=False):
    M = Mesh()
    n = 112 if not dead else 92
    # the stem: a rounded ridge down the middle, thick and pale at the base, thin at the tip
    rows = []
    for k in range(61):
        t = k / 60
        y = 2.0 * t * 0.955
        hw = 0.5 * (0.036 * (1 - t) ** 1.15 + 0.004)
        c0 = lerp((0.26, 0.23, 0.075), (0.11, 0.15, 0.035), t ** 0.7) if not dead else lerp((0.3, 0.2, 0.09), (0.2, 0.13, 0.06), t)
        row = []
        for j in range(7):
            th = math.pi * j / 6
            x = -math.cos(th) * hw
            z = math.sin(th) * hw * 0.9 + 0.006
            row.append(((x, y, z), mul(c0, 0.75 + 0.45 * math.sin(th))))
        rows.append(row)
    strip(M, rows, None)
    for side in (-1, 1):
        for i in range(n):
            t = 0.05 + 0.925 * (i + r.uniform(-0.3, 0.3)) / n
            if r.random() < (0.035 if not dead else 0.25):
                continue  # a leaflet torn away
            y0 = 2.0 * t
            hw = 0.5 * (0.036 * (1 - t) ** 1.15 + 0.004)
            # longest past the middle, shorter to the base and much shorter to the tip (seen from above: they droop)
            Lf = 0.485 * math.sin(math.pi * min(1.0, 0.12 + 0.95 * t ** 0.85)) ** 0.55 * r.uniform(0.84, 1.0)
            if t > 0.86:
                Lf *= max(0.22, (1 - t) / 0.14)
            ang = math.radians(r.uniform(40, 54) - 16 * t)
            wmax = r.uniform(0.0165, 0.0225) * (1.0 - 0.35 * t)
            droop = r.uniform(0.25, 0.55) if not dead else r.uniform(0.8, 1.4)
            curl = r.uniform(-0.5, 0.5) if not dead else r.uniform(-1.4, 1.4)
            if not dead:
                g = r.random()
                col = lerp(LEAF_DARK, LEAF_MID, g ** 0.8)
                if r.random() < 0.18:
                    col = lerp(col, LEAF_YEL, r.uniform(0.25, 0.6))
                col = mul(col, 1.0 + 0.25 * (t - 0.5))
                tipk = r.uniform(0.05, 0.2) if r.random() < 0.35 else 0.0
                tipcol = LEAF_DRY
            else:
                col = lerp(DEAD_DARK, DEAD_MID, r.random())
                if r.random() < 0.3:
                    col = lerp(col, DEAD_LIT, 0.6)
                tipk, tipcol = r.uniform(0.1, 0.35), mul(col, 0.6)
            base = (side * hw * 0.8, y0, 0.004)
            leaflet(M, r, base, side, ang, Lf, wmax, droop, curl, col, tipcol, tipk, dead)
    return M


def make_fronds(sc, tmp):
    atlas = Image.new('RGBA', (1024, 1024), (0, 0, 0, 0))
    for k, (seed, dead) in enumerate(((11, False), (23, True))):
        clear()
        r = random.Random(seed)
        M = frond(r, dead)
        M.make('frond', material('leaf', rough=0.55))
        print('frond', 'dead' if dead else 'live', len(M.V), 'verts', len(M.F), 'faces', flush=True)
        im = shoot(sc, 512, 1024, 0.0, 1.0, 2.0, tmp)
        atlas.paste(im, (512 * k, 0))
    atlas.save(os.path.join(OUT, 'frond.webp'), quality=92, method=6)
    atlas.save(os.path.join(OUT, 'frond_preview.png'))


# ------------------------------------------------------------------------------------------------ bougainvillea
# In metres, the card 2.4 m across: a bract about 3 cm (13 px), a leaf 4 - 6 cm.
# (in full bloom, as the owner's picture has it: hot pinks and magentas, a few pale, a few deep - the bracts all but hiding the leaves)
BR_HUES = [(0.92, 0.035, 0.32), (0.85, 0.02, 0.24), (0.95, 0.12, 0.42), (0.75, 0.015, 0.30), (0.98, 0.2, 0.5),
           (0.62, 0.01, 0.28), (0.9, 0.06, 0.2)]
LV_DARK = (0.014, 0.045, 0.012)
LV_MID = (0.045, 0.115, 0.025)


def frame_at(n):
    n = Vector(n).normalized()
    a = Vector((1, 0, 0)) if abs(n.x) < 0.9 else Vector((0, 1, 0))
    u = (a - n * a.dot(n)).normalized()
    v = n.cross(u)
    return u, v, n


def bract(M, c, d, wv, L, col, cup):
    """A papery bract: broad, pointed, its base at c, reaching along d (unit), its width along wv; its edges cupped up."""
    n = d.cross(wv).normalized()
    rows = []
    st = 7
    for k in range(st + 1):
        u = k / st
        hw = 0.40 * L * math.sin(math.pi * min(1.0, 0.1 + 0.95 * u) ** 0.85) ** 0.9
        p = c + d * (u * L)
        cb = mul(col, 0.62 + 0.45 * u)
        row = []
        for j in range(-2, 3):
            x = j / 2.0
            q = p + wv * (x * hw) + n * (cup * L * x * x * math.sin(math.pi * min(u, 0.95)))
            row.append((q, mul(cb, 1.0 + 0.12 * abs(x))))
        rows.append(row)
    strip(M, rows, None)


def flower(M, r, c, nrm, size, col):
    """Three bracts round a small white flower, opening toward nrm."""
    u, v, n = frame_at(nrm)
    ph = r.uniform(0, 2 * math.pi)
    el = math.radians(r.uniform(28, 52))
    for k in range(3):
        a = ph + k * 2 * math.pi / 3 + r.uniform(-0.2, 0.2)
        radial = u * math.cos(a) + v * math.sin(a)
        d = (radial * math.cos(el) + n * math.sin(el)).normalized()
        wv = n.cross(radial).normalized()
        bract(M, c + radial * size * 0.05, d, wv, size * r.uniform(0.88, 1.1), mul(col, r.uniform(0.85, 1.1)), r.uniform(0.12, 0.28))
    # the true flower: a small cream star, a little proud of the bracts (not open on every one)
    if r.random() < 0.45:
        return
    fc = c + n * size * 0.3
    cs = (0.55, 0.5, 0.33)
    ctr = M.v(fc, cs)
    pts = []
    for k in range(10):
        a = ph + k * math.pi / 5
        rr = size * (0.085 if k % 2 == 0 else 0.04)
        pts.append(M.v(fc + (u * math.cos(a) + v * math.sin(a)) * rr, mul(cs, 0.85)))
    for k in range(10):
        M.f(ctr, pts[k], pts[(k + 1) % 10])


def leaf(M, r, c, nrm, L, col):
    """An ovate leaf with a pointed tip, folded a little along its midrib."""
    u, v, n = frame_at(nrm)
    a = r.uniform(0, 2 * math.pi)
    d = (u * math.cos(a) + v * math.sin(a))
    tilt = r.uniform(-0.5, 0.5)
    d = (d + n * tilt * 0.5).normalized()
    wv = n.cross(d).normalized()
    nn = d.cross(wv).normalized()
    if nn.dot(n) < 0:
        nn = -nn
    rows = []
    st = 6
    fold = r.uniform(0.1, 0.25)
    for k in range(st + 1):
        s = k / st
        hw = 0.30 * L * math.sin(math.pi * min(1.0, 0.08 + s)) ** 0.8 * (1.0 - 0.15 * s)
        p = c + d * (s * L) + nn * (-0.06 * L * math.sin(math.pi * s))
        row = []
        for j in (-1, 0, 1):
            q = p + wv * (j * hw) + nn * (abs(j) * hw * fold)
            cc = lerp(col, (0.09, 0.16, 0.05), 0.35) if j == 0 else col
            row.append((q, cc))
        rows.append(row)
    strip(M, rows, None)


def blob(r, n, sx, sy, oy=0.0):
    lobes = [(r.uniform(-0.5, 0.5) * sx, r.uniform(-0.42, 0.45) * sy + oy, r.uniform(0.3, 0.46) * sx) for _ in range(n)]
    return lobes


def in_blob(lobes, x, y, k=1.0):
    best = 0.0
    for lx, ly, ls in lobes:
        dd = ((x - lx) ** 2 + (y - ly) ** 2) / (ls * ls * k * k)
        best = max(best, math.exp(-dd))
    return best


def mass(r, W=2.4, loose=False):
    """A mound of bougainvillea: leaves all through it, the flowers in clusters over it, most toward the top."""
    M = Mesh()
    R = W * 0.47
    lobes = blob(r, 14 if not loose else 16, R, R * 0.9)

    def dome(x, y):
        h = in_blob(lobes, x, y)
        return h

    def place():
        while True:
            lx, ly, ls = r.choice(lobes)
            x, y = lx + r.gauss(0, ls * 0.8), ly + r.gauss(0, ls * 0.8)
            if x * x + y * y < R * R * 0.98 and dome(x, y) > (0.2 if not loose else 0.3):
                return x, y

    def surf(x, y):
        h = dome(x, y)
        z = 0.25 * h
        e = 0.01
        gx = (dome(x + e, y) - dome(x - e, y)) / (2 * e) * 0.25
        gy = (dome(x, y + e) - dome(x, y - e)) / (2 * e) * 0.25
        return z, Vector((-gx, -gy, 1.0)).normalized()

    nl = 3600 if not loose else 2600
    for _ in range(nl):
        x, y = place()
        z, nrm = surf(x, y)
        z += r.uniform(-0.06, 0.02)
        depth = 1.0 - min(1.0, dome(x, y))
        col = lerp(LV_DARK, LV_MID, r.random() ** 1.3)
        leaf(M, r, Vector((x, y, z)), nrm + Vector((r.gauss(0, 0.4), r.gauss(0, 0.4), 0)), r.uniform(0.04, 0.06), col)
    ncl = 950 if not loose else 620
    for _ in range(ncl):
        while True:
            x, y = place()
            if r.random() < 0.3 + 0.7 * (y / R + 1) / 2:
                break
        z, nrm = surf(x, y)
        col = r.choice(BR_HUES)
        sh = r.uniform(0.75, 1.15)
        for j in range(r.randrange(4, 10)):
            fx, fy = x + r.gauss(0, 0.035), y + r.gauss(0, 0.035)
            fz = z + r.uniform(0.0, 0.03)
            fn = (nrm + Vector((r.gauss(0, 0.35), r.gauss(0, 0.35), 0))).normalized()
            flower(M, r, Vector((fx, fy, fz)), fn, r.uniform(0.026, 0.034), mul(col, sh * r.uniform(0.9, 1.1)))
    return M


def cascade(r, W=2.4, thin=False):
    """A spray hanging from the top of the card: stems falling and swaying, leaves along them, flowers thick at the tips."""
    M = Mesh()
    top = W * 0.49
    ns = 13 if not thin else 8
    for k in range(ns):
        x0 = W * r.uniform(-0.24, 0.24) * (0.7 if thin else 1.0)
        L = W * r.uniform(0.45, 0.94)
        bend = r.uniform(-0.18, 0.18)
        ph = r.uniform(0, 6.28)
        pts = []
        for j in range(48):
            t = j / 47
            pts.append(Vector((x0 + W * bend * t * t + W * 0.02 * math.sin(t * 7 + ph), top - L * t, 0.04 * math.sin(t * 5 + ph))))
        # the stem itself, a thin dark twig
        rows = []
        for j, p in enumerate(pts):
            w = 0.006 * (1 - 0.6 * j / 47)
            rows.append([(p + Vector((-w, 0, 0)), (0.06, 0.04, 0.025)), (p + Vector((0, 0, w)), (0.09, 0.06, 0.035)),
                         (p + Vector((w, 0, 0)), (0.06, 0.04, 0.025))])
        strip(M, rows, None)
        for j in range(3, len(pts)):
            t = j / (len(pts) - 1)
            p = pts[j]
            for q in range(2 if not thin else 1):
                spread = 0.03 + 0.07 * (1 - t)
                c = p + Vector((r.gauss(0, spread), r.gauss(0, 0.02), r.uniform(-0.03, 0.05)))
                leaf(M, r, c, Vector((r.gauss(0, 0.5), r.gauss(0, 0.3), 1.0)), r.uniform(0.04, 0.058),
                     lerp(LV_DARK, LV_MID, r.random() ** 1.3))
        for j in range(5, len(pts)):
            t = j / (len(pts) - 1)
            if r.random() > 0.55 + 0.45 * t:
                continue
            p = pts[j]
            col = r.choice(BR_HUES)
            sh = r.uniform(0.75, 1.15)
            for q in range(r.randrange(4, 10)):
                c = p + Vector((r.gauss(0, 0.03 + 0.04 * (1 - t)), r.gauss(0, 0.03), r.uniform(0.0, 0.06)))
                flower(M, r, c, Vector((r.gauss(0, 0.45), r.gauss(0, 0.45) - 0.2, 1.0)), r.uniform(0.026, 0.034),
                       mul(col, sh * r.uniform(0.9, 1.1)))
    return M


def bougain_card(sc, tmp, kind, seed, **kw):
    clear()
    r = random.Random(seed)
    M = mass(r, **kw) if kind == 'mass' else cascade(r, **kw)
    M.make(kind, material('bougain', rough=0.5, sheen=0.3))
    print('bougain', kind, seed, len(M.V), 'verts', len(M.F), 'faces', flush=True)
    return shoot(sc, 1024, 1024, 0.0, 0.0, 2.4, tmp)


def main():
    os.makedirs(OUT, exist_ok=True)
    sc = studio()
    tmp = os.path.join(OUT, '_card_tmp.png')
    if 'frond' in WHICH:
        make_fronds(sc, tmp)
    if 'bougain' in WHICH:
        out = Image.new('RGBA', (2048, 1024), (0, 0, 0, 0))
        out.paste(bougain_card(sc, tmp, 'mass', 7), (0, 0))
        out.paste(bougain_card(sc, tmp, 'cascade', 8), (1024, 0))
        out.save(os.path.join(OUT, 'bougain.webp'), quality=92, method=6)
        out.save(os.path.join(OUT, 'bougain_preview.png'))
    if 'wall' in WHICH:
        out = Image.new('RGBA', (2048, 2048), (0, 0, 0, 0))
        out.paste(bougain_card(sc, tmp, 'mass', 11), (0, 0))
        out.paste(bougain_card(sc, tmp, 'cascade', 12), (1024, 0))
        out.paste(bougain_card(sc, tmp, 'mass', 13, loose=True), (0, 1024))
        out.paste(bougain_card(sc, tmp, 'cascade', 14, thin=True), (1024, 1024))
        out.save(os.path.join(OUT, 'bougain_wall.webp'), quality=90, method=6)
    if os.path.exists(tmp):
        os.remove(tmp)
    print('ok', flush=True)


main()
