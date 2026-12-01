"""Generates supabase/migrations/..._seed_brief_templates.sql. Brief templates are reference data editable by admins.
Field types: text, textarea, select, multiselect, number, date, url. Section 9 of the TUNNEL brief.
"""
import json, pathlib

def L(he, ar, en): return {"he": he, "ar": ar, "en": en}
def F(key, type_, label, required=False, choices=None, hint=None):
    f = {"key": key, "type": type_, "label": label, "required": required}
    if choices: f["choices"] = [{"value": v, "label": l} for v, l in choices]
    if hint: f["hint"] = hint
    return f

goal = F("goal", "textarea", L("מה המטרה של העבודה?", "ما هدف العمل؟", "What is this work for?"), True)
audience = F("audience", "textarea", L("קהל יעד", "الجمهور المستهدف", "Target audience"))
deadline = F("deadline", "date", L("תאריך אספקה רצוי", "موعد التسليم المطلوب", "Desired delivery date"))
budget = F("budget", "number", L("תקציב משוער (₪)", "الميزانية التقديرية (₪)", "Estimated budget (₪)"))
refs = F("references", "textarea", L("דוגמאות השראה (קישורים)", "أمثلة ملهمة (روابط)", "Inspiration (links)"))
lang = F("language", "multiselect", L("שפות", "اللغات", "Languages"), False,
         [("he", L("עברית", "العبرية", "Hebrew")), ("ar", L("ערבית", "العربية", "Arabic")), ("en", L("אנגלית", "الإنجليزية", "English")), ("ru", L("רוסית", "الروسية", "Russian"))])
platforms = [("instagram", L("Instagram", "Instagram", "Instagram")), ("facebook", L("Facebook", "Facebook", "Facebook")),
             ("tiktok", L("TikTok", "TikTok", "TikTok")), ("youtube", L("YouTube", "YouTube", "YouTube")),
             ("linkedin", L("LinkedIn", "LinkedIn", "LinkedIn")), ("web", L("אתר", "موقع", "Website")), ("tv", L("טלוויזיה", "تلفزيون", "TV"))]

