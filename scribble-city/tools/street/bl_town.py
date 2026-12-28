# The cafes' row, in Blender, as the owner's picture has it (27.12): old stone and stucco houses of three to seven floors - tall
# windows in carved surrounds with their hoods, sills on corbels and shutters, iron balconies, a cornice at every floor and a deep
# one with its brackets at the roof, a balustrade or a mansard with dormers over that; on the ground floor the cafes and shops
# behind dark wooden fronts, big panes with their glazing bars, fascia boards with the names in gilt, fabric awnings with their
# valances, lanterns on the piers between them; and the bougainvillea pouring down the fronts from the balconies over the
# awnings. Each lot built where it stands (its front at x = 0, facing +x: the page sets it at the street's), the light its
# corners keep baked by Cycles, the street cut into pieces along z, with a description of the lots for the page (lots.json).
#   python bl_town.py <out dir>
import sys, os, math, random, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bl_common import *

OUT = sys.argv[-1]
os.makedirs(OUT, exist_ok=True)

(S_WALL, S_TRIM, S_ACC, S_BASE, S_FRAME, S_AWA, S_AWB, S_METAL, S_NEONA, S_NEONB, S_SIGNBK, S_GLASS, S_ROOF, S_DOOR,
 S_LETTER, S_RELIEF, S_LAMP, S_LEAF, S_POT, S_PETAL) = range(20)

CURB = 0.15
GH = 4.7      # the shops' floor
FH = 3.45     # every floor above
D = 14.0      # how deep the houses are
SHOP_TOP = 3.55

# the lots, north to south (z1 > z0); the five of the game's first street keep their places and names. style: stone (carved
# surrounds, balconies, a balustrade), stucco (shutters, a mansard), brick (iron balconies, a deep cornice)
LOTS = [
    dict(z0=114, z1=150, floors=5, style='stone', shops=[('Gelato', 'Pacifico.ttf'), ('SURF & SUN', 'Rubik.ttf')], pal='cream', cafe=True, bou=1),
    dict(z0=92, z1=114, floors=4, style='stucco', shops=[('Cafe Luna', 'Pacifico.ttf')], pal='ochre', cafe=True, bou=2),
    dict(z0=64, z1=92, floors=6, style='brick', shops=[('MOJITO BAR', 'Monoton.ttf'), ('Books', 'Caveat.ttf')], pal='brick', cafe=True, bou=1),
    dict(z0=40, z1=64, floors=4, style='stucco', corner='z0', shops=[('Pizza Mia', 'Pacifico.ttf')], pal='rose', cafe=True, bou=2),
    # the game's first street (v5/js/world/first.js: FIRST_SHOPS)
    dict(z0=-2, z1=18, floors=4, style='stucco', corner='z1', shops=[('Sunset Market', 'Caveat.ttf')], pal='terra', game='grocery', cafe=True, bou=3),
    dict(z0=-26, z1=-2, floors=4, style='stone', shops=[('Bay Cafe', 'Caveat.ttf')], pal='stone', cafe=True, game='cafe', bou=3,
         mural=(2, 4), hero_bou=[(4.6, 3.6), (1.6, 2.2)]),
    dict(z0=-46, z1=-26, floors=3, style='stucco', shops=[('TACOS 24/7', 'PermanentMarker.ttf')], pal='ochre', cafe=True, game='tacos', bou=2),
    dict(z0=-74, z1=-46, floors=7, style='stone', shops=[('Hotel Palms', 'Caveat.ttf')], pal='grey', game='lobby', bou=1, blade='HOTEL'),
    dict(z0=-96, z1=-74, floors=4, style='brick', corner='z0', shops=[('Neon Bar', 'PermanentMarker.ttf')], pal='brick', cafe=True, game='bar', bou=2, blade='BAR'),
    # past 11th Street
    dict(z0=-142, z1=-118, floors=5, style='stone', corner='z1', shops=[('Cafe Coral', 'Pacifico.ttf'), ('FLOWERS', 'Rubik.ttf')], pal='cream', cafe=True, bou=2),
    dict(z0=-170, z1=-142, floors=6, style='stucco', shops=[('SUSHI', 'Rubik.ttf'), ('Juice', 'Pacifico.ttf')], pal='rose', bou=1),
    dict(z0=-190, z1=-170, floors=4, style='brick', shops=[('Espresso', 'Pacifico.ttf')], pal='brick', cafe=True, bou=2),
    dict(z0=-232, z1=-190, floors=7, style='stone', corner='z0', shops=[('LOUNGE', 'Monoton.ttf'), ('Gelato', 'Caveat.ttf')], pal='stone', cafe=True, bou=1, blade='LOUNGE'),
    # past 13th Street
    dict(z0=-280, z1=-254, floors=5, style='stucco', corner='z1', shops=[('Bistro', 'Pacifico.ttf')], pal='terra', cafe=True, bou=2),
    dict(z0=-300, z1=-280, floors=4, style='brick', shops=[('SWIM', 'Rubik.ttf')], pal='brick', bou=1),
    dict(z0=-330, z1=-300, floors=6, style='stone', shops=[('Cafe Orchid', 'Pacifico.ttf')], pal='grey', cafe=True, bou=2),
    dict(z0=-352, z1=-330, floors=4, style='stucco', shops=[('ICE CREAM', 'Rubik.ttf')], pal='ochre', bou=1),
    dict(z0=-384, z1=-352, floors=7, style='stone', shops=[('Oyster Bar', 'Caveat.ttf')], pal='cream', cafe=True, bou=1, blade='OYSTERS'),
    dict(z0=-404, z1=-384, floors=4, style='stucco', shops=[('Tapas', 'Pacifico.ttf')], pal='rose', cafe=True, bou=2),
    dict(z0=-436, z1=-404, floors=5, style='brick', shops=[('Pizza', 'Pacifico.ttf'), ('GIFTS', 'Rubik.ttf')], pal='brick', bou=1),
    dict(z0=-470, z1=-436, floors=6, style='stone', shops=[('Cafe', 'Pacifico.ttf')], pal='stone', cafe=True, bou=1),
]


def refine(vals, cell):
    out = [vals[0]]
    for b in vals[1:]:
        a = out[-1]
        if b - a < 1e-4:
            continue
        n = max(1, int(math.ceil((b - a) / cell - 1e-6)))
        for k in range(1, n):
            out.append(a + (b - a) * k / n)
        out.append(b)
    return out


def cell_uv(rng, lit_p=0.6, store=False):
    # the atlas (tex/windows.jpg): 6 rows of 256 px, the rooms upstairs in rows 0-3 (8 a row: lit 0-23, dark 24-31), the shops in
    # rows 4-5 (4 a row, each 512 px wide). In Blender's way of counting, v from the bottom: the glTF file turns it over
    if store:
        k = rng.randrange(0, 8)
        cx, cy, nx = k % 4, 4 + k // 4, 4
    else:
        c = rng.randrange(0, 24) if rng.random() < lit_p else rng.randrange(24, 32)
        cx, cy, nx = c % 8, c // 8, 8
    e = 0.004
    u0, u1 = cx / nx + e, (cx + 1) / nx - e
    v0, v1 = 1 - (cy + 1) / 6 + e, 1 - cy / 6 - e
    return [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]


