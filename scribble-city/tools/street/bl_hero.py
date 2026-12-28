# The one who walks the boulevard: a man in a brown leather jacket over a white T-shirt, jeans, boots, dark hair and
# sunglasses. His body grown from a skeleton of lines (Blender's skin modifier, smoothed twice), his head shaped from a sphere,
# his hands, collar, the jacket's hem and cuffs, the belt's buckle and the glasses made apart; all of it hung on one armature,
# with three ways of moving: standing (idle), walking (walk, one stride a second at 1.55 m/s) and running (run, a stride in
# 0.66 s at 4.6 m/s). Made here, from these numbers. Blender's own axes here: z up, he faces +y, +x is his right.
# Usage: bpyenv/bin/python bl_hero.py <out dir>          (writes hero.glb)
import math
import os
import sys

import bpy  # (first: it brings bmesh and mathutils with it)
import bmesh
from mathutils import Euler, Matrix, Quaternion, Vector
from mathutils.kdtree import KDTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bl_common import bake_ao, get_mat, reset  # noqa: E402

OUT = sys.argv[-1]
# the hero's paint slots (street/js/world/hero.js has their colours)
# Danny Cruz, as his character sheet has him: a dark navy field jacket worn open, its sleeves pushed up below the elbows
# and the shirt's cuffs folded over them; a light linen shirt open at the neck; a brown leather strap across his chest
# from his right shoulder to the bag behind his left hip; a brown belt with a brass buckle, grey-brown trousers, dark
# shoes; a watch on his left wrist; wavy brown hair swept up, a short full beard
(SKIN, LIPS, HAIR, BROW, JACKET, TRIM, SHIRT, TROUS, TROUS_L, TROUS_D, BELT, BUCKLE, SHOE, SOLE, WSTRAP, WFACE, BEARD,
 BEARD_L, CUFF, STRAP, POCKET, HAIR_L, EYE_W, EYE) = range(24)
TEE, JEANS, JEANS_L, JEANS_D, BOOT, FRAME, LENS = SHIRT, TROUS, TROUS_L, TROUS_D, SHOE, WSTRAP, WFACE
MAT_OF = {SKIN: 'skin', LIPS: 'skin', HAIR: 'hair', BROW: 'hair', JACKET: 'cloth', TRIM: 'cloth', SHIRT: 'cloth',
          TROUS: 'cloth', TROUS_L: 'cloth', TROUS_D: 'cloth', BELT: 'leather', BUCKLE: 'gloss', SHOE: 'leather',
          SOLE: 'leather', WSTRAP: 'leather', WFACE: 'gloss', BEARD: 'hair', BEARD_L: 'skin', CUFF: 'cloth',
          STRAP: 'leather', POCKET: 'cloth', HAIR_L: 'hair', EYE_W: 'gloss', EYE: 'gloss'}
ROLL = 0.2    # where his sleeves are pushed up to: a fifth of the way from the elbow to the wrist

D40 = math.radians(40)
ARM = Vector((math.sin(D40), 0, -math.cos(D40)))     # the arms' line in the pose he is made in (right side; mirrored left)


