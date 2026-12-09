-- ============================================================
-- NEXIFY NOVA — RLS for jobs / job_openings + pinned function search_path
-- ------------------------------------------------------------
-- PROBLEM THIS FIXES
--   1. public.jobs and public.job_openings were the only public tables
--      with RLS still DISABLED (Supabase linter: 0013_rls_disabled_in_public).
--      anon and authenticated both held INSERT/UPDATE/DELETE/TRUNCATE on
--      them, so anybody holding the public anon key could rewrite the
--      careers board — or empty it: RLS never gates TRUNCATE.
--   2. public.is_admin(uuid) and public.check_is_admin() had no fixed
--      search_path (Supabase linter: 0011_function_search_path_mutable).
--      Both are SECURITY DEFINER, so a caller who can create objects
--      earlier in the path could hijack the name lookup inside them.
--
-- WHAT THIS DOES
--   * jobs        : anon/auth read ACTIVE rows only, admins read all,
--                   only admins INSERT/UPDATE/DELETE.
--   * job_openings: anon/auth read OPEN rows (is_active) only, admins
--                   read all, only admins INSERT/UPDATE/DELETE.
--   * anon loses its write and TRUNCATE grants on both tables.
--   * is_admin(), is_admin(uuid), check_is_admin(): search_path = public.
--
-- WHY "ACTIVE" MEANS THESE COLUMNS
--   jobs.status            text,      default 'active'
--   job_openings.is_active boolean,   default true  <- js/main.js filters on it
--   js/admin.js lists job_openings without a filter, so admins get a
--   separate read-all policy; the two SELECT policies are permissive and
--   are therefore OR'ed together.
--
-- RUN THIS ONCE
--   Supabase Dashboard -> SQL Editor -> paste -> Run, or apply through
--   the MCP / CLI as a migration. Idempotent: safe to run again.
-- ============================================================

-- 1. PIN THE FUNCTION SEARCH_PATHS ----------------------------------
--    ALTER FUNCTION is used instead of CREATE OR REPLACE on purpose: it
--    rewrites only the SET clause and keeps the existing OID, body, owner
--    and ACL, so every RLS policy that already calls these helpers stays
--    bound to the same function object. is_admin() is included for
--    completeness; it was already pinned, and re-pinning is a no-op.
--    The to_regprocedure guards keep the file runnable on a project where
--    one of the overloads was never created.
do $do$
begin
    if to_regprocedure('public.is_admin()') is not null then
        alter function public.is_admin() set search_path = public;
    end if;

    if to_regprocedure('public.is_admin(uuid)') is not null then
        alter function public.is_admin(uuid) set search_path = public;
    end if;

    if to_regprocedure('public.check_is_admin()') is not null then
        alter function public.check_is_admin() set search_path = public;
    end if;
end $do$;

-- 2. PUBLIC.JOBS ----------------------------------------------------
alter table public.jobs enable row level security;

-- Table privileges. anon keeps SELECT (the careers page is public) and
-- loses every write, including TRUNCATE, which no policy can restrict.
revoke insert, update, delete, truncate on public.jobs from anon;
revoke truncate on public.jobs from authenticated;
grant select on public.jobs to anon, authenticated;
grant insert, update, delete on public.jobs to authenticated;
grant all on public.jobs to service_role;

-- 2a. Read: anyone may see open postings. A NULL status is treated as
--     'active' so rows created before the default existed do not silently
--     vanish from the public careers page.
drop policy if exists jobs_public_read_active on public.jobs;
create policy jobs_public_read_active
    on public.jobs
    for select
    to anon, authenticated
    using (lower(coalesce(status, 'active')) = 'active');

-- 2b. Read: admins also see closed / draft postings.
drop policy if exists jobs_admin_read_all on public.jobs;
create policy jobs_admin_read_all
    on public.jobs
    for select
    to authenticated
    using (public.is_admin(auth.uid()));

-- 2c. Write: admins only.
drop policy if exists jobs_admin_insert on public.jobs;
create policy jobs_admin_insert
    on public.jobs
    for insert
    to authenticated
    with check (public.is_admin(auth.uid()));

drop policy if exists jobs_admin_update on public.jobs;
create policy jobs_admin_update
    on public.jobs
    for update
    to authenticated
    using (public.is_admin(auth.uid()))
    with check (public.is_admin(auth.uid()));

drop policy if exists jobs_admin_delete on public.jobs;
create policy jobs_admin_delete
    on public.jobs
    for delete
    to authenticated
    using (public.is_admin(auth.uid()));

-- 3. PUBLIC.JOB_OPENINGS --------------------------------------------
alter table public.job_openings enable row level security;

revoke insert, update, delete, truncate on public.job_openings from anon;
revoke truncate on public.job_openings from authenticated;
grant select on public.job_openings to anon, authenticated;
grant insert, update, delete on public.job_openings to authenticated;
grant all on public.job_openings to service_role;

-- 3a. Read: anyone may see openings flagged active. NULL counts as
--     active, matching the column default (true).
drop policy if exists job_openings_public_read_active on public.job_openings;
create policy job_openings_public_read_active
    on public.job_openings
    for select
    to anon, authenticated
    using (coalesce(is_active, true));

-- 3b. Read: admins also see deactivated openings (js/admin.js lists all).
drop policy if exists job_openings_admin_read_all on public.job_openings;
create policy job_openings_admin_read_all
    on public.job_openings
    for select
    to authenticated
    using (public.is_admin(auth.uid()));

-- 3c. Write: admins only.
drop policy if exists job_openings_admin_insert on public.job_openings;
create policy job_openings_admin_insert
    on public.job_openings
    for insert
    to authenticated
    with check (public.is_admin(auth.uid()));

drop policy if exists job_openings_admin_update on public.job_openings;
create policy job_openings_admin_update
    on public.job_openings
    for update
    to authenticated
    using (public.is_admin(auth.uid()))
    with check (public.is_admin(auth.uid()));

drop policy if exists job_openings_admin_delete on public.job_openings;
create policy job_openings_admin_delete
    on public.job_openings
    for delete
    to authenticated
    using (public.is_admin(auth.uid()));

-- 4. VERIFY ---------------------------------------------------------
--    a) RLS must be ON for both tables
select c.relname as table_name,
       c.relrowsecurity as rls_enabled,
       c.relforcerowsecurity as rls_forced
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('jobs', 'job_openings')
order by 1;

--    b) five policies each (2 SELECT, 1 INSERT, 1 UPDATE, 1 DELETE)
select tablename, policyname, cmd, roles::text as roles
from pg_policies
where schemaname = 'public'
  and tablename in ('jobs', 'job_openings')
order by tablename, policyname;

--    c) anon must hold SELECT only
select table_name, grantee,
       string_agg(privilege_type, ', ' order by privilege_type) as privileges
from information_schema.role_table_grants
where table_schema = 'public'
  and table_name in ('jobs', 'job_openings')
  and grantee in ('anon', 'authenticated')
group by table_name, grantee
order by table_name, grantee;

--    d) search_path pinned — proconfig must read {search_path=public}
select p.proname,
       pg_get_function_identity_arguments(p.oid) as args,
       p.proconfig
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('is_admin', 'check_is_admin')
order by 1, 2;