def sub_uv(cell, fx0, fy0, fx1, fy1):
    # the part (fx, fy from the cell's bottom-left, 0..1) of an atlas cell that a pane shows. The room the shader builds behind
    # the glass is always the whole cell: a pane given part of one looks into a room wider and taller than itself - a cafe's
    # bays all into the one room, a window into a room that goes on either side of it
    (u0, v0), _, (u1, v1), _ = cell
    a0, a1 = u0 + (u1 - u0) * fx0, u0 + (u1 - u0) * fx1
    b0, b1 = v0 + (v1 - v0) * fy0, v0 + (v1 - v0) * fy1
    return [(a0, b0), (a1, b0), (a1, b1), (a0, b1)]


class Wall:
    """A flat wall: o its bottom-left seen from outside, U to its right, V up, N = U x V out of it."""

    def __init__(self, g, glass, o, U, W, H, key):
        self.g, self.gl = g, glass
        self.o = Vector(o)
        self.U = Vector(U).normalized()
        self.V = Vector((0, 1, 0))
        self.N = self.U.cross(self.V)
        self.W, self.H, self.key = W, H, key
        self.holes = []
        self.bands = []

    def P(self, u, v, n=0.0):
        return self.o + self.U * u + self.V * v + self.N * n

    def slot_at(self, u, v):
        for a, b, s in self.bands:
            if a <= v < b:
                return s
        return S_WALL

    def box(self, u0, v0, n0, u1, v1, n1, r=0.0, slot=S_TRIM, mat='paint', seg=2, back=False):
        a, b = self.P(u0, v0, n0), self.P(u1, v1, n1)
        mn = Vector((min(a.x, b.x), min(a.y, b.y), min(a.z, b.z)))
        mx = Vector((max(a.x, b.x), max(a.y, b.y), max(a.z, b.z)))
        # (a face against the wall is never seen)
        self.g.box(mn, mx, r, seg, mat, slot, skip=() if back else (tuple(-self.N),))

    def quad(self, u0, v0, n0, u1, v1, n1, slot, mat='paint', geo=None):
        # a flat face from (u0, v0, n0) to (u1, v1, n1): either across u (n fixed) or a slope
        (geo or self.g).poly([self.P(u0, v0, n0), self.P(u1, v0, n1 if v0 == v1 else n0), self.P(u1, v1, n1), self.P(u0, v1, n1 if v0 == v1 else n1)], mat, slot)

    def build(self, cell=1.25):
        us, vs = {0.0, self.W}, {0.0, self.H}
        for u0, v0, u1, v1 in self.holes:
            us |= {u0, u1}
            vs |= {v0, v1}
        for a, b, s in self.bands:
            vs |= {min(self.H, max(0.0, a)), min(self.H, max(0.0, b))}
        us = refine(sorted(u for u in us if -1e-6 <= u <= self.W + 1e-6), cell)
        vs = refine(sorted(v for v in vs if -1e-6 <= v <= self.H + 1e-6), cell)
        g = self.g
        for i in range(len(us) - 1):
            cu = (us[i] + us[i + 1]) / 2
            for j in range(len(vs) - 1):
                cv = (vs[j] + vs[j + 1]) / 2
                if any(u0 < cu < u1 and v0 < cv < v1 for u0, v0, u1, v1 in self.holes):
                    continue
                s = self.slot_at(cu, cv)
                idx = [g.svert((self.key, a, b), self.P(us[a], vs[b]), s) for a, b in ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))]
                g.face(idx, 'paint')

    def hole(self, u0, v0, u1, v1, d, slot=S_WALL):
        """An opening d deep: its four reveals."""
        self.holes.append((u0, v0, u1, v1))
        g, P, U, V, N = self.g, self.P, self.U, self.V, self.N
        w, h = u1 - u0, v1 - v0
        g.rect(P(u0, v0, 0), -N * d, V * h, slot=slot)
        g.rect(P(u1, v0, 0), V * h, -N * d, slot=slot)
        g.rect(P(u0, v0, 0), U * w, -N * d, slot=slot)
        g.rect(P(u0, v1, 0), -N * d, U * w, slot=slot)

    def glass(self, u0, v0, u1, v1, n, uv):
        self.gl.rect(self.P(u0, v0, n), self.U * (u1 - u0), self.V * (v1 - v0), mat='glass', slot=S_GLASS, uv=uv)

    def frame(self, u0, v0, u1, v1, n, f, slot=S_FRAME, mat='gloss', mull=0, transom=None, depth=0.05):
        """A frame round the glass at n, its bars."""
        a, b = n, n + depth
        self.box(u0, v0, a, u0 + f, v1, b, 0, slot, mat)
        self.box(u1 - f, v0, a, u1, v1, b, 0, slot, mat)
        self.box(u0 + f, v0, a, u1 - f, v0 + f, b, 0, slot, mat)
        self.box(u0 + f, v1 - f, a, u1 - f, v1, b, 0, slot, mat)
        w = u1 - u0
        for k in range(1, mull + 1):
            uc = u0 + w * k / (mull + 1)
            self.box(uc - f * 0.4, v0 + f, a, uc + f * 0.4, v1 - f, b - 0.008, 0, slot, mat)
        if transom:
            vt = v0 + (v1 - v0) * transom
            self.box(u0 + f, vt - f * 0.4, a, u1 - f, vt + f * 0.4, b - 0.008, 0, slot, mat)


def slats(W, u0, u1, v0, v1, n, step, slot):
    """Louvres: a slat every step, each its face and its top (what is seen from the street)."""
    g = W.g
    k = v0 + step
    while k < v1 - step * 0.5:
        a, b = k - 0.018, k + 0.018
        g.poly([W.P(u0, a, n + 0.025), W.P(u1, a, n + 0.025), W.P(u1, b, n), W.P(u0, b, n)], 'paint', slot)
        g.poly([W.P(u0, b, n), W.P(u1, b, n), W.P(u1, b + 0.004, n - 0.02), W.P(u0, b + 0.004, n - 0.02)], 'paint', slot)
        k += step


