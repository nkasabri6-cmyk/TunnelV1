-- Reviews (verified: only from a completed order), conversations between workspaces, support tickets/disputes, portfolios.

-- ------------------------------------------------------------------ reviews
create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders(id) on delete cascade,
  vendor_org_id uuid not null references public.organizations(id) on delete cascade,
  buyer_org_id uuid not null references public.organizations(id) on delete cascade,
  author_id uuid not null references public.profiles(id),
  rating int not null check (rating between 1 and 5),
  body text check (body is null or char_length(body) between 1 and 2000),
  vendor_reply text check (vendor_reply is null or char_length(vendor_reply) between 1 and 2000),
  replied_at timestamptz,
  hidden boolean not null default false,          -- moderation (staff only)
  created_at timestamptz not null default now()
);
create index reviews_vendor_idx on public.reviews(vendor_org_id, created_at desc);
alter table public.reviews enable row level security;
create policy reviews_public on public.reviews for select to anon, authenticated using (not hidden and public.is_public_vendor(vendor_org_id));
create policy reviews_parties on public.reviews for select to authenticated using (
  public.is_org_member(vendor_org_id) or public.is_org_member(buyer_org_id) or public.is_platform_staff(array['moderator','support']::public.platform_role[]));

create or replace function public.leave_review(p_order uuid, p_rating int, p_body text)
returns uuid language plpgsql security definer set search_path = public as $$
declare o public.orders; v uuid;
begin
  select * into o from public.orders where id = p_order;
  if o.id is null or not (public.has_org_permission(o.buyer_org_id, 'orders.purchase') or o.buyer_user_id = auth.uid()) then raise exception 'forbidden'; end if;
  if o.status <> 'completed' then raise exception 'order not completed'; end if;
  insert into public.reviews(order_id, vendor_org_id, buyer_org_id, author_id, rating, body)
  values (o.id, o.vendor_org_id, o.buyer_org_id, auth.uid(), p_rating, nullif(trim(p_body), ''))
  returning id into v;
  perform public.log_audit(o.vendor_org_id, 'review.create', 'review', v::text, jsonb_build_object('rating', p_rating));
  return v;
end; $$;

create or replace function public.reply_review(p_review uuid, p_reply text)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.reviews set vendor_reply = nullif(trim(p_reply), ''), replied_at = now()
   where id = p_review and public.has_org_permission(vendor_org_id, 'vendor.manage');
  if not found then raise exception 'forbidden'; end if;
end; $$;

