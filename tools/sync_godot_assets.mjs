// shared/data/*.json と src/assets/models/*.glb/*.json を godot/ に同期コピーする。
// 使い方:
//   node tools/sync_godot_assets.mjs           # データと GLB モデルを両方同期
//   node tools/sync_godot_assets.mjs --data    # shared/data/*.json のみ同期
//   node tools/sync_godot_assets.mjs --models  # GLB モデルのみ同期

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const dataOnly = args.includes('--data');
const modelsOnly = args.includes('--models');
const syncData = !modelsOnly;
const syncModels = !dataOnly;

function copyDirFiles(srcDir, dstDir, filterFn) {
  if (!fs.existsSync(srcDir)) {
    console.warn(`skip missing dir: ${path.relative(root, srcDir)}`);
    return 0;
  }
  fs.mkdirSync(dstDir, { recursive: true });
  let count = 0;
  for (const name of fs.readdirSync(srcDir)) {
    if (!filterFn(name)) continue;
    const src = path.join(srcDir, name);
    const dst = path.join(dstDir, name);
    fs.copyFileSync(src, dst);
    const mb = (fs.statSync(dst).size / (1024 * 1024)).toFixed(2);
    console.log(`synced ${path.relative(root, dst)} (${mb} MB)`);
    count++;
  }
  return count;
}

let total = 0;
if (syncData) {
  total += copyDirFiles(
    path.join(root, 'shared', 'data'),
    path.join(root, 'godot', 'data'),
    (n) => n.endsWith('.json'),
  );
}
if (syncModels) {
  total += copyDirFiles(
    path.join(root, 'src', 'assets', 'models'),
    path.join(root, 'godot', 'models'),
    (n) => n.endsWith('.glb') || n.endsWith('.json'),
  );
}
console.log(`done: ${total} file(s) synced.`);
