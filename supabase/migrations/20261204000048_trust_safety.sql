-- M48: trust and safety.
--   1. Anyone signed in can report a piece of work, a comment, a review, a conversation, a business or a product.
--      One open report per person and item; at most 20 reports a day per person.
--   2. TUNNEL moderators see a queue and decide: hide the item (work, comment, review, product) or dismiss.
--      Every decision is written to the audit log. Reporters see only their own reports.
--   3. A business can block a conversation: the other side can no longer send messages there until it is unblocked.
--   4. Comment spam limits: at most 5 comments a minute and 40 a day per person, and no identical comment twice
--      on the same work within a day.

-- ---------------------------------------------------------------------------
-- 1. Reports
-- ---------------------------------------------------------------------------
create table public.content_reports (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('work', 'comment', 'review', 'conversation', 'business', 'offering')),
  target_id uuid not null,
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  reason text not null check (reason in ('spam', 'offensive', 'fake', 'copyright', 'scam', 'other')),
  note text check (note is null or char_length(note) <= 1000),
  status text not null default 'open' check (status in ('open', 'actioned', 'dismissed')),
  resolution_note text check (resolution_note is null or char_length(resolution_note) <= 1000),
  resolved_by uuid references public.profiles(id),
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index content_reports_one_open on public.content_reports(reporter_id, kind, target_id) where status = 'open';
create index content_reports_queue on public.content_reports(status, created_at desc);
alter table public.content_reports enable row level security;
create policy content_reports_own on public.content_reports for select to authenticated using (reporter_id = auth.uid());
create policy content_reports_staff on public.content_reports for select to authenticated
  using (public.is_platform_staff(array['moderator', 'support', 'admin']::public.platform_role[]));
-- No insert/update policies: reports are created and decided only through the functions below.

/** Does the item exist and can this person see it? (Reporting never reveals hidden items.) */
create or replace function public.report_target_visible(p_kind text, p_target uuid)
returns boolean language plpgsql stable security definer set search_path = public as $$
begin
  return case p_kind
    when 'work' then exists (select 1 from public.portfolio_items p where p.id = p_target and p.published and public.is_public_vendor(p.org_id))
    when 'comment' then exists (select 1 from public.work_comments c join public.portfolio_items p on p.id = c.item_id
                                where c.id = p_target and not c.hidden and p.published and public.is_public_vendor(p.org_id))
    when 'review' then exists (select 1 from public.reviews r where r.id = p_target and (
                                (not r.hidden and public.is_public_vendor(r.vendor_org_id)) or public.is_org_member(r.vendor_org_id) or public.is_org_member(r.buyer_org_id)))
    when 'conversation' then public.in_conversation(p_target)
    when 'business' then public.is_public_vendor(p_target)
    when 'offering' then exists (select 1 from public.offerings o where o.id = p_target and o.status = 'published' and public.is_public_vendor(o.org_id))
    else false end;
end; $$;

