"""店の厨房の設備（業務用の機器と小物）を Blender で作り、glTF(GLB) に書き出す。

実行: blender -b --factory-startup --python tools/blender/build_kitchen.py -- <出力フォルダ>
出力: kitchen.glb（厨房の設備。当たり判定は含まない）

座標はゲームと同じ（x 横、y 高さ、z 奥行き）。店の中の位置は src/world.js の buildShop と同じ。
  - カウンター（台）: x -5.8..-3.0、z -13.5..-7.5、天板の上の面は y = 1.0（高さと広さは変えない）
  - 天板の上に置く物は、天板から 0.4 m 以内に収める（コンロの五徳 1.10、鍋 1.36、水栓 1.31）
  - 背面の立ち上がり（バックスプラッシュ）だけは奥の縁（z -13.5）に付く
  - 棚（奥の壁）、冷蔵庫（左の壁ぎわ）、レンジフード（y 1.94 以上）、吊り照明（y 2.2 以上）

材質は金属（metallic）と粗さ（roughness）で作る。ステンレスは粗さを下げて、環境の映り込みを出す。
当たり判定（colliders）は、このスクリプトでは作らない。src/world.js の block() のまま。

寸法は全長（min と max）で渡す。角は面取り（bevel）で丸める。
"""
import bpy, bmesh, math, os, sys

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = next((a for a in ARGS if not a.startswith('--')), '.')

bpy.ops.wm.read_factory_settings(use_empty=True)

# ---- 材質（ベース色は線形、metallic と roughness で金属感を決める）----
MATS = {
    #  name          base                    metal  rough  emit               strength  両面
    'steel':       ((0.56, 0.575, 0.60),     1.0,   0.30,  None,              0.0,      False),  # ステンレス（ヘアライン）
    'steel_dark':  ((0.12, 0.125, 0.13),     1.0,   0.42,  None,              0.0,      False),  # 暗い金属（フィルター、バーナーの蓋）
    'chrome':      ((0.82, 0.83, 0.85),      1.0,   0.10,  None,              0.0,      False),  # 鏡面（取っ手、水栓）
    'enamel':      ((0.018, 0.018, 0.022),   0.0,   0.28,  None,              0.0,      False),  # 黒いホーロー（天板のコンロ、操作パネル）
    'iron':        ((0.025, 0.025, 0.025),   0.0,   0.62,  None,              0.0,      False),  # 鋳物の五徳
    'sink':        ((0.10, 0.105, 0.11),     1.0,   0.36,  None,              0.0,      False),  # シンクの底（暗い金属）
    'wood':        ((0.22, 0.12, 0.055),     0.0,   0.52,  None,              0.0,      False),  # 棚の板（濃い木）
    'amber':       ((0.50, 0.19, 0.03),      0.0,   0.07,  None,              0.0,      False),  # 琥珀色のガラス瓶
    'ceramic':     ((0.78, 0.76, 0.70),      0.0,   0.22,  None,              0.0,      False),  # 白い陶器
    'copper':      ((0.72, 0.30, 0.11),      1.0,   0.28,  None,              0.0,      False),  # 銅の鍋
    'shade':       ((0.60, 0.61, 0.63),      1.0,   0.34,  None,              0.0,      True),   # 吊り照明の笠（両面）
    'bulb':        ((1.0, 0.92, 0.72),       0.0,   0.40,  (1.0, 0.86, 0.58), 3.0,      False),  # 電球（発光）
}


def make_material(name, base, metal, rough, emit, strength, two_sided):
    m = bpy.data.materials.new('kitchen_' + name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*base, 1.0)
    b.inputs['Metallic'].default_value = metal
    b.inputs['Roughness'].default_value = rough
    if emit:
        b.inputs['Emission Color'].default_value = (*emit, 1.0)
        b.inputs['Emission Strength'].default_value = strength
    m.use_backface_culling = not two_sided
    return m


MAT = {k: make_material(k, *v) for k, v in MATS.items()}


