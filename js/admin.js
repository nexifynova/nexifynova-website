// ============================================================
// NEXIFY NOVA â€” ADMIN PANEL (FULL & FIXED)
// ============================================================

// Admin panel is reachable from:
//   https://www.nexifynova.co.uk/admin   (Vercel rewrite -> index.html)
//   https://www.nexifynova.co.uk/#admin  (legacy hash link)
window.isAdminRoute = function () {
    const path = (window.location.pathname || '').replace(/\/+$/, '').toLowerCase();
    return window.location.hash === '#admin' || /(^|\/)admin(\.html)?$/.test(path);
};

function showAdminLoginNotice(show) {
    const notice = document.getElementById('adminLoginNotice');
    if (notice) notice.style.display = show ? 'block' : 'none';
}

// The admin sign-in is a small popup over whatever page is open - never a
// redirect. /admin is rewritten to index.html by vercel.json, so navigating
// away would throw away the request that brought the operator here.
window.openAdminLogin = function (reason) {
    if (typeof closePageModal === 'function') closePageModal('registerPage');
    const modal = document.getElementById('adminLoginModal');
    if (!modal) {
        // Older markup without the popup: fall back to the login page banner.
        showAdminLoginNotice(true);
        if (typeof openPageModal === 'function') openPageModal('loginPage');
        return;
    }
    showAdminLoginNotice(false);
    modal.style.display = 'flex';
    modal.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    const status = document.getElementById('adminLoginStatus');
    if (status && !reason) {
        status.className = 'auth-status';
        status.innerHTML = '';
        status.style.display = 'none';
    }
    if (reason) setAdminLoginStatus('error', reason);
    const emailInput = document.getElementById('adminLoginEmail');
    if (emailInput) setTimeout(() => { try { emailInput.focus(); } catch (e) { /* ignore */ } }, 120);
};

function setAdminLoginStatus(tone, html) {
    const status = document.getElementById('adminLoginStatus');
    if (!status) return;
    status.className = 'auth-status is-visible is-' + (tone || 'info');
    status.innerHTML = html;
    status.style.display = 'block';
}

// X / Escape / backdrop click. `returnHome` also puts the address bar back on
// the home page when the popup was opened by /admin or #admin.
window.closeAdminLoginModal = function (returnHome) {
    const modal = document.getElementById('adminLoginModal');
    if (modal) {
        modal.style.display = 'none';
        modal.setAttribute('aria-hidden', 'true');
    }
    const password = document.getElementById('adminLoginPassword');
    if (password) password.value = '';
    document.body.style.overflow = 'auto';
    try { sessionStorage.removeItem('adminRequested'); } catch (e) { /* ignore */ }
    if (returnHome && typeof window.isAdminRoute === 'function' && window.isAdminRoute()) {
        try { window.history.replaceState({}, document.title, '/'); } catch (e) { /* ignore */ }
        // /admin hides every marketing section (css/routes.css). Put the home
        // view back, otherwise closing the popup leaves a blank page behind.
        if (window.NexifyRouter && typeof window.NexifyRouter.apply === 'function') {
            try { window.NexifyRouter.apply('home', { scroll: false }); } catch (e) { /* ignore */ }
        }
        if (typeof window.scrollTo === 'function') window.scrollTo({ top: 0, behavior: 'smooth' });
    }
};

// Reported once per page load: a transport failure must not be retried into an
// alert storm, and must never be confused with "this account is not an admin".
let adminDbUnreachableNotified = false;

function notifyAdminDbUnreachable(detail) {
    if (adminDbUnreachableNotified) return;
    adminDbUnreachableNotified = true;
    const message = (typeof window.describeSupabaseFailure === 'function')
        ? window.describeSupabaseFailure(null)
        : 'The admin panel could not reach the database.';
    console.error('Admin database unreachable:', detail || message);
    alert('âŒ The admin panel could not reach the database.\n\n'
        + message
        + '\n\nThis is not a wrong password and not a missing permission. Look for '
        + '"Cross-Origin Request Blocked" in the browser console, and check the '
        + 'Supabase dashboard: a paused project answers without CORS headers.');
}

// True only when the signed-in Supabase user has role = 'admin' in profiles.
// The token is refreshed first: an expired access token makes the profiles read
// fail (401/403), which used to look exactly like "this account is not admin".
async function verifyAdminSession() {
    if (!window.supabaseClient) {
        notifyAdminDbUnreachable(window.supabaseConfigError || 'The Supabase client is missing.');
        return false;
    }
    try {
        const auth = await getUsableSession(false);
        if (auth.needsLogin || !auth.session) return false;
        const session = auth.session;

        const { data, error } = await window.supabaseClient
            .from('profiles').select('role').eq('id', session.user.id).maybeSingle();
        if (error) {
            console.error('Admin role check failed:', error.message);
            // The same `false` is returned for "not an admin", so a CORS block or a
            // paused project used to bounce the operator back to the sign-in page
            // with no explanation at all.
            if (window.isNetworkError && window.isNetworkError(error)) {
                notifyAdminDbUnreachable(error.message);
            }
            return false;
        }
        return !!(data && String(data.role || '').toLowerCase() === 'admin');
    } catch (err) {
        console.error('Admin session check failed:', err);
        if (window.isNetworkError && window.isNetworkError(err)) {
            notifyAdminDbUnreachable(err && err.message);
        }
        return false;
    }
}

// A signed-in Supabase session is persisted under `sb-<project-ref>-auth-token`.
// Read synchronously so /admin can decide whether to show the sign-in popup
// immediately instead of after a round-trip.
function hasCachedSupabaseSession() {
    try {
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i) || '';
            if (/^sb-.*-auth-token$/.test(key) && localStorage.getItem(key)) return true;
        }
    } catch (e) { /* storage blocked */ }
    return false;
}

// Entry point used by /admin, #admin and the navbar "Admin" link.
window.ensureAdminAccess = async function () {
    // Storage throws in Safari private mode and whenever cookies are blocked.
    // That exception used to escape this function before openAdminLogin() ran,
    // so /admin sat on the home page with no sign-in popup at all.
    try { sessionStorage.setItem('adminRequested', 'true'); } catch (e) { /* ignore */ }

    // No cached session means no session can exist: show the popup now. Waiting
    // for the verification round-trip first meant a paused project, an offline
    // connection or a CORS block left the operator staring at a blank /admin.
    if (!hasCachedSupabaseSession()) {
        try { window.openAdminLogin(); } catch (e) { /* ignore */ }
    }

    try {
        if (await verifyAdminSession()) {
            try { sessionStorage.removeItem('adminRequested'); } catch (e) { /* ignore */ }
            await window.openAdminPanel();
            return true;
        }
    } catch (err) {
        console.error('Admin access check failed:', err);
    }

    // The popup owns the retry. Keep no stale "admin requested" marker behind,
    // otherwise the next ordinary sign-in would be treated as an admin attempt.
    try { sessionStorage.removeItem('adminRequested'); } catch (e) { /* ignore */ }
    window.openAdminLogin();
    return false;
};

window.promptAdmin = function () {
    return window.ensureAdminAccess();
};

window.openAdminPanel = async function () {
    showAdminLoginNotice(false);
    if (typeof window.closeAdminLoginModal === 'function') window.closeAdminLoginModal(false);
    if (typeof closePageModal === 'function') closePageModal('loginPage');
    if (typeof openPageModal === 'function') openPageModal('adminPage');
    await window.updateDashboardStats();
    loadAdminBlogs();
    loadAdminProjects();
    loadAdminJobs();
    loadActiveEmployees();
    loadInactiveEmployees();
    loadMessages();
    loadClients();
    loadApplications();
    loadSettings();
    loadPaymentMethods();
    loadAdminOffers();
    loadAdminServices();
    loadAdminInquiries();
    loadAdminOrders();
    loadAdminRevenue();
    // The Settings tab draws the navbar list itself (loadSettings); this is
    // only the first-paint fallback for when that read failed.
    if (!settingsControlsDirty && !document.querySelector('#navControlList .nav-item-row')) {
        buildNavControlList();
    }
    // Bell + ticker + voice alerts (public.notify_events).
    startAdminNotifications();
};

window.logoutAdmin = function () {
    sessionStorage.removeItem('adminRequested');
    stopAdminNotifications();
    ['adminPage', 'adminManageOrdersPage', 'employeeDetailPage', 'chatModal', 'invoiceModal'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.style.display = 'none';
    });
    if (typeof closePageModal === 'function') closePageModal('adminPage');
    document.body.style.overflow = 'auto';
    showAdminLoginNotice(false);
    if (typeof window.closeAdminLoginModal === 'function') window.closeAdminLoginModal(false);
    try { window.supabaseClient.auth.signOut(); } catch (e) {}
    // When the dashboard was opened from /admin, return to the public home page.
    if (window.isAdminRoute() && /(^|\/)admin(\.html)?$/i.test((window.location.pathname || '').replace(/\/+$/, ''))) {
        window.location.href = '/';
    }
};

// ------------------------------------------------------------
// ADMIN SIGN-IN POPUP (form handling)
// ------------------------------------------------------------
// `adminLoginModalBusy` stops the global auth listener from handling the same
// sign-in a second time: this handler already verifies the role and chooses
// between the dashboard and an inline error.
window.adminLoginModalBusy = false;

function escapeAdminLoginText(value) {
    return String(value == null ? '' : value)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

const adminLoginForm = document.getElementById('adminLoginForm');
if (adminLoginForm) {
    adminLoginForm.addEventListener('submit', async function (e) {
        e.preventDefault();
        const emailInput = document.getElementById('adminLoginEmail');
        const passwordInput = document.getElementById('adminLoginPassword');
        const submitBtn = document.getElementById('adminLoginSubmitBtn');
        const email = emailInput ? emailInput.value.trim() : '';
        const password = passwordInput ? passwordInput.value : '';

        if (!email || !password) {
            setAdminLoginStatus('error', '<i class="fas fa-exclamation-triangle"></i> Enter the admin email address and password.');
            return;
        }
        if (!window.supabaseClient) {
            setAdminLoginStatus('error', '<i class="fas fa-plug"></i> '
                + escapeAdminLoginText(window.supabaseConfigError || 'The database client did not start.')
                + ' Reload the page to try again.');
            return;
        }

        const originalLabel = submitBtn ? submitBtn.innerHTML : '';
        if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Signing in...';
        }
        setAdminLoginStatus('info', '<i class="fas fa-shield-alt"></i> Checking admin access...');
        window.adminLoginModalBusy = true;
        try {
            const { error } = await window.supabaseClient.auth.signInWithPassword({ email: email, password: password });
            if (error) {
                // A CORS / offline failure is not a wrong password - say which it is.
                if (window.isNetworkError && window.isNetworkError(error)) {
                    setAdminLoginStatus('error', '<i class="fas fa-plug"></i> '
                        + escapeAdminLoginText(window.describeSupabaseFailure ? window.describeSupabaseFailure(error) : error.message));
                    return;
                }
                if (/email not confirmed/i.test(String(error.message || ''))) {
                    setAdminLoginStatus('info', '<i class="fas fa-envelope-open-text"></i> This admin email is not verified yet. Confirm it from the inbox, then sign in.');
                    return;
                }
                setAdminLoginStatus('error', '<i class="fas fa-lock"></i> '
                    + escapeAdminLoginText(error.message || 'Sign-in failed.'));
                return;
            }

            //Only role = 'admin' in public.profiles may open the dashboard.
            const isAdmin = await verifyAdminSession();
            if (!isAdmin) {
                if (adminDbUnreachableNotified) {
                    setAdminLoginStatus('error', '<i class="fas fa-plug"></i> The database could not be reached, so the admin role could not be checked. See the message above.');
                } else {
                    setAdminLoginStatus('error', '<i class="fas fa-ban"></i> This account does not have admin access. Only accounts with the <strong>admin</strong> role can open the dashboard.');
                    try { await window.supabaseClient.auth.signOut(); } catch (err) { /* ignore */ }
                }
                return;
            }

            if (passwordInput) passwordInput.value = '';
            if (typeof nxToast === 'function') nxToast('Admin access granted. Opening the dashboard.', 'success');
            await window.openAdminPanel();
        } catch (err) {
            if (window.isNetworkError && window.isNetworkError(err)) {
                setAdminLoginStatus('error', '<i class="fas fa-plug"></i> '
                    + escapeAdminLoginText(window.describeSupabaseFailure ? window.describeSupabaseFailure(err) : (err && err.message)));
            } else {
                setAdminLoginStatus('error', '<i class="fas fa-lock"></i> '
                    + escapeAdminLoginText((err && err.message) || 'Sign-in failed.'));
            }
        } finally {
            window.adminLoginModalBusy = false;
            if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.innerHTML = originalLabel;
            }
        }
    });
}

const adminLoginModalEl = document.getElementById('adminLoginModal');
if (adminLoginModalEl) {
    // Clicking the dimmed backdrop behaves like the X button.
    adminLoginModalEl.addEventListener('click', function (e) {
        if (e.target === adminLoginModalEl) window.closeAdminLoginModal(true);
    });
}

if (!window.supabaseClient) {
    // Without a client the rest of this file would have thrown right here, taking
    // every admin function down with it - that is how a blocked CDN turned into
    // "the admin panel does nothing at all".
    console.error('Admin auth listener skipped:', window.supabaseConfigError || 'supabaseClient is missing');
} else window.supabaseClient.auth.onAuthStateChange((event, session) => {
    if (!session) return;
    // The popup handler verifies the role itself (inline error instead of an
    // alert), so the very same sign-in must not be handled twice here.
    if (window.adminLoginModalBusy) return;
    const requested = sessionStorage.getItem('adminRequested') === 'true';
    // Re-open the dashboard when the user asked for admin, or when this page IS the admin route.
    if (!requested && !window.isAdminRoute()) return;
    setTimeout(async () => {
        if (await verifyAdminSession()) {
            sessionStorage.removeItem('adminRequested');
            await window.openAdminPanel();
            return;
        }
        if (!requested) return; // silent for non-admins just browsing /admin
        sessionStorage.removeItem('adminRequested');
        // A transport failure already produced its own explanation; adding
        // "not an admin" on top of it would send the operator down a false path.
        if (!adminDbUnreachableNotified) {
            alert('This account does not have admin access. Please sign in with an admin account.');
        }
        window.openAdminLogin(adminDbUnreachableNotified
            ? 'The database could not be reached, so this account could not be verified as an admin.'
            : 'That account is not an admin. Use an account with the admin role.');
    }, 400);
});

window.switchTab = function (tab) {
    // Direct children only: the Confirmed Orders tab has its own nested
    // .admin-tabs sub-bar, which must keep its own active state.
    const tabs = document.querySelectorAll('#adminPage .modal-page-content > .admin-tabs > button');
    tabs.forEach(t => t.classList.remove('active'));

    const allTabIds = [
        'blogTab', 'projectsTab', 'jobsTab', 'employeesTab', 
        'messagesTab', 'clientsTab', 'applicationsTab', 
        'settingsTab', 'paymentsTab', 'servicesTab', 'offersTab',
        'inquiriesTab', 'ordersTab', 'revenueTab', 'slipTab',
        'liveChatsTab', 'dealPaymentsTab'
    ];
    allTabIds.forEach(id => {
        const el = document.getElementById(id);
        if (el) el.style.display = 'none';
    });

    const map = {
        blog: 'blogTab', projects: 'projectsTab', jobs: 'jobsTab',
        employees: 'employeesTab', messages: 'messagesTab',
        clients: 'clientsTab', applications: 'applicationsTab',
        settings: 'settingsTab', payments: 'paymentsTab',
        services: 'servicesTab', offers: 'offersTab',
        inquiries: 'inquiriesTab',
        orders: 'ordersTab', revenue: 'revenueTab', slip: 'slipTab',
        livechats: 'liveChatsTab', dealpayments: 'dealPaymentsTab'
    };
    const target = document.getElementById(map[tab]);
    if (target) target.style.display = 'block';
    // Client inquiries change while the dashboard stays open, so re-read them
    // every time the tab is opened.
    if (tab === 'inquiries' && typeof loadAdminInquiries === 'function') loadAdminInquiries();
    // Client records change while the dashboard stays open (a client saving
    // their profile), so the register is re-read every time it is opened.
    if (tab === 'clients' && typeof loadClients === 'function') loadClients();
    if (tab === 'orders' && typeof loadAdminOrders === 'function') loadAdminOrders();
    if (tab === 'revenue' && typeof loadAdminRevenue === 'function') loadAdminRevenue();
    // js/chat.js owns the live chat pane; it may have failed to load, so the
    // tab must still open quietly without it.
    if (tab === 'livechats' && typeof window.initAdminLiveChatsTab === 'function') window.initAdminLiveChatsTab();
    // Deal payments change while the dashboard stays open (a client uploads a
    // proof, an employee approves one), so the queue is re-read on open.
    if (tab === 'dealpayments' && typeof window.loadAdminDealPayments === 'function') window.loadAdminDealPayments();

    tabs.forEach(btn => {
        if (btn.getAttribute('onclick') && btn.getAttribute('onclick').includes(`'${tab}'`)) {
            btn.classList.add('active');
        }
    });
};

window.switchEmployeeView = function (view) {
    const btnActive = document.getElementById('btn-active-emp');
    const btnInactive = document.getElementById('btn-inactive-emp');
    const listActive = document.getElementById('activeEmployeesList');
    const listInactive = document.getElementById('inactiveEmployeesList');
    
    if (view === 'active') {
        if (btnActive) btnActive.classList.add('active');
        if (btnInactive) btnInactive.classList.remove('active');
        if (listActive) listActive.style.display = 'block';
        if (listInactive) listInactive.style.display = 'none';
    } else {
        if (btnInactive) btnInactive.classList.add('active');
        if (btnActive) btnActive.classList.remove('active');
        if (listActive) listActive.style.display = 'none';
        if (listInactive) listInactive.style.display = 'block';
    }
};

window.switchEmpDetailTab = function (tab) {
    const tabs = document.querySelectorAll('#employeeDetailPage .admin-tabs button');
    tabs.forEach(t => t.classList.remove('active'));
    const infoTab = document.getElementById('empDetailInfoTab');
    const ordersTab = document.getElementById('empDetailOrdersTab');
    
    if (tab === 'info') {
        if (tabs[0]) tabs[0].classList.add('active');
        if (infoTab) infoTab.style.display = 'block';
        if (ordersTab) ordersTab.style.display = 'none';
    } else {
        if (tabs[1]) tabs[1].classList.add('active');
        if (infoTab) infoTab.style.display = 'none';
        if (ordersTab) ordersTab.style.display = 'block';
    }
};

window.updateDashboardStats = async function () {
    try {
        const [p, b, m, c] = await Promise.all([
            window.supabaseClient.from('projects').select('*', { count: 'exact', head: true }),
            window.supabaseClient.from('blogs').select('*', { count: 'exact', head: true }),
            window.supabaseClient.from('messages').select('*', { count: 'exact', head: true }),
            window.supabaseClient.from('profiles').select('*', { count: 'exact', head: true }).eq('role', 'client')
        ]);
        const setStat = (id, val) => { const el = document.querySelector(`#${id} span`); if (el) el.textContent = val || 0; };
        setStat('statProjects', p.count);
        setStat('statBlogs', b.count);
        setStat('statMessages', m.count);
        setStat('statClients', c.count);
    } catch (err) { console.error('Stats error:', err); }
};

/* ---------- PUBLIC GRID LOADERS (home, /projects, /blog) ----------
   Both grids are on public pages, so a hung request, an offline visitor or a
   paused Supabase project used to leave "Loading…" on screen forever with no
   way out. Every request now races a timeout and every failure renders a
   message plus a retry button. */

const PUBLIC_GRID_TIMEOUT_MS = 15000;

function publicGridTimeout(promise, label) {
    return Promise.race([
        Promise.resolve(promise),
        new Promise(function (_, reject) {
            setTimeout(function () {
                reject(new Error(label + ' took longer than ' + Math.round(PUBLIC_GRID_TIMEOUT_MS / 1000) + 's.'));
            }, PUBLIC_GRID_TIMEOUT_MS);
        })
    ]);
}

function publicGridFailure(grid, label, retryFn, err) {
    console.error('[public grid] could not load ' + label + ':', err);
    const detail = err && err.message ? err.message : 'Unknown error';
    grid.innerHTML = '<p style="text-align:center; color:var(--text-muted); grid-column:1/-1;">'
        + 'Could not load ' + label + ' right now.<br><small>' + escapeAdminHtml(detail) + '</small>'
        + '<br><button type="button" class="btn btn-outline" style="margin-top:12px; padding:8px 16px; font-size:0.85rem;" '
        + 'onclick="window.' + retryFn + '()">Try again</button></p>';
}

window.loadBlogsFromSupabase = async function () {
    const grid = document.getElementById('blogGrid');
    if (!grid) return;
    if (!window.supabaseClient) {
        publicGridFailure(grid, 'posts', 'loadBlogsFromSupabase', new Error('The Supabase client is not available.'));
        return;
    }
    grid.innerHTML = '<p style="text-align:center; color:var(--text-muted);">Loading posts...</p>';
    try {
        const { data, error } = await publicGridTimeout(
            window.supabaseClient.from('blogs').select('*').order('id', { ascending: false }).limit(6),
            'Loading posts'
        );
        if (error) throw error;
        if (!data || data.length === 0) { grid.innerHTML = '<p style="text-align:center; color:var(--text-muted);">No blog posts yet.</p>'; return; }
        
        // HTML FIX: Added <div class="blog-image"> and <div class="blog-content"> wrappers
        grid.innerHTML = data.map(b => `
            <div class="blog-card fade-in in-view">
                <div class="blog-image">
                    <img src="${b.image || 'https://images.pexels.com/photos/3184292/pexels-photo-3184292.jpeg?auto=compress&cs=tinysrgb&w=800'}" alt="${b.title}" loading="lazy" onerror="this.src='https://images.pexels.com/photos/3184292/pexels-photo-3184292.jpeg?auto=compress&cs=tinysrgb&w=800'" />
                    <span class="blog-category">${b.category || 'Insight'}</span>
                </div>
                <div class="blog-content">
                    <h3 class="blog-title">${b.title}</h3>
                    <p class="blog-excerpt">${(b.content || '').substring(0, 120)}${(b.content || '').length > 120 ? '...' : ''}</p>
                    <button class="btn btn-outline" onclick="openBlogArticle(${b.id})" style="padding:8px 16px; font-size:0.85rem;">Read More <i class="fas fa-arrow-right"></i></button>
                </div>
            </div>
        `).join('');
    } catch (err) {
        publicGridFailure(grid, 'posts', 'loadBlogsFromSupabase', err);
    }
};

window.openBlogArticle = async function (id) {
    try {
        const { data, error } = await window.supabaseClient.from('blogs').select('*').eq('id', id).maybeSingle();
        if (error || !data) { alert('Article not found.'); return; }
        document.getElementById('blogArticleTitle').textContent = data.title;
        document.getElementById('blogArticleDate').textContent = data.date || new Date().toLocaleDateString();
        document.getElementById('blogArticleContent').textContent = data.content;
        const heroImg = document.getElementById('blogArticleHeroImage');
        if (heroImg) heroImg.src = data.image || 'https://images.pexels.com/photos/3184292/pexels-photo-3184292.jpeg?auto=compress&cs=tinysrgb&w=1260';
        openPageModal('blogArticlePage');
    } catch (err) { alert('Error: ' + err.message); }
};

async function loadAdminBlogs() {
    const list = document.getElementById('adminBlogList');
    if (!list) return;
    list.innerHTML = '<p style="text-align:center;">Loading...</p>';
    const { data, error } = await window.supabaseClient.from('blogs').select('*').order('id', { ascending: false });
    if (error) { list.innerHTML = '<p style="color:red;">Error loading blogs.</p>'; return; }
    if (!data || data.length === 0) { list.innerHTML = '<p style="color:var(--text-muted); text-align:center;">No blog posts yet.</p>'; return; }
    list.innerHTML = data.map(b => `
        <div class="admin-item">
            <div class="item-content">
                <strong>${b.title}</strong>
                <small>${b.category || 'Uncategorized'} â€¢ ${b.date || ''}</small>
            </div>
            <div class="item-actions">
                <button class="icon-btn edit-btn" onclick="editBlogPost(${b.id})" title="Edit"><i class="fas fa-edit"></i></button>
                <button class="icon-btn delete-btn" onclick="deleteBlogPost(${b.id})" title="Delete"><i class="fas fa-trash"></i></button>
            </div>
        </div>
    `).join('');
}

window.saveBlogPost = async function () {
    const title = document.getElementById('blogTitle').value.trim();
    const content = document.getElementById('blogContent').value.trim();
    const category = document.getElementById('blogCategory').value.trim();
    const imageUrlInput = document.getElementById('blogImage').value.trim();
    const imageUrlHidden = document.getElementById('blogImageUrl').value;
    const editId = document.getElementById('blogEditId').value;
    if (!title || !content) { alert('Title and content are required.'); return; }
    const image = imageUrlHidden || imageUrlInput || '';

    const payload = { title, content, category: category || 'Insight', image, date: new Date().toLocaleDateString() };

    try {
        if (editId) {
            const { error } = await window.supabaseClient.from('blogs').update(payload).eq('id', editId);
            if (error) throw error;
            alert('âœ… Blog post updated!');
        } else {
            const { error } = await window.supabaseClient.from('blogs').insert([payload]);
            if (error) throw error;
            alert('âœ… Blog post published!');
        }
        resetBlogForm();
        loadAdminBlogs();
        window.loadBlogsFromSupabase();
        window.updateDashboardStats();
    } catch (err) { alert('Error: ' + err.message); }
};

window.resetBlogForm = function () {
    ['blogTitle', 'blogContent', 'blogCategory', 'blogImage', 'blogImageUrl', 'blogEditId'].forEach(id => {
        const el = document.getElementById(id); if (el) el.value = '';
    });
    const prev = document.getElementById('blogImagePreview');
    if (prev) { prev.src = ''; prev.style.display = 'none'; }
    const file = document.getElementById('blogImageFile'); if (file) file.value = '';
};

window.previewBlogImage = function (event) {
    const file = event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
        const prev = document.getElementById('blogImagePreview');
        if (prev) { prev.src = e.target.result; prev.style.display = 'block'; }
        document.getElementById('blogImageUrl').value = e.target.result;
    };
    reader.readAsDataURL(file);
};

window.editBlogPost = async function (id) {
    const { data, error } = await window.supabaseClient.from('blogs').select('*').eq('id', id).maybeSingle();
    if (error || !data) { alert('Could not load post.'); return; }
    document.getElementById('blogTitle').value = data.title || '';
    document.getElementById('blogContent').value = data.content || '';
    document.getElementById('blogCategory').value = data.category || '';
    document.getElementById('blogImage').value = data.image || '';
    document.getElementById('blogEditId').value = id;
    const prev = document.getElementById('blogImagePreview');
    if (prev && data.image) { prev.src = data.image; prev.style.display = 'block'; }
    document.querySelector('#blogTab .admin-project-form')?.scrollIntoView({ behavior: 'smooth' });
};

window.deleteBlogPost = async function (id) {
    if (!confirm('Delete this blog post?')) return;
    const { error } = await window.supabaseClient.from('blogs').delete().eq('id', id);
    if (error) { alert('Error: ' + error.message); return; }
    alert('âœ… Deleted.');
    loadAdminBlogs(); window.loadBlogsFromSupabase(); window.updateDashboardStats();
};

window.loadProjectsFromSupabase = async function () {
    const grid = document.getElementById('projectsGrid');
    if (!grid) return;
    if (!window.supabaseClient) {
        publicGridFailure(grid, 'projects', 'loadProjectsFromSupabase', new Error('The Supabase client is not available.'));
        return;
    }
    grid.innerHTML = '<p style="text-align:center; color:var(--text-muted);">Loading projects...</p>';
    try {
        const { data, error } = await publicGridTimeout(
            window.supabaseClient.from('projects').select('*').order('id', { ascending: false }),
            'Loading projects'
        );
        if (error) throw error;
        if (!data || data.length === 0) { grid.innerHTML = '<p style="text-align:center; color:var(--text-muted);">No projects yet.</p>'; return; }
        
        // HTML FIX: Added <div class="project-image"> and <div class="project-content"> wrappers
        grid.innerHTML = data.map(p => `
            <div class="project-card fade-in in-view" data-category="${(p.category || 'other').toLowerCase()}">
                <div class="project-image" onclick="openLightbox((this.querySelector('img') || {}).src || '')">
                    <img src="${p.image || 'https://images.pexels.com/photos/3184292/pexels-photo-3184292.jpeg?auto=compress&cs=tinysrgb&w=800'}" alt="${p.name}" loading="lazy" onerror="this.src='https://images.pexels.com/photos/3184292/pexels-photo-3184292.jpeg?auto=compress&cs=tinysrgb&w=800'" />
                    <span class="project-badge">${p.category || 'Project'}</span>
                </div>
                <div class="project-content">
                    <h3 class="p-name">${p.name}</h3>
                    <p class="p-desc">${p.description || ''}</p>
                    ${p.url ? `<a href="${p.url}" target="_blank" class="p-link">Visit <i class="fas fa-external-link-alt"></i></a>` : ''}
                </div>
            </div>
        `).join('');
    } catch (err) {
        publicGridFailure(grid, 'projects', 'loadProjectsFromSupabase', err);
    }
};

async function loadAdminProjects() {
    const list = document.getElementById('adminProjectsList');
    if (!list) return;
    list.innerHTML = '<p style="text-align:center;">Loading...</p>';
    const { data, error } = await window.supabaseClient.from('projects').select('*').order('id', { ascending: false });
    if (error) { list.innerHTML = '<p style="color:red;">Error loading.</p>'; return; }
    if (!data || data.length === 0) { list.innerHTML = '<p style="color:var(--text-muted); text-align:center;">No projects yet.</p>'; return; }
    list.innerHTML = data.map(p => `
        <div class="admin-item">
            <div class="item-content">
                <strong>${p.name}</strong>
                <small>${p.category || 'Uncategorized'}</small>
            </div>
            <div class="item-actions">
                <button class="icon-btn edit-btn" onclick="editProject(${p.id})" title="Edit"><i class="fas fa-edit"></i></button>
                <button class="icon-btn delete-btn" onclick="deleteProject(${p.id})" title="Delete"><i class="fas fa-trash"></i></button>
            </div>
        </div>
    `).join('');
}

window.saveProject = async function () {
    const name = document.getElementById('projName').value.trim();
    const description = document.getElementById('projDesc').value.trim();
    const url = document.getElementById('projUrl').value.trim();
    const category = document.getElementById('projCategory').value.trim();
    const imageHidden = document.getElementById('projImageUrl').value;
    const editId = document.getElementById('projEditId').value;
    if (!name) { alert('Project name required.'); return; }
    const payload = { name, description, url, category: (category || 'other').toLowerCase(), image: imageHidden || '' };
    try {
        if (editId) {
            const { error } = await window.supabaseClient.from('projects').update(payload).eq('id', editId);
            if (error) throw error;
            alert('âœ… Project updated!');
        } else {
            const { error } = await window.supabaseClient.from('projects').insert([payload]);
            if (error) throw error;
            alert('âœ… Project saved!');
        }
        resetProjectForm();
        loadAdminProjects(); window.loadProjectsFromSupabase(); window.updateDashboardStats();
    } catch (err) { alert('Error: ' + err.message); }
};

