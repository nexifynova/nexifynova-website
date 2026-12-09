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
5. `supabase/migrations/20261213_jobs_rls_and_function_search_path.sql`
6. `supabase/migrations/20261214_service_plans_admin_notifications.sql`

**Status: all six are applied on `wsflwxtmuuauqmsfhnux`.** Step 4 was applied
as migration `crm_deals_orders_revenue_phase3`, which is also what created
`NN-ORD-2026-001` as the next order number; step 5 is
`jobs_rls_and_function_search_path`; step 6 is
`service_plans_and_admin_notifications_v2`. Every statement is idempotent, so
re-pasting a file to double-check is safe.

Two things in that file depend on the live schema rather than on assumptions:

* `public.inquiries.id` on this project is a **`bigint` identity** column (the
  table existed before phase 2), not the `uuid` used by
  `20261211_inquiries_client_orders.sql`. Section 1b therefore copies the type
  of `public.inquiries.id` at run time with `format_type()` before adding
  `orders.inquiry_id`, and only then adds the foreign key. A hard-coded
  `uuid` would make the key impossible here (`key columns are of incompatible
  types`). Consequence for the UI: inquiry ids arrive from the API as numbers,
  so `crmFindInquiry()` in `js/admin.js` compares them as strings.
* The precondition check uses `to_regprocedure('public.is_admin(uuid)')`, not
  `to_regproc(...)`: `to_regproc` returns `NULL` as soon as a function name has
  more than one overload, and this project has both `public.is_admin()` and
  `public.is_admin(uuid)`.

The phase 3 file upgrades `public.orders` (added in step 2) instead of creating
it, because the table already exists:

* new columns `inquiry_id` (one order per inquiry), `advance_paid`,
  `order_details`, `party_name`, `expected_delivery_date`,
* legacy `status` values are normalised to `in_process` and the check
  constraints are re-pinned to `in_process | completed | cancelled` and
  `unpaid | partial | paid`,
* `order_id_string` is generated by a `BEFORE INSERT` trigger under a
  `pg_advisory_xact_lock` as `NN-ORD-YYYY-NNN` (sequence restarts every year, so
  `NN-ORD-2026-003` means order 3 of 2026 — never typed by the client),
* `public.slips` (`order_id` → `public.orders`, `slip_data` jsonb) stores one
  printable slip per order, readable only by the owning client
  (`auth.uid() = orders.user_id`) or an admin; anonymous access is revoked,
* row level security on both tables: clients read their own rows and admins
  (`public.is_admin(auth.uid())`) read/write everything.

The file ends with four verification `select`s — the `orders` columns, the
constraints (`orders_status_check`, `orders_payment_status_check`,
`orders_order_id_string_key`), the policies on `orders` and `slips`, and
`public.next_order_id_string()` — which must answer `NN-ORD-2026-001` on an
empty project.

Before the upgrade (e.g. on a fresh clone) the **Confirmed Orders**,
**Revenue** and **Generate Slip** admin tabs still load, but every write reports
the real cause — PostgREST answers `200 OK` with zero rows when RLS swallows a
write — and the message names the file above.

### Row level security on the careers tables — `jobs` / `job_openings`

Step 5 exists because these were the last two public tables with **RLS
disabled** (Supabase linter `0013_rls_disabled_in_public`). `anon` held
`INSERT/UPDATE/DELETE/TRUNCATE` on both, so anyone with the public anon key
could rewrite the careers board — and note that **RLS never gates `TRUNCATE`**,
so a policy alone would not have been enough.

| Table | Public read (`anon`, `authenticated`) | Admin read | Admin write |
|---|---|---|---|
| `jobs` | `lower(coalesce(status,'active')) = 'active'` | `is_admin(auth.uid())` | `is_admin(auth.uid())` on INSERT/UPDATE/DELETE |
| `job_openings` | `coalesce(is_active, true)` | `is_admin(auth.uid())` | `is_admin(auth.uid())` on INSERT/UPDATE/DELETE |

* The public column is `jobs.status` (default `'active'`) and
  `job_openings.is_active` (default `true`). Both predicates treat `NULL` as
  *active*, so legacy rows without a value do not disappear from the public
  careers page; a closed/deactivated row is admin-only.
