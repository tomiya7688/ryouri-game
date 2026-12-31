// 商店街の建物（Blender で作った GLB）を読み込む。
// 作り方は tools/blender/build_street.py。当たり判定は layout の箱をそのまま使う。
// 看板の文字は、Blender では描けないので、ここで fascia（看板帯）に貼る。
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import glbUrl from './assets/models/street_buildings.glb';
import layout from './assets/models/street_layout.json';
import housesUrl from './assets/models/street_houses.glb';
import housesLayout from './assets/models/street_houses.json';
import nameplatesLayout from './assets/models/street_houses_nameplates.json';
import propsUrl from './assets/models/street_props.glb';
import propsLayout from './assets/models/street_props.json';
import sidewalkUrl from './assets/models/street_sidewalk.glb';
import sidewalkLayout from './assets/models/street_sidewalk.json';

const hex = rgb => `#${rgb.map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('')}`;

// 1 階の高さ（build_street.py の GROUND と同じ）
const GROUND = 3.1;

// 看板に書く店名の候補。重複しない固定の一覧（店ごとに、この中から1つを決める）
const SHOP_NAMES = [
  '山田商店', '松永屋', '花月', '大黒屋', '吉野堂', '福田屋', '三河屋', '中村商店',
  '丸山堂', '桜井屋', '文化堂', '竹内屋', '小松屋', '佐藤商店', '田中屋', '岡田堂',
  '森本屋', '石井商店', '村上屋', '高橋堂', '藤原屋', '清水商店', '大和屋', '原田堂',
  '池田屋', '橋本商店', '西村屋', '山口堂', '青木屋', '阿部商店', '木下屋', '近藤堂',
  '斉藤屋', '井上商店', '小川屋', '林堂', '大野屋', '遠藤商店', '永井堂',
];

// 決まった種（seed）から並びを作る（mulberry32）。同じ入力なら毎回同じ並びになる
function seededOrder(n, seed) {
  let s = seed >>> 0;
  const rnd = () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const NAME_ORDER = seededOrder(SHOP_NAMES.length, 20240611);

// 店 i の看板の文字。並びの先頭から順に取るので、街の中で同じ名前は出ない（店が候補数以下の間）
function shopName(i) {
  return SHOP_NAMES[NAME_ORDER[i % SHOP_NAMES.length]];
}

// layout の看板色を、くすんだ灰褐色へ 25% 寄せる（色相は残す。彩度だけ落とす）
const WEATHER = [0.40, 0.36, 0.32];
function weathered(rgb) {
  return rgb.map((v, k) => v * 0.75 + WEATHER[k] * 0.25);
}

// 看板の文字（白抜き）の板。fascia は x0+0.15..x0+w-0.15、高さ GROUND+0.1..GROUND+0.7
function signPlane(b, i) {
  const ground = GROUND;
  const c = document.createElement('canvas');
  c.width = 512; c.height = 96;
  const g = c.getContext('2d');
  g.fillStyle = hex(weathered(b.signColor));
  g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 4;
  g.strokeRect(6, 6, c.width - 12, c.height - 12);
  g.fillStyle = '#ffffff';
  g.font = 'bold 60px "Noto Sans JP", "Hiragino Sans", sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(shopName(i), c.width / 2, c.height / 2 + 4);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const plane = new THREE.Mesh(
    new THREE.PlaneGeometry(b.w - 0.6, 0.6),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 }));
  const s = b.front === '+z' ? 1 : -1;
  const zf = b.front === '+z' ? b.z0 + b.d : b.z0;
  plane.position.set(b.x0 + b.w / 2, ground + 0.42, zf + s * 0.34);
  if (s < 0) plane.rotation.y = Math.PI;
  return plane;
}

// 窓の部品（ガラス、店内の明かり、レース、桟）。GLB の材質名で判定する。
// 窓は壁の奥（約 20cm）にあるので、建物の影を受けると真っ黒な平面に見える。
// そこで影を落とさず、影も受けないようにして、窓が明るいガラスの面として見えるようにする。
const WINDOW_MATERIALS = new Set(['glass', 'glass_vc', 'win_inner', 'lace', 'frame']);

// 店の中の箱（b○_interior、材質 shop_dark の暗い灰色）。窓越しに見える店内なので、
// 店内の明かりとして、ほのかな暖色の発光を足す（窓から見たとき、店の中が明るく見える）。
const INTERIOR_GLOW = [0.42, 0.27, 0.12];

// 明かりの入った店の 1 階の店内（同じ箱、材質 shop_dark）。店先のガラス越しに、店の中が暖かく光って見えるように、
// 発光を強くする。窓の奥（b○_interior の窓用の面）は変えない。
const LIT_INTERIOR_GLOW = [1.4, 0.45, 0.1];

