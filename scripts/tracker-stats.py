"""Counts requirement rows per section and status in docs/requirements/MASTER-TRACKER.md (run after every tracker edit)."""
import re, collections, pathlib
p = pathlib.Path(__file__).resolve().parents[1] / "docs/requirements/MASTER-TRACKER.md"
S = ["✅", "🟢", "🟡", "🗄️", "🔌", "⬜"]
c = collections.defaultdict(collections.Counter)
for line in p.read_text().splitlines():
    m = re.match(r"\| ([XYZ]?\d+)\.\d+ \| .*? \| (✅|🟢|🟡|🗄️|🔌|⬜) \|", line)
    if m: c[m.group(1)][m.group(2)] += 1
key = lambda k: ("XYZ".find(k[0]) + 1 if k[0] in "XYZ" else 0, int(k.lstrip("XYZ")))
rows = ["| סעיף | דרישות | " + " | ".join(S) + " | הושלם (✅) |", "|---|---|" + "---|" * len(S) + "---|"]
parts = {"A": collections.Counter(), "B": collections.Counter(), "C": collections.Counter(), "D": collections.Counter()}
for sec in sorted(c, key=key):
    n = sum(c[sec].values()); parts["B" if sec.startswith("X") else "C" if sec.startswith("Y") else "D" if sec.startswith("Z") else "A"].update(c[sec])
    rows.append(f"| {sec} | {n} | " + " | ".join(str(c[sec][s]) for s in S) + f" | {round(100*c[sec]['✅']/n)}% |")
for name, t in (("חלק א׳ — מקורי", parts["A"]), ("חלק ב׳ — תוספת 3", parts["B"]), ("חלק ג׳ — תוספת 4", parts["C"]), ("חלק ד׳ — תוספת 5", parts["D"]), ("סה״כ", parts["A"] + parts["B"] + parts["C"] + parts["D"])):
    N = sum(t.values())
    rows.append(f"| **{name}** | **{N}** | " + " | ".join(f"**{t[s]}**" for s in S) + f" | **{round(100*t['✅']/N)}%** |")
print("\n".join(rows))