def smooth(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def joints(s):
    """His joints, for the right side (s = 1) or the left (s = -1)."""
    sh = Vector((0.19 * s, -0.012, 1.478))
    el = sh + Vector((ARM.x * s, 0.0, ARM.z)) * 0.3
    wr = el + Vector((ARM.x * s, 0.0, ARM.z)) * 0.262 + Vector((0, 0.012, 0))
    return dict(sh=sh, el=el, wr=wr, hip=Vector((0.094 * s, 0.0, 0.925)), knee=Vector((0.102 * s, 0.018, 0.505)),
                ank=Vector((0.108 * s, -0.012, 0.098)), ball=Vector((0.114 * s, 0.098, 0.034)),
                toe=Vector((0.117 * s, 0.168, 0.036)), heel=Vector((0.108 * s, -0.045, 0.04)))


J = {1: joints(1), -1: joints(-1)}


# ---------------------------------------------------------------- the body (the skin modifier over a skeleton of lines)
def body():
    V, E, R = [], [], []

    def v(p, r):
        V.append(tuple(p))
        R.append(r if isinstance(r, tuple) else (r, r))
        return len(V) - 1

    pel = v((0, 0.0, 0.97), (0.152, 0.108))
    wai = v((0, -0.004, 1.09), (0.138, 0.1))
    ch0 = v((0, 0.0, 1.23), (0.158, 0.112))
    ch1 = v((0, -0.004, 1.37), (0.172, 0.12))
    nb = v((0, -0.014, 1.512), (0.066, 0.064))
    nt = v((0, -0.004, 1.6), (0.054, 0.057))
    E += [(pel, wai), (wai, ch0), (ch0, ch1), (ch1, nb), (nb, nt)]
    for s in (1, -1):
        j = J[s]
        a = v(j['sh'] + Vector((-0.02 * s, 0, 0)), 0.068)
        bi = v(j['sh'].lerp(j['el'], 0.45), 0.061)
        b = v(j['el'], 0.052)
        fo = v(j['el'].lerp(j['wr'], 0.35), 0.052)
        c = v(j['wr'], 0.041)
        h = v(j['hip'], (0.1, 0.098))
        th = v(j['hip'].lerp(j['knee'], 0.45), (0.086, 0.086))
        k = v(j['knee'], 0.061)
        ca = v(j['knee'].lerp(j['ank'], 0.38) + Vector((0, -0.012, 0)), 0.061)
        an = v(j['ank'], 0.05)
        bl = v(j['ball'], (0.047, 0.034))
        to = v(j['toe'], (0.041, 0.03))
        he = v(j['heel'], 0.041)
        E += [(ch1, a), (a, bi), (bi, b), (b, fo), (fo, c), (pel, h), (h, th), (th, k), (k, ca), (ca, an), (an, bl), (bl, to), (an, he)]
    me = bpy.data.meshes.new('body_src')
    me.from_pydata(V, E, [])
    ob = bpy.data.objects.new('body_src', me)
    bpy.context.scene.collection.objects.link(ob)
    sk = ob.modifiers.new('skin', 'SKIN')
    sk.use_smooth_shade = True
    sk.branch_smoothing = 0.4
    for i, d in enumerate(me.skin_vertices[0].data):
        d.radius = R[i]
        d.use_root = (i == pel)
    sub = ob.modifiers.new('sub', 'SUBSURF')
    sub.levels = sub.render_levels = 2
    dg = bpy.context.evaluated_depsgraph_get()
    me2 = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    bpy.data.objects.remove(ob, do_unlink=True)
    me2.name = 'body'
    return me2


def opening_w(z):
    """Half the width of the open front of his jacket at height z (the T-shirt in it): it hangs straight, a little wider low."""
    return 0.062 + 0.014 * smooth(1.42, 1.02, z)


def forearm_u(p, s):
    """How far along his forearm p is (0 at the elbow, 1 at the wrist), and how far from its line."""
    j = J[s]
    d = j['wr'] - j['el']
    L = d.length
    d = d / L
    q = p - j['el']
    t = q.dot(d)
    return t / L, (q - d * t).length


def body_slot(p):
    x, y, z = p
    ax = abs(x)
    # the arms: the sleeves pushed up, the shirt's cuff folded over them, the forearms bare below
    for s in (1, -1):
        if x * s > 0.25:
            u, r = forearm_u(p, s)
            if r < 0.09 and u > ROLL + 0.07:
                return SKIN
            if r < 0.09 and u > ROLL - 0.04:
                return CUFF
    if z < 0.03:
        return SOLE
    if z < 0.12:
        return SHOE
    if z > 1.52 and ax < 0.1:
        return SKIN
    if z < 0.945:
        # the trousers: the fronts of the thighs a little lighter, the back pockets darker
        if y < -0.06 and 0.79 < z < 0.925 and 0.03 < ax < 0.125:
            return TROUS_D
        if y > 0.035 and 0.56 < z < 0.86:
            return TROUS_L
        return TROUS
    if z < 0.975:
        return BELT if y > 0.02 and ax < 0.13 else TROUS
    # the jacket, open wide down the front over the shirt, its edges darker; the shirt open at the neck in a V
    if ax < 0.16 and y > 0.0 and z < 1.52:
        w = opening_w(z)
        if ax < w:
            if z > 1.44 and ax < (z - 1.44) * 0.46:
                return SKIN
            return SHIRT
        if ax < w + 0.011:
            return TRIM
        # the flaps of its pockets, two on the chest and two low
        if 1.325 < z < 1.37 and w + 0.02 < ax < w + 0.085:
            return POCKET
        if 1.08 < z < 1.115 and w + 0.02 < ax < w + 0.095:
            return POCKET
    return JACKET


# ---------------------------------------------------------------- the head, the hair, the glasses
HC = Vector((0, 0.008, 1.708))
HA, HB, HZ = 0.082, 0.099, 0.116     # half the head's width, depth and height


def head_point(d):
    """A point on his head's surface, for a direction d from its middle (unit vector)."""
    x, y, z = d
    # the jaw narrower, the chin a little forward; the skull rounder behind, the face flatter
    jaw = smooth(0.1, -0.85, z)
    sx = HA * (1 - 0.2 * jaw) * (1 + 0.04 * smooth(-0.2, 0.25, z) * smooth(0.55, -0.1, abs(z)))
    sy = HB * (0.93 if y > 0 else 1.0) * (1 - 0.15 * jaw * (1 if y < 0 else 0))
    p = Vector((x * sx, y * sy + 0.012 * jaw * max(0.0, y), z * HZ))
    if y > 0:
        # the nose, the brow over the glasses, the lips, the cheekbones
        nose = math.exp(-(x / 0.13) ** 2 - ((z + 0.12) / 0.3) ** 2) * smooth(0.6, 0.95, y)
        p.y += 0.024 * nose
        brow = math.exp(-((z - 0.2) / 0.12) ** 2) * smooth(0.55, 0.9, y) * (1 - 0.5 * abs(x))
        p.y += 0.006 * brow
        lips = math.exp(-(x / 0.28) ** 2 - ((z + 0.5) / 0.09) ** 2) * smooth(0.7, 0.95, y)
        p.y += 0.006 * lips
    return HC + p


def sphere_dirs(nu=36, nv=24):
    dirs = []
    for j in range(nv + 1):
        th = math.pi * j / nv
        row = []
        for i in range(nu):
            ph = 2 * math.pi * i / nu
            row.append(Vector((math.sin(th) * math.cos(ph), math.sin(th) * math.sin(ph), math.cos(th))))
        dirs.append(row)
    return dirs


def mesh_from(name, verts, faces, slots, mats):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    used = sorted(set(mats))
    for n in used:
        me.materials.append(get_mat(n))
    mi = {n: i for i, n in enumerate(used)}
    me.polygons.foreach_set('material_index', [mi[m] for m in mats])
    me.polygons.foreach_set('use_smooth', [True] * len(faces))
    at = me.attributes.new('_SLOT', 'FLOAT', 'POINT')
    at.data.foreach_set('value', [float(s) for s in slots])
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def face_slot(d):
    """What his face is at direction d: his lips, his brows (low, straight and thick), his short full beard (dark on the lip
    and the chin, thinner up the cheeks, ending at the line of the jaw), or skin."""
    x, y, z = d
    ax = abs(x)
    if y > 0.75 and ax < 0.2 and -0.55 < z < -0.45:
        return LIPS
    if y > 0.55 and 0.07 < ax < 0.52 and 0.16 < z < 0.27 - 0.06 * smooth(0.25, 0.5, ax):
        return BROW
    if z < -0.9 or y < -0.15:
        return SKIN
    # the moustache, and the chin
    if y > 0.72 and ax < 0.34 and -0.45 < z < -0.3 and not (ax < 0.07 and z > -0.36):
        return BEARD
    if y > 0.45 and ax < 0.42 and -0.9 < z < -0.55:
        return BEARD
    # along the jaw, darker low; thinner up the cheeks, to the sideburns
    if y > -0.1 and ax > 0.3 and -0.88 < z < -0.18:
        return BEARD if z < -0.58 else BEARD_L
    if ax > 0.78 and -0.25 < z < 0.08 and -0.15 < y < 0.4:
        return BEARD_L
    return SKIN


def head():
    dirs = sphere_dirs(48, 32)
    nv, nu = len(dirs) - 1, len(dirs[0])
    V, S, F, M = [], [], [], []
    for j, row in enumerate(dirs):
        for d in row:
            p = head_point(d)
            V.append(p)
            S.append(face_slot(d))
    for j in range(nv):
        for i in range(nu):
            a, b = j * nu + i, j * nu + (i + 1) % nu
            c, dd = (j + 1) * nu + (i + 1) % nu, (j + 1) * nu + i
            F.append((a, dd, c, b))
            M.append('skin')
    # the ears
    for s in (1, -1):
        c = HC + Vector((HA * 0.97 * s, -0.008, 0.0))
        base = len(V)
        er = sphere_dirs(12, 8)
        for row in er:
            for d in row:
                V.append(c + Vector((d.x * 0.011, d.y * 0.024, d.z * 0.033)))
                S.append(SKIN)
        for j in range(8):
            for i in range(12):
                a, b = base + j * 12 + i, base + j * 12 + (i + 1) % 12
                cc, dd = base + (j + 1) * 12 + (i + 1) % 12, base + (j + 1) * 12 + i
                F.append((a, dd, cc, b))
                M.append('skin')
    # the eyes, a little narrowed: the whites, and dark brown irises in them
    for s in (1, -1):
        d = Vector((0.3 * s, 0.94, 0.075)).normalized()
        p = head_point(d)
        n = (p - HC).normalized()
        R = Matrix.Rotation(-0.3 * s, 3, 'Z')
        ellipsoid(V, S, F, M, p - n * 0.0035, (0.0125, 0.005, 0.0055), R, EYE_W, 'skin', 12, 6)
        ellipsoid(V, S, F, M, p - n * 0.0005 + Vector((-0.001 * s, 0, 0.0005)), (0.0052, 0.0035, 0.0052), R, EYE, 'skin', 10, 6)
    return mesh_from('head', V, F, S, M)


def hairline(d):
    # where the hair stops: high on the forehead, over the ears, down to the nape behind
    front = smooth(-0.3, 0.85, d.y)
    h = -0.42 + 1.02 * front
    side = smooth(0.55, 0.95, abs(d.x)) * smooth(-0.6, 0.4, d.y)
    return h + 0.32 * side


def hair():
    dirs = sphere_dirs(40, 26)
    nv, nu = len(dirs) - 1, len(dirs[0])
    keep = {}
    V, S = [], []
    for j, row in enumerate(dirs):
        for i, d in enumerate(row):
            if d.z < hairline(d) - 0.08:
                continue
            p = head_point(d)
            n = (p - HC).normalized()
            # the hair's thickness: full on top and swept up and back from the front, short at the sides and the nape; in
            # waves, a lock beside a lock
            top = smooth(0.15, 0.85, d.z)
            t = 0.006 + 0.03 * top + 0.02 * smooth(0.2, 0.9, d.y) * smooth(0.25, 0.75, d.z)
            t *= 1 - 0.45 * smooth(0.6, 0.92, abs(d.x)) * (1 - top)
            ph = math.atan2(d.y, d.x)
            wave = math.sin(ph * 9 + d.z * 7) * 0.5 + math.sin(ph * 15 - d.z * 11 + 1.3) * 0.3
            t += 0.006 * wave * smooth(0.0, 0.5, d.z)
            # (at its edge it meets the skin)
            t *= smooth(hairline(d) - 0.08, hairline(d) + 0.05, d.z)
            keep[(j, i)] = len(V)
            V.append(p + n * (0.002 + max(0.0, t)))
            S.append(HAIR_L if wave > 0.55 and d.z > 0.2 else HAIR)
    F, M = [], []
    for j in range(nv):
        for i in range(nu):
            q = [(j, i), (j + 1, i), (j + 1, (i + 1) % nu), (j, (i + 1) % nu)]
            if all(k in keep for k in q):
                F.append(tuple(keep[k] for k in q))
                M.append('hair')
    # two locks fallen from the swept front onto his forehead, to his right
    for (x0, x1, z1, r0) in ((0.12, 0.2, 0.36, 0.009), (0.2, 0.3, 0.42, 0.007)):
        pts = []
        for k in range(7):
            t = k / 6
            d = Vector((x0 + (x1 - x0) * t, 0.97, 0.62 - (0.62 - z1) * t)).normalized()
            p = head_point(d)
            pts.append(p + (p - HC).normalized() * (0.012 * (1 - t) + 0.004))
        base = len(V)
        nn = 6
        for k, p in enumerate(pts):
            tg = (pts[min(k + 1, 6)] - pts[max(k - 1, 0)]).normalized()
            u = tg.orthogonal().normalized()
            w = tg.cross(u)
            r = r0 * (1 - 0.8 * (k / 6))
            for e in range(nn):
                a = 2 * math.pi * e / nn
                V.append(p + (u * math.cos(a) + w * math.sin(a)) * r)
                S.append(HAIR)
        for k in range(6):
            for e in range(nn):
                a, b = base + k * nn + e, base + k * nn + (e + 1) % nn
                c, dd = base + (k + 1) * nn + (e + 1) % nn, base + (k + 1) * nn + e
                F.append((a, dd, c, b))
                M.append('hair')
    return mesh_from('hair', V, F, S, M)


def glasses():
    g_V, g_S, g_F, g_M = [], [], [], []

    def ell(c, ax, ay, az, slot, mat, nu=16, nv=8, rot=None):
        base = len(g_V)
        for row in sphere_dirs(nu, nv):
            for d in row:
                q = Vector((d.x * ax, d.y * ay, d.z * az))
                if rot is not None:
                    q = rot @ q
                g_V.append(c + q)
                g_S.append(slot)
        for j in range(nv):
            for i in range(nu):
                a, b = base + j * nu + i, base + j * nu + (i + 1) % nu
                cc, dd = base + (j + 1) * nu + (i + 1) % nu, base + (j + 1) * nu + i
                g_F.append((a, dd, cc, b))
                g_M.append(mat)

    ey = 0.055
    for s in (1, -1):
        d = Vector((0.4 * s, 0.9, ey / HZ)).normalized()
        c = head_point(d) + Vector((0, 0.008, 0))
        rot = Matrix.Rotation(-0.22 * s, 3, 'Z')
        ell(c, 0.027, 0.006, 0.019, LENS, 'gloss', rot=rot)
        ell(c + rot @ Vector((0, 0.0, 0.0)), 0.03, 0.004, 0.022, FRAME, 'gloss', rot=rot)
        # the arm back over the ear
        e = HC + Vector((HA * 1.02 * s, -0.01, ey + 0.012))
        a0 = c + rot @ Vector((0.028 * s, -0.002, 0.004))
        n = 6
        for k in range(n):
            t0, t1 = k / n, (k + 1) / n
            p0, p1 = a0.lerp(e, t0), a0.lerp(e, t1)
            mid = (p0 + p1) / 2
            ln = (p1 - p0).length
            dirv = (p1 - p0).normalized()
            rq = dirv.to_track_quat('Y', 'Z').to_matrix()
            ell(mid, 0.0028, ln * 0.6, 0.004, FRAME, 'gloss', 6, 4, rq)
    # the bridge over the nose
    c = head_point(Vector((0, 0.97, (ey + 0.012) / HZ)).normalized()) + Vector((0, 0.004, 0))
    ell(c, 0.012, 0.003, 0.0025, FRAME, 'gloss', 8, 4)
    return mesh_from('glasses', g_V, g_F, g_S, g_M)


# ---------------------------------------------------------------- the hands, the collar, the rings of the hem and cuffs
def ellipsoid(V, S, F, M, c, axes, rot, slot, mat, nu=14, nv=9):
    base = len(V)
    for row in sphere_dirs(nu, nv):
        for d in row:
            q = Vector((d.x * axes[0], d.y * axes[1], d.z * axes[2]))
            V.append(c + rot @ q)
            S.append(slot)
    for j in range(nv):
        for i in range(nu):
            a, b = base + j * nu + i, base + j * nu + (i + 1) % nu
            cc, dd = base + (j + 1) * nu + (i + 1) % nu, base + (j + 1) * nu + i
            F.append((a, dd, cc, b))
            M.append(mat)


def hands():
    V, S, F, M = [], [], [], []
    for s in (1, -1):
        j = J[s]
        d = Vector((ARM.x * s, 0, ARM.z))
        # the hand's frame: along the arm, its palm toward his thigh, his thumb forward
        side = Vector((0, 1, 0))
        palm = d.cross(side).normalized() * s
        rot = Matrix((side.cross(d).normalized(), d, palm)).transposed() if False else None
        X = side
        Y = d
        Z = X.cross(Y)
        R = Matrix((X, Y, Z)).transposed()
        c = j['wr'] + d * 0.055
        ellipsoid(V, S, F, M, c, (0.042, 0.06, 0.02), R, SKIN, 'skin')
        # fingers, a little curled: four, side by side
        for k in range(4):
            off = (k - 1.5) * 0.019
            f0 = c + X * off + d * 0.05
            curl = Matrix.Rotation(0.35, 3, X)
            ellipsoid(V, S, F, M, f0 + (R @ Vector((0, 0.018, 0.004))), (0.0085, 0.032 - 0.004 * abs(k - 1.5), 0.009), R @ curl, SKIN, 'skin', 8, 6)
        # the thumb, forward and down along the hand
        tr = R @ Matrix.Rotation(-0.6, 3, 'Z') @ Matrix.Rotation(0.3, 3, 'X')
        ellipsoid(V, S, F, M, c + X * 0.038 + d * 0.0, (0.011, 0.034, 0.011), tr, SKIN, 'skin', 8, 6)
    return mesh_from('hands', V, F, S, M)


def rings():
    """The collar, the jacket's waistband standing off the body, the cuffs, the jeans' hems on the boots, the buckle."""
    V, S, F, M = [], [], [], []

    def band(center, axis, ring_pts, slot, mat, closed=True):
        # ring_pts: rows of (radius_x, radius_y, offset along axis), each a ring round the axis
        base = len(V)
        n = 28
        ax = axis.normalized()
        u = ax.orthogonal().normalized()
        if abs(ax.z) > 0.9:
            u = Vector((1, 0, 0))
        w = ax.cross(u).normalized()
        for (rx, ry, h) in ring_pts:
            for i in range(n):
                a = 2 * math.pi * i / n
                V.append(center + ax * h + u * math.cos(a) * rx + w * math.sin(a) * ry)
                S.append(slot)
        rows = len(ring_pts)
        for r in range(rows - 1):
            for i in range(n):
                a, b = base + r * n + i, base + r * n + (i + 1) % n
                c, d = base + (r + 1) * n + (i + 1) % n, base + (r + 1) * n + i
                F.append((a, b, c, d))
                M.append(mat)

    # the jacket's collar: up round the neck, folded over and down onto the shoulders (open at the front)
    base = len(V)
    n = 30
    prof = [(0.07, 1.508), (0.072, 1.562), (0.078, 1.592), (0.095, 1.578), (0.114, 1.546), (0.13, 1.52)]
    for (r, z) in prof:
        for i in range(n + 1):
            a = math.radians(115 + (430 - 115) * i / n)
            V.append(Vector((math.cos(a) * r * 1.05, math.sin(a) * r - 0.012, z)))
            S.append(JACKET)
    for r in range(len(prof) - 1):
        for i in range(n):
            a, b = base + r * (n + 1) + i, base + r * (n + 1) + i + 1
            c, d = base + (r + 1) * (n + 1) + i + 1, base + (r + 1) * (n + 1) + i
            F.append((a, b, c, d))
            M.append('cloth')
    # the jacket's skirt, hanging from the waist over his hips, open down the front
    base = len(V)
    rows = [(1.03, 0.148, 0.106), (0.99, 0.16, 0.115), (0.95, 0.174, 0.121), (0.91, 0.187, 0.125), (0.878, 0.194, 0.127),
            (0.868, 0.186, 0.119)]
    n = 30
    for k, (z, rx, ry) in enumerate(rows):
        gap = math.asin(min(0.95, (opening_w(z) + 0.012) / rx))
        for i in range(n + 1):
            a = math.pi / 2 + gap + (2 * math.pi - 2 * gap) * i / n
            V.append(Vector((math.cos(a) * rx, math.sin(a) * ry - 0.004, z)))
            S.append(TRIM if k >= 4 else JACKET)
    for r in range(len(rows) - 1):
        for i in range(n):
            a, b = base + r * (n + 1) + i, base + r * (n + 1) + i + 1
            c, d = base + (r + 1) * (n + 1) + i + 1, base + (r + 1) * (n + 1) + i
            F.append((a, d, c, b))
            M.append('cloth')
    for s in (1, -1):
        j = J[s]
        d = (j['wr'] - j['el']).normalized()
        L = (j['wr'] - j['el']).length
        # the sleeve pushed up, and the shirt's cuff turned back over it
        band(j['el'] + d * (L * ROLL), d, [(0.05, 0.05, -0.016), (0.061, 0.061, -0.01), (0.064, 0.064, 0.02), (0.06, 0.06, 0.029),
                                         (0.051, 0.051, 0.032)], CUFF, 'cloth')
        # the trousers' hems on the shoes
        band(Vector((j['ank'].x, j['ank'].y + 0.004, 0.105)), Vector((0, 0, 1)), [(0.05, 0.054, 0.0), (0.058, 0.062, 0.008), (0.058, 0.062, 0.05), (0.052, 0.056, 0.07)], TROUS, 'cloth')
    # his watch, on the left wrist: its strap and its face on the back of the wrist
    j = J[-1]
    d = (j['wr'] - j['el']).normalized()
    c = j['wr'] - d * 0.04
    band(c, d, [(0.04, 0.037, -0.002), (0.0445, 0.0415, 0.001), (0.0445, 0.0415, 0.015), (0.04, 0.037, 0.018)], WSTRAP, 'leather')
    out = Vector((-math.cos(D40), 0, math.sin(D40)))
    R = Matrix((d, out.cross(d), out)).transposed()
    ellipsoid(V, S, F, M, c + d * 0.008 + out * 0.043, (0.016, 0.015, 0.006), R, WFACE, 'gloss', 12, 6)
    # the buckle
    R = Matrix.Identity(3)
    ellipsoid(V, S, F, M, Vector((0, 0.112, 0.958)), (0.024, 0.006, 0.016), R, BUCKLE, 'gloss', 10, 6)
    return mesh_from('rings', V, F, S, M)


def catmull_pts(P, per=6):
    out = []
    for k in range(len(P) - 1):
        p0, p1, p2, p3 = P[max(k - 1, 0)], P[k], P[k + 1], P[min(k + 2, len(P) - 1)]
        for i in range(per):
            t = i / per
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3))
    out.append(P[-1])
    return out


