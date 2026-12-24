"""駐車車両の GLB を作る（軽自動車、軽トラ、コンパクトハッチバック、小型バン）。

実行: blender -b --factory-startup --python tools/blender/build_cars.py -- <出力フォルダ>
出力: <出力フォルダ>/cars.glb（車 4 種。それぞれ名前の付いた根（空のノード）の下に部品を置く）
  根の名前: kei_car（軽乗用）、kei_truck（軽トラ）、hatch（コンパクトハッチバック）、van（小型バン）

座標はゲームと同じ（x 横、y 高さ、z 奥行き。車の前は +z）。Blender では X = x、Y = -z、Z = y に置く。
各車は、タイヤの接地面の中心を原点にする（y = 0 が地面）。車体の長さは z 方向、幅は x 方向。
車体は「paint」材（金属感 0.25、粗さ 0.32、クリアコート）。色は JS 側（src/city.js）で付け替える。
車体は、断面が角の丸い四角（スーパー楕円）の輪を、前後に並べて張る（ロフト）。
窓は同じ面の一部をガラス材に割り当てる。ホイールアーチは車体の面を抜き、黒い縁取りと内張りで囲む。
"""
import bpy, bmesh, math, os, sys
from mathutils import Vector

OUT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else '.'
bpy.ops.wm.read_factory_settings(use_empty=True)

N = 28          # 車体の断面の分割数（角を丸く見せる）


def bl(x, y, z):
    """ゲームの座標を Blender の座標にする。"""
    return (x, -z, y)


def mat(name, color, rough, metal=0.0, clear=0.0, emit=None, strength=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if clear:
        b.inputs['Coat Weight'].default_value = clear
        b.inputs['Coat Roughness'].default_value = 0.06
    if emit:
        b.inputs['Emission Color'].default_value = (*emit, 1)
        b.inputs['Emission Strength'].default_value = strength
    return m


PAINT = mat('paint', (0.85, 0.85, 0.85), 0.32, metal=0.25, clear=0.7)   # 車体色（JS で上書き）
GLASS = mat('glass', (0.03, 0.05, 0.07), 0.04)
TRIM = mat('trim_black', (0.06, 0.06, 0.07), 0.55)
LINER = mat('liner_black', (0.04, 0.04, 0.045), 0.9)
LINER.use_backface_culling = False
TYRE = mat('tyre_rubber', (0.03, 0.03, 0.035), 0.9)
RIM = mat('rim_alloy', (0.72, 0.73, 0.76), 0.3, metal=1.0)
LAMP_W = mat('lamp_white', (0.95, 0.95, 0.92), 0.12, emit=(1.0, 0.96, 0.85), strength=1.5)
LAMP_R = mat('lamp_red', (0.55, 0.04, 0.03), 0.2, emit=(1.0, 0.1, 0.05), strength=0.8)
PLATE_W = mat('plate_white', (0.93, 0.93, 0.9), 0.45)
PLATE_Y = mat('plate_yellow', (0.98, 0.82, 0.15), 0.45)


# ---- 小さな幾何のヘルパー（ゲームの座標で書く）----

def sub(a, b): return tuple(x - y for x, y in zip(a, b))
def dot(a, b): return sum(x * y for x, y in zip(a, b))
def cross(a, b): return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])
def unit(a):
    l = math.sqrt(dot(a, a)) or 1.0
    return tuple(x / l for x in a)


def add_obj(name, bm, mats, parent):
    bm.normal_update()
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(m)
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    ob.parent = parent
    return ob


def box(name, c, size, m, parent, rx=None):
    """ゲームの座標の中心 c と全長 size（幅 x、高さ y、奥行き z）の箱。rx があれば x 軸まわりに回す。"""
    w, h, d = size
    ca, sa = (math.cos(rx), math.sin(rx)) if rx is not None else (1.0, 0.0)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        lx, ly, lz = v.co.x * w, v.co.y * h, v.co.z * d
        y2, z2 = ly * ca - lz * sa, ly * sa + lz * ca
        v.co = Vector(bl(c[0] + lx, c[1] + y2, c[2] + z2))
    return add_obj(name, bm, [m], parent)


def disc(name, c, radius, depth, m, parent):
    """x 軸の円柱（タイヤ、ホイール）。c は中心、depth は x 方向の厚さ。"""
    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=radius, depth=depth,
                                        location=bl(*c), rotation=(0, math.pi / 2, 0))
    ob = bpy.context.active_object
    ob.name = name
    ob.data.materials.append(m)
    ob.parent = parent
    return ob


