import { CONFIG } from './config.js';
import { DISHES } from './data/dishes.js';
import { World, SHOP_SPAWN, FARM_SPAWN, BOARD_CENTER } from './world.js';
import {
  createState, advance, minuteOf, acceptOrder, declineOrder, answerPhone, buyOnline,
  cook, farmAction, listStock, listPlate, withdrawListing, drive, addLog,
  refuel, roadService, startCutting, finishCutting, eatPlate, cutHeld,
} from './game/state.js';
import { CutSession, SHAPES } from './game/cutting.js';
import { renderHud, panelFor, weighedKcal } from './ui.js';
import { clamp } from './game/farm.js';
import { moveSpeedFactor, refuseInputChance } from './game/player.js';
import { Grab } from './grab.js';
import { Kitchen, hideStaticPot } from './cooking3d.js';

// ---- DOM ----
const app = document.getElementById('app');
app.innerHTML = `
  <div id="hud-left" class="hud"></div>
  <div id="hud-right" class="hud"></div>
  <div id="hud-log" class="hud"></div>
  <div id="prompt"></div>
  <div id="ringing">📞 電話が鳴っている（Eで出る）</div>
  <div id="cutting"><div id="cut-info"></div><button id="cut-done">切り終える (Esc)</button></div>
  <div id="panel">
    <div id="panel-head"><span id="panel-title"></span><button id="panel-close">閉じる (Esc)</button></div>
    <div id="panel-body"></div>
  </div>
  <div id="start"><h1>料理ゲーム（試作）</h1>
    <p>クリックして開始</p>
    <p class="muted">WASD：移動　マウス：視点　E：操作　左クリック：掴む・置く・入れる　G：落とす　I：持ち物　T：30分待つ　Esc：メニューを閉じる/マウス解除</p>
    <p class="muted">料理：冷蔵庫で食材を出す　Z/X：はかりで量る　1〜4：まな板で切る　F：火　1〜3：火加減</p>
  </div>`;
const el = {
  topLeft: document.getElementById('hud-left'),
  right: document.getElementById('hud-right'),
  log: document.getElementById('hud-log'),
  prompt: document.getElementById('prompt'),
  ringing: document.getElementById('ringing'),
  panel: document.getElementById('panel'),
  panelTitle: document.getElementById('panel-title'),
  panelBody: document.getElementById('panel-body'),
  start: document.getElementById('start'),
  cutting: document.getElementById('cutting'),
  cutInfo: document.getElementById('cut-info'),
};

// ---- ゲーム状態 ----
const state = createState();
const world = new World(app);
hideStaticPot(world);
const grab = new Grab(world);   // 手で掴んで動かせる物
const kitchen = new Kitchen(world, grab, state, {   // 手で調理する
  openPanel: kind => openPanel(kind),
  closePanel: () => closePanel(),
  message: msg => message(msg),
  startCut: (name, shape, grams) => { enterCut(name, shape, grams); cut.held = true; },
});
el.prompt.style.whiteSpace = 'pre';
el.prompt.style.textAlign = 'center';
const ui = { kind: null, plotId: 0, pcTab: 'ingredients', prices: {} };
const player = { x: SHOP_SPAWN.x, z: SHOP_SPAWN.z, yaw: 0, pitch: 0 };
const keys = {};
const cut = { active: false, session: null, weight: 0, down: null, held: false };   // まな板で切っている最中
let started = false;
let acc = 0;

// 初期の来店客の状態を反映
world.setTimeOfDay(minuteOf(state.now), state.weather);
addLog(state, '開店準備。注文は電話か来店で入る。夜ご飯は毎日17時〜21時の来店。');

// ---- イベント ----
function handleEvents(events) {
  for (const ev of events) {
    if (ev.type === 'arrive') world.spawnCustomer(ev.order.id);
    if (ev.type === 'leave') world.removeCustomer(ev.order.id);
  }
}

function step(minutes) {
  if (minutes <= 0) return;
  handleEvents(advance(state, minutes));
}

// ---- パネル ----
function openPanel(kind, extra = {}) {
  Object.assign(ui, { kind }, extra);
  refreshPanel();
  el.panel.style.display = 'flex';
  document.exitPointerLock?.();
}

function closePanel() {
  ui.kind = null;
  el.panel.style.display = 'none';
  canvasClick();
}

