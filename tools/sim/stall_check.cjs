#!/usr/bin/env node
// 通行人の止まり方の確認（シミュレーション）。読むだけで、リポジトリは変えない。
//
// 使い方:
//   node tools/sim/stall_check.cjs <ビルド済み index.html または そのフォルダ> [--seconds 3600] [--seeds 1,2,3] [--json]
//
// 対象は「デバッグ用の写し」（main.js の末尾に window.__dbg = { world } を足したビルド）を想定する。
// 普通のビルドでも world が取れないので、__dbg が無いと止まる。
//
// 動き: ページを開き、rAF を止め、Math.random を seed で固定してから、
// world.updateWalkers(1/30) を seconds 秒ぶん（30 倍の回数）呼ぶ。ゲームの他の処理は動かさない。
//
// 数えるもの（定義は下の DEFINITIONS と同じ。出力の見出しにも同じ文を出す）:
//
// 【3 つの列】
//   主  「静止して家に戻された 10 s」（stillHides）
//         : 消える直前に半径 0.2 m 以内で 10 s 以上静止していて、hideWalker で家に戻された回数。見出しの数。
//   0 であるべき「止まりすぎ 30 s」（stallsOver30）
//         : 見えたまま、半径 0.2 m 以内で 30 s 以上静止した区間の数（消える前の止まりは数えない）。0 が目標。
//   参考「15 秒で家に戻した」（stallHides）
//         : 止まった時間が 15 s（STALL_SEC）を超えて、hideWalker で家に戻された回数。仕組みどおりの動き。
//
// 【そのほか】
//   contacts    : 通行人が当たり判定（建物・障害物の箱）に触れた回数。半径 0.3 m（--contact-r で変更可）以内に入った時を 1 回と数える。
//   carriageway : 通行人が車道に入った回数。z が車道の帯（-1.05..5.55）の外から中へ入った時を 1 回と数える。
//
// 注: 止まりすぎ 30 s の区間は、離れたら基準点を今の位置に取り直し、1 区間につき 1 回だけ数える。
// 決定（docs/decisions.md）: 半径 0.2 m 以内で 30 s 以上止まったら「止まりすぎ」。

'use strict';
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

// ---- 引数 ----
const args = process.argv.slice(2);
function opt(name, def) {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : def;
}
const target = args.find((a, i) => !a.startsWith('--') && (i === 0 || !args[i - 1].startsWith('--')));
const seconds = Number(opt('--seconds', 3600));
const seeds = String(opt('--seeds', '1,2,3')).split(',').map(s => Number(s.trim()));
const asJson = args.includes('--json');
const contactR = Number(opt('--contact-r', 0.3));   // 既定 0.3 m（確認用に変えられる）
if (!target) {
  console.error('usage: node tools/sim/stall_check.cjs <built index.html or folder> [--seconds 3600] [--seeds 1,2,3] [--json]');
  process.exit(2);
}
let file = path.resolve(target);
if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
if (!fs.existsSync(file)) { console.error('not found: ' + file); process.exit(2); }

// ---- Playwright の読み込み（リポジトリに入れず、見つかるものを使う） ----
function loadPlaywright() {
  const tries = ['playwright', process.env.PLAYWRIGHT_MODULE, '/opt/node-tools/node_modules/playwright'].filter(Boolean);
  for (const t of tries) { try { return require(t); } catch (e) { /* 次を試す */ } }
  throw new Error('playwright が見つからない。PLAYWRIGHT_MODULE にパッケージのパスを入れて再実行する');
}

// ---- 定数（src/world.js と同じ値。world.js が変わったらここも直す） ----
const DT = 1 / 30;
const STALL_SEC = 15;                         // world.js の STALL_SEC
const CARRIAGEWAY = [-1.05, 5.55];            // world.js の CARRIAGEWAY
const STILL_R = 0.2;                          // (c2) 動いていないとみなす距離
const STILL_STEPS = Math.round(30 / DT);      // (c2) 30 s ぶんのステップ数
const STILL_HIDE_SEC = 10;                    // (c3) 消える直前にこの秒数以上静止していたら数える
const STILL_HIDE_STEPS = Math.round(STILL_HIDE_SEC / DT);

