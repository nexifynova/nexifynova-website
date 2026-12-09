const SUPABASE_URL = 'https://wsflwxtmuuauqmsfhnux.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_Y7IodREs-0HHi2BIevgLBQ_WqO63O5I';

// If the CDN script above did not load (ad-blocker, proxy, offline, a CSP that
// blocks cdn.jsdelivr.net) this line used to throw and leave
// window.supabaseClient undefined. Every later `supabaseClient.auth.*` call then
// died with "Cannot read properties of undefined", which on the live site looks
// like "Sign In does nothing", a navbar stuck on "Guest" and an admin panel that
// never opens. Fail loudly instead, but keep the page itself alive.
window.supabaseConfigError = null;

// Captured before the client below exists. supabase-js consumes an OAuth /
// confirmation return and strips the tokens out of the URL while it initialises,
// so by the time js/main.js reads window.location the hash is already gone.
// Keeping the original value is what lets a Google sign-in be routed to the right
// dashboard even when the "sign-in pending" marker in sessionStorage is missing -
// a redirect from nexifynova.co.uk to www.nexifynova.co.uk (or the reverse) is a
// different origin with different storage, private mode clears it, and an in-app
// browser may block it altogether.
try {
    window.NEXIFY_AUTH_REDIRECT = {
        hash: window.location.hash || '',
        search: window.location.search || '',
        pathname: window.location.pathname || '/'
    };
} catch (e) {
    window.NEXIFY_AUTH_REDIRECT = null;
}

if (!window.supabase || typeof window.supabase.createClient !== 'function') {
    window.supabaseClient = null;
    window.supabaseConfigError = 'The Supabase library (cdn.jsdelivr.net) did not load. '
        + 'An ad-blocker, a proxy or an offline connection can block it - reload the page.';
    console.error('❌ ' + window.supabaseConfigError);
} else {
    window.supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    console.log('✅ Supabase connected!');
}

// Tells "the request never got an answer" apart from "Supabase answered and
// refused". The first is offline / CORS / a paused project / a blocked domain;
// the second is a wrong password, a missing row or a non-admin account. Without
// this test a CORS block was shown to the visitor as "Invalid email or password",
// and to the admin as "this account does not have admin access".
window.isNetworkError = function (err) {
    if (!err) return false;
    const message = String((err && (err.message || err.error_description)) || err);
    if (/failed to fetch|networkerror|load failed|network request failed|cross-origin|cors|blocked|timed? ?out|aborted|connection/i.test(message)) {
        return true;
    }
    return typeof navigator !== 'undefined' && navigator.onLine === false;
};

// One sentence the UI can show verbatim, whatever the failure was.
window.describeSupabaseFailure = function (err) {
    if (!window.supabaseClient) {
        return window.supabaseConfigError || 'The database client is not available on this page.';
    }
    return window.isNetworkError(err)
        ? 'The site could not reach the database (network or CORS error). This is not a wrong password or a missing permission: the Supabase project may be paused or the request was blocked.'
        : 'The database answered with an error: ' + String((err && err.message) || 'unknown error') + '.';
};