window.resetProjectForm = function () {
    ['projName', 'projDesc', 'projUrl', 'projCategory', 'projImageUrl', 'projEditId'].forEach(id => {
        const el = document.getElementById(id); if (el) el.value = '';
    });
    const prev = document.getElementById('projImagePreview');
    if (prev) { prev.src = ''; prev.style.display = 'none'; }
    const file = document.getElementById('projImageFile'); if (file) file.value = '';
};

window.previewProjectImage = function (event) {
    const file = event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
        const prev = document.getElementById('projImagePreview');
        if (prev) { prev.src = e.target.result; prev.style.display = 'block'; }
        document.getElementById('projImageUrl').value = e.target.result;
    };
    reader.readAsDataURL(file);
};

window.editProject = async function (id) {
    const { data, error } = await window.supabaseClient.from('projects').select('*').eq('id', id).maybeSingle();
    if (error || !data) { alert('Could not load.'); return; }
    document.getElementById('projName').value = data.name || '';
    document.getElementById('projDesc').value = data.description || '';
    document.getElementById('projUrl').value = data.url || '';
    document.getElementById('projCategory').value = data.category || '';
    document.getElementById('projEditId').value = id;
    const prev = document.getElementById('projImagePreview');
    if (prev && data.image) { prev.src = data.image; prev.style.display = 'block'; }
    document.querySelector('#projectsTab .admin-project-form')?.scrollIntoView({ behavior: 'smooth' });
};

window.deleteProject = async function (id) {
    if (!confirm('Delete this project?')) return;
    const { error } = await window.supabaseClient.from('projects').delete().eq('id', id);
    if (error) { alert('Error: ' + error.message); return; }
    alert('âœ… Deleted.');
    loadAdminProjects(); window.loadProjectsFromSupabase(); window.updateDashboardStats();
};

async function loadAdminJobs() {
    const list = document.getElementById('adminJobsList');
    if (!list) return;
    list.innerHTML = '<p style="text-align:center;">Loading...</p>';
    const { data, error } = await window.supabaseClient.from('job_openings').select('*').order('id', { ascending: false });
    if (error) { list.innerHTML = '<p style="color:red;">Error loading.</p>'; return; }
    if (!data || data.length === 0) { list.innerHTML = '<p style="color:var(--text-muted); text-align:center;">No jobs yet.</p>'; return; }
    list.innerHTML = data.map(j => `
        <div class="admin-item">
            <div class="item-content">
                <strong>${j.title}</strong>
                <small>${j.type || ''} â€¢ ${j.location || ''} â€¢ ${j.is_active ? 'Active' : 'Inactive'}</small>
            </div>
            <div class="item-actions">
                <button class="icon-btn edit-btn" onclick="editJob(${j.id})" title="Edit"><i class="fas fa-edit"></i></button>
                <button class="icon-btn delete-btn" onclick="deleteJob(${j.id})" title="Delete"><i class="fas fa-trash"></i></button>
            </div>
        </div>
    `).join('');
}

window.saveJob = async function () {
    const title = document.getElementById('jobTitle').value.trim();
    const type = document.getElementById('jobType').value;
    const location = document.getElementById('jobLocation').value.trim() || 'Remote';
    const editId = document.getElementById('jobEditId').value;
    if (!title) { alert('Job title required.'); return; }
    const payload = { title, type, location, is_active: true };
    try {
        if (editId) {
            const { error } = await window.supabaseClient.from('job_openings').update(payload).eq('id', editId);
            if (error) throw error;
            alert('âœ… Job updated!');
        } else {
            const { error } = await window.supabaseClient.from('job_openings').insert([payload]);
            if (error) throw error;
            alert('âœ… Job added!');
        }
        resetJobForm();
        loadAdminJobs();
    } catch (err) { alert('Error: ' + err.message); }
};

window.resetJobForm = function () {
    ['jobTitle', 'jobEditId'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
    const loc = document.getElementById('jobLocation'); if (loc) loc.value = 'Remote';
};

window.editJob = async function (id) {
    const { data } = await window.supabaseClient.from('job_openings').select('*').eq('id', id).maybeSingle();
    if (!data) return;
    document.getElementById('jobTitle').value = data.title || '';
    document.getElementById('jobType').value = data.type || 'Full-time';
    document.getElementById('jobLocation').value = data.location || 'Remote';
    document.getElementById('jobEditId').value = id;
    document.querySelector('#jobsTab .admin-project-form')?.scrollIntoView({ behavior: 'smooth' });
};

window.deleteJob = async function (id) {
    if (!confirm('Delete this job?')) return;
    const { error } = await window.supabaseClient.from('job_openings').delete().eq('id', id);
    if (error) { alert('Error: ' + error.message); return; }
    alert('âœ… Deleted.');
    loadAdminJobs();
};

async function loadActiveEmployees() {
    const list = document.getElementById('activeEmployeesList');
    if (!list) return;
    list.innerHTML = '<p style="text-align:center;">Loading...</p>';
    
    const { data, error } = await window.supabaseClient
        .from('profiles')
        .select('*, employees(employee_id, specialization), employee_orders(has_new_update)')
        .eq('role', 'employee')
        .eq('status', 'active')
        .order('name');

    if (error) { list.innerHTML = '<p style="color:red;">Error: ' + error.message + '</p>'; return; }
    if (!data || data.length === 0) { list.innerHTML = '<p style="color:var(--text-muted); text-align:center;">No active employees.</p>'; return; }

    const processedData = data.map(emp => {
        const hasPendingOrder = emp.employee_orders && emp.employee_orders.some(order => order.has_new_update === true);
        return { ...emp, has_pending_order: hasPendingOrder };
    });

    list.innerHTML = processedData.map(e => renderEmployeeRow(e, 'active')).join('');
}

async function loadInactiveEmployees() {
    const list = document.getElementById('inactiveEmployeesList');
    if (!list) return;
    list.innerHTML = '<p style="text-align:center;">Loading...</p>';
    const { data, error } = await window.supabaseClient.from('profiles').select('*, employees(employee_id, specialization)').eq('role', 'employee').in('status', ['pending', 'deactivated']).order('name');
    if (error) { list.innerHTML = '<p style="color:red;">Error: ' + error.message + '</p>'; return; }
    if (!data || data.length === 0) { list.innerHTML = '<p style="color:var(--text-muted); text-align:center;">No pending/deactivated employees.</p>'; return; }
    list.innerHTML = data.map(e => renderEmployeeRow(e, e.status)).join('');
}

function renderEmployeeRow(emp, status) {
    const empData = Array.isArray(emp.employees) ? emp.employees[0] : emp.employees;
    const empId = empData?.employee_id || 'N/A';
    const spec = empData?.specialization || 'N/A';

    const badge = status === 'active' ? '<span style="color:var(--success);font-weight:bold;font-size:0.8rem;">ACTIVE</span>'
                : status === 'pending' ? '<span style="color:var(--warning);font-weight:bold;font-size:0.8rem;">PENDING</span>'
                : '<span style="color:var(--danger);font-weight:bold;font-size:0.8rem;">DEACTIVATED</span>';
    const approveBtn = status === 'pending' ? `<button class="btn btn-primary" onclick="approveEmployee('${emp.id}')" style="padding:4px 10px; font-size:0.75rem;"><i class="fas fa-check"></i> Approve</button>` : '';
    const deactivateBtn = status === 'active' ? `<button class="btn btn-outline" onclick="deactivateEmployee('${emp.id}')" style="padding:4px 10px; font-size:0.75rem; color:var(--danger); border-color:var(--danger);"><i class="fas fa-ban"></i> Deactivate</button>` : '';
    const activateBtn = status === 'deactivated' ? `<button class="btn btn-primary" onclick="activateEmployee('${emp.id}')" style="padding:4px 10px; font-size:0.75rem; background:var(--success); border-color:var(--success);"><i class="fas fa-check"></i> Activate</button>` : '';
    
    const ordersBlinkClass = emp.has_pending_order ? 'btn-pulse-green' : '';
    const ordersBtn = `<button class="btn btn-outline ${ordersBlinkClass}" onclick="viewEmployeeOrders('${emp.id}')" style="padding:4px 10px; font-size:0.75rem;"><i class="fas fa-shopping-cart"></i> Orders</button>`;

    const chatBtn = `<button class="btn btn-outline btn-pulse-multi" onclick="openLatestAdminChat('${emp.id}')" style="padding:4px 10px; font-size:0.75rem; margin-left:8px;"><i class="fas fa-comments"></i> Chat</button>`;

    return `
        <div class="admin-item" style="flex-wrap:wrap; gap:10px;">
            <div class="item-content" style="flex:1; cursor:pointer; display:flex; justify-content:space-between; align-items:center;" onclick="viewEmployeeDetails('${emp.id}')">
                <div>
                    <strong>${emp.name || 'Unnamed'} ${badge}</strong>
                    <small style="display:block;">Emp ID: ${empId} | ${spec}</small>
                    <small>${emp.email || ''}</small>
                </div>
                ${chatBtn}
            </div>
            <div class="item-actions" style="display:flex; gap:6px; flex-wrap:wrap;">
                <button class="btn btn-outline" onclick="viewEmployeeDetails('${emp.id}')" style="padding:4px 10px; font-size:0.75rem;"><i class="fas fa-eye"></i> View</button>
                ${ordersBtn}
                ${approveBtn}${deactivateBtn}${activateBtn}
                <button class="btn btn-outline" onclick="deleteEmployee('${emp.id}')" style="padding:4px 10px; font-size:0.75rem; color:var(--danger); border-color:var(--danger);"><i class="fas fa-trash"></i></button>
            </div>
        </div>
    `;
}

window.openLatestAdminChat = async function (empId) {
    try {
        const { data } = await window.supabaseClient.from('employee_orders').select('id').eq('employee_id', empId).order('id', { ascending: false }).limit(1).maybeSingle();
        if (data && data.id) {
            openAdminChat(data.id);
        } else {
            alert('This employee has no orders yet. Chat is only available for existing orders.');
        }
    } catch (err) {
        console.error(err);
        alert('Error opening chat: ' + err.message);
    }
};

window.viewEmployeeDetails = async function (empId) {
    if (typeof openPageModal === 'function') openPageModal('employeeDetailPage');
    const nameEl = document.getElementById('empDetailName');
    if (nameEl) nameEl.textContent = 'Loading...';
    const fill = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val || 'N/A'; };
    ['detEmpId', 'detEmpName', 'detEmpFather', 'detEmpMother', 'detEmpCnic', 'detEmpSpec',
     'detEmpPhone1', 'detEmpPhone2', 'detEmpAddress'].forEach(id => fill(id, '...'));

    try {
        const timeout = new Promise((_, rej) => setTimeout(() => rej(new Error('Timeout - RLS/query issue.')), 8000));
        const query = Promise.all([
            window.supabaseClient.from('profiles').select('*').eq('id', empId).maybeSingle(),
            window.supabaseClient.from('employees').select('*').eq('id', empId).maybeSingle()
        ]);
        const [profileRes, empRes] = await Promise.race([query, timeout]);

        const profile = profileRes.data;
        const emp = empRes.data;

        if (!profile) {
            if (nameEl) nameEl.textContent = 'Not Found';
            alert('Employee profile not found.');
            return;
        }
        if (nameEl) nameEl.textContent = profile.name || 'Employee';
        fill('detEmpId', emp?.employee_id);
        fill('detEmpName', profile.name);
        fill('detEmpFather', emp?.father_name);
        fill('detEmpMother', emp?.mother_name);
        fill('detEmpCnic', emp?.cnic);
        fill('detEmpSpec', emp?.specialization);
        fill('detEmpPhone1', emp?.phone1);
        fill('detEmpPhone2', emp?.phone2);
        fill('detEmpAddress', emp?.address);

        switchEmpDetailTab('info');
        loadDetEmpOrders(empId);
    } catch (err) {
        console.error('viewEmployeeDetails error:', err);
        if (nameEl) nameEl.textContent = 'Error';
        alert('Could not load details: ' + err.message);
    }
};

async function loadDetEmpOrders(empId) {
    const list = document.getElementById('detEmpOrdersList');
    if (!list) return;
    list.innerHTML = '<p style="text-align:center;">Loading orders...</p>';
    const { data, error } = await window.supabaseClient.from('employee_orders').select('*').eq('employee_id', empId).order('id', { ascending: false });
    if (error) { list.innerHTML = '<p style="color:red;">Error.</p>'; return; }
    if (!data || data.length === 0) { list.innerHTML = '<p style="color:var(--text-muted); text-align:center;">No orders for this employee.</p>'; return; }

    list.innerHTML = data.map(o => {
        let acceptedPriceHtml = '';
        if (o.status === 'accepted' || o.status === 'price_set' || o.status === 'completed') {
            const finalPrice = o.admin_final_price || o.employee_offered_price;
            acceptedPriceHtml = `<div style="margin-top:10px; font-size:1rem; color:var(--accent); font-weight:bold;"><i class="fas fa-check-circle"></i> Accepted Price: ${finalPrice} PKR</div>`;
        }

        return `
        <div class="admin-item" style="flex-direction:column; align-items:stretch; border-left-color:var(--accent-gold); margin-bottom:15px;">
            <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:10px;">
                <div>
                    <strong>${o.client_name} <span style="color:var(--accent-gold);font-size:0.8rem;">(${o.order_id})</span></strong>
                    <small style="display:block;"><i class="fas fa-building"></i> ${o.company_name || 'N/A'} | <i class="fas fa-phone"></i> ${o.client_phone || 'N/A'}</small>
                    <small style="display:block;"><i class="fas fa-map-marker-alt"></i> ${o.address || 'N/A'}</small>
                    <div style="margin-top:8px; font-size:0.85rem; color:var(--text-secondary);">
                        <strong>Req:</strong> ${o.client_requirement}<br>
                        <strong>Nature:</strong> ${o.website_nature}
                    </div>
                </div>
                <div style="text-align:right;">
                    <span style="background:var(--bg-primary); padding:4px 10px; border-radius:4px; font-size:0.8rem; font-weight:bold; text-transform:uppercase; color:var(--accent-gold);">${o.status.replace('_', ' ')}</span>
                    <div style="margin-top:8px; font-size:0.85rem;">
                        <strong>Budget:</strong> ${o.client_budget} PKR<br>
                        <strong>Offer:</strong> ${o.employee_offered_price} PKR
                    </div>
                </div>
            </div>
            ${acceptedPriceHtml}
        </div>
        `;
    }).join('');
}

window.approveEmployee = async function (empId) {
    const { error } = await window.supabaseClient.from('profiles').update({ status: 'active' }).eq('id', empId);
    if (error) { alert('Error: ' + error.message); return; }
    alert('âœ… Employee approved.');
    loadActiveEmployees(); loadInactiveEmployees();
};

window.deactivateEmployee = async function (empId) {
    if (!confirm('Deactivate this employee?')) return;
    const { error } = await window.supabaseClient.from('profiles').update({ status: 'deactivated' }).eq('id', empId);
    if (error) { alert('Error: ' + error.message); return; }
    alert('âœ… Deactivated.');
    loadActiveEmployees(); loadInactiveEmployees();
};

window.activateEmployee = async function (empId) {
    const { error } = await window.supabaseClient.from('profiles').update({ status: 'active' }).eq('id', empId);
    if (error) { alert('Error: ' + error.message); return; }
    alert('âœ… Activated.');
    loadActiveEmployees(); loadInactiveEmployees();
};

window.deleteEmployee = async function (empId) {
    if (!confirm('Delete this employee? (Profile + Employee record will be removed; auth user may remain)')) return;
    await window.supabaseClient.from('employees').delete().eq('id', empId);
    const { error } = await window.supabaseClient.from('profiles').delete().eq('id', empId);
    if (error) { alert('Error: ' + error.message); return; }
    alert('âœ… Deleted.');
    loadActiveEmployees(); loadInactiveEmployees();
};

window.viewEmployeeOrders = async function (empId) {
    if (typeof openPageModal === 'function') openPageModal('adminManageOrdersPage');
    const nameEl = document.getElementById('adminOrderEmpName');
    const list = document.getElementById('adminOrdersList');
    if (nameEl) nameEl.textContent = 'Loading...';
    if (list) list.innerHTML = '<p style="text-align:center;">Loading orders...</p>';

    try {
        const { data: profile } = await window.supabaseClient.from('profiles').select('name').eq('id', empId).maybeSingle();
        if (nameEl) nameEl.textContent = profile?.name || 'Employee';

        const { data, error } = await window.supabaseClient.from('employee_orders').select('*').eq('employee_id', empId).order('id', { ascending: false });
        if (error) throw error;
        if (!list) return;
        if (!data || data.length === 0) { list.innerHTML = '<p style="color:var(--text-muted); text-align:center;">No orders yet.</p>'; return; }

        list.innerHTML = data.map(o => renderAdminOrderCard(o)).join('');
        
        await window.supabaseClient.from('employee_orders').update({ has_new_update: false }).eq('employee_id', empId).eq('has_new_update', true);
        if (typeof checkNavbarNotifications === 'function') checkNavbarNotifications();
        loadActiveEmployees(); // Refresh to remove blink
    } catch (err) {
        console.error(err);
        if (list) list.innerHTML = '<p style="color:red;">Error: ' + err.message + '</p>';
    }
};

function renderAdminOrderCard(o) {
    const statusColors = {
        pending_review: 'var(--warning)', price_set: 'var(--accent)', accepted: '#7c3aed',
        rejected: 'var(--danger)', completed: 'var(--success)'
    };
    const color = statusColors[o.status] || 'var(--text-muted)';

    const chatBlinkClass = o.admin_chat_unread ? 'btn-pulse-green' : '';
    const chatBtn = `<button class="btn btn-outline ${chatBlinkClass}" onclick="openAdminChat(${o.id})" style="padding:4px 10px; font-size:0.75rem;"><i class="fas fa-comments"></i> Chat</button>`;

    let actions = '';
    if (o.status === 'pending_review') {
        actions = `
            <div style="margin-top:12px; display:flex; gap:8px; flex-wrap:wrap;">
                <input type="number" id="priceInput_${o.id}" placeholder="Set final price" value="${o.admin_final_price || ''}" style="padding:6px 10px; border-radius:6px; border:1px solid var(--border-subtle); background:var(--bg-primary); color:var(--text-primary); width:150px;" />
                <button class="btn btn-primary" onclick="setOrderPrice(${o.id})" style="padding:6px 14px; font-size:0.8rem;"><i class="fas fa-tag"></i> Set Price</button>
            </div>`;
    } else if (o.status === 'accepted') {
        actions = `<div style="margin-top:12px;"><button class="btn btn-primary" onclick="completeOrder(${o.id})" style="padding:6px 14px; font-size:0.8rem; background:var(--success); border-color:var(--success);"><i class="fas fa-check-double"></i> Mark Completed</button></div>`;
    } else if (o.status === 'completed' && o.payment_status === 'paid') {
        actions = `<div style="margin-top:12px; color:var(--success); font-weight:bold;">âœ… Payment received & verified.</div>`;
    } else if (o.status === 'completed' && o.payment_status !== 'paid') {
        actions = `<div style="margin-top:12px; color:var(--warning);">Waiting for employee to confirm payment.</div>`;
    }

    return `
        <div class="admin-item" style="flex-direction:column; align-items:stretch; border-left-color:${color}; margin-bottom:15px;">
            <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:10px;">
                <div>
                    <strong>${o.client_name} <span style="color:var(--accent-gold);font-size:0.8rem;">(${o.order_id})</span></strong>
                    <small style="display:block;">${o.company_name || 'N/A'} | ${o.client_phone || 'N/A'}</small>
                    <small style="display:block;">${o.address || 'N/A'}</small>
                    <div style="margin-top:8px; font-size:0.85rem; color:var(--text-secondary);">
                        <strong>Req:</strong> ${o.client_requirement}<br>
                        <strong>Nature:</strong> ${o.website_nature}
                    </div>
                </div>
                <div style="text-align:right;">
                    <span style="background:var(--bg-primary); padding:4px 10px; border-radius:4px; font-size:0.8rem; font-weight:bold; text-transform:uppercase; color:${color};">${o.status.replace('_', ' ')}</span>
                    <div style="margin-top:8px; font-size:0.85rem;">
                        <strong>Budget:</strong> ${o.client_budget} PKR<br>
                        <strong>Offer:</strong> ${o.employee_offered_price} PKR<br>
                        ${o.admin_final_price ? `<strong>Final:</strong> ${o.admin_final_price} PKR` : ''}
                    </div>
                </div>
            </div>
            ${actions}
            <div style="margin-top:12px; display:flex; gap:8px; flex-wrap:wrap;">${chatBtn}</div>
        </div>
    `;
}

window.setOrderPrice = async function (orderId) {
    const input = document.getElementById(`priceInput_${orderId}`);
    const price = parseFloat(input?.value);
    if (!price || price <= 0) { alert('Enter a valid price.'); return; }
    const { error } = await window.supabaseClient.from('employee_orders').update({
        admin_final_price: price, status: 'price_set', has_new_update: true
    }).eq('id', orderId);
    if (error) { alert('Error: ' + error.message); return; }
    alert('âœ… Price set. Employee will be notified.');
    refreshOrdersView();
};

window.completeOrder = async function (orderId) {
    if (!confirm('Mark this order as completed?')) return;
    const { error } = await window.supabaseClient.from('employee_orders').update({
        status: 'completed', has_new_update: true
    }).eq('id', orderId);
    if (error) { alert('Error: ' + error.message); return; }
    alert('âœ… Order completed.');
    refreshOrdersView();
};

async function refreshOrdersView() {
    const adminOrdersPage = document.getElementById('adminManageOrdersPage');
    const empDetailPage = document.getElementById('employeeDetailPage');
    if (adminOrdersPage && adminOrdersPage.style.display === 'block') {
        const empName = document.getElementById('adminOrderEmpName')?.textContent || '';
        if (empName && empName !== 'Loading...') {
            const { data: profile } = await window.supabaseClient.from('profiles').select('id').eq('name', empName).maybeSingle();
            if (profile) viewEmployeeOrders(profile.id);
        }
    }
    if (typeof checkNavbarNotifications === 'function') checkNavbarNotifications();
}

window.openAdminChat = async function (orderId) {
    window.currentChatOrderId = orderId;
    try { currentChatOrderId = orderId; } catch (e) {}

    const disp = document.getElementById('chatOrderIdDisplay');
    if (disp) disp.textContent = `Order ID: ${orderId}`;
    const input = document.getElementById('chatInput');
    if (input) input.value = '';
    if (typeof openPageModal === 'function') openPageModal('chatModal');

    const chatArea = document.getElementById('chatMessagesArea');
    if (!chatArea) return;
    chatArea.innerHTML = '<p style="text-align:center;">Loading messages...</p>';

    const { data, error } = await window.supabaseClient.from('chat_messages')
        .select('*, profiles(name)').eq('order_id', orderId).order('created_at', { ascending: true });

    if (error) { chatArea.innerHTML = '<p style="color:red;">Error: ' + error.message + '</p>'; return; }

    chatArea.innerHTML = '';
    if (!data || data.length === 0) {
        chatArea.innerHTML = '<p style="text-align:center; color:var(--text-muted);">No messages yet.</p>';
    } else {
        data.forEach(msg => {
            const isAdmin = msg.sender_role === 'admin';
            const bubbleBg = isAdmin ? 'var(--accent-gold)' : 'var(--bg-card)';
            const bubbleColor = isAdmin ? 'var(--bg-primary)' : 'var(--text-primary)';
            const alignment = isAdmin ? 'flex-end' : 'flex-start';
            chatArea.innerHTML += `
                <div style="max-width:80%; align-self:${alignment}; padding:10px 15px; border-radius:12px; font-size:0.9rem; background:${bubbleBg}; color:${bubbleColor}; margin-bottom:8px;">
                    <strong style="display:block; font-size:0.75rem; margin-bottom:3px; opacity:0.8;">${msg.profiles?.name || 'User'} (${msg.sender_role})</strong>
                    ${msg.message}
                </div>
            `;
        });
    }
    chatArea.scrollTop = chatArea.scrollHeight;

    await window.supabaseClient.from('employee_orders').update({ admin_chat_unread: false }).eq('id', orderId);
    if (typeof checkNavbarNotifications === 'function') checkNavbarNotifications();

    setTimeout(() => {
        const btn = document.querySelector(`button[onclick*="openAdminChat(${orderId})"]`);
        if (btn) btn.classList.remove('btn-pulse-green');
    }, 100);
};

window.sendChatMessage = async function () {
    const input = document.getElementById('chatInput');
    if (!input) return;
    const msg = input.value.trim();
    if (!msg) return;

    const isAdmin = typeof currentUser !== 'undefined' && currentUser && currentUser.role === 'admin';
    const role = isAdmin ? 'admin' : 'employee';
    const orderId = (typeof currentChatOrderId !== 'undefined' && currentChatOrderId) || window.currentChatOrderId;

    if (!orderId) { alert('No order selected.'); return; }

    input.value = '';
    try {
        const { error } = await window.supabaseClient.from('chat_messages').insert([{
            order_id: orderId,
            sender_id: currentUser.id,
            sender_role: role,
            message: msg
        }]);
        if (error) throw error;

        if (isAdmin) {
            await window.supabaseClient.from('employee_orders').update({ employee_chat_unread: true }).eq('id', orderId);
            openAdminChat(orderId);
        } else {
            await window.supabaseClient.from('employee_orders').update({ admin_chat_unread: true }).eq('id', orderId);
            if (typeof openEmployeeChat === 'function') openEmployeeChat(orderId);
        }
    } catch (err) { alert('Error sending: ' + err.message); }
};

async function loadMessages(filterFrom, filterTo) {
    const list = document.getElementById('inquiryList');
    if (!list) return;
    list.innerHTML = '<p style="text-align:center;">Loading...</p>';
    let query = window.supabaseClient.from('messages').select('*').order('id', { ascending: false });
    const { data, error } = await query;
    if (error) { list.innerHTML = '<p style="color:red;">Error.</p>'; return; }

    let rows = data || [];
    if (filterFrom) rows = rows.filter(m => new Date(m.date) >= new Date(filterFrom));
    if (filterTo) rows = rows.filter(m => new Date(m.date) <= new Date(filterTo + 'T23:59:59'));

    if (rows.length === 0) { list.innerHTML = '<p style="color:var(--text-muted); text-align:center;">No messages.</p>'; return; }
    list.innerHTML = rows.map(m => `
        <div class="admin-item">
            <div class="item-content">
                <strong>${m.name} <small style="color:var(--text-muted);">(${m.email})</small></strong>
                <small>${m.phone || 'No phone'} â€¢ ${m.date || ''}</small>
                <p style="margin-top:8px; font-size:0.9rem;">${m.message}</p>
            </div>
            <div class="item-actions">
                <button class="icon-btn delete-btn" onclick="deleteMessage(${m.id})" title="Delete"><i class="fas fa-trash"></i></button>
            </div>
        </div>
    `).join('');
}

window.filterMessages = function () {
    const from = document.getElementById('msgFrom')?.value;
    const to = document.getElementById('msgTo')?.value;
    loadMessages(from, to);
};
window.resetMessageFilter = function () {
    const f = document.getElementById('msgFrom'); if (f) f.value = '';
    const t = document.getElementById('msgTo'); if (t) t.value = '';
    loadMessages();
};
window.deleteMessage = async function (id) {
    if (!confirm('Delete message?')) return;
    const { error } = await window.supabaseClient.from('messages').delete().eq('id', id);
    if (error) { alert('Error: ' + error.message); return; }
    loadMessages(); window.updateDashboardStats();
};

/* ============================================================
   CLIENT MANAGEMENT (admin -> Clients)
   ------------------------------------------------------------
   Two registers live in the same tab:
     registered  public.profiles where role = 'client'
     guests      public.messages (the public Contact form, which never
                 signs anyone in) + any public.inquiries row without a
                 user_id (visitors who never created an account)

   A client name opens #clientDetailPage. That page reads the same
   public.profiles row the client dashboard writes, so an edit saved
   by the client is visible here without any copy step; a localStorage
   mirror + event only saves the round trip while the page is open.
   ============================================================ */

const CLIENTS_MIGRATION = 'supabase/migrations/20261216_client_registry_ids.sql';

let adminClientsCache = [];          // registered clients (profiles.role = 'client')
let adminGuestInquiryCache = [];     // contact-form messages + inquiries with no account
let adminClientEmailMap = {};        // lowercased email -> NN-CL-### (guest/registered overlap)
let clientAdminView = 'registered';  // 'registered' | 'guests'
let currentClientDetailId = null;
let clientSearchTerm = '';
let guestSearchTerm = '';

// "NN-CL-001" ids. The database assigns them (public.profiles.client_reg_id);
// the derived fallback keeps this screen working on a project that has not run
// the migration yet, numbering clients oldest-first so the value stays stable.
function clientRegIdMap(rows) {
    const list = Array.isArray(rows) ? rows.slice() : [];
    list.sort(function (a, b) {
        const ta = a && a.created_at ? new Date(a.created_at).getTime() : 0;
        const tb = b && b.created_at ? new Date(b.created_at).getTime() : 0;
        if (ta !== tb) return ta - tb;
        return String(a && a.id).localeCompare(String(b && b.id));
    });
    const map = {};
    list.forEach(function (row, index) {
        if (!row || !row.id) return;
        map[row.id] = row.client_reg_id || ('NN-CL-' + String(index + 1).padStart(3, '0'));
    });
    return map;
}

// Guests are the visitors with no account. Two real sources write those rows:
//   - public.messages  - the public Contact form, which never signs anyone in
//                        (js/main.js posts to it) and has no user_id column;
//   - public.inquiries - the CRM flow, which normally requires a session, so a
//                        row without user_id is a legacy guest row.
// Both are normalised to one shape so the register renders a single table.
function normalizeGuestInquiry(row, source) {
    const isMessage = source === 'message';
    const repliedAt = row.replied_at || '';
    return {
        key: (isMessage ? 'message:' : 'inquiry:') + String(row.id),
        // The two sources live in different tables, so the row keeps its origin
        // and primary key: the reply flow has to write back to the right one.
        source: isMessage ? 'message' : 'inquiry',
        rowId: row.id,
        name: row.name || '',
        email: row.email || '',
        phone: row.phone || '',
        interest: isMessage ? 'Contact form' : (row.service || row.service_name || ''),
        message: row.message || '',
        // Contact-form rows have no CRM workflow, so they carry their own
        // new/replied flag (see 20261220_guest_inquiry_replies.sql). A legacy
        // inquiry without replied_at is simply answered-or-not, too.
        status: isMessage ? (row.status || 'new') : (row.status || 'pending'),
        replied_at: repliedAt,
        created_at: row.created_at || row.date || ''
    };
}

