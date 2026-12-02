# Messages, support, reviews (he / ar / en). Run: python3 scripts/i18n/social.py
import json, pathlib
T = {}
def k(key, he, ar, en): T[key] = (he, ar, en)

# messages
k("inbox", "הודעות", "الرسائل", "Messages")
k("inboxEmpty", "אין עדיין שיחות. שיחה נפתחת מדף של עסק או מתוך הזמנה.", "لا توجد محادثات بعد. تبدأ المحادثة من صفحة عمل أو من داخل طلب.", "No conversations yet. Start one from a business page or from an order.")
k("unread", "{count, plural, one {הודעה חדשה} other {# הודעות חדשות}}", "{count, plural, one {رسالة جديدة} other {# رسائل جديدة}}", "{count, plural, one {1 new message} other {# new messages}}")
k("kind_direct", "שיחה", "محادثة", "Conversation")
k("kind_order", "הזמנה", "طلب", "Order")
k("kind_rfq", "בקשת הצעה", "طلب عرض", "Quote request")
k("with", "עם {names}", "مع {names}", "With {names}")
k("you", "את/ה", "أنت", "You")
k("write", "כתיבת הודעה", "كتابة رسالة", "Write a message")
k("writePlaceholder", "כתבו הודעה…", "اكتب رسالة…", "Write a message…")
k("send", "שליחה", "إرسال", "Send")
k("live", "השיחה מתעדכנת בזמן אמת", "المحادثة تتحدث مباشرة", "This conversation updates live")
k("noMessages", "עוד אין הודעות בשיחה הזאת.", "لا توجد رسائل في هذه المحادثة بعد.", "No messages here yet.")
k("openOrder", "לפרטי ההזמנה", "تفاصيل الطلب", "Order details")
k("orderChat", "שיחה על ההזמנה", "محادثة حول الطلب", "Chat about this order")
k("contact", "שליחת הודעה", "إرسال رسالة", "Send a message")
k("contactTitle", "הודעה ל{name}", "رسالة إلى {name}", "Message {name}")
k("contactFrom", "שליחה בשם", "الإرسال باسم", "Send as")
k("subject", "נושא", "الموضوع", "Subject")
k("message", "הודעה", "الرسالة", "Message")
k("contactLogin", "התחברו כדי לשלוח הודעה", "سجّل الدخول لإرسال رسالة", "Log in to send a message")
k("contactNoWorkspace", "כדי לשלוח הודעה צריך סביבת עבודה.", "لإرسال رسالة تحتاج إلى مساحة عمل.", "You need a workspace to send a message.")
# support
k("support", "שירות ותמיכה", "الدعم والخدمة", "Help & support")
k("supportIntro", "פניות לצוות TUNNEL: הזמנות, תשלומים, מחלוקות, חשבון ותקלות.", "طلبات لفريق TUNNEL: طلبات، مدفوعات، نزاعات، حساب وأعطال.", "Requests to the TUNNEL team: orders, payments, disputes, account and bugs.")
k("newTicket", "פנייה חדשה", "طلب جديد", "New request")
k("noTickets", "אין פניות פתוחות.", "لا توجد طلبات.", "No requests yet.")
k("ticketNo", "פנייה #{number}", "طلب #{number}", "Request #{number}")
k("category", "נושא הפנייה", "نوع الطلب", "Topic")
for c, (he, ar, en) in {"account": ("חשבון", "الحساب", "Account"), "order": ("הזמנה", "طلب", "Order"), "payment": ("תשלום", "دفع", "Payment"),
    "dispute": ("מחלוקת", "نزاع", "Dispute"), "vendor": ("ספק", "مزوّد", "Vendor"), "bug": ("תקלה באתר", "عطل في الموقع", "Site problem"), "other": ("אחר", "أخرى", "Other")}.items():
    k(f"cat_{c}", he, ar, en)
