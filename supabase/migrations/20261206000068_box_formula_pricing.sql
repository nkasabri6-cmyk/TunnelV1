-- M68 — Box sizes and price formulas (8.4, 8.25).
-- * unit 'box': width × height × depth; the price unit is the box's unfolded surface 2(wh + wd + hd) in m².
-- * pricing.formula: the vendor writes the base amount as a formula (agorot) over qty, units, area, w, h, d and its own
--   number/yes-no options. The same language is evaluated in the browser (src/lib/domain/formula.ts) for the preview and
--   here for the price of record; it is parsed, never executed as SQL.

/** 8.25: the price-formula language of src/lib/domain/formula.ts — numbers, variables, + - * / ( ), min/max/ceil/floor/round.
    Parsed here (shunting-yard), never executed as SQL. Unknown names, bad syntax or division by zero raise 'formula'. */
create or replace function public.eval_price_formula(p_src text, p_vars jsonb)
returns numeric language plpgsql immutable set search_path = public as $$
declare
  toks text[]; t text; prev text := null; outq text[] := '{}'; ops text[] := '{}'; argc int[] := '{}';
  st numeric[] := '{}'; a numeric; b numeric; n int; top text; item text; k int; prec int; tp int;
  funcs text[] := array['min','max','ceil','floor','round'];
begin
  if p_src is null or char_length(p_src) > 300 then raise exception 'formula'; end if;
  select array_agg(m[1] order by ord) into toks from regexp_matches(p_src, '(\d+(?:\.\d+)?|[a-z_][a-z0-9_]*|[-+*/(),])', 'g') with ordinality as x(m, ord);
  if toks is null or array_to_string(toks, '') <> regexp_replace(p_src, '\s', '', 'g') then raise exception 'formula'; end if;
  foreach t in array toks loop
    if t ~ '^\d' then outq := outq || ('n:' || t);
    elsif t ~ '^[a-z_]' then
      if t = any(funcs) then ops := ops || ('f:' || t); argc := argc || 1;
      elsif p_vars ? t then outq := outq || ('v:' || t);
      else raise exception 'formula'; end if;
    elsif t = '(' then ops := ops || '('::text;
    elsif t = ',' then
      while cardinality(ops) > 0 and ops[cardinality(ops)] <> '(' loop outq := outq || ops[cardinality(ops)]; ops := ops[1:cardinality(ops)-1]; end loop;
      if cardinality(argc) = 0 then raise exception 'formula'; end if;
      argc[cardinality(argc)] := argc[cardinality(argc)] + 1;
    elsif t = ')' then
      while cardinality(ops) > 0 and ops[cardinality(ops)] <> '(' loop outq := outq || ops[cardinality(ops)]; ops := ops[1:cardinality(ops)-1]; end loop;
      if cardinality(ops) = 0 then raise exception 'formula'; end if;
      ops := ops[1:cardinality(ops)-1];
      if cardinality(ops) > 0 and ops[cardinality(ops)] like 'f:%' then
        outq := outq || (ops[cardinality(ops)] || ':' || argc[cardinality(argc)]); ops := ops[1:cardinality(ops)-1]; argc := argc[1:cardinality(argc)-1];
      end if;
    else -- operator
      if t = '-' and (prev is null or prev in ('+','-','*','/','(',',')) then ops := ops || 'u:neg'::text;
      else
        prec := case when t in ('+','-') then 1 else 2 end;
        while cardinality(ops) > 0 loop
          top := ops[cardinality(ops)];
          tp := case when top = 'u:neg' then 3 when top in ('o:*','o:/') then 2 when top in ('o:+','o:-') then 1 else 0 end;
          exit when tp < prec or tp = 0;
          outq := outq || top; ops := ops[1:cardinality(ops)-1];
        end loop;
        ops := ops || ('o:' || t);
      end if;
    end if;
    prev := t;
  end loop;
  while cardinality(ops) > 0 loop
    if ops[cardinality(ops)] = '(' or ops[cardinality(ops)] like 'f:%' then raise exception 'formula'; end if;
    outq := outq || ops[cardinality(ops)]; ops := ops[1:cardinality(ops)-1];
  end loop;
  foreach item in array outq loop
    if item like 'n:%' then st := st || substr(item, 3)::numeric;
    elsif item like 'v:%' then st := st || (p_vars->>substr(item, 3))::numeric;
    elsif item = 'u:neg' then
      if cardinality(st) < 1 then raise exception 'formula'; end if; st[cardinality(st)] := -st[cardinality(st)];
    elsif item like 'o:%' then
      if cardinality(st) < 2 then raise exception 'formula'; end if;
      b := st[cardinality(st)]; a := st[cardinality(st)-1]; st := st[1:cardinality(st)-2];
      if item = 'o:/' and b = 0 then raise exception 'formula'; end if;
      st := st || case item when 'o:+' then a + b when 'o:-' then a - b when 'o:*' then a * b else a / b end;
    else -- f:name:argc
      n := split_part(item, ':', 3)::int;
      if cardinality(st) < n or n < 1 then raise exception 'formula'; end if;
      if split_part(item, ':', 2) in ('ceil','floor','round') and n <> 1 then raise exception 'formula'; end if;
      a := case split_part(item, ':', 2)
        when 'min' then (select min(x) from unnest(st[cardinality(st)-n+1:cardinality(st)]) x)
        when 'max' then (select max(x) from unnest(st[cardinality(st)-n+1:cardinality(st)]) x)
        when 'ceil' then ceil(st[cardinality(st)]) when 'floor' then floor(st[cardinality(st)])
        else round(st[cardinality(st)]) end;
      st := st[1:cardinality(st)-n] || a;
    end if;
  end loop;
  if cardinality(st) <> 1 or st[1] is null then raise exception 'formula'; end if;
  return st[1];
