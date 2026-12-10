-- ============================================================
-- 20261220_guest_inquiry_replies.sql
-- ------------------------------------------------------------
-- Admin panel → Clients → Guest Inquiries.
--
-- The guest register merges two real sources:
--   * public.messages  – the public Contact form (no account), and
--   * public.inquiries – a CRM inquiry with no user_id attached.
--
-- Answering a guest happens outside the app (the admin replies from
-- their own mail client through a mailto: link), so the only thing
-- the database has to remember is WHETHER the inquiry was answered.
-- `replied_at` is that memory, and it drives the New / Replied badge.
-- Nothing is backfilled: every row that exists now is unanswered by
-- definition, so replied_at = null is already the correct value.
--
-- `messages.status` is a small explicit state for the same reason;
-- the check constraint keeps typos out of it.
-- ============================================================

-- ---------- public.messages (contact form) ----------
alter table public.messages
    add column if not exists status text not null default 'new',
    add column if not exists replied_at timestamptz;

do $$
begin
    if not exists (
        select 1 from pg_constraint
        where conname = 'messages_status_check'
          and conrelid = 'public.messages'::regclass
    ) then
        alter table public.messages
            add constraint messages_status_check
            check (status in ('new', 'replied'));
    end if;
end $$;

comment on column public.messages.status is
    'Guest inquiry state used by the admin Client Management screen: new | replied.';
comment on column public.messages.replied_at is
    'Set when an admin replies to this guest inquiry from the admin panel.';

-- ---------- public.inquiries (CRM inquiry without an account) ----------
alter table public.inquiries
    add column if not exists replied_at timestamptz;

comment on column public.inquiries.replied_at is
    'Set when an admin replies to this inquiry from the admin panel. The CRM workflow column stays `status`.';

-- The guest register filters on "not answered yet" often enough to
-- deserve an index on both sources.
create index if not exists messages_replied_at_idx
    on public.messages (replied_at);

create index if not exists inquiries_replied_at_idx
    on public.inquiries (replied_at);

-- ---------- keep the flags writable by admins only ----------
-- Both tables already carry an is_admin()-gated policy; nothing new is
-- granted here. Anonymous visitors may INSERT contact rows (existing
-- policy) but must never be able to mark them answered.
