-- Project milestones (M53): plan, done, bill (one open payment document with the amount + VAT), partial payment keeps
-- it billed, full payment marks it paid, removing a payment reverts, cancelled document frees it; billed amounts
-- locked; only project managers plan; the team sees; outsiders don't. Always rolls back.
do $$
declare
  u_o uuid := gen_random_uuid(); u_d uuid := gen_random_uuid(); u_x uuid := gen_random_uuid();
  org uuid; org_x uuid; role_designer uuid; tok text; cli uuid; prj uuid; m1 uuid; m2 uuid; doc uuid; pay uuid; n int; ok boolean; s jsonb; checks int := 0;
begin
  update public.feature_flags set enabled = true where key = 'auth.signup_open';
  insert into auth.users(id, email, aud, role, raw_user_meta_data, instance_id) values
    (u_o, 'o-ms@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_d, 'd-ms@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_x, 'x-ms@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  select (public.create_organization('Other X', 'other-x-ms', '{customer}')).id into org_x;
  perform set_config('request.jwt.claims', json_build_object('sub', u_o, 'role', 'authenticated')::text, true);
  select (public.create_organization('Studio M', 'studio-m-ms', '{graphic_designer}')).id into org;
  select id into role_designer from public.org_roles where org_id = org and key = 'designer';
  tok := (public.invite_member(org, 'd-ms@t.test', role_designer)).token;
  insert into public.contacts(org_id, kind, name, created_by) values (org, 'client', 'Cafe client', u_o) returning id into cli;
  insert into public.projects(org_id, title, client_id, created_by) values (org, 'Rebrand', cli, u_o) returning id into prj;
  perform set_config('request.jwt.claims', json_build_object('sub', u_d, 'role', 'authenticated', 'email', 'd-ms@t.test')::text, true);
  perform public.accept_invitation(tok);
  execute 'reset role';
  insert into public.project_members(project_id, user_id) values (prj, u_d);
  execute 'set local role authenticated';

  -- 1. the owner plans two milestones; the designer can't plan
  perform set_config('request.jwt.claims', json_build_object('sub', u_o, 'role', 'authenticated')::text, true);
  m1 := public.save_milestone(prj, null, 'Logo directions', current_date + 7, 300000);
  m2 := public.save_milestone(prj, null, 'Brand book', current_date + 21, 500000);
  perform set_config('request.jwt.claims', json_build_object('sub', u_d, 'role', 'authenticated')::text, true);
  begin perform public.save_milestone(prj, null, 'Extra', null, 1000); ok := false; exception when others then ok := sqlerrm = 'forbidden'; end;
  if not ok then raise exception 'FAIL designer plans'; end if;
  select count(*) into n from public.project_milestones where project_id = prj; if n <> 2 then raise exception 'FAIL team sees milestones %', n; end if;
  -- the designer on the project marks the work done
  perform public.set_milestone_done(m1, true);
  if (select status from public.project_milestones where id = m1) <> 'done' then raise exception 'FAIL done'; end if;
  checks := checks + 3;

  -- 2. billing: the designer can't; the owner bills → document with amount + VAT, client and project
  begin perform public.bill_milestone(m1); ok := false; exception when others then ok := sqlerrm = 'forbidden'; end;
  if not ok then raise exception 'FAIL designer bills'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_o, 'role', 'authenticated')::text, true);
  doc := public.bill_milestone(m1);
  if (select total from public.biz_documents where id = doc) <> 354000 or (select client_id from public.biz_documents where id = doc) <> cli
     or (select project_id from public.biz_documents where id = doc) <> prj or (select status::text from public.biz_documents where id = doc) <> 'sent' then
    raise exception 'FAIL billed document';
  end if;
  begin perform public.bill_milestone(m1); ok := false; exception when others then ok := sqlerrm = 'already billed'; end;
  if not ok then raise exception 'FAIL bill twice'; end if;
  begin perform public.save_milestone(prj, m1, 'Logo directions', null, 1); ok := false; exception when others then ok := sqlerrm = 'billed amount is locked'; end;
  if not ok then raise exception 'FAIL billed amount changed'; end if;
  begin perform public.delete_milestone(m1); ok := false; exception when others then ok := sqlerrm = 'billed milestone'; end;
  if not ok then raise exception 'FAIL billed deleted'; end if;
  checks := checks + 5;

  -- 3. payments: partial keeps it billed, full makes it paid, removing a payment reverts
  insert into public.doc_payments(org_id, document_id, amount, method) values (org, doc, 100000, 'bit');
  if (select status from public.project_milestones where id = m1) <> 'billed' then raise exception 'FAIL partial'; end if;
  insert into public.doc_payments(org_id, document_id, amount, method) values (org, doc, 254000, 'bank_transfer') returning id into pay;
  if (select status from public.project_milestones where id = m1) <> 'paid' then raise exception 'FAIL paid'; end if;
  s := public.milestones_summary(prj);
  if (s->>'paid')::int <> 300000 or (s->>'total')::int <> 800000 then raise exception 'FAIL summary %', s; end if;
  delete from public.doc_payments where id = pay;
  if (select status from public.project_milestones where id = m1) <> 'billed' then raise exception 'FAIL revert'; end if;
  checks := checks + 4;

  -- 4. a cancelled document frees the milestone to bill again; a planned one can be billed straight away
  update public.biz_documents set status = 'cancelled' where id = doc;
  if (select status from public.project_milestones where id = m1) <> 'done' or (select document_id from public.project_milestones where id = m1) is not null then
    raise exception 'FAIL cancel frees'; end if;
  perform public.bill_milestone(m2);
  if (select status from public.project_milestones where id = m2) <> 'billed' then raise exception 'FAIL bill planned'; end if;
  checks := checks + 2;

  -- 5. outsiders see nothing
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  select count(*) into n from public.project_milestones; if n <> 0 then raise exception 'FAIL leak'; end if;
  if public.milestones_summary(prj) is not null then raise exception 'FAIL summary leak'; end if;
  begin perform public.set_milestone_done(m2, false); ok := false; exception when others then ok := sqlerrm = 'forbidden'; end;
  if not ok then raise exception 'FAIL outsider changes'; end if;
  checks := checks + 3;

  execute 'reset role';
  raise exception 'MILESTONES TESTS PASSED (% checks)', checks;
end $$;