// One badge for both sources: the CRM workflow labels ("Pending", "In
// Discussion") are internal, while a guest only ever needs to know whether an
// answer went out. Anything already answered in the CRM counts as replied.
function guestIsReplied(row) {
    if (!row) return false;
    if (row.replied_at) return true;
    const status = String(row.status || '').toLowerCase();
    return status === 'replied' || status === 'in_discussion' || status === 'deal_done';
}

function guestStatusPill(row) {
    return guestIsReplied(row)
        ? '<span class="admin-status-pill replied"><i class="fas fa-reply"></i> Replied</span>'
        : '<span class="admin-status-pill new"><i class="fas fa-circle"></i> New</span>';
}

function guestInquiryTime(row) {
    const value = row && row.created_at ? row.created_at : '';
    const stamp = new Date(value).getTime();
    return isNaN(stamp) ? 0 : stamp;
}

async function loadClients() {
    const wrap = document.getElementById('clientsTableWrap');
    const guestWrap = document.getElementById('clientsGuestsWrap');
    if (!wrap && !guestWrap) return;

    if (wrap) wrap.innerHTML = crmTableMessage('Loading registered users...');
    if (guestWrap) guestWrap.innerHTML = crmTableMessage('Loading guest inquiries...');

    const [profilesRes, inquiriesRes, messagesRes] = await Promise.all([
        window.supabaseClient.from('profiles').select('*').eq('role', 'client').order('created_at', { ascending: false }),
        window.supabaseClient.from('inquiries').select('*').order('created_at', { ascending: false }),
        // Ordered by id, not created_at: rows written before that column
        // existed would sort as NULL and jump to the top.
        window.supabaseClient.from('messages').select('*').order('id', { ascending: false })
    ]);

    if (profilesRes.error) {
        if (wrap) {
            wrap.innerHTML = crmTableMessage(
                escapeAdminHtml(profilesRes.error.message || 'Could not load registered users.')
                + '<br><small>If the registry column is missing, run ' + escapeAdminHtml(CLIENTS_MIGRATION) + ' in the Supabase SQL Editor.</small>',
                true
            );
        }
    } else {
        adminClientsCache = profilesRes.data || [];
        // A guest that later signed up shows up in both registers; remember the
        // registry id so the guest row can say "already registered".
        const regIds = clientRegIdMap(adminClientsCache);
        adminClientEmailMap = {};
        adminClientsCache.forEach(function (row) {
            const key = String(row.email || '').trim().toLowerCase();
            if (key) adminClientEmailMap[key] = regIds[row.id] || '';
        });
        renderRegisteredClients();
    }

    if (!guestWrap) return;

    // One merged, newest-first register. A source that failed is reported
    // without hiding the rows the other source did return.
    const guests = [];
    const guestErrors = [];

    if (inquiriesRes.error) {
        guestErrors.push('inquiries - ' + escapeAdminHtml(inquiriesRes.error.message || 'could not be read'));
    } else {
        (inquiriesRes.data || []).forEach(function (row) {
            if (!row.user_id) guests.push(normalizeGuestInquiry(row, 'inquiry'));
        });
    }

    if (messagesRes.error) {
        guestErrors.push('messages - ' + escapeAdminHtml(messagesRes.error.message || 'could not be read'));
    } else {
        (messagesRes.data || []).forEach(function (row) {
            guests.push(normalizeGuestInquiry(row, 'message'));
        });
    }

    adminGuestInquiryCache = guests.sort(function (a, b) {
        return guestInquiryTime(b) - guestInquiryTime(a);
    });

    renderGuestInquiries();

    if (guestErrors.length && guestWrap) {
        guestWrap.insertAdjacentHTML('beforeend', crmTableMessage(
            'Some guest sources could not be read: ' + guestErrors.join('; ')
            + (messagesRes.error ? '<br><small>Run ' + escapeAdminHtml(INQUIRIES_MIGRATION) + ' in the Supabase SQL Editor if the CRM tables are missing.</small>' : ''),
            true
        ));
    }
}
window.loadClients = loadClients;

function renderRegisteredClients() {
    const wrap = document.getElementById('clientsTableWrap');
    if (!wrap) return;

    const term = clientSearchTerm.trim().toLowerCase();
    const regIds = clientRegIdMap(adminClientsCache);
    const rows = adminClientsCache.filter(function (row) {
        if (!term) return true;
        const haystack = [row.name, row.email, row.phone, row.city, row.business, row.biz_type, regIds[row.id]]
            .join(' ').toLowerCase();
        return haystack.indexOf(term) !== -1;
    });

    if (!adminClientsCache.length) {
        wrap.innerHTML = crmTableMessage('No registered clients yet. Accounts created through the Sign Up form appear here.');
        return;
    }
    if (!rows.length) {
        wrap.innerHTML = crmTableMessage('No client matches "' + escapeAdminHtml(clientSearchTerm) + '".');
        return;
    }

    wrap.innerHTML = `
        <table class="admin-table">
            <thead>
                <tr>
                    <th>Client ID</th>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Registered</th>
                    <th style="text-align:right;">Actions</th>
                </tr>
            </thead>
            <tbody>
                ${rows.map(function (row) {
                    const id = escapeAdminHtml(row.id);
                    const regId = regIds[row.id] || 'NN-CL-000';
                    const business = row.business
                        ? `<span class="client-table-note">${escapeAdminHtml(row.business)}</span>`
                        : '';
                    return `
                    <tr>
                        <td><span class="client-reg-id">${escapeAdminHtml(regId)}</span></td>
                        <td>
                            <button type="button" class="client-name-btn" onclick="openClientDetail('${id}')">${escapeAdminHtml(row.name || 'Unnamed client')}</button>
                            ${business}
                        </td>
                        <td class="cell-muted">${escapeAdminHtml(row.email || 'No email')}</td>
                        <td class="cell-muted">${crmDate(row.created_at)}</td>
                        <td>
                            <div class="cell-actions">
                                <button type="button" class="btn btn-outline btn-sm" onclick="openClientDetail('${id}')"><i class="fas fa-eye"></i> Open</button>
                            </div>
                        </td>
                    </tr>`;
                }).join('')}
            </tbody>
        </table>`;
}

function renderGuestInquiries() {
    const wrap = document.getElementById('clientsGuestsWrap');
    if (!wrap) return;

    if (!adminGuestInquiryCache.length) {
        wrap.innerHTML = crmTableMessage('No guest inquiries yet. Messages sent through the public contact form by visitors without an account land here, together with any client inquiry that has no account attached.');
        return;
    }

    const term = guestSearchTerm;
    const rows = term
        ? adminGuestInquiryCache.filter(function (row) {
            return [row.name, row.email, row.phone, row.interest, row.message]
                .join(' ').toLowerCase().indexOf(term) !== -1;
        })
        : adminGuestInquiryCache;

    if (!rows.length) {
        wrap.innerHTML = crmTableMessage('No guest inquiry matches "' + escapeAdminHtml(term) + '".');
        return;
    }

    wrap.innerHTML = `
        <table class="admin-table">
            <thead>
                <tr>
                    <th>Guest</th>
                    <th>Email</th>
                    <th>Phone</th>
                    <th>Interest</th>
                    <th>Date</th>
                    <th>Status</th>
                </tr>
            </thead>
            <tbody>
                ${rows.map(function (row) {
                    const message = row.message
                        ? `<span class="cell-message">${escapeAdminHtml(row.message)}</span>`
                        : '<span class="cell-muted">No message</span>';
                    const knownId = adminClientEmailMap[String(row.email || '').trim().toLowerCase()];
                    const registeredNote = knownId
                        ? `<span class="client-table-note">Already registered as ${escapeAdminHtml(knownId)}</span>`
                        : '';
                    // The whole row opens the detail + reply dialog, so the row
                    // itself has to behave like a button for mouse and keyboard.
                    return `
                    <tr class="crm-click-row" data-guest-key="${escapeAdminHtml(row.key)}" role="button" tabindex="0"
                        aria-label="Open the inquiry from ${escapeAdminHtml(row.name || 'a guest')}"
                        onclick="openGuestInquiry(this.dataset.guestKey)"
                        onkeydown="handleGuestRowKey(event, this)">
                        <td>
                            <span class="cell-title">${escapeAdminHtml(row.name || 'Guest visitor')}</span>
                            ${registeredNote}
                            ${message}
                        </td>
                        <td class="cell-muted">${escapeAdminHtml(row.email || 'No email')}</td>
                        <td class="cell-muted">${escapeAdminHtml(row.phone || 'Not provided')}</td>
                        <td class="cell-muted">${escapeAdminHtml(row.interest || 'General enquiry')}</td>
                        <td class="cell-muted">${crmDate(row.created_at)}</td>
                        <td>
                            <span class="crm-row-end">
                                ${guestStatusPill(row)}
                                <i class="fas fa-chevron-right crm-row-chevron" aria-hidden="true"></i>
                            </span>
                        </td>
                    </tr>`;
                }).join('')}
            </tbody>
        </table>`;
}

window.filterRegisteredClients = function () {
    const input = document.getElementById('clientSearchInput');
    clientSearchTerm = input ? input.value : '';
    renderRegisteredClients();
};

window.filterGuestInquiries = function () {
    const input = document.getElementById('guestSearchInput');
    guestSearchTerm = (input ? input.value : '').trim().toLowerCase();
    renderGuestInquiries();
};

/* ---------- Guest inquiry detail + reply ---------- */

// Key of the inquiry currently shown in the dialog. Kept as a key (not the row
// itself) so a background refresh of the register cannot leave the dialog
// pointing at a detached object.
let guestInquiryOpenKey = '';

function guestInquiryByKey(key) {
    const wanted = String(key || '');
    if (!wanted) return null;
    for (let i = 0; i < adminGuestInquiryCache.length; i += 1) {
        if (adminGuestInquiryCache[i].key === wanted) return adminGuestInquiryCache[i];
    }
    return null;
}

// Enter and Space open the row, exactly like the click. Called from the inline
// onkeydown of the row in renderGuestInquiries().
window.handleGuestRowKey = function (event, row) {
    if (!event || !row) return;
    if (event.key !== 'Enter' && event.key !== ' ' && event.key !== 'Spacebar') return;
    event.preventDefault();
    window.openGuestInquiry(row.dataset ? row.dataset.guestKey : '');
};

function guestInquiryFact(icon, label, value) {
    return '<span><i class="fas ' + icon + '"></i> <strong>' + escapeAdminHtml(label) + '</strong> '
        + escapeAdminHtml(value || '—') + '</span>';
}

window.openGuestInquiry = function (key) {
    const row = guestInquiryByKey(key);
    if (!row) {
        if (typeof nxToast === 'function') nxToast('That inquiry is no longer in the list. Press Refresh.', 'error');
        return;
    }

    guestInquiryOpenKey = row.key;
    const modal = document.getElementById('guestInquiryModal');
    if (!modal) return;

    const nameEl = document.getElementById('guestInquiryName');
    if (nameEl) nameEl.textContent = row.name || 'Guest visitor';

    const emailEl = document.getElementById('guestInquiryEmail');
    if (emailEl) emailEl.textContent = row.email || 'No e-mail address was given';

    const badge = document.getElementById('guestInquiryBadge');
    if (badge) badge.innerHTML = guestStatusPill(row);

    const facts = document.getElementById('guestInquiryFacts');
    if (facts) {
        const knownId = adminClientEmailMap[String(row.email || '').trim().toLowerCase()];
        facts.innerHTML = [
            guestInquiryFact('fa-at', 'Email:', row.email || 'not provided'),
            guestInquiryFact('fa-phone', 'Phone:', row.phone || 'not provided'),
            guestInquiryFact('fa-tag', 'Interest:', row.interest || 'General enquiry'),
            guestInquiryFact('fa-calendar-day', 'Received:', crmDate(row.created_at) || 'unknown'),
            guestInquiryFact('fa-database', 'Source:', row.source === 'message' ? 'Contact form' : 'Client inquiry'),
            knownId ? guestInquiryFact('fa-id-badge', 'Account:', 'already registered as ' + knownId) : ''
        ].join('');
    }

    const messageEl = document.getElementById('guestInquiryMessage');
    if (messageEl) {
        messageEl.textContent = row.message || 'This visitor did not write a message, only the contact details.';
    }

    fillGuestReplyDraft(row);
    setAuthStatus('guestReplyStatusMsg', 'info',
        guestIsReplied(row)
            ? 'This inquiry is already marked as replied. Writing again keeps the badge on <strong>Replied</strong>.'
            : 'Write the answer below, then open it in your mail app. The badge switches to <strong>Replied</strong> as soon as you do.');

    if (typeof openPageModal === 'function') openPageModal('guestInquiryModal');
    else modal.style.display = 'block';
};

window.closeGuestInquiry = function () {
    guestInquiryOpenKey = '';
    const modal = document.getElementById('guestInquiryModal');
    if (typeof closePageModal === 'function') closePageModal('guestInquiryModal');
    else if (modal) modal.style.display = 'none';
};

// Pre-fills the reply form from the inquiry itself, so the admin only has to
// add the actual answer.
function fillGuestReplyDraft(row) {
    const firstName = String(row.name || 'there').trim().split(/\s+/)[0] || 'there';
    const service = row.interest || 'your inquiry';

    const subject = document.getElementById('guestReplySubject');
    if (subject) subject.value = 'Re: ' + service + ' — Nexify Nova';

    const body = document.getElementById('guestReplyBody');
    if (body) {
        const quoted = String(row.message || '').trim();
        body.value = 'Hi ' + firstName + ',\n\n'
            + 'Thank you for contacting Nexify Nova about ' + service + '.\n\n'
            + (quoted
                ? 'You wrote:\n> ' + quoted.split('\n').join('\n> ') + '\n\n'
                : '')
            + 'Here is the answer to your question:\n\n'
            + '\n\nBest regards,\nNexify Nova Team\n';
    }
}


// mailto: link builder. Only the subject and the body are encoded; the address
// itself is stripped of every character that could inject a second recipient or
// a header into the link.
function guestReplyMailto(email, subject, body) {
    const address = String(email || '').trim().replace(/[\s,;<>"'()]/g, '');
    if (!address) return '';
    return 'mailto:' + address
        + '?subject=' + encodeURIComponent(subject || '')
        + '&body=' + encodeURIComponent(body || '');
}

// Writes the answered flag back to the table the row came from. PostgREST
// answers "200 OK" with zero rows when RLS filters a write, so an empty result
// is reported as a failure instead of pretending the badge changed.
async function writeGuestInquiryStatus(row, replied) {
    const stamp = replied ? new Date().toISOString() : null;

    if (row.source === 'message') {
        const res = await window.supabaseClient
            .from('messages')
            .update({ status: replied ? 'replied' : 'new', replied_at: stamp })
            .eq('id', row.rowId)
            .select('id, status, replied_at');
        if (res.error) return res.error;
        if (!res.data || !res.data.length) {
            return new Error('The contact message was not updated — only an admin account can mark an inquiry replied.');
        }
        row.status = res.data[0].status || (replied ? 'replied' : 'new');
        row.replied_at = res.data[0].replied_at || '';
        return null;
    }

    const res = await window.supabaseClient
        .from('inquiries')
        .update({ replied_at: stamp })
        .eq('id', row.rowId)
        .select('id, replied_at');
    if (res.error) return res.error;
    if (!res.data || !res.data.length) {
        return new Error('The inquiry was not updated — only an admin account can mark it replied.');
    }
    row.replied_at = res.data[0].replied_at || '';
    return null;
}

async function setGuestInquiryReplied(replied) {
    const row = guestInquiryByKey(guestInquiryOpenKey);
    if (!row) return null;

    const error = await writeGuestInquiryStatus(row, replied);
    if (error) {
        setAuthStatus('guestReplyStatusMsg', 'error', escapeAdminHtml(error.message || 'Could not update this inquiry.'));
        return error;
    }

    renderGuestInquiries();
    const badge = document.getElementById('guestInquiryBadge');
    if (badge) badge.innerHTML = guestStatusPill(row);
    setAuthStatus('guestReplyStatusMsg', 'success', replied
        ? 'Marked as replied — the register badge now reads <strong>Replied</strong>.'
        : 'Marked as new again — this inquiry still needs an answer.');
    return null;
}

window.markGuestInquiryNew = function () {
    setGuestInquiryReplied(false);
};

const guestReplyForm = document.getElementById('guestReplyForm');
if (guestReplyForm) {
    guestReplyForm.addEventListener('submit', async function (event) {
        event.preventDefault();

        const row = guestInquiryByKey(guestInquiryOpenKey);
        if (!row) {
            setAuthStatus('guestReplyStatusMsg', 'error', 'Reopen the inquiry from the register and try again.');
            return;
        }

        const email = String(row.email || '').trim();
        if (!email) {
            setAuthStatus('guestReplyStatusMsg', 'error', 'This guest left no e-mail address, so there is nothing to address a reply to.');
            return;
        }

        const subjectField = document.getElementById('guestReplySubject');
        const bodyField = document.getElementById('guestReplyBody');
        const href = guestReplyMailto(email, subjectField ? subjectField.value : '', bodyField ? bodyField.value : '');
        if (!href) {
            setAuthStatus('guestReplyStatusMsg', 'error', 'That e-mail address is not usable. Correct it on the client record first.');
            return;
        }

        const btn = document.getElementById('guestReplySendBtn');
        const original = btn ? btn.innerHTML : '';
        if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-circle-notch fa-spin"></i> Opening…'; }

        try {
            // A real anchor click keeps the browser's "open the mail app" flow
            // working where window.open on a mailto: would be blocked as a popup.
            const link = document.createElement('a');
            link.href = href;
            link.rel = 'noopener';
            link.style.display = 'none';
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);

            const failure = await setGuestInquiryReplied(true);
            if (!failure && typeof nxToast === 'function') nxToast('Reply opened in your mail app.', 'success');
        } finally {
            if (btn) { btn.disabled = false; btn.innerHTML = original; }
        }
    });
}

window.switchClientAdminView = function (view) {
    clientAdminView = view === 'guests' ? 'guests' : 'registered';

    const registered = document.getElementById('clientsRegisteredSection');
    const guests = document.getElementById('clientsGuestsSection');
    if (registered) registered.style.display = clientAdminView === 'registered' ? 'block' : 'none';
    if (guests) guests.style.display = clientAdminView === 'guests' ? 'block' : 'none';

    const regBtn = document.getElementById('btnClientsRegistered');
    const guestBtn = document.getElementById('btnClientsGuests');
    if (regBtn) {
        regBtn.classList.toggle('active', clientAdminView === 'registered');
        regBtn.setAttribute('aria-pressed', clientAdminView === 'registered' ? 'true' : 'false');
    }
    if (guestBtn) {
        guestBtn.classList.toggle('active', clientAdminView === 'guests');
        guestBtn.setAttribute('aria-pressed', clientAdminView === 'guests' ? 'true' : 'false');
    }
};

/* ---------- Client Detail page (admin -> Clients -> name) ---------- */

function clientDetailSetText(id, value) {
    const el = document.getElementById(id);
    if (el) el.textContent = value;
}

function clientDetailValue(value) {
    const text = String(value === null || value === undefined ? '' : value).trim();
    return text
        ? escapeAdminHtml(text)
        : '<span class="cell-muted">Not provided</span>';
}

// Which of the three client tabs is on screen, and which client's chat list has
// already been fetched. Kept here so switching tabs never reloads the profile
// and never re-queries a conversation list the admin is already looking at.
const CLIENT_DETAIL_TAB_NAMES = ['profile', 'chat', 'deals'];
let clientDetailTabName = 'profile';
let clientDetailChatClientId = '';
// The profile row last read, kept for the edit form (no second round trip).
let clientDetailRecord = null;

window.openClientDetail = async function (id) {
    if (!id) return;
    currentClientDetailId = id;
    clientDetailChatClientId = '';
    clientDetailSetText('clientDetailHeroName', 'Loading client...');
    if (typeof openPageModal === 'function') openPageModal('clientDetailPage');
    window.switchClientDetailTab('profile');
    await loadClientDetail(id);
};

window.closeClientDetail = function () {
    // The chat box is ONE element that this page borrows from Live Chats, so it
    // has to be handed back before the page is hidden.
    homeClientChatPane();
    closeClientFinalizeInline();
    clientDetailChatClientId = '';
    if (typeof closePageModal === 'function') closePageModal('clientDetailPage');
    if (typeof openPageModal === 'function') openPageModal('adminPage');
    if (typeof window.switchTab === 'function') window.switchTab('clients');
};

window.refreshClientDetail = function () {
    if (currentClientDetailId) loadClientDetail(currentClientDetailId);
};

async function loadClientDetail(id) {
    const tbody = document.getElementById('clientDetailTableBody');
    if (!tbody) return;

    const { data, error } = await window.supabaseClient
        .from('profiles')
        .select('*')
        .eq('id', id)
        .maybeSingle();

    if (error || !data) {
        tbody.innerHTML = `<tr><td class="client-detail-label">Error</td><td class="admin-table-error">${
            escapeAdminHtml(error ? (error.message || 'Could not read this client.') : 'This client record no longer exists.')
        }</td></tr>`;
        return;
    }

    // Registry id: stored on the row when the migration has run, otherwise
    // derived from the registration order of the list already in memory.
    const regIds = clientRegIdMap(adminClientsCache.length ? adminClientsCache : [data]);
    const regId = regIds[data.id] || data.client_reg_id || 'NN-CL-000';

    // Header
    clientDetailSetText('clientDetailHeroName', data.name || 'Client');
    clientDetailSetText('clientDetailName', data.name || 'Client');
    clientDetailSetText('clientDetailEmail', data.email || 'No email on file');

    const avatar = document.getElementById('clientDetailAvatar');
    if (avatar && typeof clientInitials === 'function') {
        avatar.textContent = clientInitials(data.name, data.email);
    }

    const regChip = document.getElementById('clientDetailRegId');
    if (regChip) {
        const chip = regChip.querySelector('span') || regChip;
        chip.textContent = regId;
    }

    const sinceChip = document.getElementById('clientDetailSince');
    if (sinceChip) {
        const chip = sinceChip.querySelector('span') || sinceChip;
        chip.textContent = data.created_at ? 'Registered ' + crmDate(data.created_at) : 'Registration date unknown';
    }

    const statusPill = document.getElementById('clientDetailStatus');
    if (statusPill) {
        const status = String(data.status || 'approved').toLowerCase();
        const isActive = status !== 'deactivated' && status !== 'blocked' && status !== 'inactive';
        statusPill.className = 'admin-status-pill ' + (isActive ? 'on' : 'off');
        statusPill.innerHTML = '<i class="fas ' + (isActive ? 'fa-check' : 'fa-eye-slash') + '"></i> '
            + escapeAdminHtml(status.charAt(0).toUpperCase() + status.slice(1));
    }

    // Complete form data, in the same order the client sees it
    const rows = [
        ['Client REG ID', regId],
        ['Full Name', data.name],
        ['Email Address', data.email],
        ['Phone Number', data.phone],
        ['City', data.city],
        ['Business Name', data.business],
        ['Business Type', data.biz_type],
        ['Account Role', data.role],
        ['Account Status', data.status],
        ['Registered On', data.created_at ? crmDate(data.created_at) : '']
    ];

    tbody.innerHTML = rows.map(function (row) {
        return `<tr><td class="client-detail-label">${escapeAdminHtml(row[0])}</td><td>${clientDetailValue(row[1])}</td></tr>`;
    }).join('');

    // The row is cached so the edit form needs no second round trip; the other
    // two tabs are refreshed now, so switching to them is instant.
    clientDetailRecord = data;
    fillClientProfileForm(data);
    loadClientDetailDeals(id);
    loadClientDealsAndPayments(id);
}

// The inquiries ("deals") this client raised, newest first.
async function loadClientDetailDeals(id) {
    const deals = document.getElementById('clientDetailDeals');
    if (!deals) return;

    deals.innerHTML = '<p class="admin-table-empty">Loading inquiries...</p>';

    const { data: inquiries, error } = await window.supabaseClient
        .from('inquiries')
        .select('id, service_id, message, status, created_at')
        .eq('user_id', id)
        .order('created_at', { ascending: false });

    if (error) {
        deals.innerHTML = `<p class="admin-table-empty admin-table-error">${escapeAdminHtml(error.message || 'Could not load inquiries.')}</p>`;
        return;
    }
    if (!inquiries || !inquiries.length) {
        deals.innerHTML = '<p class="admin-table-empty">This client has not sent an inquiry yet.</p>';
        return;
    }

    const serviceIds = [...new Set(inquiries.map(function (row) { return row.service_id; }).filter(Boolean))];
    const serviceById = {};
    if (serviceIds.length) {
        const { data: services } = await window.supabaseClient
            .from('services').select('id, name').in('id', serviceIds);
        (services || []).forEach(function (service) { serviceById[service.id] = service; });
    }

    deals.innerHTML = inquiries.map(function (row) {
        const service = row.service_id ? serviceById[row.service_id] : null;
        const serviceName = service ? service.name : (row.service_id ? 'Deleted service' : 'No service selected');
        return `
            <div class="client-inquiry-card">
                <div class="inquiry-top">
                    <span class="inquiry-service">${escapeAdminHtml(serviceName)}</span>
                    <span class="inquiry-date">${crmDate(row.created_at)}</span>
                    ${crmInquiryStatusPill(String(row.status || 'pending').toLowerCase())}
                </div>
                <p class="inquiry-message">${escapeAdminHtml(row.message || '')}</p>
            </div>`;
    }).join('');
}

/* ---------- client detail: the three tabs ---------- */

// 'clientTab' + 'Profile' → 'clientTabProfile', and the same for the buttons.
function clientDetailTabId(prefix, name) {
    return prefix + name.charAt(0).toUpperCase() + name.slice(1);
}

window.switchClientDetailTab = function (tab) {
    const name = CLIENT_DETAIL_TAB_NAMES.indexOf(tab) === -1 ? 'profile' : tab;
    clientDetailTabName = name;

    CLIENT_DETAIL_TAB_NAMES.forEach(function (key) {
        const panel = document.getElementById(clientDetailTabId('clientTab', key));
        const btn = document.getElementById(clientDetailTabId('clientTabBtn', key));
        const active = key === name;
        if (panel) panel.style.display = active ? 'block' : 'none';
        if (btn) {
            btn.classList.toggle('active', active);
            btn.setAttribute('aria-selected', active ? 'true' : 'false');
        }
    });

    if (name === 'chat') {
        mountClientChatPane();
        refreshClientDetailChats(false);
    }
};

// js/chat.js renders the entire chat box into #liveChatThread. This page borrows
// that exact element — one composer, one set of ids, no duplicated markup — and
// hands it back to the Live Chats tab through homeClientChatPane().
function mountClientChatPane() {
    const pane = document.getElementById('liveChatThread');
    const mount = document.getElementById('clientChatMount');
    if (!pane || !mount) return;

    const hint = document.getElementById('clientChatMountHint');
    if (hint) hint.style.display = 'none';
    if (pane.parentNode !== mount) mount.appendChild(pane);
}

function homeClientChatPane() {
    const pane = document.getElementById('liveChatThread');
    const home = document.getElementById('liveChatThreadHome');
    if (pane && home && pane.parentNode !== home) home.appendChild(pane);
    // Also forgets the scoped client, so realtime ticks go back to refreshing
    // the global conversation list.
    if (typeof window.resetClientDetailChats === 'function') window.resetClientDetailChats();
}

// The Chat tab lists only this client's threads; the query is skipped when the
// tab is reopened for the same client unless `force` is set.
async function refreshClientDetailChats(force) {
    const id = currentClientDetailId;
    if (!id) return;
    if (!force && clientDetailChatClientId === id) return;

    if (typeof window.loadClientDetailChats !== 'function') {
        const list = document.getElementById('clientDetailChatList');
        if (list) list.innerHTML = '<p class="admin-table-empty">The chat module did not load on this page. Reload and try again.</p>';
        return;
    }

    clientDetailChatClientId = id;
    await window.loadClientDetailChats(id, 'clientDetailChatList');
}
window.refreshClientDetailChats = refreshClientDetailChats;

// "View Chat History" in the header now opens the in-page tab instead of
// dropping the admin out to the Live Chats tab and losing the client context.
window.openClientChatFromDetail = function () {
    if (!currentClientDetailId) return;
    window.switchClientDetailTab('chat');
};


/* ---------- client detail: profile tab ---------- */

// The edit form is filled from the row already in memory, so opening it costs
// nothing and can never show a stale label from another client.
function fillClientProfileForm(row) {
    const data = row || clientDetailRecord || {};
    const set = function (id, value) {
        const el = document.getElementById(id);
        if (el) el.value = value === null || value === undefined ? '' : String(value);
    };
    set('clientProfileName', data.name);
    set('clientProfileEmail', data.email);
    set('clientProfilePhone', data.phone);
    set('clientProfileCity', data.city);
    set('clientProfileBusiness', data.business);
    set('clientProfileBizType', data.biz_type);
    set('clientProfileRole', data.role);

    const status = document.getElementById('clientProfileStatus');
    if (status) {
        const wanted = String(data.status || 'approved').toLowerCase();
        status.value = ['approved', 'deactivated', 'blocked'].indexOf(wanted) !== -1 ? wanted : 'approved';
    }
}

window.openClientProfileEdit = function () {
    fillClientProfileForm();
    const form = document.getElementById('clientProfileForm');
    if (form) form.style.display = 'block';
    const btn = document.getElementById('clientProfileEditBtn');
    if (btn) btn.style.display = 'none';
    clearAuthStatus('clientProfileStatusMsg');
    const nameField = document.getElementById('clientProfileName');
    if (nameField) nameField.focus();
};

window.cancelClientProfileEdit = function () {
    const form = document.getElementById('clientProfileForm');
    if (form) form.style.display = 'none';
    const btn = document.getElementById('clientProfileEditBtn');
    if (btn) btn.style.display = '';
    clearAuthStatus('clientProfileStatusMsg');
    fillClientProfileForm();
};

window.saveClientProfile = async function () {
    const id = currentClientDetailId;
    if (!id) return;

    const nameField = document.getElementById('clientProfileName');
    const name = nameField ? nameField.value.trim() : '';
    if (!name) {
        setAuthStatus('clientProfileStatusMsg', 'error', 'The client needs a name.');
        return;
    }

    const fieldValue = function (fieldId) {
        const el = document.getElementById(fieldId);
        return el ? el.value.trim() : '';
    };

    // Only the columns the client also owns are written. The e-mail and the role
    // belong to the auth account and are read-only in this form.
    const patch = {
        name: name,
        phone: fieldValue('clientProfilePhone'),
        city: fieldValue('clientProfileCity'),
        business: fieldValue('clientProfileBusiness'),
        biz_type: fieldValue('clientProfileBizType'),
        status: fieldValue('clientProfileStatus') || 'approved'
    };

    const btn = document.getElementById('clientProfileSaveBtn');
    const original = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.innerHTML = 'Saving...'; }
    setAuthStatus('clientProfileStatusMsg', 'info', 'Saving the profile...');

    try {
        const res = await window.supabaseClient
            .from('profiles')
            .update(patch)
            .eq('id', id)
            .select('id');
        if (res.error) throw res.error;
        // PostgREST answers 200 with zero rows when RLS filters the write.
        if (!res.data || !res.data.length) {
            throw new Error('The profile was not updated — only an admin account can edit a client record.');
        }

        const form = document.getElementById('clientProfileForm');
        if (form) form.style.display = 'none';
        const editBtn = document.getElementById('clientProfileEditBtn');
        if (editBtn) editBtn.style.display = '';

        await loadClientDetail(id);
        if (typeof loadClients === 'function') loadClients();
        setAuthStatus('clientProfileStatusMsg', 'success', 'Profile saved. The client sees it on their next dashboard load.');
        if (typeof nxToast === 'function') nxToast('Client profile updated.', 'success');
    } catch (err) {
        setAuthStatus('clientProfileStatusMsg', 'error',
            escapeAdminHtml(err && err.message ? err.message : 'Could not save the profile.'));
    } finally {
        if (btn) { btn.disabled = false; btn.innerHTML = original; }
    }
};

