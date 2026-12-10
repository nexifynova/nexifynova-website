-- ============================================================
-- 20261217_deals_and_payments.sql
-- ------------------------------------------------------------
-- Phase 2 - chat & deal finalization.
--
--   1. public.deals    -> one agreed deal per client + service
--                         (created from the admin Live Chat pane
--                         with "Finalize Deal")
--   2. public.payments -> every proof-of-payment upload against a
--                         deal, waiting for the admin to approve it
--   3. Balance engine  -> remaining_amount is always
--                         total - advance - approved installments,
--                         maintained by triggers so no screen has to
--                         (and no screen may) invent its own number
--   4. Storage bucket  -> payment-screenshots
--
-- Why a new table instead of reusing public.orders:
--   orders is the legacy order-CRM row (order_id_string, status
--   'in_process', payment_status 'unpaid') and is driven from
--   Admin > Orders. A deal is the financial agreement that comes out
--   of a chat, and it has its own lifecycle
--   (pending -> agreed -> active -> completed) plus N installments.
--   Keeping them apart means the existing Orders / Slips / Revenue
--   screens keep working untouched, and a deal can be linked back to
--   an order later if the business decides to.
--
-- MONEY RULE (important, documented once here and repeated at the
-- trigger): advance_amount is part of total_amount. It is settled by
-- a payment row of type 'advance', so the balance engine only counts
-- 'installment' and 'full' rows. Counting the advance row as well
-- would subtract the same money twice.
--
-- Every statement is idempotent: the file can be re-run after a
-- partial failure without losing deals, payments or policies.
-- ============================================================

-- ------------------------------------------------------------
-- 1. DEALS
-- ------------------------------------------------------------
create table if not exists public.deals (
    id                 uuid primary key default gen_random_uuid(),
    -- Whose deal it is. on delete cascade: removing the account
    -- removes the financial record with it.
    client_id          uuid not null references auth.users (id) on delete cascade,
    -- Kept next to the name so a later price change on the service
    -- never rewrites history.
    service_id         uuid references public.services (id) on delete set null,
    service_name       text not null default 'General Inquiry',
    total_amount       numeric(12,2) not null default 0,
    advance_amount     numeric(12,2) not null default 0,
    remaining_amount   numeric(12,2) not null default 0,
    installments_count integer not null default 1,
    status             text not null default 'pending',
    -- Free-text terms shown to the client (scope, deadline, notes).
    notes              text DEFAULT NULL,
    created_by         uuid DEFAULT NULL,
    created_at         timestamptz not null default now(),
    updated_at         timestamptz not null default now(),
    constraint deals_status_check
        check (status in ('pending', 'agreed', 'active', 'completed')),
    constraint deals_amounts_check
        check (total_amount >= 0 and advance_amount >= 0 and remaining_amount >= 0),
    constraint deals_advance_check
        check (advance_amount <= total_amount),
    constraint deals_installments_check
        check (installments_count between 1 and 120)
);

comment on table public.deals is
    'A finalized deal: total price, agreed advance and how many installments cover the rest.';
comment on column public.deals.advance_amount is
    'Agreed advance. Part of total_amount, settled by a payments row of type advance.';
comment on column public.deals.remaining_amount is
    'Kept by trigger: greatest(total_amount - advance_amount - approved installments, 0).';

-- ------------------------------------------------------------
-- 2. PAYMENTS
-- ------------------------------------------------------------
create table if not exists public.payments (
    id             uuid primary key default gen_random_uuid(),
    deal_id        uuid not null references public.deals (id) on delete cascade,
    -- Denormalised owner so row level security and the client
    -- dashboard never need a join. Filled from deals when omitted.
    client_id      uuid references auth.users (id) on delete set null,
    amount_paid    numeric(12,2) not null,
    payment_type   text not null default 'installment',
    -- Proof of payment (screenshot / receipt) in the payment-screenshots bucket.
    screenshot_url text DEFAULT NULL,
    -- Bank transfer / Easypaisa / JazzCash, copied from payment_methods if chosen.
    method         text DEFAULT NULL,
    client_note    text DEFAULT NULL,
    status         text not null default 'pending_approval',
    -- Filled by the admin decision.
    admin_note     text DEFAULT NULL,
    reviewed_by    uuid DEFAULT NULL,
    reviewed_at    timestamptz DEFAULT NULL,
    created_at     timestamptz not null default now(),
    constraint payments_amount_check check (amount_paid > 0),
    constraint payments_type_check
        check (payment_type in ('advance', 'installment', 'full')),
    constraint payments_status_check
        check (status in ('pending_approval', 'approved', 'rejected'))
);

