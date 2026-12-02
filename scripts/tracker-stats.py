"""Counts requirement rows per section and status in docs/requirements/MASTER-TRACKER.md (run after every tracker edit)."""
import re, collections, pathlib
p = pathlib.Path(__file__).resolve().parents[1] / "docs/requirements/MASTER-TRACKER.md"
S = ["✅", "🟢", "🟡", "🗄️", "🔌", "⬜"]
c = collections.defaultdict(collections.Counter)
for line in p.read_text().splitlines():
    m = re.match(r"\| (\d+)\.\d+ \| .*? \| (✅|🟢|🟡|🗄️|🔌|⬜) \|", line)
    if m: c[int(m.group(1))][m.group(2)] += 1
tot = collections.Counter()
rows = ["| סעיף | דרישות | " + " | ".join(S) + " | הושלם (✅) |", "|---|---|" + "---|" * len(S) + "---|"]
for sec in sorted(c):
    n = sum(c[sec].values()); tot.update(c[sec])
    rows.append(f"| {sec} | {n} | " + " | ".join(str(c[sec][s]) for s in S) + f" | {round(100*c[sec]['✅']/n)}% |")
N = sum(tot.values())
rows.append(f"| **סה״כ** | **{N}** | " + " | ".join(f"**{tot[s]}**" for s in S) + f" | **{round(100*tot['✅']/N)}%** |")
print("\n".join(rows))