function refreshPanel() {
  if (!ui.kind) return;
  const p = ui.kind === 'fridge' || ui.kind === 'plating' ? kitchen.panel(ui.kind) : panelFor(ui.kind, state, ui);
  el.panelTitle.textContent = p.title;
  el.panelBody.innerHTML = p.html;
  // 価格の表示を保持
  for (const o of state.incoming) {
    const span = document.getElementById(`price-${o.id}`);
    if (span) span.textContent = `${(ui.prices[o.id] ?? o.suggested).toLocaleString()}円`;
  }
}

function message(msg) {
  addLog(state, msg);
}

// ---- パネル内のボタン操作 ----
el.panelBody.addEventListener('click', e => {
  const t = e.target.closest('[data-act]');
  if (!t) return;
  const act = t.dataset.act;
  if (kitchen.action(act, t.dataset)) return;
  if (act === 'price') {
    const o = state.incoming.find(x => x.id === Number(t.dataset.id));
    if (!o) return;
    const cur = ui.prices[o.id] ?? o.suggested;
    const next = clamp(cur + Number(t.dataset.d) * CONFIG.shop.priceStep, CONFIG.shop.priceMin, CONFIG.shop.priceMax);
    ui.prices[o.id] = next;
  } else if (act === 'accept') {
    const id = Number(t.dataset.id);
    const o = state.incoming.find(x => x.id === id);
    const price = ui.prices[id] ?? o?.suggested;
    const r = acceptOrder(state, id, price);
    if (!r.ok) message(r.msg);
  } else if (act === 'decline') {
    declineOrder(state, Number(t.dataset.id));
  } else if (act === 'answer') {
    const r = answerPhone(state);
    if (!r.ok) message(r.msg);
    else { refreshPanel(); return; }
  } else if (act === 'pctab') {
    ui.pcTab = t.dataset.tab;
  } else if (act === 'buy') {
    const r = buyOnline(state, t.dataset.name, Number(t.dataset.qty));
    if (!r.ok) message(r.msg);
  } else if (act === 'cook') {
    const idx = Number(t.dataset.dish);
    const dish = DISHES[idx];
    const weights = {};
    for (const n of Object.keys(dish.ingredients)) {
      const input = el.panelBody.querySelector(`input[data-dish="${idx}"][data-ing="${CSS.escape(n)}"]`);
      weights[n] = Number(input?.value ?? 0);
    }
    const heat = Number(el.panelBody.querySelector(`select[data-heat="${idx}"]`)?.value ?? 0.6);
    const salt = Number(el.panelBody.querySelector(`input[data-salt="${idx}"]`)?.value ?? 0);
    const minutes = Number(el.panelBody.querySelector(`input[data-minutes="${idx}"]`)?.value ?? dish.cookMinutes);
    const r = cook(state, dish.name, weights, Math.random, { heat, salt, minutes });
    if (!r.ok) message(r.msg);
    else step(r.minutes);
  } else if (act === 'cutstart') {
    const r = startCutting(state, t.dataset.name, t.dataset.shape);
    if (!r.ok) message(r.msg);
    else {
      ui.kind = null;
      el.panel.style.display = 'none';
      enterCut(t.dataset.name, t.dataset.shape, r.weight);
      return;
    }
  } else if (act === 'eat') {
    const r = eatPlate(state, Number(t.dataset.id));
    if (!r.ok) message(r.msg);
  } else if (act === 'refuel') {
    const r = refuel(state, Number(t.dataset.liters));
    if (!r.ok) message(r.msg);
    else step(r.minutes);
  } else if (act === 'roadservice') {
    const r = roadService(state);
    if (!r.ok) message(r.msg);
    else step(r.minutes);
  } else if (act === 'list') {
    let r;
    if (t.dataset.kind === 'stock') {
      const i = t.dataset.idx;
      r = listStock(state, t.dataset.name, Number(document.getElementById(`sq-${i}`)?.value) || 0,
        Number(document.getElementById(`sg-${i}`)?.value) || 0);
    } else {
      const input = document.getElementById(`pp-${t.dataset.id}`);
      r = listPlate(state, Number(t.dataset.id), Number(input?.value) || 0);
    }
    if (!r.ok) message(r.msg);
  } else if (act === 'withdraw') {
    withdrawListing(state, Number(t.dataset.id));
  } else if (act === 'drive') {
    const to = t.dataset.to;
    const r = drive(state, to);
    if (r.ok) {
      handleEvents(r.events);
      const spawn = to === 'farm' ? FARM_SPAWN : SHOP_SPAWN;
      player.x = spawn.x; player.z = spawn.z;
      closePanel();
      return;
    }
    message(r.msg);
  } else if (['plant', 'water', 'fertilize', 'weed', 'pest', 'harvest'].includes(act)) {
    const plotId = Number(t.dataset.plot);
    const arg = act === 'plant' ? document.getElementById('seed')?.value
      : (act === 'water' || act === 'fertilize') ? t.dataset.amount
      : undefined;
    if (act === 'plant' && !arg) { message('種を選んでください'); }
    else {
      const r = farmAction(state, plotId, act, arg);
      if (!r.ok) message(r.msg);
      else { message(r.msg); step(r.minutes ?? 0); }
    }
  }
  refreshPanel();
});