const clientProfileForm = document.getElementById('clientProfileForm');
if (clientProfileForm) {
    clientProfileForm.addEventListener('submit', function (event) {
        event.preventDefault();
        window.saveClientProfile();
    });
}

/* ---------- live sync with the client dashboard ---------- */

// Re-reads the open detail page when the client saves a change. The database is
// already updated at that point; this only avoids waiting for a manual refresh.
function refreshClientDetailIfOpen(id) {
    const page = document.getElementById('clientDetailPage');
    if (!page || page.style.display !== 'block') return;
    if (!currentClientDetailId) return;
    if (id && id !== currentClientDetailId) return;

    loadClientDetail(currentClientDetailId);
    if (typeof loadClients === 'function') loadClients();

    const note = document.getElementById('clientDetailSyncNote');
    if (note) {
        note.classList.remove('is-stale');
        const label = note.querySelector('span') || note;
        label.textContent = 'Updated ' + new Date().toLocaleTimeString() + ' - synced with the client dashboard.';
    }
}

// Same tab (custom event) and other tabs (`storage`) both funnel into one
// refresh, so the Client Detail page never shows a stale copy of the row.
document.addEventListener('nexify:clientprofile', function (event) {
    const id = event && event.detail ? event.detail.id : null;
    refreshClientDetailIfOpen(id);
});

window.addEventListener('storage', function (event) {
    if (!event || !event.key || event.key.indexOf('nexify_client_profile:') !== 0) return;
    refreshClientDetailIfOpen(event.key.slice('nexify_client_profile:'.length));
});

async function loadApplications() {
    const list = document.getElementById('applicationsList');
    if (!list) return;
    list.innerHTML = '<p style="text-align:center;">Loading...</p>';
    const { data, error } = await window.supabaseClient.from('job_applications').select('*').order('id', { ascending: false });
    if (error) { list.innerHTML = '<p style="color:red;">Error.</p>'; return; }
    if (!data || data.length === 0) { list.innerHTML = '<p style="color:var(--text-muted); text-align:center;">No applications.</p>'; return; }
    list.innerHTML = data.map(a => `
        <div class="admin-item">
            <div class="item-content">
                <strong>${a.name} <small style="color:var(--accent-gold);">(${a.position})</small></strong>
                <small>${a.email} â€¢ ${a.phone || 'No phone'} â€¢ ${a.date || ''}</small>
            </div>
            <div class="item-actions">
                <a href="${a.cv_url}" target="_blank" class="btn btn-outline" style="padding:4px 10px; font-size:0.75rem;"><i class="fas fa-download"></i> CV</a>
            </div>
        </div>
    `).join('');
}

// Postgres returns a jsonb column as a real array, but a text column (or an old
// localStorage snapshot) hands back the JSON *string*. Normalising both shapes
// here keeps a comparison from failing on formatting alone â€” a mismatch used to
// abort the save before the controls were re-rendered, which is what left the
// "Testimonials" box looking like it had reverted on its own.
function toIdList(value) {
    if (Array.isArray(value)) return value.filter(v => typeof v === 'string');
    if (typeof value === 'string') {
        const raw = value.trim();
        if (!raw) return [];
        try {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) return toIdList(parsed);
        } catch (e) { /* not JSON â€” fall through to the CSV form */ }
        return raw.replace(/^[{\[]|[}\]]$/g, '').split(',')
            .map(v => v.replace(/["'\s]/g, ''))
            .filter(Boolean);
    }
    return [];
}

// Order-insensitive comparison: Postgres may return the array in a different
// order than the one we sent, which used to trigger a false "nothing was
// saved" error even though the row was updated.
function sameList(a, b) {
    const left = toIdList(a);
    const right = toIdList(b);
    if (left.length !== right.length) return false;
    left.sort();
    right.sort();
    return left.every((value, index) => value === right[index]);
}

// ============================================================
// SITE-SETTINGS CONTROLS â€” ONE POLARITY, ONE RENDERER
// ------------------------------------------------------------
// The panel used to mix two opposite meanings inside the same block: the
// navbar rows were "tick to HIDE" (`nav_items` held the hidden links) while
// the section switches were "tick to SHOW" (`hidden_sections` held the hidden
// sections). Unticking "Testimonials" therefore meant two different things,
// and the renderer picked one of them â€” so the box jumped back to its old
// state right after a successful save.
//
// Now EVERY control means "tick = show":
//   `nav_items`       still stores the HIDDEN navbar ids   (same DB contract)
//   `hidden_sections` still stores the HIDDEN sections
// and both are re-rendered from the row the database verified.
// ============================================================
const SETTINGS_NAV_ITEMS = [
    { id: 'nav-home', label: 'Home' },
    { id: 'nav-ceo', label: 'CEO' },
    { id: 'nav-vision', label: 'Vision' },
    { id: 'nav-team', label: 'Team' },
    { id: 'nav-career', label: 'Careers' },
    { id: 'nav-emp-register', label: 'Join as Employee' },
    { id: 'nav-admin', label: 'Admin' },
    { id: 'nav-contact', label: 'Contact' },
    { id: 'nav-services', label: 'Services' },
    { id: 'nav-showcase', label: 'Solutions' },
    { id: 'nav-projects', label: 'Projects' },
    { id: 'nav-testimonials', label: 'Testimonials' },
    { id: 'nav-blog', label: 'Blog' }
];
const SETTINGS_SECTION_NAV = { testimonials: 'nav-testimonials', showcase: 'nav-showcase' };

// True while the admin has unticked something that is not saved yet, so a
// stray reload (panel reopen, tab switch, alert dismissal) can never throw
// the edits away.
let settingsControlsDirty = false;

function sectionNavId(section) {
    return SETTINGS_SECTION_NAV[section] || null;
}

function sectionOfNavId(navId) {
    const sections = Object.keys(SETTINGS_SECTION_NAV);
    for (let i = 0; i < sections.length; i += 1) {
        if (SETTINGS_SECTION_NAV[sections[i]] === navId) return sections[i];
    }
    return null;
}

// The sections the admin currently has switched OFF in the panel.
function currentHiddenSections() {
    const hidden = [];
    const tT = document.getElementById('toggleTestimonials');
    const tS = document.getElementById('toggleShowcase');
    if (tT && tT.checked === false) hidden.push('testimonials');
    if (tS && tS.checked === false) hidden.push('showcase');
    return hidden;
}

window.markSettingsDirty = function () { settingsControlsDirty = true; };

// Any edit inside the Settings tab (text fields, selects, checkboxes) counts as
// unsaved work, so a background reload of the row cannot undo it. Programmatic
// changes made by renderSettingsControls() do not fire these events.
['input', 'change'].forEach(function (type) {
    document.addEventListener(type, function (event) {
        const target = event.target;
        if (target && typeof target.closest === 'function' && target.closest('#settingsTab')) {
            settingsControlsDirty = true;
        }
    }, true);
});

// A section that is switched off cannot have a navbar button pointing at it,
// so its row is unticked + greyed out here (and restored when the section
// comes back). This is what keeps `nav_items` and `hidden_sections` agreeing.
window.syncSectionNavRows = function () {
    const hidden = currentHiddenSections();
    document.querySelectorAll('#navControlList .nav-item-row').forEach(row => {
        const section = sectionOfNavId(row.getAttribute('data-id'));
        if (!section) return;
        const chk = row.querySelector('input[type="checkbox"]');
        const note = row.querySelector('.nav-row-note');
        const wasOff = row.getAttribute('data-section-off') === '1';
        const off = hidden.indexOf(section) !== -1;
        if (off) {
            if (chk) { chk.checked = false; chk.disabled = true; }
            row.classList.add('nav-row-section-off');
            row.setAttribute('data-section-off', '1');
            if (note) note.textContent = 'Section hidden';
        } else {
            // Coming back from "section hidden" must not leave the button
            // behind, but a button the admin hid himself stays hidden.
            if (chk) { chk.disabled = false; if (wasOff) chk.checked = true; }
            row.classList.remove('nav-row-section-off');
            row.setAttribute('data-section-off', '0');
            if (note) note.textContent = 'Show';
        }
    });
    settingsControlsDirty = true;
};

// The ONLY place that writes the saved row into the controls. Used by the
// load and by the save, so the panel always shows exactly what is stored.
function renderSettingsControls(settings) {
    const hiddenSecs = toIdList(settings && settings.hidden_sections);
    const hiddenNavs = toIdList(settings && settings.nav_items);
    const order = toIdList(settings && settings.nav_order);

    const tT = document.getElementById('toggleTestimonials');
    if (tT) tT.checked = hiddenSecs.indexOf('testimonials') === -1;
    const tS = document.getElementById('toggleShowcase');
    if (tS) tS.checked = hiddenSecs.indexOf('showcase') === -1;

    if (typeof window.buildNavControlList === 'function') {
        window.buildNavControlList(hiddenNavs, order);
    }
    window.syncSectionNavRows();
    updateSettingsLiveStatus(hiddenSecs, hiddenNavs);
    // The controls now mirror the stored row, so later loads may render again.
    settingsControlsDirty = false;
}

// Shows the state that is ACTUALLY stored in the database, so the admin can
// see immediately whether a toggle persisted or was silently rejected.
function updateSettingsLiveStatus(hiddenSecs, hiddenNavs) {
    const el = document.getElementById('settingsLiveStatus');
    if (!el) return;
    const hidden = toIdList(hiddenSecs);
    const navs = toIdList(hiddenNavs);
    el.textContent = 'Saved in the database â€” Testimonials section: '
        + (hidden.indexOf('testimonials') !== -1 ? 'HIDDEN' : 'VISIBLE')
        + ' â€¢ Solutions section: ' + (hidden.indexOf('showcase') !== -1 ? 'HIDDEN' : 'VISIBLE')
        + ' â€¢ navbar buttons hidden: ' + navs.length;
    el.style.color = (hidden.length || navs.length) ? 'var(--accent-gold)' : 'var(--text-muted)';
}

async function loadSettings() {
    try {
        const { data } = await window.supabaseClient.from('site_settings').select('*').eq('id', 1).maybeSingle();
        if (!data) return;

        // The panel is only allowed to rewrite the controls while the admin has
        // nothing pending. Unticking "Testimonials" and then dismissing the
        // save alert (or switching tabs) used to re-read the row and put the
        // tick back, even though the value had been saved.
        if (settingsControlsDirty) {
            updateSettingsLiveStatus(data.hidden_sections, data.nav_items);
            return;
        }

        const info = data.contact_info || {};
        const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.value = val || ''; };
        setVal('set-logo-align', info.logo_align || 'center');
        setVal('set-nav-align', info.nav_align || 'center');
        setVal('set-address', info.address);
        setVal('set-phone1', info.phone1);
        setVal('set-phone2', info.phone2);
        setVal('set-email1', info.email1);
        setVal('set-email2', info.email2);
        setVal('set-website', info.website);

        // Sections + navbar buttons, drawn from the stored row by one renderer.
        renderSettingsControls(data);
    } catch (err) { console.error('loadSettings:', err); }
}

// ============================================================
// SESSION / TOKEN HANDLING FOR THE SETTINGS SAVE
// ------------------------------------------------------------
// Supabase access tokens live for ~1 hour. auth.getSession() returns the
// token stored in the browser *even when it has already expired*, so the POST
// reached the API with a dead token and every save failed with
// "Settings were NOT saved. Invalid or expired session".
// The helpers below guarantee a usable token, refresh + retry once, and only
// then ask the admin to sign in again (gracefully, not with a raw error).
// ============================================================
const TOKEN_LEEWAY_SECONDS = 90;
const SESSION_EXPIRED_MESSAGE = 'Your sign-in session has expired. Please sign in again and re-save.';

function tokenIsUsable(session) {
    if (!session || !session.access_token) return false;
    const expiresAt = Number(session.expires_at || 0);
    if (!expiresAt) return true; // no expiry information -> let the server judge
    return (expiresAt - Math.floor(Date.now() / 1000)) > TOKEN_LEEWAY_SECONDS;
}

// Returns { session } with a token that is valid right now, or
// { error, needsLogin: true } when only a fresh sign-in can help.
async function getUsableSession(forceRefresh) {
    const auth = window.supabaseClient.auth;
    let session = null;

    try {
        const { data } = await auth.getSession();
        session = data ? data.session : null;
    } catch (err) {
        console.warn('getSession failed:', err && err.message);
    }

    if (session && !forceRefresh && tokenIsUsable(session)) return { session };
    if (!session) return { error: SESSION_EXPIRED_MESSAGE, needsLogin: true };
    if (!session.refresh_token) return { error: SESSION_EXPIRED_MESSAGE, needsLogin: true };

    try {
        const { data, error } = await auth.refreshSession({ refresh_token: session.refresh_token });
        if (error || !data || !data.session || !data.session.access_token) {
            console.warn('refreshSession failed:', error && error.message);
            return { error: SESSION_EXPIRED_MESSAGE, needsLogin: true };
        }
        return { session: data.session };
    } catch (err) {
        console.warn('refreshSession threw:', err && err.message);
        return { error: SESSION_EXPIRED_MESSAGE, needsLogin: true };
    }
}

// 401 / code no_token / code invalid_session == "the token was rejected".
// A 403 not_admin or a 503 auth_unavailable must NOT trigger a sign-out.
function isSessionRejection(status, body) {
    if (status === 401) return true;
    const code = body && body.code;
    return code === 'invalid_session' || code === 'no_token';
}

// Save the Site Settings tab.
// Primary path: /api/site-settings (verified service-role write).
// The token is refreshed up-front when stale, and the request is retried once
// if the server rejects it, so a long-open admin tab no longer breaks saving.
async function persistSiteSettings(payload) {
    let auth = await getUsableSession(false);
    if (auth.needsLogin) return { error: auth.error, needsLogin: true };

    let attempt;
    try {
        attempt = await postSettings(payload, auth.session.access_token);
    } catch (err) {
        console.warn('site settings API unreachable, using the direct write:', err && err.message);
        return writeSettingsDirectly(payload);
    }

    // Token was rejected (expired / rotated / revoked): refresh once and retry.
    if (isSessionRejection(attempt.res.status, attempt.body)) {
        auth = await getUsableSession(true);
        if (auth.needsLogin) return { error: auth.error, needsLogin: true };

        try {
            attempt = await postSettings(payload, auth.session.access_token);
        } catch (err) {
            return { error: 'Could not reach the settings API: ' + (err && err.message), code: 'network' };
        }
        if (isSessionRejection(attempt.res.status, attempt.body)) {
            return { error: SESSION_EXPIRED_MESSAGE, needsLogin: true };
        }
    }

    // 404/405 => endpoint not deployed (static preview), use the fallback.
    if (attempt.res.status === 404 || attempt.res.status === 405) {
        return writeSettingsDirectly(payload);
    }

    if (attempt.res.ok && attempt.body && attempt.body.settings) {
        return { settings: attempt.body.settings, writeMode: attempt.body.write_mode };
    }

    return {
        code: attempt.body.code,
        error: attempt.body.error || `The settings API answered ${attempt.res.status}.`
    };
}

async function postSettings(payload, token) {
    const res = await fetch('/api/site-settings', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(payload)
    });
    let body = {};
    try { body = await res.json(); } catch (err) { body = {}; }
    return { res, body };
}

// Fallback for static previews / API not deployed: write with the user token
// and verify the row really changed (a silent RLS block reports no error).
async function writeSettingsDirectly(payload) {
    const { error } = await window.supabaseClient
        .from('site_settings')
        .upsert(payload, { onConflict: 'id' });
    if (error) return { error: error.message, code: 'direct_write_failed' };

    const { data, error: readError } = await window.supabaseClient
        .from('site_settings').select('*').eq('id', 1).maybeSingle();
    if (readError) return { error: readError.message, code: 'direct_read_failed' };
    if (!data) return { error: 'The settings row could not be read back.', code: 'direct_read_failed' };

    const sameSections = sameList(data.hidden_sections, payload.hidden_sections);
    const sameNavs = sameList(data.nav_items, payload.nav_items);
    if (!sameSections || !sameNavs) {
        return {
            code: 'rls_blocked',
            error: 'The database accepted the request but changed 0 rows, so nothing was saved.\n\n'
                 + 'Fix: run supabase/migrations/20261209_site_settings_policies.sql in the Supabase SQL editor '
                 + '(or add SUPABASE_SERVICE_ROLE_KEY to the Vercel project) and save again.'
        };
    }
    return { settings: data };
}

window.saveSiteSettings = async function () {
    const contact_info = {
        logo_align: document.getElementById('set-logo-align').value,
        nav_align: document.getElementById('set-nav-align').value,
        address: document.getElementById('set-address').value.trim(),
        phone1: document.getElementById('set-phone1').value.trim(),
        phone2: document.getElementById('set-phone2').value.trim(),
        email1: document.getElementById('set-email1').value.trim(),
        email2: document.getElementById('set-email2').value.trim(),
        website: document.getElementById('set-website').value.trim()
    };
    // Ticked = "show", in every control. A navbar button is stored as hidden
    // when its box is unticked, and a section is stored as hidden when its
    // switch is off.
    const hidden_sections = currentHiddenSections();

    const nav_items = [];
    const nav_order = [];
    document.querySelectorAll('#navControlList .nav-item-row').forEach(row => {
        const id = row.getAttribute('data-id');
        if (!id) return;
        const chk = row.querySelector('input[type="checkbox"]');
        nav_order.push(id);
        // A disabled box belongs to a switched-off section: that button is
        // hidden whatever the DOM says.
        if (!chk || chk.disabled || chk.checked === false) {
            if (nav_items.indexOf(id) === -1) nav_items.push(id);
        }
    });

    // Belt and braces: a hidden section always hides its button, even if its
    // row was missing from the list (e.g. a nav id added after this render).
    hidden_sections.forEach(section => {
        const navId = sectionNavId(section);
        if (navId && nav_items.indexOf(navId) === -1) nav_items.push(navId);
    });

    const btn = document.querySelector('#settingsTab button.btn-primary');
    const originalLabel = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.innerHTML = 'Saving...'; }

    try {
        const result = await persistSiteSettings({
            id: 1, contact_info, hidden_sections, nav_items, nav_order
        });

        // Only a fresh sign-in can fix an expired / revoked session.
        if (result.needsLogin) {
            alert('âŒ Settings were NOT saved.\n\n' + (result.error || SESSION_EXPIRED_MESSAGE)
                + '\n\nYou will be signed out now - please sign in again and press Save.');
            try { await window.supabaseClient.auth.signOut(); } catch (err) { /* ignore */ }
            if (typeof window.openAdminLogin === 'function') window.openAdminLogin();
            return;
        }

        if (result.error) {
            alert('âŒ Settings were NOT saved.\n\n' + result.error);
            return;
        }

        const saved = result.settings || {};
        const sectionsMatch = sameList(saved.hidden_sections, hidden_sections);
        const navsMatch = sameList(saved.nav_items, nav_items);

        if (!sectionsMatch || !navsMatch) {
            alert('âŒ The database accepted the request but did not change any row, so nothing was saved.\n\n'
                + 'Fix: run supabase/migrations/20261209_site_settings_policies.sql in the Supabase SQL editor '
                + '(or add SUPABASE_SERVICE_ROLE_KEY to the Vercel project) and save again.');
            return;
        }

        // Apply the verified row immediately (the admin panel lives on the same
        // page as the homepage sections), keep it as the fallback snapshot, then
        // tell every other open tab to re-read the row from the database.
        if (window.NexifySettings) {
            window.NexifySettings.apply(saved);
            window.NexifySettings.writeCache(saved);
            if (typeof window.NexifySettings.invalidate === 'function') {
                window.NexifySettings.invalidate({ keepCache: true });
            }
        } else if (typeof window.applySiteSettings === 'function') {
            window.applySiteSettings(saved);
            if (typeof window.refreshSiteSettings === 'function') window.refreshSiteSettings();
        }
        updateSettingsLiveStatus(saved.hidden_sections, saved.nav_items);
        // Re-draw every control from the row the server just verified: the box
        // the admin unticked stays unticked, and it is now backed by the
        // database, so nothing can put the tick back.
        renderSettingsControls(saved);
        alert('âœ… Settings saved and verified.\n\n'
            + 'â€¢ Testimonials section: ' + (hidden_sections.indexOf('testimonials') !== -1 ? 'hidden' : 'visible') + '\n'
            + 'â€¢ Solutions section: ' + (hidden_sections.indexOf('showcase') !== -1 ? 'hidden' : 'visible') + '\n'
            + 'â€¢ Navbar buttons hidden: ' + nav_items.length);
    } finally {
        if (btn) { btn.disabled = false; btn.innerHTML = originalLabel; }
    }
};

window.buildNavControlList = async function (hiddenNavs, order) {
    const list = document.getElementById('navControlList');
    if (!list) return;

    if (hiddenNavs === undefined || hiddenNavs === null) {
        // No data supplied: this is the first-paint fallback, so never clobber
        // pending edits.
        if (settingsControlsDirty) return;
        try {
            const { data } = await window.supabaseClient.from('site_settings').select('nav_items, nav_order').eq('id', 1).maybeSingle();
            hiddenNavs = data?.nav_items || [];
            order = data?.nav_order || [];
        } catch (e) { hiddenNavs = []; order = []; }
    }

    const hidden = toIdList(hiddenNavs);
    const orderList = toIdList(order);

    const knownNavs = SETTINGS_NAV_ITEMS.slice();
    if (orderList.length > 0) {
        knownNavs.sort((a, b) => {
            const ia = orderList.indexOf(a.id); const ib = orderList.indexOf(b.id);
            if (ia === -1) return 1; if (ib === -1) return -1;
            return ia - ib;
        });
    }

    // Ticked = this button IS in the navbar. (The old rows said "Tick to hide",
    // which is the opposite of the section switches right below them â€” the
    // reason unticking "Testimonials" appeared to revert.)
    list.innerHTML = knownNavs.map(n => {
        const visible = hidden.indexOf(n.id) === -1;
        const section = sectionOfNavId(n.id);
        return `
        <div class="nav-item-row" data-id="${n.id}" data-section-off="0" style="display:flex; align-items:center; gap:10px; padding:8px 12px; background:var(--bg-secondary); border-radius:6px; border:1px solid var(--border-subtle);">
            <input type="checkbox" ${visible ? 'checked' : ''} onchange="markSettingsDirty()" title="Tick to show this button in the navbar" />
            <span style="flex:1;">${n.label}${section ? ' <small style="color:var(--text-muted);">(section)</small>' : ''}</span>
            <small class="nav-row-note" style="color:var(--text-muted); font-size:0.7rem; margin-right:4px;">Show</small>
            <button type="button" class="btn btn-outline" onclick="moveNavItem(this,-1)" style="padding:2px 8px; font-size:0.7rem;"><i class="fas fa-arrow-up"></i></button>
            <button type="button" class="btn btn-outline" onclick="moveNavItem(this,1)" style="padding:2px 8px; font-size:0.7rem;"><i class="fas fa-arrow-down"></i></button>
        </div>`;
    }).join('');

    // Grey out (and untick) the buttons of sections that are switched off.
    window.syncSectionNavRows();
};

window.moveNavItem = function (btn, dir) {
    const row = btn.closest('.nav-item-row');
    if (!row) return;
    if (dir < 0 && row.previousElementSibling) {
        row.parentNode.insertBefore(row, row.previousElementSibling);
    } else if (dir > 0 && row.nextElementSibling) {
        row.parentNode.insertBefore(row.nextElementSibling, row);
    }
    window.markSettingsDirty();
};

async function loadPaymentMethods() {
    const list = document.getElementById('paymentMethodsList');
    if (!list) return;
    list.innerHTML = '<p style="text-align:center;">Loading...</p>';
    const { data, error } = await window.supabaseClient.from('payment_methods').select('*').order('id', { ascending: false });
    if (error) { list.innerHTML = '<p style="color:red;">Error.</p>'; return; }
    if (!data || data.length === 0) { list.innerHTML = '<p style="color:var(--text-muted); text-align:center;">No payment methods saved.</p>'; return; }
    list.innerHTML = data.map(p => `
        <div class="admin-item">
            <div class="item-content">
                <strong>${p.method_name}</strong>
                <small>${p.account_title} â€” ${p.account_number}</small>
            </div>
            <div class="item-actions">
                <button class="icon-btn delete-btn" onclick="deletePaymentMethod(${p.id})" title="Delete"><i class="fas fa-trash"></i></button>
            </div>
        </div>
    `).join('');
}

const paymentForm = document.getElementById('paymentMethodForm');
if (paymentForm) {
    paymentForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = document.getElementById('savePaymentBtn');
        const originalText = btn.innerHTML;
        btn.disabled = true; btn.innerHTML = 'Saving...';
        const payload = {
            method_name: document.getElementById('payMethodName').value.trim(),
            account_title: document.getElementById('payAccountTitle').value.trim(),
            account_number: document.getElementById('payAccountNumber').value.trim()
        };
        try {
            const { error } = await window.supabaseClient.from('payment_methods').insert([payload]);
            if (error) throw error;
            alert('âœ… Payment method saved!');
            paymentForm.reset();
            loadPaymentMethods();
        } catch (err) { alert('Error: ' + err.message); }
        finally { btn.disabled = false; btn.innerHTML = originalText; }
    });
}

window.deletePaymentMethod = async function (id) {
    if (!confirm('Delete this payment method?')) return;
    const { error } = await window.supabaseClient.from('payment_methods').delete().eq('id', id);
    if (error) { alert('Error: ' + error.message); return; }
    loadPaymentMethods();
};

/* ---------- MANAGE OFFERS ---------- */

async function loadAdminOffers() {
    const wrap = document.getElementById('adminOffersTableWrap');
    if (!wrap) return;
    wrap.innerHTML = crmTableMessage('Loading offersâ€¦');
    const { data, error } = await fetchCrmOffers();
    if (error) {
        wrap.innerHTML = crmTableMessage(
            `${escapeAdminHtml(error.message || 'Could not load offers.')}<br><small>If the table does not exist yet, run ${escapeAdminHtml(CRM_MIGRATION_FILE)} in the Supabase SQL Editor.</small>`,
            true
        );
        return;
    }
    renderCrmOfferOptions(data);
    if (!data.length) {
        wrap.innerHTML = crmTableMessage('No offers yet. Create your first offer above.');
        return;
    }
    wrap.innerHTML = `
        <table class="admin-table">
            <thead>
                <tr>
                    <th>Offer Title</th>
                    <th>Discount Text</th>
                    <th>Status</th>
                    <th>Created</th>
                    <th style="text-align:right;">Actions</th>
                </tr>
            </thead>
            <tbody>
                ${data.map(o => `
                    <tr>
                        <td class="cell-title">${escapeAdminHtml(o.title || 'Untitled offer')}</td>
                        <td class="cell-muted">${escapeAdminHtml(o.discount_text || 'â€”')}</td>
                        <td>${crmStatusPill(o.is_active)}</td>
                        <td class="cell-muted">${crmDate(o.created_at)}</td>
                        <td>
                            <div class="cell-actions">
                                <button class="icon-btn toggle-btn" title="${o.is_active ? 'Hide' : 'Show'} this offer" onclick="toggleAdminOffer('${escapeAdminHtml(o.id)}', ${o.is_active ? 'false' : 'true'})"><i class="fas fa-${o.is_active ? 'eye-slash' : 'eye'}"></i></button>
                                <button class="icon-btn edit-btn" title="Edit" onclick="editAdminOffer('${escapeAdminHtml(o.id)}')"><i class="fas fa-pen"></i></button>
                                <button class="icon-btn delete-btn" title="Delete" onclick="deleteAdminOffer('${escapeAdminHtml(o.id)}')"><i class="fas fa-trash"></i></button>
                            </div>
                        </td>
                    </tr>
                `).join('')}
            </tbody>
        </table>`;
}

window.resetOfferForm = function () {
    const form = document.getElementById('offerForm');
    if (form) form.reset();
    const editId = document.getElementById('offerEditId');
    if (editId) editId.value = '';
    const active = document.getElementById('offerActive');
    if (active) active.checked = true;
    const heading = document.getElementById('offerFormHeading');
    if (heading) heading.textContent = 'âž• Add New Offer';
};

const offerForm = document.getElementById('offerForm');
if (offerForm) {
    offerForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = document.getElementById('saveOfferBtn');
        const originalText = btn ? btn.innerHTML : '';
        const editId = document.getElementById('offerEditId').value;
        const payload = {
            title: document.getElementById('offerTitle').value.trim(),
            discount_text: document.getElementById('offerDiscountText').value.trim() || null,
            is_active: document.getElementById('offerActive').checked
        };
        if (!payload.title) { alert('Please enter an offer title.'); return; }
        if (btn) { btn.disabled = true; btn.innerHTML = 'Saving...'; }
        try {
            const query = editId
                ? window.supabaseClient.from('offers').update(payload).eq('id', editId).select('id')
                : window.supabaseClient.from('offers').insert([payload]).select('id');
            const { data, error } = await query;
            const failure = crmWriteError(error, data, 'offers');
            if (failure) throw failure;
            alert(editId ? 'âœ… Offer updated!' : 'âœ… Offer created!');
            window.resetOfferForm();
            await loadAdminOffers();
            loadAdminServices(); // service rows show the offer name
        } catch (err) {
            alert('Error: ' + (err.message || err));
        } finally {
            if (btn) { btn.disabled = false; btn.innerHTML = originalText; }
        }
    });
}

window.editAdminOffer = function (id) {
    const offer = (crmOffersCache || []).find(o => o.id === id);
    if (!offer) return;
    document.getElementById('offerEditId').value = offer.id;
    document.getElementById('offerTitle').value = offer.title || '';
    document.getElementById('offerDiscountText').value = offer.discount_text || '';
    document.getElementById('offerActive').checked = !!offer.is_active;
    document.getElementById('offerFormHeading').textContent = 'âœï¸ Edit Offer';
    const form = document.getElementById('offerForm');
    if (form && form.scrollIntoView) form.scrollIntoView({ behavior: 'smooth', block: 'center' });
};

