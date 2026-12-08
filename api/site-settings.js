// ============================================================
// api/site-settings.js
// ------------------------------------------------------------
// GET  /api/site-settings  -> always-fresh public settings (no-store)
// POST /api/site-settings  -> admin-only save of the Site Settings tab
//
// Why a serverless endpoint (instead of a plain Supabase client write)?
//   public.site_settings had no UPDATE policy for admin users, so
//   PostgREST answered 200 OK while changing ZERO rows. The panel then
//   reported "Settings saved!" although nothing was persisted (that is
//   exactly why the Testimonials toggle kept coming back).
//   Writing through the service-role key here makes the save reliable,
//   and the row is read back + verified before we answer "success".
// ============================================================

const SUPABASE_URL = (process.env.SUPABASE_URL || 'https://wsflwxtmuuauqmsfhnux.supabase.co').replace(/\/+$/, '');
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY || '';
const ANON_KEY = process.env.SUPABASE_ANON_KEY || 'sb_publishable_Y7IodREs-0HHi2BIevgLBQ_WqO63O5I';
const SETTINGS_ID = 1;

const ALLOWED_SECTIONS = ['testimonials', 'showcase'];
const KNOWN_NAV_IDS = [
    'nav-home', 'nav-ceo', 'nav-vision', 'nav-team', 'nav-career',
    'nav-emp-register', 'nav-admin', 'nav-contact', 'nav-services',
    'nav-showcase', 'nav-projects', 'nav-testimonials', 'nav-blog'
];
const CONTACT_FIELDS = [
    'logo_align', 'nav_align', 'address', 'phone1', 'phone2', 'email1',
    'email2', 'website', 'logo_url', 'favicon_url', 'brand_name1',
    'brand_name2', 'brand_font'
];

function authHeaders(key, token) {
    const headers = { apikey: key, 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    return headers;
}

function adminHeaders(token) {
    const key = SERVICE_KEY || ANON_KEY;
    return authHeaders(key, SERVICE_KEY ? SERVICE_KEY : token);
}

function asString(value, max) {
    return typeof value === 'string' ? value.trim().slice(0, max || 200) : '';
}

function sanitizeStringArray(value, allowed) {
    if (!Array.isArray(value)) return [];
    const seen = new Set();
    const out = [];
    value.forEach((item) => {
        if (typeof item !== 'string') return;
        const id = item.trim();
        if (!id || seen.has(id)) return;
        if (allowed && allowed.indexOf(id) === -1) return;
        seen.add(id);
        out.push(id);
    });
    return out;
}

function sanitizePayload(body, existing) {
    const current = (existing && existing.contact_info) || {};
    const incoming = (body && body.contact_info) || {};
    const contactInfo = Object.assign({}, current);

    CONTACT_FIELDS.forEach((field) => {
        if (Object.prototype.hasOwnProperty.call(incoming, field)) {
            contactInfo[field] = asString(incoming[field], 300);
        }
    });

    return {
        id: SETTINGS_ID,
        hidden_sections: sanitizeStringArray(body && body.hidden_sections, ALLOWED_SECTIONS),
        nav_items: sanitizeStringArray(body && body.nav_items, KNOWN_NAV_IDS),
        nav_order: sanitizeStringArray(body && body.nav_order, KNOWN_NAV_IDS),
        contact_info: contactInfo
    };
}

async function readSettings() {
    const url = `${SUPABASE_URL}/rest/v1/site_settings?select=*&id=eq.${SETTINGS_ID}&limit=1`;
    const res = await fetch(url, {
        headers: authHeaders(SERVICE_KEY || ANON_KEY),
        cache: 'no-store'
    });
    if (!res.ok) throw new Error(`Read failed (${res.status}): ${await res.text()}`);
    const rows = await res.json();
    return Array.isArray(rows) ? rows[0] || null : null;
}

function clip(text, max) {
    const value = typeof text === 'string' ? text : '';
    return value.length > (max || 300) ? value.slice(0, max || 300) : value;
}

// Ask Supabase who owns this access token.
// IMPORTANT: an expired / rotated / malformed JWT is answered with **403
// bad_jwt** by Supabase, not 401, so both must be treated as "session over".
// A 5xx or a network failure is NOT the user's fault and must never sign
// them out - it is reported as `auth_unavailable`.
async function getTokenUser(token) {
    let res;
    try {
        res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
            headers: { apikey: ANON_KEY, Authorization: `Bearer ${token}` },
            cache: 'no-store'
        });
    } catch (error) {
        return { user: null, status: 0, detail: clip(error.message, 200), upstream: true };
    }

    if (res.ok) {
        const user = await res.json().catch(() => null);
        return { user: user && user.id ? user : null, status: res.status, detail: '' };
    }

    const detail = clip(await res.text().catch(() => ''), 300);
    return { user: null, status: res.status, detail, upstream: res.status >= 500 };
}

// Read the role from public.profiles. With the service-role key this always
// works; with only the user's token it depends on profiles RLS (anon reads
// return an empty array rather than an error), so the caller falls back to the
// server-controlled `app_metadata.role` claim.
async function getProfileRole(userId, token) {
    const url = `${SUPABASE_URL}/rest/v1/profiles?select=role&id=eq.${encodeURIComponent(userId)}&limit=1`;
    try {
        const res = await fetch(url, { headers: adminHeaders(token), cache: 'no-store' });
        if (!res.ok) return null;
        const rows = await res.json();
        return Array.isArray(rows) && rows[0] ? rows[0].role : null;
    } catch (error) {
        return null;
    }
}

