# Customer app chrome + screens (he / ar / en). Run: python3 scripts/i18n/customer.py
import json, pathlib
T = {}
def k(key, he, ar, en): T[key] = (he, ar, en)
k("tabHome", "בית", "الرئيسية", "Home"); k("tabSearch", "חיפוש", "بحث", "Search"); k("tabOrders", "הזמנות", "الطلبات", "Orders")
k("tabFavorites", "מועדפים", "المفضلة", "Favorites"); k("tabAccount", "חשבון", "الحساب", "Account")
k("searchShort", "מה צריך היום?", "ماذا تحتاج اليوم؟", "What do you need today?")
k("cartCount", "{count, plural, =0 {סל ריק} one {פריט אחד בסל} other {# פריטים בסל}}", "{count, plural, =0 {السلة فارغة} one {عنصر واحد في السلة} other {# عناصر في السلة}}", "{count, plural, =0 {Cart is empty} one {1 item in cart} other {# items in cart}}")
k("forBusiness", "לעסקים", "للأعمال", "For business")
k("businessCenter", "Business Center", "Business Center", "Business Center")
k("businessCenterHint", "ניהול העסק, הזמנות שהתקבלו, צוות וכספים", "إدارة العمل والطلبات المستلمة والفريق والمالية", "Run your business: incoming orders, team, finance")
k("adminLink", "ניהול TUNNEL", "إدارة TUNNEL", "TUNNEL admin")
# home
k("heroTitle", "כל מה שהעסק שלך צריך כדי להיראות מצוין", "كل ما يحتاجه عملك ليبدو رائعًا", "Everything your business needs to look great")
k("heroSub", "דפוס, עיצוב, צילום, שלטים וסושיאל — מעסקים בדוקים, עם מחיר ברור ומעקב עד המסירה.", "طباعة وتصميم وتصوير ولافتات وسوشيال — من أعمال موثوقة، بسعر واضح ومتابعة حتى التسليم.", "Print, design, photography, signs and social — from checked businesses, with clear prices and tracking to delivery.")
k("categories", "מה מחפשים?", "عمّ تبحث؟", "What are you looking for?")
k("allCategories", "כל התחומים", "كل المجالات", "All categories")
k("promoTitle", "שלטי חוצות עכשיו ב-TUNNEL", "لوحات طرقية الآن في TUNNEL", "Billboards are now on TUNNEL")
k("promoBody", "אתרים בצירים מרכזיים, תמחור שקוף והזמנה בכמה לחיצות.", "مواقع على محاور رئيسية، أسعار شفافة وحجز بنقرات قليلة.", "Sites on main routes, transparent pricing and booking in a few taps.")
k("promoCta", "לשלטי החוצות", "إلى اللوحات الطرقية", "See billboards")
k("againPromoTitle", "הזמנתם פעם? אפשר שוב בלחיצה", "طلبت سابقًا؟ اطلب مجددًا بنقرة", "Ordered before? Again in one tap")
k("againPromoBody", "אותן אפשרויות ואותו בריף — נכנס ישר לסל.", "نفس الخيارات ونفس الملخص — مباشرة إلى السلة.", "Same options, same brief — straight to the cart.")
# store
k("store", "חנות", "متجر", "Store")
k("products", "מוצרים ושירותים", "منتجات وخدمات", "Products & services")
k("work", "עבודות", "أعمال", "Work")
k("reviews", "ביקורות", "تقييمات", "Reviews")
k("about", "אודות", "من نحن", "About")
k("from", "החל מ-", "ابتداءً من", "From")
k("byQuote", "לפי הצעת מחיר", "حسب عرض سعر", "By quote")
k("days", "{count, plural, one {יום אחד} other {# ימים}}", "{count, plural, one {يوم واحد} other {# أيام}}", "{count, plural, one {1 day} other {# days}}")
k("serves", "מגיעים ל: {areas}", "يخدمون: {areas}", "Serves: {areas}")
k("newBadge", "חדש", "جديد", "New")
k("message", "הודעה לעסק", "رسالة للعمل", "Message")
k("seeStore", "לחנות", "إلى المتجر", "Visit store")
# orders (customer)
k("myOrders", "ההזמנות שלי", "طلباتي", "My orders")
k("active", "פעילות", "نشطة", "Active"); k("past", "קודמות", "سابقة", "Past")
k("noOrders", "עוד אין הזמנות. מצאו משהו שמתאים לעסק שלכם.", "لا توجد طلبات بعد. ابحث عما يناسب عملك.", "No orders yet. Find something for your business.")
k("startShopping", "למסך הבית", "إلى الرئيسية", "Start browsing")
k("orderNo", "הזמנה {number}", "طلب {number}", "Order {number}")
k("track", "מעקב", "متابعة", "Tracking")
for s, (he, ar, en) in {"pending_vendor": ("נשלחה לעסק", "أُرسل للعمل", "Sent to the business"), "accepted": ("העסק אישר", "قبل العمل", "Accepted"),
    "in_production": ("בהכנה", "قيد التحضير", "Being made"), "ready": ("מוכנה", "جاهز", "Ready"), "shipped": ("בדרך אליך", "في الطريق إليك", "On the way"),
    "delivered": ("נמסרה", "تم التسليم", "Delivered"), "completed": ("הושלמה", "اكتمل", "Completed"), "declined": ("העסק לא יכול לבצע", "اعتذر العمل", "Declined"), "cancelled": ("בוטלה", "أُلغي", "Cancelled")}.items():
    k(f"st_{s}", he, ar, en)
