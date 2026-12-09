// ============================================================
// api/send-email.js
// ------------------------------------------------------------
// POST -> forwards a contact / career / order notification to the
// business inbox through Resend.
//
// Environment (exact Vercel variable names - do not rename):
//   RESEND_API_KEY   REQUIRED. If it is missing the route answers
//                    503 config_missing instead of calling Resend with
//                    "Bearer undefined" and reporting "API key is invalid".
//   SITE_URL         Public origin, used for the "Open admin panel" button.
//   RESEND_FROM      Optional From header (default info@nexifynova.co.uk).
//   ADMIN_EMAIL      Optional recipient   (default info@nexifynova.co.uk).
//   RESEND_REPLY_TO  Optional Reply-To    (default info@nexifynova.co.uk).
//
// This file only ever runs on the server, so the secret key never
// reaches the browser bundle (js/*.js must not reference it).
// ============================================================

const IS_PRODUCTION = process.env.VERCEL_ENV === 'production'
    || process.env.NODE_ENV === 'production';

// Local-development fallback only; production must always use the env var.
const DEV_SUPABASE_URL = 'https://wsflwxtmuuauqmsfhnux.supabase.co';

function envValue(name) {
    const raw = process.env[name];
    return typeof raw === 'string' ? raw.trim() : '';
}

const SUPABASE_URL = (envValue('SUPABASE_URL') || DEV_SUPABASE_URL).replace(/\/+$/, '');
const RESEND_KEY = envValue('RESEND_API_KEY');
const DEFAULT_SITE_URL = 'https://www.nexifynova.co.uk';
const SITE_URL = (envValue('SITE_URL') || DEFAULT_SITE_URL).replace(/\/+$/, '');
const NOTIFY_EMAIL = envValue('ADMIN_EMAIL') || 'info@nexifynova.co.uk';
const FROM_EMAIL = envValue('RESEND_FROM') || 'Nexify Nova <info@nexifynova.co.uk>';
const REPLY_TO = envValue('RESEND_REPLY_TO') || 'info@nexifynova.co.uk';

const ALLOWED_TYPES = [
    'Contact Message',
    'Job Application',
    'New Employee Order',
    // CRM: a signed-in client asked about / ordered a service (with a plan).
    'Service Inquiry',
    // CRM: a new client account was created.
    'New Client Signup'
];
const MAX_BODY_BYTES = 32 * 1024;
const MAX_TEXT = 5000;

if (IS_PRODUCTION && !envValue('SITE_URL')) {
    console.warn('send-email: SITE_URL is not set - the admin button uses ' + DEFAULT_SITE_URL + '.');
}

// Small per-instance throttle so the public form cannot be used to burn the
// Resend quota or to spam the inbox.
const hits = new Map();
const WINDOW_MS = 10 * 60 * 1000;
const MAX_HITS = 10;

function isRateLimited(key) {
    const now = Date.now();
    const entry = hits.get(key);
    if (!entry || now - entry.first > WINDOW_MS) {
        hits.set(key, { first: now, count: 1 });
        return false;
    }
    entry.count += 1;
    return entry.count > MAX_HITS;
}

const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

function escapeHtml(value) {
    return String(value === undefined || value === null ? '' : value)
        .replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch]);
}

// Subjects must never contain CR/LF (header injection).
function oneLine(value, max) {
    return String(value === undefined || value === null ? '' : value)
        .replace(/[\r\n\t]+/g, ' ')
        .trim()
        .slice(0, max || 160);
}

function plain(value, max) {
    return String(value === undefined || value === null ? '' : value).trim().slice(0, max || MAX_TEXT);
}

function isOwnStorageUrl(url) {
    return typeof url === 'string' && url.indexOf(`${SUPABASE_URL}/storage/`) === 0;
}

