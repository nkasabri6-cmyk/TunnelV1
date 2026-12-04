"""Strings for the automatic print-file check (M55). Run: python3 scripts/i18n/preflight.py"""
import json, pathlib
S = {
 "summary_ok": ("בדיקה אוטומטית: הקובץ נראה תקין להדפסה", "فحص تلقائي: الملف يبدو جاهزًا للطباعة", "Automatic check: the file looks print-ready"),
 "summary_warn": ("בדיקה אוטומטית: יש הערות לקובץ", "فحص تلقائي: توجد ملاحظات على الملف", "Automatic check: some notes on the file"),
 "summary_fail": ("בדיקה אוטומטית: הקובץ צריך תיקון", "فحص تلقائي: الملف يحتاج إصلاحًا", "Automatic check: the file needs fixing"),
 "summary_info": ("בדיקה אוטומטית", "فحص تلقائي", "Automatic check"),
 "k_format": ("פורמט:", "الصيغة:", "Format:"), "k_size": ("מידות:", "المقاس:", "Size:"), "k_bleed": ("גלישה (Bleed):", "هامش القص (Bleed):", "Bleed:"),
 "k_resolution": ("רזולוציה:", "الدقة:", "Resolution:"), "k_fonts": ("גופנים:", "الخطوط:", "Fonts:"), "k_color": ("צבעים:", "الألوان:", "Colors:"), "k_pages": ("עמודים:", "الصفحات:", "Pages:"),
 "sizeVs": ("{found} מ״מ (נדרש {expected})", "{found} مم (المطلوب {expected})", "{found} mm (needed {expected})"),
 "bleedVs": ("{found} מ״מ (נדרש {expected})", "{found} مم (المطلوب {expected})", "{found} mm (needed {expected})"),
 "dpi": ("{dpi} DPI", "{dpi} DPI", "{dpi} DPI"), "fontsOk": ("כל הגופנים מוטמעים", "كل الخطوط مضمّنة", "All fonts embedded"),
 "fontsMissing": ("{n} גופנים לא מוטמעים", "{n} خطوط غير مضمّنة", "{n} fonts not embedded"), "pages": ("{n}", "{n}", "{n}"),
 "fix_size": ("ייצאו את הקובץ במידה של המוצר.", "صدّروا الملف بمقاس المنتج.", "Export the file at the product's size."),
 "fix_bleed": ("הוסיפו 3 מ״מ גלישה מכל צד, כדי שלא יישארו פסים לבנים בחיתוך.", "أضيفوا 3 مم من كل جانب حتى لا تظهر حواف بيضاء عند القص.", "Add 3 mm on every side so no white edges show after cutting."),
 "fix_resolution": ("מומלץ 300 DPI בגודל ההדפסה.", "يُنصح بـ 300 DPI بحجم الطباعة.", "300 DPI at print size is recommended."),
 "fix_fonts": ("הטמיעו גופנים או המירו טקסט לקווי מתאר בייצוא ה-PDF.", "ضمّنوا الخطوط أو حوّلوا النص إلى مسارات عند التصدير.", "Embed the fonts or outline the text when exporting the PDF."),
 "fix_color": ("קובץ RGB יומר ל-CMYK בהדפסה וחלק מהגוונים ישתנו. עדיף לייצא ב-CMYK.", "ملف RGB يُحوَّل إلى CMYK وقد تتغير بعض الألوان. الأفضل التصدير بـ CMYK.", "An RGB file is converted to CMYK and some colors shift. Export in CMYK if you can."),
 "fix_format": ("עדיף PDF מוכן לדפוס.", "يُفضَّل PDF جاهز للطباعة.", "A print-ready PDF is preferred."),
 "advice": ("הבדיקה האוטומטית היא עזרה בלבד: העסק בודק את הקובץ, ותקבלו הגהה לאישור לפני ייצור.", "الفحص التلقائي مساعدة فقط: يفحص العمل الملف وتصلكم بروفة للموافقة قبل الإنتاج.", "The automatic check only helps: the business reviews the file and you approve a proof before production."),
 "askFix": ("בקשת קובץ מתוקן", "طلب ملف مُصحَّح", "Ask for a fixed file"), "fixNote": ("מה צריך לתקן? (הלקוח יראה)", "ماذا يجب تصحيحه؟ (يراه الزبون)", "What needs fixing? (the customer sees this)"),
 "sendFix": ("שליחה ללקוח", "إرسال للزبون", "Send to customer"), "fixRequested": ("הבקשה נשלחה ללקוח.", "أُرسل الطلب للزبون.", "Request sent to the customer."),
 "e_note": ("כתבו מה צריך לתקן.", "اكتبوا ما يجب تصحيحه.", "Write what needs fixing."), "e_forbidden": ("אין הרשאה.", "لا صلاحية.", "Not allowed."), "e_failed": ("הפעולה נכשלה.", "فشلت العملية.", "That didn't work."),
}
for i, loc in enumerate(["he", "ar", "en"]):
    p = pathlib.Path(f"src/messages/{loc}.json"); d = json.loads(p.read_text())
    d["preflight"] = {k: v[i] for k, v in S.items()}
    d["files"]["event_fix_requested"] = ["העסק ביקש קובץ מתוקן:", "طلب العمل ملفًا مُصحَّحًا:", "The business asked for a fixed file:"][i]
    p.write_text(json.dumps(d, ensure_ascii=False, indent=2) + "\n")
print("ok")