for s, (he, ar, en) in {"pending_vendor": ("העסק בודק את ההזמנה ויאשר בקרוב.", "يراجع العمل الطلب وسيؤكده قريبًا.", "The business is reviewing your order."),
    "accepted": ("ההזמנה אושרה. אם צריך — יישלח אליך קובץ לאישור.", "تم قبول الطلب. إن لزم ستصلك بروفة للموافقة.", "Accepted. If needed, you'll get a proof to approve."),
    "in_production": ("העבודה בהכנה.", "العمل قيد التحضير.", "Your order is being made."), "ready": ("מוכן! מחכה לאיסוף או למשלוח.", "جاهز! بانتظار الاستلام أو الشحن.", "Ready for pickup or delivery."),
    "shipped": ("ההזמנה בדרך.", "الطلب في الطريق.", "Your order is on its way."), "delivered": ("נמסר. הכול תקין? אשרו קבלה.", "تم التسليم. كل شيء جيد؟ أكّد الاستلام.", "Delivered. All good? Confirm receipt."),
    "completed": ("ההזמנה הושלמה. תודה!", "اكتمل الطلب. شكرًا!", "Completed. Thank you!"), "declined": ("העסק לא יכול לבצע את ההזמנה. הסיבה מופיעה למטה.", "لا يستطيع العمل تنفيذ الطلب. السبب أدناه.", "The business can't take this order. See why below."),
    "cancelled": ("ההזמנה בוטלה.", "تم إلغاء الطلب.", "This order was cancelled.")}.items():
    k(f"sd_{s}", he, ar, en)
