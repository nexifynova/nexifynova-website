// ============================================================
// api/request-password-reset.js
// ------------------------------------------------------------
// POST { email } -> sends a branded "reset your password" email via
// Resend for the Nexify Nova ADMIN account.
//
// Flow:
//   1. Validate the email + basic rate limiting.
//   2. Confirm the address belongs to an admin (profiles.role = 'admin',
//      or ADMIN_EMAIL) using the service-role key.
//   3. Ask Supabase Auth for a one-time recovery link
//      (POST /auth/v1/admin/generate_link, type=recovery).
//   4. Email the link through Resend -> /reset-password?token_hash=...
//
// If SUPABASE_SERVICE_ROLE_KEY or RESEND_API_KEY is missing, the response
// contains { fallback: true } and the browser falls back to Supabase's own
// resetPasswordForEmail() mailer, so the admin can still recover the account.
// The response never reveals whether an address exists.
// ============================================================

// ------------------------------------------------------------
// Environment (exact Vercel variable names - do not rename)
//   SUPABASE_SERVICE_ROLE_KEY -> mints the one-time recovery link (RLS bypass)
//   RESEND_API_KEY            -> sends the branded email
//   SITE_URL                  -> public origin used in the reset link
// The literals below are LOCAL DEVELOPMENT ONLY. If a key is missing the
// endpoint degrades to Supabase's own mailer and says which variable is absent.
// ------------------------------------------------------------
const IS_PRODUCTION = process.env.VERCEL_ENV === 'production'
    || process.env.NODE_ENV === 'production';

const DEV_SUPABASE_URL = 'https://wsflwxtmuuauqmsfhnux.supabase.co';
const DEFAULT_SITE_URL = 'https://www.nexifynova.co.uk';

function envValue(name) {
    const raw = process.env[name];
    return typeof raw === 'string' ? raw.trim() : '';
}

const SUPABASE_URL = (envValue('SUPABASE_URL') || DEV_SUPABASE_URL).replace(/\/+$/, '');
// Exact name first; the historical alias stays so older deployments keep working.
const SERVICE_KEY = envValue('SUPABASE_SERVICE_ROLE_KEY') || envValue('SUPABASE_SERVICE_KEY');
const RESEND_KEY = envValue('RESEND_API_KEY');

const SITE_URL_RAW = envValue('SITE_URL') || DEFAULT_SITE_URL;
const SITE_URL = (/^https?:\/\/[^/\s]+/i.test(SITE_URL_RAW) ? SITE_URL_RAW : DEFAULT_SITE_URL).replace(/\/+$/, '');

const ADMIN_EMAIL = (envValue('ADMIN_EMAIL') || 'nexifynova.solutions@gmail.com').toLowerCase();
const FROM_EMAIL = envValue('RESEND_FROM') || 'Nexify Nova <info@nexifynova.co.uk>';
const REPLY_TO = envValue('RESEND_REPLY_TO') || 'info@nexifynova.co.uk';
const RESET_PATH = '/reset-password';

if (IS_PRODUCTION && !envValue('SITE_URL')) {
    console.warn('request-password-reset: SITE_URL is not set - reset links use ' + DEFAULT_SITE_URL + '.');
}

const GENERIC_MESSAGE = 'If that email belongs to an admin account, a password reset link is on its way. Please check your inbox and spam folder.';

// Very small in-memory throttle (per warm serverless instance).
const attempts = new Map();
const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 3;

function isRateLimited(key) {
    const now = Date.now();
    const entry = attempts.get(key);
    if (!entry || now - entry.first > WINDOW_MS) {
        attempts.set(key, { first: now, count: 1 });
        return false;
    }
    entry.count += 1;
    return entry.count > MAX_ATTEMPTS;
}

function escapeHtml(value) {
    return String(value || '').replace(/[&<>"']/g, (ch) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[ch]));
}

function serviceHeaders() {
    return { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, 'Content-Type': 'application/json' };
}

async function findAdminProfile(email) {
    const url = `${SUPABASE_URL}/rest/v1/profiles?select=id,email,role,name&email=eq.${encodeURIComponent(email)}&limit=1`;
    const res = await fetch(url, { headers: serviceHeaders(), cache: 'no-store' });
    if (!res.ok) {
        console.error('profiles lookup failed:', res.status, await res.text());
        return null;
    }
    const rows = await res.json();
    return Array.isArray(rows) && rows[0] ? rows[0] : null;
}

async function createRecoveryLink(email) {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/admin/generate_link`, {
        method: 'POST',
        headers: serviceHeaders(),
        body: JSON.stringify({
            type: 'recovery',
            email,
            redirect_to: `${SITE_URL}${RESET_PATH}`
        })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
        console.error('generate_link failed:', res.status, JSON.stringify(data));
        return '';
    }
    const props = data.properties || {};
    const hashedToken = props.hashed_token || data.hashed_token || '';
    const actionLink = props.action_link || data.action_link || '';
    if (hashedToken) {
        return `${SITE_URL}${RESET_PATH}?token_hash=${encodeURIComponent(hashedToken)}&type=recovery`;
    }
    return actionLink;
}

async function sendResetEmail({ to, name, resetUrl }) {
    const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${RESEND_KEY}`
        },
        body: JSON.stringify({
            from: FROM_EMAIL,
            to: [to],
            reply_to: REPLY_TO,
            subject: 'Reset your Nexify Nova admin password',
            html: buildEmail(name, resetUrl),
            text: `Hi ${name || 'there'},\n\nReset your Nexify Nova admin password here:\n${resetUrl}\n\nThis link expires in about 60 minutes and can only be used once.\n\nIf you didn't request this, ignore this email.`
        })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || `Resend responded ${res.status}`);
    return data;
}


