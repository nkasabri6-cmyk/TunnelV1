"""Strings for support completion (M50). Run: python3 scripts/i18n/support_plus.py"""
import json, pathlib
S = {
 "files": ("קבצים מצורפים", "ملفات مرفقة", "Attachments"), "noFiles": ("אין קבצים מצורפים.", "لا ملفات مرفقة.", "No attachments."),
 "escalate": ("העברה למנהל", "تصعيد إلى مدير", "Escalate to a manager"),
 "escalateHint": ("הבקשה תעבור לטיפול מנהל ב-TUNNEL בעדיפות דחופה.", "سينتقل الطلب لمدير في TUNNEL بأولوية عاجلة.", "A TUNNEL manager will take the request with urgent priority."),
 "escalateReason": ("למה צריך מנהל? (חובה)", "لماذا تحتاجون مديرًا؟ (إلزامي)", "Why does this need a manager? (required)"),
 "escalateSend": ("העברה למנהל", "تصعيد", "Escalate"), "escalated": ("הבקשה הועברה למנהל.", "تم تصعيد الطلب.", "Escalated to a manager."),
 "escalatedBadge": ("הועבר למנהל", "مُصعّد", "Escalated"), "escalatedWhy": ("סיבת ההעברה", "سبب التصعيد", "Escalation reason"),
 "escalatedFilter": ("הועברו למנהל ({n} פתוחות)", "مُصعّدة ({n} مفتوحة)", "Escalated ({n} open)"),
 "rateTitle": ("איך היה הטיפול?", "كيف كانت الخدمة؟", "How was the help?"), "rateComment": ("משהו להוסיף? (לא חובה)", "إضافة؟ (اختياري)", "Anything to add? (optional)"),
 "rateSend": ("שליחת דירוג", "إرسال التقييم", "Send rating"), "rated": ("תודה על הדירוג.", "شكرًا على التقييم.", "Thanks for rating."),
 "yourRating": ("דירגתם {n} מתוך 5", "قيّمتم {n} من 5", "You rated {n} of 5"),
 "quality": ("דירוג שירות ב-90 הימים האחרונים: {avg} מתוך 5 ({n} דירוגים)", "تقييم الخدمة آخر 90 يومًا: {avg} من 5 ({n} تقييمات)", "Service rating, last 90 days: {avg} of 5 ({n} ratings)"),
 "qualityNone": ("עוד אין דירוגי שירות ב-90 הימים האחרונים.", "لا تقييمات خدمة في آخر 90 يومًا.", "No service ratings in the last 90 days."),
 "e_reason": ("כתבו סיבה (לפחות 3 תווים).", "اكتبوا سببًا (3 أحرف على الأقل).", "Write a reason (at least 3 characters)."),
 "e_already": ("הבקשה כבר הועברה למנהל.", "سبق تصعيد الطلب.", "Already escalated."), "e_rating": ("בחרו דירוג מ-1 עד 5.", "اختاروا تقييمًا من 1 إلى 5.", "Choose a rating from 1 to 5."),
 "e_alreadyRated": ("כבר דירגתם את הבקשה הזו.", "سبق أن قيّمتم هذا الطلب.", "You already rated this request."), "e_failed": ("הפעולה נכשלה. נסו שוב.", "فشلت العملية. حاولوا مجددًا.", "That didn't work. Try again."),
}
for i, loc in enumerate(["he", "ar", "en"]):
    p = pathlib.Path(f"src/messages/{loc}.json"); d = json.loads(p.read_text())
    d["supportPlus"] = {k: v[i] for k, v in S.items()}
    p.write_text(json.dumps(d, ensure_ascii=False, indent=2) + "\n")
print("ok")
