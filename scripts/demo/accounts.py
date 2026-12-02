# TUNNEL Demo Center: the demo accounts (single source of truth).
# Run: python3 scripts/demo/accounts.py
#   -> src/lib/demo/accounts.json   (used by the Demo Center page and the switch action)
#   -> supabase/demo/01_users.sql    (creates the users in the DEMO database only; needs :'pw')
import json, pathlib, uuid

ROOT = pathlib.Path(__file__).resolve().parents[2]
NS = uuid.UUID("8d3c2a7e-5f1b-4c3e-9a2d-7e6f5a4b3c21")  # stable ids across resets

# key, group, he / ar / en name, he / ar / en description, platform_role, landing ("admin" | "home" | org slug)
A = []
def acc(key, group, names, desc, landing, platform_role="none", locale="he"):
    A.append(dict(key=key, group=group, name=dict(zip(("he", "ar", "en"), names)), desc=dict(zip(("he", "ar", "en"), desc)),
                  landing=landing, platform_role=platform_role, locale=locale,
                  email=f"{key.replace('_', '-')}@demo.tunnel.test", id=str(uuid.uuid5(NS, key))))

# ---- platform ----
acc("super_admin", "platform", ("מנהל/ת המערכת", "مدير/ة النظام", "Platform owner"),
    ("Super Admin — אישור ספקים, דגלים, עמלות, משתמשים", "Super Admin — اعتماد المزوّدين والإعدادات والعمولات", "Super Admin: vendors, flags, commissions, users"), "admin", "super_admin")
acc("platform_support", "platform", ("שירות לקוחות TUNNEL", "خدمة عملاء TUNNEL", "TUNNEL customer service"),
    ("פניות, מחלוקות, בדיקת ספקים", "التذاكر والنزاعات ومراجعة المزوّدين", "Tickets, disputes, vendor checks"), "admin", "support")
acc("platform_finance", "platform", ("כספים — TUNNEL", "المالية — TUNNEL", "TUNNEL finance"),
    ("הזמנות, עמלות, החזרים", "الطلبات والعمولات والاستردادات", "Orders, commissions, refunds"), "admin", "finance")

# ---- customers ----
acc("customer", "customers", ("דנה לוי", "دانا ليفي", "Dana Levi"),
    ("לקוחה פרטית — מזמינה מדבקות ומבקשת הצעות", "زبونة خاصة — تطلب ملصقات وعروض أسعار", "Private customer: orders stickers, requests quotes"), "home")
acc("business_customer", "customers", ("יוסי מזרחי", "يوسي مزراحي", "Yossi Mizrahi"),
    ("לקוח עסקי — מאפייה עם הזמנות פעילות", "زبون تجاري — مخبز لديه طلبات نشطة", "Business customer: a bakery with live orders"), "almond-bakery-demo")

# ---- business owners ----
acc("print_owner", "vendors", ("אורלי כהן", "أورلي كوهين", "Orly Cohen"),
    ("בית דפוס — הזמנות, ייצור, צוות", "مطبعة — طلبات وإنتاج وفريق", "Print house: orders, production, team"), "orly-print-demo")
acc("agency_owner", "vendors", ("גל ברק", "غال باراك", "Gal Barak"),
    ("משרד פרסום — CRM, פרויקטים, מסמכים, כספים", "وكالة إعلان — CRM ومشاريع ومستندات ومالية", "Ad agency: CRM, projects, documents, finance"), "gal-agency-demo")
acc("designer_owner", "vendors", ("נור חטיב", "نور خطيب", "Nour Khatib"),
    ("מעצבת גרפית עצמאית — לוגו ומיתוג", "مصممة غرافيك مستقلة — شعارات وهوية", "Freelance graphic designer: logos, branding"), "nour-design-demo", locale="ar")
acc("signage_owner", "vendors", ("אבי שטרן", "آفي شتيرن", "Avi Stern"),
    ("חברת שילוט — מדידה, ייצור, התקנה", "شركة لافتات — قياس وإنتاج وتركيب", "Signage company: measuring, production, installation"), "north-signs-demo")
acc("outdoor_owner", "vendors", ("מירב אלון", "ميراف ألون", "Merav Alon"),
    ("חברת שלטי חוצות — אתרי פרסום וקמפיינים", "شركة لوحات طرقية — مواقع وحملات", "Outdoor media: billboard sites and campaigns"), "outdoor-il-demo")
acc("photographer", "vendors", ("עומר בן דוד", "عومر بن دافيد", "Omer Ben David"),
    ("צלם — צילומי מוצר ואירועים", "مصوّر — تصوير منتجات ومناسبات", "Photographer: product and event shoots"), "omer-photo-demo")
acc("video_owner", "vendors", ("שירן אבוטבול", "شيرين أبوطبول", "Shiran Abutbul"),
    ("חברת הפקה — סרטוני פרסומת", "شركة إنتاج — فيديوهات إعلانية", "Video production: commercials"), "frame-films-demo")
