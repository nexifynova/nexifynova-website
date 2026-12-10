/* ============================================================
   js/home-services.js
   ------------------------------------------------------------
   Homepage "Our Services" showcase.

   Reads the same rows the client dashboard uses (services +
   offers + service_plans) but stays completely independent of
   main.js's client caches, because a logged-out visitor never
   runs the dashboard loaders.

   select('*') on purpose: if the category / image_url columns
   from 20261215_services_media_and_project_chat.sql have not been
   added yet the cards simply render without a badge or photo
   instead of failing.
   ============================================================ */
(function () {
    'use strict';

    var state = {
        services: [],
        offers: {},
        plansByService: {},
        filter: 'All',
        loaded: false,
        loading: false
    };

    function byId(id) { return document.getElementById(id); }

    function esc(value) {
        return String(value === null || value === undefined ? '' : value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function money(value) {
        var num = Number(value);
        if (!isFinite(num)) return 'On request';
        return 'PKR ' + num.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
    }

    // The offer only stores free text ("20% OFF for the first 5 clients"),
    // so the percentage is read out of it — same rule as main.js.
    function parseOfferPercent(text) {
        if (!text) return 0;
        var match = String(text).match(/(\d{1,3}(?:\.\d+)?)\s*%/);
        if (!match) return 0;
        var percent = Number(match[1]);
        return isFinite(percent) && percent > 0 && percent < 100 ? percent : 0;
    }

    function pricingFor(service) {
        var offer = service && service.offer_id ? state.offers[service.offer_id] : null;
        var base = Number(service && service.base_price);
        var hasBase = isFinite(base) && base > 0;
        var percent = (offer && offer.is_active !== false)
            ? parseOfferPercent(offer.discount_text || offer.title || '')
            : 0;
        var discounted = (hasBase && percent)
            ? Math.round(base * (1 - percent / 100) * 100) / 100
            : base;
        return {
            offer: offer,
            base: hasBase ? base : 0,
            hasBase: hasBase,
            percent: percent,
            discounted: hasBase ? discounted : 0,
            hasDiscount: hasBase && percent > 0 && discounted < base
        };
    }

    function cheapestMonthly(service, pricing) {
        var plans = state.plansByService[service.id] || [];
        if (!plans.length) return 0;
        var applyToPlans = service.discount_applies_to_all_plans === true;
        var factor = (applyToPlans && pricing.percent) ? (1 - pricing.percent / 100) : 1;
        var monthly = plans.map(function (plan) {
            var months = Math.max(0, Math.round(Number(plan.total_months) || 0));
            var down = (Number(plan.down_payment) || 0) * factor;
            var storedTotal = Number(plan.total_cost)
                || ((Number(plan.down_payment) || 0) + (Number(plan.monthly_installment) || 0) * months);
            var total = storedTotal * factor;
            return months > 0 ? (total - down) / months : 0;
        }).filter(function (value) { return value > 0; });
        if (!monthly.length) return 0;
        return Math.round(Math.min.apply(null, monthly) * 100) / 100;
    }

    function safeImage(url) {
        var value = String(url || '').trim();
        return /^https?:\/\//i.test(value) ? value : '';
    }

    function categories() {
        var seen = {};
        state.services.forEach(function (service) {
            var label = String(service.category || '').trim();
            if (label) seen[label] = (seen[label] || 0) + 1;
        });
        return Object.keys(seen).sort().map(function (label) {
            return { label: label, count: seen[label] };
        });
    }

    function visibleServices() {
        if (state.filter === 'All') return state.services;
        return state.services.filter(function (service) {
            return String(service.category || '').trim() === state.filter;
        });
    }

    // ------------------------------------------------------------
    // RENDER
    // ------------------------------------------------------------
    function renderFilters() {
        var bar = byId('homeServiceFilters');
        if (!bar) return;
        var list = categories();
        // Nothing to filter by (no service has a category yet) — hide the bar.
        if (list.length < 2) { bar.innerHTML = ''; bar.style.display = 'none'; return; }

        bar.style.display = '';
        bar.innerHTML = [{ label: 'All', count: state.services.length }]
            .concat(list)
            .map(function (entry) {
                var active = state.filter === entry.label ? ' active' : '';
                return '<button type="button" class="nx-service-chip' + active
                    + '" data-category="' + esc(entry.label) + '">'
                    + esc(entry.label)
                    + '<span class="nx-chip-count">' + entry.count + '</span>'
                    + '</button>';
            })
            .join('');
    }

    function priceHtml(service) {
        var pricing = pricingFor(service);
        if (!pricing.hasBase) {
            return '<div class="nx-card-price">'
                + '<span class="nx-price-value is-quote">Price on request</span></div>';
        }
        if (pricing.hasDiscount) {
            return '<div class="nx-card-price">'
                + '<span class="nx-price-label">From</span>'
                + '<span class="nx-price-old"><del>' + esc(money(pricing.base)) + '</del></span>'
                + '<span class="nx-price-value">' + esc(money(pricing.discounted)) + '</span>'
                + '</div>';
        }
        return '<div class="nx-card-price">'
            + '<span class="nx-price-label">From</span>'
            + '<span class="nx-price-value">' + esc(money(pricing.base)) + '</span>'
            + '</div>';
    }

    function planNoteHtml(service) {
        var monthly = cheapestMonthly(service, pricingFor(service));
        if (!monthly) return '';
        return '<p class="nx-card-plan"><i class="fas fa-calendar-alt"></i> Installments from '
            + esc(money(monthly)) + '/month</p>';
    }

    function cardHtml(service) {
        var image = safeImage(service.image_url);
        var category = String(service.category || '').trim();
        var badge = category
            ? '<span class="nx-category-badge"><i class="fas fa-tag"></i> ' + esc(category) + '</span>'
            : '';
        var media = '<div class="nx-card-media' + (image ? '' : ' is-fallback') + '">'
            + (image
                ? '<img src="' + esc(image) + '" alt="' + esc(service.name || 'Service') + '" loading="lazy" data-service-image />'
                : '')
            + badge
            + '</div>';

        return '<article class="nx-service-card" data-service-id="' + esc(service.id) + '">'
            + media
            + '<div class="nx-card-body">'
            + '<h3 class="nx-card-title">' + esc(service.name || 'Service') + '</h3>'
            + '<p class="nx-card-desc">' + esc(service.description || 'Message us for the full scope and a quote built around your business.') + '</p>'
            + priceHtml(service)
            + planNoteHtml(service)
            + '<div class="nx-card-actions">'
            + '<button type="button" class="btn btn-outline" data-chat-service="' + esc(service.id) + '">'
            + '<i class="fas fa-comments"></i> Chat</button>'
            + '<button type="button" class="btn btn-primary" data-order-service="' + esc(service.id) + '">'
            + '<i class="fas fa-arrow-right"></i> View &amp; Order</button>'
            + '</div>'
            + '</div>'
            + '</article>';
    }

    function renderGrid() {
        var grid = byId('homeServicesGrid');
        if (!grid) return;

        var list = visibleServices();
        if (!list.length) {
            grid.innerHTML = '<p class="nx-services-empty">No services in this category yet — '
                + 'start a chat and tell us what you need.</p>';
            return;
        }

        grid.innerHTML = list.map(cardHtml).join('');
        attachImageFallbacks(grid);
    }

    // A broken image URL must not leave a blank rectangle: swap it for the
    // gold fallback tile the CSS already draws.
    function attachImageFallbacks(grid) {
        Array.prototype.forEach.call(grid.querySelectorAll('img[data-service-image]'), function (img) {
            img.addEventListener('error', function () {
                var media = img.parentNode;
                if (media && media.removeChild) media.removeChild(img);
                if (media && media.classList) media.classList.add('is-fallback');
            });
        });
    }

    function serviceById(id) {
        for (var i = 0; i < state.services.length; i += 1) {
            if (state.services[i].id === id) return state.services[i];
        }
        return null;
    }

    // One delegated listener for the whole grid: no user text ever ends up
    // inside an inline onclick attribute.
    function wireGrid(grid) {
        grid.addEventListener('click', function (event) {
            var target = event.target;
            var chatBtn = target && target.closest ? target.closest('[data-chat-service]') : null;
            if (chatBtn) {
                var id = chatBtn.getAttribute('data-chat-service');
                var service = serviceById(id);
                if (typeof window.openProjectChat === 'function') {
                    window.openProjectChat(id, service ? service.name : '');
                }
                return;
            }
            var orderBtn = target && target.closest ? target.closest('[data-order-service]') : null;
            if (orderBtn) {
                // The dashboard owns the full quote / inquiry flow and its own
                // sign-in gate, so the homepage only hands over.
                if (typeof window.openClientServices === 'function') window.openClientServices();
            }
        });
    }

    function wireFilters() {
        var bar = byId('homeServiceFilters');
        if (!bar) return;
        bar.addEventListener('click', function (event) {
            var chip = event.target && event.target.closest ? event.target.closest('[data-category]') : null;
            if (!chip) return;
            state.filter = chip.getAttribute('data-category');
            renderFilters();
            renderGrid();
        });
    }



    // ------------------------------------------------------------
    // LOAD
    // ------------------------------------------------------------
    window.loadHomeServices = async function () {
        var grid = byId('homeServicesGrid');
        if (!grid || state.loading) return;

        var supabase = window.supabaseClient;
        if (!supabase) {
            grid.innerHTML = '<p class="nx-services-empty">Our service catalogue is temporarily unavailable. '
                + 'Please use the contact form and we will reply by email.</p>';
            return;
        }

        state.loading = true;
        if (!state.loaded) {
            grid.innerHTML = '<p class="nx-services-empty">Loading our services…</p>';
        }

        try {
            var results = await Promise.all([
                supabase.from('services').select('*').eq('is_active', true).order('name', { ascending: true }),
                supabase.from('offers').select('*'),
                // A missing / unreadable plan table only costs the installment
                // line on the card, so it must not blank the whole section.
                supabase.from('service_plans').select('*').eq('is_active', true).order('sort_order', { ascending: true })
            ]);

            var servicesRes = results[0];
            var offersRes = results[1];
            var plansRes = results[2];

            if (servicesRes.error) {
                console.warn('home services:', servicesRes.error.message);
                grid.innerHTML = '<p class="nx-services-empty">Our services could not be loaded right now. '
                    + 'Please refresh, or use the contact form below.</p>';
                return;
            }

            state.services = servicesRes.data || [];

            state.offers = {};
            (offersRes && offersRes.data ? offersRes.data : []).forEach(function (offer) {
                if (offer && offer.id) state.offers[offer.id] = offer;
            });

            state.plansByService = {};
            if (plansRes && plansRes.error) {
                console.warn('home services: service_plans not readable —', plansRes.error.message);
            } else {
                (plansRes && plansRes.data ? plansRes.data : []).forEach(function (plan) {
                    if (!plan || !plan.service_id) return;
                    if (!state.plansByService[plan.service_id]) state.plansByService[plan.service_id] = [];
                    state.plansByService[plan.service_id].push(plan);
                });
            }

            state.loaded = true;

            // A category chip that no longer exists would hide every card.
            var stillThere = categories().some(function (entry) { return entry.label === state.filter; });
            if (state.filter !== 'All' && !stillThere) state.filter = 'All';

            renderFilters();
            renderGrid();
        } catch (err) {
            console.error('home services failed:', err);
            grid.innerHTML = '<p class="nx-services-empty">Our services could not be loaded right now. '
                + 'Please refresh, or use the contact form below.</p>';
        } finally {
            state.loading = false;
        }
    };

    function boot() {
        var grid = byId('homeServicesGrid');
        if (!grid) return;                 // section is not on this page
        wireGrid(grid);
        wireFilters();
        window.loadHomeServices();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }
})();
