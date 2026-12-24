import { CROPS } from '../data/crops.js';

export const PLOT_COUNT = 12;
const COLS = 4; // 畑は4列×3行（world.js と同じ並び。id = 行×4 + 列）

// temp: その日の気温（℃）。暑さ・寒さの判定に使う。
export const WEATHERS = {
  sunny:  { label: '晴れ',   weight: 45, moist: -20, temp: 26 },
  cloudy: { label: '曇り',   weight: 25, moist: -8,  temp: 20 },
  rain:   { label: '雨',     weight: 20, moist: 40,  temp: 16 },
  hot:    { label: '猛暑',   weight: 10, moist: -32, temp: 35 },
};

// crops.js に無い性質は、ここで決める。
// leaf: 葉物（窒素を多く使うのは育つ途中）／fruit: 実もの（実をつける頃に多く使う）／root: 根菜（育つ途中に使う）
const CROP_TYPE = {
  'トマト': 'fruit', 'キュウリ': 'fruit', 'ナス': 'fruit', '唐辛子': 'fruit', 'とうもろこし': 'fruit',
  '小松菜': 'leaf', 'ほうれん草': 'leaf', 'バジル': 'leaf',
  '大根': 'root', 'ニンジン': 'root', 'ジャガイモ': 'root', '玉ねぎ': 'root',
};
// 型ごとの養分の適正帯の上下のずれ（実ものは多め、根菜は少なめ）
const NUTRIENT_SHIFT = { leaf: 0, fruit: 5, root: -5 };
// 生育段階ごとの使用量（倍率）
const STAGE_USE = {
  seedling: { water: 0.6, nutrient: { leaf: 0.8, fruit: 0.6, root: 0.7 } },
  growing:  { water: 1.0, nutrient: { leaf: 1.1, fruit: 1.1, root: 1.3 } },
  fruiting: { water: 1.3, nutrient: { leaf: 0.7, fruit: 1.5, root: 0.9 } },
};
const NUTRIENT_BAND = {
  seedling: [25, 60],
  growing: [35, 70],
  fruiting: [35, 75],
};

// 作物の段階（growth / growDays）
export function cropStage(name, growth) {
  const c = CROPS[name];
  const r = growth / c.growDays;
  return r < 0.3 ? 'seedling' : r < 0.7 ? 'growing' : 'fruiting';
}

// 今の生育段階での、水と養分の必要量。
// moist: 適正な水分（苗は湿り気を好み、実がつく頃は乾きやすい）
// nutrient: 適正な養分の下限・上限
export function cropNeeds(name, growth) {
  const c = CROPS[name];
  const type = CROP_TYPE[name] ?? 'fruit';
  const stage = cropStage(name, growth);
  const moist = stage === 'seedling' ? [c.moistMin, c.moistMax - 10]
    : stage === 'fruiting' ? [c.moistMin + 5, c.moistMax]
    : [c.moistMin, c.moistMax];
  const shift = NUTRIENT_SHIFT[type];
  const nutrient = NUTRIENT_BAND[stage].map(v => clamp(v + shift, 10, 90));
  return {
    stage,
    type,
    moist,
    nutrient,
    waterUse: STAGE_USE[stage].water,
    nutrientUse: STAGE_USE[stage].nutrient[type],
  };
}

// 後から増えた項目の初期値（古い状態の区画にも足す）
const PLOT_DEFAULTS = {
  salt: 0,        // 肥料の塩分 0-100（多すぎると肥料焼け）
  soggy: 0,       // 水びたしが続いている日数
  disease: false, // 根腐れ病
  goodDays: 0,    // 手入れが適正だった日数
  totalDays: 0,   // 作物を育てた日数
};

function ensurePlot(p) {
  for (const [k, v] of Object.entries(PLOT_DEFAULTS)) if (p[k] === undefined) p[k] = v;
  return p;
}

export function createPlots() {
  return Array.from({ length: PLOT_COUNT }, (_, i) => ({
    id: i,
    crop: null,        // 作物名
    growth: 0,         // 生育日数（growDays で収穫）
    moisture: 50,      // 土の水分 0-100
    nutrients: 40,     // 養分 0-100
    weeds: 0,          // 雑草 0-100
    health: 100,       // 健康 0-100
    pests: false,      // 害虫
    ...PLOT_DEFAULTS,
  }));
}

