-- M38: Marketing & Social center (planner, approvals, publishing log, results, reports).
-- Real publishing and real analytics need each network's official API and app approval (Meta, TikTok, LinkedIn,
-- Google, X, YouTube). Until an account is connected through such an API — which only the server can mark — posts are
-- published by hand and their links recorded here, and results are entered by hand and always labelled "manual".
-- Nothing here pretends to be a live connection.

create table public.social_accounts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  client_id uuid references public.contacts(id) on delete cascade,          -- an agency's client, or null = the business itself
  network text not null check (network in ('instagram', 'facebook', 'tiktok', 'linkedin', 'x', 'youtube', 'google_business')),
  handle text not null check (char_length(handle) between 1 and 80),
  profile_url text check (profile_url is null or (profile_url ~ '^https://[^\s]+$' and char_length(profile_url) <= 300)),
  status text not null default 'not_connected' check (status in ('not_connected', 'connected', 'failed')),
  last_sync_at timestamptz, last_error text,
  created_at timestamptz not null default now(),
  unique (org_id, client_id, network, handle)
);
alter table public.social_accounts enable row level security;
create policy social_accounts_read on public.social_accounts for select to authenticated using (public.has_org_permission(org_id, 'social.view') or public.has_org_permission(org_id, 'social.publish'));
create policy social_accounts_write on public.social_accounts for all to authenticated
  using (public.has_org_permission(org_id, 'social.publish')) with check (public.has_org_permission(org_id, 'social.publish'));
/** Connection status is only ever set by the server after a real API check. */
create or replace function public.social_accounts_guard() returns trigger language plpgsql set search_path = public as $$
begin
  if current_setting('tunnel.internal', true) is distinct from 'on' then
    if tg_op = 'INSERT' then new.status := 'not_connected'; new.last_sync_at := null; new.last_error := null;
    else new.status := old.status; new.last_sync_at := old.last_sync_at; new.last_error := old.last_error; end if;
  end if;
  if new.client_id is not null and not exists (select 1 from public.contacts c where c.id = new.client_id and c.org_id = new.org_id) then raise exception 'client not in workspace'; end if;
  return new;
end; $$;
create trigger social_accounts_guard before insert or update on public.social_accounts for each row execute function public.social_accounts_guard();

create table public.social_posts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  client_id uuid references public.contacts(id) on delete set null,
  title text not null check (char_length(title) between 2 and 120),
  body text not null default '' check (char_length(body) <= 5000),
  variants jsonb not null default '{}' check (jsonb_typeof(variants) = 'object' and char_length(variants::text) <= 40000),  -- per-network text
  networks text[] not null default '{}' check (networks <@ array['instagram', 'facebook', 'tiktok', 'linkedin', 'x', 'youtube', 'google_business']),
  format text not null default 'post' check (format in ('post', 'reel', 'story', 'carousel', 'video')),
  media text[] not null default '{}' check (cardinality(media) <= 10),
  scheduled_at timestamptz,
  status text not null default 'draft' check (status in ('draft', 'in_review', 'changes_requested', 'approved', 'published', 'archived')),
  review_token_hash text unique,
  review_expires_at timestamptz,
  published jsonb not null default '{}',     -- {network: {url, at, by}}
  campaign text check (campaign is null or char_length(campaign) <= 80),
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index social_posts_org on public.social_posts(org_id, scheduled_at);
create trigger social_posts_touch before update on public.social_posts for each row execute function public.touch_updated_at();
alter table public.social_posts enable row level security;
create policy social_posts_read on public.social_posts for select to authenticated using (public.has_org_permission(org_id, 'social.view') or public.has_org_permission(org_id, 'social.publish'));
create policy social_posts_write on public.social_posts for all to authenticated
  using (public.has_org_permission(org_id, 'social.publish')) with check (public.has_org_permission(org_id, 'social.publish'));
