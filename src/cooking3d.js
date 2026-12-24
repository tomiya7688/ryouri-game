// 手で調理する（docs/game-design.md 13.3, 13.4）。冷蔵庫・はかり・塩・水・コンロ・盛り付け。
// 食材は在庫から取り出した「物」になり、はかりで量を決め、切り、鍋に入れ、火にかけ、皿に盛る。
// 火の通り・焦げ・水分は src/game/cooking.js の simulateCooking で、ゲーム内の時間に合わせて計算する。
import * as THREE from 'three';
import { MAKERS } from './grab.js';
import { simulateCooking, categoryOf, CATEGORY } from './game/cooking.js';
import { CUT_ITEMS, SHAPES, weightOfWhole, prepKey } from './game/cutting.js';
import { DISHES } from './data/dishes.js';
import { INGREDIENTS } from './data/ingredients.js';
import { takeStock, putStock, splitKey, payGas, plateCooked, compareRecipe } from './game/state.js';

// 火にかけられる場所。手前の卓上コンロ（この中で作る）と、奥の備え付けのコンロ（world.js）
const STOVES = [
  { minX: -3.66, maxX: -3.16, minZ: -11.2, maxZ: -10.0, top: 1.06 },
  { minX: -4.9, maxX: -4.1, minZ: -10.2, maxZ: -8.8, top: 1.08 },
];
const SCALE = { x: -3.32, z: -8.55, top: 1.06, half: 0.13 };
const FRIDGE = { minX: -6.0, maxX: -5.3, minZ: -7.45, maxZ: -6.55, h: 1.75 };
const SHAPE_KEYS = Object.keys(SHAPES);            // 1〜4 の順
const HEATS = { Digit1: [0.3, '弱火'], Digit2: [0.6, '中火'], Digit3: [0.9, '強火'] };
const heatLabel = h => (h < 0.45 ? '弱火' : h < 0.75 ? '中火' : '強火');

// [生の色, 火が通った色, 焼き色]
const COLORS = {
  '玉ねぎ': [0xf1ead2, 0xe8d9a0, 0xb8762c], 'ニンジン': [0xf08a24, 0xe0741c, 0x9a4a12], 'ジャガイモ': [0xf2e3b0, 0xe9c96a, 0xb07a2a],
  'トマト': [0xe03a26, 0xb8301c, 0x7a2412], 'ビーツ': [0x8a1c46, 0x6e1436, 0x4a1020], 'キャベツ': [0xc4e890, 0xb0c870, 0x8a7a30],
  'ナス': [0x6a4a8a, 0x8a7850, 0x5a4020], '大根': [0xf8f6ee, 0xe4dcc0, 0xb09050], '小松菜': [0x3f8a35, 0x2e6428, 0x3a4018],
  '牛肉': [0xb53a3c, 0x8a5a44, 0x5e3218], '豚肉': [0xe49a94, 0xcdb09a, 0x8a5228], '鶏肉': [0xf0b9ac, 0xf0e2cc, 0xb8782e],
  '卵': [0xf6c63a, 0xf8d860, 0xc08a2a], '米': [0xf4f1e6, 0xfaf8f0, 0xc0a060], '豆腐': [0xf8f5e8, 0xf0e8d0, 0xc09040],
  '塩': [0xffffff, 0xffffff, 0xf0f0f0], '味噌': [0xa8682c, 0x90561f, 0x603410], '醤油': [0x3a1c0e, 0x341808, 0x200c04],
  '水': [0x8cc8ea, 0x8cc8ea, 0x8cc8ea], '牛乳': [0xfbfaf4, 0xf6f0dc, 0xc09a50],
};
const BY_CATEGORY = {
  meat: [0xc0504c, 0x9a6a50, 0x60361c], fish: [0xe8b0a0, 0xf0e4d4, 0xa87030], egg: [0xf6c63a, 0xf8d860, 0xc08a2a],
  vegetable: [0x86b84a, 0x6c8c3a, 0x5a4a1c], grain: [0xe8d8a8, 0xecd28c, 0xa87830], liquid: [0xd8c890, 0xc0a868, 0x70501c],
  seasoning: [0xb8763a, 0x9a5c28, 0x503010], other: [0xd0b080, 0xb08c58, 0x70481c],
};
const colorsOf = name => COLORS[name] ?? BY_CATEGORY[categoryOf(name)];
const isLiquid = name => name === '水' || categoryOf(name) === 'liquid';
const clamp01 = v => Math.min(1, Math.max(0, v));
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const nameOf = i => prepKey(i.name, i.shape);
const fmt = g => `${Math.round(g * 10) / 10}g`;

const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...extra });
function mesh(group, geo, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  group.add(m);
  return m;
}

// 文字を描いた板（看板・はかりの表示）
function textPlane(w, h, bg, fg) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = Math.round(256 * h / w);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex }));
  m.write = text => {
    const g = c.getContext('2d');
    g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `bold ${Math.round(c.height * 0.7)}px sans-serif`;
    g.fillText(text, c.width / 2, c.height / 2);
    tex.needsUpdate = true;
  };
  return m;
}

// 決まった並び（毎回同じ）の乱数
function seeded(seed) {
  let s = seed % 2147483647 || 1;
  return () => (s = s * 16807 % 2147483647) / 2147483647;
}