// 出力の見出しに出す定義（上のコメントと同じ文）
const DEFINITIONS = [
  '主   静止して家に戻された 10 s: 消える直前に半径 0.2 m 以内で 10 s 以上静止していて、hideWalker で家に戻された回数（見出しの数）',
  '0が目標 止まりすぎ 30 s: 見えたまま、半径 0.2 m 以内で 30 s 以上静止した区間の数（消える前の止まりは数えない）',
  '参考  15 秒で家に戻した: 止まった時間が 15 s を超えて、hideWalker で家に戻された回数（仕組みどおりの動き）',
  'contacts: 通行人が当たり判定（箱）に触れた回数。半径 0.3 m 以内に入った時を 1 回と数える',
  'carriageway: 通行人が車道に入った回数。z が車道の帯（-1.05..5.55）の外から中へ入った時を 1 回と数える',
];

// ---- ページの中で動かす処理（文字列で渡す） ----
const initScript = (seed) => {
  // Math.random を seed 付きの mulberry32 に置き換える
  let s = seed >>> 0;
  Math.random = function () {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  // rAF は止める（ゲームの描画ループを回さない。シミュレーションは下の driver が回す）
  window.requestAnimationFrame = () => 0;
  window.__stallErrors = { console: 0, pageerror: 0 };
};

// driver: 1 seed ぶんを回して結果を返す
const driver = (opts) => {
  const world = window.__dbg.world;   // デバッグ用の写しが出す world（ページの中で取る）
  const { steps, DT, STALL_SEC, CARRIAGEWAY, CONTACT_R, STILL_R, STILL_STEPS, STILL_HIDE_STEPS } = opts;
  // 乱数を、ここで seed から取り直す。読み込みの途中で three.js の非同期の読み込み（GLTF の解析など）が
  // Math.random（UUID の生成）を消費すると、消費の位置が読み込みの速さで変わる。そこで、シミュレーションの直前に固定する。
  let rs = opts.seed >>> 0;
  Math.random = function () {
    rs = (rs + 0x6D2B79F5) >>> 0;
    let t = rs;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const N = world.walkers.length;
  const st = world.walkers.map(() => ({
    visible: false, inContact: false, inBand: null,
    anchorX: 0, anchorZ: 0, sinceStep: 0, counted: false,
  }));
  const res = { contacts: 0, carriageway: 0, stallHides: 0, stillHides: 0, stallsOver30: 0, contactFrames: 0 };
  // stallsOver30 = 止まりすぎ（主の数）、stillHides = 10 s 以上静止してから消えた回数（主の2つ目）、stallHides = 15 s で家に戻した回数（参考）

  // 止め時間の判定用に hideWalker を包む（呼ぶ直前の w.still を読む）
  const origHide = world.hideWalker;
  world.hideWalker = function (w) {
    if ((w.still || 0) > STALL_SEC) res.stallHides++;
    // 消える直前の「0.2 m 以内で静止していたステップ数」（(c2) と同じ基準点の数え方）
    const idx = this.walkers.indexOf(w);
    if (idx >= 0 && st[idx].sinceStep >= STILL_HIDE_STEPS) res.stillHides++;
    return origHide.call(this, w);
  };

  for (let k = 0; k < steps; k++) {
    world.updateWalkers(DT);
    for (let i = 0; i < N; i++) {
      const w = world.walkers[i], s = st[i], m = w.mesh;
      if (!m.visible) { s.visible = false; s.inContact = false; s.inBand = null; continue; }
      const x = m.position.x, z = m.position.z;
      // (a) 当たり判定から 0.3 m 以内
      const c = world.blocked(x, z, CONTACT_R);
      if (c && !s.inContact) res.contacts++;
      if (c) res.contactFrames++;
      s.inContact = c;
      // (b) 車道の帯の中へ入った
      const band = z >= CARRIAGEWAY[0] && z <= CARRIAGEWAY[1];
      if (s.visible && band && s.inBand === false) res.carriageway++;
      s.inBand = band;
      // (c2) 30 s の間、基準点から 0.2 m 以上離れない区間
      if (!s.visible || Math.hypot(x - s.anchorX, z - s.anchorZ) > STILL_R) {
        s.anchorX = x; s.anchorZ = z; s.sinceStep = 0; s.counted = false;
      } else {
        s.sinceStep++;
        if (!s.counted && s.sinceStep >= STILL_STEPS) { res.stallsOver30++; s.counted = true; }
      }
      s.visible = true;
    }
  }
  world.hideWalker = origHide;
  return res;
};

(async () => {
  const { chromium } = loadPlaywright();
  const browser = await chromium.launch({
    headless: true,
    args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
  });
  const out = [];
  try {
    for (const seed of seeds) {
      const context = await browser.newContext();
      const page = await context.newPage();
      page.setDefaultTimeout(0);
      const errs = { console: 0, pageerror: 0 };
      page.on('console', msg => { if (msg.type() === 'error') errs.console++; });
      page.on('pageerror', () => { errs.pageerror++; });
      await page.addInitScript(initScript, seed);
      await page.goto(pathToFileURL(file).href, { waitUntil: 'load' });
      await page.waitForFunction(() => window.__dbg && window.__dbg.world && window.__dbg.world.walkers, null, { timeout: 120000 });
      const steps = Math.round(seconds / DT);
      const r = await page.evaluate(driver, {
        steps, seed, DT, STALL_SEC, CARRIAGEWAY, CONTACT_R: contactR, STILL_R, STILL_STEPS, STILL_HIDE_STEPS,
      }).catch(e => ({ error: String(e && e.message || e) }));
      out.push({ seed, file, seconds, ...(r.error ? { error: r.error } : r), errors: errs });
      await context.close();
    }
  } finally {
    await browser.close();
  }
  summarize(out);
})().catch(e => { console.error(e && e.stack || e); process.exit(1); });

function summarize(rows) {
  const keys = ['stallsOver30', 'stillHides', 'stallHides', 'contacts', 'carriageway'];
  const avg = {};
  for (const k of keys) avg[k] = rows.reduce((a, r) => a + (r[k] || 0), 0) / rows.length;
  const sum = k => rows.reduce((a, r) => a + (r[k] || 0), 0);
  const total = sum('stallsOver30');
  const totalStill = sum('stillHides');
  const totalStall15 = sum('stallHides');
  if (asJson) {
    console.log(JSON.stringify({
      headline: {
        '静止して家に戻された10s': totalStill,
        '止まりすぎ30s': total,
        '15秒で家に戻した回数': totalStall15,
        perSeedAvg: { '静止して家に戻された10s': avg.stillHides, '止まりすぎ30s': avg.stallsOver30, '15秒で家に戻した回数': avg.stallHides },
      },
      rows, avg,
    }, null, 2));
    return;
  }
  console.log('== 定義（列の意味） ==');
  for (const d of DEFINITIONS) console.log('  ' + d);
  console.log('file: ' + file + '  seconds: ' + seconds + '  seeds: ' + seeds.join(',') + '  contact-r: ' + contactR);
  console.log('');
  console.log('== 結果 ==');
  console.log('[主] 静止して家に戻された 10 s（見出しの数）: 合計 ' + totalStill + '  / seed 平均 ' + avg.stillHides.toFixed(2));
  console.log('[0が目標] 止まりすぎ 30 s: 合計 ' + total + '  / seed 平均 ' + avg.stallsOver30.toFixed(2));
  console.log('[参考] 15 秒で家に戻した: 合計 ' + totalStall15 + '  / seed 平均 ' + avg.stallHides.toFixed(2));
  console.log('');
  console.log('seed  [主]静止10s家へ  [0が目標]止まりすぎ30s  [参考]15s家へ  contacts  carriageway  console.error  pageerror');
  for (const r of rows) {
    console.log([r.seed, r.stillHides, r.stallsOver30, r.stallHides, r.contacts, r.carriageway, r.errors.console, r.errors.pageerror].map(v => String(v).padStart(8)).join(' ') + (r.error ? '  ERROR: ' + r.error : ''));
  }
  console.log('avg   ' + [avg.stillHides, avg.stallsOver30, avg.stallHides, avg.contacts, avg.carriageway].map(v => v.toFixed(2)).join('  ') + '   (順: [主]静止10s家へ / [0が目標]止まりすぎ30s / [参考]15s家へ / contacts / carriageway)');
}