/** Approval, review links and the publishing log change only through the functions below. Editing content sends an approved post back to draft. */
create or replace function public.social_posts_guard() returns trigger language plpgsql set search_path = public as $$
begin
  if exists (select 1 from unnest(new.media) m where m not like new.org_id::text || '/%') then raise exception 'media must belong to the workspace'; end if;
  if new.client_id is not null and not exists (select 1 from public.contacts c where c.id = new.client_id and c.org_id = new.org_id) then raise exception 'client not in workspace'; end if;
  if current_setting('tunnel.internal', true) is distinct from 'on' then
    if tg_op = 'INSERT' then
      new.status := 'draft'; new.review_token_hash := null; new.review_expires_at := null; new.published := '{}'; new.created_by := auth.uid();
    else
      new.review_token_hash := old.review_token_hash; new.review_expires_at := old.review_expires_at; new.published := old.published;
      if new.status is distinct from old.status and not (new.status = 'archived' or (old.status = 'archived' and new.status = 'draft')) then new.status := old.status; end if;
      if old.status in ('approved', 'in_review') and (new.body, new.variants, new.media, new.networks, new.title) is distinct from (old.body, old.variants, old.media, old.networks, old.title) then
        new.status := 'draft'; new.review_token_hash := null; new.review_expires_at := null;
      end if;
    end if;
  end if;
  return new;
end; $$;
create trigger social_posts_guard before insert or update on public.social_posts for each row execute function public.social_posts_guard();

