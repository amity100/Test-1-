# The boulevard's people, made from nothing but numbers: each body is built as a sculptor builds one in clay - a pelvis, a ribcage,
# a belly, the muscles of the shoulders, the arms and the legs, a skull, a jaw, a nose, brows, lips, ears - every piece a smooth
# solid on its bone, all of them melted together into one surface; the clothes the same body grown out by the cloth's thickness,
# cut at the hem, the cuffs and the collar, and creased where cloth creases (round the elbows and knees, at the waist, down the
# back); the hair a cap grown over the skull, cut at the hairline, falling or tied up, combed into strands. Every pose is made
# whole from the bones in that pose (no stretched joints). The surface is found in a fine grid (marching cubes), made lighter,
# and each vertex keeps the light its corner gets (measured on the same solid) and which slot of a person's colours it takes
# (street/js/world/crowd.js dresses every person differently).
#
# Six kinds of people: a man in a T-shirt and jeans; a man in a shirt with its sleeves pushed up, chinos and a belt; a man in an
# open jacket over a T-shirt; a woman in a summer dress; a woman in a blouse and a skirt, her hair in a bun; a woman in a top and
# jeans, her hair in a ponytail. Each sits two ways at a cafe table (leaning in; back, a cup raised), stands, and walks (ten
# steps of the walk).
#
# Usage: bpyenv/bin/python bl_people.py <out dir> [kinds] [poses]     (writes crowd.glb; needs numpy, scipy, scikit-image)
#   PEOPLE_TRIS (default 3400): the faces each pose keeps; PEOPLE_LO_TRIS (1500) the lighter set's (crowd_lo.glb, for phones;
#   0: none); PEOPLE_HEADW how much of them the head keeps.  PEOPLE_PREVIEW=1: only render a picture of the first pose.
import math
import os
import sys
import time

import bpy
import numpy as np
from scipy import ndimage
from scipy.optimize import minimize
from skimage.measure import marching_cubes

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from bl_common import get_mat, reset  # noqa: E402

args = [a for a in sys.argv[sys.argv.index('--') + 1:]] if '--' in sys.argv else sys.argv[1:]
OUT = args[0] if args else '.'
KINDS = args[1].split(',') if len(args) > 1 and args[1] != 'all' else ['ma', 'mb', 'mc', 'fa', 'fb', 'fc']
POSES = args[2].split(',') if len(args) > 2 else ['sit_a', 'sit_b', 'stand'] + ['walk%d' % k for k in range(10)]
TARGET = int(os.environ.get('PEOPLE_TRIS', '3400'))
HEADW = float(os.environ.get('PEOPLE_HEADW', '0.25'))
LO_TRIS = int(os.environ.get('PEOPLE_LO_TRIS', '1500'))
SEAT = 0.505        # a cafe chair's seat, pressed a little
HC = 0.015          # the coarse grid's step
HF = HC / 3.0       # the fine grid's, near the surface

# the slots of a person's colours (street/js/world/crowd.js SLOT): skin, lips, hair, brows, top, its trim, the shirt under it,
# the trousers or skirt (and lighter, darker), shoes, gold, soles, a belt, white, the beard, the eyes
SKIN, LIPS, HAIR, BROW, TOP, TRIM, SHIRT, BOTTOM, BOTTOM_L, BOTTOM_D = 0, 1, 2, 3, 4, 5, 6, 7, 8, 9
SHOE, GOLD, SOLE, BELT, BEARD, WHITE, EYE = 10, 11, 22, 13, 16, 22, 23


# ---------------------------------------------------------------- the distance functions
def smin(a, b, k):
    if k <= 0:
        return np.minimum(a, b)
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0.0, 1.0)
    return b * (1 - h) + a * h - k * h * (1 - h)


def smax(a, b, k):
    return -smin(-a, -b, k)


def d_ell(q, c, r):
    p = (q - np.asarray(c, np.float32)) / np.asarray(r, np.float32)
    k0 = np.sqrt((p * p).sum(-1))
    p2 = p / np.asarray(r, np.float32)
    k1 = np.sqrt((p2 * p2).sum(-1)) + 1e-9
    return k0 * (k0 - 1.0) / k1


def d_cone(q, a, b, r1, r2):
    """A round cone: a capsule from a (radius r1) to b (radius r2)."""
    a = np.asarray(a, np.float32)
    b = np.asarray(b, np.float32)
    ba = b - a
    l2 = float(ba @ ba)
    rr = r1 - r2
    a2 = l2 - rr * rr
    il2 = 1.0 / l2
    pa = q - a
    y = pa @ ba
    z = y - l2
    t = pa * l2 - ba[None, :] * y[:, None]
    x2 = (t * t).sum(-1)
    y2 = y * y * l2
    z2 = z * z * l2
    k = np.sign(rr) * rr * rr * x2
    d3 = (np.sqrt(x2 * a2 * il2) + y * rr) * il2 - r1
    d1 = np.sqrt(x2 + z2) * il2 - r2
    d2 = np.sqrt(x2 + y2) * il2 - r1
    out = np.where(np.sign(y) * a2 * y2 < k, d2, d3)
    return np.where(np.sign(z) * a2 * z2 > k, d1, out)


def d_plane(q, p0, n):
    n = np.asarray(n, np.float32)
    n = n / np.linalg.norm(n)
    return (q - np.asarray(p0, np.float32)) @ n


# a periodic noise, smooth, for the creases and the strands
_NR = np.random.default_rng(5)
NOISE = [ndimage.gaussian_filter(_NR.normal(size=(32, 32, 32)).astype(np.float32), s, mode='wrap') for s in (1.6, 1.0)]
NOISE = [n / n.std() for n in NOISE]


def noise(q, scale, which=0):
    c = (q / scale) % 32.0
    return ndimage.map_coordinates(NOISE[which], c.T, order=1, mode='grid-wrap')


# ---------------------------------------------------------------- the skeleton
def Rx(a):
    a = math.radians(a)
    return np.array([[1, 0, 0], [0, math.cos(a), -math.sin(a)], [0, math.sin(a), math.cos(a)]], np.float32)


def Ry(a):
    a = math.radians(a)
    return np.array([[math.cos(a), 0, math.sin(a)], [0, 1, 0], [-math.sin(a), 0, math.cos(a)]], np.float32)


def Rz(a):
    a = math.radians(a)
    return np.array([[math.cos(a), -math.sin(a), 0], [math.sin(a), math.cos(a), 0], [0, 0, 1]], np.float32)


def rot(x=0.0, y=0.0, z=0.0):
    return Rz(z) @ Ry(y) @ Rx(x)


class Kind:
    """A body's measures: the man's, or the woman's, and a little of each person's build."""

    def __init__(self, sex, build=0.0):
        self.sex = sex
        f = sex == 'f'
        self.s = 0.935 if f else 1.0
        self.sh = 0.9 if f else 1.0 + 0.03 * build
        self.hip = 1.1 if f else 1.0 + 0.04 * build
        self.waist = 0.86 if f else 1.0 + 0.16 * build
        self.belly = 0.0 if f else build
        self.bust = 1.0 if f else 0.0
        self.arm = 0.84 if f else 1.0 + 0.07 * build
        self.leg = 0.97 if f else 1.0 + 0.05 * build
        self.head = 0.965 if f else 1.0
        s, sh, hp = self.s, self.sh, self.hip
        J = {
            'hips': (None, (0, 0, 0.97)),
            'spine': ('hips', (0, -0.005, 1.07)),
            'chest': ('spine', (0, -0.01, 1.25)),
            'neck': ('chest', (0, -0.02, 1.47)),
            'head': ('neck', (0, -0.005, 1.575)),
        }
        for side, X in (('R', 1), ('L', -1)):
            J['upperarm.' + side] = ('chest', (X * 0.18 * sh, -0.02, 1.41))
            J['forearm.' + side] = ('upperarm.' + side, (X * 0.21 * sh, -0.035, 1.115))
            J['hand.' + side] = ('forearm.' + side, (X * 0.226 * sh, -0.005, 0.855))
            J['thigh.' + side] = ('hips', (X * 0.092 * hp, 0.0, 0.925))
            J['shin.' + side] = ('thigh.' + side, (X * 0.096 * hp, 0.012, 0.51))
            J['foot.' + side] = ('shin.' + side, (X * 0.097 * hp, -0.015, 0.085))
        self.J = {k: (p, np.array(c, np.float32) * s) for k, (p, c) in J.items()}
        self.order = list(J.keys())