def window(W, uc, v0, w, h, rng, lit, look):
    """A tall window: set into the wall with its frame and glazing bars, the carved surround, a keystone, its hood or its pediment,
    the sill on two corbels; shutters folded back either side, if the house has them."""
    u0, u1 = uc - w / 2, uc + w / 2
    v1 = v0 + h
    d = 0.24
    W.hole(u0, v0, u1, v1, d)
    # (the room behind: two and a half times the window's width, the wall either side of it inside)
    W.glass(u0, v0, u1, v1, -d, sub_uv(cell_uv(rng, lit), 0.3, 0.12, 0.7, 0.9))
    W.frame(u0, v0, u1, v1, -d, 0.065, mull=1, transom=0.76)
    a = 0.14
    if look.get('surround', True):
        W.box(u0 - a, v0 - 0.02, 0.0, u0, v1 + a, 0.055, 0, S_TRIM)
        W.box(u1, v0 - 0.02, 0.0, u1 + a, v1 + a, 0.055, 0, S_TRIM)
        W.box(u0, v1, 0.0, u1, v1 + a, 0.055, 0, S_TRIM)
        W.box(uc - 0.11, v1 - 0.04, 0.0, uc + 0.11, v1 + a + 0.1, 0.09, 0, S_TRIM)
    hood = look.get('hood')
    if hood in ('hood', 'pediment', 'arch'):
        W.box(u0 - a - 0.1, v1 + a + 0.1, 0.0, u1 + a + 0.1, v1 + a + 0.24, 0.22, 0.02, S_TRIM, seg=1)
        # (its brackets either side)
        for uu in (u0 - a - 0.02, u1 + a + 0.02):
            W.box(uu - 0.06, v1 - 0.25, 0.0, uu + 0.06, v1 + a + 0.1, 0.16, 0, S_TRIM)
    if hood == 'pediment':
        # a triangle over the hood, its face and its two slopes
        g = W.g
        y0 = v1 + a + 0.24
        hw = w / 2 + a + 0.12
        pk = y0 + 0.42
        nn = 0.2
        g.poly([W.P(uc - hw, y0, nn), W.P(uc + hw, y0, nn), W.P(uc, pk, nn)], 'paint', S_TRIM)
        g.poly([W.P(uc - hw - 0.06, y0, nn + 0.02), W.P(uc - hw - 0.06, y0, 0.0), W.P(uc, pk + 0.07, 0.0), W.P(uc, pk + 0.07, nn + 0.02)], 'paint', S_TRIM)
        g.poly([W.P(uc + hw + 0.06, y0, 0.0), W.P(uc + hw + 0.06, y0, nn + 0.02), W.P(uc, pk + 0.07, nn + 0.02), W.P(uc, pk + 0.07, 0.0)], 'paint', S_TRIM)
    if look.get('sill', True):
        W.box(u0 - a - 0.07, v0 - 0.13, 0.0, u1 + a + 0.07, v0 - 0.01, 0.17, 0.015, S_TRIM, seg=1)
        for uu in (u0 + 0.05, u1 - 0.05):
            W.box(uu - 0.07, v0 - 0.4, 0.0, uu + 0.07, v0 - 0.13, 0.13, 0, S_TRIM)
    if look.get('shutters'):
        sw = w / 2 + 0.03
        for (sa, sb) in ((u0 - a - 0.02 - sw, u0 - a - 0.02), (u1 + a + 0.02, u1 + a + 0.02 + sw)):
            W.box(sa, v0, 0.0, sb, v1, 0.04, 0, S_ACC)
            W.box(sa, v0, 0.04, sa + 0.05, v1, 0.065, 0, S_ACC)
            W.box(sb - 0.05, v0, 0.04, sb, v1, 0.065, 0, S_ACC)
            W.box(sa + 0.05, v0, 0.04, sb - 0.05, v0 + 0.06, 0.065, 0, S_ACC)
            W.box(sa + 0.05, v1 - 0.06, 0.04, sb - 0.05, v1, 0.065, 0, S_ACC)
            slats(W, sa + 0.05, sb - 0.05, v0 + 0.06, v1 - 0.06, 0.04, 0.085, S_ACC)


def rail(g, a, b, h, step=0.115, slot=S_METAL):
    """A wrought-iron rail from a to b (its foot): a top rail, a bottom rail, a bar every step, a band of rings near the top."""
    a, b = Vector(a), Vector(b)
    L = (b - a).length
    if L < 0.05:
        return
    d = (b - a) / L
    up = Vector((0, 1, 0))
    side = d.cross(up).normalized()

    # top and bottom rails
    for y, w in ((h - 0.025, 0.05), (0.06, 0.035)):
        p, q = a + up * y, b + up * y
        mn = Vector((min(p.x, q.x), p.y - w / 2, min(p.z, q.z)))
        mx = Vector((max(p.x, q.x), p.y + w / 2, max(p.z, q.z)))
        t = side * 0.025
        g.box(mn - Vector((abs(t.x), 0, abs(t.z))), mx + Vector((abs(t.x), 0, abs(t.z))), 0.0, 1, 'metal', slot)
    n = max(2, int(L / step))
    for k in range(n + 1):
        p = a + d * (L * k / n)
        mn = p + up * 0.06 - (side * 0.009) - d * 0.009
        mx = p + up * (h - 0.05) + (side * 0.009) + d * 0.009
        g.box(Vector((min(mn.x, mx.x), mn.y, min(mn.z, mx.z))), Vector((max(mn.x, mx.x), mx.y, max(mn.z, mx.z))), 0.0, 1, 'metal', slot)
    # a second rail low down, and one under the top: the bars' collars
    for y in (0.24, h - 0.2):
        p, q = a + up * y, b + up * y
        mn = Vector((min(p.x, q.x), p.y - 0.012, min(p.z, q.z)))
        mx = Vector((max(p.x, q.x), p.y + 0.012, max(p.z, q.z)))
        t = side * 0.016
        g.box(mn - Vector((abs(t.x), 0, abs(t.z))), mx + Vector((abs(t.x), 0, abs(t.z))), 0.0, 1, 'metal', slot)


def balcony(W, u0, u1, vb, depth, kind='slab'):
    """A balcony on the floor at vb: a stone slab on its corbels, the iron rail round it."""
    g = W.g
    W.box(u0, vb - 0.17, 0.0, u1, vb + 0.03, depth, 0.025, S_TRIM, seg=1)
    n = max(2, int((u1 - u0) / 0.85) + 1)
    for k in range(n):
        uu = u0 + 0.14 + (u1 - u0 - 0.28) * k / (n - 1)
        # (a corbel: deeper at its top)
        W.box(uu - 0.08, vb - 0.42, 0.0, uu + 0.08, vb - 0.17, depth * 0.5, 0, S_TRIM)
        W.box(uu - 0.08, vb - 0.29, depth * 0.5, uu + 0.08, vb - 0.17, depth * 0.85, 0, S_TRIM)
    h = 1.02
    nf = depth - 0.06
    rail(g, W.P(u0 + 0.05, vb + 0.03, nf), W.P(u1 - 0.05, vb + 0.03, nf), h)
    rail(g, W.P(u0 + 0.05, vb + 0.03, 0.03), W.P(u0 + 0.05, vb + 0.03, nf), h)
    rail(g, W.P(u1 - 0.05, vb + 0.03, 0.03), W.P(u1 - 0.05, vb + 0.03, nf), h)


def pot(W, gp, u, v, n, rng, flowers=True):
    """A terracotta pot on a sill or a balcony, a plant in it."""
    W.box(u - 0.17, v, n - 0.15, u + 0.17, v + 0.28, n + 0.15, 0.02, S_POT, seg=1, back=True)
    if flowers:
        bush(gp, W.P(u, v + 0.45, n), 0.55, rng, cell=2)


def card(gp, c, right, up, s, cell, flip=False):
    # a picture of the atlas (tex/bougain.webp: 2 x 2 cells; Blender's v from the bottom, the image's from its top)
    cx, cy = cell % 2, cell // 2
    e = 0.006
    u0, u1 = cx * 0.5 + e, cx * 0.5 + 0.5 - e
    v0, v1 = 1 - (cy + 1) * 0.5 + e, 1 - cy * 0.5 - e
    if flip:
        u0, u1 = u1, u0
    r = right * (s * 0.5)
    uu = up * (s * 0.5)
    gp.poly([c - r - uu, c + r - uu, c + r + uu, c - r + uu], 'petal', S_PETAL, uv=[(u0, v0), (u1, v0), (u1, v1), (u0, v1)])


def rot(v, axis, a):
    return Matrix.Rotation(a, 3, axis) @ v


def bush(gp, c, s, rng, cell=0, n=7):
    """A round mass of flowers: cards turned every way round a heart."""
    up = Vector((0, 1, 0))
    for k in range(n):
        yaw = rng.random() * math.pi * 2
        right = rot(Vector((1, 0, 0)), up, yaw)
        tilt = (rng.random() - 0.5) * 1.2
        upv = rot(up, right, tilt)
        off = Vector(((rng.random() - 0.5) * s * 0.5, (rng.random() - 0.5) * s * 0.35, (rng.random() - 0.5) * s * 0.5))
        card(gp, Vector(c) + off, right, upv, s * (0.75 + rng.random() * 0.4), cell if rng.random() < 0.7 else 0, rng.random() < 0.5)


