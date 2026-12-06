"""Generates supabase/migrations/20261206000066_dedicated_briefs.sql: a dedicated brief (he/ar/en) for every field and
sub-field that still had the generic one (6.4–6.17). Run: python3 scripts/briefs/gen_m66.py"""
import json, pathlib
def L(he, ar, en): return {"he": he, "ar": ar, "en": en}
def f(key, typ, he, ar, en, req=False, choices=None):
    d = {"key": key, "type": typ, "label": L(he, ar, en), "required": req}
    if choices: d["choices"] = [{"value": v, "label": L(*lab)} for v, lab in choices]
    return d
GOAL = lambda req=True: f("goal", "textarea", "מה המטרה?", "ما الهدف؟", "What's the goal?", req)
REFS = f("references", "textarea", "דוגמאות שאהבתם (קישורים)", "أمثلة أعجبتكم (روابط)", "Examples you like (links)")
DEAD = f("deadline", "date", "תאריך רצוי", "التاريخ المطلوب", "Desired date")
BUD = f("budget", "number", "תקציב משוער (₪)", "الميزانية التقريبية (₪)", "Approximate budget (₪)")
LANG = f("language", "select", "שפה", "اللغة", "Language", True, [("he", ("עברית", "العبرية", "Hebrew")), ("ar", ("ערבית", "العربية", "Arabic")), ("en", ("אנגלית", "الإنجليزية", "English")), ("multi", ("כמה שפות", "عدة لغات", "Several"))])
AUD = f("audience", "text", "קהל היעד", "الجمهور المستهدف", "Target audience")
YESNO = [("yes", ("כן", "نعم", "Yes")), ("no", ("לא", "لا", "No"))]
B = {
 "graphic-design": [GOAL(), f("item", "select", "מה צריך לעצב?", "ماذا نصمم؟", "What needs designing?", True, [("print", ("חומר לדפוס", "مادة للطباعة", "Print material")), ("digital", ("חומר דיגיטלי", "مادة رقمية", "Digital material")), ("brand", ("מיתוג", "هوية", "Branding")), ("other", ("אחר", "آخر", "Other"))]),
   f("sizes", "text", "מידות / פורמטים", "المقاسات / الصيغ", "Sizes / formats"), f("has_brand", "select", "יש לוגו וספר מותג?", "هل يوجد شعار ودليل هوية؟", "Do you have a logo and brand guide?", True, YESNO), f("texts_ready", "select", "הטקסטים מוכנים?", "هل النصوص جاهزة؟", "Are the texts ready?", True, YESNO), LANG, REFS, DEAD, BUD],
 "branding": [f("business_name", "text", "שם העסק", "اسم العمل", "Business name", True), f("industry", "text", "תחום", "المجال", "Industry", True), AUD, f("values", "textarea", "במה העסק שונה מהמתחרים?", "بماذا يختلف العمل عن المنافسين؟", "How is the business different?"),
   f("package", "select", "מה כלול?", "ما المشمول؟", "What's included?", True, [("logo_only", ("לוגו בלבד", "شعار فقط", "Logo only")), ("identity", ("לוגו + שפה גרפית", "شعار + لغة بصرية", "Logo + visual language")), ("full", ("מיתוג מלא + ספר מותג", "هوية كاملة + دليل", "Full identity + brand book"))]), LANG, REFS, DEAD, BUD],
 "presentations": [GOAL(), f("slides", "number", "כמה שקפים?", "كم شريحة؟", "How many slides?", True), f("tool", "select", "תוכנה", "البرنامج", "Software", True, [("pptx", ("PowerPoint", "PowerPoint", "PowerPoint")), ("keynote", ("Keynote", "Keynote", "Keynote")), ("gslides", ("Google Slides", "Google Slides", "Google Slides")), ("any", ("לא משנה", "لا يهم", "Any"))]),
   f("content_ready", "select", "התוכן מוכן?", "هل المحتوى جاهز؟", "Is the content ready?", True, [("yes", ("כן, רק עיצוב", "نعم، تصميم فقط", "Yes, design only")), ("partly", ("חלקית", "جزئيًا", "Partly")), ("no", ("צריך גם כתיבה", "نحتاج كتابة أيضًا", "Need writing too"))]), LANG, REFS, DEAD, BUD],
 "illustration": [GOAL(), f("use", "text", "איפה ישמש האיור?", "أين سيستخدم الرسم؟", "Where will it be used?", True), f("count", "number", "כמה איורים?", "كم رسمًا؟", "How many illustrations?", True), f("style", "text", "סגנון", "الأسلوب", "Style"), f("rights", "select", "זכויות", "الحقوق", "Rights", True, [("full", ("בעלות מלאה", "ملكية كاملة", "Full ownership")), ("license", ("רישיון שימוש", "ترخيص استخدام", "Usage licence"))]), REFS, DEAD, BUD],
 "packaging-design": [f("product", "text", "המוצר", "المنتج", "The product", True), f("package_type", "text", "סוג האריזה (קופסה, שקית, תווית…)", "نوع العبوة (علبة، كيس، ملصق…)", "Package type (box, bag, label…)", True), f("dielines", "select", "יש שרטוט (דייליין) מהיצרן?", "هل يوجد مخطط قص من المصنع؟", "Do you have the manufacturer's dieline?", True, YESNO), f("variants", "number", "כמה גרסאות / טעמים?", "كم نسخة / نكهة؟", "How many variants / flavours?"), f("regulation", "textarea", "טקסט חובה (רכיבים, תקינה)", "نصوص إلزامية (مكونات، معايير)", "Mandatory text (ingredients, standards)"), LANG, REFS, DEAD, BUD],
 "packaging": [f("product", "text", "מה נארז?", "ماذا نعبّئ؟", "What's being packed?", True), f("size_cm", "text", "מידות המוצר (ס״מ)", "مقاسات المنتج (سم)", "Product size (cm)", True), f("quantity", "number", "כמות", "الكمية", "Quantity", True), f("material", "select", "חומר מועדף", "المادة المفضلة", "Preferred material", False, [("duplex", ("קרטון דופלקס", "كرتون دوبلكس", "Duplex board")), ("corrugated", ("קרטון גלי", "كرتون مموج", "Corrugated")), ("rigid", ("קשיח", "صلب", "Rigid")), ("eco", ("חומר ממוחזר", "مادة معاد تدويرها", "Recycled")), ("unsure", ("לא יודע", "لا أعرف", "Not sure"))]), f("has_design", "select", "יש עיצוב מוכן?", "هل يوجد تصميم جاهز؟", "Is the design ready?", True, YESNO), f("food_safe", "select", "מגע עם מזון?", "ملامسة للطعام؟", "Food contact?", False, YESNO), DEAD, BUD],
 "promo-products": [GOAL(False), f("item", "text", "איזה מוצר? (ספל, תיק, חולצה…)", "أي منتج؟ (كوب، حقيبة، قميص…)", "Which item? (mug, bag, shirt…)"), f("quantity", "number", "כמות", "الكمية", "Quantity"), f("branding", "select", "שיטת מיתוג", "طريقة الطباعة", "Branding method", False, [("print", ("הדפסה", "طباعة", "Print")), ("embroidery", ("רקמה", "تطريز", "Embroidery")), ("engraving", ("חריטה", "حفر", "Engraving")), ("unsure", ("לא יודע", "لا أعرف", "Not sure"))]), f("colors", "number", "מספר צבעים בלוגו", "عدد ألوان الشعار", "Logo colours"), f("sizes", "text", "מידות (לביגוד)", "المقاسات (للملابس)", "Sizes (apparel)"), f("packing", "select", "אריזה אישית?", "تغليف فردي؟", "Individual packing?", False, YESNO), DEAD, BUD],
 "strategy": [GOAL(), f("stage", "select", "שלב העסק", "مرحلة العمل", "Business stage", True, [("new", ("חדש", "جديد", "New")), ("growing", ("בצמיחה", "في نمو", "Growing")), ("established", ("ותיק", "قائم", "Established"))]), f("monthly_sales", "text", "מכירות חודשיות בערך", "المبيعات الشهرية تقريبًا", "Monthly sales, roughly"), f("channels", "textarea", "ערוצי שיווק היום", "قنوات التسويق اليوم", "Current marketing channels"), f("problem", "textarea", "מה לא עובד?", "ما الذي لا يعمل؟", "What isn't working?", True), AUD, DEAD, BUD],
 "direct-marketing": [GOAL(), f("channel", "select", "ערוץ", "القناة", "Channel", True, [("email", ("מייל", "بريد", "Email")), ("sms", ("SMS", "SMS", "SMS")), ("whatsapp", ("וואטסאפ", "واتساب", "WhatsApp")), ("mixed", ("משולב", "مدمج", "Mixed"))]), f("list_size", "number", "גודל רשימת הנמענים", "حجم قائمة المستلمين", "Recipient list size", True), f("consent", "select", "לנמענים יש הסכמה לדיוור?", "هل لدى المستلمين موافقة على الرسائل؟", "Do recipients consent to marketing?", True, [("yes", ("כן", "نعم", "Yes")), ("partly", ("חלקם", "بعضهم", "Some")), ("no", ("לא", "لا", "No"))]), f("frequency", "text", "תדירות", "التكرار", "Frequency"), LANG, DEAD, BUD],
 "ai-creative": [GOAL(), f("output", "select", "מה ליצור?", "ماذا ننتج؟", "What to create?", True, [("images", ("תמונות", "صور", "Images")), ("video", ("וידאו", "فيديو", "Video")), ("avatar", ("אווטאר / דובר", "أفاتار / متحدث", "Avatar / presenter")), ("animation", ("אנימציה", "رسوم متحركة", "Animation"))]), f("count", "number", "כמה פריטים?", "كم عنصرًا؟", "How many items?", True), f("people", "select", "יופיעו אנשים אמיתיים?", "هل سيظهر أشخاص حقيقيون؟", "Will real people appear?", True, [("no", ("לא", "لا", "No")), ("consent", ("כן, יש הסכמה בכתב", "نعم، لدينا موافقة خطية", "Yes, with written consent"))]), f("brand_assets", "select", "יש קבצי מותג?", "هل توجد ملفات هوية؟", "Brand files available?", False, YESNO), f("usage", "text", "איפה ישמש?", "أين سيستخدم؟", "Where will it be used?"), REFS, DEAD, BUD],
 "audio-music": [GOAL(), f("type", "select", "מה צריך?", "ماذا تحتاج؟", "What do you need?", True, [("jingle", ("ג׳ינגל", "جينغل", "Jingle")), ("radio", ("תשדיר רדיו", "إعلان إذاعي", "Radio ad")), ("voice", ("קריינות", "تعليق صوتي", "Voice-over")), ("sound", ("עיצוב סאונד", "تصميم صوت", "Sound design"))]), f("length_sec", "number", "אורך (שניות)", "المدة (ثوانٍ)", "Length (seconds)", True), f("voice", "select", "קול", "الصوت", "Voice", False, [("male", ("גבר", "رجل", "Male")), ("female", ("אישה", "امرأة", "Female")), ("any", ("לא משנה", "لا يهم", "Any"))]), f("script_ready", "select", "יש תסריט?", "هل يوجد نص؟", "Script ready?", True, YESNO), f("broadcast", "select", "שידור ברדיו / טלוויזיה?", "بث إذاعي / تلفزيوني؟", "Radio / TV broadcast?", False, YESNO), LANG, DEAD, BUD],
 "templates-assets": [f("asset", "select", "מה מחפשים?", "ماذا تبحث؟", "What are you looking for?", True, [("social", ("תבניות סושיאל", "قوالب سوشيال", "Social templates")), ("presentation", ("תבניות מצגת", "قوالب عروض", "Presentation templates")), ("brand_kit", ("ערכת מותג", "مجموعة هوية", "Brand kit")), ("stock", ("מדיה ממאגר", "وسائط مخزون", "Stock media"))]), f("tool", "text", "באיזו תוכנה תעבדו? (Canva, Figma…)", "أي برنامج؟ (Canva، Figma…)", "Which tool? (Canva, Figma…)", True), f("count", "number", "כמה פריטים?", "كم عنصرًا؟", "How many items?"), f("customize", "select", "התאמה לצבעי המותג?", "تخصيص لألوان الهوية؟", "Adapt to brand colours?", False, YESNO), LANG, DEAD, BUD],
}
lines = ["-- M66 — Dedicated briefs for every field that still used the generic brief (6.4–6.17), in Hebrew, Arabic and English.",
         "-- Generated by scripts/briefs/gen_m66.py. A sub-field with its own brief overrides its parent's.", ""]
