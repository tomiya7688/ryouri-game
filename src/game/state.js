import { CONFIG } from '../config.js';
import { DISHES } from '../data/dishes.js';
import { SHOP_ITEMS } from '../data/ingredients.js';
import { CROPS } from '../data/crops.js';
import { createPlots, dailyFarmTick, randomWeather, plotAction, clamp } from './farm.js';

const DAY = 1440;
const DISH_BY_NAME = Object.fromEntries(DISHES.map(d => [d.name, d]));
const SHOP_BY_NAME = Object.fromEntries(SHOP_ITEMS.map(i => [i.name, i]));

let nextId = 1;
const newId = () => nextId++;

// 状態。時刻 now は「0日目 0:00 からの経過分」。day は now を 1440 で割った値 + 1。
export function createState(rng = Math.random) {
  return {
    now: (CONFIG.startDay - 1) * DAY + CONFIG.startMinute,
    money: CONFIG.startMoney,
    reputation: CONFIG.shop.startReputation,
    location: 'shop',        // 'shop' | 'farm'
    weather: randomWeather(rng),
    stock: {},               // 食材・種・肥料・収穫物 name -> qty
    plates: [],              // 料理 { id, dish, kcal, quality }
    deliveries: [],          // 配送中 { id, items: {name: qty}, at }
    incoming: [],            // 未受付の注文
    accepted: [],            // 受付済み（夜の来店待ち）
    ringing: null,           // 電話が鳴っている { at }
    listings: [],            // 裏手の直売 { id, name, qty, base, price, quality, plate? }
    plots: createPlots(),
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

// ----- 注文 -----

// 1食分（1〜4品、合計 kcal が目標 ±10%）を組み立てる
export function composeMeal(rng = Math.random) {
  const target = CONFIG.meal.kcalTarget;
  const lo = target * (1 - CONFIG.meal.goodTolerance);
  const hi = target * (1 + CONFIG.meal.goodTolerance);
  let best = null;
  for (let attempt = 0; attempt < 400; attempt++) {
    const k = 1 + Math.floor(rng() * 4);
    const picks = [];
    const pool = [...DISHES];
    for (let i = 0; i < k && pool.length; i++) {
      const idx = Math.floor(rng() * pool.length);
      picks.push(pool.splice(idx, 1)[0]);
    }
    const sum = picks.reduce((s, d) => s + d.kcal, 0);
    if (sum >= lo && sum <= hi) return picks.map(d => d.name);
    if (!best || Math.abs(sum - target) < Math.abs(best.sum - target)) best = { sum, names: picks.map(d => d.name) };
  }
  return best.names;
}

export function suggestedPrice(dishNames) {
  const avgRarity = dishNames.reduce((s, n) => s + dishInfo(n).rarity, 0) / dishNames.length;
  const { priceMin, priceMax, priceStep } = CONFIG.shop;
  const f = clamp(((avgRarity - 1) / 4) * 0.7 + 0.15, 0, 1);
  const raw = priceMin + f * (priceMax - priceMin);
  return Math.round(raw / priceStep) * priceStep;
}

function makeOrder(state, channel, rng) {
  const dishes = composeMeal(rng);
  const kcal = dishes.reduce((s, n) => s + dishInfo(n).kcal, 0);
  return {
    id: newId(), channel, dishes, kcal,
    suggested: suggestedPrice(dishes),
    price: null,
    createdAt: state.now,
    arriveAt: null, deadline: null,
    status: 'incoming',
  };
}

// 毎分の抽選で来店・電話を発生させる
function rollCustomers(state, events, rng) {
  const m = minuteOf(state.now);
  if (m >= CONFIG.walkInStart && m < CONFIG.walkInEnd && state.incoming.length < CONFIG.orders.maxIncoming) {
    if (rng() < CONFIG.orders.walkInPerHour / 60) {
      const o = makeOrder(state, 'walkin', rng);
      state.incoming.push(o);
      addLog(state, '来店客が注文を頼んでいる（注文ボードで確認）');
      events.push({ type: 'walkin', order: o });
    }
  }
  if (m >= CONFIG.phoneStart && m < CONFIG.phoneEnd && !state.ringing) {
    if (rng() < CONFIG.orders.phonePerHour / 60) {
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
  o.price = price;
  o.status = 'accepted';
  // 客は翌日の 17:00〜21:00 のランダムな時刻に来店する
  o.arriveAt = (dayIndex + 1) * DAY + CONFIG.dinnerMinute + Math.floor(rng() * (CONFIG.serviceEndMinute - CONFIG.dinnerMinute));
  o.deadline = (dayIndex + 1) * DAY + CONFIG.serviceEndMinute;
  state.incoming = state.incoming.filter(x => x.id !== id);
  state.accepted.push(o);
  addLog(state, `注文を受付（${price.toLocaleString()}円）：${o.dishes.join('、')}`);
  return { ok: true };
}

export function declineOrder(state, id) {
  const o = state.incoming.find(x => x.id === id);
  if (!o) return { ok: false, msg: '注文が見つからない' };
  state.incoming = state.incoming.filter(x => x.id !== id);
  state.reputation = clamp(state.reputation + CONFIG.reputation.declined, 0, 100);
  addLog(state, `注文を断った（評判 ${CONFIG.reputation.declined}）`);
  return { ok: true };
}

// ----- 通販 -----

export function buyOnline(state, name, qty = 1) {
  let unit, hours;
  if (name.startsWith('種:')) {
    const crop = name.slice(2);
    const c = CROPS[crop];
    if (!c) return { ok: false, msg: '不明な種' };
    unit = c.seedPrice; hours = c.seedHours;
  } else {
    const item = SHOP_BY_NAME[name];
    if (!item) return { ok: false, msg: '通販で扱っていない' };
    unit = item.price; hours = item.hours;
  }
  const cost = unit * qty;
  if (state.money < cost) return { ok: false, msg: '所持金が足りない' };
  state.money -= cost;
  state.deliveries.push({ id: newId(), items: { [name]: qty }, at: state.now + hours * 60 });
  addLog(state, `ネット注文：${name} ×${qty}（${hours}時間後に届く）`);
  return { ok: true, msg: `${name} ×${qty} を注文した（${hours}時間後に届く）` };
}

// ----- 調理 -----

export function canCook(state, dishName) {
  const d = dishInfo(dishName);
  if (!d) return { ok: false, msg: '不明な料理' };
  const missing = Object.entries(d.ingredients).filter(([n, q]) => (state.stock[n] ?? 0) < q).map(([n]) => n);
  if (missing.length) return { ok: false, msg: `食材が足りない：${missing.join('、')}`, missing };
  return { ok: true };
}

export function cook(state, dishName, portion = 1, rng = Math.random) {
  const d = dishInfo(dishName);
  const check = canCook(state, dishName);
  if (!check.ok) return check;
  for (const [n, q] of Object.entries(d.ingredients)) state.stock[n] -= q;
  cleanStock(state);
  const quality = Math.round(clamp(60 + rng() * 40, 0, 100));
  state.plates.push({ id: newId(), dish: dishName, kcal: Math.round(d.kcal * portion), quality, portion });
  addLog(state, `${dishName}を調理した（${Math.round(d.kcal * portion)}kcal・品質${quality}）`);
  return { ok: true, minutes: d.cookMinutes };
}

function cleanStock(state) {
  for (const k of Object.keys(state.stock)) if (state.stock[k] <= 0) delete state.stock[k];
}

// ----- 畑 -----

export function farmAction(state, plotId, action, arg) {
  const p = state.plots[plotId];
  if (!p) return { ok: false, msg: '区画がない' };
  if (action === 'plant') {
    if ((state.stock[seedName(arg)] ?? 0) < 1) return { ok: false, msg: `${arg}の種がない` };
  }
  if (action === 'fertilize' && (state.stock['肥料:化成肥料'] ?? 0) < 1) return { ok: false, msg: '肥料がない' };
  const r = plotAction(p, action, arg);
  if (!r.ok) return r;
  if (r.consumeSeed) state.stock[seedName(r.consumeSeed)] -= 1;
  if (r.consumeFert) state.stock['肥料:化成肥料'] -= 1;
  if (r.produce) {
    const { name, count, quality } = r.produce;
    state.stock[name] = (state.stock[name] ?? 0) + count;
    addLog(state, `${name}を${count}個収穫（品質${quality}）`);
  }
  cleanStock(state);
  return r;
}

// ----- 裏手の直売 -----

function baseValueOf(name) {
  const s = SHOP_BY_NAME[name];
  if (s) return s.price * 1.3;
  if (CROPS[name]) return 300;
  return 500;
}

export function listStock(state, name, qty, price) {
  const have = state.stock[name] ?? 0;
  if (have < qty) return { ok: false, msg: '在庫が足りない' };
  state.stock[name] -= qty;
  cleanStock(state);
  state.listings.push({ id: newId(), kind: 'stock', name, qty, base: baseValueOf(name), price, quality: 70 });
  return { ok: true };
}

export function listPlate(state, plateId, price) {
  const idx = state.plates.findIndex(p => p.id === plateId);
  if (idx < 0) return { ok: false, msg: '料理が見つからない' };
  const plate = state.plates.splice(idx, 1)[0];
  const d = dishInfo(plate.dish);
  const base = 1500 + d.rarity * 1500 + plate.kcal * 2;
  state.listings.push({ id: newId(), kind: 'plate', name: plate.dish, qty: 1, base, price, quality: plate.quality, plate });
  return { ok: true };
}

export function withdrawListing(state, id) {
  const l = state.listings.find(x => x.id === id);
  if (!l) return { ok: false, msg: '出品が見つからない' };
  state.listings = state.listings.filter(x => x.id !== id);
  if (l.kind === 'stock') state.stock[l.name] = (state.stock[l.name] ?? 0) + l.qty;
  else state.plates.push(l.plate);
  return { ok: true };
}

// 売れるかどうか：値段が基準より高いほど売れにくい。運と品質も影響する。
export function salesRoll(listing, rng = Math.random) {
  const ratio = listing.price / listing.base;
  const luck = 0.6 + rng() * 0.8;
  const chance = clamp(0.6 * Math.exp(-2.5 * (ratio - 1)) * (0.5 + listing.quality / 100) * luck, 0, 0.9);
  return rng() < chance;
}

function hourlySales(state, events, rng) {
  for (const l of [...state.listings]) {
    if (l.qty <= 0) continue;
    if (salesRoll(l, rng)) {
      l.qty -= 1;
      state.money += l.price;
      addLog(state, `裏手で${l.name}が売れた（+${l.price.toLocaleString()}円）`);
      events.push({ type: 'sold', listing: l });
      if (l.qty <= 0) state.listings = state.listings.filter(x => x.id !== l.id);
    }
  }
}

// ----- 来店客の提供 -----

function tryServe(state, o, events) {
  // 料理名ごとに 1 皿ずつ使う
  const used = [];
  for (const name of o.dishes) {
    const plate = state.plates.find(p => p.dish === name && !used.includes(p));
    if (!plate) return false;
    used.push(plate);
  }
  const kcal = used.reduce((s, p) => s + p.kcal, 0);
  const target = CONFIG.meal.kcalTarget;
  const dev = Math.abs(kcal - target) / target;
  const avgQ = used.reduce((s, p) => s + p.quality, 0) / used.length;
  const r = CONFIG.reputation;

  if (dev > CONFIG.meal.okTolerance) {
    state.reputation = clamp(state.reputation + r.refused, 0, 100);
    addLog(state, `客が ${kcal}kcal の食事を受け取り拒否（評判 ${r.refused}）`);
    o.status = 'done';
    state.accepted = state.accepted.filter(x => x.id !== o.id);
    events.push({ type: 'leave', order: o, result: 'refused' });
    return true;
  }
  state.plates = state.plates.filter(p => !used.includes(p));
  state.money += o.price;
  let gain = dev <= CONFIG.meal.goodTolerance ? r.servedGood : r.served;
  if (avgQ >= 80) gain += 1;
  state.reputation = clamp(state.reputation + gain, 0, 100);
  addLog(state, `提供完了：${o.dishes.join('、')}（${kcal}kcal）+${o.price.toLocaleString()}円・評判 +${gain}`);
  o.status = 'done';
  state.accepted = state.accepted.filter(x => x.id !== o.id);
  events.push({ type: 'leave', order: o, result: 'served' });
  return true;
}

// ----- 時間の進行 -----

// minutes 分進める。夜 24:00 になったら翌 6:00 まで眠って（残りの分は打ち切り）、農地の日次処理を行う。
export function advance(state, minutes, rng = Math.random) {
  const events = [];
  let remaining = minutes;
  while (remaining > 0) {
    state.now += 1;
    remaining -= 1;

    if (minuteOf(state.now) === 0) {
      // 就寝 → 翌朝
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
  // 配送
  state.deliveries = state.deliveries.filter(d => {
    if (state.now >= d.at) {
      for (const [n, q] of Object.entries(d.items)) state.stock[n] = (state.stock[n] ?? 0) + q;
      addLog(state, `配送が届いた：${Object.entries(d.items).map(([n, q]) => `${n}×${q}`).join('、')}`);
      return false;
    }
    return true;
  });

  rollCustomers(state, events, rng);

  // 夜の来店
  for (const o of [...state.accepted]) {
    if (o.status === 'accepted' && state.now >= o.arriveAt) {
      o.status = 'arrived';
      addLog(state, `客が来店した（${o.dishes.join('、')}）`);
      events.push({ type: 'arrive', order: o });
    }
    if (o.status === 'arrived') {
      if (!tryServe(state, o, events) && state.now >= o.deadline) {
        o.status = 'done';
        state.reputation = clamp(state.reputation + CONFIG.reputation.failed, 0, 100);
        state.accepted = state.accepted.filter(x => x.id !== o.id);
        addLog(state, `料理が間に合わず失注（評判 ${CONFIG.reputation.failed}）`);
        events.push({ type: 'leave', order: o, result: 'failed' });
      }
    }
  }

  // 1 時間ごとに直売の判定
  if (minuteOf(state.now) % 60 === 0) hourlySales(state, events, rng);
}

function newDay(state, events, rng) {
  state.weather = randomWeather(rng);
  const report = dailyFarmTick(state.plots, state.weather, rng);
  for (const r of report) addLog(state, r);
  // 受付していない注文は 1 日過ぎたら自動で流れる
  state.incoming = state.incoming.filter(o => o.createdAt >= state.now - DAY);
}

export function weatherLabel(w) {
  return { sunny: '晴れ', cloudy: '曇り', rain: '雨', hot: '猛暑' }[w] ?? w;
}

// 車で畑へ（または店へ）移動
export function drive(state, to) {
  if (state.location === to) return { ok: false, msg: 'すでにその場所にいる' };
  const events = advance(state, CONFIG.car.driveMinutes);
  state.location = to;
  addLog(state, to === 'farm' ? '車で畑に着いた' : '車で店に戻った');
  return { ok: true, events };
}
