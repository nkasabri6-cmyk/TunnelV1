"""Strings for the brand center and review photos (M51). Run: python3 scripts/i18n/brand_center.py"""
import json, pathlib
S = {
 "title": ("מרכז המותג", "مركز العلامة التجارية", "Brand center"),
 "lead": ("כל מה שמגדיר את המותג במקום אחד: צבעים, גופנים, טון דיבור, הנחיות וקבצים — לוגואים, גופנים, תמונות, סרטונים ומסמכים. כשמזמינים מעסק, משתפים איתו רק את הקבצים שבחרתם, בלי לשלוח אותם מחדש בכל הזמנה.",
          "كل ما يعرّف العلامة في مكان واحد: الألوان والخطوط ونبرة الصوت والإرشادات والملفات — الشعارات والخطوط والصور والفيديو والمستندات. عند الطلب من عمل، تشاركون معه الملفات التي تختارونها فقط، دون إعادة إرسالها في كل طلب.",
          "Everything that defines the brand in one place: colors, fonts, tone of voice, guidelines and files — logos, fonts, images, videos and documents. When you order from a business, you share only the files you choose, without sending them again with every order."),
 "ownBrands": ("המותגים שלנו", "علاماتنا", "Our brands"), "clientBrands": ("מותגי לקוחות", "علامات العملاء", "Client brands"),
 "noOwn": ("עוד אין מותג.", "لا توجد علامة بعد.", "No brand yet."), "newBrand": ("מותג חדש", "علامة جديدة", "New brand"),
 "ownBrand": ("המותג שלנו", "علامتنا", "Our brand"), "clientOf": ("מותג של {name}", "علامة {name}", "{name}'s brand"),
 "name": ("שם המותג", "اسم العلامة", "Brand name"), "colors": ("צבעים (HEX, מופרדים בפסיק)", "الألوان (HEX، مفصولة بفاصلة)", "Colors (HEX, comma separated)"),
 "fonts": ("גופנים", "الخطوط", "Fonts"), "voice": ("טון דיבור", "نبرة الصوت", "Tone of voice"), "guidelines": ("הנחיות שימוש", "إرشادات الاستخدام", "Usage guidelines"),
 "files": ("קבצי המותג", "ملفات العلامة", "Brand files"),
 "filesHint": ("לוגואים, קבצי גופן (TTF, OTF, WOFF), תמונות, סרטונים ומסמכים. הקבצים פרטיים לסביבת העבודה עד שמשתפים אותם בהזמנה.", "شعارات، ملفات خطوط (TTF، OTF، WOFF)، صور، فيديو ومستندات. الملفات خاصة بمساحة العمل حتى تشاركوها في طلب.", "Logos, font files (TTF, OTF, WOFF), images, videos and documents. Files stay private to the workspace until you share them on an order."),
 "noFiles": ("עוד אין קבצים למותג.", "لا ملفات للعلامة بعد.", "No brand files yet."),
 "edit": ("עריכת פרטי המותג", "تعديل تفاصيل العلامة", "Edit brand details"), "save": ("שמירה", "حفظ", "Save"), "create": ("יצירת מותג", "إنشاء علامة", "Create brand"),
 "empty": ("צרו את המותג הראשון כדי לשמור צבעים, גופנים וקבצים.", "أنشئوا العلامة الأولى لحفظ الألوان والخطوط والملفات.", "Create your first brand to keep colors, fonts and files."),
 "saved": ("המותג נשמר.", "تم حفظ العلامة.", "Brand saved."), "created": ("המותג נוצר.", "تم إنشاء العلامة.", "Brand created."),
 "orderTitle": ("חומרי מותג להזמנה", "مواد العلامة للطلب", "Brand files for this order"),
 "orderHintBuyer": ("בחרו אילו קבצים ממרכז המותג העסק יכול לראות ולהשתמש בהם בהזמנה הזו.", "اختاروا أي ملفات من مركز العلامة يمكن للعمل رؤيتها واستخدامها في هذا الطلب.", "Choose which brand-center files the business may see and use for this order."),
 "orderHintVendor": ("הלקוח שיתף את קבצי המותג האלה להזמנה.", "شارك الزبون ملفات العلامة هذه للطلب.", "The customer shared these brand files for this order."),
 "orderNoFiles": ("אין עדיין קבצים במרכז המותג. אפשר להוסיף אותם במרכז המותג של סביבת העבודה.", "لا ملفات في مركز العلامة بعد. أضيفوها من مركز العلامة في مساحة العمل.", "No brand-center files yet. Add them in your workspace's brand center."),
 "pickFiles": ("קבצים לשיתוף", "ملفات للمشاركة", "Files to share"), "share": ("שיתוף עם העסק", "مشاركة مع العمل", "Share with the business"),
 "unshare": ("הפסקת שיתוף", "إيقاف المشاركة", "Stop sharing"), "shared": ("הקבצים שותפו.", "تمت مشاركة الملفات.", "Files shared."), "unshared": ("השיתוף הופסק.", "أُوقفت المشاركة.", "Sharing stopped."),
 "evShared": ("שותפו {n} קבצי מותג", "تمت مشاركة {n} ملفات علامة", "{n} brand files shared"),
 "addPhotos": ("הוספת תמונות של התוצאה", "إضافة صور للنتيجة", "Add photos of the result"), "saving": ("שומרים…", "جارٍ الحفظ…", "Saving…"),
 "photoAlt": ("תמונה מהביקורת", "صورة من التقييم", "Review photo"), "removePhoto": ("הסרת התמונה", "إزالة الصورة", "Remove photo"), "photosSaved": ("התמונות נשמרו.", "تم حفظ الصور.", "Photos saved."),
 "e_color": ("צבע לא תקין. כתבו HEX, למשל ‎#351E28‎.", "لون غير صالح. اكتبوا HEX مثل ‎#351E28‎.", "Invalid color. Use HEX, e.g. #351E28."),
 "e_validation": ("יש שדה לא תקין.", "حقل غير صالح.", "A field isn't valid."), "e_duplicate": ("כבר יש מותג בשם הזה.", "توجد علامة بهذا الاسم.", "A brand with this name already exists."),
 "e_forbidden": ("אין הרשאה.", "لا صلاحية.", "Not allowed."), "e_failed": ("הפעולה נכשלה. נסו שוב.", "فشلت العملية. حاولوا مجددًا.", "That didn't work. Try again."),
 "e_pick": ("בחרו לפחות קובץ אחד.", "اختاروا ملفًا واحدًا على الأقل.", "Pick at least one file."),
 "e_tooMany": ("אפשר עד 4 תמונות.", "حتى 4 صور.", "Up to 4 photos."), "e_type": ("רק JPG, PNG או WebP.", "JPG أو PNG أو WebP فقط.", "JPG, PNG or WebP only."),
 "e_size": ("התמונה גדולה מ-8MB.", "الصورة أكبر من 8MB.", "The photo is over 8MB."), "e_upload": ("ההעלאה נכשלה.", "فشل الرفع.", "Upload failed."),
 "e_badImage": ("הקובץ אינו תמונה תקינה.", "الملف ليس صورة صالحة.", "That file isn't a valid image."), "e_tooLate": ("אפשר להוסיף תמונות עד 30 יום אחרי הביקורת.", "يمكن إضافة صور حتى 30 يومًا بعد التقييم.", "Photos can be added up to 30 days after the review."),
}
for i, loc in enumerate(["he", "ar", "en"]):
    p = pathlib.Path(f"src/messages/{loc}.json"); d = json.loads(p.read_text())
    d["brandCenter"] = {k: v[i] for k, v in S.items()}
    d["modules"]["brand"] = ["מרכז המותג", "مركز العلامة", "Brand center"][i]
    p.write_text(json.dumps(d, ensure_ascii=False, indent=2) + "\n")
print("ok")
