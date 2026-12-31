// 既存の src/config.js と src/data/*.js を Godot / Roblox 共通の shared/data/*.json に書き出す。
// 使い方: node tools/export_shared_data.mjs

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONFIG } from '../src/config.js';
import { CROPS } from '../src/data/crops.js';
import { INGREDIENTS, FERTILIZERS } from '../src/data/ingredients.js';
import { DISHES } from '../src/data/dishes.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.resolve(__dirname, '..', 'shared', 'data');
const godotDir = path.resolve(__dirname, '..', 'godot', 'data');
fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(godotDir, { recursive: true });

const files = {
  'config.json': CONFIG,
  'crops.json': CROPS,
  'ingredients.json': INGREDIENTS,
  'fertilizers.json': FERTILIZERS,
  'dishes.json': DISHES,
};

for (const [name, data] of Object.entries(files)) {
  const json = JSON.stringify(data, null, 2) + '\n';
  for (const dir of [outDir, godotDir]) {
    const fullPath = path.join(dir, name);
    fs.writeFileSync(fullPath, json, 'utf8');
    console.log(`exported ${path.relative(path.resolve(__dirname, '..'), fullPath)}`);
  }
}
