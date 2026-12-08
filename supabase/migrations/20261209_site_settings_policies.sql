-- ============================================================
-- NEXIFY NOVA — site_settings write access (admin panel)
-- ------------------------------------------------------------
-- PROBLEM THIS FIXES
--   public.site_settings had RLS enabled with a SELECT policy but no
--   UPDATE/INSERT policy for admin users. PostgREST therefore answered
--   "200 OK" while changing ZERO rows, so the admin panel reported
--   "Settings saved!" but the toggle (e.g. Hide Testimonials) was never
--   persisted and the section kept showing on the frontend.
--
-- RUN THIS ONCE
--   Supabase Dashboard -> SQL Editor -> paste -> Run.
--   It is idempotent, so running it twice is safe.
-- ============================================================

-- 1. Admin helper (SECURITY DEFINER so it can read profiles regardless of RLS)
create or replace function public.is_admin(check_uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select exists (
        select 1 from public.profiles p
        where p.id = check_uid and p.role = 'admin'
    );
$$;

revoke all on function public.is_admin(uuid) from public;
grant execute on function public.is_admin(uuid) to authenticated, service_role;

-- 2. RLS on site_settings: public read, admin write
alter table public.site_settings enable row level security;

drop policy if exists "site_settings_public_read" on public.site_settings;
create policy "site_settings_public_read"
    on public.site_settings
    for select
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

-- 4. Verify
select id, hidden_sections, nav_items, nav_order
from public.site_settings
where id = 1;
