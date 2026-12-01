-- Offering (product/service) engine + pricing engine + public vendor pages.
-- compute_price() is the source of truth for every price; src/lib/domain/pricing.ts mirrors it and
-- both are tested against tests/pricing-fixtures.json.

alter table public.organizations add column if not exists vat_exempt boolean not null default false;

create type public.offering_kind as enum ('physical', 'digital', 'custom', 'service', 'package', 'subscription');
create type public.offering_status as enum ('draft', 'published', 'archived');

-- ---------------------------------------------------------------------------
-- Structural validation of an offering config (immutable → usable in a CHECK constraint)
-- ---------------------------------------------------------------------------
create or replace function public.validate_offering_config(c jsonb)
returns text[] language plpgsql immutable set search_path = public as $$
declare e text[] := '{}'; p jsonb; o jsonb; ch jsonb; keys text[] := '{}'; k text; t jsonb;
begin
  if c is null or jsonb_typeof(c) is distinct from 'object' then return array['config']; end if;
  if octet_length(c::text) > 64000 then return array['config_too_large']; end if;
  p := c->'pricing';
  if p is null or jsonb_typeof(p) is distinct from 'object' then return array['pricing']; end if;
  if coalesce(p->>'mode','') not in ('fixed','configurable','quote') then e := array_append(e, ('pricing.mode')::text); end if;
  if coalesce(p->>'unit','piece') not in ('piece','sqm','lm') then e := array_append(e, ('pricing.unit')::text); end if;
  if jsonb_typeof(p->'quantity') is distinct from 'object'
     or jsonb_typeof(p->'quantity'->'min') is distinct from 'number' or jsonb_typeof(p->'quantity'->'max') is distinct from 'number'
     or (p->'quantity'->>'min')::numeric < 1
     or (p->'quantity'->>'max')::numeric < (p->'quantity'->>'min')::numeric
     or coalesce((p->'quantity'->>'step')::numeric, 1) < 1 then
    e := array_append(e, ('pricing.quantity')::text);
  end if;
  if coalesce(p->>'unit','piece') in ('sqm','lm') and jsonb_typeof(p->'dimensions') is distinct from 'object' then e := array_append(e, ('pricing.dimensions')::text); end if;
  if p ? 'tiers' then
    if jsonb_typeof(p->'tiers') is distinct from 'array' then e := array_append(e, ('pricing.tiers')::text);
    else
      for t in select * from jsonb_array_elements(p->'tiers') loop
        if jsonb_typeof(t->'min_qty') is distinct from 'number' or jsonb_typeof(t->'unit_price') is distinct from 'number'
           or (t->>'unit_price')::numeric < 0 or (t->>'min_qty')::numeric <= 0 then e := array_append(e, ('pricing.tiers')::text); exit; end if;
      end loop;
    end if;
  end if;
  if p->>'mode' in ('fixed','configurable') and not (p ? 'base_price')
     and (jsonb_typeof(p->'tiers') is distinct from 'array' or jsonb_array_length(p->'tiers') = 0) then
    e := array_append(e, ('pricing.price_missing')::text);
  end if;
  if c ? 'options' then
    if jsonb_typeof(c->'options') is distinct from 'array' or jsonb_array_length(c->'options') > 30 then return array_append(e, 'options'); end if;
    for o in select * from jsonb_array_elements(c->'options') loop
      k := o->>'key';
      if k is null or k !~ '^[a-z0-9_]{1,40}$' or k = any(keys) then e := array_append(e, ('options.key')::text); continue; end if;
      keys := keys || k;
      if jsonb_typeof(o->'label') is distinct from 'object' or coalesce(o->'label'->>'he','') = '' then e := array_append(e, (('options.' || k || '.label'))::text); end if;
      if o->>'type' = 'select' then
        if jsonb_typeof(o->'choices') is distinct from 'array' or jsonb_array_length(o->'choices') = 0 then e := array_append(e, (('options.' || k || '.choices'))::text);
        else
          for ch in select * from jsonb_array_elements(o->'choices') loop
            if coalesce(ch->>'value','') !~ '^[a-z0-9_-]{1,40}$' then e := array_append(e, (('options.' || k || '.choices'))::text); exit; end if;
          end loop;
        end if;
      elsif o->>'type' = 'number' then
        if jsonb_typeof(o->'min') is distinct from 'number' or jsonb_typeof(o->'max') is distinct from 'number' or (o->>'max')::numeric < (o->>'min')::numeric then
          e := array_append(e, (('options.' || k || '.range'))::text);
        end if;
      elsif coalesce(o->>'type','') is distinct from 'boolean' then
        e := array_append(e, (('options.' || k || '.type'))::text);
      end if;
    end loop;
  end if;
  return e;
