"""街の質感を 1024px の PNG で作る。出力先は src/assets/tex/。

実行: python3 tools/make_textures.py   （numpy と Pillow が必要）
同じ乱数シードで作るので、何度実行しても同じ絵になる。
"""
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT = os.path.join(os.path.dirname(__file__), '..', 'src', 'assets', 'tex')
N = 1024
rng = np.random.default_rng(20260101)


def fractal_noise(size, octaves=(4, 8, 16, 32, 64), weights=None):
    """値ノイズを重ねた 0..1 の配列。質感のむら作りに使う。"""
    weights = weights or [1.0 / (i + 1) for i in range(len(octaves))]
    acc = np.zeros((size, size))
    for cells, w in zip(octaves, weights):
        grid = rng.random((cells, cells))
        img = Image.fromarray((grid * 255).astype(np.uint8)).resize((size, size), Image.BICUBIC)
        acc += w * (np.asarray(img).astype(float) / 255.0)
    acc -= acc.min()
    return acc / acc.max()


def grain(size, amount):
    """細かい粒（砂・砂利）の配列。-amount..+amount。"""
    return (rng.random((size, size)) - 0.5) * 2 * amount


def to_image(arr_rgb):
    return Image.fromarray(np.clip(arr_rgb, 0, 255).astype(np.uint8), 'RGB')


# --- 写真らしい質感の部品（周期ノイズ・端をまたぐ描画）---
# 1024 px の絵は、貼ったときに継ぎ目が出ないよう、端をまたいで描く（剰余で反対側にも置く）。

def wrap_walk(r, x, y, length, step=4.0, wob=0.12):
    """ひびの点列（ほぼ直線で、少しだけ曲がる）。端で切らず、描くときに端をまたいだ写しも描く。"""
    pts = [(x, y)]
    ang = float(r.uniform(0, 2 * np.pi))
    for _ in range(int(length / step)):
        ang += float(r.normal(0, wob))
        x += step * np.cos(ang)
        y += step * np.sin(ang)
        pts.append((x, y))
    return pts


def wrap_lines(polys, width, S, blur=0.6):
    """点列を結んだ線の 0..1 マスク。端を越えた分は反対側にも描き、継ぎ目を消す。"""
    img = Image.new('L', (S, S), 0)
    d = ImageDraw.Draw(img)
    for pts in polys:
        for ox in (-S, 0, S):
            for oy in (-S, 0, S):
                d.line([(px + ox, py + oy) for px, py in pts], fill=255, width=width)
    m = np.asarray(img.filter(ImageFilter.GaussianBlur(blur))).astype(float) / 255
    return np.clip(m * 1.5, 0, 1)


def wrap_disc(cx, cy, rx, ry, S):
    """楕円までの正規化距離（1 で縁）。端をまたいで続く。"""
    yy, xx = np.mgrid[0:S, 0:S].astype(float)
    dx = (xx - cx + S / 2) % S - S / 2
    dy = (yy - cy + S / 2) % S - S / 2
    return np.sqrt((dx / rx) ** 2 + (dy / ry) ** 2)


def specks(arr, r, count, rmin, rmax, lo, hi):
    """骨材の粒を散らす。lo..hi は明るさの差（負なら暗い粒）。端をまたいで置く。"""
    S = arr.shape[0]
    for _ in range(count):
        y, x = int(r.integers(0, S)), int(r.integers(0, S))
        rr = int(r.integers(rmin, rmax + 1))
        a = float(r.uniform(lo, hi))
        k = np.arange(-rr, rr + 1)
        ky, kx = np.meshgrid(k, k, indexing='ij')
        w = np.clip(1.0 - np.sqrt(ky ** 2 + kx ** 2) / (rr + 0.6), 0, 1)
        arr[np.ix_((y + k) % S, (x + k) % S)] += (a * w)[..., None]