for s, (he, ar, en) in {"open": ("פתוחה", "مفتوح", "Open"), "waiting_customer": ("ממתינה לתגובתך", "بانتظار ردك", "Waiting for you"),
    "resolved": ("נפתרה", "تم الحل", "Resolved"), "closed": ("סגורה", "مغلق", "Closed")}.items():
    k(f"st_{s}", he, ar, en)
k("stStaff_waiting_customer", "ממתינה ללקוח", "بانتظار العميل", "Waiting for customer")
for p, (he, ar, en) in {"low": ("נמוכה", "منخفضة", "Low"), "normal": ("רגילה", "عادية", "Normal"), "high": ("גבוהה", "عالية", "High"), "urgent": ("דחופה", "عاجلة", "Urgent")}.items():
    k(f"pr_{p}", he, ar, en)
k("priority", "עדיפות", "الأولوية", "Priority")
k("relatedOrder", "הזמנה קשורה (לא חובה)", "طلب مرتبط (اختياري)", "Related order (optional)")
k("noOrder", "ללא", "بدون", "None")
k("describe", "תיאור", "الوصف", "Description")
k("describePlaceholder", "מה קרה? מה ניסיתם? מספרי הזמנות עוזרים.", "ماذا حدث؟ ماذا جربت؟ أرقام الطلبات تساعد.", "What happened? What did you try? Order numbers help.")
k("submitTicket", "שליחת הפנייה", "إرسال الطلب", "Send request")
k("reply", "תגובה", "رد", "Reply")
k("sendReply", "שליחת תגובה", "إرسال الرد", "Send reply")
k("internalNote", "הערה פנימית (רק צוות TUNNEL רואה)", "ملاحظة داخلية (يراها فريق TUNNEL فقط)", "Internal note (TUNNEL team only)")
k("internal", "פנימי", "داخلي", "Internal")
k("staff", "צוות TUNNEL", "فريق TUNNEL", "TUNNEL team")
k("markResolved", "הבעיה נפתרה", "تم حل المشكلة", "Mark as resolved")
k("reopen", "פתיחה מחדש", "إعادة فتح", "Reopen")
k("closeTicket", "סגירת הפנייה", "إغلاق الطلب", "Close request")
k("assignMe", "שיוך אליי", "إسناد لي", "Assign to me")
k("assignedTo", "בטיפול: {name}", "قيد المعالجة: {name}", "Handled by {name}")
k("unassigned", "לא שויך", "غير مُسند", "Unassigned")
k("fromLabel", "מאת", "من", "From")
k("handlerLabel", "בטיפול", "يعالجه", "Handled by")
k("mineFilter", "שלי", "المُسندة لي", "Mine")
k("createWorkspace", "פתיחת סביבת עבודה", "إنشاء مساحة عمل", "Create a workspace")
k("allTickets", "פניות", "الطلبات", "Requests")
k("filterAll", "הכול", "الكل", "All")
k("from", "מאת {name}", "من {name}", "From {name}")
# reviews
k("reviews", "ביקורות", "التقييمات", "Reviews")
k("reviewsCount", "{count, plural, one {ביקורת אחת} other {# ביקורות}}", "{count, plural, one {تقييم واحد} other {# تقييمات}}", "{count, plural, one {1 review} other {# reviews}}")
k("noReviews", "עדיין אין ביקורות. ביקורת אפשר לכתוב רק אחרי הזמנה שהושלמה.", "لا توجد تقييمات بعد. يمكن كتابة تقييم فقط بعد طلب مكتمل.", "No reviews yet. Reviews come only from completed orders.")
k("verified", "הזמנה מאומתת ב-TUNNEL", "طلب موثّق عبر TUNNEL", "Verified TUNNEL order")
k("rateTitle", "איך היה?", "كيف كانت التجربة؟", "How did it go?")
k("rateIntro", "הביקורת תופיע בדף העסק. אפשר לכתוב אחת לכל הזמנה.", "سيظهر التقييم في صفحة العمل. تقييم واحد لكل طلب.", "Your review appears on the business page. One per order.")
k("rating", "דירוג", "التقييم", "Rating")
k("stars", "{n, plural, one {כוכב אחד} other {# כוכבים}}", "{n, plural, one {نجمة واحدة} other {# نجوم}}", "{n, plural, one {1 star} other {# stars}}")
k("reviewBody", "מה כדאי שאחרים יידעו? (לא חובה)", "ما الذي يجب أن يعرفه الآخرون؟ (اختياري)", "What should others know? (optional)")
k("submitReview", "פרסום הביקורת", "نشر التقييم", "Publish review")
k("yourReview", "הביקורת שלך", "تقييمك", "Your review")
k("vendorReply", "תגובת העסק", "رد العمل", "Business reply")
k("replyPlaceholder", "תודה, הבהרה או מה תוקן", "شكر أو توضيح أو ما تم إصلاحه", "Thanks, a clarification or what was fixed")
k("publishReply", "פרסום תגובה", "نشر الرد", "Publish reply")
k("reviewHidden", "מוסתרת", "مخفي", "Hidden")
k("hide", "הסתרה", "إخفاء", "Hide")
k("unhide", "החזרה", "إظهار", "Show again")
k("moderation", "ביקורות", "التقييمات", "Reviews")
# errors / notices
k("ok_sent", "נשלח", "تم الإرسال", "Sent")
k("ok_reviewed", "תודה! הביקורת פורסמה.", "شكرًا! تم نشر التقييم.", "Thanks! Your review is published.")
k("ok_replied", "התגובה פורסמה.", "تم نشر الرد.", "Reply published.")
for e, (he, ar, en) in {"empty": ("אי אפשר לשלוח הודעה ריקה.", "لا يمكن إرسال رسالة فارغة.", "The message is empty."),
    "validation": ("בדקו את השדות ונסו שוב.", "تحقق من الحقول وحاول مجددًا.", "Check the fields and try again."),
    "rating": ("בחרו דירוג בין 1 ל-5.", "اختر تقييمًا من 1 إلى 5.", "Pick a rating from 1 to 5."),
    "notReachable": ("אפשר לשלוח הודעה רק לעסק מאושר או לעסק שעבדתם איתו.", "يمكن المراسلة فقط لعمل معتمد أو عمل تعاملت معه.", "You can message approved businesses or ones you've worked with."),
    "sameWorkspace": ("זו סביבת העבודה שלכם.", "هذه مساحة عملك.", "That's your own workspace."),
    "notCompleted": ("אפשר לכתוב ביקורת רק אחרי שההזמנה הושלמה.", "يمكن التقييم فقط بعد اكتمال الطلب.", "You can review only after the order is completed."),
    "alreadyReviewed": ("כבר נכתבה ביקורת להזמנה הזאת.", "تمت كتابة تقييم لهذا الطلب.", "This order already has a review."),
    "disputeNeedsOrder": ("מחלוקת חייבת להיות קשורה להזמנה.", "يجب ربط النزاع بطلب.", "A dispute must be linked to an order."),
    "forbidden": ("אין לך הרשאה לפעולה הזאת.", "لا تملك صلاحية لهذا الإجراء.", "You don't have permission for this."),
    "notFound": ("לא נמצא.", "غير موجود.", "Not found."),
    "login": ("צריך להתחבר.", "يجب تسجيل الدخول.", "Please log in."),
    "generic": ("משהו השתבש. נסו שוב.", "حدث خطأ. حاول مجددًا.", "Something went wrong. Try again.")}.items():
    k(f"err_{e}", he, ar, en)

root = pathlib.Path(__file__).resolve().parents[2] / "src/messages"
for i, loc in enumerate(["he", "ar", "en"]):
    p = root / f"{loc}.json"; d = json.loads(p.read_text())
    d["social"] = {key: v[i] for key, v in T.items()}
    d["modules"]["messages"] = ("הודעות", "الرسائل", "Messages")[i]
    d["modules"]["support"] = ("שירות ותמיכה", "الدعم", "Support")[i]
    p.write_text(json.dumps(d, ensure_ascii=False, indent=2) + "\n")
print(len(T), "social keys")
