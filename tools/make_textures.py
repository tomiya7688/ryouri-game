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


def asphalt():
    base = np.array([58, 61, 67], float)
    m = fractal_noise(N)
    img = base[None, None, :] * (0.82 + 0.36 * m[..., None])
    img += grain(N, 14)[..., None]
    im = to_image(img)
    d = ImageDraw.Draw(im)
    for _ in range(9):                                   # タールの補修痕
        x, y = rng.integers(0, N, 2)
        w, h = rng.integers(40, 150), rng.integers(12, 40)
        d.ellipse([x, y, x + w, y + h], fill=(28, 30, 33))
    im = im.filter(ImageFilter.GaussianBlur(0.6))
    d = ImageDraw.Draw(im)
    d.line([(0, rng.integers(0, N)), (N, rng.integers(0, N))], fill=(34, 36, 40), width=3)   # 継ぎ目
    d.line([(rng.integers(0, N), 0), (rng.integers(0, N), N)], fill=(34, 36, 40), width=3)
    return im


def paving():
    # 1024px = 4m。タイル 8×8（50cm角）。目地に汚れ。
    im = Image.new('RGB', (N, N), (200, 196, 185))
    s = N // 8
    d = ImageDraw.Draw(im)
    for i in range(8):
        for j in range(8):
            t = int(rng.integers(-9, 9))
            d.rectangle([i * s + 2, j * s + 2, i * s + s - 2, j * s + s - 2], fill=(200 + t, 196 + t, 185 + t))
    arr = np.asarray(im).astype(float)
    m = fractal_noise(N, octaves=(8, 32, 128))
    arr *= (0.9 + 0.18 * m)[..., None]
    arr += grain(N, 10)[..., None]
    im = to_image(arr)
    d = ImageDraw.Draw(im)
    for i in range(9):                                   # 目地（少し暗く、汚れ）
        d.line([(i * s, 0), (i * s, N)], fill=(132, 127, 116), width=3)
        d.line([(0, i * s), (N, i * s)], fill=(132, 127, 116), width=3)
    return im


def tactile():
    # 点字ブロック：黄色の地に丸い突起。1024px を 1m とみなす想定。
    im = Image.new('RGB', (N, N), (232, 195, 38))
    d = ImageDraw.Draw(im)
    step = N // 16
    for y in range(16):
        for x in range(16):
            cx, cy = x * step + step // 2, y * step + step // 2
            r = step // 3
            d.ellipse([cx - r + 3, cy - r + 4, cx + r + 3, cy + r + 4], fill=(150, 115, 15))
            d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(255, 240, 150))
    return im


def roof_tile():
    # 瓦（灰色の丸瓦の列）。色は材質側で掛けるので白黒寄りの中間灰。
    im = Image.new('RGB', (N, N), (120, 120, 120))
    d = ImageDraw.Draw(im)
    row_h, tile_w = 64, 128
    for r, y in enumerate(range(0, N + row_h, row_h)):
        off = (r % 2) * tile_w // 2
        for x in range(-tile_w, N + tile_w, tile_w):
            shade = 150 if r % 2 else 110
            d.pieslice([x + off, y - row_h, x + off + tile_w, y + row_h], 0, 180, fill=(shade, shade, shade))
            d.pieslice([x + off + 8, y - row_h + 8, x + off + tile_w - 8, y + row_h - 8], 0, 180, fill=(shade + 25, shade + 25, shade + 25))
    arr = np.asarray(im).astype(float)
    m = fractal_noise(N, octaves=(8, 32, 96))
    arr *= (0.8 + 0.35 * m)[..., None]
    arr += grain(N, 9)[..., None]
    return to_image(arr)