comment on table public.payments is
    'A payment proof uploaded by the client for a deal; the admin approves or rejects it.';
comment on column public.payments.status is
    'pending_approval -> approved (counts towards the deal) | rejected (kept for the audit trail).';

-- ------------------------------------------------------------
-- 3. BALANCE ENGINE
-- ------------------------------------------------------------
-- One function owns the arithmetic. The admin finalize form, the
-- payment approval button and any future screen all end up here.
--
-- p_settle = false is used when the deal itself is created or its
-- amounts are corrected: a deal must not be marked "completed" just
-- because the admin typed advance = total before anything was paid.
create or replace function public.deals_recalculate_balance(p_deal_id uuid, p_settle boolean default true)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    v_total       numeric := 0;
    v_advance     numeric := 0;
    v_installment numeric := 0;
    v_approved    integer := 0;
    v_remaining   numeric := 0;
    v_status      text;
begin
    select coalesce(total_amount, 0), coalesce(advance_amount, 0), status
      into v_total, v_advance, v_status
      from public.deals
     where id = p_deal_id;

    if not found then
        return;
    end if;

    -- Only installment / full rows move the balance: the advance is
    -- already subtracted through deals.advance_amount. Every approved
    -- row (including the advance) still proves the deal is running.
    select coalesce(sum(case when payment_type in ('installment', 'full')
                             then amount_paid else 0 end), 0),
           count(*)
      into v_installment, v_approved
      from public.payments
     where deal_id = p_deal_id
       and status = 'approved';

    v_remaining := greatest(v_total - v_advance - v_installment, 0);

    if p_settle then
        if v_remaining = 0 and v_total > 0 and v_status in ('pending', 'agreed', 'active') then
            v_status := 'completed';
        elsif v_approved > 0 and v_status = 'pending' then
            -- The client put money down: the deal is no longer a draft.
            v_status := 'active';
        end if;
    end if;

    update public.deals
       set remaining_amount = v_remaining,
           status = v_status,
           updated_at = now()
     where id = p_deal_id;
end;
$$;

-- Runs when the deal is created or when the admin corrects the
-- total / advance. Column-scoped on purpose: the update inside
-- deals_recalculate_balance() only touches remaining_amount /
-- status, so it can never re-trigger itself.
create or replace function public.deals_after_amount_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    perform public.deals_recalculate_balance(new.id, false);
    return new;
end;
$$;

drop trigger if exists deals_recalc_on_insert on public.deals;
create trigger deals_recalc_on_insert
    after insert on public.deals
    for each row execute function public.deals_after_amount_change();

drop trigger if exists deals_recalc_on_amount_change on public.deals;
create trigger deals_recalc_on_amount_change
    after update of total_amount, advance_amount on public.deals
    for each row
    when (new.total_amount is distinct from old.total_amount
          or new.advance_amount is distinct from old.advance_amount)
    execute function public.deals_after_amount_change();

-- Every payment insert / approval / rejection / delete re-balances.
create or replace function public.payments_after_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    if tg_op = 'DELETE' then
        perform public.deals_recalculate_balance(old.deal_id);
        return old;
    end if;

    perform public.deals_recalculate_balance(new.deal_id);
    if tg_op = 'UPDATE' and new.deal_id is distinct from old.deal_id then
        perform public.deals_recalculate_balance(old.deal_id);
    end if;
    return new;
end;
$$;

drop trigger if exists payments_recalc_on_change on public.payments;
create trigger payments_recalc_on_change
    after insert or update or delete on public.payments
    for each row execute function public.payments_after_change();

-- A client uploads a proof for their own deal, so client_id can be
-- derived instead of trusted with whatever the browser sends.
create or replace function public.payments_fill_client()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    if new.client_id is null then
        select client_id into new.client_id from public.deals where id = new.deal_id;
    end if;
    return new;
end;
$$;

drop trigger if exists payments_fill_client on public.payments;
create trigger payments_fill_client
    before insert on public.payments
    for each row execute function public.payments_fill_client();

-- ------------------------------------------------------------
-- 4. INDEXES
-- ------------------------------------------------------------
create index if not exists deals_client_idx
    on public.deals (client_id, created_at desc);