def ring(hw, y0, y1, zc, lean, e):
    """断面の輪（角の丸い四角、スーパー楕円）。lean は y 1 m あたりの z のずれ（窓の傾き、ボンネットの傾き）。"""
    cy, hh = (y0 + y1) / 2, (y1 - y0) / 2
    out = []
    for k in range(N):
        t = 2 * math.pi * k / N
        c, s = math.cos(t), math.sin(t)
        x = hw * math.copysign(abs(c) ** e, c)
        y = cy + hh * math.copysign(abs(s) ** e, s)
        out.append((x, y, zc + lean * (y - cy)))
    return out


def loft(name, stations, parent, glass=None, holes=()):
    """断面の輪を前後に並べて面を張る。stations は (z, 半幅, 下端 y, 上端 y, lean, e) の列（後ろから前へ）。
    glass(中心, 外向き法線, 端面か) が真の面はガラス材（材 1）、偽の面は車体色（材 0）。
    holes は (y, z, 半径) の円。x が 0.45 より外で、この円の中の面は張らない（タイヤの穴）。"""
    rings = [ring(hw, y0, y1, zc, lean, e) for zc, hw, y0, y1, lean, e in stations]
    cen = [tuple(sum(p[k] for p in r) / N for k in range(3)) for r in rings]
    bm = bmesh.new()
    V = [[bm.verts.new(bl(*p)) for p in r] for r in rings]
    for i in range(len(rings) - 1):
        for k in range(N):
            k2 = (k + 1) % N
            ids = [(i, k), (i, k2), (i + 1, k2), (i + 1, k)]
            P = [rings[a][b] for a, b in ids]
            c = tuple(sum(p[j] for p in P) / 4 for j in range(3))
            axis = tuple((cen[i][j] + cen[i + 1][j]) / 2 for j in range(3))
            nrm = cross(sub(P[1], P[0]), sub(P[3], P[0]))
            if dot(nrm, sub(c, axis)) < 0:          # 外向きになるよう、頂点の順を逆にする
                ids = ids[::-1]
                nrm = tuple(-x for x in nrm)
            if holes and abs(c[0]) > 0.45 and any((c[1] - yc) ** 2 + (c[2] - zc) ** 2 < R * R for yc, zc, R in holes):
                continue
            f = bm.faces.new([V[a][b] for a, b in ids])
            f.smooth = True
            f.material_index = 1 if (glass and glass(c, unit(nrm), False)) else 0
    for idx, sgn in ((0, -1), (len(rings) - 1, 1)):   # 両端の蓋
        P = rings[idx]
        ids = list(range(N))
        nrm = cross(sub(P[1], P[0]), sub(P[2], P[0]))
        if dot(nrm, (0, 0, sgn)) < 0:
            ids = ids[::-1]
        bm.faces.new([V[idx][k] for k in ids])
        f.material_index = 1 if (glass and glass(cen[idx], (0, 0, sgn), True)) else 0
    return add_obj(name, bm, [PAINT, GLASS], parent)


def arch_band(name, x, cy, cz, R, t, w, parent):
    """ホイールアーチの縁。x の平面で、中心 (cy, cz) の半径 R の上半分に沿う、幅 w、厚さ t の帯。"""
    bm = bmesh.new()
    rings = []
    M = 18
    for i in range(M + 1):
        a = math.pi * i / M
        sy, cz2 = math.sin(a), math.cos(a)
        py, pz = cy + R * sy, cz + R * cz2
        pts = []
        for sx, sh in ((1, 1), (1, -1), (-1, -1), (-1, 1)):
            pts.append(bm.verts.new(bl(x + sx * w / 2, py + sy * sh * t / 2, pz + cz2 * sh * t / 2)))
        rings.append(pts)
    for i in range(M):
        for k in range(4):
            bm.faces.new((rings[i][k], rings[i][(k + 1) % 4], rings[i + 1][(k + 1) % 4], rings[i + 1][k]))
    bm.faces.new(rings[0])
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return add_obj(name, bm, [TRIM], parent)


def empty(name):
    ob = bpy.data.objects.new(name, None)
    ob.empty_display_type = 'PLAIN_AXES'
    bpy.context.collection.objects.link(ob)
    return ob