end; $$;

-- ---------------------------------------------------------------------------
-- Pricing engine
-- ---------------------------------------------------------------------------
create or replace function public.apply_price_effect(eff jsonb, units numeric, val numeric, inout lines jsonb, inout pct numeric, k text)
language plpgsql immutable set search_path = public as $$
declare amt numeric;
begin
  if eff is null or jsonb_typeof(eff) is distinct from 'object' then return; end if;
  amt := (eff->>'amount')::numeric;
  case eff->>'mode'
    when 'per_unit' then lines := lines || jsonb_build_object('key', k, 'amount', amt * units);
    when 'fixed' then lines := lines || jsonb_build_object('key', k, 'amount', amt);
    when 'percent' then pct := pct + amt;
    when 'per_unit_per_value' then lines := lines || jsonb_build_object('key', k, 'amount', amt * val * units);
    when 'fixed_per_value' then lines := lines || jsonb_build_object('key', k, 'amount', amt * val);
    else null;
  end case;
end; $$;

create or replace function public.compute_price(c jsonb, sel jsonb, base_lead int default 0)
returns jsonb language plpgsql immutable set search_path = public as $$
declare
  p jsonb := c->'pricing'; chosen jsonb := coalesce(sel->'options', '{}'); e text[] := '{}';
  qty numeric; measure numeric := 1; w numeric; h numeric; units numeric; unit_price numeric;
  o jsonb; v jsonb; ch jsonb; r jsonb; fk text; n numeric; tier jsonb;
  lines jsonb := '[]'; pct numeric := 0; lead int := coalesce(base_lead, 0); subtotal numeric; total numeric; min_total numeric;
  qmin numeric; qmax numeric; qstep numeric;
