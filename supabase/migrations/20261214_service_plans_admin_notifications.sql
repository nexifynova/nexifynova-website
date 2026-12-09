-- ============================================================
-- NEXIFY NOVA — multi-installment service plans + admin notifications
-- ------------------------------------------------------------
-- WHAT THIS CREATES
--   public.service_plans   the payment plans the admin attaches to a service
--                          (One-Time, 3 months, 6 months, 12 months, ...).
--                          Each plan stores down payment, monthly installment,
--                          number of months and the total cost.
--
--   public.notify_events   one row per "something happened" event, written by
--                          triggers. The admin panel bell reads this table,
--                          shows a red badge and announces new rows with TTS.
--
-- WHAT THIS UPGRADES
--   public.services        + discount_applies_to_all_plans
--                            true  -> the linked offer's % discount is applied
--                                     to every plan of the service
--                            false -> the discount is applied to the one-time
--                                     price only (installment plans stay as-is)
--   public.inquiries       + plan_id -> the plan the client picked
--
--   public.site_settings   one-off repair: "testimonials" removed from
--                          hidden_sections and "nav-testimonials" removed from
--                          nav_items, so the Testimonials link renders again.
--
-- ACCESS MODEL
--   service_plans : visitors read ACTIVE plans; only admins insert / update /
--                   delete (the admin panel "Manage Services" tab).
--   notify_events : admins read + mark as read. Nobody else can read or write;
--                   the triggers below are SECURITY DEFINER and insert for them.
--
-- DEPENDS ON
--   20261210_crm_services_offers_orders.sql (public.services, public.is_admin)
--   20261211_inquiries_client_orders.sql    (public.inquiries)
--
-- RUN THIS ONCE
--   Supabase Dashboard -> SQL Editor -> paste -> Run.
--   Idempotent: safe to run again.
-- ============================================================

