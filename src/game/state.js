import { CONFIG } from '../config.js';
import { DISHES } from '../data/dishes.js';
import { INGREDIENTS, SHOP_ITEMS, FERTILIZERS } from '../data/ingredients.js';
import { CROPS } from '../data/crops.js';
import { createPlots, dailyFarmTick, randomWeather, rollWeatherForecast, plotAction, clamp } from './farm.js';
import { prepKey, weightOfWhole, SHAPES } from './cutting.js';
import { simulateCooking, cookedScore, prepareItems, categoryOf, CATEGORY, DEFAULT_HEAT } from './cooking.js';
import { rollFlavorRequest, tasteFit, rollComplaint, rollReview, reviewStars, arrivalFactor, reviewComment } from './customers.js';
import { createPlayer, tickPlayer, eat } from './player.js';

const DAY = 1440;
const DISH_BY_NAME = Object.fromEntries(DISHES.map(d => [d.name, d]));
const SHOP_BY_NAME = Object.fromEntries(SHOP_ITEMS.map(i => [i.name, i]));

let nextId = 1;
const newId = () => nextId++;

// 状態。now は「0日目 0:00 からの経過分」。食材の在庫は g（グラム）、種・肥料は袋（個）。
// 日ごとの客の多さ（CONFIG.orders.dailyDemand の重みで 1 つ選ぶ）
export function rollDemand(rng = Math.random) {
  let r = rng();
  for (const d of CONFIG.orders.dailyDemand) {
    r -= d.weight;
    if (r < 0) return d.factor;
  }
  return CONFIG.orders.dailyDemand[CONFIG.orders.dailyDemand.length - 1].factor;
}

export function createState(rng = Math.random) {
  const next = rollWeatherForecast(rng);
  return {
    now: (CONFIG.startDay - 1) * DAY + CONFIG.wakeMinute,
    money: CONFIG.startMoney,
    reputation: CONFIG.shop.startReputation,
    location: 'shop',        // 'shop' | 'farm'
    weather: randomWeather(rng),
    weatherForecast: next.forecast,
    nextWeather: next.actual,
    demand: rollDemand(rng), // 今日の客の多さ（来店と電話の確率に掛ける）
    fuel: CONFIG.car.startLiters,
    stock: {},               // 食材 name -> g ／ 種 '種:X' ・肥料 '肥料:X' -> 袋
    plates: [],              // 料理 { id, dish, kcal, grams, quality }
    deliveries: [],          // 配送中 { id, items: {name: amount}, at }
    incoming: [],            // 未受付の注文
    accepted: [],            // 受付済み（夜の来店待ち）
    ringing: null,           // 電話が鳴っている { at }
    listings: [],            // 裏手の直売 { id, kind:'g'|'plate', name, qty, base, price, quality, plate? }
    plots: createPlots(),
    prepQuality: {},         // 切った食材の出来（0〜1）。在庫キーごと
    reviews: [],            // 店の口コミ { day, dish, stars, text }
    player: createPlayer(), // 店主の空腹とやる気
    log: [],
  };
}

