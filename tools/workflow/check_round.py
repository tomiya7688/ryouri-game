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
import os
import sys

TARGET = 8
# 使用割合の上限（全サブエージェント起動数に対する割合）
LIMITS = {"haiku": 0.95, "sonnet": 0.04, "opus": 0.01}
LEDGER = os.path.join(os.path.dirname(os.path.abspath(__file__)), "agent_ledger.json")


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

    # 使用割合の確認（台帳の累計 + この計画）
    with open(LEDGER, encoding="utf-8") as f:
        ledger = json.load(f)
    counts = dict(ledger.get("counts", {}))
    for t in tasks:
        m = t.get("model", "")
        counts[m] = counts.get(m, 0) + 1
    total = sum(counts.values())
    warnings = []
    for m, limit in LIMITS.items():
        share = counts.get(m, 0) / total
        if share > limit:
            msg = f"{m} の割合が上限を超えます（{counts.get(m,0)}/{total} = {share:.1%}、上限 {limit:.0%}）"
            # sonnet と opus は厳密に止める。haiku は、残りを埋めるために別モデルを使わせないため警告のみ。
            if m == "haiku":
                warnings.append(msg)
            else:
                errors.append(msg)
    for m in counts:
        if m not in LIMITS:
            errors.append(f"未知のモデル: {m}")

    if errors:
        print("NG: 出す前に計画を直してください")
        for e in errors:
            print(" -", e)
        return 1
    for w in warnings:
        print("注意:", w)
    print(f"OK: {len(tasks)} 作業。担当ファイルの重なりはありません。sonnet と opus は上限内です（{counts}）。全部まとめて出してください。")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
