// 調理の物理シミュレーション（純粋な計算。描画は含まない）
// 食材ごとに別の「塊」として扱う。塊は同じ鍋（鍋肌の温度）から熱を受け、
// 種類（肉・魚・卵・野菜・穀物・液体・調味料）ごとの熱の伝わり、火の通る中心温度、
// 焦げやすさを持つ。塊の厚さは重さから決まり、厚いほど中心の温度が遅れる。
// 水分は鍋の水（全体で共有）として沸騰・蒸発し、水の尽きた表面から焦げていく。
// 料理全体の出来は、各塊の出来を重さで平均して決める（生の肉・魚・卵は大きく減点）。

// 食材の水分率（目安）。未登録は 0.7
const WATER = {
  '玉ねぎ': 0.9, 'トマト': 0.94, 'ナス': 0.93, 'ニンジン': 0.88, '大根': 0.94, 'キャベツ': 0.92,
  'ジャガイモ': 0.79, 'ビーツ': 0.87, '小松菜': 0.92, 'ほうれん草': 0.92, 'キュウリ': 0.96,
  '米': 0.14, 'オートミール': 0.08, '小麦粉': 0.13, 'プランテン': 0.65,
  '牛肉': 0.62, '豚肉': 0.6, '鶏肉': 0.65, '羊の内臓': 0.7, '卵': 0.75, '牛乳': 0.88, 'ヨーグルト': 0.85,
  '豆腐': 0.88, 'ヒヨコ豆': 0.1, '味噌': 0.45, '醤油': 0.6, 'オリーブオイル': 0, '砂糖': 0,
  '塩': 0, '香辛料ミックス': 0.05, 'カルダモン': 0.05, '唐辛子': 0.85, 'バジル': 0.9,
};
// 塩分の割合（食材 1g あたりの塩分 g 相当）。味の判定に使う
const SALT = { '塩': 1.0, '醤油': 0.16, '味噌': 0.12 };
// 甘味（砂糖 1g = 甘味 1）
const SWEET = { '砂糖': 1.0 };

export const DEFAULT_HEAT = 0.6;          // 火加減（0〜1）
export const SAFE_CORE_C = 74;            // 肉・卵の中心がこの温度以上で火が通った
const RAW_CORE_C = 60;                    // 参考：これ未満はどの食材でも生

// 種類ごとの熱の性質
//   K:     熱の伝わりにくさ（秒/cm²）。厚さの2乗に比例して遅れる（大きいほど遅い）
//   L:     100g あたりの標準の厚さ（cm）。重さの平方根で厚みが変わる
//   done:  火が通る中心温度（℃）。null は火の通りを問わない
//   over:  これを超えると身がパサつく中心温度（℃）。null は問わない
//   sens:  焦げやすさ（1 が基準）
//   risky: 生だと食中毒の危険がある（生焼けの減点を大きくする）
//   dry:   水分が抜けたときパサつく度合い（0 は気にしない、1 が肉並み）
export const CATEGORY = {
  meat:      { K: 500, L: 2.5, done: 74, over: 100, sens: 1.0, risky: true,  dry: 1.0 },
  fish:      { K: 300, L: 1.5, done: 63, over: 80,  sens: 1.3, risky: true,  dry: 1.2 },
  egg:       { K: 250, L: 0.8, done: 74, over: 100, sens: 1.6, risky: true,  dry: 0.6 },
  vegetable: { K: 400, L: 1.2, done: 85, over: 110, sens: 0.7, risky: false, dry: 0.3 },
  grain:     { K: 350, L: 0.6, done: 90, over: 120, sens: 0.9, risky: false, dry: 0 },
  liquid:    { K: 150, L: 1.0, done: 80, over: 250, sens: 0.3, risky: false, dry: 0 },
  seasoning: { K: 200, L: 0.2, done: null, over: null, sens: 0.8, risky: false, dry: 0 },
  other:     { K: 400, L: 1.0, done: 74, over: 100, sens: 1.0, risky: false, dry: 0.5 },   // 未知の食材の安全な既定値
};