def cascade(W, gp, uc, v_top, v_bot, width, rng, depth=0.55, top_mass=1.0):
    """Bougainvillea falling down a front: a mass at its top, narrowing as it falls, its sprays hanging free at the foot -
    in clusters, as the reference's: sprays with the wall and its windows dark between them, not one felt of flowers."""
    U, V, N = W.U, W.V, W.N
    ph = [rng.random() * 6.283 for _ in range(4)]

    def gap(u, v):
        f = (math.sin(u * 2.3 + ph[0]) * math.sin(v * 1.9 + ph[1]) + 0.6 * math.sin(u * 4.1 - v * 3.3 + ph[2])
             + 0.4 * math.sin(v * 5.7 + u * 1.3 + ph[3]))
        return f < -0.5
    v = v_top + 0.3
    span = max(0.5, v_top - v_bot)
    while v > v_bot:
        t = min(1.0, max(0.0, (v_top - v) / span))
        w = width * (1.0 - 0.6 * t ** 0.8) * (1.0 + 0.35 * top_mass * max(0.0, 1 - t * 4)) + 0.25
        n = max(1, int(w / 0.27))
        for k in range(n):
            u = uc + (rng.random() - 0.5) * w
            if gap(u, v):
                continue
            nn = 0.08 + rng.random() * depth * (1.0 - 0.45 * t)
            s = (0.5 + rng.random() * 0.42) * (1.0 - 0.3 * t)
            yaw = (rng.random() - 0.5) * 1.5
            right = rot(U, V, yaw)
            tilt = (rng.random() - 0.5) * 0.7
            upv = rot(V, right, tilt)
            roll = (rng.random() - 0.5) * 0.5
            right2 = rot(right, right.cross(upv), roll)
            upv2 = rot(upv, right.cross(upv), roll)
            low = t > 0.55 or rng.random() < 0.25 * t
            cell = (1 if rng.random() < 0.6 else 3) if low else (0 if rng.random() < 0.65 else 2)
            card(gp, W.P(u, v, nn), right2, upv2, s * (1.25 if low else 1.0), cell, rng.random() < 0.5)
        v -= 0.17 + rng.random() * 0.07


def garland(W, gp, a, b, v, rng, depth=0.5):
    """A long mass of it along the top of an awning, sprays falling over the front here and there."""
    U, V, N = W.U, W.V, W.N
    u = a
    while u < b:
        for k in range(2):
            nn = 0.05 + rng.random() * depth
            vv = v + (rng.random() - 0.3) * 0.5
            right = rot(U, V, (rng.random() - 0.5) * 1.4)
            upv = rot(V, right, (rng.random() - 0.5) * 0.9)
            card(gp, W.P(u + (rng.random() - 0.5) * 0.3, vv, nn), right, upv, 0.55 + rng.random() * 0.35, 0 if rng.random() < 0.7 else 2, rng.random() < 0.5)
        u += 0.26 + rng.random() * 0.12


def awning(W, u0, u1, v_top, out=2.35, drop=0.9, stripes=False):
    """A canvas awning over a shop: sloped out from the wall and sagging a little, its valance in front with a scalloped edge,
    the cheeks at its ends, the iron arms that hold it out."""
    g, P, U, V, N = W.g, W.P, W.U, W.V, W.N
    prof = []
    for k in range(7):
        t = k / 6
        prof.append((out * t, v_top - drop * t - 0.07 * math.sin(t * math.pi)))
    w = u1 - u0
    ns = max(2, int(round(w / 0.4))) if stripes else max(1, int(round(w / 1.2)))
    us = [u0 + w * i / ns for i in range(ns + 1)]
    key = ('awn', len(g.V))
    for i in range(ns):
        s = (S_AWA if i % 2 == 0 else S_AWB) if stripes else S_AWA
        for k in range(len(prof) - 1):
            (na, va), (nb, vb) = prof[k], prof[k + 1]
            a = g.svert((key, i, k, 0), P(us[i], va, na), s)
            b = g.svert((key, i, k, 1), P(us[i + 1], va, na), s)
            c = g.svert((key, i, k + 1, 1), P(us[i + 1], vb, nb), s)
            d = g.svert((key, i, k + 1, 0), P(us[i], vb, nb), s)
            g.face([a, d, c, b], 'fabric', None, True)
    # the valance: a band across the front, its bottom in scallops; and a trim band along its top
    ne, ve = prof[-1]
    sc = max(3, int(round(w / 0.42)))
    for q in range(sc):
        ua, ub = u0 + w * q / sc, u0 + w * (q + 1) / sc
        pts = [P(ua, ve, ne), P(ua, ve - 0.24, ne)]
        for m in range(1, 5):
            t = m / 5
            pts.append(P(ua + (ub - ua) * t, ve - 0.24 - 0.07 * math.sin(t * math.pi), ne))
        pts += [P(ub, ve - 0.24, ne), P(ub, ve, ne)]
        g.poly(pts, 'fabric', S_AWA if not stripes else (S_AWA if q % 2 == 0 else S_AWB))
    g.poly([P(u0, ve - 0.015, ne + 0.004), P(u1, ve - 0.015, ne + 0.004), P(u1, ve - 0.065, ne + 0.004), P(u0, ve - 0.065, ne + 0.004)], 'fabric', S_AWB)
    # the cheeks
    for uu, flip in ((u0, False), (u1, True)):
        pts = [P(uu, v, n) for n, v in prof] + [P(uu, ve - 0.24, ne), P(uu, v_top - drop * 0.6 - 0.24, 0.0)]
        if flip:
            pts = list(reversed(pts))
        g.poly(pts, 'fabric', S_AWA)
    # the arms
    for uu in (u0 + 0.06, u1 - 0.06):
        g.cyl(P(uu, v_top - drop - 0.55, 0.0), P(uu, ve - 0.03, ne - 0.04), 0.018, n=6, mat='metal', slot=S_METAL)
    return prof


def lantern(W, u, v, n=0.42, s=1.0):
    """A wall lantern: its plate on the pier, a scrolled arm out, the lantern hanging from it: a cage of iron round warm glass,
    a pointed cap, a finial."""
    g = W.g
    W.box(u - 0.07 * s, v - 0.05, 0.0, u + 0.07 * s, v + 0.32 * s, 0.035, 0, S_METAL, 'metal')
    # the arm and its scroll
    pts = []
    for k in range(9):
        t = k / 8
        pts.append(W.P(u, v + 0.24 * s + 0.08 * s * math.sin(t * math.pi), 0.03 + n * t))
    g.tube(pts, 0.016 * s, n=6, mat='metal', slot=S_METAL, caps=False)
    sp = []
    for k in range(10):
        a = k / 9 * math.pi * 1.6
        r = 0.1 * s * (1 - k / 12)
        sp.append(W.P(u, v + 0.12 * s + r * math.sin(a), 0.1 * s + n * 0.35 + r * math.cos(a)))
    g.tube(sp, 0.011 * s, n=5, mat='metal', slot=S_METAL, caps=False)
    c = W.P(u, v - 0.02, n)
    hw, hh = 0.12 * s, 0.2 * s
    top = c + Vector((0, hh, 0))
    # the glass: a box of light
    g.box(c - Vector((hw * 0.92, hh, hw * 0.92)), c + Vector((hw * 0.92, hh, hw * 0.92)), 0.0, 1, 'neon', S_LAMP)
    # the cage's corner posts and its frames
    for dx in (-hw, hw):
        for dz in (-hw, hw):
            p = c + Vector((dx, 0, dz))
            g.box(p - Vector((0.013, hh, 0.013)), p + Vector((0.013, hh, 0.013)), 0.0, 1, 'metal', S_METAL)
    for yy in (-hh, hh):
        g.box(c + Vector((-hw - 0.02, yy - 0.02, -hw - 0.02)), c + Vector((hw + 0.02, yy + 0.02, hw + 0.02)), 0.0, 1, 'metal', S_METAL)
    # the cap: a pyramid, and the finial
    a0 = top + Vector((-hw - 0.05, 0.02, -hw - 0.05))
    corners = [top + Vector((x, 0.02, z)) for x, z in ((-hw - 0.05, -hw - 0.05), (hw + 0.05, -hw - 0.05), (hw + 0.05, hw + 0.05), (-hw - 0.05, hw + 0.05))]
    apex = top + Vector((0, 0.2 * s, 0))
    for i in range(4):
        g.poly([corners[i], corners[(i + 1) % 4], apex], 'metal', S_METAL)
    g.cyl(apex, apex + Vector((0, 0.1 * s, 0)), 0.014, n=5, mat='metal', slot=S_METAL)
    # the base under it
    g.box(c + Vector((-hw * 0.7, -hh - 0.07, -hw * 0.7)), c + Vector((hw * 0.7, -hh, hw * 0.7)), 0.0, 1, 'metal', S_METAL)


