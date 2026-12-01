-- Pricing: below the first quantity tier, use the first tier's price instead of failing with no_price.
-- (Also folded into 000007 for fresh installs; idempotent.)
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
revoke execute on function public.compute_price(jsonb, jsonb, int) from public;
grant execute on function public.compute_price(jsonb, jsonb, int) to anon, authenticated;