* Two SELECT policies per table are **permissive**, so they are OR'ed: that is
  what lets `js/admin.js` list every opening (it reads without a filter) while
  `js/main.js` still only ever sees `.eq('is_active', true)` rows.
* `anon` keeps `SELECT` only — `INSERT/UPDATE/DELETE` and `TRUNCATE` are
  revoked from it on both tables, and `TRUNCATE` is also revoked from
  `authenticated` (no policy can restrict it, so it must not be granted).
  `service_role` bypasses RLS and keeps full access.
* The same file pins the `search_path` of the `SECURITY DEFINER` helpers
  (`public.is_admin()`, `public.is_admin(uuid)`, `public.check_is_admin()`).
  It uses `ALTER FUNCTION … SET search_path = public` rather than
  `CREATE OR REPLACE`, which keeps each function's OID/body/ACL so every
  existing RLS policy stays bound to it.

Verified on `wsflwxtmuuauqmsfhnux` by impersonating each role
(`begin; … set local role anon|authenticated; … rollback;`): anonymous reads
return the 3 active openings and hide an inactive probe row; an anonymous
insert fails with `permission denied for table job_openings`; a non-admin
signed-in user's insert fails with `new row violates row-level security policy`
and their UPDATE/DELETE touch 0 rows; an admin (`is_admin` = true) sees the
inactive row and can insert. `function_search_path_mutable` now reports only
`public.notify_new_order`, which is outside this change.

### CRM phase 4 — plans, dynamic discounts, notifications & social proof

`supabase/migrations/20261214_service_plans_admin_notifications.sql` adds the
last pieces of the CRM. It is **already applied** on `wsflwxtmuuauqmsfhnux`:

| Object | What it is for |
| --- | --- |
| `public.service_plans` | Multi-installment plans per service: `plan_name`, `down_payment`, `monthly_installment`, `total_months`, `total_cost`, `is_active`, `sort_order` |
| `public.services.discount_applies_to_all_plans` | `true` = the linked offer's % also comes off every installment plan; `false` = the discount is on the one-time price only |
| `public.inquiries.plan_id` | The plan the client picked (`uuid`, cleared when the plan is deleted) — `inquiries.id` itself stays `bigint` |
| `public.notify_events` | One row per event, written by triggers (`notify_on_inquiry`, `notify_on_order`, `notify_on_profile`) and read only by admins |

Access model: anonymous visitors can read **active** plans (the offer page needs
them), admins write plans with `public.is_admin(auth.uid())`, and
`notify_events` is admin-only for `SELECT`/`UPDATE` with **no** insert policy —
the `SECURITY DEFINER` trigger function `public.log_notify_event()` writes it, and
it swallows every exception so a notification can never fail a client's
inquiry, order or sign-up.

The file also repairs the live `site_settings` row (it still carried
`hidden_sections = ["testimonials"]`, which is why the Testimonials **link** kept
disappearing even after the section was switched back on).

### Navbar buttons and homepage sections — one contract

`public.site_settings` keeps two independent jsonb arrays and **both** are
honoured by `js/site-settings.js`:

| Column | Holds | Effect on the homepage |
| --- | --- | --- |
| `nav_items` | the navbar ids that are **hidden** | that `<li id="nav-…">` stays hidden |
| `hidden_sections` | the section keys that are **hidden** (`testimonials`, `showcase`) | `[data-section-key]` is hidden, and its link is hidden too (`SECTION_NAV_MAP`) |

In the admin panel **every checkbox means "tick = show"**. The old rows said
"tick to hide" while the section switches right below them said "tick to show",
so unticking "Testimonials" meant two opposite things, the renderer picked one
of them, and the tick jumped back to checked right after a *successful* save.
Now:

* unticking a navbar row stores that id in `nav_items`;
* unticking a section stores its key in `hidden_sections` **and** hides its
  navbar row (greyed out, `data-section-off="1"`), because a link cannot scroll
  to a hidden section; ticking the section back on restores the button;
* `saveSiteSettings()` re-renders every control from the row the API read back
  and verified (`renderSettingsControls`), and `loadSettings()` refuses to
  overwrite controls while they are dirty — so neither the save alert nor a tab
  switch can undo what the admin just saved.

The same change ships five UI pieces:

* **Smart pricing** — `parseOfferPercent()` reads the percentage out of
  `offers.discount_text` ("20% OFF for the first 5 clients"). The card shows the
  original price struck through, the discounted price in gold and a `Save 20%`
  badge. Text without a `%` is treated as a label only, so nothing is ever shown
  as discounted when it is not.
* **Installment plans** — a plan repeater in **Manage Services**
  (`#servicePlanRows`) writes `service_plans`; the client dashboard picks the
  plan in the **Inquire / Order Now** modal and sends `inquiries.plan_id`.
* **Full-screen offer page** — `#offerPage` (dark + gold, `js/main.js`
  `openServiceOffer`) shows the strike-through price, the oversized discounted
  price, every plan and a **Proceed to Order** button.
* **Admin notifications** — a fixed rail inside the SPA dashboard, a blinking
  bell with a red unread badge, a `LIVE` ticker, and `window.speechSynthesis`
  announcements for events that arrive while the dashboard is open
  (`js/admin.js`, polled every 20 s from `public.notify_events`).
* **Live visitor social proof** — `js/social-proof.js` shows a bottom-left
  widget for 10 s every 30 s; the dot colour is the message (green = order,
  orange = offer viewed, blue = browsing), and it stays hidden in the admin
  panel or after the visitor dismisses it.

Email notifications reuse the existing `api/send-email.js` route (Resend, server
key): it now accepts `Service Inquiry` and `New Client Signup` payloads in
addition to the contact / career / employee-order ones, and the inquiry email
includes the chosen plan (down payment, monthly × months, total). A failure there
is logged and ignored — the database row is already saved.

The same file also revokes `EXECUTE` on the trigger helpers
(`log_notify_event`, `handle_new_user`, `notify_new_order`, `rls_auto_enable`)
from `PUBLIC` — trigger functions are called by the trigger machinery, which
performs no ACL check, so they must not be reachable as RPC endpoints (linter
`0028` / `0029`). Verified by inserting `public.inquiries` **as the
`authenticated` role**: the insert and the trigger both still succeed.
`public.is_admin(uuid)` keeps its grant on purpose: RLS policies call it as the
querying role and it only returns a boolean.

### Routes

* `/` – marketing site (`index.html`)
* `/admin` – rewritten to `index.html` (the admin panel lives in the SPA)
* `/reset-password` – rewritten to `reset-password.html`
* `/api/site-settings` – public GET, admin POST (verified write)
* `/api/request-password-reset` – admin recovery email via Resend
* `/api/send-email` – admin notification email (contact, career, employee order,
  service inquiry, new client signup) via Resend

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

## Troubleshooting: "Guest" navbar, dead sign-in, admin panel CORS error

Those three symptoms always mean the browser received no answer from
`https://<project-ref>.supabase.co`, so **no session, no profile and no role**
could be read. They are not caused by the navbar or settings code.

| What the console shows | What it means | What to do |
| --- | --- | --- |
| `Cross-Origin Request Blocked` on `/rest/v1/profiles` | The response had no CORS header: a paused/over-quota project, a blocked domain, or a bad `apikey` | Supabase dashboard: resume the project if it shows *Paused*; check billing/quota |
| `401 Invalid API key` | The publishable key in `js/supabase-config.js` no longer matches the project | Settings -> API Keys: copy the current publishable key into `js/supabase-config.js` |
| `The Supabase library (cdn.jsdelivr.net) did not load` | The SDK script itself was blocked | Disable the ad-blocker/proxy for the site, reload |
| `Failed to fetch` on `/auth/v1/token` | Same transport failure on the auth endpoint | Same as the first row |

REST CORS needs **no** allow-list entry: Supabase always answers the REST API
with `Access-Control-Allow-Origin: *`. The site origin only matters for
**Authentication -> URL Configuration** (Site URL and Redirect URLs), which
controls where confirmation and OAuth links may return to.

Quick check from a terminal (a paused project answers 5xx/timeout, a rotated
key answers 401, a healthy project answers 200 with `access-control-allow-origin`):

```bash
curl -i -H "apikey: <publishable-key>" \
  "https://<project-ref>.supabase.co/rest/v1/profiles?select=role&limit=1"
```

The front end now distinguishes these cases instead of hiding them: a transport
failure is shown as a network/CORS problem (`window.isNetworkError()`), never as
"Invalid email or password" or "this account does not have admin access".