def plaster():
    # 壁のしっくい。ざらつき、上からの流れ汚れ、足元の黒ずみ。
    base = np.array([226, 220, 206], float)
    m = fractal_noise(N, octaves=(6, 24, 96, 256))
    arr = base[None, None, :] * (0.93 + 0.1 * m[..., None])
    arr += grain(N, 6)[..., None]
    streak = np.zeros((N, N))
    for _ in range(26):                                  # 縦の流れ汚れ
        x = int(rng.integers(0, N)); L = int(rng.integers(N // 5, N // 1.2))
        w = int(rng.integers(3, 14))
        fade = np.linspace(0.16, 0.0, L)[:, None]
        streak[0:L, x:x + w] = np.maximum(streak[0:L, x:x + w], fade)
    arr *= (1 - streak)[..., None]
    dirt = np.linspace(0.0, 0.25, N)[:, None] ** 2
    arr *= (1 - dirt)[..., None]
    return to_image(arr)


def reseed(seed):
    """新しい texture ごとに乱数を組み直す。順番を変えても他の絵が変わらないようにする。"""
    global rng
    rng = np.random.default_rng(seed)


# --- 2階建て店舗兼住宅と商店街の地面（GLB に書き出すための Base Color 画像）---
# 1024px = 1 m。Blender 側は UV が m 単位なので、scale 1 で 1 m に 1 枚。
# 色は docs/reference/specs/shophouse2.md の基準色を sRGB に直した値（Blender の 8bit PNG は sRGB として読む）。

def shophouse_mortar():
    """クリーム色のモルタル壁。細かい粒、0.25 m ごとの薄い目地、上から流れる汚れ、下 1/3 の黒ずみ。"""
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
    return to_image(arr)


def shophouse_roof():
    """グレーの瓦（重なり）。行の高さ 12.5 cm、瓦の幅 25 cm。瓦ごとに色のばらつき、下の縁に影。"""
    reseed(20260202)
    im = Image.new('RGB', (N, N), (100, 102, 106))
    d = ImageDraw.Draw(im)
    row_h, tile_w = 128, 256
    for r in range(N // row_h + 2):
        y = r * row_h - row_h
        off = (r % 2) * tile_w // 2
        for x in range(-tile_w, N + tile_w, tile_w):
            t = float(rng.uniform(0.9, 1.1))                  # 瓦ごとの明るさ
            c = np.array([112, 114, 118], float) * t
            c = tuple(int(v) for v in np.clip(c, 0, 255))
            x0 = x + off
            d.rounded_rectangle([x0 + 3, y, x0 + tile_w - 3, y + row_h + 14], radius=18, fill=c)
            d.line([(x0 + 10, y + 6), (x0 + tile_w - 10, y + 6)], fill=tuple(min(255, v + 18) for v in c), width=3)
            d.line([(x0 + 6, y + row_h + 8), (x0 + tile_w - 6, y + row_h + 8)], fill=tuple(int(v * 0.55) for v in c), width=5)
    arr = np.asarray(im).astype(float)
    m = fractal_noise(N, octaves=(8, 32, 96))
    arr *= (0.86 + 0.26 * m)[..., None]
    arr += grain(N, 6)[..., None]
    return to_image(arr)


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


def shophouse_mortar_tints(base_im):
    """モルタルの色違い 2 種（商店街の壁の色のばらつき）。建物ごとに 3 種のどれかを使う（GLB の画像は 3 枚まで）。
    元の絵の縦すじ（流れ汚れ）は、ぼかした明るさからの差を 0.3 倍にして弱める。
    これで「板や段ボール」に見える縦の筋が消え、塗装したモルタルの一様な面に近づく。
    warm は薄いクリーム寄り、grey は青みのグレー。"""
    base = base_im.convert('RGB')
    arr = np.asarray(base).astype(float)
    low = np.asarray(base.filter(ImageFilter.GaussianBlur(24))).astype(float)
    soft = low + (arr - low) * 0.3                           # 細かいすじとむらを 3 割に
    tints = {'warm': (1.02, 0.98, 0.92), 'grey': (0.86, 0.90, 0.96)}
    return {k: to_image(soft * np.array(v)[None, None, :]) for k, v in tints.items()}


def main():
    os.makedirs(OUT, exist_ok=True)
    for name, make in [('asphalt', asphalt), ('paving', paving), ('tactile', tactile),
                       ('roof_tile', roof_tile), ('plaster', plaster),
                       ('shophouse_mortar', shophouse_mortar), ('shophouse_roof', shophouse_roof),
                       ('street_gravel', street_gravel)]:
        path = os.path.join(OUT, name + '.png')
        make().save(path, optimize=True)
        print('wrote', path)
    for key, im in shophouse_mortar_tints(shophouse_mortar()).items():
        path = os.path.join(OUT, 'shophouse_mortar_%s.png' % key)
        im.save(path, optimize=True)
        print('wrote', path)


if __name__ == '__main__':
    main()