k("step_placed", "הוזמן", "طُلب", "Placed"); k("step_accepted", "אושר", "قُبل", "Accepted"); k("step_making", "בהכנה", "تحضير", "Making")
k("step_ready", "מוכן", "جاهز", "Ready"); k("step_delivered", "נמסר", "سُلّم", "Delivered")
k("whatOrdered", "מה הזמנת", "ما طلبته", "What you ordered")
k("yourFiles", "קבצים", "الملفات", "Files")
k("uploadHint", "קובץ לדפוס, לוגו או תמונות השראה — העסק רואה אותם מיד.", "ملف طباعة أو شعار أو صور مرجعية — يراها العمل فورًا.", "Print file, logo or references — the business sees them right away.")
k("payment", "תשלום", "الدفع", "Payment")
k("payNote", "התשלום מתואם ישירות מול העסק עד שתופעל סליקה ב-TUNNEL.", "يتم ترتيب الدفع مباشرة مع العمل حتى تفعيل الدفع في TUNNEL.", "Payment is arranged directly with the business until TUNNEL checkout opens.")
k("chat", "צ׳אט עם העסק", "محادثة مع العمل", "Chat with the business")
k("help", "צריך עזרה?", "تحتاج مساعدة؟", "Need help?")
k("confirmReceipt", "קיבלתי, הכול תקין", "استلمت، كل شيء جيد", "Received, all good")
k("cancelOrder", "ביטול ההזמנה", "إلغاء الطلب", "Cancel order")
k("reasonPlaceholder", "למה מבטלים? (חובה)", "لماذا الإلغاء؟ (إلزامي)", "Why cancel? (required)")
k("backToOrders", "להזמנות", "إلى الطلبات", "Orders")
k("total", "סה״כ", "المجموع", "Total")
k("itemsCount", "{count, plural, one {פריט אחד} other {# פריטים}}", "{count, plural, one {عنصر واحد} other {# عناصر}}", "{count, plural, one {1 item} other {# items}}")
# proof approval
k("proofTitle", "הגהה מחכה לאישור שלך", "بروفة بانتظار موافقتك", "A proof is waiting for you")
k("proofBody", "בדקו טקסטים, מספרי טלפון וצבעים. אחרי האישור העבודה עוברת לייצור.", "تحقق من النصوص والأرقام والألوان. بعد الموافقة ينتقل العمل للإنتاج.", "Check texts, numbers and colors. After approval it goes to production.")
k("approveProof", "מאשר/ת — אפשר להדפיס", "أوافق — يمكن الطباعة", "Approve — go ahead")
k("requestChanges", "צריך תיקון", "يحتاج تعديل", "Request changes")
k("changesPlaceholder", "מה לתקן?", "ماذا يجب تعديله؟", "What should change?")
k("proofApproved", "אישרת את ההגהה", "وافقت على البروفة", "You approved the proof")
k("proofChanges", "ביקשת תיקון", "طلبت تعديلًا", "You asked for changes")
k("viewProof", "צפייה בהגהה", "عرض البروفة", "View proof")
# favorites / account
k("favoritesTitle", "מועדפים", "المفضلة", "Favorites")
k("noFavorites", "עוד לא שמרתם עסקים. לחצו על הלב בדף של עסק שאהבתם.", "لم تحفظ أعمالًا بعد. اضغط على القلب في صفحة عمل أعجبك.", "No favorites yet. Tap the heart on a business you like.")
k("accountTitle", "החשבון שלי", "حسابي", "My account")
k("signedInAs", "מחובר/ת כ־{name}", "متصل كـ{name}", "Signed in as {name}")
k("myMessages", "הודעות", "الرسائل", "Messages")
k("mySupport", "פניות לשירות", "طلبات الدعم", "Support requests")
k("language", "שפה", "اللغة", "Language")
k("legal", "תנאים ופרטיות", "الشروط والخصوصية", "Terms & privacy")
k("logout", "התנתקות", "تسجيل الخروج", "Log out")
k("loginTitle", "התחברו כדי להמשיך", "سجّل الدخول للمتابعة", "Log in to continue")
k("loginBody", "ההזמנות, המועדפים וההודעות שלכם מחכים כאן.", "طلباتك ومفضلتك ورسائلك بانتظارك هنا.", "Your orders, favorites and messages are here.")
k("loginCta", "התחברות", "تسجيل الدخول", "Log in")
k("personalNote", "נפתח עבורכם חשבון אישי להזמנות — אפשר להוסיף פרטי חברה בהמשך.", "سنفتح لك حسابًا شخصيًا للطلبات — يمكن إضافة بيانات الشركة لاحقًا.", "We'll open a personal account for your orders — you can add company details later.")
k("continueOrder", "המשך להזמנה", "متابعة الطلب", "Continue to order")
k("unread", "{count} חדשות", "{count} جديدة", "{count} new")
root = pathlib.Path(__file__).resolve().parents[2] / "src/messages"
for i, loc in enumerate(["he", "ar", "en"]):
    p = root / f"{loc}.json"; d = json.loads(p.read_text())
    d["app"] = {key: v[i] for key, v in T.items()}
    p.write_text(json.dumps(d, ensure_ascii=False, indent=2) + "\n")
print(len(T), "customer keys")
