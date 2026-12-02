"""Demo Outdoor inventory: two companies, ~70 sites in 13 Israeli cities, varied prices, types and occupancy.
Run: python3 scripts/demo/outdoor_seed.py  → supabase/demo/03_outdoor.sql (DEMO DATABASE ONLY)."""
import pathlib, random
random.seed(42)
ROOT = pathlib.Path(__file__).resolve().parents[2]
# company, city (he), lat, lng, streets
CITIES = [
 ("il", "חיפה", 32.7940, 34.9896, ["דרך העצמאות", "שדרות הנשיא", "דרך יפו", "כביש 22 — כניסה לחיפה", "שדרות מוריה", "דרך בר יהודה"]),
 ("il", "נצרת", 32.6996, 35.3035, ["שדרות פאולוס השישי", "כביש 75 — צומת המוסכים", "רחוב 6000", "צומת העירייה"]),
 ("il", "עפולה", 32.6078, 35.2897, ["שדרות ארלוזורוב", "כביש 65 — כניסה לעפולה", "רחוב יהושע חנקין"]),
 ("il", "כרמיאל", 32.9190, 35.2952, ["שדרות נשיאי ישראל", "כביש 85 — צומת כרמיאל", "מרכז הגליל"]),
 ("il", "ירושלים", 31.7784, 35.2066, ["כניסה לעיר — שדרות שז\"ר", "דרך בגין", "רחוב יפו", "דרך חברון", "שדרות גולדה מאיר"]),
 ("il", "באר שבע", 31.2518, 34.7913, ["שדרות רגר", "דרך חברון", "כביש 40 — כניסה צפונית", "שדרות טוביהו"]),
 ("il", "אשדוד", 31.8044, 34.6553, ["שדרות מנחם בגין", "דרך ארץ", "שדרות הרצל"]),
 ("il", "אילת", 29.5577, 34.9519, ["שדרות התמרים", "כביש 90 — כניסה לאילת", "הטיילת הצפונית"]),
 ("ms", "תל אביב", 32.0809, 34.7806, ["דרך מנחם בגין", "שדרות רוטשילד", "רחוב אבן גבירול", "איילון צפון — מחלף השלום", "רחוב דיזנגוף", "דרך נמיר", "רחוב אלנבי"]),
 ("ms", "רמת גן", 32.0823, 34.8106, ["דרך ז'בוטינסקי", "רחוב ביאליק", "מתחם הבורסה"]),
 ("ms", "הרצליה", 32.1663, 34.8436, ["רחוב סוקולוב", "הרצליה פיתוח — אבא אבן", "כביש 2 — מחלף הרצליה"]),
 ("ms", "נתניה", 32.3215, 34.8532, ["שדרות בנימין", "רחוב הרצל", "כביש 2 — מחלף פולג"]),
 ("ms", "ראשון לציון", 31.9730, 34.7925, ["רחוב הרצל", "שדרות רוטשילד", "קניון הזהב"]),
]
TYPES = {  # type: (image, w_cm, h_cm, base price per week ₪, slots, lit?)
 "billboard": (["billboard", "billboard-night"], 600, 300, 3200, 1, None),
 "mega": (["mega"], 1200, 600, 9500, 1, True),
 "highway": (["highway", "billboard-night"], 1200, 400, 7800, 1, True),
 "building_wrap": (["mega"], 1500, 2000, 14000, 1, True),
 "bus_shelter": (["bus-shelter"], 118, 175, 900, 1, True),
 "street_pole": (["street-pole"], 100, 200, 450, 1, False),
 "digital_billboard": (["digital", "billboard-night"], 800, 400, 6500, 6, True),
 "mall_screen": (["mall-screen"], 110, 190, 1800, 8, True),
}
MIX = {"il": ["billboard", "billboard", "highway", "mega", "building_wrap", "bus_shelter", "street_pole", "billboard"],
       "ms": ["digital_billboard", "digital_billboard", "bus_shelter", "mall_screen", "bus_shelter", "digital_billboard", "street_pole"]}