# ---- 車の部品 ----

def wheel(tag, x, z, rw, root, tw=0.16):
    """タイヤ（円柱）と、両面のリム（銀）、ハブ、5 本のスポーク。x は車の中心からの左右の位置（片側の x）。"""
    disc(tag + '_tyre', (x, rw, z), rw, tw, TYRE, root)
    for s in (-1, 1):
        xf = x + s * (tw / 2 + 0.004)
        disc(tag + '_rim', (xf, rw, z), rw * 0.62, 0.012, RIM, root)
        disc(tag + '_hub', (xf + s * 0.005, rw, z), rw * 0.16, 0.012, TRIM, root)
        for k in range(5):
            a = 2 * math.pi * k / 5 + 0.3
            r0 = rw * 0.3
            box(tag + '_spoke', (xf + s * 0.008, rw + math.cos(a) * r0, z + math.sin(a) * r0),
                (0.012, rw * 0.46, 0.035), RIM, root, rx=a)


def arches(root, hw, rw, zs):
    """ホイールアーチ。車体の面の穴は loft の holes で抜き、ここで縁の帯と内張り（黒い円板）を付ける。"""
    for z in zs:
        for s in (-1, 1):
            arch_band(f'arch_trim', s * (hw + 0.005), rw, z, rw + 0.075, 0.03, 0.05, root)
            liner('arch_liner', s * (hw - 0.22), rw, z, rw + 0.075, root)


def liner(name, x, cy, cz, R, parent):
    """ホイールアーチの内張り（黒い円板）。地面（y = 0）より下へは出さない（下端を y = 0 で切る）。裏からも見えるよう両面材。"""
    bm = bmesh.new()
    M = 28
    c = bm.verts.new(bl(x, cy, cz))
    pts = []
    for i in range(M):
        t = 2 * math.pi * i / M
        pts.append(bm.verts.new(bl(x, max(cy + R * math.sin(t), 0.0), cz + R * math.cos(t))))
    for i in range(M):
        a, b = pts[i], pts[(i + 1) % M]
        bm.faces.new((c, a, b))
    return add_obj(name, bm, [LINER], parent)


def holes_for(rw, zs):
    return [(rw, z, rw + 0.075) for z in zs]


def front_rear(root, hw, zf, zr, y_lamp, x_lamp, y_plate, yellow, y_bumper):
    """前後の灯火（ヘッドライト、尾灯）、ナンバープレート、バンパー。"""
    fp = PLATE_Y if yellow else PLATE_W
    for s in (-1, 1):
        box('headlamp', (s * x_lamp, y_lamp, zf - 0.01), (0.34, 0.085, 0.05), LAMP_W, root)
        box('taillamp', (s * x_lamp, y_lamp + 0.05, zr + 0.01), (0.2, 0.085, 0.05), LAMP_R, root)
    box('plate_front', (0, y_plate, zf + 0.006), (0.33, 0.165, 0.012), fp, root)
    box('plate_rear', (0, y_plate, zr - 0.006), (0.33, 0.165, 0.012), fp, root)
    box('bumper_front', (0, y_bumper, zf - 0.02), (hw * 1.8, 0.11, 0.08), TRIM, root)
    box('bumper_rear', (0, y_bumper, zr + 0.02), (hw * 1.8, 0.11, 0.08), TRIM, root)


def side_details(root, hw, z_handles, y_handle, z_mirror, y_mirror):
    """サイドの下の黒い帯（車体の内側に入れる）、ドアハンドル、ドアミラー（車体色）。"""
    for s in (-1, 1):
        box('skirt', (s * (hw - 0.03), 0.23, 0.0), (0.02, 0.05, 2.6), TRIM, root)
        for z in z_handles:
            box('handle', (s * (hw + 0.003), y_handle, z), (0.012, 0.03, 0.12), TRIM, root)
        box('mirror', (s * (hw + 0.07), y_mirror, z_mirror), (0.13, 0.11, 0.2), PAINT, root)


def band_glass(y_lo, y_hi):
    """窓の帯（y_lo から y_hi の間）。側面と前後の端面（傾いた窓）をガラスにする。"""
    def rule(c, n, cap):
        return y_lo < c[1] < y_hi and (abs(n[0]) > 0.5 or abs(n[2]) > 0.5)
    return rule


# ---- 4 種の車 ----

