# File upload/list translations (he / ar / en). Run: python3 scripts/i18n/files.py
import json, pathlib
T = {}
def k(key, he, ar, en): T[key] = (he, ar, en)
k("title", "קבצים", "الملفات", "Files")
k("empty", "עוד לא צורפו קבצים.", "لم تُرفق ملفات بعد.", "No files yet.")
k("drop", "גררו קבצים לכאן או בחרו מהמחשב", "اسحب الملفات إلى هنا أو اخترها من الجهاز", "Drop files here or choose from your device")
k("limits", "PDF, AI, EPS, PSD, TIFF, תמונות, וידאו, ZIP ומסמכים · עד 100MB לקובץ", "PDF و AI و EPS و PSD و TIFF وصور وفيديو و ZIP ومستندات · حتى 100MB للملف", "PDF, AI, EPS, PSD, TIFF, images, video, ZIP and documents · up to 100MB each")
k("working", "מעלה ובודק…", "جارٍ الرفع والفحص…", "Uploading and checking…")
k("note", "הערה לקבצים", "ملاحظة للملفات", "Note for the files")
k("notePlaceholder", "הערה (לא חובה) — למשל: צד א׳, גרסה סופית", "ملاحظة (اختياري) — مثلًا: الوجه الأمامي، النسخة النهائية", "Note (optional), e.g. front side, final version")
k("purpose", "סוג הקובץ", "نوع الملف", "File type")
for key, (he, ar, en) in {"general": ("כללי", "عام", "General"), "print_file": ("קובץ לדפוס", "ملف للطباعة", "Print file"), "reference": ("השראה / רפרנס", "مرجع / إلهام", "Reference"),
    "deliverable": ("תוצר סופי", "تسليم نهائي", "Deliverable"), "proof": ("הגהה לאישור", "بروفة للموافقة", "Proof for approval"),
    "evidence": ("ראיה", "دليل", "Evidence"), "document": ("מסמך", "مستند", "Document")}.items():
    k(f"purpose_{key}", he, ar, en)
for key, (he, ar, en) in {"general": ("צורף קובץ:", "أُرفق ملف:", "File attached:"), "print_file": ("צורף קובץ לדפוס:", "أُرفق ملف للطباعة:", "Print file added:"),
    "reference": ("צורף רפרנס:", "أُرفق مرجع:", "Reference added:"), "deliverable": ("נמסר תוצר:", "تم تسليم:", "Deliverable sent:"),
    "proof": ("נשלחה הגהה לאישור:", "أُرسلت بروفة للموافقة:", "Proof sent for approval:"), "evidence": ("צורפה ראיה:", "أُرفق دليل:", "Evidence added:"),
    "document": ("צורף מסמך:", "أُرفق مستند:", "Document added:")}.items():
    k(f"event_{key}", he, ar, en)
k("state_uploading", "מעלה…", "جارٍ الرفع…", "Uploading…")
k("state_checking", "בודק תוכן…", "جارٍ فحص المحتوى…", "Checking content…")
k("state_done", "נשמר", "تم الحفظ", "Saved")
k("err_type", "סוג קובץ לא נתמך", "نوع ملف غير مدعوم", "File type not supported")
k("err_size", "הקובץ גדול מ-100MB", "الملف أكبر من 100MB", "File is larger than 100MB")
k("err_content", "תוכן הקובץ לא תואם לסוג שלו — הקובץ נמחק", "محتوى الملف لا يطابق نوعه — تم حذفه", "The file's content doesn't match its type, so it was removed")
k("err_forbidden", "אין לך הרשאה לצרף קבצים כאן", "لا تملك صلاحية إرفاق ملفات هنا", "You can't attach files here")
k("err_missing", "ההעלאה לא הושלמה. נסו שוב", "لم يكتمل الرفع. حاول مجددًا", "The upload didn't complete. Try again")
k("err_upload", "ההעלאה נכשלה. בדקו את החיבור ונסו שוב", "فشل الرفع. تحقق من الاتصال وحاول مجددًا", "Upload failed. Check your connection and try again")
k("err_generic", "משהו השתבש. נסו שוב", "حدث خطأ. حاول مجددًا", "Something went wrong. Try again")
k("projectHint", "קבצים של הפרויקט — רק מי שרואה את הפרויקט רואה אותם.", "ملفات المشروع — يراها فقط من يرى المشروع.", "Project files. Only people who can see the project can see them.")
k("download", "הורדה", "تنزيل", "Download")
k("remove", "הסרה", "إزالة", "Remove")
k("buyerHint", "צרפו קבצים לדפוס או רפרנסים. הספק יראה אותם מיד.", "أرفق ملفات الطباعة أو المراجع. سيراها المزوّد فورًا.", "Attach print files or references. The vendor sees them right away.")
k("vendorHint", "שלחו הגהה לאישור או את התוצר הסופי. הלקוח יראה אותם מיד.", "أرسل بروفة للموافقة أو التسليم النهائي. سيراها العميل فورًا.", "Send a proof for approval or the final deliverable. The customer sees them right away.")
k("appDocsTitle", "מסמכים לבקשה", "مستندات الطلب", "Application documents")
k("appDocsIntro", "צרפו תעודת עוסק או תעודת התאגדות, ואישור ניהול חשבון בנק. רק צוות TUNNEL יראה אותם.", "أرفق شهادة المشتغل أو شهادة التسجيل، وتأكيد إدارة الحساب البنكي. يراها فريق TUNNEL فقط.", "Attach your business registration certificate and a bank account confirmation. Only the TUNNEL team sees them.")
k("noAppDocs", "לא צורפו מסמכים.", "لم تُرفق مستندات.", "No documents attached.")
root = pathlib.Path(__file__).resolve().parents[2] / "src/messages"
for i, loc in enumerate(["he", "ar", "en"]):
    p = root / f"{loc}.json"; d = json.loads(p.read_text())
    d["files"] = {key: v[i] for key, v in T.items()}
    p.write_text(json.dumps(d, ensure_ascii=False, indent=2) + "\n")
print(len(T), "files keys")
