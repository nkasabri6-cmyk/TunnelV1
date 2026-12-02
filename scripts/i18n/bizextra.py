# Extra Business Center strings (dashboard tiles). Run: python3 scripts/i18n/bizextra.py
import json, pathlib
T = {"tileWaiting": ("הזמנות חדשות מחכות לך", "طلبات جديدة بانتظارك", "New orders waiting"),
     "tileWaitingNote": ("אשרו או דחו — הלקוח מחכה", "اقبل أو ارفض — الزبون ينتظر", "Accept or decline — the customer is waiting")}
D = {"nextApproved": ("החנות שלכם פעילה. הוסיפו מוצרים ועבודות לתיק כדי שלקוחות ימצאו אתכם.", "متجركم فعّال. أضيفوا منتجات وأعمالًا للمعرض ليجدكم الزبائن.", "Your store is live. Add products and portfolio work so customers find you.")}
root = pathlib.Path(__file__).resolve().parents[2] / "src/messages"
for i, loc in enumerate(["he", "ar", "en"]):
    p = root / f"{loc}.json"; d = json.loads(p.read_text()); d["biz"].update({k: v[i] for k, v in T.items()}); d["dashboard"].update({k: v[i] for k, v in D.items()})
    p.write_text(json.dumps(d, ensure_ascii=False, indent=2) + "\n")