def kei_car():
    root = empty('kei_car')
    hw, rw, wb = 0.74, 0.28, 2.42
    zs = (wb / 2, -wb / 2)
    lower = [(-1.70, 0.56, 0.24, 0.66, 0, 0.30), (-1.66, 0.70, 0.20, 0.70, 0, 0.28),
             (-1.50, 0.74, 0.17, 0.74, 0, 0.26), (1.50, 0.74, 0.17, 0.74, 0, 0.26),
             (1.66, 0.71, 0.19, 0.72, -0.05, 0.28), (1.70, 0.56, 0.26, 0.66, -0.10, 0.30)]
    cabin = [(-1.30, 0.62, 0.70, 1.56, 0.15, 0.30), (-1.10, 0.66, 0.68, 1.74, 0.05, 0.30),
             (1.00, 0.66, 0.68, 1.74, -0.05, 0.30), (1.25, 0.64, 0.70, 1.55, -0.25, 0.30),
             (1.32, 0.56, 0.74, 1.48, -0.25, 0.30)]
    loft('body', lower, root, holes=holes_for(rw, zs))
    loft('cabin', cabin, root, glass=band_glass(0.84, 1.60))
    arches(root, hw, rw, zs)
    for x in (-(hw - 0.10), hw - 0.10):
        for z in zs:
            wheel('wheel_%+d_%+d' % (x * 10, z * 10), x, z, rw, root)
    front_rear(root, hw, 1.70, -1.70, 0.56, 0.36, 0.42, True, 0.22)
    side_details(root, hw, (0.2, -0.4), 0.92, 1.05, 0.95)
    return root


def kei_truck():
    root = empty('kei_truck')
    hw, rw, wb = 0.74, 0.27, 2.2
    zs = (wb / 2, -wb / 2)
    lower = [(-0.05, 0.72, 0.26, 0.86, 0, 0.26), (0.10, 0.74, 0.20, 0.86, 0, 0.26),
             (1.50, 0.74, 0.20, 0.86, 0, 0.26), (1.66, 0.71, 0.22, 0.78, -0.06, 0.28),
             (1.70, 0.56, 0.28, 0.70, -0.10, 0.30)]
    cabin = [(-0.02, 0.66, 0.80, 1.72, 0.05, 0.30), (0.25, 0.68, 0.82, 1.78, 0.02, 0.30),
             (1.15, 0.68, 0.84, 1.76, -0.22, 0.30), (1.36, 0.62, 0.86, 1.52, -0.28, 0.30),
             (1.44, 0.56, 0.88, 1.40, -0.28, 0.30)]
    loft('cab', lower, root, holes=holes_for(rw, (zs[0],)))
    loft('cabin', cabin, root, glass=band_glass(0.92, 1.62))
    # 荷台：床（黒いライナー）、両側の壁、後ろの扉、前の仕切り（車体色）
    zb0, zb1 = -1.70, -0.05
    zc = (zb0 + zb1) / 2
    box('bed_floor', (0, 0.36, zc), (2 * hw - 0.1, 0.04, zb1 - zb0), TRIM, root)
    for s in (-1, 1):
        box('bed_side', (s * (hw - 0.03), 0.67, zc), (0.04, 0.6, zb1 - zb0), PAINT, root)
    box('tailgate', (0, 0.67, zb0 + 0.02), (2 * hw - 0.06, 0.6, 0.05), PAINT, root)
    box('bed_front', (0, 0.67, zb1 - 0.02), (2 * hw - 0.1, 0.6, 0.05), PAINT, root)
    arches(root, hw, rw, (zs[0], zs[1]))
    for x in (-(hw - 0.10), hw - 0.10):
        for z in zs:
            wheel('wheel_%+d_%+d' % (x * 10, z * 10), x, z, rw, root, tw=0.15)
    front_rear(root, hw, 1.70, zb0, 0.56, 0.36, 0.42, True, 0.22)
    side_details(root, hw, (0.6,), 0.92, 1.0, 1.05)
    return root


