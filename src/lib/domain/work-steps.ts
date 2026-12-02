/** Default work steps per business type, used when a business opens work on a marketplace order (editable before saving). */
type L = { he: string[]; ar: string[]; en: string[] };
const S: Record<string, L> = {
  print_house: { he: ["בדיקת קובץ והכנה לדפוס", "הגהה ללקוח", "הדפסה", "חיתוך וגימור", "אריזה ומסירה"],
    ar: ["فحص الملف وتجهيزه للطباعة", "بروفة للزبون", "طباعة", "قص وتشطيب", "تغليف وتسليم"],
    en: ["Check and prepare the file", "Proof for the customer", "Print", "Cut and finish", "Pack and deliver"] },
  graphic_designer: { he: ["קריאת הבריף", "סקיצות ראשונות", "סבב תיקונים", "קבצים סופיים"], ar: ["قراءة الملخص", "سكتشات أولى", "جولة تعديلات", "ملفات نهائية"], en: ["Read the brief", "First sketches", "Revision round", "Final files"] },
  signage: { he: ["מדידה בשטח", "סקיצה לאישור", "ייצור", "התקנה", "צילום הוכחת התקנה"], ar: ["قياس ميداني", "سكتش للموافقة", "إنتاج", "تركيب", "صورة إثبات التركيب"], en: ["On-site measuring", "Sketch for approval", "Production", "Installation", "Proof-of-install photo"] },
  outdoor_media: { he: ["שריון האתר", "קבלת קובץ ובדיקה", "הדפסה", "התקנה", "צילום הוכחת פרסום"], ar: ["حجز الموقع", "استلام الملف وفحصه", "طباعة", "تركيب", "صورة إثبات النشر"], en: ["Reserve the site", "Receive and check the file", "Print", "Install", "Proof-of-posting photo"] },
  photographer: { he: ["תיאום יום צילום", "צילום", "בחירת תמונות", "עריכה", "מסירה"], ar: ["تنسيق يوم التصوير", "تصوير", "اختيار الصور", "تحرير", "تسليم"], en: ["Schedule the shoot", "Shoot", "Select images", "Edit", "Deliver"] },
  video_production: { he: ["תסריט", "יום צילום", "עריכה ראשונה", "תיקונים", "גרסה סופית"], ar: ["سيناريو", "يوم تصوير", "مونتاج أول", "تعديلات", "نسخة نهائية"], en: ["Script", "Shoot day", "First cut", "Revisions", "Final version"] },
  social_manager: { he: ["פגישת פתיחה", "לוח תוכן לחודש", "הפקת פוסטים", "אישור לקוח", "פרסום ודוח"], ar: ["اجتماع انطلاق", "جدول محتوى للشهر", "إنتاج المنشورات", "موافقة الزبون", "نشر وتقرير"], en: ["Kickoff", "Monthly content plan", "Produce posts", "Client approval", "Publish and report"] },
  content_creator: { he: ["קבלת מוצר ובריף", "צילום", "עריכה", "מסירה"], ar: ["استلام المنتج والملخص", "تصوير", "تحرير", "تسليم"], en: ["Receive product and brief", "Shoot", "Edit", "Deliver"] },
  influencer: { he: ["אישור תוכן", "פרסום", "דוח חשיפה"], ar: ["موافقة المحتوى", "نشر", "تقرير الوصول"], en: ["Content approval", "Publish", "Reach report"] },
  ad_agency: { he: ["בריף ואסטרטגיה", "קריאייטיב", "אישור לקוח", "הפקה", "השקה"], ar: ["ملخص واستراتيجية", "إبداع", "موافقة الزبون", "إنتاج", "إطلاق"], en: ["Brief and strategy", "Creative", "Client approval", "Production", "Launch"] },
};
const DEFAULT: L = { he: ["תכנון", "ביצוע", "בדיקה", "מסירה"], ar: ["تخطيط", "تنفيذ", "فحص", "تسليم"], en: ["Plan", "Do the work", "Check", "Deliver"] };

export function workSteps(types: string[], locale: string): string[] {
  const l = (["he", "ar", "en"].includes(locale) ? locale : "he") as keyof L;
  const t = types.find((x) => S[x]);
  return (t ? S[t] : DEFAULT)[l];
}
