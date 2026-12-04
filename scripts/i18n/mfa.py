"""Two-step verification strings (29.3). Run: python3 scripts/i18n/mfa.py"""
import json, pathlib
T = {
 "title": ("אבטחה ואימות דו-שלבי", "الأمان والتحقق بخطوتين", "Security and two-step verification"),
 "lead": ("אחרי הסיסמה, נבקש גם קוד מאפליקציית אימות בטלפון. כך גם מי שיודע את הסיסמה לא ייכנס.", "بعد كلمة المرور نطلب رمزًا من تطبيق تحقق في الهاتف، فلا يدخل من يعرف كلمة المرور وحدها.", "After your password we'll also ask for a code from an authenticator app on your phone, so a password alone isn't enough to get in."),
 "back": ("החשבון שלי", "حسابي", "My account"), "loading": ("טוען…", "جارٍ التحميل…", "Loading…"),
 "statusOn": ("אימות דו-שלבי פעיל", "التحقق بخطوتين مفعّل", "Two-step verification is on"),
 "statusOff": ("אימות דו-שלבי כבוי", "التحقق بخطوتين متوقف", "Two-step verification is off"),
 "app": ("אפליקציית אימות", "تطبيق تحقق", "Authenticator app"),
 "turnOn": ("הפעלת אימות דו-שלבי", "تفعيل التحقق بخطوتين", "Turn on two-step verification"),
 "turnOff": ("כיבוי", "إيقاف", "Turn off"),
 "step1": ("פתחו אפליקציית אימות בטלפון.", "افتحوا تطبيق تحقق في الهاتف.", "Open an authenticator app on your phone."),
 "step2": ("סרקו את הקוד או הקלידו את המפתח.", "امسحوا الرمز أو اكتبوا المفتاح.", "Scan the code or type the key."),
 "step3": ("הקלידו את 6 הספרות שמופיעות באפליקציה.", "اكتبوا الأرقام الستة الظاهرة في التطبيق.", "Type the 6 digits the app shows."),
 "qrAlt": ("קוד QR לאפליקציית האימות", "رمز QR لتطبيق التحقق", "QR code for the authenticator app"),
 "manual": ("אי אפשר לסרוק? מפתח:", "لا يمكن المسح؟ المفتاح:", "Can't scan? Key:"),
 "code": ("קוד בן 6 ספרות", "رمز من 6 أرقام", "6-digit code"),
 "confirm": ("אישור והפעלה", "تأكيد وتفعيل", "Confirm and turn on"),
 "verify": ("כניסה", "دخول", "Sign in"),
 "on": ("אימות דו-שלבי הופעל.", "تم تفعيل التحقق بخطوتين.", "Two-step verification is on."),
 "offDone": ("אימות דו-שלבי כובה.", "تم إيقاف التحقق بخطوتين.", "Two-step verification is off."),
 "e_code": ("הקוד לא נכון או שפג תוקפו. נסו את הקוד הבא באפליקציה.", "الرمز غير صحيح أو انتهت صلاحيته. جرّبوا الرمز التالي.", "That code is wrong or expired. Try the next code in the app."),
 "e_enroll": ("לא הצלחנו להתחיל. נסו שוב.", "تعذّر البدء. حاولوا مجددًا.", "Couldn't start. Try again."),
 "e_off": ("כדי לכבות, היכנסו קודם עם קוד מהאפליקציה.", "للإيقاف، ادخلوا أولًا برمز من التطبيق.", "To turn it off, sign in with a code from the app first."),
 "challengeTitle": ("קוד אימות", "رمز التحقق", "Verification code"),
 "challengeLead": ("הקלידו את הקוד מאפליקציית האימות כדי להשלים את הכניסה.", "اكتبوا الرمز من تطبيق التحقق لإكمال الدخول.", "Type the code from your authenticator app to finish signing in."),
}
for i, loc in enumerate(["he", "ar", "en"]):
    p = pathlib.Path(f"src/messages/{loc}.json"); d = json.loads(p.read_text())
    d["mfa"] = {k: v[i] for k, v in T.items()}
    p.write_text(json.dumps(d, ensure_ascii=False, indent=2) + "\n")
print("ok")
