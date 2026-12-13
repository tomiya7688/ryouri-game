# 料理ゲーム（試作）

3D 一人称・店主兼シェフとして高級料理店を営むブラウザゲーム。
仕様は [docs/game-design.md](docs/game-design.md) を参照。

## 起動

```bash
npm install
npm run dev      # 開発サーバー（ブラウザで表示されたURLを開く）
npm run build    # 本番ビルド（dist/）
```

## 操作

| キー | 操作 |
|---|---|
| W A S D | 移動 |
| マウス | 視点（画面クリックで操作開始、Esc で解除） |
| E | 近くの対象を操作（コンロ・電話・注文ボード・PC・裏手の直売台・車・畑） |
| I | 持ち物 |
| T | 30分待つ |
| Esc | 開いているメニューを閉じる |

## 構成

- `src/config.js` … 数値・ルールの調整（時間、価格、評判、kcal 許容範囲など）
- `src/data/` … 料理・食材（通販）・作物のデータ
- `src/game/state.js` … 時間、注文、調理、直売、提供のルール
- `src/game/farm.js` … 畑（水分・養分・雑草・健康・害虫・天気）
- `src/world.js` … 3D の店・街・畑・人（見た目はランダム生成）
- `src/ui.js` … 画面表示（HUD・操作パネル）
- `src/main.js` … 入力と毎フレームの処理