class Pose:
    """The bones' places and turns in a pose: every bone's rest point mapped to where it is now."""

    def __init__(self, kind, local, root):
        self.kind = kind
        self.R, self.P = {}, {}
        for b in kind.order:
            parent, rest = kind.J[b]
            L = local.get(b, np.eye(3, dtype=np.float32))
            if parent is None:
                self.R[b] = L
                self.P[b] = np.array(root, np.float32)
            else:
                prest = kind.J[parent][1]
                self.R[b] = self.R[parent] @ L
                self.P[b] = self.P[parent] + self.R[parent] @ (rest - prest)

    def to_world(self, b, x):
        return self.P[b] + (np.asarray(x, np.float32) - self.kind.J[b][1]) @ self.R[b].T

    def to_rest(self, b, q):
        return (q - self.P[b]) @ self.R[b] + self.kind.J[b][1]


# ---------------------------------------------------------------- the body
class Prim:
    def __init__(self, bone, kind, a, b=None, ra=None, rb=None, k=0.02, name=''):
        self.bone, self.kind, self.k, self.name = bone, kind, k, name
        self.a = np.asarray(a, np.float32)
        if kind == 'e':
            self.r = np.asarray(b, np.float32)
            self.lo = self.a - self.r.max()
            self.hi = self.a + self.r.max()
        else:
            self.b = np.asarray(b, np.float32)
            self.ra, self.rb = ra, rb
            m = max(ra, rb)
            self.lo = np.minimum(self.a, self.b) - m
            self.hi = np.maximum(self.a, self.b) + m

    def dist(self, q):
        return d_ell(q, self.a, self.r) if self.kind == 'e' else d_cone(q, self.a, self.b, self.ra, self.rb)


def mirror(prims):
    out = []
    for p in prims:
        out.append(p)
        if p.bone.endswith('.R') or p.name.endswith('.R'):
            q = Prim.__new__(Prim)
            q.__dict__.update(p.__dict__)
            q.bone = p.bone[:-2] + '.L' if p.bone.endswith('.R') else p.bone
            q.name = p.name[:-2] + '.L' if p.name.endswith('.R') else p.name
            q.a = p.a * np.array([-1, 1, 1], np.float32)
            if p.kind == 'e':
                q.lo = q.a - q.r.max()
                q.hi = q.a + q.r.max()
            else:
                q.b = p.b * np.array([-1, 1, 1], np.float32)
                m = max(q.ra, q.rb)
                q.lo = np.minimum(q.a, q.b) - m
                q.hi = np.maximum(q.a, q.b) + m
            out.append(q)
    return out


def body(K):
    """The body's pieces, on their bones, named (the clothes are grown from them by name)."""
    s, sh, hp, w, A, L = K.s, K.sh, K.hip, K.waist, K.arm, K.leg
    f = K.sex == 'f'
    J = {k: v[1] for k, v in K.J.items()}
    P = []

    def E(bone, name, c, r, k=0.02):
        P.append(Prim(bone, 'e', np.asarray(c, np.float32) * s, np.asarray(r, np.float32) * s, k=k, name=name))

    def C(bone, name, a, b, ra, rb, k=0.02):
        P.append(Prim(bone, 'c', a, b, ra * s, rb * s, k=k, name=name))

    # the trunk
    E('hips', 'pelvis', (0, -0.012, 0.955), (0.162 * hp, 0.108, 0.105), 0.03)
    E('hips', 'belly_lo', (0, 0.022 + 0.03 * K.belly, 1.015), (0.138 * w, 0.098 + 0.03 * K.belly, 0.095), 0.03)
    E('hips', 'glute.R', (0.074 * hp, -0.058, 0.89), (0.084 * hp, 0.074 + (0.008 if f else 0), 0.092), 0.025)
    E('spine', 'waist', (0, 0.0 + 0.035 * K.belly, 1.11), (0.142 * w, 0.098 + 0.04 * K.belly, 0.11), 0.035)
    E('chest', 'ribs', (0, -0.006, 1.285), (0.158 * (0.92 if f else 1) * sh, 0.112 * (0.95 if f else 1), 0.168), 0.035)
    E('chest', 'back', (0, -0.048, 1.335), (0.175 * sh, 0.075, 0.115), 0.03)
    E('chest', 'trap', (0, -0.03, 1.437), (0.14 * sh, 0.056, 0.04), 0.035)
    if f:
        E('chest', 'pec.R', (0.068 * sh, 0.045, 1.31), (0.07, 0.04, 0.055), 0.02)
        E('chest', 'breast.R', (0.07 * sh, 0.078, 1.262), (0.064, 0.056, 0.058), 0.022)
    else:
        E('chest', 'pec.R', (0.074 * sh, 0.058, 1.315), (0.084, 0.05, 0.064), 0.025)
    E('upperarm.R', 'delt.R', (0.176 * sh, -0.01, 1.378), (0.046 * A, 0.05 * A, 0.062), 0.03)
    C('neck', 'neck', J['neck'] + np.float32([0, 0.005, -0.04 * s]), J['head'] + np.float32([0, 0.01, 0.01 * s]),
      0.064 * (0.84 if f else 1), 0.056 * (0.86 if f else 1), 0.03)
    # the arms
    for side, X in (('R', 1),):
        sa, el, wr = J['upperarm.' + side], J['forearm.' + side], J['hand.' + side]
        C('upperarm.' + side, 'uarm.R', sa + np.float32([0.005, 0.005, -0.015]) * s, el, 0.046 * A, 0.036 * A, 0.02)
        m = sa + (el - sa) * 0.42
        E('upperarm.' + side, 'bicep.R', (m + np.float32([0.0, 0.014, 0])) / s, (0.038 * A, 0.04 * A, 0.085), 0.02)
        C('forearm.' + side, 'farm.R', el, wr, 0.039 * A, 0.027 * A, 0.018)
        m = el + (wr - el) * 0.25
        E('forearm.' + side, 'fmus.R', (m + np.float32([0.003, 0.004, 0])) / s, (0.041 * A, 0.039 * A, 0.075), 0.02)
        # the hand: palm, the fingers held together, the thumb
        hc = wr + np.float32([0.004, 0.006, -0.05]) * s
        E('hand.' + side, 'palm.R', hc / s, (0.016 * (0.9 if f else 1), 0.041 * (0.9 if f else 1), 0.05 * (0.92 if f else 1)), 0.012)
        fc = wr + np.float32([0.0, 0.014, -0.12]) * s
        E('hand.' + side, 'fing.R', fc / s, (0.013 * (0.9 if f else 1), 0.036 * (0.9 if f else 1), 0.048 * (0.92 if f else 1)), 0.012)
        C('hand.' + side, 'thumb.R', wr + np.float32([-0.008, 0.03, -0.035]) * s, wr + np.float32([-0.012, 0.048, -0.085]) * s,
          0.012 * (0.9 if f else 1), 0.009 * (0.9 if f else 1), 0.01)
    # the legs
    for side, X in (('R', 1),):
        hj, kn, an = J['thigh.' + side], J['shin.' + side], J['foot.' + side]
        C('thigh.' + side, 'thigh.R', hj + np.float32([0.0, 0.0, 0.01]) * s, kn, 0.086 * L * (1.04 if f else 1), 0.052 * L, 0.03)
        m = hj + (kn - hj) * 0.42
        E('thigh.' + side, 'quad.R', (m + np.float32([0.006, 0.02, 0])) / s, (0.068 * L, 0.066 * L, 0.16), 0.03)
        m = hj + (kn - hj) * 0.25
        E('thigh.' + side, 'inner.R', (m + np.float32([-0.022, -0.004, 0])) / s, (0.06 * L, 0.07 * L, 0.12), 0.03)
        E('shin.' + side, 'knee.R', (kn + np.float32([0, 0.016, 0.005])) / s, (0.048 * L, 0.048 * L, 0.05), 0.02)
        C('shin.' + side, 'shin.R', kn, an + np.float32([0, 0, 0.01]) * s, 0.049 * L, 0.032 * L, 0.02)
        m = kn + (an - kn) * 0.27
        E('shin.' + side, 'calf.R', (m + np.float32([0.002, -0.028, 0])) / s, (0.05 * L, 0.054 * L, 0.11), 0.025)
        E('foot.' + side, 'foot.R', (an + np.float32([0.004, 0.072, -0.044]) * s) / s, (0.044, 0.122, 0.036), 0.02)
        E('foot.' + side, 'heel.R', (an + np.float32([0.0, -0.035, -0.045]) * s) / s, (0.034, 0.042, 0.034), 0.02)
    # the head (its centre, the skull's, 0.095 above the head's joint)
    hs = K.head
    h0 = J['head'] / s

    def HE(name, c, r, k=0.012):
        E('head', name, h0 + np.float32(c) * hs, np.float32(r) * hs, k)

    HE('skull', (0, -0.006, 0.098), (0.077 * (0.97 if f else 1), 0.098, 0.1), 0.02)
    HE('forehead', (0, 0.042, 0.112), (0.067, 0.058, 0.06), 0.02)
    HE('jaw', (0, 0.036, 0.024), (0.061 * (0.92 if f else 1), 0.064, 0.066), 0.02)
    HE('chin', (0, 0.082, -0.022), (0.025 * (0.85 if f else 1), 0.02, 0.022), 0.014)
    HE('cheek.R', (0.046, 0.06, 0.044), (0.028, 0.03, 0.026), 0.014)
    HE('brow', (0, 0.083, 0.09), (0.057, 0.018, 0.013), 0.01)
    HE('nose_ridge', (0, 0.097, 0.062), (0.009, 0.012, 0.03), 0.008)
    HE('nose_tip', (0, 0.111, 0.034), (0.013, 0.012, 0.012), 0.008)
    HE('nostril', (0, 0.103, 0.029), (0.018, 0.011, 0.009), 0.008)
    HE('ear.R', (0.077, -0.004, 0.062), (0.012, 0.021, 0.03), 0.008)
    return mirror(P)