// 食材の分類（登録のあるものはこちら）
const CATEGORY_OF = {
  '牛肉': 'meat', '豚肉': 'meat', '鶏肉': 'meat', '羊の内臓': 'meat',
  '卵': 'egg',
  '米': 'grain', '小麦粉': 'grain', 'オートミール': 'grain', 'ヒヨコ豆': 'grain',
  '牛乳': 'liquid', 'ヨーグルト': 'liquid', '醤油': 'liquid', 'オリーブオイル': 'liquid', '水': 'liquid',
  '塩': 'seasoning', '砂糖': 'seasoning', '味噌': 'seasoning', '香辛料ミックス': 'seasoning', 'カルダモン': 'seasoning',
  '玉ねぎ': 'vegetable', 'トマト': 'vegetable', 'ナス': 'vegetable', 'ニンジン': 'vegetable', '大根': 'vegetable',
  'キャベツ': 'vegetable', 'ジャガイモ': 'vegetable', 'ビーツ': 'vegetable', '小松菜': 'vegetable',
  'ほうれん草': 'vegetable', 'キュウリ': 'vegetable', 'プランテン': 'vegetable', '唐辛子': 'vegetable',
  'バジル': 'vegetable', 'とうもろこし': 'vegetable', '豆腐': 'vegetable',
};

// 食材の種類を決める。未登録の名前は名前の語から推定し、それでも分からなければ 'other'
export function categoryOf(name) {
  if (CATEGORY_OF[name]) return CATEGORY_OF[name];
  const n = String(name ?? '');
  if (/肉|内臓|ベーコン|ハム|ソーセージ|チキン|ラム/.test(n)) return 'meat';
  if (/魚|鮭|鯖|イワシ|エビ|イカ|タコ|貝/.test(n)) return 'fish';
  if (/卵|玉子/.test(n)) return 'egg';
  if (/米|麦|粉|オート|豆|パン/.test(n)) return 'grain';
  if (/乳|汁|油|酢|水|酒|ソース|スープ/.test(n)) return 'liquid';
  if (/塩|砂糖|味噌|胡椒|スパイス|ミックス/.test(n)) return 'seasoning';
  return 'other';
}

const clamp01 = x => Math.min(1, Math.max(0, x));
const CHAR_K = 300000;                    // 焦げの進みの速さ（大きいほど遅い）

// 食材の組み合わせから、材料の性質を集める
export function prepareItems(items) {
  let mass = 0, water = 0, solids = 0, salt = 0, sugar = 0;
  for (const { name, grams } of items) {
    const g = Math.max(0, grams);
    const w = WATER[name] ?? 0.7;
    mass += g;
    water += g * w;
    solids += g * (1 - w);
    salt += g * (SALT[name] ?? 0);
    sugar += g * (SWEET[name] ?? 0);
  }
  return { mass, water, solids, salt, sugar };
}