begin
  if cardinality(public.validate_offering_config(c)) > 0 then return jsonb_build_object('ok', false, 'errors', jsonb_build_array('config')); end if;
  if p->>'mode' = 'quote' then return jsonb_build_object('ok', false, 'errors', jsonb_build_array('quote_required')); end if;

  qmin := (p->'quantity'->>'min')::numeric; qmax := (p->'quantity'->>'max')::numeric; qstep := coalesce((p->'quantity'->>'step')::numeric, 1);
  qty := case when jsonb_typeof(sel->'quantity') = 'number' then (sel->>'quantity')::numeric when sel ? 'quantity' then null else qmin end;
  if qty is null or qty <> trunc(qty) or qty < qmin or qty > qmax or mod(qty - qmin, qstep) <> 0 then e := array_append(e, ('quantity')::text); end if;

  if coalesce(p->>'unit','piece') <> 'piece' then
    w := case when jsonb_typeof(sel->'width') = 'number' then (sel->>'width')::numeric end;
    h := case when jsonb_typeof(sel->'height') = 'number' then (sel->>'height')::numeric end;
    if w is null or w < (p->'dimensions'->>'min_w')::numeric or w > (p->'dimensions'->>'max_w')::numeric then e := array_append(e, ('width')::text); end if;
    if p->>'unit' = 'sqm' and (h is null or h < (p->'dimensions'->>'min_h')::numeric or h > (p->'dimensions'->>'max_h')::numeric) then e := array_append(e, ('height')::text); end if;
    measure := case when p->>'unit' = 'sqm' then coalesce(w, 0) * coalesce(h, 0) / 10000 else coalesce(w, 0) / 100 end;
  end if;

  for o in select * from jsonb_array_elements(coalesce(c->'options', '[]')) loop
    v := chosen->(o->>'key');
    if o->>'type' = 'select' then
      if v is null or v = '""'::jsonb then
        if coalesce((o->>'required')::boolean, true) then e := array_append(e, (('option:' || (o->>'key')))::text); end if;
      elsif not exists (select 1 from jsonb_array_elements(o->'choices') x where x->'value' = v) then
        e := array_append(e, (('option:' || (o->>'key')))::text);
      end if;
    elsif o->>'type' = 'number' then
      if v is null or v = '""'::jsonb then
        if coalesce((o->>'required')::boolean, true) then e := array_append(e, (('option:' || (o->>'key')))::text); end if;
      elsif jsonb_typeof(v) is distinct from 'number' then e := array_append(e, (('option:' || (o->>'key')))::text);
      else
        n := v::text::numeric;
        if n < (o->>'min')::numeric or n > (o->>'max')::numeric
           or mod(n - (o->>'min')::numeric, coalesce((o->>'step')::numeric, 1)) <> 0 then e := array_append(e, (('option:' || (o->>'key')))::text); end if;
      end if;
    elsif o->>'type' = 'boolean' and v is not null and jsonb_typeof(v) is distinct from 'boolean' then
      e := array_append(e, (('option:' || (o->>'key')))::text);
    end if;
  end loop;

  for r in select * from jsonb_array_elements(coalesce(c->'rules', '[]')) loop
    if not exists (select 1 from jsonb_each(r->'when') wk where chosen->wk.key is distinct from wk.value) then
      for fk in select jsonb_object_keys(r->'forbid') loop
        if chosen ? fk and (r->'forbid'->fk) @> jsonb_build_array(chosen->fk) then e := array_append(e, (('rule:' || fk))::text); end if;
      end loop;
    end if;
  end loop;

  if cardinality(e) > 0 then
    return jsonb_build_object('ok', false, 'errors', (select jsonb_agg(distinct x) from unnest(e) x));
  end if;

  units := qty * measure;
  -- highest tier reached; below the first tier, the first tier's price applies (min_total protects the vendor)
  select t into tier from jsonb_array_elements(coalesce(p->'tiers', '[]')) t
   order by ((t->>'min_qty')::numeric <= units) desc,
            case when (t->>'min_qty')::numeric <= units then -(t->>'min_qty')::numeric else (t->>'min_qty')::numeric end
   limit 1;
  if tier is not null then unit_price := (tier->>'unit_price')::numeric;
  elsif p ? 'base_price' then unit_price := (p->>'base_price')::numeric;
  else return jsonb_build_object('ok', false, 'errors', jsonb_build_array('no_price')); end if;

  lines := jsonb_build_array(jsonb_build_object('key', 'base', 'amount', units * unit_price));
  if coalesce((p->>'setup_fee')::numeric, 0) <> 0 then
    lines := lines || jsonb_build_object('key', 'setup', 'amount', (p->>'setup_fee')::numeric);
  end if;

  for o in select * from jsonb_array_elements(coalesce(c->'options', '[]')) loop
    v := chosen->(o->>'key');
    if o->>'type' = 'select' and v is not null and v <> '""'::jsonb then
      select x into ch from jsonb_array_elements(o->'choices') x where x->'value' = v limit 1;
      select a.lines, a.pct into lines, pct from public.apply_price_effect(ch->'price', units, 1, lines, pct, 'option:' || (o->>'key')) a;
      lead := lead + coalesce((ch->>'lead_days')::int, 0);
    elsif o->>'type' = 'boolean' and v = 'true'::jsonb then
      select a.lines, a.pct into lines, pct from public.apply_price_effect(o->'price', units, 1, lines, pct, 'option:' || (o->>'key')) a;
      lead := lead + coalesce((o->>'lead_days')::int, 0);
    elsif o->>'type' = 'number' and v is not null and jsonb_typeof(v) = 'number' then
      select a.lines, a.pct into lines, pct from public.apply_price_effect(o->'price', units, v::text::numeric, lines, pct, 'option:' || (o->>'key')) a;
    end if;
  end loop;

  select sum((l->>'amount')::numeric) into subtotal from jsonb_array_elements(lines) l;
  if pct <> 0 then lines := lines || jsonb_build_object('key', 'percent', 'amount', subtotal * pct / 100); end if;
  select round(sum((l->>'amount')::numeric)) into total from jsonb_array_elements(lines) l;
  min_total := coalesce((p->>'min_total')::numeric, 0);
  if total < min_total then
    lines := lines || jsonb_build_object('key', 'min_total', 'amount', min_total - total);
    total := min_total;
  end if;
  return jsonb_build_object('ok', true, 'total', total, 'lines', lines, 'units', units, 'unit_price', unit_price,
                            'lead_days', greatest(1, lead));
