"""Generates supabase/migrations/..._seed_reference_data.sql from the TUNNEL category tree.

Edit the tree here, rerun, and commit both files. Categories are reference data (not demo data).
"""
import pathlib

# (slug, he, ar, en, offering_kind, icon, [(slug, he, ar, en), ...])
TREE = [
    ("print", "דפוס", "طباعة", "Print", "product", "printer", [
        ("business-cards", "כרטיסי ביקור", "بطاقات عمل", "Business cards"),
        ("flyers", "פליירים", "منشورات", "Flyers"),
        ("brochures-catalogs", "קטלוגים וחוברות", "كتالوجات وكتيبات", "Catalogs & brochures"),
        ("menus", "תפריטים", "قوائم طعام", "Menus"),
        ("stickers-labels", "מדבקות", "ملصقات", "Stickers"),
        ("magnets", "מגנטים", "مغناطيس", "Magnets"),
        ("folders-envelopes", "פולדרים ומעטפות", "ملفات ومغلفات", "Folders & envelopes"),
        ("notepads", "פנקסים", "دفاتر", "Notepads"),
        ("posters", "פוסטרים", "ملصقات كبيرة", "Posters"),
    ]),
    ("packaging", "אריזות ומיתוג מוצרים", "تغليف وعلامات المنتجات", "Packaging & product branding", "product", "package", [
        ("boxes", "קופסאות", "علب", "Boxes"),
        ("bags", "שקיות", "أكياس", "Bags"),
        ("product-labels", "תוויות", "ملصقات منتجات", "Labels"),
        ("food-packaging", "אריזות מזון", "تغليف أغذية", "Food packaging"),
        ("cosmetics-packaging", "אריזות קוסמטיקה", "تغليف مستحضرات تجميل", "Cosmetics packaging"),
        ("custom-packaging", "אריזות בהתאמה אישית", "تغليف حسب الطلب", "Custom packaging"),
    ]),
    ("graphic-design", "עיצוב גרפי", "تصميم جرافيكي", "Graphic design", "service", "pen-tool", [
        ("logo", "עיצוב לוגו", "تصميم شعار", "Logo design"),
        ("branding", "מיתוג ושפה גרפית", "هوية بصرية", "Branding & visual identity"),
        ("packaging-design", "עיצוב אריזות", "تصميم تغليف", "Packaging design"),
        ("catalog-design", "עיצוב קטלוגים", "تصميم كتالوجات", "Catalog design"),
        ("presentations", "מצגות", "عروض تقديمية", "Presentations"),
        ("illustration", "איורים", "رسوم توضيحية", "Illustration"),
        ("digital-design", "עיצוב לדיגיטל", "تصميم رقمي", "Digital design"),
        ("print-design", "עיצוב לדפוס", "تصميم للطباعة", "Print design"),
    ]),
    ("social-media", "סושיאל מדיה", "سوشيال ميديا", "Social media", "service", "share", [
        ("page-management", "ניהול עמודים", "إدارة صفحات", "Page management"),
        ("content-creation", "יצירת תוכן", "إنشاء محتوى", "Content creation"),
        ("post-writing", "כתיבת פוסטים", "كتابة منشورات", "Post writing"),
        ("stories-design", "עיצוב סטוריז", "تصميم ستوري", "Story design"),
        ("reels", "רילס", "ريلز", "Reels"),
        ("community-management", "ניהול קהילה", "إدارة مجتمع", "Community management"),
    ]),
    ("photography", "צילום", "تصوير", "Photography", "service", "camera", [
        ("product-photography", "צילום מוצרים", "تصوير منتجات", "Product photography"),
        ("food-photography", "צילום אוכל", "تصوير طعام", "Food photography"),
        ("fashion-photography", "צילום אופנה", "تصوير أزياء", "Fashion photography"),
        ("corporate-photography", "צילום תדמית ועסקים", "تصوير شركات", "Corporate photography"),
        ("event-photography", "צילום אירועים", "تصوير مناسبات", "Event photography"),
        ("photo-360", "צילום 360", "تصوير 360", "360° photography"),
    ]),
    ("video-production", "וידאו והפקות", "فيديو وإنتاج", "Video & production", "service", "video", [
        ("commercials", "סרטוני פרסומת", "إعلانات فيديو", "Commercials"),
        ("brand-films", "סרטוני תדמית", "أفلام تعريفية", "Brand films"),
        ("videography", "צילום וידאו", "تصوير فيديو", "Videography"),
        ("video-editing", "עריכת וידאו", "مونتاج", "Video editing"),
        ("animation", "אנימציה", "رسوم متحركة", "Animation"),
        ("motion-graphics", "Motion Graphics", "موشن جرافيك", "Motion graphics"),
        ("drone", "צילום רחפן", "تصوير درون", "Drone filming"),
    ]),
    ("digital-marketing", "שיווק דיגיטלי", "تسويق رقمي", "Digital marketing", "service", "trending-up", [
        ("meta-ads", "Meta Ads", "إعلانات ميتا", "Meta Ads"),
        ("google-ads", "Google Ads", "إعلانات جوجل", "Google Ads"),
        ("tiktok-ads", "TikTok Ads", "إعلانات تيك توك", "TikTok Ads"),
        ("seo", "SEO", "تحسين محركات البحث", "SEO"),
        ("campaign-management", "ניהול קמפיינים", "إدارة حملات", "Campaign management"),
        ("remarketing", "רימרקטינג", "إعادة الاستهداف", "Remarketing"),
        ("cro", "שיפור המרות", "تحسين التحويلات", "Conversion optimization"),
    ]),
    ("influencers", "משפיענים ויוצרי תוכן", "مؤثرون وصناع محتوى", "Influencers & creators", "service", "users", [
        ("ugc", "UGC", "محتوى المستخدمين", "UGC"),
        ("collaborations", "שיתופי פעולה", "تعاونات", "Collaborations"),
        ("product-reviews", "סקירות מוצרים", "مراجعات منتجات", "Product reviews"),
        ("brand-ambassadors", "שגרירי מותג", "سفراء علامة", "Brand ambassadors"),
        ("influencer-campaigns", "קמפיינים עם משפיענים", "حملات مؤثرين", "Influencer campaigns"),
    ]),
    ("signage", "שילוט ופרסום חוצות", "لافتات وإعلانات خارجية", "Signage & outdoor", "mixed", "signpost", [
        ("signs", "שלטים", "لافتات", "Signs"),
        ("illuminated-signs", "שלטים מוארים", "لافتات مضيئة", "Illuminated signs"),
        ("digital-screens", "מסכים דיגיטליים", "شاشات رقمية", "Digital screens"),
        ("billboards", "שילוט חוצות", "لوحات طرق", "Billboards"),
        ("vehicle-wraps", "מיתוג רכבים", "تغليف مركبات", "Vehicle wraps"),
        ("window-graphics", "מדבקות חלון", "ملصقات نوافذ", "Window graphics"),
        ("installation", "התקנות", "تركيب", "Installation"),
    ]),
    ("promo-products", "מוצרי פרסום", "منتجات دعائية", "Promotional products", "product", "gift", [
        ("branded-apparel", "ביגוד ממותג", "ملابس مطبوعة", "Branded apparel"),
        ("mugs", "כוסות", "أكواب", "Mugs"),
        ("branded-bags", "תיקים", "حقائب", "Bags"),
        ("corporate-gifts", "מתנות לעסקים", "هدايا شركات", "Corporate gifts"),
        ("promo-items", "מוצרי קד״מ", "مواد ترويجية", "Promo items"),
    ]),
    ("events", "אירועים והפקות", "فعاليات وإنتاج", "Events & productions", "service", "sparkles", [
        ("event-design", "עיצוב אירועים", "تصميم فعاليات", "Event design"),
        ("set-design", "תפאורה", "ديكور", "Set design"),
        ("commercial-productions", "הפקות מסחריות", "إنتاجات تجارية", "Commercial productions"),
        ("exhibitions-booths", "תערוכות ודוכנים", "معارض وأجنحة", "Exhibitions & booths"),
        ("launches-conferences", "השקות וכנסים", "إطلاقات ومؤتمرات", "Launches & conferences"),
        ("retail-space-branding", "מיתוג חללים מסחריים", "تصميم مساحات تجارية", "Commercial space branding"),
    ]),
    ("web-digital", "אתרים ודיגיטל", "مواقع ورقمي", "Web & digital", "service", "monitor", [
        ("brand-websites", "אתרי תדמית", "مواقع تعريفية", "Brand websites"),
        ("landing-pages", "דפי נחיתה", "صفحات هبوط", "Landing pages"),
        ("ecommerce", "חנויות אינטרנטיות", "متاجر إلكترونية", "E-commerce stores"),
        ("ux-ui", "UX/UI", "تجربة وواجهة المستخدم", "UX/UI"),
        ("marketing-automation", "אוטומציות שיווק", "أتمتة تسويقية", "Marketing automation"),
    ]),
    ("content", "תוכן ותקשורת", "محتوى واتصال", "Content & communications", "service", "type", [
        ("copywriting", "קופירייטינג", "كتابة إعلانية", "Copywriting"),
        ("marketing-writing", "כתיבה שיווקית", "كتابة تسويقية", "Marketing writing"),
        ("translation", "תרגום", "ترجمة", "Translation"),
        ("voiceover", "קריינות", "تعليق صوتي", "Voice-over"),
        ("podcasts", "פודקאסטים", "بودكاست", "Podcasts"),
        ("pr", "יחסי ציבור", "علاقات عامة", "Public relations"),
    ]),
    ("ai-creative", "AI Creative", "إبداع بالذكاء الاصطناعي", "AI Creative", "service", "wand", [
        ("ai-images", "תמונות AI", "صور بالذكاء الاصطناعي", "AI images"),
        ("ai-video", "וידאו AI", "فيديو بالذكاء الاصطناعي", "AI video"),
        ("ai-animation", "אנימציית AI", "رسوم متحركة بالذكاء الاصطناعي", "AI animation"),
        ("ai-avatars", "אווטארים ודוברים דיגיטליים", "شخصيات رقمية", "Digital avatars & presenters"),
    ]),
    ("strategy", "אסטרטגיה והגדלת מכירות", "استراتيجية وزيادة المبيعات", "Strategy & growth", "service", "target", [
        ("marketing-consulting", "ייעוץ שיווקי", "استشارات تسويقية", "Marketing consulting"),
        ("market-research", "מחקר שוק", "أبحاث السوق", "Market research"),
        ("lead-generation", "יצירת לידים", "توليد عملاء محتملين", "Lead generation"),
        ("crm-setup", "הקמת CRM", "إعداد CRM", "CRM setup"),
        ("performance-optimization", "שיפור ביצועים", "تحسين الأداء", "Performance optimization"),
    ]),
    ("direct-marketing", "שיווק ישיר", "تسويق مباشر", "Direct marketing", "service", "send", [
        ("email-marketing", "דיוור במייל", "تسويق عبر البريد", "Email marketing"),
        ("sms", "SMS", "رسائل SMS", "SMS"),
        ("whatsapp-business", "WhatsApp Business", "واتساب للأعمال", "WhatsApp Business"),
        ("automations", "אוטומציות", "أتمتة", "Automations"),
    ]),
    # Added after research: recurring buyer needs not covered by the brief's list
    ("audio-music", "סאונד ומוזיקה", "صوت وموسيقى", "Audio & music", "service", "music", [
        ("jingles", "ג׳ינגלים", "جنغل إعلاني", "Jingles"),
        ("sound-design", "עיצוב סאונד", "تصميم صوتي", "Sound design"),
        ("radio-ads", "תשדירי רדיו", "إعلانات راديو", "Radio ads"),
    ]),
    ("templates-assets", "תבניות ונכסים דיגיטליים", "قوالب وأصول رقمية", "Templates & digital assets", "product", "layout", [
        ("social-templates", "תבניות לסושיאל", "قوالب سوشيال", "Social templates"),
        ("presentation-templates", "תבניות מצגות", "قوالب عروض", "Presentation templates"),
        ("brand-kits", "ערכות מיתוג", "حزم هوية", "Brand kits"),
        ("stock-media", "מדיה ותמונות", "وسائط وصور", "Stock media"),
    ]),
]