def hatch():
    root = empty('hatch')
    hw, rw, wb = 0.845, 0.31, 2.50
    zs = (wb / 2, -wb / 2)
    lower = [(-1.975, 0.70, 0.30, 0.82, 0, 0.26), (-1.92, 0.80, 0.24, 0.84, 0, 0.26),
             (-1.60, 0.84, 0.21, 0.86, 0, 0.26), (1.60, 0.84, 0.21, 0.86, 0, 0.26),
             (1.92, 0.80, 0.24, 0.84, -0.05, 0.26), (1.975, 0.70, 0.30, 0.80, -0.08, 0.28)]
    cabin = [(-1.10, 0.66, 0.80, 1.22, 0.60, 0.30), (-0.85, 0.80, 0.84, 1.46, 0.10, 0.30),
             (0.80, 0.80, 0.84, 1.48, -0.10, 0.30), (1.10, 0.74, 0.86, 1.36, -0.55, 0.30),
             (1.25, 0.62, 0.88, 1.10, -0.30, 0.30)]
    loft('body', lower, root, holes=holes_for(rw, zs))
    loft('cabin', cabin, root, glass=band_glass(0.88, 1.40))
    arches(root, hw, rw, zs)
    for x in (-(hw - 0.10), hw - 0.10):
        for z in zs:
            wheel('wheel_%+d_%+d' % (x * 10, z * 10), x, z, rw, root)
    front_rear(root, hw, 1.975, -1.975, 0.80, 0.55, 0.50, False, 0.26)
    side_details(root, hw, (0.2, -0.45), 1.00, 0.95, 1.02)
    return root


def van():
    root = empty('van')
    hw, rw, wb = 0.845, 0.33, 2.55
    zs = (wb / 2, -wb / 2)
    lower = [(-2.05, 0.80, 0.42, 1.92, 0.0, 0.20), (-1.98, 0.84, 0.30, 1.98, 0.0, 0.20),
             (1.05, 0.84, 0.28, 1.98, 0.0, 0.20), (1.45, 0.84, 0.32, 1.98, -0.05, 0.22),
             (1.80, 0.84, 0.30, 1.62, -0.40, 0.24), (2.00, 0.76, 0.36, 1.10, -0.10, 0.24),
             (2.05, 0.60, 0.42, 0.95, 0.0, 0.28)]

    def van_glass(c, n, cap):
        if cap:
            return abs(c[0]) < 0.4 and 1.05 < c[1] < 1.7 and n[2] < 0    # 後ろの扉の小窓
        if n[2] > 0.35 and 1.25 < c[1] < 1.95 and 1.4 < c[2] < 1.82:    # 前の窓
            return True
        if abs(n[0]) > 0.5 and 0.85 < c[2] < 1.7 and 1.05 < c[1] < 1.65:   # 横の窓
            return True
        if n[2] < -0.5 and abs(c[0]) < 0.4 and 1.05 < c[1] < 1.7:           # 後ろの扉の小窓
            return True
        return False

    loft('body', lower, root, glass=van_glass, holes=holes_for(rw, zs))
    arches(root, hw, rw, zs)
    for x in (-(hw - 0.10), hw - 0.10):
        for z in zs:
            wheel('wheel_%+d_%+d' % (x * 10, z * 10), x, z, rw, root, tw=0.17)
    front_rear(root, hw, 2.05, -2.05, 1.35, 0.55, 0.62, False, 0.40)
    side_details(root, hw, (0.9,), 1.35, 1.2, 1.45)
    return root


ROOTS = [kei_car(), kei_truck(), hatch(), van()]
bpy.context.view_layer.update()

# ---- 確認（寸法、接地、向き、三角形の数）----
for root in ROOTS:
    parts = [o for o in bpy.data.objects if o.parent == root]
    lo = [1e9] * 3
    hi = [-1e9] * 3
    tris = 0
    for o in parts:
        if o.type != 'MESH':
            continue
        for v in o.data.vertices:
            p = o.matrix_world @ v.co
            g = (p.x, p.z, -p.y)        # Blender → ゲーム（x, y, z）
            for k in range(3):
                lo[k] = min(lo[k], g[k])
                hi[k] = max(hi[k], g[k])
        tris += sum(len(p.vertices) - 2 for p in o.data.polygons)
    print('%-10s 長さ %.2f  幅 %.2f  高さ %.2f  最低 y %.3f  最高 y %.2f  三角形 %d' % (
        root.name, hi[2] - lo[2], hi[0] - lo[0], hi[1] - lo[1], lo[1], hi[1], tris))

os.makedirs(OUT, exist_ok=True)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'cars.glb'), export_format='GLB',
                          use_selection=False, export_yup=True, export_apply=True)
print('exported', os.path.join(OUT, 'cars.glb'))
