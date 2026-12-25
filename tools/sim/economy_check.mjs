#!/usr/bin/env node
// 経済の確認（シミュレーション）。読むだけで、ゲームのコードとデータは変えない。
//
// 使い方:
//   node tools/sim/economy_check.mjs [--seed 24] [--days 30] [--step 5]
//
// src/game の本体（state.js ほか）を直接読み込み、乱数は seed で固定して、
// 自動プレイヤーを 30 日（既定）ぶん動かす。同じ引数なら同じ結果になる。
//
// 自動プレイヤーの動き（step 分ごとに判断する）:
//   1. 電話が鳴っていれば、すぐ出る
//   2. 来た注文は、全部、提案価格（o.suggested）で受ける
//   3. 受付済みで未提供の料理が足りなければ、通販で材料を買う（標準の分量。
//      配送の時間は買った時点から数える。届くまでは在庫に入らない）
//   4. 切る食材は、丸ごと 1 個を買って、目標の切り方の切り目を入れる（ピースが範囲に入る割り方）
//   5. 材料がそろった料理は、標準の分量・標準の加熱時間・既定の火加減で作る（調味はしない）
//   6. 来店した客への提供は、ゲームが自動で行う（料理がそろっていれば）
//
// 数えるもの（一覧は出力の先頭の説明を見る）:
//   注文の数（日ごと・経路ごと）、提供の結果、買えない・間に合わない注文、材料費と売上、
//   固定費、所持金と評判の推移、材料の使い残し（購入 = 使用 + 切りロス + 在庫 の確認）。

import { createHash } from 'node:crypto';
import { CONFIG } from '../../src/config.js';
import { DISHES } from '../../src/data/dishes.js';
import { INGREDIENTS, SHOP_ITEMS } from '../../src/data/ingredients.js';
import { CROPS } from '../../src/data/crops.js';
import { CUT_ITEMS, SHAPES, CutSession, weightOfWhole } from '../../src/game/cutting.js';
import { DEFAULT_HEAT } from '../../src/game/cooking.js';
import {
  createState, advance, acceptOrder, answerPhone, cook, canCook, startCutting, finishCutting,
  buyOnline, dayOf, dishInfo,
} from '../../src/game/state.js';

// ---------- 引数 ----------
const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? Number(args[i + 1]) : def;
};
const SEED = opt('seed', 24);
const DAYS = opt('days', 30);
const STEP = opt('step', 5);

const DAY = 1440;
// 食材の値段のシナリオ（この実行の中だけ。data/ingredients.js は変えない）。
// 通販の値段（100g あたり）に掛ける倍率。1 は data の値そのまま（その場合 30 日で +274%）。既定 55 は目安の範囲の中ほど。
const ING_SCALE = opt('ing', 55);
for (const i of SHOP_ITEMS) i.price = Math.round(i.price * ING_SCALE);
const SHOP = Object.fromEntries(SHOP_ITEMS.map(i => [i.name, i]));
const FIXED_PER_DAY = CONFIG.fixedCosts.rentPerDay + CONFIG.fixedCosts.utilitiesPerDay + CONFIG.fixedCosts.waterPerDay;
const YIELD = w => Math.round(w * 0.97);          // 切ったあとの重さ（finishCutting と同じ式）
const STROKE_MIN = 0.3, CUT_BASE_MIN = 2;         // finishCutting の時間（分）
const HHMM = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

// 決定的な乱数（mulberry32）
function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

// ---------- 切り目の計画（丸ごと → 目標の切り方） ----------
// 範囲 [a, b] のピースになるように、等間隔で切り目を入れる。'full' は切らない。
function spacingCuts(len, range) {
  if (range === 'full') return [];
  const [a, b] = range;
  const n = Math.ceil(len / (b * 0.95));           // 余裕をみて上限の 95% に合わせる
  const sp = len / n;
  if (sp < a) return null;
  return Array.from({ length: n - 1 }, (_, k) => sp * (k + 1));
}
// 切り方の 1 本ずつの動き（CutSession.stroke の引数）。無理なら null
function cutStrokes(name, shape) {
  const dims = CUT_ITEMS[name];
  const t = SHAPES[shape];
  if (!dims || !t) return null;
  const [L, W] = dims;
  const xs = spacingCuts(L, t.dx), zs = spacingCuts(W, t.dz);
  if (!xs || !zs) return null;
  const strokes = [];
  for (const x of xs) strokes.push([x, -1, x, W + 1]);   // 横切り
  for (const z of zs) strokes.push([-1, z, L + 1, z]);   // 縦切り
  return strokes;
}

