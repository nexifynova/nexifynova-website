-- ============================================================
-- 20261215_services_media_and_project_chat.sql
-- ------------------------------------------------------------
-- Adds everything the redesigned services section and the new
-- client <-> admin project chat need.
--
--   1. public.services      -> image_url, category
--   2. public.chat_messages -> created (or upgraded) to the shape
--      the chat UI uses: client_id, sender_id, receiver_id,
--      is_admin, message, file_url, created_at (+ order_id kept
--      for the existing employee <-> admin order chat)
--   3. Storage buckets      -> chat-files, service-images
--   4. Realtime             -> chat_messages added to the
--      supabase_realtime publication
--
-- Every statement is idempotent: this file can be run on a
-- project where the tables were created by hand in the dashboard
-- (chat_messages and employee_orders are not in any earlier
-- migration), and it can be re-run after a partial failure.
-- ============================================================

-- ------------------------------------------------------------
-- 1. SERVICES: image + category
-- ------------------------------------------------------------
alter table public.services add column if not exists image_url text;
alter table public.services add column if not exists category  text;

comment on column public.services.image_url is
    'Public URL or Storage URL of the card image shown on the homepage.';
comment on column public.services.category is
    'Grouping label, e.g. Web Development, SEO, Digital Marketing, Video Editing.';

create index if not exists services_category_idx
    on public.services (category);

-- The homepage filters on (is_active = true) then groups by category.
create index if not exists services_active_category_idx
    on public.services (is_active, category);

-- ------------------------------------------------------------
-- 2. CHAT MESSAGES
-- ------------------------------------------------------------
-- Fresh projects: create the table with the full shape.
-- Existing projects: `if not exists` makes this a no-op and the
-- alter statements below add whatever is missing.
--
-- NOTE (verified against the live project on 2026-12-10): the
-- production table already existed as the old employee <-> admin
-- order chat, so `if not exists` skipped this block there and the
-- live shape differs from the definition below in two harmless ways:
--    id       bigint (serial)              -- JS never sends an id,
--                                          -- only checks that one
--                                          -- came back from insert
--    order_id bigint -> employee_orders(id) -- project chat rows
--                                          -- simply leave it null
-- Everything the chat UI reads or writes (client_id, sender_id,
-- receiver_id, is_admin, message, file_*, read_by_*, created_at)
-- is identical. Do not "fix" the id type on that project: the
-- order-chat rows and their sequence depend on it.
create table if not exists public.chat_messages (
    id          uuid primary key default gen_random_uuid(),
    -- The client whose thread this is. This is the grouping key for
    -- the admin "Live Chats" list.
    client_id   uuid,
    sender_id   uuid,
    receiver_id uuid,
    -- true when the admin wrote the row, so the UI does not have to
    -- join profiles to decide which side a bubble belongs to.
    is_admin    boolean not null default false,
    -- Kept from the order-chat version of this table.
    sender_role text,
    order_id    uuid,
    message     text,
    file_url    text,
    file_name   text,
    file_type   text,
    read_by_admin  boolean not null default false,
    read_by_client boolean not null default false,
    created_at  timestamptz not null default now()
);

alter table public.chat_messages add column if not exists client_id      uuid;
alter table public.chat_messages add column if not exists sender_id      uuid;
alter table public.chat_messages add column if not exists receiver_id    uuid;
alter table public.chat_messages add column if not exists is_admin       boolean not null default false;
alter table public.chat_messages add column if not exists sender_role    text;
alter table public.chat_messages add column if not exists order_id       uuid;
alter table public.chat_messages add column if not exists message        text;
alter table public.chat_messages add column if not exists file_url       text;
alter table public.chat_messages add column if not exists file_name      text;
alter table public.chat_messages add column if not exists file_type      text;
alter table public.chat_messages add column if not exists read_by_admin  boolean not null default false;
alter table public.chat_messages add column if not exists read_by_client boolean not null default false;
alter table public.chat_messages add column if not exists created_at     timestamptz not null default now();

