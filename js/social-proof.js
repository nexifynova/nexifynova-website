// ============================================================
// NEXIFY NOVA — LIVE VISITOR SOCIAL PROOF
// ------------------------------------------------------------
// A small bottom-left widget that rotates through recent visitor
// activity: "Ayesha from Karachi just placed an order for the
// E-Commerce Store".
//
// • shown for 10 seconds, then hidden for 20 seconds (30s cycle)
// • ~80 sample visitors (Pakistan / India / UK / USA) so the same name
//   never repeats back-to-back
// • the coloured dot carries the meaning:
//       green  = order / purchase
//       orange = looking at a live offer
//       blue   = browsing a service
// • the "N people online from <city>" line picks a random city on every
//   cycle. Nothing here claims to identify a real person.
//
// The widget is presentation only: it never writes to the database, it
// hides itself inside the admin panel and stays closed once dismissed.
// ============================================================

(function () {
    'use strict';

    var STORAGE_KEY = 'nexify_live_widget_hidden';
    var SHOW_MS = 10000;
    var GAP_MS = 20000;
    var FIRST_DELAY_MS = 6000;

    // [name, city, service]
    var VISITORS = [
        ['Ahmed Raza', 'Karachi', 'E-Commerce Store'],
        ['Fatima Noor', 'Lahore', 'Business Website'],
        ['Bilal Hussain', 'Islamabad', 'ERP Dashboard'],
        ['Ayesha Khan', 'Faisalabad', 'Mobile App'],
        ['Usman Tariq', 'Rawalpindi', 'POS System'],
        ['Hira Shahid', 'Multan', 'Custom CRM'],
        ['Zain Abbas', 'Peshawar', 'Inventory Software'],
        ['Sana Iqbal', 'Sialkot', 'E-Commerce Store'],
        ['Hamza Sheikh', 'Gujranwala', 'SEO & Marketing'],
        ['Mariam Javed', 'Hyderabad', 'Booking System'],
        ['Ali Hamza', 'Quetta', 'School Management System'],
        ['Noor Fatima', 'Bahawalpur', 'Landing Page'],
        ['Saad Mehmood', 'Sargodha', 'ERP Dashboard'],
        ['Rabia Aslam', 'Sukkur', 'Custom CRM'],
        ['Tahir Mahmood', 'Abbottabad', 'POS System'],
        ['Iqra Bashir', 'Larkana', 'Mobile App'],
        ['Faisal Nadeem', 'Sheikhupura', 'Business Website'],
        ['Amna Yousaf', 'Rahim Yar Khan', 'Inventory Software'],
        ['Waleed Akram', 'Mardan', 'E-Commerce Store'],
        ['Kiran Shahzadi', 'Kasur', 'Booking System'],

        ['Rohit Sharma', 'Mumbai', 'E-Commerce Store'],
        ['Priya Menon', 'Bengaluru', 'Mobile App'],
        ['Arjun Patel', 'Ahmedabad', 'ERP Dashboard'],
        ['Neha Verma', 'Delhi', 'Business Website'],
        ['Vikram Singh', 'Jaipur', 'POS System'],
        ['Ananya Iyer', 'Chennai', 'Custom CRM'],
        ['Karan Malhotra', 'Pune', 'Landing Page'],
        ['Sneha Kapoor', 'Kolkata', 'Inventory Software'],
        ['Rahul Nair', 'Kochi', 'Booking System'],
        ['Divya Reddy', 'Hyderabad', 'E-Commerce Store'],
        ['Aman Gupta', 'Lucknow', 'SEO & Marketing'],
        ['Pooja Desai', 'Surat', 'Mobile App'],
        ['Siddharth Rao', 'Nagpur', 'ERP Dashboard'],
        ['Meera Joshi', 'Indore', 'Business Website'],
        ['Nikhil Bansal', 'Chandigarh', 'Custom CRM'],
        ['Tanya Sethi', 'Bhopal', 'School Management System'],
        ['Harsh Vardhan', 'Patna', 'POS System'],
        ['Ritika Chauhan', 'Coimbatore', 'Inventory Software'],
        ['Manish Tiwari', 'Varanasi', 'Booking System'],
        ['Ishita Bose', 'Guwahati', 'E-Commerce Store'],

        ['James Whitfield', 'London', 'ERP Dashboard'],
        ['Emily Clarke', 'Manchester', 'Business Website'],
        ['Oliver Bennett', 'Birmingham', 'E-Commerce Store'],
        ['Sophie Hughes', 'Leeds', 'Mobile App'],
        ['Daniel Foster', 'Glasgow', 'Custom CRM'],
        ['Charlotte Reed', 'Liverpool', 'POS System'],
        ['Harry Simpson', 'Bristol', 'Booking System'],
        ['Grace Turner', 'Edinburgh', 'Landing Page'],
        ['Jack Marshall', 'Sheffield', 'Inventory Software'],
        ['Megan Davies', 'Cardiff', 'E-Commerce Store'],
        ['Tom Ashworth', 'Nottingham', 'ERP Dashboard'],
        ['Lucy Palmer', 'Southampton', 'Business Website'],
        ['Ryan Connor', 'Belfast', 'Custom CRM'],
        ['Hannah Price', 'Coventry', 'Mobile App'],
        ['Sam Whitaker', 'Reading', 'SEO & Marketing'],
        ['Ella Fitzgerald', 'Oxford', 'Booking System'],
        ['Ben Hollis', 'Cambridge', 'POS System'],
        ['Natalie Brooks', 'Brighton', 'Inventory Software'],
        ['Callum Reid', 'Aberdeen', 'E-Commerce Store'],
        ['Zara Mahmood', 'Luton', 'Business Website'],

        ['Michael Johnson', 'New York', 'E-Commerce Store'],
        ['Jessica Miller', 'Los Angeles', 'Mobile App'],
        ['David Rodriguez', 'Chicago', 'ERP Dashboard'],
        ['Ashley Davis', 'Houston', 'Business Website'],
        ['Christopher Lee', 'Phoenix', 'Custom CRM'],
        ['Amanda Wilson', 'Philadelphia', 'POS System'],
        ['Matthew Anderson', 'San Antonio', 'Inventory Software'],
        ['Sarah Thomas', 'San Diego', 'Booking System'],
        ['Joshua Taylor', 'Dallas', 'E-Commerce Store'],
        ['Brittany Moore', 'San Jose', 'Mobile App'],
        ['Ryan Jackson', 'Austin', 'SEO & Marketing'],
        ['Lauren Martin', 'Jacksonville', 'Business Website'],
        ['Kevin White', 'Columbus', 'ERP Dashboard'],
        ['Rachel Harris', 'Charlotte', 'Custom CRM'],
        ['Brian Clark', 'Indianapolis', 'Landing Page'],
        ['Nicole Lewis', 'Seattle', 'E-Commerce Store'],
        ['Jason Walker', 'Denver', 'POS System'],
        ['Heather Hall', 'Boston', 'Booking System'],
        ['Eric Young', 'Nashville', 'Inventory Software'],
        ['Stephanie King', 'Portland', 'Business Website']
    ];

    var CITIES = [];
    VISITORS.forEach(function (entry) {
        if (CITIES.indexOf(entry[1]) === -1) CITIES.push(entry[1]);
    });

    var KINDS = ['purchase', 'offer', 'visit'];
    var KIND_TEXT = {
        purchase: function (service) { return 'just placed an order for the ' + service; },
        offer: function (service) { return 'is looking at the live offer on the ' + service; },
        visit: function (service) { return 'is exploring the ' + service; }
    };
    var KIND_LABEL = {
        purchase: 'Order placed',
        offer: 'Offer viewed',
        visit: 'Browsing now'
    };
    var TIME_LABELS = ['just now', '1 minute ago', '2 minutes ago', '4 minutes ago', '7 minutes ago', '11 minutes ago'];

    var widget = null;
    var bodyEl = null;
    var dotEl = null;
    var onlineEl = null;
    var showTimer = null;
    var hideTimer = null;
    var lastIndex = -1;
    var sessionOnline = 0;

    function pickVisitor() {
        if (VISITORS.length < 2) return VISITORS[0];
        var index = lastIndex;
        while (index === lastIndex) {
            index = Math.floor(Math.random() * VISITORS.length);
        }
        lastIndex = index;
        return VISITORS[index];
    }

    function randomCity() {
        return CITIES[Math.floor(Math.random() * CITIES.length)];
    }

    function onlineCount() {
        // Stable per browser session instead of a number that jumps every time.
        if (!sessionOnline) sessionOnline = 9 + Math.floor(Math.random() * 12);
        return sessionOnline;
    }

    function isHiddenByUser() {
        try { return localStorage.getItem(STORAGE_KEY) === '1'; } catch (e) { return false; }
    }

    function adminIsOpen() {
        var admin = document.getElementById('adminPage');
        return !!(admin && admin.style.display === 'block');
    }

    // Any open page-modal (services, profile, admin …) covers the screen, so the
    // widget stays out of the way instead of floating above the dialog.
    function uiBlocked() {
        if (adminIsOpen()) return true;
        var modals = document.querySelectorAll('.page-modal');
        for (var i = 0; i < modals.length; i += 1) {
            if (modals[i].style.display === 'block') return true;
        }
        return false;
    }

    function build() {
        if (widget) return;
        widget = document.createElement('aside');
        widget.id = 'liveVisitorWidget';
        widget.className = 'live-widget';
        widget.setAttribute('role', 'status');
        widget.setAttribute('aria-live', 'polite');
        widget.hidden = true;
        widget.innerHTML = ''
            + '<button type="button" class="live-widget-close" aria-label="Hide live activity">&times;</button>'
            + '<div class="live-widget-card">'
            + '  <span class="live-dot blue" data-live-dot></span>'
            + '  <div class="live-widget-copy">'
            + '    <strong data-live-title>Someone is browsing</strong>'
            + '    <small data-live-text>A service on the website</small>'
            + '    <em data-live-meta></em>'
            + '  </div>'
            + '</div>'
            + '<div class="live-widget-online"><span class="live-pulse"></span><span data-live-online></span></div>';

        document.body.appendChild(widget);
        bodyEl = widget.querySelector('.live-widget-card');
        dotEl = widget.querySelector('[data-live-dot]');
        onlineEl = widget.querySelector('[data-live-online]');

        widget.querySelector('.live-widget-close').addEventListener('click', function () {
            hide();
            try { localStorage.setItem(STORAGE_KEY, '1'); } catch (e) { /* private mode */ }
        });
    }

    function render() {
        if (!widget) return;
        var entry = pickVisitor();
        var name = entry[0];
        var city = entry[1];
        var service = entry[2];
        var kind = KINDS[Math.floor(Math.random() * KINDS.length)];

        dotEl.className = 'live-dot ' + kind;
        widget.querySelector('[data-live-title]').textContent = name + ' from ' + city;
        widget.querySelector('[data-live-text]').textContent = KIND_TEXT[kind](service);
        widget.querySelector('[data-live-meta]').textContent =
            KIND_LABEL[kind] + ' · ' + TIME_LABELS[Math.floor(Math.random() * TIME_LABELS.length)];

        // "12 people online · Multan" — the city changes on every cycle so the
        // line never looks hard-coded.
        onlineEl.textContent = onlineCount() + ' people online · ' + randomCity();
        bodyEl.className = 'live-widget-card ' + kind;
    }

    function show() {
        if (!widget || isHiddenByUser() || uiBlocked()) return;
        render();
        widget.hidden = false;
        // Restart the entrance animation.
        widget.classList.remove('live-in');
        void widget.offsetWidth;
        widget.classList.add('live-in');
        if (showTimer) clearTimeout(showTimer);
        showTimer = setTimeout(hide, SHOW_MS);
    }

    function hide() {
        if (!widget) return;
        widget.hidden = true;
        widget.classList.remove('live-in');
        if (showTimer) { clearTimeout(showTimer); showTimer = null; }
    }

    function cycle() {
        if (isHiddenByUser()) return;
        show();
        hideTimer = setInterval(function () {
            if (adminIsOpen()) { hide(); return; }
            show();
        }, SHOW_MS + GAP_MS);
    }

    function init() {
        build();
        setTimeout(cycle, FIRST_DELAY_MS);
        // Pause while the tab is in the background.
        document.addEventListener('visibilitychange', function () {
            if (document.visibilityState !== 'visible') hide();
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init, { once: true });
    } else {
        init();
    }
})();
