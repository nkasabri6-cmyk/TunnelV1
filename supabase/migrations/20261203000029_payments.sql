-- M29: TUNNEL payment engine — test provider only (no real charges), manual bank transfers, refunds,
-- vendor settlement ledger and payouts.
-- TUNNEL does not hold money (no escrow — docs/RESEARCH.md): with a real provider the payment is split at the provider,
-- the business receives its share and TUNNEL its commission. The ledger records that split per order and the provider's
-- settlements to the business ("payouts"); a bank transfer goes straight to the business, so TUNNEL's commission on it
-- is due from the business instead.
-- A real card provider plugs in later behind the same tables (provider column); until Nader approves one,
-- the only card provider is 'tunnel_test', which never touches card data or money and is allowed only while
-- the feature flag 'payments.test' is on (demo). Bank transfers are confirmed by a person; payouts are records
-- of transfers made outside TUNNEL.

insert into public.feature_flags(key, enabled, description)
values ('payments.test', false, 'Test payment provider (simulated card, no real charges). Demo only.')
on conflict (key) do nothing;

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  buyer_org_id uuid not null references public.organizations(id),
  vendor_org_id uuid not null references public.organizations(id),
  amount int not null check (amount > 0),                    -- agorot incl. VAT
  method text not null check (method in ('test_card', 'bank_transfer')),
  provider text not null check (provider in ('tunnel_test', 'manual')),
  status text not null default 'pending' check (status in ('pending', 'succeeded', 'failed', 'cancelled')),
  reference text check (reference is null or char_length(reference) between 2 and 80),
  failure_reason text check (failure_reason is null or char_length(failure_reason) <= 200),
  test boolean not null default false,
  refunded int not null default 0 check (refunded >= 0),
  created_by uuid references public.profiles(id),
  confirmed_by uuid references public.profiles(id),
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  check (refunded <= amount)
);
create index payments_order on public.payments(order_id);
create unique index payments_one_open on public.payments(order_id) where status = 'pending';