end; $$;

-- ---------------------------------------------------------------------------
-- Offerings
-- ---------------------------------------------------------------------------
create table public.offerings (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  category_id uuid not null references public.categories(id),
  kind public.offering_kind not null default 'custom',
  status public.offering_status not null default 'draft',
  slug citext not null check (slug ~ '^[a-z0-9](?:[a-z0-9-]{0,78}[a-z0-9])?$'),
  title text not null check (char_length(title) between 2 and 140),
  summary text check (summary is null or char_length(summary) <= 300),
  description text check (description is null or char_length(description) <= 8000),
  content_locale public.app_locale not null default 'he',
  translations jsonb not null default '{}' check (jsonb_typeof(translations) = 'object'),
  config jsonb not null check (cardinality(public.validate_offering_config(config)) = 0),
  lead_time_days int not null default 3 check (lead_time_days between 1 and 365),
  fulfillment jsonb not null default '{"pickup": true, "shipping": false, "digital": false}',
  shipping_fee int not null default 0 check (shipping_fee between 0 and 10000000),
  stock int check (stock is null or stock >= 0),
  price_from int,
  cover_path text,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz,
  unique (org_id, slug)
);
create index offerings_category_idx on public.offerings(category_id, status);
create index offerings_org_idx on public.offerings(org_id, status);
create trigger offerings_touch before update on public.offerings for each row execute function public.touch_updated_at();

create or replace function public.is_public_vendor(p_org uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.organizations o where o.id = p_org and o.vendor_status = 'approved' and o.status = 'active');
$$;

-- Default selection: minimum quantity, first choice of every required select, minimum of number options.
create or replace function public.default_selection(c jsonb)
returns jsonb language sql immutable set search_path = public as $$
  select jsonb_build_object(
    'quantity', c->'pricing'->'quantity'->'min',
    'width', c->'pricing'->'dimensions'->'min_w',
    'height', c->'pricing'->'dimensions'->'min_h',
    'options', coalesce((
      select jsonb_object_agg(o->>'key', case when o->>'type' = 'select' then o->'choices'->0->'value' else o->'min' end)
      from jsonb_array_elements(coalesce(c->'options', '[]')) o
      where (o->>'type' = 'select' and coalesce((o->>'required')::boolean, true))
         or (o->>'type' = 'number' and coalesce((o->>'required')::boolean, true))
    ), '{}'));
$$;

create or replace function public.offerings_before_write()
returns trigger language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin
  if new.status = 'published' and (tg_op = 'INSERT' or old.status is distinct from 'published') then
    if not public.is_public_vendor(new.org_id) then raise exception 'only approved vendors can publish'; end if;
    new.published_at := now();
  end if;
  r := public.compute_price(new.config, public.default_selection(new.config), new.lead_time_days);
  new.price_from := case when (r->>'ok')::boolean then (r->>'total')::int end;
  return new;
