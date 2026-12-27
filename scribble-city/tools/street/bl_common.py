# What every one of the street trial's Blender scripts uses: a collector of faces in the game's own coordinates (x, up, z; the
# exporter turns them into glTF's, which are the same), boxes with their edges rounded, signs cut from a font, the light the
# corners keep (ambient occlusion, baked by Cycles into each vertex: the _AO attribute) and the export.
# Every surface carries a paint slot (_SLOT, per vertex): the page gives each slot its colour, so one model serves many
# buildings, and the colours are tuned without coming back here.
import bpy, bmesh, math, os, random
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
FONTS = os.path.join(HERE, 'fonts')

# the materials' names: the page matches them (street/js/world/kit.js)
MATS = ['paint', 'glass', 'neon', 'metal', 'fabric', 'leaf', 'bark', 'petal', 'chrome', 'carpaint', 'rubber', 'light',
        'skin', 'cloth', 'hair', 'leather', 'water', 'gloss']


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    w = bpy.data.worlds.new('w')
    sc.world = w
    w.light_settings.distance = 2.5


def g2b(p):
    # game (x, up, z) -> Blender (x, -z, up): a rotation, so the faces' winding is kept
    return Vector((p[0], -p[2], p[1]))


def V3(x, y=None, z=None):
    if y is None:
        return Vector(x)
    return Vector((x, y, z))


class Geo:
    """Faces in game coordinates. Each face its own corners unless added as a shared surface (grid / bm)."""

    def __init__(self):
        self.V = []
        self.S = []
        self.L = []
        self.lot = 0
        self.F = []
        self.FM = []
        self.FS = []
        self.UV = []
        self._shared = {}
        self.N = {}     # vertex -> its normal (game axes), where the surface's own is known (a loft); the rest Blender's

    def vert(self, p, slot):
        self.V.append((float(p[0]), float(p[1]), float(p[2])))
        self.S.append(slot)
        self.L.append(self.lot)
        return len(self.V) - 1

    def svert(self, key, p, slot):
        # a corner shared by every face of one surface that names it with the same key
        k = (key, slot)
        i = self._shared.get(k)
        if i is None:
            i = self.vert(p, slot)
            self._shared[k] = i
        return i

    def face(self, idx, mat='paint', uv=None, smooth=False):
        if len(set(idx)) < 3:
            return
        self.F.append(tuple(idx))
        self.FM.append(mat)
        self.FS.append(bool(smooth))
        self.UV.append(uv)

    def poly(self, pts, mat='paint', slot=0, uv=None, smooth=False):
        self.face([self.vert(p, slot) for p in pts], mat, uv, smooth)

    def rect(self, o, u, v, mat='paint', slot=0, uv=None, smooth=False):
        # a quad from o along u then v; it faces u x v
        o = Vector(o); u = Vector(u); v = Vector(v)
        self.poly([o, o + u, o + u + v, o + v], mat, slot, uv, smooth)

    def add_bm(self, bm, mat='paint', slot=0, smooth_faces=None, uv=None):
        base = len(self.V)
        bm.verts.index_update()
        for v in bm.verts:
            self.vert(v.co, slot)
        for f in bm.faces:
            sm = (f in smooth_faces) if smooth_faces is not None else f.smooth
            self.face([base + v.index for v in f.verts], mat, uv, sm)

    def box(self, mn, mx, r=0.0, seg=2, mat='paint', slot=0, skip=()):
        """A box from mn to mx; its edges rounded by r (bevel), the rounding shaded smooth, the faces flat."""
        mn = Vector(mn); mx = Vector(mx)
        s = mx - mn
        if min(s) <= 1e-5:
            return
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0)
        c = (mn + mx) / 2
        for v in bm.verts:
            v.co = Vector((v.co.x * s.x + c.x, v.co.y * s.y + c.y, v.co.z * s.z + c.z))
        sm = set()
        if r > 0:
            rr = min(r, min(s) * 0.45)
            res = bmesh.ops.bevel(bm, geom=list(bm.verts) + list(bm.edges), offset=rr, segments=seg, profile=0.5,
                                  affect='EDGES', clamp_overlap=True)
            sm = set(res['faces'])
        if skip:
            # (faces never seen: against a wall, under the ground)
            kill = []
            for f in bm.faces:
                n = f.normal
                for d in skip:
                    if Vector(d).dot(n) > 0.99:
                        kill.append(f)
            bmesh.ops.delete(bm, geom=kill, context='FACES')
            sm = {f for f in sm if f.is_valid}
        self.add_bm(bm, mat, slot, smooth_faces=sm)
        bm.free()

    def cyl(self, p0, p1, r0, r1=None, n=10, mat='paint', slot=0, caps=True, smooth=True):
        """A tube from p0 to p1 (radius r0 to r1), shaded smooth."""
        p0 = Vector(p0); p1 = Vector(p1)
        r1 = r0 if r1 is None else r1
        ax = (p1 - p0)
        L = ax.length
        if L < 1e-6:
            return
        ax.normalize()
        t = Vector((1, 0, 0)) if abs(ax.x) < 0.9 else Vector((0, 0, 1))
        a = ax.cross(t).normalized()
        b = ax.cross(a).normalized()
        key = ('cyl', len(self.V))
        ring0, ring1 = [], []
        for i in range(n):
            th = 2 * math.pi * i / n
            d = a * math.cos(th) + b * math.sin(th)
            ring0.append(self.svert((key, 0, i), p0 + d * r0, slot))
            ring1.append(self.svert((key, 1, i), p1 + d * r1, slot))
        for i in range(n):
            j = (i + 1) % n
            self.face([ring0[i], ring0[j], ring1[j], ring1[i]], mat, None, smooth)
        if caps:
            self.face(list(reversed(ring0)), mat, None, False)
            self.face(ring1, mat, None, False)

    def tube(self, pts, r, n=8, mat='paint', slot=0, caps=True):
        """A tube along a polyline, its rings shared (smooth)."""
        pts = [Vector(p) for p in pts]
        key = ('tube', len(self.V))
        rings = []
        prev_a = None
        for k, p in enumerate(pts):
            if k == 0:
                tng = pts[1] - pts[0]
            elif k == len(pts) - 1:
                tng = pts[-1] - pts[-2]
            else:
                tng = (pts[k + 1] - pts[k - 1])
            tng.normalize()
            if prev_a is None:
                t = Vector((0, 1, 0)) if abs(tng.y) < 0.9 else Vector((1, 0, 0))
                a = tng.cross(t).normalized()
            else:
                a = (prev_a - tng * prev_a.dot(tng)).normalized()
            b = tng.cross(a).normalized()
            prev_a = a
            rr = r(k / (len(pts) - 1)) if callable(r) else r
            ring = []
            for i in range(n):
                th = 2 * math.pi * i / n
                ring.append(self.svert((key, k, i), p + (a * math.cos(th) + b * math.sin(th)) * rr, slot))
            rings.append(ring)
        for k in range(len(rings) - 1):
            r0, r1 = rings[k], rings[k + 1]
            for i in range(n):
                j = (i + 1) % n
                self.face([r0[i], r0[j], r1[j], r1[i]], mat, None, True)
        if caps:
            self.face(list(reversed(rings[0])), mat, None, False)
            self.face(rings[-1], mat, None, False)

    def merge(self, other, xf=None, slot_map=None):
        base = len(self.V)
        for p, s, l in zip(other.V, other.S, other.L):
            q = Vector(p)
            if xf is not None:
                q = xf @ q
            self.vert(q, slot_map.get(s, s) if slot_map else s)
            if xf is None:
                self.L[-1] = l
        for i, n in other.N.items():
            q = Vector(n)
            if xf is not None:
                q = (xf.to_3x3() @ q).normalized()
            self.N[base + i] = tuple(q)
        for f, m, sm, uv in zip(other.F, other.FM, other.FS, other.UV):
            self.F.append(tuple(base + i for i in f))
            self.FM.append(m)
            self.FS.append(sm)
            self.UV.append(uv)