def strap(me):
    """The brown leather strap: from the bag behind his left hip up his back, over his right shoulder and down across his
    chest to the bag's side, lying on him (each point put on the body's nearest point, a little off it); and the bag."""
    kd = KDTree(len(me.vertices))
    for i, v in enumerate(me.vertices):
        kd.insert(v.co, i)
    kd.balance()
    P = [Vector(p) for p in ((-0.15, -0.1, 0.985), (-0.1, -0.125, 1.08), (-0.02, -0.13, 1.2), (0.06, -0.12, 1.33),
                             (0.12, -0.07, 1.45), (0.135, -0.012, 1.512), (0.12, 0.055, 1.485), (0.08, 0.115, 1.4),
                             (0.0, 0.135, 1.28), (-0.08, 0.13, 1.16), (-0.14, 0.1, 1.06), (-0.178, 0.03, 0.995))]
    pts, nrm = [], []
    for q in catmull_pts(P, 7):
        # (onto the surface along its normal there, from the smooth line itself: from the nearest corner it would zigzag)
        near = kd.find_n(q, 6)
        n = Vector((0, 0, 0))
        co = Vector((0, 0, 0))
        for (c, idx, dd) in near:
            wgt = 1.0 / (dd + 1e-4)
            n += me.vertices[idx].normal * wgt
            co += c * wgt
        tot = sum(1.0 / (dd + 1e-4) for (_c, _i, dd) in near)
        n.normalize()
        co /= tot
        off = 0.013 + 0.022 * smooth(1.1, 0.99, q.z)
        pts.append(q + n * (off - (q - co).dot(n)))
        nrm.append(n)
    V, S, F, M = [], [], [], []
    w, t = 0.017, 0.0028
    for k, p in enumerate(pts):
        tg = (pts[min(k + 1, len(pts) - 1)] - pts[max(k - 1, 0)]).normalized()
        n = (nrm[k] - tg * nrm[k].dot(tg)).normalized()
        b = tg.cross(n).normalized()
        for (cb, cn) in ((-w, -t), (w, -t), (w, t), (-w, t)):
            V.append(p + b * cb + n * cn)
            S.append(STRAP)
    for k in range(len(pts) - 1):
        for e in range(4):
            a, b2 = k * 4 + e, k * 4 + (e + 1) % 4
            c, d = (k + 1) * 4 + (e + 1) % 4, (k + 1) * 4 + e
            F.append((a, d, c, b2))
            M.append('leather')
    # the bag: a soft box of leather behind his hip, turned a little toward his side, its flap over the top
    c = Vector((-0.15, -0.135, 0.955))
    R = Matrix.Rotation(-0.55, 3, 'Z')
    base = len(V)
    nu, nv = 16, 10
    for row in sphere_dirs(nu, nv):
        for d in row:
            q = Vector([math.copysign(abs(x) ** 0.35, x) for x in d])
            V.append(c + R @ Vector((q.x * 0.068, q.y * 0.026, q.z * 0.058)))
            S.append(STRAP)
    for j in range(nv):
        for i in range(nu):
            a, b2 = base + j * nu + i, base + j * nu + (i + 1) % nu
            cc, dd = base + (j + 1) * nu + (i + 1) % nu, base + (j + 1) * nu + i
            F.append((a, dd, cc, b2))
            M.append('leather')
    ellipsoid(V, S, F, M, c + R @ Vector((0, -0.024, 0.026)), (0.07, 0.006, 0.034), R, STRAP, 'leather', 14, 6)
    ellipsoid(V, S, F, M, c + R @ Vector((0, -0.031, 0.0)), (0.012, 0.004, 0.008), R, BUCKLE, 'gloss', 8, 4)
    return mesh_from('strap', V, F, S, M)


