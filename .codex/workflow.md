# Codex 固有の作業ルール

このファイルは **Codex 専用** のルールを閉じ込める場所です。
共通の開発・検証・ブランチ手順は [docs/workflow.md](../docs/workflow.md) に従います。

## 運用方針

- Claude 専用のルール・仕組み（`haiku`/`sonnet`/`opus` のモデル割合制限、`tools/workflow/agent_ledger.json`、`record_launch.py`、`check_round.py`、`round.json`、Claude 用 attribution 行）は **適用しない**。
- 作業は `main` を基準に進め、統合後に `local/main` と `origin/main` が常に最新・同一になるよう push する。
- 独立した作業は並列またはバッチで効率的に進める。同じファイルを触る変更は競合を避けて順番に処理する。
- 未決定事項は止まらず最善案で判断し、[docs/decisions.md](../docs/decisions.md) の表に 1 行で記録する。
- 完了前に `docs/workflow.md` §4 の検証（ビルド、`__dbg` 混入なし、関連シミュ／撮影確認）を実行する。