SOCKETS = [((0.031, 0.097, 0.07), (0.02, 0.016, 0.013))]
EYES = [((0.031, 0.08, 0.07), (0.0125, 0.0125, 0.0125))]
LIPS_E = ((0, 0.093, 0.007), (0.022, 0.0105, 0.0075))
LIPS_EF = ((0, 0.094, 0.007), (0.023, 0.0115, 0.009))
BROWS = [((0.031, 0.094, 0.086), (0.022, 0.008, 0.005))]


# ---------------------------------------------------------------- what each kind wears
OUTFITS = {
    'ma': dict(sex='m', build=0.0, top='tee', bottom='jeans', shoes='sneaker', hair='short', beard=True),
    'mb': dict(sex='m', build=0.3, top='shirt', bottom='chinos', shoes='shoe', hair='side', beard=True, belt=True, tucked=True),
    'mc': dict(sex='m', build=0.45, top='jacket', bottom='chinos', shoes='shoe', hair='short', beard=True),
    'fa': dict(sex='f', build=0.0, top='dress', bottom=None, shoes='flat', hair='long'),
    'fb': dict(sex='f', build=0.0, top='blouse', bottom='skirt', shoes='flat', hair='bun', tucked=True),
    'fc': dict(sex='f', build=0.0, top='tee_f', bottom='jeans', shoes='sneaker', hair='ponytail'),
}

TORSO = ['pelvis', 'belly_lo', 'waist', 'ribs', 'back', 'trap', 'pec.R', 'pec.L', 'breast.R', 'breast.L', 'delt.R', 'delt.L',
         'glute.R', 'glute.L']
UARM = ['uarm', 'bicep']
FARM = ['farm', 'fmus']
LEGS = ['thigh', 'quad', 'inner', 'knee', 'shin', 'calf']


class Ctx:
    """The points of a grid in one pose, every bone's view of them, and every body piece's distance (computed once)."""

    def __init__(self, K, pose, prims, q):
        self.K, self.pose, self.q = K, pose, q
        self.local = {}
        self.d = {}
        for p in prims:
            ql = self.at(p.bone)
            m = np.all((ql > p.lo - 0.07) & (ql < p.hi + 0.07), axis=1)
            d = np.full(len(q), 1.0, np.float32)
            if m.any():
                d[m] = p.dist(ql[m])
            self.d[p.name] = (d, p.k)

    def at(self, bone):
        if bone not in self.local:
            self.local[bone] = self.pose.to_rest(bone, self.q).astype(np.float32)
        return self.local[bone]

    def union(self, names, grow=0.0, kmul=1.0):
        out = None
        for n in names:
            for nn in ([n + '.R', n + '.L'] if n in ('uarm', 'bicep', 'farm', 'fmus', 'thigh', 'quad', 'inner', 'knee', 'shin',
                                                   'calf', 'foot', 'heel', 'palm', 'fing', 'thumb') else [n]):
                if nn not in self.d:
                    continue
                d, k = self.d[nn]
                d = d - grow
                out = d if out is None else smin(out, d, k * kmul)
        return out


def lap_drape(ctx, hipsq, s):
    """A seated skirt's cloth across the lap, from the waist to between the knees (flat, as it hangs between them)."""
    kn = [ctx.pose.to_rest('hips', ctx.pose.P['shin.' + sd][None, :])[0] for sd in ('R', 'L')]
    km = (kn[0] + kn[1]) / 2
    sc = np.float32([1, 1, 2.2])
    a = np.float32([0, 0.03 * s, 0.9 * s])
    b = km + np.float32([0, 0.015 * s, 0.0])
    return d_cone(hipsq * sc, a * sc, b * sc, 0.1 * s, 0.085 * s) / 1.6


def band_w(hq, z0, z1, s):
    """A soft band round the waist (between two heights, near the trunk): where one garment is laid over another."""
    z = hq[:, 2]
    wz = np.clip((z - z0) / (0.01 * s), 0, 1) * np.clip((z1 - z) / (0.01 * s), 0, 1)
    wy = np.clip((0.16 * s - np.abs(hq[:, 1])) / (0.04 * s), 0, 1)
    wx = np.clip((0.22 * s - np.abs(hq[:, 0])) / (0.04 * s), 0, 1)
    return wz * wy * wx


def limb_t(ctx, bone, a, b):
    """How far along a limb (0 at its joint, 1 at the next) each point is, in the bone's own frame."""
    ql = ctx.at(bone)
    a = np.asarray(a, np.float32)
    b = np.asarray(b, np.float32)
    ab = b - a
    return (ql - a) @ ab / float(ab @ ab)


def creases(ctx, bone, a, b, at_t, width, amp, freq=0.026):
    """Rings of creases round a limb where it bends (at_t along it), fading either side."""
    t = limb_t(ctx, bone, a, b)
    ql = ctx.at(bone)
    a = np.asarray(a, np.float32)
    b = np.asarray(b, np.float32)
    L = float(np.linalg.norm(b - a))
    off = ql - (a + (b - a) * t[:, None])
    near = np.exp(-((off * off).sum(-1)) / (0.075 ** 2))
    wob = noise(ql, 0.012, 1) * 0.35
    ring = np.sin((t * L / freq + wob) * 2 * math.pi)
    return amp * ring * np.exp(-((t - at_t) / width) ** 2) * near