// ---------- 静的な分析（料理ごと） ----------
// 買えない材料（通販になく、畑にも頼らない場合）・買ってから届くまでの最長時間・切る時間を数える
const STATIC = new Map();
function staticOf(d) {
  if (STATIC.has(d.name)) return STATIC.get(d.name);
  const unbuyable = [], issues = [];
  let leadH = 0, cutMin = 0, costList = 0;
  const cutUses = [];   // 切る食材：1 皿の量 ／ 買う丸ごとの重さ（切りロスの見積もり）
  for (const [n, g] of Object.entries(d.ingredients)) {
    if (n === '水') continue;
    if (!INGREDIENTS[n]) issues.push(`食材データなし:${n}`);
    const cut = d.cut?.[n];
    if (!SHOP[n]) { unbuyable.push(n); continue; }
    leadH = Math.max(leadH, SHOP[n].hours);
    if (cut) {
      const strokes = cutStrokes(n, cut);
      if (!CUT_ITEMS[n]) issues.push(`切れない食材:${n}`);
      else if (!SHAPES[cut]) issues.push(`不明な切り方:${cut}`);
      else if (!strokes) issues.push(`切り方が範囲に合わない:${n}・${cut}`);
      else {
        const w = weightOfWhole(n), wholes = Math.ceil(g / YIELD(w));
        cutMin += wholes * (CUT_BASE_MIN + strokes.length * STROKE_MIN);
        costList += wholes * w * SHOP[n].price / 100;
        cutUses.push({ dish: d.name, n, cut, need: g, bought: wholes * w, leftShare: 1 - g / (wholes * YIELD(w)) });
      }
    } else costList += g * SHOP[n].price / 100;
  }
  for (const k of Object.keys(d.cut ?? {})) if (!(k in d.ingredients)) issues.push(`切り指定の食材が材料にない:${k}`);
  const s = { name: d.name, unbuyable, leadH, cutMin, costList, issues, cutUses, work: cutMin + d.cookMinutes,
              readyEstMin: leadH * 60 + cutMin + d.cookMinutes };
  STATIC.set(d.name, s);
  return s;
}

// ---------- シミュレーション ----------
function runSim({ seed, days, step }) {
  const rng = mulberry32(seed);
  return simulate(rng, days, step);
}

