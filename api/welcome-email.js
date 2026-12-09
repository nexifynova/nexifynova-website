// ============================================================
// api/welcome-email.js
// ------------------------------------------------------------
// POST (Authorization: Bearer <supabase access token>)
//   -> sends the one-time "your account is ready" email through Resend.
//
// Why not reuse api/send-email.js:
//   send-email.js is the public notification relay (contact / career /
//   order forms) and deliberately rejects unknown types so the public
//   form cannot mail arbitrary people. A welcome email must be tied to a
//   real, signed-in account, so it is authenticated here instead.
//
// Exactly ONE email per account:
//   the stamp lives in auth.users.raw_app_meta_data.welcome_email_sent_at,
//   which the browser cannot write (user_metadata can). A second call
//   answers { sent: false, reason: "already_sent" } instead of re-sending.
//
// Environment (exact Vercel variable names - do not rename):
//   SUPABASE_URL               Project URL.
//   SUPABASE_SERVICE_ROLE_KEY  SERVER ONLY. Reads/stamps app_metadata.
//   SUPABASE_ANON_KEY          Publishable key, used as the `apikey` when
//                              verifying the caller's access token.
//   RESEND_API_KEY             Sends the email.
//   SITE_URL                   Public origin used in the email links.
//   RESEND_FROM / RESEND_REPLY_TO  Optional From / Reply-To overrides.
//   ADMIN_EMAIL                Optional address shown for "not you?" replies.
//
// A missing key answers 503 config_missing (never "Bearer undefined" sent
// to Resend, which reports a misleading "API key is invalid").
// ============================================================

const IS_PRODUCTION = process.env.VERCEL_ENV === 'production'
    || process.env.NODE_ENV === 'production';

// Local-development fallback only; production must always use the env vars.
const DEV_SUPABASE_URL = 'https://wsflwxtmuuauqmsfhnux.supabase.co';
const DEV_ANON_KEY = 'sb_publishable_Y7IodREs-0HHi2BIevgLBQ_WqO63O5I';

function envValue(name) {
    const raw = process.env[name];
    return typeof raw === 'string' ? raw.trim() : '';
}

const SUPABASE_URL = (envValue('SUPABASE_URL') || DEV_SUPABASE_URL).replace(/\/+$/, '');
const SERVICE_KEY = envValue('SUPABASE_SERVICE_ROLE_KEY') || envValue('SUPABASE_SERVICE_KEY');
const ANON_KEY = envValue('SUPABASE_ANON_KEY') || (IS_PRODUCTION ? '' : DEV_ANON_KEY);
const RESEND_KEY = envValue('RESEND_API_KEY');

const DEFAULT_SITE_URL = 'https://www.nexifynova.co.uk';
const SITE_URL_RAW = envValue('SITE_URL') || DEFAULT_SITE_URL;
const SITE_URL = (/^https?:\/\/[^/\s]+/i.test(SITE_URL_RAW) ? SITE_URL_RAW : DEFAULT_SITE_URL).replace(/\/+$/, '');
const FROM_EMAIL = envValue('RESEND_FROM') || 'Nexify Nova <info@nexifynova.co.uk>';
const REPLY_TO = envValue('RESEND_REPLY_TO') || 'info@nexifynova.co.uk';
const ADMIN_EMAIL = envValue('ADMIN_EMAIL') || 'info@nexifynova.co.uk';

const STAMP_KEY = 'welcome_email_sent_at';

// Per-instance throttle: a broken client loop must not burn the Resend quota.
const sends = new Map();
const WINDOW_MS = 10 * 60 * 1000;
const MAX_SENDS = 5;

function isRateLimited(key) {
    const now = Date.now();
    const entry = sends.get(key);
    if (!entry || now - entry.first > WINDOW_MS) {
        sends.set(key, { first: now, count: 1 });
        return false;
    }
    entry.count += 1;
    return entry.count > MAX_SENDS;
}

const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

function escapeHtml(value) {
    return String(value === undefined || value === null ? '' : value)
        .replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch]);
}

function configError(res, missing) {
    console.error('welcome-email: missing environment variable(s):', missing.join(', '));
    return res.status(503).json({
        error: `Server configuration is incomplete. Add ${missing.join(' and ')} in Vercel -> `
             + 'Settings -> Environment Variables (Production + Preview), then redeploy.',
        code: 'config_missing',
        missing
    });
}