// The career form sends its CV link as markup, so `message` is treated as rich
// text: everything is escaped first, then only harmless tags and links that
// point at our own Storage bucket are restored. An injected
// <a href="https://evil.example"> stays visible as text instead of becoming a
// working phishing link inside the admin inbox.
function richText(value, max) {
    const escaped = escapeHtml(plain(value, max)).replace(/\r?\n/g, '<br />');

    return escaped
        .replace(/&lt;(\/?)(br|strong|b|em|i)\s*\/?&gt;/gi, '<$1$2>')
        .replace(/&lt;a href=&quot;([^"&\s]+)&quot;&gt;/gi, (match, url) => (
            isOwnStorageUrl(url)
                ? `<a href="${url}" target="_blank" rel="noopener noreferrer">`
                : match
        ))
        .replace(/&lt;\/a&gt;/gi, '</a>');
}

function configError(res, missing) {
    console.error('send-email: missing environment variable(s):', missing.join(', '));
    return res.status(503).json({
        error: `Server configuration is incomplete. Add ${missing.join(' and ')} in Vercel -> `
             + 'Settings -> Environment Variables (Production + Preview), then redeploy.',
        code: 'config_missing',
        missing
    });
}

function safeParse(body) {
    if (!body) return {};
    if (typeof body === 'object') return body;
    try { return JSON.parse(body) || {}; } catch (error) { return {}; }
}

function wrap(title, rows) {
    return `
        <div style="font-family: Arial, sans-serif; padding: 20px; background: #f9f9f9; color: #333;">
            <h2 style="color: #d4a02b;">${title}</h2>
            ${rows}
        </div>
    `;
}

function row(label, value) {
    return `<p><strong>${label}:</strong> ${value}</p>`;
}

function buildOrderEmail(order) {
    return wrap('🚀 New Order Received', [
        row('Order ID', escapeHtml(order.order_id)),
        row('Client Name', escapeHtml(order.client_name)),
        row('Company', escapeHtml(order.company_name || 'N/A')),
        row('Phone', escapeHtml(order.phone || 'N/A')),
        row('Budget', `${escapeHtml(order.budget)} PKR`),
        row('Offer', `${escapeHtml(order.offer)} PKR`),
        '<p><strong>Requirement Details:</strong></p>',
        `<div style="background: #fff; padding: 15px; border-left: 3px solid #d4a02b; margin-top: 10px;">${richText(order.requirement)}</div>`,
        '<br>',
        `<p><a href="${escapeHtml(`${SITE_URL}/admin`)}" style="background: #d4a02b; color: #fff; padding: 10px 20px; text-decoration: none; border-radius: 5px;">Login to Admin Panel</a></p>`
    ].join('\n'));
}

// Service inquiry: the client picked a service (and, when the admin created
// one, an installment plan). The plan summary is rendered as its own block so
// the admin sees the money at a glance.
function buildInquiryEmail(entry) {
    const plan = entry.plan;
    const planBlock = plan
        ? `<div style="background:#fff; padding:15px; border-left:3px solid #d4a02b; margin:10px 0;">
               <p style="margin:0 0 6px;"><strong>Selected Plan:</strong> ${escapeHtml(plan.name)}</p>
               <p style="margin:0 0 6px;"><strong>Down Payment:</strong> ${escapeHtml(plan.down)}</p>
               <p style="margin:0 0 6px;"><strong>Monthly Installment:</strong> ${escapeHtml(plan.monthly)} × ${escapeHtml(plan.months)} month(s)</p>
               <p style="margin:0;"><strong>Total Cost:</strong> ${escapeHtml(plan.total)}</p>
           </div>`
        : '<p><strong>Selected Plan:</strong> One-time payment</p>';

    return wrap('📨 New Service Inquiry', [
        row('Client Name', escapeHtml(entry.name || entry.email || 'Client')),
        row('Client Email', escapeHtml(entry.email || 'N/A')),
        row('Phone', escapeHtml(entry.phone || 'N/A')),
        row('Service', escapeHtml(entry.service_name || 'Not specified')),
        row('Price', escapeHtml(entry.price || 'On request')),
        row('Offer', escapeHtml(entry.offer || 'No offer attached')),
        planBlock,
        '<p><strong>Client Message:</strong></p>',
        `<div style="background:#fff; padding:15px; border-left:3px solid #d4a02b;">${richText(entry.message)}</div>`,
        '<br>',
        `<p><a href="${escapeHtml(`${SITE_URL}/admin`)}" style="background:#d4a02b; color:#fff; padding:10px 20px; text-decoration:none; border-radius:5px;">Open the Admin Panel</a></p>`
    ].join('\n'));
}

// New client registration.
function buildSignupEmail(entry) {
    return wrap('🎉 New Client Registered', [
        row('Name', escapeHtml(entry.name || 'N/A')),
        row('Email', escapeHtml(entry.email || 'N/A')),
        row('Phone', escapeHtml(entry.phone || 'N/A')),
        row('Business', escapeHtml(entry.business || 'N/A')),
        row('Business Type', escapeHtml(entry.biz_type || 'N/A')),
        row('City', escapeHtml(entry.city || 'N/A')),
        '<br>',
        `<p><a href="${escapeHtml(`${SITE_URL}/admin`)}" style="background:#d4a02b; color:#fff; padding:10px 20px; text-decoration:none; border-radius:5px;">Open the Admin Panel</a></p>`
    ].join('\n'));
}

function buildNotificationEmail(entry) {
    return wrap(`New ${escapeHtml(entry.type)} Received`, [
        row('Name', escapeHtml(entry.name)),
        row('Email', escapeHtml(entry.email)),
        row('Phone', escapeHtml(entry.phone || 'N/A')),
        '<p><strong>Details:</strong></p>',
        `<div style="background: #fff; padding: 15px; border-left: 3px solid #d4a02b;">${richText(entry.message)}</div>`
    ].join('\n'));
}

async function sendViaResend(message) {
    const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${RESEND_KEY}`
        },
        body: JSON.stringify(message)
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
        const error = new Error(data.message || `Resend responded ${response.status}`);
        error.status = response.status;
        throw error;
    }
    return data;
}

async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');

    if (req.method !== 'POST') {
        res.setHeader('Allow', 'POST');
        return res.status(405).json({ error: 'Method not allowed', code: 'method_not_allowed' });
    }

    const declaredSize = Number(req.headers['content-length'] || 0);
    if (declaredSize > MAX_BODY_BYTES) {
        return res.status(413).json({ error: 'That message is too long.', code: 'payload_too_large' });
    }

    // Fail before calling Resend: "Bearer undefined" only produces a confusing
    // "API key is invalid" and the operator cannot tell config from abuse.
    if (!RESEND_KEY) return configError(res, ['RESEND_API_KEY']);

    const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()
        || (req.socket && req.socket.remoteAddress)
        || 'unknown';
    if (isRateLimited(ip)) {
        return res.status(429).json({ error: 'Too many messages. Please try again later.', code: 'rate_limited' });
    }

    const body = safeParse(req.body);

    // Only the three payload shapes our own forms emit are accepted, so the
    // subject line can never be dictated by the caller.
    const requestedType = oneLine(body.type, 40);
    const type = ALLOWED_TYPES.indexOf(requestedType) === -1 ? 'Contact Message' : requestedType;

    const name = oneLine(body.name, 120);
    const email = oneLine(body.email, 254);
    const phone = oneLine(body.phone, 40);
    const clientName = oneLine(body.client_name, 120);
    const message = plain(body.message);
    const requirement = plain(body.requirement);

    const isOrder = type === 'New Employee Order';
    const isInquiry = type === 'Service Inquiry';
    const isSignup = type === 'New Client Signup';
    const senderName = isOrder ? clientName : name;

    // Validation differs per shape: an order needs its id, a signup only needs a
    // name, everything else must carry a message.
    const missingFields = isOrder
        ? (!senderName || !plain(body.order_id, 40))
        : (isSignup ? !senderName : (!senderName || !message));
    if (missingFields) {
        return res.status(400).json({ error: 'Required fields are missing.', code: 'invalid_payload' });
    }

    const planMonths = Math.max(0, Math.min(600, Math.round(Number(body.plan_months || 0)) || 0));
    const planSummary = (isInquiry && planMonths > 0)
        ? {
            name: plain(body.plan_name, 80) || 'Installment plan',
            down: plain(body.plan_down, 40) || '0',
            monthly: plain(body.plan_monthly, 40) || '0',
            months: String(planMonths),
            total: plain(body.plan_total, 40) || '0'
        }
        : null;

    let subject;
    if (isOrder) {
        subject = oneLine(`New Order: ${plain(body.order_id, 40)} from ${clientName}`, 160);
    } else if (isInquiry) {
        subject = oneLine(`New Service Inquiry: ${plain(body.service_name, 120) || 'Service'} from ${name || email}`, 160);
    } else if (isSignup) {
        subject = oneLine(`New Client Registration: ${name}`, 160);
    } else {
        subject = oneLine(`New ${type} from ${name}`, 160);
    }

    let html;
    if (isOrder) {
        html = buildOrderEmail({
            order_id: plain(body.order_id, 40),
            client_name: clientName,
            company_name: plain(body.company_name, 120),
            phone,
            budget: plain(body.budget, 40),
            offer: plain(body.offer, 40),
            requirement
        });
    } else if (isInquiry) {
        html = buildInquiryEmail({
            name,
            email,
            phone,
            service_name: plain(body.service_name, 120),
            price: plain(body.price, 60),
            offer: plain(body.offer, 160),
            message,
            plan: planSummary
        });
    } else if (isSignup) {
        html = buildSignupEmail({
            name,
            email,
            phone,
            business: plain(body.business, 160),
            biz_type: plain(body.biz_type, 80),
            city: plain(body.city, 80)
        });
    } else {
        html = buildNotificationEmail({ type, name, email, phone, message });
    }

    try {
        const data = await sendViaResend({
            from: FROM_EMAIL,
            to: [NOTIFY_EMAIL],
            reply_to: /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) ? email : REPLY_TO,
            subject,
            html
        });
        return res.status(200).json({ success: true, id: data && data.id ? data.id : null });
    } catch (error) {
        console.error('send-email error:', error.status || '', error.message);
        // A rejected key is a deployment problem, not a 500 the visitor caused.
        if (error.status === 401 || error.status === 403) {
            return res.status(502).json({
                error: 'The email service rejected the API key. Check RESEND_API_KEY in Vercel.',
                code: 'resend_auth_failed'
            });
        }
        return res.status(502).json({ error: 'Could not send the notification email.', code: 'send_failed' });
    }
}

// Exported for the offline test-suite only; Vercel ignores extra properties.
module.exports = handler;
module.exports.richText = richText;
module.exports.escapeHtml = escapeHtml;
module.exports.oneLine = oneLine;
