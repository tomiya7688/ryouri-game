import { CONFIG } from './config.js';
import { DISHES } from './data/dishes.js';
import { SHOP_ITEMS } from './data/ingredients.js';
import { CROPS } from './data/crops.js';
import { plotStatusLines } from './game/farm.js';
import { fmtTime, dishInfo, canCook, seedName, weatherLabel } from './game/state.js';

const yen = n => `${Math.round(n).toLocaleString()}円`;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const hm = m => `${String(Math.floor((m % 1440) / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

export function renderHud(state, el) {
  const arrivals = state.accepted.map(o => `<li>${esc(o.dishes.join('、'))}<br><small>来店 ${hm(o.arriveAt)} 〜 ${hm(o.deadline)}（${o.price.toLocaleString()}円）</small></li>`).join('');
  el.topLeft.innerHTML = `
    <div class="big">${fmtTime(state.now)}</div>
    <div>${state.location === 'shop' ? '店（店主兼シェフ）' : '畑'} ／ 天気：${weatherLabel(state.weather)}</div>
    <div>所持金：${yen(state.money)}</div>
    <div>評判：<b>${Math.round(state.reputation)}</b></div>`;
  el.right.innerHTML = `
    <div class="head">受付済みの注文</div>
    <ul>${arrivals || '<li class="muted">なし</li>'}</ul>
    <div class="head">注文ボード：${state.incoming.length}件 ／ 配送中：${state.deliveries.length}件</div>
    <div class="head">料理の在庫</div>
    <ul>${state.plates.map(p => `<li>${esc(p.dish)}（${p.kcal}kcal・品質${p.quality}）</li>`).join('') || '<li class="muted">なし</li>'}</ul>`;
  el.log.innerHTML = state.log.slice(-7).map(l => `<div>${esc(l)}</div>`).join('');
  el.ringing.style.display = state.ringing ? 'block' : 'none';
}

// パネル（操作画面）の中身。kind と state から HTML を作る
export function panelFor(kind, state, ui) {
  switch (kind) {
    case 'board': return boardPanel(state);
    case 'phone': return phonePanel(state);
    case 'pc': return pcPanel(state, ui);
    case 'stove': return stovePanel(state, ui);
    case 'stall': return stallPanel(state);
    case 'car': return carPanel(state);
    case 'plot': return plotPanel(state, ui);
    case 'inventory': return inventoryPanel(state);
    default: return { title: '', html: '' };
  }
}

function boardPanel(state) {
  const cards = state.incoming.map(o => {
    const kcal = o.kcal;
    return `
    <div class="card">
      <div><b>${o.channel === 'phone' ? '電話' : '来店'}注文</b>（${o.dishes.length}品・合計 ${kcal}kcal／目標 ${CONFIG.meal.kcalTarget}kcal）</div>
      <ul>${o.dishes.map(n => `<li>${esc(n)}（${dishInfo(n).origin}・${dishInfo(n).kcal}kcal）</li>`).join('')}</ul>
      <div>価格：
        <button data-act="price" data-id="${o.id}" data-d="-1">−</button>
        <span id="price-${o.id}">${(o.price ?? o.suggested).toLocaleString()}円</span>
        <button data-act="price" data-id="${o.id}" data-d="1">＋</button>
        <small>（提示 ${o.suggested.toLocaleString()}円）</small>
      </div>
      <button data-act="accept" data-id="${o.id}">受付する</button>
      <button data-act="decline" data-id="${o.id}">断る（評判 ${CONFIG.reputation.declined}）</button>
    </div>`;
  }).join('');
  return {
    title: '注文ボード',
    html: cards || '<p class="muted">注文はまだない。</p>',
  };
}

function phonePanel(state) {
  if (!state.ringing) return { title: '電話', html: '<p class="muted">電話は鳴っていない。</p>' };
  return { title: '電話', html: '<p>電話が鳴っている。</p><button data-act="answer">電話に出る</button>' };
}

function pcPanel(state, ui) {
  const tab = ui.pcTab ?? 'ingredients';
  const tabs = [['ingredients', '食材'], ['seeds', '種'], ['recipes', 'レシピ検索']]
    .map(([k, l]) => `<button data-act="pctab" data-tab="${k}" class="${tab === k ? 'on' : ''}">${l}</button>`).join(' ');
  let body = '';
  if (tab === 'ingredients') {
    body = SHOP_ITEMS.map(i => `
      <div class="row"><span>${esc(i.name)}</span><span>${yen(i.price)}／単位・${i.hours}時間で届く</span>
      <button data-act="buy" data-name="${esc(i.name)}" data-qty="1">1</button>
      <button data-act="buy" data-name="${esc(i.name)}" data-qty="5">5</button></div>`).join('');
  } else if (tab === 'seeds') {
    body = Object.entries(CROPS).map(([k, c]) => `
      <div class="row"><span>${esc(k)}の種</span><span>${yen(c.seedPrice)}・${c.seedHours}時間で届く・${c.growDays}日で収穫</span>
      <button data-act="buy" data-name="${esc(seedName(k))}" data-qty="1">1</button></div>`).join('');
  } else {
    body = DISHES.map(d => `
      <div class="row"><span>${esc(d.name)}（${esc(d.origin)}）</span>
      <small>${d.kcal}kcal・調理${d.cookMinutes}分・材料：${Object.entries(d.ingredients).map(([n, q]) => `${esc(n)}×${q}`).join('、')}</small></div>`).join('');
  }
  return {
    title: `PC（所持金 ${yen(state.money)}）`,
    html: `<div class="tabs">${tabs}</div><div class="list">${body}</div>
      <p class="muted">※ 配送は時間がかかる。PCのレシピ情報は不確かな場合もある。</p>`,
  };
}

function stovePanel(state, ui) {
  const portion = ui.portion ?? 1;
  const opts = [0.8, 1, 1.2].map(p => `<label><input type="radio" name="portion" value="${p}" data-act="portion" ${portion === p ? 'checked' : ''}> ${Math.round(p * 100)}%</label>`).join(' ');
  const rows = DISHES.map(d => {
    const c = canCook(state, d.name);
    return `<div class="row"><span>${esc(d.name)}</span><span>${d.kcal}kcal（×${portion}＝${Math.round(d.kcal * portion)}kcal）・${d.cookMinutes}分</span>
      ${c.ok ? `<button data-act="cook" data-name="${esc(d.name)}">調理</button>` : `<small class="warn">${esc(c.msg)}</small>`}</div>`;
  }).join('');
  return { title: 'コンロ（調理）', html: `<div>分量：${opts}</div><div class="list">${rows}</div>` };
}

function stallPanel(state) {
  const stockRows = Object.entries(state.stock).filter(([, q]) => q > 0).map(([n, q], i) => `
    <div class="row"><span>${esc(n)} ×${q}</span>
    <input type="number" id="sp-${i}" value="${dishBaseGuess(n)}" step="100" min="0" style="width:90px">円
    <button data-act="list" data-kind="stock" data-name="${esc(n)}" data-idx="${i}">出品（1個）</button></div>`).join('');
  const plateRows = state.plates.map((p, i) => `
    <div class="row"><span>${esc(p.dish)}（${p.kcal}kcal・品質${p.quality}）</span>
    <input type="number" id="pp-${p.id}" value="6000" step="500" min="0" style="width:90px">円
    <button data-act="list" data-kind="plate" data-id="${p.id}">出品</button></div>`).join('');
  const listings = state.listings.map(l => `
    <div class="row"><span>${esc(l.name)} ×${l.qty}（${yen(l.price)}）</span>
    <button data-act="withdraw" data-id="${l.id}">取り下げ</button></div>`).join('');
  return {
    title: '裏手の直売台',
    html: `<p class="muted">売れるかは内容・値段・運で決まる。基準より高いと売れにくい。</p>
      <h4>在庫（食材・収穫物）</h4><div class="list">${stockRows || '<p class="muted">なし</p>'}</div>
      <h4>料理</h4><div class="list">${plateRows || '<p class="muted">なし</p>'}</div>
      <h4>出品中</h4><div class="list">${listings || '<p class="muted">なし</p>'}</div>`,
  };
}

function dishBaseGuess(name) {
  const s = SHOP_ITEMS.find(i => i.name === name);
  if (s) return Math.round(s.price * 1.3);
  if (CROPS[name]) return 300;
  return 500;
}

function carPanel(state) {
  const to = state.location === 'shop' ? 'farm' : 'shop';
  const label = to === 'farm' ? '畑へ向かう（30分）' : '店へ戻る（30分）';
  return { title: '車', html: `<button data-act="drive" data-to="${to}">${label}</button>` };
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
      <button data-act="water" data-plot="${i}">水やり</button>
      <button data-act="fertilize" data-plot="${i}">追肥（化成肥料 残${fert}）</button>
      <button data-act="weed" data-plot="${i}">除草</button>
      <button data-act="pest" data-plot="${i}">害虫を取る</button>
      <button data-act="harvest" data-plot="${i}">収穫</button>
      </div>`,
  };
}

function inventoryPanel(state) {
  const stock = Object.entries(state.stock).filter(([, q]) => q > 0).map(([n, q]) => `<li>${esc(n)} ×${q}</li>`).join('');
  return {
    title: '持ち物',
    html: `<h4>食材・種・肥料</h4><ul>${stock || '<li class="muted">なし</li>'}</ul>
      <h4>料理</h4><ul>${state.plates.map(p => `<li>${esc(p.dish)}（${p.kcal}kcal・品質${p.quality}）</li>`).join('') || '<li class="muted">なし</li>'}</ul>`,
  };
}

