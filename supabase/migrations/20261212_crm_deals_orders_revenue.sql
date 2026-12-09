-- ============================================================
-- NEXIFY NOVA — CRM phase 3: deals, confirmed orders, revenue, slips
-- ------------------------------------------------------------
-- WHAT THIS DOES
--   1. upgrades public.orders into the real order record behind the
--      "Deal Done" flow, the "Confirmed Orders" tab and the "Revenue" tab:
--        inquiry_id, advance_paid, order_details, party_name,
--        expected_delivery_date, payment_status enum, status enum
--      plus an automatic order id string (NN-ORD-2026-001).
--   2. creates public.slips — printable payment slips stored as jsonb.
--   3. row level security: admins manage everything, a client reads only
--      their own orders and the slips attached to those orders.
--
-- DEPENDS ON (already applied on this project)
--   20261209_site_settings_policies.sql      -> public.is_admin(uuid)
--   20261210_crm_services_offers_orders.sql  -> public.orders / public.services
--   20261211_inquiries_client_orders.sql     -> public.inquiries
--
--   public.is_admin is deliberately NOT (re)defined here — section 0 only
--   checks that it exists, so a dependency fix is never overwritten.
--
-- RUN THIS ONCE
--   Supabase Dashboard -> SQL Editor -> paste -> Run.
--   Idempotent: safe to run again.
-- ============================================================

-- 0. Preconditions -------------------------------------------------
--    Fail loudly with an actionable message instead of creating a half
--    wired schema when an earlier phase was skipped.
--    to_regprocedure (not to_regproc) is used on purpose: to_regproc returns
--    NULL as soon as the name has more than one overload, and this project
--    has both public.is_admin() and public.is_admin(uuid).
do $$
begin
    if to_regprocedure('public.is_admin(uuid)') is null then
        raise exception 'public.is_admin(uuid) is missing — apply 20261209_site_settings_policies.sql first.';
    end if;
    if to_regclass('public.services') is null then
        raise exception 'public.services is missing — apply 20261210_crm_services_offers_orders.sql first.';
    end if;
    if to_regclass('public.inquiries') is null then
        raise exception 'public.inquiries is missing — apply 20261211_inquiries_client_orders.sql first.';
    end if;
end $$;

