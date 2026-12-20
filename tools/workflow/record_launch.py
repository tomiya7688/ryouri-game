"""サブエージェントを起動したら、必ずこれで台帳に記録する。

使い方: python3 tools/workflow/record_launch.py <model> <起動数>
例:     python3 tools/workflow/record_launch.py haiku 8
"""
import json
import os
import sys

LEDGER = os.path.join(os.path.dirname(os.path.abspath(__file__)), "agent_ledger.json")


def main(model, n):
    with open(LEDGER, encoding="utf-8") as f:
        ledger = json.load(f)
    counts = ledger.setdefault("counts", {})
    counts[model] = counts.get(model, 0) + n
    with open(LEDGER, "w", encoding="utf-8") as f:
        json.dump(ledger, f, ensure_ascii=False, indent=2)
        f.write("\n")
    total = sum(counts.values())
    print({m: f"{c}/{total}={c/total:.1%}" for m, c in counts.items()})


if __name__ == "__main__":
    main(sys.argv[1], int(sys.argv[2]))
