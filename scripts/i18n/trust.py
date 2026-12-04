"""Strings for trust and safety (M48). Run: python3 scripts/i18n/trust.py"""
import json, pathlib
S = {
 "report": ("דיווח", "إبلاغ", "Report"), "why": ("מה הבעיה?", "ما المشكلة؟", "What's wrong?"), "pick": ("בחרו סיבה", "اختاروا سببًا", "Choose a reason"),
 "note": ("פרטים (לא חובה)", "تفاصيل (اختياري)", "Details (optional)"), "send": ("שליחת דיווח", "إرسال البلاغ", "Send report"),
 "privacy": ("הדיווח נשלח לצוות TUNNEL בלבד. העסק לא יודע מי דיווח.", "يصل البلاغ لفريق TUNNEL فقط. لا يعرف العمل من أبلغ.", "Only the TUNNEL team sees reports. The business won't know who reported."),
 "reported": ("הדיווח נשלח. תודה.", "تم إرسال البلاغ. شكرًا.", "Report sent. Thank you."), "already": ("כבר דיווחתם על זה. הדיווח בטיפול.", "سبق أن أبلغتم. البلاغ قيد المعالجة.", "You already reported this. It's being reviewed."),
 "r_spam": ("ספאם", "رسائل مزعجة", "Spam"), "r_offensive": ("תוכן פוגעני", "محتوى مسيء", "Offensive"), "r_fake": ("מזויף או מטעה", "مزيّف أو مضلّل", "Fake or misleading"),
 "r_copyright": ("הפרת זכויות יוצרים", "انتهاك حقوق النشر", "Copyright infringement"), "r_scam": ("הונאה", "احتيال", "Scam"), "r_other": ("אחר", "أخرى", "Other"),
 "e_signIn": ("צריך להתחבר כדי לדווח.", "يجب تسجيل الدخول للإبلاغ.", "Sign in to report."), "e_reason": ("בחרו סיבה.", "اختاروا سببًا.", "Choose a reason."),
 "e_limit": ("הגעתם למספר הדיווחים היומי. נסו מחר.", "وصلتم للحد اليومي للبلاغات. حاولوا غدًا.", "You've reached today's report limit. Try tomorrow."),
 "e_failed": ("הפעולה נכשלה. נסו שוב.", "فشلت العملية. حاولوا مجددًا.", "That didn't work. Try again."),
 "e_cannotHide": ("את זה אי אפשר להסתיר מכאן. השעו את העסק ממסך העסקים.", "لا يمكن إخفاء هذا من هنا. علّقوا العمل من شاشة الأعمال.", "This can't be hidden here. Suspend the business from the businesses screen."),
 "block": ("חסימת השיחה", "حظر المحادثة", "Block conversation"), "unblock": ("ביטול החסימה", "إلغاء الحظر", "Unblock"),
 "blocked": ("השיחה נחסמה.", "تم حظر المحادثة.", "Conversation blocked."), "unblocked": ("החסימה בוטלה.", "أُلغي الحظر.", "Unblocked."),
 "youBlocked": ("חסמתם את השיחה. הצד השני לא יכול לשלוח לכם הודעות כאן.", "حظرتم المحادثة. لا يستطيع الطرف الآخر مراسلتكم هنا.", "You blocked this conversation. The other side can't message you here."),
 "theyBlocked": ("הצד השני חסם את השיחה, ולכן אי אפשר לשלוח בה הודעות.", "حظر الطرف الآخر المحادثة، لذا لا يمكن الإرسال فيها.", "The other side blocked this conversation, so you can't send messages here."),
 "adminNav": ("דיווחים", "البلاغات", "Reports"), "adminTitle": ("דיווחים על תוכן", "بلاغات المحتوى", "Content reports"),
 "adminLead": ("דיווחים של משתמשים על עבודות, תגובות, ביקורות, מוצרים, עסקים ושיחות. הסתרה מורידה את הפריט מהאתר וסוגרת את כל הדיווחים עליו. כל החלטה נרשמת ביומן.", "بلاغات المستخدمين عن الأعمال والتعليقات والتقييمات والمنتجات والأعمال التجارية والمحادثات. الإخفاء يزيل العنصر ويغلق كل بلاغاته. كل قرار يُسجَّل.", "People's reports about work, comments, reviews, products, businesses and conversations. Hiding takes the item down and closes every report on it. Every decision is logged."),
 "tab_open": ("פתוחים", "مفتوحة", "Open"), "tab_actioned": ("הוסתרו", "أُخفيت", "Hidden"), "tab_dismissed": ("נדחו", "رُفضت", "Dismissed"),
 "empty": ("אין דיווחים כאן.", "لا بلاغات هنا.", "No reports here."), "k_work": ("עבודה", "عمل", "Work"), "k_comment": ("תגובה", "تعليق", "Comment"),
 "k_review": ("ביקורת", "تقييم", "Review"), "k_conversation": ("שיחה", "محادثة", "Conversation"), "k_business": ("עסק", "عمل تجاري", "Business"), "k_offering": ("מוצר", "منتج", "Product"),
 "openCount": ("{n} דיווחים פתוחים", "{n} بلاغات مفتوحة", "{n} open reports"), "alreadyHidden": ("כבר מוסתר", "مخفي مسبقًا", "Already hidden"),
 "gone": ("הפריט נמחק", "حُذف العنصر", "Item deleted"), "business": ("עסק", "العمل", "Business"), "by": ("דווח על ידי {name}", "أبلغ عنه {name}", "Reported by {name}"),
 "hide": ("הסתרה מהאתר", "إخفاء من الموقع", "Hide from the site"), "dismiss": ("דחיית הדיווח", "رفض البلاغ", "Dismiss report"),
 "decisionNote": ("נימוק (נשמר ביומן)", "سبب (يُحفظ في السجل)", "Reason (kept in the log)"),
 "hidden": ("הפריט הוסתר.", "تم إخفاء العنصر.", "Item hidden."), "dismissed": ("הדיווח נדחה.", "رُفض البلاغ.", "Report dismissed."),
 "businessHint": ("כדי להוריד עסק, השעו אותו ממסך העסקים.", "لإزالة عمل، علّقوه من شاشة الأعمال.", "To take a business down, suspend it from the businesses screen."),
 "conversationHint": ("תוכן השיחה פרטי. אם צריך, פנו לעסק או השעו אותו.", "محتوى المحادثة خاص. عند الحاجة تواصلوا مع العمل أو علّقوه.", "Conversations are private. If needed, contact or suspend the business."),
}
N = {"e_tooMany": ("יותר מדי תגובות בזמן קצר. נסו שוב בעוד דקה.", "تعليقات كثيرة خلال وقت قصير. حاولوا بعد دقيقة.", "Too many comments in a short time. Try again in a minute."),
     "e_duplicate": ("כבר כתבתם את התגובה הזו.", "كتبتم هذا التعليق من قبل.", "You already posted this comment.")}
for i, loc in enumerate(["he", "ar", "en"]):
    p = pathlib.Path(f"src/messages/{loc}.json"); d = json.loads(p.read_text())
    d["trust"] = {k: v[i] for k, v in S.items()}
    d["network"].update({k: v[i] for k, v in N.items()})
    p.write_text(json.dumps(d, ensure_ascii=False, indent=2) + "\n")
print("ok")