create or replace function public.report_content(p_kind text, p_target uuid, p_reason text, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if auth.uid() is null then return jsonb_build_object('ok', false, 'error', 'auth'); end if;
  if p_kind not in ('work', 'comment', 'review', 'conversation', 'business', 'offering')
     or p_reason not in ('spam', 'offensive', 'fake', 'copyright', 'scam', 'other') then
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;
  if not public.report_target_visible(p_kind, p_target) then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if exists (select 1 from public.content_reports where reporter_id = auth.uid() and kind = p_kind and target_id = p_target and status = 'open') then
    return jsonb_build_object('ok', true, 'already', true);
  end if;
  if (select count(*) from public.content_reports where reporter_id = auth.uid() and created_at > now() - interval '1 day') >= 20 then
    return jsonb_build_object('ok', false, 'error', 'limit');
  end if;
  insert into public.content_reports(kind, target_id, reporter_id, reason, note)
    values (p_kind, p_target, auth.uid(), p_reason, nullif(left(trim(coalesce(p_note, '')), 1000), ''))
    returning id into v;
  return jsonb_build_object('ok', true, 'id', v);
end; $$;

/** Moderation queue with a readable label for each item. */
create or replace function public.admin_reports(p_status text default 'open', p_limit int default 200)
returns table(id uuid, kind text, target_id uuid, reason text, note text, status text, resolution_note text,
              created_at timestamptz, resolved_at timestamptz, reporter_name text, label text, org_id uuid, org_name text,
              hidden boolean, open_reports bigint)
language sql stable security definer set search_path = public as $$
  select r.id, r.kind, r.target_id, r.reason, r.note, r.status, r.resolution_note, r.created_at, r.resolved_at,
         coalesce(pr.full_name, pr.email::text),
         t.label, t.org_id, o.name, t.hidden,
         (select count(*) from public.content_reports x where x.kind = r.kind and x.target_id = r.target_id and x.status = 'open')
  from public.content_reports r
  left join public.profiles pr on pr.id = r.reporter_id
  left join lateral (
    select p.title::text as label, p.org_id, not p.published as hidden from public.portfolio_items p where r.kind = 'work' and p.id = r.target_id
    union all select left(c.body, 140), p.org_id, c.hidden from public.work_comments c join public.portfolio_items p on p.id = c.item_id where r.kind = 'comment' and c.id = r.target_id
    union all select coalesce(left(v.body, 140), v.rating::text || '★'), v.vendor_org_id, v.hidden from public.reviews v where r.kind = 'review' and v.id = r.target_id
    union all select cv.subject, null::uuid, false from public.conversations cv where r.kind = 'conversation' and cv.id = r.target_id
    union all select og.name, og.id, false from public.organizations og where r.kind = 'business' and og.id = r.target_id
    union all select f.title::text, f.org_id, f.status <> 'published' from public.offerings f where r.kind = 'offering' and f.id = r.target_id
  ) t on true
  left join public.organizations o on o.id = t.org_id
  where public.is_platform_staff(array['moderator', 'support', 'admin']::public.platform_role[])
    and (p_status is null or r.status = p_status)
  order by r.created_at desc
  limit least(greatest(coalesce(p_limit, 200), 1), 500);
$$;

/** Decide a report: 'hide' takes the item down (work, comment, review, product), 'dismiss' keeps it. All open reports
    on the same item are closed together. Logged. */
create or replace function public.resolve_report(p_report uuid, p_action text, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.content_reports; v_org uuid;
begin
  if not public.is_platform_staff(array['moderator', 'admin']::public.platform_role[]) then raise exception 'forbidden'; end if;
  if p_action not in ('hide', 'dismiss') then raise exception 'invalid action'; end if;
  select * into r from public.content_reports where id = p_report;
  if r.id is null then raise exception 'not found'; end if;
  if p_action = 'hide' then
    perform set_config('tunnel.internal', 'on', true);
    case r.kind
      when 'work' then update public.portfolio_items set published = false where id = r.target_id returning org_id into v_org;
      when 'comment' then update public.work_comments c set hidden = true where c.id = r.target_id;
      when 'review' then update public.reviews set hidden = true where id = r.target_id returning vendor_org_id into v_org;
      when 'offering' then update public.offerings set status = 'archived' where id = r.target_id returning org_id into v_org;
      else raise exception 'cannot hide this kind — suspend the business from the businesses screen';
    end case;
    perform set_config('tunnel.internal', 'off', true);
  end if;
  update public.content_reports
     set status = case when p_action = 'hide' then 'actioned' else 'dismissed' end,
         resolution_note = nullif(left(trim(coalesce(p_note, '')), 1000), ''), resolved_by = auth.uid(), resolved_at = now()
   where kind = r.kind and target_id = r.target_id and status = 'open';
  insert into public.audit_logs(actor_id, org_id, action, entity, entity_id, data)
    values (auth.uid(), v_org, 'moderation.' || p_action, r.kind, r.target_id::text, jsonb_build_object('report', r.id, 'reason', r.reason, 'note', p_note));
  return jsonb_build_object('ok', true);
end; $$;

-- ---------------------------------------------------------------------------
-- 2. Blocking a conversation
-- ---------------------------------------------------------------------------
create table public.conversation_blocks (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  org_id uuid not null references public.organizations(id) on delete cascade,   -- the side that blocked
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  primary key (conversation_id, org_id)
);
alter table public.conversation_blocks enable row level security;
create policy conversation_blocks_read on public.conversation_blocks for select to authenticated using (public.in_conversation(conversation_id));

create or replace function public.block_conversation(p_conv uuid, p_org uuid, p_block boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_org_member(p_org) or not exists (select 1 from public.conversation_orgs where conversation_id = p_conv and org_id = p_org) then
    raise exception 'forbidden';
  end if;
  if p_block then
    insert into public.conversation_blocks(conversation_id, org_id, created_by) values (p_conv, p_org, auth.uid()) on conflict do nothing;
  else
    delete from public.conversation_blocks where conversation_id = p_conv and org_id = p_org;
  end if;
end; $$;

/** send_message, now refusing when the other side blocked the conversation (the side that blocked can still write). */
create or replace function public.send_message(p_conv uuid, p_org uuid, p_body text)
returns uuid language plpgsql security definer set search_path = public as $$
declare m uuid;
begin
  if not public.is_org_member(p_org) or not exists (select 1 from public.conversation_orgs where conversation_id = p_conv and org_id = p_org) then
    raise exception 'forbidden';
  end if;
  if exists (select 1 from public.conversation_blocks where conversation_id = p_conv and org_id <> p_org) then
    raise exception 'blocked';
  end if;
  insert into public.messages(conversation_id, sender_id, sender_org_id, body) values (p_conv, auth.uid(), p_org, trim(p_body)) returning id into m;
  update public.conversations set last_message_at = now() where id = p_conv;
  insert into public.conversation_reads(conversation_id, user_id, last_read_at) values (p_conv, auth.uid(), now())
    on conflict (conversation_id, user_id) do update set last_read_at = now();
  return m;
end; $$;

-- Direct inserts into messages (if any policy allows them) obey the same block.
create or replace function public.messages_block_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.conversation_blocks where conversation_id = new.conversation_id and org_id <> new.sender_org_id) then
    raise exception 'blocked';
  end if;
  return new;
end; $$;
create trigger messages_block_guard before insert on public.messages for each row execute function public.messages_block_guard();

-- ---------------------------------------------------------------------------
-- 3. Comment spam limits
-- ---------------------------------------------------------------------------
create or replace function public.work_comments_spam_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if current_setting('tunnel.internal', true) = 'on' then return new; end if;
  if (select count(*) from public.work_comments where user_id = new.user_id and created_at > now() - interval '1 minute') >= 5
     or (select count(*) from public.work_comments where user_id = new.user_id and created_at > now() - interval '1 day') >= 40 then
    raise exception 'too many comments';
  end if;
  if exists (select 1 from public.work_comments where user_id = new.user_id and item_id = new.item_id
             and lower(trim(body)) = lower(trim(new.body)) and created_at > now() - interval '1 day') then
    raise exception 'duplicate comment';
  end if;
  return new;
end; $$;
create trigger work_comments_spam_guard before insert on public.work_comments for each row execute function public.work_comments_spam_guard();

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
revoke execute on function public.report_target_visible(text, uuid), public.report_content(text, uuid, text, text),
  public.admin_reports(text, int), public.resolve_report(uuid, text, text), public.block_conversation(uuid, uuid, boolean),
  public.messages_block_guard(), public.work_comments_spam_guard() from public, anon;
grant execute on function public.report_content(text, uuid, text, text), public.admin_reports(text, int),
  public.resolve_report(uuid, text, text), public.block_conversation(uuid, uuid, boolean) to authenticated;
grant select on public.content_reports, public.conversation_blocks to authenticated;
