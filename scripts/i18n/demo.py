# Demo Center + demo banner translations (he / ar / en). Run: python3 scripts/i18n/demo.py
import json, pathlib
T = {}
def k(key, he, ar, en): T[key] = (he, ar, en)

k("metaTitle", "Demo Center", "Demo Center", "Demo Center")
k("banner", "סביבת הדגמה · נתוני בדיקה בלבד · אין חיובים, מיילים או פרסומים אמיתיים",
  "بيئة عرض · بيانات تجريبية فقط · لا مدفوعات ولا رسائل ولا نشر حقيقي",
  "Demo environment · test data only · no real charges, emails or posts")
k("bannerShort", "סביבת הדגמה", "بيئة عرض", "Demo")
k("bannerAs", "מחובר/ת כ: {name}", "متصل كـ: {name}", "Signed in as {name}")
k("bannerSwitch", "החלפת משתמש", "تبديل المستخدم", "Switch account")
k("title", "TUNNEL Demo Center", "TUNNEL Demo Center", "TUNNEL Demo Center")
k("intro", "אותו קוד ואותם מנועים כמו באתר האמיתי, עם מסד נתונים, קבצים וחשבונות נפרדים. לחצו על כל משתמש כדי להיכנס בשמו — בלי סיסמה ובלי הרשמה.",
  "نفس الكود والمحركات مثل الموقع الحقيقي، مع قاعدة بيانات وملفات وحسابات منفصلة. اضغط على أي مستخدم للدخول باسمه — بلا كلمة مرور وبلا تسجيل.",
  "Same code and engines as the live site, with its own database, files and accounts. Click any person to sign in as them — no password, no sign-up.")
k("safe1", "אין סליקה: הזמנות נשלחות כבקשות בלבד", "لا دفع: الطلبات تُرسل كطلبات فقط", "No payments: orders are requests only")
k("safe2", "לא נשלחים מיילים, הודעות או פרסומים ברשתות", "لا تُرسل رسائل بريد أو إشعارات أو منشورات", "No emails, messages or social posts are sent")
k("safe3", "אין גישה לנתוני Production — הכול כאן נתוני בדיקה", "لا وصول لبيانات الإنتاج — كل شيء هنا تجريبي", "No access to production data — everything here is test data")
k("current", "את/ה מחובר/ת כעת כ־{name}", "أنت متصل الآن كـ{name}", "You're signed in as {name}")
k("notSigned", "עדיין לא נכנסת לאף משתמש.", "لم تدخل بأي مستخدم بعد.", "You haven't picked an account yet.")
k("signOut", "התנתקות", "تسجيل الخروج", "Sign out")
k("enterAs", "כניסה", "دخول", "Sign in")
k("youAreHere", "את/ה כאן", "أنت هنا", "You're here")
k("journeyTitle", "תרחיש מלא: הזמנת כרטיסי ביקור", "سيناريو كامل: طلب بطاقات أعمال", "Full scenario: a business-card order")
k("journeyIntro", "ההזמנה כבר עברה את כל השלבים. היכנסו בשם כל אחד מהמשתתפים כדי לראות אותה מהצד שלו — או פתחו הזמנה חדשה ועברו את המסלול בעצמכם.",
  "مرّ الطلب بكل المراحل. ادخل باسم كل مشارك لترى الطلب من جهته — أو افتح طلبًا جديدًا ومرّ بالمسار بنفسك.",
  "This order already went through every step. Sign in as each participant to see it from their side, or place a new order and walk the path yourself.")
k("step_customer", "הלקוח מזמין ומאשר הגהה", "الزبون يطلب ويوافق على البروفة", "Customer orders and approves the proof")
k("step_sales", "מכירות מאשרות את ההזמנה", "المبيعات تقبل الطلب", "Sales accepts the order")
k("step_designer", "הגרפיקאית שולחת הגהה", "المصممة ترسل البروفة", "Designer sends the proof")
k("step_production", "הייצור מקבל משימות", "الإنتاج يستلم المهام", "Production gets the tasks")
k("step_owner", "הבעלים רואה כספים וביקורת", "المالكة ترى المالية والتقييم", "Owner sees finance and the review")
k("tryTitle", "מה כדאי לנסות", "ماذا تجرب", "Things to try")
k("try1", "כמנהל מכירות בדפוס: לאשר את הזמנת המדבקות שממתינה", "كمدير مبيعات في المطبعة: اقبل طلب الملصقات المنتظر", "As the print sales manager: accept the waiting sticker order")
k("try2", "כלקוח העסקי: לאשר את הצעת המחיר לסרטון הפרסומת", "كزبون تجاري: اقبل عرض سعر فيديو الإعلان", "As the business customer: accept the quote for the commercial")
k("try3", "כ-Super Admin: לאשר או לדחות את בקשת הספקית החדשה", "كـ Super Admin: اقبل أو ارفض طلب المزوّدة الجديدة", "As Super Admin: approve or reject the new vendor application")
k("try4", "כעובד ייצור: לראות שרק המשימות שלו גלויות לו", "كعامل إنتاج: لاحظ أنه يرى مهامه فقط", "As a production worker: notice he sees only his own tasks")
k("try5", "כמתקין שילוט: לפתוח את משימת המדידה בשטח", "كفني تركيب: افتح مهمة القياس في الموقع", "As the sign installer: open the on-site measuring task")
k("accountsTitle", "כל סוגי המשתמשים", "كل أنواع المستخدمين", "Every kind of account")
k("readinessTitle", "מוכנות המודולים", "جاهزية الوحدات", "Module readiness")
k("readinessIntro", "נלקח ישירות ממסמך הדרישות המחייב ({total} דרישות). מתעדכן בכל פריסה.",
  "مأخوذ مباشرة من وثيقة المتطلبات الملزمة ({total} متطلبًا). يتحدث مع كل نشر.",
  "Taken straight from the binding requirements tracker ({total} requirements). Updates with every deploy.")
