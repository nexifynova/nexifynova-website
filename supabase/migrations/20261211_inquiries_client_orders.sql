-- ============================================================
-- NEXIFY NOVA — CRM phase 2: client inquiries ("Orders From Outsider")
-- ------------------------------------------------------------
-- WHAT THIS CREATES
--   public.inquiries  a message a signed-in client sends about one service
--                     (the "Connect to Company / Place Order" flow)
--
--   A public.inquiries table already exists in this project (the old contact
--   form: id, name, email, phone, message, created_at). Running this file
--   UPGRADES it in place -- user_id / service_id / status are added, old rows
--   keep their data and become status = 'pending'.
--
-- ACCESS MODEL
--   clients : insert rows for themselves, read only their own rows.
--   admins  : read AND update every row (the admin panel moves the status
--             pending -> in_discussion -> deal_done / cancelled).
--
-- STATUS VALUES (CHECK constraint, same style as public.orders)
--   pending | in_discussion | deal_done | cancelled
--
-- DEPENDS ON
--   20261210_crm_services_offers_orders.sql (public.services, public.is_admin).
--   Section 0 re-creates the admin helper, so this file is safe to run on its
--   own as long as public.services exists.
--
-- RUN THIS ONCE
--   Supabase Dashboard -> SQL Editor -> paste -> Run.
--   Idempotent: safe to run again.
-- ============================================================

-- 0. Admin predicate (same definition as the previous migrations).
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

-- 1. INQUIRIES
--    user_id keeps the row when the account is deleted (history for the admin),
--    service_id clears when the service is deleted (same as public.orders).
create table if not exists public.inquiries (
    id         uuid primary key default gen_random_uuid(),
    user_id    uuid references auth.users (id) on delete set null,
    service_id uuid references public.services (id) on delete set null,
    message    text not null,
    status     text not null default 'pending',
    created_at timestamptz not null default now()
);

-- 1a. UPGRADE AN EXISTING inquiries TABLE.
--     This project already had a public.inquiries table from the old contact
--     form (id, name, email, phone, message, created_at), so the statement above
--     is a no-op there. The CRM columns are therefore added one by one; old rows
--     keep their data and simply receive status = 'pending'.
alter table public.inquiries add column if not exists user_id    uuid references auth.users (id) on delete set null;
alter table public.inquiries add column if not exists service_id uuid references public.services (id) on delete set null;
alter table public.inquiries add column if not exists message    text;
alter table public.inquiries add column if not exists status     text not null default 'pending';
alter table public.inquiries add column if not exists created_at timestamptz not null default now();

-- 1b. A legacy uuid id column may have no default; new client inserts rely on it.
do $$
declare
    id_type text;
begin
    select data_type into id_type
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'inquiries'
      and column_name = 'id';

    if id_type = 'uuid' then
        alter table public.inquiries alter column id set default gen_random_uuid();
    end if;
end $$;

-- 1c. Enforce NOT NULL on message only when the legacy rows allow it, so
--     upgrading an old table can never fail on historical data.
do $$
begin
    if not exists (select 1 from public.inquiries where message is null) then
        alter table public.inquiries alter column message set not null;
    end if;
end $$;

-- 1d. The old contact-form columns (name / email / phone) may still be NOT NULL.
--     A client inquiry only writes user_id, service_id and message, so those
--     constraints are relaxed when present — otherwise every insert would fail.
do $$
declare
    col record;
begin
    for col in
        select column_name
        from information_schema.columns
        where table_schema = 'public'
          and table_name = 'inquiries'
          and is_nullable = 'NO'
          and column_name in ('name', 'email', 'phone')
    loop
        execute format('alter table public.inquiries alter column %I drop not null', col.column_name);
    end loop;
end $$;


-- 2. Status constraint, added defensively so an inquiries table created by
--    hand with a different shape is upgraded instead of left unvalidated.
do $$
begin
    if not exists (
        select 1 from pg_constraint
        where conrelid = 'public.inquiries'::regclass
          and conname = 'inquiries_status_check'
    ) then
        alter table public.inquiries
            add constraint inquiries_status_check
            check (status in ('pending', 'in_discussion', 'deal_done', 'cancelled'));
    end if;
end $$;

-- 3. Indexes for the lookups the dashboards perform.
create index if not exists inquiries_user_id_idx    on public.inquiries (user_id);
create index if not exists inquiries_service_id_idx on public.inquiries (service_id);
create index if not exists inquiries_status_idx     on public.inquiries (status);
create index if not exists inquiries_created_at_idx on public.inquiries (created_at desc);

-- 4. Table privileges (Supabase grants these by default; re-stated so a project
--    where they were revoked still works). Anon gets nothing: an inquiry always
--    belongs to a signed-in account.
grant select, insert, update on public.inquiries to authenticated;
grant all on public.inquiries to service_role;

-- 5. Row level security.
alter table public.inquiries enable row level security;

-- 5a. The legacy contact form may have left permissive anon policies on this
--     table. Client inquiries are private, so every policy that targets the
--     anon role is dropped before the private policies are created (the live
--     contact form writes to public.messages, not here).
do $$
declare
    pol record;
begin
    for pol in
        select policyname
        from pg_policies
        where schemaname = 'public'
          and tablename = 'inquiries'
          and 'anon' = any (roles)
    loop
        execute format('drop policy if exists %I on public.inquiries', pol.policyname);
    end loop;
end $$;

revoke all on public.inquiries from anon;

-- 5b. A client may create an inquiry only for themselves.
drop policy if exists inquiries_insert_own on public.inquiries;
create policy inquiries_insert_own
    on public.inquiries
    for insert
    to authenticated
    with check (auth.uid() = user_id);

-- 5c. A client may read only their own inquiries.
drop policy if exists inquiries_select_own on public.inquiries;
create policy inquiries_select_own
    on public.inquiries
    for select
    to authenticated
    using (auth.uid() = user_id);

-- 5d. Admins read and update EVERY inquiry ("Orders From Outsider" tab).
drop policy if exists inquiries_admin_all on public.inquiries;
create policy inquiries_admin_all
    on public.inquiries
    for all
    to authenticated
    using (public.is_admin(auth.uid()))
    with check (public.is_admin(auth.uid()));

-- 6. Verify.
--    a) row count (zero on a fresh install)
select 'inquiries' as table_name, count(*) as rows from public.inquiries;

--    b) policies that must exist (3 rows expected)
select tablename, policyname, cmd
from pg_policies
where schemaname = 'public'
  and tablename = 'inquiries'
order by policyname;

--    c) the FK + status constraint
select conrelid::regclass as table_name, conname, pg_get_constraintdef(oid) as definition
from pg_constraint
where conrelid = 'public.inquiries'::regclass
order by 2;