TEMPLATES = {
  "logo": {
    "fields": [
      F("business_name", "text", L("שם העסק", "اسم العمل", "Business name"), True),
      F("industry", "text", L("תחום הפעילות", "مجال العمل", "Industry"), True),
      audience, goal,
      F("style", "multiselect", L("סגנון רצוי", "الأسلوب المطلوب", "Preferred style"), False,
        [("minimal", L("מינימליסטי", "بسيط", "Minimal")), ("classic", L("קלאסי", "كلاسيكي", "Classic")), ("playful", L("שובב", "مرح", "Playful")),
         ("bold", L("נועז", "جريء", "Bold")), ("luxury", L("יוקרתי", "فاخر", "Luxury")), ("handmade", L("בעבודת יד", "يدوي", "Hand-made"))]),
      F("colors", "text", L("צבעים מועדפים או אסורים", "ألوان مفضلة أو ممنوعة", "Colors to use or avoid")),
      lang,
      F("competitors", "textarea", L("מתחרים", "المنافسون", "Competitors")),
      refs,
      F("existing_logo", "url", L("לוגו קיים (קישור)", "شعار حالي (رابط)", "Existing logo (link)")),
      F("uses", "multiselect", L("איפה הלוגו ישמש", "أين سيُستخدم الشعار", "Where it will be used"), True,
        [("print", L("דפוס", "طباعة", "Print")), ("digital", L("דיגיטל", "رقمي", "Digital")), ("signage", L("שילוט", "لافتات", "Signage")),
         ("packaging", L("אריזות", "تغليف", "Packaging")), ("apparel", L("ביגוד", "ملابس", "Apparel"))]),
      budget, deadline,
    ],
    "deliverables": {"revisions": 2, "source_files": True, "usage_rights": "full"},
  },
  "photography": {
    "fields": [
      F("products_count", "number", L("כמה מוצרים / נושאים", "كم منتج / موضوع", "How many products / subjects"), True),
      F("images_count", "number", L("כמה תמונות סופיות", "كم صورة نهائية", "Final images needed"), True),
      F("background", "select", L("רקע", "الخلفية", "Background"), True,
        [("white", L("לבן", "أبيض", "White")), ("color", L("צבעוני", "ملون", "Colored")), ("lifestyle", L("לייפסטייל", "لايف ستايل", "Lifestyle")), ("location", L("לוקיישן", "موقع", "On location"))]),
      F("location", "text", L("מיקום הצילום", "مكان التصوير", "Shoot location")),
      F("style", "textarea", L("סגנון ואווירה", "الأسلوب والأجواء", "Style and mood")),
      F("outputs", "multiselect", L("תוצרים", "المخرجات", "Outputs"), True,
        [("web", L("לאתר ולחנות", "للموقع والمتجر", "Web & store")), ("social", L("לסושיאל", "للسوشيال", "Social")), ("print", L("לדפוס", "للطباعة", "Print"))]),
      refs, deadline, budget,
    ],
    "deliverables": {"revisions": 1, "source_files": False, "usage_rights": "commercial"},
  },
  "video-production": {
    "fields": [
      goal,
      F("length", "select", L("אורך הסרטון", "طول الفيديو", "Video length"), True,
        [("15", L("עד 15 שניות", "حتى 15 ثانية", "Up to 15s")), ("30", L("עד 30 שניות", "حتى 30 ثانية", "Up to 30s")),
         ("60", L("עד דקה", "حتى دقيقة", "Up to 1 min")), ("180", L("עד 3 דקות", "حتى 3 دقائق", "Up to 3 min")), ("long", L("ארוך יותר", "أطول", "Longer"))]),
      F("format", "multiselect", L("פורמט", "الصيغة", "Format"), True,
        [("9x16", L("אנכי 9:16", "عمودي 9:16", "Vertical 9:16")), ("16x9", L("רוחבי 16:9", "أفقي 16:9", "Horizontal 16:9")), ("1x1", L("ריבוע 1:1", "مربع 1:1", "Square 1:1"))]),
      F("platforms", "multiselect", L("איפה יוצג", "أين سيُعرض", "Where it will run"), True, platforms),
      F("script", "select", L("תסריט", "السيناريو", "Script"), True,
        [("have", L("יש לי תסריט", "لدي سيناريو", "I have a script")), ("need", L("צריך כתיבת תסריט", "أحتاج كتابة سيناريو", "Need a script"))]),
      F("services", "multiselect", L("מה צריך", "ما المطلوب", "What's needed"), True,
        [("shoot", L("צילום", "تصوير", "Filming")), ("edit", L("עריכה", "مونتاج", "Editing")), ("motion", L("אנימציה / Motion", "موشن", "Motion graphics")),
         ("voice", L("קריינות", "تعليق صوتي", "Voice-over")), ("music", L("מוזיקה", "موسيقى", "Music")), ("drone", L("רחפן", "درون", "Drone"))]),
      F("rights", "select", L("זכויות שימוש", "حقوق الاستخدام", "Usage rights"), True,
        [("organic", L("אורגני בלבד", "عضوي فقط", "Organic only")), ("paid", L("כולל קמפיינים ממומנים", "يشمل الإعلانات الممولة", "Incl. paid ads")), ("tv", L("כולל טלוויזיה", "يشمل التلفزيون", "Incl. TV"))]),
      lang, refs, deadline, budget,
    ],
    "deliverables": {"revisions": 2, "source_files": False, "usage_rights": "per_brief"},
  },
  "social-media": {
    "fields": [
      F("pages", "number", L("כמה עמודים / מותגים", "كم صفحة / علامة", "How many pages / brands"), True),
      F("platforms", "multiselect", L("רשתות", "الشبكات", "Networks"), True, platforms[:5]),
      F("posts", "number", L("פוסטים בחודש", "منشورات شهريًا", "Posts per month"), True),
      F("reels", "number", L("רילס בחודש", "ريلز شهريًا", "Reels per month")),
      F("stories", "number", L("סטוריז בשבוע", "ستوري أسبوعيًا", "Stories per week")),
      goal, audience,
      F("ads_budget", "number", L("תקציב מדיה חודשי (₪)", "ميزانية إعلانات شهرية (₪)", "Monthly ad budget (₪)")),
      lang, budget,
    ],
    "deliverables": {"revisions": 1, "source_files": False, "usage_rights": "full"},
  },
  "print": {
    "fields": [
      F("has_design", "select", L("יש לכם קובץ מוכן לדפוס?", "هل لديك ملف جاهز للطباعة؟", "Do you have a print-ready file?"), True,
        [("yes", L("כן", "نعم", "Yes")), ("need", L("צריך עיצוב", "أحتاج تصميمًا", "I need design"))]),
      F("notes", "textarea", L("הערות לבית הדפוס", "ملاحظات للمطبعة", "Notes for the printer")),
      deadline,
    ],
    "deliverables": {"revisions": 0, "source_files": False, "usage_rights": "n/a"},
  },
  "signage": {
    "fields": [
      F("site_address", "text", L("כתובת ההתקנה", "عنوان التركيب", "Installation address")),
      F("measured", "select", L("יש מידות מדויקות?", "هل لديك مقاسات دقيقة؟", "Do you have exact measurements?"), True,
        [("yes", L("כן", "نعم", "Yes")), ("visit", L("צריך מדידה בשטח", "أحتاج قياسًا في الموقع", "Need a site visit"))]),
      F("permit", "select", L("נדרש רישוי שילוט מהעירייה?", "هل يلزم ترخيص لافتة من البلدية؟", "Municipal signage permit needed?"), False,
        [("yes", L("כן", "نعم", "Yes")), ("no", L("לא", "لا", "No")), ("unknown", L("לא יודע", "لا أعرف", "Not sure"))]),
      F("notes", "textarea", L("פרטים נוספים", "تفاصيل إضافية", "More details")),
      deadline, budget,
    ],
    "deliverables": {"revisions": 1, "source_files": False, "usage_rights": "n/a"},
  },
  "events": {
    "fields": [
      F("event_type", "text", L("סוג האירוע", "نوع الفعالية", "Event type"), True),
      F("event_date", "date", L("תאריך האירוע", "تاريخ الفعالية", "Event date"), True),
      F("guests", "number", L("מספר משתתפים", "عدد المشاركين", "Guests")),
      F("venue", "text", L("מקום", "المكان", "Venue")),
      goal, refs, budget,
    ],
    "deliverables": {"revisions": 1, "source_files": False, "usage_rights": "n/a"},
  },
  "web-digital": {
    "fields": [
      goal,
      F("pages", "number", L("כמה עמודים בערך", "كم صفحة تقريبًا", "Approx. number of pages")),
      F("features", "multiselect", L("יכולות", "الميزات", "Features"), False,
        [("store", L("חנות", "متجر", "Store")), ("booking", L("הזמנת תורים", "حجز مواعيد", "Booking")), ("blog", L("בלוג", "مدونة", "Blog")),
         ("multilang", L("כמה שפות", "عدة لغات", "Multilingual")), ("crm", L("חיבור ל-CRM", "ربط CRM", "CRM integration"))]),
      F("current_site", "url", L("אתר קיים", "الموقع الحالي", "Current website")),
      lang, refs, deadline, budget,
    ],
    "deliverables": {"revisions": 2, "source_files": True, "usage_rights": "full"},
  },
  "digital-marketing": {
    "fields": [
      goal,
      F("channels", "multiselect", L("ערוצים", "القنوات", "Channels"), True,
        [("meta", L("Meta", "Meta", "Meta")), ("google", L("Google", "Google", "Google")), ("tiktok", L("TikTok", "TikTok", "TikTok")), ("seo", L("SEO", "SEO", "SEO"))]),
      F("ads_budget", "number", L("תקציב מדיה חודשי (₪)", "ميزانية إعلانات شهرية (₪)", "Monthly ad budget (₪)"), True),
      F("current_results", "textarea", L("מה המצב היום", "الوضع الحالي", "Where things stand today")),
      audience, budget,
    ],
    "deliverables": {"revisions": 0, "source_files": False, "usage_rights": "n/a"},
  },
  "influencers": {
    "fields": [
      goal,
      F("product", "text", L("מוצר / שירות לקידום", "المنتج / الخدمة للترويج", "Product / service to promote"), True),
      F("platforms", "multiselect", L("רשתות", "الشبكات", "Networks"), True, platforms[:4]),
      F("deliverables_wanted", "textarea", L("כמה פוסטים / סטוריז / סרטונים", "كم منشور / ستوري / فيديو", "How many posts / stories / videos"), True),
      F("usage", "select", L("שימוש בתוכן בפרסום ממומן", "استخدام المحتوى في إعلانات ممولة", "Use content in paid ads"), True,
        [("no", L("לא", "لا", "No")), ("30d", L("30 יום", "30 يومًا", "30 days")), ("90d", L("90 יום", "90 يومًا", "90 days")), ("perpetual", L("ללא הגבלה", "بلا حد", "Perpetual"))]),
      audience, budget, deadline,
    ],
    "deliverables": {"revisions": 1, "source_files": False, "usage_rights": "per_brief"},
  },
  "content": {
    "fields": [
      goal,
      F("length", "text", L("היקף (מילים / דקות)", "الحجم (كلمات / دقائق)", "Length (words / minutes)"), True),
      lang, F("tone", "text", L("טון", "النبرة", "Tone")), refs, deadline, budget,
    ],
    "deliverables": {"revisions": 2, "source_files": True, "usage_rights": "full"},
  },
}
GENERIC = {"fields": [goal, F("details", "textarea", L("פרטים", "تفاصيل", "Details"), True), refs, deadline, budget],
           "deliverables": {"revisions": 1, "source_files": False, "usage_rights": "per_brief"}}