function buildEmail(name, resetUrl) {
    const safeName = escapeHtml(name || 'there');
    const safeUrl = escapeHtml(resetUrl);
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
          <h1 style="font-size:20px;color:#ffffff;margin:18px 0 10px;">Reset your admin password</h1>
          <p style="font-size:15px;line-height:1.65;color:#b8b8c6;margin:0 0 18px;">
            Hi ${safeName}, we received a request to reset the password for your Nexify Nova admin account.
            Click the button below to choose a new password.
          </p>
          <table role="presentation" cellpadding="0" cellspacing="0" style="margin:6px 0 22px;">
            <tr><td style="border-radius:8px;background:#d4a02b;">
              <a href="${safeUrl}" style="display:inline-block;padding:14px 26px;font-size:15px;font-weight:700;color:#0a0a0f;text-decoration:none;">Reset my password</a>
            </td></tr>
          </table>
          <p style="font-size:13px;line-height:1.65;color:#8b8b9a;margin:0 0 8px;">
            This link expires in about 60 minutes and can only be used once.
          </p>
          <p style="font-size:13px;line-height:1.65;color:#8b8b9a;margin:0 0 24px;">
            If the button doesn't work, copy this address into your browser:<br />
            <span style="word-break:break-all;color:#d4a02b;">${safeUrl}</span>
          </p>
        </td></tr>
        <tr><td style="padding:18px 32px 28px;border-top:1px solid #262633;">
          <p style="font-size:12px;line-height:1.6;color:#6f6f7d;margin:0;">
            Didn't request this? You can safely ignore this email — your password will stay the same.
            If you keep receiving these emails, contact us at ${escapeHtml(REPLY_TO)}.
          </p>
        </td></tr>
      </table>
      <p style="font-size:11px;color:#4a4a57;margin:18px 0 0;">&copy; ${new Date().getFullYear()} Nexify Nova &middot; Digital Business Solutions</p>
    </td></tr>
  </table>
</body></html>`;
}

function safeParse(text) {
    try { return JSON.parse(text || '{}'); } catch (e) { return {}; }
}

module.exports = async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');

    if (req.method !== 'POST') {
        res.setHeader('Allow', 'POST');
        return res.status(405).json({ error: 'Method not allowed' });
    }

    const body = typeof req.body === 'string' ? safeParse(req.body) : (req.body || {});
    const email = String(body.email || '').trim().toLowerCase();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 254) {
        return res.status(400).json({ error: 'Please enter a valid email address.' });
    }

    if (isRateLimited(email)) {
        return res.status(429).json({ error: 'Too many reset requests. Please wait 15 minutes and try again.' });
    }

    // Without the service-role key we cannot mint a recovery link, so tell the
    // browser to use Supabase's built-in mailer instead of failing silently.
    if (!SERVICE_KEY) {
        console.warn('request-password-reset: SUPABASE_SERVICE_ROLE_KEY is not set - falling back to the Supabase mailer.');
        return res.status(200).json({
            success: false,
            fallback: true,
            reason: 'SUPABASE_SERVICE_ROLE_KEY missing',
            message: GENERIC_MESSAGE
        });
    }

    try {
        const profile = await findAdminProfile(email);
        const isAdmin = (profile && profile.role === 'admin') || email === ADMIN_EMAIL;

        if (!isAdmin) {
            // Same answer as a success: never disclose which addresses exist.
            return res.status(200).json({ success: true, message: GENERIC_MESSAGE });
        }

        if (!RESEND_KEY) {
            console.warn('request-password-reset: RESEND_API_KEY is not set - falling back to the Supabase mailer.');
            return res.status(200).json({
                success: false,
                fallback: true,
                reason: 'RESEND_API_KEY missing',
                message: GENERIC_MESSAGE
            });
        }

        const resetUrl = await createRecoveryLink(email);
        if (!resetUrl) {
            return res.status(200).json({
                success: false,
                fallback: true,
                reason: 'Supabase could not mint a recovery link',
                message: GENERIC_MESSAGE
            });
        }

        await sendResetEmail({ to: email, name: (profile && profile.name) || '', resetUrl });
        return res.status(200).json({ success: true, message: GENERIC_MESSAGE });
    } catch (error) {
        console.error('request-password-reset error:', error.message);
        return res.status(502).json({ success: false, fallback: true, message: GENERIC_MESSAGE });
    }
};
