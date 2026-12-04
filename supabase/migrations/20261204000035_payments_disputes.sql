-- M35: payments completion — disputes, credit-note tracking, reconciliation, finance report.
-- TUNNEL never holds customer money. A dispute freezes the business's settlement line for that order so it is not
-- paid out while open; the outcome is either a refund through the normal refund path or a rejection with a reason.
-- Credit notes are tax documents: TUNNEL does not issue them. Each refund records whether the business's
-- accounting provider issued one and its number.

-- ---------------------------------------------------------------------------
-- Disputes
-- ---------------------------------------------------------------------------
create table public.payment_disputes (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  buyer_org_id uuid not null references public.organizations(id) on delete cascade,
  vendor_org_id uuid not null references public.organizations(id) on delete cascade,
  opened_by uuid references public.profiles(id),
  reason text not null check (reason in ('not_delivered', 'not_as_described', 'quality', 'double_charge', 'other')),
  details text not null check (char_length(details) between 10 and 2000),
  amount_requested int not null check (amount_requested > 0),
  status text not null default 'open' check (status in ('open', 'vendor_replied', 'escalated', 'resolved_refund', 'rejected', 'withdrawn')),
  vendor_reply text check (vendor_reply is null or char_length(vendor_reply) <= 2000),
  resolution_note text check (resolution_note is null or char_length(resolution_note) <= 2000),
  refund_id uuid references public.refunds(id) on delete set null,
  resolved_by uuid references public.profiles(id),
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index payment_disputes_one_active on public.payment_disputes(order_id) where status in ('open', 'vendor_replied', 'escalated');
create index payment_disputes_status on public.payment_disputes(status, created_at desc);
create trigger payment_disputes_touch before update on public.payment_disputes for each row execute function public.touch_updated_at();
alter table public.payment_disputes enable row level security;
-- read only; every change goes through the functions below
create policy payment_disputes_read on public.payment_disputes for select to authenticated
  using (public.can_see_order(order_id) or public.is_platform_staff());

alter table public.settlement_entries add column if not exists on_hold boolean not null default false;

/** Customer opens a dispute on a paid order. One active dispute per order; the business's money for it is held. */
create or replace function public.open_dispute(p_order uuid, p_reason text, p_details text, p_amount int)
returns public.payment_disputes language plpgsql security definer set search_path = public as $$
declare o public.orders; d public.payment_disputes; v_paid int;
begin
  select * into o from public.orders where id = p_order for update;
  if o.id is null or not (public.has_org_permission(o.buyer_org_id, 'orders.purchase') or o.buyer_user_id = auth.uid()) then raise exception 'forbidden'; end if;
  select coalesce(sum(amount - refunded), 0) into v_paid from public.payments where order_id = p_order and status = 'succeeded';
  if v_paid <= 0 then raise exception 'nothing paid'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > v_paid then raise exception 'bad amount'; end if;
  if exists (select 1 from public.payment_disputes where order_id = p_order and status in ('open', 'vendor_replied', 'escalated')) then raise exception 'dispute already open'; end if;
  insert into public.payment_disputes(order_id, buyer_org_id, vendor_org_id, opened_by, reason, details, amount_requested)
  values (p_order, o.buyer_org_id, o.vendor_org_id, auth.uid(), p_reason, trim(p_details), p_amount) returning * into d;
  update public.settlement_entries set on_hold = true, updated_at = now() where order_id = p_order;
  perform public.payment_event(p_order, 'payment:dispute_opened:' || p_amount);
  perform public.log_audit(o.buyer_org_id, 'dispute.open', 'payment_dispute', d.id::text, jsonb_build_object('order', p_order, 'amount', p_amount, 'reason', p_reason));
  perform public.email_enqueue_org('support.dispute_opened', o.vendor_org_id, 'orders.view',
    jsonb_build_object('order_number', o.number, 'amount', p_amount, 'link', '/app/' || (select slug from public.organizations where id = o.vendor_org_id) || '/orders/' || o.id), 'dispute.open:' || d.id);
  return d;
end; $$;

/** Internal: close a dispute and release the hold. */
create or replace function public.dispute_close(p_dispute uuid, p_status text, p_note text, p_refund uuid)
returns public.payment_disputes language plpgsql security definer set search_path = public as $$
declare d public.payment_disputes;
begin
  update public.payment_disputes set status = p_status, resolution_note = nullif(left(trim(coalesce(p_note, '')), 2000), ''),
         refund_id = coalesce(p_refund, refund_id), resolved_by = auth.uid(), resolved_at = now()
   where id = p_dispute returning * into d;
  update public.settlement_entries set on_hold = false, updated_at = now() where order_id = d.order_id;
  perform public.payment_event(d.order_id, 'payment:dispute_' || p_status);
  perform public.email_enqueue('support.dispute_decision', o.buyer_user_id,
    jsonb_build_object('order_number', o.number, 'note', coalesce(d.resolution_note, p_status), 'link', '/orders/' || o.id), 'dispute.close:' || d.id, o.buyer_org_id)
    from public.orders o where o.id = d.order_id;
  return d;
end; $$;

/**
 * Business answers. Accepting refunds the amount through the normal refund path (the business returns the money;
 * TUNNEL holds none). Otherwise the reply is recorded and the customer can escalate to TUNNEL.
 */
create or replace function public.reply_dispute(p_dispute uuid, p_reply text, p_refund int default null)
returns public.payment_disputes language plpgsql security definer set search_path = public as $$
declare d public.payment_disputes; v_pay uuid; v_left int; v_amt int; r public.refunds; v_ref uuid;
begin
  select * into d from public.payment_disputes where id = p_dispute for update;
  if d.id is null or not public.can_manage_order_money(d.vendor_org_id) then raise exception 'forbidden'; end if;
  if d.status not in ('open', 'vendor_replied') then raise exception 'dispute closed'; end if;
  if char_length(trim(coalesce(p_reply, ''))) < 2 then raise exception 'reply required'; end if;
  if p_refund is not null then
    if p_refund <= 0 or p_refund > d.amount_requested then raise exception 'bad amount'; end if;
    v_left := p_refund;
    -- refund across this order's payments, newest first
    for v_pay, v_amt in select id, amount - refunded from public.payments where order_id = d.order_id and status = 'succeeded' and amount > refunded order by created_at desc loop
      exit when v_left <= 0;
      r := public.refund_payment(v_pay, least(v_left, v_amt), 'dispute: ' || left(trim(p_reply), 280));
      v_ref := coalesce(v_ref, r.id); v_left := v_left - least(v_left, v_amt);
    end loop;
    if v_left > 0 then raise exception 'bad amount'; end if;
    update public.payment_disputes set vendor_reply = left(trim(p_reply), 2000) where id = p_dispute;
    d := public.dispute_close(p_dispute, 'resolved_refund', 'vendor refunded ' || p_refund, v_ref);
  else
    update public.payment_disputes set vendor_reply = left(trim(p_reply), 2000), status = 'vendor_replied' where id = p_dispute returning * into d;
    perform public.email_enqueue('support.dispute_update', o.buyer_user_id,
      jsonb_build_object('order_number', o.number, 'note', d.vendor_reply, 'link', '/orders/' || o.id), 'dispute.reply:' || d.id || ':' || d.updated_at, o.buyer_org_id)
      from public.orders o where o.id = d.order_id;
  end if;
  perform public.log_audit(d.vendor_org_id, 'dispute.reply', 'payment_dispute', d.id::text, jsonb_build_object('refund', p_refund));
  return d;
end; $$;

/** Customer: withdraw, or ask TUNNEL to decide. */
create or replace function public.dispute_customer_action(p_dispute uuid, p_action text)
returns public.payment_disputes language plpgsql security definer set search_path = public as $$
declare d public.payment_disputes; o public.orders;
begin
  select * into d from public.payment_disputes where id = p_dispute for update;
  select * into o from public.orders where id = d.order_id;
  if d.id is null or not (public.has_org_permission(d.buyer_org_id, 'orders.purchase') or o.buyer_user_id = auth.uid()) then raise exception 'forbidden'; end if;
  if d.status not in ('open', 'vendor_replied') then raise exception 'dispute closed'; end if;
  if p_action = 'withdraw' then d := public.dispute_close(p_dispute, 'withdrawn', null, null);
  elsif p_action = 'escalate' then update public.payment_disputes set status = 'escalated' where id = p_dispute returning * into d;
  else raise exception 'bad action'; end if;
  perform public.log_audit(d.buyer_org_id, 'dispute.' || p_action, 'payment_dispute', d.id::text, '{}');
  return d;
end; $$;

/** TUNNEL finance decides an escalated (or any active) dispute: refund an amount, or reject with a reason. */
create or replace function public.resolve_dispute(p_dispute uuid, p_refund int, p_note text)
returns public.payment_disputes language plpgsql security definer set search_path = public as $$
declare d public.payment_disputes; v_pay uuid; v_amt int; v_left int; r public.refunds; v_ref uuid;
begin
  if not public.is_finance_staff() then raise exception 'forbidden'; end if;
  select * into d from public.payment_disputes where id = p_dispute for update;
  if d.id is null or d.status not in ('open', 'vendor_replied', 'escalated') then raise exception 'dispute closed'; end if;
  if char_length(trim(coalesce(p_note, ''))) < 5 then raise exception 'reason required'; end if;
  if coalesce(p_refund, 0) > 0 then
    if p_refund > d.amount_requested then raise exception 'bad amount'; end if;
    v_left := p_refund;
    for v_pay, v_amt in select id, amount - refunded from public.payments where order_id = d.order_id and status = 'succeeded' and amount > refunded order by created_at desc loop
      exit when v_left <= 0;
      r := public.refund_payment(v_pay, least(v_left, v_amt), 'dispute decision: ' || left(trim(p_note), 260));
      v_ref := coalesce(v_ref, r.id); v_left := v_left - least(v_left, v_amt);
    end loop;
    if v_left > 0 then raise exception 'bad amount'; end if;
    d := public.dispute_close(p_dispute, 'resolved_refund', p_note, v_ref);
  else
    d := public.dispute_close(p_dispute, 'rejected', p_note, null);
  end if;
  perform public.log_audit(d.vendor_org_id, 'dispute.resolve', 'payment_dispute', d.id::text, jsonb_build_object('refund', p_refund));
  return d;
end; $$;

-- payouts skip money held by an open dispute
create or replace function public.create_payout(p_vendor uuid)
returns public.payouts language plpgsql security definer set search_path = public as $$
declare po public.payouts; v_sum int; v_n int;
begin
  if not public.is_finance_staff() then raise exception 'forbidden'; end if;
  perform pg_advisory_xact_lock(hashtext('payout:' || p_vendor));
  select coalesce(sum(net), 0), count(*) into v_sum, v_n from public.settlement_entries
   where vendor_org_id = p_vendor and status = 'available' and collected_by = 'provider' and not on_hold;
  if v_n = 0 or v_sum <= 0 then raise exception 'nothing to pay out'; end if;
  insert into public.payouts(vendor_org_id, amount, entries, created_by) values (p_vendor, v_sum, v_n, auth.uid()) returning * into po;
  update public.settlement_entries set status = 'in_payout', payout_id = po.id, updated_at = now()
   where vendor_org_id = p_vendor and status = 'available' and collected_by = 'provider' and not on_hold;
  return po;
end; $$;

-- ---------------------------------------------------------------------------
-- Credit notes (issued by the business's accounting provider, recorded here)
-- ---------------------------------------------------------------------------
alter table public.refunds
  add column if not exists credit_note_status text not null default 'awaiting_provider'
    check (credit_note_status in ('awaiting_provider', 'issued', 'not_required')),
  add column if not exists credit_note_ref text check (credit_note_ref is null or char_length(credit_note_ref) between 1 and 60);

create or replace function public.set_credit_note(p_refund uuid, p_status text, p_ref text)
returns public.refunds language plpgsql security definer set search_path = public as $$
declare r public.refunds; v_vendor uuid;
begin
  select * into r from public.refunds where id = p_refund for update;
  select vendor_org_id into v_vendor from public.orders where id = r.order_id;
  if r.id is null or not (public.can_manage_order_money(v_vendor) or public.is_finance_staff()) then raise exception 'forbidden'; end if;
  if p_status not in ('awaiting_provider', 'issued', 'not_required') then raise exception 'bad status'; end if;
  if p_status = 'issued' and char_length(trim(coalesce(p_ref, ''))) < 1 then raise exception 'document number required'; end if;
  update public.refunds set credit_note_status = p_status, credit_note_ref = case when p_status = 'issued' then left(trim(p_ref), 60) end
   where id = p_refund returning * into r;
  perform public.log_audit(v_vendor, 'refund.credit_note', 'refund', r.id::text, jsonb_build_object('status', p_status, 'ref', r.credit_note_ref));
  return r;
end; $$;

-- ---------------------------------------------------------------------------
-- Reconciliation: every place money is recorded must agree
-- ---------------------------------------------------------------------------
create or replace function public.payments_reconcile(p_vendor uuid default null)
returns table(kind text, order_id uuid, order_number text, vendor_org_id uuid, expected bigint, actual bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.is_finance_staff() or (p_vendor is not null and public.has_org_permission(p_vendor, 'finance.view'))) then raise exception 'forbidden'; end if;
  return query
  with o as (select * from public.orders x where p_vendor is null or x.vendor_org_id = p_vendor),
  pay as (select p.order_id, sum(p.amount) filter (where p.status = 'succeeded') gross, sum(p.refunded) filter (where p.status = 'succeeded') refunded,
                 count(*) filter (where p.status = 'succeeded') n
            from public.payments p join o on o.id = p.order_id group by p.order_id),
  ref as (select r.order_id, r.payment_id, sum(r.amount) amt from public.refunds r join o on o.id = r.order_id group by r.order_id, r.payment_id)
  -- 1. customer paid more than the order total (possible double charge)
  select 'overpaid'::text, o.id, o.number, o.vendor_org_id, o.total::bigint, (pay.gross - pay.refunded)::bigint
    from o join pay on pay.order_id = o.id where pay.gross - pay.refunded > o.total
  union all
  -- 2. refunds on a payment don't add up to its refunded amount
  select 'refunds_mismatch', p.order_id, o.number, o.vendor_org_id, p.refunded::bigint, coalesce(ref.amt, 0)::bigint
    from public.payments p join o on o.id = p.order_id left join ref on ref.payment_id = p.id
   where p.refunded <> coalesce(ref.amt, 0)
  union all
  -- 3. order payment status disagrees with its payments
  select 'status_mismatch', o.id, o.number, o.vendor_org_id,
         case when coalesce(pay.gross, 0) = 0 then 0 when pay.gross = pay.refunded then 3 when pay.refunded > 0 then 2 else 1 end::bigint,
         case o.payment_status when 'unpaid' then 0 when 'paid' then 1 when 'partially_refunded' then 2 else 3 end::bigint
    from o left join pay on pay.order_id = o.id
   where (case when coalesce(pay.gross, 0) = 0 then 'unpaid' when pay.gross = pay.refunded then 'refunded' when pay.refunded > 0 then 'partially_refunded' else 'paid' end) <> o.payment_status::text
  union all
  -- 4. settlement line doesn't match what the customer kept paying
  select 'settlement_mismatch', o.id, o.number, o.vendor_org_id, coalesce(pay.gross - pay.refunded, 0)::bigint, s.gross::bigint
    from o join public.settlement_entries s on s.order_id = o.id left join pay on pay.order_id = o.id
   where s.gross <> coalesce(pay.gross - pay.refunded, 0)
  union all
  -- 5. paid order without a settlement line
  select 'settlement_missing', o.id, o.number, o.vendor_org_id, (pay.gross - pay.refunded)::bigint, 0::bigint
    from o join pay on pay.order_id = o.id
   where pay.gross > 0 and not exists (select 1 from public.settlement_entries s where s.order_id = o.id);
end; $$;

-- ---------------------------------------------------------------------------
-- Finance report for a business (or TUNNEL), by month
-- ---------------------------------------------------------------------------
create or replace function public.payments_report(p_vendor uuid default null, p_months int default 6)
returns table(month date, payments int, collected bigint, refunded bigint, commission bigint, net bigint, disputes int)
language plpgsql stable security definer set search_path = public as $$
declare v_from date := (date_trunc('month', now()) - make_interval(months => greatest(1, least(coalesce(p_months, 6), 24)) - 1))::date;
begin
  if not (public.is_finance_staff() or (p_vendor is not null and public.has_org_permission(p_vendor, 'finance.view'))) then raise exception 'forbidden'; end if;
  return query
  with m as (select generate_series(v_from, date_trunc('month', now())::date, interval '1 month')::date mo)
  select m.mo,
    (select count(*)::int from public.payments p where p.status = 'succeeded' and (p_vendor is null or p.vendor_org_id = p_vendor) and date_trunc('month', p.created_at)::date = m.mo),
    (select coalesce(sum(p.amount), 0)::bigint from public.payments p where p.status = 'succeeded' and (p_vendor is null or p.vendor_org_id = p_vendor) and date_trunc('month', p.created_at)::date = m.mo),
    (select coalesce(sum(r.amount), 0)::bigint from public.refunds r join public.orders o on o.id = r.order_id where (p_vendor is null or o.vendor_org_id = p_vendor) and date_trunc('month', r.created_at)::date = m.mo),
    (select coalesce(sum(s.commission + s.commission_vat), 0)::bigint from public.settlement_entries s join public.orders o on o.id = s.order_id
      where (p_vendor is null or s.vendor_org_id = p_vendor) and date_trunc('month', o.created_at)::date = m.mo),
    (select coalesce(sum(s.net), 0)::bigint from public.settlement_entries s join public.orders o on o.id = s.order_id
      where (p_vendor is null or s.vendor_org_id = p_vendor) and date_trunc('month', o.created_at)::date = m.mo),
    (select count(*)::int from public.payment_disputes d where (p_vendor is null or d.vendor_org_id = p_vendor) and date_trunc('month', d.created_at)::date = m.mo)
  from m order by m.mo desc;
end; $$;

revoke execute on function public.dispute_close(uuid, text, text, uuid) from public, anon, authenticated;
revoke execute on function public.open_dispute(uuid, text, text, int) from public, anon;
grant execute on function public.open_dispute(uuid, text, text, int) to authenticated;
revoke execute on function public.reply_dispute(uuid, text, int) from public, anon;
grant execute on function public.reply_dispute(uuid, text, int) to authenticated;
revoke execute on function public.dispute_customer_action(uuid, text) from public, anon;
grant execute on function public.dispute_customer_action(uuid, text) to authenticated;
revoke execute on function public.resolve_dispute(uuid, int, text) from public, anon;
grant execute on function public.resolve_dispute(uuid, int, text) to authenticated;
revoke execute on function public.set_credit_note(uuid, text, text) from public, anon;
grant execute on function public.set_credit_note(uuid, text, text) to authenticated;
revoke execute on function public.payments_reconcile(uuid) from public, anon;
grant execute on function public.payments_reconcile(uuid) to authenticated;
revoke execute on function public.payments_report(uuid, int) from public, anon;
grant execute on function public.payments_report(uuid, int) to authenticated;
