"""Strings for lead forms, UTM links and conversions (M57). Run: python3 scripts/i18n/leads.py"""
import json, pathlib
S = {
 "pageTitle": ("טפסי לידים והמרות", "نماذج العملاء والتحويلات", "Lead forms and conversions"),
 "pageLead": ("דף לידים לכל קמפיין, קישורים עם מקור (UTM), וכמה לקוחות הביא כל מקור. כל פנייה נכנסת כליד ל-CRM ולצינור המכירות.", "صفحة عملاء لكل حملة وروابط بمصدر (UTM) وكم عميلًا جلب كل مصدر. كل طلب يدخل كعميل محتمل إلى CRM.", "A lead page per campaign, links with a source (UTM), and how many customers each source brought. Every request becomes a lead in your CRM and pipeline."),
 "convTitle": ("מה הביא כל מקור", "ماذا جلب كل مصدر", "What each source brought"), "period": ("תקופה", "الفترة", "Period"), "days": ("{n} ימים", "{n} يومًا", "{n} days"),
 "kLeads": ("לידים", "عملاء محتملون", "Leads"), "kWon": ("נסגרו", "أُغلقت", "Won"), "kSpend": ("הוצאות שיווק", "مصاريف التسويق", "Marketing spend"), "kCac": ("עלות ללקוח", "تكلفة العميل", "Cost per customer"),
 "cacHint": ("עלות ללקוח = הוצאות שיווק ופרסום שרשמתם במרכז הכספים (בלי תקציבי מדיה של לקוחות) חלקי עסקאות שנסגרו בתקופה.", "تكلفة العميل = مصاريف التسويق المسجّلة (دون ميزانيات وسائط العملاء) مقسومة على الصفقات المغلقة في الفترة.", "Cost per customer = the marketing and advertising expenses you recorded (excluding clients' media budgets) divided by deals won in the period."),
 "noLeads": ("עוד אין לידים בתקופה הזו.", "لا عملاء محتملين في هذه الفترة.", "No leads in this period yet."),
 "source": ("מקור", "المصدر", "Source"), "campaign": ("קמפיין", "الحملة", "Campaign"), "rate": ("המרה", "التحويل", "Conversion"), "wonValue": ("שווי שנסגר", "قيمة مغلقة", "Won value"),
 "formsTitle": ("הטפסים שלכם", "نماذجكم", "Your forms"), "noForms": ("עוד אין טפסים. צרו טופס ראשון לקמפיין.", "لا نماذج بعد. أنشئوا أول نموذج.", "No forms yet. Create one for your campaign."),
 "live": ("פעיל", "فعّال", "Live"), "off": ("כבוי", "متوقف", "Off"), "open": ("לדף הטופס", "صفحة النموذج", "Open page"), "utmTitle": ("קישור עם מקור (UTM)", "رابط بمصدر (UTM)", "Link with a source (UTM)"),
 "utmSource": ("מקור (source)", "المصدر (source)", "Source"), "utmMedium": ("ערוץ (medium)", "القناة (medium)", "Medium"), "utmCampaign": ("קמפיין (campaign)", "الحملة (campaign)", "Campaign"),
 "copy": ("העתקה", "نسخ", "Copy"), "copied": ("הועתק", "تم النسخ", "Copied"), "edit": ("עריכה", "تعديل", "Edit"), "save": ("שמירה", "حفظ", "Save"), "create": ("יצירת טופס", "إنشاء نموذج", "Create form"), "newForm": ("טופס חדש", "نموذج جديد", "New form"),
 "title": ("כותרת", "العنوان", "Title"), "slug": ("כתובת (אותיות לטיניות)", "العنوان (أحرف لاتينية)", "Address (latin letters)"), "intro": ("פתיח", "مقدمة", "Intro"),
 "dealTitle": ("שם העסקה בצינור", "اسم الصفقة", "Deal name in the pipeline"), "thankYou": ("הודעת תודה", "رسالة شكر", "Thank-you message"),
 "askEmail": ("לבקש אימייל", "طلب بريد", "Ask for email"), "askMessage": ("לבקש הודעה", "طلب رسالة", "Ask for a message"), "active": ("פעיל", "فعّال", "Active"),
 "saved": ("נשמר.", "تم الحفظ.", "Saved."), "created": ("הטופס נוצר.", "تم إنشاء النموذج.", "Form created."),
 "e_slug": ("כתובת: אותיות לטיניות קטנות, ספרות ומקפים.", "العنوان: أحرف لاتينية صغيرة وأرقام وشرطات.", "Address: lowercase latin letters, digits and dashes."),
 "e_duplicate": ("כבר יש טופס בכתובת הזו.", "يوجد نموذج بهذا العنوان.", "A form with this address exists."), "e_forbidden": ("אין הרשאה.", "لا صلاحية.", "Not allowed."), "e_validation": ("יש שדה לא תקין.", "حقل غير صالح.", "A field isn't valid."), "e_failed": ("השמירה נכשלה.", "فشل الحفظ.", "Saving failed."),
 "fName": ("שם מלא", "الاسم الكامل", "Full name"), "fPhone": ("טלפון", "الهاتف", "Phone"), "fEmail": ("אימייל (לא חובה)", "البريد (اختياري)", "Email (optional)"), "fMessage": ("במה נוכל לעזור?", "كيف نساعدكم؟", "How can we help?"),
 "send": ("שליחה", "إرسال", "Send"), "thanks": ("תודה! נחזור אליכם בהקדם.", "شكرًا! سنعود إليكم قريبًا.", "Thanks! We'll get back to you soon."),
 "s_name": ("כתבו שם מלא.", "اكتبوا الاسم الكامل.", "Write your full name."), "s_phone": ("מספר הטלפון לא תקין.", "رقم الهاتف غير صالح.", "That phone number isn't valid."), "s_email": ("האימייל לא תקין.", "البريد غير صالح.", "That email isn't valid."),
 "s_limit": ("שלחתם כבר כמה פעמים. נסו שוב בעוד שעה.", "أرسلتم عدة مرات. حاولوا بعد ساعة.", "You've sent this a few times. Try again in an hour."), "s_not_found": ("הטופס לא פעיל.", "النموذج غير فعّال.", "This form isn't active."), "s_failed": ("השליחה נכשלה. נסו שוב.", "فشل الإرسال. حاولوا مجددًا.", "Sending failed. Try again."),
 "consent": ("הפרטים נשלחים לעסק בלבד כדי לחזור אליכם.", "تُرسل التفاصيل للعمل فقط ليعود إليكم.", "Your details go only to the business so it can get back to you."),
 "viaTunnel": ("דף זה מופעל דרך TUNNEL", "هذه الصفحة عبر TUNNEL", "This page runs on TUNNEL"),
}
for i, loc in enumerate(["he", "ar", "en"]):
    p = pathlib.Path(f"src/messages/{loc}.json"); d = json.loads(p.read_text())
    d["leads"] = {k: v[i] for k, v in S.items()}
    d["cc"]["nav_forms"] = ["טפסי לידים", "نماذج العملاء", "Lead forms"][i]
    p.write_text(json.dumps(d, ensure_ascii=False, indent=2) + "\n")
print("ok")
