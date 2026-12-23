# 止まりの確認（R14）

対象: `origin/main` `562e455`（`src/` は `66bd6bb` と同一。差分は `tools/workflow/` だけ）

## 結果（3 seed、各 3600 s）

| 項目 | 値 |
|---|---|
| 止まりすぎ（30 s 以上、0.2 m 以内で静止・見えている通行人）| **合計 0**（seed 1: 0 / seed 2: 0 / seed 3: 0） |
| 15 秒で家に戻した回数（参考、動きとして集計）| 19 / 8 / 13（合計 40、平均 13.33） |
| contacts（当たり判定から 0.3 m 以内に入った回数）| 0 / 0 / 0 |
| carriageway（車道の帯へ入った回数）| 0 / 0 / 0 |
| console.error | 0 / 0 / 0 |
| pageerror | 0 / 0 / 0 |

- 止まりすぎ 0 は、通行人が 15 s で家に戻されるため、30 s の止まりに届く前に消えるという仕組みの結果と読める。15 s の戻しが 40 回あったことは、止まりは起きていて、それが 30 s に達する前に処理されたことを示す。
- contacts と carriageway が 0 なのは、この 3 seed では当たりも車道への侵入も起きなかったという意味。

## 実行したコマンド

```
# 1. origin/main を scratch に展開し、window.__dbg を末尾に足す（リポジトリは変えない）
git archive origin/main | tar -x -C /tmp/claude-0/s/637450660400/scratchpad/r14-stall/proj
printf '\nwindow.__dbg = { state, world, cut, startCutting, player };\n' >> src/main.js
npm ci --no-audit --no-fund
npx vite build --outDir /tmp/claude-0/s/637450660400/scratchpad/r14-stall/dist --emptyOutDir

# 2. 止まりの確認
PLAYWRIGHT_MODULE=/opt/node-tools/node_modules/playwright \
  node tools/sim/stall_check.cjs /tmp/claude-0/s/637450660400/scratchpad/r14-stall/dist/index.html \
  --seconds 3600 --seeds 1,2,3 --json
```

JSON の出力は scratchpad の `/tmp/claude-0/s/637450660400/scratchpad/r14-stall/run.json` にある。

## 注意

- 3 seed の実行は信号であって、証明ではない。seed を増やした結果ではない。
- 止まりすぎは「見えている」通行人だけを数える。15 s で隠される通行人は、30 s に届かないため数えられない。
- この結果は、ゲームの描画を止め、`Math.random` を seed で固定した条件のもの。実際のプレイとは条件が違う。
