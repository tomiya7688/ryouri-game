# A 型看板（A-board）の文字の余白 確認（R20）

対象：`src/buildings3d.js` の `loadSidewalkProps` 内、`signCanvas(128, 184, '#1e1e1e', ..., 'bold 34px ...', 66, 52)`。

## 方法

- HEAD（`286fd99`）を scratchpad に `git archive` で展開し、`src/main.js` の末尾に `window.__dbg = { state, world, cut, startCutting, player };` を追加した複製だけをビルドした（リポジトリの作業ツリーは変更していない）。
- Playwright（chromium、引数 `--use-gl=swiftshader --enable-unsafe-swiftshader --no-sandbox`、ビューポート 1024x576）。`requestAnimationFrame` を空に差し替えてゲームループを止め、`world.camera` を看板の面の法線方向に置いて、描画と `toDataURL` を同じ evaluate の中で行った。
- 余白は、看板のテクスチャ（キャンバス）の画素を読み、文字（明るい画素）の外接範囲をキャンバスの端から測った。

## 結果

看板は 4 メッシュ（`aboard_0_a`、`aboard_0_b`、`aboard_1_a`、`aboard_1_b`）。両面とも同じテクスチャ。

| 看板 | 文字 | 左 | 右 | 上 | 下 | 文字の幅 x 高さ | 1行目の行 | 2行目の行 |
|---|---|---|---|---|---|---|---|---|
| aboard_0 | 本日 / 特売 | 29 px | 32 px | 46 px | 52 px | 67 x 86 | 46–79 | 98–131 |
| aboard_1 | 鮮魚 / 入荷 | 30 px | 30 px | 47 px | 51 px | 68 x 86 | 47–79 | 98–132 |

キャンバスは 128 x 184 px。余白の割合は、左 約 23%、右 約 23–25%、上 約 25%、下 約 28%。

**判定：はみ出し（クリップ）なし。収まっている。** 文字の最も近い端でも約 29 px（キャンバス幅の約 23%）空いている。行の間隔は約 18 px。近景の描画（`aboard_0_a-pos-close.png`、`aboard_1_a-pos-close.png`）でも、文字は黒い面の中央に余裕を持って見え、端に寄っていない。

注：余白の数字はキャンバスの端からの値。看板の枠（ベージュの縁）がキャンバスの外か内かは、この確認では切り分けていない。見た目では文字は黒い面の内側に十分に収まっている。

## 数値の提案

現状の数値（`34px` 、基準線 `66`、行間 `52`）のままでよい。変更は不要。

## 画像

- 看板のキャンバス（テクスチャ）: `/tmp/claude-0/s/637450660400/scratchpad/r20-aboard/canvas-aboard_0_a.png`、`/tmp/claude-0/s/637450660400/scratchpad/r20-aboard/canvas-aboard_1_a.png`
- 近景（正面）: `/tmp/claude-0/s/637450660400/scratchpad/r20-aboard/aboard_0_a-pos-close.png`、`/tmp/claude-0/s/637450660400/scratchpad/r20-aboard/aboard_1_a-pos-close.png`
- 近景（裏面）: `/tmp/claude-0/s/637450660400/scratchpad/r20-aboard/aboard_0_a-neg-close.png`、`/tmp/claude-0/s/637450660400/scratchpad/r20-aboard/aboard_1_a-neg-close.png`
- 遠景: `/tmp/claude-0/s/637450660400/scratchpad/r20-aboard/aboard_0_a-pos-wide.png`、`/tmp/claude-0/s/637450660400/scratchpad/r20-aboard/aboard_1_a-pos-wide.png`
- 測定値（JSON）: `/tmp/claude-0/s/637450660400/scratchpad/r20-aboard/measure.json`

## エラー

- ページ例外（pageerror）はなし。
- コンソールの警告のみ：`THREE.BufferGeometry.toNonIndexed(): BufferGeometry is already non-indexed.`（42 件）、GL ドライバの `ReadPixels` 警告（4 件）。いずれもこの確認の判定には関係しない。
- 撮影の手順や結果を、リポジトリ内に残したものはない（撮影は scratchpad に置いた）。
