"""Writes docs/requirements/REMAINING.md: every requirement not yet ✅, grouped by what it waits for.
Run: python3 scripts/remaining.py"""
import re, pathlib
root = pathlib.Path(__file__).resolve().parents[1]
EXT = re.compile(r"API|סליקה|Resend|חשבוני|Apple|Google|Firebase|APNs|עורך דין|עו״ד|חתימה|App Review|OAuth|SMS|WhatsApp|דומיין|חיצוני|Meta|TikTok|LinkedIn")
groups = {"needs_e2e": [], "external": [], "approval": [], "independent": []}
for line in (root / "docs/requirements/MASTER-TRACKER.md").read_text().splitlines():
    if not re.match(r"^\| [0-9XYZ]+\.[0-9]+ ", line): continue
    c = [x.strip() for x in line.strip().strip("|").split("|")]
    if len(c) < 3 or c[2] == "✅": continue
    if len(c) < 5: c = c + [""] * (5 - len(c)); c[4] = c[3]  # section 33 (final report) has 4 columns: the note is in the 4th
    miss, ext = c[4], (c[6] if len(c) > 6 else "")
    key = "needs_e2e" if c[2] == "🟢" else "external" if ("🔌" in ext or "🔌" in c[2] or EXT.search(miss + " " + ext)) else "approval" if re.search(r"אישור|Production", miss) else "independent"
    groups[key].append((c[0], c[1][:90], c[2], miss[:140]))
T = {"needs_e2e": "בנוי ונבדק ב-DB/unit — חסרה בדיקת E2E", "external": "תלוי בספק או בחשבון חיצוני", "approval": "תלוי באישור של Nader", "independent": "אפשר להשלים בלי מעורבות חיצונית — עוד לא הושלם"}
out = ["# דרישות שנותרו", "", "נוצר אוטומטית מ-MASTER-TRACKER.md (`python3 scripts/remaining.py`). הסיווג לפי עמודות \"חסר\" ו\"חיצוני\".", ""]
for k, rows in groups.items():
    out += [f"## {T[k]} ({len(rows)})", "", "| מזהה | דרישה | סטטוס | מה חסר |", "|---|---|---|---|"] + [f"| {a} | {b} | {s} | {m or '—'} |" for a, b, s, m in rows] + [""]
(root / "docs/requirements/REMAINING.md").write_text("\n".join(out))
print({k: len(v) for k, v in groups.items()})