// ------------------------------------------------------------
// Supabase helpers
// ------------------------------------------------------------

// Ask Supabase who owns this access token. An expired / rotated JWT is
// answered with 403 bad_jwt (not 401), so anything non-2xx is "not signed in".
async function getTokenUser(token) {
    let res;
    try {
        res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
            headers: { apikey: ANON_KEY || SERVICE_KEY, Authorization: `Bearer ${token}` },
            cache: 'no-store'
        });
    } catch (error) {
        console.error('welcome-email: token check failed:', error.message);
        return null;
    }
    if (!res.ok) return null;
    const user = await res.json().catch(() => null);
    return user && user.id ? user : null;
}

// app_metadata is server-controlled (the browser cannot write it), so the
// stamp cannot be forged or cleared by the client. GoTrue replaces the whole
// object on update, so every existing key is merged back in.
async function writeAppMetadata(userId, appMetadata) {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${encodeURIComponent(userId)}`, {
        method: 'PUT',
        headers: {
            apikey: SERVICE_KEY,
            Authorization: `Bearer ${SERVICE_KEY}`,
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({ app_metadata: appMetadata })
    });
    if (!res.ok) {
        console.error('welcome-email: app_metadata update failed:',
            res.status, await res.text().catch(() => ''));
        return false;
    }
    return true;
}

function stampWelcomeSent(user) {
    const merged = Object.assign({}, user.app_metadata || {}, {
        [STAMP_KEY]: new Date().toISOString()
    });
    return writeAppMetadata(user.id, merged);
}

// Best-effort rollback: keep the other app_metadata keys, drop only our stamp,
// so a failed send can still be retried later.
function clearStamp(user) {
    const restored = Object.assign({}, user.app_metadata || {});
    delete restored[STAMP_KEY];
    delete restored.welcome_email_sent;
    return writeAppMetadata(user.id, restored);
}

// ------------------------------------------------------------
// Email body
// ------------------------------------------------------------

function displayName(user) {
    const meta = user.user_metadata || {};
    const name = String(meta.full_name || meta.name || meta.display_name || '').trim();
    if (name) return name;
    const local = String(user.email || '').split('@')[0] || '';
    return local ? local.replace(/[._-]+/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase()) : 'there';
}

function buildEmail(user) {
    const safeName = escapeHtml(displayName(user));
    const safeEmail = escapeHtml(user.email || '');
    const homeUrl = escapeHtml(`${SITE_URL}/`);
    const contactUrl = escapeHtml(`${SITE_URL}/#contact`);
    const year = new Date().getFullYear();
    const role = String((user.app_metadata && user.app_metadata.role) || 'client').toLowerCase();
    const intro = role === 'employee'
        ? 'Your Nexify Nova employee account is ready. Sign in at any time to open your dashboard and pick up new client orders.'
        : 'Your Nexify Nova account is ready. You can now sign in to track your projects, message the team and keep everything in one place.';

    return `<!DOCTYPE html>
<html><body style="margin:0;padding:0;background:#0a0a0f;font-family:Arial,Helvetica,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0a0a0f;padding:32px 16px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#12121a;border:1px solid #262633;border-radius:12px;overflow:hidden;">
        <tr><td style="padding:28px 32px 8px;">
          <div style="font-size:12px;letter-spacing:3px;text-transform:uppercase;color:#8b8b9a;">Nexify Nova</div>
          <div style="font-size:26px;font-weight:800;color:#ffffff;letter-spacing:-0.02em;margin-top:6px;">NEXIFY <span style="color:#d4a02b;">NOVA</span></div>
        </td></tr>
        <tr><td style="padding:8px 32px 0;">
          <h1 style="font-size:20px;color:#ffffff;margin:18px 0 10px;">Welcome aboard, ${safeName}</h1>
          <p style="font-size:15px;line-height:1.65;color:#b8b8c6;margin:0 0 18px;">${intro}</p>
          <p style="font-size:15px;line-height:1.65;color:#b8b8c6;margin:0 0 20px;">
            Your account email is <strong style="color:#ffffff;">${safeEmail}</strong>.
          </p>
          <table role="presentation" cellpadding="0" cellspacing="0" style="margin:6px 0 22px;">
            <tr><td style="border-radius:8px;background:#d4a02b;">
              <a href="${homeUrl}" style="display:inline-block;padding:14px 26px;font-size:15px;font-weight:700;color:#0a0a0f;text-decoration:none;">Open Nexify Nova</a>
            </td></tr>
          </table>
          <p style="font-size:13px;line-height:1.65;color:#8b8b9a;margin:0 0 8px;">
            Need a hand getting started? Reply to this email or use the
            <a href="${contactUrl}" style="color:#d4a02b;text-decoration:none;">contact form</a> and a member of the team will get back to you.
          </p>
          <p style="font-size:13px;line-height:1.65;color:#8b8b9a;margin:0 0 24px;">
            If the button doesn't work, copy this address into your browser:<br />
            <span style="word-break:break-all;color:#d4a02b;">${homeUrl}</span>
          </p>
        </td></tr>
        <tr><td style="padding:18px 32px 28px;border-top:1px solid #262633;">
          <p style="font-size:12px;line-height:1.6;color:#6f6f7d;margin:0;">
            You are receiving this one-time email because an account was created for this address at ${escapeHtml(SITE_URL)}.
            If that wasn't you, contact us at ${escapeHtml(ADMIN_EMAIL)}.
          </p>
        </td></tr>
      </table>
      <p style="font-size:11px;color:#4a4a57;margin:18px 0 0;">&copy; ${year} Nexify Nova &middot; Digital Business Solutions</p>
    </td></tr>
  </table>
</body></html>`;
}