function simulate(rng, days, step) {
  const state = createState(rng);
  const money0 = state.money, rep0 = state.reputation;
  const startDay = dayOf(state.now);
  const recs = new Map();        // order id -> 記録
  const rows = new Map();        // day -> 日ごとの集計
  const acc = {
    purchases: 0, gas: 0, cooks: 0, cutOps: 0, cutStrokes: 0,
    purchasedG: {}, usedG: {}, cutLossG: {}, buyFail: {}, plateQ: [], reasons: {}, payShare: {},
    blockedSteps: 0,
  };
  const bump = (o, k, v) => { o[k] = (o[k] ?? 0) + v; };

  const rowFor = day => {
    if (!rows.has(day)) rows.set(day, {
      day, walkin: 0, phone: 0, accepted: 0, good: 0, ok: 0, overEaten: 0, underFed: 0,
      refused: 0, failed: 0, purchases: 0, gas: 0, moneyStart: state.money, repStart: state.reputation,
      demand: state.demand,
    });
    return rows.get(day);
  };

  // 新しく来た注文を記録する
  function sync() {
    rowFor(dayOf(state.now));
    for (const o of state.incoming) {
      if (recs.has(o.id)) continue;
      const rec = {
        id: o.id, channel: o.channel, dishes: [...o.dishes], day: dayOf(o.createdAt), createdAt: o.createdAt,
        suggested: o.suggested, price: null, acceptAt: null, deadline: null, result: null,
        readyAt: null, unbuyable: [], readyEst: null,
      };
      recs.set(o.id, rec);
      rowFor(rec.day)[rec.channel]++;
    }
  }

  // 提供の結果（leave）を記録する
  function handleEvents(events) {
    for (const ev of events) {
      if (ev.type !== 'leave') continue;
      const rec = recs.get(ev.order.id);
      if (rec) { rec.result = ev.result; rec.pay = ev.pay ?? 0; rec.share = ev.share ?? 0; }
      if (ev.share != null) bump(acc.payShare, `${Math.round(ev.share * 100)}%`, 1);
      rowFor(dayOf(state.now))[ev.result]++;
    }
  }

  function advanceBy(minutes) {
    if (minutes <= 0) return;
    handleEvents(advance(state, minutes, rng));
  }

  const pendingOf = n => state.deliveries.reduce((s, d) => s + (d.items[n] ?? 0), 0);
  const availRaw = n => (state.stock[n] ?? 0) + pendingOf(n);
  const availCut = (n, cut) => {
    const w = weightOfWhole(n);
    const wholes = Math.floor(((state.stock[n] ?? 0) + pendingOf(n)) / w);
    return (state.stock[`${n}（${cut}）`] ?? 0) + wholes * YIELD(w);
  };

  // 通販で買う（買えたら支払いを記録）
  function buy(name, grams) {
    const m0 = state.money;
    const r = buyOnline(state, name, grams);
    if (!r.ok) { bump(acc.buyFail, name, 1); return false; }
    const day = rowFor(dayOf(state.now));
    acc.purchases += m0 - state.money; day.purchases += m0 - state.money;
    bump(acc.purchasedG, name, grams);
    return true;
  }

  // 丸ごと 1 個を切る（目標の切り方の切り目を入れて、切った食材を在庫に入れる）
  function cutOne(name, shape) {
    const r = startCutting(state, name, shape);
    if (!r.ok) return false;
    const session = new CutSession(name, shape);
    for (const s of cutStrokes(name, shape)) session.stroke(...s);
    const fin = finishCutting(state, session, r.weight, rng);
    acc.cutOps++; acc.cutStrokes += session.strokes;
    bump(acc.cutLossG, name, r.weight - YIELD(r.weight));
    handleEvents(fin.events);
    return true;
  }

  // 料理を標準の分量と時間で作る
  function doCook(dn) {
    const d = dishInfo(dn);
    const m0 = state.money;
    const r = cook(state, dn, undefined, rng, { heat: DEFAULT_HEAT, minutes: d.cookMinutes });
    if (!r.ok) return false;
    const gas = m0 - state.money;
    acc.gas += gas; rowFor(dayOf(state.now)).gas += gas; acc.cooks++;
    for (const [n, g] of Object.entries(d.ingredients)) {
      if (n !== '水') bump(acc.usedG, n, g);
    }
    const plate = state.plates[state.plates.length - 1];
    acc.plateQ.push(plate.quality);
    for (const reason of plate.reasons) bump(acc.reasons, reason.split('（')[0], 1);
    advanceBy(r.minutes);
    return true;
  }

  // 材料をそろえて、作る（受付済みで、まだ料理がない分だけ）
  function produce() {
    const have = {};
    for (const p of state.plates) have[p.dish] = (have[p.dish] ?? 0) + 1;
    const todo = [];
    for (const o of state.accepted) {
      for (const dn of o.dishes) {
        if ((have[dn] ?? 0) > 0) have[dn]--; else todo.push(dn);
      }
    }
    const ledger = new Map();    // 今回の判断での、使う予定を引いた残り（重複して買わないため）
    for (const dn of todo) {
      const d = dishInfo(dn);
      const st = staticOf(d);
      if (st.unbuyable.length) { acc.blockedSteps++; continue; }
      const plan = [];
      for (const [n, g] of Object.entries(d.ingredients)) {
        if (n === '水') continue;
        const cut = d.cut?.[n] ?? null;
        const key = cut ? `${n}（${cut}）` : n;
        if (!ledger.has(key)) ledger.set(key, cut ? availCut(n, cut) : availRaw(n));
        plan.push({ n, g, cut, key });
      }
      // 足りない分を買う（丸ごと食材は個数で買う）
      for (const p of plan) {
        const avail = ledger.get(p.key);
        if (avail >= p.g) { ledger.set(p.key, avail - p.g); continue; }
        if (p.cut) {
          const w = weightOfWhole(p.n), y = YIELD(w);
          const wholes = Math.ceil((p.g - avail) / y);
          buy(p.n, wholes * w);
          ledger.set(p.key, avail + wholes * y - p.g);
        } else {
          const add = Math.ceil(p.g - avail);
          buy(p.n, add);
          ledger.set(p.key, avail + add - p.g);
        }
      }
      // 今そろっているなら、切って、作る
      for (const p of plan) {
        if (!p.cut) continue;
        const w = weightOfWhole(p.n);
        while ((state.stock[p.key] ?? 0) < p.g && (state.stock[p.n] ?? 0) >= w) {
          if (!cutOne(p.n, p.cut)) break;
        }
      }
      if (canCook(state, dn).ok) doCook(dn);
    }
  }

  // 料理がそろった注文に、そろった時刻を記録する（先に受けた注文から順に、料理を割り当てる）
  function readiness() {
    const avail = {};
    for (const p of state.plates) avail[p.dish] = (avail[p.dish] ?? 0) + 1;
    for (const o of state.accepted) {
      const tmp = { ...avail };
      let ok = true;
      for (const dn of o.dishes) {
        if ((tmp[dn] ?? 0) > 0) tmp[dn]--; else { ok = false; break; }
      }
      if (!ok) continue;
      Object.assign(avail, tmp);
      const rec = recs.get(o.id);
      if (rec && rec.readyAt == null) rec.readyAt = state.now;
    }
  }

  // 受けた注文の記録（買えない材料・届くまでの時間の見積もり）
  function onAccept(id) {
    const o = state.accepted.find(x => x.id === id);
    const rec = recs.get(id);
    rec.acceptAt = state.now; rec.price = o.price; rec.deadline = o.deadline; rec.arriveAt = o.arriveAt;
    const sts = o.dishes.map(dn => staticOf(dishInfo(dn)));
    rec.unbuyable = [...new Set(sts.flatMap(s => s.unbuyable))];
    const leadMin = Math.max(...sts.map(s => s.leadH * 60));
    const work = sts.reduce((s, x) => s + x.work, 0);
    rec.readyEst = state.now + leadMin + work;
    rowFor(dayOf(state.now)).accepted++;
  }

  function decide() {
    sync();
    if (state.ringing) answerPhone(state, rng);
    sync();
    for (const o of [...state.incoming]) {
      const r = acceptOrder(state, o.id, o.suggested, rng);
      if (r.ok) onAccept(o.id);
    }
    produce();
    readiness();
  }

  // ---- 本体 ----
  const endMinute = days * DAY - 1;     // 最後の日の 23:59 で止める（翌日の固定費を含めない）
  while (state.now < endMinute) {
    decide();
    const s = Math.min(step, endMinute - state.now);
    if (s <= 0) break;
    advanceBy(s);
  }
  sync();
  readiness();

  const leftover = {};
  for (const [k, v] of Object.entries(state.stock)) bump(leftover, k.split('（')[0], v);
  for (const d of state.deliveries) for (const [n, q] of Object.entries(d.items)) bump(leftover, n, q);
  const leftoverValue = Object.entries(leftover).reduce((s, [n, g]) => s + (SHOP[n] ? g * SHOP[n].price / 100 : 0), 0);
  const endDay = dayOf(state.now);
  const fixed = (endDay - startDay) * FIXED_PER_DAY;

  return { state, recs, rows, acc, money0, rep0, startDay, endDay, fixed, leftover, leftoverValue };
}

