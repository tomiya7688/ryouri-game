import { CONFIG } from './config.js';
import { DISHES } from './data/dishes.js';
import { INGREDIENTS, SHOP_ITEMS, FERTILIZERS } from './data/ingredients.js';
import { CROPS } from './data/crops.js';
import { cropNeeds, AMOUNTS } from './game/farm.js';
import { fmtTime, dishInfo, canCook, seedName, weatherLabel, standardKcal, yen, kcalOf, ingKey } from './game/state.js';
import { CUT_ITEMS, SHAPES, weightOfWhole } from './game/cutting.js';

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const hm = m => `${String(Math.floor((m % 1440) / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const dishIndex = name => DISHES.findIndex(d => d.name === name);

// 不足している食材の表示（行の背景と文字で目立たせる）
const MISSING_ROW = 'background:#4a2f12;border-radius:4px;';

export function renderHud(state, el) {
  const arrivals = state.accepted.map(o => `<li>${esc(o.dishes.join('、'))}<br><small>来店 ${hm(o.arriveAt)} 〜 ${hm(o.deadline)}（${yen(o.price)}・目安${o.kcal}kcal）</small></li>`).join('');
  const moneyColor = state.money < 0 ? ' style="color:#ff6b6b"' : '';
  const hunger = Math.round(state.player.hunger), mood = Math.round(state.player.mood);
  const recentReviews = state.reviews.slice(-3).reverse()
    .map(r => `<li>★${r.stars} ${esc(r.dish)}<br><small>${esc(r.text)}</small></li>`).join('');
  el.topLeft.innerHTML = `
    <div class="big">${fmtTime(state.now)}</div>
    <div>${state.location === 'shop' ? '店（店主兼シェフ）' : '畑'} ／ 天気：${weatherLabel(state.weather)}${state.weatherForecast ? `（明日予報：${weatherLabel(state.weatherForecast)}）` : ''}</div>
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

// ---- 折りたたみの開閉を覚える ----
// パネルは main.js が innerHTML で描き直すので、開閉の状態は ui.js 側で持つ。
// details の toggle は bubble しないので、capture で document から拾う。
const sectionOpen = new Map(); // data-sec のキー → 開いているか（利用者が触った後の状態）
if (typeof document !== 'undefined') {
  document.addEventListener('toggle', e => {
    const d = e.target;
    if (d instanceof HTMLDetailsElement && d.dataset.sec) sectionOpen.set(d.dataset.sec, d.open);
  }, true);
}
// 描き直しても位置が戻らないように、本文のスクロールも覚える
let scrollTop = 0;
let lastPanelKey = null;
if (typeof document !== 'undefined') {
  document.addEventListener('scroll', e => {
    if (e.target?.id === 'panel-body') scrollTop = e.target.scrollTop;
  }, true);
}

// 折りたたみ。利用者が触っていなければ dflt（既定で開くか）に従う。
function section(key, summary, body, dflt = false) {
  const open = sectionOpen.has(key) ? sectionOpen.get(key) : dflt;
  return `<details data-sec="${esc(key)}"${open ? ' open' : ''}><summary>${summary}</summary><div class="list">${body}</div></details>`;
}

export function panelFor(kind, state, ui) {
  const key = kind + (kind === 'pc' ? `:${ui.pcTab ?? 'ingredients'}` : '');
  const same = key === lastPanelKey;
  lastPanelKey = key;
  const p = buildPanel(kind, state, ui);
  // 同じ画面の描き直しなら、スクロールを元に戻す（innerHTML の後に実行される）
  const top = same ? scrollTop : 0;
  setTimeout(() => {
    const b = typeof document !== 'undefined' ? document.getElementById('panel-body') : null;
    if (b) b.scrollTop = top;
  }, 0);
  return p;
}

