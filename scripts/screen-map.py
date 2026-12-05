"""Writes docs/SCREEN-MAP.md from the app's routes (30.6): every screen, grouped by area, with who can open it.
Run: python3 scripts/screen-map.py"""
import pathlib, re
root = pathlib.Path(__file__).resolve().parents[1]
pages = sorted(p for p in (root / "src/app").rglob("page.tsx"))
AREAS = [("/admin", "Super Admin / צוות TUNNEL", "צוות TUNNEL לפי תפקיד (super_admin / admin / support / finance / moderator)"),
         ("/app/[org]", "סביבת עבודה של עסק", "חברי העסק לפי הרשאות התפקיד"),
         ("/account", "חשבון אישי", "משתמש מחובר"), ("/orders", "הזמנות הלקוח", "משתמש מחובר — רק ההזמנות שלו"),
         ("/demo", "Demo Center", "בסביבת הדמו בלבד, עם מפתח גישה"), ("/dev", "כלי פיתוח", "לא זמין ב-Production (404)"),
         ("", "אתר ציבורי ומרקטפלייס", "כולם (חלק מהפעולות דורשות התחברות)")]
rows = {a[0]: [] for a in AREAS}
for p in pages:
    rel = "/" + str(p.parent.relative_to(root / "src/app")).replace("[locale]", "").strip("/")
    rel = re.sub(r"/\([^)]+\)", "", rel).replace("//", "/").rstrip("/") or "/"
    if rel.startswith("/api"): continue
    src = p.read_text()
    m = re.search(r"/\*\*\s*(.+?)\s*\*/", src, re.S)
    doc = re.sub(r"\s+", " ", m.group(1)).strip(" *")[:140] if m else ""
    for key, *_ in AREAS:
        if rel.startswith(key):
            rows[key].append((rel, doc)); break
out = ["# מפת מסכים — TUNNEL", "", f"נוצר אוטומטית מ-`src/app` ({sum(len(v) for v in rows.values())} מסכים). כל מסך זמין בעברית (ללא קידומת), בערבית (`/ar`) ובאנגלית (`/en`).",
       "להרצה מחדש: `python3 scripts/screen-map.py`.", ""]
for key, title, who in AREAS:
    if not rows[key]: continue
    out += [f"## {title}", "", f"**מי נכנס:** {who}", "", "| נתיב | תיאור |", "|---|---|"]
    out += [f"| `{r}` | {d or '—'} |" for r, d in rows[key]]
    out.append("")
(root / "docs/SCREEN-MAP.md").write_text("\n".join(out))
print("screens:", sum(len(v) for v in rows.values()))
