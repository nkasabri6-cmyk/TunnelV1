-- M39: Creative Network — the Behance-style side of TUNNEL, built on published portfolio work.
-- People appreciate and save work into collections, follow businesses and creators, comment, and go straight from a
-- piece of work to ordering a similar service. Businesses credit partners on a project; a credit shows only after the
-- tagged business accepts it. Counts come from real rows only.

alter table public.portfolio_items add column if not exists video_url text
  check (video_url is null or (video_url ~ '^https://[^\s]+$' and char_length(video_url) <= 300));
alter table public.portfolio_items add column if not exists tags text[] not null default '{}' check (cardinality(tags) <= 12);

create table public.work_likes (
  user_id uuid not null references public.profiles(id) on delete cascade,
  item_id uuid not null references public.portfolio_items(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, item_id)
);
create index work_likes_item on public.work_likes(item_id);
alter table public.work_likes enable row level security;
create policy work_likes_own on public.work_likes for all to authenticated using (user_id = auth.uid())
  with check (user_id = auth.uid() and exists (select 1 from public.portfolio_items p where p.id = item_id and p.published and public.is_public_vendor(p.org_id)));

create table public.work_collections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  created_at timestamptz not null default now(),
  unique (user_id, name)
);
alter table public.work_collections enable row level security;
create policy work_collections_own on public.work_collections for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create table public.work_saves (
  collection_id uuid not null references public.work_collections(id) on delete cascade,
  item_id uuid not null references public.portfolio_items(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (collection_id, item_id)
);
alter table public.work_saves enable row level security;
create policy work_saves_own on public.work_saves for all to authenticated
  using (exists (select 1 from public.work_collections c where c.id = collection_id and c.user_id = auth.uid()))
  with check (exists (select 1 from public.work_collections c where c.id = collection_id and c.user_id = auth.uid())
              and exists (select 1 from public.portfolio_items p where p.id = item_id and p.published and public.is_public_vendor(p.org_id)));

create table public.org_follows (
  user_id uuid not null references public.profiles(id) on delete cascade,
  org_id uuid not null references public.organizations(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, org_id)
);
create index org_follows_org on public.org_follows(org_id);
alter table public.org_follows enable row level security;
create policy org_follows_own on public.org_follows for all to authenticated using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.is_public_vendor(org_id) and not public.is_org_member(org_id));

create table public.work_comments (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.portfolio_items(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 2 and 1000),
  hidden boolean not null default false,
  created_at timestamptz not null default now()
);
create index work_comments_item on public.work_comments(item_id, created_at);
alter table public.work_comments enable row level security;
create policy work_comments_public on public.work_comments for select to anon, authenticated
  using (not hidden and exists (select 1 from public.portfolio_items p where p.id = item_id and p.published and public.is_public_vendor(p.org_id)));
create policy work_comments_owner on public.work_comments for select to authenticated
  using (exists (select 1 from public.portfolio_items p where p.id = item_id and public.has_org_permission(p.org_id, 'catalog.manage')));
create policy work_comments_insert on public.work_comments for insert to authenticated
  with check (user_id = auth.uid() and not hidden and exists (select 1 from public.portfolio_items p where p.id = item_id and p.published and public.is_public_vendor(p.org_id)));
create policy work_comments_delete_own on public.work_comments for delete to authenticated using (user_id = auth.uid());
/** The business that owns the work may hide a comment (not edit it). */
create or replace function public.hide_work_comment(p_comment uuid, p_hidden boolean)
returns void language plpgsql security definer set search_path = public as $$
declare v_org uuid;
begin
  select p.org_id into v_org from public.work_comments c join public.portfolio_items p on p.id = c.item_id where c.id = p_comment;
  if v_org is null or not public.has_org_permission(v_org, 'catalog.manage') then raise exception 'forbidden'; end if;
  update public.work_comments set hidden = p_hidden where id = p_comment;
  perform public.log_audit(v_org, 'work.comment_hidden', 'work_comment', p_comment::text, jsonb_build_object('hidden', p_hidden));
end; $$;

create table public.work_credits (
  item_id uuid not null references public.portfolio_items(id) on delete cascade,
  org_id uuid not null references public.organizations(id) on delete cascade,
  role text not null check (char_length(role) between 2 and 60),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  primary key (item_id, org_id)
);
alter table public.work_credits enable row level security;
create policy work_credits_public on public.work_credits for select to anon, authenticated using (status = 'accepted');
create policy work_credits_members on public.work_credits for select to authenticated
  using (public.is_org_member(org_id) or exists (select 1 from public.portfolio_items p where p.id = item_id and public.is_org_member(p.org_id)));
create policy work_credits_owner_write on public.work_credits for insert to authenticated
  with check (status = 'pending' and public.is_public_vendor(org_id)
              and exists (select 1 from public.portfolio_items p where p.id = item_id and public.has_org_permission(p.org_id, 'catalog.manage') and p.org_id <> work_credits.org_id));