# ---------------------------------------------------------------- the armature
BONES = []   # (name, head, tail, parent)


def bones():
    BONES.clear()
    BONES.append(('hips', (0, 0, 0.93), (0, 0, 1.05), None))
    BONES.append(('spine', (0, 0, 1.05), (0, 0, 1.25), 'hips'))
    BONES.append(('chest', (0, 0, 1.25), (0, -0.005, 1.49), 'spine'))
    BONES.append(('neck', (0, -0.01, 1.51), (0, -0.004, 1.615), 'chest'))
    BONES.append(('head', (0, -0.004, 1.615), (0, 0.0, 1.83), 'neck'))
    for s, k in ((1, 'R'), (-1, 'L')):
        j = J[s]
        d = Vector((ARM.x * s, 0, ARM.z))
        BONES.append(('shoulder.' + k, (0.03 * s, -0.012, 1.455), tuple(j['sh']), 'chest'))
        BONES.append(('upperarm.' + k, tuple(j['sh']), tuple(j['el']), 'shoulder.' + k))
        BONES.append(('forearm.' + k, tuple(j['el']), tuple(j['wr']), 'upperarm.' + k))
        BONES.append(('hand.' + k, tuple(j['wr']), tuple(j['wr'] + d * 0.11), 'forearm.' + k))
        BONES.append(('thigh.' + k, tuple(j['hip']), tuple(j['knee']), 'hips'))
        BONES.append(('shin.' + k, tuple(j['knee']), tuple(j['ank']), 'thigh.' + k))
        BONES.append(('foot.' + k, tuple(j['ank']), tuple(j['ball']), 'shin.' + k))
        BONES.append(('toe.' + k, tuple(j['ball']), tuple(j['toe']), 'foot.' + k))


