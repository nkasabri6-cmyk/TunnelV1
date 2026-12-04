"""Strings for Store Manager completion (M33): bundles to cart, availability, policies, customers, admin quality. Run: python3 scripts/i18n/store2.py"""
import json, pathlib
STORE = {
 "fontTitle": ("גופן החנות", "خط المتجر", "Store typeface"), "fontHint": ("משנה את הטקסט בעמוד החנות שלכם בלבד. הגופנים מאוחסנים אצל TUNNEL.", "يغيّر نص صفحة متجركم فقط.", "Changes the text on your store page only. Fonts are hosted by TUNNEL."),
 "fontDefault": ("ברירת המחדל של TUNNEL (Rubik)", "الافتراضي (Rubik)", "TUNNEL default (Rubik)"), "fontHe": ("עברית", "العبرية", "Hebrew"), "fontAr": ("ערבית", "العربية", "Arabic"), "fontLatin": ("לטינית", "اللاتينية", "Latin"),
 "buyPackage": ("הוספת החבילה לסל", "إضافة الحزمة إلى السلة", "Add bundle to cart"), "pkgOr": ("או", "أو", "or"),
 "pkgBriefTitle": ("כמה פרטים לחבילה", "بعض التفاصيل للحزمة", "A few details for the bundle"), "pkgAdded": ("החבילה בסל.", "الحزمة في السلة.", "Bundle is in your cart."), "toCart": ("לסל", "إلى السلة", "Go to cart"),
 "pkgSave": ("חיסכון של {amount} לעומת קנייה בנפרד", "توفير {amount} مقارنة بالشراء المنفصل", "Save {amount} vs buying separately"),
 "pkgInCart": ("חלק מחבילה", "جزء من حزمة", "Part of a bundle"), "pkgPriceLine": ("מחיר חבילה: {title}", "سعر الحزمة: {title}", "Bundle price: {title}"),
 "pkgNotBuyable": ("את החבילה הזו אפשר רק לבקש בהצעת מחיר.", "هذه الحزمة متاحة بعرض سعر فقط.", "This bundle is available by quote only."),
 "e_ownStore": ("זו החנות שלכם.", "هذا متجرك.", "This is your own store."), "e_unavailable": ("החבילה לא זמינה כרגע.", "الحزمة غير متاحة حاليًا.", "This bundle isn't available right now."),
 "e_brief": ("חסרים פרטים — מלאו את השדות המסומנים.", "تفاصيل ناقصة — املأ الحقول المشار إليها.", "Some details are missing — fill in the marked fields."),
 "availability": ("זמינות", "التوفر", "Availability"), "av_open": ("פתוח להזמנות", "متاح للطلبات", "Taking orders"), "av_busy": ("עמוס — זמני אספקה ארוכים יותר", "مشغول — مواعيد تسليم أطول", "Busy — longer lead times"),
 "av_away": ("בחופשה", "في إجازة", "Away"), "awayUntil": ("חוזרים בתאריך", "نعود في", "Back on"), "awayUntilShort": ("עד {date}", "حتى {date}", "until {date}"),
 "policies": ("מדיניות העסק", "سياسات العمل", "Business policies"), "policiesHint": ("מה הלקוח צריך לדעת לפני שמזמין. מוצג בעמוד העסק.", "ما يجب أن يعرفه العميل قبل الطلب. يظهر في صفحة العمل.", "What customers should know before ordering. Shown on your page."),
 "pol_cancellation": ("ביטולים", "الإلغاء", "Cancellations"), "pol_changes": ("תיקונים ושינויים", "التعديلات", "Revisions & changes"), "pol_delivery": ("אספקה ואיסוף", "التسليم والاستلام", "Delivery & pickup"),
 "pol_files": ("קבצים ואישור הדפסה", "الملفات وموافقة الطباعة", "Files & print approval"), "pol_returns": ("החזרות ואחריות", "الإرجاع والضمان", "Returns & warranty"),
 "custTitle": ("לקוחות", "العملاء", "Customers"), "newCustomers": ("לקוחות חדשים", "عملاء جدد", "New customers"), "returningCustomers": ("לקוחות חוזרים", "عملاء عائدون", "Returning customers"),
 "repeatAll": ("קנו יותר מפעם אחת (מאז ומעולם)", "اشتروا أكثر من مرة (منذ البداية)", "Bought more than once (all time)"), "custNote": ("לקוח חדש = הזמנה ראשונה ב-30 הימים האחרונים. לקוח חוזר = הזמין גם לפני כן.", "عميل جديد = أول طلب في آخر 30 يومًا.", "New = first order in the last 30 days. Returning = ordered before too."),
}
ADMIN = {
 "storesTitle": ("איכות חנויות", "جودة المتاجر", "Store quality"), "storesSub": ("כל החנויות הפעילות, מהחלשה לחזקה — מה חסר בכל אחת.", "كل المتاجر النشطة من الأضعف إلى الأقوى — وما ينقص كل منها.", "Every live store, weakest first — and what each is missing."),
 "storesAvg": ("ציון ממוצע", "المعدل", "Average score"), "storesLow": ("מתחת ל-60", "أقل من 60", "Below 60"), "storesN": ("חנויות פעילות", "متاجر نشطة", "Live stores"),
 "storesMissing": ("חסר", "ينقص", "Missing"), "storesProducts": ("מוצרים", "منتجات", "Products"), "storesView": ("לחנות", "إلى المتجر", "View store"), "storesNone": ("אין חנויות פעילות.", "لا متاجر نشطة.", "No live stores."),
}
for i, loc in enumerate(["he", "ar", "en"]):
    p = pathlib.Path(f"src/messages/{loc}.json"); d = json.loads(p.read_text())
    d["store"].update({k: v[i] for k, v in STORE.items()})
    d.setdefault("storeAdmin", {}).update({k: v[i] for k, v in ADMIN.items()})
    p.write_text(json.dumps(d, ensure_ascii=False, indent=2) + "\n")
print("ok")