function buildPanel(kind, state, ui) {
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

// ---- 分類（食材・料理） ----
// 食材の分類。ここに無いものは「その他」に入る。
const ING_GROUPS = [
  ['穀物・麺・パン', ['米', '小麦粉', 'オートミール', 'テフ粉', 'コーンミール', 'セモリナ粉', 'クスクス', 'ブルグル', 'フィロ生地', 'パン', 'トルティーヤ', 'パスタ', 'うどん', '米麺', '春雨']],
  ['肉・加工肉', ['牛肉', '豚肉', '鶏肉', '羊の内臓', '羊肉', 'ベーコン', 'ソーセージ']],
  ['魚介', ['白身魚', '鮭', 'エビ', 'イカ', 'イワシ', 'アンチョビ', 'うなぎ']],
  ['乳製品・卵', ['牛乳', '卵', 'ヨーグルト', 'チーズ', 'バター', '生クリーム', 'ココナッツミルク']],
  ['野菜・芋', ['キャベツ', 'ビーツ', '玉ねぎ', '大根', '小松菜', 'プランテン', 'キャッサバ', 'タロイモ', 'サツマイモ', 'かぼちゃ', 'オクラ', 'ピーマン', 'パプリカ', 'セロリ', 'ゴーヤ', 'レタス', 'ネギ', 'マッシュルーム', 'パクチー', 'レモングラス']],
  ['豆・種実・豆腐', ['ヒヨコ豆', 'レンズ豆', '赤インゲン豆', 'ササゲ', 'グリーンピース', 'ピーナッツ', 'ごま', 'エグシ種', '豆腐']],
  ['調味料・油・発酵食品', ['塩', 'オリーブオイル', 'ごま油', 'パーム油', '砂糖', 'はちみつ', 'みりん', 'お酢', '醤油', '味噌', 'ナンプラー', 'キムチ']],
  ['香辛料・香味野菜・果物', ['香辛料ミックス', 'カルダモン', 'サフラン', 'ターメリック', 'にんにく', 'しょうが', 'レモン', 'ライム', 'タマリンド']],
];
const ING_GROUP_OF = new Map(ING_GROUPS.flatMap(([label, names]) => names.map(n => [n, label])));

// 料理の地域（origin → 地域）。ここに無いものは「その他」に入る。
const DISH_REGIONS = [
  ['日本', ['日本', '沖縄', '北海道', '山梨', '秋田', '愛知']],
  ['東アジア', ['韓国', '中国（四川）', '中国（浙江）', '台湾', 'モンゴル']],
  ['東南アジア', ['ラオス', 'フィリピン', 'インドネシア', 'マレーシア', 'タイ', 'ベトナム', 'ミャンマー']],
  ['南アジア・ヒマラヤ', ['インド', 'インド（ゴア）', 'ネパール', 'ブータン', 'スリランカ']],
  ['中央アジア・ロシア', ['ロシア', 'ウズベキスタン', '中央アジア', 'キルギス']],
  ['中東・地中海', ['中東', 'レバノン', 'ヨルダン', 'トルコ', 'ギリシャ', 'モロッコ', 'チュニジア']],
  ['西ヨーロッパ・北欧', ['フランス', 'イギリス', 'スコットランド', 'ウェールズ', 'スウェーデン', 'ノルウェー', 'ドイツ', 'オーストリア', 'ポルトガル', 'スペイン', 'イタリア']],
  ['東欧・バルカン', ['ウクライナ', 'ハンガリー', 'セルビア', 'ボスニア', 'バルカン半島']],
  ['アフリカ', ['ウガンダ', '西アフリカ', 'ナイジェリア', 'ケニア', '南アフリカ', 'ガーナ', 'セネガル', 'マリ', 'エチオピア']],
  ['南北アメリカ', ['メキシコ', 'ペルー', 'アルゼンチン', 'ベネズエラ', 'ブラジル', 'アメリカ（ルイジアナ）', 'カナダ']],
  ['オセアニア', ['ハワイ', 'フィジー', 'オーストラリア']],
];
const DISH_REGION_OF = new Map(DISH_REGIONS.flatMap(([label, origins]) => origins.map(o => [o, label])));

// 受付済みの注文に入っている料理（DISHES の index、注文の順）
function orderDishIdx(state) {
  const out = [];
  for (const o of state.accepted) for (const n of o.dishes) {
    const i = dishIndex(n);
    if (i >= 0 && !out.includes(i)) out.push(i);
  }
  return out;
}

// 受付済みの注文に必要な食材の量（g）。キーは在庫のキー（切った食材を含む）
function neededGrams(state) {
  const need = {};
  for (const i of orderDishIdx(state)) {
    const d = DISHES[i];
    for (const [n, g] of Object.entries(d.ingredients)) {
      if (n === '水') continue;
      const k = ingKey(d, n);
      need[k] = (need[k] ?? 0) + g;
    }
  }
  return need;
}

// 料理を「注文の料理（先頭・開く）」と地域ごとの折りたたみに分けて並べる。
// rowFn(index, isOrder) が 1 品分の HTML を返す。各料理はちょうど 1 回だけ描く（id の重複を避ける）。
function dishSections(state, keyPrefix, rowFn) {
  const ordered = orderDishIdx(state);
  const orderedSet = new Set(ordered);
  let html = '';
  if (ordered.length) {
    html += section(`${keyPrefix}:orders`, `<b>受付済みの注文の料理（${ordered.length}品）</b>`,
      ordered.map(i => rowFn(i, true)).join(''), true);
  }
  const groups = new Map(DISH_REGIONS.map(([label]) => [label, []]));
  groups.set('その他', []);
  DISHES.forEach((d, i) => {
    if (orderedSet.has(i)) return;
    const label = DISH_REGION_OF.get(d.origin) ?? 'その他';
    groups.get(label).push(i);
  });
  for (const [label, idx] of groups) {
    if (!idx.length) continue;
    html += section(`${keyPrefix}:region:${label}`, `${label}（${idx.length}品）`,
      idx.map(i => rowFn(i, false)).join(''));
  }
  return html;
}

function pcPanel(state, ui) {
  const tab = ui.pcTab ?? 'ingredients';
  const tabs = [['ingredients', '食材（g）'], ['seeds', '種・肥料'], ['recipes', 'レシピ検索']]
    .map(([k, l]) => `<button data-act="pctab" data-tab="${k}" class="${tab === k ? 'on' : ''}">${l}</button>`).join(' ');
  let body = '';
  if (tab === 'ingredients') {
    body = shopBody(state);
  } else if (tab === 'seeds') {
    body = `<div class="list">${Object.entries(CROPS).map(([k, c]) => `
      <div class="row"><span>${esc(k)}の種</span><span>${yen(c.seedPrice)}／袋・${c.seedHours}時間で届く・${c.growDays}日で収穫</span>
      <button data-act="buy" data-name="${esc(seedName(k))}" data-qty="1">1袋</button></div>`).join('')
      + Object.entries(FERTILIZERS).map(([k, f]) => `
      <div class="row"><span>${esc(f.label)}</span><span>${yen(f.price)}・${f.hours}時間で届く</span>
      <button data-act="buy" data-name="${esc(k)}" data-qty="1">1袋</button></div>`).join('')}</div>`;
  } else {
    body = dishSections(state, 'pc:rec', (i, isOrder) => recipeRow(i, state, isOrder));
  }
  return {
    title: `PC（所持金 ${yen(state.money)}）`,
    html: `<div class="tabs">${tabs}</div>${body}
      <p class="muted">※ 配送には時間がかかる。レシピの情報は不確かな場合もある。</p>`,
  };
}

// 通販の食材一覧（分類ごとに折りたたむ）。注文に足りない食材は色を変える。
function shopBody(state) {
  const need = neededGrams(state);
  const stock = name => state.stock[name] ?? 0;
  const lacking = i => (need[i.name] ?? 0) > stock(i.name);
  const groups = new Map(ING_GROUPS.map(([label]) => [label, []]));
  groups.set('その他', []);
  for (const i of SHOP_ITEMS) groups.get(ING_GROUP_OF.get(i.name) ?? 'その他').push(i);
  const lackNames = SHOP_ITEMS.filter(lacking).map(i => i.name);
  const head = lackNames.length
    ? `<p class="warn">受付済みの注文に足りない食材：${lackNames.map(esc).join('、')}</p>`
    : '<p class="muted">受付済みの注文に足りない食材はない。</p>';
  let html = head;
  for (const [label, items] of groups) {
    if (!items.length) continue;
    const hasLack = items.some(lacking);
    const rows = items.map(i => {
      const miss = lacking(i) ? ` style="${MISSING_ROW}"` : '';
      return `
      <div class="row"${miss}><span>${esc(i.name)}</span><span>${yen(i.price)}／100g・${i.hours}時間で届く</span>
      <small class="muted">在庫 ${Math.round(stock(i.name))}g${lacking(i) ? '・<b class="warn">注文に不足</b>' : ''}</small>
      <button data-act="buy" data-name="${esc(i.name)}" data-qty="100">100g</button>
      <button data-act="buy" data-name="${esc(i.name)}" data-qty="500">500g</button>
      <button data-act="buy" data-name="${esc(i.name)}" data-qty="1000">1kg</button></div>`;
    }).join('');
    html += section(`pc:ing:${label}`, `${esc(label)}（${items.length}品）${hasLack ? ' <b class="warn">不足あり</b>' : ''}`, rows, hasLack);
  }
  return html;
}

// レシピ検索の 1 品。足りない材料は色を変えて示す。
function recipeRow(i, state, isOrder) {
  const d = DISHES[i];
  const parts = Object.entries(d.ingredients).map(([n, g]) => {
    const k = ingKey(d, n);
    const short = n !== '水' && (state.stock[k] ?? 0) < g;
    const label = `${esc(n)} ${g}g${d.cut?.[n] ? `（${d.cut[n]}に切る）` : ''}`;
    return short ? `<b class="warn">${label}・不足</b>` : label;
  });
  const anyShort = Object.entries(d.ingredients).some(([n, g]) => n !== '水' && (state.stock[ingKey(d, n)] ?? 0) < g);
  const style = anyShort && isOrder ? ` style="${MISSING_ROW}"` : '';
  return `<div class="row"${style}><span>${esc(d.name)}（${esc(d.origin)}）</span>
    <small>目安 ${standardKcal(d.name)}kcal（1食分の標準）・調理${d.cookMinutes}分<br>
    材料：${parts.join('、')}</small></div>`;
}

// 調理：材料の量を自分で量る（標準量が初期値）
function stovePanel(state) {
  const body = dishSections(state, 'stove', (i, isOrder) => stoveDish(i, state, isOrder));
  return {
    title: 'コンロ（調理）',
    html: `<p class="muted">材料は、まな板で切ってから量る（切っていない食材は使えない）。入れた量で完成品のカロリーが変わる。多すぎると客が食べきれず、少なすぎると満足しない。</p>
      <p class="muted">調理にはガス代がかかる（1分あたり${CONFIG.fixedCosts.gasPerCookMinute}円）。</p>${body}`,
  };
}

// 調理する 1 品（材料の入力欄は data-dish / data-ing、加熱は data-heat / data-salt / data-minutes。main.js が読む）
function stoveDish(i, state, isOrder) {
  const d = DISHES[i];
  const lacking = [];
  const ings = Object.entries(d.ingredients).map(([n, g]) => {
    const k = ingKey(d, n);
    const have = state.stock[k] ?? 0;
    const quality = state.prepQuality[k] !== undefined ? `・切り方の出来${Math.round(state.prepQuality[k] * 100)}%` : '';
    let status = '';
    if (have <= 0) status = `<b class="warn">未準備（${d.cut?.[n] ? `まな板で${d.cut[n]}に` : '購入'}）</b>`;
    else if (have < g) status = `<b class="warn">不足（あと ${Math.ceil(g - have)}g）</b>`;
    if (status) lacking.push(n);
    const style = status ? ` style="${MISSING_ROW}"` : '';
    return `<div class="row"${style}><span>${esc(k)}</span>
      <input type="number" min="0" step="5" value="${g}" data-dish="${i}" data-ing="${esc(n)}" style="width:80px"> g
      <small class="muted">（在庫 ${Math.round(have)}g${quality}・1kgあたり${Math.round((INGREDIENTS[n]?.kcal ?? 0) * 10)}kcal）</small> ${status}</div>`;
  }).join('');
  const lackTag = lacking.length ? ' <b class="warn">（足りない材料あり）</b>' : '';
  return section(`stove:dish:${d.name}`,
    `${esc(d.name)}（${esc(d.origin)}）目安 ${standardKcal(d.name)}kcal・${d.cookMinutes}分${lackTag}`,
    `${ings}
      <div class="row"><span>計算カロリー：<b id="kc-${i}">${standardKcal(d.name)}</b> kcal</span></div>
      <div class="row"><span>火加減</span>
        <select data-heat="${i}">
          <option value="0.3">弱火</option><option value="0.6" selected>中火</option><option value="0.9">強火</option>
        </select>
        <span>追加の塩</span><input type="number" min="0" step="0.5" value="0" data-salt="${i}" style="width:70px"> g
        <span>加熱</span><input type="number" min="0.5" step="0.5" value="${d.cookMinutes}" data-minutes="${i}" style="width:70px"> 分</div>
      <button data-act="cook" data-dish="${i}">この分量で調理</button>`,
    isOrder);
}

// 量を変えたときに、その分量のカロリーを表示する（main.js から使う）
export function weighedKcal(dishIdx, inputs) {
  const d = DISHES[dishIdx];
  const w = {};
  for (const n of Object.keys(d.ingredients)) w[n] = Number(inputs[n] ?? 0);
  return Math.round(kcalOf(w));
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

// ---- 畑の区画 ----
const STAGE_NAME = { seedling: '苗', growing: '生育中', fruiting: '実る頃' };

// 数値の目盛り。band（lo〜hi）が適正の範囲。max は目盛りの上限。
function gauge(value, max, band) {
  const pct = v => Math.max(0, Math.min(100, (v / max) * 100));
  const bandHtml = band
    ? `<div style="position:absolute;top:0;bottom:0;left:${pct(band[0])}%;width:${pct(band[1]) - pct(band[0])}%;background:rgba(88,214,141,.45)"></div>`
    : '';
  return `<div style="position:relative;height:10px;background:#333;border-radius:5px;overflow:hidden;flex:1;min-width:160px">`
    + `<div style="position:absolute;top:0;bottom:0;left:0;width:${pct(value)}%;background:#5dade2"></div>${bandHtml}</div>`;
}

function meterRow(label, value, max, band, text, note = '', warn = false) {
  return `<div class="row" style="align-items:center"><span style="min-width:64px">${label}</span>`
    + `${gauge(value, max, band)}<span style="min-width:150px">${text}</span>`
    + `${note ? `<small class="${warn ? 'warn' : 'muted'}">${note}</small>` : ''}</div>`;
}

// 水・肥料の量の選択。選んだ量は画面の再描画をまたいで保持する。
// 各ボタンの data-amount に入れ、クリック時に plotAction の arg として渡す。
const amountSel = { water: 'normal', fertilize: 'normal' };
const AMOUNT_LABEL = { small: '少し', normal: '普通', large: 'たっぷり' };
const AMOUNT_HINT = {
  water: {
    small: '少し: 水分は少ししか上がらない。時間も短い',
    normal: '普通: 水分が適度に上がる',
    large: 'たっぷり: 水分が多く上がる、根腐れの危険',
  },
  fertilize: {
    small: '少し: 養分は少しだけ上がる。塩分はたまりにくい',
    normal: '普通: 養分が上がる。塩分は少しずつたまる',
    large: 'たっぷり: 養分が多く上がる、塩分がたまり肥料焼けの危険',
  },
};
function amountPicker(kind) {
  return AMOUNTS.map(a => `<label style="margin-right:8px;white-space:nowrap"><input type="radio" name="amt-${kind}" value="${a}" data-amt-for="${kind}"${amountSel[kind] === a ? ' checked' : ''}> ${AMOUNT_LABEL[a]}</label>`).join('');
}
if (typeof document !== 'undefined') {
  document.addEventListener('change', e => {
    const kind = e.target?.dataset?.amtFor;
    if (!kind) return;
    amountSel[kind] = e.target.value;
    document.querySelectorAll(`[data-act="${kind}"]`).forEach(b => { b.dataset.amount = amountSel[kind]; });
    const hint = document.getElementById(`amt-hint-${kind}`);
    if (hint) hint.textContent = AMOUNT_HINT[kind][amountSel[kind]];
  });
}

function plotPanel(state, ui) {
  const i = ui.plotId ?? 0;
  const p = state.plots[i];
  const seeds = Object.entries(state.stock).filter(([n, q]) => n.startsWith('種:') && q > 0);
  const seedOpts = seeds.map(([n, q]) => `<option value="${esc(n.slice(2))}">${esc(n.slice(2))}（${q}袋）</option>`).join('');
  const fert = state.stock['肥料:化成肥料'] ?? 0;
  const buttons = `<div class="list">
      ${p.crop ? '' : `<div class="row"><select id="seed">${seedOpts || '<option value="">種がない（PCで購入）</option>'}</select>
        <button data-act="plant" data-plot="${i}">植える</button></div>`}
      <div class="row" style="padding:2px 0;border-bottom:0">
        <button data-act="water" data-plot="${i}" data-amount="${amountSel.water}">水やり（水道代 ${CONFIG.fixedCosts.waterPerWatering}円）</button>
        <span>${amountPicker('water')}</span>
      </div>
      <small id="amt-hint-water" class="muted">${AMOUNT_HINT.water[amountSel.water]}</small>
      <div class="row" style="padding:2px 0;border-bottom:0">
        <button data-act="fertilize" data-plot="${i}" data-amount="${amountSel.fertilize}">追肥（化成肥料 残${fert}袋）</button>
        <span>${amountPicker('fertilize')}</span>
      </div>
      <small id="amt-hint-fertilize" class="muted">${AMOUNT_HINT.fertilize[amountSel.fertilize]}</small>
      <button data-act="weed" data-plot="${i}">除草</button>
      <button data-act="pest" data-plot="${i}">害虫を取る</button>
      <button data-act="harvest" data-plot="${i}">収穫</button>
      </div>`;
  if (!p.crop) {
    return {
      title: `区画 ${i + 1}`,
      html: `<p class="muted">空き区画。種を植えると育つ。</p>${buttons}`,
    };
  }
  const c = CROPS[p.crop];
  const need = cropNeeds(p.crop, p.growth);
  const [mLo, mHi] = need.moist;
  const [nLo, nHi] = need.nutrient;
  const moistState = p.moisture < mLo ? '乾き気味' : p.moisture > mHi ? '湿りすぎ' : '適正';
  const nutState = p.nutrients < nLo ? '不足' : p.nutrients > nHi ? '多すぎ' : '適正';
  const saltState = p.salt >= 45 ? '肥料焼けの危険' : p.salt >= 25 ? '注意' : '問題なし';
  const weedState = p.weeds > 40 ? '多い（除草を）' : '問題なし';
  const healthState = p.health < 50 ? '弱っている' : '';
  // 気になること（手入れが必要なもの）
  const issues = [];
  if (p.moisture < mLo || p.moisture > mHi) issues.push(moistState);
  if (p.nutrients < nLo || p.nutrients > nHi) issues.push(`養分${nutState}`);
  if (p.salt >= 25) issues.push('塩分');
  if (p.weeds > 40) issues.push('雑草');
  if (p.pests) issues.push('害虫');
  if (p.disease) issues.push('根腐れ病');
  if (p.soggy > 0) issues.push(`水びたし${p.soggy}日`);
  const issueLine = issues.length
    ? `<b class="warn">気になること：${issues.map(esc).join('、')}</b>`
    : '<span class="muted">今の状態に問題はない。</span>';
  const grow = meterRow('生育', p.growth, c.growDays, null,
    `${Math.floor(p.growth)} / ${c.growDays} 日`, STAGE_NAME[need.stage] ?? need.stage);
  const moist = meterRow('水分', p.moisture, 100, [mLo, mHi],
    `${Math.round(p.moisture)}（適正 ${mLo}〜${mHi}）`, moistState, moistState !== '適正');
  const nut = meterRow('養分', p.nutrients, 100, [nLo, nHi],
    `${Math.round(p.nutrients)}（適正 ${nLo}〜${nHi}）`, nutState, nutState !== '適正');
  const salt = meterRow('塩分', p.salt, 100, null, `${Math.round(p.salt)}`, saltState, p.salt >= 25);
  const weed = meterRow('雑草', p.weeds, 100, null, `${Math.round(p.weeds)}`, weedState, p.weeds > 40);
  const health = meterRow('健康', p.health, 100, [50, 100], `${Math.round(p.health)}`, healthState, p.health < 50);
  const flags = [
    `害虫：${p.pests ? '<b class="warn">いる（害虫を取る）</b>' : 'なし'}`,
    `根腐れ病：${p.disease ? '<b class="warn">あり</b>' : 'なし'}`,
    `水びたし：${p.soggy > 0 ? `<b class="warn">${p.soggy}日続いている</b>` : 'なし'}`,
    `手入れ：適正 ${p.goodDays ?? 0} / ${p.totalDays ?? 0} 日`,
  ].map(s => `<div>${s}</div>`).join('');
  return {
    title: `区画 ${i + 1}`,
    html: `<div class="row"><span style="min-width:auto"><b>${esc(p.crop)}</b>（${STAGE_NAME[need.stage] ?? need.stage}）</span>${issueLine}</div>
      <div style="margin:6px 0">${grow}${moist}${nut}${salt}${weed}${health}</div>
      <div class="list" style="margin-bottom:8px">${flags}</div>
      ${buttons}`,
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
