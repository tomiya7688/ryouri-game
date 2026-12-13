// 店主（プレイヤー）の空腹とやる気。純粋な計算。
// hunger：0（ぺこぺこ）〜100（満腹）。mood（やる気）：0〜100。

export function createPlayer() {
  return { hunger: 70, mood: 80 };
}

// 15分ごとに空腹が減り、やる気は空腹と連動する
export function tickPlayer(p, minutes) {
  const steps = minutes / 15;
  p.hunger = clamp(p.hunger - 1 * steps, 0, 100);
  if (p.hunger < 30) p.mood = clamp(p.mood - 1.2 * steps, 0, 100);
  else if (p.hunger > 70) p.mood = clamp(p.mood + 0.4 * steps, 0, 100);
  else p.mood = clamp(p.mood + 0.1 * steps, 0, 100);
  return p;
}

// 食べる（料理 kcal に応じて空腹が満たされる）
export function eat(p, kcal) {
  p.hunger = clamp(p.hunger + kcal / 25, 0, 100);
  p.mood = clamp(p.mood + 4, 0, 100);
  return p;
}

// やる気が低いと、動きが遅くなる（0.5〜1）
export function moveSpeedFactor(p) {
  if (p.mood >= 40) return 1;
  return 0.5 + 0.5 * (p.mood / 40);
}

// やる気が極端に低いと、操作が効かないことがある（キー入力を無視する確率）
export function refuseInputChance(p) {
  return p.mood < 20 ? 0.35 : p.mood < 30 ? 0.12 : 0;
}

function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