# ---- 形の部品（ゲームの座標で頂点と面を作る。書き出しで Blender の座標に直す）----
class Geo:
    """材質ごとに頂点と面を集める。面ごとに、滑らかな陰影かどうかを持つ。"""

    def __init__(self):
        self.parts = {}

    def add(self, mat, verts, faces, smooth=False):
        p = self.parts.setdefault(mat, {'v': [], 'f': [], 's': []})
        off = len(p['v'])
        p['v'] += [tuple(v) for v in verts]
        p['f'] += [tuple(i + off for i in f) for f in faces]
        p['s'] += [smooth] * len(faces)


G = Geo()


def rbox(mat, x0, x1, y0, y1, z0, z1, r=0.0, seg=2):
    """面取りした直方体（x0..x1, y0..y1, z0..z1）。r は角の丸みの半径。"""
    xa, xb = sorted([x0, x1]); ya, yb = sorted([y0, y1]); za, zb = sorted([z0, z1])
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    cx, cy, cz = (xa + xb) / 2, (ya + yb) / 2, (za + zb) / 2
    dx, dy, dz = xb - xa, yb - ya, zb - za
    for v in bm.verts:
        v.co = (cx + v.co.x * dx, cy + v.co.y * dy, cz + v.co.z * dz)
    if r > 0:
        r = min(r, 0.45 * min(dx, dy, dz))
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=r, offset_type='OFFSET',
                        segments=seg, profile=0.5, affect='EDGES', clamp_overlap=True)
    bm.verts.index_update()
    verts = [tuple(v.co) for v in bm.verts]
    faces = [tuple(v.index for v in f.verts) for f in bm.faces]
    bm.free()
    G.add(mat, verts, faces, smooth=False)


def lathe(mat, cx, cy, cz, prof, axis='y', seg=28):
    """回転体。prof は (半径, 軸に沿った位置) の列で、軸の根もとから上へ並べる。
    半径 0 の点は中心の 1 点になる（底や蓋）。滑らかな陰影。"""
    verts, rings = [], []

    def P(rad, t, a):
        c, s = math.cos(a), math.sin(a)
        if axis == 'y':
            return (cx + rad * c, cy + t, cz + rad * s)
        if axis == 'z':
            return (cx + rad * c, cy + rad * s, cz + t)
        return (cx + t, cy + rad * c, cz + rad * s)

    for rad, t in prof:
        if rad <= 1e-9:
            rings.append([len(verts)]); verts.append(P(0, t, 0))
        else:
            idx = []
            for j in range(seg):
                idx.append(len(verts)); verts.append(P(rad, t, 2 * math.pi * j / seg))
            rings.append(idx)
    faces = []
    for i in range(len(prof) - 1):
        A, B = rings[i], rings[i + 1]
        if len(A) == 1 and len(B) == 1:
            continue
        if len(A) == 1:
            for j in range(seg):
                faces.append((A[0], B[(j + 1) % seg], B[j]))
        elif len(B) == 1:
            for j in range(seg):
                faces.append((A[j], A[(j + 1) % seg], B[0]))
        else:
            for j in range(seg):
                faces.append((A[j], A[(j + 1) % seg], B[(j + 1) % seg], B[j]))
    G.add(mat, verts, faces, smooth=True)


def _norm(v):
    l = math.sqrt(v[0] ** 2 + v[1] ** 2 + v[2] ** 2)
    return (v[0] / l, v[1] / l, v[2] / l)


