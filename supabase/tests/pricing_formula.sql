-- Price formulas (M68): the database evaluates the same small language as the browser, refuses everything else, and
-- won't save a product whose formula doesn't parse. Box sizes need a depth. Always rolls back.
do $$
declare bad text; n int := 0; checks int := 0; cfg jsonb;
begin
  if public.eval_price_formula('2*(w*h + w*d) / 100 + max(qty, 10) * -3 + round(2.5)', '{"w":10,"h":20,"d":5,"qty":4}') <> -22
     or public.eval_price_formula('floor(7/2) + round(-2.5)', '{}') <> 0 then raise exception 'FAIL evaluation'; end if;
  checks := checks + 1;
  foreach bad in array array['qty;drop table x', 'pg_sleep(1)', 'unknown + 1', '1/0', '(1+2', '1+', 'min()', 'ceil(1,2)', '1 2', 'a.b', 'qty^2', '''x''', repeat('1', 301)] loop
    begin perform public.eval_price_formula(bad, '{"qty":1}'); raise exception 'FAIL accepted: %', bad;
    exception when others then if sqlerrm like 'FAIL%' then raise; end if; n := n + 1; end;
  end loop;
  if n <> 13 then raise exception 'FAIL refusals %', n; end if; checks := checks + 1;
  cfg := '{"pricing":{"mode":"configurable","unit":"piece","formula":"qty / (pages - pages)","quantity":{"min":1,"max":10}},"options":[{"key":"pages","type":"number","min":4,"max":8,"label":{"he":"x"}}]}';
  if not ('pricing.formula' = any(public.validate_offering_config(cfg))) then raise exception 'FAIL bad formula saved'; end if;
  cfg := jsonb_set(cfg, '{pricing,formula}', '"qty * pages * 10"');
  if cardinality(public.validate_offering_config(cfg)) <> 0 then raise exception 'FAIL good formula refused: %', public.validate_offering_config(cfg); end if;
  if (public.compute_price(cfg, '{"quantity":3,"options":{"pages":8}}', 1)->>'total')::int <> 240 then raise exception 'FAIL formula price'; end if;
  checks := checks + 1;
  cfg := '{"pricing":{"mode":"configurable","unit":"box","tiers":[{"min_qty":1,"unit_price":100}],"quantity":{"min":1,"max":10},"dimensions":{"min_w":1,"max_w":9,"min_h":1,"max_h":9}},"options":[]}';
  if not ('pricing.dimensions' = any(public.validate_offering_config(cfg))) then raise exception 'FAIL box without depth range'; end if;
  checks := checks + 1;
  raise exception 'PRICING FORMULA TESTS PASSED (% checks)', checks;
end $$;
