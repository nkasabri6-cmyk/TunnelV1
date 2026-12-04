-- M50: support completion.
--   Escalation (20.10): the person who opened a request — or a support agent — can escalate it to a TUNNEL manager with a
--   reason. Priority becomes urgent, the request shows as escalated, and a note goes into the thread.
--   Rating (20.12): after a request is resolved or closed, the person who opened it rates the service 1–5 with an optional
--   comment, once. TUNNEL managers see the average.
--   Attachments (20.8) use the existing secure files (entity 'ticket'); this migration only adds the screens' data.

alter table public.support_tickets
  add column if not exists escalated_at timestamptz,
  add column if not exists escalation_reason text check (escalation_reason is null or char_length(escalation_reason) between 3 and 500),
  add column if not exists rating int check (rating is null or rating between 1 and 5),
  add column if not exists rating_comment text check (rating_comment is null or char_length(rating_comment) <= 1000),
  add column if not exists rated_at timestamptz;
create index if not exists support_tickets_escalated on public.support_tickets(escalated_at) where escalated_at is not null;

create or replace function public.escalate_ticket(p_ticket uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare t public.support_tickets; v_staff boolean := public.is_platform_staff(array['support', 'admin']::public.platform_role[]);
begin
  select * into t from public.support_tickets where id = p_ticket;
  if t.id is null or not (t.created_by = auth.uid() or v_staff) then raise exception 'forbidden'; end if;
  if t.status = 'closed' then raise exception 'closed'; end if;
  if t.escalated_at is not null then raise exception 'already escalated'; end if;
  if char_length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'reason required'; end if;
  update public.support_tickets set escalated_at = now(), escalation_reason = left(trim(p_reason), 500), priority = 'urgent',
         status = case when status in ('resolved', 'waiting_customer') then 'open' else status end, updated_at = now()
   where id = p_ticket;
  insert into public.ticket_messages(ticket_id, author_id, is_staff, internal, body)
  values (p_ticket, auth.uid(), v_staff, false, '⚑ ' || left(trim(p_reason), 500));
  insert into public.audit_logs(actor_id, org_id, action, entity, entity_id, data)
  values (auth.uid(), t.org_id, 'support.escalate', 'support_ticket', p_ticket::text, jsonb_build_object('reason', left(trim(p_reason), 500)));
end; $$;

create or replace function public.rate_ticket(p_ticket uuid, p_rating int, p_comment text default null)
returns void language plpgsql security definer set search_path = public as $$
declare t public.support_tickets;
begin
  select * into t from public.support_tickets where id = p_ticket;
  if t.id is null or t.created_by <> auth.uid() then raise exception 'forbidden'; end if;
  if t.status not in ('resolved', 'closed') then raise exception 'not resolved'; end if;
  if t.rated_at is not null then raise exception 'already rated'; end if;
  if p_rating is null or p_rating not between 1 and 5 then raise exception 'invalid rating'; end if;
  update public.support_tickets set rating = p_rating, rating_comment = nullif(left(trim(coalesce(p_comment, '')), 1000), ''), rated_at = now()
   where id = p_ticket;
end; $$;

/** Service quality for TUNNEL managers: average rating and count over a period, escalations open. */
create or replace function public.support_quality(p_days int default 90)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when public.is_platform_staff(array['support', 'admin']::public.platform_role[]) then jsonb_build_object(
    'rated', count(*) filter (where rated_at > now() - make_interval(days => greatest(coalesce(p_days, 90), 1))),
    'avg', round(avg(rating) filter (where rated_at > now() - make_interval(days => greatest(coalesce(p_days, 90), 1))), 2),
    'escalated_open', count(*) filter (where escalated_at is not null and status in ('open', 'waiting_customer'))) end
  from public.support_tickets;
$$;

-- support_tickets has no update policy: rating and escalation change only through the functions above.

revoke execute on function public.escalate_ticket(uuid, text), public.rate_ticket(uuid, int, text), public.support_quality(int) from public, anon;
grant execute on function public.escalate_ticket(uuid, text), public.rate_ticket(uuid, int, text), public.support_quality(int) to authenticated;
