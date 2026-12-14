// 商店街の建物（Blender で作った GLB）を読み込む。
// 作り方は tools/blender/build_street.py。当たり判定は layout の箱をそのまま使う。
// 看板の文字は、Blender では描けないので、ここで fascia（看板帯）に貼る。
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import glbUrl from './assets/models/street_buildings.glb';
import layout from './assets/models/street_layout.json';
import propsUrl from './assets/models/street_props.glb';
import propsLayout from './assets/models/street_props.json';
import sidewalkUrl from './assets/models/street_sidewalk.glb';
import sidewalkLayout from './assets/models/street_sidewalk.json';

const hex = rgb => `#${rgb.map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('')}`;

// 1 階の高さ（build_street.py の GROUND と同じ）
const GROUND = 3.1;

// 看板の文字（白抜き）の板。fascia は x0+0.15..x0+w-0.15、高さ GROUND+0.1..GROUND+0.7
function signPlane(b) {
  const ground = GROUND;
  const c = document.createElement('canvas');
  c.width = 512; c.height = 96;
  const g = c.getContext('2d');
  g.fillStyle = hex(b.signColor);
  g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 4;
  g.strokeRect(6, 6, c.width - 12, c.height - 12);
  g.fillStyle = '#ffffff';
  g.font = 'bold 60px "Noto Sans JP", "Hiragino Sans", sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(b.sign, c.width / 2, c.height / 2 + 4);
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

export function loadStreetBuildings(world) {
  for (const b of layout) {
    world.colliders.push({ minX: b.x0, maxX: b.x0 + b.w, minZ: b.z0, maxZ: b.z0 + b.d });
  }
  new GLTFLoader().load(glbUrl, gltf => {
    gltf.scene.traverse(o => {
      if (!o.isMesh) return;
      o.castShadow = true; o.receiveShadow = true;
      // 頂点色（Blender の 'Col' が COLOR_0 になっている）に、足元・軒下・雨だれの汚れが入っている。基準色に掛ける
      if (o.geometry.attributes.color) o.material.vertexColors = true;
    });
    world.scene.add(gltf.scene);
    for (const b of layout) world.scene.add(signPlane(b));
  }, undefined, err => console.error('建物の読み込みに失敗', err));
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
