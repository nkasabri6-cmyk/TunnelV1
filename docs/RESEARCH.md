# TUNNEL — מחקר והחלטות מפתח

> מחקר ממוקד להחלטות שמשפיעות על הארכיטקטורה. מחקר שוק מלא (מתחרים, תמחור, ראיונות עם בתי דפוס) — בשלב הבא.

## 1. סליקה למרקטפלייס בישראל — ההחלטה הכי קריטית

**ממצא:** Stripe עדיין לא מאפשר לעסקים ישראליים לסלוק ולקבל כסף לחשבון בנק ישראלי, ולכן Stripe Connect לא רלוונטי כרגע.
מקור: Globes — https://en.globes.co.il/en/article-1001381078 ; Hospitable feedback — https://feedback.hospitable.com/p/expanding-payment-infrastructure-beyond-stripe
(Stripe מגייסת Country Manager לישראל — https://stripe.com/jobs/search?gh_jid=8267857 — שווה לעקוב.)

**אפשרויות שיש להן מודל מרקטפלייס/פלטפורמה בישראל:**

| ספק | מה יש | מקור |
|---|---|---|
| **Grow (לשעבר משולם)** | Light API אחד: דפי תשלום, טוקנים, הוראות קבע, חשבוניות, webhooks, Bit/Apple Pay. יש מסלול "Platforms & Multi-Merchant" עם פרמטר `companyCommission` לעמלה לכל עסקה | https://grow-il.readme.io/reference/api-guidelines-for-platforms-system-integrators |
| **PayMe** | פיצול עסקה בין כמה מוכרים, עמלה דינמית, onboarding למוכרים, שליטה על מועד העברה | https://payme.io/?p=1245 |
| **Rapyd** | רישיון סליקה ישיר בישראל, sub-accounts למוכרים, split payments | https://www.rapyd.net/?p=16871 |
| **BlueSnap Marketplace** | Marketplace זמין בישראל, פיצול לפי עמלה, KYC למוכרים, עמלת ניהול ספקים | https://support.bluesnap.com/docs/faqs-marketplace |

**החלטה (ממתינה לאישורך):** לא להחזיק כספים ולא לבנות Escrow עצמאי. לפתוח שיחות עם Grow ו-PayMe (מקומיים, Bit, תשלומים) ובמקביל Rapyd. לבנות `PaymentProvider` כממשק (adapter) כך שהקוד לא קשור לספק אחד. **דורש: חוזה, KYC ובדיקה משפטית-רגולטורית לפני הפעלה.**

## 2. חשבוניות ומספרי הקצאה

**ממצא:** מאז 1 ביוני 2026, כל חשבונית מס B2B מעל 5,000 ₪ לפני מע״מ צריכה מספר הקצאה מרשות המסים, אחרת הלקוח לא יכול לקזז מע״מ.
מקור: https://www.gov.il/he/service/request-assignment-number-for-tax-invoice ; https://blogs.timesofisrael.com/israels-₪5000-invoice-rule-who-loses-the-vat/

**השלכה:** בהזמנות דפוס, שילוט והפקות — סכומים מעל 5,000 ₪ נפוצים. החשבונית ללקוח מונפקת ע״י **הספק** (לא TUNNEL), ולכן:
- חיבור למערכות חשבוניות של הספק (Morning/חשבונית ירוקה, iCount וכו׳) שמבקשות מספר הקצאה אוטומטית.
- Morning: API זמין רק במסלולים גבוהים, Webhooks במסלול גבוה יותר; כתובת ה-API הוחלפה ל-`api.greeninvoice.co.il` ביוני 2026.
  מקור: https://www.greeninvoice.co.il/help-center/api-updates-26/
- TUNNEL עצמה מנפיקה חשבונית לספק על העמלה בלבד.

## 3. ניהול סושיאל — מה ה-API מאפשר באמת

**Instagram:** פרסום תמונות, וידאו, רילס וקרוסלות לחשבונות מקצועיים דרך Content Publishing API; סטוריז — לחשבונות Business. יש מכסת פרסום שנבדקת ב-`content_publishing_limit`.
מקור: https://developers.facebook.com/docs/instagram-platform/content-publishing/ ; https://developers.facebook.com/docs/instagram-platform/instagram-graph-api/content-publishing
חדש ב-2026: תווית "Paid partnership" ו-`is_ai_generated` בזמן הפרסום — רלוונטי למשפיענים ולתוכן AI.
מקור: https://developers.facebook.com/documentation/instagram-platform/changelog

**השלכה:** כל רשת דורשת אפליקציית מפתחים מאושרת (App Review של Meta, TikTok, Google, LinkedIn). עד האישור — המודול כבוי (`social.manager` = off) ולא מוצג כפעיל. כל חיבור נחשב "מחובר" רק אחרי קריאת בדיקה מוצלחת.

## 4. מתחרים — מה לוקחים (תהליכים, לא עיצוב)

| מערכת | מה עובד טוב | מה חסר ש-TUNNEL פותרת |
|---|---|---|
| Fiverr / Upwork | חבילות שירות מוגדרות (Basic/Standard/Premium), escrow, אבני דרך | אין דפוס/ייצור פיזי, אין ניהול עסק, לא מותאם לעברית/ערבית |
| 99designs | תחרויות עיצוב ובריף מובנה | רק עיצוב |
| Vistaprint / בתי דפוס אונליין | מחשבון מחיר בזמן אמת, בדיקת קובץ | ספק אחד, אין השוואה, אין שירות עיצוב משולב |
| Behance / Dribbble | תיק עבודות ופיד השראה | אין הזמנה ותשלום |
| Metricool / Hootsuite / Buffer | לוח תוכן, תזמון, אישורי לקוח | לא מחובר להפקת התוכן ולספקים |
| Monday | ניהול פרויקטים גמיש | גנרי, לא מבין דפוס/הפקה |
| Canva | עיצוב עצמי מהיר | לא מחבר לבעלי מקצוע ולייצור |

**ההזדמנות:** אף אחד לא מחבר **מציאת ספק → בריף/תמחור → קבצים ואישורים → ייצור → ניהול העסק** בשוק הישראלי, בשלוש השפות.

## 5. החלטות שדורשות את האישור שלך
1. ספק סליקה (Grow / PayMe / Rapyd) — ופגישה איתם.
2. בסיס חישוב העמלה: לפני מע״מ, בלי משלוח (מוצע) — ומי נושא בעמלת הסליקה.
3. דומיין (tunnel.co.il?) ושירות מייל (Resend / Postmark) — עלות חודשית נמוכה, דורש אישור.
4. רישיון פונטים: Gill Sans Ultra Bold ו-Gilroy מספר המותג הם מסחריים ואין להם עברית/ערבית. כרגע: Rubik (חינמי, 3 שפות). אם תרצו את Gilroy לאנגלית — צריך רישיון Web.
