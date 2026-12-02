# Portfolio (he / ar / en). Run: python3 scripts/i18n/portfolio.py
import json, pathlib
T = {}
def k(key, he, ar, en): T[key] = (he, ar, en)
k("title", "תיק עבודות", "معرض الأعمال", "Portfolio")
k("intro", "עבודות שמופיעות בדף העסק שלכם ב-TUNNEL. רק פרויקטים מפורסמים גלויים ללקוחות.", "أعمال تظهر في صفحة عملك على TUNNEL. فقط المشاريع المنشورة يراها الزبائن.", "Work shown on your TUNNEL business page. Only published projects are visible to customers.")
k("new", "פרויקט חדש", "مشروع جديد", "New project")
k("edit", "עריכה", "تعديل", "Edit")
k("empty", "עוד אין פרויקטים. הוסיפו את העבודות הכי טובות שלכם — לקוחות בוחרים לפי תיק עבודות.", "لا توجد مشاريع بعد. أضف أفضل أعمالك — الزبائن يختارون حسب المعرض.", "No projects yet. Add your best work: customers choose by portfolio.")
k("titleField", "שם הפרויקט", "اسم المشروع", "Project name")
k("description", "תיאור", "الوصف", "Description")
k("category", "תחום", "المجال", "Category")
k("client", "לקוח (לא חובה)", "الزبون (اختياري)", "Client (optional)")
k("year", "שנה", "السنة", "Year")
k("images", "תמונות", "الصور", "Images")
k("imagesHint", "עד 12 תמונות. הראשונה היא תמונת השער.", "حتى 12 صورة. الأولى هي صورة الغلاف.", "Up to 12 images. The first one is the cover.")
k("addImages", "הוספת תמונות", "إضافة صور", "Add images")
k("limits", "JPG, PNG או WebP · עד 8MB לתמונה", "JPG أو PNG أو WebP · حتى 8MB للصورة", "JPG, PNG or WebP · up to 8MB each")
k("uploading", "מעלה {n}…", "جارٍ رفع {n}…", "Uploading {n}…")
k("cover", "שער", "الغلاف", "Cover")
k("earlier", "קדימה", "تقديم", "Move up")
k("moveEarlier", "להקדים את תמונה {n}", "تقديم الصورة {n}", "Move image {n} earlier")
k("remove", "הסרה", "إزالة", "Remove")
k("removeN", "הסרת תמונה {n}", "إزالة الصورة {n}", "Remove image {n}")
k("imageN", "תמונה {n}", "صورة {n}", "Image {n}")
k("publish", "פרסום בדף העסק", "النشر في صفحة العمل", "Show on my business page")
k("publishHint", "אפשר לשמור כטיוטה ולפרסם אחר כך", "يمكن الحفظ كمسودة والنشر لاحقًا", "You can save a draft and publish later")
k("create", "יצירת הפרויקט", "إنشاء المشروع", "Create project")
k("save", "שמירה", "حفظ", "Save")
k("saved", "נשמר.", "تم الحفظ.", "Saved.")
k("published", "מפורסם", "منشور", "Published")
k("draft", "טיוטה", "مسودة", "Draft")
k("unpublish", "הסתרה מהדף", "إخفاء من الصفحة", "Hide from page")
k("doPublish", "פרסום", "نشر", "Publish")
k("delete", "מחיקה", "حذف", "Delete")
k("imagesCount", "{n, plural, one {תמונה אחת} other {# תמונות}}", "{n, plural, one {صورة واحدة} other {# صور}}", "{n, plural, one {1 image} other {# images}}")
k("viewOnPage", "לצפייה בדף העסק", "عرض صفحة العمل", "View business page")
k("readOnly", "רק מי שמנהל את הקטלוג יכול לערוך את תיק העבודות.", "فقط من يدير الكتالوج يمكنه تعديل المعرض.", "Only people who manage the catalog can edit the portfolio.")
for e, (he, ar, en) in {"type": ("רק JPG, PNG או WebP.", "فقط JPG أو PNG أو WebP.", "Only JPG, PNG or WebP."), "size": ("תמונה גדולה מ-8MB.", "الصورة أكبر من 8MB.", "An image is larger than 8MB."),
    "tooMany": ("אפשר עד 12 תמונות.", "حتى 12 صورة فقط.", "Up to 12 images."), "upload": ("ההעלאה נכשלה. נסו שוב.", "فشل الرفع. حاول مجددًا.", "Upload failed. Try again."),
    "needImage": ("כדי לפרסם צריך לפחות תמונה אחת.", "للنشر تحتاج صورة واحدة على الأقل.", "Add at least one image to publish."),
    "badImage": ("אחת התמונות אינה קובץ תמונה תקין והוסרה.", "إحدى الصور ليست ملف صورة صالحًا وتمت إزالتها.", "One of the files isn't a valid image and was removed."),
    "validation": ("בדקו את השדות ונסו שוב.", "تحقق من الحقول وحاول مجددًا.", "Check the fields and try again."),
    "forbidden": ("אין לך הרשאה לערוך את תיק העבודות.", "لا تملك صلاحية تعديل المعرض.", "You can't edit this portfolio."),
    "generic": ("משהו השתבש. נסו שוב.", "حدث خطأ. حاول مجددًا.", "Something went wrong. Try again.")}.items():
    k(f"err_{e}", he, ar, en)
root = pathlib.Path(__file__).resolve().parents[2] / "src/messages"
for i, loc in enumerate(["he", "ar", "en"]):
    p = root / f"{loc}.json"; d = json.loads(p.read_text())
    d["portfolio"] = {key: v[i] for key, v in T.items()}
    d["modules"]["portfolio"] = ("תיק עבודות", "معرض الأعمال", "Portfolio")[i]
    p.write_text(json.dumps(d, ensure_ascii=False, indent=2) + "\n")
print(len(T), "portfolio keys")
