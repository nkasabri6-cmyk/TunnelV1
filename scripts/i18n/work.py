# Order work (project + steps) strings. Run: python3 scripts/i18n/work.py
import json, pathlib
T = {}
def k(key, he, ar, en): T[key] = (he, ar, en)
k("title", "עבודה על ההזמנה", "العمل على الطلب", "Work on this order")
k("intro", "פותחים פרויקט לעבודה, הלקוח נוסף ללקוחות שלכם, וכל שלב הופך למשימה שאפשר לשייך לעובד.", "نفتح مشروعًا للعمل، يُضاف الزبون إلى زبائنكم، وكل خطوة تصبح مهمة يمكن إسنادها لموظف.", "Open a project for the work: the customer is added to your clients and every step becomes a task you can assign.")
k("stepsLabel", "שלבי העבודה", "خطوات العمل", "Work steps")
k("stepsHint", "שלב אחד בכל שורה. אפשר לשנות לפני השמירה.", "خطوة في كل سطر. يمكن التعديل قبل الحفظ.", "One step per line. Edit before saving.")
k("start", "פתיחת עבודה על ההזמנה", "بدء العمل على الطلب", "Start work on this order")
k("openProject", "לפרויקט", "إلى المشروع", "Open project")
k("progress", "{done} מתוך {total} שלבים הושלמו", "اكتملت {done} من {total} خطوات", "{done} of {total} steps done")
k("assignee", "אחראי", "المسؤول", "Assignee"); k("unassigned", "לא שויך", "غير مُسند", "Unassigned"); k("due", "תאריך יעד", "تاريخ الاستحقاق", "Due date")
k("save", "שמירה", "حفظ", "Save"); k("saved", "נשמר", "تم الحفظ", "Saved")
k("newStep", "שלב נוסף", "خطوة إضافية", "Another step"); k("add", "הוספה", "إضافة", "Add")
k("err_validation", "בדקו את השלבים: עד 30 שלבים, עד 200 תווים כל אחד.", "تحقق من الخطوات: حتى 30 خطوة، حتى 200 حرف لكل منها.", "Check the steps: up to 30, each up to 200 characters.")
k("err_notAccepted", "קודם מאשרים את ההזמנה.", "اقبل الطلب أولًا.", "Accept the order first.")
k("err_forbidden", "אין לך הרשאה לנהל את העבודה הזו.", "ليس لديك صلاحية لإدارة هذا العمل.", "You don't have permission to manage this work.")
k("err_generic", "משהו השתבש. נסו שוב.", "حدث خطأ. حاول مرة أخرى.", "Something went wrong. Try again.")
k("customerProgress", "התקדמות העבודה: {done} מתוך {total} שלבים", "تقدم العمل: {done} من {total} خطوات", "Work progress: {done} of {total} steps")
k("eventStarted", "העסק התחיל לעבוד על ההזמנה", "بدأ العمل على الطلب", "The business started working on the order")
k("orderLink", "הזמנה {number}", "طلب {number}", "Order {number}")
root = pathlib.Path(__file__).resolve().parents[2] / "src/messages"
for i, loc in enumerate(["he", "ar", "en"]):
    p = root / f"{loc}.json"; d = json.loads(p.read_text())
    d["work"] = {key: v[i] for key, v in T.items()}
    p.write_text(json.dumps(d, ensure_ascii=False, indent=2) + "\n")
print(len(T), "work keys")
