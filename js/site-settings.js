// ============================================================
// NEXIFY NOVA — SITE SETTINGS (single source of truth)
// ------------------------------------------------------------
// Loads public.site_settings and applies:
//   • hidden_sections  (e.g. testimonials / showcase)
//   • nav_items        (navbar buttons the admin hid)
//   • nav_order        (navbar order)
//   • contact_info     (address / phones / emails / alignment)
//
// Why this file exists:
//   The old code fetched settings with the Supabase JS client *after*
//   the first paint, so hidden sections/nav buttons flashed on screen
//   and a stale cached response could keep them visible. This module
//   fetches with `cache: 'no-store'` (serverless endpoint first, then
//   Supabase REST), applies a localStorage snapshot immediately, and
//   only then un-gates the page (html.settings-loading).
// ============================================================

(function () {
    'use strict';

    var CACHE_KEY = window.NEXIFY_SETTINGS_CACHE_KEY || 'nexify_site_settings_v2';
    // v1 stored the *inverted* toggle semantics, so it must never be applied
    // again: a browser that still holds it would keep a section hidden after the
    // admin turned it on.
    var LEGACY_CACHE_KEYS = ['nexify_site_settings_v1'];
    var SETTINGS_ENDPOINT = '/api/site-settings';
    var FETCH_TIMEOUT_MS = 6000;
    var OVERALL_TIMEOUT_MS = 9000;
    var CHANNEL_NAME = 'nexify-settings';
    var CHANGE_SIGNAL = 'nexify-settings-changed';

    // Sections switched off in the admin panel also lose their navbar link,
    // otherwise a visible "Testimonials" link would point at a hidden section.
    var SECTION_NAV_MAP = { testimonials: 'nav-testimonials', showcase: 'nav-showcase' };

    var lastApplied = null;
    var lastFetchedAt = 0;
    var channel = null;
    try {
        if (typeof BroadcastChannel === 'function') channel = new BroadcastChannel(CHANNEL_NAME);
    } catch (e) { channel = null; }

    // Postgres may hand `hidden_sections` back as a real array (jsonb) or as a
    // string (text column, or a cached snapshot written by older code). Treating
    // a string as an array made `indexOf()` throw / silently miss, which left
    // sections visible that the admin had switched off.
    function toList(value) {
        if (Array.isArray(value)) return value.filter(function (v) { return typeof v === 'string'; });
        if (typeof value === 'string') {
            var raw = value.trim();
            if (!raw) return [];
            try {
                var parsed = JSON.parse(raw);
                if (Array.isArray(parsed)) return toList(parsed);
            } catch (e) { /* not JSON: fall through */ }
            return raw.replace(/^[{\[]|[}\]]$/g, '').split(',')
                .map(function (v) { return v.replace(/["'\s]/g, ''); })
                .filter(Boolean);
        }
        return [];
    }

    // ---------------- localStorage snapshot ----------------

    function readCache() {
        try {
            var raw = localStorage.getItem(CACHE_KEY);
            if (!raw) return null;
            var parsed = JSON.parse(raw);
            if (!parsed || typeof parsed !== 'object') return null;
            return parsed;
        } catch (e) {
            return null;
        }
    }

    function writeCache(settings) {
        try {
            localStorage.setItem(CACHE_KEY, JSON.stringify({
                id: settings.id || 1,
                hidden_sections: toList(settings.hidden_sections),
                nav_items: toList(settings.nav_items),
                nav_order: toList(settings.nav_order),
                contact_info: settings.contact_info || {},
                saved_at: new Date().toISOString()
            }));
        } catch (e) { /* private mode / storage full — ignore */ }
    }

    function clearCache() {
        try { localStorage.removeItem(CACHE_KEY); } catch (e) { /* ignore */ }
        // One-time purge of the pre-v2 snapshot (see LEGACY_CACHE_KEYS).
        try {
            LEGACY_CACHE_KEYS.forEach(function (key) { localStorage.removeItem(key); });
        } catch (e) { /* ignore */ }
    }

    // Tells the other open tabs (and this one) that the stored row changed.
    function broadcastChange() {
        var payload = { at: Date.now() };
        try { localStorage.setItem(CHANGE_SIGNAL, JSON.stringify(payload)); } catch (e) { /* ignore */ }
        try { if (channel) channel.postMessage(payload); } catch (e) { /* ignore */ }
    }

    // ---------------- rendering ----------------

    function applyNavOrder(savedOrder) {
        if (!savedOrder || !savedOrder.length) return;
        var container = document.getElementById('dynamicNavContainer');
        if (!container) return;
        var children = Array.prototype.slice.call(container.children);
        children.sort(function (a, b) {
            var indexA = savedOrder.indexOf(a.id);
            var indexB = savedOrder.indexOf(b.id);
            if (indexA === -1) return 1;
            if (indexB === -1) return -1;
            return indexA - indexB;
        });
        children.forEach(function (child) { container.appendChild(child); });
    }

    function applyNavItems(hiddenNavs, hiddenSections) {
        var hidden = {};
        toList(hiddenNavs).forEach(function (id) { hidden[id] = true; });

        var hiddenList = toList(hiddenSections);
        hiddenList.forEach(function (section) {
            var navId = SECTION_NAV_MAP[section];
            if (navId) hidden[navId] = true;
        });

        // `nav_items` is the list of *hidden* links, `hidden_sections` the list
        // of hidden sections, and a hidden section always hides its link (done
        // above). Both fields are honoured — neither silently overrides the
        // other any more. The admin panel keeps the two in step: switching a
        // section off also hides its button, switching it back on restores it.
        // (Deleting the button from `nav_items` whenever the section was visible
        // made the "Testimonials" checkbox write-only: the row could be unticked
        // and saved, yet the link stayed in the navbar.)

        document.querySelectorAll('#dynamicNavContainer > li[id^="nav-"]').forEach(function (el) {
            el.style.display = hidden[el.id] ? 'none' : '';
            el.setAttribute('data-nav-state', hidden[el.id] ? 'hidden' : 'visible');
        });
    }

    function applyHiddenSections(hiddenSections) {
        var hidden = toList(hiddenSections);
        document.querySelectorAll('[data-section-key]').forEach(function (el) {
            var key = el.getAttribute('data-section-key');
            var isHidden = hidden.indexOf(key) !== -1;
            if (isHidden) {
                el.style.display = 'none';
                el.hidden = true;
                el.setAttribute('aria-hidden', 'true');
            } else {
                // Explicitly undo every mechanism that can hide a section:
                // the `hidden` attribute, an inline display/visibility value left
                // by a previous apply, and the `settings-loading` gate.
                el.hidden = false;
                el.removeAttribute('hidden');
                el.style.display = '';
                el.style.visibility = '';
                el.removeAttribute('aria-hidden');
            }
            el.setAttribute('data-section-state', isHidden ? 'hidden' : 'visible');
        });
    }

    function applyLayout(contactInfo) {
        var topRow = document.querySelector('.navbar-top-row');
        if (topRow) {
            var logoAlign = contactInfo.logo_align || 'center';
            topRow.style.justifyContent = logoAlign === 'left' ? 'flex-start'
                : (logoAlign === 'right' ? 'flex-end' : 'center');
        }
        var navContainer = document.getElementById('dynamicNavContainer');
        if (navContainer) {
            var navAlign = contactInfo.nav_align || 'center';
            navContainer.style.justifyContent = navAlign === 'left' ? 'flex-start'
                : (navAlign === 'right' ? 'flex-end' : 'center');
        }
    }

    function applyContactInfo(contactInfo) {
        var updateText = function (id, value, isLink) {
            var el = document.getElementById(id);
            if (!el || !value) return;
            el.textContent = value;
            if (!isLink) return;
            if (id.indexOf('email') !== -1) el.href = 'mailto:' + value;
            if (id.indexOf('website') !== -1) el.href = /^https?:\/\//i.test(value) ? value : 'https://' + value;
        };

        ['contact-address', 'modal-contact-address', 'cta-address'].forEach(function (id) {
            updateText(id, contactInfo.address);
        });
        ['contact-phone1', 'modal-contact-phone1', 'cta-phone1'].forEach(function (id) {
            updateText(id, contactInfo.phone1);
        });
        ['contact-phone2', 'modal-contact-phone2', 'cta-phone2'].forEach(function (id) {
            updateText(id, contactInfo.phone2);
        });
        ['contact-email1', 'modal-contact-email1', 'cta-email1'].forEach(function (id) {
            updateText(id, contactInfo.email1, true);
        });
        ['contact-email2', 'modal-contact-email2'].forEach(function (id) {
            updateText(id, contactInfo.email2, true);
        });
        ['contact-website', 'modal-contact-website'].forEach(function (id) {
            updateText(id, contactInfo.website, true);
        });
    }

    function normalizeSettings(settings) {
        var contact = settings.contact_info;
        if (typeof contact === 'string') {
            try { contact = JSON.parse(contact); } catch (e) { contact = {}; }
        }
        if (!contact || typeof contact !== 'object') contact = {};
        return {
            id: settings.id || 1,
            hidden_sections: toList(settings.hidden_sections),
            nav_items: toList(settings.nav_items),
            nav_order: toList(settings.nav_order),
            contact_info: contact
        };
    }

    function applySiteSettings(settings) {
        if (!settings || typeof settings !== 'object') return;
        var next = normalizeSettings(settings);
        lastApplied = next;
        applyNavOrder(next.nav_order);
        applyNavItems(next.nav_items, next.hidden_sections);
        applyHiddenSections(next.hidden_sections);
        applyLayout(next.contact_info);
        applyContactInfo(next.contact_info);
    }

    // ---------------- loading ----------------

    function revealSections() {
        document.documentElement.classList.remove('settings-loading');
    }

    function fetchJson(url, options, timeoutMs) {
        var controller = typeof AbortController === 'function' ? new AbortController() : null;
        var timer = setTimeout(function () { if (controller) controller.abort(); }, timeoutMs);
        var opts = Object.assign({ cache: 'no-store' }, options || {});
        if (controller) opts.signal = controller.signal;
        return fetch(url, opts).finally(function () { clearTimeout(timer); });
    }

    async function fetchFromApi() {
        try {
            var res = await fetchJson(SETTINGS_ENDPOINT + '?_=' + Date.now(), {
                method: 'GET',
                headers: { 'Accept': 'application/json' },
                credentials: 'same-origin'
            }, FETCH_TIMEOUT_MS);
            if (!res || !res.ok) return null;
            var json = await res.json();
            return (json && json.settings) || null;
        } catch (e) {
            // Static preview / local file server: endpoint not available.
            return null;
        }
    }

    async function fetchFromSupabase() {
        if (!window.supabaseClient || typeof window.supabaseClient.from !== 'function') return null;
        try {
            var result = await window.supabaseClient
                .from('site_settings').select('*').eq('id', 1).maybeSingle();
            if (result && !result.error && result.data) return result.data;
            if (result && result.error) console.error('site_settings read failed:', result.error.message);
        } catch (e) {
            console.error('site_settings read failed:', e);
        }
        return null;
    }

    async function fetchSettings() {
        var fromApi = await fetchFromApi();
        if (fromApi) return fromApi;
        return await fetchFromSupabase();
    }

    async function refreshSiteSettings() {
        // 1. Apply the last known snapshot right away (no flash of wrong state).
        var cached = readCache();
        if (cached) applySiteSettings(cached);

        // 2. Always re-verify against the database (never trust cache alone).
        var settings = null;
        try {
            settings = await Promise.race([
                fetchSettings(),
                new Promise(function (resolve) { setTimeout(function () { resolve(null); }, OVERALL_TIMEOUT_MS); })
            ]);
        } catch (e) {
            console.error('site settings refresh failed:', e);
        }

        if (settings) {
            applySiteSettings(settings);
            writeCache(settings);
            lastFetchedAt = Date.now();
        } else if (!cached) {
            // Nothing loaded at all — keep the page usable with defaults.
            applySiteSettings({ hidden_sections: [], nav_items: [], nav_order: [], contact_info: {} });
        }

        revealSections();
        return lastApplied;
    }

    // ---------------- public API ----------------

    // Called by the admin panel right after a verified save: drops the snapshot,
    // tells every other open tab to re-read the row, and refreshes this tab.
    // `options.keepCache` keeps the freshly saved row as the fallback snapshot.
    function invalidate(options) {
        var opts = options || {};
        if (!opts.keepCache) clearCache();
        broadcastChange();
        return refreshSiteSettings();
    }

    window.NexifySettings = {
        apply: applySiteSettings,
        refresh: refreshSiteSettings,
        invalidate: invalidate,
        readCache: readCache,
        writeCache: writeCache,
        clearCache: clearCache,
        toList: toList,
        current: function () { return lastApplied; },
        SECTION_NAV_MAP: SECTION_NAV_MAP
    };
    window.applySiteSettings = applySiteSettings;
    window.refreshSiteSettings = refreshSiteSettings;
    window.invalidateSiteSettings = invalidate;

    function init() {
        // Drop the pre-v2 snapshot before it can be applied.
        try {
            LEGACY_CACHE_KEYS.forEach(function (key) {
                try { localStorage.removeItem(key); } catch (e) { /* ignore */ }
            });
        } catch (e) { /* ignore */ }

        var cached = readCache();
        if (cached) applySiteSettings(cached);
        refreshSiteSettings();

        // Safari/Chrome restore pages from bfcache without re-running scripts;
        // re-check the DB so a toggle changed in the admin panel is honoured.
        window.addEventListener('pageshow', function (event) {
            if (event.persisted || (Date.now() - lastFetchedAt) > 60000) refreshSiteSettings();
        });

        // Another tab saved settings (admin panel) -> re-read instead of trusting
        // the snapshot that is now stale.
        window.addEventListener('storage', function (event) {
            if (event && event.key === CHANGE_SIGNAL) refreshSiteSettings();
        });
        if (channel) {
            channel.addEventListener('message', function () { refreshSiteSettings(); });
        }

        // Coming back to a tab that has been in the background for a while: the
        // row may have changed in the meantime.
        document.addEventListener('visibilitychange', function () {
            if (document.visibilityState === 'visible' && (Date.now() - lastFetchedAt) > 30000) {
                refreshSiteSettings();
            }
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init, { once: true });
    } else {
        init();
    }
})();

