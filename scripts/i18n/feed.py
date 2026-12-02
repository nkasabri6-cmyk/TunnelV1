# Customer home feed (he / ar / en). Run: python3 scripts/i18n/feed.py
import json, pathlib
T = {}
def k(key, he, ar, en): T[key] = (he, ar, en)
k("areaLabel", "האזור שלך", "منطقتك", "Your area")
k("areaPick", "בחרו אזור כדי לראות עסקים שמגיעים אליכם", "اختر منطقة لرؤية الأعمال التي تخدمك", "Pick your area to see businesses that serve you")
k("areaNone", "כל הארץ", "كل البلاد", "Anywhere")
for r, (he, ar, en) in {"north": ("צפון", "الشمال", "North"), "haifa": ("חיפה והקריות", "حيفا والكريوت", "Haifa & Krayot"), "sharon": ("שרון", "الشارون", "Sharon"),
    "center": ("מרכז", "المركز", "Center"), "jerusalem": ("ירושלים", "القدس", "Jerusalem"), "south": ("דרום", "الجنوب", "South")}.items():
    k(f"region_{r}", he, ar, en)
k("near", "עסקים שמגיעים אליך · {area}", "أعمال تخدمك · {area}", "Businesses serving {area}")
k("nearEmpty", "עוד אין עסקים מאושרים שמשרתים את האזור הזה.", "لا توجد أعمال معتمدة تخدم هذه المنطقة بعد.", "No approved businesses serve this area yet.")
k("topRated", "דירוג גבוה מלקוחות", "تقييم عالٍ من الزبائن", "Highly rated by customers")
k("topRatedNote", "לפי ביקורות מהזמנות אמיתיות", "حسب تقييمات من طلبات حقيقية", "From reviews of real orders")
k("popular", "הוזמנו הכי הרבה", "الأكثر طلبًا", "Most ordered")
k("popularNote", "לפי הזמנות שנמסרו", "حسب الطلبات المسلّمة", "Based on delivered orders")
k("digital", "שירותים דיגיטליים מכל הארץ", "خدمات رقمية من كل البلاد", "Digital services from anywhere")
k("nationwide", "עובדים בכל הארץ", "يعملون في كل البلاد", "Working nationwide")
k("newVendors", "חדשים ב-TUNNEL", "جديد في TUNNEL", "New on TUNNEL")
k("work", "עבודות אחרונות", "أعمال حديثة", "Recent work")
k("favorites", "המועדפים שלך", "المفضلة لديك", "Your favorites")
k("again", "להזמין שוב", "اطلب مجددًا", "Order again")
k("againCta", "להזמין שוב", "اطلب مجددًا", "Order again")
k("againAdded", "הפריטים מההזמנה הקודמת נוספו לסל. בדקו ואשרו.", "تمت إضافة عناصر الطلب السابق إلى السلة. راجعها وأكّد.", "Items from your earlier order are in the cart. Review and confirm.")
k("againNone", "הפריטים מההזמנה הקודמת כבר לא זמינים.", "عناصر الطلب السابق لم تعد متاحة.", "Those items are no longer available.")
k("seeAll", "לכל העסקים", "كل الأعمال", "See all")
k("reviewsShort", "{count, plural, one {ביקורת אחת} other {# ביקורות}}", "{count, plural, one {تقييم واحد} other {# تقييمات}}", "{count, plural, one {1 review} other {# reviews}}")
k("noReviewsYet", "חדש", "جديد", "New")
k("offeringsCount", "{count, plural, one {שירות אחד} other {# שירותים}}", "{count, plural, one {خدمة واحدة} other {# خدمات}}", "{count, plural, one {1 service} other {# services}}")
k("save", "שמירה למועדפים", "حفظ في المفضلة", "Save to favorites")
k("saved", "נשמר במועדפים", "محفوظ في المفضلة", "Saved to favorites")
k("by", "מאת {name}", "من {name}", "By {name}")
k("scrollHint", "גללו לצד", "مرّر جانبًا", "Scroll sideways")
root = pathlib.Path(__file__).resolve().parents[2] / "src/messages"
for i, loc in enumerate(["he", "ar", "en"]):
    p = root / f"{loc}.json"; d = json.loads(p.read_text())
    d["feed"] = {key: v[i] for key, v in T.items()}
    p.write_text(json.dumps(d, ensure_ascii=False, indent=2) + "\n")
print(len(T), "feed keys")