end $$;

CREATE OR REPLACE FUNCTION public.validate_offering_config(c jsonb)
 RETURNS text[]
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
declare e text[] := '{}'; p jsonb; o jsonb; ch jsonb; keys text[] := '{}'; k text; t jsonb;
begin
  if c is null or jsonb_typeof(c) is distinct from 'object' then return array['config']; end if;
  if octet_length(c::text) > 64000 then return array['config_too_large']; end if;
  p := c->'pricing';
  if p is null or jsonb_typeof(p) is distinct from 'object' then return array['pricing']; end if;
  if coalesce(p->>'mode','') not in ('fixed','configurable','quote') then e := array_append(e, ('pricing.mode')::text); end if;
  if coalesce(p->>'unit','piece') not in ('piece','sqm','lm','box') then e := array_append(e, ('pricing.unit')::text); end if;
  if jsonb_typeof(p->'quantity') is distinct from 'object'
     or jsonb_typeof(p->'quantity'->'min') is distinct from 'number' or jsonb_typeof(p->'quantity'->'max') is distinct from 'number'
     or (p->'quantity'->>'min')::numeric < 1
     or (p->'quantity'->>'max')::numeric < (p->'quantity'->>'min')::numeric
     or coalesce((p->'quantity'->>'step')::numeric, 1) < 1 then
    e := array_append(e, ('pricing.quantity')::text);
  end if;
  if coalesce(p->>'unit','piece') in ('sqm','lm','box') and jsonb_typeof(p->'dimensions') is distinct from 'object' then e := array_append(e, ('pricing.dimensions')::text); end if;
  if p->>'unit' = 'box' and (jsonb_typeof(p->'dimensions'->'min_d') is distinct from 'number' or jsonb_typeof(p->'dimensions'->'max_d') is distinct from 'number'
     or (p->'dimensions'->>'max_d')::numeric < (p->'dimensions'->>'min_d')::numeric) then e := array_append(e, ('pricing.dimensions')::text); end if;
  if p ? 'formula' then
    if jsonb_typeof(p->'formula') is distinct from 'string' or char_length(p->>'formula') not between 1 and 300 then e := array_append(e, ('pricing.formula')::text);
    else
      -- every variable the engine provides, plus each number/boolean option, set to a neutral test value
      begin
        perform public.eval_price_formula(p->>'formula', jsonb_build_object('qty', 1.37, 'units', 1.37, 'area', 1.37, 'w', 1.37, 'h', 1.37, 'd', 1.37)
          || coalesce((select jsonb_object_agg(x->>'key', 1.37) from jsonb_array_elements(case when jsonb_typeof(c->'options') = 'array' then c->'options' else '[]' end) x
                        where x->>'type' in ('number', 'boolean') and x->>'key' ~ '^[a-z0-9_]{1,40}$'), '{}'));
      exception when others then e := array_append(e, ('pricing.formula')::text);
      end;
    end if;
  end if;
  if p ? 'tiers' then
    if jsonb_typeof(p->'tiers') is distinct from 'array' then e := array_append(e, ('pricing.tiers')::text);
    else
      for t in select * from jsonb_array_elements(p->'tiers') loop
        if jsonb_typeof(t->'min_qty') is distinct from 'number' or jsonb_typeof(t->'unit_price') is distinct from 'number'
           or (t->>'unit_price')::numeric < 0 or (t->>'min_qty')::numeric <= 0 then e := array_append(e, ('pricing.tiers')::text); exit; end if;
      end loop;
    end if;
  end if;
  if p->>'mode' in ('fixed','configurable') and not (p ? 'base_price') and not (p ? 'formula')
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
end; $function$;