// 明かりの入った店かどうか。build_street.py の shop_lit と同じ式（店の x0 と z0 だけから決める。乱数は使わない）：
//   (round(x0 * 10) * 7 + round(z0 * 10) * 13) % 10 < 3   （約 3 割の店が点く。27 店のうち 5 店）
// Python の round は偶数への丸め、% は 0 以上の余りになるので、それに合わせる。
function pyRound(x) {
  const f = Math.floor(x);
  const d = x - f;
  if (d > 0.5) return f + 1;
  if (d < 0.5) return f;
  return f % 2 === 0 ? f : f + 1;
}
export function shopLit(b) {
  const n = pyRound(b.x0 * 10) * 7 + pyRound(b.z0 * 10) * 13;
  return ((n % 10) + 10) % 10 < 3;
}

// 夜の明るさ（0 = 昼、1 = 夜）。非点灯の建物の発光を、夜にだけ弱くする。
// 対象は非点灯の店内（INTERIOR_GLOW）と、非点灯の店の窓の奥（材質 win_inner）。
// 明かりの入った店（LIT_INTERIOR_GLOW、材質 win_inner_lit など）は変えない。
// 材質は作り直さず、既存の材質の emissive だけを書き換える（毎フレームの材質作成はしない）。
const NIGHT_DIM = 0.7;
let nightFactor = 0;
const nightMats = []; // { mat, base } 読み込み時に登録した非点灯の発光材質
const nightSeen = new Set();
function applyNight(entry) {
  const k = 1 - NIGHT_DIM * nightFactor;
  entry.mat.emissive.setRGB(entry.base[0] * k, entry.base[1] * k, entry.base[2] * k);
}
// 材質を 1 回だけ登録する（共有材質は 1 つの base で扱う）。base は昼の発光の値。
function registerNightMat(mat, base) {
  if (nightSeen.has(mat)) return;
  nightSeen.add(mat);
  const entry = { mat, base: [...base] };
  nightMats.push(entry);
  applyNight(entry);
}
// 夜の明るさを設定する。f = 0（昼、既定）で読み込み時と同じ見た目、f = 1 で最も暗い。
export function setNightFactor(f) {
  nightFactor = Math.min(1, Math.max(0, Number(f) || 0));
  for (const e of nightMats) applyNight(e);
}

export function loadStreetBuildings(world) {
  for (const b of layout) {
    world.colliders.push({ minX: b.x0, maxX: b.x0 + b.w, minZ: b.z0, maxZ: b.z0 + b.d });
  }
  // 住宅（street_houses.glb、street_houses.json。作り方は tools/blender/build_street.py の build_house）
  for (const h of housesLayout) {
    world.colliders.push({ minX: h.x0, maxX: h.x0 + h.w, minZ: h.z0, maxZ: h.z0 + h.d });
  }
  new GLTFLoader().load(housesUrl, gltf => {
    gltf.scene.traverse(o => {
      if (!o.isMesh) return;
      o.castShadow = true; o.receiveShadow = true;
      if (WINDOW_MATERIALS.has(o.material?.name)) { o.castShadow = false; o.receiveShadow = false; }
    });
    world.scene.add(gltf.scene);
  }, undefined, err => console.error('住宅の読み込みに失敗', err));
  loadHouseNameplates(world);
  new GLTFLoader().load(glbUrl, gltf => {
    gltf.scene.traverse(o => {
      if (!o.isMesh) return;
      o.castShadow = true; o.receiveShadow = true;
      if (WINDOW_MATERIALS.has(o.material?.name)) { o.castShadow = false; o.receiveShadow = false; }
      if (/_interior$/.test(o.name)) {
        // 材質は店ごとに共有されているので、複製してから発光だけ変える（他の材質には効かない）
        // 明かりの入った店の 1 階の店内（材質 shop_dark の b○_interior）だけ、暖かい発光を強くする
        const m = /^b(\d+)_interior$/.exec(o.name);
        const litShop = o.material.name === 'shop_dark' && m && shopLit(layout[+m[1]]);
        o.material = o.material.clone();
        if (litShop) {
          o.material.emissive.setRGB(...LIT_INTERIOR_GLOW);
        } else {
          o.material.emissive.setRGB(...INTERIOR_GLOW);
          registerNightMat(o.material, INTERIOR_GLOW);
        }
      } else if (o.material?.name === 'win_inner') {
        // 非点灯の店の窓の奥。夜は弱める（win_inner_lit は別の材質なので変わらない）
        registerNightMat(o.material, o.material.emissive.toArray());
      }
    });
    world.scene.add(gltf.scene);
    layout.forEach((b, i) => world.scene.add(signPlane(b, i)));
  }, undefined, err => console.error('建物の読み込みに失敗', err));
}