// 食材の粒を、半径 radius の円の中に積む。color は食材 1 つにつき 1 色
function chunks(group, item, color, radius, seed, y0) {
  const rnd = seeded(seed * 977 + 13);
  const cat = categoryOf(item.name);
  const small = cat === 'seasoning' ? 0.005 : cat === 'grain' ? 0.008 : 0;
  let geo, count;
  if (small) { geo = new THREE.SphereGeometry(small, 6, 4); count = Math.min(90, 8 + item.grams * (cat === 'seasoning' ? 3 : 0.6)); }
  else if (item.shape === 'みじん切り') { geo = new THREE.BoxGeometry(0.011, 0.009, 0.011); count = 20 + item.grams / 3; }
  else if (item.shape === '千切り') { geo = new THREE.BoxGeometry(0.055, 0.006, 0.006); count = 12 + item.grams / 5; }
  else if (item.shape === '輪切り') { geo = new THREE.CylinderGeometry(0.028, 0.028, 0.007, 14); count = 4 + item.grams / 14; }
  else if (item.shape === '角切り') { geo = new THREE.BoxGeometry(0.022, 0.022, 0.022); count = 6 + item.grams / 10; }
  else { geo = new THREE.DodecahedronGeometry(0.032); count = 1 + item.grams / 40; }
  const material = mat(color, { roughness: 0.55 });
  count = Math.round(Math.min(90, Math.max(2, count)));
  for (let i = 0; i < count; i++) {
    const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * radius;
    const m = mesh(group, geo, material, Math.cos(a) * d, y0 + rnd() * (small ? 0.008 : 0.022), Math.sin(a) * d);
    m.rotation.set((rnd() - 0.5) * 0.8, rnd() * Math.PI, (rnd() - 0.5) * 0.8);
  }
}

// 冷蔵庫から出した食材の形
function ingredientDef(ing) {
  const { name, shape, grams } = ing;
  const [raw] = colorsOf(name);
  const cat = categoryOf(name);
  const g = new THREE.Group();
  let r = 0.075, h = 0.06;
  const whole = !shape && CUT_ITEMS[name];
  if (shape) {
    chunks(g, ing, raw, 0.065, 3, 0.012);
  } else if (whole) {
    const maker = { '玉ねぎ': 'onion', 'トマト': 'tomato', 'ニンジン': 'carrot', 'ジャガイモ': 'potato' }[name];
    const k = Math.min(1.3, Math.max(0.55, Math.cbrt(grams / weightOfWhole(name))));
    const inner = new THREE.Group();
    g.add(inner);
    if (maker) { const d = MAKERS[maker](); inner.add(d.g); r = d.r; h = d.h; }
    else if (name === '大根' || name === 'ナス') {
      mesh(inner, new THREE.CapsuleGeometry(0.032, 0.14, 6, 14), mat(name === '大根' ? raw : 0x4e2d6e, { roughness: 0.35 }), 0, 0.032).rotation.x = Math.PI / 2;
      r = 0.1; h = 0.065;
    } else {
      mesh(inner, new THREE.SphereGeometry(0.06, 18, 14), mat(name === 'ビーツ' ? 0x7a1f3d : 0xa8d878), 0, 0.055);
      h = 0.115;
    }
    inner.scale.setScalar(k);
    r *= k; h *= k;
  } else if (cat === 'meat' || cat === 'fish') {
    const k = Math.min(1.6, Math.max(0.5, Math.sqrt(grams / 100)));
    mesh(g, new THREE.BoxGeometry(0.11 * k, 0.03, 0.075 * k), mat(raw, { roughness: 0.45 }), 0, 0.015);
    mesh(g, new THREE.BoxGeometry(0.09 * k, 0.004, 0.012), mat(0xf4ddd4), 0, 0.031, -0.01);
    r = 0.065 * k; h = 0.035;
  } else if (name === '卵') {
    const n = Math.max(1, Math.min(6, Math.round(grams / 50)));
    for (let i = 0; i < n; i++) {
      mesh(g, new THREE.SphereGeometry(0.024, 14, 10), mat(0xe8c49a), ((i % 3) - 1) * 0.045 * (n > 1), 0.03, (i > 2) * 0.05).scale.y = 1.3;
    }
    r = n > 1 ? 0.075 : 0.028; h = 0.06;
  } else {
    // 粉・液体・調味料は小さな器に入れる
    const profile = [[0.001, 0.004], [0.04, 0.004], [0.066, 0.045], [0.062, 0.047], [0.037, 0.01], [0.001, 0.01]]
      .map(([x, y]) => new THREE.Vector2(x, y));
    mesh(g, new THREE.LatheGeometry(profile, 24), mat(0xdfe8ee, { roughness: 0.2, side: THREE.DoubleSide }));
    const level = 0.014 + 0.026 * clamp01(grams / 200);
    mesh(g, new THREE.CylinderGeometry(0.038 + level * 0.55, 0.036, level - 0.006, 24), mat(raw), 0, 0.007 + (level - 0.006) / 2);
    r = 0.068; h = 0.05;
  }
  return { g, label: `${nameOf(ing)} ${fmt(grams)}`, r, h };
}

function jugDef() {
  const g = new THREE.Group();
  const glass = mat(0x9fd4ee, { transparent: true, opacity: 0.65, roughness: 0.1 });
  mesh(g, new THREE.CylinderGeometry(0.06, 0.052, 0.16, 20), glass, 0, 0.08);
  mesh(g, new THREE.TorusGeometry(0.04, 0.008, 8, 20, Math.PI), mat(0x2b6c9a), 0.06, 0.085).rotation.z = -Math.PI / 2;
  const sign = textPlane(0.07, 0.04, '#1d5f8c', '#fff'); sign.write('水');
  sign.position.set(0, 0.08, 0.062); sign.rotation.y = 0; g.add(sign);
  return { g, label: '水差し', r: 0.075, h: 0.165, grip: [0.09, 0.08, 0] };
}