def pendant(g, p, drop=0.55):
    """A lamp hanging from an awning's underside: its cord, a dark shade, the warm bulb in it."""
    p = Vector(p)
    b = p - Vector((0, drop, 0))
    g.cyl(p, b + Vector((0, 0.12, 0)), 0.006, n=4, mat='metal', slot=S_METAL, caps=False)
    g.cyl(b + Vector((0, 0.12, 0)), b - Vector((0, 0.02, 0)), 0.03, 0.13, n=10, mat='metal', slot=S_METAL)
    g.cyl(b - Vector((0, 0.005, 0)), b - Vector((0, 0.09, 0)), 0.05, 0.035, n=8, mat='neon', slot=S_LAMP)


def sign(g, W, txt, fnt, u_c, v_c, height, width_max, depth=0.04, slot=S_LETTER, out=0.21):
    """Letters cut from a font, on a board or a wall."""
    tg, (x0, x1, y0, y1) = text_geo(txt, fnt, 1.0, depth=depth, res=2)
    th = max(1e-3, y1 - y0)
    tw = max(1e-3, x1 - x0)
    k = min(height / th, width_max / tw)
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    o = W.P(u_c, v_c, out)
    xf = place(tg, o, W.U, W.V, k) @ Matrix.Translation((-cx, -cy, 0))
    g.merge(tg, xf, {0: slot})
    return tw * k, th * k


def shopfront(W, gp, a, b, rng, shop, cafe, bou):
    """A shop's front between two piers: the glass with the room behind it (the atlas' big cells), divided by glazing bars, a
    transom light over, the door in one bay; the panelled stallriser under; the fascia board with the name over the whole, its
    cornice; the awning; lamps hanging under it."""
    g = W.g
    top = SHOP_TOP
    d = 0.32
    W.hole(a, 0.0, b, top, d, S_DOOR)
    w = b - a
    nb = max(2, int(round(w / 1.35)))
    # (one room behind all the bays: each pane shows its own part of the one picture)
    room = cell_uv(rng, store=True)

    def part(x0, y0, x1, y1):
        return sub_uv(room, (x0 - a) / w, y0 / top, (x1 - a) / w, y1 / top)
    # the door: one bay (the second from the left, or the middle)
    door = 1 if nb >= 3 else 0
    for i in range(nb):
        ua, ub = a + w * i / nb, a + w * (i + 1) / nb
        if i == door:
            W.glass(ua + 0.08, 0.02, ub - 0.08, 2.75, -d, part(ua + 0.08, 0.02, ub - 0.08, 2.75))
            W.frame(ua + 0.06, 0.0, ub - 0.06, 2.8, -d, 0.09, S_DOOR, 'gloss', mull=0, transom=None, depth=0.07)
            W.box(ua + 0.12, 0.08, -d + 0.07, ub - 0.12, 0.32, -d + 0.1, 0, S_DOOR, 'gloss')
        else:
            W.glass(ua, 0.62, ub, 2.8, -d, part(ua, 0.62, ub, 2.8))
            # the stallriser: a panel, its moulding
            W.box(ua, 0.0, -d, ub, 0.62, -d + 0.08, 0, S_DOOR, 'gloss')
            W.box(ua + 0.1, 0.12, -d + 0.08, ub - 0.1, 0.5, -d + 0.11, 0, S_DOOR, 'gloss')
            W.frame(ua, 0.6, ub, 2.85, -d, 0.07, S_DOOR, 'gloss', mull=1 if (ub - ua) > 1.1 else 0, transom=None, depth=0.06)
        # the transom light over every bay
        W.glass(ua, 2.85, ub, top, -d, part(ua, 2.85, ub, top))
        W.frame(ua, 2.85, ub, top, -d, 0.06, S_DOOR, 'gloss', mull=2, transom=None, depth=0.05)
    # the posts either side, its head
    W.box(a - 0.1, 0.0, 0.0, a + 0.05, top, 0.1, 0, S_DOOR, 'gloss')
    W.box(b - 0.05, 0.0, 0.0, b + 0.1, top, 0.1, 0, S_DOOR, 'gloss')
    # the fascia: a board the width of the front, the name on it, a cornice over it
    W.box(a - 0.16, top, 0.0, b + 0.16, top + 0.62, 0.17, 0.015, S_SIGNBK, 'gloss', seg=1)
    W.box(a - 0.26, top + 0.62, 0.0, b + 0.26, top + 0.76, 0.27, 0.02, S_DOOR, 'gloss', seg=1)
    W.box(a - 0.16, top - 0.06, 0.0, b + 0.16, top, 0.2, 0.0, S_DOOR, 'gloss')
    if shop:
        txt, fnt = shop
        sign(g, W, txt, fnt, (a + b) / 2, top + 0.31, 0.38, w - 0.5, slot=S_LETTER, out=0.19)
    # the awning: under the fascia, out over the terrace
    stripes = rng.random() < 0.3
    prof = awning(W, a - 0.12, b + 0.12, top - 0.04, out=2.35 if cafe else 1.6, drop=0.9 if cafe else 0.65, stripes=stripes)
    # lamps hanging under it
    if cafe:
        nl = max(2, int(w / 1.6))
        for k in range(nl):
            uu = a + w * (k + 0.5) / nl
            n_at = prof[3][0]
            v_at = prof[3][1] - 0.04
            pendant(g, W.P(uu, v_at, n_at), 0.5)
    # flowers along the awning's top, falling over its front here and there
    if bou >= 2:
        garland(W, gp, a, b, top + 0.05, rng)
        if rng.random() < 0.7:
            ne, ve = prof[-1]
            for k in range(rng.randint(1, 3)):
                uu = a + rng.random() * w
                for j in range(3):
                    right = rot(W.U, W.V, (rng.random() - 0.5) * 1.0)
                    card(gp, W.P(uu + (rng.random() - 0.5) * 0.5, ve - 0.3 - j * 0.3, ne + 0.08 + rng.random() * 0.15), right, W.V, 0.55, 1, rng.random() < 0.5)
    return prof