create or replace function public.moderate_review(p_review uuid, p_hidden boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_platform_staff(array['moderator','admin']::public.platform_role[]) then raise exception 'forbidden'; end if;
  update public.reviews set hidden = p_hidden where id = p_review;
  perform public.log_audit(null, 'review.moderate', 'review', p_review::text, jsonb_build_object('hidden', p_hidden));
end; $$;

create or replace function public.vendor_rating(p_org uuid)
returns table(avg numeric, count bigint) language sql stable security definer set search_path = public as $$
  select round(avg(rating)::numeric, 1), count(*) from public.reviews where vendor_org_id = p_org and not hidden;
$$;

-- ------------------------------------------------------------ conversations
create type public.conversation_kind as enum ('direct', 'order', 'rfq');
create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  kind public.conversation_kind not null default 'direct',
  subject text not null check (char_length(subject) between 1 and 160),
  order_id uuid unique references public.orders(id) on delete cascade,
  created_by uuid not null references public.profiles(id),
  last_message_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create table public.conversation_orgs (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  org_id uuid not null references public.organizations(id) on delete cascade,
  primary key (conversation_id, org_id)
);
create index conversation_orgs_org_idx on public.conversation_orgs(org_id);
create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references public.profiles(id),
  sender_org_id uuid not null references public.organizations(id),
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index messages_conv_idx on public.messages(conversation_id, created_at);
create table public.conversation_reads (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

create or replace function public.in_conversation(p_conv uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.conversation_orgs co where co.conversation_id = p_conv and public.is_org_member(co.org_id));
$$;

alter table public.conversations enable row level security;
alter table public.conversation_orgs enable row level security;
alter table public.messages enable row level security;
alter table public.conversation_reads enable row level security;
create policy conv_read on public.conversations for select to authenticated using (public.in_conversation(id));
create policy conv_orgs_read on public.conversation_orgs for select to authenticated using (public.in_conversation(conversation_id));
create policy msg_read on public.messages for select to authenticated using (public.in_conversation(conversation_id));
create policy reads_own on public.conversation_reads for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and public.in_conversation(conversation_id));

-- Opens (or reuses) a direct conversation from one of my workspaces to another workspace.
create or replace function public.start_conversation(p_from_org uuid, p_to_org uuid, p_subject text)
returns uuid language plpgsql security definer set search_path = public as $$
declare c uuid;
begin
  if not public.is_org_member(p_from_org) then raise exception 'forbidden'; end if;
  if p_from_org = p_to_org then raise exception 'same workspace'; end if;
  if not exists (select 1 from public.organizations where id = p_to_org and status = 'active') then raise exception 'not found'; end if;
  -- direct messages go to approved vendors, or to workspaces that already messaged/ordered from us
  if not (public.is_public_vendor(p_to_org)
          or exists (select 1 from public.orders o where (o.buyer_org_id = p_from_org and o.vendor_org_id = p_to_org) or (o.buyer_org_id = p_to_org and o.vendor_org_id = p_from_org))) then
    raise exception 'recipient not reachable';
  end if;
  select co1.conversation_id into c from public.conversation_orgs co1
    join public.conversation_orgs co2 on co2.conversation_id = co1.conversation_id and co2.org_id = p_to_org
    join public.conversations cv on cv.id = co1.conversation_id and cv.kind = 'direct'
   where co1.org_id = p_from_org limit 1;
  if c is null then
    insert into public.conversations(kind, subject, created_by) values ('direct', left(coalesce(nullif(trim(p_subject), ''), '—'), 160), auth.uid()) returning id into c;
    insert into public.conversation_orgs values (c, p_from_org), (c, p_to_org);
  end if;
  return c;
end; $$;

-- Every order gets one conversation between buyer and vendor (created lazily).
create or replace function public.order_conversation(p_order uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare o public.orders; c uuid;
begin
  select * into o from public.orders where id = p_order;
  if o.id is null or not (public.is_org_member(o.buyer_org_id) or public.is_org_member(o.vendor_org_id)) then raise exception 'forbidden'; end if;
  select id into c from public.conversations where order_id = p_order;
  if c is null then
    insert into public.conversations(kind, subject, order_id, created_by) values ('order', o.number, o.id, auth.uid()) returning id into c;
    insert into public.conversation_orgs values (c, o.buyer_org_id), (c, o.vendor_org_id);
  end if;
  return c;
end; $$;

create or replace function public.send_message(p_conv uuid, p_org uuid, p_body text)
returns uuid language plpgsql security definer set search_path = public as $$
declare m uuid;
begin
  if not public.is_org_member(p_org) or not exists (select 1 from public.conversation_orgs where conversation_id = p_conv and org_id = p_org) then
    raise exception 'forbidden';
  end if;
  insert into public.messages(conversation_id, sender_id, sender_org_id, body) values (p_conv, auth.uid(), p_org, trim(p_body)) returning id into m;
  update public.conversations set last_message_at = now() where id = p_conv;
  insert into public.conversation_reads(conversation_id, user_id, last_read_at) values (p_conv, auth.uid(), now())
    on conflict (conversation_id, user_id) do update set last_read_at = now();
  return m;
end; $$;

create or replace function public.mark_read(p_conv uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.in_conversation(p_conv) then raise exception 'forbidden'; end if;
  insert into public.conversation_reads(conversation_id, user_id, last_read_at) values (p_conv, auth.uid(), now())
    on conflict (conversation_id, user_id) do update set last_read_at = now();
end; $$;

-- Inbox for one workspace: conversations, the other side's name, last message and unread count.
create or replace function public.inbox(p_org uuid)
returns table(id uuid, kind public.conversation_kind, subject text, order_id uuid, last_message_at timestamptz,
              other_names text, last_body text, unread bigint)
language sql stable security definer set search_path = public as $$
  select c.id, c.kind, c.subject, c.order_id, c.last_message_at,
    (select string_agg(o.name, ', ') from public.conversation_orgs co join public.organizations o on o.id = co.org_id
      where co.conversation_id = c.id and co.org_id <> p_org),
    (select left(m.body, 140) from public.messages m where m.conversation_id = c.id order by m.created_at desc limit 1),
    (select count(*) from public.messages m where m.conversation_id = c.id and m.sender_id <> auth.uid()
       and m.created_at > coalesce((select r.last_read_at from public.conversation_reads r where r.conversation_id = c.id and r.user_id = auth.uid()), '-infinity'))
  from public.conversations c join public.conversation_orgs mine on mine.conversation_id = c.id and mine.org_id = p_org
  where public.is_org_member(p_org)
  order by c.last_message_at desc
  limit 200;
$$;

-- ---------------------------------------------------------- support tickets
create type public.ticket_status as enum ('open', 'waiting_customer', 'resolved', 'closed');
create type public.ticket_category as enum ('account', 'order', 'payment', 'dispute', 'vendor', 'bug', 'other');
create table public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  number int generated always as identity (start with 1001),
  org_id uuid references public.organizations(id) on delete set null,
  created_by uuid not null references public.profiles(id),
  category public.ticket_category not null default 'other',
  subject text not null check (char_length(subject) between 3 and 160),
  order_id uuid references public.orders(id) on delete set null,
  status public.ticket_status not null default 'open',
  priority public.task_priority not null default 'normal',
  assigned_to uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index support_tickets_status_idx on public.support_tickets(status, updated_at desc);
create table public.ticket_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  author_id uuid not null references public.profiles(id),
  is_staff boolean not null default false,
  internal boolean not null default false,   -- staff-only note
  body text not null check (char_length(body) between 1 and 8000),
  created_at timestamptz not null default now()
);
create index ticket_messages_idx on public.ticket_messages(ticket_id, created_at);

create or replace function public.can_see_ticket(p_ticket uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.support_tickets t where t.id = p_ticket and
    (t.created_by = auth.uid() or (t.org_id is not null and public.has_org_permission(t.org_id, 'support.manage'))))
    or public.is_platform_staff(array['support','admin']::public.platform_role[]);
$$;
alter table public.support_tickets enable row level security;
alter table public.ticket_messages enable row level security;
create policy tickets_read on public.support_tickets for select to authenticated using (public.can_see_ticket(id));
create policy ticket_msgs_read on public.ticket_messages for select to authenticated
  using (public.can_see_ticket(ticket_id) and (not internal or public.is_platform_staff(array['support','admin']::public.platform_role[])));

create or replace function public.open_ticket(p_org uuid, p_category public.ticket_category, p_subject text, p_body text, p_order uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare t uuid;
begin
  if auth.uid() is null then raise exception 'auth required'; end if;
  if p_org is not null and not public.is_org_member(p_org) then raise exception 'forbidden'; end if;
  if p_order is not null and not public.can_see_order(p_order) then raise exception 'forbidden'; end if;
  if p_category = 'dispute' and p_order is null then raise exception 'dispute needs order'; end if;
  insert into public.support_tickets(org_id, created_by, category, subject, order_id, priority)
  values (p_org, auth.uid(), p_category, trim(p_subject), p_order, (case when p_category in ('dispute','payment') then 'high' else 'normal' end)::public.task_priority)
  returning id into t;
  insert into public.ticket_messages(ticket_id, author_id, body) values (t, auth.uid(), trim(p_body));
  return t;
end; $$;

create or replace function public.reply_ticket(p_ticket uuid, p_body text, p_internal boolean default false)
returns void language plpgsql security definer set search_path = public as $$
declare staff boolean := public.is_platform_staff(array['support','admin']::public.platform_role[]);
begin
  if not public.can_see_ticket(p_ticket) then raise exception 'forbidden'; end if;
  if p_internal and not staff then raise exception 'forbidden'; end if;
  insert into public.ticket_messages(ticket_id, author_id, is_staff, internal, body) values (p_ticket, auth.uid(), staff, p_internal, trim(p_body));
  update public.support_tickets set updated_at = now(),
    status = case when p_internal then status when staff then 'waiting_customer'::public.ticket_status else 'open'::public.ticket_status end
   where id = p_ticket;
end; $$;

create or replace function public.set_ticket_status(p_ticket uuid, p_status public.ticket_status)
returns void language plpgsql security definer set search_path = public as $$
begin
  if public.is_platform_staff(array['support','admin']::public.platform_role[]) then
    update public.support_tickets set status = p_status, updated_at = now() where id = p_ticket;
  elsif p_status in ('resolved', 'closed') then  -- the customer may close their own ticket
    update public.support_tickets set status = p_status, updated_at = now() where id = p_ticket and created_by = auth.uid();
    if not found then raise exception 'forbidden'; end if;
  else raise exception 'forbidden';
  end if;
  perform public.log_audit(null, 'ticket.status', 'ticket', p_ticket::text, jsonb_build_object('status', p_status));
end; $$;

create or replace function public.assign_ticket(p_ticket uuid, p_staff uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_platform_staff(array['support','admin']::public.platform_role[]) then raise exception 'forbidden'; end if;
  if p_staff is not null and not exists (select 1 from public.profiles where id = p_staff and platform_role <> 'none') then raise exception 'not staff'; end if;
  update public.support_tickets set assigned_to = p_staff, updated_at = now() where id = p_ticket;
end; $$;

-- ---------------------------------------------------------------- portfolio
create table public.portfolio_items (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  title text not null check (char_length(title) between 2 and 120),
  description text check (description is null or char_length(description) <= 2000),
  category_id uuid references public.categories(id),
  client_name text check (client_name is null or char_length(client_name) <= 120),
  year int check (year is null or year between 1990 and 2100),
  images text[] not null default '{}' check (cardinality(images) <= 12),   -- storage paths: portfolio/<org_id>/...
  published boolean not null default false,
  sort int not null default 0,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (not published or cardinality(images) >= 1)
);
create index portfolio_org_idx on public.portfolio_items(org_id, sort);
create trigger portfolio_touch before update on public.portfolio_items for each row execute function public.touch_updated_at();
create or replace function public.portfolio_paths_ok()
returns trigger language plpgsql set search_path = public as $$
declare p text;
begin
  foreach p in array new.images loop
    if p !~ ('^' || new.org_id::text || '/[A-Za-z0-9._-]{1,120}$') then raise exception 'image path must be inside the workspace folder'; end if;
  end loop;
  return new;
end; $$;
create trigger portfolio_paths before insert or update on public.portfolio_items for each row execute function public.portfolio_paths_ok();
alter table public.portfolio_items enable row level security;
create policy portfolio_public on public.portfolio_items for select to anon, authenticated using (published and public.is_public_vendor(org_id));
create policy portfolio_members on public.portfolio_items for select to authenticated using (public.is_org_member(org_id));
create policy portfolio_write on public.portfolio_items for all to authenticated
  using (public.has_org_permission(org_id, 'catalog.manage')) with check (public.has_org_permission(org_id, 'catalog.manage'));

-- Storage bucket for portfolio images (only on a real Supabase project; skipped on plain Postgres test runs).
do $$ begin
  if exists (select 1 from pg_namespace where nspname = 'storage') and exists (select 1 from pg_tables where schemaname = 'storage' and tablename = 'buckets') then
    insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
    values ('portfolio', 'portfolio', true, 8388608, array['image/jpeg','image/png','image/webp'])
    on conflict (id) do update set public = true, file_size_limit = 8388608, allowed_mime_types = array['image/jpeg','image/png','image/webp'];
    execute $p$create policy portfolio_upload on storage.objects for insert to authenticated
      with check (bucket_id = 'portfolio' and public.has_org_permission(((storage.foldername(name))[1])::uuid, 'catalog.manage'))$p$;
    execute $p$create policy portfolio_delete on storage.objects for delete to authenticated
      using (bucket_id = 'portfolio' and public.has_org_permission(((storage.foldername(name))[1])::uuid, 'catalog.manage'))$p$;
  end if;
end $$;

-- ------------------------------------------------------------------ grants
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('leave_review','reply_review','moderate_review','vendor_rating','in_conversation','start_conversation',
      'order_conversation','send_message','mark_read','inbox','can_see_ticket','open_ticket','reply_ticket','set_ticket_status','assign_ticket','portfolio_paths_ok')
  loop execute format('revoke execute on function %s from public, anon, authenticated', f); end loop;
end $$;
grant execute on function public.vendor_rating(uuid) to anon, authenticated;
grant execute on function public.leave_review(uuid, int, text) to authenticated;
grant execute on function public.reply_review(uuid, text) to authenticated;
grant execute on function public.moderate_review(uuid, boolean) to authenticated;
grant execute on function public.in_conversation(uuid) to authenticated;
grant execute on function public.start_conversation(uuid, uuid, text) to authenticated;
grant execute on function public.order_conversation(uuid) to authenticated;
grant execute on function public.send_message(uuid, uuid, text) to authenticated;
grant execute on function public.mark_read(uuid) to authenticated;
grant execute on function public.inbox(uuid) to authenticated;
grant execute on function public.can_see_ticket(uuid) to authenticated;
grant execute on function public.open_ticket(uuid, public.ticket_category, text, text, uuid) to authenticated;
grant execute on function public.reply_ticket(uuid, text, boolean) to authenticated;
grant execute on function public.set_ticket_status(uuid, public.ticket_status) to authenticated;
grant execute on function public.assign_ticket(uuid, uuid) to authenticated;

-- Realtime: stream new messages to participants (RLS applies) when the publication exists.
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    execute 'alter publication supabase_realtime add table public.messages';
  end if;
end $$;
