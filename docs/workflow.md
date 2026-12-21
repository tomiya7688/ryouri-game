# 開発の作業手順（必ず守る）

この文書は作業の規則です。口頭の指示より優先して、ここに書いた手順を守ります。

## 1. 役割とモデル

- 進行役（メインの Claude）は、作業を分けて、サブエージェントに渡し、結果を確認して統合します。
- サブエージェントのモデルは **haiku を既定** にします。
- **sonnet は次の場合だけ使います**：
  - 複数の系（物理、データ構造、描画）にまたがる非常に複雑な設計
  - 仕様の解釈が割れていて、判断を誤ると作り直しになる場面
  それ以外では sonnet を使いません。使うときは理由を進行役の報告に書きます。

## 2. 作業の分け方

- 1つのサブエージェントは、**所有するファイルを明記** して渡します。所有外のファイルは編集しません。
- 2つ以上のエージェントが同じファイルを触る場合は、同時に走らせません。
- 共有ファイル（例：`src/world.js`）への変更は、1行のフックだけにして、他の作業と衝突させません。
- 各エージェントは `isolation: worktree` で別の作業ツリーを使います。

## 3. エージェントへの指示に必ず含めること

1. 目的と、参照すべき仕様（`docs/game-design.md` の章）
2. 所有するファイルの一覧と、触ってはいけないファイル
3. 実行コマンド（Blender、ビルド、デバッグ用の撮影手順）
4. 検証の手順（後述）
5. コミットメッセージと、末尾の attribution 2行
6. 報告の形式（コミットSHA、ブランチ、ビルド結果、残った問題を15行以内）

## 4. 禁止事項

- エージェントが `main` に直接 push すること
- PR を作ること（ユーザーが頼んだときだけ）
- 撮影用の `window.__dbg` を `src/main.js` に残すこと
- 撮影やメモを、リポジトリ内（ルートや docs）に置くこと。作業用の一時ファイルは scratchpad に置く
- 「直った」と書くこと。確認した事実だけを書く

## 5. 検証の手順（完了の条件）

コミット前に、次の全部を確認します。1つでも欠けたら完了と言いません。

1. `npx vite build` が通る
2. デバッグ用の撮影をする（手順は下記）
3. 撮影した画像を実際に見て、見た目の要点を言葉にする
4. ページのエラーがない
5. `grep -c __dbg src/main.js` が 0 である

### デバッグ撮影の手順

1. `cp src/main.js <scratchpad>/main.before-dbg.js`
2. `src/main.js` の末尾に `window.__dbg = { state, world, cut, startCutting, player };` を追加
3. `npx vite build --outDir <scratchpad>/dbgdist --emptyOutDir`
4. `cp <scratchpad>/main.before-dbg.js src/main.js` で戻す
5. Playwright（`require('playwright')`、引数 `--use-gl=swiftshader --enable-unsafe-swiftshader --no-sandbox`）で `file://<絶対パス>/dbgdist/index.html` を開く
6. `#start` をクリックし、`__dbg.player.x/z/yaw/pitch` と `__dbg.state.now = 720` を設定して撮る
7. 撮影は scratchpad に保存する

## 6. 統合の手順（進行役が行う）

1. 完了したエージェントのブランチを確認する（コミットSHA、変更ファイル）
2. 所有外のファイルを触っていないことを `git diff --stat` で確かめる
3. 作業ブランチに取り込み（cherry-pick または merge）、ビルドを再実行する
4. 撮影して、見た目を確認する
5. 作業ブランチと `main` の両方に push する
6. `docs/game-design.md` の実装状況の表を更新する

## 7. コミットの形式

コミットメッセージの末尾に次の2行を付けます。

```
Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01XBdQUHqirsgwTtaJ3gcFDh
```

モデル名は、コミットメッセージやリポジトリの成果物に書きません（この2行の attribution を除く）。

## 並列数（目安）
### 使用割合（必ず守る）

- 割合は、起動したサブエージェントの数に対して数える。sonnet は 4%、opus は 1% が上限で、厳密に守る。haiku 95% は目安。
- `tools/workflow/check_round.py` が、台帳の累計と今回の計画を合わせて割合を見る。sonnet と opus が上限を超えると NG になる。haiku は超えても注意を出すだけ。
- sonnet と opus は、この割合の中で、非常に複雑な設計や判断が必要なときだけ使う。割合の上限に収まらないときは使えない。
- 起動したら、必ず `python3 tools/workflow/record_launch.py <モデル> <起動数>` で台帳に記録する。記録は起動した後に行う。

### 出す前の検査（必須）

1. 作業の計画を `tools/workflow/round.json` に書く（作業名、モデル、担当ファイル）。
2. `python3 tools/workflow/check_round.py tools/workflow/round.json` を実行する。
3. 結果が NG なら、計画を直す。OK になるまでサブエージェントを出さない。
4. OK の計画の作業を、そろえて全部出す（1つずつ小出しにしない）。

目安の8つに足りない場合は、`shortfall_reason` に理由を書く。理由なしで少なく出すのは規則違反。


- 並列で進める作業の目安は **8つ**。目安なので、超えてもよい。
- 少なすぎるほうが問題。並列の数を絞って作業を遅らせない。
- 担当ファイルが重なる作業だけ、並列にせず順番に出す。
- 1つの作業は、1つのサブエージェント（haiku、`isolation: worktree`）が担当する。
- 終わった作業は、まとめて取り込み（cherry-pick、ビルド、撮影、push）する。取り込みを待って次を止めない。

## 未決定の扱い（必ず守る）

- 未決定の点は、担当の Claude が一番よいと判断した案で決め、`docs/decisions.md` に 1 行で記録する。
- 決定を待つための保留（「決定が必要」「ユーザーの判断待ち」）は作らない。