def armature():
    bones()
    ad = bpy.data.armatures.new('rig')
    ob = bpy.data.objects.new('rig', ad)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    eb = {}
    for (n, h, t, p) in BONES:
        b = ad.edit_bones.new(n)
        b.head = Vector(h)
        b.tail = Vector(t)
        # (each bone's own x axis to his right, the same for all: the hinges of knees and elbows turn about it)
        b.align_roll(Vector((0, 1, 0)) if abs(Vector(t).z - Vector(h).z) > 0.6 * (Vector(t) - Vector(h)).length else Vector((0, 0, 1)))
        if p:
            b.parent = eb[p]
            b.use_connect = False
        eb[n] = b
    bpy.ops.object.mode_set(mode='OBJECT')
    return ob


def weigh(body_ob, parts, rig):
    # the body by Blender's bone heat; the other pieces from the body's nearest point, or wholly to one bone
    bpy.ops.object.select_all(action='DESELECT')
    body_ob.select_set(True)
    rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.parent_set(type='ARMATURE_AUTO')
    bm = body_ob.data
    groups = {g.index: g.name for g in body_ob.vertex_groups}
    wts = []
    for v in bm.vertices:
        wts.append([(groups[g.group], g.weight) for g in v.groups if g.weight > 0.001])
    empty = sum(1 for w in wts if not w)
    print('body vertices without weight', empty, 'of', len(wts))
    kd = KDTree(len(bm.vertices))
    for i, v in enumerate(bm.vertices):
        kd.insert(v.co, i)
    kd.balance()
    for ob, rule in parts:
        for (n, *_r) in BONES:
            if n not in ob.vertex_groups:
                ob.vertex_groups.new(name=n)
        for v in ob.data.vertices:
            w = rule(v.co) if rule else None
            if w is None:
                _co, idx, _d = kd.find(v.co)
                w = wts[idx]
            for (gname, wt) in w:
                ob.vertex_groups[gname].add([v.index], wt, 'REPLACE')
        ob.parent = rig
        md = ob.modifiers.new('rig', 'ARMATURE')
        md.object = rig


