"""Strings for the Marketing & Social center (M38). Run: python3 scripts/i18n/social_center.py"""
import json, pathlib
S = {
 "title": ("שיווק וסושיאל", "التسويق والسوشيال", "Marketing & Social"),
 "sub": ("תכנון, אישור לקוח, פרסום ותוצאות — לכל המותגים במקום אחד.", "تخطيط وموافقة العميل والنشر والنتائج — لكل العلامات في مكان واحد.", "Plan, get client approval, publish and track results — for every brand in one place."),
 "tab_calendar": ("לוח שנה", "التقويم", "Calendar"), "tab_posts": ("פוסטים", "المنشورات", "Posts"), "tab_accounts": ("חשבונות", "الحسابات", "Accounts"), "tab_reports": ("דוחות", "التقارير", "Reports"),
 "newPost": ("פוסט חדש", "منشور جديد", "New post"), "allClients": ("כל המותגים", "كل العلامات", "All brands"), "ownBrand": ("העסק שלנו", "عملنا", "Our own brand"),
 "prev": ("הקודם", "السابق", "Previous"), "next": ("הבא", "التالي", "Next"), "today": ("היום", "اليوم", "Today"), "unscheduled": ("ללא תאריך", "بلا موعد", "Not scheduled"),
 "noPosts": ("עוד אין פוסטים.", "لا منشورات بعد.", "No posts yet."), "noPostsBody": ("צרו פוסט, בחרו רשתות ותאריך, ושלחו ללקוח לאישור בקישור.", "أنشئ منشورًا واختر الشبكات والموعد وأرسله للعميل للموافقة.", "Create a post, pick networks and a date, and send it to the client for approval by link."),
 "st_draft": ("טיוטה", "مسودة", "Draft"), "st_in_review": ("אצל הלקוח", "لدى العميل", "With the client"), "st_changes_requested": ("ביקשו שינויים", "طُلبت تعديلات", "Changes requested"),
 "st_approved": ("מאושר", "موافق عليه", "Approved"), "st_published": ("פורסם", "نُشر", "Published"), "st_archived": ("בארכיון", "في الأرشيف", "Archived"),
 "n_instagram": ("Instagram", "Instagram", "Instagram"), "n_facebook": ("Facebook", "Facebook", "Facebook"), "n_tiktok": ("TikTok", "TikTok", "TikTok"), "n_linkedin": ("LinkedIn", "LinkedIn", "LinkedIn"),
 "n_x": ("X", "X", "X"), "n_youtube": ("YouTube", "YouTube", "YouTube"), "n_google_business": ("Google Business", "Google Business", "Google Business"),
 "f_post": ("פוסט", "منشور", "Post"), "f_reel": ("רילס", "ريلز", "Reel"), "f_story": ("סטורי", "ستوري", "Story"), "f_carousel": ("קרוסלה", "كاروسيل", "Carousel"), "f_video": ("סרטון", "فيديو", "Video"),
 "postTitle": ("שם פנימי", "اسم داخلي", "Internal name"), "caption": ("טקסט משותף", "النص المشترك", "Shared caption"), "networks": ("רשתות", "الشبكات", "Networks"), "format": ("סוג", "النوع", "Format"),
 "when": ("מתי לפרסם", "موعد النشر", "When to publish"), "client": ("מותג / לקוח", "العلامة / العميل", "Brand / client"), "campaign": ("קמפיין (לא חובה)", "حملة (اختياري)", "Campaign (optional)"),
 "variant": ("טקסט ל-{network} (לא חובה — אחרת המשותף)", "نص لـ {network} (اختياري)", "Text for {network} (optional — otherwise the shared one)"),
 "chars": ("{n} / {limit}", "{n} / {limit}", "{n} / {limit}"), "tooLongFor": ("ארוך מדי ל-{network}", "طويل جدًا لـ {network}", "Too long for {network}"),
 "media": ("תמונות", "الصور", "Images"), "addMedia": ("הוספת תמונות", "إضافة صور", "Add images"), "uploading": ("מעלה…", "جارٍ الرفع…", "Uploading…"), "remove": ("הסרה", "إزالة", "Remove"),
 "preview": ("תצוגה מקדימה", "معاينة", "Preview"), "save": ("שמירה", "حفظ", "Save"), "create": ("יצירת הפוסט", "إنشاء المنشور", "Create post"), "saved": ("נשמר.", "تم الحفظ.", "Saved."),
 "approval": ("אישור", "الموافقة", "Approval"), "sendReview": ("שליחה ללקוח לאישור", "إرسال للعميل للموافقة", "Send to client for approval"),
 "reviewSent": ("זה הקישור ללקוח — שלחו אותו בוואטסאפ או במייל. הוא מוצג פעם אחת ותקף 14 יום.", "هذا رابط العميل — يظهر مرة واحدة وصالح 14 يومًا.", "Here's the client link — send it by WhatsApp or email. It's shown once and valid for 14 days."),
 "approveSelf": ("אישור פנימי (בלי לקוח)", "موافقة داخلية", "Approve internally (no client)"), "approved": ("אושר.", "تمت الموافقة.", "Approved."), "note": ("הערה", "ملاحظة", "Note"),
 "feedback": ("משוב", "الملاحظات", "Feedback"), "d_approved": ("אישר/ה", "وافق", "approved"), "d_changes": ("ביקש/ה שינויים", "طلب تعديلات", "asked for changes"), "d_comment": ("הגיב/ה", "علّق", "commented"),
 "publish": ("פרסום", "النشر", "Publishing"), "publishHint": ("עד שחשבון יחובר דרך ה-API הרשמי של הרשת, מפרסמים ידנית ומדביקים כאן את הקישור לפוסט.", "حتى ربط الحساب عبر API الرسمي، انشر يدويًا وألصق الرابط.", "Until an account is connected through the network's official API, publish by hand and paste the post's link here."),
 "postUrl": ("קישור לפוסט", "رابط المنشور", "Link to the post"), "markPublished": ("סימון כפורסם", "تحديد كمنشور", "Mark as published"), "published": ("נרשם כפורסם.", "سُجّل كمنشور.", "Recorded as published."),
 "copyText": ("העתקת הטקסט", "نسخ النص", "Copy text"), "copied": ("הועתק", "نُسخ", "Copied"), "publishedOn": ("פורסם ב-{network}", "نُشر في {network}", "Published on {network}"),
 "results": ("תוצאות", "النتائج", "Results"), "resultsHint": ("נתונים שמוזנים ידנית מתוך הרשת מסומנים \"ידני\". נתונים אוטומטיים יגיעו רק מחיבור API אמיתי.", "البيانات المُدخلة يدويًا تُعلَّم \"يدوي\".", "Numbers typed in from the network are labelled \"manual\". Automatic numbers come only from a real API connection."),
 "m_reach": ("חשיפה", "الوصول", "Reach"), "m_impressions": ("צפיות", "مرات الظهور", "Impressions"), "m_likes": ("לייקים", "إعجابات", "Likes"), "m_comments": ("תגובות", "تعليقات", "Comments"),
 "m_shares": ("שיתופים", "مشاركات", "Shares"), "m_saves": ("שמירות", "حفظ", "Saves"), "m_clicks": ("קליקים", "نقرات", "Clicks"), "m_video_views": ("צפיות וידאו", "مشاهدات الفيديو", "Video views"),
 "saveMetrics": ("שמירת תוצאות", "حفظ النتائج", "Save results"), "metricsSaved": ("התוצאות נשמרו.", "حُفظت النتائج.", "Results saved."), "manual": ("ידני", "يدوي", "manual"), "network": ("רשת", "الشبكة", "Network"),
 "archive": ("העברה לארכיון", "أرشفة", "Archive"), "unarchive": ("החזרה מהארכיון", "استعادة", "Restore"),
 "accounts": ("חשבונות רשתות", "حسابات الشبكات", "Network accounts"), "accountsHint": ("רישום החשבונות של כל מותג. סטטוס \"מחובר\" יופיע רק אחרי חיבור API רשמי — עד אז החשבון רשום בלבד.", "تسجيل حسابات كل علامة. يظهر \"متصل\" فقط بعد ربط API رسمي.", "Register each brand's accounts. \"Connected\" appears only after an official API connection — until then the account is just listed."),
 "handle": ("שם משתמש", "اسم المستخدم", "Handle"), "profileUrl": ("קישור לפרופיל", "رابط الملف", "Profile link"), "addAccount": ("הוספת חשבון", "إضافة حساب", "Add account"),
 "a_not_connected": ("רשום — לא מחובר", "مسجّل — غير متصل", "Listed — not connected"), "a_connected": ("מחובר", "متصل", "Connected"), "a_failed": ("נכשל", "فشل", "Failed"), "noAccounts": ("עוד לא נרשמו חשבונות.", "لا حسابات بعد.", "No accounts listed yet."),
 "reports": ("דוח ביצועים", "تقرير الأداء", "Performance report"), "period": ("תקופה", "الفترة", "Period"), "from": ("מ-", "من", "From"), "to": ("עד", "إلى", "To"), "show": ("הצגה", "عرض", "Show"),
 "r_posts": ("פוסטים שפורסמו", "منشورات منشورة", "Posts published"), "r_slots": ("פרסומים ברשתות", "عمليات نشر", "Network placements"), "r_with": ("עם תוצאות", "مع نتائج", "With results"),
 "topPosts": ("הפוסטים החזקים", "أقوى المنشورات", "Top posts"), "engagement": ("מעורבות", "التفاعل", "Engagement"), "noResults": ("אין עדיין תוצאות בתקופה הזו.", "لا نتائج في هذه الفترة.", "No results in this period yet."),
 "print": ("הדפסה / PDF", "طباعة / PDF", "Print / PDF"),
 "e_forbidden": ("אין הרשאה.", "لا صلاحية.", "Not allowed."), "e_validation": ("יש שדה לא תקין.", "حقل غير صالح.", "A field isn't valid."), "e_failed": ("הפעולה נכשלה.", "فشلت العملية.", "That didn't work."),
 "e_approveFirst": ("קודם צריך אישור.", "يلزم الموافقة أولًا.", "Approve it first."), "e_link": ("צריך קישור https תקין.", "يلزم رابط https صالح.", "A valid https link is needed."), "e_networks": ("בחרו לפחות רשת אחת.", "اختر شبكة واحدة على الأقل.", "Choose at least one network."),
 "e_empty": ("הפוסט ריק.", "المنشور فارغ.", "The post is empty."), "e_notPublished": ("קודם צריך לסמן שפורסם ברשת הזו.", "حدّد أولًا أنه نُشر.", "Mark it as published on that network first."), "e_media": ("תמונה לא שייכת לסביבת העבודה.", "صورة لا تنتمي لبيئة العمل.", "An image doesn't belong to this workspace."),
 "e_tooLong": ("הטקסט ארוך מדי לאחת הרשתות.", "النص طويل لإحدى الشبكات.", "The text is too long for one of the networks."), "e_invalidLink": ("הקישור לא תקף או שפג תוקפו.", "الرابط غير صالح أو منتهي.", "This link isn't valid or has expired."),
 "e_decided": ("כבר התקבלה החלטה על הפוסט הזה.", "تم اتخاذ قرار مسبقًا.", "A decision was already made on this post."), "e_comment": ("כתבו מה לשנות.", "اكتب ما يجب تغييره.", "Write what to change."), "e_name": ("כתבו את שמכם.", "اكتب اسمك.", "Write your name."),
 # public review page
 "rvTitle": ("אישור פוסט", "الموافقة على منشور", "Post approval"), "rvFrom": ("מאת {business}", "من {business}", "From {business}"), "rvFor": ("עבור {client}", "لـ {client}", "For {client}"),
 "rvScheduled": ("מתוכנן ל-{date}", "مجدول في {date}", "Planned for {date}"), "rvName": ("השם שלכם", "اسمك", "Your name"), "rvComment": ("הערות (חובה כשמבקשים שינויים)", "ملاحظات (مطلوبة عند طلب تعديلات)", "Comments (needed when asking for changes)"),
 "rvApprove": ("מאשר/ת", "أوافق", "Approve"), "rvChanges": ("לבקש שינויים", "طلب تعديلات", "Ask for changes"),
 "thanksApproved": ("תודה! הפוסט אושר והצוות קיבל עדכון.", "شكرًا! تمت الموافقة.", "Thanks! The post is approved and the team has been told."), "thanksChanges": ("תודה! הבקשה נשלחה לצוות.", "شكرًا! أُرسل طلبك للفريق.", "Thanks! Your request was sent to the team."),
 "rvDone": ("ההחלטה על הפוסט כבר התקבלה.", "تم اتخاذ القرار.", "A decision has already been made on this post."), "rvInvalid": ("הקישור לא תקף או שפג תוקפו. בקשו קישור חדש מהעסק.", "الرابط غير صالح. اطلب رابطًا جديدًا.", "This link isn't valid or has expired. Ask the business for a new one."),
}
for i, loc in enumerate(["he", "ar", "en"]):
    p = pathlib.Path(f"src/messages/{loc}.json"); d = json.loads(p.read_text())
    d["sc"] = {k: v[i] for k, v in S.items()}
    d["modules"]["social"] = S["title"][i]
    p.write_text(json.dumps(d, ensure_ascii=False, indent=2) + "\n")
print("ok")