acc("social_manager", "vendors", ("לינוי אשכנזי", "لينوي أشكنازي", "Linoy Ashkenazi"),
    ("מנהלת סושיאל — ניהול עמודים ותוכן", "مديرة سوشيال — إدارة صفحات ومحتوى", "Social media manager: pages and content"), "linoy-social-demo")
acc("influencer", "vendors", ("מאיה טל", "مايا طال", "Maya Tal"),
    ("משפיענית — שיתופי פעולה וביקורות מוצר", "مؤثرة — تعاونات ومراجعات منتجات", "Influencer: collaborations, product reviews"), "maya-tal-demo")
acc("content_creator", "vendors", ("ראמי חדאד", "رامي حداد", "Rami Haddad"),
    ("יוצר תוכן UGC — סרטונים קצרים למותגים", "صانع محتوى UGC — فيديوهات قصيرة للعلامات", "UGC creator: short videos for brands"), "rami-ugc-demo", locale="ar")
acc("digital_owner", "vendors", ("ליאור גבאי", "ليئور غباي", "Lior Gabay"),
    ("פרסום דיגיטלי — ניהול קמפיינים בגוגל ובמטא", "إعلان رقمي — إدارة حملات في غوغل وميتا", "Digital advertising: Google and Meta campaigns"), "pixel-ads-demo")
acc("events_owner", "vendors", ("סמאח חורי", "سماح خوري", "Samah Khoury"),
    ("עיצוב והפקת אירועים — במות, דוכנים והשקות", "تصميم وإنتاج فعاليات — مسارح وأجنحة وإطلاقات", "Event design and production: stages, booths, launches"), "gala-events-demo", locale="ar")
acc("web_owner", "vendors", ("איתי רוזנברג", "إيتاي روزنبرغ", "Itay Rosenberg"),
    ("סטודיו לבניית אתרים — דפי נחיתה ואתרי מותג", "استوديو مواقع — صفحات هبوط ومواقع علامات", "Web studio: landing pages and brand sites"), "webloom-demo")
acc("promo_owner", "vendors", ("רונית אדרי", "رونيت أدري", "Ronit Edri"),
    ("מוצרי פרסום — ספלים, תיקים ומתנות ממותגות", "منتجات دعائية — أكواب وحقائب وهدايا", "Promotional products: mugs, bags, branded gifts"), "brandit-promo-demo")
acc("copy_owner", "vendors", ("יעל שגיא", "ياعيل ساغي", "Yael Sagi"),
    ("קופירייטינג ותרגום — טקסטים שמוכרים", "كتابة إعلانية وترجمة — نصوص تبيع", "Copywriting and translation: copy that sells"), "wordsmith-demo")

# ---- employees ----
acc("print_pm", "staff", ("רוני אזולאי", "روني أزولاي", "Roni Azulay"),
    ("מנהל פרויקטים בבית הדפוס", "مدير مشاريع في المطبعة", "Project manager at the print house"), "orly-print-demo")
acc("print_sales", "staff", ("שי פרץ", "شاي بيرتس", "Shai Peretz"),
    ("מנהל מכירות — מאשר הזמנות", "مدير مبيعات — يقبل الطلبات", "Sales manager: accepts orders"), "orly-print-demo")
acc("print_designer", "staff", ("עדי גולן", "عدي غولان", "Adi Golan"),
    ("גרפיקאית — הכנה לדפוס והגהות", "مصممة — تجهيز للطباعة وبروفات", "Designer: prepress and proofs"), "orly-print-demo")
acc("print_production", "staff", ("מוחמד עאסי", "محمد عاصي", "Mohammad Assi"),
    ("עובד ייצור — רואה רק את המשימות שלו", "عامل إنتاج — يرى مهامه فقط", "Production worker: sees only his tasks"), "orly-print-demo", locale="ar")
acc("print_finance", "staff", ("אילנה ברגר", "إيلانا برغر", "Ilana Berger"),
    ("מנהלת כספים — הכנסות, הוצאות, רווחיות", "مديرة مالية — دخل ومصاريف وربحية", "Finance manager: income, expenses, profitability"), "orly-print-demo")
acc("print_support", "staff", ("טל רוזן", "طال روزن", "Tal Rozen"),
    ("שירות לקוחות בבית הדפוס", "خدمة العملاء في المطبعة", "Customer service at the print house"), "orly-print-demo")
acc("signage_installer", "staff", ("חאלד נסאר", "خالد نصار", "Khaled Nassar"),
    ("מתקין שילוט בשטח", "فنّي تركيب لافتات", "Sign installer in the field"), "north-signs-demo", locale="ar")
acc("agency_employee", "staff", ("נועה פרידמן", "نوعا فريدمان", "Noa Friedman"),
    ("מעצבת במשרד הפרסום", "مصممة في وكالة الإعلان", "Designer at the ad agency"), "gal-agency-demo")
