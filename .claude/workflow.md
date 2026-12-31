# Claude 固有の作業ルール

このファイルは **Claude Code 専用** のルールを閉じ込める場所です。
共通の開発・検証手順は [docs/workflow.md](../docs/workflow.md) に従います。

## 役割とモデル

- 進行役（メインの Claude）は、作業を分けてサブエージェントに渡し、結果を確認して統合する。
- サブエージェントのモデルは **haiku を既定** にする。
- **sonnet は次の場合だけ使う**：
  - 複数の系（物理、データ構造、描画）にまたがる非常に複雑な設計
  - 仕様の解釈が割れていて、判断を誤ると作り直しになる場面
  - 使うときは理由を進行役の報告に書く。
- 各エージェントは `isolation: worktree` で別の作業ツリーを使い、**所有するファイルを明記**して渡す。
- エージェントは `main` に直接 push しない。統合は進行役が行う。

## 並列数と使用割合（Claude 専用検査）

- 並列で進める作業の目安は **8つ**（超えてもよい）。少なすぎるほうが問題。
- 使用割合は、起動したサブエージェントの数に対して **sonnet 4%、opus 1%** を厳密に守る（haiku 95% は目安）。
- サブエージェントを出す前に：
  1. 作業の計画を `tools/workflow/round.json` に書く（作業名、モデル、担当ファイル）
  2. `python3 tools/workflow/check_round.py tools/workflow/round.json` を実行する（8つ未満は `shortfall_reason` が必要）
  3. OK になるまでサブエージェントを出さない
- 起動したら必ず `python3 tools/workflow/record_launch.py <モデル> <起動数>` で台帳（`tools/workflow/agent_ledger.json`）に記録する。

## エージェントへの指示に含めること

1. 目的と参照すべき仕様（`docs/game-design.md` の章）
2. 所有するファイルの一覧と、触ってはいけないファイル
3. 実行コマンド（Blender、ビルド、デバッグ用の撮影手順）
4. 検証の手順（`docs/workflow.md` §4）
5. コミットメッセージと、末尾の attribution 2行
6. 報告の形式（コミットSHA、ブランチ、ビルド結果、残った問題を15行以内）

## コミット時の attribution（Claude 専用）

```
Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01XBdQUHqirsgwTtaJ3gcFDh
```

モデル名はコミットメッセージやリポジトリの成果物に書かない（上記 2 行を除く）。
PR はユーザーが頼んだときだけ作る。