// 量を変えたら、その分量のカロリーを即表示する
el.panelBody.addEventListener('input', e => {
  const idx = e.target.dataset?.dish;
  if (idx === undefined) return;
  const inputs = {};
  el.panelBody.querySelectorAll(`input[data-dish="${idx}"]`).forEach(i => { inputs[i.dataset.ing] = i.value; });
  const out = document.getElementById(`kc-${idx}`);
  if (out) out.textContent = weighedKcal(Number(idx), inputs);
});

document.getElementById('panel-close').addEventListener('click', closePanel);
document.getElementById('cut-done').addEventListener('click', finishCut);

// ---- まな板で切る ----
function enterCut(name, shape, weight) {
  cut.session = new CutSession(name, shape);
  cut.weight = weight;
  cut.held = false;
  cut.active = true;
  cut.down = null;
  world.cut.begin(name);
  document.exitPointerLock?.();
  el.cutting.style.display = 'flex';
  updateCutInfo(`${name}（1個 ${weight}g）を「${shape}」に。${SHAPES[shape].desc}。ドラッグで包丁を入れる。`);
}

function finishCut() {
  if (!cut.active) return;
  if (cut.held) {
    // 手に持ってきた食材：切った物をまな板に残す（一度も切らなければそのまま）
    const r = cut.session.cuts > 0 ? cutHeld(state, cut.session, cut.weight) : null;
    if (r) handleEvents(r.events);
    kitchen.finishCut(cut.session.shape, r);
  } else {
    handleEvents(finishCutting(state, cut.session, cut.weight).events);
  }
  cut.active = false;
  cut.down = null;
  world.cut.end();
  el.cutting.style.display = 'none';
  canvasClick();
}

function updateCutInfo(msg) {
  const ev = cut.session.evaluate();
  el.cutInfo.innerHTML = `<div>${msg}</div>
    <div>目標「${cut.session.shape}」に合う割合 ${Math.round(ev.quality * 100)}%　ピース ${ev.pieceCount}個　切った回数 ${cut.session.cuts}</div>`;
}

const REASON = {
  miss: 'ナイフが食材に当たっていない',
  short: '端から端まで切れていない',
  same: 'すでに切った場所と同じ',
  diagonal: '斜めには切れない（横か縦にまっすぐ引く）',
};

const cutDom = world.renderer.domElement;
cutDom.addEventListener('pointerdown', e => {
  if (!cut.active) return;
  cut.down = world.cut.localPoint(world.camera, e.clientX, e.clientY);
  world.cut.moveKnife(cut.down, true);
});
cutDom.addEventListener('pointermove', e => {
  if (!cut.active) return;
  world.cut.moveKnife(world.cut.localPoint(world.camera, e.clientX, e.clientY), !!cut.down);
});
window.addEventListener('pointerup', e => {
  if (!cut.active || !cut.down) return;
  const a = cut.down;
  cut.down = null;
  const b = world.cut.localPoint(world.camera, e.clientX, e.clientY);
  world.cut.moveKnife(b, false);
  if (!b || Math.hypot(b.x - a.x, b.z - a.z) < 0.5) return;
  const r = cut.session.stroke(a.x, a.z, b.x, b.z);
  if (r.ok) {
    world.cut.render(cut.session);
    updateCutInfo(r.type === 'cross' ? '横に切った' : '縦に切った');
  } else {
    updateCutInfo(REASON[r.reason] ?? '切れなかった');
  }
});

// ---- 入力 ----
function canvasClick() {
  if (!ui.kind) {
    world.renderer.domElement.requestPointerLock?.();
  }
}
el.start.addEventListener('click', () => {
  started = true;
  el.start.style.display = 'none';
  canvasClick();
});
document.addEventListener('pointerlockchange', () => {
  if (!document.pointerLockElement && !ui.kind && !cut.active && started) {
    el.start.style.display = 'flex';
    el.start.querySelector('p').textContent = 'クリックして再開';
  }
});

