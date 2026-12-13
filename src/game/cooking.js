// 調理の物理シミュレーション（純粋な計算。描画は含まない）
// 料理全体を「1つの塊」として扱い、鍋・フライパンからの伝熱、水分の蒸発、
// 表面の焦げ、中心温度（火の通り）、塩分・糖分の濃縮を時間刻みで計算する。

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
export const SAFE_CORE_C = 74;            // 中心がこの温度以上で火が通った
const RAW_CORE_C = 60;                    // これ未満は生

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
export function simulateCooking({ items, heat = DEFAULT_HEAT, seconds = 600, extraSalt = 0, extraSugar = 0, dt = 5 }) {
  const p = prepareItems(items);
  if (p.mass <= 0) return null;
  const kgMass = p.mass / 1000;
  const h = Math.min(1, Math.max(0, heat));
  // 鍋肌の温度（火加減に比例。油や水の沸点付近で頭打ち）
  const panC = 120 + 180 * h;
  // 熱の伝わりやすさ：量が多いほど遅い
  const tau = 240 * Math.sqrt(kgMass / 0.5) / (0.3 + h);

  let T = 20;                     // 中心温度
  let water = p.water;            // 残っている水分（g）
  const initialWater = p.water;
  let char = 0;                   // 焦げ（0〜1）
  let maxT = T;
  let t = 0;

  while (t < seconds) {
    const step = Math.min(dt, seconds - t);
    if (water > 0.05 * initialWater && T >= 99.5) {
      // 水分が残っている間、中心は 100℃ で止まる。余った熱は水を蒸発させる
      const evap = Math.min(water, 0.0000012 * (panC - 100) * p.mass * (0.5 + h) * step);
      water -= evap;
      T = 100 - 0.5 * Math.min(1, water / initialWater);   // 沸騰中はほぼ 100℃
    } else {
      T += (panC - T) * (1 - Math.exp(-step / tau));
    }
    maxT = Math.max(maxT, T);
    // 水分が残っている間は焦げにくい。乾いた鍋肌では焦げが進む
    const dryFrac = water / Math.max(1, initialWater);
    if (panC > 170 && dryFrac < 0.6) {
      char = Math.min(1, char + (panC - 170) / 600000 * step * (1 - dryFrac));
    }
    t += step;
  }

  const massNow = p.mass - (initialWater - water);      // 蒸発後の重さ（g）
  const saltTotal = p.salt + extraSalt;
  const sugarTotal = p.sugar + extraSugar;
  const lossFrac = (initialWater - water) / Math.max(1, initialWater);

  return {
    coreC: Math.round(T),
    maxC: Math.round(maxT),
    char,                                      // 0 なし〜1 真っ黒
    lossFrac,                                  // 水分の失われた割合
    massG: massNow,
    saltPer100: saltTotal / massNow * 100,     // 塩分 g / 100g
    sugarPer100: sugarTotal / massNow * 100,
  };
}

// 火の通りと焦げ・パサつきから、料理そのものの出来（0〜100）を決める
export function cookedScore(sim) {
  if (!sim) return 0;
  let s = 100;
  const reasons = [];
  if (sim.coreC < RAW_CORE_C) { s -= 60; reasons.push('生焼け'); }
  else if (sim.coreC < SAFE_CORE_C) { s -= 20; reasons.push('火が通りきっていない'); }
  if (sim.char > 0.25) { s -= Math.min(50, (sim.char - 0.25) * 120); reasons.push('焦げ'); }
  if (sim.lossFrac > 0.3) { s -= Math.min(30, (sim.lossFrac - 0.3) * 150); reasons.push('パサつく'); }
  return { score: Math.round(Math.max(0, s)), reasons };
}

export { WATER, SALT, SWEET };
