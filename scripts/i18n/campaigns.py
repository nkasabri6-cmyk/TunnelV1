"""Strings for the Campaign Marketplace + B2B purchasing (M32). Run: python3 scripts/i18n/campaigns.py"""
import json, pathlib
S = {
 "title": ("קמפיינים", "الحملات", "Campaigns"), "sub": ("קמפיין אחד, כמה עסקים: עיצוב, צילום, דפוס, שילוט ודיגיטל — עם תקציב ולוח זמנים במקום אחד.", "حملة واحدة وعدة أعمال: تصميم وتصوير وطباعة ولافتات ورقمي — بميزانية وجدول زمني في مكان واحد.", "One campaign, several businesses: design, photo, print, signage and digital — with one budget and timeline."),
 "new": ("קמפיין חדש", "حملة جديدة", "New campaign"), "empty": ("עדיין אין קמפיינים.", "لا حملات بعد.", "No campaigns yet."), "emptyBody": ("בנו קמפיין מכמה שירותים, שלחו בקשות לעסקים והשוו הצעות — הכול עם תקציב אחד.", "ابنِ حملة من عدة خدمات وأرسل الطلبات وقارن العروض.", "Build a campaign from several services, send requests to businesses and compare offers — all on one budget."),
 "name": ("שם הקמפיין", "اسم الحملة", "Campaign name"), "goal": ("מה המטרה?", "ما الهدف؟", "What's the goal?"), "goalHint": ("למשל: השקת סניף חדש בחיפה בינואר", "مثلًا: افتتاح فرع جديد في حيفا", "e.g. launching a new branch in Haifa in January"),
 "budget": ("תקציב כולל (₪, כולל מע״מ)", "الميزانية الكلية (₪ شامل الضريبة)", "Total budget (₪, incl. VAT)"), "starts": ("מתחיל", "يبدأ", "Starts"), "ends": ("מסתיים", "ينتهي", "Ends"),
 "workspace": ("עבור", "لصالح", "For"), "project": ("לשייך לפרויקט (לא חובה)", "ربط بمشروع (اختياري)", "Attach to a project (optional)"), "noProject": ("בלי פרויקט", "بلا مشروع", "No project"),
 "services": ("אילו שירותים צריך?", "ما الخدمات المطلوبة؟", "Which services do you need?"), "servicesHint": ("אפשר להוסיף ולשנות אחר כך.", "يمكن التعديل لاحقًا.", "You can add and change them later."),
 "create": ("יצירת הקמפיין", "إنشاء الحملة", "Create campaign"),
 "lines": ("שלבי הקמפיין", "مراحل الحملة", "Campaign parts"), "line": ("שלב", "مرحلة", "Part"), "addLine": ("הוספת שירות", "إضافة خدمة", "Add a service"),
 "category": ("תחום", "المجال", "Field"), "lineTitle": ("מה צריך", "ما المطلوب", "What's needed"), "lineBrief": ("פרטים לעסק", "تفاصيل للعمل", "Details for the business"),
 "lineBudget": ("תקציב לשלב (₪)", "ميزانية المرحلة (₪)", "Budget for this part (₪)"), "due": ("עד תאריך", "حتى تاريخ", "Due by"), "after": ("מתחיל אחרי", "يبدأ بعد", "Starts after"), "none": ("—", "—", "—"),
 "send": ("שליחת בקשה", "إرسال طلب", "Send request"), "sendTo": ("לשלוח אל", "إرسال إلى", "Send to"), "openMarket": ("כל העסקים בתחום", "كل الأعمال في المجال", "Every business in the field"),
 "suggested": ("עסקים מתאימים", "أعمال مناسبة", "Suggested businesses"),
 "s_draft": ("טרם נשלח", "لم يُرسل", "Not sent"), "s_waiting": ("ממתין להצעות", "بانتظار العروض", "Waiting for offers"), "s_quotes": ("{n, plural, one {הצעה אחת} other {# הצעות}} — להשוואה", "{n, plural, one {عرض واحد} other {# عروض}} — للمقارنة", "{n, plural, one {1 offer} other {# offers}} — compare"),
 "s_ordered": ("הוזמן", "طُلب", "Ordered"), "s_done": ("הושלם", "اكتمل", "Done"),
 "compare": ("השוואת הצעות", "مقارنة العروض", "Compare offers"), "viewOrder": ("להזמנה", "إلى الطلب", "Open order"),
 "budgetUsed": ("התחייבות", "الالتزام", "Committed"), "budgetLeft": ("נשאר", "المتبقي", "Left"), "overBudget": ("מעל התקציב", "فوق الميزانية", "Over budget"),
 "bestOffer": ("ההצעה הטובה ביותר", "أفضل عرض", "Best offer"), "progress": ("התקדמות", "التقدم", "Progress"),
 "outdoorHint": ("לשילוט חוצות — בחרו שלטים במפה, עם זמינות ומחיר לתקופה.", "للوحات الخارجية — اختر من الخريطة.", "For outdoor — pick sites on the map with availability and a price for the period."), "toMap": ("למפת השלטים", "إلى خريطة اللوحات", "Open the sites map"),
 "privacy": ("כל עסק רואה רק את הבקשה שלו — לא את הקמפיין, התקציב או עסקים אחרים.", "كل عمل يرى طلبه فقط — لا الحملة ولا الميزانية.", "Each business sees only its own request — never the campaign, the budget or other businesses."),
 "st_planning": ("בתכנון", "قيد التخطيط", "Planning"), "st_active": ("פעיל", "نشط", "Active"), "st_completed": ("הושלם", "اكتمل", "Completed"), "st_cancelled": ("בוטל", "أُلغي", "Cancelled"),
 "complete": ("סימון כהושלם", "تعليم كمكتمل", "Mark completed"), "cancel": ("ביטול הקמפיין", "إلغاء الحملة", "Cancel campaign"), "remove": ("הסרה", "إزالة", "Remove"),
 "save": ("שמירה", "حفظ", "Save"), "saved": ("נשמר.", "تم الحفظ.", "Saved."), "sent": ("הבקשה נשלחה.", "أُرسل الطلب.", "Request sent."),
 "e_forbidden": ("אין הרשאה.", "لا صلاحية.", "Not allowed."), "e_validation": ("יש שדה לא תקין.", "حقل غير صالح.", "A field isn't valid."), "e_failed": ("הפעולה נכשלה.", "فشلت العملية.", "That didn't work."),
 "e_ownBusiness": ("אי אפשר לשלוח בקשה לעסק שלכם.", "لا يمكن الإرسال لعملك.", "You can't send a request to your own business."), "e_needLine": ("בחרו לפחות שירות אחד.", "اختر خدمة واحدة على الأقل.", "Choose at least one service."),
 "homeTitle": ("מתכננים קמפיין שלם?", "تخطط لحملة كاملة؟", "Planning a whole campaign?"), "homeBody": ("עיצוב, צילום, דפוס ושילוט מכמה עסקים — תקציב אחד, השוואת הצעות ומעקב במקום אחד.", "تصميم وتصوير وطباعة ولافتات من عدة أعمال — ميزانية واحدة.", "Design, photo, print and signage from several businesses — one budget, compared offers, one place to follow it."), "homeCta": ("לבניית קמפיין", "بناء حملة", "Build a campaign"),
 # B2B purchasing (Business OS)
 "purchasing": ("רכש", "المشتريات", "Purchasing"), "purchasingSub": ("כל מה שהעסק קנה ב-TUNNEL: ספקים, הזמנות, הוצאה ושיוך לפרויקטים.", "كل ما اشتراه العمل في TUNNEL: الموردون والطلبات والإنفاق وربطها بالمشاريع.", "Everything the business bought on TUNNEL: suppliers, orders, spend and project links."),
 "suppliers": ("ספקים", "الموردون", "Suppliers"), "spend": ("הוצאה", "الإنفاق", "Spend"), "ordersN": ("הזמנות", "طلبات", "Orders"), "lastOrder": ("אחרונה", "الأخير", "Last"),
 "purchases": ("רכישות", "المشتريات", "Purchases"), "assign": ("שיוך", "ربط", "Assign"), "noPurchases": ("עדיין לא בוצעו רכישות מעסקים אחרים.", "لا مشتريات بعد.", "No purchases from other businesses yet."),
 "buyNew": ("לקנות מעסק אחר", "الشراء من عمل آخر", "Buy from another business"), "rfq": ("בקשת הצעת מחיר", "طلب عرض سعر", "Request a quote"),
}
for i, loc in enumerate(["he", "ar", "en"]):
    p = pathlib.Path(f"src/messages/{loc}.json"); d = json.loads(p.read_text())
    d["campaigns"] = {k: v[i] for k, v in S.items()}
    d["modules"]["purchasing"] = S["purchasing"][i]
    p.write_text(json.dumps(d, ensure_ascii=False, indent=2) + "\n")
print("ok")
