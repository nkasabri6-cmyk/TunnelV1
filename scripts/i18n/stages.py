"""Strings for order stages per field (M44). Run: python3 scripts/i18n/stages.py"""
import json, pathlib
S = {
 "title": ("שלבי ההזמנה", "مراحل الطلب", "Order stages"), "waitingYou": ("ממתין לכם", "بانتظاركم", "Waiting for you"),
 "waitingCustomer": ("ממתין ללקוח", "بانتظار العميل", "Waiting for the customer"), "waitingVendor": ("בטיפול העסק", "لدى العمل", "With the business"),
 "moveTo": ("העברה לשלב", "نقل إلى مرحلة", "Move to stage"), "noteForCustomer": ("הערה ללקוח (לא חובה)", "ملاحظة للعميل (اختياري)", "Note for the customer (optional)"),
 "update": ("עדכון השלב", "تحديث المرحلة", "Update stage"), "moved": ("השלב עודכן.", "تم تحديث المرحلة.", "Stage updated."), "movedTo": ("עבר לשלב: {stage}", "انتقل إلى: {stage}", "Moved to: {stage}"),
 "e_back": ("אי אפשר לחזור לשלב של סטטוס קודם.", "لا يمكن الرجوع لمرحلة حالة سابقة.", "You can't go back to an earlier status."), "e_shipping": ("ההזמנה הזו לא נשלחת במשלוח.", "هذا الطلب ليس للشحن.", "This order isn't shipped."),
 "e_forbidden": ("אין הרשאה.", "لا صلاحية.", "Not allowed."), "e_notInProgress": ("קודם צריך לאשר את ההזמנה.", "يجب قبول الطلب أولًا.", "Accept the order first."),
 "e_validation": ("יש שדה לא תקין.", "حقل غير صالح.", "A field isn't valid."), "e_failed": ("העדכון נכשל.", "فشل التحديث.", "That didn't work."),
}
ST = {  # key: (label he/ar/en, description he/ar/en)
 "received": (("ההזמנה התקבלה", "استُلم الطلب", "Order received"), ("העסק בודק את ההזמנה ומאשר אותה.", "يراجع العمل الطلب ويقبله.", "The business is reviewing and accepting the order.")),
 "accepted": (("אושרה", "قُبل", "Accepted"), ("העסק אישר ומתכונן להתחיל.", "قبل العمل ويستعد للبدء.", "Accepted; getting ready to start.")),
 "awaiting_file": (("ממתין לקובץ", "بانتظار الملف", "Waiting for your file"), ("העלו את קובץ ההדפסה בעמוד ההזמנה.", "ارفعوا ملف الطباعة في صفحة الطلب.", "Upload the print file on the order page.")),
 "file_check": (("בדיקת גרפיקה", "فحص التصميم", "Artwork check"), ("העסק בודק שהקובץ מתאים להדפסה.", "يفحص العمل ملاءمة الملف للطباعة.", "The business is checking the file is print-ready.")),
 "awaiting_approval": (("ממתין לאישורכם", "بانتظار موافقتكم", "Waiting for your approval"), ("אשרו את ההגהה כדי שנעבור לייצור.", "وافقوا على البروفة للانتقال للإنتاج.", "Approve the proof so production can start.")),
 "in_production": (("בייצור", "قيد الإنتاج", "In production"), ("ההזמנה מודפסת ומיוצרת.", "يُطبع الطلب ويُنتج.", "Your order is being printed and made.")),
 "quality_check": (("בקרת איכות", "مراقبة الجودة", "Quality check"), ("בודקים צבעים, חיתוך וכמויות.", "نفحص الألوان والقص والكميات.", "Checking colors, cutting and quantities.")),
 "ready": (("מוכן", "جاهز", "Ready"), ("ההזמנה מוכנה לאיסוף או למשלוח.", "الطلب جاهز للاستلام أو الشحن.", "Ready for pickup or shipping.")),
 "shipped": (("במשלוח", "قيد الشحن", "Shipped"), ("ההזמנה בדרך אליכם.", "الطلب في الطريق إليكم.", "On its way to you.")),
 "delivered": (("נמסר", "تم التسليم", "Delivered"), ("קיבלתם? אשרו שהכול תקין כדי לסגור את ההזמנה.", "استلمتم؟ أكدوا لإغلاق الطلب.", "Got it? Confirm everything's right to close the order.")),
 "completed": (("הושלם", "اكتمل", "Completed"), ("ההזמנה הושלמה.", "اكتمل الطلب.", "The order is complete.")),
 "brief_received": (("הבריף התקבל", "استُلم الموجز", "Brief received"), ("העסק עובר על הבריף.", "يراجع العمل الموجز.", "The business is going through your brief.")),
 "started": (("העבודה התחילה", "بدأ العمل", "Work started"), ("מחקר וכיוונים ראשונים.", "بحث واتجاهات أولى.", "Research and first directions.")),
 "sketch": (("טיוטה ראשונה", "مسودة أولى", "First draft"), ("מכינים טיוטה ראשונה או סקיצות להצגה.", "نُعدّ مسودة أولى أو رسومات للعرض.", "Preparing a first draft or sketches to show you.")),
 "feedback": (("ממתין למשוב שלכם", "بانتظار ملاحظاتكم", "Waiting for your feedback"), ("עברו על הטיוטה ושלחו הערות בצ׳אט או בקבצים.", "راجعوا المسودة وأرسلوا ملاحظاتكم.", "Review the draft and send your notes in chat or files.")),
 "revisions": (("תיקונים", "تعديلات", "Revisions"), ("מטמיעים את ההערות שלכם.", "ننفّذ ملاحظاتكم.", "Working your notes in.")),
 "approved": (("אושר", "اعتُمد", "Approved"), ("מכינים קבצים סופיים.", "نُعدّ الملفات النهائية.", "Preparing the final files.")),
 "booked": (("נקבע", "تم الحجز", "Booked"), ("התאריך שמור ביומן.", "التاريخ محجوز.", "The date is held in the calendar.")),
 "preproduction": (("הכנה לצילום", "تحضير للتصوير", "Pre-production"), ("שלחו פרטים, מוצרים ולוקיישן אם צריך.", "أرسلوا التفاصيل والمنتجات والموقع إن لزم.", "Send details, products and location if needed.")),
 "shoot": (("יום צילום", "يوم التصوير", "Shoot day"), ("הצילום מתבצע.", "يجري التصوير.", "The shoot is happening.")),
 "editing": (("עריכה", "مونتاج", "Editing"), ("בוחרים ועורכים את החומרים.", "نختار ونحرر المواد.", "Selecting and editing.")),
 "review": (("ממתין לצפייה שלכם", "بانتظار مشاهدتكم", "Waiting for your review"), ("צפו בטיוטה ושלחו הערות.", "شاهدوا المسودة وأرسلوا ملاحظات.", "Watch the draft and send notes.")),
 "onboarding": (("פתיחת עבודה", "بدء العمل", "Onboarding"), ("שלחו גישות, לוגו וחומרי מותג.", "أرسلوا الصلاحيات والشعار ومواد العلامة.", "Send access, logo and brand materials.")),
 "planning": (("תכנון", "تخطيط", "Planning"), ("בונים תוכנית ולוח תוכן.", "نبني خطة وجدول محتوى.", "Building the plan and content calendar.")),
 "creating": (("יצירת תוכן", "إنشاء المحتوى", "Creating content"), ("כותבים, מעצבים ומצלמים.", "نكتب ونصمم ونصوّر.", "Writing, designing and shooting.")),
 "client_review": (("ממתין לאישורכם", "بانتظار موافقتكم", "Waiting for your approval"), ("אשרו את התוכן לפני פרסום.", "وافقوا على المحتوى قبل النشر.", "Approve the content before it goes live.")),
 "live": (("באוויר", "منشور", "Live"), ("התוכן או הקמפיין פורסמו.", "نُشر المحتوى أو الحملة.", "The content or campaign is live.")),
 "measurement": (("מדידה", "قياس", "Measurement"), ("מודדים במקום.", "نقيس في الموقع.", "Measuring on site.")),
 "design": (("עיצוב", "تصميم", "Design"), ("מכינים הדמיה לשלט.", "نُعدّ محاكاة للافتة.", "Preparing a mock-up of the sign.")),
 "approval": (("ממתין לאישורכם", "بانتظار موافقتكم", "Waiting for your approval"), ("אשרו את ההדמיה והמידות.", "وافقوا على المحاكاة والقياسات.", "Approve the mock-up and sizes.")),
 "production": (("ייצור", "إنتاج", "Production"), ("השלט בייצור.", "اللافتة قيد الإنتاج.", "The sign is being made.")),
 "installation": (("התקנה", "تركيب", "Installation"), ("הצוות בדרך להתקנה.", "الفريق في طريقه للتركيب.", "The crew is on its way to install.")),
 "installed": (("הותקן", "تم التركيب", "Installed"), ("בדקו שהכול תקין ואשרו.", "تحققوا وأكّدوا.", "Check everything and confirm.")),
 "suppliers": (("ספקים", "موردون", "Suppliers"), ("סוגרים ספקים ולו״ז.", "نتفق مع الموردين والجدول.", "Booking suppliers and the schedule.")),
 "event_day": (("יום האירוע", "يوم الفعالية", "Event day"), ("האירוע מתקיים.", "الفعالية جارية.", "The event is happening.")),
 "wrap_up": (("סיכום", "ختام", "Wrap-up"), ("תמונות, סיכום ותוצרים.", "صور وملخص ومخرجات.", "Photos, summary and deliverables.")),
 "artwork_check": (("בדיקת קובץ", "فحص الملف", "Artwork check"), ("בודקים את הקובץ למדיה.", "نفحص الملف للوسيلة.", "Checking the file for the media.")),
 "printing": (("הדפסה", "طباعة", "Printing"), ("מדפיסים את הפרסום.", "نطبع الإعلان.", "Printing the ad.")),
 "in_progress": (("בעבודה", "قيد العمل", "In progress"), ("העסק עובד על ההזמנה.", "يعمل العمل على الطلب.", "The business is working on it.")),
}
for i, loc in enumerate(["he", "ar", "en"]):
    p = pathlib.Path(f"src/messages/{loc}.json"); d = json.loads(p.read_text())
    out = {k: v[i] for k, v in S.items()}
    for k, (lab, desc) in ST.items(): out[f"s_{k}"] = lab[i]; out[f"d_{k}"] = desc[i]
    d["stages"] = out
    p.write_text(json.dumps(d, ensure_ascii=False, indent=2) + "\n")
print("ok")
