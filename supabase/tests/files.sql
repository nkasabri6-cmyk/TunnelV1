-- Secure files: who may attach, who may see, proofs only from the vendor, folder confinement, removal. Always rolls back.
do $$
declare
  u_v uuid := gen_random_uuid(); u_b uuid := gen_random_uuid(); u_c uuid := gen_random_uuid(); u_d uuid := gen_random_uuid(); staff uuid := gen_random_uuid();
  org_v uuid; org_b uuid; org_c uuid; app uuid; ord uuid; ord_x uuid; prj uuid; f1 uuid; f2 uuid; cat uuid; tok text; role_designer uuid;
  ok boolean; checks int := 0; n int;
  p text;
begin
  update public.feature_flags set enabled = true where key = 'auth.signup_open';
  insert into auth.users(id, email, aud, role, raw_user_meta_data, instance_id) values
    (u_v, 'v-files@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_b, 'b-files@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_c, 'c-files@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_d, 'd-files@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (staff, 'staff-files@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000');
  update public.profiles set platform_role = 'admin' where id = staff;
  select id into cat from public.categories where slug = 'business-cards';
  execute 'set local role authenticated';

  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  select (public.create_organization('Print V', 'print-v-files', '{print_house}')).id into org_v;
  select id into app from public.submit_vendor_application(org_v, jsonb_build_object('legal_entity','licensed_dealer','legal_name','Print V','tax_id','123456782',
    'owner_name','Vee','contact_email','v@v.co','contact_phone','0501234567','business_types', jsonb_build_array('print_house'),
    'category_ids', jsonb_build_array(cat),'accept_terms', true));
  -- applicant attaches a document to the pending application
  p := org_v::text || '/' || gen_random_uuid()::text || '-licence.pdf';
  perform public.register_file(org_v, 'vendor_application', app, p, 'licence.pdf', 'application/pdf', 1000, 'document');
  perform set_config('request.jwt.claims', json_build_object('sub', staff, 'role', 'authenticated')::text, true);
  if (select count(*) from public.file_assets where entity_id = app) <> 1 then raise exception 'FAIL staff cannot see application document'; end if; checks := checks + 1;
  perform public.review_vendor_application(app, 'approved', null);
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  begin perform public.register_file(org_v, 'vendor_application', app, org_v::text || '/' || gen_random_uuid()::text || '-late.pdf', 'late.pdf', 'application/pdf', 10);
    ok := false; exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL attach to a decided application'; end if; checks := checks + 1;

  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  select (public.create_organization('Cafe B', 'cafe-b-files', '{customer}')).id into org_b;
  select id into role_designer from public.org_roles where org_id = org_b and key = 'designer';
  tok := (public.invite_member(org_b, 'd-files@t.test', role_designer)).token;
  perform set_config('request.jwt.claims', json_build_object('sub', u_c, 'role', 'authenticated')::text, true);
  select (public.create_organization('Other C', 'other-c-files', '{customer}')).id into org_c;
  perform set_config('request.jwt.claims', json_build_object('sub', u_d, 'role', 'authenticated', 'email', 'd-files@t.test')::text, true);
  perform public.accept_invitation(tok);

  execute 'reset role';
  insert into public.orders(buyer_org_id, buyer_user_id, vendor_org_id, status, fulfillment, subtotal, vat_exempt, vat, total, commission_bps, commission, lead_days)
  values (org_b, u_b, org_v, 'accepted', 'pickup', 100000, false, 18000, 118000, 1000, 10000, 3) returning id into ord;
  insert into public.orders(buyer_org_id, buyer_user_id, vendor_org_id, status, fulfillment, subtotal, vat_exempt, vat, total, commission_bps, commission, lead_days)
  values (org_b, u_b, org_v, 'declined', 'pickup', 100000, false, 18000, 118000, 1000, 10000, 3) returning id into ord_x;
  execute 'set local role authenticated';

  -- ---------------- order files
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  p := org_b::text || '/' || gen_random_uuid()::text || '-cards.pdf';
  f1 := public.register_file(org_b, 'order', ord, p, 'cards.pdf', 'application/pdf', 2048000, 'print_file');
  begin perform public.register_file(org_b, 'order', ord, org_b::text || '/' || gen_random_uuid()::text || '-proof.pdf', 'proof.pdf', 'application/pdf', 10, 'proof');
    ok := false; exception when others then ok := sqlerrm like '%only the vendor%'; end;
  if not ok then raise exception 'FAIL buyer attached a proof'; end if; checks := checks + 1;
  begin perform public.register_file(org_b, 'order', ord, org_v::text || '/' || gen_random_uuid()::text || '-x.pdf', 'x.pdf', 'application/pdf', 10);
    ok := false; exception when others then ok := sqlerrm like '%outside workspace folder%'; end;
  if not ok then raise exception 'FAIL path in another workspace folder'; end if; checks := checks + 1;
  begin perform public.register_file(org_b, 'order', ord, org_b::text || '/../' || org_v::text || '/x.pdf', 'x.pdf', 'application/pdf', 10);
    ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL path traversal accepted'; end if; checks := checks + 1;
  begin perform public.register_file(org_b, 'order', ord_x, org_b::text || '/' || gen_random_uuid()::text || '-y.pdf', 'y.pdf', 'application/pdf', 10);
    ok := false; exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL attach to declined order'; end if; checks := checks + 1;
  begin perform public.register_file(org_b, 'order', ord, org_b::text || '/' || gen_random_uuid()::text || '-big.pdf', 'big.pdf', 'application/pdf', 204857600);
    ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL file over 100 MB registered'; end if; checks := checks + 1;

  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);
  if (select count(*) from public.file_assets where entity_id = ord) <> 1 then raise exception 'FAIL vendor cannot see buyer print file'; end if; checks := checks + 1;
  f2 := public.register_file(org_v, 'order', ord, org_v::text || '/' || gen_random_uuid()::text || '-proof-v1.pdf', 'proof-v1.pdf', 'application/pdf', 5000, 'proof');
  if (select count(*) from public.order_events where order_id = ord and note like 'file:proof:%') <> 1 then raise exception 'FAIL proof not on timeline'; end if; checks := checks + 1;
  begin perform public.remove_file(f1); ok := false; exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL vendor removed buyer file'; end if; checks := checks + 1;
  -- proof approval: only the buyer decides; "changes" needs a note; only real proofs of this order
  begin perform public.decide_proof(ord, f2, 'approved'); ok := false; exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL vendor approved own proof'; end if; checks := checks + 1;
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  begin perform public.decide_proof(ord, f1, 'approved'); ok := false; exception when others then ok := sqlerrm like '%proof not found%'; end;
  if not ok then raise exception 'FAIL print file accepted as a proof'; end if; checks := checks + 1;
  begin perform public.decide_proof(ord, f2, 'changes', ' '); ok := false; exception when others then ok := sqlerrm like '%note is required%'; end;
  if not ok then raise exception 'FAIL changes without a note'; end if; checks := checks + 1;
  perform public.decide_proof(ord, f2, 'changes', 'להגדיל את הלוגו');
  perform public.decide_proof(ord, f2, 'approved');
  if (select count(*) from public.proof_decisions where order_id = ord) <> 2 then raise exception 'FAIL proof history'; end if;
  if (select count(*) from public.order_events where order_id = ord and note like 'proof:%') <> 2 then raise exception 'FAIL proof decisions not on timeline'; end if;
  checks := checks + 2;
  perform set_config('request.jwt.claims', json_build_object('sub', u_c, 'role', 'authenticated')::text, true);
  if (select count(*) from public.proof_decisions) <> 0 then raise exception 'FAIL outsider sees proof decisions'; end if; checks := checks + 1;
  perform set_config('request.jwt.claims', json_build_object('sub', u_v, 'role', 'authenticated')::text, true);

  perform set_config('request.jwt.claims', json_build_object('sub', u_c, 'role', 'authenticated')::text, true);
  if (select count(*) from public.file_assets where entity_id = ord) <> 0 then raise exception 'FAIL outsider sees order files'; end if; checks := checks + 1;
  begin perform public.register_file(org_c, 'order', ord, org_c::text || '/' || gen_random_uuid()::text || '-z.pdf', 'z.pdf', 'application/pdf', 10);
    ok := false; exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL outsider attached to order'; end if; checks := checks + 1;
  begin insert into public.file_assets(org_id, entity_type, entity_id, path, name, mime, size, uploaded_by)
    values (org_c, 'order', ord, org_c::text || '/' || gen_random_uuid()::text || '-d.pdf', 'd.pdf', 'application/pdf', 10, u_c); ok := false;
  exception when others then ok := true; end;
  if not ok then raise exception 'FAIL direct insert into file_assets'; end if; checks := checks + 1;

  -- the buyer's teammate without purchasing rights sees order files only if the order is visible to them
  perform set_config('request.jwt.claims', json_build_object('sub', u_d, 'role', 'authenticated')::text, true);
  select count(*) into n from public.file_assets where entity_id = ord;
  if n <> (select count(*) from public.orders where id = ord) * 2 then raise exception 'FAIL designer file visibility follows order visibility (% files)', n; end if; checks := checks + 1;

  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  perform public.remove_file(f1);
  if (select count(*) from public.file_assets where id = f1) <> 0 then raise exception 'FAIL removed file still listed'; end if; checks := checks + 1;

  -- ---------------- project files: only people who can see the project
  execute 'reset role';
  insert into public.projects(org_id, title, created_by) values (org_b, 'Spring', u_b) returning id into prj;
  execute 'set local role authenticated';
  perform public.register_file(org_b, 'project', prj, org_b::text || '/' || gen_random_uuid()::text || '-brief.docx', 'brief.docx',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 900);
  perform set_config('request.jwt.claims', json_build_object('sub', u_d, 'role', 'authenticated')::text, true);
  if (select count(*) from public.file_assets where entity_id = prj) <> 0 then raise exception 'FAIL designer sees files of a project they are not on'; end if;
  begin perform public.register_file(org_b, 'project', prj, org_b::text || '/' || gen_random_uuid()::text || '-s.png', 's.png', 'image/png', 10);
    ok := false; exception when others then ok := sqlerrm like '%forbidden%'; end;
  if not ok then raise exception 'FAIL designer attached to hidden project'; end if; checks := checks + 2;
  perform set_config('request.jwt.claims', json_build_object('sub', u_b, 'role', 'authenticated')::text, true);
  insert into public.project_members(project_id, user_id) values (prj, u_d);
  perform set_config('request.jwt.claims', json_build_object('sub', u_d, 'role', 'authenticated')::text, true);
  if (select count(*) from public.file_assets where entity_id = prj) <> 1 then raise exception 'FAIL project member cannot see file'; end if; checks := checks + 1;

  raise exception 'FILES TESTS PASSED (% checks)', checks;
end $$;
