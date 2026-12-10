-- ============================================================
-- NEXIFY NOVA — Client registry ids ("NN-CL-001" ...)
-- ------------------------------------------------------------
-- WHAT THIS CREATES
--   public.profiles.client_reg_id   the human-readable client number that
--                                   the admin register and the client
--                                   dashboard both display.
--   public.client_reg_seq           the sequence behind those numbers.
--   public.assign_client_reg_id()   trigger that stamps the next number on
--                                   every new client row.
--
-- WHY
--   The admin client register had no stable identifier: two clients with the
--   same name were indistinguishable, and a position-based number (row 1,
--   row 2 ...) shifts as soon as one account is deleted.
--
-- BEHAVIOUR
--   * Only rows with role = 'client' receive a number.
--   * A number is never re-issued: the trigger only fills an empty value, so
--     an invoice or chat log that quotes "NN-CL-004" stays valid.
--   * Existing clients are backfilled oldest-first.
--   * The front end keeps working without this file — js/admin.js falls back
--     to a derived number when the column is absent — so this can be run at
--     any time.
--
-- RUN THIS ONCE
--   Supabase Dashboard -> SQL Editor -> paste -> Run.
--   Idempotent: safe to run again.
-- ============================================================

-- 1. The column.
alter table public.profiles add column if not exists client_reg_id text;

-- 2. The sequence behind the number.
create sequence if not exists public.client_reg_seq start with 1 increment by 1;

-- 3. Backfill existing clients, oldest account first.
--    A loop (instead of one UPDATE ... FROM) keeps nextval() in sync with the
--    registration order, because a set-based UPDATE may evaluate nextval() in
--    any order.
do $$
declare
    row_id uuid;
begin
    for row_id in
        select p.id
        from public.profiles p
        where lower(coalesce(p.role, '')) = 'client'
          and p.client_reg_id is null
        order by p.created_at nulls last, p.id
    loop
        update public.profiles
        set client_reg_id = 'NN-CL-' || lpad(nextval('public.client_reg_seq')::text, 3, '0')
        where id = row_id
          and client_reg_id is null;
    end loop;
end $$;

-- 4. A number is handed out once and only once.
create unique index if not exists profiles_client_reg_id_key
    on public.profiles (client_reg_id)
    where client_reg_id is not null;

-- 5. Stamp new client rows. SECURITY DEFINER so the insert works regardless of
--    the caller's grants on the sequence (same pattern as public.is_admin).
create or replace function public.assign_client_reg_id()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    if new.client_reg_id is null and lower(coalesce(new.role, 'client')) = 'client' then
        new.client_reg_id := 'NN-CL-' || lpad(nextval('public.client_reg_seq')::text, 3, '0');
    end if;
    return new;
end;
$$;

drop trigger if exists profiles_assign_client_reg_id on public.profiles;
create trigger profiles_assign_client_reg_id
    before insert or update of role on public.profiles
    for each row
    execute function public.assign_client_reg_id();

-- 6. Verify: every client row should now carry a number.
select id, name, email, role, client_reg_id, created_at
from public.profiles
order by client_reg_id nulls last;
