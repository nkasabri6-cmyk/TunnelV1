"""Module readiness for the Demo Center, generated from the binding tracker (docs/requirements/MASTER-TRACKER.md).
Run after every tracker edit: python3 scripts/demo/readiness.py  (tests/demo.test.ts fails if this file is stale)."""
import json, pathlib, re

ROOT = pathlib.Path(__file__).resolve().parents[2]
SRC = ROOT / "docs/requirements/MASTER-TRACKER.md"
OUT = ROOT / "src/lib/demo/readiness.json"
STATUS = {"✅": "done", "🟢": "built", "🟡": "partial", "🗄️": "db", "🔌": "external", "⬜": "missing"}

def build(text: str):
    sections, cur = [], None
    for line in text.splitlines():
        h = re.match(r"## ([XYZ]?\d+)\. (.+?)(?: \((?:L|X|§)\d+.*\))?$", line)
        if h:
            cur = dict(id=h.group(1), title=h.group(2).strip(), counts={v: 0 for v in STATUS.values()})
            sections.append(cur); continue
        if line.startswith("## "): cur = None; continue
        m = re.match(r"\| ([XYZ]?\d+)\.\d+ \| .*? \| (✅|🟢|🟡|🗄️|🔌|⬜) \|", line)
        if m and cur:
            cur["counts"][STATUS[m.group(2)]] += 1
    out = [s | {"total": sum(s["counts"].values())} for s in sections]
    return [s for s in out if s["total"]]

if __name__ == "__main__":
    import sys
    data = build(SRC.read_text())
    if "--check" in sys.argv:
        ok = json.loads(OUT.read_text()) == data
        print("readiness.json up to date" if ok else "readiness.json is stale: run python3 scripts/demo/readiness.py")
        sys.exit(0 if ok else 1)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n")
    print(f"{len(data)} sections, {sum(s['total'] for s in data)} requirements")
