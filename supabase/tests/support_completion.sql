-- Support completion (M50): the opener or an agent escalates once with a reason (urgent, thread note, logged); others
-- can't; rating only by the opener, only after resolution, once, 1–5; no direct updates; managers see quality.
-- Always rolls back.
do $$
declare
  u_c uuid := gen_random_uuid(); u_x uuid := gen_random_uuid(); u_s uuid := gen_random_uuid();
  org_c uuid; org_x uuid; tk uuid; ok boolean; q jsonb; checks int := 0;
begin
  update public.feature_flags set enabled = true where key = 'auth.signup_open';
  insert into auth.users(id, email, aud, role, raw_user_meta_data, instance_id) values
    (u_c, 'sc-c@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_x, 'sc-x@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_s, 'sc-s@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000');
  update public.profiles set platform_role = 'support' where id = u_s;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_c, 'role', 'authenticated')::text, true);
  select (public.create_organization('Client SC', 'client-sc', '{customer}')).id into org_c;
  tk := public.open_ticket(org_c, 'account', 'Cannot add a teammate', 'The invite link fails', null);

  -- rating before resolution is refused
  begin perform public.rate_ticket(tk, 5, null); ok := false; exception when others then ok := sqlerrm = 'not resolved'; end;
  if not ok then raise exception 'FAIL rate before resolved'; end if;
  -- a stranger can't escalate; direct update refused
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  select (public.create_organization('Other SC', 'other-sc', '{customer}')).id into org_x;
  begin perform public.escalate_ticket(tk, 'Nobody answers'); ok := false; exception when others then ok := sqlerrm = 'forbidden'; end;
  if not ok then raise exception 'FAIL stranger escalates'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_c, 'role', 'authenticated')::text, true);
  update public.support_tickets set rating = 5 where id = tk;
  if (select rating from public.support_tickets where id = tk) is not null then raise exception 'FAIL direct update'; end if;
  checks := checks + 3;

  -- the opener escalates: urgent, note in the thread, once
  begin perform public.escalate_ticket(tk, 'x'); ok := false; exception when others then ok := sqlerrm = 'reason required'; end;
  if not ok then raise exception 'FAIL reason required'; end if;
  perform public.escalate_ticket(tk, 'Waiting two days with no answer');
  if (select priority::text from public.support_tickets where id = tk) <> 'urgent' or (select escalated_at from public.support_tickets where id = tk) is null then
    raise exception 'FAIL escalation'; end if;
  if not exists (select 1 from public.ticket_messages where ticket_id = tk and body like '⚑ Waiting two days%' and not internal) then raise exception 'FAIL thread note'; end if;
  begin perform public.escalate_ticket(tk, 'Again please'); ok := false; exception when others then ok := sqlerrm = 'already escalated'; end;
  if not ok then raise exception 'FAIL double escalation'; end if;
  checks := checks + 4;

  -- staff resolve; quality visible to staff only
  perform set_config('request.jwt.claims', json_build_object('sub', u_s, 'role', 'authenticated')::text, true);
  perform public.set_ticket_status(tk, 'resolved');
  q := public.support_quality(30);
  if (q->>'escalated_open')::int <> 0 then raise exception 'FAIL escalated open after resolve %', q; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_c, 'role', 'authenticated')::text, true);
  if public.support_quality(30) is not null then raise exception 'FAIL quality leaks'; end if;
  checks := checks + 2;

  -- rating: opener only, 1–5, once
  begin perform public.rate_ticket(tk, 6, null); ok := false; exception when others then ok := sqlerrm = 'invalid rating'; end;
  if not ok then raise exception 'FAIL rating range'; end if;
  perform public.rate_ticket(tk, 4, 'Solved after escalation');
  begin perform public.rate_ticket(tk, 5, null); ok := false; exception when others then ok := sqlerrm = 'already rated'; end;
  if not ok then raise exception 'FAIL rate twice'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_s, 'role', 'authenticated')::text, true);
  q := public.support_quality(30);
  if (q->>'rated')::int < 1 or (q->>'avg')::numeric is null then raise exception 'FAIL quality %', q; end if;
  begin perform public.rate_ticket(tk, 1, null); ok := false; exception when others then ok := sqlerrm = 'forbidden'; end;
  if not ok then raise exception 'FAIL staff rates'; end if;
  checks := checks + 4;

  execute 'reset role';
  raise exception 'SUPPORT COMPLETION TESTS PASSED (% checks)', checks;
end $$;