end; $$;
create trigger offerings_guard before insert or update on public.offerings for each row execute function public.offerings_before_write();

alter table public.offerings enable row level security;
create policy offerings_public_read on public.offerings for select to anon, authenticated
  using (status = 'published' and public.is_public_vendor(org_id));
create policy offerings_member_read on public.offerings for select to authenticated
  using (public.is_org_member(org_id));
create policy offerings_insert on public.offerings for insert to authenticated
  with check (public.has_org_permission(org_id, 'catalog.manage') and created_by = auth.uid());
create policy offerings_update on public.offerings for update to authenticated
  using (public.has_org_permission(org_id, 'catalog.manage'))
  with check (public.has_org_permission(org_id, 'catalog.manage'));
create policy offerings_delete on public.offerings for delete to authenticated
  using (public.has_org_permission(org_id, 'catalog.manage') and status = 'draft');

-- ---------------------------------------------------------------------------
-- Public vendor pages (section 11)
-- ---------------------------------------------------------------------------
create table public.vendor_pages (
  org_id uuid primary key references public.organizations(id) on delete cascade,
  tagline text check (tagline is null or char_length(tagline) <= 140),
  about text check (about is null or char_length(about) <= 4000),
  service_areas text[] not null default '{}',
  website text,
  socials jsonb not null default '{}',
  logo_path text,
  cover_path text,
  updated_at timestamptz not null default now()
);
create trigger vendor_pages_touch before update on public.vendor_pages for each row execute function public.touch_updated_at();
alter table public.vendor_pages enable row level security;
create policy vendor_pages_public on public.vendor_pages for select to anon, authenticated using (public.is_public_vendor(org_id));
create policy vendor_pages_member on public.vendor_pages for select to authenticated using (public.is_org_member(org_id));
create policy vendor_pages_write on public.vendor_pages for update to authenticated
  using (public.has_org_permission(org_id, 'vendor.manage')) with check (public.has_org_permission(org_id, 'vendor.manage'));

-- Approval now also sets VAT status and opens the public page.
create or replace function public.review_vendor_application(p_app uuid, p_decision public.vendor_status, p_note text)
returns public.vendor_applications language plpgsql security definer set search_path = public as $$
declare v_app public.vendor_applications;
begin
  if not public.is_platform_staff(array['admin','support']::public.platform_role[]) then raise exception 'forbidden'; end if;
  if p_decision not in ('approved','rejected','needs_info','suspended') then raise exception 'invalid decision'; end if;
  if p_decision in ('rejected','needs_info') and coalesce(trim(p_note),'') = '' then
    raise exception 'a note is required for this decision';
  end if;
  update public.vendor_applications
     set status = p_decision, reviewer_id = auth.uid(), review_note = p_note, reviewed_at = now()
   where id = p_app returning * into v_app;
  if v_app.id is null then raise exception 'application not found'; end if;
  update public.organizations set vendor_status = p_decision,
         vat_exempt = case when p_decision = 'approved' then v_app.legal_entity = 'exempt_dealer' else vat_exempt end,
         business_types = case when p_decision = 'approved'
           then (select array_agg(distinct t) from unnest(business_types || v_app.business_types) t)
           else business_types end
   where id = v_app.org_id;
  if p_decision = 'approved' then
    insert into public.vendor_pages(org_id, about, service_areas, website, socials)
    values (v_app.org_id, v_app.about, v_app.service_areas, v_app.website, v_app.socials)
    on conflict (org_id) do nothing;
  end if;
  perform public.log_audit(v_app.org_id, 'vendor.review', 'vendor_application', v_app.id::text,
    jsonb_build_object('decision', p_decision, 'note', p_note));
  return v_app;
end; $$;