def _cross(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def sweep(mat, pts, r, seg=12):
    """折れ線に沿って円の断面を動かした管（取っ手、水栓）。両端にふたをする。"""
    n = len(pts)
    verts, rings = [], []
    for i in range(n):
        p = pts[i]
        a = pts[max(i - 1, 0)]; b = pts[min(i + 1, n - 1)]
        T = _norm((b[0] - a[0], b[1] - a[1], b[2] - a[2]))
        # T にほぼ平行でない軸を選んで、断面の基準にする
        e = min([(1, 0, 0), (0, 1, 0), (0, 0, 1)], key=lambda e: abs(T[0] * e[0] + T[1] * e[1] + T[2] * e[2]))
        N = _norm(_cross(T, e))
        B = _cross(T, N)
        idx = []
        for j in range(seg):
            t = 2 * math.pi * j / seg
            q = [p[k] + r * (math.cos(t) * N[k] + math.sin(t) * B[k]) for k in range(3)]
            idx.append(len(verts)); verts.append(tuple(q))
        rings.append(idx)
    faces = []
    for i in range(n - 1):
        A, Bq = rings[i], rings[i + 1]
        for j in range(seg):
            faces.append((A[j], A[(j + 1) % seg], Bq[(j + 1) % seg], Bq[j]))
    for ring, p, sgn in [(rings[0], pts[0], -1), (rings[-1], pts[-1], 1)]:
        c = len(verts); verts.append(tuple(p))
        for j in range(seg):
            faces.append((ring[j], ring[(j + 1) % seg], c) if sgn > 0 else (ring[(j + 1) % seg], ring[j], c))
    G.add(mat, verts, faces, smooth=True)


def pot_prof(R, H):
    """鍋の断面（外側の底から、口の縁、内側の底まで）。H は外側の高さ。"""
    return [(0, 0), (R - 0.02, 0), (R, 0.012), (R + 0.01, 0.03), (R + 0.01, H - 0.012),
            (R + 0.015, H), (R + 0.004, H + 0.01), (R - 0.01, H - 0.004), (R - 0.01, 0.03), (0, 0.03)]


# ================= 組み立て =================

# ---- カウンターの天板（ステンレス、面取り。シンクの口だけ抜く）----
# 天板の上の面は y = 1.0。範囲は x -5.8..-3.0、z -13.5..-7.5（今の箱と同じ）
TOP_Y0, TOP_Y1 = 0.955, 1.0
rbox('steel', -5.8, -5.42, TOP_Y0, TOP_Y1, -13.5, -7.5, r=0.015)       # 左
rbox('steel', -4.78, -3.0, TOP_Y0, TOP_Y1, -13.5, -7.5, r=0.015)       # 右
rbox('steel', -5.42, -4.78, TOP_Y0, TOP_Y1, -11.45, -7.5, r=0.015)     # 手前（前の縁）
rbox('steel', -5.42, -4.78, TOP_Y0, TOP_Y1, -13.5, -12.85, r=0.015)    # 奥（シンクの後ろ）

# ---- 二槽のシンク（深さ 0.28 m。底は y 0.70）----
SINK_X0, SINK_X1 = -5.42, -4.78
for (z0, z1) in [(-12.85, -12.2), (-12.1, -11.45)]:
    t = 0.012
    rbox('sink', SINK_X0 + 0.01, SINK_X1 - 0.01, 0.70, 0.72, z0 + 0.01, z1 - 0.01, r=0.006)   # 底
    rbox('sink', SINK_X0, SINK_X0 + t, 0.72, TOP_Y1, z0, z1)                                  # 壁（西）
    rbox('sink', SINK_X1 - t, SINK_X1, 0.72, TOP_Y1, z0, z1)                                  # 壁（東）
    rbox('sink', SINK_X0, SINK_X1, 0.72, TOP_Y1, z0, z0 + t)                                  # 壁（奥）
    rbox('sink', SINK_X0, SINK_X1, 0.72, TOP_Y1, z1 - t, z1)                                  # 壁（手前）
    lathe('sink', -5.1, 0.72, (z0 + z1) / 2, [(0, 0), (0.025, 0), (0.028, 0.004), (0.02, 0.008), (0, 0.008)])  # 排水口
rbox('steel', SINK_X0, SINK_X1, 0.70, TOP_Y1, -12.2, -12.1)                                   # 二槽の間の仕切り

# ---- 水栓（奥の縁ぎわ。最も高いところで 1.31。鍋の上には出ない）----
lathe('steel', -5.1, 1.0, -13.2, [(0, 0), (0.03, 0), (0.03, 0.04), (0, 0.04)])              # 根もと
sweep('chrome', [(-5.1, 1.04, -13.2), (-5.1, 1.20, -13.2), (-5.1, 1.28, -13.16), (-5.1, 1.31, -13.05),
                 (-5.1, 1.30, -12.90), (-5.1, 1.25, -12.72), (-5.1, 1.21, -12.62)], 0.016)  # 鵞首（グースネック）
sweep('chrome', [(-5.1, 1.15, -13.2), (-5.19, 1.21, -13.2), (-5.25, 1.22, -13.2)], 0.008)  # レバー

# ---- 背面の立ち上がり（ステンレス、奥の縁に付く）----
rbox('steel', -5.8, -3.0, TOP_Y1, 1.4, -13.5, -13.46, r=0.01)

# ---- 台の脚、横桟、下棚（開いた台。下に中段の棚）----
for (x0, z0) in [(-5.77, -13.47), (-3.08, -13.47), (-5.77, -7.58), (-3.08, -7.58)]:
    rbox('steel', x0, x0 + 0.05, 0.02, TOP_Y0, z0, z0 + 0.05, r=0.006)            # 脚
    rbox('enamel', x0 - 0.008, x0 + 0.058, 0.0, 0.02, z0 - 0.008, z0 + 0.058, r=0.004)  # 足（調整できる足の底）
rbox('steel', -5.72, -3.08, 0.87, TOP_Y0, -7.58, -7.53, r=0.004)    # 手前の横桟
rbox('steel', -5.72, -3.08, 0.87, TOP_Y0, -13.47, -13.42, r=0.004)  # 奥の横桟
rbox('steel', -5.77, -5.72, 0.87, TOP_Y0, -13.47, -7.53, r=0.004)   # 左の横桟
rbox('steel', -3.13, -3.08, 0.87, TOP_Y0, -13.47, -7.53, r=0.004)   # 右の横桟
rbox('steel', -5.80, -5.77, 0.10, 0.87, -13.47, -7.53, r=0.006)    # 左の側板（台の下は開けて、下棚が見える）
rbox('steel', -3.05, -3.02, 0.10, 0.87, -13.47, -7.53, r=0.006)    # 右の側板
rbox('steel', -5.72, -3.08, 0.10, 0.87, -13.47, -13.44, r=0.006)   # 奥の背板
rbox('enamel', -5.70, -3.10, 0.02, 0.10, -7.56, -7.53, r=0.004)    # 手前の巾木（黒い幕板）
rbox('steel', -5.745, -3.055, 0.18, 0.20, -13.445, -7.555, r=0.004)  # 下棚（中段の板）

# ---- ガスレンジ（台の手前の真ん中。コンロは天板の中、オーブンは台の下）----
RF = -7.5                                                              # 台の手前の面
rbox('steel', -4.95, -4.05, 0.25, 0.86, -8.8, RF - 0.03, r=0.008)    # オーブンの箱
rbox('enamel', -4.93, -4.07, 0.22, 0.62, RF - 0.03, RF, r=0.006)      # オーブンの扉（黒い覗き窓）
rbox('chrome', -4.85, -4.82, 0.645, 0.675, RF, RF + 0.02, r=0.002)    # 取っ手の支柱
rbox('chrome', -4.18, -4.15, 0.645, 0.675, RF, RF + 0.02, r=0.002)
sweep('chrome', [(-4.85, 0.66, RF + 0.022), (-4.5, 0.66, RF + 0.022), (-4.15, 0.66, RF + 0.022)], 0.011, seg=10)
rbox('enamel', -4.95, -4.05, 0.68, 0.86, RF - 0.03, RF, r=0.004)     # 操作パネル
for kx in [-4.8, -4.6, -4.4, -4.2]:                                    # 四つのつまみ（パネルの手前）
    lathe('steel_dark', kx, 0.77, RF, [(0, 0), (0.03, 0), (0.034, 0.005), (0.034, 0.02), (0.028, 0.03), (0, 0.032)], axis='z', seg=20)
# コンロの天板（黒いホーロー）
rbox('enamel', -4.95, -4.05, 1.0, 1.02, -10.2, -8.8, r=0.01)
for bx in [-4.7, -4.3]:                                                # 四つのバーナー（蓋とリング）
    for bz in [-9.85, -9.15]:
        lathe('steel_dark', bx, 1.02, bz, [(0, 0), (0.068, 0), (0.075, 0.012), (0.07, 0.02), (0.05, 0.024), (0, 0.024)], seg=24)
# 五徳（鋳物。y 1.07..1.10 に収める）
for zc in [-10.1, -9.5, -8.9]:
    rbox('iron', -4.92, -4.08, 1.07, 1.10, zc - 0.012, zc + 0.012, r=0.004)
for xc in [-4.92, -4.5, -4.08]:
    rbox('iron', xc - 0.012, xc + 0.012, 1.07, 1.10, -10.12, -8.88, r=0.004)
# 鍋（五徳の上。口の高さ 1.36）
lathe('steel', -4.5, 1.10, -9.5, pot_prof(0.32, 0.25))
sweep('steel', [(-4.82, 1.27, -9.5), (-4.88, 1.31, -9.5), (-4.93, 1.30, -9.5)], 0.011, seg=10)
sweep('steel', [(-4.18, 1.27, -9.5), (-4.12, 1.31, -9.5), (-4.07, 1.30, -9.5)], 0.011, seg=10)

# ---- レンジフード（コンロの真上。下端 1.94、煙突は天井まで）----
HX0, HX1, HZ0, HZ1 = -5.15, -3.85, -10.2, -8.8
rbox('steel', HX0, HX1, 2.12, 2.24, HZ0, HZ1, r=0.03)                    # 本体（上）
rbox('steel', HX0, HX0 + 0.03, 1.94, 2.12, HZ0, HZ1, r=0.006)            # 側壁（西）
rbox('steel', HX1 - 0.03, HX1, 1.94, 2.12, HZ0, HZ1, r=0.006)            # 側壁（東）
rbox('steel', HX0, HX1, 1.94, 2.12, HZ0, HZ0 + 0.03, r=0.006)            # 側壁（奥）
rbox('steel', HX0, HX1, 1.94, 2.12, HZ1 - 0.03, HZ1, r=0.006)            # 側壁（手前）
for k in range(8):                                                       # グリースフィルターの桟
    zc = -10.05 + 0.157 * k
    rbox('steel_dark', HX0 + 0.03, HX1 - 0.03, 1.92, 1.95, zc - 0.012, zc + 0.012, r=0.002)
rbox('steel', -4.75, -4.25, 2.24, 3.0, -9.75, -9.25, r=0.01)            # 煙突（ダクト）
rbox('steel', -4.85, -4.15, 2.92, 3.0, -9.85, -9.15, r=0.01)            # 天井の取り付け板

# ---- 業務用冷蔵庫（左の壁ぎわ、入口寄り。扉は x 方向の面（部屋側）に付く）----
rbox('steel', -5.95, -5.2, 0.10, 1.90, -5.75, -4.4, r=0.02)            # 箱
rbox('enamel', -5.9, -5.25, 0.0, 0.10, -5.7, -4.45, r=0.004)           # 台座（一段下げた黒い底）
rbox('steel', -5.2, -5.17, 0.98, 1.86, -5.72, -4.42, r=0.008)          # 上の扉
rbox('steel', -5.2, -5.17, 0.12, 0.94, -5.72, -4.42, r=0.008)          # 下の扉
rbox('chrome', -5.17, -5.13, 1.30, 1.75, -4.62, -4.58, r=0.006)         # 上の扉の取っ手
rbox('chrome', -5.17, -5.13, 0.30, 0.72, -4.62, -4.58, r=0.006)         # 下の扉の取っ手
rbox('enamel', -5.18, -5.17, 1.60, 1.68, -5.3, -5.0, r=0.002)          # 温度の表示

# ---- 奥の壁の棚（2 段）と、鍋・瓶・フライパン ----
SZ0, SZ1 = -13.98, -13.5                                    # 棚の奥行き 0.48（鍋が入る深さ）
for y in [1.75, 2.30]:
    rbox('wood', -5.8, -2.2, y, y + 0.04, SZ0, SZ1, r=0.004)           # 棚板
    for xc in [-5.5, -2.9]:
        rbox('steel_dark', xc - 0.012, xc + 0.012, y - 0.10, y, -13.62, -13.58, r=0.002)  # 棚受け（前の縁）
# 下の段：琥珀色の瓶と白い容器
for x in [-5.5, -5.2, -4.9, -4.6]:
    lathe('amber', x, 1.79, -13.8, [(0, 0), (0.058, 0), (0.064, 0.01), (0.064, 0.17), (0.056, 0.19), (0.04, 0.2), (0, 0.2)])
    lathe('steel', x, 1.99, -13.8, [(0, 0), (0.05, 0), (0.05, 0.03), (0, 0.03)])
for x in [-4.3, -3.9, -3.5]:
    lathe('ceramic', x, 1.79, -13.8, [(0, 0), (0.055, 0), (0.058, 0.01), (0.058, 0.15), (0.04, 0.16), (0, 0.16)])
    lathe('steel', x, 1.95, -13.8, [(0, 0), (0.06, 0), (0.06, 0.02), (0, 0.02)])
# 上の段：重ねた鍋（ステンレスと銅）
lathe('steel', -5.35, 2.34, -13.74, pot_prof(0.17, 0.24))
lathe('steel', -4.85, 2.34, -13.74, pot_prof(0.14, 0.20))
lathe('copper', -4.3, 2.34, -13.74, pot_prof(0.12, 0.20))
# 重ねたフライパン（三枚。取っ手は x 方向に出す）
for k in range(3):
    y = 2.34 + 0.06 * k
    lathe('enamel', -2.9, y, -13.74, [(0, 0), (0.14, 0), (0.15, 0.008), (0.2, 0.05), (0.205, 0.055),
                                     (0.19, 0.058), (0.16, 0.035), (0.125, 0.02), (0, 0.02)])
    sweep('steel_dark', [(-2.9 + 0.18, y + 0.02, -13.74), (-2.9 + 0.27, y + 0.025, -13.74), (-2.9 + 0.33, y + 0.02, -13.74)], 0.011, seg=8)

# ---- 天井から吊る照明（客の動線の上、台の上。笠の下端は 2.22）----
for z in [-11.0, -8.0]:
    x = -3.4
    rbox('enamel', x - 0.006, x + 0.006, 2.42, 2.97, z - 0.006, z + 0.006, r=0.002)   # 吊り線
    lathe('steel', x, 2.97, z, [(0, 0), (0.06, 0), (0.06, 0.03), (0, 0.03)])            # 天井の座
    lathe('shade', x, 2.22, z, [(0.2, 0.0), (0.2, 0.01), (0.12, 0.15), (0.04, 0.2), (0, 0.2)], seg=32)  # 笠
    lathe('bulb', x, 2.12, z, [(0, 0), (0.035, 0), (0.045, 0.02), (0.045, 0.05), (0.03, 0.075), (0, 0.08)], seg=20)  # 電球


# ================= 書き出し =================

def bl(p):
    """ゲームの座標 (x, y, z) を Blender の座標 (x, -z, y) に直す。glTF 書き出しで元に戻る。"""
    return (p[0], -p[2], p[1])


def recalc(me):
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(me); bm.free()


for name, p in G.parts.items():
    me = bpy.data.meshes.new('kitchen_' + name)
    me.from_pydata([bl(v) for v in p['v']], [], p['f'])
    me.update()
    for poly, s in zip(me.polygons, p['s']):
        poly.use_smooth = s
    recalc(me)
    me.materials.append(MAT[name])
    obj = bpy.data.objects.new('kitchen_' + name, me)
    bpy.context.collection.objects.link(obj)

# 確認：天板の上（x -5.8..-3.0、z -13.5..-7.5）に、天板より高く出ているものの最も高い点
top_max = {}
for name, p in G.parts.items():
    for v in p['v']:
        if -5.8 <= v[0] <= -3.0 and -13.5 <= v[2] <= -7.5 and TOP_Y1 + 1e-6 < v[1] <= 1.9:
            top_max[name] = max(top_max.get(name, 0.0), v[1])
print('counter-top (y 1.0..1.9, under the hood): highest point by material:', {k: round(v, 3) for k, v in top_max.items()})
allv = [v for p in G.parts.values() for v in p['v']]
print('bounds (game coords): x %.2f..%.2f  y %.2f..%.2f  z %.2f..%.2f' % (
    min(v[0] for v in allv), max(v[0] for v in allv), min(v[1] for v in allv), max(v[1] for v in allv),
    min(v[2] for v in allv), max(v[2] for v in allv)))
print('parts:', len(G.parts), 'materials,', sum(len(p['f']) for p in G.parts.values()), 'faces')

os.makedirs(OUT, exist_ok=True)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'kitchen.glb'), export_format='GLB',
                          use_selection=False, export_yup=True, export_apply=True)
print('exported', os.path.join(OUT, 'kitchen.glb'))