-- 0. Admin predicate.
--    public.is_admin(uuid) is created by 20261210 / 20261211. It is *not*
--    recreated here: Postgres refuses `create or replace` when the argument
--    name differs from the live definition ("cannot change name of input
--    parameter"), which is exactly what happened on this project. The block
--    below only verifies that the helper is present.
do $do$
begin
    if not exists (
        select 1 from pg_proc
        where pronamespace = 'public'::regnamespace and proname = 'is_admin'
    ) then
        raise exception 'public.is_admin(uuid) is missing - run 20261210_crm_services_offers_orders.sql first';
    end if;
end $do$;

-- 1. SERVICE PLANS
create table if not exists public.service_plans (
    id                  uuid primary key default gen_random_uuid(),
    service_id          uuid not null references public.services (id) on delete cascade,
    plan_name           text not null,
    down_payment        numeric not null default 0,
    monthly_installment numeric not null default 0,
    total_months        integer not null default 0,
    total_cost          numeric not null default 0,
    is_active           boolean not null default true,
    sort_order          integer not null default 0,
    created_at          timestamptz not null default now()
);

create index if not exists service_plans_service_id_idx on public.service_plans (service_id);
create index if not exists service_plans_active_idx     on public.service_plans (is_active);

grant select on public.service_plans to anon, authenticated;
grant insert, update, delete on public.service_plans to authenticated;
grant all on public.service_plans to service_role;

alter table public.service_plans enable row level security;

-- 1a. Read: only active plans. An admin also sees the inactive ones.
drop policy if exists service_plans_public_read on public.service_plans;
create policy service_plans_public_read
    on public.service_plans
    for select
    to anon, authenticated
    using (is_active or public.is_admin(auth.uid()));

-- 1b. Admin-only writes.
drop policy if exists service_plans_admin_write on public.service_plans;
create policy service_plans_admin_write
    on public.service_plans
    for all
    to authenticated
    using (public.is_admin(auth.uid()))
    with check (public.is_admin(auth.uid()));

-- 2. SERVICES: where does the flat discount apply?
alter table public.services
    add column if not exists discount_applies_to_all_plans boolean not null default false;

-- 3. INQUIRIES: the plan the client picked (cleared when the plan is deleted).
alter table public.inquiries
    add column if not exists plan_id uuid references public.service_plans (id) on delete set null;

create index if not exists inquiries_plan_id_idx on public.inquiries (plan_id);

-- 4. NOTIFY EVENTS (admin bell + ticker + TTS)
create table if not exists public.notify_events (
    id         uuid primary key default gen_random_uuid(),
    event_type text not null,
    title      text not null,
    body       text,
    entity_id  text,
    is_read    boolean not null default false,
    created_at timestamptz not null default now()
);

create index if not exists notify_events_created_at_idx on public.notify_events (created_at desc);
create index if not exists notify_events_unread_idx     on public.notify_events (is_read) where is_read = false;

revoke all on public.notify_events from anon;
grant select, update on public.notify_events to authenticated;
grant all on public.notify_events to service_role;

alter table public.notify_events enable row level security;

drop policy if exists notify_events_admin_read on public.notify_events;
create policy notify_events_admin_read
    on public.notify_events
    for select
    to authenticated
    using (public.is_admin(auth.uid()));

drop policy if exists notify_events_admin_update on public.notify_events;
create policy notify_events_admin_update
    on public.notify_events
    for update
    to authenticated
    using (public.is_admin(auth.uid()))
    with check (public.is_admin(auth.uid()));

-- 4a. The trigger function. SECURITY DEFINER so a client insert into
--     public.inquiries can write the notification row without any grant on
--     public.notify_events. Exceptions are swallowed: a notification must
--     never make a client's inquiry / order / sign-up fail.
create or replace function public.log_notify_event()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
    v_type  text;
    v_title text;
    v_body  text;
begin
    if tg_table_name = 'inquiries' then
        v_type  := 'new_inquiry';
        v_title := 'New Order Received!';
        v_body  := coalesce(new.message, '');
    elsif tg_table_name = 'orders' then
        v_type  := 'new_order';
        v_title := 'New Confirmed Order';
        v_body  := coalesce(new.order_id_string, '') || ' · ' || coalesce(new.party_name, '');
    elsif tg_table_name = 'profiles' then
        if lower(coalesce(new.role, 'client')) = 'employee' then
            v_type  := 'new_employee';
            v_title := 'New Employee Application';
        else
            v_type  := 'new_client';
            v_title := 'New Client Registered';
        end if;
        v_body := coalesce(new.name, '') || ' · ' || coalesce(new.email, '');
    else
        return new;
    end if;

    insert into public.notify_events (event_type, title, body, entity_id)
    values (v_type, v_title, left(v_body, 500), new.id::text);

    return new;
exception when others then
    return new;
end $$;

drop trigger if exists notify_on_inquiry on public.inquiries;
create trigger notify_on_inquiry
    after insert on public.inquiries
    for each row execute function public.log_notify_event();

drop trigger if exists notify_on_order on public.orders;
create trigger notify_on_order
    after insert on public.orders
    for each row execute function public.log_notify_event();

drop trigger if exists notify_on_profile on public.profiles;
create trigger notify_on_profile
    after insert on public.profiles
    for each row execute function public.log_notify_event();

-- 5. ONE-OFF REPAIR — the Testimonials link.
--    The live row still carried hidden_sections = ["testimonials"], so the
--    homepage hid the section AND site-settings.js removed the navbar link even
--    when the admin had the section switched on. The admin panel now keeps both
--    fields in sync on every save; this clears the stale values left behind.
update public.site_settings
set hidden_sections = case
        when jsonb_typeof(hidden_sections) = 'array' then hidden_sections - 'testimonials'
        else '[]'::jsonb
    end,
    nav_items = case
        when jsonb_typeof(nav_items) = 'array' then nav_items - 'nav-testimonials'
        else '[]'::jsonb
    end
where id = 1;

-- 6. Verify.
select 'service_plans' as table_name, count(*) as rows from public.service_plans;
select 'notify_events' as table_name, count(*) as rows from public.notify_events;

select tablename, policyname, cmd
from pg_policies
where schemaname = 'public' and tablename in ('service_plans', 'notify_events')
order by tablename, policyname;

-- 7. TRIGGER HELPERS ARE NOT RPC ENDPOINTS
--    Trigger and event-trigger functions are invoked by the trigger machinery,
--    which does not perform an ACL check, so `anon` / `authenticated` must not
--    be able to reach them through /rest/v1/rpc either (Supabase linter 0028 /
--    0029). Applied as migration `revoke_trigger_function_execute` and verified
--    by inserting public.inquiries as the `authenticated` role: the insert and
--    the notify_on_inquiry trigger both still succeed.
--    public.is_admin(...) keeps its grant on purpose — RLS policies call it as
--    the querying role and it only answers a boolean for the uid it is given.
revoke all on function public.log_notify_event()  from public;
revoke all on function public.handle_new_user()   from public;
revoke all on function public.notify_new_order()  from public;
revoke all on function public.rls_auto_enable()   from public;

grant execute on function public.log_notify_event()  to service_role;
grant execute on function public.handle_new_user()   to service_role;
grant execute on function public.notify_new_order()  to service_role;
grant execute on function public.rls_auto_enable()   to service_role;