def sdf(ctx, outfit, out_parts=False):
    K = ctx.K
    s = K.s
    J = {k: v[1] for k, v in K.J.items()}
    parts = {}
    # ---- the skin, with the eyes' sockets cut in, and the eyes, lips, brows
    skin = ctx.union([n for n in ctx.d.keys()])
    qh = ctx.at('head')
    h0 = J['head']
    hs = K.head
    for c, r in SOCKETS:
        for X in (1, -1):
            cc = h0 + np.float32([c[0] * X, c[1], c[2]]) * hs * s
            skin = smax(skin, -d_ell(qh, cc, np.float32(r) * hs * s), 0.006)
    parts['skin'] = (skin, SKIN)
    eyes = None
    for c, r in EYES:
        for X in (1, -1):
            cc = h0 + np.float32([c[0] * X, c[1], c[2]]) * hs * s
            e = d_ell(qh, cc, np.float32(r) * hs * s)
            eyes = e if eyes is None else np.minimum(eyes, e)
    parts['eyes'] = (eyes, EYE)
    lc, lr = LIPS_EF if K.sex == 'f' else LIPS_E
    parts['lips'] = (d_ell(qh, h0 + np.float32(lc) * hs * s, np.float32(lr) * hs * s), LIPS)
    brows = None
    for c, r in BROWS:
        for X in (1, -1):
            cc = h0 + np.float32([c[0] * X, c[1], c[2]]) * hs * s
            b = d_ell(qh, cc, np.float32(r) * hs * s * np.float32([1, 1, 0.8 if K.sex == 'f' else 1.1]))
            brows = b if brows is None else np.minimum(brows, b)
    parts['brows'] = (brows, BROW)
    if outfit.get('beard'):
        # a short beard: the jaw and chin grown out a little, below the mouth's corners and round to the ears' lobes
        bd = ctx.union(['jaw', 'chin', 'cheek.R', 'cheek.L'], grow=0.0035 * s)
        lqb = (qh - h0) / s
        bd = smax(bd, (lqb[:, 2] - (0.02 + 0.45 * np.maximum(0.0, 0.085 - lqb[:, 1]))) * s, 0.006)
        bd = smax(bd, d_plane(qh, h0 + np.float32([0, -0.025, 0]) * s, (0, -1, 0)), 0.01)
        bd = smax(bd, -d_ell(qh, h0 + np.float32(lc) * s, np.float32([0.03, 0.03, 0.013]) * s), 0.004)
        bd = bd - 0.0008 * noise(qh, 0.004, 1)
        parts['beard'] = (bd, BEARD)

    hipsq = ctx.at('hips')
    chestq = ctx.at('chest')
    # ---- the trousers, the skirt
    bot = outfit.get('bottom')
    if bot in ('jeans', 'chinos'):
        g = (0.006 if bot == 'jeans' else 0.009) * s
        tr = ctx.union(['pelvis', 'belly_lo', 'glute.R', 'glute.L'] + LEGS, grow=g, kmul=1.3)
        tr = smax(tr, d_plane(hipsq, (0, 0, 1.005 * s), (0, 0, 1)), 0.003)
        for side in ('R', 'L'):
            kn, an = J['shin.' + side], J['foot.' + side]
            hem = d_plane(ctx.at('shin.' + side), an + (kn - an) * (0.08 if bot == 'jeans' else 0.1), (kn - an) * -1.0)
            tr = smax(tr, hem, 0.003)
            # (creases behind the knee and where the cloth gathers above the shoe)
            tr = tr + creases(ctx, 'shin.' + side, kn, an, 0.02, 0.16, 0.0024 * s, 0.026)
            tr = tr + creases(ctx, 'shin.' + side, kn, an, 0.86, 0.12, 0.002 * s, 0.022)
            tr = tr + creases(ctx, 'thigh.' + side, J['thigh.' + side], kn, 0.05, 0.12, 0.0018 * s, 0.03)
        tr = tr - 0.0012 * s * noise(hipsq * np.float32([1, 1, 0.3]), 0.02, 0) - 0.0006 * s * noise(hipsq, 0.005, 1)
        parts['bottom'] = (tr, BOTTOM)
        if outfit.get('belt') or bot == 'jeans':
            belt = ctx.union(['pelvis', 'belly_lo'], grow=g + 0.004 * s, kmul=1.3)
            belt = smax(belt, d_plane(hipsq, (0, 0, 1.0 * s), (0, 0, 1)), 0.002)
            belt = smax(belt, d_plane(hipsq, (0, 0, 0.965 * s), (0, 0, -1)), 0.002)
            parts['belt'] = (belt, BELT if outfit.get('belt') else BOTTOM_D)
            if outfit.get('belt'):
                bk = d_ell(hipsq, (0, 0.12 * s, 0.982 * s), np.float32([0.022, 0.012, 0.016]) * s)
                parts['buckle'] = (bk, GOLD)
    elif bot == 'skirt':
        skirt = d_cone(hipsq * np.float32([1, 1.3, 1]), (0, -0.013, 1.0 * s), (0, -0.013, 0.52 * s), 0.17 * s, 0.24 * s) / 1.15
        if ctx.pose_name.startswith('sit'):
            skirt = smax(skirt, 0.84 * s - hipsq[:, 2], 0.02)
            skirt = smin(skirt, lap_drape(ctx, hipsq, s), 0.03)
        sk_legs = ctx.union(['thigh', 'quad', 'inner'], grow=0.022 * s, kmul=1.6)
        skirt = smin(skirt, sk_legs, 0.045)
        az = np.arctan2(hipsq[:, 0], hipsq[:, 1] + 0.01)
        skirt = skirt - 0.004 * s * np.sin(az * 11 + noise(hipsq, 0.05, 0)) * np.clip((0.95 * s - hipsq[:, 2]) / (0.4 * s), 0, 1)
        for side in ('R', 'L'):
            hj, kn = J['thigh.' + side], J['shin.' + side]
            hem = d_plane(ctx.at('thigh.' + side), hj + (kn - hj) * 1.0, (kn - hj))
            nearleg = d_cone(ctx.at('thigh.' + side), hj, kn + (kn - hj) * 0.3, 0.16 * s, 0.13 * s)
            skirt = np.where(nearleg < 0, smax(skirt, hem, 0.004), skirt)
        skirt = smax(skirt, d_plane(hipsq, (0, 0, 0.52 * s), (0, 0, -1)), 0.004)
        skirt = smax(skirt, d_plane(hipsq, (0, 0, 1.02 * s), (0, 0, 1)), 0.004)
        parts['bottom'] = (skirt, BOTTOM)

    # ---- the top
    top = outfit['top']
    tucked = outfit.get('tucked', False)
    bot_top = 1.0 * s if bot in ('jeans', 'chinos') else 1.015 * s

    def over_bottoms(c, hem):
        # (an untucked top over the trousers' waist: its surface at least 3 mm outside theirs, down to its hem)
        if 'bottom' not in parts:
            return c
        w = band_w(hipsq, hem - 0.015 * s, 1.04 * s, s)
        return c + w * (np.minimum(c, parts['bottom'][0] - 0.0045 * s) - c)
    if top in ('tee', 'tee_f', 'shirt', 'jacket', 'dress', 'blouse'):
        grow = {'tee': 0.007, 'tee_f': 0.004, 'shirt': 0.008, 'jacket': 0.02, 'dress': 0.005, 'blouse': 0.007}[top] * s
        names = TORSO + ['neck_base']
        cloth = ctx.union(TORSO, grow=grow, kmul=1.2)
        torso_cloth = cloth
        # the sleeves: the upper arm, and (long) the forearm to the cuff
        long_ = top in ('shirt', 'jacket', 'blouse')
        sl = ctx.union(UARM + (FARM if long_ else []), grow=grow * (1.1 if top != 'tee_f' else 1.0))
        cloth = smin(cloth, sl, 0.02)
        # the neck's opening and the hem
        ql = chestq
        neck = d_cone(ql, J['neck'] + np.float32([0, 0.01, -0.06]) * s, J['neck'] + np.float32([0, 0.0, 0.2]) * s,
                      (0.072 if top != 'jacket' else 0.08) * s, 0.085 * s)
        if top in ('tee_f', 'dress', 'blouse'):
            # (a wider neckline, scooped a little in front)
            neck = np.minimum(neck, d_ell(ql, J['neck'] + np.float32([0, 0.07, -0.05]) * s, np.float32([0.075, 0.06, 0.06]) * s))
        cloth = smax(cloth, -neck, 0.004)
        hem_z = {'tee': 0.905, 'tee_f': 0.93, 'shirt': 0.89, 'jacket': 0.845, 'dress': 0.98, 'blouse': 0.95}[top] * s
        if tucked:
            hem_z = 0.955 * s
        if top != 'dress':
            cloth = smax(cloth, d_plane(hipsq, (0, 0, hem_z), (0, 0, -1)), 0.004)
        # the sleeves' ends: for each arm a plane across it
        for X, side in ((1, 'R'), (-1, 'L')):
            sa, el, wr = J['upperarm.' + side], J['forearm.' + side], J['hand.' + side]
            if long_:
                t_end = {'shirt': 0.42, 'jacket': 0.93, 'blouse': 0.9}[top]
                end = el + (wr - el) * t_end
                cut = d_plane(ctx.at('forearm.' + side), end, (wr - el))
            else:
                t_end = 0.48 if top == 'tee' else (0.3 if top == 'tee_f' else 0.25)
                end = sa + (el - sa) * t_end
                cut = d_plane(ctx.at('upperarm.' + side), end, (el - sa))
            # (only near that arm: the cut is a plane, and must not cut the body)
            near = d_cone(ctx.at('upperarm.' + side), sa, wr if long_ else el, 0.09 * s, 0.07 * s)
            cloth = np.where(near < 0.0, smax(cloth, cut, 0.003), cloth)
            if top == 'shirt':
                # the pushed-up sleeves: a roll of cloth at the cuff
                roll = d_cone(ctx.at('forearm.' + side), end - (wr - el) * 0.06, end + (wr - el) * 0.02, 0.045 * s, 0.043 * s)
                cloth = smin(cloth, roll, 0.006)
            if top == 'jacket':
                cloth = cloth + creases(ctx, 'forearm.' + side, el, wr, 0.05, 0.25, 0.0025 * s, 0.03)
            cloth = cloth + creases(ctx, 'upperarm.' + side, sa, el, 0.95, 0.2, 0.002 * s, 0.024)
        # the folds: soft vertical ones down the front and back, a crumple at the waist, the weave
        q = chestq
        cloth = cloth - 0.0018 * s * noise(q * np.float32([1.0, 1.0, 0.33]), 0.02, 0)
        cloth = cloth - 0.0007 * s * noise(q, 0.006, 1)
        wz = (hipsq[:, 2] - 1.0 * s)
        cloth = cloth + 0.0022 * s * np.sin(hipsq[:, 2] / (0.022 * s) * 2 * math.pi + noise(hipsq, 0.03, 1)) * np.exp(-(wz / 0.06) ** 2)
        if top == 'jacket':
            # open down the front, from the collar to the hem: the T-shirt shows between its fronts; lapels at the edges
            front = (np.abs(chestq[:, 0]) - (0.055 + np.clip(1.42 * s - chestq[:, 2], 0, 0.5) * 0.09) * s)
            opening = np.maximum(front, -chestq[:, 1])
            cloth = smax(cloth, -opening, 0.006)
            collar = d_cone(chestq, J['neck'] + np.float32([0, -0.035, -0.04]) * s, J['neck'] + np.float32([0, -0.03, 0.03]) * s,
                            0.078 * s, 0.07 * s)
            collar = smax(collar, -d_cone(chestq, J['neck'] + np.float32([0, 0.0, -0.08]) * s, J['neck'] + np.float32([0, -0.01, 0.2]) * s,
                                          0.062 * s, 0.065 * s), 0.003)
            collar = smax(collar, chestq[:, 1] - 0.03 * s, 0.01)
            cloth = smin(cloth, collar, 0.008)
            # the T-shirt under it
            tee = ctx.union(TORSO, grow=0.006 * s, kmul=1.4)
            tee = smax(tee, -d_cone(chestq, J['neck'] + np.float32([0, 0.01, -0.06]) * s, J['neck'] + np.float32([0, 0.0, 0.2]) * s,
                                    0.07 * s, 0.085 * s), 0.004)
            tee = smax(tee, d_plane(hipsq, (0, 0, 0.9 * s), (0, 0, -1)), 0.004)
            tee = tee - 0.0012 * s * noise(chestq * np.float32([1, 1, 0.4]), 0.018, 0)
            tee = over_bottoms(tee, 0.9 * s)
            tee = smax(tee, d_plane(hipsq, (0, 0, 0.9 * s), (0, 0, -1)), 0.004)
            parts['shirt'] = (tee, SHIRT)
        if top == 'shirt':
            # a collar, standing a little, open at the throat
            collar = d_cone(chestq, J['neck'] + np.float32([0, -0.02, -0.035]) * s, J['neck'] + np.float32([0, -0.015, 0.02]) * s,
                            0.07 * s, 0.065 * s)
            collar = smax(collar, -d_cone(chestq, J['neck'] + np.float32([0, 0.0, -0.08]) * s, J['neck'] + np.float32([0, -0.005, 0.2]) * s,
                                          0.058 * s, 0.06 * s), 0.003)
            collar = smax(collar, -d_ell(chestq, J['neck'] + np.float32([0, 0.07, -0.03]) * s, np.float32([0.03, 0.05, 0.05]) * s), 0.004)
            cloth = smin(cloth, collar, 0.006)
        if top == 'dress':
            # the skirt: from the waist, flaring to the knee, folds falling from the waist; over the thighs as they move
            skirt = d_cone(hipsq * np.float32([1, 1.3, 1]), (0, -0.013, 0.98 * s), (0, -0.013, 0.5 * s), 0.17 * s, 0.27 * s) / 1.15
            if ctx.pose_name.startswith('sit'):
                skirt = smax(skirt, 0.84 * s - hipsq[:, 2], 0.02)
                skirt = smin(skirt, lap_drape(ctx, hipsq, s), 0.03)
            sk_legs = ctx.union(['thigh', 'quad', 'inner'], grow=0.028 * s, kmul=1.6)
            skirt = smin(skirt, sk_legs, 0.05)
            az = np.arctan2(hipsq[:, 0], hipsq[:, 1] + 0.01)
            skirt = skirt - 0.006 * s * np.sin(az * 9 + noise(hipsq, 0.05, 0) * 0.8) * np.clip((0.95 * s - hipsq[:, 2]) / (0.4 * s), 0, 1)
            for side in ('R', 'L'):
                hj, kn = J['thigh.' + side], J['shin.' + side]
                hem = d_plane(ctx.at('thigh.' + side), hj + (kn - hj) * 0.98, (kn - hj))
                nearleg = d_cone(ctx.at('thigh.' + side), hj, kn + (kn - hj) * 0.3, 0.16 * s, 0.13 * s)
                skirt = np.where(nearleg < 0, smax(skirt, hem, 0.004), skirt)
            skirt = smax(skirt, d_plane(hipsq, (0, 0, 0.53 * s), (0, 0, -1)), 0.004)
            skirt = smax(skirt, d_plane(hipsq, (0, 0, 1.0 * s), (0, 0, 1)), 0.004)
            cloth = smax(cloth, d_plane(hipsq, (0, 0, 0.95 * s), (0, 0, -1)), 0.004)
            cloth = smin(cloth, skirt, 0.02)
        if top != 'dress' and not tucked:
            cloth = over_bottoms(cloth, hem_z)
            cloth = smax(cloth, d_plane(hipsq, (0, 0, hem_z), (0, 0, -1)), 0.004)
        parts['top'] = (cloth, TOP)
        if tucked and 'bottom' in parts:
            # (tucked in: the trousers or the skirt over the shirt's tail, the belt over both)
            w = band_w(hipsq, hem_z - 0.015 * s, bot_top - 0.004 * s, s)
            bd_, bsl = parts['bottom']
            parts['bottom'] = (bd_ + w * (np.minimum(bd_, torso_cloth - 0.003 * s) - bd_), bsl)
            if 'belt' in parts:
                bl_, bls = parts['belt']
                wb = band_w(hipsq, 0.965 * s, 1.0 * s, s)
                parts['belt'] = (bl_ + wb * (np.minimum(bl_, torso_cloth - 0.006 * s) - bl_), bls)

    # ---- the shoes
    sh = outfit['shoes']
    g = {'sneaker': 0.008, 'shoe': 0.006, 'flat': 0.004}[sh] * s
    shoe = ctx.union(['foot', 'heel'], grow=g, kmul=1.2)
    sole = None
    for side in ('R', 'L'):
        an = J['foot.' + side]
        fq = ctx.at('foot.' + side)
        shoe = np.where(np.abs(fq[:, 0] - an[0]) < 0.1 * s, smax(shoe, d_plane(fq, an + np.float32([0, 0, (0.005 if sh == 'flat' else 0.03) * s]), (0, 0.25, 1)), 0.004), shoe)
        so = d_ell(fq, an + np.float32([0.004, 0.05, -0.088]) * s, np.float32([0.048, 0.142, 0.013 if sh != 'flat' else 0.007]) * s)
        sole = so if sole is None else np.minimum(sole, so)
    parts['shoes'] = (shoe, SHOE)
    parts['sole'] = (sole, SOLE if sh == 'sneaker' else BELT)

    # ---- the hair
    hair_kind = outfit['hair']
    skull_c = h0 + np.float32([0, -0.006, 0.098]) * hs * s
    skull_r = np.float32([0.077 * (0.97 if K.sex == 'f' else 1), 0.098, 0.1]) * hs * s
    lq = qh - skull_c
    # the hairline: over the forehead, above the ears, down to the nape
    u = np.clip((lq[:, 1] / (s * hs) + 0.07) / 0.14, 0, 1)
    hl = (-0.07 + 0.127 * u ** 1.3) * s * hs
    if hair_kind in ('short', 'side'):
        t = 0.009 if hair_kind == 'short' else 0.014
        cap = d_ell(lq, (0, -0.004 * s, 0.006 * s if hair_kind == 'side' else 0), skull_r + np.float32([t, t, t + 0.006]) * s)
    elif hair_kind in ('bun', 'ponytail'):
        cap = d_ell(lq, (0, 0, 0), skull_r + np.float32([0.006, 0.006, 0.008]) * s)
    else:
        cap = d_ell(lq, (0, -0.005 * s, 0.004 * s), skull_r + np.float32([0.012, 0.012, 0.014]) * s)
    cut = hl - lq[:, 2]
    # (above the ears, and off the face)
    ear = d_ell(lq, (0.077 * s, 0.002 * s, -0.035 * s), np.float32([0.03, 0.03, 0.04]) * s)
    ear = np.minimum(ear, d_ell(lq, (-0.077 * s, 0.002 * s, -0.035 * s), np.float32([0.03, 0.03, 0.04]) * s))
    face = d_plane(lq, (0, 0.075 * s, 0), (0, 1, -0.6))
    hair = smax(cap, cut, 0.008)
    hair = smax(hair, -ear, 0.008)
    hair = smax(hair, face, 0.01)
    if hair_kind == 'long':
        # falling behind the shoulders, and two locks in front of them
        fall = d_ell(qh, h0 + np.float32([0, -0.065, 0.04]) * s, np.float32([0.105, 0.065, 0.19]) * s)
        fall = smin(fall, d_ell(qh, h0 + np.float32([0, -0.075, -0.09]) * s, np.float32([0.11, 0.05, 0.12]) * s), 0.04)
        for X in (1, -1):
            fall = smin(fall, d_cone(qh, h0 + np.float32([0.07 * X, 0.01, 0.06]) * s, h0 + np.float32([0.085 * X, 0.03, -0.14]) * s,
                                     0.028 * s, 0.022 * s), 0.03)
        fall = smax(fall, -d_ell(qh, h0 + np.float32([0, 0.03, -0.02]) * s, np.float32([0.072, 0.09, 0.1]) * s), 0.012)
        hair = smin(hair, fall, 0.02)
        # strands: down the fall
        hair = hair + 0.0013 * s * np.sin(lq[:, 0] / (0.0065 * s) * 2 * math.pi + noise(lq, 0.02, 1) * 2.0)
    elif hair_kind == 'bun':
        bun = d_ell(lq, (0, -0.085 * s, 0.055 * s), np.float32([0.042, 0.036, 0.04]) * s)
        hair = smin(hair, bun, 0.014)
        hair = hair + 0.0009 * s * np.sin(np.arctan2(lq[:, 0], lq[:, 1]) * 40)
    elif hair_kind == 'ponytail':
        tail = d_cone(lq, (0, -0.095 * s, 0.025 * s), (0, -0.112 * s, -0.21 * s), 0.031 * s, 0.016 * s)
        tie = d_ell(lq, (0, -0.093 * s, 0.025 * s), np.float32([0.02, 0.016, 0.012]) * s)
        hair = smin(hair, smin(tail, tie, 0.004), 0.012)
        hair = hair + 0.0009 * s * np.sin(np.arctan2(lq[:, 0], lq[:, 1]) * 44)
    else:
        # combed back (short), or to the side
        hair = hair + 0.0011 * s * np.sin((lq[:, 0] + (0.3 * lq[:, 1] if hair_kind == 'side' else 0)) / (0.0055 * s) * 2 * math.pi
                                          + noise(lq, 0.015, 1) * 1.5)
        hair = hair - 0.002 * s * noise(lq, 0.018, 0)
    parts['hair'] = (hair, HAIR)

    # ---- held: a cup
    if ctx.pose_name == 'sit_b':
        hq = ctx.at('hand.R')
        wr = J['hand.R']
        c0 = wr + np.float32([-0.03, 0.045, -0.085]) * s
        cup = d_cone(hq, c0 + np.float32([0, 0, -0.045]) * s, c0 + np.float32([0, 0, 0.045]) * s, 0.034 * s, 0.04 * s)
        cup = smax(cup, -d_cone(hq, c0 + np.float32([0, 0, -0.03]) * s, c0 + np.float32([0, 0, 0.08]) * s, 0.03 * s, 0.036 * s), 0.002)
        parts['cup'] = (cup, WHITE)

    if out_parts:
        return parts
    d = None
    for v, _slot in parts.values():
        d = v if d is None else np.minimum(d, v)
    return d