function saltDef() {
  const g = new THREE.Group();
  mesh(g, new THREE.CylinderGeometry(0.035, 0.035, 0.09, 18), mat(0xf2f2f2), 0, 0.045);
  mesh(g, new THREE.CylinderGeometry(0.037, 0.037, 0.025, 18), mat(0xc0392b), 0, 0.103);
  const sign = textPlane(0.05, 0.035, '#f2f2f2', '#222'); sign.write('塩');
  sign.position.set(0, 0.05, 0.037); g.add(sign);
  return { g, label: '塩の瓶', r: 0.042, h: 0.118, grip: [0, 0.05, 0.03] };
}

// 湯気・煙に使うぼけた丸
let puffTex = null;
function puff() {
  if (!puffTex) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(32, 32, 2, 32, 32, 31);
    grd.addColorStop(0, 'rgba(255,255,255,0.9)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
    puffTex = new THREE.CanvasTexture(c);
  }
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTex, transparent: true, depthWrite: false, opacity: 0 }));
  s.visible = false;
  return s;
}

// 世界に置いてある飾りの寸胴は、自分の鍋を置くために隠す（world.js の buildShop）
export function hideStaticPot(world) {
  for (const o of world.scene.children) {
    const p = o.geometry?.parameters;
    if (o.isMesh && p?.radiusTop === 0.35 && Math.abs(o.position.x + 4.5) < 0.1 && Math.abs(o.position.z + 9.5) < 0.1) o.visible = false;
  }
}

export class Kitchen {
  // hooks: { openPanel(kind), closePanel(), message(msg), startCut(name, shape, grams, item) }
  constructor(world, grab, state, hooks) {
    this.world = world;
    this.grab = grab;
    this.state = state;
    this.hooks = hooks;
    this.last = null;           // 前に計算した時刻（ゲーム内の分）
    this.simWait = 0;
    this.time = 0;
    this.pending = null;        // 盛り付け中 { vessel, plate }
    this.note = '';
    this.noteT = 0;
    this.cutting = null;        // まな板で切っている食材の物
    this.build();
  }