def asphalt_surface(seed, base, tyre, cracks, tars, oil):
    """アスファルトの面。大中小の濃淡（周期ノイズ）、砂粒と骨材、轍（タイヤの通った筋）、
    タールの補修痕、油のしみ、ひび。端がつながる。"""
    r = np.random.default_rng(seed)
    S = N
    yy, xx = np.mgrid[0:S, 0:S].astype(float)
    large = periodic_noise(r, S, S, power=2.8)
    mid = periodic_noise(r, S, S, power=1.7)
    fine = periodic_noise(r, S, S, power=0.9)
    tone = 0.5 * large + 0.33 * mid + 0.17 * fine
    arr = np.array(base, float)[None, None, :] * (0.80 + 0.40 * tone[..., None])
    arr += ((r.random((S, S)) - 0.5) * 16)[..., None]           # 砂の細かいざらつき
    specks(arr, r, 5000, 1, 2, 16, 34)                          # 明るい骨材（小さい）
    specks(arr, r, 2200, 1, 3, -34, -16)                        # 暗い骨材
    specks(arr, r, 240, 3, 5, 20, 40)                           # 白っぽい大きめの石
    if tyre:                                                    # 轍：車線の中の 2 本の筋（磨かれて少し濃い）
        v = yy / S
        trk = np.zeros((S, S))
        for c, w, amt in ((0.27, 0.085, 0.3), (0.62, 0.085, 0.3)):
            dv = np.abs(((v - c + 0.5) % 1.0) - 0.5)
            trk = np.maximum(trk, amt * np.exp(-(dv / w) ** 2 / 2) * np.clip(0.55 + 0.9 * mid, 0, 1))
        arr *= (1 - trk)[..., None]
    for _ in range(tars):                                       # タールの補修痕（縁はぎざぎざ）
        cx, cy = r.uniform(0, S, 2)
        rx = float(r.uniform(18, 70))
        d = wrap_disc(cx, cy, rx, rx * float(r.uniform(0.35, 0.8)), S) + 0.5 * (mid - 0.5) + 0.2 * (fine - 0.5)
        m = np.clip((1 - d) * 5, 0, 1) * float(r.uniform(0.3, 0.45))
        arr = arr * (1 - m[..., None]) + np.array([30, 31, 36], float) * m[..., None]
    for _ in range(oil):                                        # 油のしみ（中が濃く、縁に輪）
        cx, cy = r.uniform(0, S, 2)
        rx = float(r.uniform(25, 60))
        d = wrap_disc(cx, cy, rx, rx * float(r.uniform(0.6, 1.0)), S) + 0.6 * (mid - 0.5) + 0.2 * (fine - 0.5)
        m = np.clip(1 - d, 0, 1) ** 1.2 * float(r.uniform(0.2, 0.32))
        arr *= (1 - m)[..., None]
    polys = [wrap_walk(r, float(r.uniform(0, S)), float(r.uniform(0, S)), float(r.uniform(50, 180)), 6.0)
             for _ in range(cracks)]
    arr *= (1 - 0.35 * wrap_lines(polys, 2, S, blur=1.0))[..., None]   # ひび（細い線、縁を少しぼかす）
    return to_image(arr)


def asphalt():
    """車道のアスファルト（textures.js 用）。轍は入れず、骨材・ひび・タールのむらだけ。"""
    return asphalt_surface(20260101, (58, 61, 67), tyre=False, cracks=16, tars=10, oil=4)


def tile_grid(seed, base, grout, T, crack_p, wear):
    """格子の舗装の面（端がつながる）。タイルごとの色のずれ、表面のむら、砂粒、タイルの中の割れ目、
    目地（幅 4 px。目地の奥は暗く、タイルの縁は磨れて少し白い）。目地の位置は T の倍数で固定。"""
    r = np.random.default_rng(seed)
    S = N
    yy, xx = np.mgrid[0:S, 0:S].astype(float)
    n = S // T
    arr = np.zeros((S, S, 3))
    for j in range(n):
        for i in range(n):                                       # タイルごとに少しだけ明暗・暖かさをずらす
            t = float(r.uniform(-9, 9))
            warm = float(r.uniform(-3, 3))
            arr[j * T:(j + 1) * T, i * T:(i + 1) * T] = np.array(base, float) + np.array([t + warm, t, t - warm])
    large = periodic_noise(r, S, S, power=2.6)
    mid = periodic_noise(r, S, S, power=1.6)
    fine = periodic_noise(r, S, S, power=0.9)
    arr *= (0.88 + 0.12 * large + 0.07 * mid + 0.03 * fine)[..., None]
    arr += ((r.random((S, S)) - 0.5) * 12)[..., None]
    specks(arr, r, 1800, 1, 2, -30, 26)
    polys = []                                                   # 割れ目（タイルの中だけ。目地は越えない）
    for j in range(n):
        for i in range(n):
            if r.random() < crack_p:
                x0 = i * T + r.uniform(0.2, 0.8) * T
                y0 = j * T + r.uniform(0.2, 0.8) * T
                polys.append(wander(r, x0, y0, r.uniform(0.12, 0.3) * T, 3,
                                    (i * T + 4, (i + 1) * T - 4, j * T + 4, (j + 1) * T - 4)))
    arr *= (1 - 0.25 * line_mask((S, S), polys, 2))[..., None]
    dx = np.abs(xx % T)
    dx = np.minimum(dx, T - dx)
    dy = np.abs(yy % T)
    dy = np.minimum(dy, T - dy)
    dg = np.minimum(dx, dy)                                      # 目地までの距離（px）
    ao = np.clip((dg - 2) / 5, 0, 1)                             # 目地の際はわずかに陰
    arr *= (0.8 + 0.2 * ao)[..., None]
    edge = np.exp(-((dg - 5) / 3) ** 2) * wear                  # タイルの縁の磨れ（白っぽい）
    arr = arr * (1 - edge[..., None]) + np.array([226, 222, 212], float) * edge[..., None]
    grout_arr = np.array(grout, float)[None, None, :] * (0.85 + 0.25 * mid[..., None])
    grout_arr *= np.where(dg <= 0.9, 0.82, 1.0)[..., None]       # 目地の奥は暗い
    arr = np.where((dg <= 2)[..., None], grout_arr, arr)
    specks(arr, r, 300, 1, 2, -14, 8)                           # 目地の砂・汚れ
    return arr