# ---------------------------------------------------------------- the ways he moves
FPS = 30


def rest_q(rig):
    return {b.name: b.matrix_local.to_quaternion() for b in rig.data.bones}


def key_pose(rig, frame, pose, RQ, hips_loc):
    """pose: bone -> rotation in the armature's axes, relative to its parent (see armature()); keyed at frame."""
    for pb in rig.pose.bones:
        pb.rotation_mode = 'QUATERNION'
        r = pose.get(pb.name, Quaternion())
        rq = RQ[pb.name]
        pb.rotation_quaternion = rq.inverted() @ r @ rq
        pb.keyframe_insert('rotation_quaternion', frame=frame)
        if pb.name == 'hips':
            pb.location = rq.inverted() @ Vector(hips_loc)
        else:
            pb.location = (0, 0, 0)
        pb.keyframe_insert('location', frame=frame)


def Rx(a):
    return Quaternion((1, 0, 0), math.radians(a))


def Ry(a):
    return Quaternion((0, 1, 0), math.radians(a))


def Rz(a):
    return Quaternion((0, 0, 1), math.radians(a))


def gait(t, run, idle_t=None):
    """His pose at phase t (radians, one stride per turn) of a walk (run = 0) or a run (run = 1); or standing."""
    P = {}
    if idle_t is not None:
        b = math.sin(idle_t)
        w = math.sin(idle_t * 0.5)
        P['hips'] = Rz(2 * w) @ Ry(1.2 * w)
        P['spine'] = Rx(-1.5 + 0.8 * b)
        P['chest'] = Rx(-1.0 + 1.2 * b) @ Ry(-1.0 * w)
        P['neck'] = Rx(2)
        P['head'] = Rz(6 * math.sin(idle_t * 0.5 + 0.8)) @ Rx(-2 + 1.5 * math.sin(idle_t * 0.25))
        for s, k in ((1, 'R'), (-1, 'L')):
            P['shoulder.' + k] = Ry(4 * s)
            P['upperarm.' + k] = Rx(3 + 1.5 * b) @ Ry(30 * s)
            P['forearm.' + k] = Rx(10 + 2 * b)
            P['hand.' + k] = Rz(-8 * s)
            # his weight on his right leg, the left a little bent and turned out
            if s == 1:
                P['thigh.' + k] = Ry(1.5 * s) @ Rx(-1)
                P['shin.' + k] = Rx(-2)
                P['foot.' + k] = Rx(3) @ Rz(-6 * s)
            else:
                P['thigh.' + k] = Ry(-2.5) @ Rx(4)
                P['shin.' + k] = Rx(-9)
                P['foot.' + k] = Rx(5) @ Rz(8)
        return P, (0.012 * w, 0, -0.008 + 0.002 * b)
    A = 1 + 0.75 * run
    for s, k in ((1, 'R'), (-1, 'L')):
        ph = t if s == 1 else t + math.pi
        sw = math.sin(ph)
        th = (24 + 16 * run) * sw + 4 + 8 * run          # the thigh's swing (+ forward)
        bend = (7 + 18 * run) + (52 + 38 * run) * max(0.0, math.cos(ph - 0.35 - 0.2 * run)) ** 1.5
        P['thigh.' + k] = Rx(th) @ Ry(-1.5 * s)
        P['shin.' + k] = Rx(-bend)
        # the foot kept near level through the stance, its toes up as the heel strikes, down as it pushes off
        extra = 14 * max(0.0, sw) ** 2 - (22 + 18 * run) * max(0.0, -math.sin(ph + 0.55)) ** 3
        P['foot.' + k] = Rx(bend - th + extra)
        P['toe.' + k] = Rx(26 * max(0.0, -math.sin(ph + 0.45)) ** 3)
        # the arms against the legs, closer to the body and bent more when he runs
        asw = -(20 + 18 * run) * sw
        P['shoulder.' + k] = Ry(4 * s) @ Rx(-3 * sw)
        P['upperarm.' + k] = Rx(asw + 2 + 6 * run) @ Ry((30 + 4 * run) * s)
        P['forearm.' + k] = Rx(16 + 64 * run + (12 + 10 * run) * max(0.0, -sw))
        P['hand.' + k] = Rz(-8 * s) @ Rx(6 * run)
    lean = -3 - 9 * run
    P['hips'] = Rz(-(6 + 4 * run) * math.sin(t)) @ Ry(2.5 * math.cos(t)) @ Rx(lean * 0.4)
    P['spine'] = Rz(3 * math.sin(t)) @ Rx(lean * 0.4)
    P['chest'] = Rz((9 + 5 * run) * math.sin(t)) @ Rx(lean * 0.3)
    P['neck'] = Rz(-5 * math.sin(t)) @ Rx(-lean * 0.4)
    P['head'] = Rz(-(6 + 4 * run) * math.sin(t)) @ Rx(-lean * 0.4 + 1.5 * math.cos(2 * t))
    bob = (0.017 + 0.022 * run) * math.cos(2 * t) - 0.012 - 0.03 * run
    return P, (-0.014 * math.cos(t), 0.0, bob)


