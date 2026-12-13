// 客の要望・文句・口コミ。純粋な計算（rng を引数で受ける）。
// 注文時の味の要望（ない・あり・意味不明なもの）
export const FLAVOR_REQUESTS = [
  { id: 'strong', label: '味濃いめで', salt: 1.6, weight: 4 },
  { id: 'light', label: '味薄めで', salt: 0.6, weight: 4 },
  { id: 'toasty', label: '香ばしく（焦がし気味で）', char: [0.2, 0.45], weight: 2 },
  { id: 'mystery', label: 'なんとなく特別な風味で', weight: 2, unknown: true },
];

export function rollFlavorRequest(rng) {
  if (rng() < 0.6) return null;                       // 6割は要望なし
  const total = FLAVOR_REQUESTS.reduce((s, f) => s + f.weight, 0);
  let r = rng() * total;
  for (const f of FLAVOR_REQUESTS) { r -= f.weight; if (r <= 0) return f; }
  return FLAVOR_REQUESTS[0];
}

// 味の目安は「標準のレシピの塩分」を 1.0 とする比率。要望で目標が変わる
export function saltTarget(request) {
  return request?.salt ?? 1;
}

// 味と焼き加減の要望に対して、この料理が合っているか（0〜100）
export function tasteFit(plate, request) {
  if (!request) return 100;
  if (request.unknown) return 70;                     // 何を求めているか分からないので、どれも中途半端
  if (request.salt) {
    const t = saltTarget(request);
    const diff = Math.abs((plate.saltRatio ?? 1) - t) / t;
    return Math.max(0, Math.round(100 - diff * 100));
  }
  if (request.char) {
    const c = plate.char ?? 0;
    const [lo, hi] = request.char;
    if (c >= lo && c <= hi) return 100;
    const d = c < lo ? lo - c : c - hi;
    return Math.max(0, Math.round(100 - d * 300));
  }
  return 100;
}

// 文句：完璧な料理でも、理由の分からない文句を言う客がいる
export function rollComplaint(rng, { quality, request }) {
  let p = 0.06;                                       // 誰にでも一定の文句
  if (request?.unknown) p += 0.3;                     // 意味不明な要望
  if (quality < 60) p += 0.3;                         // 出来が悪い
  if (quality < 40) p += 0.2;
  return rng() < Math.min(0.9, p);
}

// 口コミを書くか（運）。出来の極端な料理ほど書かれやすい
export function rollReview(rng, { quality, complaint }) {
  const extreme = Math.abs(quality - 50) / 50;         // 0（普通）〜1（極端）
  const p = 0.08 + 0.3 * extreme + (complaint ? 0.1 : 0);
  return rng() < Math.min(0.7, p);
}

export function reviewStars({ quality, complaint }) {
  let s = Math.round(quality / 20);
  if (complaint) s -= 1;
  return Math.max(1, Math.min(5, s));
}

// 口コミの平均（直近 10 件）。口コミがなければ 3
export function averageStars(reviews) {
  const recent = reviews.slice(-10);
  if (!recent.length) return 3;
  return recent.reduce((s, r) => s + r.stars, 0) / recent.length;
}

// 客の来店の多さ（口コミが良いほど増え、悪いほど減る）
export function arrivalFactor(reviews) {
  return Math.max(0.4, Math.min(1.6, 0.4 + averageStars(reviews) * 0.2));
}

// 金払い：口コミが良いと、客が払う額の上限が少し上がる（0.8〜1.2）
export function payFactor(reviews) {
  if (!reviews.length) return 1;
  return Math.max(0.8, Math.min(1.2, 0.8 + averageStars(reviews) * 0.08));
}
