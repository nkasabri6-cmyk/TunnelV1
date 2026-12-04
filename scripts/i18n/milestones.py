"""Strings for project milestones (M53). Run: python3 scripts/i18n/milestones.py"""
import json, pathlib
S = {
 "title": ("אבני דרך ותשלומים", "مراحل ودفعات", "Milestones and payments"),
 "lead": ("מחלקים את הפרויקט לשלבים עם סכום. כשמחייבים שלב, נפתח מסמך לגבייה; כשהוא משולם במלואו, השלב מסומן כשולם.", "قسّموا المشروع لمراحل بمبالغ. عند فوترة مرحلة يُفتح مستند تحصيل؛ وعند دفعه بالكامل تُعلَّم المرحلة كمدفوعة.", "Split the project into stages with an amount. Billing a stage opens a document in collection; once it's fully paid, the stage is marked paid."),
 "total": ("סה״כ", "المجموع", "Total"), "billed": ("חויב", "فوتر", "Billed"), "paid": ("שולם", "دُفع", "Paid"),
 "empty": ("עוד אין אבני דרך בפרויקט.", "لا مراحل في المشروع بعد.", "No milestones in this project yet."),
 "beforeVat": ("לפני מע״מ", "قبل الضريبة", "before VAT"), "due": ("יעד: {date}", "الموعد: {date}", "Due {date}"), "document": ("מסמך הגבייה", "مستند التحصيل", "Collection document"),
 "st_planned": ("מתוכנן", "مخطط", "Planned"), "st_done": ("הושלם", "اكتمل", "Done"), "st_billed": ("חויב — ממתין לתשלום", "فوتر — بانتظار الدفع", "Billed — awaiting payment"), "st_paid": ("שולם", "دُفع", "Paid"),
 "markDone": ("סימון כהושלם", "تعليم كمكتمل", "Mark done"), "undo": ("ביטול", "تراجع", "Undo"), "bill": ("חיוב השלב", "فوترة المرحلة", "Bill this stage"), "delete": ("מחיקה", "حذف", "Delete"),
 "add": ("אבן דרך חדשה", "مرحلة جديدة", "New milestone"), "addSubmit": ("הוספה", "إضافة", "Add"), "msTitle": ("שם השלב", "اسم المرحلة", "Stage name"),
 "amount": ("סכום (₪, לפני מע״מ)", "المبلغ (₪، قبل الضريبة)", "Amount (₪, before VAT)"), "dueDate": ("תאריך יעד", "الموعد", "Due date"),
 "e_forbidden": ("אין הרשאה.", "لا صلاحية.", "Not allowed."), "e_locked": ("אי אפשר לשנות סכום של שלב שחויב.", "لا يمكن تغيير مبلغ مرحلة مفوترة.", "A billed stage's amount can't change."),
 "e_already": ("השלב כבר חויב.", "المرحلة مفوترة مسبقًا.", "Already billed."), "e_noAmount": ("אין סכום לשלב.", "لا مبلغ للمرحلة.", "The stage has no amount."),
 "e_billed": ("שלב שחויב לא נמחק. בטלו את מסמך הגבייה קודם.", "لا تُحذف مرحلة مفوترة. ألغوا مستند التحصيل أولًا.", "A billed stage can't be deleted. Cancel its document first."),
 "e_validation": ("יש שדה לא תקין.", "حقل غير صالح.", "A field isn't valid."), "e_failed": ("הפעולה נכשלה. נסו שוב.", "فشلت العملية. حاولوا مجددًا.", "That didn't work. Try again."),
}
for i, loc in enumerate(["he", "ar", "en"]):
    p = pathlib.Path(f"src/messages/{loc}.json"); d = json.loads(p.read_text())
    d["milestones"] = {k: v[i] for k, v in S.items()}
    p.write_text(json.dumps(d, ensure_ascii=False, indent=2) + "\n")
print("ok")