-- ---------------------------------------------------------------------------
-- Public read API (only published offerings of approved, active vendors)
-- ---------------------------------------------------------------------------
create or replace function public.public_listings(p_category uuid default null, p_vendor uuid default null, p_limit int default 60)
returns table(id uuid, slug citext, title text, summary text, translations jsonb, content_locale public.app_locale, kind public.offering_kind,
              price_from int, pricing_mode text, lead_time_days int, cover_path text, category_id uuid,
              vendor_id uuid, vendor_slug citext, vendor_name text, vat_exempt boolean)
language sql stable security definer set search_path = public as $$
  select f.id, f.slug, f.title, f.summary, f.translations, f.content_locale, f.kind, f.price_from, f.config->'pricing'->>'mode',
         f.lead_time_days, f.cover_path, f.category_id, o.id, o.slug, o.name, o.vat_exempt
  from public.offerings f join public.organizations o on o.id = f.org_id
  where f.status = 'published' and o.vendor_status = 'approved' and o.status = 'active'
    and (p_vendor is null or f.org_id = p_vendor)
    and (p_category is null or f.category_id = p_category
         or f.category_id in (select c.id from public.categories c where c.parent_id = p_category))
  order by f.published_at desc
  limit least(greatest(p_limit, 1), 200);
$$;

create or replace function public.public_vendor(p_slug text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', o.id, 'slug', o.slug, 'name', o.name, 'business_types', o.business_types,
         'vat_exempt', o.vat_exempt, 'logo_path', o.logo_url,
         'page', to_jsonb(vp) - 'org_id' - 'updated_at')
  from public.organizations o left join public.vendor_pages vp on vp.org_id = o.id
  where o.slug = lower(p_slug) and o.vendor_status = 'approved' and o.status = 'active';
$$;

create or replace function public.public_offering(p_vendor_slug text, p_slug text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('offering', to_jsonb(f) - 'created_by' - 'org_id',
                            'vendor', jsonb_build_object('id', o.id, 'slug', o.slug, 'name', o.name, 'vat_exempt', o.vat_exempt))
  from public.offerings f join public.organizations o on o.id = f.org_id
  where o.slug = lower(p_vendor_slug) and f.slug = lower(p_slug)
    and f.status = 'published' and o.vendor_status = 'approved' and o.status = 'active';
$$;

-- Server-side quote for one offering (used by cart/orders). Visible offerings only.
create or replace function public.price_offering(p_offering uuid, p_sel jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare f public.offerings; ex boolean; r jsonb;
begin
  select * into f from public.offerings where id = p_offering;
  if f.id is null or not ((f.status = 'published' and public.is_public_vendor(f.org_id)) or public.is_org_member(f.org_id)) then
    return jsonb_build_object('ok', false, 'errors', jsonb_build_array('not_found'));
  end if;
  select vat_exempt into ex from public.organizations where id = f.org_id;
  r := public.compute_price(f.config, p_sel, f.lead_time_days);
  return r || jsonb_build_object('vat_exempt', ex);
end; $$;

do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('offerings_before_write','review_vendor_application','is_public_vendor',
      'public_listings','public_vendor','public_offering','price_offering','compute_price','apply_price_effect',
      'validate_offering_config','default_selection')
  loop execute format('revoke execute on function %s from public, anon, authenticated', f); end loop;
end $$;
grant execute on function public.is_public_vendor(uuid) to anon, authenticated;
grant execute on function public.validate_offering_config(jsonb) to anon, authenticated;
grant execute on function public.compute_price(jsonb, jsonb, int) to anon, authenticated;
grant execute on function public.apply_price_effect(jsonb, numeric, numeric, jsonb, numeric, text) to anon, authenticated;
grant execute on function public.default_selection(jsonb) to anon, authenticated;
grant execute on function public.public_listings(uuid, uuid, int) to anon, authenticated;
grant execute on function public.public_vendor(text) to anon, authenticated;
grant execute on function public.public_offering(text, text) to anon, authenticated;
grant execute on function public.price_offering(uuid, jsonb) to anon, authenticated;
grant execute on function public.review_vendor_application(uuid, public.vendor_status, text) to authenticated;