window.toggleAdminOffer = async function (id, makeActive) {
    const { data, error } = await window.supabaseClient.from('offers')
        .update({ is_active: makeActive }).eq('id', id).select('id');
    const failure = crmWriteError(error, data, 'offers');
    if (failure) { alert('Error: ' + failure.message); return; }
    await loadAdminOffers();
    loadAdminServices();
};

window.deleteAdminOffer = async function (id) {
    if (!confirm('Delete this offer? Services linked to it keep working, they just lose the badge.')) return;
    const { data, error } = await window.supabaseClient.from('offers').delete().eq('id', id).select('id');
    const failure = crmWriteError(error, data, 'offers');
    if (failure) { alert('Error: ' + failure.message); return; }
    const editId = document.getElementById('offerEditId');
    if (editId && editId.value === id) window.resetOfferForm();
    await loadAdminOffers();
    loadAdminServices();
};

/* ---------- MANAGE SERVICES ---------- */

async function loadAdminServices() {
    const wrap = document.getElementById('adminServicesTableWrap');
    if (!wrap) return;
    wrap.innerHTML = crmTableMessage('Loading servicesâ€¦');
    const { data: offers } = await fetchCrmOffers();
    renderCrmOfferOptions(offers);
    // Plans for every service, so the table can show "2 plans Â· from PKR x/mo".
    const { data: planRows, error: planReadError } = await window.supabaseClient
        .from('service_plans')
        .select('*')
        .order('sort_order', { ascending: true });
    if (planReadError) console.warn('service_plans read failed:', planReadError.message);
    crmPlansCache = planRows || [];
    const { data, error } = await window.supabaseClient
        .from('services')
        .select('*')
        .order('created_at', { ascending: false });
    if (error) {
        wrap.innerHTML = crmTableMessage(
            `${escapeAdminHtml(error.message || 'Could not load services.')}<br><small>If the table does not exist yet, run ${escapeAdminHtml(CRM_MIGRATION_FILE)} in the Supabase SQL Editor.</small>`,
            true
        );
        return;
    }
    crmServicesCache = data || [];
    if (!crmServicesCache.length) {
        wrap.innerHTML = crmTableMessage('No services yet. Add your first service above.');
        return;
    }
    const offerById = {};
    (offers || []).forEach(o => { offerById[o.id] = o; });
    const plansByService = {};
    (crmPlansCache || []).forEach(plan => {
        if (!plansByService[plan.service_id]) plansByService[plan.service_id] = [];
        plansByService[plan.service_id].push(plan);
    });
    wrap.innerHTML = `
        <table class="admin-table">
            <thead>
                <tr>
                    <th>Service</th>
                    <th>Base Price</th>
                    <th>Offer</th>
                    <th>Plans</th>
                    <th>Status</th>
                    <th>Created</th>
                    <th style="text-align:right;">Actions</th>
                </tr>
            </thead>
            <tbody>
                ${crmServicesCache.map(s => {
                    const offer = s.offer_id ? offerById[s.offer_id] : null;
                    const offerCell = offer
                        ? `<span class="cell-title">${escapeAdminHtml(offer.title || 'Untitled offer')}</span>${offer.discount_text ? `<br><span class="cell-muted">${escapeAdminHtml(offer.discount_text)}</span>` : ''}${offer.is_active ? '' : '<br><span class="cell-muted">(inactive)</span>'}`
                        : '<span class="cell-muted">â€”</span>';
                    const plans = plansByService[s.id] || [];
                    const planCell = plans.length
                        ? `<span class="cell-title">${plans.length} plan${plans.length === 1 ? '' : 's'}</span>`
                          + `<br><span class="cell-muted">${escapeAdminHtml(plans.map(p => p.plan_name).join(' Â· '))}</span>`
                          + (s.discount_applies_to_all_plans ? '<br><span class="cell-muted">discount on every plan</span>' : '')
                        : '<span class="cell-muted">One-time only</span>';
                    return `
                    <tr>
                        <td>
                            <div style="display:flex; gap:10px; align-items:flex-start;">
                                ${s.image_url
                                    ? `<img src="${escapeAdminHtml(s.image_url)}" alt="" style="width:44px;height:44px;object-fit:cover;border-radius:8px;border:1px solid var(--border-subtle);flex:0 0 44px;" onerror="this.style.display='none'" />`
                                    : `<span style="width:44px;height:44px;flex:0 0 44px;border-radius:8px;border:1px solid var(--border-subtle);display:inline-flex;align-items:center;justify-content:center;color:var(--text-muted);"><i class="fas fa-cloud"></i></span>`}
                                <span style="min-width:0;">
                                    <span class="cell-title">${escapeAdminHtml(s.name || 'Untitled service')}</span>
                                    ${s.category ? `<br><span class="cell-muted">${escapeAdminHtml(s.category)}</span>` : ''}
                                    ${s.description ? `<span class="cell-muted cell-desc" title="${escapeAdminHtml(s.description)}">${escapeAdminHtml(s.description)}</span>` : ''}
                                </span>
                            </div>
                        </td>
                        <td class="cell-price">${crmMoney(s.base_price)}</td>
                        <td>${offerCell}</td>
                        <td>${planCell}</td>
                        <td>${crmStatusPill(s.is_active)}</td>
                        <td class="cell-muted">${crmDate(s.created_at)}</td>
                        <td>
                            <div class="cell-actions">
                                <button class="icon-btn toggle-btn" title="${s.is_active ? 'Hide' : 'Show'} this service" onclick="toggleAdminService('${escapeAdminHtml(s.id)}', ${s.is_active ? 'false' : 'true'})"><i class="fas fa-${s.is_active ? 'eye-slash' : 'eye'}"></i></button>
                                <button class="icon-btn edit-btn" title="Edit" onclick="editAdminService('${escapeAdminHtml(s.id)}')"><i class="fas fa-pen"></i></button>
                                <button class="icon-btn delete-btn" title="Delete" onclick="deleteAdminService('${escapeAdminHtml(s.id)}')"><i class="fas fa-trash"></i></button>
                            </div>
                        </td>
                    </tr>`;
                }).join('')}
            </tbody>
        </table>`;
}

/* ============================================================
   SERVICES â€” CARD IMAGE
   Schema: category + image_url on public.services
   SQL:    supabase/migrations/20261215_services_media_and_project_chat.sql
   ============================================================ */

const SERVICE_MEDIA_MIGRATION_FILE = 'supabase/migrations/20261215_services_media_and_project_chat.sql';
const SERVICE_IMAGE_BUCKET = 'service-images';
const SERVICE_IMAGE_MAX_BYTES = 5 * 1024 * 1024;

// A save that fails only because category / image_url do not exist yet is
// retried without them, so an un-migrated project can still be managed.
function isMissingServiceMediaColumn(error) {
    if (!error) return false;
    const message = String(error.message || '');
    return /(category|image_url)/i.test(message) && /column|schema cache/i.test(message);
}

function setServiceImageStatus(text, isError) {
    const el = document.getElementById('serviceImageStatus');
    if (!el) return;
    el.textContent = text || '';
    el.style.color = isError ? 'var(--danger)' : 'var(--text-muted)';
}

window.previewServiceImage = function () {
    const input = document.getElementById('serviceImageUrl');
    const wrap = document.getElementById('serviceImagePreviewWrap');
    const img = document.getElementById('serviceImagePreview');
    if (!wrap || !img) return;

    const url = input ? String(input.value || '').trim() : '';
    if (!/^https?:\/\//i.test(url)) {
        wrap.style.display = 'none';
        img.removeAttribute('src');
        return;
    }

    wrap.style.display = 'block';
    img.onerror = () => {
        wrap.style.display = 'none';
        setServiceImageStatus('That image URL could not be loaded â€” check the link.', true);
    };
    img.onload = () => setServiceImageStatus('', false);
    img.src = url;
};

// Uploads to the public "service-images" bucket and drops the public URL into
// the field, so the admin never has to leave the dashboard for a host.
window.handleServiceImageUpload = async function (input) {
    const file = input && input.files && input.files[0];
    if (!file) return;

    if (!/^image\//i.test(file.type || '')) {
        setServiceImageStatus('Only image files (JPG, PNG, WebPâ€¦) can be uploaded.', true);
        input.value = '';
        return;
    }
    if (file.size > SERVICE_IMAGE_MAX_BYTES) {
        setServiceImageStatus('That image is larger than 5 MB â€” compress it, or paste a hosted URL instead.', true);
        input.value = '';
        return;
    }

    const urlField = document.getElementById('serviceImageUrl');
    const btn = document.getElementById('serviceImageUploadBtn');
    const originalBtn = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.innerHTML = 'Uploadingâ€¦'; }
    setServiceImageStatus('Uploadingâ€¦', false);

    try {
        const ext = (String(file.name || '').split('.').pop() || 'jpg')
            .toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
        const path = 'service-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '.' + ext;
        const { error } = await window.supabaseClient.storage
            .from(SERVICE_IMAGE_BUCKET)
            .upload(path, file, { cacheControl: '31536000', upsert: false, contentType: file.type });
        if (error) throw error;

        const { data: pub } = window.supabaseClient.storage.from(SERVICE_IMAGE_BUCKET).getPublicUrl(path);
        const publicUrl = pub && pub.publicUrl ? pub.publicUrl : '';
        if (!publicUrl) throw new Error('The upload finished but no public URL came back.');

        if (urlField) urlField.value = publicUrl;
        window.previewServiceImage();
        setServiceImageStatus('Uploaded â€” save the service to keep it.', false);
    } catch (err) {
        const message = String((err && err.message) || err || '');
        if (/bucket/i.test(message) || /not found/i.test(message)) {
            setServiceImageStatus('The "' + SERVICE_IMAGE_BUCKET + '" bucket does not exist yet. Run '
                + SERVICE_MEDIA_MIGRATION_FILE + '.', true);
        } else {
            setServiceImageStatus(message || 'Upload failed â€” you can paste an image URL instead.', true);
        }
    } finally {
        if (btn) { btn.disabled = false; btn.innerHTML = originalBtn; }
        input.value = '';
    }
};

window.resetServiceForm = function () {
    const form = document.getElementById('serviceForm');
    if (form) form.reset();
    const editId = document.getElementById('serviceEditId');
    if (editId) editId.value = '';
    const active = document.getElementById('serviceActive');
    if (active) active.checked = true;
    const discountAll = document.getElementById('serviceDiscountAllPlans');
    if (discountAll) discountAll.checked = false;
    const category = document.getElementById('serviceCategory');
    if (category) category.value = '';
    const imageUrl = document.getElementById('serviceImageUrl');
    if (imageUrl) imageUrl.value = '';
    if (typeof window.previewServiceImage === 'function') window.previewServiceImage();
    setServiceImageStatus('', false);
    renderPlanRows([]);
    const heading = document.getElementById('serviceFormHeading');
    if (heading) heading.textContent = 'âž• Add New Service';
    renderCrmOfferOptions(crmOffersCache);
};

const serviceForm = document.getElementById('serviceForm');
if (serviceForm) {
    serviceForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = document.getElementById('saveServiceBtn');
        const originalText = btn ? btn.innerHTML : '';
        const editId = document.getElementById('serviceEditId').value;
        const priceValue = document.getElementById('serviceBasePrice').value;
        // Category and image come from 20261215_services_media_and_project_chat.sql.
        // The inputs are looked up defensively so an older cached index.html
        // cannot break saving a service.
        const categoryField = document.getElementById('serviceCategory');
        const imageField = document.getElementById('serviceImageUrl');
        const payload = {
            name: document.getElementById('serviceName').value.trim(),
            description: document.getElementById('serviceDescription').value.trim() || null,
            base_price: priceValue === '' ? 0 : Number(priceValue),
            offer_id: document.getElementById('serviceOffer').value || null,
            category: categoryField ? (categoryField.value.trim() || null) : null,
            image_url: imageField ? (imageField.value.trim() || null) : null,
            discount_applies_to_all_plans: !!(document.getElementById('serviceDiscountAllPlans') || {}).checked,
            is_active: document.getElementById('serviceActive').checked
        };
        if (!payload.name) { alert('Please enter a service name.'); return; }
        if (!isFinite(payload.base_price) || payload.base_price < 0) {
            alert('Base price must be a number of 0 or more.');
            return;
        }
        if (btn) { btn.disabled = true; btn.innerHTML = 'Saving...'; }
        try {
            const write = (body) => (editId
                ? window.supabaseClient.from('services').update(body).eq('id', editId).select('id')
                : window.supabaseClient.from('services').insert([body]).select('id'));

            let { data, error } = await write(payload);
            let mediaSkipped = false;
            if (error && isMissingServiceMediaColumn(error)) {
                // The migration has not been run yet: save everything else
                // rather than refusing the whole edit.
                const legacy = { ...payload };
                delete legacy.category;
                delete legacy.image_url;
                const retry = await write(legacy);
                data = retry.data;
                error = retry.error;
                mediaSkipped = !error;
            }
            const failure = crmWriteError(error, data, 'services');
            if (failure) throw failure;

            // The plans belong to the service, so they can only be written once
            // the service row exists (insert) or is known (update).
            const serviceId = editId || (data && data[0] ? data[0].id : null);
            if (serviceId) await saveServicePlans(serviceId, collectPlanRows());

            alert(editId ? 'âœ… Service updated!' : 'âœ… Service created!');
            if (mediaSkipped) {
                alert('The category and image were skipped because those columns do not exist yet.\n\n'
                    + 'Run ' + SERVICE_MEDIA_MIGRATION_FILE + ' in the Supabase SQL Editor, then save again.');
            }
            window.resetServiceForm();
            await loadAdminServices();
            loadAdminOffers(); // keep the offer dropdown in sync
        } catch (err) {
            alert('Error: ' + (err.message || err));
        } finally {
            if (btn) { btn.disabled = false; btn.innerHTML = originalText; }
        }
    });
}

window.editAdminService = function (id) {
    const service = (crmServicesCache || []).find(s => s.id === id);
    if (!service) return;
    document.getElementById('serviceEditId').value = service.id;
    document.getElementById('serviceName').value = service.name || '';
    document.getElementById('serviceDescription').value = service.description || '';
    document.getElementById('serviceBasePrice').value =
        (service.base_price === null || service.base_price === undefined) ? '' : service.base_price;
    renderCrmOfferOptions(crmOffersCache, service.offer_id || null);
    const categoryField = document.getElementById('serviceCategory');
    if (categoryField) categoryField.value = service.category || '';
    const imageField = document.getElementById('serviceImageUrl');
    if (imageField) imageField.value = service.image_url || '';
    if (typeof window.previewServiceImage === 'function') window.previewServiceImage();
    document.getElementById('serviceActive').checked = !!service.is_active;
    const discountAll = document.getElementById('serviceDiscountAllPlans');
    if (discountAll) discountAll.checked = service.discount_applies_to_all_plans === true;
    renderPlanRows((crmPlansCache || []).filter(plan => plan.service_id === service.id));
    document.getElementById('serviceFormHeading').textContent = 'âœï¸ Edit Service';
    const form = document.getElementById('serviceForm');
    if (form && form.scrollIntoView) form.scrollIntoView({ behavior: 'smooth', block: 'center' });
};

window.toggleAdminService = async function (id, makeActive) {
    const { data, error } = await window.supabaseClient.from('services')
        .update({ is_active: makeActive }).eq('id', id).select('id');
    const failure = crmWriteError(error, data, 'services');
    if (failure) { alert('Error: ' + failure.message); return; }
    await loadAdminServices();
};

window.deleteAdminService = async function (id) {
    if (!confirm('Delete this service? Existing orders keep their history â€” the service link is just cleared.')) return;
    const { data, error } = await window.supabaseClient.from('services').delete().eq('id', id).select('id');
    const failure = crmWriteError(error, data, 'services');
    if (failure) { alert('Error: ' + failure.message); return; }
    const editId = document.getElementById('serviceEditId');
    if (editId && editId.value === id) window.resetServiceForm();
    await loadAdminServices();
};

/* ============================================================
   CRM â€” MULTI-INSTALLMENT PLANS (per service)
   Table: public.service_plans
   SQL:   supabase/migrations/20261214_service_plans_admin_notifications.sql
   ============================================================ */

const PLAN_MIGRATION_FILE = 'supabase/migrations/20261214_service_plans_admin_notifications.sql';

function planErrorMessage(error) {
    const message = (error && error.message) || '';
    if (error && (error.code === '42P01' || /does not exist/i.test(message))) {
        return 'The "service_plans" table does not exist yet. Run ' + PLAN_MIGRATION_FILE + ' in the Supabase SQL Editor.';
    }
    return message || 'Could not save the plans.';
}

// One editable plan row. `plan` is a row from public.service_plans (or null for
// a brand-new row), so the edit form can show what is stored.
window.addPlanRow = function (plan) {
    const wrap = document.getElementById('servicePlanRows');
    if (!wrap) return;
    const p = plan || {};
    const row = document.createElement('div');
    row.className = 'crm-plan-row';
    row.setAttribute('data-plan-id', p.id || '');
    row.innerHTML = `
        <div class="crm-plan-row-top">
            <input type="text" class="plan-name" placeholder="Plan name â€” e.g. 3 Months Easy Plan" value="${escapeAdminHtml(p.plan_name || '')}" />
            <label class="admin-check-row crm-plan-active"><input type="checkbox" class="plan-active" ${p.is_active === false ? '' : 'checked'} /> <span>Active</span></label>
            <button type="button" class="icon-btn delete-btn" title="Remove this plan" onclick="removePlanRow(this)"><i class="fas fa-trash"></i></button>
        </div>
        <div class="crm-plan-row-fields">
            <label>Down payment (PKR)<input type="number" class="plan-down" min="0" step="0.01" value="${p.down_payment === undefined || p.down_payment === null ? '' : p.down_payment}" /></label>
            <label>Monthly (PKR)<input type="number" class="plan-monthly" min="0" step="0.01" value="${p.monthly_installment === undefined || p.monthly_installment === null ? '' : p.monthly_installment}" /></label>
            <label>Months<input type="number" class="plan-months" min="0" step="1" value="${p.total_months === undefined || p.total_months === null ? '' : p.total_months}" /></label>
            <label>Total cost (PKR)<input type="number" class="plan-total" min="0" step="0.01" value="${p.total_cost === undefined || p.total_cost === null ? '' : p.total_cost}" /></label>
        </div>
        <p class="crm-plan-calc"></p>
    `;
    wrap.appendChild(row);
    const recalc = () => {
        const down = Number(row.querySelector('.plan-down').value) || 0;
        const monthly = Number(row.querySelector('.plan-monthly').value) || 0;
        const months = Number(row.querySelector('.plan-months').value) || 0;
        const totalField = row.querySelector('.plan-total');
        const calc = row.querySelector('.crm-plan-calc');
        if (!totalField.value && (down || monthly || months)) {
            totalField.value = Math.round((down + monthly * months) * 100) / 100;
        }
        const total = Number(totalField.value) || 0;
        calc.textContent = months > 0
            ? `${crmMoney(down)} down + ${crmMoney(monthly)} Ã— ${months} months = ${crmMoney(total)}`
            : (total ? `One-time total ${crmMoney(total)}` : 'Fill the fields to see the breakdown');
    };
    row.querySelectorAll('input').forEach(input => input.addEventListener('input', recalc));
    recalc();
};

window.removePlanRow = function (button) {
    const row = button.closest('.crm-plan-row');
    if (row) row.remove();
};

function renderPlanRows(plans) {
    const wrap = document.getElementById('servicePlanRows');
    if (!wrap) return;
    wrap.innerHTML = '';
    (plans || []).forEach(plan => window.addPlanRow(plan));
}

function collectPlanRows() {
    const rows = [];
    document.querySelectorAll('#servicePlanRows .crm-plan-row').forEach(row => {
        const name = row.querySelector('.plan-name').value.trim();
        const down = Number(row.querySelector('.plan-down').value) || 0;
        const monthly = Number(row.querySelector('.plan-monthly').value) || 0;
        const months = Math.max(0, Math.round(Number(row.querySelector('.plan-months').value) || 0));
        const rawTotal = row.querySelector('.plan-total').value;
        const total = rawTotal === '' ? (down + monthly * months) : Number(rawTotal);
        if (!name) return; // an unnamed row is treated as "not filled in"
        rows.push({
            id: row.getAttribute('data-plan-id') || null,
            plan_name: name,
            down_payment: down,
            monthly_installment: monthly,
            total_months: months,
            total_cost: isFinite(total) ? total : (down + monthly * months),
            is_active: row.querySelector('.plan-active').checked
        });
    });
    return rows;
}

// Deletes plans the admin removed, updates the ones that stayed and inserts the
// new ones. Runs with the admin's own token, so the RLS policy on
// public.service_plans decides whether the write happens.
async function saveServicePlans(serviceId, rows) {
    const { data: existing, error: readError } = await window.supabaseClient
        .from('service_plans').select('id').eq('service_id', serviceId);
    if (readError) throw new Error(planErrorMessage(readError));

    const keepIds = rows.map(row => row.id).filter(Boolean);
    const toDelete = (existing || []).map(plan => plan.id).filter(id => keepIds.indexOf(id) === -1);
    if (toDelete.length) {
        const { error } = await window.supabaseClient.from('service_plans').delete().in('id', toDelete);
        if (error) throw new Error(planErrorMessage(error));
    }

    for (let index = 0; index < rows.length; index += 1) {
        const row = rows[index];
        const payload = {
            service_id: serviceId,
            plan_name: row.plan_name,
            down_payment: row.down_payment,
            monthly_installment: row.monthly_installment,
            total_months: row.total_months,
            total_cost: row.total_cost,
            is_active: row.is_active,
            sort_order: index
        };
        const query = row.id
            ? window.supabaseClient.from('service_plans').update(payload).eq('id', row.id)
            : window.supabaseClient.from('service_plans').insert([payload]);
        const { error } = await query;
        if (error) throw new Error(planErrorMessage(error));
    }
}

/* ============================================================
   CRM â€” MANAGE SERVICES & MANAGE OFFERS (phase 1)
   Tables: public.offers / public.services
   SQL:    supabase/migrations/20261210_crm_services_offers_orders.sql
   ============================================================ */

const CRM_MIGRATION_FILE = 'supabase/migrations/20261210_crm_services_offers_orders.sql';
let crmOffersCache = [];
let crmServicesCache = [];
let crmPlansCache = [];