def build_lot(lot, idx):
    rng = random.Random(4000 + idx * 7)
    g, gl, gp = Geo(), Geo(), Geo()
    g.lot = gl.lot = gp.lot = idx
    z0, z1 = lot['z0'], lot['z1']
    Wf = z1 - z0
    floors = lot['floors']
    style = lot['style']
    roofY = GH + (floors - 1) * FH
    mans = style == 'stucco' and floors >= 4
    H = roofY + (0.9 if not mans else 0.5)
    info = dict(name=lot.get('name'), z0=z0, z1=z1, floors=floors, H=H + (2.6 if mans else 0.0), Hwall=H, pal=lot['pal'],
                cafe=bool(lot.get('cafe')), game=lot.get('game'), shops=[], style=style, D=D)
    front = Wall(g, gl, (0, 0, z1), (0, 0, -1), Wf, H, ('front', idx))
    # the bands of the wall: the plinth, the rustication of the shops' floor (a joint every 45 cm)
    front.bands.append((0.0, 0.42, S_BASE))
    if style != 'brick':
        v = 0.42 + 0.45
        while v < GH - 0.5:
            front.bands.append((v - 0.035, v, S_RELIEF))
            v += 0.45
    # the bays of the floors above: 3.3 to 3.9 m each, a margin at either end for the quoins
    margin = 0.85
    nb = max(2, int((Wf - 2 * margin) / 3.5))
    bayw = (Wf - 2 * margin) / nb
    ucs = [margin + bayw * (k + 0.5) for k in range(nb)]
    # ---- the shops' floor: piers between the fronts, the fronts with their awnings
    nshop = len(lot['shops'])
    groups = []
    per = nb // nshop
    for k in range(nshop):
        a_b = k * per
        b_b = (k + 1) * per if k < nshop - 1 else nb
        groups.append((margin + bayw * a_b, margin + bayw * b_b))
    piers = sorted({round(u, 3) for ab in groups for u in ab} | {round(margin * 0.5, 3), round(Wf - margin * 0.5, 3)})
    cafe = bool(lot.get('cafe'))
    bou = lot.get('bou', 1)
    for (a, b), shop in zip(groups, lot['shops']):
        a2, b2 = a + 0.32, b - 0.32
        prof = shopfront(front, gp, a2, b2, rng, shop, cafe, bou)
        info['shops'].append(dict(name=shop[0], za=z1 - b2, zb=z1 - a2, lobby=lot.get('game') == 'lobby'))
    # the piers: stone, a base and a capital, a lantern on each
    for u in [margin * 0.5] + [g2 for (_, g2) in groups[:-1]] + [Wf - margin * 0.5]:
        hw = 0.32 if 0.6 < u < Wf - 0.6 else 0.42
        front.box(u - hw, 0.0, 0.0, u + hw, GH - 0.55, 0.13, 0.01, S_TRIM, seg=1)
        front.box(u - hw - 0.04, 0.0, 0.0, u + hw + 0.04, 0.42, 0.17, 0.01, S_BASE, seg=1)
        front.box(u - hw - 0.05, GH - 0.85, 0.0, u + hw + 0.05, GH - 0.55, 0.19, 0.015, S_TRIM, seg=1)
        # (its own rustication: a joint every 45 cm)
        if style != 'brick':
            v = 0.42 + 0.45
            while v < GH - 0.9:
                front.box(u - hw - 0.001, v - 0.035, 0.12, u + hw + 0.001, v, 0.135, 0, S_RELIEF)
                v += 0.45
        if 0.6 < u < Wf - 0.6 or rng.random() < 0.5:
            lantern(front, u, 2.55, 0.36)
    # the cornice over the shops' floor
    front.box(-0.05, GH - 0.55, 0.0, Wf + 0.05, GH - 0.3, 0.22, 0.015, S_TRIM, seg=1)
    front.box(-0.08, GH - 0.3, 0.0, Wf + 0.08, GH - 0.15, 0.34, 0.02, S_TRIM, seg=1)
    # ---- the floors above
    lit = 0.5
    look_by_style = {
        'stone': [dict(hood='pediment'), dict(hood='hood'), dict(hood='hood'), dict(hood=None)],
        'stucco': [dict(hood='hood', shutters=True), dict(hood=None, shutters=True), dict(hood=None, shutters=True)],
        'brick': [dict(hood='hood', surround=True), dict(hood=None, surround=True), dict(hood=None, surround=True)],
    }[style]
    bal_floor = 1 if style != 'brick' else 1
    # (a picture painted on the front, as the owner's has one over the cafes - the eye: the bays mural = (first, last + 1) left
    # blank from the second floor up, and where it is told to lots.json for street/js/world/signs.js)
    mspan = lot.get('mural')
    m_u0 = m_u1 = None
    if mspan:
        m_u0 = margin + bayw * mspan[0] + 0.2
        m_u1 = margin + bayw * mspan[1] - 0.2
        info['mural'] = dict(za=round(z1 - m_u1, 3), zb=round(z1 - m_u0, 3), y0=round(GH + FH + 0.3, 3), y1=round(roofY - 0.3, 3))
    for f in range(1, floors):
        vb = GH + (f - 1) * FH
        look = look_by_style[min(f - 1, len(look_by_style) - 1)]
        # the string course at the floor's foot (the shops' cornice does it for the first; broken where the picture is)
        if f > 2 and m_u0 is not None:
            front.box(-0.02, vb - 0.12, 0.0, m_u0, vb + 0.06, 0.11, 0.01, S_TRIM, seg=1)
            front.box(m_u1, vb - 0.12, 0.0, Wf + 0.02, vb + 0.06, 0.11, 0.01, S_TRIM, seg=1)
        elif f > 1:
            front.box(-0.02, vb - 0.12, 0.0, Wf + 0.02, vb + 0.06, 0.11, 0.01, S_TRIM, seg=1)
        for i, uc in enumerate(ucs):
            if mspan and f >= 2 and mspan[0] <= i < mspan[1]:
                continue
            french = f == bal_floor or (style == 'brick') or (f == 2 and i % 2 == 1)
            w = 1.2
            if french:
                v0, h = vb + 0.12, 2.45
            else:
                v0, h = vb + 0.82, 1.85
            window(front, uc, v0, w, h, rng, lit, look)
            if french:
                if style == 'brick' or (f == bal_floor and style == 'stucco'):
                    # a balcony across the window and its neighbour, or its own
                    balcony(front, uc - 0.95, uc + 0.95, vb + 0.12, 0.78)
                    if rng.random() < 0.55:
                        pot(front, gp, uc - 0.6, vb + 0.15, 0.42, rng)
                elif f == bal_floor and style == 'stone':
                    pass
                else:
                    # a Juliet's rail across the window
                    rail(g, front.P(uc - 0.72, vb + 0.12, 0.18), front.P(uc + 0.72, vb + 0.12, 0.18), 0.95)
            elif rng.random() < 0.3:
                pot(front, gp, uc - 0.3, v0 - 0.01, 0.08, rng)
        # the stone houses: one long balcony across the first floor
        if style == 'stone' and f == bal_floor:
            balcony(front, ucs[0] - 1.0, ucs[-1] + 1.0, vb + 0.12, 0.95)
            for i, uc in enumerate(ucs):
                if rng.random() < 0.6:
                    pot(front, gp, uc + 0.85, vb + 0.15, 0.5, rng)
    # the quoins up the two ends: long and short blocks in turn
    if style != 'stucco':
        for (ua, sgn) in ((0.0, 1), (Wf, -1)):
            v = GH - 0.1
            k = 0
            while v < roofY - 0.2:
                L = 0.6 if k % 2 == 0 else 0.36
                u0, u1 = (ua, ua + L) if sgn > 0 else (ua - L, ua)
                front.box(u0, v + 0.02, 0.0, u1, v + 0.36, 0.045, 0.008, S_RELIEF if style == 'brick' else S_TRIM, seg=1)
                v += 0.38
                k += 1
    # ---- the cornice at the roof: its frieze, the brackets, the corona; a balustrade or a mansard over it
    vr = roofY + 0.35
    front.box(-0.02, roofY - 0.05, 0.0, Wf + 0.02, roofY + 0.12, 0.08, 0, S_TRIM)
    u = 0.3
    while u < Wf - 0.2:
        front.box(u - 0.07, roofY + 0.12, 0.0, u + 0.07, vr, 0.42, 0, S_TRIM)
        front.box(u - 0.07, roofY + 0.12, 0.0, u + 0.07, roofY + 0.24, 0.2, 0, S_TRIM)
        u += 0.6
    front.box(-0.12, vr, 0.0, Wf + 0.12, vr + 0.16, 0.56, 0.02, S_TRIM, seg=1)
    front.box(-0.16, vr + 0.16, 0.0, Wf + 0.16, vr + 0.26, 0.64, 0.02, S_TRIM, seg=1)
    top = vr + 0.26
    if mans:
        # the mansard: a slope of zinc set back from the cornice, dormers through it
        mh, ms = 2.6, 1.15
        P = front.P
        g.poly([P(Wf, top, 0.2), P(Wf, top + mh, -ms), P(0, top + mh, -ms), P(0, top, 0.2)], 'metal', S_ROOF)
        g.poly([P(0, top + mh, -ms), P(Wf, top + mh, -ms), P(Wf, top + mh, -D + 1), P(0, top + mh, -D + 1)], 'metal', S_ROOF)
        for uc in ucs:
            dw = 1.0
            n0 = 0.1
            front.box(uc - dw / 2 - 0.12, top, n0 - 1.3, uc + dw / 2 + 0.12, top + 1.75, n0, 0.01, S_TRIM, seg=1, back=True)
            gl.rect(front.P(uc - dw / 2, top + 0.25, n0 + 0.002), front.U * dw, front.V * 1.25, mat='glass', slot=S_GLASS, uv=sub_uv(cell_uv(rng, 0.5), 0.3, 0.15, 0.7, 0.85))
            front.frame(uc - dw / 2, top + 0.25, uc + dw / 2, top + 1.5, n0 + 0.002, 0.055, mull=1, transom=0.7)
            # its little pediment
            y0 = top + 1.75
            g.poly([front.P(uc - dw / 2 - 0.2, y0, n0 + 0.05), front.P(uc + dw / 2 + 0.2, y0, n0 + 0.05), front.P(uc, y0 + 0.5, n0 + 0.05)], 'paint', S_TRIM)
            g.poly([front.P(uc - dw / 2 - 0.25, y0, n0 + 0.08), front.P(uc - dw / 2 - 0.25, y0, n0 - 0.7), front.P(uc, y0 + 0.55, n0 - 0.7), front.P(uc, y0 + 0.55, n0 + 0.08)], 'metal', S_ROOF)
            g.poly([front.P(uc + dw / 2 + 0.25, y0, n0 - 0.7), front.P(uc + dw / 2 + 0.25, y0, n0 + 0.08), front.P(uc, y0 + 0.55, n0 + 0.08), front.P(uc, y0 + 0.55, n0 - 0.7)], 'metal', S_ROOF)
        info['H'] = top + mh
    elif style == 'stone':
        # a balustrade: its plinth, the balusters, pedestals every few metres, the rail
        front.box(-0.05, top, -0.3, Wf + 0.05, top + 0.16, 0.36, 0, S_TRIM)
        u = 0.25
        while u < Wf - 0.1:
            c0 = front.P(u, top + 0.16, 0.12)
            g.cyl(c0, c0 + Vector((0, 0.32, 0)), 0.05, 0.085, n=6, mat='paint', slot=S_TRIM, caps=False)
            g.cyl(c0 + Vector((0, 0.32, 0)), c0 + Vector((0, 0.62, 0)), 0.085, 0.045, n=6, mat='paint', slot=S_TRIM, caps=False)
            u += 0.3
        for u in [0.0] + [ucs[k] + bayw / 2 for k in range(len(ucs) - 1)] + [Wf]:
            front.box(max(-0.05, u - 0.22), top + 0.16, -0.3, min(Wf + 0.05, u + 0.22), top + 0.86, 0.3, 0.01, S_TRIM, seg=1)
        front.box(-0.08, top + 0.78, -0.3, Wf + 0.08, top + 0.92, 0.36, 0.015, S_TRIM, seg=1)
        info['H'] = top + 0.92
    else:
        # a plain parapet, its coping
        front.box(-0.02, top, -0.3, Wf + 0.02, top + 0.7, 0.05, 0, S_WALL)
        front.box(-0.08, top + 0.7, -0.3, Wf + 0.08, top + 0.82, 0.12, 0.015, S_TRIM, seg=1)
        info['H'] = top + 0.82
    # ---- the blade sign standing out from the wall, its letters down both faces in neon
    if lot.get('blade'):
        txt = lot['blade']
        bu = ucs[0] + bayw / 2 if len(ucs) > 1 else Wf * 0.25
        bv0 = GH + 0.4
        bv1 = min(roofY - 0.4, bv0 + 0.95 * len(txt) + 0.6)
        p0 = front.P(bu, bv0, 0.0)
        g.box(Vector((0.12, bv0, p0.z - 0.14)), Vector((1.3, bv1, p0.z + 0.14)), 0.04, 2, 'paint', S_SIGNBK)
        lh = (bv1 - bv0 - 0.6) / len(txt)
        for side, zz in ((1, p0.z + 0.16), (-1, p0.z - 0.16)):
            for k, ch in enumerate(txt):
                tg, (x0, x1, y0, y1) = text_geo(ch, 'Rubik.ttf', 1.0, depth=0.04, res=2)
                kk = min(lh * 0.8 / max(1e-3, y1 - y0), 0.8 / max(1e-3, x1 - x0))
                o = Vector((0.71, bv1 - 0.3 - lh * (k + 0.5), zz))
                right = Vector((-1, 0, 0)) if side == 1 else Vector((1, 0, 0))
                xf = place(tg, o, right, (0, 1, 0), kk) @ Matrix.Translation((-(x0 + x1) / 2, -(y0 + y1) / 2, 0))
                g.merge(tg, xf, {0: S_NEONA})
        for vv in (bv0 + 0.04, bv1 - 0.04):
            g.box(Vector((0.14, vv - 0.025, p0.z - 0.17)), Vector((1.28, vv + 0.025, p0.z + 0.17)), 0.0, 1, 'neon', S_NEONB)
        g.box(Vector((1.27, bv0, p0.z - 0.17)), Vector((1.32, bv1, p0.z + 0.17)), 0.0, 1, 'neon', S_NEONB)
        # its two arms
        for vv in (bv0 + 0.3, bv1 - 0.3):
            g.cyl(Vector((0.0, vv, p0.z)), Vector((0.14, vv, p0.z)), 0.03, n=6, mat='metal', slot=S_METAL)
    front.build()

    # ---- bougainvillea down the front: from a balcony or the cornice, over the awnings, a pier all but covered
    ncas = {0: 0, 1: 1, 2: 2, 3: 4}[bou]
    spots = []
    if ncas:
        # (one near an end, the others between the bays)
        cands = [margin * 0.6, Wf - margin * 0.6] + [ucs[k] + bayw / 2 for k in range(len(ucs) - 1)]
        # (none over the picture painted on the front: the reference's eye stands clear beside its flowers)
        if m_u0 is not None:
            cands = [c for c in cands if not (m_u0 - 1.9 < c < m_u1 + 1.9)]
        rng.shuffle(cands)
        spots = sorted(cands[:ncas])
    for k, uc in enumerate(spots):
        topf = rng.randint(2, max(2, min(floors - 1, 4)))
        width = 1.9 + rng.random() * 1.2
        # (the near houses of the picture: from the top floors, wider and deeper, two of them down to the sidewalk)
        if bou >= 3:
            topf = max(topf, floors - 1)
            width *= 1.4
        v_top = GH + (topf - 1) * FH + 0.3
        v_bot = 0.6 if (k <= (1 if bou >= 3 else 0) and bou >= 3) else SHOP_TOP - 0.3
        cascade(front, gp, uc, v_top, v_bot, width, rng, depth=0.85 if bou >= 3 else 0.6)
    if bou >= 3:
        # the near house of the picture: a great mass over the first floor's balcony too
        for uc in ucs[: max(1, len(ucs) // 2)]:
            if m_u0 is not None and m_u0 - 1.2 < uc + 0.9 < m_u1 + 1.2:
                continue
            cascade(front, gp, uc + 0.9, GH + 1.6, GH - 0.3, 1.6, rng, depth=0.7, top_mass=0.5)
    if lot.get('hero_bou'):
        # the reference's own: one great cascade from under the roof to the sidewalk, framing the start's view on its left
        for (uc, wd) in lot['hero_bou']:
            cascade(front, gp, uc, roofY - 0.6, 0.5, wd, rng, depth=1.0, top_mass=1.3)

    # ---- the sides: blank party walls over the neighbours, a cross street's corner dressed like the front
    for side in ('z1', 'z0'):
        if side == 'z1':
            o, U = (-D, 0, z1), (1, 0, 0)
        else:
            o, U = (0, 0, z0), (-1, 0, 0)
        sw = Wall(g, gl, o, U, D, H, ('side', idx, side))
        sw.bands.append((0.0, 0.42, S_BASE))
        corner = lot.get('corner') == side
        if corner:
            # windows on every floor, the string courses and the cornice carried round; a window on the shops' floor too
            ucs2 = [D - 1.4 - k * 3.4 if side == 'z1' else 1.4 + k * 3.4 for k in range(int((D - 1.0) / 3.4))]
            for f in range(1, floors):
                vb = GH + (f - 1) * FH
                for uc in ucs2:
                    window(sw, uc, vb + 0.82, 1.15, 1.85, rng, 0.5, look_by_style[min(f - 1, len(look_by_style) - 1)])
                if f > 1:
                    sw.box(0.0, vb - 0.12, 0.0, D, vb + 0.06, 0.11, 0.01, S_TRIM, seg=1)
            for uc in ucs2[:2]:
                sw.hole(uc - 0.8, 0.7, uc + 0.8, 3.2, 0.3, S_DOOR)
                sw.glass(uc - 0.8, 0.7, uc + 0.8, 3.2, -0.3, sub_uv(cell_uv(rng, store=True), 0.25, 0.2, 0.75, 0.9))
                sw.frame(uc - 0.8, 0.7, uc + 0.8, 3.2, -0.3, 0.07, S_DOOR, 'gloss', mull=1, transom=0.75)
            sw.box(0.0, GH - 0.55, 0.0, D, GH - 0.3, 0.22, 0.015, S_TRIM, seg=1)
            sw.box(0.0, GH - 0.3, 0.0, D, GH - 0.15, 0.34, 0.02, S_TRIM, seg=1)
            sw.box(0.0, vr, 0.0, D, vr + 0.16, 0.56, 0.02, S_TRIM, seg=1)
            sw.box(0.0, vr + 0.16, 0.0, D, vr + 0.26, 0.64, 0.02, S_TRIM, seg=1)
            if style != 'brick':
                v = 0.42 + 0.45
                while v < GH - 0.5:
                    sw.bands.append((v - 0.035, v, S_RELIEF))
                    v += 0.45
        sw.build(cell=2.0)
        # its coping
        sw.box(0.0, H - 0.02, -0.3, D, H + 0.12, 0.08, 0.02, S_TRIM, seg=1)
    # ---- the roof, inside the parapet, and what stands on it: chimneys, a water tank
    rz0, rz1 = z0 + 0.25, z1 - 0.25
    g.rect((-D + 0.25, roofY + 0.3, rz1), (D - 0.5, 0, 0), (0, 0, -(rz1 - rz0)), slot=S_ROOF)
    for k in range(rng.randint(2, 4)):
        a = -D + 1.5 + rng.random() * (D - 4)
        zz = z0 + 1.5 + rng.random() * (Wf - 3)
        hh = info['H'] + 0.6 + rng.random() * 1.2
        g.box((a, roofY, zz), (a + 0.7, hh, zz + 1.1), 0.02, 1, 'paint', S_WALL)
        g.box((a - 0.08, hh, zz - 0.08), (a + 0.78, hh + 0.14, zz + 1.18), 0.01, 1, 'paint', S_TRIM)
        for j in range(2):
            g.cyl((a + 0.35, hh + 0.14, zz + 0.3 + j * 0.5), (a + 0.35, hh + 0.5, zz + 0.3 + j * 0.5), 0.09, n=6, mat='paint', slot=S_POT)
    if rng.random() < 0.5:
        a = -D + 3 + rng.random() * 4
        zz = z0 + 3 + rng.random() * max(1, Wf - 8)
        c = Vector((a, info['H'] + 1.2, zz))
        for dx in (-0.9, 0.9):
            for dz in (-0.9, 0.9):
                g.cyl(c + Vector((dx, -1.2, dz)), c + Vector((dx, 0.0, dz)), 0.05, n=5, mat='metal', slot=S_METAL)
        g.cyl(c, c + Vector((0, 2.4, 0)), 1.25, n=14, mat='paint', slot=S_DOOR)
        g.cyl(c + Vector((0, 2.4, 0)), c + Vector((0, 3.1, 0)), 1.3, 0.1, n=14, mat='paint', slot=S_ROOF)
    return g, gl, gp, info


def main():
    reset()
    infos = []
    chunks = {}
    # the street in pieces along z, so that what is behind the camera is not drawn
    edges = [150, 60, 18, -50, -110, -200, -300, -480]
    for i, lot in enumerate(LOTS):
        g, gl, gp, info = build_lot(lot, i)
        zc = (lot['z0'] + lot['z1']) / 2
        ci = next(k for k in range(len(edges) - 1) if edges[k + 1] <= zc <= edges[k])
        info['chunk'] = ci
        infos.append(info)
        cg = chunks.setdefault(ci, [Geo(), Geo(), Geo()])
        cg[0].merge(g)
        cg[1].merge(gl)
        cg[2].merge(gp)
        print('lot', i, lot['shops'][0][0], 'faces', len(g.F), len(gl.F), len(gp.F), flush=True)
    objs = []
    for ci, (g, gl, gp) in sorted(chunks.items()):
        objs.append(build(g, f'town{ci}', with_uv=False))
        objs.append(build(gl, f'glass{ci}', with_uv=True))
        if gp.F:
            objs.append(build(gp, f'flowers{ci}', with_uv=True))
    print('baking ao on', sum(len(o.data.vertices) for o in objs), 'vertices', flush=True)
    bake_ao(objs, samples=int(os.environ.get('AO_SAMPLES', '64')), dist=2.4, ground_y=CURB)
    export(os.path.join(OUT, 'street.glb'), objs)
    with open(os.path.join(OUT, 'lots.json'), 'w') as f:
        json.dump(infos, f, indent=1)


main()