def actions(rig):
    RQ = rest_q(rig)
    rig.animation_data_create()
    made = []
    for name, frames in (('idle', 120), ('walk', 30), ('run', 20)):
        act = bpy.data.actions.new(name)
        act.use_fake_user = True
        rig.animation_data.action = act
        for f in range(frames + 1):
            u = f / frames
            if name == 'idle':
                P, loc = gait(0, 0, idle_t=u * 2 * math.pi)
            else:
                P, loc = gait(u * 2 * math.pi, 1.0 if name == 'run' else 0.0)
            key_pose(rig, f, P, RQ, loc)
        made.append(act)
    # (all three on the armature's tracks, for the exporter to find)
    for act in made:
        tr = rig.animation_data.nla_tracks.new()
        tr.name = act.name
        st = tr.strips.new(act.name, 0, act)
        st.name = act.name
    rig.animation_data.action = None
    return made


def main():
    reset()
    bpy.context.scene.render.fps = FPS
    me = body()
    # paint the body: each vertex its slot, each face the material of its slot
    slots = [body_slot(v.co) for v in me.vertices]
    at = me.attributes.new('_SLOT', 'FLOAT', 'POINT')
    at.data.foreach_set('value', [float(s) for s in slots])
    used = sorted(set(MAT_OF[s] for s in slots))
    for n in used:
        me.materials.append(get_mat(n))
    mi = {n: i for i, n in enumerate(used)}
    for p in me.polygons:
        vs = [slots[i] for i in p.vertices]
        best = max(set(vs), key=vs.count)
        p.material_index = mi[MAT_OF[best]]
        p.use_smooth = True
    body_ob = bpy.data.objects.new('body', me)
    bpy.context.scene.collection.objects.link(body_ob)
    hd, hr, hn, rg, st = head(), hair(), hands(), rings(), strap(me)
    objs = [body_ob, hd, hr, hn, rg, st]
    for o in objs:
        print(o.name, 'faces', len(o.data.polygons))
    bake_ao(objs, samples=int(os.environ.get('AO_SAMPLES', '48')), dist=0.18, ground_y=None)
    rig = armature()

    def to_head(_co):
        return [('head', 1.0)]

    def to_hand(co):
        s = 'R' if co.x > 0 else 'L'
        wr = J[1 if s == 'R' else -1]['wr']
        k = smooth(0.0, 0.03, (co - wr).dot(Vector((ARM.x * (1 if s == 'R' else -1), 0, ARM.z))))
        return [('hand.' + s, max(0.001, k)), ('forearm.' + s, max(0.001, 1 - k))]

    weigh(body_ob, [(hd, to_head), (hr, to_head), (hn, to_hand), (rg, None), (st, None)], rig)
    actions(rig)
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, 'hero.glb')
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs + [rig]:
        o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', use_selection=True, export_attributes=False, export_vertex_color='ACTIVE',
        export_apply=False, export_yup=True, export_normals=True, export_tangents=False, export_materials='EXPORT',
        export_animations=True, export_animation_mode='ACTIONS', export_force_sampling=True, export_skins=True,
        export_morph=False, export_cameras=False, export_lights=False, export_extras=False, export_def_bones=False,
        export_optimize_animation_size=True)
    print('exported', path, os.path.getsize(path) // 1024, 'KB')


main()