async function sendWelcomeEmail(user) {
    const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${RESEND_KEY}`
        },
        body: JSON.stringify({
            from: FROM_EMAIL,
            to: [user.email],
            reply_to: REPLY_TO,
            subject: 'Welcome to Nexify Nova',
            html: buildEmail(user),
            text: `Hi ${displayName(user)},\n\n`
                + 'Your Nexify Nova account is ready. Sign in any time at '
                + `${SITE_URL}/\n\n`
                + 'Need a hand getting started? Just reply to this email.\n\n'
                + '- The Nexify Nova team'
        })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || `Resend responded ${res.status}`);
    return data;
}

// ------------------------------------------------------------
// Handler
// ------------------------------------------------------------
module.exports = async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');

    if (req.method !== 'POST') {
        res.setHeader('Allow', 'POST');
        return res.status(405).json({ error: 'Method not allowed' });
    }

    const missing = [];
    if (!RESEND_KEY) missing.push('RESEND_API_KEY');
    if (!SERVICE_KEY) missing.push('SUPABASE_SERVICE_ROLE_KEY');
    if (!ANON_KEY) missing.push('SUPABASE_ANON_KEY');
    if (!envValue('SUPABASE_URL') && IS_PRODUCTION) missing.push('SUPABASE_URL');
    if (missing.length) return configError(res, missing);

    const authHeader = String(req.headers.authorization || '').trim();
    const token = /^Bearer\s+(.+)$/i.exec(authHeader);
    if (!token || !token[1].trim()) {
        return res.status(401).json({ sent: false, error: 'Missing bearer token.' });
    }

    const user = await getTokenUser(token[1].trim());
    if (!user) {
        return res.status(401).json({ sent: false, error: 'Your session has expired. Please sign in again.' });
    }

    // Only ever mail the address this token belongs to. The optional body
    // `email` field is ignored on purpose, so the route cannot be used as an
    // open relay by a signed-in user.
    const email = String(user.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 254) {
        return res.status(400).json({ sent: false, error: 'This account has no usable email address.' });
    }

    const appMeta = user.app_metadata || {};
    if (appMeta[STAMP_KEY] || appMeta.welcome_email_sent === true) {
        return res.status(200).json({ sent: false, reason: 'already_sent' });
    }

    if (isRateLimited(user.id)) {
        return res.status(429).json({ sent: false, reason: 'rate_limited' });
    }

    // Claim the send before calling Resend so two tabs opening at the same time
    // cannot both deliver the email.
    const stamped = await stampWelcomeSent(user);
    if (!stamped) {
        return res.status(502).json({ sent: false, reason: 'stamp_failed' });
    }

    try {
        const result = await sendWelcomeEmail(user);
        return res.status(200).json({ sent: true, id: (result && result.id) || null });
    } catch (error) {
        console.error('welcome-email: send failed:', error.message);
        // Nothing was delivered, so the stamp must not block a later retry.
        await clearStamp(user);
        return res.status(502).json({ sent: false, reason: 'send_failed' });
    }
};
