# 止まり方の数の確認（R21）

対象：現在の main（HEAD 1cd709c、通行人 28 人、`WALKER_COUNT = 28`）。
方法：`git archive HEAD` で scratchpad に写しを作り、末尾に `window.__dbg = { state, world, cut, startCutting, player };` を足して `vite build` した一時ビルドで `tools/sim/stall_check.cjs` を回した。リポジトリの `src/main.js` は変えていない。
条件：`--seconds 600 --seeds 1,2,3,4 --json`。二度目の実行（テキスト出力）でも同じ数になった。

## 結果

| seed | 10 s 静止して家に戻された（主） | 止まりすぎ 30 s（参考） | 15 s で家に戻した（参考） | contacts | carriageway | console.error | pageerror |
|---|---|---|---|---|---|---|---|
| 1 | 4 | 0 | 4 | 0 | 0 | 0 | 0 |
| 2 | 3 | 0 | 3 | 0 | 0 | 0 | 0 |
| 3 | 2 | 0 | 2 | 0 | 0 | 0 | 0 |
| 4 | 5 | 0 | 5 | 0 | 0 | 0 | 0 |
| 合計 | 14（平均 3.50） | 0 | 14 | 0 | 0 | 0 | 0 |

- 見出しの 10 秒の数（静止して家に戻された）は合計 14。
- 15 秒で家に戻した数は、どの seed でも 10 秒の数と同じ。
- 二度目の実行（テキスト出力）も、seed 1〜4 で 4 / 3 / 2 / 5、合計 14 で同じ。

## R20 の記録との比較

| 項目 | R20（docs/reference/walkers-r20.md） | R21（今回） |
|---|---|---|
| 10 s 静止して家に戻された（合計） | 19（7 / 6 / 4 / 2） | 14（4 / 3 / 2 / 5） |
| 止まりすぎ 30 s | 0 | 0 |
| contacts | 0 | 0 |
| carriageway | 0 | 0 |
| console.error / pageerror | 0 / 0 | 0 / 0 |

- contacts、carriageway、エラーは一致する。止まりすぎ 30 s も 0 で一致する。
- 10 秒の数は一致しない（19 と 14）。R20 と今回は同じ 28 人の版を測っている（`WALKER_COUNT = 28`）。HEAD から `src/world.js` と `src/people.js` の変更は cdf7081 以降になく、コードの差では説明できない。今回の二度の実行が同じ 14 だったので、ツールの実行のぶれでもない。R20 の測定時のビルドや作業ツリーの差は、確かめていない。

## 判断

現在の main では、静止して家に戻される人は 4 seed 合計 14（平均 3.5）で、R20 の 19 より少ない。30 s の止まりすぎ、contacts、carriageway は 4 seed すべて 0 で、R20 の判断（当たり判定の中へ入る、車道へ入る、止まりすぎの問題はない）は今回も変わらない。エラーは出ていない。ただし、10 秒の数が R20 と合わない理由は今回の作業では分からなかった。R20 の数を根拠に次の判断をする前に、R20 の測定に使った写しを同じ手順で作り直して確かめるのがよい。

## エラー

- stall_check 4 seed（600 秒）：console.error 0、pageerror 0。二度目の実行もエラーなし（標準エラー出力は空）。

## 元の数（scratchpad）

- JSON：`/tmp/claude-0/s/637450660400/scratchpad/r21-stall/stall-r21.json`
- テキスト出力（二度目）：`/tmp/claude-0/s/637450660400/scratchpad/r21-stall/stall-r21-rerun.txt`
- 一時ビルド：`/tmp/claude-0/s/637450660400/scratchpad/r21-stall/dist/index.html`