def get_mat(name):
    m = bpy.data.materials.get(name)
    if m is None:
        m = bpy.data.materials.new(name)
    return m


def build(geo, name, with_uv=None):
    """The collected faces as one Blender object, one material slot per material name used."""
    me = bpy.data.meshes.new(name)
    me.from_pydata([g2b(p) for p in geo.V], [], geo.F)
    used = sorted(set(geo.FM), key=lambda n: MATS.index(n) if n in MATS else 99)
    for n in used:
        me.materials.append(get_mat(n))
    mi = {n: i for i, n in enumerate(used)}
    me.polygons.foreach_set('material_index', [mi[m] for m in geo.FM])
    me.polygons.foreach_set('use_smooth', geo.FS)
    if with_uv is None:
        with_uv = any(u is not None for u in geo.UV)
    if with_uv:
        uvl = me.uv_layers.new(name='UVMap')
        flat = []
        for f, uvs in zip(geo.F, geo.UV):
            if uvs is None:
                flat += [0.0, 0.0] * len(f)
            else:
                for u in uvs:
                    flat += [float(u[0]), float(u[1])]
        uvl.data.foreach_set('uv', flat)
    at = me.attributes.new('_SLOT', 'FLOAT', 'POINT')
    at.data.foreach_set('value', [float(s) for s in geo.S])
    at = me.attributes.new('_LOT', 'FLOAT', 'POINT')
    at.data.foreach_set('value', [float(l) for l in geo.L])
    me.update()
    if geo.N:
        # (the surface's own normals, the same either side of a seam between two paints: no crease in the light there)
        me.normals_split_custom_set_from_vertices([tuple(g2b(geo.N[i])) if i in geo.N else (0.0, 0.0, 0.0) for i in range(len(geo.V))])
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def ground_plane(y=0.15, size=400):
    bpy.ops.mesh.primitive_plane_add(size=size, location=(0, 0, y))
    gp = bpy.context.active_object
    gp.name = '__ground'
    gp.data.materials.append(get_mat('paint'))
    return gp


