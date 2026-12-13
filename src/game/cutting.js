// 包丁で切る処理（ロジック部分。3D表示は src/cutting3d.js）
// 座標は食材ごとのローカル座標（cm）。X は食材の長さ方向、Z は幅方向。
// 食材は (0,0) の角から (L, W) まで広がる直方体として扱う。

// 食材の大きさ（1個の寸法 cm：長さ・幅・高さ）
export const CUT_ITEMS = {
  '玉ねぎ':   [8, 8, 8],
  'ビーツ':   [8, 8, 8],
  'ジャガイモ': [7, 6, 6],
  'キャベツ': [12, 12, 6],
  'ニンジン': [18, 4, 4],
  'トマト':   [6, 6, 5],
  'ナス':     [20, 6, 6],
  '大根':     [25, 8, 8],
};

// 切り方の目標（ピース1つの寸法 cm。dx=長さ方向, dz=幅方向）
export const SHAPES = {
  '輪切り':   { dx: [0.3, 1.0], dz: 'full', desc: '幅いっぱいに、薄く切る' },
  '千切り':   { dx: [3.0, 6.0], dz: [0.1, 0.35], desc: '細い線状に' },
  'みじん切り': { dx: [0.05, 0.4], dz: [0.05, 0.4], desc: '細かく刻む' },
  '角切り':   { dx: [1.0, 2.0], dz: [1.0, 2.0], desc: '1〜2cmの立方体に' },
};

// 食材 1 個の重さ（g）。体積 × 0.6 g/cm3
export function weightOfWhole(name) {
  const d = CUT_ITEMS[name];
  if (!d) return null;
  return Math.round(d[0] * d[1] * d[2] * 0.6);
}

// 料理の材料の在庫キー（切った後の食材は「名前（切り方）」）
export function prepKey(name, shape) {
  return shape ? `${name}（${shape}）` : name;
}

export class CutSession {
  constructor(name, shape) {
    if (!CUT_ITEMS[name]) throw new Error(`切れない食材: ${name}`);
    if (!SHAPES[shape]) throw new Error(`不明な切り方: ${shape}`);
    const [L, W, H] = CUT_ITEMS[name];
    this.name = name;
    this.shape = shape;
    this.L = L; this.W = W; this.H = H;
    this.xs = [];       // 横切り（幅方向の線）の位置 cm
    this.zs = [];       // 縦切り（長さ方向の線）の位置 cm
    this.strokes = 0;   // 包丁を動かした回数
    this.misses = 0;    // 空振り（食材に当たらなかった）
    this.cuts = 0;      // 有効な切り目の数
  }

  // 1 本の線（ボードの上の座標 a→b。ローカル cm）で切る
  stroke(ax, az, bx, bz) {
    this.strokes += 1;
    const { L, W } = this;
    const dx = bx - ax, dz = bz - az;
    // 食材の範囲と重ならない
    const overlapsBody = Math.max(ax, bx) >= 0 && Math.min(ax, bx) <= L &&
                         Math.max(az, bz) >= 0 && Math.min(az, bz) <= W;
    if (!overlapsBody) { this.misses += 1; return { ok: false, reason: 'miss' }; }

    if (Math.abs(dz) > 2 * Math.abs(dx)) {
      // 幅方向に横切る → 横切り（長さの途中で切る）
      const overlap = Math.min(Math.max(az, bz), W) - Math.max(Math.min(az, bz), 0);
      if (overlap < 0.6 * W) { this.misses += 1; return { ok: false, reason: 'short' }; }
      const x = clamp((ax + bx) / 2, 0.05, L - 0.05);
      if (this.xs.some(p => Math.abs(p - x) < 0.08)) return { ok: false, reason: 'same' };
      this.xs.push(x); this.xs.sort((p, q) => p - q); this.cuts += 1;
      return { ok: true, type: 'cross', pos: x };
    }
    if (Math.abs(dx) > 2 * Math.abs(dz)) {
      // 長さ方向に沿って切る → 縦切り（幅の途中で切る）
      const overlap = Math.min(Math.max(ax, bx), L) - Math.max(Math.min(ax, bx), 0);
      if (overlap < 0.6 * L) { this.misses += 1; return { ok: false, reason: 'short' }; }
      const z = clamp((az + bz) / 2, 0.05, W - 0.05);
      if (this.zs.some(p => Math.abs(p - z) < 0.08)) return { ok: false, reason: 'same' };
      this.zs.push(z); this.zs.sort((p, q) => p - q); this.cuts += 1;
      return { ok: true, type: 'lengthwise', pos: z };
    }
    // 斜めの動きは切れていない
    this.misses += 1;
    return { ok: false, reason: 'diagonal' };
  }

  // 切った後のピース（セルの境界から作る）
  pieces() {
    const xb = [0, ...this.xs, this.L];
    const zb = [0, ...this.zs, this.W];
    const out = [];
    for (let i = 0; i < xb.length - 1; i++) {
      for (let j = 0; j < zb.length - 1; j++) {
        out.push({ x0: xb[i], x1: xb[i + 1], z0: zb[j], z1: zb[j + 1], dx: xb[i + 1] - xb[i], dz: zb[j + 1] - zb[j] });
      }
    }
    return out;
  }

  // 目標の切り方にどれだけ合っているか（体積の割合 0〜1）
  evaluate(shape = this.shape) {
    const t = SHAPES[shape];
    const pieces = this.pieces();
    const total = this.L * this.W;
    let good = 0;
    for (const p of pieces) {
      const okX = inRange(p.dx, t.dx);
      const okZ = t.dz === 'full' ? Math.abs(p.dz - this.W) < 0.01 : inRange(p.dz, t.dz);
      if (okX && okZ) good += p.dx * p.dz;
    }
    const quality = good / total;
    return { quality, pieceCount: pieces.length, avgDx: avg(pieces.map(p => p.dx)), avgDz: avg(pieces.map(p => p.dz)) };
  }
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const inRange = (v, r) => v >= r[0] && v <= r[1];
const avg = a => a.reduce((s, v) => s + v, 0) / a.length;