def q(s: str) -> str:
    return "'" + s.replace("'", "''") + "'"


lines = ["-- Reference data generated by scripts/categories.py — do not hand-edit.", ""]
lines.append("insert into public.categories(slug, name_he, name_ar, name_en, offering_kind, icon, sort) values")
lines.append(",\n".join(
    f"  ({q(slug)}, {q(he)}, {q(ar)}, {q(en)}, {q(kind)}, {q(icon)}, {(i + 1) * 10})"
    for i, (slug, he, ar, en, kind, icon, _subs) in enumerate(TREE)) + ";")
lines.append("")
lines.append("insert into public.categories(parent_id, slug, name_he, name_ar, name_en, offering_kind, sort)")
lines.append("select p.id, v.slug, v.he, v.ar, v.en, p.offering_kind, v.sort")
lines.append("from (values")
lines.append(",\n".join(
    f"  ({q(slug)}, {q(s_)}, {q(she)}, {q(sar)}, {q(sen)}, {(j + 1) * 10})"
    for (slug, *_r, subs) in TREE for j, (s_, she, sar, sen) in enumerate(subs)))
lines.append(") as v(parent, slug, he, ar, en, sort) join public.categories p on p.slug = v.parent;")
lines.append("")

lines += [
    "-- Draft legal documents (must be reviewed by an Israeli lawyer before commercial launch)",
    "insert into public.terms_versions(doc_key, version, is_current) values",
    "  ('customer_terms', '0.1-draft', true), ('vendor_agreement', '0.1-draft', true),",
    "  ('privacy', '0.1-draft', true), ('commissions', '0.1-draft', true);",
    "",
    "-- Default marketplace commission: 10% (1000 bps). Applies only to marketplace transactions.",
    "insert into public.commission_rules(scope, rate_bps, note) values ('global', 1000, 'Launch default — 10%');",
    "",
    "insert into public.feature_flags(key, enabled, description) values",
    "  ('marketplace.browse', true, 'Public category browsing'),",
    "  ('vendor.applications', true, 'Vendors can apply to sell'),",
    "  ('marketplace.checkout', false, 'Checkout and payments — requires a payment provider contract'),",
    "  ('print.engine', false, 'Print configurator and pricing engine'),",
    "  ('social.manager', false, 'Social publishing — requires Meta/TikTok/Google app review'),",
    "  ('chat.realtime', false, 'Realtime chat'),",
    "  ('mcp.server', false, 'MCP server for Claude / ChatGPT');",
    "",
    "-- Bootstrap platform owner (becomes super_admin on first sign-up with this email)",
    "insert into public.platform_admin_bootstrap(email) values ('nkasabri6@gmail.com');",
    "",
]

out = pathlib.Path(__file__).resolve().parent.parent / "supabase/migrations/20261201000003_seed_reference_data.sql"
out.write_text("\n".join(lines), encoding="utf-8")
print(f"wrote {out} ({len(TREE)} top-level categories, {sum(len(t[6]) for t in TREE)} subcategories)")