FACING = ["לתנועה הנכנסת לעיר", "לתנועה היוצאת", "לשני כיווני הנסיעה", "להולכי רגל ולתחנה", "לצומת המרומזר"]
rows = []
for comp, city, lat, lng, streets in CITIES:
    prefix = {"חיפה": "HFA", "נצרת": "NZR", "עפולה": "AFL", "כרמיאל": "KRM", "ירושלים": "JLM", "באר שבע": "BSH", "אשדוד": "ASD", "אילת": "ETH",
              "תל אביב": "TLV", "רמת גן": "RMG", "הרצליה": "HRZ", "נתניה": "NTN", "ראשון לציון": "RSL"}[city]
    for i, street in enumerate(streets):
        t = MIX[comp][(i + len(city)) % len(MIX[comp])]
        if "כביש" in street or "איילון" in street: t = "highway" if comp == "il" else "digital_billboard"
        imgs, w, h, base, slots, lit = TYPES[t]
        mult = 1.35 if city in ("תל אביב", "ירושלים") else 1.1 if city in ("חיפה", "רמת גן", "הרצליה") else 0.85 if city in ("עפולה", "כרמיאל", "אילת") else 1.0
        week = int(round(base * mult * random.uniform(0.85, 1.2) / 50) * 50)
        month = int(round(week * 3.6 / 100) * 100)
        dlat = (random.random() - 0.5) * 0.03; dlng = (random.random() - 0.5) * 0.03
        lit_v = lit if lit is not None else random.random() < 0.5
        img_list = imgs if not lit_v and t == "billboard" else imgs[::-1] if lit_v and t == "billboard" else imgs
        name = f"{street}, {city}"
        rows.append(dict(comp=comp, code=f"{prefix}-{i+1:03d}", name=name[:118], type=t, city=city, address=street, lat=round(lat + dlat, 6), lng=round(lng + dlng, 6),
                         facing=random.choice(FACING), w=w, h=h, lit=lit_v, slots=slots, slot_s=10 if slots > 1 else None,
                         hours="06:00–24:00" if slots > 1 else None, week=week * 100, month=month * 100,
                         min_days=7 if t in ("bus_shelter", "street_pole", "digital_billboard", "mall_screen") else 14,
                         printf=0 if slots > 1 else int(w * h / 10000 * 45) * 100, install=0 if slots > 1 else (600 if t in ("bus_shelter", "street_pole") else 1800) * 100,
                         cost=int(week * 1.2 / 100) * 100 * 100, img=[f"/outdoor/{x}.svg" for x in img_list]))
def q(v):
    if v is None: return "null"
    if isinstance(v, bool): return "true" if v else "false"
    if isinstance(v, (int, float)): return str(v)
    if isinstance(v, list): return "array[" + ",".join(q(x) for x in v) + "]::text[]"
    return "'" + str(v).replace("'", "''") + "'"
vals = ",\n    ".join(
    "(" + ",".join(q(x) for x in [r["comp"], r["code"], r["name"], r["type"], r["city"], r["address"], r["lat"], r["lng"], r["facing"], r["w"], r["h"], r["lit"], r["slots"],
                                   r["slot_s"], r["hours"], r["week"], r["month"], r["min_days"], r["printf"], r["install"], r["cost"], r["img"]]) + ")" for r in rows)