# ---------------------------------------------------------------- the poses
def pose_of(K, name):
    s = K.s
    L = {}
    root = np.array([0, 0, 0.97 * s], np.float32)
    if name == 'stand':
        L['spine'] = rot(x=2)
        L['chest'] = rot(x=-2)
        L['head'] = rot(x=-3, z=4)
        for side, X in (('R', 1), ('L', -1)):
            L['upperarm.' + side] = rot(x=4, y=-3 * X)
            L['forearm.' + side] = rot(x=14)
            L['hand.' + side] = rot(x=4, z=-6 * X)
        L['thigh.R'] = rot(x=-1, y=-1.5)
        L['thigh.L'] = rot(x=4, y=2)
        L['shin.L'] = rot(x=-7)
        L['foot.L'] = rot(x=3, z=8)
        root = np.array([0.012 * s, 0, 0.965 * s], np.float32)
    elif name in ('sit_a', 'sit_b'):
        a = name == 'sit_a'
        root = np.array([0, -0.04 * s, 0.6 * s + 0.015], np.float32)
        L['hips'] = rot(x=-4 if a else 6)
        L['spine'] = rot(x=-9 if a else 4)
        L['chest'] = rot(x=-6 if a else 2)
        L['neck'] = rot(x=4 if a else 0)
        L['head'] = rot(x=-4 if a else 3, z=-6 if a else 10)
        for side, X in (('R', 1), ('L', -1)):
            L['thigh.' + side] = rot(x=80 if a else 76, y=-5 * X)
            L['shin.' + side] = rot(x=-80 if a else -66)
            L['foot.' + side] = rot(x=4)
            if (not a) and side == 'R':
                # the cup to the mouth
                L['upperarm.R'] = rot(x=40, y=-24, z=18)
                L['forearm.R'] = rot(x=124)
                L['hand.R'] = rot(x=-25, z=12)
            elif not a:
                L['upperarm.L'] = rot(x=22, y=8)
                L['forearm.L'] = rot(x=62)
                L['hand.L'] = rot(x=-6, z=6)
            else:
                L['upperarm.' + side] = rot(x=30, y=-14 * X, z=8 * X)
                L['forearm.' + side] = rot(x=60, z=-10 * X)
                L['hand.' + side] = rot(x=-12, z=-10 * X)
    elif name.startswith('walk'):
        k = int(name[4:])
        ph = k / 10.0 * 2 * math.pi
        sw = 21.0
        root = np.array([0.012 * s * math.sin(ph), 0, 0.97 * s - 0.012 + 0.014 * s * math.cos(2 * ph)], np.float32)
        L['hips'] = rot(z=4 * math.sin(ph))
        L['spine'] = rot(x=-2)
        L['chest'] = rot(z=-7 * math.sin(ph), x=-1)
        L['head'] = rot(x=-3, z=3 * math.sin(ph))
        for side, X, p in (('R', 1, ph), ('L', -1, ph + math.pi)):
            th = sw * math.sin(p)
            L['thigh.' + side] = rot(x=th + 3)
            flex = 7 + 52 * max(0.0, math.cos(p)) ** 2
            L['shin.' + side] = rot(x=-flex)
            L['foot.' + side] = rot(x=8 * math.sin(p) - 4 * max(0.0, math.cos(p)))
            L['upperarm.' + side] = rot(x=-17 * math.sin(p), y=-4 * X)
            L['forearm.' + side] = rot(x=16 + 14 * max(0.0, -math.sin(p)))
            L['hand.' + side] = rot(x=4)
        # (the foot on the ground stays on it: the root lowered by what the legs lift)
    return L, root


