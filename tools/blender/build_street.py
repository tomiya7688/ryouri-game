"""商店街の建物を Blender で作り、glTF(GLB) と当たり判定の JSON を書き出す。

実行: blender -b --python tools/blender/build_street.py -- <出力フォルダ>
座標はゲームと同じ（x 横、y 高さ、z 奥行き）。Blender 内では Blender の Y = -z、Z = y に置く。
書き出し後、glTF で y 上・z 奥行きに戻る。
"""
import bpy, bmesh, json, math, os, random, sys

OUT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else '.'
TEX = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'src', 'assets', 'tex')
random.seed(20260101)

bpy.ops.wm.read_factory_settings(use_empty=True)


def mat(name, color, rough=0.8, metal=0.0, image=None, scale=(1, 1)):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    if image:
        tex = m.node_tree.nodes.new('ShaderNodeTexImage')
        tex.image = bpy.data.images.load(os.path.join(TEX, image))
        mapping = m.node_tree.nodes.new('ShaderNodeMapping')
        mapping.inputs['Scale'].default_value = (scale[0], scale[1], 1)
        coord = m.node_tree.nodes.new('ShaderNodeTexCoord')
        m.node_tree.links.new(coord.outputs['UV'], mapping.inputs['Vector'])
        m.node_tree.links.new(mapping.outputs['Vector'], tex.inputs['Vector'])
        m.node_tree.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    else:
        bsdf.inputs['Base Color'].default_value = (*color, 1)
    return m


MATS = {
    'plaster': mat('plaster', (0.9, 0.87, 0.8), 0.9, image='plaster.png', scale=(0.25, 0.25)),
    'glass': mat('glass', (0.12, 0.17, 0.22), 0.08, 0.4),
    'frame': mat('frame', (0.88, 0.86, 0.82), 0.6),
    'wood': mat('wood', (0.33, 0.24, 0.16), 0.85),
    'roof': mat('roof', (0.42, 0.44, 0.46), 0.8, image='roof_tile.png', scale=(0.4, 0.4)),
    'metal': mat('metal', (0.55, 0.57, 0.6), 0.5, 0.6),
    'ac': mat('ac', (0.8, 0.82, 0.84), 0.6),
}
AWNING_COLORS = [(0.7, 0.14, 0.11), (0.12, 0.36, 0.55), (0.18, 0.49, 0.18), (0.55, 0.36, 0.1)]
SIGN_COLORS = [(0.7, 0.14, 0.11), (0.12, 0.36, 0.55), (0.18, 0.49, 0.18), (0.55, 0.36, 0.1), (0.23, 0.18, 0.42)]


def box(x0, x1, y0, y1, z0, z1, material, name='part'):
    """ゲームの座標（x, y 高さ, z）で直方体を作る。"""
    bx0, bx1 = sorted([x0, x1]); bz0, bz1 = sorted([y0, y1]); bz_y0, bz_y1 = sorted([z0, z1])
    o = bpy.ops.mesh.primitive_cube_add(size=1)
    obj = bpy.context.active_object
    obj.name = name
    obj.location = ((bx0 + bx1) / 2, -(bz_y0 + bz_y1) / 2, (bz0 + bz1) / 2)
    obj.scale = (bx1 - bx0, bz_y1 - bz_y0, bz1 - bz0)   # 立方体は一辺1なので、寸法がそのまま倍率
    bpy.ops.object.transform_apply(scale=True)
    obj.data.materials.append(material)
    return obj


