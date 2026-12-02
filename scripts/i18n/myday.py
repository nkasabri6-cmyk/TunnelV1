# Employee "My day" strings. Run: python3 scripts/i18n/myday.py
import json, pathlib
T = {}
def k(key, he, ar, en): T[key] = (he, ar, en)
k("title", "היום שלי", "يومي", "My day")
k("hello", "שלום {name}, זה היום שלך", "مرحبًا {name}، هذا يومك", "Hi {name}, here is your day")
k("summary", "{count, plural, one {משימה אחת פתוחה} other {# משימות פתוחות}}", "{count, plural, one {مهمة واحدة مفتوحة} other {# مهام مفتوحة}}", "{count, plural, one {1 open task} other {# open tasks}}")
k("allDone", "אין משימות פתוחות. יום טוב!", "لا مهام مفتوحة. يوم سعيد!", "No open tasks. Have a good day!")
k("overdue", "באיחור", "متأخرة", "Overdue"); k("today", "להיום", "لليوم", "Today"); k("later", "בהמשך", "لاحقًا", "Coming up"); k("noDate", "בלי תאריך", "بدون تاريخ", "No date")
k("start", "התחלתי", "بدأت", "Start"); k("done", "סיימתי", "أنهيت", "Done")
k("ordersWaiting", "הזמנות מחכות לאישור", "طلبات بانتظار القبول", "Orders waiting for acceptance")
k("ordersMaking", "הזמנות בעבודה", "طلبات قيد العمل", "Orders in progress")
k("more", "עוד", "المزيد", "More"); k("allTasks", "כל המשימות", "كل المهام", "All tasks"); k("messages", "הודעות", "الرسائل", "Messages")
root = pathlib.Path(__file__).resolve().parents[2] / "src/messages"
for i, loc in enumerate(["he", "ar", "en"]):
    p = root / f"{loc}.json"; d = json.loads(p.read_text())
    d["myday"] = {key: v[i] for key, v in T.items()}
    p.write_text(json.dumps(d, ensure_ascii=False, indent=2) + "\n")
print(len(T), "myday keys")
