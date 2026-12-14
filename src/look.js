// 見た目の仕上げ：接地の影（コンタクトシャドウ）、壁の汚れ（グライム）、日焼けした庇。
// 建物の配置は street_layout.json、小物の当たり判定は street_props / street_sidewalk の箱を使う。
// 影と光の設定は world.js 側（ここでは扱わない）。
import * as THREE from 'three';
import layout from './assets/models/street_layout.json';
import propsLayout from './assets/models/street_props.json';
import sidewalkLayout from './assets/models/street_sidewalk.json';

const FLOOR_H = 3.1;            // build_street.py と同じ：1 階も 2 階以上も 3.1 m ごと
const DECAL_Y = 0.06;           // 歩道（y=0.03）の少し上
const GRIME_GAP = 0.02;         // 壁の 2 cm 手前

function canvas(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 8;
  return t;
}

// 中心が濃く、縁へ向かって消える黒の円（接地の影）
function contactTex() {
  return canvas(128, 128, g => {
    const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grd.addColorStop(0, 'rgba(0,0,0,0.7)');
    grd.addColorStop(0.5, 'rgba(0,0,0,0.32)');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
  });
}

// 壁の汚れ：上（屋根の下）と下（地面近く）が濃く、中ほどは薄い。縦の雨筋を少し入れる。
// 黒の透明度だけで、乗算のように暗くする。
function grimeTex() {
  return canvas(64, 256, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0, 'rgba(0,0,0,0.42)');
    grd.addColorStop(0.1, 'rgba(0,0,0,0.12)');
    grd.addColorStop(0.7, 'rgba(0,0,0,0.04)');
    grd.addColorStop(1, 'rgba(0,0,0,0.3)');
    g.fillStyle = grd;
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 24; i++) {
      const x = Math.random() * w, len = h * (0.3 + Math.random() * 0.6);
      const sg = g.createLinearGradient(0, 0, 0, len);
      const a = 0.05 + Math.random() * 0.07;
      sg.addColorStop(0, `rgba(0,0,0,${a})`);
      sg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = sg;
      g.fillRect(x, 0, 1 + Math.random() * 2.5, len);
    }
  });
}

// 日焼けした庇：彩度を約 20% 落とす（色を灰色へ 20% 寄せる）。
// 色ではなく縞のテクスチャを使う庇は、白い色に 0.85 の灰色を掛けて暗く・くすませる。
const SUN_FADE = 0.2;
function fadeAwnings(scene) {
  const done = new Set();
  scene.traverse(o => {
    if (!o.isMesh || !o.geometry?.parameters) return;
    const p = o.geometry.parameters;
    // 店舗の庇（districts.js）：薄い箱 0.08 高さ・奥行き 1.2
    const isStoreAwning = Math.abs(p.height - 0.08) < 1e-6 && Math.abs(p.depth - 1.2) < 1e-6;
    // 店の前の縞の庇（shopfront.js）：幅 12.8、高さ 0.2、奥行き 0.85
    const isShopAwning = Math.abs(p.height - 0.2) < 1e-6 && Math.abs(p.depth - 0.85) < 1e-6 && Math.abs(p.width - 12.8) < 1e-6;
    if (!isStoreAwning && !isShopAwning) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (!m || !m.color || done.has(m)) continue;
      done.add(m);
      if (m.map) {
        m.color.setScalar(0.85);
      } else {
        const l = 0.2126 * m.color.r + 0.7152 * m.color.g + 0.0722 * m.color.b;
        m.color.lerp(new THREE.Color(l, l, l), SUN_FADE);
      }
    }
  });
}

// 建物の根元の接地の影：正面の帯と、両端の帯（隣と接している側は省く）
function addBuildingContacts(scene, mat) {
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.rotateX(-Math.PI / 2);
  const put = (x, z, sx, sz) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, DECAL_Y, z);
    m.scale.set(sx, 1, sz);
    scene.add(m);
  };
  for (const b of layout) {
    const s = b.front === '+z' ? 1 : -1;
    const zf = b.front === '+z' ? b.z0 + b.d : b.z0;
    put(b.x0 + b.w / 2, zf + s * 0.35, b.w * 1.02, 1.3);
    const touchesLeft = layout.some(o => o !== b && Math.abs(o.x0 + o.w - b.x0) < 0.05);
    const touchesRight = layout.some(o => o !== b && Math.abs(o.x0 - (b.x0 + b.w)) < 0.05);
    if (!touchesLeft) put(b.x0 - 0.1, b.z0 + b.d / 2, 1.2, b.d * 0.9);
    if (!touchesRight) put(b.x0 + b.w + 0.1, b.z0 + b.d / 2, 1.2, b.d * 0.9);
  }
}

// 小物（箱・植木鉢・ゴミ箱・自転車）の下の接地の影
function addPropContacts(scene, mat, colliders) {
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.rotateX(-Math.PI / 2);
  for (const c of colliders) {
    const cx = (c.minX + c.maxX) / 2, cz = (c.minZ + c.maxZ) / 2;
    const w = c.maxX - c.minX, d = c.maxZ - c.minZ;
    const m = new THREE.Mesh(geo, mat);
    m.position.set(cx, DECAL_Y, cz);
    m.scale.set(w * 2.4, 1, d * 2.4);
    scene.add(m);
  }
}

// 壁の汚れ。北側の列（front +z）は z0+d の面、南側の列（front -z）は z0 の面に、2 cm 手前に貼る。
function addGrime(scene, tex) {
  const mat = new THREE.MeshBasicMaterial({
    color: 0x000000, map: tex, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  for (const b of layout) {
    const h = b.floors * FLOOR_H;
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(b.w - 0.2, h), mat);
    const s = b.front === '+z' ? 1 : -1;
    const zf = b.front === '+z' ? b.z0 + b.d : b.z0;
    plane.position.set(b.x0 + b.w / 2, h / 2, zf + s * GRIME_GAP);
    if (s < 0) plane.rotation.y = Math.PI;
    scene.add(plane);
  }
}

// 見た目の仕上げを一度に入れる（World の構築の最後に 1 回呼ぶ）
export function applyLook(world) {
  const scene = world.scene;
  const contact = new THREE.MeshBasicMaterial({
    color: 0x000000, map: contactTex(), transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  });
  addBuildingContacts(scene, contact);
  addPropContacts(scene, contact, [...propsLayout.colliders, ...sidewalkLayout.colliders]);
  addGrime(scene, grimeTex());
  fadeAwnings(scene);
}
