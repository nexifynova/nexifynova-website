-- ============================================================
-- 20261218_chat_service_tags.sql
-- ------------------------------------------------------------
-- Phase 2 - service-tagged chat.
--
-- Every conversation is now scoped to the service the client
-- clicked "Chat With Us" on:
--
--   client_id IS NOT NULL and service_id = <uuid>  -> that service
--   client_id IS NOT NULL and service_id IS NULL   -> general chat
--
-- chat_messages.service_name is a snapshot of the service title at
-- the moment the message was written, so renaming a service in
-- Manage Services never rewrites the history, and so the admin pane
-- can print "Service: Web Development" without a second query.
--
-- Nothing existing breaks:
--   * the columns are nullable, so the 9 legacy rows (and every
--     employee <-> admin order-chat row with client_id = null) stay
--     exactly where they are and read as the general conversation;
--   * the row level security policies from
--     20261215_services_media_and_project_chat.sql already cover the
--     whole row, so no policy change is needed here.
--
-- Idempotent: safe to re-run.
-- ============================================================

alter table public.chat_messages add column if not exists service_id   uuid;
alter table public.chat_messages add column if not exists service_name text;

comment on column public.chat_messages.service_id is
    'Service the conversation is about (null = general chat / legacy order chat).';
comment on column public.chat_messages.service_name is
    'Service title snapshot, so the admin chat header can show it without a join.';

-- A deleted service must not delete the client's chat history.
do $$
begin
    if not exists (
        select 1 from pg_constraint
        where conrelid = 'public.chat_messages'::regclass
          and conname = 'chat_messages_service_id_fkey'
    ) then
        alter table public.chat_messages
            add constraint chat_messages_service_id_fkey
            foreign key (service_id) references public.services (id) on delete set null;
    end if;
exception when others then
    raise warning 'chat_messages.service_id foreign key skipped: %', sqlerrm;
end $$;

-- Both the client modal and the admin pane read one thread:
--   client_id = ? and service_id is not distinct from ?
create index if not exists chat_messages_thread_idx
    on public.chat_messages (client_id, service_id, created_at desc);

-- The admin "Live Chats" list groups the newest 400 rows by thread,
-- and the unread dot is counted per thread.
create index if not exists chat_messages_thread_unread_idx
    on public.chat_messages (client_id, service_id)
    where read_by_admin = false;