// 左クリック（視点を固定している間）：掴む・置く
document.addEventListener('mousedown', e => {
  if (e.button !== 0 || document.pointerLockElement !== world.renderer.domElement) return;
  if (!started || ui.kind || cut.active) return;
  if (!kitchen.click()) grab.click();
});

document.addEventListener('mousemove', e => {
  if (document.pointerLockElement !== world.renderer.domElement) return;
  player.yaw -= e.movementX * 0.0022;
  player.pitch = clamp(player.pitch - e.movementY * 0.002, -1.4, 1.4);
});

document.addEventListener('keydown', e => {
  if (e.repeat && e.code !== 'KeyZ' && e.code !== 'KeyX') return;   // はかりは押しっぱなしで量れる
  keys[e.code] = true;
  if (e.code === 'Escape') {
    if (cut.active) finishCut();
    else if (ui.kind) closePanel();
    return;
  }
  if (ui.kind || !started || cut.active) return;
  if (kitchen.key(e.code, e.shiftKey)) return;
  if (e.code === 'KeyE') interactNearby();
  if (e.code === 'KeyG') grab.drop(player);
  if (e.code === 'KeyI') openPanel('inventory');
  if (e.code === 'KeyT') { step(30); refreshPanel(); }
});
document.addEventListener('keyup', e => { keys[e.code] = false; });

function interactNearby() {
  const it = world.nearest(player.x, player.z, state.location);
  if (!it) return;
  if (it.id === 'stove') openPanel('stove');
  else if (it.id === 'phone') openPanel('phone');
  else if (it.id === 'board') openPanel('board');
  else if (it.id === 'pc') openPanel('pc');
  else if (it.id === 'stall') openPanel('stall');
  else if (it.id === 'car') openPanel('car');
  else if (it.id === 'gas') openPanel('gas');
  else if (it.id === 'cutboard') openPanel('cutpick');
  else if (it.id.startsWith('plot:')) openPanel('plot', { plotId: Number(it.id.slice(5)) });
}

// ---- 毎フレーム ----
let last = performance.now();
let lastHud = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;

  if (started && !ui.kind && !cut.active) {
    // 時間の進行
    acc += dt * CONFIG.gameMinutesPerRealSecond;
    const m = Math.floor(acc);
    acc -= m;
    if (m > 0) {
      const before = state.plates.length;
      step(m);
      if (state.plates.length !== before) refreshPanel();
    }

    // 移動
    // やる気が極端に低いと、操作を聞かない時がある
    if (Math.random() < refuseInputChance(state.player) * dt) { keys.KeyW = keys.KeyS = keys.KeyA = keys.KeyD = false; }
    const f = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
    const r = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
    if (f || r) {
      const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);
      const rx = Math.cos(player.yaw), rz = -Math.sin(player.yaw);
      let dx = f * fx + r * rx, dz = f * fz + r * rz;
      const len = Math.hypot(dx, dz);
      const speed = 4.2 * moveSpeedFactor(state.player);
      dx = dx / len * speed * dt; dz = dz / len * speed * dt;
      if (!world.blocked(player.x + dx, player.z)) player.x += dx;
      if (!world.blocked(player.x, player.z + dz)) player.z += dz;
    }
  }

  // 位置・視点
  if (cut.active) {
    world.cut.poseCamera(world.camera);
  } else {
    world.camera.rotation.order = 'YXZ';
    world.camera.position.set(player.x, 1.6, player.z);
    world.camera.rotation.set(player.pitch, player.yaw, 0);
  }

  world.updateWalkers(dt);
  world.followSun(player.x, player.z);
  world.setTimeOfDay(minuteOf(state.now), state.weather);
  world.renderPlots(state.plots);

  // 手に持つ物
  const walking = started && !ui.kind && !cut.active;
  grab.update(dt, {
    active: walking, cutting: cut.active, board: BOARD_CENTER,
    locked: document.pointerLockElement === world.renderer.domElement,
  });

  kitchen.update(dt, state.now + acc);

  // 足元の案内
  const near = walking ? world.nearest(player.x, player.z, state.location) : null;
  const text = walking ? [...kitchen.prompt(player), near ? `E：${near.label}` : ''].filter(Boolean).join('\n') : '';
  el.prompt.style.display = text ? 'block' : 'none';
  el.prompt.textContent = text;

  if (now - lastHud > 200) { renderHud(state, el); lastHud = now; }
  world.render();
  requestAnimationFrame(frame);
}

window.addEventListener('resize', () => world.resize());
requestAnimationFrame(frame);
