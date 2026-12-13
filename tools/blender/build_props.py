"""街路樹と店先の箱・植木鉢を Blender で作り、GLB と当たり判定の JSON を書き出す。

実行: blender -b --factory-startup --python tools/blender/build_props.py -- <出力フォルダ>
座標はゲームと同じ（x 横、y 高さ、z 奥行き）。Blender では Y = -z、Z = y に置く。
"""
import bpy, bmesh, json, math, os, random, sys
from mathutils import Vector

OUT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else '.'
random.seed(7)
bpy.ops.wm.read_factory_settings(use_empty=True)


def bl(x, y, z):
    """ゲームの座標を Blender の座標にする。"""
    return (x, -z, y)


def mat(name, color, rough=0.9):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough
    return m


BARK = mat('bark', (0.33, 0.24, 0.17), 1.0)
POT = mat('pot', (0.6, 0.32, 0.18), 0.9)
SOIL = mat('soil', (0.22, 0.15, 0.09), 1.0)
CRATE = [mat('crate_a', (0.9, 0.62, 0.23)), mat('crate_b', (0.44, 0.68, 0.29)), mat('crate_c', (0.95, 0.95, 0.93)), mat('crate_d', (0.85, 0.42, 0.23))]
LEAVES = [mat(f'leaf{i}', c, 0.95) for i, c in enumerate([(0.31, 0.56, 0.23), (0.36, 0.61, 0.27), (0.25, 0.5, 0.2), (0.42, 0.66, 0.3)])]


def shade_smooth(obj):
    for p in obj.data.polygons:
        p.use_smooth = True


def lumpy_sphere(center, radius, material):
    """頂点をゆがめた球。葉の塊に見えるように、少しずつ位置を散らす。"""
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=radius, location=bl(*center))
    obj = bpy.context.active_object
    bm = bmesh.new(); bm.from_mesh(obj.data)
    for v in bm.verts:
        v.co += Vector((random.uniform(-0.18, 0.18), random.uniform(-0.18, 0.18), random.uniform(-0.18, 0.18))) * radius
    bm.to_mesh(obj.data); bm.free()
    obj.data.materials.append(material)
    shade_smooth(obj)
    return obj


def tree(x, z):
    trunk_h = 2.6
    bpy.ops.mesh.primitive_cone_add(vertices=8, radius1=0.17, radius2=0.1, depth=trunk_h, location=bl(x, trunk_h / 2, z))
    t = bpy.context.active_object
    t.data.materials.append(BARK)
    for _ in range(8):                      # 大小の葉の塊を重ねる
        r = random.uniform(0.5, 0.95)
        c = (x + random.uniform(-0.7, 0.7), 3.3 + random.uniform(-0.2, 0.8), z + random.uniform(-0.7, 0.7))
        lumpy_sphere(c, r, random.choice(LEAVES))


def crate_stack(x, z):
    for i in range(2):
        for j in range(2):
            bpy.ops.mesh.primitive_cube_add(size=1, location=bl(x + i * 0.62 + 0.3, 0.15 + j * 0.31, z))
            b = bpy.context.active_object
            b.scale = (0.6, 0.3, 0.42)
            bpy.ops.object.transform_apply(scale=True)
            b.data.materials.append(random.choice(CRATE))


def planter(x, z):
    """植木鉢：上がすぼまったテラコッタ、縁の帯、土、葉のかたまり（数を増やして密度を出す）。"""
    bpy.ops.mesh.primitive_cone_add(vertices=14, radius1=0.24, radius2=0.18, depth=0.3, location=bl(x, 0.15, z))
    bpy.context.active_object.data.materials.append(POT)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.235, minor_radius=0.022, major_segments=16, minor_segments=6,
                                     location=bl(x, 0.3, z))
    bpy.context.active_object.data.materials.append(POT)
    bpy.ops.mesh.primitive_cylinder_add(vertices=14, radius=0.225, depth=0.02, location=bl(x, 0.29, z))
    bpy.context.active_object.data.materials.append(SOIL)
    for _ in range(7):
        ox, oz = random.uniform(-0.13, 0.13), random.uniform(-0.13, 0.13)
        lumpy_sphere((x + ox, 0.5 + random.uniform(0, 0.2), z + oz), random.uniform(0.13, 0.22), random.choice(LEAVES))


TREE_XS = [-11.5, -4.0, 3.5, 11.0, 18.5]
PLANTERS = [(-9, -2.3), (10, -2.2), (17, -2.2), (-21, -2.3)]
CRATES = [(-13, -3.2), (6, -3.2), (21, -3.2)]

for x in TREE_XS:
    tree(x, 8.4)
for x, z in PLANTERS:
    planter(x, z)
for x, z in CRATES:
    crate_stack(x, z)

os.makedirs(OUT, exist_ok=True)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'street_props.glb'), export_format='GLB', use_selection=False)

# 当たり判定（ゲームの座標）
colliders = []
for x in TREE_XS:
    colliders.append({'minX': x - 0.25, 'maxX': x + 0.25, 'minZ': 8.15, 'maxZ': 8.65})
for x, z in PLANTERS:
    colliders.append({'minX': x - 0.22, 'maxX': x + 0.22, 'minZ': z - 0.22, 'maxZ': z + 0.22})
for x, z in CRATES:
    colliders.append({'minX': x - 0.3, 'maxX': x + 0.92, 'minZ': z - 0.22, 'maxZ': z + 0.22})
with open(os.path.join(OUT, 'street_props.json'), 'w', encoding='utf-8') as f:
    json.dump({'colliders': colliders}, f, ensure_ascii=False, indent=1)
print('exported props:', len(TREE_XS), 'trees', len(PLANTERS), 'planters', len(CRATES), 'crate stacks')