create policy work_credits_owner_delete on public.work_credits for delete to authenticated
  using (exists (select 1 from public.portfolio_items p where p.id = item_id and public.has_org_permission(p.org_id, 'catalog.manage')) or public.has_org_permission(org_id, 'catalog.manage'));
/** The tagged business accepts or declines being credited. */
create or replace function public.answer_work_credit(p_item uuid, p_org uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.has_org_permission(p_org, 'catalog.manage') then raise exception 'forbidden'; end if;
  update public.work_credits set status = case when p_accept then 'accepted' else 'declined' end where item_id = p_item and org_id = p_org and status = 'pending';
  if not found then raise exception 'no pending credit'; end if;
end; $$;

/** Explore feed: published work of live businesses, with real counts. Sort: recent | popular; optionally only followed businesses. */
create or replace function public.work_feed(p_category uuid default null, p_sort text default 'recent', p_following boolean default false, p_q text default null, p_limit int default 24, p_offset int default 0)
returns table(id uuid, title text, images text[], video_url text, category_id uuid, org_id uuid, org_slug text, org_name text, likes int, comments int, created_at timestamptz, liked boolean)
language sql stable security definer set search_path = public as $$
  select p.id, p.title, p.images, p.video_url, p.category_id, o.id, o.slug::text, o.name::text,
         (select count(*)::int from public.work_likes l where l.item_id = p.id),
         (select count(*)::int from public.work_comments c where c.item_id = p.id and not c.hidden),
         p.created_at,
         exists (select 1 from public.work_likes l where l.item_id = p.id and l.user_id = auth.uid())
    from public.portfolio_items p join public.organizations o on o.id = p.org_id
   where p.published and o.vendor_status = 'approved' and o.status = 'active'
     and (p_category is null or p.category_id = p_category or p.category_id in (select c.id from public.categories c where c.parent_id = p_category))
     and (not p_following or exists (select 1 from public.org_follows f where f.org_id = o.id and f.user_id = auth.uid()))
     and (p_q is null or p.title ilike '%' || p_q || '%' or o.name ilike '%' || p_q || '%' or p.tags && array[lower(p_q)])
   order by case when p_sort = 'popular' then (select count(*) from public.work_likes l where l.item_id = p.id) end desc nulls last, p.created_at desc
   limit least(greatest(coalesce(p_limit, 24), 1), 60) offset greatest(coalesce(p_offset, 0), 0);
$$;

/** Public counts for a business profile. */
create or replace function public.org_social_counts(p_org uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'followers', (select count(*) from public.org_follows where org_id = p_org),
    'works', (select count(*) from public.portfolio_items where org_id = p_org and published),
    'appreciations', (select count(*) from public.work_likes l join public.portfolio_items p on p.id = l.item_id where p.org_id = p_org and p.published),
    'following', exists (select 1 from public.org_follows where org_id = p_org and user_id = auth.uid()))
  where public.is_public_vendor(p_org);
$$;

revoke execute on function public.hide_work_comment(uuid, boolean) from public, anon;
grant execute on function public.hide_work_comment(uuid, boolean) to authenticated;
revoke execute on function public.answer_work_credit(uuid, uuid, boolean) from public, anon;
grant execute on function public.answer_work_credit(uuid, uuid, boolean) to authenticated;
grant execute on function public.work_feed(uuid, text, boolean, text, int, int) to anon, authenticated;
grant execute on function public.org_social_counts(uuid) to anon, authenticated;

/**
 * Everything the work page needs beyond the item: appreciations, comments (author shown as first name + initial),
 * accepted credits with business names. Hidden comments are included only for the owning business.
 */
create or replace function public.work_item_meta(p_item uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'org', (select jsonb_build_object('id', o.id, 'slug', o.slug, 'name', o.name) from public.organizations o where o.id = p.org_id),
    'likes', (select count(*) from public.work_likes where item_id = p.id),
    'liked', exists (select 1 from public.work_likes where item_id = p.id and user_id = auth.uid()),
    'owner', auth.uid() is not null and public.has_org_permission(p.org_id, 'catalog.manage'),
    'comments', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'body', c.body, 'at', c.created_at, 'hidden', c.hidden, 'mine', c.user_id = auth.uid(),
                   'author', coalesce(split_part(pr.full_name, ' ', 1) || coalesce(' ' || left(nullif(split_part(pr.full_name, ' ', 2), ''), 1) || '.', ''), '—')) order by c.created_at), '[]')
                  from public.work_comments c left join public.profiles pr on pr.id = c.user_id
                 where c.item_id = p.id and (not c.hidden or (auth.uid() is not null and public.has_org_permission(p.org_id, 'catalog.manage')))),
    'credits', (select coalesce(jsonb_agg(jsonb_build_object('name', o.name, 'slug', o.slug, 'role', w.role)), '[]')
                  from public.work_credits w join public.organizations o on o.id = w.org_id where w.item_id = p.id and w.status = 'accepted' and public.is_public_vendor(o.id)))
  from public.portfolio_items p where p.id = p_item and p.published and public.is_public_vendor(p.org_id);
$$;
grant execute on function public.work_item_meta(uuid) to anon, authenticated;
