# The hotels and shops of the street trial, in Blender: Miami's art deco along the boulevard - the eyebrows over every row of
# windows, the fins that rise over the roofline, the rounded corners where a cross street meets the boulevard, the shops'
# glass with their rooms lit behind it, the striped awnings, the signs cut in neon from a font. Each lot is built where it
# stands (world coordinates), its corners' light baked by Cycles, then the street is cut into a few pieces (so what is behind
# the camera is not drawn) and exported, with a description of the lots for the page (lots.json).
#   python bl_hotels.py <out dir>
import sys, os, math, random, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bl_common import *

OUT = sys.argv[-1]
os.makedirs(OUT, exist_ok=True)

(S_WALL, S_TRIM, S_ACC, S_BASE, S_FRAME, S_AWA, S_AWB, S_METAL, S_NEONA, S_NEONB, S_SIGNBK, S_GLASS, S_ROOF, S_DOOR,
 S_LETTER, S_RELIEF) = range(16)

CURB = 0.15
GH = 4.5      # the shops' floor
FH = 3.25     # every floor above
PAR = 1.35    # the parapet over the roof

# the lots, north to south along the boulevard (z1 > z0); the five of the game's first street keep their places and names
LOTS = [
    dict(z0=114, z1=150, floors=5, name='SUNDIAL', fin=True, shops=[('GELATO', 'Pacifico.ttf'), ('SURF & SUN', 'Rubik.ttf')], pal='mint'),
    dict(z0=92, z1=114, floors=3, name='LUNA', shops=[('Cafe Luna', 'Pacifico.ttf')], pal='lemon', cafe=True),
    dict(z0=64, z1=92, floors=6, name='SEAGLASS', fin=True, balcony=True, shops=[('MOJITO BAR', 'Monoton.ttf'), ('Books', 'Caveat.ttf')], pal='lilac', cafe=True),
    dict(z0=40, z1=64, floors=4, name='MARISOL', round='z0', shops=[('Pizza Mia', 'Pacifico.ttf')], pal='coral', cafe=True),
    # the game's first street (v5/js/world/first.js: FIRST_SHOPS)
    dict(z0=-2, z1=18, floors=3, name=None, round='z1', shops=[('Sunset Market', 'Caveat.ttf')], pal='sunset', game='grocery'),
    dict(z0=-26, z1=-2, floors=5, name=None, shops=[('Bay Cafe', 'Caveat.ttf')], pal='bay', cafe=True, game='cafe', balcony=True),
    dict(z0=-46, z1=-26, floors=3, name=None, shops=[('TACOS 24/7', 'PermanentMarker.ttf')], pal='tacos', cafe=True, game='tacos'),
    dict(z0=-74, z1=-46, floors=7, name='PALMS', fin=True, blade='HOTEL', shops=[('Hotel Palms', 'Caveat.ttf')], pal='palms', game='lobby', balcony=True),
    dict(z0=-96, z1=-74, floors=4, name=None, round='z0', shops=[('Neon Bar', 'PermanentMarker.ttf')], pal='neonbar', cafe=True, game='bar'),
    # past 11th Street
    dict(z0=-142, z1=-118, floors=4, name='CORALINE', round='z1', shops=[('Cafe Coral', 'Pacifico.ttf'), ('FLOWERS', 'Rubik.ttf')], pal='peach', cafe=True),
    dict(z0=-170, z1=-142, floors=6, name='BLUE HERON', fin=True, balcony=True, shops=[('SUSHI', 'Rubik.ttf'), ('Juice', 'Pacifico.ttf')], pal='sky'),
    dict(z0=-190, z1=-170, floors=3, name='OSPREY', shops=[('Espresso', 'Pacifico.ttf')], pal='mint', cafe=True),
    dict(z0=-232, z1=-190, floors=7, name='VELVET', fin=True, round='z0', blade='VELVET', shops=[('LOUNGE', 'Monoton.ttf'), ('Gelato', 'Caveat.ttf')], pal='lilac', cafe=True, balcony=True),
    # past 13th Street
    dict(z0=-280, z1=-254, floors=5, name='ROSALIND', round='z1', shops=[('Bistro', 'Pacifico.ttf')], pal='coral', cafe=True),
    dict(z0=-300, z1=-280, floors=3, name='SOLANA', shops=[('SWIM', 'Rubik.ttf')], pal='lemon'),
    dict(z0=-330, z1=-300, floors=6, name='ORCHID', fin=True, shops=[('Cafe Orchid', 'Pacifico.ttf')], pal='palms', cafe=True, balcony=True),
    dict(z0=-352, z1=-330, floors=4, name='SEABREEZE', shops=[('ICE CREAM', 'Rubik.ttf')], pal='bay'),
    dict(z0=-384, z1=-352, floors=8, name='MIRAMAR', fin=True, blade='MIRAMAR', shops=[('Oyster Bar', 'Caveat.ttf')], pal='sky', cafe=True, balcony=True),
    dict(z0=-404, z1=-384, floors=3, name='PALOMA', shops=[('Tapas', 'Pacifico.ttf')], pal='peach', cafe=True),
    dict(z0=-436, z1=-404, floors=5, name='CABANA', fin=True, shops=[('Pizza', 'Pacifico.ttf'), ('GIFTS', 'Rubik.ttf')], pal='mint'),
    dict(z0=-470, z1=-436, floors=6, name='ESMERALDA', shops=[('Cafe', 'Pacifico.ttf')], pal='sunset', cafe=True, balcony=True),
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

    def box(self, u0, v0, n0, u1, v1, n1, r=0.0, slot=S_TRIM, mat='paint', seg=2, back=True):
        a, b = self.P(u0, v0, n0), self.P(u1, v1, n1)
        mn = Vector((min(a.x, b.x), min(a.y, b.y), min(a.z, b.z)))
        mx = Vector((max(a.x, b.x), max(a.y, b.y), max(a.z, b.z)))
        # (a face against the wall or the glass is never seen)
        self.g.box(mn, mx, r, seg, mat, slot, skip=() if back else (tuple(-self.N),))

    def build(self, cell=1.25):
        us, vs = {0.0, self.W}, {0.0, self.H}
        for u0, v0, u1, v1 in self.holes:
            us |= {u0, u1}
            vs |= {v0, v1}
        for a, b, s in self.bands:
            vs |= {min(self.H, max(0.0, a)), min(self.H, max(0.0, b))}
        us = refine(sorted(us), cell)
        vs = refine(sorted(vs), cell)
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

    def opening(self, u0, v0, u1, v1, d, rng, lit=0.6, store=False, frame=0.055, mull=1, transom=None, sill=True, reveal_slot=S_WALL):
        """A window or a shop's glass, set back d into the wall: its reveals, the glass with a room behind it, its frame."""
        self.holes.append((u0, v0, u1, v1))
        g, P, U, V, N = self.g, self.P, self.U, self.V, self.N
        w, h = u1 - u0, v1 - v0
        g.rect(P(u0, v0, 0), -N * d, V * h, slot=reveal_slot)
        g.rect(P(u1, v0, 0), V * h, -N * d, slot=reveal_slot)
        g.rect(P(u0, v0, 0), U * w, -N * d, slot=reveal_slot)
        g.rect(P(u0, v1, 0), -N * d, U * w, slot=reveal_slot)
        self.gl.rect(P(u0, v0, -d), U * w, V * h, mat='glass', slot=S_GLASS, uv=cell_uv(rng, lit, store))
        # the frame round the glass, and its bars
        fd0, fd1 = -d, -d + 0.045
        f = frame
        self.box(u0, v0, fd0, u0 + f, v1, fd1, 0.0, S_FRAME, 'gloss', back=False)
        self.box(u1 - f, v0, fd0, u1, v1, fd1, 0.0, S_FRAME, 'gloss', back=False)
        self.box(u0 + f, v0, fd0, u1 - f, v0 + f, fd1, 0.0, S_FRAME, 'gloss', back=False)
        self.box(u0 + f, v1 - f, fd0, u1 - f, v1, fd1, 0.0, S_FRAME, 'gloss', back=False)
        for k in range(1, mull + 1):
            uc = u0 + w * k / (mull + 1)
            self.box(uc - f * 0.45, v0 + f, fd0, uc + f * 0.45, v1 - f, fd1 - 0.01, 0.0, S_FRAME, 'gloss', back=False)
        if transom:
            vt = v0 + h * transom
            self.box(u0 + f, vt - f * 0.4, fd0, u1 - f, vt + f * 0.4, fd1 - 0.01, 0.0, S_FRAME, 'gloss', back=False)
        if sill:
            self.box(u0 - 0.07, v0 - 0.07, -0.02, u1 + 0.07, v0 + 0.005, 0.07, 0.02, S_TRIM, seg=1, back=False)


def awning(g, wall, u0, u1, v_top, rng, out=1.75, drop=0.72, stripe=0.42):
    """A canvas awning over a shop: sloped out from the wall and a little round, striped, with a scalloped valance."""
    P, U, V, N = wall.P, wall.U, wall.V, wall.N
    prof = []
    for k in range(6):
        t = k / 5
        n = out * t
        v = v_top - drop * (t ** 1.35) - 0.06 * math.sin(t * math.pi)
        prof.append((n, v))
    w = u1 - u0
    ns = max(2, int(round(w / stripe)))
    us = [u0 + w * i / ns for i in range(ns + 1)]
    key = ('awn', len(g.V))
    for i in range(ns):
        s = S_AWA if i % 2 == 0 else S_AWB
        for k in range(len(prof) - 1):
            (na, va), (nb, vb) = prof[k], prof[k + 1]
            a = g.svert((key, i, k, 0), P(us[i], va, na), s)
            b = g.svert((key, i, k, 1), P(us[i + 1], va, na), s)
            c = g.svert((key, i, k + 1, 1), P(us[i + 1], vb, nb), s)
            d = g.svert((key, i, k + 1, 0), P(us[i], vb, nb), s)
            # (seen from above and from below: the material is two-sided)
            g.face([a, d, c, b], 'fabric', None, True)
        # the valance: a flap at the front, its bottom cut in a scallop
        ne, ve = prof[-1]
        ua, ub = us[i], us[i + 1]
        pts = [P(ua, ve, ne), P(ua, ve - 0.2, ne)]
        for q in range(1, 6):
            t = q / 6
            pts.append(P(ua + (ub - ua) * t, ve - 0.2 - 0.09 * math.sin(t * math.pi), ne))
        pts += [P(ub, ve - 0.2, ne), P(ub, ve, ne)]
        g.poly(pts, 'fabric', s)
    # the sides
    for uu, flip in ((u0, False), (u1, True)):
        pts = [P(uu, v, n) for n, v in prof] + [P(uu, prof[-1][1] - 0.2, prof[-1][0]), P(uu, v_top - drop - 0.2, 0.0)]
        if flip:
            pts = list(reversed(pts))
        g.poly(pts, 'fabric', S_AWA)
    # the rods holding it
    for uu in (u0 + 0.05, u1 - 0.05):
        g.cyl(P(uu, v_top - drop - 0.25, 0.0), P(uu, prof[-1][1] - 0.05, prof[-1][0] - 0.05), 0.016, n=6, mat='metal', slot=S_METAL)


def sign(g, wall, txt, fnt, u_c, v_c, height, width_max, depth=0.05, slot=S_LETTER, back=True, out=0.12):
    """Letters cut from a font on a wall, their faces lit (the neon material), a dark board behind."""
    tg, (x0, x1, y0, y1) = text_geo(txt, fnt, 1.0, depth=depth, res=2)
    th = max(1e-3, y1 - y0)
    tw = max(1e-3, x1 - x0)
    k = min(height / th, width_max / tw)
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    o = wall.P(u_c, v_c, out)
    xf = place(tg, o, wall.U, wall.V, k) @ Matrix.Translation((-cx, -cy, 0))
    g.merge(tg, xf, {0: slot})
    if back:
        bw, bh = tw * k + 0.5, th * k + 0.35
        wall.box(u_c - bw / 2, v_c - bh / 2, 0.0, u_c + bw / 2, v_c + bh / 2, out - depth / 2 - 0.01, 0.03, S_SIGNBK)
    return tw * k, th * k


def railing(g, a, b, h=1.0, rails=3, r=0.022):
    """A streamline balcony's rail: tubes along it, a post at each end."""
    a, b = Vector(a), Vector(b)
    for k in range(rails):
        y = h * (k + 1) / rails
        g.cyl(a + Vector((0, y, 0)), b + Vector((0, y, 0)), r, n=6, mat='metal', slot=S_METAL)
    for p in (a, b):
        g.cyl(p, p + Vector((0, h, 0)), r * 1.2, n=6, mat='metal', slot=S_METAL)


def corner_arc(g, gl, lot, rng, C, R, a0, a1, floors, H, eyebrows):
    """A rounded corner: a quarter of a cylinder round C from angle a0 to a1 (0 = +x, 90 = +z), its ribbons of glass per floor."""
    nseg = 10
    key = ('arc', lot['z0'], a0)
    angs = [math.radians(a0 + (a1 - a0) * k / nseg) for k in range(nseg + 1)]

    def pt(th, r, v):
        return Vector((C.x + r * math.cos(th), v, C.z + r * math.sin(th)))

    # the bands: wall, glass, wall... per floor
    bands = []
    v = 0.0
    bands.append((0.0, 0.6, 'wall', S_BASE))
    bands.append((0.6, 3.3, 'glass', None))
    bands.append((3.3, GH, 'wall', S_WALL))
    for f in range(1, floors):
        b = GH + (f - 1) * FH
        bands.append((b, b + 0.85, 'wall', S_WALL))
        bands.append((b + 0.85, b + 0.85 + 1.5, 'glass', None))
        bands.append((b + 0.85 + 1.5, b + FH, 'wall', S_WALL))
    bands.append((GH + (floors - 1) * FH, H, 'wall', S_WALL))
    d = 0.12
    for bi, (v0, v1, kind, s) in enumerate(bands):
        if kind == 'wall':
            for k in range(nseg):
                q = [g.svert((key, bi, k2, j), pt(angs[k2], R, vv), s) for k2, j, vv in ((k, 0, v0), (k + 1, 0, v0), (k + 1, 1, v1), (k, 1, v1))]
                # (outward: the angle grows toward +z, so this order faces out)
                g.face([q[0], q[3], q[2], q[1]], 'paint', None, True)
        else:
            uvc = cell_uv(rng, 0.7, store=(v0 < 1))
            for k in range(nseg):
                th0, th1 = angs[k], angs[k + 1]
                # the glass, set back
                a, b, c, dd = pt(th0, R - d, v0), pt(th1, R - d, v0), pt(th1, R - d, v1), pt(th0, R - d, v1)
                t0, t1 = k / nseg, (k + 1) / nseg
                (ua0, va0), (ua1, _), (_, va1), _ = uvc
                uu0, uu1 = ua0 + (ua1 - ua0) * t0, ua0 + (ua1 - ua0) * t1
                gl.poly([a, dd, c, b], 'glass', S_GLASS, uv=[(uu1, va0), (uu1, va1), (uu0, va1), (uu0, va0)])
                # the reveals above and below it
                g.poly([pt(th0, R - d, v0), pt(th1, R - d, v0), pt(th1, R, v0), pt(th0, R, v0)], 'paint', S_WALL)
                g.poly([pt(th1, R, v1), pt(th1, R - d, v1), pt(th0, R - d, v1), pt(th0, R, v1)], 'paint', S_WALL)
                # its mullions
                if k % 3 == 0 and k > 0:
                    p0, p1 = pt(th0, R - d + 0.02, v0), pt(th0, R - d + 0.02, v1)
                    g.cyl(p0, p1, 0.028, n=5, mat='gloss', slot=S_FRAME, caps=False)
    # the eyebrows round it, and the cap
    for (ve, depth, slot) in eyebrows:
        keye = ('arcE', lot['z0'], a0, ve)
        for k in range(nseg):
            top = [g.svert((keye, 't', k2, s2), pt(angs[k2], rr, ve + 0.11), slot) for k2, s2, rr in ((k + 1, 0, R), (k + 1, 1, R + depth), (k, 1, R + depth), (k, 0, R))]
            g.face(top, 'paint', None, False)
            bot = [g.svert((keye, 'b', k2, s2), pt(angs[k2], rr, ve), slot) for k2, s2, rr in ((k, 1, R + depth), (k + 1, 1, R + depth), (k + 1, 0, R), (k, 0, R))]
            g.face(bot, 'paint', None, False)
            fr = [g.svert((keye, 'f', k2, s2), pt(angs[k2], R + depth, vv), slot) for k2, s2, vv in ((k, 0, ve), (k + 1, 0, ve), (k + 1, 1, ve + 0.11), (k, 1, ve + 0.11))]
            g.face([fr[0], fr[3], fr[2], fr[1]], 'paint', None, True)


def build_lot(lot, idx):
    rng = random.Random(1000 + idx)
    g, gl = Geo(), Geo()
    g.lot = gl.lot = idx
    z0, z1 = lot['z0'], lot['z1']
    W = z1 - z0
    floors = lot['floors']
    H = GH + (floors - 1) * FH + PAR
    D = 18.0
    rnd = lot.get('round')
    R = 3.2 if rnd else 0.0
    info = dict(name=lot.get('name'), z0=z0, z1=z1, floors=floors, H=H, pal=lot['pal'], cafe=bool(lot.get('cafe')),
                game=lot.get('game'), shops=[], fin=bool(lot.get('fin')))
    # the front: x = 0, facing +x; u from z1 (its left, seen from the street) toward z0
    uA = R if rnd == 'z1' else 0.0
    uB = W - R if rnd == 'z0' else W
    front = Wall(g, gl, (0, 0, z1 - uA), (0, 0, -1), uB - uA, H, ('front', idx))
    front.bands.append((0.0, 0.6, S_BASE))
    roofY = GH + (floors - 1) * FH
    Wf = uB - uA
    # ---- the shops' floor: glass between pilasters, an awning over each, a sign over that
    nshop = len(lot['shops'])
    fin = lot.get('fin')
    fw = 1.6
    # the bays of the floors above (either side of the fin, if there is one)
    mid = Wf / 2
    def bays(a, b, step=3.05):
        n = max(1, int((b - a) / step))
        return [a + (b - a) * (k + 0.5) / n for k in range(n)]
    if fin:
        ucs = bays(0.6, mid - fw / 2 - 0.35) + bays(mid + fw / 2 + 0.35, Wf - 0.6)
    else:
        ucs = bays(0.6, Wf - 0.6)
    # the shops: glass between pilasters, an awning over each, a sign over that (beside the fin: the lobby, if one shop)
    edge = 0.55
    if fin:
        spans = [(edge, mid - fw / 2 - 0.3), (mid + fw / 2 + 0.3, Wf - edge)]
        names = [lot['shops'][0], lot['shops'][1] if nshop > 1 else None]
    else:
        spans = [(edge + (Wf - 2 * edge) * k / nshop, edge + (Wf - 2 * edge) * (k + 1) / nshop) for k in range(nshop)]
        names = list(lot['shops'])
    for (a, b), shop in zip(spans, names):
        a2, b2 = a + 0.2, b - 0.2
        if b2 - a2 < 1.5:
            continue
        front.opening(a2, 0.15 + 0.45, b2, 3.25, 0.4, rng, store=True, frame=0.07, mull=max(1, int((b2 - a2) / 1.3)), transom=0.74, sill=False)
        # the bulkhead under the glass
        front.box(a2, 0.0, -0.4, b2, 0.6, -0.36, 0.02, S_BASE)
        for uu in (a, b):
            front.box(uu - 0.18, 0.0, 0.0, uu + 0.18, GH - 0.1, 0.16, 0.035, S_TRIM)
        awning(g, front, a2 - 0.12, b2 + 0.12, 3.62, rng)
        # (the shop's span along the street, in world z: the page puts the tables before the cafes)
        rec = dict(name=shop[0] if shop else (lot.get('name') or ''), za=z1 - uA - b2, zb=z1 - uA - a2, lobby=not shop)
        info['shops'].append(rec)
        if shop:
            txt, fnt = shop
            sign(g, front, txt, fnt, (a2 + b2) / 2, 4.02, 0.62, (b2 - a2) - 0.4)
    # the cornice over the shops' floor
    front.box(-0.05, GH - 0.22, -0.05, Wf + 0.05, GH - 0.06, 0.32, 0.03, S_TRIM)
    # ---- the floors above
    lit = 0.55
    paired = rng.random() < 0.45
    for f in range(1, floors):
        vb = GH + (f - 1) * FH
        v0, v1 = vb + 0.85, vb + 0.85 + 1.5
        for uc in ucs:
            ww = 1.25 if not paired else 0.75
            if paired:
                for du in (-0.45, 0.45):
                    front.opening(uc + du - ww / 2, v0, uc + du + ww / 2, v1, 0.13, rng, lit, mull=0, transom=0.72)
            else:
                front.opening(uc - ww / 2, v0, uc + ww / 2, v1, 0.13, rng, lit, mull=1, transom=0.72)
        # the eyebrow over the row: one slab across (fin aside)
        ve = v1 + 0.2
        if fin:
            for (a, b) in ((0.15, mid - fw / 2 - 0.05), (mid + fw / 2 + 0.05, Wf - 0.15)):
                front.box(a, ve, 0.0, b, ve + 0.11, 0.58, 0.035, S_TRIM)
        else:
            front.box(0.15 if not rnd == 'z1' else 0.0, ve, 0.0, (Wf - 0.15) if not rnd == 'z0' else Wf, ve + 0.11, 0.58, 0.035, S_TRIM)
        # balconies on the middle bays of some floors
        if lot.get('balcony') and f >= 2 and f % 2 == 0:
            cand = sorted(ucs, key=lambda u: abs(u - mid))[:2]
            for uc in cand:
                a, b = uc - 1.2, uc + 1.2
                front.box(a, vb - 0.12, 0.0, b, vb + 0.04, 1.05, 0.04, S_TRIM)
                railing(g, front.P(a + 0.05, vb + 0.04, 1.0), front.P(b - 0.05, vb + 0.04, 1.0), 1.0)
                railing(g, front.P(a + 0.05, vb + 0.04, 0.05), front.P(a + 0.05, vb + 0.04, 1.0), 1.0, rails=3)
                railing(g, front.P(b - 0.05, vb + 0.04, 0.05), front.P(b - 0.05, vb + 0.04, 1.0), 1.0, rails=3)
    # the speed lines under the parapet
    for k in range(3):
        vv = roofY + 0.25 + k * 0.28
        front.box(0.0, vv, 0.0, Wf, vv + 0.07, 0.035, 0.012, S_ACC, seg=1)
    # the parapet's cap
    front.box(-0.06, H - 0.02, -0.3, Wf + 0.06, H + 0.16, 0.1, 0.035, S_TRIM)
    # the crown: a raised panel in the middle of the parapet, stepped, with the hotel's name
    crown_h = 0
    if lot.get('name') and not fin:
        cw = min(Wf * 0.55, 9.0)
        ca, cb = mid - cw / 2, mid + cw / 2
        crown_h = 1.7
        front.box(ca, H, -0.25, cb, H + crown_h, 0.0, 0.0, S_WALL, seg=1)
        front.box(ca - 0.06, H + crown_h - 0.02, -0.3, cb + 0.06, H + crown_h + 0.16, 0.1, 0.035, S_TRIM)
        front.box(ca + 0.6, H + crown_h + 0.14, -0.25, cb - 0.6, H + crown_h + 0.6, 0.05, 0.03, S_TRIM)
        sign(g, front, lot['name'], 'Monoton.ttf', mid, H + crown_h * 0.5, crown_h * 0.6, cw - 0.8, back=False, out=0.06, slot=S_NEONA)
    # ---- the fin: up the middle, over the roofline, stepped at its top; the hotel's name down it
    if fin:
        fa, fb = mid - fw / 2, mid + fw / 2
        ftop = H + 4.2
        front.box(fa, GH - 0.25, 0.0, fb, ftop, 0.75, 0.05, S_ACC)
        front.box(fa + 0.2, ftop, 0.05, fb - 0.2, ftop + 1.0, 0.6, 0.04, S_ACC)
        front.box(fa + 0.4, ftop + 1.0, 0.12, fb - 0.4, ftop + 1.7, 0.45, 0.03, S_TRIM)
        # neon up its two front edges
        for uu in (fa + 0.06, fb - 0.06):
            front.box(uu - 0.035, GH, 0.73, uu + 0.035, ftop, 0.8, 0.012, S_NEONB, 'neon', 1)
        # the name, letter over letter
        name = lot['name'].replace(' ', '')
        n = len(name)
        span = (ftop - 0.8) - (GH + 1.2)
        lh = min(1.1, span / n)
        for k, ch in enumerate(name):
            vc = ftop - 0.8 - lh * (k + 0.5)
            sign(g, front, ch, 'Rubik.ttf', mid, vc, lh * 0.72, fw - 0.45, back=False, out=0.8, slot=S_NEONA, depth=0.06)
        info['fin_top'] = ftop + 1.7
    if lot.get('blade'):
        # a blade sign standing out from the wall, its letters down both faces
        bu = 0.9 if not fin else mid + fw / 2 + 1.4
        bv0, bv1 = GH + 0.4, min(H - 0.3, GH + 0.4 + 1.05 * len(lot['blade']) + 0.6)
        p0 = front.P(bu, bv0, 0.0)
        g.box(Vector((0.0, bv0, p0.z - 0.17)), Vector((1.25, bv1, p0.z + 0.17)), 0.05, 2, 'paint', S_SIGNBK)
        letters = lot['blade']
        lh = (bv1 - bv0 - 0.6) / len(letters)
        for side, zz, rr in ((1, p0.z + 0.19, Vector((-1, 0, 0))), (-1, p0.z - 0.19, Vector((1, 0, 0)))):
            for k, ch in enumerate(letters):
                tg, (x0, x1, y0, y1) = text_geo(ch, 'Rubik.ttf', 1.0, depth=0.05, res=2)
                kk = min(lh * 0.8 / max(1e-3, y1 - y0), 0.9 / max(1e-3, x1 - x0))
                o = Vector((0.62, bv1 - 0.3 - lh * (k + 0.5), zz))
                # (the face toward +z on one side, -z on the other: right is -x or +x)
                xf = place(tg, o, rr * -1 if side == 1 else rr * -1, (0, 1, 0), kk) @ Matrix.Translation((-(x0 + x1) / 2, -(y0 + y1) / 2, 0))
                g.merge(tg, xf, {0: S_NEONA})
        # its neon outline
        for vv in (bv0 + 0.03, bv1 - 0.03):
            g.box(Vector((0.05, vv - 0.03, p0.z - 0.2)), Vector((1.2, vv + 0.03, p0.z + 0.2)), 0.01, 1, 'neon', S_NEONB)
        g.box(Vector((1.22, bv0, p0.z - 0.2)), Vector((1.29, bv1, p0.z + 0.2)), 0.01, 1, 'neon', S_NEONB)
    front.build()

    # ---- the rounded corner, where it is
    eyeb = [(GH + (f - 1) * FH + 0.85 + 1.5 + 0.2, 0.58, S_TRIM) for f in range(1, floors)]
    eyeb.append((GH - 0.22, 0.32, S_TRIM))
    if rnd == 'z1':
        corner_arc(g, gl, lot, rng, Vector((-R, 0, z1 - R)), R, 0, 90, floors, H, eyeb)
    elif rnd == 'z0':
        corner_arc(g, gl, lot, rng, Vector((-R, 0, z0 + R)), R, -90, 0, floors, H, eyeb)
    if rnd:
        # its cap
        C = Vector((-R, 0, z1 - R)) if rnd == 'z1' else Vector((-R, 0, z0 + R))
        a0, a1 = (0, 90) if rnd == 'z1' else (-90, 0)
        pts = []
        for k in range(11):
            th = math.radians(a0 + (a1 - a0) * k / 10)
            pts.append(Vector((C.x + (R + 0.05) * math.cos(th), H + 0.08, C.z + (R + 0.05) * math.sin(th))))
        g.tube(pts, 0.1, n=6, mat='paint', slot=S_TRIM, caps=False)

    # ---- the sides (seen across the cross streets, or over a lower neighbour), plain with a few windows
    for side in ('z1', 'z0'):
        if side == 'z1':
            o, U, x_end = (-D, 0, z1), (1, 0, 0), -(R if rnd == 'z1' else 0)
        else:
            o, U, x_end = (-(R if rnd == 'z0' else 0), 0, z0), (-1, 0, 0), -D
        Ws = D - (R if rnd == side else 0)
        sw = Wall(g, gl, o, U, Ws, H, ('side', idx, side))
        sw.bands.append((0.0, 0.6, S_BASE))
        if rnd == side or lot.get('corner_' + side):
            # facing a cross street: windows on every floor
            for f in range(1, floors):
                vb = GH + (f - 1) * FH
                for k in range(int(Ws / 3.4)):
                    uc = (Ws if side == 'z1' else 0) + (-1 if side == 'z1' else 1) * (2.0 + k * 3.4)
                    if 0.8 < uc < Ws - 0.8:
                        sw.opening(uc - 0.6, vb + 0.85, uc + 0.6, vb + 2.35, 0.12, rng, 0.5, mull=1, transom=0.72)
        else:
            for f in range(1, floors):
                vb = GH + (f - 1) * FH
                for k in range(2):
                    uc = (Ws - 2.6 - k * 3.6) if side == 'z1' else (2.6 + k * 3.6)
                    sw.opening(uc - 0.5, vb + 0.9, uc + 0.5, vb + 2.2, 0.1, rng, 0.4, mull=0)
        sw.build(cell=2.0)
        # the cap along it
        a = sw.P(0, H - 0.02, -0.3)
        b = sw.P(Ws, H + 0.16, 0.1)
        g.box(Vector((min(a.x, b.x), min(a.y, b.y), min(a.z, b.z))), Vector((max(a.x, b.x), max(a.y, b.y), max(a.z, b.z))), 0.035, 2, 'paint', S_TRIM)
    # ---- the roof, inside the parapet, and what stands on it
    rz0, rz1 = z0 + 0.25, z1 - 0.25
    g.rect((-D + 0.25, roofY, rz1), (D - 0.5, 0, 0), (0, 0, -(rz1 - rz0)), slot=S_ROOF)
    if rng.random() < 0.8:
        a = -D + 2 + rng.random() * 4
        zz = z0 + 3 + rng.random() * (W - 9)
        g.box((a, roofY, zz), (a + 4.5, roofY + 3.2, zz + 4.0), 0.05, 2, 'paint', S_WALL)
        g.box((a - 0.1, roofY + 3.2, zz - 0.1), (a + 4.6, roofY + 3.4, zz + 4.1), 0.03, 2, 'paint', S_TRIM)
    for k in range(rng.randint(1, 3)):
        a = -D + 6 + rng.random() * 8
        zz = z0 + 2 + rng.random() * (W - 4)
        g.box((a, roofY, zz), (a + 1.6, roofY + 1.1, zz + 1.2), 0.04, 2, 'metal', S_METAL)
    info['D'] = D
    info['round'] = rnd
    return g, gl, info


def main():
    reset()
    infos = []
    chunks = {}
    # the street in four pieces along z, so that what is behind the camera is not drawn
    edges = [150, 30, -110, -250, -480]
    for i, lot in enumerate(LOTS):
        g, gl, info = build_lot(lot, i)
        zc = (lot['z0'] + lot['z1']) / 2
        ci = next(k for k in range(len(edges) - 1) if edges[k + 1] <= zc <= edges[k])
        info['chunk'] = ci
        infos.append(info)
        cg = chunks.setdefault(ci, [Geo(), Geo()])
        cg[0].merge(g)
        cg[1].merge(gl)
        from collections import Counter
        cm = Counter(g.FM)
        print('lot', i, lot.get('name') or lot['shops'][0][0], 'faces', len(g.F), len(gl.F), dict(cm))
    objs = []
    for ci, (g, gl) in sorted(chunks.items()):
        objs.append(build(g, f'hotels{ci}', with_uv=False))
        objs.append(build(gl, f'glass{ci}', with_uv=True))
    print('baking ao on', sum(len(o.data.vertices) for o in objs), 'vertices')
    bake_ao(objs, samples=int(os.environ.get('AO_SAMPLES', '96')), dist=3.0, ground_y=CURB)
    export(os.path.join(OUT, 'street.glb'), objs)
    with open(os.path.join(OUT, 'lots.json'), 'w') as f:
        json.dump(infos, f, indent=1)


main()