// 調理を時間刻みで進める。
//   items: [{name, grams}]  heat: 火加減 0〜1  seconds: 加熱時間  extraSalt/extraSugar: 味付け（g）
// 戻り値の互換フィールド：coreC（重さの平均の中心温度）、maxC、char（最も焦げた塊）、
// lossFrac（鍋の水分の失われた割合）、massG、saltPer100、sugarPer100。
// 追加：pieces（食材ごとの結果）、minCoreC（火の通りが一番遅い塊）、rawShare・burntShare（生・焦げの重さの割合）。
export function simulateCooking({ items, heat = DEFAULT_HEAT, seconds = 600, extraSalt = 0, extraSugar = 0, dt = 5 }) {
  const p = prepareItems(items);
  if (p.mass <= 0) return null;
  const h = clamp01(heat);
  // 鍋肌の温度（火加減に比例。油や水の沸点付近で頭打ち）
  const panC = 120 + 180 * h;

  // 食材ごとの塊
  const pieces = [];
  for (const { name, grams } of items) {
    const g = Math.max(0, grams);
    if (g <= 0) continue;
    const cat = categoryOf(name);
    const c = CATEGORY[cat];
    const w0 = g * (WATER[name] ?? 0.7);
    const L = Math.min(8, Math.max(0.3, c.L * Math.sqrt(g / 100)));   // 厚さ（cm）
    pieces.push({
      name, cat, grams: g, w0, water: w0, L,
      tau: c.K * L * L / (0.3 + h),          // 中心の温まる時定数（秒）
      done: c.done, over: c.over, sens: c.sens, risky: c.risky, dry: c.dry,
      T: 20, maxT: 20, char: 0, boil: false,
    });
  }

  // 鍋の水（全体で共有）
  const pool0 = pieces.reduce((s, q) => s + q.water, 0);
  let pool = pool0;
  const totalMass0 = pieces.reduce((s, q) => s + q.grams, 0);
  let t = 0;

  while (t < seconds) {
    const step = Math.min(dt, seconds - t);
    const drained = pool <= 0.05 * pool0;   // 鍋の水が尽きた

    // 水に浸かった塊は 100℃ で止まる。余った熱は水を蒸発させる
    for (const q of pieces) {
      const wet = q.w0 > 0 && !drained;
      if (!wet || q.T < 99.5) q.T += (panC - q.T) * (1 - Math.exp(-step / q.tau));
      if (wet && q.T >= 99.5) q.T = 100;
      q.boil = wet && q.T >= 99.5;
      q.maxT = Math.max(q.maxT, q.T);
    }

    // 沸騰中の塊から水が蒸発する（薄い塊ほど表面が多く、早く乾く）
    const boilers = pieces.filter(q => q.boil && q.water > 0);
    if (boilers.length) {
      const mB = boilers.reduce((s, q) => s + q.grams, 0);
      const E = Math.min(pool, 0.0000005 * (panC - 100) * mB * (0.5 + h) * step);
      const wsum = boilers.reduce((s, q) => s + q.water / q.L, 0);
      for (const q of boilers) q.water = Math.max(0, q.water - E * (q.water / q.L) / wsum);
    }
    pool = pieces.reduce((s, q) => s + q.water, 0);

    // 水の尽きた乾いた表面から焦げる（塊ごとに乾き具合と焦げやすさが違う）
    if (panC > 170 && pool < 0.3 * pool0) {
      for (const q of pieces) {
        if (q.boil) continue;
        const dry = q.w0 > 0 ? q.water / q.w0 : 0;
        if (dry < 0.6) q.char = Math.min(1, q.char + (panC - 170) / CHAR_K * step * (1 - dry) * q.sens);
      }
    }
    t += step;
  }

  // 結果（食材ごと）
  const outPieces = pieces.map(q => {
    const lossFrac = q.w0 > 0 ? (q.w0 - q.water) / q.w0 : 0;
    const coreC = Math.round(q.T);
    let state = 'done';
    if (q.done != null && q.T < q.done) state = 'raw';
    else if (q.over != null && q.T > q.over) state = 'overdone';
    return {
      name: q.name, category: q.cat, grams: q.grams, thicknessCm: Math.round(q.L * 10) / 10,
      coreC, maxC: Math.round(q.maxT), char: q.char, lossFrac, done: q.done, over: q.over,
      risky: q.risky, dry: q.dry, state, burnt: q.char > 0.25,
      massG: q.grams - (q.w0 - q.water),
    };
  });

  const massNow = outPieces.reduce((s, q) => s + q.massG, 0);
  const saltTotal = p.salt + extraSalt;
  const sugarTotal = p.sugar + extraSugar;
  const lossFrac = (pool0 - pool) / Math.max(1, pool0);
  const coreC = outPieces.reduce((s, q) => s + q.coreC * q.grams, 0) / Math.max(1, totalMass0);
  const doneOnes = outPieces.filter(q => q.done != null);
  const minCoreC = doneOnes.length ? Math.min(...doneOnes.map(q => q.coreC)) : Math.round(coreC);
  const rawShare = outPieces.filter(q => q.state === 'raw').reduce((s, q) => s + q.grams, 0) / Math.max(1, totalMass0);
  const burntShare = outPieces.filter(q => q.burnt).reduce((s, q) => s + q.grams, 0) / Math.max(1, totalMass0);

  return {
    coreC: Math.round(coreC),
    maxC: Math.round(Math.max(...outPieces.map(q => q.maxC))),
    char: Math.max(...outPieces.map(q => q.char)),   // 最も焦げた塊（0 なし〜1 真っ黒）
    lossFrac,                                  // 水分の失われた割合
    massG: massNow,
    saltPer100: saltTotal / massNow * 100,     // 塩分 g / 100g
    sugarPer100: sugarTotal / massNow * 100,
    pieces: outPieces,
    minCoreC,                                  // 火の通りが一番遅い塊の中心温度
    rawShare,                                  // 生の食材の重さの割合
    burntShare,                                // 焦げた食材の重さの割合
  };
}