export function randomWeather(rng = Math.random) {
  const total = Object.values(WEATHERS).reduce((s, w) => s + w.weight, 0);
  let r = rng() * total;
  for (const [key, w] of Object.entries(WEATHERS)) {
    r -= w.weight;
    if (r <= 0) return key;
  }
  return 'sunny';
}

// 天気予報。明日の天気（actual）は randomWeather と同じ分布で決まる。
// 予報（forecast）は、FORECAST_HIT の確率で当たり、外れたときは隣り合う天気になる
// （雨は曇りと読まれやすい、猛暑は晴れと読まれやすい、など）。
// rng は 1〜3 回だけ呼ぶ。state.js は newDay の randomWeather の代わりに使える。
export const FORECAST_HIT = 0.7;
const FORECAST_MISS = {
  sunny: ['cloudy', 'hot'],
  cloudy: ['sunny', 'rain'],
  rain: ['cloudy'],
  hot: ['sunny'],
};
export function rollWeatherForecast(rng = Math.random) {
  const actual = randomWeather(rng);
  let forecast = actual;
  if (rng() >= FORECAST_HIT) {
    const near = FORECAST_MISS[actual];
    forecast = near[Math.floor(rng() * near.length)];
  }
  return { forecast, actual };
}

// 水・肥料の量（small / normal / large）。省略や不明な値は normal（従来どおり）。
export const AMOUNTS = ['small', 'normal', 'large'];
const WATER_AMOUNT = {
  small:  { base: 12, minutes: 3 },
  normal: { base: 25, minutes: 5 },
  large:  { base: 40, minutes: 8 },
};
const FERTILIZER_AMOUNT = {
  small:  { nutrients: 15, salt: 10, minutes: 3 },
  normal: { nutrients: 30, salt: 25, minutes: 5 },
  large:  { nutrients: 50, salt: 45, minutes: 7 },
};
function normalAmount(amount) {
  return AMOUNTS.includes(amount) ? amount : 'normal';
}

// 朝の時点で手入れが適正か（水・養分が適正、病気・害虫・雑草・塩分がない）
function isGoodCare(p, need) {
  return p.moisture >= need.moist[0] && p.moisture <= need.moist[1]
    && p.nutrients >= need.nutrient[0]
    && !p.pests && !p.disease && p.salt < 45 && p.soggy === 0 && p.weeds <= 40;
}

// 隣の区画（上下左右）
function neighbours(id) {
  const rows = PLOT_COUNT / COLS;
  const r = Math.floor(id / COLS), c = id % COLS;
  const out = [];
  if (c > 0) out.push(id - 1);
  if (c < COLS - 1) out.push(id + 1);
  if (r > 0) out.push(id - COLS);
  if (r < rows - 1) out.push(id + COLS);
  return out.filter(n => n >= 0 && n < PLOT_COUNT);
}