def bake_ao(objs, samples=96, dist=2.5, ground_y=0.15):
    """Cycles' ambient occlusion into each vertex of each object: the _AO attribute (1 open, 0 shut in)."""
    sc = bpy.context.scene
    sc.world.light_settings.distance = dist
    sc.cycles.samples = samples
    sc.render.bake.target = 'VERTEX_COLORS'
    gp = ground_plane(ground_y) if ground_y is not None else None
    for ob in objs:
        me = ob.data
        if len(me.polygons) == 0:
            continue
        ca = me.color_attributes.new('AOB', 'FLOAT_COLOR', 'CORNER')
        try:
            me.color_attributes.active_color = ca
        except Exception:
            me.color_attributes.active_color_index = len(me.color_attributes) - 1
        bpy.ops.object.select_all(action='DESELECT')
        ob.select_set(True)
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.bake(type='AO')
        n = len(me.vertices)
        acc = [0.0] * n
        cnt = [0] * n
        vals = [0.0] * (len(me.loops) * 4)
        ca.data.foreach_get('color', vals)
        lv = [0] * len(me.loops)
        me.loops.foreach_get('vertex_index', lv)
        for li, vi in enumerate(lv):
            acc[vi] += vals[li * 4]
            cnt[vi] += 1
        ao = [acc[i] / cnt[i] if cnt[i] else 1.0 for i in range(n)]
        # what the page reads, in the one vertex colour (gltfpack keeps it and packs it in bytes; custom attributes it drops):
        # red the light the corner keeps, green the paint slot (/255), blue the lot (/255)
        sl = [0.0] * n
        me.attributes['_SLOT'].data.foreach_get('value', sl)
        lt = [0.0] * n
        if '_LOT' in me.attributes:
            me.attributes['_LOT'].data.foreach_get('value', lt)
        col = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
        flat = []
        for i in range(n):
            flat += [ao[i], sl[i] / 255.0, lt[i] / 255.0, 1.0]
        col.data.foreach_set('color', flat)
        me.color_attributes.remove(me.color_attributes['AOB'])
        try:
            me.color_attributes.active_color = me.color_attributes['Col']
        except Exception:
            pass
        # (the exporter writes the colour marked for rendering; unmarked, it writes white)
        me.color_attributes.render_color_index = me.color_attributes.active_color_index
        for nm in ('_SLOT', '_LOT'):
            if nm in me.attributes:
                me.attributes.remove(me.attributes[nm])
    if gp is not None:
        bpy.data.objects.remove(gp, do_unlink=True)


def export(path, objs, anim=False):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', use_selection=True, export_attributes=False, export_vertex_color='ACTIVE',
        export_apply=True, export_yup=True, export_normals=True, export_tangents=False, export_materials='EXPORT',
        export_animations=anim, export_skins=anim, export_morph=False, export_cameras=False, export_lights=False,
        export_extras=False)
    print('exported', path, os.path.getsize(path) // 1024, 'KB')


_font_cache = {}


def font(name):
    if name not in _font_cache:
        _font_cache[name] = bpy.data.fonts.load(os.path.join(FONTS, name))
    return _font_cache[name]


def text_geo(txt, fontfile, size, depth=0.04, bevel=0.0, align='CENTER', res=3, spacing=1.0):
    """Letters cut from a font, as a Geo in the font's own plane: x along the line, y up, the face toward +z."""
    cu = bpy.data.curves.new('t', 'FONT')
    cu.body = txt
    cu.font = font(fontfile)
    cu.size = size
    cu.align_x = align
    cu.align_y = 'CENTER'
    cu.extrude = depth / 2
    cu.bevel_depth = bevel
    cu.bevel_resolution = 1
    cu.resolution_u = res
    cu.space_character = spacing
    cu.fill_mode = 'BOTH'
    ob = bpy.data.objects.new('t', cu)
    bpy.context.scene.collection.objects.link(ob)
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    g = Geo()
    base = 0
    for v in me.vertices:
        # (Blender's text lies in its x-y plane, the face toward +z: x stays x, y is up, z out of the face)
        g.vert((v.co.x, v.co.y, v.co.z), 0)
    for p in me.polygons:
        g.face([base + i for i in p.vertices], 'neon', None, False)
    bpy.data.objects.remove(ob, do_unlink=True)
    bpy.data.curves.remove(cu)
    bpy.data.meshes.remove(me)
    xs = [v[0] for v in g.V] or [0]
    ys = [v[1] for v in g.V] or [0]
    return g, (min(xs), max(xs), min(ys), max(ys))


def place(g, origin, right, up, scale=1.0):
    """A matrix taking a Geo laid out in x (right), y (up), z (out) to a place on a wall."""
    r = Vector(right).normalized()
    u = Vector(up).normalized()
    n = r.cross(u)
    m = Matrix((
        (r.x * scale, u.x * scale, n.x * scale, origin[0]),
        (r.y * scale, u.y * scale, n.y * scale, origin[1]),
        (r.z * scale, u.z * scale, n.z * scale, origin[2]),
        (0, 0, 0, 1)))
    return m
