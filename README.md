# nexifynova-website
A site where we offer for Business web sites and accounting solutions.

## Deployment notes

### Required Vercel environment variables
| Name | Purpose |
| --- | --- |
| `SUPABASE_URL` | Supabase project URL (falls back to the value baked into `api/*`) |
| `SUPABASE_ANON_KEY` | Public key used for reads |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-side writes for `api/site-settings.js` and admin password-reset links |
| `RESEND_API_KEY` | Sends the branded password reset email |
| `SITE_URL` | Public origin, e.g. `https://nexifynova.co.uk` (used in reset links) |

Endpoints degrade gracefully: without the service-role key the admin panel
still tries a direct Supabase write, and without `RESEND_API_KEY` the reset
email is sent by Supabase's own mailer instead.

### One-time database fix
Run `supabase/migrations/20261209_site_settings_policies.sql` in the Supabase
SQL editor. It adds the missing admin `UPDATE`/`INSERT` policies on
`public.site_settings` (previously PostgREST answered `200 OK` while changing
zero rows, which is why the "Hide Testimonials" toggle never persisted) and
restores the section that was meant to stay hidden.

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