# ---------------------------------------------------------------- the surface
# where the hands go on a cafe table (its top 0.765 m up, its edge 0.26 m in front of the seat's middle)
TABLE_HANDS = {'sit_a': {'R': (0.125, 0.37, 0.8), 'L': (-0.135, 0.35, 0.8)}, 'sit_b': {'L': (-0.12, 0.34, 0.797)}}


def seat_root(K, pose, prims, outfit, pname, root):
    """The root moved up or down till the lowest of the solid over the seat (buttocks, thighs, a skirt) rests on it."""
    hp = pose.P['hips']
    gx = hp[0] + np.linspace(-0.14, 0.14, 11)
    gy = hp[1] + np.linspace(-0.14, 0.2, 13)
    gz = np.arange(0.2, 0.9, 0.002, dtype=np.float32)
    Q0 = np.stack(np.meshgrid(gx, gy, gz, indexing='ij'), -1).reshape(-1, 3).astype(np.float32)
    c0 = Ctx(K, pose, prims, Q0)
    c0.pose_name = pname
    inside = (sdf(c0, outfit) < 0).reshape(len(gx), len(gy), len(gz))
    zmin = gz[np.argmax(inside.any((0, 1)))]
    return root + np.float32([0, 0, SEAT - zmin])


def reach(K, L, root, side, target):
    """The arm turned at the shoulder and bent at the elbow till the wrist is at the target; the palm turned down."""
    X = 1 if side == 'R' else -1
    p0 = np.array([35.0, -12.0 * X, 8.0 * X, 70.0])

    def f(p):
        L2 = dict(L)
        L2['upperarm.' + side] = rot(x=p[0], y=p[1], z=p[2])
        L2['forearm.' + side] = rot(x=p[3])
        w = Pose(K, L2, root).P['hand.' + side]
        return float(((w - target) ** 2).sum()) * 1e4 + 2e-5 * float(((p - p0) ** 2).sum())

    best = minimize(f, p0, method='Nelder-Mead', options={'xatol': 0.05, 'fatol': 1e-6, 'maxiter': 3000})
    p = best.x
    L = dict(L)
    L['upperarm.' + side] = rot(x=p[0], y=p[1], z=p[2])
    L['forearm.' + side] = rot(x=p[3])
    L['hand.' + side] = rot(x=-10, z=80 * X)
    err = math.sqrt(((Pose(K, L, root).P['hand.' + side] - target) ** 2).sum())
    if err > 0.02:
        print('   (the %s hand %.0f mm from the table)' % (side, err * 1000))
    return L


