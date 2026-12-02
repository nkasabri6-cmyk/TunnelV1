import type { Locale } from "@/i18n/routing";

/**
 * Demo Center content: the systems you can enter and the ready-made test scenarios.
 * Status comes from the binding tracker (sections listed in `sections`), never typed by hand.
 */
type L = Record<Locale, string>;
const l = (he: string, ar: string, en: string): L => ({ he, ar, en });

export type DemoRole = { account: string; label: L };
export type DemoGroup = "market" | "business" | "employee" | "more";
export type DemoSystem = {
  key: string; group: DemoGroup; art: string; tone: "blue" | "wine" | "cream" | "ink";
  name: L; desc: L; canTest: L[]; notYet: L[]; roles: DemoRole[]; sections: string[]; scenario?: string; landing?: string;
};
export type DemoStep = { account: string; href: string; text: L };
export type DemoScenario = { key: string; system: string; title: L; goal: L; steps: DemoStep[] };

export const SYSTEMS: DemoSystem[] = [
  { key: "private", group: "market", art: "/art/cat/social-media.svg", tone: "blue",
    name: l("לקוחה פרטית", "زبونة خاصة", "Private customer"),
    desc: l("דנה לוי מזמינה כמו ב-Wolt: מחפשת, שומרת במועדפים, מזמינה ועוקבת.", "دانا ليفي تطلب كما في Wolt: تبحث، تحفظ، تطلب وتتابع.", "Dana shops like on Wolt: search, save, order and track."),
    canTest: [l("מסך בית לפי אזור", "الرئيسية حسب المنطقة", "Home by area"), l("חנויות, מוצרים וסל", "متاجر، منتجات وسلة", "Stores, products and cart"), l("הצעות מחיר לשלט חוצות ולוגו", "عروض أسعار للوحة وشعار", "Quotes for a billboard and a logo")],
    notYet: [l("תשלום באשראי (ממתין לאישורך לספק סליקה)", "الدفع بالبطاقة (بانتظار موافقتك)", "Card payment (waiting for your approval)")],
    roles: [{ account: "customer", label: l("דנה לוי", "دانا ليفي", "Dana Levi") }],
    sections: ["X3", "X6", "X7", "X8"], scenario: "customer", landing: "/" },
  { key: "business_customer", group: "market", art: "/art/cat/print.svg", tone: "cream",
    name: l("לקוח עסקי", "زبون تجاري", "Business customer"),
    desc: l("יוסי ממאפיית השקד: הזמנות חוזרות, הגהות לאישור, צ׳אט עם הספקים.", "يوسي من مخبز اللوز: طلبات متكررة، بروفات للموافقة، محادثة مع المزودين.", "Yossi from the bakery: repeat orders, proofs to approve, chats with suppliers."),
    canTest: [l("הזמנת כרטיסי ביקור מקצה לקצה", "طلب بطاقات أعمال من البداية للنهاية", "Business cards end to end"), l("מעקב ואישור הגהה", "متابعة وموافقة على البروفة", "Tracking and proof approval"), l("להזמין שוב בלחיצה", "إعادة الطلب بنقرة", "Order again in one tap")],
    notYet: [], roles: [{ account: "business_customer", label: l("יוסי מזרחי", "يوسي مزراحي", "Yossi Mizrahi") }],
    sections: ["X3", "X6", "X7", "X8"], scenario: "print", landing: "/" },
  { key: "print", group: "business", art: "/art/cat/print.svg", tone: "wine",
    name: l("בית דפוס", "مطبعة", "Print house"), desc: l("דפוס אורלי: הזמנות שמגיעות, הגהות, צוות, ייצור וכספים.", "مطبعة أورلي: طلبات واردة، بروفات، فريق، إنتاج ومالية.", "Orly Print: incoming orders, proofs, team, production and finance."),
    canTest: [l("קבלת הזמנה ומעבר שלבים", "استلام طلب والانتقال بين المراحل", "Accept an order and move it along"), l("שליחת הגהה ללקוח", "إرسال بروفة للزبون", "Send a proof to the customer"),
      l("פרויקט ומשימות לעובדים", "مشروع ومهام للموظفين", "Project and tasks for staff"), l("קטלוג, מחירון ותיק עבודות", "كتالوج، أسعار ومعرض أعمال", "Catalog, prices and portfolio")],
    notYet: [l("Preflight אוטומטי לקבצים", "فحص ملفات تلقائي", "Automatic file preflight"), l("מכונות, מלאי ותורי ייצור", "آلات ومخزون وطوابير إنتاج", "Machines, stock and production queues")],
    roles: [{ account: "print_owner", label: l("בעלים — אורלי", "المالكة — أورلي", "Owner — Orly") }, { account: "print_sales", label: l("מכירות — שי", "مبيعات — شاي", "Sales — Shai") },
      { account: "print_pm", label: l("מנהל פרויקטים — רוני", "مدير مشاريع — روني", "Projects — Roni") }, { account: "print_finance", label: l("כספים — אילנה", "مالية — إيلانا", "Finance — Ilana") },
      { account: "print_support", label: l("שירות — טל", "خدمة — طال", "Service — Tal") }],
    sections: ["8", "10", "12", "X5"], scenario: "print" },
  { key: "agency", group: "business", art: "/art/cat/digital-marketing.svg", tone: "ink",
    name: l("משרד פרסום", "وكالة إعلان", "Ad agency"), desc: l("גל — משרד פרסום: לקוחות ולידים, פרויקטים, מסמכים, כספים וצוות.", "غال — وكالة: زبائن وعملاء محتملون، مشاريع، مستندات، مالية وفريق.", "Gal Agency: clients and leads, projects, documents, finance and team."),
    canTest: [l("CRM ולידים", "CRM وعملاء محتملون", "CRM and leads"), l("הצעת מחיר וחשבונית כמסמך", "عرض سعر وفاتورة كمستند", "Quote and invoice documents"), l("רווחיות פרויקט", "ربحية المشروع", "Project profitability")],
    notYet: [l("ניהול קמפיינים ממומנים", "إدارة الحملات الممولة", "Paid campaign management"), l("פורטל לקוח ואישורי לקוח", "بوابة الزبون والموافقات", "Client portal and approvals")],
    roles: [{ account: "agency_owner", label: l("בעלים — גל", "المالك — غال", "Owner — Gal") }, { account: "agency_employee", label: l("מעצבת — נועה", "مصممة — نوعا", "Designer — Noa") },
      { account: "agency_social", label: l("סושיאל — עמית", "سوشيال — عميت", "Social — Amit") }],
    sections: ["12", "13", "X10"], scenario: "agency" },
  { key: "design", group: "business", art: "/art/cat/graphic-design.svg", tone: "cream",
    name: l("סטודיו לעיצוב", "استوديو تصميم", "Design studio"), desc: l("נור חטיב: בקשות להצעת מחיר, לוגו ומיתוג, מסירת קבצים.", "نور خطيب: طلبات عروض أسعار، شعار وهوية، تسليم ملفات.", "Nour Design: quote requests, logo and branding, file delivery."),
    canTest: [l("מענה לבקשת הצעת מחיר", "الرد على طلب عرض سعر", "Answer a quote request"), l("מסירת תוצר ללקוח", "تسليم العمل للزبون", "Deliver files to the client"), l("תיק עבודות", "معرض الأعمال", "Portfolio")],
    notYet: [l("גרסאות וסבבי תיקונים מובנים", "نسخ وجولات تعديل منظمة", "Structured versions and revision rounds")],
    roles: [{ account: "designer_owner", label: l("מעצבת — נור", "المصممة — نور", "Designer — Nour") }], sections: ["9", "X5"], scenario: "design" },
  { key: "outdoor", group: "business", art: "/art/cat/billboards.svg", tone: "wine",
    name: l("שלטי חוצות", "لوحات طرقية", "Outdoor media"), desc: l("מדיה חוצות ישראל: אתרי פרסום, הצעות מחיר לקמפיינים, הזמנות.", "ميديا خارجية: مواقع إعلان، عروض أسعار للحملات، حجوزات.", "Outdoor IL: billboard sites, campaign quotes and bookings."),
    canTest: [l("שלט כמוצר עם מחיר לתקופה", "لوحة كمنتج بسعر للفترة", "A site as a product with a period price"), l("הצעת מחיר לקמפיין", "عرض سعر لحملة", "Campaign quote")],
    notYet: [l("מפת אתרים ולוח תפוסה", "خريطة مواقع وجدول إشغال", "Site map and occupancy calendar"), l("צילום הוכחת התקנה", "صورة إثبات التركيب", "Proof-of-posting photos")],
    roles: [{ account: "outdoor_owner", label: l("בעלים — מירב", "المالكة — ميراف", "Owner — Merav") }], sections: ["X12"], scenario: "outdoor" },
  { key: "signage", group: "business", art: "/art/cat/signage.svg", tone: "cream",
    name: l("חברת שילוט", "شركة لافتات", "Signage company"), desc: l("שלטי הצפון: שלט לפי מידה, מדידה בשטח, משימות למתקין.", "لافتات الشمال: لافتة حسب المقاس، قياس ميداني، مهام للفني.", "North Signs: made-to-measure signs, site visits, installer tasks."),
    canTest: [l("מחיר לפי מ״ר", "سعر حسب م²", "Price per m²"), l("משימת מדידה למתקין", "مهمة قياس للفني", "Measuring task for the installer")], notYet: [l("סקיצה על צילום החזית", "سكتش على صورة الواجهة", "Sketch on a storefront photo")],
    roles: [{ account: "signage_owner", label: l("בעלים — אבי", "المالك — آفي", "Owner — Avi") }, { account: "signage_installer", label: l("מתקין — חאלד", "فني — خالد", "Installer — Khaled") }],
    sections: ["13", "X5"], scenario: "signage" },
  { key: "photo", group: "business", art: "/art/cat/photography.svg", tone: "blue",
    name: l("צלם", "مصوّر", "Photographer"), desc: l("עומר בן דוד: צילומי מוצר ואירועים, מסירה, ביקורות.", "عومر: تصوير منتجات ومناسبات، تسليم، تقييمات.", "Omer Photo: product and event shoots, delivery, reviews."),
    canTest: [l("מחיר לפי מספר תמונות", "سعر حسب عدد الصور", "Price by number of images"), l("ביקורת ותגובה", "تقييم ورد", "Review and reply")], notYet: [l("ימי צילום וציוד", "أيام تصوير ومعدات", "Shoot days and equipment")],
    roles: [{ account: "photographer", label: l("צלם — עומר", "المصور — عومر", "Photographer — Omer") }], sections: ["X5"], scenario: "photo" },
  { key: "video", group: "business", art: "/art/cat/video-production.svg", tone: "ink",
    name: l("חברת הפקות", "شركة إنتاج", "Video production"), desc: l("פריים הפקות: הצעות מחיר לסרטוני פרסומת, עריכה.", "فريم: عروض أسعار لإعلانات، مونتاج.", "Frame Films: commercial quotes and editing."),
    canTest: [l("הצעת מחיר שממתינה ללקוח", "عرض سعر بانتظار الزبون", "A quote waiting for the client")], notYet: [l("תסריט, לוח צילומים וגרסאות עריכה", "سيناريو وجدول تصوير ونسخ مونتاج", "Script, shoot schedule and edit versions")],
    roles: [{ account: "video_owner", label: l("בעלים — שירן", "المالكة — شيرين", "Owner — Shiran") }], sections: ["X5"], scenario: "video" },
  { key: "social", group: "business", art: "/art/cat/influencers.svg", tone: "wine",
    name: l("סושיאל ויוצרי תוכן", "سوشيال وصناع محتوى", "Social & creators"), desc: l("ניהול עמודים, משפיענית ויוצר UGC.", "إدارة صفحات، مؤثرة وصانع UGC.", "Page management, an influencer and a UGC creator."),
    canTest: [l("הזמנת ניהול חודשי", "طلب إدارة شهرية", "Monthly management order"), l("UGC שהושלם עם ביקורת", "UGC مكتمل مع تقييم", "Completed UGC with a review")], notYet: [l("לוח תוכן ותזמון פוסטים", "جدول محتوى وجدولة منشورات", "Content calendar and scheduling")],
    roles: [{ account: "social_manager", label: l("מנהלת סושיאל — לינוי", "مديرة سوشيال — لينوي", "Social manager — Linoy") }, { account: "influencer", label: l("משפיענית — מאיה", "مؤثرة — مايا", "Influencer — Maya") },
      { account: "content_creator", label: l("יוצר UGC — ראמי", "صانع UGC — رامي", "UGC creator — Rami") }], sections: ["15", "X22"], scenario: "customer" },
  { key: "digital", group: "business", art: "/art/cat/digital-marketing.svg", tone: "blue",
    name: l("פרסום דיגיטלי", "إعلان رقمي", "Digital advertising"), desc: l("פיקסל: ניהול קמפיינים בגוגל ובמטא כמנוי חודשי.", "بيكسل: إدارة حملات غوغل وميتا باشتراك شهري.", "Pixel Ads: Google and Meta campaigns as a monthly service."),
    canTest: [l("מנוי חודשי שרץ אצל לקוח", "اشتراك شهري جارٍ لدى زبون", "A running monthly subscription"), l("בריף עם תקציב מדיה נפרד", "ملخص مع ميزانية إعلانات منفصلة", "Brief with a separate media budget")],
    notYet: [l("חיבור ל-Google Ads ול-Meta Ads", "ربط Google Ads وMeta Ads", "Google Ads and Meta Ads connections"), l("דוח ביצועים ללקוח", "تقرير أداء للزبون", "Client performance report")],
    roles: [{ account: "digital_owner", label: l("בעלים — ליאור", "المالك — ليئور", "Owner — Lior") }], sections: ["16", "Y11"], scenario: "digital" },
  { key: "events", group: "business", art: "/art/cat/events.svg", tone: "wine",
    name: l("עיצוב והפקת אירועים", "تصميم وإنتاج فعاليات", "Event design & production"), desc: l("גאלה: השקות, במות ודוכני תערוכה עם מפיק בשטח.", "غالا: إطلاقات ومسارح وأجنحة معارض مع منتج ميداني.", "Gala Events: launches, stages and exhibition booths with a field producer."),
    canTest: [l("הצעת מחיר לאירוע פתיחה", "عرض سعر لحفل افتتاح", "Quote for an opening event"), l("דוכן תערוכה במחיר קבוע", "جناح معرض بسعر ثابت", "Fixed-price exhibition booth")],
    notYet: [l("לוח זמנים לאירוע וספקי משנה", "جدول الفعالية والمقاولين", "Event run-sheet and subcontractors")],
    roles: [{ account: "events_owner", label: l("בעלים — סמאח", "المالكة — سماح", "Owner — Samah") }, { account: "events_producer", label: l("מפיק שטח — ג׳ורג׳", "منتج ميداني — جورج", "Field producer — George") }],
    sections: ["X5"], scenario: "events" },
  { key: "web", group: "business", art: "/art/cat/web-digital.svg", tone: "cream",
    name: l("בניית אתרים", "بناء مواقع", "Web studio"), desc: l("Webloom: דפי נחיתה ואתרי מותג, עם מפתח שעובד על שלבים.", "Webloom: صفحات هبوط ومواقع علامات، مع مطوّر يعمل على مراحل.", "Webloom: landing pages and brand sites, with a developer working through steps."),
    canTest: [l("הזמנה שהגיעה מהצעת מחיר", "طلب جاء من عرض سعر", "An order that came from a quote"), l("שלבי עבודה ומפתח משויך", "مراحل عمل ومطوّر مُسند", "Work steps with an assigned developer")],
    notYet: [l("סביבת תצוגה מקדימה לאתר", "بيئة معاينة للموقع", "Site preview environment")],
    roles: [{ account: "web_owner", label: l("בעלים — איתי", "المالك — إيتاي", "Owner — Itay") }, { account: "web_developer", label: l("מפתח — דניאל", "مطوّر — دانيال", "Developer — Daniel") }],
    sections: ["X5", "Y8"], scenario: "web" },
  { key: "promo", group: "business", art: "/art/cat/promo-products.svg", tone: "wine",
    name: l("מוצרי פרסום", "منتجات دعائية", "Promotional products"), desc: l("Brandit: ספלים ותיקים ממותגים במחיר לפי כמות.", "Brandit: أكواب وحقائب بأسعار حسب الكمية.", "Brandit: branded mugs and bags priced by quantity."),
    canTest: [l("מחיר שיורד לפי כמות", "سعر ينخفض حسب الكمية", "Price that drops with quantity"), l("הזמנה עם משלוח", "طلب مع شحن", "Order with shipping")],
    notYet: [l("הדמיית לוגו על המוצר", "معاينة الشعار على المنتج", "Logo mockup on the product")],
    roles: [{ account: "promo_owner", label: l("בעלים — רונית", "المالكة — رونيت", "Owner — Ronit") }], sections: ["X5"], scenario: "promo" },
  { key: "copy", group: "business", art: "/art/cat/content.svg", tone: "blue",
    name: l("קופירייטינג ותרגום", "كتابة إعلانية وترجمة", "Copywriting & translation"), desc: l("Wordsmith: טקסטים לאתרים ותרגום שיווקי לפי מילה.", "Wordsmith: نصوص للمواقع وترجمة تسويقية بالكلمة.", "Wordsmith: website copy and marketing translation per word."),
    canTest: [l("חבילת טקסטים בעבודה", "باقة نصوص قيد العمل", "A copy package in progress"), l("תרגום במחיר למילה", "ترجمة بسعر للكلمة", "Translation priced per word")],
    notYet: [l("גרסאות טקסט וסבבי תיקונים", "نسخ النص وجولات التعديل", "Text versions and revision rounds")],
    roles: [{ account: "copy_owner", label: l("בעלים — יעל", "المالكة — ياعيل", "Owner — Yael") }], sections: ["X5"] },
  { key: "employee", group: "employee", art: "/art/cat/templates-assets.svg", tone: "cream",
    name: l("מערכת עובדים", "نظام الموظفين", "Employee workspace"), desc: l("מסך פשוט לכל עובד: המשימות שלי, הפרויקטים שלי והודעות — בלי כספים ובלי הגדרות.", "شاشة بسيطة لكل موظف: مهامي، مشاريعي والرسائل — بلا مالية أو إعدادات.", "A simple screen per employee: my tasks, my projects, messages — no finance, no settings."),
    canTest: [l("עובד ייצור רואה רק את המשימות שלו", "عامل الإنتاج يرى مهامه فقط", "Production worker sees only his tasks"), l("מתקין מקבל משימת שטח", "الفني يستلم مهمة ميدانية", "Installer gets a field task")],
    notYet: [l("שעון נוכחות", "ساعة حضور", "Time clock")],
    roles: [{ account: "print_production", label: l("ייצור — מוחמד", "إنتاج — محمد", "Production — Mohammad") }, { account: "print_designer", label: l("גרפיקאית — עדי", "مصممة — عدي", "Designer — Adi") },
      { account: "signage_installer", label: l("מתקין — חאלד", "فني — خالد", "Installer — Khaled") }, { account: "agency_employee", label: l("מעצבת — נועה", "مصممة — نوعا", "Designer — Noa") }],
    sections: ["14"], scenario: "employee" },
  { key: "admin", group: "more", art: "/art/cat/strategy.svg", tone: "ink",
    name: l("Super Admin", "Super Admin", "Super Admin"), desc: l("ניהול TUNNEL: אישור ספקים, פניות, ביקורות, עמלות ודגלים.", "إدارة TUNNEL: اعتماد مزودين، طلبات، تقييمات، عمولات وإعدادات.", "Run TUNNEL: vendor approvals, support, reviews, commissions and flags."),
    canTest: [l("אישור ספקית חדשה", "اعتماد مزوّدة جديدة", "Approve a new vendor"), l("טיפול בפנייה עם הערה פנימית", "معالجة طلب مع ملاحظة داخلية", "Handle a ticket with an internal note"), l("הסתרת ביקורת", "إخفاء تقييم", "Hide a review")],
    notYet: [l("דוחות הכנסות ועמלות", "تقارير الإيرادات والعمولات", "Revenue and commission reports"), l("ניהול משתמשים מלא", "إدارة مستخدمين كاملة", "Full user management")],
    roles: [{ account: "super_admin", label: l("Super Admin", "Super Admin", "Super Admin") }, { account: "platform_support", label: l("שירות לקוחות", "خدمة العملاء", "Customer service") },
      { account: "platform_finance", label: l("כספים", "المالية", "Finance") }], sections: ["24", "X24"], scenario: "admin" },
];

