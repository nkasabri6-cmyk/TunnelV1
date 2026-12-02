"""Counts requirement rows per section and status in docs/requirements/MASTER-TRACKER.md (run after every tracker edit)."""
import re, collections, pathlib
p = pathlib.Path(__file__).resolve().parents[1] / "docs/requirements/MASTER-TRACKER.md"
S = ["✅", "🟢", "🟡", "🗄️", "🔌", "⬜"]
c = collections.defaultdict(collections.Counter)
for line in p.read_text().splitlines():
    m = re.match(r"\| (X?\d+)\.\d+ \| .*? \| (✅|🟢|🟡|🗄️|🔌|⬜) \|", line)
    if m: c[m.group(1)][m.group(2)] += 1
key = lambda k: (k.startswith("X"), int(k.lstrip("X")))
rows = ["| סעיף | דרישות | " + " | ".join(S) + " | הושלם (✅) |", "|---|---|" + "---|" * len(S) + "---|"]
parts = {"A": collections.Counter(), "B": collections.Counter()}
for sec in sorted(c, key=key):
    n = sum(c[sec].values()); parts["B" if sec.startswith("X") else "A"].update(c[sec])
    rows.append(f"| {sec} | {n} | " + " | ".join(str(c[sec][s]) for s in S) + f" | {round(100*c[sec]['✅']/n)}% |")
for name, t in (("חלק א׳ — מקורי", parts["A"]), ("חלק ב׳ — תוספת 3", parts["B"]), ("סה״כ", parts["A"] + parts["B"])):
    N = sum(t.values())
    rows.append(f"| **{name}** | **{N}** | " + " | ".join(f"**{t[s]}**" for s in S) + f" | **{round(100*t['✅']/N)}%** |")
print("\n".join(rows))