sql = f"""-- =============================================================================
-- TUNNEL Demo Center — Outdoor (M25). DEMO DATABASE ONLY. Generated by scripts/demo/outdoor_seed.py.
-- Two outdoor companies, {len(rows)} sites in {len(CITIES)} cities, manual bookings, a maintenance block,
-- campaigns through the real checkout (accepted, installed with tasks, pending), faults for the field crew.
-- =============================================================================
create or replace function demo.seed_outdoor(p_il uuid, p_dana uuid, p_bakery uuid) returns void language plpgsql as $$
declare v_ms uuid; r record; s uuid; camp uuid; o uuid; v_ids uuid[]; d date := current_date;
begin
  if to_regclass('public.outdoor_sites') is null then return; end if;
  v_ms := demo.vendor('screens_owner', 'מטרו מסכים', 'metro-screens-demo', '{{outdoor_media}}', '{{billboards,digital-screens}}', 'company', '515678902',
    'מסכים דיגיטליים ותחנות בתל אביב והמרכז', 'רשת מסכים דיגיטליים, תחנות אוטובוס ומסכי קניונים במרכז. שידור בלולאה של 60 שניות, 6 מפרסמים למסך.',
    '{{מרכז,תל אביב,גוש דן,שרון}}');
  perform demo.member(p_il, 'outdoor_owner', 'outdoor_installer', 'installer');

  for r in select * from (values
    {vals}
  ) as t(comp, code, name, type_key, city, address, lat, lng, facing, w, h, lit, slots, slot_s, hours, week, month, min_days, printf, install, cost, img) loop
    perform demo.act(case when r.comp = 'il' then 'outdoor_owner' else 'screens_owner' end);
    insert into public.outdoor_sites(org_id, code, name, type_key, city, address, lat, lng, facing, width_cm, height_cm, lit, slots, slot_seconds, hours,
      price_week, price_month, min_days, print_fee, install_fee, images, status, listed, monthly_cost, landowner, permit_until, description, created_by)
    values (case when r.comp = 'il' then p_il else v_ms end, r.code, r.name, r.type_key, r.city, r.address, r.lat, r.lng, r.facing, r.w, r.h, r.lit,
      r.slots, r.slot_s, r.hours, r.week, r.month, r.min_days, r.printf, r.install, r.img, 'active', true, r.cost,
      'בעל השטח (נתון פנימי)', current_date + 200 + (hashtext(r.code) % 300),
      'נתוני דוגמה לדמו. נתוני חשיפה יוצגו רק ממקור מאומת.', demo.uid(case when r.comp = 'il' then 'outdoor_owner' else 'screens_owner' end));
  end loop;

  -- a few sites managed but not offered on TUNNEL, one draft
  perform demo.act('outdoor_owner');
  update public.outdoor_sites set listed = false where org_id = p_il and code in ('HFA-006', 'BSH-004');
  update public.outdoor_sites set status = 'draft' where org_id = p_il and code = 'ETH-003';

  -- occupancy from outside TUNNEL (offline clients, annual contracts) and a maintenance block
  select array_agg(id) into v_ids from public.outdoor_sites where org_id = p_il and code in ('HFA-001', 'NZR-002', 'JLM-001', 'JLM-003', 'BSH-001', 'ASD-002');
  perform public.outdoor_add_booking(v_ids, d + 3, d + 30, 'manual', 'רשת שופרסל (חוזה טלפוני)', null);
  select array_agg(id) into v_ids from public.outdoor_sites where org_id = p_il and code in ('HFA-003', 'KRM-002');
  perform public.outdoor_add_booking(v_ids, d + 40, d + 75, 'hold', 'עיריית כרמיאל — שריון', 'ממתין לחתימה');
  select array_agg(id) into v_ids from public.outdoor_sites where org_id = p_il and code in ('AFL-002');
  perform public.outdoor_add_booking(v_ids, d, d + 6, 'maintenance', null, 'החלפת תאורה');
  perform demo.act('screens_owner');
  select array_agg(id) into v_ids from public.outdoor_sites where org_id = v_ms and code in ('TLV-001', 'TLV-002', 'RMG-001', 'TLV-004');
  perform public.outdoor_add_booking(v_ids, d + 1, d + 45, 'manual', 'בנק לאומי', null);
  perform public.outdoor_add_booking(v_ids, d + 1, d + 45, 'manual', 'סלקום', null);
  perform public.outdoor_add_booking(v_ids, d + 10, d + 45, 'manual', 'רמי לוי', null);
  select array_agg(id) into v_ids from public.outdoor_sites where org_id = v_ms and code in ('TLV-001', 'TLV-002');
  perform public.outdoor_add_booking(v_ids, d + 1, d + 45, 'manual', 'שטראוס', null);
  perform public.outdoor_add_booking(v_ids, d + 1, d + 45, 'manual', 'אל על', null);
  perform public.outdoor_add_booking(v_ids, d + 5, d + 45, 'manual', 'הוט', null);   -- 6/6: full

  -- the bakery's live campaign: started today, accepted, being installed by the field crew
  perform demo.act('business_customer');
  camp := public.submit_outdoor_campaign(p_bakery, 'פתיחת סניף חיפה — שלטי חוצות', 3500000, 'פתיחת סניף חדש בחיפה. הקובץ יישלח מהסטודיו.',
    jsonb_build_array(
      jsonb_build_object('site_id', (select id from public.outdoor_sites where org_id = p_il and code = 'HFA-002'), 'starts', d, 'ends', d + 27, 'print', true, 'install', true),
      jsonb_build_object('site_id', (select id from public.outdoor_sites where org_id = p_il and code = 'HFA-004'), 'starts', d, 'ends', d + 27, 'print', true, 'install', true),
      jsonb_build_object('site_id', (select id from public.outdoor_sites where org_id = p_il and code = 'NZR-001'), 'starts', d, 'ends', d + 27, 'print', true, 'install', true)));
  select id into o from public.orders where campaign_id = camp;
  perform demo.act('outdoor_owner');
  perform public.transition_order(o, 'accepted', null);
  perform public.transition_order(o, 'in_production', null);
  if to_regprocedure('public.start_order_work(uuid,text[],uuid)') is not null then
    perform public.start_order_work(o, array['שריון האתר', 'קבלת קובץ ובדיקה', 'הדפסה', 'התקנה — חיפה (2 שלטים)', 'התקנה — נצרת', 'צילום הוכחת פרסום'], demo.uid('outdoor_owner'));
    update public.tasks set assignee_id = demo.uid('outdoor_installer'), due_date = d + 1
     where project_id = (select id from public.projects where order_id = o) and (title like 'התקנה%' or title like 'צילום%');
    update public.tasks set status = 'done' where project_id = (select id from public.projects where order_id = o) and title in ('שריון האתר', 'קבלת קובץ ובדיקה', 'הדפסה');
  end if;
  insert into public.order_events(order_id, actor_id, note) values (o, demo.uid('outdoor_owner'), 'הקובץ התקבל ונשלח להדפסה. ההתקנה מתוכננת למחר בבוקר.');

  -- Dana's campaign across two companies: one accepted, one waiting for the screens company
  perform demo.act('customer');
  camp := public.submit_outdoor_campaign(p_dana, 'השקת הסטודיו — חיפה ותל אביב', 2500000, null,
    jsonb_build_array(
      jsonb_build_object('site_id', (select id from public.outdoor_sites where org_id = p_il and code = 'HFA-005'), 'starts', d + 14, 'ends', d + 27, 'print', true, 'install', true),
      jsonb_build_object('site_id', (select id from public.outdoor_sites where org_id = v_ms and code = 'TLV-003'), 'starts', d + 14, 'ends', d + 27),
      jsonb_build_object('site_id', (select id from public.outdoor_sites where org_id = v_ms and code = 'RMG-002'), 'starts', d + 14, 'ends', d + 27)));
  perform demo.act('outdoor_owner');
  perform public.transition_order((select id from public.orders where campaign_id = camp and vendor_org_id = p_il), 'accepted', null);

  -- faults for the field crew
  insert into public.outdoor_issues(org_id, site_id, kind, title, note, status, assignee_id, created_by) values
    (p_il, (select id from public.outdoor_sites where org_id = p_il and code = 'AFL-002'), 'lighting', 'תאורה לא עובדת בלילה', 'דווח על ידי נהג. לבדוק טיימר ונורות.', 'in_progress', demo.uid('outdoor_installer'), demo.uid('outdoor_owner')),
    (p_il, (select id from public.outdoor_sites where org_id = p_il and code = 'JLM-002'), 'damage', 'ויניל קרוע בפינה העליונה', null, 'open', demo.uid('outdoor_installer'), demo.uid('outdoor_owner')),
    (p_il, (select id from public.outdoor_sites where org_id = p_il and code = 'BSH-003'), 'permit', 'היתר מסתיים בעוד 60 יום', 'לחדש מול העירייה', 'open', null, demo.uid('outdoor_owner'));
end $$;
"""
(ROOT / "supabase/demo/03_outdoor.sql").write_text(sql)
print(len(rows), "sites")
