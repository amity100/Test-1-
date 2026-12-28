# The people of the boulevard: the diners at the cafes' tables, the ones walking the promenade and the sidewalks, the ones
# standing about. Made from the hero's own body and rig (bl_hero.py: his bag and strap left off), posed - seated two ways,
# standing, and ten steps of his walk - each pose frozen into a plain mesh and made lighter (a few thousand faces: they are
# many, and seen from a little way off). Each vertex keeps his paint slot, so the page dresses every one of them differently
# (street/js/world/crowd.js). Made here, from these numbers.
# Usage: bpyenv/bin/python bl_crowd.py <out dir>          (writes crowd.glb)
import math
import os
import sys

import bpy
from mathutils import Quaternion, Vector
from mathutils.kdtree import KDTree

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
OUT = sys.argv[-1]

# the hero's script, without its last line (which builds and exports him): its functions and numbers here
src = open(os.path.join(HERE, 'bl_hero.py'), encoding='utf-8').read()
src = src.rsplit('\nmain()', 1)[0]
H = {'__file__': os.path.join(HERE, 'bl_hero.py'), '__name__': 'bl_hero_lib'}
exec(compile(src, H['__file__'], 'exec'), H)
from bl_common import bake_ao, get_mat, reset  # noqa: E402

TARGET = int(os.environ.get('CROWD_TRIS', '1900'))


def build():
    """The hero's body, head, hair, hands and the rings of his clothes, weighted to his rig (as bl_hero.main, less the strap)."""
    reset()
    me = H['body']()
    slots = [H['body_slot'](v.co) for v in me.vertices]
    at = me.attributes.new('_SLOT', 'FLOAT', 'POINT')
    at.data.foreach_set('value', [float(s) for s in slots])
    for p in me.polygons:
        p.use_smooth = True
    body_ob = bpy.data.objects.new('body', me)
    bpy.context.scene.collection.objects.link(body_ob)
    hd, hr, hn, rg = H['head'](), H['hair'](), H['hands'](), H['rings']()
    objs = [body_ob, hd, hr, hn, rg]
    bake_ao(objs, samples=int(os.environ.get('AO_SAMPLES', '16')), dist=0.18, ground_y=None)
    rig = H['armature']()
    J = H['J']
    ARM = H['ARM']

    def to_head(_co):
        return [('head', 1.0)]

    def to_hand(co):
        s = 'R' if co.x > 0 else 'L'
        wr = J[1 if s == 'R' else -1]['wr']
        k = H['smooth'](0.0, 0.03, (co - wr).dot(Vector((ARM.x * (1 if s == 'R' else -1), 0, ARM.z))))
        return [('hand.' + s, max(0.001, k)), ('forearm.' + s, max(0.001, 1 - k))]

    H['weigh'](body_ob, [(hd, to_head), (hr, to_head), (hn, to_hand), (rg, None)], rig)
    return objs, rig


Rx, Ry, Rz = H['Rx'], H['Ry'], H['Rz']


def seated(kind):
    """Sitting on a cafe chair (its seat 0.51 m up) at a table: (a) leaning in, both forearms toward the table; (b) back in the
    chair, a cup raised. The thighs a little down from level, the shins straight down to the ground."""
    P = {}
    lean = -6 if kind == 'a' else 5
    P['spine'] = Rx(lean * 0.6)
    P['chest'] = Rx(lean * 0.4)
    P['neck'] = Rx(3)
    P['head'] = Rx(-4 if kind == 'a' else 2) @ Rz(8 if kind == 'b' else -5)
    for s, k in ((1, 'R'), (-1, 'L')):
        P['thigh.' + k] = Rx(75) @ Ry(-5 * s)
        P['shin.' + k] = Rx(-75)
        P['foot.' + k] = Rx(0)
        P['shoulder.' + k] = Ry(4 * s)
        if kind == 'b' and s == 1:
            # the cup to the mouth
            P['upperarm.' + k] = Rx(50) @ Ry(36 * s)
            P['forearm.' + k] = Rx(118)
            P['hand.' + k] = Rz(-8 * s) @ Rx(-20)
        else:
            P['upperarm.' + k] = Rx(22 + (8 if kind == 'b' else 0)) @ Ry(26 * s)
            P['forearm.' + k] = Rx(66)
            P['hand.' + k] = Rz(-8 * s)
    # (the hips down onto the seat, their joint 0.6 m up, and a little back)
    return P, (0.0, -0.04, -0.33)