def surface(K, prims, outfit, pname):
    L, root = pose_of(K, pname)
    pose = Pose(K, L, root)
    if not pname.startswith('sit'):
        # (the lower foot on the ground: its ankle at its height over the sole)
        dz = 0.1 * K.s - min(pose.P['foot.R'][2], pose.P['foot.L'][2])
        root = root + np.float32([0, 0, dz])
        pose = Pose(K, L, root)
    else:
        L = dict(L)
        for it in range(5):
            root = seat_root(K, Pose(K, L, root), prims, outfit, pname, root)
            pose = Pose(K, L, root)
            sole = min(pose.P['foot.R'][2], pose.P['foot.L'][2]) - 0.1 * K.s
            if abs(sole) < 0.006:
                break
            # (the knees lowered, or raised, the thighs pitched about the hips; the shins keep their slope)
            d = max(-8.0, min(8.0, math.degrees(math.asin(max(-1.0, min(1.0, sole / (0.42 * K.s)))))))
            for side in ('R', 'L'):
                Lt, Ls = L['thigh.' + side], L['shin.' + side]
                Lt2 = rot(x=-d) @ Lt
                L['shin.' + side] = Lt2.T @ Lt @ Ls
                L['thigh.' + side] = Lt2
        for side, tg in TABLE_HANDS[pname].items():
            L = reach(K, L, root, side, np.float32(tg))
        pose = Pose(K, L, root)
    # the box round the body in this pose
    pts = []
    for p in prims:
        for c in ([p.a] if p.kind == 'e' else [p.a, p.b]):
            pts.append(pose.to_world(p.bone, c))
    pts = np.array(pts)
    lo = pts.min(0) - 0.2
    hi = pts.max(0) + 0.2
    lo[2] = max(lo[2], -0.02)
    nc = np.ceil((hi - lo) / HC).astype(int) + 1
    gx, gy, gz = [lo[i] + np.arange(nc[i], dtype=np.float32) * HC for i in range(3)]
    G = np.stack(np.meshgrid(gx, gy, gz, indexing='ij'), -1).reshape(-1, 3).astype(np.float32)
    ctx = Ctx(K, pose, prims, G)
    ctx.pose_name = pname
    dc = sdf(ctx, outfit).reshape(nc)
    # the fine grid: the coarse one's values between its points, and the true ones near the surface
    nf = (nc - 1) * 3 + 1
    fi = [np.arange(nf[i], dtype=np.float32) / 3.0 for i in range(3)]
    FI = np.stack(np.meshgrid(*fi, indexing='ij'), 0)
    df = ndimage.map_coordinates(dc, FI.reshape(3, -1), order=1, mode='nearest').reshape(nf).astype(np.float32)
    del FI
    band = np.abs(df) < HC * 1.7
    idx = np.nonzero(band)
    Q = np.stack([lo[i] + idx[i].astype(np.float32) * HF for i in range(3)], -1).astype(np.float32)
    ctx2 = Ctx(K, pose, prims, Q)
    ctx2.pose_name = pname
    df[idx] = sdf(ctx2, outfit)
    v, f, _n, _ = marching_cubes(df, 0.0, spacing=(HF, HF, HF))
    v = v + lo
    a, b, c = v[f[:, 0]], v[f[:, 1]], v[f[:, 2]]
    if (a * np.cross(b, c)).sum() < 0:
        f = f[:, ::-1]
    return v.astype(np.float32), np.ascontiguousarray(f).astype(np.int32), pose


def evaluate(K, prims, outfit, pname, pose, q):
    ctx = Ctx(K, pose, prims, q.astype(np.float32))
    ctx.pose_name = pname
    return ctx