const s = (account: string, href: string, he: string, ar: string, en: string): DemoStep => ({ account, href, text: l(he, ar, en) });

export const SCENARIOS: DemoScenario[] = [
  { key: "print", system: "print", title: l("הזמנת כרטיסי ביקור מקצה לקצה", "طلب بطاقات أعمال من البداية للنهاية", "Business cards, end to end"),
    goal: l("לקוח מזמין, בית הדפוס מאשר ושולח הגהה, הלקוח מאשר, ייצור ומסירה.", "زبون يطلب، المطبعة تقبل وترسل بروفة، الزبون يوافق، إنتاج وتسليم.", "A customer orders; the print house accepts and sends a proof; the customer approves; production and delivery."),
    steps: [
      s("business_customer", "/v/orly-print-demo/business-cards", "כניסה כלקוח (יוסי) לעמוד כרטיסי הביקור", "الدخول كزبون (يوسي) إلى صفحة بطاقات الأعمال", "Enter as the customer (Yossi) on the business-cards page"),
      s("business_customer", "/v/orly-print-demo/business-cards", "בחרו כמות ונייר, ענו על הבריף (יש קובץ מוכן) והוסיפו לסל", "اختر الكمية والورق، أجب عن الملخص وأضف للسلة", "Pick quantity and paper, answer the brief, add to cart"),
      s("business_customer", "/cart", "בסל: בחרו איסוף עצמי ושלחו את ההזמנה", "في السلة: اختر الاستلام الذاتي وأرسل الطلب", "In the cart: choose pickup and send the order"),
      s("business_customer", "/orders", "בדף המעקב: העלו קובץ לדפוס (PDF או תמונה)", "في صفحة المتابعة: ارفع ملف طباعة", "On the tracking page: upload a print file"),
      s("print_sales", "/app/orly-print-demo/orders?tab=sales", "עברו לבית הדפוס כמנהל מכירות (שי) ופתחו את ההזמנה החדשה", "انتقل للمطبعة كمدير مبيعات (شاي) وافتح الطلب الجديد", "Switch to the print house as sales (Shai) and open the new order"),
      s("print_sales", "/app/orly-print-demo/orders?tab=sales", "לחצו \"אישור ההזמנה\"", "اضغط \"قبول الطلب\"", "Press \"Accept order\""),
      s("print_owner", "/app/orly-print-demo/projects/new", "כבעלים (אורלי): פתחו פרויקט להזמנה והקצו משימה למוחמד מהייצור", "كمالكة (أورلي): افتح مشروعًا للطلب وأسند مهمة لمحمد", "As the owner (Orly): open a project and assign a task to Mohammad"),
      s("print_sales", "/app/orly-print-demo/orders?tab=sales", "בהזמנה: העלו קובץ מסוג \"הגהה לאישור\"", "في الطلب: ارفع ملفًا من نوع \"بروفة للموافقة\"", "In the order: upload a file as \"Proof for approval\""),
      s("business_customer", "/orders", "חזרו ללקוח: בדף ההזמנה לחצו \"מאשר/ת — אפשר להדפיס\"", "عد للزبون: في صفحة الطلب اضغط \"أوافق\"", "Back as the customer: press \"Approve — go ahead\""),
      s("print_sales", "/app/orly-print-demo/orders?tab=sales", "בית הדפוס: \"התחלת ייצור\" ואז \"מוכנה\" ו\"נמסרה ללקוח\"", "المطبعة: \"بدء الإنتاج\" ثم \"جاهز\" و\"تم التسليم\"", "Print house: \"Start production\", then \"Ready\" and \"Delivered\""),
      s("business_customer", "/orders", "הלקוח: \"קיבלתי\" וכתבו ביקורת", "الزبون: \"استلمت\" واكتب تقييمًا", "Customer: \"Received\" and write a review"),
    ] },
  { key: "employee", system: "employee", title: l("עובד ייצור ביום עבודה", "عامل إنتاج في يوم عمل", "A production worker's day"),
    goal: l("עובד רואה רק את מה ששייך לו ומעדכן סטטוס.", "الموظف يرى ما يخصه فقط ويحدّث الحالة.", "An employee sees only their own work and updates status."),
    steps: [
      s("print_production", "/app/orly-print-demo", "כניסה כמוחמד (ייצור): מסך \"היום שלי\"", "الدخول كمحمد: شاشة \"يومي\"", "Enter as Mohammad: \"My day\""),
      s("print_production", "/app/orly-print-demo/tasks", "העבירו את \"הדפסה וחיתוך\" ל\"הושלם\"", "انقل \"طباعة وقص\" إلى \"تم\"", "Move \"Print and cut\" to Done"),
      s("print_production", "/app/orly-print-demo/finance", "נסו לפתוח כספים — אין הרשאה", "حاول فتح المالية — لا صلاحية", "Try finance — no access"),
      s("signage_installer", "/app/north-signs-demo/tasks", "כמתקין (חאלד): משימת \"מדידה בשטח\" עם כתובת", "كفني (خالد): مهمة \"قياس ميداني\" مع العنوان", "As the installer: the on-site measuring task with the address"),
    ] },
  { key: "design", system: "design", title: l("לוגו דרך הצעת מחיר", "شعار عبر عرض سعر", "A logo through a quote"),
    goal: l("בקשה פתוחה, הצעות מכמה עסקים, בחירה, ביצוע ומסירה.", "طلب مفتوح، عروض من عدة أعمال، اختيار، تنفيذ وتسليم.", "An open request, offers from several businesses, choice, work and delivery."),
    steps: [
      s("customer", "/request", "כלקוחה (דנה): פתחו בקשת הצעת מחיר ל\"עיצוב לוגו\"", "كزبونة (دانا): افتح طلب عرض سعر لـ\"تصميم شعار\"", "As Dana: open a quote request for a logo"),
      s("designer_owner", "/app/nour-design-demo/requests?tab=incoming", "כנור: שלחו הצעה עם מחיר וזמן", "كنور: أرسل عرضًا بالسعر والمدة", "As Nour: send an offer with price and time"),
      s("customer", "/app/dana-levi-demo/requests", "דנה: קבלו את ההצעה — נוצרת הזמנה", "دانا: اقبل العرض — يُنشأ طلب", "Dana: accept the offer — an order is created"),
      s("designer_owner", "/app/nour-design-demo/orders?tab=sales", "נור: אשרו, התחילו, ומסרו קובץ \"תוצר סופי\"", "نور: اقبل وابدأ وسلّم ملفًا نهائيًا", "Nour: accept, start, deliver a final file"),
      s("customer", "/orders", "דנה: אשרו קבלה וכתבו ביקורת", "دانا: أكد الاستلام واكتب تقييمًا", "Dana: confirm and review"),
    ] },
  { key: "outdoor", system: "outdoor", title: l("קמפיין שלט חוצות", "حملة لوحة طرقية", "A billboard campaign"),
    goal: l("הצעת מחיר לקמפיין שכבר מחכה — קבלה והפיכה להזמנה.", "عرض سعر لحملة بانتظارك — القبول وتحويله لطلب.", "A campaign quote is waiting — accept it and turn it into an order."),
    steps: [
      s("customer", "/app/dana-levi-demo/requests", "כדנה: פתחו \"שלט חוצות לחודש דצמבר\" וקבלו את ההצעה", "كدانا: افتح \"لوحة طرقية لشهر ديسمبر\" واقبل العرض", "As Dana: open the December billboard request and accept"),
      s("outdoor_owner", "/app/outdoor-il-demo/orders?tab=sales", "כמירב: אשרו את ההזמנה", "كميراف: اقبل الطلب", "As Merav: accept the order"),
      s("customer", "/c/billboards", "כלקוח: עיינו בשלטי החוצות בקטלוג", "كزبون: تصفح اللوحات في الكتالوج", "As a customer: browse billboards"),
    ] },
  { key: "signage", system: "signage", title: l("שלט חזית עם מדידה", "لافتة واجهة مع قياس", "A storefront sign with a site visit"),
    goal: l("הזמנה שאושרה, משימת מדידה למתקין והתקנה.", "طلب مقبول، مهمة قياس للفني وتركيب.", "An accepted order, a measuring task and installation."),
    steps: [
      s("signage_owner", "/app/north-signs-demo/projects", "כאבי: פתחו את פרויקט \"שלט חזית — מאפיית השקד\"", "كآفي: افتح مشروع لافتة الواجهة", "As Avi: open the storefront sign project"),
      s("signage_installer", "/app/north-signs-demo/tasks", "כחאלד: סמנו את המדידה כ\"בביצוע\"", "كخالد: علّم القياس \"قيد التنفيذ\"", "As Khaled: set measuring to In progress"),
      s("business_customer", "/orders", "כיוסי: עקבו אחרי ההזמנה ושלחו הודעה", "كيوسي: تابع الطلب وأرسل رسالة", "As Yossi: track the order and send a message"),
    ] },
  { key: "agency", system: "agency", title: l("יום במשרד פרסום", "يوم في وكالة إعلان", "A day at the agency"),
    goal: l("ליד, הצעת מחיר כמסמך, פרויקט, משימות וכספים.", "عميل محتمل، عرض سعر كمستند، مشروع، مهام ومالية.", "Lead, quote document, project, tasks and finance."),
    steps: [
      s("agency_owner", "/app/gal-agency-demo/clients", "כגל: פתחו את הליד \"מרפאת שיניים נצרת\"", "كغال: افتح العميل المحتمل", "As Gal: open the dental clinic lead"),
      s("agency_owner", "/app/gal-agency-demo/documents", "ראו את הצעת המחיר שנשלחה ופתחו גרסת הדפסה", "شاهد عرض السعر وافتح نسخة الطباعة", "See the sent quote and its print view"),
      s("agency_employee", "/app/gal-agency-demo/tasks", "כנועה: העבירו את \"עיצוב פוסטר לחנויות\" ל\"הושלם\"", "كنوعا: انقل مهمة الملصق إلى \"تم\"", "As Noa: move the poster task to Done"),
      s("agency_owner", "/app/gal-agency-demo/finance", "כגל: רווחיות הפרויקט וההוצאות", "كغال: ربحية المشروع والمصاريف", "As Gal: project profitability and expenses"),
    ] },
  { key: "photo", system: "photo", title: l("צילומי מוצר שנמסרו", "صور منتجات مسلّمة", "Delivered product photos"),
    goal: l("הלקוח מאשר קבלה, כותב ביקורת, והצלם מגיב.", "الزبون يؤكد ويكتب تقييمًا والمصور يرد.", "The customer confirms and reviews; the photographer replies."),
    steps: [
      s("business_customer", "/orders", "כיוסי: פתחו \"צילומי מוצר\" ולחצו \"קיבלתי\"", "كيوسي: افتح \"تصوير منتجات\" واضغط \"استلمت\"", "As Yossi: open the photos order and confirm"),
      s("business_customer", "/orders?tab=past", "כתבו ביקורת עם כוכבים", "اكتب تقييمًا بالنجوم", "Write a star review"),
      s("photographer", "/app/omer-photo-demo/orders?tab=sales", "כעומר: הגיבו לביקורת", "كعومر: رد على التقييم", "As Omer: reply to the review"),
      s("business_customer", "/v/omer-photo-demo", "הביקורת והתגובה מופיעות בחנות", "يظهر التقييم والرد في المتجر", "The review and reply show on the store"),
    ] },
  { key: "video", system: "video", title: l("סרטון לפתיחת סניף", "فيديو لافتتاح فرع", "A launch video"),
    goal: l("הצעה של חברת הפקות ממתינה ללקוח.", "عرض شركة إنتاج بانتظار الزبون.", "A production company's offer is waiting."),
    steps: [
      s("business_customer", "/app/almond-bakery-demo/requests", "כיוסי: פתחו \"סרטון לפתיחת הסניף החדש\" וקבלו את ההצעה", "كيوسي: افتح طلب الفيديو واقبل العرض", "As Yossi: open the video request and accept"),
      s("video_owner", "/app/frame-films-demo/orders?tab=sales", "כשירן: אשרו והתחילו הפקה", "كشيرين: اقبل وابدأ الإنتاج", "As Shiran: accept and start"),
    ] },
  { key: "customer", system: "private", title: l("סיור באפליקציית הלקוחות", "جولة في تطبيق الزبائن", "Customer app tour"),
    goal: l("אזור, חנויות, מועדפים, הזמנה חוזרת וצ׳אט.", "منطقة، متاجر، مفضلة، إعادة طلب ومحادثة.", "Area, stores, favorites, order again and chat."),
    steps: [
      s("customer", "/", "כדנה: בחרו אזור \"צפון\" וראו עסקים שמגיעים אליכם", "كدانا: اختر \"الشمال\" وشاهد الأعمال", "As Dana: pick North and see nearby businesses"),
      s("customer", "/v/rami-ugc-demo", "שמרו את ראמי במועדפים ושלחו לו הודעה", "احفظ رامي في المفضلة وأرسل له رسالة", "Save Rami to favorites and message him"),
      s("business_customer", "/", "כיוסי: \"להזמין שוב\" כרטיסי ביקור", "كيوسي: \"اطلب مجددًا\" بطاقات الأعمال", "As Yossi: order business cards again"),
      s("business_customer", "/messages", "צ׳אט עם בית הדפוס", "محادثة مع المطبعة", "Chat with the print house"),
    ] },
  { key: "admin", system: "admin", title: l("ניהול הפלטפורמה", "إدارة المنصة", "Running the platform"),
    goal: l("אישור ספקית, פנייה עם הערה פנימית, מודרציה ודגלים.", "اعتماد مزوّدة، طلب مع ملاحظة داخلية، إشراف وإعدادات.", "Approve a vendor, handle a ticket, moderate, flags."),
    steps: [
      s("super_admin", "/admin/vendors", "אשרו את \"דנה — איור ועיצוב\"", "اعتمد \"دانا — رسم وتصميم\"", "Approve \"Dana Studio\""),
      s("platform_support", "/admin/support", "כשירות: שייכו לעצמכם פנייה, ענו והוסיפו הערה פנימית", "كخدمة: أسند طلبًا لنفسك، رد وأضف ملاحظة داخلية", "As support: assign a ticket, reply, add an internal note"),
      s("business_customer", "/app/almond-bakery-demo/support", "כיוסי: התשובה מופיעה, ההערה הפנימית לא", "كيوسي: يظهر الرد ولا تظهر الملاحظة", "As Yossi: the reply shows, the internal note doesn't"),
      s("super_admin", "/admin/reviews", "הסתירו ביקורת ובדקו שנעלמה מהחנות", "أخفِ تقييمًا وتحقق من اختفائه", "Hide a review and check the store"),
      s("super_admin", "/admin/flags", "ראו את הדגלים: ההרשמה לציבור סגורה", "شاهد الإعدادات: التسجيل العام مغلق", "See the flags: public sign-up is closed"),
    ] },
];

