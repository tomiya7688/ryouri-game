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
// 発光は全部の店ではなく、店の位置から決まる約 3 軒に 1 軒だけ（Math.random は使わない）。
const INTERIOR_GLOW = [0.42, 0.27, 0.12];

// 店の位置（x0, z0）から決まる、0 以上 1 未満の値。同じ位置なら毎回同じ値になる。
function posHash(x, z) {
  let h = Math.imul(Math.round(x * 100) | 0, 374761393) ^ Math.imul(Math.round(z * 100) | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
// 位置の値が小さい順に並べ、先頭の約 3 分の 1 を明かりのある店にする（店の数に対して割合が正確になる）
const LIT_SHOPS = new Set(
  layout.map((b, i) => [posHash(b.x0, b.z0), i])
    .sort((p, q) => p[0] - q[0])
    .slice(0, Math.round(layout.length / 3))
    .map(p => p[1]));
function isLitShop(i) { return LIT_SHOPS.has(i); }

// ガラスの面に、上が明るく下が暗い反射の濃淡を頂点色で付ける（形は変えない）。
// 頂点色を持たない glass にも付け、glass_vc は元の頂点色に掛ける。
const GLASS_SHADE_BOTTOM = 0.72;
const GLASS_SHADE_TOP = 1.22;
function addGlassGradient(mesh) {
  const geo = mesh.geometry;
  const pos = geo.attributes.position;
  const old = geo.attributes.color;
  geo.computeBoundingBox();
  const { min, max } = geo.boundingBox;
  const span = Math.max(max.y - min.y, 1e-6);
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const t = (pos.getY(i) - min.y) / span;
    const k = GLASS_SHADE_BOTTOM + (GLASS_SHADE_TOP - GLASS_SHADE_BOTTOM) * t;
    col[i * 3] = (old ? old.getX(i) : 1) * k;
    col[i * 3 + 1] = (old ? old.getY(i) : 1) * k;
    col[i * 3 + 2] = (old ? old.getZ(i) : 1) * k;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  // 材質は面ごとに複製して、頂点色を使う（他の面の材質には効かない）
  mesh.material = mesh.material.clone();
  mesh.material.vertexColors = true;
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
      if (o.material?.name === 'glass' || o.material?.name === 'glass_vc') addGlassGradient(o);
      const m = /^b(\d+)_interior$/.exec(o.name);
      if (m && layout[+m[1]] && isLitShop(+m[1])) {
        // 材質は店ごとに共有されているので、複製してから発光だけ変える（他の材質には効かない）
        o.material = o.material.clone();
        o.material.emissive.setRGB(...INTERIOR_GLOW);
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
