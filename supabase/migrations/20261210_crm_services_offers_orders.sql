-- ============================================================
-- NEXIFY NOVA — CRM phase 1: services / offers / orders
-- ------------------------------------------------------------
-- WHAT THIS CREATES
--   public.offers    discount badges the admin can attach to a service
--   public.services  sellable services (name, description, base price, offer)
--   public.orders    client orders (order id string, status, totals)
--
-- ACCESS MODEL
--   services / offers : everyone may read ACTIVE rows; admins see all.
--   orders            : a signed-in client sees only their own rows.
--   writes            : admins only, via public.is_admin(auth.uid()).
--
-- DEPENDS ON
--   20261209_site_settings_policies.sql (creates public.is_admin).
--   Section 0 re-creates the helper if that file was never applied, so this
--   migration is safe to run on its own.
--
-- RUN THIS ONCE
--   Supabase Dashboard -> SQL Editor -> paste -> Run.
--   Idempotent: safe to run again.
-- ============================================================

-- 0. Admin predicate (same definition as the site_settings migration).
--    SECURITY DEFINER so it can read profiles regardless of RLS.
create or replace function public.is_admin(check_uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select exists (
        select 1
        from public.profiles p
        where p.id = check_uid
          and lower(coalesce(p.role, '')) in ('admin', 'superadmin', 'owner', 'administrator')
    );
$$;

revoke all on function public.is_admin(uuid) from public;
grant execute on function public.is_admin(uuid) to anon, authenticated, service_role;

-- 1. OFFERS — created first because services.offer_id points here.
create table if not exists public.offers (
    id            uuid primary key default gen_random_uuid(),
    title         text,
    discount_text text,
    is_active     boolean not null default true,
    created_at    timestamptz not null default now()
);

-- 2. SERVICES — offer_id is attached in step 3 so that this file also
--    upgrades a services table that was created without it.
create table if not exists public.services (
    id          uuid primary key default gen_random_uuid(),
    name        text not null,
    description text,
    base_price  numeric(12, 2) not null default 0,
    is_active   boolean not null default true,
    created_at  timestamptz not null default now()
);

-- 3. Link services -> offers (an offer can be deleted without losing services).
do $$
begin
    if not exists (
        select 1
        from information_schema.columns
        where table_schema = 'public'
          and table_name = 'services'
          and column_name = 'offer_id'
    ) then
        alter table public.services
            add column offer_id uuid references public.offers (id) on delete set null;
    end if;
end $$;

-- 4. ORDERS
create table if not exists public.orders (
    id              uuid primary key default gen_random_uuid(),
    order_id_string text,
    user_id         uuid references auth.users (id) on delete set null,
    service_id      uuid references public.services (id) on delete set null,
    status          text not null default 'confirmed',
    total_amount    numeric(12, 2) not null default 0,
    payment_status  text,
    created_at      timestamptz not null default now()
);

-- 4a. Constraints added defensively: applies to freshly created tables and to
--     an orders table that was created earlier without them.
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

    if not exists (
        select 1 from pg_constraint
        where conrelid = 'public.orders'::regclass
          and conname = 'orders_status_check'
    ) then
        alter table public.orders
            add constraint orders_status_check
            check (status in ('confirmed', 'in_process', 'completed', 'cancelled'));
    end if;
end $$;

-- 5. Indexes for the lookups the admin panel / CRM screens perform.
create index if not exists offers_is_active_idx   on public.offers (is_active);
create index if not exists services_offer_id_idx  on public.services (offer_id);
create index if not exists services_is_active_idx on public.services (is_active);
create index if not exists orders_user_id_idx     on public.orders (user_id);
create index if not exists orders_service_id_idx  on public.orders (service_id);
create index if not exists orders_status_idx      on public.orders (status);
create index if not exists orders_created_at_idx  on public.orders (created_at desc);

-- 6. Table privileges (Supabase grants these by default; re-stated so a
--    project where they were revoked still works).
grant select on public.offers, public.services to anon, authenticated;
grant insert, update, delete on public.offers, public.services to authenticated;
grant select, insert, update, delete on public.orders to authenticated;
grant all on public.offers, public.services, public.orders to service_role;

-- 7. Row level security.
alter table public.offers   enable row level security;
alter table public.services enable row level security;
alter table public.orders   enable row level security;

-- 7a. OFFERS: active rows are public, admins additionally see inactive ones.
drop policy if exists offers_read_active on public.offers;
create policy offers_read_active
    on public.offers
    for select
    to anon, authenticated
    using (is_active or public.is_admin(auth.uid()));

drop policy if exists offers_admin_write on public.offers;
create policy offers_admin_write
    on public.offers
    for all
    to authenticated
    using (public.is_admin(auth.uid()))
    with check (public.is_admin(auth.uid()));

-- 7b. SERVICES: same shape as offers.
drop policy if exists services_read_active on public.services;
create policy services_read_active
    on public.services
    for select
    to anon, authenticated
    using (is_active or public.is_admin(auth.uid()));

drop policy if exists services_admin_write on public.services;
create policy services_admin_write
    on public.services
    for all
    to authenticated
    using (public.is_admin(auth.uid()))
    with check (public.is_admin(auth.uid()));

-- 7c. ORDERS: clients read their own rows only, admins read/manage everything.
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

-- 8. Verify.
--    a) row counts (all zero on a fresh install)
select 'offers' as table_name, count(*) as rows from public.offers
union all
select 'services', count(*) from public.services
union all
select 'orders', count(*) from public.orders;

--    b) policies that must exist (7 rows expected)
select tablename, policyname, cmd
from pg_policies
where schemaname = 'public'
  and tablename in ('services', 'offers', 'orders')
order by tablename, policyname;

--    c) the FK + constraints on orders / services
select conrelid::regclass as table_name, conname, pg_get_constraintdef(oid) as definition
from pg_constraint
where conrelid in ('public.orders'::regclass, 'public.services'::regclass)
order by 1, 2;
