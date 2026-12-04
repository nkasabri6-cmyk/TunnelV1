"""Strings for the Creative Network (M39). Run: python3 scripts/i18n/network.py"""
import json, pathlib
S = {
 "title": ("השראה ועבודות", "إلهام وأعمال", "Work & inspiration"), "sub": ("עבודות אמיתיות של עסקים ויוצרים ב-TUNNEL. אהבתם משהו? אפשר להזמין שירות דומה מאותו עסק.", "أعمال حقيقية من أعمال ومبدعين على TUNNEL. أعجبك شيء؟ اطلب خدمة مشابهة.", "Real work by businesses and creators on TUNNEL. Like something? Order a similar service from the same business."),
 "all": ("הכול", "الكل", "All"), "recent": ("חדש", "الأحدث", "Newest"), "popular": ("הכי אהוב", "الأكثر إعجابًا", "Most appreciated"), "following": ("עסקים שאני עוקב/ת", "أعمال أتابعها", "Businesses I follow"),
 "search": ("חיפוש עבודות, עסקים או תגיות", "ابحث عن أعمال أو تسميات", "Search work, businesses or tags"), "empty": ("אין עבודות שמתאימות כאן עדיין.", "لا أعمال مطابقة بعد.", "No matching work here yet."),
 "emptyFollowing": ("עקבו אחרי עסקים כדי לראות כאן את העבודות החדשות שלהם.", "تابع أعمالًا لترى أعمالها الجديدة هنا.", "Follow businesses to see their new work here."),
 "more": ("עוד עבודות", "المزيد", "More work"),
 "like": ("אהבתי", "أعجبني", "Appreciate"), "liked": ("אהבת", "أعجبك", "Appreciated"), "likes": ("{n, plural, one {הערכה אחת} other {# הערכות}}", "{n, plural, one {إعجاب واحد} other {# إعجابات}}", "{n, plural, one {1 appreciation} other {# appreciations}}"),
 "follow": ("מעקב", "متابعة", "Follow"), "unfollow": ("במעקב", "تتابعه", "Following"), "followers": ("{n, plural, one {עוקב אחד} other {# עוקבים}}", "{n, plural, one {متابع واحد} other {# متابعين}}", "{n, plural, one {1 follower} other {# followers}}"),
 "works": ("{n, plural, one {עבודה אחת} other {# עבודות}}", "{n, plural, one {عمل واحد} other {# أعمال}}", "{n, plural, one {1 work} other {# works}}"),
 "save": ("שמירה לאוסף", "حفظ في مجموعة", "Save to collection"), "newCollection": ("אוסף חדש", "مجموعة جديدة", "New collection"), "collection": ("אוסף", "المجموعة", "Collection"),
 "saved": ("נשמר באוסף.", "حُفظ في المجموعة.", "Saved to the collection."), "collections": ("האוספים שלי", "مجموعاتي", "My collections"), "noCollections": ("עוד אין אוספים. שמרו עבודות שאהבתם.", "لا مجموعات بعد.", "No collections yet. Save work you like."),
 "comments": ("תגובות", "التعليقات", "Comments"), "comment": ("כתבו תגובה", "اكتب تعليقًا", "Write a comment"), "send": ("שליחה", "إرسال", "Send"), "commented": ("התגובה פורסמה.", "نُشر التعليق.", "Comment posted."),
 "noComments": ("עוד אין תגובות.", "لا تعليقات بعد.", "No comments yet."), "hide": ("הסתרה", "إخفاء", "Hide"), "signInTo": ("התחברו כדי לאהוב, לשמור ולהגיב", "سجّل الدخول للإعجاب والحفظ والتعليق", "Sign in to appreciate, save and comment"),
 "credits": ("קרדיטים", "المساهمون", "Credits"), "client": ("לקוח", "العميل", "Client"), "year": ("שנה", "السنة", "Year"), "tags": ("תגיות", "تسميات", "Tags"),
 "orderSimilar": ("להזמין שירות דומה", "اطلب خدمة مشابهة", "Order a similar service"), "toStore": ("לחנות של {name}", "إلى متجر {name}", "Visit {name}'s store"),
 "moreFrom": ("עוד מ-{name}", "المزيد من {name}", "More from {name}"), "by": ("מאת", "بواسطة", "by"),
 "addCredit": ("קרדיט לעסק שותף", "إضافة مساهم", "Credit a partner business"), "creditSlug": ("כתובת העסק ב-TUNNEL (למשל orly-print-demo)", "عنوان العمل في TUNNEL", "The business's TUNNEL address (e.g. orly-print-demo)"),
 "creditRole": ("תפקיד", "الدور", "Role"), "creditSent": ("נשלח לאישור העסק השותף.", "أُرسل للموافقة.", "Sent to the partner business to accept."), "pendingCredits": ("קרדיטים שמחכים לאישורכם", "مساهمات بانتظار موافقتكم", "Credits waiting for your approval"),
 "accept": ("אישור", "قبول", "Accept"), "decline": ("דחייה", "رفض", "Decline"), "cr_pending": ("ממתין לאישור", "بانتظار الموافقة", "Waiting for approval"), "cr_accepted": ("אושר", "مقبول", "Accepted"), "cr_declined": ("נדחה", "مرفوض", "Declined"),
 "video": ("קישור לסרטון (YouTube / Vimeo, לא חובה)", "رابط فيديو (اختياري)", "Video link (YouTube / Vimeo, optional)"), "tagsField": ("תגיות, מופרדות בפסיק", "تسميات مفصولة بفواصل", "Tags, comma-separated"),
 "e_signIn": ("צריך להתחבר.", "يلزم تسجيل الدخول.", "Please sign in."), "e_failed": ("הפעולה נכשלה.", "فشلت العملية.", "That didn't work."), "e_name": ("תנו שם לאוסף.", "سمِّ المجموعة.", "Name the collection."),
 "e_short": ("כתבו לפחות 2 תווים.", "حرفان على الأقل.", "Write at least 2 characters."), "e_ownBusiness": ("זה העסק שלכם.", "هذا عملك.", "This is your own business."), "e_noBusiness": ("לא נמצא עסק פעיל בכתובת הזו.", "لا يوجد عمل نشط بهذا العنوان.", "No live business at that address."),
 "e_already": ("העסק כבר קיבל קרדיט.", "تمت إضافته مسبقًا.", "That business is already credited."), "done": ("בוצע.", "تم.", "Done."),
 "navWork": ("השראה", "إلهام", "Inspiration"),
}
for i, loc in enumerate(["he", "ar", "en"]):
    p = pathlib.Path(f"src/messages/{loc}.json"); d = json.loads(p.read_text())
    d["network"] = {k: v[i] for k, v in S.items()}
    p.write_text(json.dumps(d, ensure_ascii=False, indent=2) + "\n")
print("ok")