// 1 日の経過（夜の日付変更時に呼ぶ）
export function dailyFarmTick(plots, weather, rng = Math.random) {
  const report = [];
  const w = WEATHERS[weather] ?? WEATHERS.sunny;
  const rain = weather === 'rain';
  const hot = w.temp >= 32;
  const cold = w.temp <= 8;
  plots.forEach(ensurePlot);

  // 害虫は、昨日までに害虫がいた区画の隣へ広がる
  const infested = plots.filter(p => p.pests && p.crop).map(p => p.id);
  for (const id of infested) {
    for (const n of neighbours(id)) {
      const q = plots[n];
      if (q && q.crop && !q.pests && rng() < 0.2) {
        q.pests = true;
        report.push(`${n + 1}番に害虫が隣から広がった`);
      }
    }
  }

  for (const p of plots) {
    // 手入れの評価は、プレイヤーが作業を終えた朝の状態で見る（夜の天気の振れは含めない）
    const morningGood = p.crop ? isGoodCare(p, cropNeeds(p.crop, p.growth)) : false;

    // 土の水分・養分・雑草（雨の日は雑草が伸び、塩分が流れる）
    p.moisture = clamp(p.moisture + w.moist - 3, 0, 100); // 地面からの蒸発を含む
    p.nutrients = clamp(p.nutrients - 3, 0, 100);
    p.weeds = clamp(p.weeds + (rain ? 18 : 12), 0, 100);
    p.salt = clamp(p.salt - (rain ? 10 : 4), 0, 100);

    if (p.crop) {
      const c = CROPS[p.crop];
      const need = cropNeeds(p.crop, p.growth);
      const causes = [];
      p.totalDays += 1;

      // 作物が吸う分（段階によって違う）
      p.moisture = clamp(p.moisture - 2 * need.waterUse, 0, 100);
      p.nutrients = clamp(p.nutrients - 2 * need.nutrientUse, 0, 100);

      // 水：干からび／水不足／水びたし（根が傷み、続くと根腐れ病）
      const wetLimit = Math.min(92, need.moist[1] + 15);
      if (p.moisture < 15) { p.health -= 15; causes.push('水切れ'); }
      else if (p.moisture < need.moist[0]) { p.health -= 2; causes.push('水不足'); }
      if (p.moisture > wetLimit) {
        p.soggy += 1;
        p.health -= 4;
        causes.push('水びたし');
      } else {
        p.soggy = 0;
      }
      if (!p.disease && p.soggy >= 2 && rng() < 0.4) {
        p.disease = true;
        report.push(`${p.id + 1}番の根が腐り始めた（水のやりすぎ・雨）`);
      }
      if (p.disease) {
        p.health -= 6;
        causes.push('根腐れ');
        if (p.moisture <= need.moist[1] && rng() < 0.25) {
          p.disease = false;
          report.push(`${p.id + 1}番の根腐れが治まった`);
        }
      }

      // 養分：不足／雑草に取られる／肥料の塩分（肥料焼け）
      if (p.nutrients < 10) { p.health -= 5; causes.push('養分不足'); }
      if (p.weeds > 30) p.nutrients = clamp(p.nutrients - 2, 0, 100);
      if (p.salt >= 45) { p.health -= 3; causes.push('塩分'); }
      if (p.salt >= 70) { p.health -= 8; causes.push('肥料焼け'); }

      // 害虫（暑い日は増える）
      if (!p.pests && rng() < (hot ? 0.07 : 0.03)) {
        p.pests = true;
        report.push(`${p.id + 1}番に害虫が出た`);
      }
      if (p.pests) { p.health -= 6; causes.push('害虫'); }

      // 雑草
      if (p.weeds > 50) { p.health -= 4; causes.push('雑草'); }

      // 暑さ・寒さ
      if (hot) { p.health -= 3; causes.push('暑さ'); }
      if (cold) { p.health -= 3; causes.push('寒さ'); }

      // 成長：水と養分が適正なら進む。暑さ・寒さは遅らせる
      const inMoist = p.moisture >= need.moist[0] && p.moisture <= need.moist[1];
      const inNutr = p.nutrients >= need.nutrient[0];
      let g = inMoist && inNutr ? 1 : 0.4;
      if (hot) g *= 0.7;
      if (cold) g *= 0.5;
      if (p.health > 0) p.growth += g;

      // 手入れの記録（収穫の量と質に使う）
      if (morningGood && p.health > 0) {
        p.goodDays += 1;
        p.health += 2; // 手入れが届いていると立ち直る
      }

      if (p.health <= 0) {
        const why = [...new Set(causes)].slice(0, 2).join('・');
        report.push(`${p.id + 1}番の${p.crop}が枯れた（${why || '原因は不明'}）`);
        clearPlot(p);
      }
    }
    p.health = clamp(p.health, 0, 100);
  }
  return report;
}

export function clearPlot(p) {
  p.crop = null;
  p.growth = 0;
  p.health = 100;
  p.pests = false;
  p.weeds = 0;
  p.soggy = 0;
  p.disease = false;
  p.goodDays = 0;
  p.totalDays = 0;
}