k("partA", "המסמך המקורי — 33 סעיפים", "الوثيقة الأصلية — 33 بندًا", "Original document — 33 sections")
k("partB", "תוספת 3 — הרחבות", "الإضافة 3 — توسعات", "Addendum 3 — expansions")
k("lg_done", "הושלם ונבדק", "مكتمل ومُختبر", "Done and tested")
k("lg_built", "בנוי", "مبني", "Built")
k("lg_partial", "חלקי", "جزئي", "Partial")
k("lg_db", "תשתית בלבד", "بنية تحتية فقط", "Infrastructure only")
k("lg_external", "דורש חיבור חיצוני", "يتطلب ربطًا خارجيًا", "Needs an external connection")
k("lg_missing", "לא התחיל", "لم يبدأ", "Not started")
k("sectionLine", "{done} מתוך {total} הושלמו", "{done} من {total} مكتمل", "{done} of {total} done")
k("resetTitle", "איפוס הסביבה", "إعادة ضبط البيئة", "Reset the environment")
k("resetBody", "מוחק את כל מה שנוצר בבדיקות (הזמנות, משימות, הודעות, עסקים) ובונה מחדש את התרחיש המקורי. המשתמשים נשארים.",
  "يحذف كل ما أُنشئ أثناء التجارب (طلبات ومهام ورسائل وأعمال) ويعيد بناء السيناريو الأصلي. المستخدمون يبقون.",
  "Deletes everything created while testing (orders, tasks, messages, businesses) and rebuilds the original scenario. Accounts stay.")
k("resetConfirm", "כן, לאפס את כל נתוני הבדיקה", "نعم، أعد ضبط كل بيانات التجربة", "Yes, reset all test data")
k("resetCta", "איפוס ובנייה מחדש", "إعادة الضبط والبناء", "Reset and rebuild")
k("resetDone", "הסביבה אופסה ונבנתה מחדש.", "تمت إعادة ضبط البيئة وبنائها من جديد.", "The environment was reset and rebuilt.")
k("lastReset", "נבנה לאחרונה: {when}", "آخر بناء: {when}", "Last rebuilt: {when}")
k("err_unavailable", "הפעולה זמינה רק בסביבת ההדגמה עם קישור הגישה.", "الإجراء متاح فقط في بيئة العرض مع رابط الوصول.", "Only available in the demo environment with the access link.")
k("err_signin", "הכניסה נכשלה. נסו לאפס את הסביבה.", "فشل الدخول. جرّب إعادة ضبط البيئة.", "Sign-in failed. Try resetting the environment.")
k("err_reset", "האיפוס לא בוצע. סמנו את תיבת האישור ונסו שוב.", "لم تتم إعادة الضبط. حدّد مربع التأكيد وحاول مجددًا.", "The reset didn't run. Tick the confirmation and try again.")

root = pathlib.Path(__file__).resolve().parents[2] / "src/messages"
for i, loc in enumerate(["he", "ar", "en"]):
    p = root / f"{loc}.json"; d = json.loads(p.read_text())
    d.setdefault("demo", {}).update({key: v[i] for key, v in T.items()})
    for bt, names in {"outdoor_media": ("שלטי חוצות", "لوحات طرقية", "Outdoor media"), "content_creator": ("יוצר/ת תוכן", "صانع/ة محتوى", "Content creator")}.items():
        d["businessTypes"][bt] = names[i]
    for pk, names in {"sites": ("אתרי פרסום ומלאי", "مواقع الإعلان والمخزون", "Billboard sites and inventory"),
                      "bookings": ("לוח תפוסה והזמנות", "جدول الإشغال والحجوزات", "Occupancy calendar and bookings")}.items():
        d["planned"][pk] = names[i]
    p.write_text(json.dumps(d, ensure_ascii=False, indent=2) + "\n")
print(len(T), "demo keys")
