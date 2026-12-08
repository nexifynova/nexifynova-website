-- ============================================================
-- NEXIFY NOVA — site_settings write access (admin panel)
-- ------------------------------------------------------------
-- PROBLEM THIS FIXES
--   public.site_settings has RLS enabled. With only a SELECT policy,
--   PostgREST answers "200 OK" while changing ZERO rows, so the admin
--   panel reported "Settings saved!" but the toggle (e.g. Hide
--   Testimonials) was never persisted. The API also needs to know who
--   is an admin in order to authorise the save at all.
--
-- RUN THIS ONCE
--   Supabase Dashboard -> SQL Editor -> paste -> Run.
--   Idempotent: safe to run again.
-- ============================================================

-- 1. Admin helper.
--    SECURITY DEFINER so it can read profiles regardless of RLS,
--    tolerant of role casing ("Admin", "superadmin", "owner", ...).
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

-- 2. RLS on site_settings: public read, admin write.
alter table public.site_settings enable row level security;

-- Table privileges (Supabase grants these by default; re-stated so a project
-- where they were revoked still works).
grant select on public.site_settings to anon, authenticated;
grant insert, update on public.site_settings to authenticated;
grant all on public.site_settings to service_role;

drop policy if exists "site_settings_public_read" on public.site_settings;
create policy "site_settings_public_read"
    on public.site_settings
    for select
    to anon, authenticated
    using (true);

drop policy if exists "site_settings_admin_insert" on public.site_settings;
create policy "site_settings_admin_insert"
    on public.site_settings
    for insert
    to authenticated
    with check (public.is_admin(auth.uid()));

drop policy if exists "site_settings_admin_update" on public.site_settings;
create policy "site_settings_admin_update"
    on public.site_settings
    for update
    to authenticated
    using (public.is_admin(auth.uid()))
    with check (public.is_admin(auth.uid()));

-- 3. Restore the section the admin had switched OFF.
--    (hidden_sections was empty because the save was silently discarded.)
update public.site_settings
   set hidden_sections = (
       select array_agg(distinct section)
       from unnest(coalesce(hidden_sections, '{}'::text[]) || array['testimonials']) as section
   )
 where id = 1;

-- 4. Verify.
--    a) the settings row and its hidden sections
select id, hidden_sections, nav_items, nav_order from public.site_settings where id = 1;
--    b) which accounts count as admin (must contain your admin email)
select id, email, role from public.profiles where lower(coalesce(role, '')) in ('admin', 'superadmin', 'owner', 'administrator');