// 各食材の出来を重さで平均して、料理全体の出来（0〜100）を決める。
// 生の肉・魚・卵が残っていると大きく減点し、焦げ・パサつきも食材ごとに減点する。
export function cookedScore(sim) {
  if (!sim) return { score: 0, reasons: ['材料なし'] };
  if (!sim.pieces || !sim.pieces.length) return legacyScore(sim);
  const total = sim.pieces.reduce((s, q) => s + q.grams, 0) || 1;
  const reasons = [];
  const names = { raw: [], under: [], burn: [], dry: [] };
  let score = 0, rawRisky = 0, burnt = 0;
  for (const q of sim.pieces) {
    const share = q.grams / total;
    let s = 100;
    if (q.done != null && q.coreC < q.done) {
      const r = clamp01((q.done - q.coreC) / (q.done - 40));   // 0（ほぼ通った）〜1（まったく通っていない）
      if (r > 0) {
        if (q.risky) { s -= 70 * r; rawRisky += share * r; names.raw.push(q.name); }
        else { s -= 30 * r; names.under.push(q.name); }
      }
    }
    if (q.char > 0.25) { s -= Math.min(60, (q.char - 0.25) * 150); names.burn.push(q.name); burnt += share; }
    if (q.lossFrac > 0.3 && q.dry > 0) { s -= Math.min(30, (q.lossFrac - 0.3) * 150 * q.dry); names.dry.push(q.name); }
    if (q.over != null && q.coreC > q.over) { s -= Math.min(15, (q.coreC - q.over) * 1.5); names.dry.push(q.name); }
    score += share * Math.max(0, Math.min(100, s));
  }
  const uniq = a => [...new Set(a)].join('・');
  if (names.raw.length) reasons.push(`生焼け（${uniq(names.raw)}）`);
  if (names.under.length) reasons.push(`火が通りきっていない（${uniq(names.under)}）`);
  if (names.burn.length) reasons.push(`焦げ（${uniq(names.burn)}）`);
  if (names.dry.length) reasons.push(`パサつく（${uniq(names.dry)}）`);
  let final = score;
  if (rawRisky > 0) final -= 20 + 40 * rawRisky;   // 生の肉・魚・卵は別に大きく減点
  if (burnt > 0) final -= 10 + 30 * burnt;         // 焦げた食材があると全体も減点
  return { score: Math.round(Math.min(100, Math.max(0, final))), reasons };
}

// 食材ごとの結果がない古い形式の結果（互換用）
function legacyScore(sim) {
  let s = 100;
  const reasons = [];
  if (sim.coreC < RAW_CORE_C) { s -= 60; reasons.push('生焼け'); }
  else if (sim.coreC < SAFE_CORE_C) { s -= 20; reasons.push('火が通りきっていない'); }
  if (sim.char > 0.25) { s -= Math.min(50, (sim.char - 0.25) * 120); reasons.push('焦げ'); }
  if (sim.lossFrac > 0.3) { s -= Math.min(30, (sim.lossFrac - 0.3) * 150); reasons.push('パサつく'); }
  return { score: Math.round(Math.max(0, s)), reasons };
}

export { WATER, SALT, SWEET };