def finish(K, prims, outfit, pname, pose, verts, faces, name, target=None, headw=None):
    """The surface as a lighter mesh, each vertex with its slot and the light its corner gets."""
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(verts))
    me.vertices.foreach_set('co', verts.reshape(-1))
    me.loops.add(len(faces) * 3)
    me.loops.foreach_set('vertex_index', faces.reshape(-1))
    me.polygons.add(len(faces))
    me.polygons.foreach_set('loop_start', np.arange(0, len(faces) * 3, 3))
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    head_c = pose.to_world('head', K.J['head'][1] + np.float32([0, 0.03, 0.08]) * K.s)
    md = ob.modifiers.new('dec', 'DECIMATE')
    target = target or TARGET
    headw = HEADW if headw is None else headw
    md.ratio = min(1.0, target / max(1, len(faces)))
    md.use_collapse_triangulate = True
    if headw > 0:
        dist = np.linalg.norm(verts - head_c, axis=1)
        wq = np.maximum(np.round(np.clip((dist - 0.12) / 0.08, 0, 1) * 8) / 8, 0.02)   # (0 would lock it)
        vg = ob.vertex_groups.new(name='dec')
        for lv in np.unique(wq):
            vg.add(np.nonzero(wq == lv)[0].tolist(), float(lv), 'REPLACE')
        md.vertex_group = 'dec'
        md.vertex_group_factor = headw
    bpy.ops.object.modifier_apply(modifier='dec')
    me = ob.data
    n = len(me.vertices)
    co = np.zeros(n * 3, np.float32)
    me.vertices.foreach_get('co', co)
    co = co.reshape(-1, 3)
    if ob.vertex_groups:
        ob.vertex_groups.clear()
    fc = np.zeros(len(me.polygons) * 3, np.float32)
    me.polygons.foreach_get('center', fc)
    nh = int((np.linalg.norm(fc.reshape(-1, 3) - head_c, axis=1) < 0.13).sum())
    print('   head faces', nh, 'of', len(me.polygons))
    # each vertex's part (the nearest surface), and the light: how much of the solid round it is near it, along its normal
    ctx = evaluate(K, prims, outfit, pname, pose, co)
    parts = sdf(ctx, outfit, out_parts=True)
    names = list(parts.keys())
    D = np.stack([parts[k][0] for k in names], 0)
    slot = np.array([parts[k][1] for k in names])[np.argmin(D, 0)]
    e = 0.0015
    grad = np.zeros_like(co)
    for i in range(3):
        o = np.zeros(3, np.float32)
        o[i] = e
        grad[:, i] = (sdf(evaluate(K, prims, outfit, pname, pose, co + o), outfit)
                      - sdf(evaluate(K, prims, outfit, pname, pose, co - o), outfit)) / (2 * e)
    nrm = grad / (np.linalg.norm(grad, axis=1, keepdims=True) + 1e-9)
    occ = np.zeros(n, np.float32)
    for h, w in ((0.008, 0.3), (0.018, 0.25), (0.035, 0.2), (0.06, 0.16), (0.1, 0.12)):
        p = co + nrm * h
        d = sdf(evaluate(K, prims, outfit, pname, pose, p), outfit)
        d = np.minimum(d, p[:, 2])                       # the ground
        if pname.startswith('sit'):
            # the seat and the table's top in front
            seat = np.maximum(np.maximum(np.abs(p[:, 0]) - 0.22, np.abs(p[:, 1] + 0.02) - 0.22), np.abs(p[:, 2] - 0.49) - 0.025)
            d = np.minimum(d, seat)
        occ += w * np.clip((h - d) / h, 0, 1)
    ao = np.clip(1.0 - occ * 1.1, 0.25, 1.0)
    col = np.zeros((n, 4), np.float32)
    col[:, 0] = ao
    col[:, 1] = slot / 255.0
    col[:, 3] = 1.0
    if os.environ.get('PEOPLE_PREVIEW'):
        pv = np.ones((n, 4), np.float32)
        lut = np.array([PREVIEW_COLS.get(k, (1, 0, 1)) for k in range(32)], np.float32)
        pv[:, :3] = lut[slot] * ao[:, None]
        me.color_attributes.new('PV', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', pv.reshape(-1))
    ca = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    ca.data.foreach_set('color', col.reshape(-1))
    me.color_attributes.active_color = ca
    me.materials.clear()
    me.materials.append(get_mat('crowd'))
    for p in me.polygons:
        p.use_smooth = True
    ob.select_set(False)
    return ob


PREVIEW_COLS = {SKIN: (0.75, 0.5, 0.38), LIPS: (0.6, 0.3, 0.28), HAIR: (0.12, 0.07, 0.04), BROW: (0.1, 0.06, 0.04), TOP: (0.7, 0.2, 0.2),
            SHIRT: (0.9, 0.9, 0.88), BOTTOM: (0.15, 0.22, 0.4), BOTTOM_D: (0.1, 0.14, 0.26), SHOE: (0.25, 0.15, 0.08),
            GOLD: (0.8, 0.6, 0.2), WHITE: (0.88, 0.86, 0.82), BELT: (0.08, 0.05, 0.03), BEARD: (0.12, 0.07, 0.04), EYE: (0.03, 0.02, 0.02)}


def preview(objs, path):
    """A quick picture of the people standing side by side (Cycles, a sky light and a sun)."""
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 24
    sc.cycles.device = 'CPU'
    sc.render.resolution_x, sc.render.resolution_y = 1400, 700
    sc.render.film_transparent = False
    w = bpy.data.worlds.new('w') if not sc.world else sc.world
    sc.world = w
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (0.6, 0.62, 0.7, 1)
    w.node_tree.nodes['Background'].inputs[1].default_value = 0.8
    # every slot a plain colour, its light from the vertex's own (the page dresses them; here a stand-in)
    mat = bpy.data.materials.new('pv')
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes['Principled BSDF']
    attr = nt.nodes.new('ShaderNodeAttribute')
    attr.attribute_name = 'PV'
    nt.links.new(attr.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.7
    for ob in bpy.context.scene.objects:
        if ob.type == 'MESH' and ob not in objs:
            ob.hide_render = True
    for i, ob in enumerate(objs):
        ob.data.materials.clear()
        ob.data.materials.append(mat)
        ob.location.x = (i - (len(objs) - 1) / 2) * 0.75
        if '_sit' in ob.name:
            for nm, loc, size in (('seat', (0, 0, SEAT - 0.012), (0.42, 0.42, 0.024)), ('back', (0, -0.22, 0.75), (0.42, 0.03, 0.5)),
                                  ('table', (0, 0.62, 0.75), (0.72, 0.72, 0.03))):
                bpy.ops.mesh.primitive_cube_add(size=1, location=(ob.location.x + loc[0], loc[1], loc[2]))
                c = bpy.context.active_object
                c.scale = size
                c.parent = ob
                c.matrix_parent_inverse = ob.matrix_world.inverted()
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sc.collection.objects.link(cam)
    cam.location = (0.0, 5.6 + 0.3 * len(objs), 0.95)
    cam.rotation_euler = (math.radians(90), 0, math.radians(180))
    cam.data.lens = 50
    sc.camera = cam
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 3.0
    sun.rotation_euler = (math.radians(50), 0, math.radians(-30))
    sc.collection.objects.link(sun)
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    # (and the heads, close)
    top = max(max((ob.matrix_world @ v.co).z for v in ob.data.vertices) for ob in objs)
    cam.location = (0.0, 1.6 + 0.12 * len(objs), top - 0.12)
    cam.data.lens = 85
    sc.render.resolution_x, sc.render.resolution_y = 1400, 500
    sc.render.filepath = path.replace('.png', '_heads.png')
    bpy.ops.render.render(write_still=True)
    # (and from the side)
    for ob in objs:
        ob.rotation_euler.z = math.radians(90)
    cam.location = (0.0, 5.6 + 0.3 * len(objs), 0.95)
    cam.data.lens = 50
    sc.render.resolution_x, sc.render.resolution_y = 1400, 700
    sc.render.filepath = path.replace('.png', '_side.png')
    bpy.ops.render.render(write_still=True)


def main():
    reset()
    out, lo = [], []
    t0 = time.time()
    for kname in KINDS:
        outfit = OUTFITS[kname]
        K = Kind(outfit['sex'], outfit.get('build', 0.0))
        prims = body(K)
        for pname in POSES:
            t1 = time.time()
            v, f, pose = surface(K, prims, outfit, pname)
            ob = finish(K, prims, outfit, pname, pose, v, f, '%s_%s' % (kname, pname))
            out.append(ob)
            if LO_TRIS and not os.environ.get('PEOPLE_PREVIEW'):
                lo.append(finish(K, prims, outfit, pname, pose, v, f, '%s_%s.lo' % (kname, pname), LO_TRIS, HEADW * 3.0))
            print(kname, pname, 'faces', len(f), '->', len(ob.data.polygons), '%.1fs' % (time.time() - t1), flush=True)
    os.makedirs(OUT, exist_ok=True)
    if os.environ.get('PEOPLE_PREVIEW'):
        preview([o for o in out if o.name.endswith(POSES[0])], os.path.join(OUT, 'people_preview.png'))
        return
    for objs, fname in ((out, 'crowd.glb'), (lo, 'crowd_lo.glb')):
        if not objs:
            continue
        path = os.path.join(OUT, fname)
        bpy.ops.object.select_all(action='DESELECT')
        for o in bpy.context.scene.objects:
            if o.type == 'MESH' and o not in objs:
                o.name = o.name + '.away'
        for o in objs:
            o.name = o.name.replace('.lo', '').replace('.away', '')
            o.select_set(True)
        bpy.ops.export_scene.gltf(
            filepath=path, export_format='GLB', use_selection=True, export_attributes=False, export_vertex_color='ACTIVE',
            export_apply=True, export_yup=True, export_normals=True, export_tangents=False, export_materials='EXPORT',
            export_animations=False, export_skins=False, export_morph=False, export_cameras=False, export_lights=False,
            export_extras=False)
        print('exported', path, os.path.getsize(path) // 1024, 'KB', '%.0fs' % (time.time() - t0))


main()
