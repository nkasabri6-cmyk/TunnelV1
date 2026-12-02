# Customer quote requests strings. Run: python3 scripts/i18n/quotes.py
import json, pathlib
T = {}
def k(key, he, ar, en): T[key] = (he, ar, en)
k("title", "הצעות מחיר", "عروض الأسعار", "Quotes")
k("intro", "תארו מה צריך, ועסקים שולחים לכם הצעות. משווים ובוחרים.", "صِف ما تحتاجه، وترسل لك الأعمال عروضًا. قارن واختر.", "Describe what you need, businesses send offers, you compare and choose.")
k("new", "בקשה חדשה", "طلب جديد", "New request")
k("empty", "עוד לא ביקשתם הצעות מחיר.", "لم تطلب عروض أسعار بعد.", "You haven't requested any quotes yet.")
k("offers", "{count, plural, =0 {ממתינה להצעות} one {הצעה אחת} other {# הצעות}}", "{count, plural, =0 {بانتظار العروض} one {عرض واحد} other {# عروض}}", "{count, plural, =0 {Waiting for offers} one {1 offer} other {# offers}}")
k("st_awarded", "נבחרה הצעה", "تم اختيار عرض", "Offer chosen"); k("st_closed", "נסגרה", "مغلق", "Closed"); k("st_expired", "פג תוקף", "منتهي", "Expired"); k("st_open", "פתוחה", "مفتوح", "Open")
k("waiting", "הבקשה נשלחה לעסקים מתאימים. כשתגיע הצעה, היא תופיע כאן.", "أُرسل الطلب لأعمال مناسبة. عند وصول عرض سيظهر هنا.", "Your request went to matching businesses. Offers will show up here.")
k("cheapest", "הכי משתלם", "الأوفر", "Best price"); k("fastest", "הכי מהיר", "الأسرع", "Fastest"); k("topRated", "דירוג הכי גבוה", "الأعلى تقييمًا", "Top rated")
k("noReviews", "עוד אין ביקורות", "لا تقييمات بعد", "No reviews yet")
k("revisions", "{count, plural, =0 {בלי סבבי תיקונים} one {סבב תיקונים אחד} other {# סבבי תיקונים}}", "{count, plural, =0 {بدون جولات تعديل} one {جولة تعديل واحدة} other {# جولات تعديل}}", "{count, plural, =0 {No revision rounds} one {1 revision round} other {# revision rounds}}")
k("sourceFiles", "כולל קבצים פתוחים", "يشمل الملفات المفتوحة", "Source files included")
k("validUntil", "בתוקף עד {date}", "صالح حتى {date}", "Valid until {date}")
k("yourBrief", "מה ביקשתם", "ما طلبته", "What you asked for"); k("notes", "הערות", "ملاحظات", "Notes")
root = pathlib.Path(__file__).resolve().parents[2] / "src/messages"
for i, loc in enumerate(["he", "ar", "en"]):
    p = root / f"{loc}.json"; d = json.loads(p.read_text())
    d["quotes"] = {key: v[i] for key, v in T.items()}
    p.write_text(json.dumps(d, ensure_ascii=False, indent=2) + "\n")
print(len(T), "quotes keys")