acc("agency_social", "staff", ("עמית לוי", "عميت ليفي", "Amit Levi"),
    ("מנהל סושיאל במשרד הפרסום", "مدير سوشيال في الوكالة", "Social manager at the agency"), "gal-agency-demo")
acc("events_producer", "staff", ("ג׳ורג׳ חדאד", "جورج حداد", "George Haddad"),
    ("מפיק אירועים בשטח — הקמה ופירוק", "منتج فعاليات ميداني — تركيب وتفكيك", "Field event producer: setup and teardown"), "gala-events-demo", locale="ar")
acc("web_developer", "staff", ("דניאל כץ", "دانيال كاتس", "Daniel Katz"),
    ("מפתח אתרים בסטודיו", "مطوّر مواقع في الاستوديو", "Web developer at the studio"), "webloom-demo")
acc("outdoor_installer", "staff", ("סאמר עודה", "سامر عودة", "Samer Odeh"),
    ("צוות שטח שלטי חוצות — התקנות, צילום הוכחה ותקלות", "فريق ميداني للّوحات — تركيب وصور إثبات وأعطال", "Outdoor field crew: installs, proof photos, faults"), "outdoor-il-demo", locale="ar")
acc("screens_owner", "vendors", ("רוני בן דוד", "روني بن دافيد", "Roni Ben David"),
    ("חברת מסכים דיגיטליים בתל אביב והמרכז", "شركة شاشات رقمية في تل أبيب والمركز", "Digital screens company, Tel Aviv and the center"), "metro-screens-demo")

GROUPS = {
    "platform": ("צוות TUNNEL", "فريق TUNNEL", "TUNNEL team"),
    "customers": ("לקוחות", "الزبائن", "Customers"),
    "vendors": ("בעלי עסקים", "أصحاب الأعمال", "Business owners"),
    "staff": ("עובדים", "الموظفون", "Employees"),
}

def main():
    out = dict(groups=[dict(key=k, name=dict(zip(("he", "ar", "en"), v))) for k, v in GROUPS.items()],
               accounts=[{k: a[k] for k in ("key", "group", "name", "desc", "landing", "email")} for a in A])
    p = ROOT / "src/lib/demo/accounts.json"; p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n")

    def q(s): return "'" + s.replace("'", "''") + "'"
    rows = []
    for a in A:
        meta = json.dumps({"full_name": a["name"]["he"] if a["locale"] == "he" else a["name"]["ar"], "locale": a["locale"]}, ensure_ascii=False)
        rows.append(f"({q(a['id'])}::uuid, {q(a['email'])}, {q(meta)}::jsonb, {q(a['platform_role'])}::public.platform_role)")
    sql = f"""-- DEMO DATABASE ONLY. Creates the demo users (stable ids) with one shared password.
-- Generated by scripts/demo/accounts.py — do not edit by hand.
-- Usage (one transaction): select set_config('demo.pw', '<DEMO_USER_PASSWORD>', true); then this file.
set local search_path to public, extensions;
do $$
declare r record; v_pw text := current_setting('demo.pw');
begin
  if v_pw is null or length(v_pw) < 16 then raise exception 'demo.pw (16+ chars) is required'; end if;
  update public.feature_flags set enabled = true where key = 'auth.signup_open';
  for r in select * from (values
    {(','+chr(10)+'    ').join(rows)}
  ) as t(id, email, meta, prole) loop
    if not exists (select 1 from auth.users where id = r.id) then
      insert into auth.users(instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
                             created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change,
                             email_change_token_current, phone_change, phone_change_token, reauthentication_token)
      values ('00000000-0000-0000-0000-000000000000', r.id, 'authenticated', 'authenticated', r.email,
              crypt(v_pw, gen_salt('bf')), now(), '{{"provider":"email","providers":["email"]}}', r.meta,
              now(), now(), '', '', '', '', '', '', '', '');
      insert into auth.identities(id, provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
      values (gen_random_uuid(), r.id::text, r.id, jsonb_build_object('sub', r.id::text, 'email', r.email, 'email_verified', true),
              'email', now(), now(), now());
    else
      update auth.users set encrypted_password = crypt(v_pw, gen_salt('bf')), raw_user_meta_data = r.meta where id = r.id;
    end if;
    update public.profiles set platform_role = r.prole,
           full_name = r.meta->>'full_name', locale = (r.meta->>'locale')::public.app_locale where id = r.id;
  end loop;
  update public.feature_flags set enabled = false where key = 'auth.signup_open';
end $$;
"""
    d = ROOT / "supabase/demo"; d.mkdir(parents=True, exist_ok=True)
    (d / "01_users.sql").write_text(sql)
    print(f"{len(A)} accounts")

if __name__ == "__main__":
    main()