  build() {
    const scene = this.world.scene;
    const fridge = new THREE.Group();
    const w = FRIDGE.maxX - FRIDGE.minX, d = FRIDGE.maxZ - FRIDGE.minZ;
    const cx = (FRIDGE.minX + FRIDGE.maxX) / 2, cz = (FRIDGE.minZ + FRIDGE.maxZ) / 2;
    mesh(fridge, new THREE.BoxGeometry(w, FRIDGE.h, d), mat(0xe9eef2, { roughness: 0.3, metalness: 0.2 }), cx, FRIDGE.h / 2, cz);
    mesh(fridge, new THREE.BoxGeometry(0.01, 0.015, d), mat(0x666d74), FRIDGE.maxX + 0.004, 1.15, cz);
    for (const y of [1.3, 0.85]) mesh(fridge, new THREE.BoxGeometry(0.03, 0.35, 0.03), mat(0x8a9096, { metalness: 0.7 }), FRIDGE.maxX + 0.025, y, cz - d / 2 + 0.1);
    const sign = textPlane(0.45, 0.14, '#1d5f8c', '#fff'); sign.write('冷蔵庫');
    sign.position.set(FRIDGE.maxX + 0.006, 1.58, cz); sign.rotation.y = Math.PI / 2; fridge.add(sign);
    scene.add(fridge);

    // はかり（台の上面が SCALE.top）
    const scale = new THREE.Group();
    mesh(scale, new THREE.BoxGeometry(0.27, 0.035, 0.27), mat(0x30353b), SCALE.x, 1.018, SCALE.z);
    mesh(scale, new THREE.BoxGeometry(0.25, 0.025, 0.25), mat(0xc5ccd2, { metalness: 0.7, roughness: 0.35 }), SCALE.x, SCALE.top - 0.0125, SCALE.z);
    this.lcd = textPlane(0.17, 0.06, '#14301a', '#7dff8a');
    this.lcd.position.set(SCALE.x + 0.175, 1.035, SCALE.z);
    this.lcd.rotation.order = 'YXZ';
    this.lcd.rotation.set(-0.8, Math.PI / 2, 0);
    scale.add(this.lcd);
    scene.add(scale);
    this.lcdText = null;

    // 卓上コンロ（2口）とつまみ
    const s = STOVES[0];
    const stove = new THREE.Group();
    const sx = (s.minX + s.maxX) / 2, sz = (s.minZ + s.maxZ) / 2;
    mesh(stove, new THREE.BoxGeometry(s.maxX - s.minX, s.top - 1.0, s.maxZ - s.minZ), mat(0x25272a, { metalness: 0.4, roughness: 0.4 }), sx, (s.top + 1.0) / 2, sz);
    for (const z of [-10.3, -10.88]) {
      mesh(stove, new THREE.TorusGeometry(0.1, 0.006, 6, 32), mat(0x8a8f94, { metalness: 0.7 }), sx - 0.02, s.top, z).rotation.x = Math.PI / 2;
      mesh(stove, new THREE.CylinderGeometry(0.018, 0.018, 0.025, 12), mat(0xc0392b), s.maxX + 0.012, 1.032, z).rotation.z = Math.PI / 2;
    }
    scene.add(stove);

    this.world.colliders.push({ minX: FRIDGE.minX, maxX: FRIDGE.maxX, minZ: FRIDGE.minZ, maxZ: FRIDGE.maxZ });
    const box = (x0, x1, y0, y1, z0, z1) => new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1));
    const fridgeBox = box(FRIDGE.minX, FRIDGE.maxX + 0.05, 0, FRIDGE.h, FRIDGE.minZ, FRIDGE.maxZ);
    const scaleBox = box(SCALE.x - SCALE.half, SCALE.x + SCALE.half, 1.0, SCALE.top, SCALE.z - SCALE.half, SCALE.z + SCALE.half);
    const stoveBox = box(s.minX, s.maxX, 1.0, s.top, s.minZ, s.maxZ);
    this.grab.solids.push(fridgeBox, scaleBox, stoveBox);
    this.fixtures = [
      ['fridge', fridgeBox],
      ['scale', scaleBox.clone().expandByScalar(0.04)],
      ['board', box(-4.57, -4.03, 0.99, 1.05, -12.42, -11.98)],
      ['stove', stoveBox],
      ['stove', box(STOVES[1].minX, STOVES[1].maxX, 1.0, STOVES[1].top, STOVES[1].minZ, STOVES[1].maxZ)],
    ];

    this.grab.add('jug', jugDef(), -3.32, 1.0, -9.2);
    this.grab.add('salt', saltDef(), -3.3, 1.0, -9.55);
    for (const it of this.grab.items) if (it.kind === 'pot' || it.kind === 'pan') this.initVessel(it);
  }

  initVessel(it) {
    const food = new THREE.Group();
    it.mesh.add(food);
    const flame = new THREE.Group();
    const R = it.r - (it.kind === 'pot' ? 0.02 : 0.005);
    for (let i = 0; i < 18; i++) {
      const a = i / 18 * Math.PI * 2;
      const c = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.05, 6), new THREE.MeshBasicMaterial({ color: 0x4aa8ff, transparent: true, opacity: 0.9 }));
      c.position.set(Math.cos(a) * R, 0.022, Math.sin(a) * R);
      c.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5);
      flame.add(c);
    }
    flame.visible = false;
    this.world.scene.add(flame);
    const puffs = Array.from({ length: 16 }, puff);
    for (const p of puffs) this.world.scene.add(p);
    it.vessel = { items: [], on: false, heat: 0.6, gasMin: 0, minutes: 0, food, flame, puffs, key: '', base: it.label };
  }

  say(msg) { this.note = msg; this.noteT = 3.5; }

  // ---- 見ている物 ----
  // { item } か { fix: 'fridge'|'scale'|'board'|'stove' }
  target() {
    if (this.grab.look) return { item: this.grab.look };
    let best = null;
    const p = new THREE.Vector3();
    for (const [name, b] of this.fixtures) {
      if (!this.grab.ray.intersectBox(b, p)) continue;
      const d = p.distanceTo(this.grab.ray.origin);
      if (d <= 2.3 && (!best || d < best.d)) best = { fix: name, d };
    }
    return best ?? {};
  }

  // 火にかけられる場所に置いてあれば、そのコンロ
  onStove(it) {
    if (it === this.grab.held || it.falling) return undefined;
    const p = it.mesh.position;
    return STOVES.find(s => Math.abs(p.y - s.top) < 0.04 && p.x > s.minX && p.x < s.maxX && p.z > s.minZ && p.z < s.maxZ);
  }

  onScale(it) {
    const p = it.mesh.position;
    return it !== this.grab.held && !it.falling && Math.abs(p.y - SCALE.top) < 0.04 &&
      Math.abs(p.x - SCALE.x) < SCALE.half + 0.03 && Math.abs(p.z - SCALE.z) < SCALE.half + 0.03;
  }

  onBoard(it) {
    const p = it.mesh.position;
    return Math.abs(p.x + 4.3) < 0.3 && Math.abs(p.z + 12.2) < 0.25 && p.y > 1.0 && p.y < 1.08;
  }

  gramsOn(it) {
    if (it.ing) return it.ing.grams;
    return it.vessel ? it.vessel.items.reduce((s, i) => s + i.grams, 0) : 0;
  }

  scaleTotal() {
    return this.grab.items.filter(i => this.onScale(i)).reduce((s, i) => s + this.gramsOn(i), 0);
  }

  // ---- 食材の物 ----
  spawn(ing) {
    const it = this.grab.add('ingredient', ingredientDef(ing));
    it.ing = { name: ing.name, shape: ing.shape, grams: ing.grams, prepQ: ing.prepQ };
    return it;
  }

  rebuild(it) {
    const def = ingredientDef(it.ing);
    it.mesh.clear();
    it.mesh.add(...def.g.children);
    Object.assign(it, { label: def.label, r: def.r, h: def.h, top: def.h });
    this.grab.hover = null;
  }

  // はかりの上などで、少し足す・取る
  portion(it, sign, fine) {
    const ing = it.ing;
    const step = fine || categoryOf(ing.name) === 'seasoning' ? 1 : 10;
    if (sign > 0) {
      const r = takeStock(this.state, prepKey(ing.name, ing.shape), step);
      if (!r.ok) { this.say(r.msg); return; }
      ing.prepQ = (ing.prepQ * ing.grams + r.prepQ * r.grams) / (ing.grams + r.grams);
      ing.grams += r.grams;
    } else {
      const g = Math.min(step, ing.grams);
      putStock(this.state, { ...ing, grams: g });
      ing.grams -= g;
    }
    if (ing.grams < 0.05) { this.grab.remove(it); this.say('全部しまった'); return; }
    this.rebuild(it);
  }

  // ---- 鍋・フライパン ----
  addToVessel(v, ing) {
    const same = v.items.find(i => i.name === ing.name && i.shape === ing.shape);
    if (!same) {
      v.items.push({ ...ing, sec: 0, heatInt: 0, res: { coreC: 20, char: 0, lossFrac: 0, massG: ing.grams } });
    } else {
      // 同じ物を足したら、重さの平均でならす
      const a = same.grams, b = ing.grams, t = a + b;
      same.prepQ = (same.prepQ * a + ing.prepQ * b) / t;
      same.sec *= a / t; same.heatInt *= a / t;
      same.res = { coreC: Math.round((same.res.coreC * a + 20 * b) / t), char: same.res.char * a / t, lossFrac: same.res.lossFrac * a / t, massG: same.res.massG + b };
      same.grams = t;
    }
    v.key = null;
  }

  // 加熱した分を計算し直す。焦げ・火の通りは戻らない
  simulate(v) {
    const list = v.items.map(i => ({ name: i.name, grams: i.grams }));
    v.items.forEach((item, n) => {
      if (item.sec <= 0) return;
      const sim = simulateCooking({ items: list, heat: item.heatInt / item.sec, seconds: item.sec });
      const q = sim.pieces[n];
      const plain = item.name === '水' || categoryOf(item.name) === 'seasoning';
      const r = item.res;
      item.res = {
        coreC: Math.max(r.coreC, q.coreC), char: plain ? 0 : Math.max(r.char, q.char),
        lossFrac: Math.max(r.lossFrac, q.lossFrac), massG: Math.min(r.massG, q.massG),
      };
    });
  }

  // 見た目から分かる状態
  status(v) {
    if (!v.items.length) return '空';
    if (v.items.every(i => i.sec <= 0)) return 'まだ火にかけていない';
    let raw = false, char = 0;
    for (const i of v.items) {
      const c = CATEGORY[categoryOf(i.name)];
      if (i.name === '水' || categoryOf(i.name) === 'seasoning') continue;
      char = Math.max(char, i.res.char);
      if (c.done != null && i.res.coreC < c.done) raw = true;
    }
    if (char > 0.45) return '真っ黒に焦げた！';
    if (char > 0.25) return '焦げている！';
    if (char > 0.1) return 'こんがり色づいてきた';
    const water = v.items.reduce((t, i) => t + (i.res.lossFrac > 0.55 ? i.grams : 0), 0);
    if (water > this.total(v) / 2) return '水気が飛んだ。焦げる前に下ろす';
    if (!raw) return '火が通った';
    return v.minutes > 0 ? 'まだ生っぽい' : '生';
  }

  total(v) { return v.items.reduce((s, i) => s + i.grams, 0); }

  coreText(v) {
    const list = v.items.filter(i => i.name !== '水' && categoryOf(i.name) !== 'seasoning');
    return list.length ? `・中心${Math.min(...list.map(i => i.res.coreC))}℃` : '';
  }

  // 鍋の中身の見た目
  draw(v, group, r, floor) {
    group.clear();
    let liquid = 0;
    // 具や調味料が入っていれば汁の色に、水だけなら水色
    const tint = new THREE.Color(v.items.some(i => i.name !== '水') ? 0xd9c48a : colorsOf('水')[0]);
    v.items.forEach((item, n) => {
      const [raw, done, brown] = colorsOf(item.name);
      if (isLiquid(item.name)) {
        const g = item.res.massG;
        if (g > 3) { liquid += g; if (item.name !== '水') tint.lerp(new THREE.Color(raw), 0.7); }
        return;
      }
      if (item.name === '味噌') tint.lerp(new THREE.Color(raw), 0.6);
      const c = CATEGORY[categoryOf(item.name)];
      const color = new THREE.Color(raw).lerp(new THREE.Color(done), clamp01((item.res.coreC - 35) / ((c.done ?? 74) - 35)));
      if (categoryOf(item.name) !== 'seasoning') {
        color.lerp(new THREE.Color(brown), clamp01(item.res.char / 0.22));
        color.lerp(new THREE.Color(0x0d0a08), clamp01((item.res.char - 0.18) / 0.3));
      }
      chunks(group, item, color, r * 0.72, n + 1, floor + 0.008 + n * 0.003);
    });
    if (liquid > 0) {
      const level = Math.min(r > 0.12 ? 0.09 : 0.06, 0.008 + liquid * 0.00012);
      mesh(group, new THREE.CylinderGeometry(r * 0.88, r * 0.85, level, 28),
        mat(tint, { transparent: true, opacity: 0.65, roughness: 0.15, depthWrite: false }), 0, floor + level / 2);
    }
    return liquid;
  }

  // ---- 盛り付け ----
  startPlating(vesselItem, plateItem) {
    if (!vesselItem.vessel.items.length) { this.say('中身がない'); return; }
    if (plateItem.plated) { this.say('その皿はもう料理が乗っている'); return; }
    this.pending = { vessel: vesselItem, plate: plateItem };
    this.hooks.openPanel('plating');
  }

  finishPlating(dish) {
    const { vessel, plate } = this.pending ?? {};
    if (!vessel) return;
    const v = vessel.vessel;
    this.simulate(v);
    const r = plateCooked(this.state, dish, v.items);
    if (!r.ok) { this.hooks.message(r.msg); return; }
    this.turnOff(vessel);
    const food = new THREE.Group();
    this.draw(v, food, 0.1, 0.012);
    plate.mesh.add(food);
    plate.plated = { id: r.plate.id, food };
    plate.label = `${dish}の皿（出来${r.plate.quality}）`;
    plate.h = 0.07;
    v.items = []; v.key = null; v.minutes = 0;
    v.food.clear(); v.liquid = 0;
    vessel.label = v.base;
    this.pending = null;
    this.say(`${dish}を盛った（出来${r.plate.quality}・${r.plate.kcal}kcal）${r.plate.reasons.length ? '\n' + r.plate.reasons.join('・') : ''}`);
    this.noteT = 7;
  }

  clearPlate(it) {
    it.mesh.remove(it.plated.food);
    it.plated = null;
    it.label = '皿';
    it.h = 0.03;
  }

  turnOff(it) {
    const v = it.vessel;
    if (v.on) payGas(this.state, v.gasMin);
    v.on = false; v.gasMin = 0;
  }

  // ---- 操作 ----
  // 左クリック。ここで処理したら true（掴む・置くはしない）
  click() {
    const held = this.grab.held;
    const t = this.target();
    const on = t.item;
    if (!held) {
      if (t.fix === 'fridge') { this.hooks.openPanel('fridge'); return true; }
      return false;
    }
    if (on?.vessel) {
      if (held.ing) {
        this.addToVessel(on.vessel, held.ing);
        this.say(`${on.vessel.base}に${nameOf(held.ing)} ${fmt(held.ing.grams)}を入れた`);
        this.grab.remove(held);
        return true;
      }
      if (held.kind === 'jug') { this.addToVessel(on.vessel, { name: '水', shape: null, grams: 100, prepQ: 1 }); this.say('水を100g注いだ'); return true; }
      if (held.kind === 'salt') {
        const r = takeStock(this.state, '塩', 1);
        if (!r.ok) { this.say('塩の在庫がない（PCで買う）'); return true; }
        this.addToVessel(on.vessel, r);
        this.say('塩をひと振り（1g）');
        return true;
      }
      if (held.kind === 'plate' && on.vessel.items.length) { this.startPlating(on, held); return true; }
    }
    if (held.vessel?.items.length && on?.kind === 'plate') { this.startPlating(held, on); return true; }
    if (held.ing && t.fix === 'fridge') {
      putStock(this.state, held.ing);
      this.say(`${nameOf(held.ing)} ${fmt(held.ing.grams)}を冷蔵庫にしまった`);
      this.grab.remove(held);
      return true;
    }
    return false;
  }

  // 切れる状態の食材（手に持ってまな板を見ている／まな板に置いた食材を見ている）
  cuttable() {
    const t = this.target();
    const held = this.grab.held;
    if (held?.ing) return t.fix === 'board' || (t.item && this.onBoard(t.item)) ? held : null;
    return t.item?.ing && this.onBoard(t.item) ? t.item : null;
  }

  key(code, shift) {
    const t = this.target();
    const held = this.grab.held;
    const vessel = !held && (t.item?.vessel ? t.item : null);
    if (code === 'KeyE') {
      if (t.fix === 'fridge') { this.hooks.openPanel('fridge'); return true; }
      if (t.item?.plated) { this.clearPlate(t.item); this.say('皿を下げた（料理は持ち物にある）'); return true; }
      return false;
    }
    if (code === 'KeyQ') {
      if (!vessel?.vessel.items.length) return false;
      const v = vessel.vessel;
      this.turnOff(vessel);
      v.items = []; v.minutes = 0; v.key = null; v.liquid = 0;
      v.food.clear();
      vessel.label = v.base;
      this.say(`${v.base}の中身を捨てた`);
      return true;
    }
    if (code === 'KeyF') {
      if (!vessel || !this.onStove(vessel)) return false;
      if (vessel.vessel.on) { this.turnOff(vessel); this.say('火を止めた'); }
      else { vessel.vessel.on = true; this.say(`火をつけた（${heatLabel(vessel.vessel.heat)}）`); }
      return true;
    }
    if (code === 'KeyZ' || code === 'KeyX') {
      let it = held?.ing ? held : t.item?.ing ? t.item : null;
      if (!it && t.fix === 'scale') it = this.grab.items.find(i => i.ing && this.onScale(i));
      if (!it) return false;
      if (!this.onScale(it)) { this.say('量を変えるには、はかりに置く'); return true; }
      this.portion(it, code === 'KeyX' ? 1 : -1, shift);
      return true;
    }
    const n = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(code);
    if (n >= 0) {
      const it = this.cuttable();
      if (it) {
        if (it.ing.shape || !CUT_ITEMS[it.ing.name]) { this.say('この食材は切らない'); return true; }
        this.cutting = it;
        this.hooks.startCut(it.ing.name, SHAPE_KEYS[n], it.ing.grams);
        return true;
      }
      if (vessel && HEATS[code]) { [vessel.vessel.heat] = HEATS[code]; this.say(HEATS[code][1]); return true; }
    }
    return false;
  }

  // 切り終えた（result が null なら、切らずにやめた）
  finishCut(shape, result) {
    const it = this.cutting;
    this.cutting = null;
    if (!it) return;
    if (!result) return;
    const name = it.ing.name;
    this.grab.remove(it);
    const cut = this.spawn({ name, shape, grams: result.grams, prepQ: result.prepQ });
    this.grab.putAt(cut, -4.3, 1.03, -12.2);
  }

  // ---- 毎フレーム ----
  update(dt, minute) {
    this.time += dt;
    this.noteT -= dt;
    const passed = this.last === null ? 0 : Math.max(0, minute - this.last);
    this.last = minute;
    this.simWait -= dt;
    const recalc = this.simWait <= 0;
    if (recalc) this.simWait = 0.2;

    for (const it of this.grab.items) {
      // 提供・販売・食事で料理がなくなった皿は、空に戻す
      if (it.plated && !this.state.plates.some(p => p.id === it.plated.id) && !this.state.listings.some(l => l.plate?.id === it.plated.id)) this.clearPlate(it);
      const v = it.vessel;
      if (!v) continue;
      const stove = this.onStove(it);
      if (v.on && !stove) this.turnOff(it);
      if (v.on) {
        v.gasMin += passed;
        if (v.items.length) v.minutes += passed;
        for (const i of v.items) { i.sec += passed * 60; i.heatInt += v.heat * passed * 60; }
      }
      if (recalc) {
        if (v.on) this.simulate(v);
        const key = v.items.map(i => `${i.name}${i.shape}${Math.round(i.grams)},${Math.round(i.res.coreC / 3)},${Math.round(i.res.char * 40)},${Math.round(i.res.massG / 5)}`).join('|');
        if (key !== v.key) {
          v.key = key;
          v.liquid = this.draw(v, v.food, it.kind === 'pot' ? 0.13 : 0.115, 0.012);
          it.label = v.items.length ? `${v.base}（${fmt(this.gramsOn(it))}）` : v.base;
        }
      }
      this.effects(it, stove);
    }

    const total = this.scaleTotal();
    const text = `${Math.round(total)} g`;
    if (text !== this.lcdText) { this.lcdText = text; this.lcd.write(text); }
  }

  // 炎・湯気・煙
  effects(it, stove) {
    const v = it.vessel;
    const p = it.mesh.position;
    v.flame.visible = v.on;
    if (v.on) {
      v.flame.position.set(p.x, stove.top, p.z);
      v.flame.children.forEach((c, i) => {
        c.scale.setScalar(0.5 + v.heat * (0.9 + 0.2 * Math.sin(this.time * 17 + i)));
        c.material.color.set(v.heat > 0.75 ? 0x8fd0ff : 0x3a86ff);
      });
    }
    const char = v.items.reduce((m, i) => Math.max(m, categoryOf(i.name) === 'seasoning' ? 0 : i.res.char), 0);
    const hot = v.items.reduce((m, i) => Math.max(m, i.res.coreC), 0);
    const smoke = v.on && char > 0.1;
    const steam = v.on && hot > 45;
    const amount = smoke ? 5 + Math.round(clamp01(char * 2) * 11) : steam ? 4 + Math.round(clamp01((hot - 45) / 55) * 6) : 0;
    v.puffs.forEach((s, i) => {
      s.visible = !!stove && i < amount;
      if (!s.visible) return;
      const k = (this.time * 0.55 + i / amount + i * 0.07) % 1;
      s.position.set(p.x + Math.sin(i * 2.4 + k * 3) * 0.07, p.y + 0.08 + k * 0.55, p.z + Math.cos(i * 1.7 + k * 2) * 0.07);
      s.scale.setScalar(0.07 + k * 0.2);
      s.material.color.set(smoke ? 0x3a342f : 0xffffff);
      s.material.opacity = Math.sin(k * Math.PI) * (smoke ? 0.75 : 0.45);
    });
    // 沸騰で中身が揺れる
    v.food.position.y = v.on && hot >= 99 && v.liquid > 0 ? Math.abs(Math.sin(this.time * 22)) * 0.004 : 0;
  }

  // ---- 画面下の案内 ----
  prompt(player) {
    const lines = [];
    const held = this.grab.held;
    const t = this.target();
    const on = t.item;
    if (this.noteT > 0) lines.push(this.note);
    if (held) {
      const name = held.label;
      if (on?.vessel && held.ing) lines.push(`クリック：${on.vessel.base}に${name}を入れる`);
      else if (on?.vessel && held.kind === 'jug') lines.push('クリック：水を100g注ぐ');
      else if (on?.vessel && held.kind === 'salt') lines.push('クリック：塩をひと振り（1g）');
      else if (on?.vessel?.items.length && held.kind === 'plate' && !held.plated) lines.push('クリック：この皿に盛り付ける');
      else if (held.vessel?.items.length && on?.kind === 'plate' && !on.plated) lines.push(`クリック：${on.label}に盛り付ける`);
      else if (held.ing && t.fix === 'fridge') lines.push(`クリック：${name}を冷蔵庫にしまう`);
      else lines.push(this.grab.prompt());
      if (held.ing) {
        if (this.cuttable() && !held.ing.shape && CUT_ITEMS[held.ing.name]) lines.push(`切る：${SHAPE_KEYS.map((s, i) => `${i + 1}=${s}`).join('　')}`);
        else if (!on?.vessel && !t.fix) lines.push(`はかりに置いて量る／鍋かフライパンをクリックで入れる${!held.ing.shape && CUT_ITEMS[held.ing.name] ? '／まな板を見て切る' : ''}`);
      } else if (held.kind === 'jug' || held.kind === 'salt') {
        if (!on?.vessel) lines.push('鍋かフライパンを見てクリック');
      } else if (held.vessel?.items.length && on?.kind !== 'plate') {
        lines.push('皿を見てクリックで盛り付け');
      }
    } else {
      if (on) lines.push(`クリック：${on.label}を掴む`);
      else if (t.fix === 'fridge') lines.push('クリック / E：冷蔵庫を開けて食材を出す');
      else if (t.fix === 'scale') lines.push('はかり：食材を持ってきて置く');
      else if (t.fix === 'stove') lines.push('コンロ：鍋かフライパンを置く');
      else if (t.fix === 'board') lines.push('まな板：切る食材を持ってくる');
      if (on?.ing) {
        if (this.onScale(on)) lines.push(`はかり ${fmt(on.ing.grams)}　Z：取る　X：足す（Shiftで1g）`);
        if (this.onBoard(on) && !on.ing.shape && CUT_ITEMS[on.ing.name]) lines.push(`切る：${SHAPE_KEYS.map((s, i) => `${i + 1}=${s}`).join('　')}`);
      }
      if (on?.plated) lines.push('E：皿を下げる');
      if (on?.vessel) {
        const v = on.vessel;
        if (v.items.length) {
          lines.push(`中身：${v.items.map(i => `${nameOf(i)} ${fmt(i.grams)}`).join('、')}`);
          lines.push(`${this.status(v)}${this.coreText(v)}・加熱${Math.round(v.minutes)}分`);
          lines.push('掴んで皿を見てクリック：盛り付け　Q：中身を捨てる');
        }
        if (this.onStove(on)) lines.push(v.on ? `F：火を止める　1/2/3：弱火・中火・強火（今は${heatLabel(v.heat)}）` : `F：火をつける　1/2/3：火加減（今は${heatLabel(v.heat)}）`);
        else lines.push('コンロに置くと火にかけられる');
      }
      if (t.fix === 'scale' && this.scaleTotal() > 0) lines.push(`表示 ${fmt(this.scaleTotal())}　Z：取る　X：足す（Shiftで1g）`);
    }
    // 火にかけている鍋は、見ていなくても様子を知らせる
    for (const it of this.grab.items) {
      if (it.vessel?.on && it !== on) lines.push(`🔥${it.vessel.base} ${heatLabel(it.vessel.heat)}・${Math.round(it.vessel.minutes)}分・${this.status(it.vessel)}`);
    }
    // 厨房にいて何も見ていないときの手順
    if (!held && !on && !t.fix && player.x < -2.2 && player.z < -5.5) {
      lines.push('料理：冷蔵庫で食材を出す → はかりで量る → まな板で切る → 鍋へ → 火 → 皿に盛る');
    }
    return lines.filter(Boolean);
  }

  // ---- パネル ----
  panel(kind) {
    if (kind === 'fridge') {
      const rows = Object.entries(this.state.stock)
        .filter(([k, q]) => q > 0 && INGREDIENTS[splitKey(k).name])
        .map(([k, q]) => `<div class="row"><span>${esc(k)}　${fmt(q)}</span>
          <button data-act="k-take" data-key="${esc(k)}">${fmt(this.takeAmount(k))}を取り出す</button></div>`).join('');
      return {
        title: '冷蔵庫・食材棚',
        html: `<p class="muted">取り出すと手に持つ。はかりに置くと重さが分かり、Z/Xで取ったり足したりできる。分量はPCの「レシピ検索」で確かめる。水は水差し、塩は塩の瓶からも入れられる。</p>
          <div class="list">${rows || '<p class="warn">食材がない。PCでネット注文するか、畑で収穫する。</p>'}</div>`,
      };
    }
    const items = this.pending?.vessel.vessel.items ?? [];
    const ordered = new Set([...this.state.accepted, ...this.state.incoming].flatMap(o => o.dishes));
    const names = new Set(items.map(i => i.name));
    const list = DISHES.map(d => ({ d, cmp: compareRecipe(d.name, items), ordered: ordered.has(d.name), hit: Object.keys(d.ingredients).some(n => names.has(n)) }))
      .filter(x => x.ordered || x.hit)
      .sort((a, b) => (b.ordered - a.ordered) || (a.cmp.penalty - b.cmp.penalty));
    const rows = [...list.filter(x => x.ordered), ...list.filter(x => !x.ordered).slice(0, 8)].map(x => `<div class="row">
      <span>${x.ordered ? '【注文】' : ''}${esc(x.d.name)}</span>
      <button data-act="k-plate" data-dish="${esc(x.d.name)}">この料理として盛る</button>
      <small class="muted">${x.cmp.notes.length ? esc(x.cmp.notes.slice(0, 4).join('・')) : '材料と分量はぴったり'}</small></div>`).join('');
    return {
      title: '盛り付け：何の料理？',
      html: `<p class="muted">中身：${items.map(i => `${esc(nameOf(i))} ${fmt(i.grams)}`).join('、')}</p>
        <div class="list">${rows || '<p class="muted">合う料理がない</p>'}</div>`,
    };
  }

  takeAmount(key) {
    const { name, shape } = splitKey(key);
    const want = !shape && CUT_ITEMS[name] ? weightOfWhole(name) : categoryOf(name) === 'seasoning' ? 20 : 100;
    return Math.min(want, this.state.stock[key] ?? 0);
  }

  action(act, data) {
    if (act === 'k-take') {
      if (this.grab.held) { this.hooks.message('手がふさがっている（先に置く）'); this.say('手がふさがっている'); this.hooks.closePanel(); return true; }
      const r = takeStock(this.state, data.key, this.takeAmount(data.key));
      if (!r.ok) { this.hooks.message(r.msg); return true; }
      this.grab.take(this.spawn(r));
      this.hooks.closePanel();
      return true;
    }
    if (act === 'k-plate') {
      this.finishPlating(data.dish);
      this.hooks.closePanel();
      return true;
    }
    return false;
  }
}
