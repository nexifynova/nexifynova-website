# nexifynova-website
A site where we offer for Business web sites and accounting solutions.

## Deployment notes

### Required Vercel environment variables

The names below are read **verbatim** by the routes in `api/`. Renaming one in
the Vercel dashboard breaks the matching endpoint, so keep this spelling:

| Name | Read by | Purpose |
| --- | --- | --- |
| `SUPABASE_URL` | all `api/*` | Supabase project URL |
| `SUPABASE_ANON_KEY` | `api/site-settings.js` | Publishable/anon key for public reads |
| `SUPABASE_SERVICE_ROLE_KEY` | `api/site-settings.js`, `api/request-password-reset.js` | Secret key: bypasses RLS for admin writes and mints recovery links. **Server only** |
| `RESEND_API_KEY` | `api/send-email.js`, `api/request-password-reset.js` | Sends the notification and password-reset emails |
| `SITE_URL` | `api/send-email.js`, `api/request-password-reset.js` | Public origin used server-side to build links, e.g. `https://www.nexifynova.co.uk` |

Optional overrides: `RESEND_FROM`, `RESEND_REPLY_TO`, `ADMIN_EMAIL`.

Copy `.env.example` to `.env.local` for local development (`.env*` is
gitignored; only `.env.example` is tracked).

**Production has no hardcoded fallback for the two keys.** If a key is missing
the endpoint answers `503` with `code: "config_missing"` and the exact variable
name instead of silently authenticating with a stale built-in value. The
literals that remain in `api/*` are local-development only.

**`SITE_URL` is server-side only.** The browser cannot read it, so client code
builds redirects from `window.location.origin` (`js/password-reset.js`). Use the
canonical host the site actually serves: the apex domain
(`https://nexifynova.co.uk/...`) answers with a `308` redirect to
`https://www.nexifynova.co.uk/...`, so a reset link built on the apex costs an
extra hop. Also add the same origin to **Supabase → Authentication → URL
Configuration → Redirect URLs**, otherwise Supabase discards `redirect_to`.

Graceful degradation: without the service-role key the admin panel still tries
a direct Supabase write (needs the migration below), the reset route falls back
to Supabase's own mailer (`{ fallback: true, reason }`), and `api/send-email.js`
returns `503 config_missing` instead of calling Resend with `Bearer undefined`.

### One-time database fix
Run `supabase/migrations/20261209_site_settings_policies.sql` in the Supabase
SQL editor. It adds the missing admin `UPDATE`/`INSERT` policies on
`public.site_settings` (previously PostgREST answered `200 OK` while changing
zero rows, which is why the "Hide Testimonials" toggle never persisted) and
restores the section that was meant to stay hidden.

### One-time database fix — CRM services & offers
Run `supabase/migrations/20261210_crm_services_offers_orders.sql` in the Supabase
SQL editor. It creates `public.offers`, `public.services` (with `services.offer_id`)
and `public.orders`, then adds the policies that let **admins** write while the
public site can only read *active* rows.

Until it is applied, the new **Manage Services** and **Manage Offers** admin tabs
load but every save fails with a message naming that file — PostgREST answers
`200 OK` with zero rows when RLS (or a missing table) swallows a write, so the
panel reports the real cause instead of a false "Saved!".

### One-time database fix — client inquiries ("Orders From Outsider")
Run `supabase/migrations/20261211_inquiries_client_orders.sql` in the Supabase
SQL editor. It creates `public.inquiries` — the row a client writes when they use
**Connect to Company / Place Order** on their profile page — with:

* `user_id` → `auth.users`, `service_id` → `public.services`, a required
  `message`, and `status` limited to `pending`, `in_discussion`, `deal_done`,
  `cancelled` (default `pending`),
* three policies: a client may insert their own row, read their own rows, and an
  admin (`public.is_admin(auth.uid())`) may read and update every row.

