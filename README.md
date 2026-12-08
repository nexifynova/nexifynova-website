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