def building(b, idx):
    x0, z0, w, d, floors, front = b['x0'], b['z0'], b['w'], b['d'], b['floors'], b['front']
    h = floors * 3.3 + 0.6
    s = 1 if front == '+z' else -1
    zf = z0 + d if front == '+z' else z0
    box(x0, x0 + w, 0, h, z0, z0 + d, MATS['plaster'], f'b{idx}_body')
    box(x0 - 0.05, x0 + w + 0.05, h, h + 0.25, z0 - 0.05, z0 + d + 0.05, MATS['roof'], f'b{idx}_roof')
    colour = b['signColor']
    sm = mat(f'sign{idx}', tuple(colour), 0.5)
    awn = random.choice(AWNING_COLORS)
    am = mat(f'awn{idx}', awn, 0.85)
    ground = h * 1.2 / (floors + 0.6)
    # 1階：看板、ガラス戸（奥に引っ込む）、木の腰板、庇
    box(x0 + 0.2, x0 + w - 0.2, ground + 0.1, ground + 0.75, zf + s * 0.05, zf + s * 0.32, sm, f'b{idx}_fascia')
    box(x0 + 0.5, x0 + w - 0.5, 0.6, ground - 0.5, zf - s * 0.08, zf + s * 0.04, MATS['glass'], f'b{idx}_shopglass')
    box(x0 + 0.3, x0 + w - 0.3, 0, 0.6, zf + s * 0.02, zf + s * 0.16, MATS['wood'], f'b{idx}_kick')
    box(x0 + 0.15, x0 + w - 0.15, ground - 0.1, ground + 0.05, zf + s * 0.02, zf + s * 0.9, am, f'b{idx}_awning')
    # 2階以上：窓（枠・奥の窓ガラス・窓台・エアコン）
    cols = max(2, round(w / 2.0)); cw = w / cols
    for f in range(floors - 1):
        ytop = ground + (f + 1) * (h - ground) / (floors - 0.4)
        y0 = ytop + 0.7; y1 = y0 + 1.25
        for c in range(cols):
            wx0 = x0 + c * cw + cw * 0.2; wx1 = wx0 + cw * 0.6
            box(wx0 - 0.08, wx1 + 0.08, y0 - 0.08, y1 + 0.08, zf + s * 0.0, zf + s * 0.12, MATS['frame'], f'b{idx}_frame')
            box(wx0, wx1, y0, y1, zf + s * 0.03, zf + s * 0.1, MATS['glass'], f'b{idx}_glass')
            box(wx0 - 0.15, wx1 + 0.15, y0 - 0.15, y0 - 0.05, zf + s * 0.1, zf + s * 0.3, MATS['frame'], f'b{idx}_sill')
            if random.random() < 0.3:
                box(wx0 + 0.1, wx1 - 0.1, y0 - 0.9, y0 - 0.25, zf + s * 0.1, zf + s * 0.6, MATS['ac'], f'b{idx}_ac')
    # 屋根の縁
    box(x0 - 0.1, x0 + w + 0.1, h - 0.1, h + 0.05, zf + s * 0.0, zf + s * 0.35, MATS['frame'], f'b{idx}_eave')


SIGN_TEXTS = ['食堂', '酒', '薬局', '米穀', '喫茶', '鮮魚', '精肉', '珈琲', '居酒屋', '和菓子',
              'クリーニング', '理髪', '文具', '八百屋', '豆腐', 'そば', 'ラーメン', 'たばこ', '花屋', '書店']


def sign_info(b):
    """看板の文字と色を決める（JS 側で文字を描く）。"""
    c = random.choice(SIGN_COLORS)
    b['sign'] = random.choice(SIGN_TEXTS)
    b['signColor'] = [round(v, 3) for v in c]
    return b


def layout():
    rows = []
    x = 8.0
    while x < 59.5:
        rest = 60 - x; w = rest if rest <= 9 else random.uniform(6, 9)
        rows.append(sign_info({'x0': x, 'z0': -14.5, 'w': w, 'd': 10, 'floors': random.choice([2, 3, 3, 4, 5]), 'front': '+z'})); x += w
    x = -60.0
    while x < 59.5:
        rest = 60 - x; w = rest if rest <= 9 else random.uniform(6, 9)
        rows.append(sign_info({'x0': x, 'z0': 22.4, 'w': w, 'd': 10, 'floors': random.choice([2, 3, 3, 4]), 'front': '-z'})); x += w
    return rows


rows = layout()
for i, b in enumerate(rows):
    building(b, i)

bpy.ops.object.select_all(action='SELECT')
os.makedirs(OUT, exist_ok=True)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'street_buildings.glb'), export_format='GLB', use_selection=False)
with open(os.path.join(OUT, 'street_layout.json'), 'w', encoding='utf-8') as f:
    json.dump(rows, f, ensure_ascii=False, indent=1)
print('exported', len(rows), 'buildings to', OUT)