-- 1. ORDERS ---------------------------------------------------------
--    Created here so a fresh project works, then upgraded column by column
--    below — on this project the phase 1 table already exists.
create table if not exists public.orders (
    id                     uuid primary key default gen_random_uuid(),
    order_id_string        text,
    user_id                uuid references auth.users (id) on delete set null,
    service_id             uuid references public.services (id) on delete set null,
    -- inquiry_id is NOT declared here on purpose: its type must match
    -- public.inquiries.id (uuid on a fresh 20261211 project, bigint on this
    -- project's legacy inquiries table). Section 1b adds it type-aware.
    total_amount           numeric(12, 2) not null default 0,
    advance_paid           numeric(12, 2) not null default 0,
    payment_status         text default 'unpaid',
    order_details          text,
    party_name             text,
    expected_delivery_date date,
    status                 text not null default 'in_process',
    created_at             timestamptz not null default now()
);

-- 1a. Columns introduced by phase 3 (no-ops on the table created above).
--     inquiry_id is added by 1b, because its type has to follow
--     public.inquiries.id instead of being hard-coded.
alter table public.orders add column if not exists advance_paid numeric(12, 2) not null default 0;
alter table public.orders add column if not exists order_details text;
alter table public.orders add column if not exists party_name text;
alter table public.orders add column if not exists expected_delivery_date date;

-- 1a-2. Columns an older hand-made orders table may be missing. Re-adding an
--       existing column is a no-op, so this is safe on the phase 1 table too.
alter table public.orders add column if not exists order_id_string text;
alter table public.orders add column if not exists total_amount numeric(12, 2) not null default 0;
alter table public.orders add column if not exists payment_status text;
alter table public.orders add column if not exists status text not null default 'in_process';

-- 1b. inquiry_id -> public.inquiries (guarded so re-runs stay quiet).
--     The column type is copied from public.inquiries.id at run time: this
--     project's inquiries table is a legacy bigint identity table, while a
--     project created by 20261211_inquiries_client_orders.sql has uuid. A
--     hard-coded type would make the foreign key impossible on one of them
--     ("cannot be implemented: key columns are of incompatible types").
do $$
declare
    inquiry_pk_type text;
begin
    select format_type(a.atttypid, a.atttypmod)
      into inquiry_pk_type
      from pg_attribute a
     where a.attrelid = 'public.inquiries'::regclass
       and a.attname = 'id'
       and a.attnum > 0
       and not a.attisdropped;

    if inquiry_pk_type is null then
        raise exception 'public.inquiries.id not found — cannot link public.orders.inquiry_id.';
    end if;

    if not exists (
        select 1 from pg_attribute
        where attrelid = 'public.orders'::regclass
          and attname = 'inquiry_id'
          and attnum > 0
          and not attisdropped
    ) then
        execute format('alter table public.orders add column inquiry_id %s', inquiry_pk_type);
    end if;

    if not exists (
        select 1 from pg_constraint
        where conrelid = 'public.orders'::regclass
          and conname = 'orders_inquiry_id_fkey'
    ) then
        alter table public.orders
            add constraint orders_inquiry_id_fkey
            foreign key (inquiry_id) references public.inquiries (id)
            on delete set null;
    end if;
end $$;

-- 1c. Order id string must be unique (phase 1 added this; re-checked for
--     projects created before that).
do $$
begin
    if not exists (
        select 1 from pg_constraint
        where conrelid = 'public.orders'::regclass
          and conname = 'orders_order_id_string_key'
    ) then
        alter table public.orders
            add constraint orders_order_id_string_key unique (order_id_string);
    end if;
end $$;

-- 1d. Normalise legacy status values, then pin the enum.
--     Phase 1 allowed ('confirmed','in_process','completed','cancelled') and
--     defaulted to 'confirmed'; phase 3 uses in_process/completed/cancelled.
update public.orders
   set status = 'in_process'
 where status is null
    or status not in ('in_process', 'completed', 'cancelled');

alter table public.orders alter column status set default 'in_process';

alter table public.orders drop constraint if exists orders_status_check;
alter table public.orders
    add constraint orders_status_check
    check (status in ('in_process', 'completed', 'cancelled'));

-- 1e. payment_status enum: unpaid / partial / paid.
update public.orders
   set payment_status = case
        when lower(btrim(coalesce(payment_status, ''))) in ('unpaid', 'partial', 'paid')
            then lower(btrim(payment_status))
        else 'unpaid'
   end;

alter table public.orders alter column payment_status set default 'unpaid';

alter table public.orders drop constraint if exists orders_payment_status_check;
alter table public.orders
    add constraint orders_payment_status_check
    check (payment_status in ('unpaid', 'partial', 'paid'));

-- 2. AUTOMATIC ORDER ID ---------------------------------------------
--    "NN-ORD-2026-001" — the sequence restarts every calendar year.
--    The advisory lock keeps two admins from picking the same number.
create or replace function public.next_order_id_string()
returns text
language plpgsql
set search_path = public
as $$
declare
    yr      text := to_char(now(), 'YYYY');
    next_no integer;
begin
    perform pg_advisory_xact_lock(hashtext('nexifynova.orders.order_id_string'));

    select coalesce(max((regexp_replace(order_id_string, '^NN-ORD-[0-9]{4}-', ''))::integer), 0) + 1
      into next_no
      from public.orders
     where order_id_string ~ ('^NN-ORD-' || yr || '-[0-9]+$');

    return 'NN-ORD-' || yr || '-' || lpad(next_no::text, 3, '0');
end $$;

create or replace function public.set_order_id_string()
returns trigger
language plpgsql
set search_path = public
as $$
begin
    if new.order_id_string is null or btrim(new.order_id_string) = '' then
        new.order_id_string := public.next_order_id_string();
    end if;
    return new;
end $$;

drop trigger if exists orders_set_order_id_string on public.orders;
create trigger orders_set_order_id_string
    before insert on public.orders
    for each row execute function public.set_order_id_string();

revoke all on function public.next_order_id_string() from public;
grant execute on function public.next_order_id_string() to authenticated, service_role;

-- 3. SLIPS ----------------------------------------------------------
--    slip_data holds the whole form (company / client / bank / currency /
--    exchange rate / employee / amounts), so a slip prints identically
--    months later even if the form defaults change.
create table if not exists public.slips (
    id         uuid primary key default gen_random_uuid(),
    order_id   uuid references public.orders (id) on delete cascade,
    slip_data  jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now()
);

-- 4. INDEXES --------------------------------------------------------
create index if not exists orders_inquiry_id_idx            on public.orders (inquiry_id);
create index if not exists orders_payment_status_idx        on public.orders (payment_status);
create index if not exists orders_expected_delivery_idx     on public.orders (expected_delivery_date);
create index if not exists slips_order_id_idx               on public.slips (order_id);
create index if not exists slips_created_at_idx             on public.slips (created_at desc);

-- 5. TABLE PRIVILEGES -----------------------------------------------
grant select, insert, update, delete on public.orders to authenticated;
grant select, insert, update, delete on public.slips  to authenticated;
grant all on public.orders, public.slips to service_role;
revoke all on public.slips from anon;

-- 6. ROW LEVEL SECURITY --------------------------------------------
alter table public.orders enable row level security;
alter table public.slips  enable row level security;

-- 6a. ORDERS — a client reads only their own rows, an admin reads everything.
--     (Same shapes as phase 1, re-stated so a fresh project is complete.)
drop policy if exists orders_own_or_admin_read on public.orders;
create policy orders_own_or_admin_read
    on public.orders
    for select
    to authenticated
    using (user_id = auth.uid() or public.is_admin(auth.uid()));

drop policy if exists orders_admin_write on public.orders;
create policy orders_admin_write
    on public.orders
    for all
    to authenticated
    using (public.is_admin(auth.uid()))
    with check (public.is_admin(auth.uid()));

-- 6b. SLIPS — admins manage everything, a client reads the slips that hang
--     off their own orders (this is what "View Slip" in the client dashboard
--     reads). The EXISTS sub-query is itself filtered by the orders policy
--     above, so a client can never reach somebody else's slip.
drop policy if exists slips_read_own_or_admin on public.slips;
create policy slips_read_own_or_admin
    on public.slips
    for select
    to authenticated
    using (
        public.is_admin(auth.uid())
        or exists (
            select 1
            from public.orders o
            where o.id = slips.order_id
              and o.user_id = auth.uid()
        )
    );

drop policy if exists slips_admin_write on public.slips;
create policy slips_admin_write
    on public.slips
    for all
    to authenticated
    using (public.is_admin(auth.uid()))
    with check (public.is_admin(auth.uid()));

-- 7. VERIFY ---------------------------------------------------------
--    a) every column the UI writes must exist
select column_name, data_type, is_nullable, column_default
from information_schema.columns
where table_schema = 'public'
  and table_name = 'orders'
order by ordinal_position;

--    b) the two enums + the order-id uniqueness
select conrelid::regclass as table_name, conname, pg_get_constraintdef(oid) as definition
from pg_constraint
where conrelid in ('public.orders'::regclass, 'public.slips'::regclass)
order by 1, 2;

--    c) policies that must exist (orders: 2, slips: 2)
select tablename, policyname, cmd, roles
from pg_policies
where schemaname = 'public'
  and tablename in ('orders', 'slips')
order by tablename, policyname;

--    d) the next order number this project would use
select public.next_order_id_string() as next_order_id;