def set_pose(rig, P, loc):
    RQ = H['rest_q'](rig)
    for pb in rig.pose.bones:
        pb.rotation_mode = 'QUATERNION'
        r = P.get(pb.name, Quaternion())
        rq = RQ[pb.name]
        pb.rotation_quaternion = rq.inverted() @ r @ rq
        pb.location = rq.inverted() @ Vector(loc) if pb.name == 'hips' else Vector((0, 0, 0))
    bpy.context.view_layer.update()


def frozen(objs, name):
    """The posed body as one plain mesh, lighter, every vertex still carrying its slot and the light its corner keeps."""
    dg = bpy.context.evaluated_depsgraph_get()
    parts = []
    for ob in objs:
        ev = ob.evaluated_get(dg)
        me = bpy.data.meshes.new_from_object(ev, preserve_all_data_layers=True, depsgraph=dg)
        me.transform(ob.matrix_world)
        o = bpy.data.objects.new(name + '_p', me)
        bpy.context.scene.collection.objects.link(o)
        parts.append(o)
    bpy.ops.object.select_all(action='DESELECT')
    for o in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    ob = parts[0]
    ob.name = name
    me = ob.data
    me.name = name
    # (the slots before: each vertex after takes its nearest one's - the decimation's blends of two slots would be a third)
    n0 = len(me.vertices)
    co0 = [v.co.copy() for v in me.vertices]
    col0 = [0.0] * (n0 * 4)
    me.color_attributes['Col'].data.foreach_get('color', col0)
    kd = KDTree(n0)
    for i, c in enumerate(co0):
        kd.insert(c, i)
    kd.balance()
    tris0 = sum(len(p.vertices) - 2 for p in me.polygons)
    md = ob.modifiers.new('dec', 'DECIMATE')
    md.ratio = min(1.0, TARGET / max(1, tris0))
    md.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier='dec')
    me = ob.data
    n = len(me.vertices)
    col = [0.0] * (n * 4)
    me.color_attributes['Col'].data.foreach_get('color', col)
    for i, v in enumerate(me.vertices):
        _c, j, _d = kd.find(v.co)
        col[i * 4 + 1] = col0[j * 4 + 1]
        col[i * 4 + 2] = 0.0
    me.color_attributes['Col'].data.foreach_set('color', col)
    me.materials.clear()
    me.materials.append(get_mat('crowd'))
    for p in me.polygons:
        p.material_index = 0
        p.use_smooth = True
    print(name, 'faces', tris0, '->', sum(len(p.vertices) - 2 for p in me.polygons))
    return ob


def main():
    objs, rig = build()
    out = []
    set_pose(rig, *seated('a'))
    out.append(frozen(objs, 'sit_a'))
    set_pose(rig, *seated('b'))
    out.append(frozen(objs, 'sit_b'))
    set_pose(rig, *H['gait'](0, 0, idle_t=0.6))
    out.append(frozen(objs, 'stand'))
    for k in range(10):
        set_pose(rig, *H['gait'](k / 10 * 2 * math.pi, 0.0))
        out.append(frozen(objs, 'walk%d' % k))
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, 'crowd.glb')
    bpy.ops.object.select_all(action='DESELECT')
    for o in out:
        o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', use_selection=True, export_attributes=False, export_vertex_color='ACTIVE',
        export_apply=True, export_yup=True, export_normals=True, export_tangents=False, export_materials='EXPORT',
        export_animations=False, export_skins=False, export_morph=False, export_cameras=False, export_lights=False,
        export_extras=False)
    print('exported', path, os.path.getsize(path) // 1024, 'KB')


main()
