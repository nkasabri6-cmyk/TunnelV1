"""Help center articles (5.12, 5.16). Plain, accurate to what the platform does today. Run: python3 scripts/i18n/help.py"""
import json, pathlib
T = {
 "title": ("מרכז העזרה", "مركز المساعدة", "Help center"),
 "lead": ("תשובות קצרות לשאלות הנפוצות. לא מצאתם? פתחו פנייה ונחזור אליכם.", "إجابات قصيرة للأسئلة الشائعة. لم تجدوا؟ افتحوا طلبًا وسنعود إليكم.", "Short answers to common questions. Didn't find it? Open a request and we'll get back to you."),
 "search": ("חיפוש בעזרה", "بحث في المساعدة", "Search help"), "noMatch": ("אין תוצאות. נסו מילה אחרת או פתחו פנייה.", "لا نتائج. جرّبوا كلمة أخرى أو افتحوا طلبًا.", "No results. Try another word or open a request."),
 "contactTitle": ("צריכים עזרה מאדם?", "تحتاجون مساعدة من شخص؟", "Need a person?"),
 "contactSignedIn": ("פתחו פנייה לצוות TUNNEL. אפשר לצרף קבצים ולהעביר למנהל אם צריך.", "افتحوا طلبًا لفريق TUNNEL. يمكن إرفاق ملفات والتصعيد لمدير.", "Open a request to the TUNNEL team. You can attach files and escalate to a manager."),
 "contactSignedOut": ("התחברו כדי לפתוח פנייה ולעקוב אחריה.", "سجّلوا الدخول لفتح طلب ومتابعته.", "Sign in to open a request and follow it."),
 "openTicket": ("פתיחת פנייה", "فتح طلب", "Open a request"), "signIn": ("התחברות", "تسجيل الدخول", "Sign in"),
 "g_ordering": ("הזמנות", "الطلبات", "Ordering"), "g_files": ("קבצים ודפוס", "الملفات والطباعة", "Files and print"), "g_money": ("תשלומים וחשבוניות", "الدفع والفواتير", "Payments and invoices"),
 "g_business": ("לעסקים", "للأعمال", "For businesses"), "g_account": ("חשבון ופרטיות", "الحساب والخصوصية", "Account and privacy"),
}
A = [
 ("ordering", "how-to-order", ("איך מזמינים ב-TUNNEL?", "كيف أطلب في TUNNEL؟", "How do I order on TUNNEL?"),
  ("1. בוחרים מוצר או שירות מעסק שאושר.\n2. ממלאים אפשרויות (כמות, נייר, מידות) ובריף קצר; המחיר מחושב מיד.\n3. מעלים קבצים אם יש.\n4. שולחים את ההזמנה לעסק. העסק מאשר או מציע שינוי.\n5. העסק שולח הגהה, ואתם מאשרים או מבקשים תיקון. כשנשלחה הגהה, הייצור לא מתחיל לפני האישור שלכם.\n6. איסוף, משלוח או מסירה דיגיטלית, ובסוף ביקורת.",
   "1. اختاروا منتجًا أو خدمة من عمل معتمد.\n2. املأوا الخيارات وموجزًا قصيرًا؛ يُحسب السعر فورًا.\n3. ارفعوا الملفات إن وُجدت.\n4. أرسلوا الطلب للعمل، فيوافق أو يقترح تعديلًا.\n5. يرسل العمل بروفة فتوافقون أو تطلبون تصحيحًا. عند إرسال بروفة لا يبدأ الإنتاج قبل موافقتكم.\n6. استلام أو شحن أو تسليم رقمي، ثم تقييم.",
   "1. Choose a product or service from an approved business.\n2. Fill in the options (quantity, paper, size) and a short brief; the price is calculated right away.\n3. Upload files if you have them.\n4. Send the order. The business accepts it or suggests a change.\n5. The business sends a proof; you approve it or ask for changes. Once a proof is sent, production doesn't start before you approve it.\n6. Pickup, delivery or digital handover, and then a review.")),
 ("ordering", "quotes", ("מתי מבקשים הצעת מחיר במקום להזמין?", "متى أطلب عرض سعر بدل الطلب؟", "When should I ask for a quote instead?"),
  ("כשהעבודה לא סטנדרטית — קמפיין, צילום, שלט במידה מיוחדת. כותבים בקשה אחת, עסקים מתאימים שולחים הצעות, ואתם בוחרים. ההצעה שאושרה הופכת להזמנה.", "عندما يكون العمل غير قياسي — حملة أو تصوير أو لافتة بمقاس خاص. تكتبون طلبًا واحدًا وترسل الأعمال المناسبة عروضًا فتختارون.", "When the job isn't standard — a campaign, a shoot, a sign in a special size. You write one request, matching businesses send quotes, and you choose. The accepted quote becomes an order.")),
 ("ordering", "changes", ("אפשר לבקש תיקונים?", "هل يمكن طلب تعديلات؟", "Can I ask for changes?"),
  ("כן. בכל הזמנה רואים כמה סבבי תיקונים כלולים וכמה נוצלו. כל גרסה נשמרת עם מספר, ואפשר לאשר רק את הגרסה האחרונה.", "نعم. ترون في كل طلب عدد جولات التعديل المشمولة والمستخدمة. تُحفظ كل نسخة برقم.", "Yes. Each order shows how many revision rounds are included and used. Every version is kept with a number, and only the latest one can be approved.")),
 ("files", "print-ready", ("איך מכינים קובץ לדפוס?", "كيف أجهّز ملفًا للطباعة؟", "How do I prepare a print file?"),
  ("PDF במידת המוצר, עם 3 מ״מ גלישה מכל צד, גופנים מוטמעים, ובצבעי CMYK. תמונות ב-300 DPI בגודל ההדפסה. כשמצרפים קובץ לדפוס, המערכת בודקת אותו אוטומטית ומסבירה מה לתקן — העסק עדיין בודק בעצמו.", "PDF بمقاس المنتج مع 3 مم من كل جانب، وخطوط مضمّنة، وألوان CMYK. صور بدقة 300 DPI. عند إرفاق ملف للطباعة يُفحص تلقائيًا ويشرح ما يجب إصلاحه.", "A PDF at the product's size, with 3 mm bleed on every side, embedded fonts, in CMYK. Images at 300 DPI at print size. When you attach a print file, the system checks it and explains what to fix — the business still reviews it.")),
 ("files", "brand-files", ("איך שולחים לוגו וגופנים בלי לשלוח כל פעם מחדש?", "كيف أرسل الشعار والخطوط دون إعادة الإرسال؟", "How do I send my logo and fonts without resending them?"),
  ("שומרים אותם פעם אחת במרכז המותג של סביבת העבודה, ובכל הזמנה מסמנים אילו קבצים העסק יכול לראות. אפשר להפסיק לשתף בכל רגע.", "احفظوها مرة واحدة في مركز العلامة، وفي كل طلب اختاروا الملفات التي يراها العمل. يمكن إيقاف المشاركة في أي وقت.", "Keep them once in your workspace's brand center, and on each order tick which files the business may see. You can stop sharing at any time.")),
 ("files", "privacy-files", ("מי רואה את הקבצים שלי?", "من يرى ملفاتي؟", "Who sees my files?"),
  ("רק אתם והעסק שבהזמנה. הקבצים נשמרים באחסון פרטי ונפתחים בקישור זמני. צוות TUNNEL לא פותח את הקבצים, חוץ מראיות שצירפתם למחלוקת.", "أنتم والعمل في الطلب فقط. تُحفظ الملفات في تخزين خاص وتُفتح برابط مؤقت. لا يفتح فريق TUNNEL الملفات إلا الأدلة المرفقة لنزاع.", "Only you and the business on the order. Files are kept in private storage and open through a temporary link. The TUNNEL team doesn't open them, except evidence you attach to a dispute.")),
 ("money", "payments", ("איך משלמים?", "كيف أدفع؟", "How do I pay?"),
  ("התשלום בכרטיס יופעל כשיחובר ספק סליקה. TUNNEL לא מחזיקה את כספי הלקוחות: התשלום עובר דרך ספק סליקה מורשה. עמלת TUNNEL היא 10% לפני מע״מ, בלי משלוח.", "سيُفعّل الدفع بالبطاقة عند ربط مزود دفع. لا تحتفظ TUNNEL بأموال الزبائن. عمولة TUNNEL ‏10% قبل الضريبة دون الشحن.", "Card payment goes live once a payment provider is connected. TUNNEL doesn't hold customers' money: payment goes through a licensed provider. TUNNEL's commission is 10% before VAT, excluding shipping.")),
 ("money", "invoices", ("מי מוציא חשבונית מס?", "من يصدر الفاتورة الضريبية؟", "Who issues the tax invoice?"),
  ("העסק שביצע את העבודה מוציא את החשבונית. אישור הזמנה ומסמכים פנימיים במערכת אינם חשבונית מס.", "العمل الذي نفّذ العمل يصدر الفاتورة. تأكيد الطلب والمستندات الداخلية ليست فاتورة ضريبية.", "The business that did the work issues the invoice. Order confirmations and internal documents in the system are not tax invoices.")),
 ("money", "refunds", ("מה קורה אם משהו השתבש?", "ماذا لو حدث خطأ؟", "What if something went wrong?"),
  ("פונים לעסק דרך ההזמנה. אם לא מגיעים להסכמה, פותחים מחלוקת עם תמונות והסבר. צוות TUNNEL בודק ומחליט על החזר מלא או חלקי.", "تواصلوا مع العمل عبر الطلب. إن لم تتفقوا افتحوا نزاعًا بصور وشرح، ويقرّر فريق TUNNEL الاسترداد الكامل أو الجزئي.", "Talk to the business through the order. If you can't agree, open a dispute with photos and an explanation. The TUNNEL team reviews it and decides on a full or partial refund.")),
 ("business", "join", ("איך עסק מצטרף?", "كيف ينضم عمل؟", "How does a business join?"),
  ("ממלאים בקשת הצטרפות עם פרטי העסק והמסמכים. צוות TUNNEL בודק, ואחרי אישור נשלח קישור אישי לפתיחת סביבת העבודה. החנות מתפרסמת רק אחרי שהיא מוכנה.", "املأوا طلب انضمام بتفاصيل العمل والمستندات. يراجعه فريق TUNNEL وبعد الموافقة يُرسل رابط شخصي لفتح مساحة العمل.", "Fill in a join request with the business details and documents. The TUNNEL team reviews it and, once approved, sends a personal link to open your workspace. The store goes public only when it's ready.")),
 ("business", "workspace", ("מה יש בסביבת העבודה של העסק?", "ماذا يوجد في مساحة عمل العمل؟", "What's in a business workspace?"),
  ("חנות ומחירון, הזמנות והצעות מחיר, לקוחות וצינור מכירות, חוזים, פרויקטים ואבני דרך, תפעול לפי סוג העסק, הכנסות והוצאות, גבייה, צ׳אט צוות, מרכז מותג ומרכז סושיאל.", "متجر وتسعير، طلبات وعروض أسعار، عملاء وخط مبيعات، عقود، مشاريع ومراحل، تشغيل حسب نوع العمل، دخل ومصاريف، تحصيل، دردشة فريق، مركز علامة ومركز سوشيال.", "A store and price list, orders and quotes, clients and a sales pipeline, contracts, projects and milestones, operations by business type, income and expenses, collection, team chat, a brand center and a social center.")),
 ("account", "two-step", ("איך מוסיפים אימות דו-שלבי?", "كيف أضيف التحقق بخطوتين؟", "How do I turn on two-step verification?"),
  ("בחשבון ← אבטחה: סורקים קוד באפליקציית אימות (Google Authenticator, Microsoft Authenticator ודומות) ומקלידים את הקוד שמופיע.", "في الحساب ← الأمان: امسحوا الرمز بتطبيق تحقق واكتبوا الرمز الظاهر.", "In Account → Security: scan the code with an authenticator app (Google Authenticator, Microsoft Authenticator or similar) and type the code it shows.")),
 ("account", "privacy", ("איך מנהלים הודעות ופרטיות?", "كيف أدير الإشعارات والخصوصية؟", "How do I manage notifications and privacy?"),
  ("בחשבון ← העדפות הודעות בוחרים מה לקבל ובאיזה ערוץ. הודעות חיוניות (אבטחה, הזמנות) נשארות. מדיניות הפרטיות נמצאת בתחתית כל עמוד.", "في الحساب ← تفضيلات الإشعارات اختاروا ما تتلقون وبأي قناة. تبقى الرسائل الأساسية. سياسة الخصوصية أسفل كل صفحة.", "In Account → Notification preferences choose what you get and on which channel. Essential messages (security, orders) stay on. The privacy policy is at the bottom of every page.")),
]
for i, loc in enumerate(["he", "ar", "en"]):
    p = pathlib.Path(f"src/messages/{loc}.json"); d = json.loads(p.read_text())
    h = {k: v[i] for k, v in T.items()}
    h["articles"] = [{"group": g, "id": a, "q": q[i], "a": ans[i]} for g, a, q, ans in A]
    d["help"] = h
    d["footer"]["help"] = ["מרכז העזרה", "مركز المساعدة", "Help center"][i]
    p.write_text(json.dumps(d, ensure_ascii=False, indent=2) + "\n")
print("ok", len(A))
