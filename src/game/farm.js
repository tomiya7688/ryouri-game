import { CROPS } from '../data/crops.js';

export const PLOT_COUNT = 12;
export const WEATHERS = {
  sunny:  { label: '晴れ',   weight: 45, moist: -20 },
  cloudy: { label: '曇り',   weight: 25, moist: -8 },
  rain:   { label: '雨',     weight: 20, moist: 40 },
  hot:    { label: '猛暑',   weight: 10, moist: -32 },
};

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

// 1 日の経過（夜の日付変更時に呼ぶ）
export function dailyFarmTick(plots, weather, rng = Math.random) {
  const report = [];
  const w = WEATHERS[weather] ?? WEATHERS.sunny;
  for (const p of plots) {
    p.moisture = clamp(p.moisture + w.moist - 3, 0, 100); // 地面からの蒸発を含む
    p.nutrients = clamp(p.nutrients - 3, 0, 100);
    p.weeds = clamp(p.weeds + 12, 0, 100);

    if (p.crop) {
      const c = CROPS[p.crop];
      if (p.moisture < 15) p.health -= 15;            // 干からび
      else if (p.moisture > 90) p.health -= 10;       // 根腐れ
      if (p.nutrients < 10) p.health -= 5;            // 養分不足
      if (p.weeds > 50) p.health -= 4;                // 雑草に負ける
      if (!p.pests && rng() < 0.05) p.pests = true;   // 害虫発生
      if (p.pests) p.health -= 8;

      const inRange = p.moisture >= c.moistMin && p.moisture <= c.moistMax;
      if (inRange && p.nutrients > 15 && p.health > 0) p.growth += 1;
      else if (p.health > 0) p.growth += 0.4;

      if (p.health <= 0) {
        report.push(`${p.id + 1}番の${p.crop}が枯れた`);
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
}

// 作業ごとの処理。戻り値は { ok, msg, minutes, produce? }
export function plotAction(p, action, arg) {
  switch (action) {
    case 'plant': {
      if (p.crop) return { ok: false, msg: 'すでに植えてあります' };
      const c = CROPS[arg];
      if (!c) return { ok: false, msg: '不明な作物' };
      p.crop = arg; p.growth = 0; p.health = 100; p.pests = false; p.weeds = 0;
      p.nutrients = Math.max(p.nutrients, 45);
      return { ok: true, msg: `${arg}の種をまいた`, minutes: c.seedHours * 10, consumeSeed: arg };
    }
    case 'water':
      p.moisture = clamp(p.moisture + 35, 0, 100);
      return { ok: true, msg: '水をやった', minutes: 5 };
    case 'fertilize':
      p.nutrients = clamp(p.nutrients + 30, 0, 100);
      return { ok: true, msg: '肥料をやった', minutes: 5, consumeFert: true };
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
      const quality = Math.round(p.health);
      const grams = Math.max(1, Math.round(c.yield * c.gramsPerPiece * p.health / 100));
      clearPlot(p);
      return { ok: true, msg: `${name}を${grams}g収穫した（品質${quality}）`, minutes: 20, produce: { name, grams, quality } };
    }
    default:
      return { ok: false, msg: '不明な作業' };
  }
}

export function plotStatusLines(p) {
  if (!p.crop) return ['空き区画'];
  const c = CROPS[p.crop];
  return [
    `作物：${p.crop}（生育 ${Math.floor(p.growth)}/${c.growDays} 日）`,
    `水分：${Math.round(p.moisture)}（適正 ${c.moistMin}〜${c.moistMax}）`,
    `養分：${Math.round(p.nutrients)}`,
    `雑草：${Math.round(p.weeds)}`,
    `健康：${Math.round(p.health)}${p.pests ? '（害虫あり）' : ''}`,
  ];
}

export function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}