for slug, fields in B.items():
    js = json.dumps(fields, ensure_ascii=False).replace("'", "''")
    lines.append(f"insert into public.brief_templates(category_id, fields) select id, '{js}'::jsonb from public.categories where slug = '{slug}'\n"
                 f"on conflict (category_id) do update set fields = excluded.fields, updated_at = now();")
lines += [r"""
-- 9.9: the business asks the customer to complete missing brief details; the customer completes the brief on the order
create or replace function public.request_order_info(p_order uuid, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare o public.orders;
begin
  select * into o from public.orders where id = p_order;
  if o.id is null or not public.has_org_permission(o.vendor_org_id, 'orders.manage') then raise exception 'forbidden'; end if;
  if o.status in ('completed', 'cancelled', 'declined', 'delivered', 'shipped') then raise exception 'order closed'; end if;
  if char_length(trim(coalesce(p_note, ''))) not between 3 and 1000 then raise exception 'note required'; end if;
  insert into public.order_events(order_id, actor_id, from_status, to_status, note)
  values (o.id, auth.uid(), null, null, 'brief:info_requested:' || E'\n' || trim(p_note));
  perform public.email_enqueue('order.changed', o.buyer_user_id,
    jsonb_build_object('order_id', o.id, 'order_number', o.number, 'vendor_name', (select name from public.organizations where id = o.vendor_org_id),
                       'note', left(trim(p_note), 300), 'summary', left(trim(p_note), 300), 'link', '/orders/' || o.id),
    'info_req:' || o.id || ':' || extract(epoch from now())::bigint, o.buyer_org_id);
end $$;

/** The customer updates the brief of an order line while the order is still being prepared; checked like a new brief. */
create or replace function public.update_order_brief(p_item uuid, p_brief jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare i public.order_items; o public.orders; tpl jsonb; missing text;
begin
  select * into i from public.order_items where id = p_item;
  select * into o from public.orders where id = i.order_id;
  if o.id is null or o.buyer_user_id is distinct from auth.uid() and not public.has_org_permission(o.buyer_org_id, 'orders.manage') then raise exception 'forbidden'; end if;
  if o.status not in ('pending_vendor', 'accepted', 'in_production') then raise exception 'order closed'; end if;
  if jsonb_typeof(p_brief) <> 'object' or octet_length(p_brief::text) > 20000 then raise exception 'invalid brief'; end if;
  tpl := public.brief_for_category(i.category_id) -> 'fields';
  select string_agg(f->>'key', ',') into missing from jsonb_array_elements(coalesce(tpl, '[]')) f
   where coalesce((f->>'required')::boolean, false) and coalesce(p_brief->>(f->>'key'), '') = '';
  if missing is not null then raise exception 'brief incomplete: %', missing; end if;
  update public.order_items set brief = p_brief where id = p_item;
  insert into public.order_events(order_id, actor_id, from_status, to_status, note) values (o.id, auth.uid(), null, null, 'brief:updated');
  perform public.email_enqueue_org('order.changed', o.vendor_org_id, 'orders.manage',
    jsonb_build_object('order_id', o.id, 'order_number', o.number, 'vendor_name', (select name from public.organizations where id = o.vendor_org_id),
                       'note', 'brief', 'summary', 'brief', 'link', '/app/' || (select slug from public.organizations where id = o.vendor_org_id) || '/orders/' || o.id),
    'brief_upd:' || p_item || ':' || extract(epoch from now())::bigint);
end $$;
revoke execute on function public.request_order_info(uuid, text) from public, anon;
revoke execute on function public.update_order_brief(uuid, jsonb) from public, anon;
grant execute on function public.request_order_info(uuid, text) to authenticated;
grant execute on function public.update_order_brief(uuid, jsonb) to authenticated;
""", "", "select public.mfa_gate_all();", "notify pgrst, 'reload schema';", ""]
pathlib.Path(__file__).resolve().parents[2].joinpath("supabase/migrations/20261206000066_dedicated_briefs.sql").write_text("\n".join(lines))
print("briefs:", len(B))