CREATE OR REPLACE FUNCTION public.compute_price(c jsonb, sel jsonb, base_lead integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
declare
  p jsonb := c->'pricing'; chosen jsonb := coalesce(sel->'options', '{}'); e text[] := '{}';
  qty numeric; measure numeric := 1; w numeric; h numeric; dp numeric; base numeric; fv jsonb; units numeric; unit_price numeric;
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
    dp := case when jsonb_typeof(sel->'depth') = 'number' then (sel->>'depth')::numeric end;
    if p->>'unit' in ('sqm', 'box') and (h is null or h < (p->'dimensions'->>'min_h')::numeric or h > (p->'dimensions'->>'max_h')::numeric) then e := array_append(e, ('height')::text); end if;
    if p->>'unit' = 'box' and (dp is null or dp < (p->'dimensions'->>'min_d')::numeric or dp > (p->'dimensions'->>'max_d')::numeric) then e := array_append(e, ('depth')::text); end if;
    measure := case when p->>'unit' = 'sqm' then coalesce(w, 0) * coalesce(h, 0) / 10000
                    when p->>'unit' = 'box' then 2 * (coalesce(w, 0) * coalesce(h, 0) + coalesce(w, 0) * coalesce(dp, 0) + coalesce(h, 0) * coalesce(dp, 0)) / 10000
                    else coalesce(w, 0) / 100 end;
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
  if p ? 'formula' then
    fv := jsonb_build_object('qty', qty, 'units', units, 'area', measure, 'w', case when coalesce(p->>'unit','piece') = 'piece' then 0 else coalesce(w, 0) end,
                             'h', coalesce(h, 0), 'd', coalesce(dp, 0))
       || coalesce((select jsonb_object_agg(x->>'key', case when x->>'type' = 'number' then coalesce(case when jsonb_typeof(chosen->(x->>'key')) = 'number' then (chosen->>(x->>'key'))::numeric end, 0)
                                                           else case when chosen->(x->>'key') = 'true'::jsonb then 1 else 0 end end)
                    from jsonb_array_elements(coalesce(c->'options', '[]')) x where x->>'type' in ('number', 'boolean')), '{}');
    begin base := public.eval_price_formula(p->>'formula', fv);
    exception when others then return jsonb_build_object('ok', false, 'errors', jsonb_build_array('formula')); end;
    if base < 0 then return jsonb_build_object('ok', false, 'errors', jsonb_build_array('formula')); end if;
    unit_price := case when units <> 0 then base / units else base end;
  else
  -- highest tier reached; below the first tier, the first tier's price applies (min_total protects the vendor)
  select t into tier from jsonb_array_elements(coalesce(p->'tiers', '[]')) t
   order by ((t->>'min_qty')::numeric <= units) desc,
            case when (t->>'min_qty')::numeric <= units then -(t->>'min_qty')::numeric else (t->>'min_qty')::numeric end
   limit 1;
  if tier is not null then unit_price := (tier->>'unit_price')::numeric;
  elsif p ? 'base_price' then unit_price := (p->>'base_price')::numeric;
  else return jsonb_build_object('ok', false, 'errors', jsonb_build_array('no_price')); end if;
  base := units * unit_price;
  end if;

  lines := jsonb_build_array(jsonb_build_object('key', 'base', 'amount', base));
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
end; $function$;

select public.mfa_gate_all();
