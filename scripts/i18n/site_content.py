"""Strings for site content: banners and landing pages (M54). Run: python3 scripts/i18n/site_content.py"""
import json, pathlib
S = {
 "adminNav": ("תוכן האתר", "محتوى الموقع", "Site content"), "adminTitle": ("תוכן האתר", "محتوى الموقع", "Site content"),
 "adminLead": ("באנרים בדף הבית ובדפי הקטגוריות, ודפי נחיתה לפתרונות, לסוגי עסקים ולמבצעים. רק מנהלי TUNNEL עורכים, וכל שינוי נרשם ביומן.", "لافتات في الصفحة الرئيسية وصفحات الفئات، وصفحات هبوط للحلول وأنواع الأعمال والعروض. يحرّرها مدراء TUNNEL فقط، وكل تغيير يُسجَّل.", "Banners on the home and category pages, and landing pages for solutions, business types and promotions. Only TUNNEL admins edit, and every change is logged."),
 "pages": ("דפי נחיתה", "صفحات الهبوط", "Landing pages"), "newPage": ("דף נחיתה חדש", "صفحة هبوط جديدة", "New landing page"), "editPage": ("עריכת דף נחיתה", "تعديل صفحة الهبوط", "Edit landing page"),
 "noPages": ("עוד אין דפי נחיתה.", "لا صفحات هبوط بعد.", "No landing pages yet."), "banners": ("באנרים", "اللافتات", "Banners"), "newBanner": ("באנר חדש", "لافتة جديدة", "New banner"),
 "noBanners": ("עוד אין באנרים.", "لا لافتات بعد.", "No banners yet."), "view": ("צפייה בדף", "عرض الصفحة", "View page"),
 "placement": ("מיקום", "الموقع", "Placement"), "pl_home_top": ("דף הבית — למעלה", "الرئيسية — أعلى", "Home — top"), "pl_home_mid": ("דף הבית — באמצע", "الرئيسية — وسط", "Home — middle"), "pl_category": ("דף קטגוריה", "صفحة فئة", "Category page"),
 "category": ("קטגוריה (לבאנר קטגוריה)", "الفئة (للافتة فئة)", "Category (for a category banner)"), "tone": ("גוון", "اللون", "Tone"),
 "tone_cassis": ("קסיס", "كاسيس", "Cassis"), "tone_blue": ("כחול קריר", "أزرق بارد", "Cool Blue"), "tone_cream": ("שמנת", "كريمي", "Cream"),
 "title": ("כותרת", "العنوان", "Title"), "body": ("טקסט", "النص", "Text"), "cta": ("טקסט הכפתור", "نص الزر", "Button text"), "intro": ("פתיח", "مقدمة", "Intro"),
 "href": ("קישור פנימי", "رابط داخلي", "Internal link"), "starts": ("מתאריך", "من تاريخ", "From"), "ends": ("עד תאריך", "حتى تاريخ", "Until"), "sort": ("סדר", "الترتيب", "Order"),
 "active": ("פעיל", "مفعّل", "Active"), "live": ("מוצג באתר", "معروض", "Live"), "notLive": ("לא מוצג", "غير معروض", "Not live"),
 "save": ("שמירה", "حفظ", "Save"), "create": ("יצירה", "إنشاء", "Create"), "delete": ("מחיקה", "حذف", "Delete"),
 "slug": ("כתובת (אותיות לטיניות)", "العنوان (أحرف لاتينية)", "Address (latin letters)"), "kind": ("סוג", "النوع", "Kind"), "status": ("מצב", "الحالة", "Status"),
 "kind_solution": ("פתרון", "حل", "Solution"), "kind_business_type": ("סוג עסק", "نوع عمل", "Business type"), "kind_promotion": ("מבצע", "عرض", "Promotion"),
 "st_draft": ("טיוטה", "مسودة", "Draft"), "st_published": ("פורסם", "منشور", "Published"),
 "text": ("פסקה {n}", "فقرة {n}", "Paragraph {n}"), "blockCategories": ("קטגוריות להצגה", "فئات للعرض", "Categories to show"),
 "blockBusinesses": ("עסקים לפי סוג", "أعمال حسب النوع", "Businesses by type"), "blockServices": ("שירותים מתתי־קטגוריות", "خدمات من فئات فرعية", "Services from sub-categories"),
 "blockDeals": ("להציג עסקים עם מבצעים פעילים", "عرض أعمال بعروض فعّالة", "Show businesses with active deals"),
 "saved": ("נשמר.", "تم الحفظ.", "Saved."), "created": ("נוצר.", "تم الإنشاء.", "Created."), "deleted": ("נמחק.", "تم الحذف.", "Deleted."),
 "e_forbidden": ("אין הרשאה.", "لا صلاحية.", "Not allowed."), "e_titleHe": ("כותרת בעברית חובה.", "العنوان بالعبرية إلزامي.", "A Hebrew title is required."),
 "e_href": ("הקישור חייב להיות פנימי ולהתחיל ב-/.", "يجب أن يكون الرابط داخليًا ويبدأ بـ /.", "The link must be internal and start with /."),
 "e_category": ("בחרו קטגוריה לבאנר קטגוריה.", "اختاروا فئة للافتة الفئة.", "Choose a category for a category banner."),
 "e_slug": ("כתובת: אותיות לטיניות קטנות, ספרות ומקפים.", "العنوان: أحرف لاتينية صغيرة وأرقام وشرطات.", "Address: lowercase latin letters, digits and dashes."),
 "e_duplicate": ("הכתובת כבר בשימוש.", "العنوان مستخدم.", "That address is taken."), "e_validation": ("יש שדה לא תקין.", "حقل غير صالح.", "A field isn't valid."), "e_failed": ("השמירה נכשלה.", "فشل الحفظ.", "Saving failed."),
}
L = {
 "kind_solution": ("פתרון", "حل", "Solution"), "kind_business_type": ("לעסקים", "للأعمال", "For businesses"), "kind_promotion": ("מבצע", "عرض", "Promotion"),
 "ctaRequest": ("שליחת בקשה להצעות מחיר", "إرسال طلب عروض أسعار", "Ask for quotes"), "ctaSell": ("הצטרפות כעסק", "الانضمام كعمل", "Join as a business"),
 "browse": ("לכל השירותים", "كل الخدمات", "Browse services"), "categories": ("מה אפשר להזמין", "ماذا يمكن أن تطلبوا", "What you can order"),
 "businesses": ("עסקים מומלצים", "أعمال مقترحة", "Businesses to start with"), "services": ("שירותים", "خدمات", "Services"), "deals": ("עסקים עם מבצעים עכשיו", "أعمال بعروض الآن", "Businesses with deals now"),
 "noneYet": ("עוד אין כאן תוצאות.", "لا نتائج هنا بعد.", "Nothing here yet."),
 "closingTitle": ("מתחילים בבקשה אחת", "تبدأون بطلب واحد", "Start with one request"),
 "closingBody": ("מתארים מה צריך, ומקבלים הצעות מעסקים שאושרו ב-TUNNEL.", "صِفوا ما تحتاجون واحصلوا على عروض من أعمال معتمدة في TUNNEL.", "Describe what you need and get quotes from businesses approved on TUNNEL."),
}
for i, loc in enumerate(["he", "ar", "en"]):
    p = pathlib.Path(f"src/messages/{loc}.json"); d = json.loads(p.read_text())
    d["siteContent"] = {k: v[i] for k, v in S.items()}
    d["landing"] = {k: v[i] for k, v in L.items()}
    p.write_text(json.dumps(d, ensure_ascii=False, indent=2) + "\n")
print("ok")
