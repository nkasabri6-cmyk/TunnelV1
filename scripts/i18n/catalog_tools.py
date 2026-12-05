"""Catalog tools: search, bulk edit, duplicate, import (X4.18–X4.20). Run: python3 scripts/i18n/catalog_tools.py"""
import json, pathlib
T = {
 "search": ("חיפוש מוצר", "بحث عن منتج", "Search products"), "filterStatus": ("סינון לפי מצב", "تصفية حسب الحالة", "Filter by status"),
 "allStatuses": ("כל המצבים", "كل الحالات", "All statuses"), "noMatch": ("אין מוצרים שמתאימים לחיפוש.", "لا منتجات مطابقة.", "No products match."),
 "count": ("{n} מוצרים", "{n} منتجات", "{n} products"), "selectAll": ("בחירת כל המוצרים המוצגים", "تحديد كل المنتجات الظاهرة", "Select all shown products"),
 "select": ("בחירת {title}", "تحديد {title}", "Select {title}"), "selected": ("נבחרו {n}", "تم تحديد {n}", "{n} selected"),
 "change": ("מה לשנות", "ماذا نغيّر", "Change"), "to": ("ל-", "إلى", "To"),
 "op_status": ("מצב פרסום", "حالة النشر", "Publishing status"), "op_price": ("מחירים באחוזים", "الأسعار بالنسبة", "Prices by percent"),
 "op_lead": ("ימי ייצור", "أيام الإنتاج", "Production days"), "op_shipping": ("דמי משלוח", "رسوم الشحن", "Shipping fee"),
 "val_price": ("אחוז (‎-10 להוזלה)", "النسبة (‎-10 للتخفيض)", "Percent (-10 to lower)"), "val_lead": ("ימים", "أيام", "Days"), "val_shipping": ("₪", "₪", "₪"),
 "priceHint": ("כל המחירים במוצרים שנבחרו ישתנו באותו אחוז — מחיר בסיס, מדרגות, דמי הקמה ותוספות. תוספות באחוזים נשארות כמו שהן.", "تتغير كل أسعار المنتجات المحددة بنفس النسبة — الأساس والشرائح والتجهيز والإضافات. الإضافات بالنسبة تبقى كما هي.", "Every price in the selected products changes by the same percent — base, tiers, setup fee and extras. Percentage surcharges stay as they are."),
 "apply": ("החלה", "تطبيق", "Apply"), "clear": ("ביטול הבחירה", "إلغاء التحديد", "Clear selection"),
 "done": ("עודכנו {n} מוצרים.", "تم تحديث {n} منتجات.", "{n} products updated."), "failed": ("הפעולה לא בוצעה. נסו שוב.", "لم تتم العملية. حاولوا مجددًا.", "That didn't work. Try again."),
 "e_quoteOnly": ("מחיר לפי הצעה — אין מחיר לשנות", "سعر حسب العرض — لا سعر لتغييره", "Priced by quote — no price to change"),
 "e_notApproved": ("אפשר לפרסם רק אחרי אישור העסק", "يمكن النشر فقط بعد اعتماد العمل", "You can publish once the business is approved"),
 "duplicate": ("שכפול", "نسخ", "Duplicate"), "duplicateOf": ("שכפול {title}", "نسخ {title}", "Duplicate {title}"),
 "importTitle": ("ייבוא מוצרים מ-Excel", "استيراد منتجات من Excel", "Import products from Excel"),
 "importHelp": ("כל שורה בקובץ הופכת לטיוטה שבנויה על תבנית — עם האפשרויות והמחירים של התבנית. אחרי הייבוא מעדכנים מחירים ומפרסמים.", "كل سطر يصبح مسودة مبنية على قالب بخياراته وأسعاره. بعد الاستيراد عدّلوا الأسعار وانشروا.", "Each row becomes a draft built on a template, with its options and prices. After importing, adjust prices and publish."),
 "chooseFile": ("בחירת קובץ (xlsx / csv)", "اختيار ملف (xlsx / csv)", "Choose a file (xlsx / csv)"), "template": ("הורדת קובץ לדוגמה", "تنزيل ملف نموذجي", "Download a sample file"),
 "templatesList": ("התבניות שאפשר לכתוב בעמודה template", "القوالب المتاحة لعمود template", "Templates for the template column"),
 "readError": ("לא הצלחנו לקרוא את הקובץ. שמרו כ-xlsx או CSV ונסו שוב.", "تعذّرت قراءة الملف. احفظوه xlsx أو CSV وحاولوا مجددًا.", "Couldn't read the file. Save it as xlsx or CSV and try again."),
 "missingCols": ("חסרות עמודות: {cols}", "أعمدة ناقصة: {cols}", "Missing columns: {cols}"),
 "ready": ("{good} שורות מוכנות, {bad} עם בעיות", "{good} أسطر جاهزة، {bad} بها مشاكل", "{good} rows ready, {bad} with problems"),
 "line": ("שורה {n}:", "السطر {n}:", "Row {n}:"),
 "ie_title": ("שם חסר או ארוך מדי", "الاسم ناقص أو طويل", "name missing or too long"), "ie_template": ("תבנית לא מוכרת", "قالب غير معروف", "unknown template"),
 "ie_summary": ("תיאור ארוך מדי", "الوصف طويل", "description too long"), "ie_lead_days": ("ימי ייצור 1–365", "أيام الإنتاج 1–365", "production days 1–365"),
 "ie_shipping_fee": ("דמי משלוח לא תקינים", "رسوم شحن غير صالحة", "invalid shipping fee"),
 "importNow": ("ייבוא {n} טיוטות", "استيراد {n} مسودات", "Import {n} drafts"),
 "imported": ("נוספו {n} טיוטות.", "أضيفت {n} مسودات.", "{n} drafts added."), "importedFailed": ("{n} שורות לא נוספו.", "لم تُضف {n} أسطر.", "{n} rows weren't added."),
}
for i, loc in enumerate(["he", "ar", "en"]):
    p = pathlib.Path(f"src/messages/{loc}.json"); d = json.loads(p.read_text())
    d["catalogTools"] = {k: v[i] for k, v in T.items()}
    p.write_text(json.dumps(d, ensure_ascii=False, indent=2) + "\n")
print("ok")