create table public.refunds (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.payments(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  amount int not null check (amount > 0),
  reason text not null check (char_length(reason) between 2 and 300),
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create table public.payouts (
  id uuid primary key default gen_random_uuid(),
  vendor_org_id uuid not null references public.organizations(id),
  amount int not null check (amount >= 0),
  entries int not null default 0,
  status text not null default 'draft' check (status in ('draft', 'paid', 'cancelled')),
  reference text check (reference is null or char_length(reference) between 2 and 80),
  created_by uuid references public.profiles(id),
  paid_by uuid references public.profiles(id),
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

-- one row per paid marketplace order: what TUNNEL holds for the vendor
create table public.settlement_entries (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders(id) on delete cascade,
  vendor_org_id uuid not null references public.organizations(id),
  gross int not null,               -- paid by the customer, incl. VAT, minus refunds
  commission int not null,          -- 10% of the pre-VAT goods value (no shipping), proportional to what's kept
  commission_vat int not null,
  net int not null,                 -- gross - commission - commission_vat
  collected_by text not null default 'provider' check (collected_by in ('provider', 'vendor')),  -- vendor = paid to the business directly; commission due
  status text not null default 'pending' check (status in ('pending', 'available', 'in_payout', 'paid', 'reversed')),
  payout_id uuid references public.payouts(id) on delete set null,
  updated_at timestamptz not null default now()
);
create index settlement_vendor on public.settlement_entries(vendor_org_id, status);

alter table public.payments enable row level security;
alter table public.refunds enable row level security;
alter table public.payouts enable row level security;
alter table public.settlement_entries enable row level security;

/** Who may act for the vendor on money: finance or order managers of the vendor workspace. */
create or replace function public.can_manage_order_money(p_vendor uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.has_org_permission(p_vendor, 'finance.manage') or public.has_org_permission(p_vendor, 'orders.manage');
$$;
create or replace function public.is_finance_staff()
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_platform_staff(array['admin', 'finance']::public.platform_role[]);
$$;

create policy payments_read on public.payments for select to authenticated using (public.can_see_order(order_id) or public.is_finance_staff());
create policy refunds_read on public.refunds for select to authenticated using (public.can_see_order(order_id) or public.is_finance_staff());
create policy settlement_read on public.settlement_entries for select to authenticated
  using (public.has_org_permission(vendor_org_id, 'finance.view') or public.has_org_permission(vendor_org_id, 'finance.manage') or public.is_finance_staff());
create policy payouts_read on public.payouts for select to authenticated
  using (public.has_org_permission(vendor_org_id, 'finance.view') or public.has_org_permission(vendor_org_id, 'finance.manage') or public.is_finance_staff());
-- all writes through the functions below

-- ---------------------------------------------------------------------------
-- internals
-- ---------------------------------------------------------------------------
create or replace function public.order_paid_amount(p_order uuid)
returns int language sql stable security definer set search_path = public as $$
  select coalesce(sum(amount - refunded), 0)::int from public.payments where order_id = p_order and status = 'succeeded';
$$;

/** Recompute the order's payment status and the vendor's settlement entry from the payments. */
create or replace function public.payments_sync(p_order uuid)
returns void language plpgsql security definer set search_path = public as $$
declare o public.orders; v_paid int; v_gross int; v_refunded int; v_comm int; v_status text;
begin
  select * into o from public.orders where id = p_order for update;
  select coalesce(sum(amount), 0), coalesce(sum(refunded), 0) into v_gross, v_refunded from public.payments where order_id = p_order and status = 'succeeded';
  v_paid := v_gross - v_refunded;
  update public.orders set payment_status = case
      when v_gross = 0 then 'unpaid'
      when v_paid = 0 then 'refunded'
      when v_refunded > 0 then 'partially_refunded'
      else 'paid' end::public.payment_status
   where id = p_order;
  if v_gross = 0 then return; end if;
  -- commission shrinks in proportion to what the customer finally kept paying
  v_comm := case when o.total > 0 then round(o.commission::numeric * v_paid / o.total)::int else 0 end;
  select status into v_status from public.settlement_entries where order_id = p_order;
  insert into public.settlement_entries(order_id, vendor_org_id, gross, commission, commission_vat, net, status, collected_by)
  values (p_order, o.vendor_org_id, v_paid, v_comm, round(v_comm * 0.18)::int, v_paid - v_comm - round(v_comm * 0.18)::int,
          case when v_paid = 0 then 'reversed' when o.status = 'completed' then 'available' else 'pending' end,
          case when exists (select 1 from public.payments where order_id = p_order and status = 'succeeded' and provider <> 'manual') then 'provider' else 'vendor' end)
  on conflict (order_id) do update set gross = excluded.gross, commission = excluded.commission, commission_vat = excluded.commission_vat, net = excluded.net,
    collected_by = excluded.collected_by,
    status = case when settlement_entries.status in ('in_payout', 'paid') then settlement_entries.status else excluded.status end, updated_at = now();
end; $$;

/** Completing an order releases its money for the next payout. */
create or replace function public.payments_on_order()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'completed' and old.status is distinct from 'completed' then
    update public.settlement_entries set status = 'available', updated_at = now() where order_id = new.id and status = 'pending' and net > 0;
  end if;
  return new;
end; $$;
create trigger orders_payments after update of status on public.orders for each row execute function public.payments_on_order();

create or replace function public.payment_event(p_order uuid, p_note text)
returns void language sql security definer set search_path = public as $$
  insert into public.order_events(order_id, actor_id, from_status, to_status, note)
  select id, auth.uid(), status, status, p_note from public.orders where id = p_order;
$$;

-- ---------------------------------------------------------------------------
-- customer
-- ---------------------------------------------------------------------------
/** What's still due on an order the customer may pay now (confirmed by the business, not cancelled). */
create or replace function public.order_amount_due(p_order uuid)
returns int language sql stable security definer set search_path = public as $$
  select case when o.status in ('accepted', 'in_production', 'ready', 'shipped', 'delivered', 'completed')
              then greatest(o.total - (select coalesce(sum(amount), 0) from public.payments p where p.order_id = o.id and p.status = 'succeeded'), 0)
              else 0 end::int
    from public.orders o where o.id = p_order;
$$;

/**
 * Test card payment (demo): no card data, no money. p_outcome 'success' or 'decline' simulates the bank's answer.
 * Refused unless the 'payments.test' flag is on — Production keeps it off.
 */
create or replace function public.pay_order_test(p_order uuid, p_outcome text)
returns public.payments language plpgsql security definer set search_path = public as $$
declare o public.orders; v_due int; p public.payments;
begin
  if not coalesce((select enabled from public.feature_flags where key = 'payments.test'), false) then raise exception 'payments not available'; end if;
  select * into o from public.orders where id = p_order for update;
  if o.id is null or not (public.has_org_permission(o.buyer_org_id, 'orders.purchase') or o.buyer_user_id = auth.uid()) then raise exception 'forbidden'; end if;
  if p_outcome not in ('success', 'decline') then raise exception 'bad outcome'; end if;
  v_due := public.order_amount_due(p_order);
  if v_due <= 0 then raise exception 'nothing to pay'; end if;
  if exists (select 1 from public.payments where order_id = p_order and status = 'pending') then raise exception 'payment in progress'; end if;
  insert into public.payments(order_id, buyer_org_id, vendor_org_id, amount, method, provider, status, failure_reason, test, created_by, confirmed_at)
  values (p_order, o.buyer_org_id, o.vendor_org_id, v_due, 'test_card', 'tunnel_test',
          case when p_outcome = 'success' then 'succeeded' else 'failed' end,
          case when p_outcome = 'decline' then 'card_declined' end, true, auth.uid(), now())
  returning * into p;
  if p.status = 'succeeded' then
    perform public.payments_sync(p_order);
    perform public.payment_event(p_order, 'payment:test_card:' || v_due);
    perform public.email_enqueue('pay.success', o.buyer_user_id, jsonb_build_object('amount', v_due, 'order_number', o.number, 'link', '/orders/' || o.id), 'pay.success:' || p.id, o.buyer_org_id);
  else
    perform public.email_enqueue('pay.failed', o.buyer_user_id, jsonb_build_object('order_number', o.number, 'reason', 'card_declined', 'link', '/orders/' || o.id), 'pay.failed:' || p.id, o.buyer_org_id);
  end if;
  return p;
end; $$;

/** Customer reports a bank transfer; the business (or TUNNEL finance) confirms it was received. */
create or replace function public.report_bank_transfer(p_order uuid, p_reference text)
returns public.payments language plpgsql security definer set search_path = public as $$
declare o public.orders; v_due int; p public.payments;
begin
  select * into o from public.orders where id = p_order for update;
  if o.id is null or not (public.has_org_permission(o.buyer_org_id, 'orders.purchase') or o.buyer_user_id = auth.uid()) then raise exception 'forbidden'; end if;
  v_due := public.order_amount_due(p_order);
  if v_due <= 0 then raise exception 'nothing to pay'; end if;
  if char_length(trim(coalesce(p_reference, ''))) < 2 then raise exception 'reference required'; end if;
  insert into public.payments(order_id, buyer_org_id, vendor_org_id, amount, method, provider, status, reference, created_by)
  values (p_order, o.buyer_org_id, o.vendor_org_id, v_due, 'bank_transfer', 'manual', 'pending', left(trim(p_reference), 80), auth.uid())
  returning * into p;
  perform public.payment_event(p_order, 'payment:transfer_reported:' || v_due);
  perform public.email_enqueue_org('pay.request', o.vendor_org_id, 'orders.manage',
    jsonb_build_object('vendor_name', (select name from public.organizations where id = o.buyer_org_id), 'amount', v_due, 'order_number', o.number,
                       'link', '/app/' || (select slug from public.organizations where id = o.vendor_org_id) || '/orders/' || o.id),
    'pay.transfer_reported:' || p.id);
  return p;
end; $$;

create or replace function public.confirm_bank_transfer(p_payment uuid, p_received boolean, p_note text default null)
returns public.payments language plpgsql security definer set search_path = public as $$
declare p public.payments; o public.orders;
begin
  select * into p from public.payments where id = p_payment for update;
  if p.id is null or p.method <> 'bank_transfer' or p.status <> 'pending' then raise exception 'not pending'; end if;
  if not (public.can_manage_order_money(p.vendor_org_id) or public.is_finance_staff()) then raise exception 'forbidden'; end if;
  update public.payments set status = case when p_received then 'succeeded' else 'cancelled' end,
         failure_reason = case when p_received then null else left(coalesce(p_note, 'not_received'), 200) end,
         confirmed_by = auth.uid(), confirmed_at = now()
   where id = p_payment returning * into p;
  select * into o from public.orders where id = p.order_id;
  perform public.payments_sync(p.order_id);
  perform public.payment_event(p.order_id, case when p_received then 'payment:transfer_confirmed:' || p.amount else 'payment:transfer_not_received' end);
  if p_received then
    perform public.email_enqueue('pay.success', o.buyer_user_id, jsonb_build_object('amount', p.amount, 'order_number', o.number, 'link', '/orders/' || o.id), 'pay.success:' || p.id, o.buyer_org_id);
  else
    perform public.email_enqueue('pay.failed', o.buyer_user_id, jsonb_build_object('order_number', o.number, 'reason', coalesce(p_note, 'not_received'), 'link', '/orders/' || o.id), 'pay.failed:' || p.id, o.buyer_org_id);
  end if;
  return p;
end; $$;

/** Refund part or all of a successful payment (business finance or TUNNEL finance). Test payments refund instantly. */
create or replace function public.refund_payment(p_payment uuid, p_amount int, p_reason text)
returns public.refunds language plpgsql security definer set search_path = public as $$
declare p public.payments; o public.orders; r public.refunds; v_entry text;
begin
  select * into p from public.payments where id = p_payment for update;
  if p.id is null or p.status <> 'succeeded' then raise exception 'not refundable'; end if;
  if not (public.can_manage_order_money(p.vendor_org_id) or public.is_finance_staff()) then raise exception 'forbidden'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > p.amount - p.refunded then raise exception 'bad amount'; end if;
  if char_length(trim(coalesce(p_reason, ''))) < 2 then raise exception 'reason required'; end if;
  select status into v_entry from public.settlement_entries where order_id = p.order_id;
  if v_entry = 'paid' and not public.is_finance_staff() then raise exception 'already paid out — TUNNEL finance handles it'; end if;
  update public.payments set refunded = refunded + p_amount where id = p_payment returning * into p;
  insert into public.refunds(payment_id, order_id, amount, reason, created_by) values (p.id, p.order_id, p_amount, left(trim(p_reason), 300), auth.uid()) returning * into r;
  perform public.payments_sync(p.order_id);
  perform public.payment_event(p.order_id, 'payment:refund:' || p_amount);
  select * into o from public.orders where id = p.order_id;
  perform public.email_enqueue('pay.refund_confirmed', o.buyer_user_id, jsonb_build_object('amount', p_amount, 'order_number', o.number, 'link', '/orders/' || o.id), 'pay.refund:' || r.id, o.buyer_org_id);
  return r;
end; $$;

-- ---------------------------------------------------------------------------
-- TUNNEL finance: payouts (records of transfers made outside TUNNEL)
-- ---------------------------------------------------------------------------
create or replace function public.create_payout(p_vendor uuid)
returns public.payouts language plpgsql security definer set search_path = public as $$
declare po public.payouts; v_sum int; v_n int;
begin
  if not public.is_finance_staff() then raise exception 'forbidden'; end if;
  perform pg_advisory_xact_lock(hashtext('payout:' || p_vendor));
  select coalesce(sum(net), 0), count(*) into v_sum, v_n from public.settlement_entries where vendor_org_id = p_vendor and status = 'available' and collected_by = 'provider';
  if v_n = 0 or v_sum <= 0 then raise exception 'nothing to pay out'; end if;
  insert into public.payouts(vendor_org_id, amount, entries, created_by) values (p_vendor, v_sum, v_n, auth.uid()) returning * into po;
  update public.settlement_entries set status = 'in_payout', payout_id = po.id, updated_at = now() where vendor_org_id = p_vendor and status = 'available' and collected_by = 'provider';
  return po;
end; $$;

create or replace function public.mark_payout(p_payout uuid, p_paid boolean, p_reference text default null)
returns public.payouts language plpgsql security definer set search_path = public as $$
declare po public.payouts;
begin
  if not public.is_finance_staff() then raise exception 'forbidden'; end if;
  select * into po from public.payouts where id = p_payout for update;
  if po.id is null or po.status <> 'draft' then raise exception 'not a draft'; end if;
  if p_paid and char_length(trim(coalesce(p_reference, ''))) < 2 then raise exception 'reference required'; end if;
  update public.payouts set status = case when p_paid then 'paid' else 'cancelled' end, reference = nullif(left(trim(coalesce(p_reference, '')), 80), ''),
         paid_by = case when p_paid then auth.uid() end, paid_at = case when p_paid then now() end
   where id = p_payout returning * into po;
  update public.settlement_entries set status = case when p_paid then 'paid' else 'available' end, payout_id = case when p_paid then payout_id end, updated_at = now()
   where payout_id = p_payout;
  perform public.log_audit(po.vendor_org_id, case when p_paid then 'payout.paid' else 'payout.cancelled' end, 'payout', po.id::text, jsonb_build_object('amount', po.amount, 'reference', po.reference));
  if p_paid then
    perform public.email_enqueue_org('pay.payout', po.vendor_org_id, 'finance.view', jsonb_build_object('amount', po.amount, 'reference', po.reference), 'pay.payout:' || po.id);
  end if;
  return po;
end; $$;

revoke execute on function public.payments_sync(uuid) from public, anon, authenticated;
revoke execute on function public.payments_on_order() from public, anon, authenticated;
revoke execute on function public.payment_event(uuid, text) from public, anon, authenticated;
revoke execute on function public.order_paid_amount(uuid) from public, anon;
revoke execute on function public.order_amount_due(uuid) from public, anon;
revoke execute on function public.pay_order_test(uuid, text) from public, anon;
revoke execute on function public.report_bank_transfer(uuid, text) from public, anon;
revoke execute on function public.confirm_bank_transfer(uuid, boolean, text) from public, anon;
revoke execute on function public.refund_payment(uuid, int, text) from public, anon;
revoke execute on function public.create_payout(uuid) from public, anon;
revoke execute on function public.mark_payout(uuid, boolean, text) from public, anon;
grant execute on function public.order_amount_due(uuid) to authenticated;
grant execute on function public.order_paid_amount(uuid) to authenticated;
grant execute on function public.pay_order_test(uuid, text) to authenticated;
grant execute on function public.report_bank_transfer(uuid, text) to authenticated;
grant execute on function public.confirm_bank_transfer(uuid, boolean, text) to authenticated;
grant execute on function public.refund_payment(uuid, int, text) to authenticated;
grant execute on function public.create_payout(uuid) to authenticated;
grant execute on function public.mark_payout(uuid, boolean, text) to authenticated;
