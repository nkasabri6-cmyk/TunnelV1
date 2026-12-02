# Super Admin revenue page strings. Run: python3 scripts/i18n/revenue.py
import json, pathlib
T = {}
def k(key, he, ar, en): T[key] = (he, ar, en)
k("nav", "עסקאות והכנסות", "الصفقات والإيرادات", "Transactions & revenue")
k("title", "עסקאות והכנסות", "الصفقات والإيرادات", "Transactions & revenue")
k("intro", "מחושב מההזמנות האמיתיות במרקטפלייס. סכומים לפני מע״מ וללא משלוח.", "محسوب من الطلبات الحقيقية في السوق. المبالغ قبل الضريبة وبدون شحن.", "Computed from real marketplace orders. Amounts before VAT, excluding shipping.")
k("period", "תקופה", "الفترة", "Period")
k("p_30", "30 יום", "30 يومًا", "30 days"); k("p_90", "90 יום", "90 يومًا", "90 days"); k("p_365", "שנה", "سنة", "Year"); k("p_all", "הכול", "الكل", "All time")
k("gmv", "מחזור עסקאות", "حجم الصفقات", "Gross merchandise value")
k("gmvHint", "הזמנות שלא נדחו או בוטלו", "طلبات لم تُرفض أو تُلغَ", "Orders not declined or cancelled")
k("commissionEarned", "עמלת TUNNEL — הושלמו", "عمولة TUNNEL — مكتملة", "TUNNEL commission — completed")
k("commissionEarnedHint", "מהזמנות שהלקוח סגר", "من طلبات أغلقها الزبون", "From orders the customer closed")
k("commissionPipeline", "עמלה צפויה", "عمولة متوقعة", "Commission in progress")
k("commissionPipelineHint", "מהזמנות שעדיין בתהליך", "من طلبات ما زالت جارية", "From orders still in progress")
k("ordersCompleted", "הזמנות שהושלמו", "طلبات مكتملة", "Completed orders")
k("ofTotal", "מתוך {total} הזמנות", "من أصل {total} طلبًا", "of {total} orders")
k("ordersLost", "נדחו או בוטלו", "مرفوضة أو ملغاة", "Declined or cancelled")
k("lostRate", "{pct}% מההזמנות", "{pct}% من الطلبات", "{pct}% of orders")
k("activeVendors", "עסקים שמכרו", "أعمال باعت", "Vendors with sales")
k("activeBuyers", "{n} לקוחות קנו", "{n} زبائن اشتروا", "{n} buyers")
k("paymentsNote", "העמלה מחושבת בכל הזמנה. גבייה בפועל תתחיל רק אחרי חיבור ספק סליקה, באישורך.", "تُحسب العمولة في كل طلب. التحصيل الفعلي يبدأ فقط بعد ربط مزود دفع، بموافقتك.", "Commission is calculated on every order. Actual collection starts only after a payment provider is connected, with your approval.")
k("byCategory", "לפי קטגוריה", "حسب الفئة", "By category")
k("byVendor", "עסקים מובילים", "الأعمال الأعلى", "Top vendors")
k("category", "קטגוריה", "الفئة", "Category"); k("vendor", "עסק", "العمل", "Vendor"); k("orders", "הזמנות", "طلبات", "Orders")
k("gross", "מחזור", "الحجم", "Gross"); k("commission", "עמלה", "العمولة", "Commission"); k("commissionShort", "עמלה", "عمولة", "commission")
k("buyer", "לקוח: {name}", "الزبون: {name}", "Customer: {name}")
k("recent", "עסקאות אחרונות", "آخر الصفقات", "Recent transactions")
k("empty", "אין עסקאות בתקופה הזאת.", "لا صفقات في هذه الفترة.", "No transactions in this period.")
k("error", "לא הצלחנו לטעון את העסקאות. נסו לרענן.", "تعذر تحميل الصفقات. حاول التحديث.", "Couldn't load transactions. Try refreshing.")
root = pathlib.Path(__file__).resolve().parents[2] / "src/messages"
for i, loc in enumerate(["he", "ar", "en"]):
    p = root / f"{loc}.json"; d = json.loads(p.read_text())
    o = d["orders"]; r = {key: v[i] for key, v in T.items()}
    for s in ["pending_vendor", "accepted", "declined", "in_production", "ready", "shipped", "delivered", "completed", "cancelled"]:
        r[f"s_{s}"] = o.get(f"status_{s}", s)
    d["revenue"] = r
    p.write_text(json.dumps(d, ensure_ascii=False, indent=2) + "\n")
print(len(T), "revenue keys")