// 作業ごとの処理。戻り値は { ok, msg, minutes, produce? }
export function plotAction(p, action, arg) {
  ensurePlot(p);
  switch (action) {
    case 'plant': {
      if (p.crop) return { ok: false, msg: 'すでに植えてあります' };
      const c = CROPS[arg];
      if (!c) return { ok: false, msg: '不明な作物' };
      p.crop = arg; p.growth = 0; p.health = 100; p.pests = false; p.weeds = 0;
      p.soggy = 0; p.disease = false; p.goodDays = 0; p.totalDays = 0;
      p.nutrients = Math.max(p.nutrients, 45);
      return { ok: true, msg: `${arg}の種をまいた`, minutes: c.seedHours * 10, consumeSeed: arg };
    }
    case 'water': {
      // 湿った土には水が染みにくい。入る量は減っていく。多く入れすぎると、水びたし（根腐れ）の恐れ
      const amount = normalAmount(arg);
      const spec = WATER_AMOUNT[amount];
      const before = p.moisture;
      const gain = clamp(spec.base - Math.max(0, before - 55) * 0.5, 5, spec.base);
      p.moisture = clamp(before + gain, 0, 100);
      let msg = amount === 'small' ? '少しだけ水をやった' : amount === 'large' ? 'たっぷり水をやった' : '水をやった';
      if (p.moisture > 90) msg = amount === 'large' ? 'たっぷり水をやりすぎた（根腐れの恐れ）' : '水をやりすぎた（根腐れの恐れ）';
      else if (before > 70) msg = '土がずいぶん湿っていたので、水は少ししか染みなかった';
      return { ok: true, msg, minutes: spec.minutes };
    }
    case 'fertilize': {
      // 多く入れると塩分がたまり、肥料焼けの恐れ。少なければ塩分は残りにくい
      const amount = normalAmount(arg);
      const spec = FERTILIZER_AMOUNT[amount];
      p.nutrients = clamp(p.nutrients + spec.nutrients, 0, 100);
      p.salt = clamp(p.salt + spec.salt, 0, 100);
      let msg = amount === 'small' ? '肥料を少しだけやった' : amount === 'large' ? '肥料をたっぷりやった' : '肥料をやった';
      if (p.salt >= 70) msg = '肥料をやりすぎた（葉が焼けている）';
      else if (p.salt >= 45) msg = '肥料が多めで、塩分がたまってきた';
      return { ok: true, msg, minutes: spec.minutes, consumeFert: true };
    }
    case 'weed':
      if (p.weeds <= 0) return { ok: false, msg: '雑草はない' };
      p.weeds = 0;
      return { ok: true, msg: '草を抜いた', minutes: 15 };
    case 'pest':
      if (!p.pests) return { ok: false, msg: '害虫はいない' };
      p.pests = false;
      p.health = clamp(p.health + 5, 0, 100);
      return { ok: true, msg: '害虫を取り除いた', minutes: 10 };
    case 'harvest': {
      if (!p.crop) return { ok: false, msg: '何も植えていない' };
      const c = CROPS[p.crop];
      if (p.growth < c.growDays) return { ok: false, msg: `まだ収穫できない（あと${Math.ceil(c.growDays - p.growth)}日）` };
      const name = p.crop;
      const care = careRatio(p);
      // 量：手入れの記録と健康で決まる。手入れを続けた株は実りが多い
      const yieldFactor = (0.35 + 0.65 * care) * (0.5 + 0.5 * p.health / 100);
      const grams = Math.max(1, Math.round(c.yield * c.gramsPerPiece * yieldFactor));
      // 質：今の健康と、育てた間の手入れで決まる
      const quality = clamp(Math.round(p.health * 0.5 + care * 50), 0, 100);
      clearPlot(p);
      return { ok: true, msg: `${name}を${grams}g収穫した（品質${quality}）`, minutes: 20, produce: { name, grams, quality } };
    }
    default:
      return { ok: false, msg: '不明な作業' };
  }
}

// 手入れが適正だった割合（0〜1）。まだ記録がなければ 0
function careRatio(p) {
  return p.totalDays > 0 ? clamp(p.goodDays / p.totalDays, 0, 1) : 0;
}

export function plotStatusLines(p) {
  ensurePlot(p);
  if (!p.crop) return ['空き区画'];
  const c = CROPS[p.crop];
  const need = cropNeeds(p.crop, p.growth);
  const lines = [
    `作物：${p.crop}（${stageName(need.stage)}・生育 ${Math.floor(p.growth)}/${c.growDays} 日）`,
    `水分：${Math.round(p.moisture)}（適正 ${need.moist[0]}〜${need.moist[1]}）`,
    `養分：${Math.round(p.nutrients)}（適正 ${need.nutrient[0]}〜${need.nutrient[1]}）`,
    `塩分：${Math.round(p.salt)}`,
    `雑草：${Math.round(p.weeds)}`,
    `健康：${Math.round(p.health)}${p.pests ? '（害虫あり）' : ''}${p.disease ? '（根腐れ）' : ''}`,
  ];
  if (p.totalDays > 0) lines.push(`手入れ：適正 ${p.goodDays}/${p.totalDays} 日`);
  return lines;
}

function stageName(stage) {
  return { seedling: '苗', growing: '生育中', fruiting: '実る頃' }[stage] ?? stage;
}

export function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}
