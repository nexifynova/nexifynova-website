/* ============================================================
   js/router.js
   ------------------------------------------------------------
   CLEAN-URL ROUTER for the single-document site.

   Vercel rewrites /services, /portfolio, /projects, /testimonials,
   /blog and /contact onto index.html (see vercel.json). This file
   turns those URLs into a real page view:

     • <body data-route="services"> drives the visibility rules in
       css/routes.css (only that section is painted, the others stay
       in the DOM for SEO and for the admin panel).
     • <title>, meta description, canonical, Open Graph and Twitter
       tags are updated per route.
     • Navbar links get aria-current="page".
     • A BreadcrumbList JSON-LD node is kept in sync with the
       visible breadcrumb of the route header.
     • In-site clicks are handled with history.pushState (no reload),
       Back/Forward work, and old hash links (#services, #projects …)
       are upgraded to their clean path.

   Everything degrades gracefully: no JavaScript → every section is
   visible and the static <title>/meta from index.html stays.
   ============================================================ */

(function () {
    'use strict';

    var SITE_ORIGIN = 'https://www.nexifynova.co.uk';
    var SITE_NAME = 'Nexify Nova';

    var ROUTES = {
        home: {
            path: '/',
            section: 'home',
            navLabel: 'Home',
            navId: 'nav-home',
            title: 'Nexify Nova | Web Development, E-Commerce & ERP Systems in London',
            description: 'Nexify Nova builds custom e-commerce stores, B2B inventory and ERP systems, and real-time dashboards for businesses in London and worldwide.'
        },
        services: {
            path: '/services',
            section: 'services',
            navLabel: 'Services',
            navId: 'nav-services',
            title: 'Web Development & Digital Services | Nexify Nova',
            description: 'Explore Nexify Nova services: custom e-commerce stores, B2B inventory and ERP systems, corporate websites, booking systems and 24/7 technical support.'
        },
        portfolio: {
            path: '/portfolio',
            section: 'portfolio',
            navLabel: 'Solutions',
            navId: 'nav-showcase',
            title: 'Solutions Portfolio — E-Commerce, ERP & Dashboards | Nexify Nova',
            description: 'See the digital systems Nexify Nova builds in action — e-commerce stores, management dashboards, inventory systems and real-time cash-flow trackers.'
        },
        projects: {
            path: '/projects',
            section: 'projects',
            navLabel: 'Projects',
            navId: 'nav-projects',
            title: 'Client Projects & Case Studies | Nexify Nova',
            description: 'Client projects and case studies from Nexify Nova — ERP, retail, healthcare and e-commerce platforms built for real businesses.'
        },
        testimonials: {
            path: '/testimonials',
            section: 'testimonials',
            navLabel: 'Testimonials',
            navId: 'nav-testimonials',
            title: 'Client Testimonials | Nexify Nova',
            description: 'Read what clients say about working with Nexify Nova on their ERP, e-commerce and management dashboard projects.'
        },
        blog: {
            path: '/blog',
            section: 'blog',
            navLabel: 'Blog',
            navId: 'nav-blog',
            title: 'Insights & Blog — E-Commerce, ERP & Growth | Nexify Nova',
            description: 'Insights from Nexify Nova on e-commerce, ERP systems, digital transformation and growing a business online.'
        },
        contact: {
            path: '/contact',
            section: 'contact',
            navLabel: 'Contact',
            navId: 'nav-contact',
            title: 'Contact Nexify Nova — London Web & ERP Developers',
            description: 'Contact Nexify Nova in London — call +44 7564 920084, WhatsApp +92 349 3709850 or send a message about your project.'
        },

        // /admin is private: it renders no marketing section at all, only an
        // empty stage behind the sign-in popup that js/admin.js opens. It is a
        // real route here so <body data-route="admin"> is set and
        // css/routes.css can hide the homepage — otherwise visitors saw the
        // ordinary home page and never found the Admin Login view.
        admin: {
            path: '/admin',
            section: null,
            navLabel: 'Admin',
            navId: null,
            noSchema: true,
            title: 'Admin Sign-in | Nexify Nova',
            description: 'Secure sign-in for the Nexify Nova admin team.'
        }
    };

    // Friendly aliases that resolve to a real route.
    var ALIASES = {
        '/home': 'home',
        '/index.html': 'home',
        '/showcase': 'portfolio',
        '/solutions': 'portfolio',
        '/work': 'portfolio',
        '/case-studies': 'projects',
        '/reviews': 'testimonials',
        '/insights': 'blog',
        '/articles': 'blog',
        '/get-in-touch': 'contact'
    };

    // Old hash links that still exist in bookmarks / older pages.
    var HASH_ROUTES = {
        '#home': 'home',
        '#services': 'services',
        '#showcase': 'portfolio',
        '#portfolio': 'portfolio',
        '#projects': 'projects',
        '#testimonials': 'testimonials',
        '#blog': 'blog',
        '#contact': 'contact'
    };


    var DEFAULT_ROUTE = 'home';
    var root = document.documentElement;

    // ---------------- path helpers ----------------

    function normalizePath(pathname) {
        var path = String(pathname || '/').toLowerCase();
        if (path.length > 1) path = path.replace(/\/+$/, '');
        return path || '/';
    }

    function keyFromPath(pathname) {
        var path = normalizePath(pathname);
        var key = null;
        Object.keys(ROUTES).forEach(function (name) {
            if (ROUTES[name].path === path) key = name;
        });
        return key || ALIASES[path] || null;
    }

    function routeFor(key) {
        return ROUTES[key] || ROUTES[DEFAULT_ROUTE];
    }

    // ---------------- <head> updates ----------------

    function setAttr(id, attr, value) {
        var el = document.getElementById(id);
        if (el && value) el.setAttribute(attr, value);
    }

    function updateHead(key) {
        var route = routeFor(key);
        var url = SITE_ORIGIN + route.path;

        document.title = route.title;
        setAttr('metaDescription', 'content', route.description);
        setAttr('canonicalLink', 'href', url);
        setAttr('ogTitle', 'content', route.title);
        setAttr('ogDescription', 'content', route.description);
        setAttr('ogUrl', 'content', url);
        setAttr('twitterTitle', 'content', route.title);
        setAttr('twitterDescription', 'content', route.description);

        // /admin shares index.html with the public site, so the one shared
        // robots meta has to be flipped per route — a private sign-in page
        // must never end up in the search results.
        var robots = document.querySelector('meta[name="robots"]');
        if (robots) {
            robots.setAttribute('content', key === 'admin'
                ? 'noindex, nofollow'
                : 'index, follow, max-image-preview:large');
        }
    }

    function updateBreadcrumbSchema(key) {
        var route = routeFor(key);
        var el = document.getElementById('routeBreadcrumbSchema');

        if (key === DEFAULT_ROUTE || route.noSchema) {
            if (el && el.parentNode) el.parentNode.removeChild(el);
            return;
        }

        if (!el) {
            el = document.createElement('script');
            el.type = 'application/ld+json';
            el.id = 'routeBreadcrumbSchema';
            document.head.appendChild(el);
        }

        el.textContent = JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'BreadcrumbList',
            itemListElement: [
                { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_ORIGIN + '/' },
                { '@type': 'ListItem', position: 2, name: route.navLabel, item: SITE_ORIGIN + route.path }
            ]
        });
    }

    function updateNav(key) {
        var links = document.querySelectorAll('#navbar [data-nav-route]');
        Array.prototype.forEach.call(links, function (link) {
            if (link.getAttribute('data-nav-route') === key) {
                link.setAttribute('aria-current', 'page');
            } else {
                link.removeAttribute('aria-current');
            }
        });
    }

    // ---------------- applying a route ----------------

    function applyRoute(key, options) {
        var opts = options || {};
        var route = routeFor(key);

        root.classList.add('route-ready');
        document.body.setAttribute('data-route', ROUTES[key] ? key : DEFAULT_ROUTE);
        document.body.setAttribute('data-route-path', route.path);

        updateHead(key);
        updateNav(key);
        updateBreadcrumbSchema(key);

        if (opts.scroll !== false) {
            // Runs after the newly shown section has been laid out.
            window.requestAnimationFrame(function () {
                window.scrollTo(0, 0);
            });
        }

        try {
            document.dispatchEvent(new CustomEvent('nexify:routechange', {
                detail: { route: key, path: route.path }
            }));
        } catch (e) { /* ignore */ }

        return route;
    }

    function navigate(key, options) {
        var route = routeFor(key);
        var opts = options || {};

        if (!opts.replace && normalizePath(window.location.pathname) !== route.path) {
            try {
                window.history.pushState({ route: key }, '', route.path);
            } catch (e) {
                window.location.assign(route.path);
                return route;
            }
        }
        return applyRoute(key, opts);
    }



    // ---------------- link interception ----------------

    function closestLink(node) {
        while (node && node.nodeType !== 1) node = node.parentNode;
        return node && node.closest ? node.closest('a[href]') : null;
    }

    function isPlainLeftClick(event) {
        return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
    }

    document.addEventListener('click', function (event) {
        if (event.defaultPrevented || !isPlainLeftClick(event)) return;

        var link = closestLink(event.target);
        if (!link) return;
        if (link.target && link.target !== '_self') return;
        if (link.hasAttribute('download')) return;
        if (link.getAttribute('aria-disabled') === 'true') return;

        var href = link.getAttribute('href');
        if (!href || href.charAt(0) !== '/' || href.charAt(1) === '/') return;

        var url;
        try {
            url = new URL(href, window.location.origin);
        } catch (e) {
            return;
        }
        if (url.origin !== window.location.origin) return;

        var key = keyFromPath(url.pathname);
        if (!key) return; // /reset-password, unknown paths → real navigation
        if (key === 'admin') return; // /admin always gets a full load, never pushState

        event.preventDefault();
        navigate(key);
    });

    window.addEventListener('popstate', function () {
        var key = keyFromPath(window.location.pathname);
        if (!key) return; // not a route we own (e.g. /admin) — let the page be
        applyRoute(key);
    });

    // ---------------- boot ----------------

    function isAdminView() {
        // Never depend on js/admin.js here. When that file failed to parse,
        // window.isAdminRoute was undefined, this returned false, /admin fell
        // through to the homepage and the operator never saw a sign-in popup.
        // The URL is the source of truth.
        if (typeof window.isAdminRoute === 'function') return window.isAdminRoute();
        return /(^|\/)admin(\.html)?$/i.test(normalizePath(window.location.pathname))
            || String(window.location.hash || '').toLowerCase() === '#admin';
    }

    function boot() {
        var current = normalizePath(window.location.pathname);
        var key = keyFromPath(current);

        // /admin and the legacy #admin link: js/admin.js owns the sign-in
        // popup, but the route still has to paint an empty stage. Applying the
        // admin route sets <body data-route="admin">, which css/routes.css uses
        // to hide every marketing section — so the visitor gets the Admin Login
        // view instead of the ordinary home page.
        if (key === 'admin' || isAdminView()) {
            applyRoute('admin', { scroll: false });
            return;
        }

        // Unknown path: the server already 404s for those, but if we ever
        // land on one, show the whole page instead of a blank route.
        if (!key) return;

        // Old bookmarks / external links pointing at #services & friends.
        var hashKey = HASH_ROUTES[String(window.location.hash || '').toLowerCase()];
        if (hashKey) {
            try {
                window.history.replaceState({ route: hashKey }, '', routeFor(hashKey).path);
            } catch (e) { /* ignore */ }
            applyRoute(hashKey);
            return;
        }

        // Alias paths (/showcase → /portfolio) are normalised in the URL bar.
        if (routeFor(key).path !== current) {
            try {
                window.history.replaceState({ route: key }, '', routeFor(key).path);
            } catch (e) { /* ignore */ }
        }

        // Initial paint: never fight the browser's scroll restoration.
        applyRoute(key, { scroll: false });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }

    window.NexifyRouter = {
        routes: ROUTES,
        aliases: ALIASES,
        current: function () {
            return document.body.getAttribute('data-route') || keyFromPath(window.location.pathname) || DEFAULT_ROUTE;
        },
        pathFor: function (key) { return routeFor(key).path; },
        navigate: function (key) { return navigate(key); },
        apply: applyRoute
    };
})();

