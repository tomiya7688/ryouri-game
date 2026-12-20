"""サブエージェントを出す前の検査（必ず実行する）。

使い方: python3 tools/workflow/check_round.py tools/workflow/round.json

検査内容:
- 作業（tasks）が 8 つ以上あること（目安 8。下回るなら "shortfall_reason" に理由を書く）。
- 担当ファイルが重なる作業がないこと（重なるものは順番に出す）。
- 各作業のモデルが haiku であること（sonnet は "sonnet_reason" が必要）。
- 作業名が重複しないこと。

終了コード 0 = 出してよい。1 = 出す前に計画を直す。
"""
import json
import sys

TARGET = 8


def main(path):
    with open(path, encoding="utf-8") as f:
        plan = json.load(f)
    tasks = plan.get("tasks", [])
    errors = []

    names = [t.get("name", "") for t in tasks]
    if len(set(names)) != len(names):
        errors.append("作業名が重複しています")

    if len(tasks) < TARGET and not plan.get("shortfall_reason"):
        errors.append(
            f"作業が {len(tasks)} つです。目安は {TARGET} つです。"
            "足りない理由を shortfall_reason に書くか、作業を足してください"
        )

    owner = {}
    for t in tasks:
        model = t.get("model", "")
        if model != "haiku" and not t.get("sonnet_reason"):
            errors.append(f"{t.get('name')}: モデルが haiku ではありません（sonnet_reason が必要）")
        if not t.get("files"):
            errors.append(f"{t.get('name')}: 担当ファイルが書かれていません")
        for p in t.get("files", []):
            if p in owner:
                errors.append(f"担当ファイルが重なっています: {p}（{owner[p]} と {t.get('name')}）")
            else:
                owner[p] = t.get("name")

    if errors:
        print("NG: 出す前に計画を直してください")
        for e in errors:
            print(" -", e)
        return 1
    print(f"OK: {len(tasks)} 作業。担当ファイルの重なりはありません。全部まとめて出してください。")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