create index if not exists deals_service_idx
    on public.deals (service_id);
create index if not exists deals_status_idx
    on public.deals (status, created_at desc);

create index if not exists payments_deal_idx
    on public.payments (deal_id, created_at desc);
create index if not exists payments_client_idx
    on public.payments (client_id, created_at desc);
-- The admin approval queue only ever reads this slice.
create index if not exists payments_pending_idx
    on public.payments (created_at desc) where status = 'pending_approval';

-- ------------------------------------------------------------
-- 5. ROW LEVEL SECURITY
-- ------------------------------------------------------------
-- deals: the client reads their own; only the admin creates or edits.
-- A client must never be able to type their own price.
alter table public.deals enable row level security;

drop policy if exists deals_select on public.deals;
create policy deals_select on public.deals
    for select to authenticated
    using (public.is_admin(auth.uid()) or client_id = auth.uid());

drop policy if exists deals_insert on public.deals;
create policy deals_insert on public.deals
    for insert to authenticated
    with check (public.is_admin(auth.uid()));

drop policy if exists deals_update on public.deals;
create policy deals_update on public.deals
    for update to authenticated
    using (public.is_admin(auth.uid()))
    with check (public.is_admin(auth.uid()));

drop policy if exists deals_delete on public.deals;
create policy deals_delete on public.deals
    for delete to authenticated
    using (public.is_admin(auth.uid()));

grant select, insert, update, delete on public.deals to authenticated;
grant all on public.deals to service_role;

-- payments: the client may upload a pending proof against their own
-- deal and withdraw it while it is still pending. Only the admin can
-- approve / reject - the status check below makes self-approval
-- impossible at the database level, not just in the UI.
alter table public.payments enable row level security;
alter table public.payments replica identity full;

drop policy if exists payments_select on public.payments;
create policy payments_select on public.payments
    for select to authenticated
    using (public.is_admin(auth.uid()) or client_id = auth.uid());

drop policy if exists payments_insert on public.payments;
create policy payments_insert on public.payments
    for insert to authenticated
    with check (
        public.is_admin(auth.uid())
        or (
            client_id = auth.uid()
            and status = 'pending_approval'
            and exists (
                select 1 from public.deals d
                where d.id = deal_id and d.client_id = auth.uid()
            )
        )
    );

drop policy if exists payments_update on public.payments;
create policy payments_update on public.payments
    for update to authenticated
    using (public.is_admin(auth.uid()))
    with check (public.is_admin(auth.uid()));

drop policy if exists payments_delete on public.payments;
create policy payments_delete on public.payments
    for delete to authenticated
    using (
        public.is_admin(auth.uid())
        or (client_id = auth.uid() and status = 'pending_approval')
    );

grant select, insert, update, delete on public.payments to authenticated;
grant all on public.payments to service_role;

-- ------------------------------------------------------------
-- 6. REALTIME
-- ------------------------------------------------------------
-- Lets the admin approval queue light up without a refresh. If the
-- project has no supabase_realtime publication this must not fail.
do $$
begin
    alter publication supabase_realtime add table public.payments;
exception
    when duplicate_object then null;
    when undefined_object then
        raise warning 'supabase_realtime publication not found; enable Realtime on payments in the dashboard';
end $$;

-- ------------------------------------------------------------
-- 7. STORAGE: payment screenshots
-- ------------------------------------------------------------
-- Path convention used by the UI:
--   <client uuid>/<deal uuid>/<timestamp>-<file name>
-- The bucket is public-read so the admin can open a proof in a new
-- tab from the approval table the same way chat attachments work;
-- the uuid path keeps it unguessable.
insert into storage.buckets (id, name, public)
values ('payment-screenshots', 'payment-screenshots', true)
on conflict (id) do update set public = true;

drop policy if exists payment_proofs_read on storage.objects;
create policy payment_proofs_read on storage.objects
    for select using (bucket_id = 'payment-screenshots');

drop policy if exists payment_proofs_write on storage.objects;
create policy payment_proofs_write on storage.objects
    for insert to authenticated
    with check (bucket_id = 'payment-screenshots');

drop policy if exists payment_proofs_delete on storage.objects;
create policy payment_proofs_delete on storage.objects
    for delete to authenticated
    using (bucket_id = 'payment-screenshots' and owner = auth.uid());

