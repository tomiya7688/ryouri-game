# 開発の共通手順（ツール非依存）

この文書は、`ryouri-game` の開発で **人間・各種AIエージェント共通** で守るルールです。
特定ツール（Claude / Codex など）固有のルールはそれぞれの専用ディレクトリに閉じ込めます。

- Claude 固有ルール: [CLAUDE.md](../CLAUDE.md) / [.claude/workflow.md](../.claude/workflow.md)
- Codex 固有ルール: [AGENTS.md](../AGENTS.md) / [.codex/workflow.md](../.codex/workflow.md)

## 1. ブランチ運用（常に最新を維持）

- `local/main` と `origin/main` が **常に最新・同一** になるように運用する。
- 作業を始める前に `git fetch --all --prune` と `main` の同期状態を確認する。
- 並列作業や隔離作業を使う場合、同じファイルを複数作業で同時編集しないよう **所有ファイル** を分ける。
- 統合後はビルドと必要な検証を通し、速やかに `main` へ反映して `origin/main` へ push する。

## 2. 効率的な開発の進め方

- **独立した作業はまとめて並列・バッチ実行する**（調査・読み取り・独立ファイルの編集・検証）。
- 共有ファイル（例: `src/world.js`, `src/game/state.js`, `src/ui.js`）を触る変更は競合しないよう順序を管理する。
- 未決定事項で止まらない。最も妥当な案で進め、[docs/decisions.md](decisions.md) の表に 1 行で記録する。
- 仕様や優先度の変化に合わせ、手順・スクリプト・設計ドキュメントをその都度簡潔に保つ。

## 3. 禁止事項

- 撮影用・デバッグ用の `window.__dbg` を `src/main.js` に残さない。
- 一時的なスクリーンショットや作業メモをリポジトリ直下や `docs/` に散らかさない（一時領域に置く）。
- 確認していないことを「直った」「完了」と書かない。実行した検証結果（事実）だけを書く。

## 4. 検証の手順（完了の条件）

変更内容に応じて以下を実行し、結果を確認する。

### 4.0 Godot 版（`godot/`）の完了条件

- `GODOT=<Godot 4.4 の実行ファイル> tools/godot/check_godot.sh` が OK（解析エラー 0、起動時の ERROR 0、1 日の試験 `godot/tests/play_day_test.gd` が RESULT: OK）。
- 機能を足したら、試験に項目を 1 つ以上足す。試験を弱めて通さない。
- 以下の §4.1〜§4.4 は、Three.js 版（ルート直下の `src/`）に触ったときだけ行う。

1. **ビルド**（Three.js 版に触ったとき）: `npm run build` がエラーなく通る
2. **デバッグ混入チェック**: `src/main.js` に `__dbg` が残っていない（0 件）
3. **ロジック・経済の確認**（ゲームロジックやデータを触った場合）:
   - `node tools/sim/economy_check.mjs` を実行して破綻や異常値がないことを確認
4. **見た目・歩行の確認**（3D・描画・歩行を触った場合、Playwright 利用可能環境）:
   - 一時複製ビルドに `window.__dbg = { state, world, cut, startCutting, player };` を追加してビルド
   - Playwright（`--use-gl=swiftshader --enable-unsafe-swiftshader --no-sandbox`）で `index.html` を開き、撮影・確認（`console.error` / `pageerror` が 0 件）
   - 歩行変更時は `node tools/sim/stall_check.cjs <dbgビルド>` を実行

### デバッグ撮影の手順（必要な場合）

1. `src/main.js` のバックアップを一時フォルダへ取る
2. 末尾に `window.__dbg = { state, world, cut, startCutting, player };` を追加
3. `npx vite build --outDir <一時フォルダ>/dbgdist --emptyOutDir`
4. `src/main.js` を必ず元に戻す（`git diff src/main.js` で確認）
5. Playwright で撮影し、画像を実際に確認する

## 5. 統合の手順

1. 変更ファイルと差分を確認する（`git diff --stat`）
2. 必要な検証（上記 §4）を通す
3. `main` に統合し、`origin/main` へ push する
4. 実装が進んだら [docs/game-design.md](game-design.md) の実装状況の表を更新する
