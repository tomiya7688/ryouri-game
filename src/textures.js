// 街の質感の PNG（tools/make_textures.py で作る）を読み込む。
// vite のビルドで画像は1つの HTML に埋め込まれるので、ファイルを開くだけで動く。
import * as THREE from 'three';
import asphaltUrl from './assets/tex/asphalt.png';
import pavingUrl from './assets/tex/paving.png';
import tactileUrl from './assets/tex/tactile.png';
import roofUrl from './assets/tex/roof_tile.png';
import plasterUrl from './assets/tex/plaster.png';

const loader = new THREE.TextureLoader();

// 繰り返す質感。rep は [横の繰り返し回数, 縦の繰り返し回数]
function loadTex(url, rep = [1, 1]) {
  const t = loader.load(url);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rep[0], rep[1]);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export const asphalt = rep => loadTex(asphaltUrl, rep);
export const paving = rep => loadTex(pavingUrl, rep);
export const tactile = rep => loadTex(tactileUrl, rep);
export const roofTile = rep => loadTex(roofUrl, rep);
export const plaster = rep => loadTex(plasterUrl, rep);
