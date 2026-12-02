# Booking by date strings. Run: python3 scripts/i18n/booking.py
import json, pathlib
T = {}
def k(key, he, ar, en): T[key] = (he, ar, en)
k("title", "הזמנה לפי תאריך", "الحجز حسب التاريخ", "Booking by date")
k("intro", "הלקוח בוחר יום פנוי. יום שמלא נסגר להזמנות, ובקופה בודקים שוב כדי שלא תהיה הזמנה כפולה.", "يختار الزبون يومًا متاحًا. اليوم الممتلئ يُغلق، ويُفحص مجددًا عند الدفع لمنع الحجز المزدوج.", "Customers pick a free day. Full days close, and checkout checks again so there are no double bookings.")
k("enable", "ללקוח יש לבחור תאריך", "على الزبون اختيار تاريخ", "Customers choose a date")
k("capacity", "הזמנות ביום", "حجوزات في اليوم", "Bookings per day"); k("notice", "התראה מראש (ימים)", "إشعار مسبق (أيام)", "Notice (days)")
k("horizon", "אפשר להזמין עד (ימים קדימה)", "الحجز حتى (أيام للأمام)", "Bookable up to (days ahead)"); k("workdays", "ימי עבודה", "أيام العمل", "Working days")
k("save", "שמירה", "حفظ", "Save"); k("saved", "נשמר", "تم الحفظ", "Saved"); k("err_validation", "בדקו את הפרטים.", "تحقق من التفاصيل.", "Check the details.")
k("blocked", "ימים חסומים", "أيام محجوبة", "Blocked days"); k("noBlocks", "אין ימים חסומים.", "لا أيام محجوبة.", "No blocked days.")
k("day", "יום", "اليوم", "Day"); k("reason", "סיבה (לא חובה)", "السبب (اختياري)", "Reason (optional)"); k("onlyThis", "רק למוצר הזה", "لهذا المنتج فقط", "This product only")
k("block", "חסימה", "حجب", "Block"); k("unblock", "שחרור", "إلغاء الحجب", "Unblock")
k("chooseDate", "בחירת תאריך", "اختيار تاريخ", "Choose a date"); k("loading", "טוען זמינות", "جارٍ تحميل التوفر", "Loading availability")
k("freeDays", "{count, plural, one {יום פנוי אחד} other {# ימים פנויים}} בשבועות הקרובים", "{count, plural, one {يوم متاح واحد} other {# أيام متاحة}} في الأسابيع القادمة", "{count, plural, one {1 free day} other {# free days}} in the coming weeks")
k("noneFree", "אין ימים פנויים בקרוב — אפשר לבקש הצעת מחיר לתאריך אחר.", "لا أيام متاحة قريبًا — يمكنك طلب عرض لتاريخ آخر.", "No free days soon — request a quote for another date.")
k("unavailable", "לא פנוי", "غير متاح", "unavailable"); k("chosen", "נבחר: {date}", "تم اختيار: {date}", "Chosen: {date}")
root = pathlib.Path(__file__).resolve().parents[2] / "src/messages"
for i, loc in enumerate(["he", "ar", "en"]):
    p = root / f"{loc}.json"; d = json.loads(p.read_text())
    d["booking"] = {key: v[i] for key, v in T.items()}
    d["orders"]["specDate"] = ["תאריך", "التاريخ", "Date"][i]
    d["orders"]["err_dateTaken"] = ["התאריך שבחרתם כבר נתפס. בחרו יום אחר.", "التاريخ الذي اخترته محجوز. اختر يومًا آخر.", "That date was just taken. Choose another day."][i]
    d["orders"]["err_chooseDate"] = ["צריך לבחור תאריך.", "يجب اختيار تاريخ.", "Choose a date."][i]
    p.write_text(json.dumps(d, ensure_ascii=False, indent=2) + "\n")
print(len(T), "booking keys")