create table public.social_feedback (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.social_posts(id) on delete cascade,
  author_name text not null check (char_length(author_name) between 1 and 80),
  decision text not null check (decision in ('approved', 'changes', 'comment')),
  comment text check (comment is null or char_length(comment) <= 2000),
  internal boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.social_feedback enable row level security;
create policy social_feedback_read on public.social_feedback for select to authenticated
  using (exists (select 1 from public.social_posts p where p.id = post_id and (public.has_org_permission(p.org_id, 'social.view') or public.has_org_permission(p.org_id, 'social.publish'))));

create table public.social_metrics (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.social_posts(id) on delete cascade,
  network text not null,
  source text not null default 'manual' check (source in ('manual', 'api')),
  reach int check (reach >= 0), impressions int check (impressions >= 0), likes int check (likes >= 0), comments int check (comments >= 0),
  shares int check (shares >= 0), saves int check (saves >= 0), clicks int check (clicks >= 0), video_views int check (video_views >= 0),
  recorded_at timestamptz not null default now(),
  entered_by uuid references public.profiles(id)
);
create index social_metrics_post on public.social_metrics(post_id, network, recorded_at desc);
alter table public.social_metrics enable row level security;
create policy social_metrics_read on public.social_metrics for select to authenticated
  using (exists (select 1 from public.social_posts p where p.id = post_id and (public.has_org_permission(p.org_id, 'social.view') or public.has_org_permission(p.org_id, 'social.publish'))));

/** Send a post to the client for approval: a private link (shown once) that works without an account, for 14 days. */
create or replace function public.social_request_review(p_post uuid)
returns text language plpgsql security definer set search_path = public as $$
declare p public.social_posts; v_token text;
begin
  select * into p from public.social_posts where id = p_post for update;
  if p.id is null or not public.has_org_permission(p.org_id, 'social.publish') then raise exception 'forbidden'; end if;
  if p.status not in ('draft', 'changes_requested', 'in_review') then raise exception 'not reviewable'; end if;
  if char_length(p.body) = 0 and p.variants = '{}' then raise exception 'empty post'; end if;
  if cardinality(p.networks) = 0 then raise exception 'choose networks'; end if;
  v_token := 'rv_' || replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  perform set_config('tunnel.internal', 'on', true);
  update public.social_posts set status = 'in_review', review_token_hash = encode(sha256(convert_to(v_token, 'UTF8')), 'hex'), review_expires_at = now() + interval '14 days' where id = p_post;
  perform set_config('tunnel.internal', 'off', true);
  perform public.log_audit(p.org_id, 'social.review_link', 'social_post', p_post::text, '{}');
  return v_token;
end; $$;

/** The team approves itself (no client review needed). */
create or replace function public.social_approve_internal(p_post uuid, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare p public.social_posts;
begin
  select * into p from public.social_posts where id = p_post for update;
  if p.id is null or not public.has_org_permission(p.org_id, 'social.publish') then raise exception 'forbidden'; end if;
  if p.status not in ('draft', 'changes_requested', 'in_review') then raise exception 'not reviewable'; end if;
  if cardinality(p.networks) = 0 then raise exception 'choose networks'; end if;
  perform set_config('tunnel.internal', 'on', true);
  update public.social_posts set status = 'approved', review_token_hash = null, review_expires_at = null where id = p_post;
  perform set_config('tunnel.internal', 'off', true);
  insert into public.social_feedback(post_id, author_name, decision, comment, internal)
  values (p_post, coalesce((select full_name from public.profiles where id = auth.uid()), 'team'), 'approved', nullif(left(trim(coalesce(p_note, '')), 2000), ''), true);
end; $$;

/** Public review page: what the client sees (no account; the link is the key). */
create or replace function public.social_review_get(p_token text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('title', p.title, 'body', p.body, 'variants', p.variants, 'networks', p.networks, 'format', p.format, 'media', p.media,
           'scheduled_at', p.scheduled_at, 'status', p.status, 'business', g.name, 'client', c.name,
           'feedback', (select coalesce(jsonb_agg(jsonb_build_object('name', f.author_name, 'decision', f.decision, 'comment', f.comment, 'at', f.created_at) order by f.created_at), '[]')
                          from public.social_feedback f where f.post_id = p.id and not f.internal))
    from public.social_posts p join public.organizations g on g.id = p.org_id left join public.contacts c on c.id = p.client_id
   where p.review_token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex') and p.review_expires_at > now();
$$;

create or replace function public.social_review_decide(p_token text, p_decision text, p_name text, p_comment text)
returns text language plpgsql security definer set search_path = public as $$
declare p public.social_posts;
begin
  select * into p from public.social_posts where review_token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex') and review_expires_at > now() for update;
  if p.id is null then raise exception 'invalid link'; end if;
  if p.status <> 'in_review' then raise exception 'already decided'; end if;
  if p_decision not in ('approved', 'changes') then raise exception 'bad decision'; end if;
  if char_length(trim(coalesce(p_name, ''))) < 1 then raise exception 'name required'; end if;
  if p_decision = 'changes' and char_length(trim(coalesce(p_comment, ''))) < 3 then raise exception 'comment required'; end if;
  insert into public.social_feedback(post_id, author_name, decision, comment) values (p.id, left(trim(p_name), 80), p_decision, nullif(left(trim(coalesce(p_comment, '')), 2000), ''));
  perform set_config('tunnel.internal', 'on', true);
  update public.social_posts set status = case when p_decision = 'approved' then 'approved' else 'changes_requested' end where id = p.id;
  perform set_config('tunnel.internal', 'off', true);
  perform public.email_enqueue_org('business.social_review', p.org_id, 'social.publish',
    jsonb_build_object('title', p.title, 'decision', p_decision, 'link', '/app/' || (select slug from public.organizations where id = p.org_id) || '/social?post=' || p.id),
    'social.review:' || p.id || ':' || now()::text)
    where exists (select 1 from public.email_templates where key = 'business.social_review');
  return case when p_decision = 'approved' then 'approved' else 'changes_requested' end;
end; $$;

/** Record that a post went live on a network (published by hand until an API is connected). */
create or replace function public.social_mark_published(p_post uuid, p_network text, p_url text)
returns public.social_posts language plpgsql security definer set search_path = public as $$
declare p public.social_posts; v_pub jsonb;
begin
  select * into p from public.social_posts where id = p_post for update;
  if p.id is null or not public.has_org_permission(p.org_id, 'social.publish') then raise exception 'forbidden'; end if;
  if p.status not in ('approved', 'published') then raise exception 'approve first'; end if;
  if not (p_network = any(p.networks)) then raise exception 'network not in post'; end if;
  if p_url is null or p_url !~ '^https://[^\s]+$' or char_length(p_url) > 400 then raise exception 'link required'; end if;
  v_pub := p.published || jsonb_build_object(p_network, jsonb_build_object('url', p_url, 'at', now(), 'by', auth.uid(), 'via', 'manual'));
  perform set_config('tunnel.internal', 'on', true);
  update public.social_posts set published = v_pub,
         status = case when (select count(*) from unnest(p.networks) n where v_pub ? n) = cardinality(p.networks) then 'published' else status end
   where id = p_post returning * into p;
  perform set_config('tunnel.internal', 'off', true);
  return p;
end; $$;

/** Results entered by hand (always shown as manual). Only for a network the post was published on. */
create or replace function public.social_add_metrics(p_post uuid, p_network text, p_values jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare p public.social_posts; v_id uuid;
begin
  select * into p from public.social_posts where id = p_post;
  if p.id is null or not public.has_org_permission(p.org_id, 'social.publish') then raise exception 'forbidden'; end if;
  if not (p.published ? p_network) then raise exception 'not published there'; end if;
  insert into public.social_metrics(post_id, network, source, reach, impressions, likes, comments, shares, saves, clicks, video_views, entered_by)
  values (p_post, p_network, 'manual', (p_values->>'reach')::int, (p_values->>'impressions')::int, (p_values->>'likes')::int, (p_values->>'comments')::int,
          (p_values->>'shares')::int, (p_values->>'saves')::int, (p_values->>'clicks')::int, (p_values->>'video_views')::int, auth.uid())
  returning id into v_id;
  return v_id;
end; $$;

/** Report: latest recorded numbers per published post and network in a period, plus totals by network. */
create or replace function public.social_report(p_org uuid, p_from date, p_to date, p_client uuid default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare res jsonb;
begin
  if not (public.has_org_permission(p_org, 'social.view') or public.has_org_permission(p_org, 'social.publish')) then raise exception 'forbidden'; end if;
  with posts as (
    select * from public.social_posts p where p.org_id = p_org and (p_client is null or p.client_id = p_client)
       and p.published <> '{}' and coalesce(p.scheduled_at, p.updated_at)::date between p_from and p_to),
  latest as (
    select distinct on (m.post_id, m.network) m.* from public.social_metrics m join posts on posts.id = m.post_id order by m.post_id, m.network, m.recorded_at desc)
  select jsonb_build_object(
    'posts', (select count(*) from posts),
    'published_slots', (select count(*) from posts, jsonb_object_keys(posts.published)),
    'with_results', (select count(distinct post_id) from latest),
    'by_network', (select coalesce(jsonb_agg(x), '[]') from (
        select jsonb_build_object('network', l.network, 'posts', count(*), 'reach', sum(l.reach), 'impressions', sum(l.impressions), 'likes', sum(l.likes),
               'comments', sum(l.comments), 'shares', sum(l.shares), 'saves', sum(l.saves), 'clicks', sum(l.clicks), 'video_views', sum(l.video_views),
               'manual', bool_and(l.source = 'manual')) x
          from latest l group by l.network order by l.network) s),
    'top', (select coalesce(jsonb_agg(x), '[]') from (
        select jsonb_build_object('title', p.title, 'network', l.network, 'engagement', coalesce(l.likes, 0) + coalesce(l.comments, 0) + coalesce(l.shares, 0) + coalesce(l.saves, 0), 'reach', l.reach) x
          from latest l join posts p on p.id = l.post_id
         order by coalesce(l.likes, 0) + coalesce(l.comments, 0) + coalesce(l.shares, 0) + coalesce(l.saves, 0) desc limit 5) s))
  into res;
  return res;
end; $$;

-- social media uploads go to the public portfolio bucket under <org>/social/
do $$ begin
  if exists (select 1 from pg_tables where schemaname = 'storage' and tablename = 'objects') then
    execute $p$create policy social_upload on storage.objects for insert to authenticated
      with check (bucket_id = 'portfolio' and (storage.foldername(name))[2] = 'social' and public.has_org_permission(((storage.foldername(name))[1])::uuid, 'social.publish'))$p$;
  end if;
end $$;

revoke execute on function public.social_accounts_guard() from public, anon, authenticated;
revoke execute on function public.social_posts_guard() from public, anon, authenticated;
revoke execute on function public.social_request_review(uuid) from public, anon;
grant execute on function public.social_request_review(uuid) to authenticated;
revoke execute on function public.social_approve_internal(uuid, text) from public, anon;
grant execute on function public.social_approve_internal(uuid, text) to authenticated;
grant execute on function public.social_review_get(text) to anon, authenticated;
grant execute on function public.social_review_decide(text, text, text, text) to anon, authenticated;
revoke execute on function public.social_mark_published(uuid, text, text) from public, anon;
grant execute on function public.social_mark_published(uuid, text, text) to authenticated;
revoke execute on function public.social_add_metrics(uuid, text, jsonb) from public, anon;
grant execute on function public.social_add_metrics(uuid, text, jsonb) to authenticated;
revoke execute on function public.social_report(uuid, date, date, uuid) from public, anon;
grant execute on function public.social_report(uuid, date, date, uuid) to authenticated;
