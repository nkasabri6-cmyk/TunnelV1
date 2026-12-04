-- Team chat (M52): general channel for every member, project channels only for the project's people, topic channels by
-- managers, unread counts, a file becomes a message, nobody outside the workspace sees anything. Always rolls back.
do $$
declare
  u_o uuid := gen_random_uuid(); u_d uuid := gen_random_uuid(); u_x uuid := gen_random_uuid();
  org uuid; org_x uuid; role_designer uuid; tok text; prj uuid; gen uuid; pch uuid; top uuid; n int; ok boolean; checks int := 0;
begin
  update public.feature_flags set enabled = true where key = 'auth.signup_open';
  insert into auth.users(id, email, aud, role, raw_user_meta_data, instance_id) values
    (u_o, 'o-chat@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_d, 'd-chat@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000'),
    (u_x, 'x-chat@t.test', 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  select (public.create_organization('Other X', 'other-x-chat', '{customer}')).id into org_x;
  perform set_config('request.jwt.claims', json_build_object('sub', u_o, 'role', 'authenticated')::text, true);
  select (public.create_organization('Studio O', 'studio-o-chat', '{graphic_designer}')).id into org;
  select id into role_designer from public.org_roles where org_id = org and key = 'designer';
  tok := (public.invite_member(org, 'd-chat@t.test', role_designer)).token;
  insert into public.projects(org_id, title, created_by) values (org, 'Secret launch', u_o) returning id into prj;
  perform set_config('request.jwt.claims', json_build_object('sub', u_d, 'role', 'authenticated', 'email', 'd-chat@t.test')::text, true);
  perform public.accept_invitation(tok);

  -- 1. general channel: same for everyone, created once
  gen := public.team_general_channel(org);
  perform set_config('request.jwt.claims', json_build_object('sub', u_o, 'role', 'authenticated')::text, true);
  if public.team_general_channel(org) <> gen then raise exception 'FAIL one general channel'; end if;
  perform public.send_team_message(gen, 'Morning team');
  checks := checks + 1;

  -- 2. the designer sees the general channel and one unread message; reads it
  perform set_config('request.jwt.claims', json_build_object('sub', u_d, 'role', 'authenticated')::text, true);
  select unread into n from public.team_channels_for(org) where id = gen; if n <> 1 then raise exception 'FAIL unread %', n; end if;
  perform public.mark_team_channel_read(gen);
  select unread into n from public.team_channels_for(org) where id = gen; if n <> 0 then raise exception 'FAIL read'; end if;
  perform public.send_team_message(gen, 'Morning!');
  checks := checks + 2;

  -- 3. project channel: only the project's people (the designer isn't on this project)
  begin perform public.project_channel(prj); ok := false; exception when others then ok := sqlerrm = 'forbidden'; end;
  if not ok then raise exception 'FAIL designer opens project channel'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_o, 'role', 'authenticated')::text, true);
  pch := public.project_channel(prj);
  perform public.send_team_message(pch, 'Launch details: confidential');
  perform set_config('request.jwt.claims', json_build_object('sub', u_d, 'role', 'authenticated')::text, true);
  select count(*) into n from public.team_messages where channel_id = pch; if n <> 0 then raise exception 'FAIL project messages leak'; end if;
  begin perform public.send_team_message(pch, 'hi'); ok := false; exception when others then ok := sqlerrm = 'forbidden'; end;
  if not ok then raise exception 'FAIL designer posts to project'; end if;
  -- added to the project → sees it
  execute 'reset role';
  insert into public.project_members(project_id, user_id) values (prj, u_d);
  execute 'set local role authenticated';
  select count(*) into n from public.team_messages where channel_id = pch; if n <> 1 then raise exception 'FAIL member sees project channel'; end if;
  checks := checks + 4;

  -- 4. topic channels: managers only, unique names
  begin perform public.create_team_channel(org, 'Random'); ok := false; exception when others then ok := sqlerrm = 'forbidden'; end;
  if not ok then raise exception 'FAIL designer creates channel'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_o, 'role', 'authenticated')::text, true);
  top := public.create_team_channel(org, 'Print jobs');
  begin perform public.create_team_channel(org, 'print jobs'); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL duplicate channel name'; end if;
  checks := checks + 2;

  -- 5. a file in a channel becomes a message
  perform public.register_file(org, 'team_channel', top, org::text || '/' || gen_random_uuid()::text || '-plan.pdf', 'plan.pdf', 'application/pdf', 1000);
  select count(*) into n from public.team_messages where channel_id = top and file_id is not null; if n <> 1 then raise exception 'FAIL file message'; end if;
  checks := checks + 1;

  -- 6. outsiders see nothing, can't post, can't attach; empty messages refused; no direct inserts
  perform set_config('request.jwt.claims', json_build_object('sub', u_x, 'role', 'authenticated')::text, true);
  select count(*) into n from public.team_channels; if n <> 0 then raise exception 'FAIL channels leak'; end if;
  select count(*) into n from public.file_assets where entity_id = top; if n <> 0 then raise exception 'FAIL files leak'; end if;
  begin perform public.send_team_message(gen, 'hello'); ok := false; exception when others then ok := sqlerrm = 'forbidden'; end;
  if not ok then raise exception 'FAIL outsider posts'; end if;
  begin perform public.team_general_channel(org); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL outsider general'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u_o, 'role', 'authenticated')::text, true);
  begin perform public.send_team_message(gen, '   '); ok := false; exception when others then ok := sqlerrm = 'invalid message'; end;
  if not ok then raise exception 'FAIL empty message'; end if;
  begin insert into public.team_messages(channel_id, sender_id, body) values (gen, u_o, 'direct'); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL direct insert'; end if;
  checks := checks + 6;

  execute 'reset role';
  raise exception 'TEAM CHAT TESTS PASSED (% checks)', checks;
end $$;