The project already had `public.inquiries` from the old contact form
(`id, name, email, phone, message, created_at`), so the file **upgrades it in
place** instead of skipping it: `user_id`, `service_id` and `status` are added,
old rows keep their data and start as `pending`, and the admin table falls back
to the stored `name` / `email` for those rows ("No account linked" when both are
empty). The file also revokes anonymous access to the table, because the live
contact form writes to `public.messages` — nothing else uses it.


Until it is applied, the storefront still lists the active services, but sending
an inquiry fails with a message naming that file, and the admin
**Orders From Outsider** tab shows the same hint instead of an empty table.


### One-time database fix — deals, orders, revenue & slips (CRM phase 3)

Apply the CRM migrations **in this order** in the Supabase SQL editor
(project `wsflwxtmuuauqmsfhnux`) — each file upgrades the previous one in
place, so re-running an older file after a newer one is not supported:

1. `supabase/migrations/20261209_site_settings_policies.sql`
2. `supabase/migrations/20261210_crm_services_offers_orders.sql`
3. `supabase/migrations/20261211_inquiries_client_orders.sql`
4. `supabase/migrations/20261212_crm_deals_orders_revenue.sql`

The phase 3 file upgrades `public.orders` (added in step 2) instead of creating
it, because the table already exists:

* new columns `inquiry_id` (one order per inquiry), `advance_paid`,
  `order_details`, `party_name`, `expected_delivery_date`,
* legacy `status` values are normalised to `in_process` and the check
  constraints are re-pinned to `in_process | completed | cancelled` and
  `unpaid | partial | paid`,
* `order_id_string` is generated by a `BEFORE INSERT` trigger under a
  `pg_advisory_xact_lock` as `NN-ORD-YYYY-NNN` (sequence restarts every year, so
  `05-ORD-2026-003` means order 3 of 2026 — never typed by the client),
* `public.slips` (`order_id` → `public.orders`, `slip_data` jsonb) stores one
  printable slip per order, readable only by the owning client
  (`auth.uid() = orders.user_id`) or an admin; anonymous access is revoked,
* row level security on both tables: clients read their own rows and admins
  (`public.is_admin(auth.uid())`) read/write everything.

Until it is applied, the **Confirmed Orders**, **Revenue** and
**Generate Slip** admin tabs load but every write reports the real cause
(PostgREST answers `200 OK` with zero rows when RLS swallows a write) and the
message names the file above. The file ends with four verification `select`s —
`orders` columns, `slips` columns, the policies, and the trigger — run them to
confirm the upgrade.

### Routes

* `/` – marketing site (`index.html`)
* `/admin` – rewritten to `index.html` (the admin panel lives in the SPA)
* `/reset-password` – rewritten to `reset-password.html`
* `/api/site-settings` – public GET, admin POST (verified write)
* `/api/request-password-reset` – admin recovery email via Resend

## Troubleshooting

### "Settings were NOT saved. Invalid or expired session"

Supabase returns **403 `bad_jwt`** (not 401) for an expired or rotated access
token, and `supabase.auth.getSession()` happily hands back the stored session
even after `expires_at` has passed. Saving therefore used to fail with a
message that looked like a server bug. The client now:

1. checks `expires_at` with a 90 s leeway and calls `refreshSession()` first,
2. retries the POST once after a forced refresh,
3. only then asks the admin to sign in again.

If it still appears, check in this order:

| Symptom | Meaning | Fix |
| --- | --- | --- |
| `code: "invalid_session"` | token rejected by Supabase `auth/v1/user` | sign out and back in |
| `code: "auth_unavailable"` (503) | network or Supabase outage — the session is fine, nothing was signed out | retry shortly |
| `code: "not_admin"` (403) | signed-in account has no admin role | set `role = 'admin'` in `public.profiles` |
| `code: "rls_blocked"` (403) | token is valid but the row write was still refused | run the migration above / set `SUPABASE_SERVICE_ROLE_KEY` |
| `code: "verify_failed"` (409) | write landed but the read-back differs | check for a second writer or a schema default |

The API never trusts `user_metadata.role` (a browser can edit it); it reads
`public.profiles.role` and falls back to the server-set `app_metadata.role`.