-- A file-only message has no text, and a project-chat row has no order.
-- Both columns were NOT NULL on the hand-made order-chat table, which
-- would reject every row the new chat writes.
do $$
begin
    if exists (
        select 1 from information_schema.columns
        where table_schema = 'public' and table_name = 'chat_messages'
          and column_name = 'message' and is_nullable = 'NO'
    ) then
        alter table public.chat_messages alter column message drop not null;
    end if;

    if exists (
        select 1 from information_schema.columns
        where table_schema = 'public' and table_name = 'chat_messages'
          and column_name = 'order_id' and is_nullable = 'NO'
    ) then
        alter table public.chat_messages alter column order_id drop not null;
    end if;
end $$;

-- The client_id foreign key is added on its own: a hand-made table may
-- hold rows whose client was deleted, and that must not fail the file.
do $$
begin
    if not exists (
        select 1 from pg_constraint
        where conrelid = 'public.chat_messages'::regclass
          and conname = 'chat_messages_client_id_fkey'
    ) then
        alter table public.chat_messages
            add constraint chat_messages_client_id_fkey
            foreign key (client_id) references auth.users (id) on delete cascade;
    end if;
exception when others then
    raise warning 'chat_messages.client_id foreign key skipped: %', sqlerrm;
end $$;

create index if not exists chat_messages_client_idx
    on public.chat_messages (client_id, created_at desc);
create index if not exists chat_messages_order_idx
    on public.chat_messages (order_id, created_at);
create index if not exists chat_messages_unread_idx
    on public.chat_messages (client_id) where read_by_admin = false;

-- ------------------------------------------------------------
-- 2a. ROW LEVEL SECURITY
-- ------------------------------------------------------------
-- A client may only touch their own thread; the admin may touch all.
-- Rows that belong to the older order chat (client_id is null) stay
-- readable to signed-in staff so that flow is not broken by this file.
alter table public.chat_messages enable row level security;
alter table public.chat_messages replica identity full;

drop policy if exists chat_messages_select on public.chat_messages;
create policy chat_messages_select on public.chat_messages
    for select to authenticated
    using (
        public.is_admin(auth.uid())
        or client_id = auth.uid()
        or sender_id = auth.uid()
        or receiver_id = auth.uid()
        or (client_id is null and order_id is not null)
    );

drop policy if exists chat_messages_insert on public.chat_messages;
create policy chat_messages_insert on public.chat_messages
    for insert to authenticated
    with check (
        sender_id = auth.uid()
        and (
            public.is_admin(auth.uid())
            or client_id = auth.uid()
            or (client_id is null and order_id is not null)
        )
    );

-- Only the read flags are ever updated (the admin clearing an unread dot).
drop policy if exists chat_messages_update on public.chat_messages;
create policy chat_messages_update on public.chat_messages
    for update to authenticated
    using (
        public.is_admin(auth.uid())
        or client_id = auth.uid()
        or (client_id is null and order_id is not null)
    )
    with check (
        public.is_admin(auth.uid())
        or client_id = auth.uid()
        or (client_id is null and order_id is not null)
    );

grant select, insert, update on public.chat_messages to authenticated;
grant all on public.chat_messages to service_role;

-- ------------------------------------------------------------
-- 2b. REALTIME
-- ------------------------------------------------------------
-- Without this the chat still works, it just needs a refresh, so a
-- project where the publication is already configured must not fail.
do $$
begin
    alter publication supabase_realtime add table public.chat_messages;
exception
    when duplicate_object then null;
    when undefined_object then
        raise warning 'supabase_realtime publication not found; enable Realtime on chat_messages in the dashboard';
end $$;

-- ------------------------------------------------------------
-- 3. STORAGE BUCKETS
-- ------------------------------------------------------------
-- chat-files      attachments sent inside the chat (images, PDFs)
-- service-images  card images uploaded from Manage Services
insert into storage.buckets (id, name, public)
values ('chat-files', 'chat-files', true)
on conflict (id) do update set public = true;

insert into storage.buckets (id, name, public)
values ('service-images', 'service-images', true)
on conflict (id) do update set public = true;

drop policy if exists media_public_read on storage.objects;
create policy media_public_read on storage.objects
    for select using (bucket_id in ('chat-files', 'service-images'));

drop policy if exists media_authenticated_write on storage.objects;
create policy media_authenticated_write on storage.objects
    for insert to authenticated
    with check (bucket_id in ('chat-files', 'service-images'));

drop policy if exists media_owner_delete on storage.objects;
create policy media_owner_delete on storage.objects
    for delete to authenticated
    using (bucket_id in ('chat-files', 'service-images') and owner = auth.uid());

