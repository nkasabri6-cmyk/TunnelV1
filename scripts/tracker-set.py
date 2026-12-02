"""Update rows of MASTER-TRACKER.md by requirement id. Usage (python): from tracker_set import update; see bottom."""
import re, pathlib, sys
P = pathlib.Path(__file__).resolve().parents[1] / "docs/requirements/MASTER-TRACKER.md"

def update(changes: dict):
    lines = P.read_text().split("\n"); done = set()
    for i, ln in enumerate(lines):
        m = re.match(r"\| ([XYZ]?\d+\.\d+) \| (.*?) \| (.*?) \| (.*?) \| (.*?) \| (.*?) \| (.*?) \| (.*?) \|$", ln)
        if m and m.group(1) in changes:
            c = changes[m.group(1)]; cols = list(m.groups())
            for k, idx in {"status": 2, "built": 3, "missing": 4, "tested": 5, "ext": 6, "ref": 7}.items():
                if k in c: cols[idx] = c[k]
            lines[i] = "| " + " | ".join(cols) + " |"; done.add(m.group(1))
    missing = set(changes) - done
    if missing: sys.exit(f"rows not found: {sorted(missing)}")
    P.write_text("\n".join(lines))