export const dayOf = now => Math.floor(now / DAY) + 1;
export const minuteOf = now => now % DAY;
export function fmtTime(now) {
  const m = minuteOf(now);
  return `${dayOf(now)}日目 ${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

export function addLog(state, msg) {
  state.log.push(`[${fmtTime(state.now)}] ${msg}`);
  if (state.log.length > 80) state.log.shift();
}

export function dishInfo(name) { return DISH_BY_NAME[name]; }
export function seedName(crop) { return `種:${crop}`; }
export const yen = n => `${Math.round(n).toLocaleString()}円`;

// 料理の「目安」カロリー（標準の1食分を材料から計算）
export function kcalOf(ingredients) {
  return Object.entries(ingredients).reduce((s, [n, g]) => s + (INGREDIENTS[n]?.kcal ?? 0) * g / 100, 0);
}
export function standardKcal(dishName) { return Math.round(kcalOf(dishInfo(dishName).ingredients)); }

// ----- 注文 -----

// 1食分（1〜4品、目安の合計が 650kcal ±10%）を組み立てる。
// 品数を先に引いてから組み合わせを探す（料理が多いと、1品だけで目安に入る組が先に当たり続けるため）。
const DISH_COUNT_WEIGHTS = [0.3, 0.4, 0.22, 0.08]; // 1〜4品

export function composeMeal(rng = Math.random) {
  const target = CONFIG.meal.kcalTarget;
  const lo = target * 0.9, hi = target * 1.1;
  let r = rng(), k = 1;
  while (k < 4 && (r -= DISH_COUNT_WEIGHTS[k - 1]) >= 0) k++;
  let best = null;
  for (let attempt = 0; attempt < 600; attempt++) {
    const pool = [...DISHES];
    const picks = [];
    for (let i = 0; i < k && pool.length; i++) picks.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
    const sum = picks.reduce((s, d) => s + standardKcal(d.name), 0);
    if (sum >= lo && sum <= hi) return picks.map(d => d.name);
    if (!best || Math.abs(sum - target) < Math.abs(best.sum - target)) best = { sum, names: picks.map(d => d.name) };
  }
  return best.names;
}

export function suggestedPrice(dishNames) {
  const avgRarity = dishNames.reduce((s, n) => s + dishInfo(n).rarity, 0) / dishNames.length;
  const { priceMin, priceMax, priceStep } = CONFIG.shop;
  const f = clamp(((avgRarity - 1) / 4) * 0.7 + 0.15, 0, 1);
  return Math.round((priceMin + f * (priceMax - priceMin)) / priceStep) * priceStep;
}

function makeOrder(state, channel, rng) {
  const dishes = composeMeal(rng);
  return {
    id: newId(), channel, dishes,
    request: rollFlavorRequest(rng),                         // 味の要望（なしのことも）
    kcal: dishes.reduce((s, n) => s + standardKcal(n), 0),  // 客の目安カロリー
    suggested: suggestedPrice(dishes),
    price: null, createdAt: state.now,
    arriveAt: null, deadline: null, status: 'incoming',
  };
}

function rollCustomers(state, events, rng) {
  const m = minuteOf(state.now);
  const demand = state.demand ?? 1;
  if (m >= CONFIG.walkInStart && m < CONFIG.walkInEnd && state.incoming.length < CONFIG.orders.maxIncoming) {
    if (rng() < CONFIG.orders.walkInPerHour / 60 * arrivalFactor(state.reviews) * demand * reputationFactor(state.reputation)) {
      const o = makeOrder(state, 'walkin', rng);
      state.incoming.push(o);
      addLog(state, '来店客が注文を頼んでいる（注文ボードで確認）');
      events.push({ type: 'walkin', order: o });
    }
  }
  if (m >= CONFIG.phoneStart && m < CONFIG.phoneEnd && !state.ringing) {
    if (rng() < CONFIG.orders.phonePerHour / 60 * arrivalFactor(state.reviews) * demand * reputationFactor(state.reputation)) {
      state.ringing = { at: state.now };
      addLog(state, '電話が鳴った（電話に出ると注文を聞ける）');
    }
  }
  if (state.ringing && state.now - state.ringing.at >= CONFIG.orders.phoneWaitMinutes) {
    state.ringing = null;
    addLog(state, '電話に出なかったので注文は逃げた');
  }
}

export function answerPhone(state, rng = Math.random) {
  if (!state.ringing) return { ok: false, msg: '電話は鳴っていない' };
  state.ringing = null;
  const o = makeOrder(state, 'phone', rng);
  state.incoming.push(o);
  addLog(state, `電話注文：${o.dishes.join('、')}`);
  return { ok: true, order: o };
}

export function acceptOrder(state, id, price, rng = Math.random) {
  const o = state.incoming.find(x => x.id === id);
  if (!o) return { ok: false, msg: '注文が見つからない' };
  const { priceMin, priceMax } = CONFIG.shop;
  if (price < priceMin || price > priceMax) return { ok: false, msg: '価格は3万〜10万円の範囲で' };
  const dayIndex = Math.floor(state.now / DAY);
  Object.assign(o, { price, status: 'accepted' });
  // 客は翌日の 17:00〜21:00 のランダムな時刻に来店する
  o.arriveAt = (dayIndex + 1) * DAY + CONFIG.dinnerMinute + Math.floor(rng() * (CONFIG.serviceEndMinute - CONFIG.dinnerMinute));
  o.deadline = (dayIndex + 1) * DAY + CONFIG.serviceEndMinute;
  state.incoming = state.incoming.filter(x => x.id !== id);
  state.accepted.push(o);
  addLog(state, `注文を受付（${yen(price)}）：${o.dishes.join('、')}`);
  return { ok: true };
}

export function declineOrder(state, id) {
  if (!state.incoming.some(x => x.id === id)) return { ok: false, msg: '注文が見つからない' };
  state.incoming = state.incoming.filter(x => x.id !== id);
  state.reputation = clamp(state.reputation + CONFIG.reputation.declined, 0, 100);
  addLog(state, `注文を断った（評判 ${CONFIG.reputation.declined}）`);
  return { ok: true };
}

// ----- 通販（食材は g 単位、種・肥料は袋） -----

export function buyOnline(state, name, amount) {
  let cost, hours, unitLabel;
  if (name.startsWith('種:')) {
    const c = CROPS[name.slice(2)];
    if (!c) return { ok: false, msg: '不明な種' };
    cost = c.seedPrice * amount; hours = c.seedHours; unitLabel = `${amount}袋`;
  } else if (FERTILIZERS[name]) {
    const f = FERTILIZERS[name];
    cost = f.price * amount; hours = f.hours; unitLabel = `${amount}袋`;
  } else {
    const item = SHOP_BY_NAME[name];
    if (!item) return { ok: false, msg: '通販で扱っていない' };
    cost = item.price * amount / 100; hours = item.hours; unitLabel = `${amount}g`;
  }
  if (state.money < cost) return { ok: false, msg: '所持金が足りない' };
  state.money -= cost;
  state.deliveries.push({ id: newId(), items: { [name]: amount }, at: state.now + hours * 60 });
  addLog(state, `ネット注文：${name} ${unitLabel}（${yen(cost)}・${hours}時間後に届く）`);
  return { ok: true, msg: `${name} ${unitLabel}を注文（${hours}時間後に届く）` };
}

// ----- 調理（分量は自分で量る） -----

// weights: { 材料名: g }。省略時は標準量。
// 料理の材料の在庫キー（切る指定がある材料は「切った食材」）
export function ingKey(dish, n) { return prepKey(n, dish.cut?.[n]); }

export function canCook(state, dishName, weights) {
  const d = dishInfo(dishName);
  if (!d) return { ok: false, msg: '不明な料理' };
  const w = weights ?? d.ingredients;
  const missing = Object.keys(d.ingredients).filter(n => n !== '水' && (state.stock[ingKey(d, n)] ?? 0) < (w[n] ?? 0));
  if (missing.length) return { ok: false, msg: `まだ用意できていない：${missing.map(n => ingKey(d, n)).join('、')}`, missing };
  return { ok: true };
}

// 包丁で切る。食材を 1 個丸ごと使い、切った食材を在庫に入れる。
export function startCutting(state, name, shape) {
  const weight = weightOfWhole(name);
  if (weight == null) return { ok: false, msg: 'この食材は切れない' };
  if (!SHAPES[shape]) return { ok: false, msg: '不明な切り方' };
  if ((state.stock[name] ?? 0) < weight) return { ok: false, msg: `${name}が足りない（1個 ${weight}g 必要）` };
  state.stock[name] -= weight;
  cleanStock(state);
  return { ok: true, weight };
}

// 切り終える：切った食材を在庫に入れ、時間を進める（包丁さばきの分）
export function finishCutting(state, session, weight, rng = Math.random) {
  const key = prepKey(session.name, session.shape);
  const ev = session.evaluate();
  const grams = Math.round(weight * 0.97);   // 皮・ヘタなどのロス 3%
  const q = Math.round(ev.quality * 100);
  // 同じ在庫キーに足す時は、出来の重み付き平均
  const prev = state.stock[key] ?? 0;
  const prevQ = state.prepQuality[key] ?? ev.quality;
  state.prepQuality[key] = prev + grams > 0 ? (prevQ * prev + ev.quality * grams) / (prev + grams) : ev.quality;
  state.stock[key] = prev + grams;
  addLog(state, `${session.name}を${session.shape}に（${grams}g・出来${q}%・${session.strokes}回）`);
  return { ok: true, events: advance(state, 2 + session.strokes * 0.3, rng) };
}

// 調理：材料を入れて、加熱・蒸発・味付けを物理的に計算し、出来を決める。
// opts: { heat 火加減 0〜1, minutes 加熱時間, salt 追加の塩(g), sugar 追加の砂糖(g) }
export function cook(state, dishName, weights, rng = Math.random, opts = {}) {
  const d = dishInfo(dishName);
  const w = {};
  for (const n of Object.keys(d.ingredients)) {
    const g = Number(weights?.[n] ?? d.ingredients[n]);
    if (!Number.isFinite(g) || g < 0) return { ok: false, msg: `${n}の量が正しくない` };
    w[n] = g;
  }
  const check = canCook(state, dishName, w);
  if (!check.ok) return check;
  const keys = Object.keys(w).map(n => ingKey(d, n));
  Object.entries(w).forEach(([n, g]) => { if (n !== '水') state.stock[ingKey(d, n)] -= g; });
  cleanStock(state);
  const grams = Object.values(w).reduce((s, g) => s + g, 0);
  const kcal = Math.round(kcalOf(w));
  const minutes = opts.minutes ?? d.cookMinutes;
  // 物理シミュレーション（火の通り・焦げ・水分・味の濃さ）
  const sim = simulateCooking({
    items: Object.entries(w).map(([name, g]) => ({ name, grams: g })),
    heat: opts.heat ?? DEFAULT_HEAT, seconds: minutes * 60,
    extraSalt: opts.salt ?? 0, extraSugar: opts.sugar ?? 0,
  });
  const cs = cookedScore(sim);
  // 標準のレシピの塩分（100g あたり）との比。味の要望はこの比で判定する
  const std = prepareItems(Object.entries(d.ingredients).map(([name, g]) => ({ name, grams: g })));
  const stdSalt100 = std.mass > 0 && std.salt > 0 ? std.salt / std.mass * 100 : null;
  const saltRatio = stdSalt100 ? sim.saltPer100 / stdSalt100 : 1;
  // 切り方の出来の低い方も足を引っ張る
  const prepQ = Math.min(...keys.map(k => state.prepQuality[k] ?? 1)) * 100;
  const quality = Math.round(Math.min(cs.score, prepQ));
  state.plates.push({
    id: newId(), dish: dishName, kcal, grams, quality,
    salt: sim.saltPer100, saltRatio, char: sim.char, coreC: sim.coreC, lossFrac: sim.lossFrac, reasons: cs.reasons,
  });
  const gas = minutes * CONFIG.fixedCosts.gasPerCookMinute;
  state.money -= gas;
  const note = cs.reasons.length ? `・${cs.reasons.join('・')}` : '';
  addLog(state, `${dishName}を調理（${grams}g・${kcal}kcal・中心${sim.coreC}℃・出来${quality}${note}・ガス代${yen(gas)}）`);
  return { ok: true, minutes };
}

// ----- 手で調理する（厨房の物と在庫のやり取り。表示は src/cooking3d.js） -----

// 在庫キー（「玉ねぎ」「玉ねぎ（みじん切り）」）を、名前と切り方に分ける
export function splitKey(key) {
  const m = /^(.*)（(.*)）$/.exec(key);
  return m && SHAPES[m[2]] ? { name: m[1], shape: m[2] } : { name: key, shape: null };
}

// 在庫から grams だけ取り出す（足りなければある分だけ）
export function takeStock(state, key, grams) {
  const g = Math.min(state.stock[key] ?? 0, grams);
  if (g <= 0) return { ok: false, msg: `${key}の在庫がない` };
  const prepQ = state.prepQuality[key] ?? 1;
  state.stock[key] -= g;
  cleanStock(state);
  return { ok: true, ...splitKey(key), grams: g, prepQ };
}

// 取り出した食材を在庫に戻す（切った出来は重み付き平均）
export function putStock(state, { name, shape, grams, prepQ }) {
  if (grams <= 0 || name === '水') return;
  const key = prepKey(name, shape);
  const prev = state.stock[key] ?? 0;
  if (shape) state.prepQuality[key] = ((state.prepQuality[key] ?? prepQ) * prev + prepQ * grams) / (prev + grams);
  state.stock[key] = prev + grams;
}

// 手に持った食材を切り終える（在庫には入れず、切った食材の重さと出来を返す）
export function cutHeld(state, session, grams) {
  const out = Math.round(grams * 0.97);   // finishCutting と同じロス 3%
  const quality = session.evaluate().quality;
  addLog(state, `${session.name}を${session.shape}に（${out}g・出来${Math.round(quality * 100)}%）`);
  return { grams: out, prepQ: quality, events: advance(state, 2 + session.strokes * 0.3) };
}

export function payGas(state, minutes) {
  const gas = Math.round(minutes * CONFIG.fixedCosts.gasPerCookMinute);
  if (gas <= 0) return;
  state.money -= gas;
  addLog(state, `コンロの火を使った（${Math.round(minutes)}分・ガス代${yen(gas)}）`);
}

// 鍋の中身を、料理のレシピと比べる。penalty は出来から引く点、notes は理由
export function compareRecipe(dishName, items) {
  const d = dishInfo(dishName);
  const have = {};
  for (const i of items) have[i.name] = (have[i.name] ?? 0) + i.grams;
  let penalty = 0;
  const notes = [];
  for (const [n, need] of Object.entries(d.ingredients)) {
    const got = have[n] ?? 0;
    if (got <= 0) {
      penalty += ['塩', '水', '香辛料ミックス'].includes(n) ? 10 : 25;
      notes.push(`${n}がない`);
      continue;
    }
    const r = got / need;
    if (Math.abs(r - 1) > 0.15) {
      penalty += Math.min(20, (Math.abs(r - 1) - 0.15) * 40);
      notes.push(`${n}が${r > 1 ? '多い' : '少ない'}`);
    }
    const cut = d.cut?.[n];
    if (cut && items.some(i => i.name === n && i.shape !== cut)) {
      penalty += 10;
      notes.push(`${n}は${cut}にする`);
    }
  }
  for (const n of Object.keys(have)) {
    if (n in d.ingredients || n === '水') continue;
    penalty += n === '塩' ? 5 : 12;
    notes.push(`${n}は要らない`);
  }
  return { penalty: Math.round(penalty), notes };
}

// 手で作った料理を盛る。items: [{name, shape, grams, prepQ, res:{coreC, char, lossFrac, massG}}]
export function plateCooked(state, dishName, items) {
  const d = dishInfo(dishName);
  if (!d) return { ok: false, msg: '不明な料理' };
  if (!items.length) return { ok: false, msg: '中身がない' };
  const pieces = items.map(i => {
    const cat = categoryOf(i.name);
    const c = CATEGORY[cat];
    const plain = i.name === '水' || cat === 'seasoning';   // 水と調味料は、生・焦げを問わない
    return {
      name: i.name, grams: i.grams, risky: c.risky, dry: c.dry,
      done: plain ? null : c.done, over: plain ? null : c.over,
      coreC: i.res.coreC, char: plain ? 0 : i.res.char, lossFrac: i.res.lossFrac,
    };
  });
  const grams = items.reduce((s, i) => s + i.grams, 0);
  const mass = Math.max(1, items.reduce((s, i) => s + i.res.massG, 0));
  const coreC = Math.round(pieces.reduce((s, q) => s + q.coreC * q.grams, 0) / grams);
  const lossFrac = Math.max(0, 1 - mass / grams);
  const salt = prepareItems(items).salt / mass * 100;
  const std = prepareItems(Object.entries(d.ingredients).map(([name, g]) => ({ name, grams: g })));
  const saltRatio = std.salt > 0 ? salt / (std.salt / std.mass * 100) : 1;
  const cs = cookedScore({ pieces });
  const cmp = compareRecipe(dishName, items);
  const prepQ = Math.min(...items.map(i => i.prepQ ?? 1)) * 100;
  const quality = Math.round(Math.max(0, Math.min(cs.score, prepQ) - cmp.penalty));
  const kcal = Math.round(items.reduce((s, i) => s + (INGREDIENTS[i.name]?.kcal ?? 0) * i.grams / 100, 0));
  const plate = {
    id: newId(), dish: dishName, kcal, grams: Math.round(grams), quality,
    salt, saltRatio, char: Math.max(...pieces.map(q => q.char)), coreC, lossFrac, reasons: [...cs.reasons, ...cmp.notes],
  };
  state.plates.push(plate);
  const note = plate.reasons.length ? `・${plate.reasons.join('・')}` : '';
  addLog(state, `${dishName}を盛り付けた（${plate.grams}g・${kcal}kcal・出来${quality}${note}）`);
  return { ok: true, plate };
}

function cleanStock(state) {
  for (const k of Object.keys(state.stock)) if (state.stock[k] <= 0) delete state.stock[k];
}

// ----- 畑 -----

export function farmAction(state, plotId, action, arg) {
  const p = state.plots[plotId];
  if (!p) return { ok: false, msg: '区画がない' };
  if (action === 'plant' && (state.stock[seedName(arg)] ?? 0) < 1) return { ok: false, msg: `${arg}の種がない` };
  if (action === 'fertilize' && (state.stock['肥料:化成肥料'] ?? 0) < 1) return { ok: false, msg: '肥料がない' };
  const r = plotAction(p, action, arg);
  if (!r.ok) return r;
  if (r.consumeSeed) state.stock[seedName(r.consumeSeed)] -= 1;
  if (r.consumeFert) state.stock['肥料:化成肥料'] -= 1;
  if (action === 'water') {
    state.money -= CONFIG.fixedCosts.waterPerWatering;
  }
  if (r.produce) {
    const { name, grams, quality } = r.produce;
    state.stock[name] = (state.stock[name] ?? 0) + grams;
    addLog(state, `${name}を${grams}g収穫（品質${quality}）`);
  }
  cleanStock(state);
  return r;
}

// ----- 車・ガソリン -----

export function refuel(state, liters) {
  const { tankLiters, gasPricePerLiter, refuelMinutesPerStep } = CONFIG.car;
  if (state.location !== 'shop') return { ok: false, msg: 'ガソリンスタンドは店の近くにある' };
  const room = tankLiters - state.fuel;
  const add = Math.min(liters, room);
  if (add <= 0) return { ok: false, msg: 'タンクは満タンです' };
  const cost = Math.round(add * gasPricePerLiter);
  if (state.money < cost) return { ok: false, msg: '所持金が足りない' };
  state.money -= cost;
  state.fuel = +(state.fuel + add).toFixed(1);
  addLog(state, `給油：${add}L（${yen(cost)}）`);
  return { ok: true, minutes: Math.ceil(add / CONFIG.car.refuelLitersPerStep) * refuelMinutesPerStep };
}

export function roadService(state) {
  const { roadServiceFee, roadServiceMinutes, roadServiceLiters } = CONFIG.car;
  if (state.fuel >= CONFIG.car.fuelPerDrive) return { ok: false, msg: '燃料は足りている' };
  if (state.money < roadServiceFee) return { ok: false, msg: '所持金が足りない' };
  state.money -= roadServiceFee;
  state.fuel = +(state.fuel + roadServiceLiters).toFixed(1);
  addLog(state, `ロードサービスで${roadServiceLiters}L届いた（${yen(roadServiceFee)}）`);
  return { ok: true, minutes: roadServiceMinutes };
}

// 車で移動（燃料を使う）
export function drive(state, to) {
  if (state.location === to) return { ok: false, msg: 'すでにその場所にいる' };
  const need = CONFIG.car.fuelPerDrive;
  if (state.fuel < need) return { ok: false, msg: 'ガソリンが足りない（ガソリンスタンドへ、または燃料切れのロードサービス）' };
  state.fuel = +(state.fuel - need).toFixed(1);
  const events = advance(state, CONFIG.car.driveMinutes);
  state.location = to;
  addLog(state, to === 'farm' ? '車で畑に着いた' : '車で店に戻った');
  return { ok: true, events };
}

// ----- 裏手の直売（食材は 100g 単位で売る） -----

function baseValueOf(name) {
  const base = name.split('（')[0];            // 切った食材は元の食材の値段で見る
  const s = SHOP_BY_NAME[base];
  if (s) return s.price * CONFIG.stall.baseMultiplier;   // 100gあたり
  return 150;                                              // 畑の収穫物 100gあたり
}

export function listStock(state, name, grams, pricePer100g) {
  const have = state.stock[name] ?? 0;
  if (have < grams) return { ok: false, msg: '在庫が足りない' };
  state.stock[name] -= grams;
  cleanStock(state);
  state.listings.push({ id: newId(), kind: 'g', name, qty: grams, base: baseValueOf(name), price: pricePer100g, quality: 70 });
  return { ok: true };
}

// 店主が自分の料理を食べる（空腹が満たされ、やる気が戻る）
export function eatPlate(state, plateId) {
  const idx = state.plates.findIndex(p => p.id === plateId);
  if (idx < 0) return { ok: false, msg: '料理が見つからない' };
  const plate = state.plates.splice(idx, 1)[0];
  eat(state.player, plate.kcal);
  addLog(state, `${plate.dish}を食べた（${plate.kcal}kcal・空腹が満たされた）`);
  return { ok: true };
}

export function listPlate(state, plateId, price) {
  const idx = state.plates.findIndex(p => p.id === plateId);
  if (idx < 0) return { ok: false, msg: '料理が見つからない' };
  const plate = state.plates.splice(idx, 1)[0];
  const base = 1500 + dishInfo(plate.dish).rarity * 1500 + plate.kcal * 2;
  state.listings.push({ id: newId(), kind: 'plate', name: plate.dish, qty: 1, base, price, quality: plate.quality, plate });
  return { ok: true };
}

export function withdrawListing(state, id) {
  const l = state.listings.find(x => x.id === id);
  if (!l) return { ok: false, msg: '出品が見つからない' };
  state.listings = state.listings.filter(x => x.id !== id);
  if (l.kind === 'g') state.stock[l.name] = (state.stock[l.name] ?? 0) + l.qty;
  else state.plates.push(l.plate);
  return { ok: true };
}

// 売れるかどうか：値段が基準より高いほど売れにくい。品質と運も影響する。
export function salesRoll(listing, rng = Math.random) {
  const ratio = listing.price / listing.base;
  const luck = 0.6 + rng() * 0.8;
  const chance = clamp(0.6 * Math.exp(-2.5 * (ratio - 1)) * (0.5 + listing.quality / 100) * luck, 0, 0.9);
  return rng() < chance;
}

function hourlySales(state, events, rng) {
  for (const l of [...state.listings]) {
    if (l.qty <= 0 || !salesRoll(l, rng)) continue;
    let revenue, sold;
    if (l.kind === 'g') {
      sold = Math.min(100, l.qty);
      revenue = l.price * sold / 100;
      l.qty -= sold;
    } else {
      sold = 1; revenue = l.price; l.qty = 0;
    }
    state.money += revenue;
    addLog(state, `裏手で${l.name}${l.kind === 'g' ? `${sold}g` : '1皿'}が売れた（+${yen(revenue)}）`);
    events.push({ type: 'sold', listing: l });
    if (l.qty <= 0) state.listings = state.listings.filter(x => x.id !== l.id);
  }
}

// ----- 来店客の提供 -----

// 評判による来客の倍率（来店と電話の確率に掛ける）。0 で 0.6、50 で 0.95、100 で 1.3。
export function reputationFactor(rep) {
  return clamp(0.6 + 0.7 * rep / 100, 0.6, 1.3);
}
// 支払いの割合（R26）。良い＝提案価格、普通＝7 割、悪い（量が大きくずれる・出来が 40 未満）＝4 割。
// 量の判定と出来の段階の、低い方で決まる（出来の段階：60 以上が良、40 未満が悪）。
export const PAY_SHARE = { good: 1, ok: 0.7, bad: 0.4 };
const BAD_QUALITY_REP = -2;   // 出来が 40 未満のときの評判の増減（R26。config.js に移すのは後で）
export function payShare(verdict, quality) {
  const byPortion = { good: PAY_SHARE.good, ok: PAY_SHARE.ok }[verdict] ?? PAY_SHARE.bad;
  const byQuality = quality >= 60 ? PAY_SHARE.good : quality >= 40 ? PAY_SHARE.ok : PAY_SHARE.bad;
  return Math.min(byPortion, byQuality);
}
// 料理の量の判定。目安 kcal（注文の合計）に対する、実際の kcal の比で満足度が決まる。
export function judgeMeal(actual, target) {
  const r = actual / target;
  const m = CONFIG.meal;
  if (r < m.refuseLow || r > m.refuseHigh) return { verdict: 'refused', ratio: r };
  if (r >= m.goodLow && r <= m.goodHigh) return { verdict: 'good', ratio: r };
  if (r >= m.okLow && r <= m.okHigh) return { verdict: 'ok', ratio: r };
  if (r > m.okHigh) return { verdict: 'overEaten', ratio: r };
  return { verdict: 'underFed', ratio: r };
}

function tryServe(state, o, events, rng = Math.random) {
  const used = [];
  for (const name of o.dishes) {
    const plate = state.plates.find(p => p.dish === name && !used.includes(p));
    if (!plate) return false;
    used.push(plate);
  }
  const kcal = used.reduce((s, p) => s + p.kcal, 0);
  // 味の要望への合い具合と、料理そのものの出来を合わせて評価する
  const avgQ = used.reduce((s, p) => s + p.quality, 0) / used.length;
  const avgFit = used.reduce((s, p) => s + tasteFit(p, o.request), 0) / used.length;
  const finalQ = (avgQ + avgFit) / 2;
  const { verdict, ratio } = judgeMeal(kcal, o.kcal);
  const R = CONFIG.reputation;
  const pct = Math.round(ratio * 100);

  if (verdict === 'refused') {
    state.reputation = clamp(state.reputation + R.refused, 0, 100);
    addLog(state, `客は ${kcal}kcal（目安の${pct}%）で受け取り拒否（評判 ${R.refused}）`);
    finish(state, o, events, 'refused', { pay: 0, share: 0 });
    return true;
  }

  state.plates = state.plates.filter(p => !used.includes(p));
  const complaint = rollComplaint(rng, { quality: finalQ, request: o.request });
  let gain = { good: R.good, ok: R.ok, overEaten: R.overEaten, underFed: R.underFed }[verdict];
  const share = payShare(verdict, finalQ);
  const pay = Math.round(o.price * share);
  if (verdict === 'good' && finalQ >= 80) gain += 1;
  if (finalQ < 40) gain += BAD_QUALITY_REP;   // 出来が悪いと、評判が下がる（R26）
  if (complaint) gain -= 1;
  state.money += pay;
  state.reputation = clamp(state.reputation + gain, 0, 100);
  const label = { good: '満足', ok: '普通', overEaten: '食べきれず残した', underFed: '少なくて不満' }[verdict];
  const req = o.request ? `（要望：${o.request.label}）` : '';
  addLog(state, `提供${req}（${label}・${kcal}kcal／目安の${pct}%・出来${Math.round(finalQ)}・支払い${Math.round(share * 100)}%）+${yen(pay)}・評判 ${gain >= 0 ? '+' : ''}${gain}${complaint ? '・文句を言われた' : ''}`);
  if (rollReview(rng, { quality: finalQ, complaint })) {
    const stars = reviewStars({ quality: finalQ, complaint });
    const avgSalt = used.reduce((s, p) => s + (p.saltRatio ?? 1), 0) / used.length;
    const maxChar = Math.max(...used.map(p => p.char ?? 0));
    const avgCoreC = used.reduce((s, p) => s + (p.coreC ?? 75), 0) / used.length;
    const text = reviewComment(rng, {
      stars,
      quality: finalQ,
      request: o.request,
      fit: avgFit,
      kcal,
      targetKcal: o.kcal,
      price: o.price,
      suggested: o.suggested,
      saltRatio: avgSalt,
      char: maxChar,
      coreC: avgCoreC,
      complaint,
    });
    state.reviews.push({ day: dayOf(state.now), dish: o.dishes.join('、'), stars, text });
    if (state.reviews.length > 30) state.reviews.shift();
    addLog(state, `客が口コミを書いた（★${stars}）`);
  }
  finish(state, o, events, verdict, { pay, share });
  return true;
}

function finish(state, o, events, result, extra = {}) {
  o.status = 'done';
  state.accepted = state.accepted.filter(x => x.id !== o.id);
  events.push({ type: 'leave', order: o, result, ...extra });
}

// ----- 時間の進行 -----

// minutes 分進める。夜 24:00 になったら翌 6:00 まで眠る（残りの分は打ち切り）。
export function advance(state, minutes, rng = Math.random) {
  const events = [];
  let remaining = minutes;
  while (remaining > 0) {
    state.now += 1;
    remaining -= 1;
    if (minuteOf(state.now) === 0) {
      state.now += CONFIG.wakeMinute;
      newDay(state, events, rng);
      addLog(state, `翌朝になった（天気：${weatherLabel(state.weather)}）`);
      break;
    }
    tick(state, events, rng);
  }
  return events;
}

function tick(state, events, rng) {
  state.deliveries = state.deliveries.filter(d => {
    if (state.now < d.at) return true;
    for (const [n, q] of Object.entries(d.items)) {
      state.stock[n] = (state.stock[n] ?? 0) + q;
    }
    addLog(state, `配送が届いた：${Object.entries(d.items).map(([n, q]) => `${n} ${q}`).join('、')}`);
    return false;
  });

  rollCustomers(state, events, rng);
  tickPlayer(state.player, 1);

  for (const o of [...state.accepted]) {
    if (o.status === 'accepted' && state.now >= o.arriveAt) {
      o.status = 'arrived';
      addLog(state, `客が来店した（${o.dishes.join('、')}）`);
      events.push({ type: 'arrive', order: o });
    }
    if (o.status === 'arrived' && !tryServe(state, o, events, rng) && state.now >= o.deadline) {
      state.reputation = clamp(state.reputation + CONFIG.reputation.failed, 0, 100);
      addLog(state, `料理が間に合わず失注（評判 ${CONFIG.reputation.failed}）`);
      finish(state, o, events, 'failed');
    }
  }

  if (minuteOf(state.now) % 60 === 0) hourlySales(state, events, rng);
}

function newDay(state, events, rng) {
  const f = CONFIG.fixedCosts;
  const fixed = f.rentPerDay + f.utilitiesPerDay + f.waterPerDay;
  state.money -= fixed;
  addLog(state, `固定費を支払い（家賃・光熱費・水道 計${yen(fixed)}）`);
  state.weather = state.nextWeather ?? randomWeather(rng);
  const next = rollWeatherForecast(rng);
  state.weatherForecast = next.forecast;
  state.nextWeather = next.actual;
  state.demand = rollDemand(rng);
  for (const r of dailyFarmTick(state.plots, state.weather, rng)) addLog(state, r);
  // 受付していない注文は 1 日過ぎたら流れる
  state.incoming = state.incoming.filter(o => o.createdAt >= state.now - DAY);
}

export function weatherLabel(w) {
  return { sunny: '晴れ', cloudy: '曇り', rain: '雨', hot: '猛暑' }[w] ?? w;
}