// 住宅の表札（street_houses_nameplates.json）。白い板に名字を黒で描く。
const HOUSE_SURNAMES = ['佐藤', '鈴木', '高橋', '田中', '伊藤', '渡辺', '山本', '中村', '小林', '加藤', '吉田', '山田', '佐々木'];
// 面の法線の向き（PlaneGeometry は +z を向く）と、壁から外へ出す量
const FACING_ROT = { '+z': 0, '-z': Math.PI, '+x': Math.PI / 2, '-x': -Math.PI / 2 };
const FACING_OFFSET = { '+z': [0, 1], '-z': [0, -1], '+x': [1, 0], '-x': [-1, 0] };

function loadHouseNameplates(world) {
  for (const p of nameplatesLayout) {
    const name = HOUSE_SURNAMES[p.house_index];
    if (name === undefined) continue;
    // 面の縦横比（width : height）に合わせた 256 x 288 の白い板。文字は中央に大きく
    const tex = signCanvas(256, 288, '#ffffff', [name], '#222222',
      'bold 56px "Noto Sans JP", "Hiragino Sans", sans-serif', 144, 0);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(1, 1);
    const geo = new THREE.PlaneGeometry(p.width * 0.9, p.height * 0.9);
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 });
    const mesh = new THREE.Mesh(geo, mat);
    const [dx, dz] = FACING_OFFSET[p.facing];
    const out = 0.01;
    mesh.position.set(p.x + dx * out, p.y, p.z + dz * out);
    mesh.rotation.y = FACING_ROT[p.facing];
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    world.scene.add(mesh);
  }
}

// 街路樹・植木鉢・野菜の箱（tools/blender/build_props.py）
export function loadStreetProps(world) {
  for (const c of propsLayout.colliders) world.colliders.push(c);
  new GLTFLoader().load(propsUrl, gltf => {
    gltf.scene.traverse(o => {
      if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; }
    });
    world.scene.add(gltf.scene);
  }, undefined, err => console.error('小物の読み込みに失敗', err));
}

// 歩道の小物（自転車・ゴミ箱・A 型看板・のぼり）。作り方は tools/blender/build_sidewalk.py。
const ABOARD_TEXT = ['本日\n特売', '鮮魚\n入荷'];
const NOBORI_TEXT = [['特売', '#c0392b'], ['新米', '#1e5b8c'], ['豆腐', '#2e7d32']];

function signCanvas(w, h, bg, lines, fg, font, y0, step) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const c = cv.getContext('2d');
  c.fillStyle = bg; c.fillRect(0, 0, w, h);
  c.fillStyle = fg; c.font = font;
  c.textAlign = 'center'; c.textBaseline = 'middle';
  lines.forEach((ch, i) => c.fillText(ch, w / 2, y0 + i * step));
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function loadSidewalkProps(world) {
  for (const c of sidewalkLayout.colliders) world.colliders.push(c);
  new GLTFLoader().load(sidewalkUrl, gltf => {
    gltf.scene.traverse(o => {
      if (!o.isMesh) return;
      o.castShadow = true; o.receiveShadow = true;
      const m = /^aboard_(\d+)_[ab]$/.exec(o.name);
      if (m) {
        // 面の縦横比（約 0.6 : 0.86）に合わせた 128 x 184 の黒板。文字は大きめに中央へ
        const tex = signCanvas(128, 184, '#1e1e1e', ABOARD_TEXT[+m[1]].split('\n'), '#f7f3e6',
          'bold 34px "Noto Sans JP", "Hiragino Sans", sans-serif', 66, 52);
        // 面の UV で文字が 180 度回って見えるため、テクスチャを 180 度戻す（のぼりと同じ理由）
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(1, -1);
        o.material = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7 });
      }
      const n = /^nobori_(\d+)$/.exec(o.name);
      if (n) {
        const [text, color] = NOBORI_TEXT[+n[1]];
        const tex = signCanvas(128, 320, color, [...text], '#fff',
          'bold 44px "Noto Sans JP", "Hiragino Sans", sans-serif', 50, 56);
        // 平面の UV で文字が 180 度回って見えるため、テクスチャを 180 度戻して読める向きにする
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(-1, -1);
        o.material = new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide });
      }
    });
    world.scene.add(gltf.scene);
  }, undefined, err => console.error('歩道の小物の読み込みに失敗', err));
}
