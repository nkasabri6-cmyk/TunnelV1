# Marketplace search strings. Run: python3 scripts/i18n/search.py
import json, pathlib
T = {}
def k(key, he, ar, en): T[key] = (he, ar, en)
k("title", "חיפוש", "بحث", "Search")
k("resultsFor", "תוצאות עבור: {q}", "نتائج: {q}", "Results for: {q}")
k("empty", "כתבו מה צריך — למשל „מדבקות”, „דף נחיתה” או „צילום אוכל” — או התחילו מתחום.", "اكتب ما تحتاجه — مثلًا „ملصقات” أو „صفحة هبوط” — أو ابدأ من مجال.", "Type what you need, like “stickers”, “landing page” or “food photography”, or start from a category.")
k("count", "{count, plural, =0 {אין מוצרים מתאימים} one {מוצר אחד} other {# מוצרים}}", "{count, plural, =0 {لا منتجات مطابقة} one {منتج واحد} other {# منتجات}}", "{count, plural, =0 {No matching products} one {1 product} other {# products}}")
k("filters", "סינון", "تصفية", "Filters"); k("category", "תחום", "المجال", "Category"); k("any", "הכול", "الكل", "Any")
k("area", "אזור", "المنطقة", "Area"); k("anywhere", "כל הארץ", "كل البلاد", "Anywhere")
k("maxPrice", "מחיר עד (₪)", "السعر حتى (₪)", "Max price (₪)"); k("leadTime", "זמן אספקה", "مدة التسليم", "Delivery time")
k("upToDays", "עד {d} ימים", "حتى {d} أيام", "Up to {d} days"); k("rating", "דירוג", "التقييم", "Rating")
k("digitalOnly", "רק שירותים דיגיטליים (מכל הארץ)", "خدمات رقمية فقط (من كل البلاد)", "Digital services only (from anywhere)")
k("sort", "מיון", "الترتيب", "Sort")
k("sort_relevance", "הכי מתאים", "الأكثر صلة", "Best match"); k("sort_price", "מחיר — מהנמוך", "السعر — الأقل أولًا", "Price — low first")
k("sort_rating", "דירוג", "التقييم", "Rating"); k("sort_fast", "הכי מהיר", "الأسرع", "Fastest")
k("apply", "הצגת תוצאות", "عرض النتائج", "Show results"); k("clear", "ניקוי סינון", "مسح التصفية", "Clear filters")
k("categories", "תחומים", "المجالات", "Categories"); k("businesses", "עסקים", "الأعمال", "Businesses"); k("products", "מוצרים ושירותים", "منتجات وخدمات", "Products and services")
k("works", "עבודות מתיקי העבודות", "أعمال من المعارض", "Portfolio work")
k("nothingTitle", "לא מצאנו בדיוק את זה", "لم نجد هذا بالضبط", "We couldn't find exactly that")
k("nothingBody", "תארו מה צריך, ועסקים מתאימים ישלחו לכם הצעות מחיר. אפשר גם לשנות את הסינון.", "صِف ما تحتاجه وسترسل لك أعمال مناسبة عروض أسعار. يمكنك أيضًا تغيير التصفية.", "Describe what you need and matching businesses will send you quotes. Or change the filters.")
k("requestQuote", "בקשת הצעת מחיר", "طلب عرض سعر", "Request a quote")
k("noResults", "לא מצאנו תחום שמתאים ל„{q}”. נסו מילה אחרת, או עברו על הקטלוג.", "لم نجد مجالًا يطابق „{q}”. جرّب كلمة أخرى أو تصفح الكتالوج.", "No category matches “{q}”. Try another word or browse the catalog.")
root = pathlib.Path(__file__).resolve().parents[2] / "src/messages"
for i, loc in enumerate(["he", "ar", "en"]):
    p = root / f"{loc}.json"; d = json.loads(p.read_text())
    d["search"] = {key: v[i] for key, v in T.items()}
    p.write_text(json.dumps(d, ensure_ascii=False, indent=2) + "\n")
print(len(T), "search keys")