// user_metadata is writable by the browser, so it is never trusted for role.
async function resolveRole(user, token) {
    const fromTable = await getProfileRole(user.id, token);
    if (fromTable) return fromTable;
    const appMeta = user.app_metadata || {};
    return appMeta.role || null;
}

async function writeSettings(payload, token) {
    const headers = Object.assign(adminHeaders(token), { Prefer: 'return=representation' });
    const url = `${SUPABASE_URL}/rest/v1/site_settings?id=eq.${SETTINGS_ID}`;

    const res = await fetch(url, {
        method: 'PATCH',
        headers,
        body: JSON.stringify(payload)
    });
    if (!res.ok) {
        const error = new Error(`Write failed (${res.status}): ${await res.text()}`);
        error.status = res.status;
        throw error;
    }

    let rows = await res.json();
    if (Array.isArray(rows) && rows.length > 0) return rows[0];

    // No row with id=1 yet -> insert it (only possible with the service role).
    const insertRes = await fetch(`${SUPABASE_URL}/rest/v1/site_settings`, {
        method: 'POST',
        headers,
        body: JSON.stringify([payload])
    });
    if (!insertRes.ok) {
        // Nothing was updated and nothing could be inserted: RLS blocked us.
        return null;
    }
    rows = await insertRes.json().catch(() => []);
    return Array.isArray(rows) ? rows[0] || null : null;
}

async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');

    // ---------- GET: public settings, never cached ----------
    if (req.method === 'GET' || req.method === 'HEAD') {
        try {
            const settings = await readSettings();
            if (!settings) return res.status(404).json({ error: 'site_settings row not found' });
            return res.status(200).json({ settings, source: 'api', fetched_at: new Date().toISOString() });
        } catch (error) {
            console.error('site-settings GET error:', error.message);
            return res.status(500).json({ error: 'Could not read site settings' });
        }
    }

    if (req.method !== 'POST') {
        res.setHeader('Allow', 'GET, POST');
        return res.status(405).json({ error: 'Method not allowed' });
    }

    // ---------- POST: admin save ----------
    const authHeader = req.headers.authorization || '';
    const token = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
        return res.status(401).json({
            error: 'No access token was sent with the save request. Please sign in again.',
            code: 'no_token'
        });
    }

    try {
        const auth = await getTokenUser(token);

        // Auth service down / rate limited: never blame the admin's session.
        if (auth.upstream) {
            console.error('site-settings auth upstream error:', auth.status, auth.detail);
            return res.status(503).json({
                error: 'Supabase Auth is temporarily unavailable, so the save was not attempted.',
                code: 'auth_unavailable',
                detail: auth.detail
            });
        }

        if (!auth.user) {
            return res.status(401).json({
                error: 'Invalid or expired session',
                code: 'invalid_session',
                detail: auth.detail || `Supabase rejected the token (HTTP ${auth.status})`
            });
        }

        const user = auth.user;
        const role = await resolveRole(user, token);
        const isAdmin = String(role || '').toLowerCase() === 'admin';
        if (!isAdmin) {
            return res.status(403).json({
                error: 'Only admin accounts can change site settings.',
                code: 'not_admin',
                detail: `This account (${user.email || user.id}) has role "${role || 'none'}".`
            });
        }

        const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
        const existing = await readSettings();
        const payload = sanitizePayload(body, existing);

        const saved = await writeSettings(payload, token);
        if (!saved) {
            return res.status(403).json({
                error: 'The database accepted the request but changed 0 rows (row-level security). '
                     + 'Add SUPABASE_SERVICE_ROLE_KEY to Vercel or run supabase/migrations/20261209_site_settings_policies.sql.',
                code: 'rls_blocked'
            });
        }

        // Read back and verify what actually landed in the table.
        const verified = await readSettings();
        const savedSections = JSON.stringify((verified && verified.hidden_sections) || []);
        const savedNavs = JSON.stringify((verified && verified.nav_items) || []);
        const matches = savedSections === JSON.stringify(payload.hidden_sections)
            && savedNavs === JSON.stringify(payload.nav_items);

        if (!matches) {
            return res.status(409).json({
                error: 'Settings were written but did not verify. Run supabase/migrations/20261209_site_settings_policies.sql.',
                code: 'verify_failed',
                settings: verified
            });
        }

        return res.status(200).json({
            success: true,
            settings: verified,
            verified: true,
            code: 'saved',
            write_mode: SERVICE_KEY ? 'service-role' : 'user-token'
        });
    } catch (error) {
        console.error('site-settings POST error:', error.message);
        // A rejected write (401/403 from PostgREST) is row-level security, not a crash.
        if (error && (error.status === 401 || error.status === 403)) {
            return res.status(403).json({
                error: 'The database rejected the write (row-level security). Run '
                     + 'supabase/migrations/20261209_site_settings_policies.sql or add SUPABASE_SERVICE_ROLE_KEY.',
                code: 'rls_blocked',
                detail: clip(error.message, 300)
            });
        }
        return res.status(500).json({ error: error.message || 'Could not save site settings', code: 'server_error' });
    }
}

module.exports = handler;