function escapeAdminHtml(value) {
    return String(value === null || value === undefined ? '' : value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function crmMoney(value) {
    const num = Number(value);
    if (!isFinite(num)) return 'â€”';
    return 'PKR ' + num.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

function crmDate(value) {
    if (!value) return 'â€”';
    const d = new Date(value);
    return isNaN(d.getTime()) ? 'â€”' : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

function crmStatusPill(isActive) {
    return isActive
        ? '<span class="admin-status-pill on"><i class="fas fa-check"></i> Active</span>'
        : '<span class="admin-status-pill off"><i class="fas fa-eye-slash"></i> Hidden</span>';
}

function crmTableMessage(text, isError) {
    return `<p class="admin-table-empty${isError ? ' admin-table-error' : ''}">${text}</p>`;
}

// PostgREST answers "200 OK" with zero rows when RLS filters a write.
// Treat that as a configuration error instead of a false "Saved!" message.
function crmWriteError(error, rows, table) {
    const message = (error && error.message) || '';
    if (error) {
        if (error.code === '42P01' || /does not exist/i.test(message)) {
            return new Error(`The "${table}" table does not exist yet. Run ${CRM_MIGRATION_FILE} in the Supabase SQL Editor.`);
        }
        return error;
    }
    if (!rows || rows.length === 0) {
        return new Error(`Nothing was saved â€” the "${table}" row level security policies are blocking this account. Run ${CRM_MIGRATION_FILE} in the Supabase SQL Editor and make sure this user's profiles.role is "admin".`);
    }
    return null;
}

async function fetchCrmOffers() {
    const { data, error } = await window.supabaseClient
        .from('offers')
        .select('*')
        .order('created_at', { ascending: false });
    if (error) {
        console.error('Offers load failed:', error);
        return { data: crmOffersCache, error };
    }
    crmOffersCache = data || [];
    return { data: crmOffersCache, error: null };
}

// Only active offers are selectable, plus the offer a service is already
// linked to (so editing a service never silently drops an inactive offer).
function renderCrmOfferOptions(offers, includeId) {
    const select = document.getElementById('serviceOffer');
    if (!select) return;
    const previous = select.value;
    const usable = (offers || []).filter(o => o.is_active || o.id === includeId);
    select.innerHTML = '<option value="">â€” No offer â€”</option>' + usable.map(o =>
        `<option value="${escapeAdminHtml(o.id)}">${escapeAdminHtml(o.title || 'Untitled offer')}${o.is_active ? '' : ' (inactive)'}</option>`
    ).join('');
    const wanted = includeId || previous;
    if (wanted && Array.prototype.some.call(select.options, opt => opt.value === wanted)) {
        select.value = wanted;
    }
}


console.log('âœ… admin.js loaded successfully (Full Version with Fixes).');

/* ============================================================
   CRM â€” ORDERS FROM OUTSIDER (client inquiries, phase 2)
   A client sends an inquiry from the dashboard; the admin reads it
   here and moves it pending -> in_discussion -> deal_done/cancelled.
   Table: public.inquiries
   SQL:   supabase/migrations/20261211_inquiries_client_orders.sql
   ============================================================ */

const INQUIRIES_MIGRATION = 'supabase/migrations/20261211_inquiries_client_orders.sql';
let crmInquiriesCache = [];
// Name lookups kept from the last inquiries render, so the Deal Done form can
// pre-fill the client + service without another round trip.
let crmInquiryProfiles = {};
let crmInquiryServices = {};

function crmInquiryStatusPill(status) {
    const labels = {
        pending: 'Pending',
        in_discussion: 'In Discussion',
        deal_done: 'Deal Done',
        cancelled: 'Cancelled'
    };
    const icons = {
        pending: 'fa-hourglass-half',
        in_discussion: 'fa-comments',
        deal_done: 'fa-handshake',
        cancelled: 'fa-ban'
    };
    const key = String(status || 'pending').toLowerCase();
    const safe = labels[key] ? key : 'pending';
    return `<span class="admin-status-pill ${safe}"><i class="fas ${icons[safe]}"></i> ${labels[safe]}</span>`;
}

// PostgREST answers "200 OK" with zero rows when RLS filters a write, so a
// status change that silently touched nothing must not look like success.
function crmInquiryWriteError(error, rows) {
    const message = (error && error.message) || '';
    if (error) {
        if (error.code === '42P01' || /does not exist/i.test(message)) {
            return new Error(`The "inquiries" table does not exist yet. Run ${INQUIRIES_MIGRATION} in the Supabase SQL Editor.`);
        }
        return error;
    }
    if (!rows || rows.length === 0) {
        return new Error(`Nothing was saved â€” the "inquiries" row level security policies are blocking this account. Run ${INQUIRIES_MIGRATION} in the Supabase SQL Editor and make sure this user's profiles.role is "admin".`);
    }
    return null;
}

async function loadAdminInquiries() {
    const wrap = document.getElementById('adminInquiriesTableWrap');
    if (!wrap) return;
    wrap.innerHTML = crmTableMessage('Loading client inquiriesâ€¦');

    const { data, error } = await window.supabaseClient
        .from('inquiries')
        .select('*')
        .order('created_at', { ascending: false });

    if (error) {
        wrap.innerHTML = crmTableMessage(
            `${escapeAdminHtml(error.message || 'Could not load client inquiries.')}<br><small>If the table does not exist yet, run ${escapeAdminHtml(INQUIRIES_MIGRATION)} in the Supabase SQL Editor.</small>`,
            true
        );
        return;
    }

    crmInquiriesCache = data || [];
    if (!crmInquiriesCache.length) {
        wrap.innerHTML = crmTableMessage('No client inquiries yet. Inquiries placed from the client dashboard appear here.');
        return;
    }

    // inquiries has no FK to public.profiles, so the client name/email and the
    // service names are resolved with two extra lookups instead of an embed.
    const userIds = [...new Set(crmInquiriesCache.map(i => i.user_id).filter(Boolean))];
    const serviceIds = [...new Set(crmInquiriesCache.map(i => i.service_id).filter(Boolean))];

    const [profilesRes, servicesRes] = await Promise.all([
        userIds.length
            ? window.supabaseClient.from('profiles').select('id, name, email').in('id', userIds)
            : Promise.resolve({ data: [], error: null }),
        serviceIds.length
            ? window.supabaseClient.from('services').select('id, name, base_price').in('id', serviceIds)
            : Promise.resolve({ data: [], error: null })
    ]);

    if (profilesRes.error) console.warn('Inquiry client lookup failed:', profilesRes.error.message);
    if (servicesRes.error) console.warn('Inquiry service lookup failed:', servicesRes.error.message);

    const profileById = {};
    (profilesRes.data || []).forEach(p => { profileById[p.id] = p; });
    const serviceById = {};
    (servicesRes.data || []).forEach(s => { serviceById[s.id] = s; });
    crmInquiryProfiles = profileById;
    crmInquiryServices = serviceById;

    // Installment plan names for the "Plan" column (public.service_plans).
    const planIds = [...new Set(crmInquiriesCache.map(i => i.plan_id).filter(Boolean))];
    const missingPlanIds = planIds.filter(id => !(crmPlansCache || []).some(p => p.id === id));
    if (missingPlanIds.length) {
        const { data: planRows, error: planError } = await window.supabaseClient
            .from('service_plans')
            .select('id, plan_name, total_months, monthly_installment, total_cost')
            .in('id', missingPlanIds);
        if (planError) console.warn('Inquiry plan lookup failed:', planError.message);
        if (planRows && planRows.length) crmPlansCache = (crmPlansCache || []).concat(planRows);
    }
    const planById = {};
    (crmPlansCache || []).forEach(p => { planById[p.id] = p; });

    wrap.innerHTML = `
        <table class="admin-table">
            <thead>
                <tr>
                    <th>Client</th>
                    <th>Service</th>
                    <th>Plan</th>
                    <th>Message</th>
                    <th>Date</th>
                    <th>Status</th>
                    <th style="text-align:right;">Actions</th>
                </tr>
            </thead>
            <tbody>
                ${crmInquiriesCache.map(item => {
                    const profile = item.user_id ? profileById[item.user_id] : null;
                    const service = item.service_id ? serviceById[item.service_id] : null;
                    const settingPlan = item.plan_id ? planById[item.plan_id] : null;
                    const planCell = item.plan_id
                        ? (settingPlan
                            ? `<span class="cell-title">${escapeAdminHtml(settingPlan.plan_name || 'Plan')}</span><br><span class="cell-muted">${settingPlan.total_months > 0
                                ? `${crmMoney(settingPlan.monthly_installment)} Ã— ${settingPlan.total_months} mo`
                                : crmMoney(settingPlan.total_cost)}</span>`
                            : '<span class="cell-muted">Deleted plan</span>')
                        : '<span class="cell-muted">One-time</span>';
                    const status = String(item.status || 'pending').toLowerCase();
                    const id = escapeAdminHtml(item.id);
                    // Legacy contact-form rows have no user_id: fall back to the
                    // name / email columns that table already stores.
                    const clientName = (profile && profile.name) || item.name || 'Unknown client';
                    const clientEmail = (profile && profile.email) || item.email
                        || (item.user_id ? 'User ID ' + escapeAdminHtml(String(item.user_id).slice(0, 8)) + 'â€¦' : 'No account linked');
                    const serviceName = service
                        ? service.name
                        : (item.service_id ? 'Deleted service' : 'No service selected');
                    return `
                    <tr>
                        <td>
                            <span class="cell-title">${escapeAdminHtml(clientName)}</span>
                            <span class="cell-muted">${escapeAdminHtml(clientEmail)}</span>
                        </td>
                        <td class="cell-muted">${escapeAdminHtml(serviceName)}</td>
                        <td>${planCell}</td>
                        <td><span class="cell-message">${escapeAdminHtml(item.message || 'â€”')}</span></td>
                        <td class="cell-muted">${crmDate(item.created_at)}</td>
                        <td>${crmInquiryStatusPill(status)}</td>
                        <td>
                            <div class="cell-actions">
                                <button type="button" class="btn btn-outline inquiry-action-btn" title="Mark this inquiry as being discussed with the client" onclick="updateInquiryStatus('${id}', 'in_discussion')"><i class="fas fa-comments"></i> Mark as In Discussion</button>
                                <button type="button" class="btn btn-primary inquiry-action-btn" title="Open the Deal Done form and create the order" onclick="openDealDoneModal('${id}')"><i class="fas fa-handshake"></i> Mark as Deal Done</button>
                                ${status === 'cancelled' ? '' : `<button type="button" class="icon-btn delete-btn" title="Cancel this inquiry" onclick="updateInquiryStatus('${id}', 'cancelled')"><i class="fas fa-ban"></i></button>`}
                            </div>
                        </td>
                    </tr>`;
                }).join('')}
            </tbody>
        </table>`;
}
window.loadAdminInquiries = loadAdminInquiries;

window.updateInquiryStatus = async function (id, status) {
    const allowed = ['pending', 'in_discussion', 'deal_done', 'cancelled'];
    if (allowed.indexOf(status) === -1) return;
    if (status === 'cancelled' && !confirm('Mark this inquiry as cancelled?')) return;

    const { data, error } = await window.supabaseClient
        .from('inquiries')
        .update({ status: status })
        .eq('id', id)
        .select('id');

    const failure = crmInquiryWriteError(error, data);
    if (failure) { alert('Error: ' + failure.message); return; }
    await loadAdminInquiries();
};

/* ============================================================
   CRM â€” PHASE 3: DEAL DONE, CONFIRMED ORDERS, REVENUE, SLIPS
   An inquiry becomes an order row when the admin completes the Deal Done
   form. Orders live in public.orders, printable slips in public.slips.
   SQL: supabase/migrations/20261212_crm_deals_orders_revenue.sql
   ============================================================ */

const DEALS_MIGRATION = 'supabase/migrations/20261212_crm_deals_orders_revenue.sql';
const ORDER_STATUS_LABELS = { in_process: 'In Process', completed: 'Completed', cancelled: 'Cancelled' };
const ORDER_STATUS_ICONS = { in_process: 'fa-gears', completed: 'fa-circle-check', cancelled: 'fa-ban' };
const ORDER_PAYMENT_LABELS = { unpaid: 'Unpaid', partial: 'Partially Paid', paid: 'Paid' };
const ORDER_PAYMENT_ICONS = { unpaid: 'fa-clock', partial: 'fa-hourglass-half', paid: 'fa-check' };
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let crmOrdersCache = [];
let crmOrderProfiles = {};
let crmOrderServices = {};
let crmOrdersView = 'in_process';
let crmLastSlip = null;
let crmLastSlipRow = null;

function crmOrderStatusPill(status) {
    const key = String(status || 'in_process').toLowerCase();
    const safe = ORDER_STATUS_LABELS[key] ? key : 'in_process';
    return `<span class="admin-status-pill ${safe}"><i class="fas ${ORDER_STATUS_ICONS[safe]}"></i> ${ORDER_STATUS_LABELS[safe]}</span>`;
}

function crmPaymentPill(status) {
    const key = String(status || 'unpaid').toLowerCase();
    const safe = ORDER_PAYMENT_LABELS[key] ? key : 'unpaid';
    return `<span class="admin-status-pill ${safe}"><i class="fas ${ORDER_PAYMENT_ICONS[safe]}"></i> ${ORDER_PAYMENT_LABELS[safe]}</span>`;
}

// PostgREST answers "200 OK" with zero rows when RLS filters a write, so a
// silent no-op must never be reported as success.
function crmOrderWriteError(error, rows) {
    const message = (error && error.message) || '';
    if (error) {
        if (error.code === '42P01' || /does not exist/i.test(message)) {
            return new Error(`The "orders" table is missing its phase 3 columns. Run ${DEALS_MIGRATION} in the Supabase SQL Editor.`);
        }
        if (error.code === '42703' || /column .* does not exist/i.test(message)) {
            return new Error(`This project's orders table is out of date. Run ${DEALS_MIGRATION} in the Supabase SQL Editor.`);
        }
        return error;
    }
    if (!rows || rows.length === 0) {
        return new Error(`Nothing was saved â€” the "orders" row level security policies are blocking this account. Run ${DEALS_MIGRATION} in the Supabase SQL Editor and make sure this user's profiles.role is "admin".`);
    }
    return null;
}

function crmPaymentStatusFor(total, advance) {
    if (total > 0 && advance >= total) return 'paid';
    if (advance > 0) return 'partial';
    return 'unpaid';
}

function crmMoneyValue(value) {
    return Number(value || 0);
}

async function fetchCrmOrders() {
    const { data, error } = await window.supabaseClient
        .from('orders')
        .select('*')
        .order('created_at', { ascending: false });
    if (error) return { data: [], error: error };
    crmOrdersCache = data || [];
    return { data: crmOrdersCache, error: null };
}

// orders has no FK to public.profiles, so client + service names come from two
// batched lookups (same approach as the inquiries table).
async function resolveOrderNames() {
    const userIds = [...new Set(crmOrdersCache.map(o => o.user_id).filter(Boolean))];
    const serviceIds = [...new Set(crmOrdersCache.map(o => o.service_id).filter(Boolean))];

    const [profilesRes, servicesRes] = await Promise.all([
        userIds.length
            ? window.supabaseClient.from('profiles').select('id, name, email').in('id', userIds)
            : Promise.resolve({ data: [], error: null }),
        serviceIds.length
            ? window.supabaseClient.from('services').select('id, name, base_price').in('id', serviceIds)
            : Promise.resolve({ data: [], error: null })
    ]);

    if (profilesRes.error) console.warn('Order client lookup failed:', profilesRes.error.message);
    if (servicesRes.error) console.warn('Order service lookup failed:', servicesRes.error.message);

    crmOrderProfiles = {};
    (profilesRes.data || []).forEach(p => { crmOrderProfiles[p.id] = p; });
    crmOrderServices = {};
    (servicesRes.data || []).forEach(s => { crmOrderServices[s.id] = s; });
}

/* ---------- CONFIRMED ORDERS (ðŸ“¦ tab) ---------- */

async function loadAdminOrders() {
    const wrap = document.getElementById('adminOrdersTableWrap');
    if (!wrap) return;
    wrap.innerHTML = crmTableMessage('Loading confirmed ordersâ€¦');

    const { error } = await fetchCrmOrders();
    if (error) {
        wrap.innerHTML = crmTableMessage(
            `${escapeAdminHtml(error.message || 'Could not load orders.')}<br><small>If the phase 3 columns are missing, run ${escapeAdminHtml(DEALS_MIGRATION)} in the Supabase SQL Editor.</small>`,
            true
        );
        return;
    }

    await resolveOrderNames();
    renderAdminOrdersTable();
}
window.loadAdminOrders = loadAdminOrders;

window.switchOrderView = function (view) {
    crmOrdersView = view === 'completed' ? 'completed' : 'in_process';
    const inProcessBtn = document.getElementById('btnOrdersInProcess');
    const completedBtn = document.getElementById('btnOrdersCompleted');
    if (inProcessBtn) inProcessBtn.classList.toggle('active', crmOrdersView === 'in_process');
    if (completedBtn) completedBtn.classList.toggle('active', crmOrdersView === 'completed');
    renderAdminOrdersTable();
};

function renderAdminOrdersTable() {
    const wrap = document.getElementById('adminOrdersTableWrap');
    if (!wrap) return;

    const heading = document.getElementById('ordersViewHeading');
    if (heading) heading.textContent = crmOrdersView === 'completed' ? 'Completed Orders' : 'In Process Orders';

    const all = crmOrdersCache || [];
    const inProcess = all.filter(o => String(o.status).toLowerCase() === 'in_process');
    const completed = all.filter(o => String(o.status).toLowerCase() === 'completed');

    // Workload counts on the sub-tabs.
    const inProcessBtn = document.getElementById('btnOrdersInProcess');
    const completedBtn = document.getElementById('btnOrdersCompleted');
    if (inProcessBtn) inProcessBtn.textContent = `ðŸ› ï¸ In Process (${inProcess.length})`;
    if (completedBtn) completedBtn.textContent = `âœ… Completed (${completed.length})`;

    const rows = crmOrdersView === 'completed' ? completed : inProcess;
    if (!rows.length) {
        wrap.innerHTML = crmTableMessage(crmOrdersView === 'completed'
            ? 'No completed orders yet. Finish an in-process order and it moves here.'
            : 'No orders in process. Mark an inquiry as Deal Done to create the first one.');
        return;
    }

    wrap.innerHTML = `
        <table class="admin-table">
            <thead>
                <tr>
                    <th>Order ID</th>
                    <th>Client</th>
                    <th>Service</th>
                    <th>Total Amount</th>
                    <th>Expected Date</th>
                    <th>Status</th>
                    <th style="text-align:right;">Actions</th>
                </tr>
            </thead>
            <tbody>${rows.map(renderAdminOrderRow).join('')}</tbody>
        </table>`;
}

function renderAdminOrderRow(order) {
    const profile = order.user_id ? crmOrderProfiles[order.user_id] : null;
    const service = order.service_id ? crmOrderServices[order.service_id] : null;
    const clientName = (profile && profile.name) || order.party_name || 'Client';
    const clientEmail = (profile && profile.email)
        || (order.user_id ? 'User ' + String(order.user_id).slice(0, 8) + 'â€¦' : 'No account linked');
    const serviceName = service ? service.name : (order.service_id ? 'Deleted service' : 'No service');
    const total = crmMoneyValue(order.total_amount);
    const advance = crmMoneyValue(order.advance_paid);
    const id = escapeAdminHtml(order.id);
    const actions = crmOrdersView === 'completed'
        ? `<button type="button" class="btn btn-outline inquiry-action-btn" title="Open the slip generator for this order" onclick="openSlipForOrder('${id}')"><i class="fas fa-file-invoice"></i> Slip</button>`
        : `<button type="button" class="btn btn-primary inquiry-action-btn" title="Mark this order as delivered" onclick="completeAdminOrder('${id}')"><i class="fas fa-check-double"></i> Mark as Completed</button>
           <button type="button" class="icon-btn delete-btn" title="Cancel this order" onclick="cancelAdminOrder('${id}')"><i class="fas fa-ban"></i></button>`;
    return `
    <tr>
        <td>
            <span class="cell-title">${escapeAdminHtml(order.order_id_string || 'â€”')}</span>
            <span class="cell-muted">${crmDate(order.created_at)}</span>
        </td>
        <td>
            <span class="cell-title">${escapeAdminHtml(order.party_name || clientName)}</span>
            <span class="cell-muted">${escapeAdminHtml(clientEmail)}</span>
        </td>
        <td class="cell-muted">${escapeAdminHtml(serviceName)}</td>
        <td>
            <span class="cell-title">${crmMoney(total)}</span>
            <span class="cell-muted">Advance ${crmMoney(advance)}</span>
        </td>
        <td class="cell-muted">${crmDate(order.expected_delivery_date)}</td>
        <td>${crmOrderStatusPill(order.status)} ${crmPaymentPill(order.payment_status)}</td>
        <td><div class="cell-actions">${actions}</div></td>
    </tr>`;
}

window.completeAdminOrder = async function (id) {
    if (!confirm('Mark this order as completed? It moves to the Completed tab and counts as earned revenue.')) return;
    const { data, error } = await window.supabaseClient
        .from('orders')
        .update({ status: 'completed' })
        .eq('id', id)
        .select('id');
    const failure = crmOrderWriteError(error, data);
    if (failure) { alert('Error: ' + failure.message); return; }
    await Promise.all([loadAdminOrders(), loadAdminRevenue()]);
};

window.cancelAdminOrder = async function (id) {
    if (!confirm('Cancel this order? It stays on record and counts as cancelled revenue.')) return;
    const { data, error } = await window.supabaseClient
        .from('orders')
        .update({ status: 'cancelled' })
        .eq('id', id)
        .select('id');
    const failure = crmOrderWriteError(error, data);
    if (failure) { alert('Error: ' + failure.message); return; }
    await Promise.all([loadAdminOrders(), loadAdminRevenue()]);
};

/* ---------- REVENUE (ðŸ’° tab) ---------- */

async function loadAdminRevenue() {
    const wrap = document.getElementById('revenueTableWrap');
    if (!wrap) return;
    wrap.innerHTML = crmTableMessage('Calculating revenueâ€¦');

    const { error } = await fetchCrmOrders();
    if (error) {
        wrap.innerHTML = crmTableMessage(
            `${escapeAdminHtml(error.message || 'Could not load revenue.')}<br><small>If the phase 3 columns are missing, run ${escapeAdminHtml(DEALS_MIGRATION)} in the Supabase SQL Editor.</small>`,
            true
        );
        return;
    }

    const totals = {
        in_process: { sum: 0, count: 0 },
        completed: { sum: 0, count: 0 },
        cancelled: { sum: 0, count: 0 }
    };
    let advanceCollected = 0;

    (crmOrdersCache || []).forEach(order => {
        const key = String(order.status || 'in_process').toLowerCase();
        const bucket = totals[key] || totals.in_process;
        bucket.sum += crmMoneyValue(order.total_amount);
        bucket.count += 1;
        // A cancelled order returns nothing, so its advance is not "collected".
        if (key !== 'cancelled') advanceCollected += crmMoneyValue(order.advance_paid);
    });

    const setText = function (id, text) {
        const el = document.getElementById(id);
        if (el) el.textContent = text;
    };
    const plural = function (count, label) {
        return count + ' ' + label + (count === 1 ? '' : 's');
    };

    setText('revExpected', crmMoney(totals.in_process.sum));
    setText('revEarned', crmMoney(totals.completed.sum));
    setText('revLost', crmMoney(totals.cancelled.sum));
    setText('revExpectedCount', plural(totals.in_process.count, 'in process order'));
    setText('revEarnedCount', plural(totals.completed.count, 'completed order'));
    setText('revLostCount', plural(totals.cancelled.count, 'cancelled order'));

    if (!crmOrdersCache.length) {
        wrap.innerHTML = crmTableMessage('No orders yet. Orders appear here as soon as an inquiry is marked Deal Done.');
        return;
    }

    await resolveOrderNames();

    wrap.innerHTML = `
        <table class="admin-table">
            <thead>
                <tr>
                    <th>Order ID</th>
                    <th>Client</th>
                    <th>Service</th>
                    <th>Status</th>
                    <th>Total</th>
                    <th>Advance</th>
                    <th>Balance</th>
                    <th>Payment</th>
                    <th>Date</th>
                </tr>
            </thead>
            <tbody>${crmOrdersCache.map(renderRevenueRow).join('')}</tbody>
        </table>
        <p class="revenue-footnote"><i class="fas fa-wallet"></i> Advance collected on live and completed orders: <strong>${crmMoney(advanceCollected)}</strong></p>`;
}
window.loadAdminRevenue = loadAdminRevenue;

function renderRevenueRow(order) {
    const profile = order.user_id ? crmOrderProfiles[order.user_id] : null;
    const service = order.service_id ? crmOrderServices[order.service_id] : null;
    const clientName = (profile && profile.name) || order.party_name || 'Client';
    const serviceName = service ? service.name : (order.service_id ? 'Deleted service' : 'No service');
    const total = crmMoneyValue(order.total_amount);
    const advance = crmMoneyValue(order.advance_paid);
    return `
    <tr>
        <td><span class="cell-title">${escapeAdminHtml(order.order_id_string || 'â€”')}</span></td>
        <td class="cell-muted">${escapeAdminHtml(clientName)}</td>
        <td class="cell-muted">${escapeAdminHtml(serviceName)}</td>
        <td>${crmOrderStatusPill(order.status)}</td>
        <td class="cell-title">${crmMoney(total)}</td>
        <td class="cell-muted">${crmMoney(advance)}</td>
        <td class="cell-muted">${crmMoney(total - advance)}</td>
        <td>${crmPaymentPill(order.payment_status)}</td>
        <td class="cell-muted">${crmDate(order.created_at)}</td>
    </tr>`;
}

/* ---------- DEAL DONE -> CREATE ORDER ---------- */

function crmDefaultDeliveryDate() {
    const d = new Date();
    d.setDate(d.getDate() + 14);
    const pad = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

// payment_status is derived, never typed: 0 -> unpaid, 0 < x < total -> partial,
// x >= total -> paid.
function updateDealPaymentStatus() {
    const field = document.getElementById('dealPaymentStatus');
    if (!field) return;
    const totalEl = document.getElementById('dealTotalAmount');
    const advanceEl = document.getElementById('dealAdvancePaid');
    const total = Number((totalEl && totalEl.value) || 0);
    const advance = Number((advanceEl && advanceEl.value) || 0);
    const key = crmPaymentStatusFor(total, advance);
    field.value = ORDER_PAYMENT_LABELS[key]
        + (key === 'partial' ? ' â€” balance ' + crmMoney(total - advance) : '');
}

// inquiries.id is a uuid on a project created by 20261211, but this project's
// legacy inquiries table uses a bigint identity column. PostgREST returns that
// as a JSON number while an onclick attribute hands us a string, so every
// lookup compares stringified ids instead of using === on the raw values.
function crmFindInquiry(inquiryId) {
    const wanted = String(inquiryId == null ? '' : inquiryId);
    return (crmInquiriesCache || []).find(i => String(i.id) === wanted) || null;
}

window.openDealDoneModal = async function (inquiryId) {
    const inquiry = crmFindInquiry(inquiryId);
    if (!inquiry) {
        alert('That inquiry is no longer in the list. Please refresh and try again.');
        return;
    }

    // One order per inquiry: never create a duplicate by double-clicking.
    const existing = await window.supabaseClient
        .from('orders')
        .select('id, order_id_string')
        .eq('inquiry_id', inquiryId)
        .limit(1);
    if (!existing.error && existing.data && existing.data.length) {
        alert('This inquiry already has order ' + (existing.data[0].order_id_string || existing.data[0].id)
            + '. Manage it in the Confirmed Orders tab.');
        return;
    }

    const profile = inquiry.user_id ? crmInquiryProfiles[inquiry.user_id] : null;
    const service = inquiry.service_id ? crmInquiryServices[inquiry.service_id] : null;
    const clientName = (profile && (profile.name || profile.email)) || inquiry.name || 'Unknown client';

    const set = function (id, value) {
        const el = document.getElementById(id);
        if (el) el.value = value;
    };
    set('dealInquiryId', inquiry.id);
    set('dealClientName', clientName);
    set('dealServiceName', service ? (service.name || 'Service') : 'No service selected');
    set('dealPartyName', clientName);
    set('dealTotalAmount', service && service.base_price ? service.base_price : '');
    set('dealAdvancePaid', 0);
    set('dealExpectedDate', crmDefaultDeliveryDate());
    set('dealOrderDetails', inquiry.message || '');
    updateDealPaymentStatus();
    clearAuthStatus('dealDoneStatus');

    openPageModal('dealDoneModal');
};

const dealDoneForm = document.getElementById('dealDoneForm');
if (dealDoneForm) {
    ['dealTotalAmount', 'dealAdvancePaid'].forEach(function (id) {
        const el = document.getElementById(id);
        if (el) el.addEventListener('input', updateDealPaymentStatus);
    });

    dealDoneForm.addEventListener('submit', async function (e) {
        e.preventDefault();
        const btn = document.getElementById('dealSubmitBtn');
        const originalText = btn ? btn.innerHTML : '';
        const inquiryId = slipFieldValue('dealInquiryId');
        const partyName = slipFieldValue('dealPartyName');
        const details = slipFieldValue('dealOrderDetails');
        const expected = slipFieldValue('dealExpectedDate') || null;
        const total = Number(slipFieldValue('dealTotalAmount'));
        const advance = Number(slipFieldValue('dealAdvancePaid') || 0);

        if (!inquiryId) {
            setAuthStatus('dealDoneStatus', 'error', 'Open this form from an inquiry row.');
            return;
        }
        if (!partyName) {
            setAuthStatus('dealDoneStatus', 'error', 'Enter the party name.');
            return;
        }
        if (!isFinite(total) || total <= 0) {
            setAuthStatus('dealDoneStatus', 'error', 'Enter a total amount greater than zero.');
            return;
        }
        if (!isFinite(advance) || advance < 0 || advance > total) {
            setAuthStatus('dealDoneStatus', 'error', 'The advance must be between 0 and the total amount.');
            return;
        }
        if (details.length < 5) {
            setAuthStatus('dealDoneStatus', 'error', 'Describe what has to be delivered (at least 5 characters).');
            return;
        }

        const inquiry = crmFindInquiry(inquiryId);
        const payload = {
            user_id: inquiry ? inquiry.user_id : null,
            service_id: inquiry ? inquiry.service_id : null,
            inquiry_id: inquiryId,
            party_name: partyName,
            total_amount: total,
            advance_paid: advance,
            payment_status: crmPaymentStatusFor(total, advance),
            order_details: details,
            expected_delivery_date: expected,
            status: 'in_process'
        };
        // order_id_string is generated by the phase 3 trigger (NN-ORD-2026-001).

        if (btn) { btn.disabled = true; btn.innerHTML = 'Creating orderâ€¦'; }
        try {
            const { data, error } = await window.supabaseClient
                .from('orders')
                .insert([payload])
                .select('id, order_id_string');
            const failure = crmOrderWriteError(error, data);
            if (failure) throw failure;
            const order = data[0];

            const { data: updated, error: statusError } = await window.supabaseClient
                .from('inquiries')
                .update({ status: 'deal_done' })
                .eq('id', inquiryId)
                .select('id');
            const statusFailure = crmInquiryWriteError(statusError, updated);

            closePageModal('dealDoneModal');
            dealDoneForm.reset();
            if (statusFailure) {
                alert('Order ' + (order.order_id_string || order.id) + ' created, but the inquiry could not be marked Deal Done: ' + statusFailure.message);
            } else {
                alert('âœ… Order ' + (order.order_id_string || order.id) + ' created and the inquiry marked Deal Done.');
            }
            await Promise.all([loadAdminInquiries(), loadAdminOrders(), loadAdminRevenue()]);
        } catch (err) {
            const raw = (err && err.message) || 'Could not create the order.';
            setAuthStatus('dealDoneStatus', 'error', escapeAdminHtml(raw));
        } finally {
            if (btn) { btn.disabled = false; btn.innerHTML = originalText; }
        }
    });
}

/* ---------- SMART SLIP GENERATOR (ðŸ§¾ tab) ---------- */

// Generic field readers, shared by the Deal Done form and the slip form.
function slipFieldValue(id) {
    const el = document.getElementById(id);
    return el ? String(el.value == null ? '' : el.value).trim() : '';
}

function slipFieldAmount(id) {
    const raw = slipFieldValue(id);
    const num = Number(raw);
    return isFinite(num) ? num : 0;
}

function slipOrderQuery() {
    return window.supabaseClient
        .from('orders')
        .select('id, order_id_string, user_id, service_id, party_name, total_amount, advance_paid, payment_status, expected_delivery_date, created_at');
}

// Accepts an order uuid, an "NN-ORD-2026-001" string or a client user id.
async function resolveOrderForSlip(reference) {
    const raw = String(reference || '').trim();
    if (!raw) return null;
    const isUuid = UUID_RE.test(raw);

    if (isUuid) {
        const byId = await slipOrderQuery().eq('id', raw).maybeSingle();
        if (!byId.error && byId.data) return byId.data;
    }

    const byString = await slipOrderQuery().eq('order_id_string', raw).maybeSingle();
    if (!byString.error && byString.data) return byString.data;

    if (isUuid) {
        const byUser = await slipOrderQuery()
            .eq('user_id', raw)
            .order('created_at', { ascending: false })
            .limit(1);
        if (!byUser.error && byUser.data && byUser.data.length) return byUser.data[0];
    }

    return null;
}

// One slip per order: an existing row is refreshed instead of duplicated, so
// re-generating or "Send to dashboard" never piles up copies.
async function saveSlipRecord(orderRow, slipData) {
    const payload = { slip_data: slipData };
    if (orderRow && orderRow.id) payload.order_id = orderRow.id;

    if (payload.order_id) {
        const existing = await window.supabaseClient
            .from('slips')
            .select('id')
            .eq('order_id', payload.order_id)
            .order('created_at', { ascending: false })
            .limit(1);

        if (!existing.error && existing.data && existing.data.length) {
            const updated = await window.supabaseClient
                .from('slips')
                .update({ slip_data: slipData })
                .eq('id', existing.data[0].id)
                .select('id, order_id, slip_data, created_at');
            return {
                row: updated.data && updated.data[0] ? updated.data[0] : null,
                error: updated.error
            };
        }
    }

    const inserted = await window.supabaseClient
        .from('slips')
        .insert([payload])
        .select('id, order_id, slip_data, created_at');

    return {
        row: inserted.data && inserted.data[0] ? inserted.data[0] : null,
        error: inserted.error
    };
}

function readSlipForm() {
    const total = slipFieldAmount('slipTotalAmount');
    const advance = slipFieldAmount('slipAdvancePaid');
    const rate = slipFieldAmount('slipExchangeRate');
    const today = new Date();
    const pad = function (n) { return String(n).padStart(2, '0'); };
    const fallbackNumber = 'SLIP-' + today.getFullYear() + pad(today.getMonth() + 1) + pad(today.getDate())
        + '-' + String(Math.floor(Math.random() * 900) + 100);

    return {
        slipNumber: slipFieldValue('slipNumber') || fallbackNumber,
        date: crmDate(today),
        orderId: slipFieldValue('slipOrderId'),
        partyId: slipFieldValue('slipPartyId'),
        companyName: slipFieldValue('slipCompanyName'),
        companyAddress: slipFieldValue('slipCompanyAddress'),
        companyPhone: slipFieldValue('slipCompanyPhone'),
        companyEmail: slipFieldValue('slipCompanyEmail'),
        companyWebsite: slipFieldValue('slipCompanyWebsite'),
        clientName: slipFieldValue('slipClientName'),
        clientCompany: slipFieldValue('slipClientCompany'),
        clientAddress: slipFieldValue('slipClientAddress'),
        clientPhone: slipFieldValue('slipClientPhone'),
        clientEmail: slipFieldValue('slipClientEmail'),
        bankName: slipFieldValue('slipBankName'),
        accountTitle: slipFieldValue('slipAccountTitle'),
        accountNumber: slipFieldValue('slipAccountNumber'),
        bankIban: slipFieldValue('slipBankIban'),
        currency: slipFieldValue('slipCurrency') || 'PKR',
        exchangeRate: rate > 0 ? rate : 1,
        employeeName: slipFieldValue('slipEmployeeName'),
        description: slipFieldValue('slipDescription'),
        totalAmount: total,
        advancePaid: advance,
        paymentStatus: crmPaymentStatusFor(total, advance)
    };
}

window.generateSlip = async function () {
    const btn = document.getElementById('generateSlipBtn');
    const originalText = btn ? btn.innerHTML : '';
    const slipData = readSlipForm();

    if (!slipData.clientName) {
        setAuthStatus('slipStatus', 'error', 'Enter the client name before generating the slip.');
        return;
    }
    if (!(slipData.totalAmount > 0)) {
        setAuthStatus('slipStatus', 'error', 'Enter a total amount greater than zero.');
        return;
    }

    let orderRow = null;
    if (slipData.orderId) {
        orderRow = await resolveOrderForSlip(slipData.orderId);
        if (!orderRow) {
            if (!confirm('No order matches "' + slipData.orderId + '". Generate the slip without linking it to an order?')) return;
        } else {
            slipData.orderId = orderRow.order_id_string || slipData.orderId;
            if (!slipData.partyId && orderRow.user_id) slipData.partyId = orderRow.user_id;
        }
    }

    if (btn) { btn.disabled = true; btn.innerHTML = 'Generatingâ€¦'; }
    try {
        const result = await saveSlipRecord(orderRow, slipData);
        const blocked = result.error || !result.row;

        crmLastSlip = slipData;
        crmLastSlipRow = result.row || null;

        const preview = document.getElementById('slipPreview');
        const wrap = document.getElementById('slipResultWrap');
        if (preview) preview.innerHTML = window.renderSlipHtml(slipData);
        if (wrap) wrap.style.display = 'block';
        if (wrap && wrap.scrollIntoView) {
            try { wrap.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) { /* older browsers */ }
        }

        if (blocked) {
            const reason = (result.error && result.error.message) || 'the "slips" row level security policies blocked this account';
            setAuthStatus('slipStatus', 'error',
                'Slip generated but NOT saved: ' + escapeAdminHtml(reason)
                + '. Run ' + escapeAdminHtml(DEALS_MIGRATION) + ' in the Supabase SQL Editor.');
        } else if (orderRow) {
            setAuthStatus('slipStatus', 'success',
                'âœ… Slip saved and linked to ' + escapeAdminHtml(slipData.orderId) + ' â€” the client can open it from My Orders.');
        } else {
            setAuthStatus('slipStatus', 'success',
                'âœ… Slip saved (not linked to an order). Use "Send to User Dashboard" to attach it to an order.');
        }
    } catch (err) {
        setAuthStatus('slipStatus', 'error', escapeAdminHtml((err && err.message) || 'Could not generate the slip.'));
    } finally {
        if (btn) { btn.disabled = false; btn.innerHTML = originalText; }
    }
};

// Fill the form from an existing order (Order ID + Party ID at the top).
window.loadSlipFromOrder = async function () {
    const reference = slipFieldValue('slipOrderId');
    if (!reference) {
        setAuthStatus('slipStatus', 'error', 'Enter an Order ID first (e.g. NN-ORD-2026-001).');
        return;
    }

    const order = await resolveOrderForSlip(reference);
    if (!order) {
        setAuthStatus('slipStatus', 'error', 'No order matches "' + escapeAdminHtml(reference) + '".');
        return;
    }

    const set = function (id, value) {
        const el = document.getElementById(id);
        if (el) el.value = value == null ? '' : value;
    };
    set('slipOrderId', order.order_id_string || order.id);
    if (order.user_id) set('slipPartyId', order.user_id);
    set('slipTotalAmount', crmMoneyValue(order.total_amount));
    set('slipAdvancePaid', crmMoneyValue(order.advance_paid));
    if (order.party_name) set('slipClientName', order.party_name);

    if (order.user_id) {
        const { data: profile } = await window.supabaseClient
            .from('profiles')
            .select('name, email')
            .eq('id', order.user_id)
            .maybeSingle();
        if (profile) {
            if (profile.name) set('slipClientName', profile.name);
            if (profile.email) set('slipClientEmail', profile.email);
        }
    }

    if (order.service_id) {
        const { data: service } = await window.supabaseClient
            .from('services')
            .select('name')
            .eq('id', order.service_id)
            .maybeSingle();
        if (service && service.name) set('slipDescription', service.name);
    }

    setAuthStatus('slipStatus', 'info', 'Loaded order ' + escapeAdminHtml(order.order_id_string || order.id) + '. Press Generate Slip when the details look right.');
};

window.printSlip = function () {
    if (!crmLastSlip) {
        alert('Generate a slip first.');
        return;
    }
    // Opens the printable modal and calls window.print() once it has painted.
    window.printSlipDocument(crmLastSlip);
};

window.emailSlip = function () {
    if (!crmLastSlip) {
        alert('Generate a slip first.');
        return;
    }
    const s = crmLastSlip;
    const total = Number(s.totalAmount) || 0;
    const advance = Number(s.advancePaid) || 0;
    const cur = String(s.currency || 'PKR').toUpperCase();
    const money = function (value) {
        return cur + ' ' + (Number(value) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    };

    const subject = 'Payment Slip ' + (s.slipNumber || '') + (s.orderId ? ' â€” ' + s.orderId : '');
    const lines = [
        s.companyName || 'NEXIFY NOVA',
        s.companyAddress || '',
        [s.companyPhone, s.companyEmail, s.companyWebsite].filter(Boolean).join(' Â· '),
        '',
        'Payment Slip: ' + (s.slipNumber || 'â€”'),
        'Date: ' + (s.date || ''),
        'Order ID: ' + (s.orderId || 'â€”'),
        'Party ID: ' + (s.partyId || 'â€”'),
        '',
        'Client: ' + (s.clientName || 'â€”'),
        s.clientCompany ? 'Company: ' + s.clientCompany : '',
        s.clientAddress ? 'Address: ' + s.clientAddress : '',
        '',
        'Bank: ' + (s.bankName || 'â€”'),
        'Account Title: ' + (s.accountTitle || 'â€”'),
        'Account Number: ' + (s.accountNumber || 'â€”'),
        s.bankIban ? 'IBAN: ' + s.bankIban : '',
        '',
        'Description: ' + (s.description || 'â€”'),
        'Total Amount: ' + money(total),
        'Advance Paid: ' + money(advance),
        'Balance Due: ' + money(total - advance),
        '',
        'Prepared by: ' + (s.employeeName || 'Admin')
    ].filter(function (line) { return line !== ''; }).join('\n');

    window.location.href = 'mailto:' + encodeURIComponent(s.clientEmail || '')
        + '?subject=' + encodeURIComponent(subject)
        + '&body=' + encodeURIComponent(lines);
};

// Attach the generated slip to an order so it shows on the client dashboard.
window.sendSlipToDashboard = async function () {
    if (!crmLastSlip) {
        alert('Generate a slip first.');
        return;
    }
    const target = slipFieldValue('slipShareTarget');
    if (!target) {
        setAuthStatus('slipStatus', 'error', 'Enter the User ID or Order ID to send this slip to.');
        return;
    }

    const order = await resolveOrderForSlip(target);
    if (!order) {
        setAuthStatus('slipStatus', 'error', 'No order matches "' + escapeAdminHtml(target) + '". Use the NN-ORD-â€¦ id or the client user id.');
        return;
    }

    const result = await saveSlipRecord(order, crmLastSlip);
    if (result.error) {
        setAuthStatus('slipStatus', 'error', escapeAdminHtml(result.error.message || 'Could not save the slip.'));
        return;
    }
    if (!result.row) {
        setAuthStatus('slipStatus', 'error',
            'Nothing was saved â€” the "slips" row level security policies blocked this account. Run '
            + escapeAdminHtml(DEALS_MIGRATION) + ' in the Supabase SQL Editor.');
        return;
    }

    crmLastSlipRow = result.row;
    crmLastSlip = Object.assign({}, crmLastSlip, {
        orderId: order.order_id_string || crmLastSlip.orderId,
        partyId: crmLastSlip.partyId || order.user_id || ''
    });
    const preview = document.getElementById('slipPreview');
    if (preview) preview.innerHTML = window.renderSlipHtml(crmLastSlip);
    const shareInput = document.getElementById('slipShareTarget');
    if (shareInput) shareInput.value = '';
    setAuthStatus('slipStatus', 'success',
        'âœ… Slip sent to ' + escapeAdminHtml(order.order_id_string || order.id)
        + ' â€” it now shows under the client\'s My Orders tab.');
};

window.resetSlipForm = function () {
    ['slipOrderId', 'slipPartyId', 'slipClientName', 'slipClientCompany', 'slipClientAddress',
     'slipClientPhone', 'slipClientEmail', 'slipBankName', 'slipAccountTitle', 'slipAccountNumber',
     'slipBankIban', 'slipDescription', 'slipTotalAmount', 'slipEmployeeName', 'slipNumber',
     'slipShareTarget'].forEach(function (id) {
        const el = document.getElementById(id);
        if (el) el.value = '';
    });
    const advance = document.getElementById('slipAdvancePaid');
    if (advance) advance.value = 0;
    const rate = document.getElementById('slipExchangeRate');
    if (rate) rate.value = 1;
    const currency = document.getElementById('slipCurrency');
    if (currency) currency.value = 'PKR';
    const company = document.getElementById('slipCompanyName');
    if (company) company.value = 'NEXIFY NOVA';

    const wrap = document.getElementById('slipResultWrap');
    if (wrap) wrap.style.display = 'none';
    const preview = document.getElementById('slipPreview');
    if (preview) preview.innerHTML = '';
    crmLastSlip = null;
    crmLastSlipRow = null;
    clearAuthStatus('slipStatus');
};

// "Slip" button on an order row: open the generator pre-filled.
window.openSlipForOrder = async function (orderId) {
    let order = (crmOrdersCache || []).find(o => String(o.id) === String(orderId));
    if (!order) order = await resolveOrderForSlip(orderId);
    if (!order) {
        alert('That order could not be found. Refresh the list and try again.');
        return;
    }
    if (typeof window.switchTab === 'function') window.switchTab('slip');
    const field = document.getElementById('slipOrderId');
    if (field) field.value = order.order_id_string || order.id;
    await window.loadSlipFromOrder();
};

console.log('âœ… CRM phase 3 (orders, revenue, slips) loaded.');

/* ============================================================
   ADMIN NOTIFICATIONS â€” fixed rail, blinking bell, ticker, voice
   ------------------------------------------------------------
   public.notify_events is written by database triggers
   (notify_on_inquiry / notify_on_order / notify_on_profile), so the
   dashboard does not need to trust the browser to report an event.
   This module only reads that table:

     â€¢ red badge with the unread count + blinking bell
     â€¢ scrolling "LIVE" ticker with the latest events
     â€¢ window.speechSynthesis announcement for events that arrive while
       the dashboard is open (never for the backlog on first load)
   SQL: supabase/migrations/20261214_service_plans_admin_notifications.sql
   ============================================================ */

const NOTIFY_POLL_MS = 20000;
const NOTIFY_VOICE_KEY = 'nexify_admin_voice_alerts';

let adminNotifyRows = [];
let adminNotifyLastId = null;
let adminNotifyTimer = null;
let adminNotifyVoice = true;
let adminNotifyEverAnnounced = false;

try {
    const storedVoice = localStorage.getItem(NOTIFY_VOICE_KEY);
    if (storedVoice === 'off') adminNotifyVoice = false;
} catch (e) { /* private mode */ }

function notifyEventIcon(type) {
    switch (String(type || '')) {
        case 'new_inquiry': return 'fa-paper-plane';
        case 'new_order': return 'fa-box-open';
        case 'new_client': return 'fa-user-plus';
        case 'new_employee': return 'fa-user-tie';
        default: return 'fa-bell';
    }
}

function notifyRelativeTime(value) {
    if (!value) return '';
    const then = new Date(value).getTime();
    if (!isFinite(then)) return '';
    const diff = Math.max(0, Date.now() - then);
    const minutes = Math.floor(diff / 60000);
    if (minutes < 1) return 'just now';
    if (minutes < 60) return minutes + ' min ago';
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return hours + ' h ago';
    return Math.floor(hours / 24) + ' d ago';
}

async function fetchAdminNotifications() {
    const { data, error } = await window.supabaseClient
        .from('notify_events')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(30);
    return { data: data || [], error };
}

async function loadAdminNotifications(options) {
    const opts = options || {};
    const list = document.getElementById('adminNotifyList');
    if (!window.supabaseClient) return;

    const { data, error } = await fetchAdminNotifications();
    if (error) {
        console.warn('notify_events read failed:', error.message);
        if (list && opts.showErrors) {
            list.innerHTML = `<p class="admin-table-empty admin-table-error">${escapeAdminHtml(error.message || 'Could not load notifications.')}<br><small>Run ${escapeAdminHtml(PLAN_MIGRATION_FILE)} in the Supabase SQL Editor.</small></p>`;
        }
        return;
    }

    adminNotifyRows = data;
    renderAdminBell();
    renderAdminNotifyList();
    renderAdminTicker();
    if (opts.announce !== false) announceNewNotifications();
}

function renderAdminBell() {
    const unread = adminNotifyRows.filter(row => !row.is_read).length;
    const badge = document.getElementById('adminBellBadge');
    const bell = document.getElementById('adminBellBtn');
    if (badge) {
        badge.textContent = unread > 99 ? '99+' : String(unread);
        badge.hidden = unread === 0;
    }
    if (bell) {
        bell.classList.toggle('has-unread', unread > 0);
        bell.setAttribute('title', unread > 0 ? unread + ' unread notification(s)' : 'Notifications');
    }
    document.title = unread > 0
        ? '(' + unread + ') Nexify Nova â€” Admin'
        : document.title.replace(/^\(\d+\+?\)\s*/, '');
}

function renderAdminNotifyList() {
    const list = document.getElementById('adminNotifyList');
    if (!list) return;
    if (!adminNotifyRows.length) {
        list.innerHTML = '<p class="admin-table-empty">Nothing yet. New inquiries, orders and sign-ups appear here automatically.</p>';
        return;
    }
    list.innerHTML = adminNotifyRows.map(row => `
        <button type="button" class="admin-notify-item${row.is_read ? '' : ' unread'}" onclick="markAdminNotificationRead('${escapeAdminHtml(row.id)}')">
            <span class="admin-notify-icon"><i class="fas ${notifyEventIcon(row.event_type)}"></i></span>
            <span class="admin-notify-body">
                <strong>${escapeAdminHtml(row.title || 'Event')}</strong>
                <small>${escapeAdminHtml(row.body || '')}</small>
                <em>${escapeAdminHtml(notifyRelativeTime(row.created_at))}</em>
            </span>
        </button>
    `).join('') + `
        <div class="admin-notify-foot">
            <button type="button" class="btn btn-outline btn-sm" onclick="toggleNotifyVoice()" id="adminNotifyVoiceBtn">
                <i class="fas ${adminNotifyVoice ? 'fa-volume-high' : 'fa-volume-xmark'}"></i>
                Voice alerts ${adminNotifyVoice ? 'on' : 'off'}
            </button>
        </div>`;
}

// Speaks only events that arrived after the dashboard was opened, so opening
// the panel never reads the whole backlog out loud.
function announceNewNotifications() {
    const newest = adminNotifyRows.length ? adminNotifyRows[0] : null;
    if (!newest) return;

    if (!adminNotifyLastId) {
        adminNotifyLastId = newest.id;
        return;
    }
    if (newest.id === adminNotifyLastId) return;

    const fresh = [];
    for (const row of adminNotifyRows) {
        if (row.id === adminNotifyLastId) break;
        if (!row.is_read) fresh.push(row);
    }
    adminNotifyLastId = newest.id;

    if (!fresh.length || !adminNotifyVoice) return;
    if (!('speechSynthesis' in window)) return;
    // Browsers require a user gesture before speech is allowed.
    if (!adminNotifyEverAnnounced && !document.body.dataset.adminInteracted) return;

    const text = fresh.length === 1
        ? fresh[0].title + '. ' + (fresh[0].body || '')
        : fresh.length + ' new notifications. ' + fresh[0].title + '.';
    try {
        const utterance = new SpeechSynthesisUtterance(text.slice(0, 220));
        utterance.lang = 'en-GB';
        utterance.rate = 0.98;
        window.speechSynthesis.speak(utterance);
        adminNotifyEverAnnounced = true;
    } catch (err) {
        console.warn('Voice announcement failed:', err && err.message);
    }
}

window.toggleNotifyVoice = function () {
    adminNotifyVoice = !adminNotifyVoice;
    try { localStorage.setItem(NOTIFY_VOICE_KEY, adminNotifyVoice ? 'on' : 'off'); } catch (e) { /* ignore */ }
    if (!adminNotifyVoice && 'speechSynthesis' in window) {
        try { window.speechSynthesis.cancel(); } catch (e) { /* ignore */ }
    }
    renderAdminNotifyList();
};

/* ---------- TICKER ---------- */
function renderAdminTicker() {
    const ticker = document.getElementById('adminTicker');
    const track = document.getElementById('adminTickerTrack');
    if (!ticker || !track) return;

    adminTickerItems = adminNotifyRows.slice(0, 10).map(row =>
        'â€¢ ' + (row.title || 'Event') + (row.body ? ' â€” ' + row.body : ''));
    if (!adminTickerItems.length) {
        ticker.hidden = true;
        if (adminTickerTimer) { clearInterval(adminTickerTimer); adminTickerTimer = null; }
        return;
    }
    ticker.hidden = false;
    adminTickerIndex = 0;
    showTickerItem(track);
    if (adminTickerTimer) clearInterval(adminTickerTimer);
    adminTickerTimer = setInterval(() => showTickerItem(track), 5000);
}

function showTickerItem(track) {
    if (!track || !adminTickerItems.length) return;
    const text = adminTickerItems[adminTickerIndex % adminTickerItems.length];
    adminTickerIndex += 1;
    track.textContent = text;
    track.classList.remove('ticker-in');
    // Force a reflow so the slide-in animation replays for every item.
    void track.offsetWidth;
    track.classList.add('ticker-in');
}

/* ---------- PANEL + READ STATE ---------- */
window.toggleAdminNotifications = function (force) {
    const panel = document.getElementById('adminNotifyPanel');
    if (!panel) return;
    const shouldOpen = typeof force === 'boolean' ? force : panel.hidden;
    panel.hidden = !shouldOpen;
    if (shouldOpen) {
        loadAdminNotifications({ showErrors: true, announce: false });
    }
};

window.markAdminNotificationRead = async function (id) {
    if (!id) return;
    const row = adminNotifyRows.find(item => String(item.id) === String(id));
    if (row && row.is_read) return;
    const { error } = await window.supabaseClient
        .from('notify_events').update({ is_read: true }).eq('id', id);
    if (error) { console.warn('Could not mark the notification as read:', error.message); return; }
    adminNotifyRows = adminNotifyRows.map(item =>
        String(item.id) === String(id) ? Object.assign({}, item, { is_read: true }) : item);
    renderAdminBell();
    renderAdminNotifyList();
};

window.markAllNotificationsRead = async function () {
    const unreadIds = adminNotifyRows.filter(row => !row.is_read).map(row => row.id);
    if (!unreadIds.length) return;
    const { error } = await window.supabaseClient
        .from('notify_events').update({ is_read: true }).in('id', unreadIds);
    if (error) { alert('Could not mark the notifications as read: ' + error.message); return; }
    adminNotifyRows = adminNotifyRows.map(row => Object.assign({}, row, { is_read: true }));
    renderAdminBell();
    renderAdminNotifyList();
};

/* ---------- POLLING ---------- */
function startAdminNotifications() {
    if (adminNotifyTimer) return;
    loadAdminNotifications({ announce: false });
    adminNotifyTimer = setInterval(() => loadAdminNotifications(), NOTIFY_POLL_MS);
}

function stopAdminNotifications() {
    if (adminNotifyTimer) { clearInterval(adminNotifyTimer); adminNotifyTimer = null; }
    if (adminTickerTimer) { clearInterval(adminTickerTimer); adminTickerTimer = null; }
    if ('speechSynthesis' in window) {
        try { window.speechSynthesis.cancel(); } catch (e) { /* ignore */ }
    }
    adminNotifyLastId = null;
}

// The rail shortcuts reuse switchTab(), so the tab buttons stay in sync.
window.adminRailJump = function (tab) {
    if (typeof window.switchTab === 'function') window.switchTab(tab);
    const content = document.querySelector('#adminPage .modal-page-content');
    if (content && content.scrollIntoView) content.scrollIntoView({ behavior: 'smooth', block: 'start' });
};

// Speech is only allowed after a real interaction, so the first click/keypress
// inside the dashboard unlocks the voice announcements.
document.addEventListener('click', function () {
    if (document.getElementById('adminPage')) document.body.dataset.adminInteracted = '1';
}, true);
document.addEventListener('keydown', function () {
    if (document.getElementById('adminPage')) document.body.dataset.adminInteracted = '1';
}, true);


/* ============================================================
   PHASE 2 — DEAL FINALIZATION & PAYMENT APPROVAL
   js/chat.js renders the "Finalize Deal" button in the live chat
   header; the form, the approval queue and the deal list live here.
   SQL: supabase/migrations/20261217_deals_and_payments.sql
   ============================================================ */

// NAME MATTERS: main.js already declares a top-level `DEALS_MIGRATION_FILE`.
// index.html loads both files as classic scripts, so they share ONE global
// lexical scope — declaring the same `const` twice threw
//   SyntaxError: Identifier 'DEALS_MIGRATION_FILE' has already been declared
// at parse time. That aborted *this entire file*, which is why /admin showed
// the plain homepage, Projects/Blog stayed empty and the Admin/Sign In buttons
// did nothing. Keep this name unique to admin.js.
const ADMIN_DEALS_MIGRATION_FILE = 'supabase/migrations/20261217_deals_and_payments.sql';

const ADMIN_DEAL_STATUS_LABELS = { pending: 'Pending', agreed: 'Agreed', active: 'In progress', completed: 'Completed' };
const ADMIN_DEAL_STATUS_ICONS = { pending: 'fa-hourglass-half', agreed: 'fa-handshake', active: 'fa-spinner', completed: 'fa-circle-check' };
const ADMIN_DEAL_PAY_STATUS_LABELS = { pending_approval: 'Pending approval', approved: 'Approved', rejected: 'Rejected' };
const ADMIN_DEAL_PAY_STATUS_ICONS = { pending_approval: 'fa-clock', approved: 'fa-circle-check', rejected: 'fa-circle-xmark' };
const ADMIN_DEAL_PAY_TYPE_LABELS = { advance: 'Advance', installment: 'Installment', full: 'Full payment' };

let adminDealServices = null;
let adminDealProfiles = {};
let adminDealPaymentsChannel = null;

// A missing table is the most likely failure here (the migration was not run
// yet), so it gets its own message instead of a raw PostgREST string.
function adminDealsSchemaMissing(error) {
    if (!error) return false;
    const code = String(error.code || '');
    const text = String(error.message || '').toLowerCase();
    return code === '42P01' || code === '42703'
        || text.indexOf('does not exist') !== -1
        || text.indexOf('could not find the table') !== -1
        || text.indexOf('schema cache') !== -1;
}

function adminDealsNotice() {
    return '<p class="admin-table-empty admin-table-error">'
        + 'The deals tables are not in this project yet. Run <code>'
        + escapeAdminHtml(ADMIN_DEALS_MIGRATION_FILE) + '</code> in the Supabase SQL Editor, then press Refresh.'
        + '</p>';
}

function adminDealStatusPill(status) {
    const key = String(status || 'pending').toLowerCase();
    const safe = ADMIN_DEAL_STATUS_LABELS[key] ? key : 'pending';
    return '<span class="admin-status-pill ' + safe + '"><i class="fas '
        + ADMIN_DEAL_STATUS_ICONS[safe] + '"></i> ' + ADMIN_DEAL_STATUS_LABELS[safe] + '</span>';
}

function adminDealPayPill(status) {
    const key = String(status || 'pending_approval').toLowerCase();
    const safe = ADMIN_DEAL_PAY_STATUS_LABELS[key] ? key : 'pending_approval';
    return '<span class="admin-status-pill ' + safe + '"><i class="fas '
        + ADMIN_DEAL_PAY_STATUS_ICONS[safe] + '"></i> ' + ADMIN_DEAL_PAY_STATUS_LABELS[safe] + '</span>';
}

function adminDealClientName(clientId) {
    const profile = adminDealProfiles[clientId];
    if (profile && (profile.name || profile.email)) return profile.name || profile.email;
    return 'Client ' + String(clientId || '').slice(0, 6);
}

async function loadAdminDealServices(force) {
    if (adminDealServices && !force) return adminDealServices;
    const { data, error } = await window.supabaseClient
        .from('services')
        .select('id, name, base_price, active')
        .order('name', { ascending: true });
    if (error) {
        console.warn('deal services unavailable:', error.message);
        adminDealServices = [];
        return adminDealServices;
    }
    adminDealServices = data || [];
    return adminDealServices;
}

async function loadAdminDealProfiles(clientIds) {
    const missing = [...new Set((clientIds || []).filter(Boolean))].filter(id => !adminDealProfiles[id]);
    if (!missing.length) return;
    const { data, error } = await window.supabaseClient
        .from('profiles')
        .select('id, name, full_name, email, company, business_name')
        .in('id', missing);
    if (error) {
        console.warn('deal profiles unavailable:', error.message);
        return;
    }
    (data || []).forEach(function (row) {
        adminDealProfiles[row.id] = {
            name: row.name || row.full_name || '',
            email: row.email || '',
            company: row.company || row.business_name || ''
        };
    });
}


/* ---------- FINALIZE DEAL (opened from the live chat header) ---------- */

window.openFinalizeDeal = async function () {
    const form = document.getElementById('finalizeDealForm');
    if (!form) return;

    const thread = typeof window.getActiveChatThread === 'function' ? window.getActiveChatThread() : null;
    if (!thread || !thread.clientId) {
        if (typeof nxToast === 'function') nxToast('Open a client conversation first.', 'error');
        return;
    }

    // Inside the client detail page the deal is agreed in place — under the
    // conversation, inside the same tab — instead of in a separate modal.
    if (clientFinalizeInlineActive() && await window.openClientFinalizeInline()) return;

    form.reset();
    form.dataset.clientId = thread.clientId;
    form.dataset.serviceId = thread.serviceId || '';

    const clientField = document.getElementById('finalizeDealClient');
    if (clientField) clientField.value = 'Loading...';

    const services = await loadAdminDealServices();
    const select = document.getElementById('finalizeDealServiceSelect');
    if (select) {
        select.innerHTML = '<option value="">— General / other —</option>'
            + services.map(s => '<option value="' + escapeAdminHtml(s.id) + '">'
                + escapeAdminHtml(s.name || 'Service') + '</option>').join('');
        select.value = (thread.serviceId && services.some(s => s.id === thread.serviceId))
            ? thread.serviceId
            : '';
    }

    await loadAdminDealProfiles([thread.clientId]);
    if (clientField) clientField.value = adminDealClientName(thread.clientId);

    const service = (adminDealServices || []).find(s => s.id === (select ? select.value : ''));
    const total = document.getElementById('finalizeDealTotal');
    if (total) total.value = service && service.base_price ? service.base_price : '';
    const advanceField = document.getElementById('finalizeDealAdvance');
    if (advanceField) advanceField.value = 0;
    const installmentsField = document.getElementById('finalizeDealInstallments');
    if (installmentsField) installmentsField.value = 1;
    const notesField = document.getElementById('finalizeDealNotes');
    if (notesField) notesField.value = '';
    const customField = document.getElementById('finalizeDealCustomName');
    if (customField) customField.value = '';

    clearAuthStatus('finalizeDealStatusMsg');
    window.syncFinalizeDealServiceName();
    openPageModal('finalizeDealModal');
};

window.syncFinalizeDealServiceName = function () {
    const select = document.getElementById('finalizeDealServiceSelect');
    const wrap = document.getElementById('finalizeDealCustomWrap');
    const chosen = select ? select.value : '';
    if (wrap) wrap.style.display = chosen ? 'none' : 'block';

    // A service without a thread tag still carries the catalogue price, so the
    // admin only has to correct the negotiated figure.
    const service = (adminDealServices || []).find(s => s.id === chosen);
    const total = document.getElementById('finalizeDealTotal');
    if (service && total && !Number(total.value)) total.value = service.base_price || '';
    window.updateFinalizeDealPreview();
};

window.updateFinalizeDealPreview = function () {
    const out = document.getElementById('finalizeDealPreview');
    if (!out) return;
    const total = slipFieldAmount('finalizeDealTotal');
    const advance = slipFieldAmount('finalizeDealAdvance');
    const count = Math.max(1, Math.floor(slipFieldAmount('finalizeDealInstallments') || 1));

    if (!isFinite(total) || total <= 0) {
        out.innerHTML = '<i class="fas fa-calculator"></i> Enter the agreed total to see the payment plan.';
        return;
    }
    const settled = Math.min(Math.max(advance, 0), total);
    const rest = Math.max(total - settled, 0);
    if (rest <= 0) {
        out.innerHTML = '<i class="fas fa-circle-check"></i> The client pays '
            + crmMoney(total) + ' up front, which settles the deal in full.';
        return;
    }
    out.innerHTML = '<i class="fas fa-calculator"></i> Advance ' + crmMoney(settled)
        + ' + ' + count + ' × ' + crmMoney(rest / count) + ' = ' + crmMoney(rest) + ' remaining.';
};

/* ---------- shared deal creation (modal + in-tab form) ---------- */

// First broken rule, or '' when the input is fine. Both the modal and the
// in-tab form run this, so the two cannot drift apart.
function adminDealInputError(spec) {
    if (!isFinite(spec.total) || spec.total <= 0) return 'Enter the agreed total, greater than zero.';
    if (!isFinite(spec.advance) || spec.advance < 0) return 'The advance cannot be negative.';
    if (spec.advance > spec.total) return 'The advance cannot be larger than the total.';
    if (!spec.serviceId && !spec.customName) return 'Pick a service or type a name for this custom deal.';
    return '';
}

function adminDealServiceLabel(spec) {
    const service = (adminDealServices || []).find(s => s.id === spec.serviceId);
    return service ? (service.name || 'Service') : (spec.customName || 'General inquiry');
}

// Creates the deal, writes the admin note into the open conversation and
// refreshes the approval queue. remaining_amount is NEVER computed here: the
// triggers on public.deals derive it from total, advance and approved payments.
async function adminInsertDeal(spec) {
    let createdBy = null;
    try {
        const who = await window.supabaseClient.auth.getUser();
        if (who && who.data && who.data.user) createdBy = who.data.user.id;
    } catch (e) { /* the column is nullable, so this is never fatal */ }

    const payload = {
        client_id: spec.clientId,
        service_id: spec.serviceId || null,
        service_name: spec.serviceName,
        total_amount: spec.total,
        advance_amount: spec.advance,
        installments_count: spec.installments,
        status: spec.status || 'pending',
        notes: spec.notes || null,
        created_by: createdBy
    };

    const res = await window.supabaseClient.from('deals').insert([payload]).select('id');
    if (res.error) throw res.error;
    if (!res.data || !res.data.length) {
        throw new Error('The deal was not created — only an admin account can finalize a deal.');
    }

    if (typeof window.postAdminChatNotice === 'function') {
        await window.postAdminChatNotice('Deal finalized — ' + spec.serviceName + ': ' + crmMoney(spec.total)
            + ' total, ' + crmMoney(spec.advance) + ' advance and ' + spec.installments
            + ' installment(s) for the balance. Upload the payment proof under My Deals.');
    }

    if (typeof window.loadAdminDealPayments === 'function') window.loadAdminDealPayments();
    return res.data[0] ? res.data[0].id : '';
}

/* ---------- FINALIZE DEAL in place (client detail → Chat tab) ---------- */

// True when the client detail page is the visible surface, i.e. Finalize Deal
// must open the in-tab panel instead of the standalone modal.
function clientFinalizeInlineActive() {
    const page = document.getElementById('clientDetailPage');
    const panel = document.getElementById('clientFinalizePanel');
    return !!(page && panel && page.style.display === 'block');
}

window.openClientFinalizeInline = async function () {
    const panel = document.getElementById('clientFinalizePanel');
    const clientId = currentClientDetailId;
    if (!panel || !clientId) return false;

    const thread = typeof window.getActiveChatThread === 'function' ? window.getActiveChatThread() : null;
    const serviceTag = thread && thread.clientId === clientId ? (thread.serviceId || '') : '';

    const services = await loadAdminDealServices();
    const select = document.getElementById('clientFinalizeService');
    if (select) {
        select.innerHTML = '<option value="">— General / other —</option>'
            + services.map(s => '<option value="' + escapeAdminHtml(s.id) + '">'
                + escapeAdminHtml(s.name || 'Service') + '</option>').join('');
        // The service this conversation is about is preselected.
        select.value = (serviceTag && services.some(s => s.id === serviceTag)) ? serviceTag : '';
    }

    const service = (adminDealServices || []).find(s => s.id === (select ? select.value : ''));
    const total = document.getElementById('clientFinalizeTotal');
    if (total) total.value = service && service.base_price ? service.base_price : '';
    const advance = document.getElementById('clientFinalizeAdvance');
    if (advance) advance.value = 0;
    const installments = document.getElementById('clientFinalizeInstallments');
    if (installments) installments.value = 1;
    const notes = document.getElementById('clientFinalizeNotes');
    if (notes) notes.value = '';
    const custom = document.getElementById('clientFinalizeCustomName');
    if (custom) custom.value = '';
    const status = document.getElementById('clientFinalizeStatus');
    if (status) status.value = 'pending';

    clearAuthStatus('clientFinalizeStatusMsg');
    panel.style.display = 'block';
    window.syncClientFinalizeService();
    if (typeof panel.scrollIntoView === 'function') panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    if (total) total.focus();
    return true;
};

window.closeClientFinalizeInline = function () {
    const panel = document.getElementById('clientFinalizePanel');
    if (panel) panel.style.display = 'none';
    clearAuthStatus('clientFinalizeStatusMsg');
};

window.syncClientFinalizeService = function () {
    const select = document.getElementById('clientFinalizeService');
    const wrap = document.getElementById('clientFinalizeCustomWrap');
    const chosen = select ? select.value : '';
    if (wrap) wrap.style.display = chosen ? 'none' : 'block';

    // A catalogue service carries its price, so the admin only has to correct
    // the negotiated figure.
    const service = (adminDealServices || []).find(s => s.id === chosen);
    const total = document.getElementById('clientFinalizeTotal');
    if (service && total && !Number(total.value)) total.value = service.base_price || '';
    window.updateClientFinalizePreview();
};

window.updateClientFinalizePreview = function () {
    const out = document.getElementById('clientFinalizePreview');
    if (!out) return;
    const total = slipFieldAmount('clientFinalizeTotal');
    const advance = slipFieldAmount('clientFinalizeAdvance');
    const count = Math.max(1, Math.floor(slipFieldAmount('clientFinalizeInstallments') || 1));

    if (!isFinite(total) || total <= 0) {
        out.innerHTML = '<i class="fas fa-calculator"></i> Enter the agreed total to see the payment plan.';
        return;
    }
    const settled = Math.min(Math.max(advance, 0), total);
    const rest = Math.max(total - settled, 0);
    if (rest <= 0) {
        out.innerHTML = '<i class="fas fa-circle-check"></i> The client pays ' + crmMoney(total)
            + ' up front, which settles the deal in full.';
        return;
    }
    out.innerHTML = '<i class="fas fa-calculator"></i> Advance ' + crmMoney(settled) + ' + ' + count
        + ' × ' + crmMoney(rest / count) + ' = ' + crmMoney(rest) + ' remaining.';
};

const clientFinalizeForm = document.getElementById('clientFinalizeForm');
if (clientFinalizeForm) {
    clientFinalizeForm.addEventListener('submit', async function (event) {
        event.preventDefault();

        const clientId = currentClientDetailId;
        if (!clientId) {
            setAuthStatus('clientFinalizeStatusMsg', 'error', 'Reopen the client record and try again.');
            return;
        }

        const select = document.getElementById('clientFinalizeService');
        const spec = {
            clientId: clientId,
            serviceId: select ? (select.value || '') : '',
            customName: slipFieldValue('clientFinalizeCustomName'),
            total: slipFieldAmount('clientFinalizeTotal'),
            advance: slipFieldAmount('clientFinalizeAdvance'),
            installments: Math.max(1, Math.floor(slipFieldAmount('clientFinalizeInstallments') || 1)),
            status: slipFieldValue('clientFinalizeStatus') || 'pending',
            notes: slipFieldValue('clientFinalizeNotes')
        };

        const problem = adminDealInputError(spec);
        if (problem) {
            setAuthStatus('clientFinalizeStatusMsg', 'error', problem);
            return;
        }
        spec.serviceName = adminDealServiceLabel(spec);

        const btn = document.getElementById('clientFinalizeSubmitBtn');
        const original = btn ? btn.innerHTML : '';
        if (btn) { btn.disabled = true; btn.innerHTML = 'Saving...'; }
        setAuthStatus('clientFinalizeStatusMsg', 'info', 'Creating the deal...');

        try {
            await adminInsertDeal(spec);
            window.closeClientFinalizeInline();
            if (typeof nxToast === 'function') nxToast('Deal finalized for ' + spec.serviceName + '.', 'success');
            // The balance columns come back from the database, so the list is
            // re-read instead of patched by hand.
            loadClientDealsAndPayments(clientId);
        } catch (err) {
            const message = adminDealsSchemaMissing(err)
                ? 'The deals table is missing. Run <code>' + escapeAdminHtml(ADMIN_DEALS_MIGRATION_FILE) + '</code> first.'
                : escapeAdminHtml(err && err.message ? err.message : 'Could not create the deal.');
            setAuthStatus('clientFinalizeStatusMsg', 'error', message);
        } finally {
            if (btn) { btn.disabled = false; btn.innerHTML = original; }
        }
    });
}

const finalizeDealForm = document.getElementById('finalizeDealForm');
if (finalizeDealForm) {
    finalizeDealForm.addEventListener('submit', async function (event) {
        event.preventDefault();

        const clientId = String(finalizeDealForm.dataset.clientId || '');
        if (!clientId) {
            setAuthStatus('finalizeDealStatusMsg', 'error', 'Reopen the conversation from <strong>Live Chats</strong> and try again.');
            return;
        }

        const select = document.getElementById('finalizeDealServiceSelect');
        const spec = {
            clientId: clientId,
            serviceId: select ? (select.value || '') : '',
            customName: slipFieldValue('finalizeDealCustomName'),
            total: slipFieldAmount('finalizeDealTotal'),
            advance: slipFieldAmount('finalizeDealAdvance'),
            installments: Math.max(1, Math.floor(slipFieldAmount('finalizeDealInstallments') || 1)),
            status: slipFieldValue('finalizeDealStatus') || 'pending',
            notes: slipFieldValue('finalizeDealNotes')
        };

        const problem = adminDealInputError(spec);
        if (problem) {
            setAuthStatus('finalizeDealStatusMsg', 'error', problem);
            return;
        }
        spec.serviceName = adminDealServiceLabel(spec);

        const btn = document.getElementById('finalizeDealSubmitBtn');
        const original = btn ? btn.innerHTML : '';
        if (btn) { btn.disabled = true; btn.innerHTML = 'Saving...'; }
        setAuthStatus('finalizeDealStatusMsg', 'info', 'Creating the deal...');

        try {
            await adminInsertDeal(spec);
            closePageModal('finalizeDealModal');
            if (typeof nxToast === 'function') nxToast('Deal finalized for ' + spec.serviceName + '.', 'success');
        } catch (err) {
            const message = adminDealsSchemaMissing(err)
                ? 'The deals table is missing. Run <code>' + escapeAdminHtml(ADMIN_DEALS_MIGRATION_FILE) + '</code> first.'
                : escapeAdminHtml(err && err.message ? err.message : 'Could not create the deal.');
            setAuthStatus('finalizeDealStatusMsg', 'error', message);
        } finally {
            if (btn) { btn.disabled = false; btn.innerHTML = original; }
        }
    });
}

/* ---------- client detail: Deals & Payments tab ---------- */

// Which client the rendered cards belong to. Only the id is kept: every write
// ends with a re-read, so the numbers on screen always come from the database.
let clientDealPayClientId = '';

window.loadClientDealsAndPayments = async function (clientId) {
    const id = clientId || currentClientDetailId;
    const list = document.getElementById('clientDealPayList');
    const summary = document.getElementById('clientDealSummary');
    if (!id || !list) return;

    clientDealPayClientId = id;
    list.innerHTML = crmTableMessage('Loading deals...');
    if (summary) summary.innerHTML = '';

    const dealsRes = await window.supabaseClient
        .from('deals')
        .select('id, client_id, service_id, service_name, total_amount, advance_amount, remaining_amount, installments_count, status, notes, created_at')
        .eq('client_id', id)
        .order('created_at', { ascending: false });

    if (adminDealsSchemaMissing(dealsRes.error)) {
        list.innerHTML = adminDealsNotice();
        return;
    }
    if (dealsRes.error) {
        list.innerHTML = crmTableMessage(escapeAdminHtml(dealsRes.error.message || 'Could not load the deals.'), true);
        return;
    }
    // The page may have been closed or pointed at another client meanwhile.
    if (clientDealPayClientId !== id) return;

    const deals = dealsRes.data || [];
    const dealIds = deals.map(function (deal) { return deal.id; });

    let payments = [];
    let paymentsError = null;
    if (dealIds.length) {
        const payRes = await window.supabaseClient
            .from('payments')
            .select('id, deal_id, client_id, amount_paid, payment_type, method, client_note, screenshot_url, status, admin_note, reviewed_at, created_at')
            .in('deal_id', dealIds)
            .order('created_at', { ascending: false });
        if (payRes.error && !adminDealsSchemaMissing(payRes.error)) paymentsError = payRes.error;
        payments = payRes.data || [];
    }

    renderClientDealSummary(deals, payments);
    renderClientDealCards(deals, payments, paymentsError);
};

function renderClientDealSummary(deals, payments) {
    const wrap = document.getElementById('clientDealSummary');
    if (!wrap) return;

    if (!deals || !deals.length) {
        wrap.innerHTML = '';
        return;
    }

    const sum = function (rows, key, filter) {
        return (rows || []).filter(filter || function () { return true; })
            .reduce(function (total, row) { return total + Number(row[key] || 0); }, 0);
    };

    const total = sum(deals, 'total_amount');
    const advance = sum(deals, 'advance_amount');
    const remaining = sum(deals, 'remaining_amount');
    const approved = sum(payments, 'amount_paid', function (p) { return String(p.status || '') === 'approved'; });
    const waiting = (payments || []).filter(function (p) { return String(p.status || '') === 'pending_approval'; }).length;

    wrap.innerHTML = `
        <div class="client-deal-stat"><span>Contracted</span><strong>${crmMoney(total)}</strong></div>
        <div class="client-deal-stat"><span>Advance</span><strong>${crmMoney(advance)}</strong></div>
        <div class="client-deal-stat"><span>Approved proofs</span><strong>${crmMoney(approved)}</strong></div>
        <div class="client-deal-stat is-due"><span>Remaining (from the database)</span><strong>${crmMoney(remaining)}</strong></div>
        ${waiting ? `<div class="client-deal-stat is-pending"><span>Proofs waiting</span><strong>${waiting}</strong></div>` : ''}
    `;
}

function renderClientDealCards(deals, payments, paymentsError) {
    const wrap = document.getElementById('clientDealPayList');
    if (!wrap) return;

    if (!deals || !deals.length) {
        wrap.innerHTML = crmTableMessage('No deal has been finalized for this client yet. Open the <strong>Chat &amp; Finalize Deal</strong> tab, pick the conversation and press Finalize Deal.');
        return;
    }

    const byDeal = {};
    (payments || []).forEach(function (payment) {
        if (!payment.deal_id) return;
        if (!byDeal[payment.deal_id]) byDeal[payment.deal_id] = [];
        byDeal[payment.deal_id].push(payment);
    });

    const notice = paymentsError
        ? crmTableMessage('The payment proofs could not be read: ' + escapeAdminHtml(paymentsError.message || ''), true)
        : '';

    wrap.innerHTML = notice + deals.map(function (deal) {
        return clientDealCardHtml(deal, byDeal[deal.id] || []);
    }).join('');
}

function clientDealPaymentHtml(payment) {
    const safeId = String(payment.id || '').replace(/[^a-zA-Z0-9-]/g, '');
    const typeLabel = ADMIN_DEAL_PAY_TYPE_LABELS[payment.payment_type] || 'Payment';
    const proof = dealPaymentProofLink(payment);
    const waiting = String(payment.status || '') === 'pending_approval';

    // Approving flips payments.status, which is exactly what the balance
    // trigger watches; the deal is then re-read instead of patched here.
    const actions = waiting
        ? '<button type="button" class="btn btn-primary btn-sm" onclick="reviewDealPayment(\'' + safeId + '\',\'approved\')">'
            + '<i class="fas fa-circle-check"></i> Approve</button>'
            + '<button type="button" class="btn btn-outline btn-sm" onclick="reviewDealPayment(\'' + safeId + '\',\'rejected\')">'
            + '<i class="fas fa-circle-xmark"></i> Reject</button>'
        : '';

    const note = payment.client_note
        ? '<p class="client-deal-note"><i class="fas fa-quote-left"></i> ' + escapeAdminHtml(payment.client_note) + '</p>'
        : '';
    const adminNote = payment.admin_note
        ? '<p class="client-deal-note is-admin"><i class="fas fa-user-shield"></i> ' + escapeAdminHtml(payment.admin_note) + '</p>'
        : '';

    return '<div class="client-deal-pay-row">'
        + '<div class="client-deal-pay-main">'
        + '<strong>' + crmMoney(payment.amount_paid) + '</strong>'
        + '<small>' + escapeAdminHtml(typeLabel)
        + (payment.method ? ' · ' + escapeAdminHtml(payment.method) : '')
        + ' · ' + crmDate(payment.created_at) + '</small>'
        + '</div>'
        + adminDealPayPill(payment.status)
        + '<div class="client-deal-pay-actions">' + proof + actions + '</div>'
        + note
        + adminNote
        + '</div>';
}

function clientDealCardHtml(deal, payments) {
    const safeId = String(deal.id || '').replace(/[^a-zA-Z0-9-]/g, '');
    const installments = deal.installments_count == null ? 1 : deal.installments_count;
    const rawStatus = String(deal.status || 'pending').toLowerCase();
    const statusKey = ADMIN_DEAL_STATUS_LABELS[rawStatus] ? rawStatus : 'pending';

    const statusOptions = Object.keys(ADMIN_DEAL_STATUS_LABELS).map(function (key) {
        return '<option value="' + key + '"' + (key === statusKey ? ' selected' : '') + '>'
            + escapeAdminHtml(ADMIN_DEAL_STATUS_LABELS[key]) + '</option>';
    }).join('');

    const notes = deal.notes
        ? '<p class="client-deal-note"><i class="fas fa-quote-left"></i> ' + escapeAdminHtml(deal.notes) + '</p>'
        : '';

    const paymentRows = (payments || []).length
        ? payments.map(clientDealPaymentHtml).join('')
        : '<p class="admin-table-empty">No payment proof uploaded yet — the client uploads one from My Deals.</p>';

    const money = function (value) {
        return escapeAdminHtml(value === null || value === undefined ? '0' : String(value));
    };

    return '<article class="client-deal-card">'
        + '<div class="client-deal-card-top">'
        + '<div class="client-deal-who"><strong class="client-deal-service">'
        + escapeAdminHtml(deal.service_name || 'General inquiry') + '</strong>'
        + '<small>' + crmDate(deal.created_at) + ' · ' + escapeAdminHtml(String(installments))
        + ' installment(s)</small></div>'
        + '<div class="client-deal-card-actions">'
        + adminDealStatusPill(deal.status)
        + '<button type="button" class="btn btn-outline btn-sm" onclick="startClientDealEdit(\'' + safeId + '\')"'
        + ' title="Edit the total, the advance and the installments"><i class="fas fa-pen"></i> Edit</button>'
        + '</div>'
        + '</div>'
        + '<div class="client-deal-money">'
        + '<div><span>Total</span><strong>' + crmMoney(deal.total_amount) + '</strong></div>'
        + '<div><span>Advance</span><strong>' + crmMoney(deal.advance_amount) + '</strong></div>'
        + '<div class="is-due"><span>Remaining</span><strong>' + crmMoney(deal.remaining_amount) + '</strong></div>'
        + '</div>'
        + notes
        + '<form class="client-deal-edit-form" id="clientDealEdit-' + safeId + '" style="display:none;"'
        + ' onsubmit="event.preventDefault(); saveClientDealEdit(\'' + safeId + '\');">'
        + '<div class="admin-form-grid">'
        + '<div class="form-group"><label>Total amount (PKR)</label>'
        + '<input type="number" min="0" step="0.01" data-deal-field="total" value="' + money(deal.total_amount) + '" /></div>'
        + '<div class="form-group"><label>Advance received (PKR)</label>'
        + '<input type="number" min="0" step="0.01" data-deal-field="advance" value="' + money(deal.advance_amount) + '" /></div>'
        + '</div>'
        + '<div class="admin-form-grid">'
        + '<div class="form-group"><label>Installments for the rest</label>'
        + '<input type="number" min="1" max="120" step="1" data-deal-field="installments" value="' + escapeAdminHtml(String(installments)) + '" /></div>'
        + '<div class="form-group"><label>Deal status</label>'
        + '<select data-deal-field="status">' + statusOptions + '</select></div>'
        + '</div>'
        + '<p class="client-form-hint"><i class="fas fa-calculator"></i> The remaining balance is derived by the database '
        + '(total − advance − approved payments), so it is not editable here.</p>'
        + '<div class="client-form-actions">'
        + '<button type="submit" class="btn btn-primary btn-sm" data-deal-save="1"><i class="fas fa-save"></i> Save deal</button>'
        + '<button type="button" class="btn btn-outline btn-sm" onclick="cancelClientDealEdit(\'' + safeId + '\')">'
        + '<i class="fas fa-times"></i> Cancel</button>'
        + '</div>'
        + '<div class="auth-status" id="clientDealEditMsg-' + safeId + '" role="status" aria-live="polite"></div>'
        + '</form>'
        + '<h5 class="client-deal-pay-title"><i class="fas fa-receipt"></i> Payment proofs</h5>'
        + '<div class="client-deal-pay-list">' + paymentRows + '</div>'
        + '</article>';
}

function clientDealEditForm(dealId) {
    return document.getElementById('clientDealEdit-' + String(dealId || '').replace(/[^a-zA-Z0-9-]/g, ''));
}

function clientDealEditMessageId(dealId) {
    return 'clientDealEditMsg-' + String(dealId || '').replace(/[^a-zA-Z0-9-]/g, '');
}

window.startClientDealEdit = function (dealId) {
    const form = clientDealEditForm(dealId);
    if (!form) return;
    form.style.display = 'block';
    clearAuthStatus(clientDealEditMessageId(dealId));
    const total = form.querySelector('[data-deal-field="total"]');
    if (total) {
        total.focus();
        if (total.select) total.select();
    }
};

window.cancelClientDealEdit = function (dealId) {
    const form = clientDealEditForm(dealId);
    if (form) form.style.display = 'none';
    clearAuthStatus(clientDealEditMessageId(dealId));
};

// Only the three inputs the admin owns are written. remaining_amount is
// trigger-maintained, so writing it here would be overwritten by the next
// payment anyway — it is re-read instead.
window.saveClientDealEdit = async function (dealId) {
    const form = clientDealEditForm(dealId);
    if (!form) return;

    const msgId = clientDealEditMessageId(dealId);
    const fieldValue = function (name) {
        const el = form.querySelector('[data-deal-field="' + name + '"]');
        return el ? el.value : '';
    };
    const amount = function (name) {
        return Number(String(fieldValue(name)).replace(/[^0-9.\-]/g, ''));
    };

    const total = amount('total');
    const advance = amount('advance');
    const installments = Math.max(1, Math.floor(amount('installments') || 1));
    const rawStatus = String(fieldValue('status') || 'pending').toLowerCase();
    const status = ADMIN_DEAL_STATUS_LABELS[rawStatus] ? rawStatus : 'pending';

    // The service is not edited here, so the "pick a service" rule is skipped.
    const problem = adminDealInputError({ total: total, advance: advance, serviceId: 'kept', customName: '' });
    if (problem) {
        setAuthStatus(msgId, 'error', problem);
        return;
    }

    const btn = form.querySelector('[data-deal-save]');
    const original = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.innerHTML = 'Saving...'; }
    setAuthStatus(msgId, 'info', 'Saving the deal...');

    try {
        const res = await window.supabaseClient
            .from('deals')
            .update({
                total_amount: total,
                advance_amount: advance,
                installments_count: installments,
                status: status
            })
            .eq('id', dealId)
            .select('id');
        if (res.error) throw res.error;
        // PostgREST answers 200 with zero rows when RLS filters the write.
        if (!res.data || !res.data.length) {
            throw new Error('The deal was not updated — only an admin account can edit a deal.');
        }
        if (typeof nxToast === 'function') nxToast('Deal updated — the database recalculated the balance.', 'success');
        await loadClientDealsAndPayments(clientDealPayClientId);
    } catch (err) {
        setAuthStatus(msgId, 'error', escapeAdminHtml(err && err.message ? err.message : 'Could not update the deal.'));
    } finally {
        if (btn) { btn.disabled = false; btn.innerHTML = original; }
    }
};

// Called after a proof is approved/rejected: the open client record (if any)
// re-reads its deals so the balance on screen matches the database.
window.refreshClientDetailDealsTab = function () {
    const page = document.getElementById('clientDetailPage');
    if (!page || page.style.display !== 'block') return;
    if (!currentClientDetailId) return;
    loadClientDealsAndPayments(currentClientDetailId);
};

/* ---------- PAYMENT APPROVAL QUEUE (Deal Payments tab) ---------- */

function dealPaymentServiceName(payment, dealById) {
    const deal = payment && payment.deal_id ? dealById[payment.deal_id] : null;
    if (deal && deal.service_name) return deal.service_name;
    return 'Deal';
}

function dealPaymentProofLink(payment) {
    const url = String((payment && payment.screenshot_url) || '');
    if (!/^https?:\/\//i.test(url)) return '';
    return '<a class="btn btn-outline btn-sm" href="' + escapeAdminHtml(url)
        + '" target="_blank" rel="noopener"><i class="fas fa-image"></i> View proof</a>';
}

window.loadAdminDealPayments = async function () {
    const queue = document.getElementById('adminDealPaymentsQueue');
    const tableWrap = document.getElementById('adminDealPaymentsTableWrap');
    const dealsWrap = document.getElementById('adminDealsTableWrap');
    if (!queue && !tableWrap && !dealsWrap) return;

    if (queue) queue.innerHTML = crmTableMessage('Loading payments...');

    const [paymentsRes, dealsRes] = await Promise.all([
        window.supabaseClient
            .from('payments')
            .select('id, deal_id, client_id, amount_paid, payment_type, method, client_note, screenshot_url, status, admin_note, reviewed_at, created_at')
            .order('created_at', { ascending: false })
            .limit(300),
        window.supabaseClient
            .from('deals')
            .select('id, client_id, service_id, service_name, total_amount, advance_amount, remaining_amount, installments_count, status, notes, created_at')
            .order('created_at', { ascending: false })
            .limit(300)
    ]);

    if (adminDealsSchemaMissing(paymentsRes.error) || adminDealsSchemaMissing(dealsRes.error)) {
        const notice = adminDealsNotice();
        if (queue) queue.innerHTML = notice;
        if (tableWrap) tableWrap.innerHTML = '';
        if (dealsWrap) dealsWrap.innerHTML = '';
        return;
    }

    const failure = paymentsRes.error || dealsRes.error;
    if (failure) {
        const notice = crmTableMessage(escapeAdminHtml(failure.message || 'Could not load the payments.'), true);
        if (queue) queue.innerHTML = notice;
        if (tableWrap) tableWrap.innerHTML = '';
        if (dealsWrap) dealsWrap.innerHTML = '';
        return;
    }

    const payments = paymentsRes.data || [];
    const deals = dealsRes.data || [];
    const dealById = {};
    deals.forEach(function (deal) { dealById[deal.id] = deal; });

    // Client names come from profiles, so they are batched into one query.
    await loadAdminDealProfiles(payments.map(p => p.client_id).concat(deals.map(d => d.client_id)));

    renderAdminDealPaymentsQueue(payments, dealById);
    renderAdminDealPaymentsTable(payments, dealById);
    renderAdminDealsTable(deals);

    subscribeAdminDealPayments();
};


function renderAdminDealPaymentsQueue(payments, dealById) {
    const queue = document.getElementById('adminDealPaymentsQueue');
    if (!queue) return;

    const pending = (payments || []).filter(p => String(p.status || '') === 'pending_approval');
    if (!pending.length) {
        queue.innerHTML = crmTableMessage('Nothing to approve. A proof uploaded by a client appears here instantly.');
        return;
    }

    queue.innerHTML = pending.map(function (payment) {
        const deal = payment.deal_id ? dealById[payment.deal_id] : null;
        const serviceName = dealPaymentServiceName(payment, dealById);
        const typeLabel = ADMIN_DEAL_PAY_TYPE_LABELS[payment.payment_type] || 'Payment';
        const remaining = deal && deal.remaining_amount !== null && deal.remaining_amount !== undefined
            ? '<span><i class="fas fa-scale-balanced"></i> ' + crmMoney(deal.remaining_amount)
                + ' left of ' + crmMoney(deal.total_amount) + '</span>'
            : '';
        const method = payment.method
            ? '<span><i class="fas fa-wallet"></i> ' + escapeAdminHtml(payment.method) + '</span>'
            : '';
        const note = payment.client_note
            ? '<p class="deal-pay-note"><i class="fas fa-quote-left"></i> ' + escapeAdminHtml(payment.client_note) + '</p>'
            : '';
        const proof = dealPaymentProofLink(payment);
        const safeId = escapeAdminHtml(payment.id);

        return `
            <article class="deal-pay-card">
                <div class="deal-pay-card-top">
                    <div class="deal-pay-who">
                        <strong>${escapeAdminHtml(adminDealClientName(payment.client_id))}</strong>
                        <small>${escapeAdminHtml(serviceName)} &middot; ${escapeAdminHtml(typeLabel)}</small>
                    </div>
                    <span class="deal-pay-amount">${crmMoney(payment.amount_paid)}</span>
                </div>
                <div class="deal-pay-facts">
                    <span><i class="fas fa-calendar-day"></i> ${crmDate(payment.created_at)}</span>
                    ${method}
                    ${remaining}
                </div>
                ${note}
                <div class="deal-pay-actions">
                    ${proof || '<span class="deal-pay-noproof"><i class="fas fa-circle-exclamation"></i> No proof attached</span>'}
                    <button type="button" class="btn btn-primary btn-sm" onclick="reviewDealPayment('${safeId}','approved')">
                        <i class="fas fa-circle-check"></i> Approve
                    </button>
                    <button type="button" class="btn btn-outline btn-sm" onclick="reviewDealPayment('${safeId}','rejected')">
                        <i class="fas fa-circle-xmark"></i> Reject
                    </button>
                </div>
            </article>`;
    }).join('');
}


function renderAdminDealPaymentsTable(payments, dealById) {
    const wrap = document.getElementById('adminDealPaymentsTableWrap');
    if (!wrap) return;
    if (!payments || !payments.length) {
        wrap.innerHTML = crmTableMessage('No payment has been uploaded yet.');
        return;
    }

    wrap.innerHTML = `
        <table class="admin-table">
            <thead>
                <tr>
                    <th>Client</th>
                    <th>Service</th>
                    <th>Amount</th>
                    <th>Type</th>
                    <th>Method</th>
                    <th>Status</th>
                    <th>Uploaded</th>
                    <th>Proof</th>
                </tr>
            </thead>
            <tbody>
                ${payments.map(function (payment) {
                    return `<tr>
                        <td>${escapeAdminHtml(adminDealClientName(payment.client_id))}</td>
                        <td>${escapeAdminHtml(dealPaymentServiceName(payment, dealById))}</td>
                        <td>${crmMoney(payment.amount_paid)}</td>
                        <td>${escapeAdminHtml(ADMIN_DEAL_PAY_TYPE_LABELS[payment.payment_type] || 'Payment')}</td>
                        <td>${escapeAdminHtml(payment.method || '—')}</td>
                        <td>${adminDealPayPill(payment.status)}</td>
                        <td>${crmDate(payment.created_at)}</td>
                        <td>${dealPaymentProofLink(payment) || '—'}</td>
                    </tr>`;
                }).join('')}
            </tbody>
        </table>`;
}

function renderAdminDealsTable(deals) {
    const wrap = document.getElementById('adminDealsTableWrap');
    if (!wrap) return;
    if (!deals || !deals.length) {
        wrap.innerHTML = crmTableMessage('No deal has been finalized yet. Open a live chat and press Finalize Deal.');
        return;
    }

    wrap.innerHTML = `
        <table class="admin-table">
            <thead>
                <tr>
                    <th>Client</th>
                    <th>Service</th>
                    <th>Total</th>
                    <th>Advance</th>
                    <th>Remaining</th>
                    <th>Installments</th>
                    <th>Status</th>
                    <th>Created</th>
                </tr>
            </thead>
            <tbody>
                ${deals.map(function (deal) {
                    return `<tr>
                        <td>${escapeAdminHtml(adminDealClientName(deal.client_id))}</td>
                        <td>${escapeAdminHtml(deal.service_name || 'General inquiry')}</td>
                        <td>${crmMoney(deal.total_amount)}</td>
                        <td>${crmMoney(deal.advance_amount)}</td>
                        <td>${crmMoney(deal.remaining_amount)}</td>
                        <td>${escapeAdminHtml(String(deal.installments_count == null ? 1 : deal.installments_count))}</td>
                        <td>${adminDealStatusPill(deal.status)}</td>
                        <td>${crmDate(deal.created_at)}</td>
                    </tr>`;
                }).join('')}
            </tbody>
        </table>`;
}


/* ---------- APPROVE / REJECT A PAYMENT ---------- */

window.reviewDealPayment = async function (paymentId, decision) {
    if (!paymentId || (decision !== 'approved' && decision !== 'rejected')) return;

    let adminNote = '';
    if (decision === 'rejected') {
        const answer = window.prompt('Why is this payment rejected? The client reads this note in My Deals.');
        if (answer === null) return;
        adminNote = String(answer).trim();
        if (!adminNote) {
            if (typeof nxToast === 'function') nxToast('A rejection needs a short reason for the client.', 'error');
            return;
        }
    }

    let reviewerId = null;
    try {
        const who = await window.supabaseClient.auth.getUser();
        if (who && who.data && who.data.user) reviewerId = who.data.user.id;
    } catch (e) { /* the column is nullable */ }

    // Status is the only thing the balance trigger watches: approved payments
    // settle the deal, rejected ones stay for the audit trail.
    const { data, error } = await window.supabaseClient
        .from('payments')
        .update({
            status: decision,
            admin_note: adminNote || null,
            reviewed_by: reviewerId,
            reviewed_at: new Date().toISOString()
        })
        .eq('id', paymentId)
        .select('id, status');

    if (error) {
        if (typeof nxToast === 'function') nxToast('Could not update the payment: ' + error.message, 'error');
        return;
    }
    // PostgREST answers 200 with zero rows when RLS filters the write.
    if (!data || !data.length) {
        if (typeof nxToast === 'function') nxToast('This payment could not be updated. Sign in with an admin account.', 'error');
        return;
    }

    if (typeof nxToast === 'function') {
        nxToast(decision === 'approved'
            ? 'Payment approved. The deal balance was settled automatically.'
            : 'Payment rejected. The client can upload a new proof.', 'success');
    }
    window.loadAdminDealPayments();
    // The open client record shows the same balance, so it is re-read too.
    if (typeof window.refreshClientDetailDealsTab === 'function') window.refreshClientDetailDealsTab();
};

/* ---------- REALTIME ---------- */

// One channel for the whole session: a client upload lands in the queue while
// the dashboard is already open.
function subscribeAdminDealPayments() {
    if (adminDealPaymentsChannel || !window.supabaseClient) return;
    try {
        adminDealPaymentsChannel = window.supabaseClient
            .channel('admin-deal-payments')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'payments' }, function () {
                const tab = document.getElementById('dealPaymentsTab');
                if (!tab || tab.style.display === 'none') return;
                window.loadAdminDealPayments();
            })
            .subscribe();
    } catch (err) {
        console.warn('payment realtime unavailable:', err && err.message ? err.message : err);
    }
}