def paving():
    # 1024px = 4m。タイル 8×8（50cm角）。目地に汚れ。
    return to_image(tile_grid(20260101, (200, 196, 185), (132, 127, 116), N // 8, 0.2, 0.1))


def tactile():
    # 点字ブロック：黄色い塗膜の地に丸い突起。突起は球の陰影（左上から光）、周りの溝は暗く、塗膜のむらと汚れ。
    r = np.random.default_rng(20260401)
    S = N
    step = S // 16
    rd = step // 3
    mid = periodic_noise(r, S, S, power=1.6)
    fine = periodic_noise(r, S, S, power=0.9)
    paint = np.array([226, 186, 30], float)
    arr = paint[None, None, :] * (0.9 + 0.12 * mid[..., None] + 0.06 * fine[..., None])
    yy, xx = np.mgrid[0:S, 0:S].astype(float)
    for y in range(16):
        for x in range(16):
            cx, cy = x * step + step // 2, y * step + step // 2
            sl = (slice(cy - rd - 6, cy + rd + 7), slice(cx - rd - 6, cx + rd + 7))
            dx = xx[sl] - cx
            dy = yy[sl] - cy
            d2 = (dx / rd) ** 2 + (dy / rd) ** 2
            nz = np.sqrt(np.clip(1 - d2, 0, 1))
            lam = np.clip(-0.45 * dx / rd - 0.55 * dy / rd + 0.7 * nz, 0, 1)
            sh = np.clip(1 - ((dx - 4) / rd) ** 2 - ((dy - 5) / rd) ** 2, 0, 1) ** 0.5 * 0.5
            m = np.clip((1 - d2) * 14, 0, 1)
            dome = np.array([250, 232, 130], float) * (0.45 + 0.6 * lam[..., None])
            under = arr[sl] * (1 - sh[..., None])
            arr[sl] = under * (1 - m[..., None]) + dome * m[..., None]
    arr *= (1 - 0.1 * np.clip(mid - 0.6, 0, 1) * 4)[..., None]   # 汚れの濃いむら
    return to_image(arr)


def kawara(seed, tile_w, row_h, base):
    """瓦（本瓦の重なり）。丸瓦の列を横の断面の陰影（中央が明るく、継ぎの溝が暗い）で描く。
    行は半分ずつずらし、下の縁は重なりの影、上の縁は光る。瓦ごとの明るさのばらつき、
    縦の筋（雨だれ・煤）、苔の斑、白い地衣の粒。端がつながる。"""
    r = np.random.default_rng(seed)
    S = N
    yy, xx = np.mgrid[0:S, 0:S].astype(float)
    nrow, ncol = S // row_h, S // tile_w
    row = np.floor(yy / row_h).astype(int)
    off = (row % 2) * (tile_w // 2)
    col = np.floor((xx - off) / tile_w).astype(int)
    u = ((xx - off) % tile_w) / tile_w
    v = (yy % row_h) / row_h
    tile_t = r.uniform(0.9, 1.1, (nrow, ncol))[row % nrow, col % ncol]
    cyl = 0.6 + 0.4 * np.sqrt(np.clip(1 - (2 * u - 1) ** 2, 0, 1))
    cyl *= 0.6 + 0.4 * np.clip(np.minimum(u, 1 - u) / 0.05, 0, 1)
    ve = 1 - 0.22 * (1 - np.sqrt(np.clip(1 - (2 * u - 1) ** 2, 0, 1)))   # 丸瓦の先の弧（中央ほど長い）
    below = v > ve
    lip = np.where(below, 0.42, 1.0)                                       # 弧の外は影（下の列の陰）
    rim = np.where(~below & (v > ve - 0.06), 0.7 + 0.3 * (ve - v) / 0.06, 1.0)   # 弧の縁は暗く
    top = 1 + 0.12 * np.exp(-(v / 0.04) ** 2)
    shade = cyl * lip * rim * top * tile_t
    shade *= periodic_noise(r, 1, S, power=1.0)[0][None, :] * 0.2 + 0.9   # 縦の筋
    large = periodic_noise(r, S, S, power=2.6)
    mid = periodic_noise(r, S, S, power=1.6)
    fine = periodic_noise(r, S, S, power=0.9)
    shade *= (0.86 + 0.18 * large) * (0.94 + 0.1 * mid) * (0.97 + 0.06 * fine)
    arr = np.array(base, float)[None, None, :] * shade[..., None]
    thr = np.quantile(large, 0.96)                               # 苔（緑がかった暗い斑）
    mm = np.clip((large - thr) / 0.03, 0, 1) * 0.5
    arr = arr * (1 - mm[..., None]) + np.array([74, 92, 60], float) * mm[..., None]
    arr += ((r.random((S, S)) - 0.5) * 10)[..., None]
    specks(arr, r, 320, 1, 2, 30, 55)                            # 白い地衣の粒
    return arr


def roof_tile():
    # 瓦（灰色の丸瓦の列）。色は材質側で掛けるので白黒寄りの中間灰。
    return to_image(kawara(20260103, 128, 64, (120, 120, 120)))


def plaster():
    # 壁のしっくい。こてむらの大小、砂粒、流れ汚れ、細いひび、欠けの斑、足元の黒ずみ。
    r = np.random.default_rng(20260104)
    S = N
    large = periodic_noise(r, S, S, power=2.8)
    mid = periodic_noise(r, S, S, power=1.8)
    fine = periodic_noise(r, S, S, power=0.9)
    base = np.array([226, 220, 206], float)
    arr = base[None, None, :] * (0.90 + 0.07 * large + 0.05 * mid + 0.03 * fine)[..., None]
    arr += ((r.random((S, S)) - 0.5) * 8)[..., None]
    specks(arr, r, 2600, 1, 2, -26, -10)                         # 暗い砂粒
    specks(arr, r, 1200, 1, 2, 8, 18)                            # 明るい粒
    arr *= (1 - 0.06 * np.clip(large - 0.7, 0, 1) * 6)[..., None]   # 薄い汚れの斑
    streak = np.zeros((S, S))
    for _ in range(26):                                          # 縦の流れ汚れ
        x = int(r.integers(0, S))
        L = int(r.integers(S // 5, int(S / 1.2)))
        w = int(r.integers(3, 14))
        fade = np.linspace(0.16, 0.0, L)[:, None]
        streak[0:L, x:x + w] = np.maximum(streak[0:L, x:x + w], fade)
    streak = np.asarray(Image.fromarray((streak * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(4))).astype(float) / 255
    arr *= (1 - 0.8 * streak)[..., None]
    polys = [wander(r, float(r.uniform(40, S - 40)), float(r.uniform(40, S - 40)), float(r.uniform(30, 90)),
                    4, (0, S, 0, S)) for _ in range(5)]
    arr *= (1 - 0.3 * line_mask((S, S), polys, 1))[..., None]    # 細いひび
    for _ in range(10):                                          # 欠けた斑（下地が少し明るく見える）
        cx, cy = r.uniform(0, S, 2)
        m = np.clip((1 - wrap_disc(cx, cy, float(r.uniform(6, 20)), float(r.uniform(4, 14)), S)) * 6, 0, 1)
        blend(arr, m * float(r.uniform(0.2, 0.35)), (236, 232, 220))
    dirt = np.linspace(0.0, 0.18, S)[:, None] ** 2               # 足元の黒ずみ（弱く）
    arr *= (1 - dirt)[..., None]
    return to_image(arr)


def reseed(seed):
    """新しい texture ごとに乱数を組み直す。順番を変えても他の絵が変わらないようにする。"""
    global rng
    rng = np.random.default_rng(seed)


# --- 2階建て店舗兼住宅と商店街の地面（GLB に書き出すための Base Color 画像）---
# 1024px = 1 m。Blender 側は UV が m 単位なので、scale 1 で 1 m に 1 枚。
# 色は docs/reference/specs/shophouse2.md の基準色を sRGB に直した値（Blender の 8bit PNG は sRGB として読む）。

def shophouse_mortar_arr():
    """風化前のクリーム色のモルタル壁（float 配列）。細かい粒、0.25 m ごとの薄い目地、上から流れる汚れ、下 1/3 の黒ずみ。"""
    reseed(20260201)
    base = np.array([220, 210, 186], float)                  # 仕様の (0.86, 0.82, 0.72) 相当
    m = fractal_noise(N, octaves=(6, 24, 96))
    arr = base[None, None, :] * (0.94 + 0.09 * m[..., None])
    arr += grain(N, 5)[..., None]
    # 目地：0.25 m（256px）ごとに、横の薄い線（少し暗く）
    rows = np.arange(N)
    joint = (rows % 256 < 3) | (rows % 256 > 252)
    arr[joint, :, :] *= 0.9
    # 流れ汚れ：サッシの下の線（高さ約 0.25 m）から下へ。下に行くほど薄くなる
    sill = int(N * 0.25)
    streak = np.zeros((N, N))
    for _ in range(34):
        x = int(rng.integers(0, N)); w = int(rng.integers(4, 16))
        L = int(rng.integers(N // 5, int(N * 0.7)))
        fade = np.linspace(0.2, 0.0, L)[:, None] * rng.uniform(0.6, 1.0)
        streak[sill:sill + L, x:x + w] = np.maximum(streak[sill:sill + L, x:x + w], fade)
    streak = np.asarray(Image.fromarray((streak * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(2))).astype(float) / 255
    arr *= (1 - streak)[..., None]
    # 下 1/3 の黒ずみ（足元の汚れ）。0.67 から 1.0 へ、最大 22% 暗く
    dirt = np.clip((np.arange(N) / N - 0.67) / 0.33, 0, 1)[:, None] * 0.22
    arr *= (1 - dirt)[..., None]
    return arr


def weather_mortar(arr, k=1.0):
    """モルタルの風化。0.25 m の 1 枚ごとの色のずれ、サッシの下（0.25 m・0.75 m）から垂れる濃い流れ、
    細いひび、欠けた所（明るい露出と暗い濡れ）。k は風化の濃さ（0 で何もしない）。
    乱数は 20260101 の専用の生成器を使い、風化前の絵の乱数列（20260201）には触らない。"""
    wr = np.random.default_rng(20260101)
    arr = arr.copy()
    # 色のずれ：0.25 m（256 px）の 1 枚ごとに明るさと暖かさを少しずらす。目地の位置は動かさない。
    T = 256
    cells = N // T
    bright = wr.uniform(-0.025, 0.025, (cells, cells)) * k
    warm = wr.uniform(-0.02, 0.02, (cells, cells)) * k
    arr *= np.kron(1 + bright, np.ones((T, T)))[..., None]
    arr[..., 0] *= 1 + np.kron(warm, np.ones((T, T)))
    arr[..., 2] *= 1 - np.kron(warm, np.ones((T, T)))
    # 流れ：サッシの下から下へ。濃く、途切れながら垂れる（0.25 m と 0.75 m の高さ）
    streak = np.zeros((N, N))
    for sill in (int(N * 0.25), int(N * 0.75)):
        for _ in range(8):
            x = int(wr.integers(0, N - 8)); w = int(wr.integers(2, 6))
            L = min(int(wr.integers(N // 10, N // 3)), N - sill)
            fade = np.linspace(0.45, 0.0, L) * float(wr.uniform(0.5, 1.0))
            fade = fade * (0.6 + 0.4 * wr.random(L))            # 途切れ（縦方向にむら）
            streak[sill:sill + L, x:x + w] = np.maximum(streak[sill:sill + L, x:x + w], fade[:, None])
    streak = np.asarray(Image.fromarray((streak * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.5))).astype(float) / 255
    arr *= (1 - k * streak)[..., None]
    # 細いひび（短く、曲がりながら）
    cracks = [wander(wr, float(wr.uniform(40, N - 40)), float(wr.uniform(40, N - 40)),
                     float(wr.uniform(25, 70)), 5, (0, N, 0, N)) for _ in range(30)]
    arr *= (1 - k * 0.4 * line_mask((N, N), cracks, 2))[..., None]
    # 欠けた所：不規則な丸い斑。多くは明るく露出し、少しは暗く濡れる
    for _ in range(18):
        cx, cy = wr.uniform(0, N, 2)
        rad = float(wr.uniform(6, 22))
        ang = np.linspace(0, 2 * np.pi, 11)[:-1]
        rr = rad * wr.uniform(0.6, 1.2, 10)
        poly = [(cx + rr[q] * np.cos(ang[q]), cy + rr[q] * np.sin(ang[q])) for q in range(10)]
        img = Image.new('L', (N, N), 0)
        ImageDraw.Draw(img).polygon(poly, fill=255)
        mk = np.asarray(img.filter(ImageFilter.GaussianBlur(1.2))).astype(float) / 255
        if wr.random() < 0.7:
            blend(arr, mk * float(wr.uniform(0.25, 0.4)) * k, (236, 230, 214))
        else:
            blend(arr, mk * float(wr.uniform(0.2, 0.35)) * k, (150, 140, 122))
    return arr


def shophouse_mortar():
    """風化したクリーム色のモルタル壁（1024 px = 1 m）。風化は weather_mortar を参照。"""
    return to_image(weather_mortar(shophouse_mortar_arr()))


def shophouse_roof():
    """グレーの瓦（重なり）。行の高さ 12.5 cm、瓦の幅 25 cm。瓦ごとに色のばらつき、縁の影、苔、縦の筋。"""
    return to_image(kawara(20260202, 256, 128, (112, 114, 118)))


def street_gravel():
    """商店街の地面：暗い灰色のアスファルトに砂利。風化したむら、油のしみ（黒い大きな円）。1024px = 1 m。"""
    reseed(20260203)
    base = np.array([60, 63, 68], float)
    m = fractal_noise(N, octaves=(4, 16, 64, 128))
    arr = base[None, None, :] * (0.8 + 0.4 * m[..., None])
    arr += grain(N, 10)[..., None]
    im = to_image(arr)
    d = ImageDraw.Draw(im)
    for _ in range(1400):                                    # 砂利：明るい粒と暗い粒
        x, y = rng.integers(0, N, 2)
        r = int(rng.integers(2, 6))
        g = int(rng.choice([34, 44, 56, 70, 90]))
        d.ellipse([x - r, y - r, x + r, y + int(r * 0.7)], fill=(g, g - 2, g - 5))
    im = im.filter(ImageFilter.GaussianBlur(0.5))
    arr = np.asarray(im).astype(float)
    yy, xx = np.mgrid[0:N, 0:N]
    stain = np.zeros((N, N))
    for _ in range(6):                                       # 油のしみ（中心が濃く、縁がぼける）
        cx, cy = rng.integers(0, N, 2); rr = float(rng.uniform(25, 70))
        dist = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2) / rr
        stain = np.maximum(stain, np.clip(1.0 - dist, 0, 1) ** 0.6 * float(rng.uniform(0.5, 0.8)))
    arr = arr * (1 - 0.7 * stain)[..., None]
    arr[..., 2] += 4 * stain                                  # 油のしみは少し青みを帯びた黒
    return to_image(arr)


def shophouse_mortar_tints():
    """モルタルの色違い 2 種（商店街の壁の色のばらつき）。建物ごとに 3 種のどれかを使う（GLB の画像は 3 枚まで）。
    風化前の絵の縦すじは、ぼかした明るさからの差を 0.3 倍にして弱める（「板や段ボール」に見える筋を消す）。
    そのうえで風化を弱め（k=0.6）て掛けるので、流れ・ひび・欠けは残る。
    warm は薄いクリーム寄り、grey は青みのグレー。"""
    base = to_image(shophouse_mortar_arr())
    arr = np.asarray(base).astype(float)
    low = np.asarray(base.filter(ImageFilter.GaussianBlur(24))).astype(float)
    soft = low + (arr - low) * 0.3                           # 細かいすじとむらを 3 割に
    soft = weather_mortar(soft, k=0.6)
    tints = {'warm': (1.02, 0.98, 0.92), 'grey': (0.86, 0.90, 0.96)}
    return {k: to_image(soft * np.array(v)[None, None, :]) for k, v in tints.items()}


# --- 道路・歩道の絵（規則的な斑点と目地を崩す）---
# 周期のあるノイズ（FFT）を使い、絵の端がつながるようにする。
# 既存の絵とは乱数を分けている（global rng を使わない）ので、既存の PNG の中身は変わらない。

def periodic_noise(r, h, w, power=1.6):
    """0..1 のノイズ。端がつながるので、タイルとして貼っても継ぎ目が出ない。"""
    fy = np.fft.fftfreq(h)[:, None]
    fx = np.fft.fftfreq(w)[None, :]
    f = np.sqrt(fx ** 2 + fy ** 2)
    f[0, 0] = 1.0
    spec = (r.standard_normal((h, w)) + 1j * r.standard_normal((h, w))) / f ** power
    spec[0, 0] = 0
    n = np.real(np.fft.ifft2(spec))
    n -= n.min()
    return n / (n.max() + 1e-9)


def blend(arr, mask, colour):
    """mask（0..1）の所に colour を混ぜる。"""
    arr[:] = arr * (1 - mask[..., None]) + np.asarray(colour, float)[None, None, :] * mask[..., None]


def wander(r, x, y, length, step, bounds):
    """曲がりながら進むひびの点列。bounds = (x0, x1, y0, y1) の中に収める。"""
    x0, x1, y0, y1 = bounds
    pts = [(x, y)]
    ang = r.uniform(0, 2 * np.pi)
    for _ in range(int(length / step)):
        ang += r.normal(0, 0.35)
        x = min(max(x + step * np.cos(ang), x0 + 20), x1 - 20)
        y = min(max(y + step * np.sin(ang), y0 + 20), y1 - 20)
        pts.append((x, y))
    return pts


def line_mask(size, polylines, width):
    """点列を結んだ線の 0..1 の mask（size は (幅, 高さ)）。"""
    img = Image.new('L', size, 0)
    d = ImageDraw.Draw(img)
    for pts in polylines:
        d.line(pts, fill=255, width=width)
    m = np.asarray(img.filter(ImageFilter.GaussianBlur(0.7))).astype(float) / 255
    return np.clip(m * 1.6, 0, 1)


def asphalt_road():
    """車道の基本の絵（1024px）。大中小の濃淡、骨材、2 本の轍、タールの補修痕、油、ひび。
    貼るときは 16 × 1.8 回に繰り返す（1 枚は約 7.8 m × 5 m）。端がつながる。"""
    return asphalt_surface(20260301, (60, 63, 68), tyre=True, cracks=26, tars=16, oil=8)


def road_patch():
    """車道の上に重ねる透明な絵（2048 × 608 px = 31 m × 9.2 m、1 m = 66 px）。
    補修の継ぎはぎ（形は不規則）、タイヤの通る筋（縦方向の帯）、細いひび。
    基本の絵とは別の周期（31 m）で貼るので、同じ模様の繰り返しに見えにくい。"""
    r = np.random.default_rng(20260302)
    W, H = 2048, 608
    PX = W / 31.0
    yy, xx = np.mgrid[0:H, 0:W]
    shape = periodic_noise(r, H, W, power=1.2)
    rgb = np.empty((H, W, 3))
    rgb[:] = (60, 62, 66)                  # 透明な所の色（縁の黒ずみを防ぐため、道の色）
    a = np.zeros((H, W))

    def put(alpha, colour):
        better = alpha > a
        rgb[better] = colour
        a[better] = alpha[better]

    for zf, sig, amt in ((0.3, 0.3, 0.3), (0.7, 0.34, 0.26)):   # タイヤの通る筋（車線の中。場所で濃さがむら）
        dy = (yy - zf * H) / (sig * PX)
        put(amt * np.exp(-dy ** 2 / 2) * np.clip(0.2 + 1.5 * shape, 0, 1), (38, 40, 44))
    seams = []                                                   # 補修の継ぎ目（車道を横切る筋、2.5〜5.5 m おき）
    x = r.uniform(0.5, 2.5) * PX
    while x < W:
        ys = np.arange(0, H + 6, 6)
        wob = np.clip(np.cumsum(r.normal(0, 0.5, len(ys))), -6, 6)
        seams.append(list(zip(x + wob, ys)))
        x += r.uniform(2.5, 5.5) * PX
    put(line_mask((W, H), seams, 3) * 0.5, (34, 36, 40))
    put(line_mask((W, H), [[(px + 3, py) for px, py in s] for s in seams], 2) * 0.18, (96, 98, 102))
    for _ in range(9):                                           # 油のしみ（小さく、濃いめ）
        cx, cy = r.uniform(0, W), r.uniform(0, H)
        rx = r.uniform(0.12, 0.35) * PX
        ry = rx * r.uniform(0.5, 0.9)
        dist = np.sqrt(((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2) + 0.5 * (shape - 0.5)
        put(np.clip((1 - dist) * 6, 0, 1) * r.uniform(0.25, 0.4), (30, 32, 36))
    for _ in range(14):                                          # 補修の継ぎはぎ（縁をゆがめる）
        rx = r.uniform(0.35, 1.4) * PX
        ry = rx * r.uniform(0.45, 0.9)
        cx = r.uniform(rx * 1.3, W - rx * 1.3)
        cy = r.uniform(ry * 1.3, H - ry * 1.3)
        dist = np.sqrt(((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2) + 0.4 * (shape - 0.5)
        edge = np.clip((1 - dist) * 10, 0, 1)
        if r.random() < 0.7:
            put(edge * r.uniform(0.45, 0.6), (34, 36, 40))       # 黒いタールの継ぎ
        else:
            put(edge * r.uniform(0.2, 0.3), (84, 86, 90))        # 新しい舗装の継ぎ（薄く）
    cracks = [wander(r, r.uniform(30, W - 30), r.uniform(30, H - 30), r.uniform(0.3, 0.9) * PX, 6,
                     (0, W, 0, H)) for _ in range(12)]
    put(line_mask((W, H), cracks, 2) * 0.45, (40, 42, 46))
    rgba = np.dstack([rgb, a * 255])
    return Image.fromarray(np.clip(rgba, 0, 255).astype(np.uint8), 'RGBA')


def paving_walk():
    """歩道の舗装（1024 px = 4 m、50 cm 角 8 × 8 枚）。目地は真っ直ぐで、等間隔の格子（幅 4 px、奥が暗い）。
    タイルごとの色のずれ、表面のむら、磨耗、割れ目、ガムのしみ、落ち葉。格子線は乱数で動かさない。"""
    arr = tile_grid(20260303, (196, 192, 182), (138, 133, 122), 128, 0.25, 0.14)
    r = np.random.default_rng(20260304)
    S = N
    yy, xx = np.mgrid[0:S, 0:S].astype(float)
    for _ in range(9):                                           # 磨耗の白っぽい所
        cx, cy = r.uniform(60, S - 60, 2)
        rad = r.uniform(18, 50)
        d = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2) / rad
        blend(arr, np.clip(1 - d, 0, 1) ** 1.5 * 0.16, (226, 222, 212))
    for _ in range(6):                                           # ガムのしみ（小さく、少なく）
        cx, cy = r.uniform(60, S - 60, 2)
        rad = r.uniform(10, 22)
        ang = np.linspace(0, 2 * np.pi, 11)[:-1]
        rr = rad * r.uniform(0.7, 1.2, 10)
        poly = [(cx + rr[k] * np.cos(ang[k]), cy + rr[k] * np.sin(ang[k])) for k in range(10)]
        img = Image.new('L', (S, S), 0)
        ImageDraw.Draw(img).polygon(poly, fill=255)
        mk = np.asarray(img.filter(ImageFilter.GaussianBlur(1.5))).astype(float) / 255
        blend(arr, mk * r.uniform(0.5, 0.7), (60, 60, 64))
    for _ in range(14):                                          # 落ち葉（小さく、数枚）
        cx, cy = r.uniform(30, S - 30, 2)
        a = r.uniform(0, np.pi)
        ln = r.uniform(5, 10)
        wd = ln * r.uniform(0.35, 0.5)
        col = [(120, 96, 58), (92, 108, 56), (146, 116, 68), (104, 78, 50)][r.integers(0, 4)]
        t = np.linspace(0, 2 * np.pi, 16)[:-1]
        poly = [(cx + ln * np.cos(k) * np.cos(a) - wd * np.sin(k) * np.sin(a),
                 cy + ln * np.cos(k) * np.sin(a) + wd * np.sin(k) * np.cos(a)) for k in t]
        img = Image.new('L', (S, S), 0)
        ImageDraw.Draw(img).polygon(poly, fill=255)
        mk = np.asarray(img.filter(ImageFilter.GaussianBlur(0.6))).astype(float) / 255
        blend(arr, mk * 0.9, col)
    return to_image(arr)


# --- 商店街の外の地面（住宅地の草地・空き地）---
# 1024px = 8 m。端がつながる周期ノイズなので、8 m ごとに貼っても継ぎ目が出ない。
# 草の濃淡、乾いた黄緑のむら、むき出しの土の斑。砂利は土の上だけに少し散らす。

def yard_ground():
    """草地（大部分は緑）。黄緑の乾いた草の斑が少し、土の斑がごく少し。"""
    r = np.random.default_rng(20260220)
    tone = periodic_noise(r, N, N, power=2.2)            # 大きな濃淡
    patch = periodic_noise(r, N, N, power=1.5)           # 草の密度の斑
    fine = periodic_noise(r, N, N, power=0.8)            # 細かい草のむら
    grass = np.array([82, 117, 56], float)
    dry = np.array([128, 132, 70], float)
    soil = np.array([104, 88, 64], float)
    arr = grass[None, None, :] * (0.80 + 0.30 * tone[..., None])
    arr *= (0.92 + 0.16 * fine)[..., None]
    q_dry, q_soil = np.quantile(patch, 0.80), np.quantile(patch, 0.96)
    dm = np.clip((patch - q_dry) / 0.05, 0, 1) * 0.55    # 乾いた草（緑の中の黄緑）
    arr = arr * (1 - dm[..., None]) + dry * dm[..., None]
    sm = np.clip((patch - q_soil) / 0.02, 0, 1)          # むき出しの土
    arr = arr * (1 - sm[..., None]) + soil * (0.9 + 0.2 * fine)[..., None] * sm[..., None]
    arr += grain(N, 8)[..., None]
    im = to_image(arr).filter(ImageFilter.GaussianBlur(0.4))
    arr = np.asarray(im).astype(float)
    # 砂利：土の上の明るい小石（端がつながるよう、配列の上で作る）
    stones = (r.random((N, N)) > 0.9985) & (sm > 0.3)
    arr[stones] = r.uniform(130, 170, (int(stones.sum()), 1)) * np.array([1.0, 0.98, 0.94])
    return to_image(arr)


def yard_gravel():
    """空き地の砂利（薄い灰色、1024px = 1 m）。小石の大きさと色は少しずつ違う。端がつながる。"""
    r = np.random.default_rng(20260221)
    base = np.array([126, 122, 114], float)
    tone = periodic_noise(r, N, N, power=1.8)
    arr = base[None, None, :] * (0.78 + 0.4 * tone[..., None])
    arr += grain(N, 12)[..., None]
    im = to_image(arr)
    d = ImageDraw.Draw(im)
    for _ in range(2600):                                # 小石（端は反対側にも描いて継ぎ目を消す）
        x, y = int(r.integers(0, N)), int(r.integers(0, N))
        rad = int(r.integers(2, 7))
        g = int(r.choice([82, 98, 116, 146, 168]))
        for dx in (-N, 0, N):
            for dy in (-N, 0, N):
                cx, cy = x + dx, y + dy
                if -rad <= cx < N + rad and -rad <= cy < N + rad:
                    d.ellipse([cx - rad, cy - rad, cx + rad, cy + int(rad * 0.7)], fill=(g, g - 3, g - 8))
    return im.filter(ImageFilter.GaussianBlur(0.4))



def main():
    os.makedirs(OUT, exist_ok=True)
    for name, make in [('asphalt', asphalt), ('paving', paving), ('tactile', tactile),
                       ('roof_tile', roof_tile), ('plaster', plaster),
                       ('shophouse_mortar', shophouse_mortar), ('shophouse_roof', shophouse_roof),
                       ('street_gravel', street_gravel)]:
        path = os.path.join(OUT, name + '.png')
        make().save(path, optimize=True)
        print('wrote', path)
    for key, im in shophouse_mortar_tints().items():
        path = os.path.join(OUT, 'shophouse_mortar_%s.png' % key)
        im.save(path, optimize=True)
        print('wrote', path)
    for name, make in [('asphalt_road', asphalt_road), ('road_patch', road_patch), ('paving_walk', paving_walk)]:
        path = os.path.join(OUT, name + '.png')
        make().save(path, optimize=True)
        print('wrote', path)
    for name, make in [('yard_ground', yard_ground), ('yard_gravel', yard_gravel)]:
        path = os.path.join(OUT, name + '.png')
        make().save(path, optimize=True)
        print('wrote', path)


if __name__ == '__main__':
    main()
