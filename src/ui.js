import { CONFIG } from './config.js';
import { DISHES } from './data/dishes.js';
import { INGREDIENTS, SHOP_ITEMS, FERTILIZERS } from './data/ingredients.js';
import { CROPS } from './data/crops.js';
import { plotStatusLines } from './game/farm.js';
import { fmtTime, dishInfo, canCook, seedName, weatherLabel, standardKcal, yen, kcalOf, ingKey } from './game/state.js';
import { CUT_ITEMS, SHAPES, weightOfWhole } from './game/cutting.js';

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const hm = m => `${String(Math.floor((m % 1440) / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const dishIndex = name => DISHES.findIndex(d => d.name === name);

export function renderHud(state, el) {
  const arrivals = state.accepted.map(o => `<li>${esc(o.dishes.join('、'))}<br><small>来店 ${hm(o.arriveAt)} 〜 ${hm(o.deadline)}（${yen(o.price)}・目安${o.kcal}kcal）</small></li>`).join('');
  const moneyColor = state.money < 0 ? ' style="color:#ff6b6b"' : '';
  const hunger = Math.round(state.player.hunger), mood = Math.round(state.player.mood);
  const recentReviews = state.reviews.slice(-3).reverse()
    .map(r => `<li>★${r.stars} ${esc(r.dish)}<br><small>${esc(r.text)}</small></li>`).join('');
  el.topLeft.innerHTML = `
    <div class="big">${fmtTime(state.now)}</div>
    <div>${state.location === 'shop' ? '店（店主兼シェフ）' : '畑'} ／ 天気：${weatherLabel(state.weather)}</div>
    <div${moneyColor}>所持金：${yen(state.money)}</div>
    <div>評判：<b>${Math.round(state.reputation)}</b> ／ ガソリン：${state.fuel.toFixed(1)}L</div>
    <div>空腹：${hunger} ／ やる気：${mood}</div>`;
  el.right.innerHTML = `
    <div class="head">受付済みの注文</div>
    <ul>${arrivals || '<li class="muted">なし</li>'}</ul>
    <div class="head">注文ボード：${state.incoming.length}件 ／ 配送中：${state.deliveries.length}件</div>
    <div class="head">口コミ（直近）</div>
    <ul>${recentReviews || '<li class="muted">まだない</li>'}</ul>
    <div class="head">料理の在庫</div>
    <ul>${state.plates.map(p => `<li>${esc(p.dish)}（${p.grams}g・${p.kcal}kcal）</li>`).join('') || '<li class="muted">なし</li>'}</ul>`;
  el.log.innerHTML = state.log.slice(-7).map(l => `<div>${esc(l)}</div>`).join('');
  el.ringing.style.display = state.ringing ? 'block' : 'none';
}

export function panelFor(kind, state, ui) {
  switch (kind) {
    case 'board': return boardPanel(state, ui);
    case 'phone': return phonePanel(state);
    case 'pc': return pcPanel(state, ui);
    case 'stove': return stovePanel(state);
    case 'cutpick': return cutPickPanel(state);
    case 'stall': return stallPanel(state);
    case 'car': return carPanel(state);
    case 'gas': return gasPanel(state);
    case 'plot': return plotPanel(state, ui);
    case 'inventory': return inventoryPanel(state);
    default: return { title: '', html: '' };
  }
}

function boardPanel(state, ui) {
  const cards = state.incoming.map(o => `
    <div class="card">
      <div><b>${o.channel === 'phone' ? '電話' : '来店'}注文</b>（${o.dishes.length}品・目安の合計 ${o.kcal}kcal）</div>
      <ul>${o.dishes.map(n => `<li>${esc(n)}（${esc(dishInfo(n).origin)}・目安${standardKcal(n)}kcal）</li>`).join('')}</ul>
      <div>価格：
        <button data-act="price" data-id="${o.id}" data-d="-1">−</button>
        <span id="price-${o.id}">${yen(ui.prices[o.id] ?? o.suggested)}</span>
        <button data-act="price" data-id="${o.id}" data-d="1">＋</button>
        <small>（提示 ${yen(o.suggested)}）</small>
      </div>
      <button data-act="accept" data-id="${o.id}">受付する</button>
      <button data-act="decline" data-id="${o.id}">断る（評判 ${CONFIG.reputation.declined}）</button>
    </div>`).join('');
  return { title: '注文ボード', html: cards || '<p class="muted">注文はまだない。</p>' };
}

function phonePanel(state) {
  if (!state.ringing) return { title: '電話', html: '<p class="muted">電話は鳴っていない。</p>' };
  return { title: '電話', html: '<p>電話が鳴っている。</p><button data-act="answer">電話に出る</button>' };
}

function pcPanel(state, ui) {
  const tab = ui.pcTab ?? 'ingredients';
  const tabs = [['ingredients', '食材（g）'], ['seeds', '種・肥料'], ['recipes', 'レシピ検索']]
    .map(([k, l]) => `<button data-act="pctab" data-tab="${k}" class="${tab === k ? 'on' : ''}">${l}</button>`).join(' ');
  let body = '';
  if (tab === 'ingredients') {
    body = SHOP_ITEMS.map(i => `
      <div class="row"><span>${esc(i.name)}</span><span>${yen(i.price)}／100g・${i.hours}時間で届く</span>
      <button data-act="buy" data-name="${esc(i.name)}" data-qty="100">100g</button>
      <button data-act="buy" data-name="${esc(i.name)}" data-qty="500">500g</button>
      <button data-act="buy" data-name="${esc(i.name)}" data-qty="1000">1kg</button></div>`).join('');
  } else if (tab === 'seeds') {
    body = Object.entries(CROPS).map(([k, c]) => `
      <div class="row"><span>${esc(k)}の種</span><span>${yen(c.seedPrice)}／袋・${c.seedHours}時間で届く・${c.growDays}日で収穫</span>
      <button data-act="buy" data-name="${esc(seedName(k))}" data-qty="1">1袋</button></div>`).join('')
      + Object.entries(FERTILIZERS).map(([k, f]) => `
      <div class="row"><span>${esc(f.label)}</span><span>${yen(f.price)}・${f.hours}時間で届く</span>
      <button data-act="buy" data-name="${esc(k)}" data-qty="1">1袋</button></div>`).join('');
  } else {
    body = DISHES.map(d => `
      <div class="row"><span>${esc(d.name)}（${esc(d.origin)}）</span>
      <small>目安 ${standardKcal(d.name)}kcal（1食分の標準）・調理${d.cookMinutes}分<br>
      材料：${Object.entries(d.ingredients).map(([n, g]) => `${esc(n)} ${g}g${d.cut?.[n] ? `（${d.cut[n]}に切る）` : ''}`).join('、')}</small></div>`).join('');
  }
  return {
    title: `PC（所持金 ${yen(state.money)}）`,
    html: `<div class="tabs">${tabs}</div><div class="list">${body}</div>
      <p class="muted">※ 配送には時間がかかる。レシピの情報は不確かな場合もある。</p>`,
  };
}

// 調理：材料の量を自分で量る（標準量が初期値）
function stovePanel(state) {
  const rows = DISHES.map((d, i) => {
    const ings = Object.entries(d.ingredients).map(([n, g]) => {
      const k = ingKey(d, n);
      const have = state.stock[k] ?? 0;
      const quality = state.prepQuality[k] !== undefined ? `・切り方の出来${Math.round(state.prepQuality[k] * 100)}%` : '';
      const status = have > 0 ? '' : `<b class="warn">未準備（${d.cut?.[n] ? `まな板で${d.cut[n]}に` : '購入'}）</b>`;
      return `<div class="row"><span>${esc(k)}</span>
        <input type="number" min="0" step="5" value="${g}" data-dish="${i}" data-ing="${esc(n)}" style="width:80px"> g
        <small class="muted">（在庫 ${Math.round(have)}g${quality}・1kgあたり${Math.round((INGREDIENTS[n]?.kcal ?? 0) * 10)}kcal）</small> ${status}</div>`;
    }).join('');
    return `<details><summary>${esc(d.name)}（${esc(d.origin)}）目安 ${standardKcal(d.name)}kcal・${d.cookMinutes}分</summary>
      <div class="list">${ings}
      <div class="row"><span>計算カロリー：<b id="kc-${i}">${standardKcal(d.name)}</b> kcal</span>
      <div class="row"><span>火加減</span>
        <select data-heat="${i}">
          <option value="0.3">弱火</option><option value="0.6" selected>中火</option><option value="0.9">強火</option>
        </select>
        <span>追加の塩</span><input type="number" min="0" step="0.5" value="0" data-salt="${i}" style="width:70px"> g
        <span>加熱</span><input type="number" min="0.5" step="0.5" value="${d.cookMinutes}" data-minutes="${i}" style="width:70px"> 分</div>
      <button data-act="cook" data-dish="${i}">この分量で調理</button></div>
      </div></details>`;
  }).join('');
  return {
    title: 'コンロ（調理）',
    html: `<p class="muted">材料は、まな板で切ってから量る（切っていない食材は使えない）。入れた量で完成品のカロリーが変わる。多すぎると客が食べきれず、少なすぎると満足しない。</p>
      <p class="muted">調理にはガス代がかかる（1分あたり${CONFIG.fixedCosts.gasPerCookMinute}円）。</p>${rows}`,
  };
}

// 量を変えたときに、その分量のカロリーを表示する（main.js から使う）
export function weighedKcal(dishIdx, inputs) {
  const d = DISHES[dishIdx];
  const w = {};
  for (const n of Object.keys(d.ingredients)) w[n] = Number(inputs[n] ?? 0);
  return Math.round(kcalOf(w));
}

function stallPanel(state) {
  const stockRows = Object.entries(state.stock).filter(([n, q]) => q > 0 && (INGREDIENTS[n] || n.includes('（'))).map(([n, q], i) => `
    <div class="row"><span>${esc(n)} ${Math.round(q)}g</span>
    <input type="number" id="sg-${i}" value="${Math.round(baseGuess(n))}" step="10" min="0" style="width:80px">円／100g
    <input type="number" id="sq-${i}" value="100" min="1" step="10" style="width:70px">g
    <button data-act="list" data-kind="stock" data-name="${esc(n)}" data-idx="${i}">出品</button></div>`).join('');
  const plateRows = state.plates.map(p => `
    <div class="row"><span>${esc(p.dish)}（${p.grams}g・${p.kcal}kcal・品質${p.quality}）</span>
    <input type="number" id="pp-${p.id}" value="6000" step="500" min="0" style="width:90px">円／皿
    <button data-act="list" data-kind="plate" data-id="${p.id}">出品</button></div>`).join('');
  const listings = state.listings.map(l => `
    <div class="row"><span>${esc(l.name)}（残 ${l.kind === 'g' ? `${Math.round(l.qty)}g` : `${l.qty}皿`}）</span>
    <span>${l.kind === 'g' ? `${yen(l.price)}／100g` : `${yen(l.price)}／皿`}</span>
    <button data-act="withdraw" data-id="${l.id}">取り下げ</button></div>`).join('');
  return {
    title: '裏手の直売台',
    html: `<p class="muted">売れるかは内容・値段・運で決まる。基準より高いと売れにくい。1時間ごとに判定する。</p>
      <h4>食材・収穫物</h4><div class="list">${stockRows || '<p class="muted">なし</p>'}</div>
      <h4>料理</h4><div class="list">${plateRows || '<p class="muted">なし</p>'}</div>
      <h4>出品中</h4><div class="list">${listings || '<p class="muted">なし</p>'}</div>`,
  };
}

function baseGuess(name) {
  const s = SHOP_ITEMS.find(i => i.name === name.split('（')[0]);
  return s ? s.price * CONFIG.stall.baseMultiplier : 150;
}

function carPanel(state) {
  const { fuelPerDrive, tankLiters } = CONFIG.car;
  const to = state.location === 'shop' ? 'farm' : 'shop';
  const label = to === 'farm' ? '畑へ向かう（30分・ガソリン6L）' : '店へ戻る（30分・ガソリン6L）';
  const stuck = state.fuel < fuelPerDrive;
  const service = stuck ? `<div class="row"><span class="warn">ガソリン切れ。</span>
    <button data-act="roadservice">ロードサービス（${yen(CONFIG.car.roadServiceFee)}・${CONFIG.car.roadServiceMinutes / 60}時間・${CONFIG.car.roadServiceLiters}L）</button></div>` : '';
  return {
    title: '車',
    html: `<p>ガソリン：${state.fuel.toFixed(1)}L ／ タンク ${tankLiters}L</p>
      <button data-act="drive" data-to="${to}" ${stuck ? 'disabled' : ''}>${label}</button>
      ${service}
      <p class="muted">ガソリンスタンドは店の前の道にある。</p>`,
  };
}

function gasPanel(state) {
  const { gasPricePerLiter, tankLiters, refuelLitersPerStep } = CONFIG.car;
  const room = tankLiters - state.fuel;
  const btns = [refuelLitersPerStep, refuelLitersPerStep * 2, room].filter((v, i, a) => v > 0 && a.indexOf(v) === i)
    .map(l => `<button data-act="refuel" data-liters="${l.toFixed(1)}">${l.toFixed(1)}L（${yen(l * gasPricePerLiter)}）</button>`).join('');
  return {
    title: 'ガソリンスタンド',
    html: `<p>ガソリン：${state.fuel.toFixed(1)}L ／ 空き ${room.toFixed(1)}L ／ 1Lあたり ${gasPricePerLiter}円</p>
      <div class="list">${room > 0 ? btns : '<p class="muted">満タンです</p>'}</div>
      <p class="muted">給油は1Lあたりの値段。燃料が切れると移動できない。</p>`,
  };
}

function plotPanel(state, ui) {
  const i = ui.plotId;
  const p = state.plots[i];
  const seeds = Object.entries(state.stock).filter(([n, q]) => n.startsWith('種:') && q > 0);
  const seedOpts = seeds.map(([n, q]) => `<option value="${esc(n.slice(2))}">${esc(n.slice(2))}（${q}袋）</option>`).join('');
  const fert = state.stock['肥料:化成肥料'] ?? 0;
  return {
    title: `区画 ${i + 1}`,
    html: `<div>${plotStatusLines(p).map(l => `<div>${esc(l)}</div>`).join('')}</div>
      <div class="list">
      ${p.crop ? '' : `<div class="row"><select id="seed">${seedOpts || '<option value="">種がない（PCで購入）</option>'}</select>
        <button data-act="plant" data-plot="${i}">植える</button></div>`}
      <button data-act="water" data-plot="${i}">水やり（水道代 ${CONFIG.fixedCosts.waterPerWatering}円）</button>
      <button data-act="fertilize" data-plot="${i}">追肥（化成肥料 残${fert}袋）</button>
      <button data-act="weed" data-plot="${i}">除草</button>
      <button data-act="pest" data-plot="${i}">害虫を取る</button>
      <button data-act="harvest" data-plot="${i}">収穫</button>
      </div>`,
  };
}

// まな板：丸ごとの食材を、切り方を選んで切り始める
function cutPickPanel(state) {
  const rows = Object.keys(CUT_ITEMS).map(n => {
    const w = weightOfWhole(n);
    const have = state.stock[n] ?? 0;
    if (have < w) return `<div class="row"><span>${esc(n)}</span><span class="muted">在庫なし（1個 ${w}g 必要・在庫 ${Math.round(have)}g）</span></div>`;
    const btns = Object.keys(SHAPES).map(s => `<button data-act="cutstart" data-name="${esc(n)}" data-shape="${esc(s)}">${esc(s)}</button>`).join('');
    return `<div class="row"><span>${esc(n)}（1個 ${w}g）</span>${btns}</div>`;
  }).join('');
  const shapes = Object.entries(SHAPES).map(([k, v]) => `<li>${esc(k)}：${esc(v.desc)}</li>`).join('');
  return {
    title: 'まな板（包丁で切る）',
    html: `<p class="muted">丸ごとの食材を選んで切り方を決める。まな板の上で、ドラッグして包丁を入れる。
      横に引くと横切り、縦に引くと縦切り。目標の切り方に近いほど料理の出来が上がる。</p>
      <div class="list">${rows}</div><ul class="muted">${shapes}</ul>`,
  };
}

function inventoryPanel(state) {
  const stock = Object.entries(state.stock).filter(([, q]) => q > 0)
    .map(([n, q]) => `<li>${esc(n)} ${n.startsWith('種:') || n.startsWith('肥料:') ? `${q}袋` : `${Math.round(q)}g`}</li>`).join('');
  return {
    title: '持ち物',
    html: `<h4>食材・種・肥料</h4><ul>${stock || '<li class="muted">なし</li>'}</ul>
      <h4>料理</h4><div class="list">${state.plates.map(p => `<div class="row"><span>${esc(p.dish)}（${p.grams}g・${p.kcal}kcal・品質${p.quality}${p.reasons?.length ? '・' + p.reasons.join('・') : ''}）</span>
        <button data-act="eat" data-id="${p.id}">食べる</button></div>`).join('') || '<li class="muted">なし</li>'}</div>
      <p class="muted">空腹：${Math.round(state.player.hunger)} ／ やる気：${Math.round(state.player.mood)}。自分で食べて空腹を満たす。</p>`,
  };
}

export { dishIndex, weatherLabel };