GENERIC_SLUGS = ["packaging", "graphic-design", "promo-products", "ai-creative", "strategy", "direct-marketing", "audio-music", "templates-assets"]

def q(s): return "'" + s.replace("'", "''") + "'"
rows = ",\n".join(f"  ({q(slug)}, {q(json.dumps(t['fields'], ensure_ascii=False))}::jsonb, {q(json.dumps(t['deliverables']))}::jsonb)" for slug, t in TEMPLATES.items())
sql = f"""-- Brief templates (section 9). Generated by scripts/briefs.py — do not hand-edit.
insert into public.brief_templates(category_id, fields, deliverables)
select c.id, v.fields, v.deliverables from (values
{rows}
) as v(slug, fields, deliverables) join public.categories c on c.slug = v.slug
on conflict (category_id) do update set fields = excluded.fields, deliverables = excluded.deliverables, updated_at = now();

-- generic brief for fields without a dedicated template
insert into public.brief_templates(category_id, fields, deliverables)
select c.id, {q(json.dumps(GENERIC['fields'], ensure_ascii=False))}::jsonb, {q(json.dumps(GENERIC['deliverables']))}::jsonb
from public.categories c where c.slug = any(array[{', '.join(q(x) for x in GENERIC_SLUGS)}])
on conflict (category_id) do update set fields = excluded.fields, deliverables = excluded.deliverables, updated_at = now();
"""
out = pathlib.Path(__file__).resolve().parent.parent / "supabase/migrations/20261202000010_seed_brief_templates.sql"
out.write_text(sql, encoding="utf-8")
print(f"wrote {out.name}: {len(TEMPLATES)}+{len(GENERIC_SLUGS)} templates, {len(sql)} bytes")
