"""Strings for Operations and media kits (M41). Run: python3 scripts/i18n/operations.py"""
import json, pathlib
S = {
 "title": ("תפעול", "التشغيل", "Operations"), "sub": ("עבודות שטח, ייצור, צילומים, מדידות, התקנות ואירועים — עם צוות, ציוד וחומרים.", "أعمال ميدانية وإنتاج وتصوير وقياسات وتركيبات وفعاليات — مع الطاقم والمعدات والمواد.", "Field work, production, shoots, measurements, installations and events — with crew, equipment and materials."),
 "tab_schedule": ("לוח עבודות", "جدول الأعمال", "Schedule"), "tab_resources": ("ציוד וחומרים", "المعدات والمواد", "Equipment & materials"), "tab_workload": ("עומס צוות", "عبء الفريق", "Team workload"), "tab_time": ("השעות שלי", "ساعاتي", "My hours"),
 "newJob": ("עבודה חדשה", "عمل جديد", "New job"), "noJobs": ("אין עבודות בתקופה הזו.", "لا أعمال في هذه الفترة.", "No jobs in this period."), "thisWeek": ("השבוע", "هذا الأسبوع", "This week"), "prev": ("הקודם", "السابق", "Previous"), "next": ("הבא", "التالي", "Next"),
 "k_production_run": ("ריצת ייצור", "تشغيل إنتاج", "Production run"), "k_shoot": ("יום צילום", "يوم تصوير", "Shoot"), "k_measurement": ("מדידה", "قياس", "Measurement"), "k_installation": ("התקנה", "تركيب", "Installation"),
 "k_event": ("אירוע", "فعالية", "Event"), "k_delivery": ("אספקה", "تسليم", "Delivery"), "k_meeting": ("פגישה", "اجتماع", "Meeting"), "k_other": ("אחר", "أخرى", "Other"),
 "s_planned": ("מתוכנן", "مخطط", "Planned"), "s_in_progress": ("בביצוע", "قيد التنفيذ", "In progress"), "s_done": ("בוצע", "تم", "Done"), "s_cancelled": ("בוטל", "أُلغي", "Cancelled"),
 "jobTitle": ("שם העבודה", "اسم العمل", "Job title"), "kind": ("סוג", "النوع", "Type"), "starts": ("התחלה", "البداية", "Starts"), "ends": ("סיום", "النهاية", "Ends"), "location": ("מקום / כתובת", "المكان / العنوان", "Place / address"),
 "client": ("לקוח", "العميل", "Client"), "project": ("פרויקט", "المشروع", "Project"), "none": ("—", "—", "—"), "notes": ("הערות", "ملاحظات", "Notes"), "status": ("סטטוס", "الحالة", "Status"),
 "save": ("שמירה", "حفظ", "Save"), "create": ("יצירת העבודה", "إنشاء العمل", "Create job"), "saved": ("נשמר.", "تم الحفظ.", "Saved."),
 "crew": ("צוות", "الطاقم", "Crew"), "addCrew": ("הוספה לצוות", "إضافة للطاقم", "Add to crew"), "role": ("תפקיד", "الدور", "Role"), "remove": ("הסרה", "إزالة", "Remove"),
 "resources": ("ציוד וחומרים לעבודה", "معدات ومواد للعمل", "Equipment & materials for this job"), "addResource": ("שיוך", "إضافة", "Add"), "qty": ("כמות", "الكمية", "Quantity"),
 "busy": ("תפוס בזמן הזה: {title}", "محجوز في هذا الوقت: {title}", "Booked at that time: {title}"),
 "checklist": ("רשימת בדיקה", "قائمة تحقق", "Checklist"), "addItem": ("פריט חדש", "بند جديد", "New item"), "measurements": ("מידות", "القياسات", "Measurements"),
 "m_label": ("מיקום", "الموقع", "Spot"), "m_width": ("רוחב (ס״מ)", "العرض (سم)", "Width (cm)"), "m_height": ("גובה (ס״מ)", "الارتفاع (سم)", "Height (cm)"), "m_qty": ("כמות", "الكمية", "Qty"), "m_material": ("חומר", "المادة", "Material"),
 "addMeasure": ("הוספת מידה", "إضافة قياس", "Add measurement"), "area": ("שטח כולל: {m2} מ״ר", "المساحة الكلية: {m2} م²", "Total area: {m2} m²"),
 "logTime": ("רישום שעות", "تسجيل ساعات", "Log time"), "minutes": ("דקות", "دقائق", "Minutes"), "billable": ("לחיוב", "قابل للفوترة", "Billable"), "date": ("תאריך", "التاريخ", "Date"), "note": ("הערה", "ملاحظة", "Note"),
 "r_machine": ("מכונה", "آلة", "Machine"), "r_equipment": ("ציוד", "معدات", "Equipment"), "r_vehicle": ("רכב", "مركبة", "Vehicle"), "r_location": ("לוקיישן", "موقع", "Location"), "r_material": ("חומר", "مادة", "Material"),
 "name": ("שם", "الاسم", "Name"), "unit": ("יחידה", "الوحدة", "Unit"), "stock": ("מלאי", "المخزون", "Stock"), "minStock": ("מלאי מינימום", "الحد الأدنى", "Minimum stock"), "addRes": ("הוספה", "إضافة", "Add"),
 "low": ("מלאי נמוך", "مخزون منخفض", "Low stock"), "noResources": ("עוד לא נרשמו ציוד או חומרים.", "لا معدات أو مواد بعد.", "No equipment or materials listed yet."), "stockNote": ("חומר שמשויך לעבודה יורד מהמלאי כשהעבודה מסומנת \"בוצע\".", "تُخصم المادة عند إنهاء العمل.", "Materials on a job come off stock when the job is marked done."),
 "w_member": ("איש צוות", "عضو الفريق", "Team member"), "w_job": ("שעות בעבודות", "ساعات الأعمال", "Job hours"), "w_logged": ("שעות שנרשמו", "ساعات مسجلة", "Hours logged"), "w_billable": ("לחיוב", "للفوترة", "Billable"), "w_tasks": ("משימות פתוחות", "مهام مفتوحة", "Open tasks"),
 "noTime": ("עוד לא נרשמו שעות.", "لا ساعات بعد.", "No hours logged yet."), "total": ("סה״כ {h} שעות", "المجموع {h} ساعة", "Total {h} hours"),
 "e_forbidden": ("אין הרשאה.", "لا صلاحية.", "Not allowed."), "e_validation": ("יש שדה לא תקין.", "حقل غير صالح.", "A field isn't valid."), "e_failed": ("הפעולה נכשלה.", "فشلت العملية.", "That didn't work."),
 "e_busy": ("הציוד תפוס בזמן הזה.", "المعدات محجوزة في هذا الوقت.", "That resource is booked at that time."), "e_time": ("הסיום חייב להיות אחרי ההתחלה (עד 21 יום).", "يجب أن تكون النهاية بعد البداية.", "The end must be after the start (up to 21 days)."),
 # media kit
 "kitTitle": ("Media Kit", "Media Kit", "Media kit"), "kitSub": ("עמוד ציבורי למותגים: מי אתם, הקהל, תחומים, מותגים שעבדתם איתם ותעריפים.", "صفحة عامة للعلامات التجارية.", "A public page for brands: who you are, your audience, topics, brands you've worked with and rates."),
 "headline": ("כותרת", "العنوان", "Headline"), "about": ("עליי", "نبذة", "About"), "audience": ("קהל", "الجمهور", "Audience"), "network": ("רשת", "الشبكة", "Network"), "handle": ("שם משתמש", "اسم المستخدم", "Handle"),
 "followers": ("עוקבים", "متابعون", "Followers"), "avgViews": ("צפיות ממוצעות", "متوسط المشاهدات", "Average views"), "engagement": ("מעורבות %", "التفاعل %", "Engagement %"),
 "selfReported": ("נתונים שמדווחים על ידי היוצר/ת — לא מאומתים ב-API.", "بيانات يصرّح بها المبدع — غير موثقة عبر API.", "Numbers reported by the creator — not verified through an API."),
 "rates": ("תעריפים (לפני מע״מ)", "الأسعار (قبل الضريبة)", "Rates (before VAT)"), "deliverable": ("תוצר", "المخرج", "Deliverable"), "price": ("מחיר ₪", "السعر ₪", "Price ₪"),
 "topics": ("תחומים, מופרדים בפסיק", "مجالات مفصولة بفواصل", "Topics, comma-separated"), "brands": ("מותגים שעבדתי איתם, מופרדים בפסיק", "علامات عملت معها", "Brands I've worked with, comma-separated"),
 "publish": ("פרסום בעמוד העסק", "نشر في صفحة العمل", "Show on my business page"), "viewKit": ("לעמוד הציבורי", "إلى الصفحة العامة", "View public page"), "workWith": ("לשיתוף פעולה", "للتعاون", "Work with me"),
 "topicsTitle": ("תחומים", "المجالات", "Topics"), "brandsTitle": ("עבדתי עם", "عملت مع", "Worked with"), "kitEmpty": ("ה-Media Kit עוד לא פורסם.", "لم يُنشر بعد.", "This media kit isn't published yet."),
}
for i, loc in enumerate(["he", "ar", "en"]):
    p = pathlib.Path(f"src/messages/{loc}.json"); d = json.loads(p.read_text())
    d["ops"] = {k: v[i] for k, v in S.items()}
    d["modules"]["operations"] = S["title"][i]; d["modules"]["mediaKit"] = S["kitTitle"][i]
    p.write_text(json.dumps(d, ensure_ascii=False, indent=2) + "\n")
print("ok")