SCENARIOS.push(
  { key: "web", system: "web", title: l("דף נחיתה: מהצעת מחיר לעבודה", "صفحة هبوط: من عرض سعر إلى عمل", "Landing page: from quote to work"),
    goal: l("הזמנה שנוצרה מהצעה, שלבי עבודה, מפתח שמסיים שלב והלקוחה רואה התקדמות.", "طلب من عرض سعر، مراحل عمل، مطوّر يُنهي مرحلة والزبونة ترى التقدم.", "An order from a quote, work steps, a developer finishing a step, the customer seeing progress."),
    steps: [
      s("web_owner", "/app/webloom-demo/orders?tab=sales", "כאיתי: פתחו את הזמנת \"דף נחיתה\" וראו את שלבי העבודה", "كإيتاي: افتح طلب صفحة الهبوط وشاهد المراحل", "As Itay: open the landing-page order and see the steps"),
      s("web_developer", "/app/webloom-demo", "כדניאל: ב\"היום שלי\" סמנו \"עיצוב\" כ\"סיימתי\"", "كدانيال: في \"يومي\" علّم \"التصميم\" كمنتهٍ", "As Daniel: in My day mark Design as done"),
      s("customer", "/orders", "כדנה: בדף ההזמנה רואים \"2 מתוך 5 שלבים\"", "كدانا: في صفحة الطلب ترى \"2 من 5\"", "As Dana: the order shows 2 of 5 steps"),
    ] },
  { key: "events", system: "events", title: l("אירוע פתיחה לסניף", "حفل افتتاح فرع", "A branch opening event"),
    goal: l("הלקוח מקבל הצעת מחיר מחברת אירועים והופך אותה להזמנה.", "الزبون يقبل عرض شركة الفعاليات ويحوّله إلى طلب.", "The customer accepts the events company's quote and turns it into an order."),
    steps: [
      s("business_customer", "/app/almond-bakery-demo/requests", "כיוסי: פתחו \"אירוע פתיחה לסניף החדש\" וקבלו את ההצעה", "كيوسي: افتح طلب حفل الافتتاح واقبل العرض", "As Yossi: open the opening-event request and accept"),
      s("events_owner", "/app/gala-events-demo/orders?tab=sales", "כסמאח: אשרו ופתחו עבודה על ההזמנה", "كسماح: اقبل وابدأ العمل على الطلب", "As Samah: accept and start work"),
      s("events_producer", "/app/gala-events-demo", "כג׳ורג׳: המשימות שהוקצו לך מופיעות ב\"היום שלי\"", "كجورج: مهامك تظهر في \"يومي\"", "As George: your assigned tasks show in My day"),
    ] },
  { key: "promo", system: "promo", title: l("ספלים ממותגים במחיר לפי כמות", "أكواب بسعر حسب الكمية", "Branded mugs priced by quantity"),
    goal: l("בחירת כמות, מחיר שמתעדכן, הזמנה עם משלוח וקבלה בעסק.", "اختيار الكمية، سعر يتحدث، طلب مع شحن واستلام لدى العمل.", "Pick a quantity, watch the price, order with shipping, the business accepts."),
    steps: [
      s("customer", "/v/brandit-promo-demo/branded-mugs", "כדנה: שנו כמות מ-50 ל-500 וראו את המחיר ליחידה יורד", "كدانا: غيّر الكمية من 50 إلى 500 وشاهد السعر ينخفض", "As Dana: change 50 to 500 and watch the unit price drop"),
      s("customer", "/cart", "בסל: משלוח ושליחת ההזמנה", "في السلة: شحن وإرسال الطلب", "In the cart: shipping and send"),
      s("promo_owner", "/app/brandit-promo-demo/orders?tab=sales", "כרונית: אשרו את ההזמנה", "كرونيت: اقبل الطلب", "As Ronit: accept the order"),
    ] },
  { key: "digital", system: "digital", title: l("ניהול קמפיינים חודשי", "إدارة حملات شهرية", "Monthly campaign management"),
    goal: l("מנוי חודשי שרץ, עם תקציב מדיה שמוגדר בנפרד מהשירות.", "اشتراك شهري جارٍ مع ميزانية إعلانات منفصلة عن الخدمة.", "A running monthly subscription with the media budget kept separate from the fee."),
    steps: [
      s("digital_owner", "/app/pixel-ads-demo/orders?tab=sales", "כליאור: פתחו את המנוי של מאפיית השקד וראו את הבריף והתקציב", "كليئور: افتح اشتراك المخبز وشاهد الملخص والميزانية", "As Lior: open the bakery subscription and see the brief and budget"),
      s("business_customer", "/orders", "כיוסי: ההזמנה בעבודה, ודמי השירות בלבד בסכום", "كيوسي: الطلب قيد العمل، ورسوم الخدمة فقط في المبلغ", "As Yossi: the order is in progress and only the service fee is charged"),
    ] },
);