// ---------- 報告 ----------
function report(res) {
  const { state, recs, rows, acc, money0, rep0, startDay, endDay, fixed, leftover, leftoverValue } = res;
  const out = [];
  const p = (...a) => out.push(a.join(' '));
  const pct = (a, b) => (b ? `${(100 * a / b).toFixed(1)}%` : '—');
  const yen = n => `${Math.round(n).toLocaleString()}円`;
  const bump = (o, k, v) => { o[k] = (o[k] ?? 0) + v; };

  // 料理の静的な分析
  const stat = DISHES.map(staticOf);
  const unbuyDishes = stat.filter(s => s.unbuyable.length);
  const unbuyIng = {};
  for (const s of stat) for (const n of s.unbuyable) bump(unbuyIng, n, 1);
  const longLead = stat.filter(s => s.leadH >= 24);
  const issues = stat.flatMap(s => s.issues.map(i => `${s.name}: ${i}`));
  const cutFarmOnly = Object.keys(CUT_ITEMS).filter(n => !SHOP[n]);
  const farmOnly = Object.keys(INGREDIENTS).filter(n => !SHOP[n]);
  const cropsCovered = farmOnly.filter(n => CROPS[n]);
  const cropOk = stat.filter(s => s.unbuyable.every(n => CROPS[n])).length;
  const cutUses = stat.flatMap(s => s.cutUses);
  const cutLeftAvg = cutUses.length ? cutUses.reduce((a, u) => a + u.leftShare, 0) / cutUses.length : 0;
  const cutWorst = [...cutUses].sort((a, b) => b.leftShare - a.leftShare).slice(0, 3);

  // 注文の集計
  const resolved = [...recs.values()].filter(r => r.result);
  const unresolved = [...recs.values()].filter(r => !r.result && r.acceptAt != null);
  const incomingLeft = state.incoming.length;
  const served = resolved.filter(r => ['good', 'ok', 'overEaten', 'underFed'].includes(r.result));
  const failed = resolved.filter(r => r.result === 'failed');
  const refused = resolved.filter(r => r.result === 'refused');
  const cls = { cannot: 0, late: 0, other: 0 };
  for (const r of failed) {
    if (r.unbuyable.length) cls.cannot++;
    else if (r.readyEst > r.deadline) cls.late++;
    else cls.other++;
  }
  const readyBy = (r, limit) => r.readyAt != null && r.readyAt <= limit;
  const dueOf = r => r.deadline - (CONFIG.serviceEndMinute - CONFIG.dinnerMinute);   // 翌日 17:00
  const nDays = endDay - startDay + 1;
  const walk = [...recs.values()].filter(r => r.channel === 'walkin').length;
  const phone = [...recs.values()].filter(r => r.channel === 'phone').length;
  const accepted = [...recs.values()].filter(r => r.acceptAt != null).length;

  // 理論値（口コミの係数 1 のとき）
  const expDemand = CONFIG.orders.dailyDemand.reduce((s, d) => s + d.factor * d.weight, 0);
  const walkHours = (CONFIG.walkInEnd - CONFIG.walkInStart) / 60;
  const phoneHours = (CONFIG.phoneEnd - CONFIG.phoneStart) / 60;
  const theoWalk = walkHours * CONFIG.orders.walkInPerHour * expDemand;
  const theoPhone = phoneHours * CONFIG.orders.phonePerHour * expDemand;

  // 金の流れ
  const revenue = state.money - money0 + acc.purchases + acc.gas + fixed;
  const net = state.money - money0;

  // 材料の確認（購入 = 使用 + 切りロス + 在庫）
  const keys = new Set([...Object.keys(acc.purchasedG), ...Object.keys(acc.usedG), ...Object.keys(leftover)]);
  let residual = 0;
  const wasteRows = [];
  for (const n of keys) {
    const bought = acc.purchasedG[n] ?? 0, used = acc.usedG[n] ?? 0;
    const loss = acc.cutLossG[n] ?? 0, left = leftover[n] ?? 0;
    residual += Math.abs(bought - used - loss - left);
    if (bought > 0) wasteRows.push({ n, bought, used, loss, left, wasteShare: (loss + left) / bought });
  }
  wasteRows.sort((a, b) => b.bought * (SHOP[b.n]?.price ?? 0) - a.bought * (SHOP[a.n]?.price ?? 0));

  // ---- 出力 ----
  p(`=== 経済チェック（seed ${SEED}・${DAYS} 日・step ${STEP} 分）===`);
  p(`料理 ${DISHES.length}・食材 ${Object.keys(INGREDIENTS).length}（通販あり ${SHOP_ITEMS.length}、通販なし ${farmOnly.length}：${farmOnly.join('、')}）`);
  p(`通販なしの食材のうち作物（畑で育つ）：${cropsCovered.length}（畑を使わない自動プレイヤーには届かない）`);
  p(`最終の時刻：${endDay}日目 ${HHMM(state.now % DAY)}（${endDay > DAYS ? '翌日に入った分を含む' : '日の終わりまで'}）`);
  p('');
  p('--- 注文の数 ---');
  p(`来店 ${walk}（1日 ${(walk / nDays).toFixed(2)}）・電話 ${phone}（1日 ${(phone / nDays).toFixed(2)}）・合計 ${walk + phone}（1日 ${((walk + phone) / nDays).toFixed(2)}）`);
  p(`理論値（口コミの係数 1）：来店 ${theoWalk.toFixed(2)}・電話 ${theoPhone.toFixed(2)}・合計 ${(theoWalk + theoPhone).toFixed(2)}／日（需要の期待値 ${expDemand.toFixed(3)}）`);
  p(`受けた注文 ${accepted}（全部受けた）。日ごとの需要（実際）：${[...rows.values()].map(r => r.demand).join(' ')}`);
  p('');
  p('--- 提供の結果（決着した注文）---');
  p(`決着 ${resolved.length}・未決着（終了時に受付済み）${unresolved.length}・受付後の待ち（終了時）${incomingLeft}`);
  p(`提供 ${served.length}（${pct(served.length, resolved.length)}）：good ${resolved.filter(r => r.result === 'good').length}、ok ${resolved.filter(r => r.result === 'ok').length}、overEaten ${resolved.filter(r => r.result === 'overEaten').length}、underFed ${resolved.filter(r => r.result === 'underFed').length}`);
  p(`受け取り拒否 ${refused.length}（${pct(refused.length, resolved.length)}）・失注 ${failed.length}（${pct(failed.length, resolved.length)}）`);
  p(`  失注の内訳：買えない材料がある ${cls.cannot}・受けた時点で間に合わない（届くまで＋調理が 21:00 を過ぎる）${cls.late}・その他 ${cls.other}`);
  const dueOk = resolved.filter(r => readyBy(r, dueOf(r)));
  const deadOk = resolved.filter(r => readyBy(r, r.deadline));
  const never = resolved.filter(r => r.readyAt == null);
  p(`料理がそろった時刻：翌日 17:00 までに ${dueOk.length}（${pct(dueOk.length, resolved.length)}）・21:00 までに ${deadOk.length}（${pct(deadOk.length, resolved.length)}）・そろわなかった ${never.length}`);
  p('');
  p('--- 金（円）---');
  const perOrder = accepted ? acc.purchases / accepted : 0;
  p(`所持金 ${yen(money0)} → ${yen(state.money)}（差 ${yen(net)}）`);
  p(`売上（導出）${yen(revenue)}・材料の購入 ${yen(acc.purchases)}（売上比 ${pct(acc.purchases, revenue)}、受けた注文 1 件あたり ${yen(perOrder)}）`);
  p(`30 日の増減 ${(100 * net / money0).toFixed(1)}%（目安：+10%〜+60%）・食材の値段の倍率 ×${ING_SCALE}（data の値に掛けた、この実行だけの値）`);
  p(`支払いの割合（決着した注文）：${Object.entries(acc.payShare).sort().map(([k, v]) => `${k} ${v}件`).join('、') || 'なし'}`);
  p(`調理のガス代 ${yen(acc.gas)}・固定費 ${yen(fixed)}（1日 ${yen(FIXED_PER_DAY)}）`);
  const avgPrice = served.length ? served.reduce((s, r) => s + (r.price ?? 0), 0) / served.length : 0;
  p(`受けた価格の平均 ${yen(avgPrice)}（提供した注文）`);
  p(`評判 ${rep0} → ${state.reputation.toFixed(1)}（開始 ${rep0}）`);
  p(`使い残しの材料の値段（在庫＋配送中、通販の価格で）${yen(leftoverValue)}`);
  p(`料理 1 皿の材料費（通販の価格、標準の分量）：平均 ${yen(stat.reduce((s, x) => s + x.costList, 0) / stat.length)}・提案価格の平均 ${yen(accepted ? [...recs.values()].reduce((s, r) => s + r.suggested, 0) / recs.size : 0)}`);
  p('');
  p('--- 日ごと ---');
  p('日  来店 電話 受付 提供 拒否 失注  需要  購入円   ガス円  所持金(日の初め)  評判');
  for (const r of rows.values()) {
    if (r.day > DAYS) continue;
    p(`${String(r.day).padStart(2)}  ${String(r.walkin).padStart(3)} ${String(r.phone).padStart(4)} ${String(r.accepted).padStart(4)} ${String(r.good + r.ok + r.overEaten + r.underFed).padStart(4)} ${String(r.refused).padStart(4)} ${String(r.failed).padStart(4)}  ${String(r.demand).padStart(4)}  ${String(Math.round(r.purchases)).padStart(6)} ${String(Math.round(r.gas)).padStart(7)}  ${yen(r.moneyStart).padStart(14)}  ${r.repStart.toFixed(1).padStart(5)}`);
  }
  p('');
  p('--- 調理 ---');
  const qAvg = acc.plateQ.length ? acc.plateQ.reduce((s, v) => s + v, 0) / acc.plateQ.length : 0;
  const qLow = acc.plateQ.filter(q => q < 60).length;
  p(`調理 ${acc.cooks} 回・切り作業 ${acc.cutOps} 回（切り目 ${acc.cutStrokes} 回）・出来の平均 ${qAvg.toFixed(1)}、60 未満 ${qLow}（${pct(qLow, acc.plateQ.length)}）`);
  p(`減点の理由：${Object.entries(acc.reasons).map(([k, v]) => `${k} ${v}`).join('、') || 'なし'}`);
  p(`買えなかった注文の行（通販の失敗）：${Object.entries(acc.buyFail).map(([k, v]) => `${k} ${v}`).join('、') || 'なし'}`);
  p(`材料の確認：購入 = 使用 + 切りロス + 在庫 の差の合計 ${residual.toFixed(0)} g（0 なら正しい）`);
  p('上位（購入額の大きい食材）：購入 g／使用 g／切りロス g／在庫 g／捨てる割合');
  for (const w of wasteRows.slice(0, 8)) p(`  ${w.n}: ${w.bought} / ${w.used} / ${w.loss} / ${w.left} / ${pct(w.wasteShare * w.bought, w.bought)}`);
  p('');
  p('--- 料理の作れなさ（静的：料理データだけで判定）---');
  p(`通販で買えない材料を含む料理：${unbuyDishes.length} / ${DISHES.length}（畑の作物で補えば、通販＋作物で作れる料理は ${cropOk} / ${DISHES.length}）`);
  p(`切る食材の使い残し（丸ごと買って、1 皿ぶんだけ使う場合）：${cutUses.length} 件、平均 ${(100 * cutLeftAvg).toFixed(0)}%。例：${cutWorst.map(u => `${u.dish}の${u.n}（${u.cut}）${u.need}g／${u.bought}g 買う`).join('、')}`);
  p(`  買えない材料（料理の数）：${Object.entries(unbuyIng).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join('、') || 'なし'}`);
  p(`  その料理：${unbuyDishes.map(s => s.name).join('、') || 'なし'}`);
  p(`届くまでに 24 時間以上かかる材料を含む料理：${longLead.length}（${longLead.map(s => `${s.name} ${s.leadH}h`).join('、')}）`);
  p(`データの確認（食材の登録・切り方の寸法）：${issues.length ? issues.join('；') : 'すべて OK'}`);
  p(`通販で買えない、切る食材：${cutFarmOnly.length ? cutFarmOnly.join('、') : 'なし'}`);
  p('');
  const hashSrc = JSON.stringify({ rows: [...rows.values()], money: state.money, rep: state.reputation, recs: [...recs.values()].map(r => [r.id, r.result, r.readyAt]) });
  p(`結果のハッシュ（同じ引数なら同じ）：${createHash('sha256').update(hashSrc).digest('hex').slice(0, 16)}`);
  return out.join('\n');
}

const res = runSim({ seed: SEED, days: DAYS, step: STEP });
console.log(report(res));
