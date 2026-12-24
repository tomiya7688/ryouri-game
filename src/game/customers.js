// 客の要望・文句・口コミ。純粋な計算（rng を引数で受ける）。
// 要望の種類：
//  - salt（味の濃さ）… 塩分の比で判定（tasteFit）
//  - char（焦げ・燻製）… 焦げの度合いの範囲で判定（tasteFit）
//  - unknown … 何を求めているか分からない（tasteFit は 70）
//  - どれも持たない … 飾りの要望。料理の出来には影響しない（tasteFit は 100）

// 注文時の味の要望（なし以外）。6割は要望なし（rollFlavorRequest）
export const FLAVOR_REQUESTS = [
  // 味の濃さ（salt：標準の塩分を 1.0 とした比）
  { id: 'strong', label: '味濃いめで', salt: 1.6, weight: 4 },
  { id: 'light', label: '味薄めで', salt: 0.6, weight: 4 },
  { id: 'slightly_strong', label: '少しだけ濃いめで', salt: 1.25, weight: 3 },
  { id: 'very_strong', label: '塩気をしっかり効かせて（しょっぱいくらいで）', salt: 2.0, weight: 2 },
  { id: 'slightly_light', label: 'ほんのり薄めで', salt: 0.8, weight: 2 },
  { id: 'almost_unsalted', label: '素材の味だけで（ほぼ無塩で）', salt: 0.3, weight: 1 },
  { id: 'salty_snack', label: 'おつまみっぽい塩辛さで', salt: 1.8, weight: 1 },
  { id: 'bland_hospital', label: '病院食みたいな薄さで', salt: 0.4, weight: 1 },
  // 焦げ・香ばしさ（char：焦げの度合いの範囲）
  { id: 'toasty', label: '香ばしく（焦がし気味で）', char: [0.2, 0.45], weight: 2 },
  { id: 'smoky', label: 'スモーキーに（燻製風に）', char: [0.25, 0.5], weight: 2 },
  { id: 'well_charred', label: '焦げ目をしっかり付けて', char: [0.55, 0.8], weight: 1 },
  { id: 'no_char', label: '焦がさずに仕上げて', char: [0, 0.05], weight: 1 },
  { id: 'tiny_burn', label: 'ほんの少しだけ焦がして', char: [0.08, 0.2], weight: 1 },
  // 意味の分からない風味（unknown：何を求めているか分からない）
  { id: 'mystery', label: 'なんとなく特別な風味で', weight: 2, unknown: true },
  { id: 'nostalgia', label: '昔食べた味を思い出す感じで', weight: 1, unknown: true },
  { id: 'mood', label: '今日の気分っぽい味で', weight: 1, unknown: true },
  { id: 'secret', label: '店主のひみつの味で', weight: 1, unknown: true },
  { id: 'invisible', label: '目に見えない風味で', weight: 1, unknown: true },
  { id: 'dream', label: '夢に出てきた味で', weight: 1, unknown: true },
  { id: 'rainy', label: '雨の日っぽい味で', weight: 1, unknown: true },
  { id: 'season', label: '季節を感じる風味で（でも季節は言わない）', weight: 1, unknown: true },
  { id: 'purple', label: '紫っぽい味で', weight: 1, unknown: true },
  { id: 'sixth_sense', label: '第六感に訴える味で', weight: 1, unknown: true },
  // 飾りの要望（味には影響しない）
  { id: 'colorful', label: '彩りよく、と頼む', weight: 2 },
  { id: 'pretty_plate', label: '器は白でと頼む', weight: 1 },
  { id: 'aroma_only', label: '香りだけ楽しみたいと言う', weight: 1 },
  { id: 'name_sound', label: '料理名の響きが良い感じで', weight: 1 },
  { id: 'sparkle', label: 'キラキラ感のある盛り付けで', weight: 1 },
  { id: 'lucky_color', label: '運気の上がりそうな色合いで', weight: 1 },
  { id: 'chopstick', label: '箸休めが欲しいと言う', weight: 1 },
  { id: 'gentle_hello', label: '「いつもの感じで」とだけ言う', weight: 1 },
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
  let p = 0.1;                                        // 誰にでも一定の文句（理由の分からないものも含む）
  if (request?.unknown) p += 0.3;                     // 意味不明な要望
  if (request && request.salt === undefined && request.char === undefined && !request.unknown) p += 0.03; // 飾りの要望にも文句を言う人がいる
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

// ----- 文章（rng で選ぶ。ctx に無い情報は使わない） -----

const pick = (rng, arr) => arr[Math.floor(rng() * arr.length)];
const shuffled = (rng, arr) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

// 理由のはっきりしない文句（完璧な料理にも付く）
const UNEXPLAINED_COMPLAINTS = [
  'なぜか文句を言われた',
  '「特に理由はないけど」と文句を言われた',
  '「なんか違う」と言われた',
  '店の空気が合わないと言われた',
  '席の位置が気に入らないらしい',
  '伝票の字が読みにくいと言われた',
  '水の温度が気になったらしい',
  '料理が出てくる順番が不満だったらしい',
  '隣の席の話し声が気になったらしい',
  '「店の看板が曲がってる」と言われた',
  '「前に来た時の方が良かった」と言われた',
  '注文してから出てくるまでが長かったらしい',
  '皿の色が好みじゃなかったらしい',
  'お冷やのコップの柄が気になったらしい',
  '「もう少し静かに食べたい」と言われた',
  '店内のBGMの音量が気になったらしい',
  '「店の前の道が混んでいる」と言われた',
  '会計のときの言い回しが引っかかったらしい',
  '「なんとなく」と言われた',
  '「ちょっと気分じゃない」と言われた',
  '窓の外の景色が気に入らなかったらしい',
  '椅子の高さが合わないと言われた',
];

// ctx: { quality, request, fit, kcal, targetKcal, price, suggested, saltRatio, char, coreC }
// 理由が分かるときは理由を、分からないときは理由のない文句を返す（短い一文）
export function complaintLine(rng, ctx = {}) {
  const reasons = [];
  if (ctx.char != null && ctx.char > 0.7) reasons.push('焦げた味が苦いと言われた');
  if (ctx.coreC != null && ctx.coreC < 70) reasons.push('中心が生っぽいと言われた');
  if (ctx.saltRatio != null && ctx.saltRatio > 1.4) reasons.push('しょっぱすぎると言われた');
  if (ctx.saltRatio != null && ctx.saltRatio < 0.6) reasons.push('味がぼやけていると言われた');
  if (ctx.kcal != null && ctx.targetKcal && ctx.kcal / ctx.targetKcal > 1.25) reasons.push('量が多すぎて胃がもたれたらしい');
  if (ctx.kcal != null && ctx.targetKcal && ctx.kcal / ctx.targetKcal < 0.8) reasons.push('量が少なくて物足りないと言われた');
  if (ctx.price != null && ctx.suggested && ctx.price / ctx.suggested > 1.25) reasons.push('値段が高すぎると言われた');
  if (ctx.quality != null && ctx.quality < 40) reasons.push('全体の出来が残念だと言われた');
  if (ctx.request && ctx.fit != null && ctx.fit < 60 && !ctx.request.unknown) reasons.push('注文どおりの味になっていないと言われた');
  // 理由が分かるときも、たまに理由のない文句が混ざる
  const pool = reasons.length && rng() < 0.7 ? reasons : [...reasons, ...UNEXPLAINED_COMPLAINTS];
  return pick(rng, pool);
}

const BASE_COMMENTS = ['二度と来ない', '少し残念', '普通においしい', 'また来たい', '素晴らしい味でした'];
const LUCKY_COMMENTS = [
  'たまたま機嫌が良かったのかも',
  '店の雰囲気も良かった',
  '待ち時間は気にならなかった',
  '気分次第で評価が変わりそう',
  '店主の声かけが嬉しかった',
];

// 口コミの本文。出来・焦げ・火の通り・塩気・量・値段・要望の合い具合から、
// 当たった事実に沿う一言を選ぶ（stars は reviewStars の結果）。
export function reviewComment(rng, ctx = {}) {
  const stars = Math.max(1, Math.min(5, ctx.stars ?? 3));
  const good = [];   // 良い点（星が高いほど選ばれる）
  const bad = [];    // 悪い点（星が低いほど選ばれる）
  const q = ctx.quality;
  if (q != null && q >= 85) good.push('出来がとても良かった', '一口ごとに満足した');
  if (q != null && q < 50) bad.push('全体にぼやけた味だった');
  if (ctx.char != null && ctx.char > 0.7) bad.push('焦げの苦味が気になった');
  if (ctx.coreC != null && ctx.coreC < 70) bad.push('中まで火が通っていなかった');
  if (ctx.saltRatio != null && ctx.saltRatio > 1.4) bad.push('塩気がきつかった');
  if (ctx.saltRatio != null && ctx.saltRatio < 0.6) bad.push('味が薄く感じた');
  if (ctx.kcal != null && ctx.targetKcal) {
    const r = ctx.kcal / ctx.targetKcal;
    if (r > 1.2) bad.push('ボリュームがありすぎて食べきれなかった');
    if (r < 0.8) bad.push('量が少なめに感じた');
  }
  if (ctx.price != null && ctx.suggested) {
    const r = ctx.price / ctx.suggested;
    if (r > 1.25) bad.push('値段のわりには物足りなかった');
    if (r < 0.9) good.push('この値段でこの味は嬉しい');
  }
  // 要望の合い具合（飾りの要望は味に関係ないので触れない）
  if (ctx.request && ctx.fit != null && !ctx.request.unknown && (ctx.request.salt !== undefined || ctx.request.char)) {
    if (ctx.fit >= 85) good.push('注文どおりの味で嬉しかった');
    else if (ctx.fit < 60) bad.push('頼んだ味とは違った');
  }
  // 星の高さに合わせて、良い点・悪い点を選ぶ（星と逆の文は選ばない）
  const pool = stars >= 4 ? good : stars <= 2 ? bad : [...good, ...bad];
  const frags = shuffled(rng, pool);
  // 拾える理由がないときや、たまに運の要素を足す
  if (!frags.length || rng() < 0.25) frags.push(pick(rng, LUCKY_COMMENTS));
  let text = BASE_COMMENTS[stars - 1] + '。' + frags.slice(0, 2).join('。');
  if (ctx.complaint) text += `。ただ、${complaintLine(rng, ctx)}`;
  return text;
}