export const scenarioFor = (key: string) => SCENARIOS.find((x) => x.key === key);

/** Employee Center: one tile per role, each a real account with that role's permissions. */
export const EMPLOYEE_ROLES: { account: string; role: L; where: L }[] = [
  { account: "print_owner", role: l("מנהלת", "مديرة", "Manager"), where: l("אורלי · דפוס אורלי", "أورلي · مطبعة أورلي", "Orly · Orly Print") },
  { account: "print_pm", role: l("מנהל פרויקטים", "مدير مشاريع", "Project manager"), where: l("רוני · דפוס אורלי", "روني · مطبعة أورلي", "Roni · Orly Print") },
  { account: "print_sales", role: l("איש מכירות", "مندوب مبيعات", "Sales"), where: l("שי · דפוס אורלי", "شاي · مطبعة أورلي", "Shai · Orly Print") },
  { account: "print_designer", role: l("מעצבת", "مصممة", "Designer"), where: l("עדי · דפוס אורלי", "عدي · مطبعة أورلي", "Adi · Orly Print") },
  { account: "print_production", role: l("עובד ייצור", "عامل إنتاج", "Production"), where: l("מוחמד · דפוס אורלי", "محمد · مطبعة أورلي", "Mohammad · Orly Print") },
  { account: "signage_installer", role: l("עובד שטח", "عامل ميداني", "Field worker"), where: l("חאלד · שלטי הצפון", "خالد · لافتات الشمال", "Khaled · North Signs") },
  { account: "print_finance", role: l("כספים", "مالية", "Finance"), where: l("אילנה · דפוס אורלי", "إيلانا · مطبعة أورلي", "Ilana · Orly Print") },
  { account: "print_support", role: l("שירות לקוחות", "خدمة العملاء", "Customer service"), where: l("טל · דפוס אורלי", "طال · مطبعة أورلي", "Tal · Orly Print") },
  { account: "agency_employee", role: l("עובדת", "موظفة", "Employee"), where: l("נועה · גל משרד פרסום", "نوعا · وكالة غال", "Noa · Gal Agency") },
  { account: "agency_social", role: l("מנהל סושיאל", "مدير سوشيال", "Social manager"), where: l("עמית · גל משרד פרסום", "عميت · وكالة غال", "Amit · Gal Agency") },
  { account: "events_producer", role: l("מפיק בשטח", "منتج ميداني", "Field producer"), where: l("ג׳ורג׳ · גאלה אירועים", "جورج · غالا", "George · Gala Events") },
  { account: "web_developer", role: l("מפתח", "مطوّر", "Developer"), where: l("דניאל · Webloom", "دانيال · Webloom", "Daniel · Webloom") },
];

/** Systems from the plan that are not built yet — listed honestly, with no enter button. */
export const UPCOMING: { name: L; desc: L }[] = [
  { name: l("Marketing Center", "Marketing Center", "Marketing Center"), desc: l("מותגים, יומן תוכן, קמפיינים ודוחות. בתכנון.", "علامات، تقويم محتوى، حملات وتقارير. قيد التخطيط.", "Brands, content calendar, campaigns and reports. Planned.") },
  { name: l("Social Media Center", "Social Media Center", "Social Media Center"), desc: l("חיבור רשתות ותזמון פרסומים דרך הממשקים הרשמיים. בתכנון.", "ربط الشبكات وجدولة المنشورات عبر الواجهات الرسمية. قيد التخطيط.", "Network connections and scheduling through official APIs. Planned.") },
  { name: l("Creative Network", "Creative Network", "Creative Network"), desc: l("תיקי העבודות כבר בחנויות; הפיד, המעקב והתגובות עוד לא נבנו.", "معارض الأعمال موجودة في المتاجر؛ الخلاصة والمتابعة والتعليقات لم تُبنَ بعد.", "Portfolios already live on stores; the feed, follows and comments aren't built yet.") },
];
