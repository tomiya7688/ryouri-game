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


def main():
    os.makedirs(OUT, exist_ok=True)
    for name, make in [('asphalt', asphalt), ('paving', paving), ('tactile', tactile),
                       ('roof_tile', roof_tile), ('plaster', plaster)]:
        path = os.path.join(OUT, name + '.png')
        make().save(path, optimize=True)
        print('wrote', path)


if __name__ == '__main__':
    main()
