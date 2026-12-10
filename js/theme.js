/* ============================================================
   js/theme.js
   ------------------------------------------------------------
   THEME SWITCHER LOGIC (Classic Dark / Modern Tech / Vibrant)

   • The chosen theme is stored in localStorage under
     `nexify_theme` and re-applied on every page load.
   • The class (`theme-classic` / `theme-modern` / `theme-vibrant`)
     is mirrored on <html> and on <body>, so either selector works
     in CSS.
   • index.html applies the stored theme in an inline head script
     BEFORE first paint (no flash of the wrong theme). This file
     only wires up the buttons, keeps tabs in sync and exposes
     window.NexifyTheme for other modules.
   ============================================================ */

(function () {
    'use strict';

    var STORAGE_KEY = 'nexify_theme';
    var DEFAULT_THEME = 'modern';

    var THEMES = {
        modern: {
            id: 'modern',
            label: 'Modern Tech',
            description: 'Light, crisp and blue — the default agency look.',
            themeColor: '#f8f9fa'
        },
        classic: {
            id: 'classic',
            label: 'Classic Dark',
            description: 'Black canvas with gold accents and serif type.',
            themeColor: '#0b0a08'
        },
        vibrant: {
            id: 'vibrant',
            label: 'Vibrant',
            description: 'Deep purple with neon pink and teal gradients.',
            themeColor: '#14092e'
        }
    };

    var ORDER = ['modern', 'classic', 'vibrant'];
    var root = document.documentElement;

    function normalize(value) {
        var id = String(value || '').replace(/^theme-/, '').toLowerCase();
        return Object.prototype.hasOwnProperty.call(THEMES, id) ? id : null;
    }

    function readStored() {
        try {
            return normalize(localStorage.getItem(STORAGE_KEY));
        } catch (e) {
            return null;
        }
    }

    function persist(theme) {
        try {
            localStorage.setItem(STORAGE_KEY, theme);
        } catch (e) { /* private mode / storage full — theme still applies */ }
    }

    function current() {
        return normalize(root.getAttribute('data-theme')) || normalize(readStored()) || DEFAULT_THEME;
    }

    function updateMeta(theme) {
        var meta = document.getElementById('metaThemeColor') ||
            document.querySelector('meta[name="theme-color"]');
        if (meta) meta.setAttribute('content', THEMES[theme].themeColor);
    }

    function syncButtons(theme) {
        var buttons = document.querySelectorAll('[data-theme-option]');
        Array.prototype.forEach.call(buttons, function (btn) {
            var isActive = normalize(btn.getAttribute('data-theme-option')) === theme;
            btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
            btn.classList.toggle('is-active', isActive);
        });

        var status = document.getElementById('themeStatus');
        if (status) status.textContent = THEMES[theme].label + ' theme active.';
    }


    /**
     * Apply a theme.
     * @param {string} theme  modern | classic | vibrant
     * @param {object} [options] { persist: boolean, silent: boolean }
     */
    function apply(theme, options) {
        var opts = options || {};
        var id = normalize(theme) || DEFAULT_THEME;

        ORDER.forEach(function (name) {
            root.classList.remove('theme-' + name);
            if (document.body) document.body.classList.remove('theme-' + name);
        });
        root.classList.add('theme-' + id);
        root.setAttribute('data-theme', id);
        if (document.body) document.body.classList.add('theme-' + id);

        updateMeta(id);
        syncButtons(id);
        if (opts.persist) persist(id);

        if (!opts.silent) {
            try {
                document.dispatchEvent(new CustomEvent('nexify:themechange', { detail: { theme: id } }));
            } catch (e) {
                /* CustomEvent unsupported (very old browsers) — ignore */
            }
        }
        return id;
    }

    function cycle(direction) {
        var index = ORDER.indexOf(current());
        var next = ORDER[(index + (direction || 1) + ORDER.length) % ORDER.length];
        return apply(next, { persist: true });
    }

    function bindSwitchers() {
        var buttons = document.querySelectorAll('[data-theme-option]');
        Array.prototype.forEach.call(buttons, function (btn) {
            btn.addEventListener('click', function () {
                apply(btn.getAttribute('data-theme-option'), { persist: true });
            });
            // Arrow keys move between the three options (grouped buttons).
            btn.addEventListener('keydown', function (event) {
                var key = event.key;
                if (key !== 'ArrowRight' && key !== 'ArrowLeft' && key !== 'ArrowDown' && key !== 'ArrowUp') return;
                event.preventDefault();
                var list = Array.prototype.slice.call(document.querySelectorAll('[data-theme-option]'));
                var at = list.indexOf(btn);
                var step = (key === 'ArrowRight' || key === 'ArrowDown') ? 1 : -1;
                var target = list[(at + step + list.length) % list.length];
                if (!target) return;
                apply(target.getAttribute('data-theme-option'), { persist: true });
                target.focus();
            });
        });
    }

    function init() {
        // The inline head bootstrap already put the stored theme on <html>;
        // re-apply quietly so <body>, the meta tag and the buttons match.
        apply(readStored() || root.getAttribute('data-theme') || DEFAULT_THEME, { persist: false, silent: true });
        bindSwitchers();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

    // Keep every open tab on the same theme.
    window.addEventListener('storage', function (event) {
        if (event.key !== STORAGE_KEY) return;
        apply(normalize(event.newValue) || DEFAULT_THEME, { persist: false });
    });

    // Public API — e.g. window.NexifyTheme.set('vibrant')
    window.NexifyTheme = {
        themes: THEMES,
        order: ORDER.slice(),
        get: current,
        set: function (theme) { return apply(theme, { persist: true }); },
        apply: apply,
        cycle: cycle
    };
})();
