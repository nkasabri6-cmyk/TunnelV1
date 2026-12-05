-- M62 — Attributes and filters per category (6.1, 6.19).
-- The filters of a category come from what its published products really offer: every selectable option
-- (paper, size, material, finish…) and its choices, with how many products offer each one.

create or replace function public.public_category_facets(p_category uuid)
returns table(offering_id uuid, option_key text, option_label jsonb, choice_value text, choice_label jsonb)
language sql stable security definer set search_path = public as $$
  select f.id, o->>'key', o->'label', c->>'value', c->'label'
    from public.offerings f
    join public.organizations g on g.id = f.org_id
    cross join lateral jsonb_array_elements(coalesce(f.config->'options', '[]'::jsonb)) o
    cross join lateral jsonb_array_elements(coalesce(o->'choices', '[]'::jsonb)) c
   where f.status = 'published' and g.vendor_status = 'approved' and g.status = 'active'
     and o->>'type' = 'select'
     and (f.category_id = p_category or f.category_id in (select x.id from public.categories x where x.parent_id = p_category))
   limit 5000
$$;
revoke execute on function public.public_category_facets(uuid) from public;
grant execute on function public.public_category_facets(uuid) to anon, authenticated;

select public.mfa_gate_all();
notify pgrst, 'reload schema';
