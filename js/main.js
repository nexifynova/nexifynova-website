// ============================================================
// 0. UTILS & INIT
// ============================================================
window.togglePasswordVisibility = function(inputId, iconElement) {
    const input = document.getElementById(inputId);
    if (input.type === 'password') {
        input.type = 'text';
        iconElement.classList.remove('fa-eye');
        iconElement.classList.add('fa-eye-slash');
    } else {
        input.type = 'password';
        iconElement.classList.remove('fa-eye-slash');
        iconElement.classList.add('fa-eye');
    }
};

window.addEventListener('load', function() {
    const skeleton = document.getElementById('loadingSkeleton');
    if(skeleton) setTimeout(function() { skeleton.classList.add('hidden'); }, 600);

    // These renderers live in js/admin.js. The old `typeof … === 'function'`
    // guards skipped them without a word, so the Projects and Blog grids just
    // stayed empty when admin.js failed to load. Say so out loud and put the
    // reason on screen instead of an empty section.
    loadPublicSection('loadProjectsFromSupabase', 'projectsGrid', 'projects');
    loadPublicSection('loadBlogsFromSupabase', 'blogGrid', 'posts');

    if(typeof window.updateDashboardStats === 'function') {
        try { window.updateDashboardStats(); } catch (err) { console.error('Dashboard stats failed:', err); }
    }
});

function loadPublicSection(fnName, gridId, label) {
    if (typeof window[fnName] === 'function') {
        try {
            const pending = window[fnName]();
            if (pending && typeof pending.catch === 'function') {
                pending.catch(function (err) {
                    console.error(fnName + '() rejected:', err);
                    showPublicSectionError(gridId, label);
                });
            }
        } catch (err) {
            console.error(fnName + '() threw:', err);
            showPublicSectionError(gridId, label);
        }
        return;
    }

    console.error(fnName + '() is not defined — js/admin.js did not load or did not parse. '
        + 'Run `node tools/check-globals.js` and check the console for a SyntaxError.');
    showPublicSectionError(gridId, label);
}

// Never leave "Loading…" (or an empty grid) on screen with no explanation.
function showPublicSectionError(gridId, label) {
    const grid = document.getElementById(gridId);
    if (!grid || grid.children.length > 0) return;
    grid.innerHTML = '<p class="public-load-error" style="grid-column:1/-1;text-align:center;'
        + 'color:var(--text-muted);padding:24px 0;">We could not load the ' + label + ' right now. '
        + 'Please refresh the page, or <a href="#contact" style="color:var(--accent);">contact us</a> '
        + 'and we will send the details.</p>';
}

// ============================================================
// 1. CUSTOM CURSOR
// ============================================================
const cursor = document.getElementById('customCursor');
let mouseX = 0, mouseY = 0;
let ringX = 0, ringY = 0;

if (cursor) {
    const dot = cursor.querySelector('.cursor-dot');
    const ring = cursor.querySelector('.cursor-ring');

    dot.style.transform = 'translate3d(-100px, -100px, 0)';
    ring.style.transform = 'translate3d(-100px, -100px, 0)';
    cursor.style.opacity = '0';

    const handleMouseMove = (e) => {
        cursor.style.opacity = '1';
        mouseX = e.clientX;
        mouseY = e.clientY;
        dot.style.transform = `translate3d(${mouseX}px, ${mouseY}px, 0)`;
        ringX += (mouseX - ringX) * 0.08;
        ringY += (mouseY - ringY) * 0.08;
        ring.style.transform = `translate3d(${ringX}px, ${ringY}px, 0)`;
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseover', handleMouseMove);
    document.addEventListener('mouseleave', () => { cursor.style.opacity = '0'; });
    document.addEventListener('mouseenter', () => { cursor.style.opacity = '1'; });

    const hoverElements = document.querySelectorAll('a, button, .btn, .logo-wrapper, .project-card a, .nav-links a, .theme-toggle, .hamburger, .btn-filter, .delete-btn, .logout-btn, .modal-close-btn, .dropdown-trigger, .dropdown-menu a, .icon-btn, .close-profile-btn, .password-toggle');
    hoverElements.forEach(el => {
        el.addEventListener('mouseenter', function() { cursor.classList.add('hover'); });
        el.addEventListener('mouseleave', function() { cursor.classList.remove('hover'); });
    });
}

// ============================================================
// 2. PARTICLE BACKGROUND
// ============================================================
const canvas = document.getElementById('particleCanvas');
let particles = [];
let animationId;

if (canvas) {
    const ctx = canvas.getContext('2d');

    // Particle colour follows the active theme: css/themes.css exposes
    // `--particle-color` as an "r, g, b" triple, and js/theme.js fires
    // `nexify:themechange` whenever the visitor switches skins.
    const particleColor = { rgb: '37, 99, 235' };
    function readParticleColor() {
        const value = getComputedStyle(document.documentElement)
            .getPropertyValue('--particle-color').trim();
        particleColor.rgb = value || '37, 99, 235';
    }
    readParticleColor();
    document.addEventListener('nexify:themechange', readParticleColor);

    function resizeCanvas() {
        const hero = canvas.parentElement;
        if(!hero) return;
        const rect = hero.getBoundingClientRect();
        canvas.width = rect.width;
        canvas.height = rect.height;
    }
    class Particle {
        constructor() {
            this.x = Math.random() * canvas.width;
            this.y = Math.random() * canvas.height;
            this.size = Math.random() * 2 + 0.5;
            this.speedX = (Math.random() - 0.5) * 0.4;
            this.speedY = (Math.random() - 0.5) * 0.4;
            this.opacity = Math.random() * 0.28 + 0.12;
        }
        update() {
            this.x += this.speedX;
            this.y += this.speedY;
            if (this.x < 0 || this.x > canvas.width) this.speedX *= -1;
            if (this.y < 0 || this.y > canvas.height) this.speedY *= -1;
        }
        draw() {
            ctx.beginPath();
            ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
            // Theme accent (see --particle-color): on the light hero the
            // dots read as a faint tech grid, on classic they are gold.
            ctx.fillStyle = 'rgba(' + particleColor.rgb + ', ' + this.opacity + ')';
            ctx.fill();
            for (let i = 0; i < particles.length; i++) {
                const dx = this.x - particles[i].x;
                const dy = this.y - particles[i].y;
                const distance = Math.sqrt(dx * dx + dy * dy);
                if (distance < 120) {
                    ctx.beginPath();
                    ctx.moveTo(this.x, this.y);
                    ctx.lineTo(particles[i].x, particles[i].y);
                    ctx.strokeStyle = 'rgba(' + particleColor.rgb + ', ' + (0.1 * (1 - distance / 120)) + ')';
                    ctx.lineWidth = 0.5;
                    ctx.stroke();
                }
            }
        }
    }

    function initParticles() {
        const count = Math.min(Math.floor((canvas.width * canvas.height) / 8000), 120);
        particles = [];
        for (let i = 0; i < count; i++) { particles.push(new Particle()); }
    }

    function animateParticles() {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        particles.forEach(p => { p.update(); p.draw(); });
        animationId = requestAnimationFrame(animateParticles);
    }

    function startParticles() {
        resizeCanvas();
        initParticles();
        animateParticles();
    }
    window.addEventListener('resize', function() { resizeCanvas(); initParticles(); });
    setTimeout(startParticles, 100);
}

// ============================================================
// 3. NAVBAR & MODALS
// ============================================================
const hamburger = document.getElementById('hamburger');
const navLinks = document.getElementById('navLinks');
if (hamburger && navLinks) {
    hamburger.addEventListener('click', function() {
        this.classList.toggle('active');
        navLinks.classList.toggle('open');
    });
    document.querySelectorAll('.nav-links a').forEach(link => {
        link.addEventListener('click', () => {
            hamburger.classList.remove('active');
            navLinks.classList.remove('open');
        });
    });
}

function toggleUserDropdown() {
    const menu = document.getElementById('userDropdownMenu');
    const trigger = document.getElementById('userDropdownTrigger');
    if(menu && trigger) {
        menu.classList.toggle('open');
        trigger.classList.toggle('open');
    }
}

function closeUserDropdown() {
    const menu = document.getElementById('userDropdownMenu');
    const trigger = document.getElementById('userDropdownTrigger');
    if(menu && trigger) {
        menu.classList.remove('open');
        trigger.classList.remove('open');
    }
}

document.addEventListener('click', function(e) {
    const dropdown = document.getElementById('userDropdown');
    if (dropdown && !dropdown.contains(e.target)) { closeUserDropdown(); }
});

window.scrollToTop = function() { window.scrollTo({ top: 0, behavior: 'smooth' }); };

window.openPageModal = function(id) {
    const modal = document.getElementById(id);
    if (modal) { 
        modal.style.display = 'block'; 
        document.body.style.overflow = 'hidden'; 
        modal.scrollTop = 0; 
    }
    if (id === 'careerPage') { loadJobOpenings(); }
};

window.closePageModal = function(id) {
    const modal = document.getElementById(id);
    if (modal) { modal.style.display = 'none'; document.body.style.overflow = 'auto'; }
};

document.addEventListener('keydown', function(event) {
    if (event.key === 'Escape') {
        document.querySelectorAll('.page-modal').forEach(m => {
            if (m.style.display === 'block') { m.style.display = 'none'; document.body.style.overflow = 'auto'; }
        });
        const adminPopup = document.getElementById('adminLoginModal');
        if (adminPopup && adminPopup.style.display === 'flex' && typeof window.closeAdminLoginModal === 'function') {
            window.closeAdminLoginModal(true);
        }
    }
});

// Lightbox
const lightbox = document.getElementById('lightbox');
const lightboxImage = document.getElementById('lightboxImage');
window.openLightbox = function(src) {
    if(lightbox && lightboxImage) {
        lightboxImage.src = src;
        lightbox.style.display = 'flex';
        document.body.style.overflow = 'hidden';
    }
};
window.closeLightbox = function() {
    if(lightbox) {
        lightbox.style.display = 'none';
        document.body.style.overflow = 'auto';
    }
};

// ============================================================
// 4. LOAD DYNAMIC JOBS (FOR CAREER PAGE)
// ============================================================
async function loadJobOpenings() {
    const select = document.getElementById('careerPosition');
    if (!select) return;
    
    select.innerHTML = '<option value="">Loading jobs...</option>';
    
    try {
        const { data, error } = await window.supabaseClient.from('job_openings').select('*').eq('is_active', true).order('id', { ascending: false });
        if (error) throw error;
        
        if (!data || data.length === 0) {
            select.innerHTML = '<option value="">No open positions currently</option>';
            return;
        }
        
        select.innerHTML = '<option value="">Select a position...</option>';
        data.forEach(job => {
            select.innerHTML += `<option value="${job.title}">${job.title} (${job.type} - ${job.location})</option>`;
        });
    } catch (err) {
        console.error('Error loading jobs:', err);
        select.innerHTML = '<option value="">Error loading jobs</option>';
    }
}

// ============================================================
// 5. AUTH & PROFILE (Supabase Auth - Secure)
// ============================================================
let currentUser = null;
let currentEmployeeDetails = null;
let currentChatOrderId = null;

// Creates the missing public.profiles row for accounts that never went through
// the site's own "Register" form (Google / any OAuth provider). Without it the
// user has a valid session but no profile, so the navbar kept showing "Guest".
// Returns the row that should be used for rendering, or null when even the auth
// user could not be read.
async function ensureProfileRow(userId) {
    let fallback = null;
    try {
        const { data: userRes } = await window.supabaseClient.auth.getUser();
        const user = userRes && userRes.user;
        if (!user || !user.id || user.id !== userId) return null;
        const meta = user.user_metadata || {};
        fallback = {
            id: user.id,
            email: user.email || '',
            name: meta.name || meta.full_name || meta.user_name ||
                (user.email ? String(user.email).split('@')[0] : ''),
            role: meta.role === 'employee' ? 'employee' : 'client'
        };
        const { error } = await window.supabaseClient.from('profiles').insert(fallback);
        if (error) {
            // RLS may refuse the insert (no self-insert policy); the row may also
            // already exist from a trigger that ran after our read. Either way the
            // fallback keeps the UI usable instead of falling back to "Guest".
            console.warn('Could not create profile row:', error.message);
            return fallback;
        }
        const { data } = await window.supabaseClient
            .from('profiles').select('*').eq('id', userId).maybeSingle();
        return data || fallback;
    } catch (err) {
        console.warn('Profile bootstrap failed:', err && err.message);
        return fallback;
    }
}

async function fetchUserProfile(userId) {
    try {
        let { data } = await window.supabaseClient.from('profiles').select('*').eq('id', userId).maybeSingle();
        if (!data) data = await ensureProfileRow(userId);
        if (data) {
            currentUser = data;
            if (currentUser.role === 'employee') {
                const { data: empData } = await window.supabaseClient.from('employees').select('*').eq('id', userId).maybeSingle();
                currentEmployeeDetails = empData;
            }
            updateNavbarUser();
            checkNavbarNotifications(); 
            
            if (document.getElementById('profilePage') && document.getElementById('profilePage').style.display === 'block') {
                loadProfile();
            }
        }
    } catch (err) { console.error("Error fetching profile:", err); }
}

function markAuthReady() {
    // Un-gates the auth-only navbar entries once the real session is known
    // (see html.auth-loading in css/style.css). Prevents "Sign In" from
    // flashing for a signed-in admin and vice versa.
    document.documentElement.classList.remove('auth-loading');
}

function updateNavbarUser() {
    const label = document.getElementById('userDropdownLabel');
    const loginEmpItem = document.getElementById('loginEmployeeDropdownItem');
    const loginClientItem = document.getElementById('loginClientDropdownItem');
    const registerItem = document.getElementById('registerDropdownItem');
    const divider = document.getElementById('dropdownDivider');
    const empDashItem = document.getElementById('employeeDashboardDropdownItem');
    const profileItem = document.getElementById('profileDropdownItem');
    const logoutItem = document.getElementById('logoutDropdownItem');

    markAuthReady();
    if (!label) return;

    if (currentUser) {
        label.textContent = currentUser.name || 'User';
        if(loginEmpItem) loginEmpItem.style.display = 'none';
        if(loginClientItem) loginClientItem.style.display = 'none';
        if(registerItem) registerItem.style.display = 'none';
        if(divider) divider.style.display = 'block';
        
        if (currentUser.role === 'employee') {
            if(empDashItem) empDashItem.style.display = 'block';
            if(profileItem) profileItem.style.display = 'none'; 
        } else {
            if(empDashItem) empDashItem.style.display = 'none';
            if(profileItem) profileItem.style.display = 'block';
        }
        if(logoutItem) logoutItem.style.display = 'block';
    } else {
        label.textContent = 'Guest';
        label.style.color = ''; 
        if(loginEmpItem) loginEmpItem.style.display = 'block';
        if(loginClientItem) loginClientItem.style.display = 'block';
        if(registerItem) registerItem.style.display = 'block';
        if(divider) divider.style.display = 'none';
        if(empDashItem) empDashItem.style.display = 'none';
        if(profileItem) profileItem.style.display = 'none';
        if(logoutItem) logoutItem.style.display = 'none';
    }
}

// ------------------------------------------------------------
// SIGN-IN INTENT: "Employee" vs "Outsider User"
// ------------------------------------------------------------
// One form serves both roles - the credentials are the same - so the intent
// only decides where a successful sign-in lands and what the form says it will
// do. It is a hint, never a gate: the account's real role in public.profiles
// always wins (see routeAfterPasswordLogin).
let authIntent = 'client';
const AUTH_INTENT_COPY = {
    employee: {
        hint: 'Signing in as an <strong>employee</strong> opens your employee dashboard.',
        button: 'Sign in as Employee'
    },
    client: {
        hint: 'Signing in as an <strong>outsider user</strong> opens your client dashboard.',
        button: 'Sign in as Outsider User'
    }
};

function setAuthIntent(intent) {
    authIntent = (intent === 'employee') ? 'employee' : 'client';
    const empBtn = document.getElementById('intentEmployeeBtn');
    const clientBtn = document.getElementById('intentClientBtn');
    if (empBtn) empBtn.classList.toggle('active', authIntent === 'employee');
    if (clientBtn) clientBtn.classList.toggle('active', authIntent === 'client');
    const hint = document.getElementById('authIntentHint');
    if (hint) {
        hint.innerHTML = '<i class="fas fa-info-circle"></i> <span>' + AUTH_INTENT_COPY[authIntent].hint + '</span>';
    }
    const submitBtn = document.getElementById('loginSubmitBtn');
    if (submitBtn) submitBtn.textContent = AUTH_INTENT_COPY[authIntent].button;
    return authIntent;
}
window.setAuthIntent = setAuthIntent;

// Opens one of the two sign-in pages. window.openPageModal is the normal path,
// but nothing here depends on it being reachable: when it is missing or throws,
// the modal is resolved and shown directly instead. A click that silently did
// nothing was the reported symptom, so every failure below is visible in the
// console and, when the modal cannot be opened at all, to the visitor.
function openAuthPageModal(id) {
    if (typeof window.openPageModal === 'function') {
        try { window.openPageModal(id); } catch (err) { console.error('openPageModal("' + id + '") failed:', err); }
    }
    const modal = document.getElementById(id);
    if (!modal) {
        console.error('Cannot open #' + id + ': the element is not in the document.');
        return false;
    }
    if (modal.style.display !== 'block') {
        modal.style.display = 'block';
        document.body.style.overflow = 'hidden';
        modal.scrollTop = 0;
    }
    return true;
}
window.openAuthPageModal = openAuthPageModal;

// Shared with the delegated listener below so one click cannot run the work twice.
let lastRoleSignInAt = 0;

// Called by the two "Sign in as ..." entries in the Guest dropdown.
window.startRoleSignIn = function (intent) {
    lastRoleSignInAt = Date.now();
    setAuthIntent(intent);
    closeUserDropdown();

    // #adminLoginModal is stacked above every page modal, so opening the login
    // page underneath an open admin popup looked like the click had failed.
    if (typeof window.closeAdminLoginModal === 'function') {
        try { window.closeAdminLoginModal(false); } catch (e) { /* ignore */ }
    }

    clearAuthStatus('loginStatus');
    if (!openAuthPageModal('loginPage')) {
        nxToast('The sign-in form could not be opened. Please reload the page.', 'error');
        return false;
    }

    const emailInput = document.getElementById('loginEmail');
    if (emailInput) setTimeout(() => { try { emailInput.focus(); } catch (e) { /* ignore */ } }, 200);
    return false;
};

// Second path for the same two entries. The inline onclick stays, but a blocked
// or stripped inline handler (CSP, an extension, a botched template edit) no
// longer leaves the entries dead - the data-role-signin attribute still opens
// the form. The 400ms window stops a normal click from running the work twice.
document.addEventListener('click', function (event) {
    const target = (event.target && event.target.closest)
        ? event.target.closest('[data-role-signin]')
        : null;
    if (!target) return;
    event.preventDefault();
    if (Date.now() - lastRoleSignInAt < 400) return;
    window.startRoleSignIn(target.getAttribute('data-role-signin'));
});

// The chosen intent is honoured where it matches the account, and explained
// where it does not - signing an outsider into the employee dashboard (or
// leaving them on an empty page) would be worse than saying so.
async function routeAfterPasswordLogin(session) {
    if (!currentUser && session && session.user) {
        await fetchUserProfile(session.user.id);
    }
    const role = currentUser && currentUser.role ? String(currentUser.role).toLowerCase() : 'client';
    const name = (currentUser && (currentUser.name || currentUser.email)) || '';

    closePageModal('loginPage');
    closeUserDropdown();

    if (role === 'admin') {
        nxToast('Signed in as ' + name + ' (admin). Opening the admin dashboard.', 'success');
        if (typeof window.openAdminPanel === 'function') { await window.openAdminPanel(); }
        return;
    }

    if (role === 'employee') {
        if (authIntent !== 'employee') {
            nxToast('This is an employee account, so it opens the employee dashboard.', 'info');
        }
        if (typeof window.openEmployeeDashboard === 'function') { await window.openEmployeeDashboard(); }
        return;
    }

    if (authIntent === 'employee') {
        nxToast('This account is an outsider user account, so it has no employee dashboard. Opening your client dashboard instead.', 'info');
    } else {
        nxToast('Signed in as ' + name + '. Opening your client dashboard.', 'success');
    }
    if (typeof window.openClientServices === 'function') {
        await window.openClientServices();
    } else if (typeof window.openClientDashboard === 'function') {
        await window.openClientDashboard('profile');
    } else {
        openPageModal('profilePage');
        loadProfile();
    }
}

async function checkNavbarNotifications() {
    if (!currentUser) return;
    const label = document.getElementById('userDropdownLabel');
    if(!label) return;

    if (currentUser.role === 'admin') {
        const { count: orderCount } = await window.supabaseClient.from('employee_orders').select('*', { count: 'exact', head: true }).eq('has_new_update', true);
        const { count: chatCount }  = await window.supabaseClient.from('employee_orders').select('*', { count: 'exact', head: true }).eq('admin_chat_unread', true);
        if ((orderCount || 0) + (chatCount || 0) > 0) {
            label.style.color = 'var(--success)';
            label.style.fontWeight = 'bold';
        } else {
            label.style.color = '';
            label.style.fontWeight = '';
        }
    }
    
    if (currentUser.role === 'employee') {
        const { count: chatCount } = await window.supabaseClient.from('employee_orders').select('*', { count: 'exact', head: true }).eq('employee_id', currentUser.id).eq('employee_chat_unread', true);
        const { count: orderCount } = await window.supabaseClient.from('employee_orders').select('*', { count: 'exact', head: true }).eq('employee_id', currentUser.id).eq('has_new_update', true);

        if ((chatCount || 0) > 0) {
            label.style.color = 'var(--success)';
            label.style.fontWeight = 'bold';
        } else if ((orderCount || 0) > 0) {
            label.style.color = 'var(--warning)';
            label.style.fontWeight = 'bold';
        } else {
            label.style.color = '';
            label.style.fontWeight = '';
        }
    }
}

window.logoutUser = async function() {
    await window.supabaseClient.auth.signOut();
    currentUser = null;
    currentEmployeeDetails = null;
    updateNavbarUser();
    closeUserDropdown();
    alert('Logged out successfully.');
    closePageModal('profilePage');
    closePageModal('loginPage');
    closePageModal('employeeDashboardPage');
};

function loadProfile() {
    if (!currentUser) return;
    const setVal = (id, val) => { const el = document.getElementById(id); if(el) el.value = val || ''; };
    setVal('profileName', currentUser.name || '');
    setVal('profileEmail', currentUser.email || '');
    setVal('profilePhone', currentUser.phone || '');
    setVal('profileCity', currentUser.city || '');
    setVal('profileBusiness', currentUser.business || '');
    setVal('profileBizType', currentUser.biz_type || '');
    renderClientDashboardHead(currentUser);
    clearProfileBanner();
    markProfileFormClean();
}

/* ============================================================
   CLIENT DASHBOARD (the profile page)
   ------------------------------------------------------------
   Three tabs - My Profile / My Inquiries & Deals / Messages -
   under a small identity header. The order flow itself
   ("Connect to Company") moved to the Services page.
   ============================================================ */

// Mirrored copy of the signed-in client's profile. public.profiles stays the
// single source of truth; this mirror only lets an already-open screen (the
// admin's Client Detail page, or a second tab) repaint immediately after the
// client presses "Save Changes" instead of waiting for a full reload.
const CLIENT_PROFILE_CACHE_PREFIX = 'nexify_client_profile:';

function clientProfileCacheKey(id) {
    return CLIENT_PROFILE_CACHE_PREFIX + id;
}

// "Muhammad Ali" -> "MA". Falls back to the email, then to the brand.
function clientInitials(name, email) {
    const source = String(name || '').trim() || String(email || '').trim();
    if (!source) return 'NN';
    const parts = source.split(/[\s._@+\-]+/).filter(Boolean);
    if (!parts.length) return 'NN';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
}

// The shape both dashboards read, so a row from Supabase and a row from the
// local mirror render identically.
function clientProfileSnapshot(profile) {
    const row = profile || {};
    return {
        id: row.id || '',
        name: row.name || '',
        email: row.email || '',
        phone: row.phone || '',
        city: row.city || '',
        business: row.business || '',
        biz_type: row.biz_type || '',
        client_reg_id: row.client_reg_id || '',
        status: row.status || '',
        created_at: row.created_at || ''
    };
}

// Fills the identity strip above the dashboard tabs. Everything is optional: a
// project that has not run the client-registry migration simply hides the
// registry pill instead of printing an empty badge.
function renderClientDashboardHead(profile) {
    const data = clientProfileSnapshot(profile);
    const initials = document.getElementById('clientDashInitials');
    const name = document.getElementById('clientDashName');
    const email = document.getElementById('clientDashEmail');
    const regPill = document.getElementById('clientDashRegId');
    const sincePill = document.getElementById('clientDashSince');

    if (initials) initials.textContent = clientInitials(data.name, data.email);
    if (name) name.textContent = data.name || 'Client';
    if (email) email.textContent = data.email || 'No email on file';

    if (regPill) {
        const chip = regPill.querySelector('span') || regPill;
        if (data.client_reg_id) {
            chip.textContent = data.client_reg_id;
            regPill.style.display = '';
        } else {
            regPill.style.display = 'none';
        }
    }

    if (sincePill) {
        const chip = sincePill.querySelector('span') || sincePill;
        chip.textContent = data.created_at ? 'Member since ' + clientDate(data.created_at) : 'Client account';
    }
}

function cacheClientProfile(profile) {
    const data = clientProfileSnapshot(profile);
    if (!data.id) return;
    try {
        localStorage.setItem(clientProfileCacheKey(data.id), JSON.stringify({
            profile: data,
            updated_at: new Date().toISOString()
        }));
    } catch (err) { /* storage disabled: the database row is still current */ }

    // Same-tab notification. The `storage` event only fires in OTHER tabs, so
    // the admin Client Detail page listens for both.
    try {
        document.dispatchEvent(new CustomEvent('nexify:clientprofile', {
            detail: { id: data.id, profile: data }
        }));
    } catch (err) { /* very old browser: nothing to sync live */ }
}

/* ---------- save banner + dirty tracking ---------- */

function setProfileBanner(kind, message) {
    const box = document.getElementById('profileSuccess');
    const text = document.getElementById('profileSuccessText');
    if (!box) return;
    const icon = box.querySelector('i');
    box.classList.toggle('is-error', kind === 'error');
    if (icon) icon.className = kind === 'error' ? 'fas fa-circle-exclamation' : 'fas fa-circle-check';
    if (text) text.textContent = message || '';
    box.style.display = message ? 'flex' : 'none';
}

function clearProfileBanner() {
    setProfileBanner('success', '');
}

// Serialised form state, so "Save Changes" can stay disabled until something
// has actually changed.
function profileFormValues() {
    const read = (id) => {
        const el = document.getElementById(id);
        return el ? String(el.value || '').trim() : '';
    };
    return JSON.stringify({
        name: read('profileName'),
        email: read('profileEmail'),
        phone: read('profilePhone'),
        city: read('profileCity'),
        business: read('profileBusiness'),
        biz_type: read('profileBizType')
    });
}

let profileFormBaseline = null;

function markProfileFormClean() {
    profileFormBaseline = profileFormValues();
    syncProfileSaveState();
}

function syncProfileSaveState() {
    const btn = document.getElementById('profileSaveBtn');
    if (!btn || btn.dataset.saving === '1') return;
    const dirty = profileFormBaseline === null || profileFormValues() !== profileFormBaseline;
    btn.disabled = !dirty;
    btn.title = dirty ? 'Save your changes' : 'Nothing to save yet';
}

function setProfileSaving(isSaving) {
    const btn = document.getElementById('profileSaveBtn');
    if (!btn) return;
    btn.dataset.saving = isSaving ? '1' : '0';
    btn.disabled = !!isSaving;
    btn.innerHTML = isSaving
        ? '<i class="fas fa-circle-notch fa-spin"></i> Saving...'
        : '<i class="fas fa-floppy-disk"></i> Save Changes';
    if (!isSaving) syncProfileSaveState();
}

/* ---------- dashboard tabs ---------- */

window.switchClientDashboard = function (tab) {
    const key = (tab === 'deals' || tab === 'messages' || tab === 'mydeals') ? tab : 'profile';
    const sections = {
        profile: 'clientDashboardProfile',
        deals: 'clientDashboardDeals',
        mydeals: 'clientDashboardMyDeals',
        messages: 'clientDashboardMessages'
    };
    const buttons = {
        profile: 'clientDashTabProfile',
        deals: 'clientDashTabDeals',
        mydeals: 'clientDashTabMyDeals',
        messages: 'clientDashTabMessages'
    };

    Object.keys(sections).forEach(name => {
        const section = document.getElementById(sections[name]);
        if (section) section.style.display = name === key ? 'block' : 'none';
        const btn = document.getElementById(buttons[name]);
        if (btn) {
            const isActive = name === key;
            btn.classList.toggle('active', isActive);
            btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
        }
    });

    if (key === 'deals') loadClientDashboardDeals();
    if (key === 'mydeals') loadClientMyDeals();
};

// Opens the client dashboard on a given tab. Used by the navbar dropdown, the
// Services page and every dashboard deep link.
window.openClientDashboard = async function (tab) {
    let user = currentUser;

    if (!user && typeof getClientSessionUser === 'function') {
        const sessionUser = await getClientSessionUser();
        if (!sessionUser) {
            if (typeof setAuthIntent === 'function') setAuthIntent('client');
            openAuthPageModal('loginPage');
            setAuthStatus('loginStatus', 'info', 'Please sign in to open your client dashboard.');
            return;
        }
        await fetchUserProfile(sessionUser.id);
        user = currentUser;
    }

    if (!user) {
        if (typeof setAuthIntent === 'function') setAuthIntent('client');
        openAuthPageModal('loginPage');
        setAuthStatus('loginStatus', 'info', 'Please sign in to open your client dashboard.');
        return;
    }

    // Employees have their own portal; never drop them into the client one.
    if (user.role === 'employee' && typeof window.openEmployeeDashboard === 'function') {
        await window.openEmployeeDashboard();
        return;
    }

    openPageModal('profilePage');
    loadProfile();
    window.switchClientDashboard(tab || 'profile');
};

/* ---------- tab 2: inquiries & deals ---------- */

async function loadClientDashboardDeals() {
    const list = document.getElementById('clientDashDealsList');
    if (!list) return;

    const setStat = (id, value) => {
        const el = document.getElementById(id);
        if (el) el.textContent = String(value);
    };

    const user = typeof getClientSessionUser === 'function' ? await getClientSessionUser() : null;
    if (!user) {
        list.innerHTML = '<p class="admin-table-empty">Sign in again to see your deals.</p>';
        return;
    }

    list.innerHTML = '<p class="admin-table-empty">Loading your deals...</p>';

    const [inquiriesRes, ordersRes] = await Promise.all([
        window.supabaseClient
            .from('inquiries')
            .select('id, service_id, message, status, created_at')
            .eq('user_id', user.id)
            .order('created_at', { ascending: false }),
        window.supabaseClient
            .from('orders')
            .select('id, order_id_string, service_id, status, payment_status, total_amount, advance_paid, expected_delivery_date, created_at')
            .eq('user_id', user.id)
            .order('created_at', { ascending: false })
    ]);

    if (inquiriesRes.error && ordersRes.error) {
        list.innerHTML = '<p class="admin-table-empty admin-table-error">'
            + escapeClientHtml(inquiriesRes.error.message || 'Could not load your deals.')
            + '</p>';
        return;
    }

    const inquiries = inquiriesRes.data || [];
    const orders = ordersRes.data || [];
    const openDeals = inquiries.filter(item => {
        const status = String(item.status || 'pending').toLowerCase();
        return status === 'pending' || status === 'in_discussion';
    }).length;

    setStat('clientDashStatInquiries', inquiries.length);
    setStat('clientDashStatOpen', openDeals);
    setStat('clientDashStatOrders', orders.length);

    if (!inquiries.length && !orders.length) {
        list.innerHTML = '<div class="client-empty-state">'
            + '<i class="fas fa-handshake"></i>'
            + '<h3>No deals yet</h3>'
            + '<p>When you inquire about a service it appears here with its status, and it becomes a confirmed order as soon as the team marks the deal done.</p>'
            + '<button type="button" class="btn btn-primary" onclick="closePageModal(\'profilePage\'); openClientServices(); return false;">'
            + '<i class="fas fa-layer-group"></i> Browse Services</button>'
            + '</div>';
        return;
    }

    // Service names: the dashboard is not guaranteed to have loaded the service
    // list, so the ids referenced by these rows are resolved on demand.
    const serviceIds = [...new Set(inquiries.concat(orders).map(row => row.service_id).filter(Boolean))];
    const serviceById = {};
    (clientServicesCache || []).forEach(service => { serviceById[service.id] = service; });
    const missingIds = serviceIds.filter(id => !serviceById[id]);
    if (missingIds.length) {
        const { data } = await window.supabaseClient.from('services').select('id, name').in('id', missingIds);
        (data || []).forEach(service => { serviceById[service.id] = service; });
    }

    let html = '';

    if (inquiries.length) {
        html += '<h4 class="client-deal-group-title"><i class="fas fa-inbox"></i> Inquiries</h4>';
        html += inquiries.map(item => {
            const service = item.service_id ? serviceById[item.service_id] : null;
            return `
                <div class="client-inquiry-card">
                    <div class="inquiry-top">
                        <span class="inquiry-service">${escapeClientHtml(service && service.name ? service.name : 'Service inquiry')}</span>
                        <span class="inquiry-date">${clientDate(item.created_at)}</span>
                        ${inquiryStatusPill(item.status)}
                    </div>
                    <p class="inquiry-message">${escapeClientHtml(item.message || '')}</p>
                </div>`;
        }).join('');
    }

    if (orders.length) {
        html += '<h4 class="client-deal-group-title"><i class="fas fa-box"></i> Confirmed orders</h4>';
        html += orders.map(order => {
            const service = order.service_id ? serviceById[order.service_id] : null;
            const serviceName = service ? service.name : (order.service_id ? 'Service' : 'No service linked');
            const total = clientNumber(order.total_amount);
            const advance = clientNumber(order.advance_paid);
            return `
                <div class="client-order-card">
                    <div class="order-top">
                        <span class="order-id">${escapeClientHtml(order.order_id_string || 'Order')}<small>${escapeClientHtml(serviceName)}</small></span>
                        <span class="order-pills">${clientOrderStatusPill(order.status)}${clientPaymentStatusPill(order.payment_status)}</span>
                    </div>
                    <div class="order-grid">
                        <div class="order-field"><span>Total</span><strong>${clientMoney(total)}</strong></div>
                        <div class="order-field"><span>Advance Paid</span><strong>${clientMoney(advance)}</strong></div>
                        <div class="order-field"><span>Balance</span><strong>${clientMoney(total - advance)}</strong></div>
                        <div class="order-field"><span>Expected Delivery</span><strong>${clientDate(order.expected_delivery_date)}</strong></div>
                    </div>
                </div>`;
        }).join('');
    }

    list.innerHTML = html;
}
window.loadClientDashboardDeals = loadClientDashboardDeals;

/* ---------- tab 3: my deals (finalized deals + payment proof) ----------
   SQL: supabase/migrations/20261217_deals_and_payments.sql
   The admin finalizes a deal from the live chat; the client uploads one
   screenshot per payment here and the admin approves it. */

const DEAL_STATUS_LABELS = { pending: 'Awaiting advance', agreed: 'Agreed', active: 'In progress', completed: 'Completed' };
const DEAL_STATUS_ICONS = { pending: 'fa-hourglass-half', agreed: 'fa-handshake', active: 'fa-spinner', completed: 'fa-circle-check' };
const DEAL_PAY_TYPE_LABELS = { advance: 'Advance', installment: 'Installment', full: 'Full payment' };
const DEAL_PAY_STATUS_LABELS = { pending_approval: 'Pending approval', approved: 'Approved', rejected: 'Rejected' };
const DEAL_PAY_STATUS_ICONS = { pending_approval: 'fa-clock', approved: 'fa-circle-check', rejected: 'fa-circle-xmark' };
const DEAL_PROOF_BUCKET = 'payment-screenshots';
const DEAL_PROOF_MAX_BYTES = 5 * 1024 * 1024;
const DEALS_SQL_FILE = 'supabase/migrations/20261217_deals_and_payments.sql';

function clientDealsSchemaMissing(error) {
    if (!error) return false;
    const code = String(error.code || '');
    const text = String(error.message || '').toLowerCase();
    return code === '42P01' || code === '42703'
        || text.indexOf('does not exist') !== -1
        || text.indexOf('could not find the table') !== -1
        || text.indexOf('schema cache') !== -1;
}

function dealStatusPill(status) {
    const key = String(status || 'pending').toLowerCase();
    const safe = DEAL_STATUS_LABELS[key] ? key : 'pending';
    return `<span class="admin-status-pill ${safe}"><i class="fas ${DEAL_STATUS_ICONS[safe]}"></i> ${DEAL_STATUS_LABELS[safe]}</span>`;
}

function dealPayStatusPill(status) {
    const key = String(status || 'pending_approval').toLowerCase();
    const safe = DEAL_PAY_STATUS_LABELS[key] ? key : 'pending_approval';
    return `<span class="admin-status-pill ${safe}"><i class="fas ${DEAL_PAY_STATUS_ICONS[safe]}"></i> ${DEAL_PAY_STATUS_LABELS[safe]}</span>`;
}

async function loadClientMyDeals() {
    const list = document.getElementById('clientMyDealsList');
    if (!list) return;

    const user = typeof getClientSessionUser === 'function' ? await getClientSessionUser() : null;
    if (!user) {
        list.innerHTML = '<p class="admin-table-empty">Sign in again to see your deals.</p>';
        return;
    }

    list.innerHTML = '<p class="admin-table-empty">Loading your deals...</p>';

    const dealsRes = await window.supabaseClient
        .from('deals')
        .select('id, service_id, service_name, total_amount, advance_amount, remaining_amount, installments_count, status, notes, created_at')
        .eq('client_id', user.id)
        .order('created_at', { ascending: false });

    if (dealsRes.error) {
        list.innerHTML = clientDealsSchemaMissing(dealsRes.error)
            ? `<p class="admin-table-empty admin-table-error">Deals are not available yet. The team still has to run <code>${DEALS_SQL_FILE}</code>.</p>`
            : `<p class="admin-table-empty admin-table-error">${escapeClientHtml(dealsRes.error.message || 'Could not load your deals.')}</p>`;
        return;
    }

    const deals = dealsRes.data || [];
    if (!deals.length) {
        list.innerHTML = '<div class="client-empty-state">'
            + '<i class="fas fa-file-signature"></i>'
            + '<h3>No finalized deal yet</h3>'
            + '<p>When you and the team agree on a price in the chat, the deal appears here with its total, advance and payment schedule &mdash; then you upload a screenshot for every payment.</p>'
            + '<button type="button" class="btn btn-primary" onclick="closePageModal(\'profilePage\'); openClientServices(); return false;">'
            + '<i class="fas fa-layer-group"></i> Browse Services</button>'
            + '</div>';
        return;
    }

    // Payment history is a secondary read: a failure only hides the history,
    // it must never hide the balances the client came for.
    const paymentsRes = await window.supabaseClient
        .from('payments')
        .select('id, deal_id, amount_paid, payment_type, method, client_note, screenshot_url, status, admin_note, created_at')
        .eq('client_id', user.id)
        .order('created_at', { ascending: false });
    const payments = paymentsRes.error ? [] : (paymentsRes.data || []);

    list.innerHTML = deals.map(deal => clientDealCard(deal, payments.filter(p => p.deal_id === deal.id))).join('');
}
window.loadClientMyDeals = loadClientMyDeals;

// One card per deal: balances on top, payment history, then the upload form.
// The form follows the balance, not the status: an admin who reverses an
// approved payment (or raises the total) leaves a completed deal with money
// still owed, and the client must be able to settle it.
function clientDealCard(deal, payments) {
    const total = clientNumber(deal.total_amount);
    const advance = clientNumber(deal.advance_amount);
    const remaining = clientNumber(deal.remaining_amount);
    const covered = Math.max(total - remaining, 0);
    const percent = total > 0 ? Math.min(100, Math.round((covered / total) * 100)) : 0;
    const status = String(deal.status || 'pending').toLowerCase();
    const canPay = remaining > 0.004;
    const installments = Math.max(1, Math.floor(clientNumber(deal.installments_count) || 1));
    const perInstallment = remaining > 0 ? Math.round((remaining / installments) * 100) / 100 : 0;
    const safeId = escapeClientHtml(deal.id);

    const history = payments.length
        ? payments.map(payment => `
            <div class="client-deal-pay-row">
                <div class="client-deal-pay-main">
                    <strong>${clientMoney(payment.amount_paid)}</strong>
                    <small>${escapeClientHtml(DEAL_PAY_TYPE_LABELS[payment.payment_type] || 'Payment')} &middot; ${clientDate(payment.created_at)}${payment.method ? ' &middot; ' + escapeClientHtml(payment.method) : ''}</small>
                    ${payment.admin_note ? `<small class="client-deal-pay-reason"><i class="fas fa-circle-info"></i> ${escapeClientHtml(payment.admin_note)}</small>` : ''}
                </div>
                ${dealPayStatusPill(payment.status)}
            </div>`).join('')
        : '<p class="client-deal-pay-empty">No payment uploaded yet.</p>';

    const payForm = canPay ? `
        <form class="client-deal-pay-form" onsubmit="submitDealPayment(event, '${safeId}')">
            <div class="client-deal-pay-grid">
                <label>Amount paid (PKR) *
                    <input type="number" name="amount" min="1" step="0.01" required value="${perInstallment || Math.round(remaining * 100) / 100}" />
                </label>
                <label>This payment is
                    <select name="payment_type">
                        <option value="installment">Installment / balance</option>
                        <option value="advance">Advance</option>
                        <option value="full">Full payment</option>
                    </select>
                </label>
                <label>Paid via
                    <input type="text" name="method" maxlength="80" placeholder="Bank transfer, Easypaisa..." />
                </label>
                <label>Proof of payment *
                    <input type="file" name="proof" accept="image/*,application/pdf" required />
                </label>
            </div>
            <label class="client-deal-pay-note">Note to the team (optional)
                <input type="text" name="client_note" maxlength="200" placeholder="Transaction id, date, bank..." />
            </label>
            <button type="submit" class="btn btn-primary btn-sm"><i class="fas fa-cloud-arrow-up"></i> Upload proof &amp; request approval</button>
            <small class="client-deal-pay-hint">A screenshot or PDF up to 5&nbsp;MB. The team approves it, then the balance above updates.</small>
        </form>` : '';

    return `
        <article class="client-deal-card">
            <header class="client-deal-top">
                <div>
                    <strong>${escapeClientHtml(deal.service_name || 'General inquiry')}</strong>
                    <small>Finalized ${clientDate(deal.created_at)}${installments > 1 ? ' &middot; ' + installments + ' installments' : ''}</small>
                </div>
                ${dealStatusPill(status)}
            </header>
            <div class="client-deal-money">
                <div class="client-deal-money-cell"><span>Total</span><strong>${clientMoney(total)}</strong></div>
                <div class="client-deal-money-cell"><span>Advance</span><strong>${clientMoney(advance)}</strong></div>
                <div class="client-deal-money-cell is-balance"><span>Remaining</span><strong>${clientMoney(remaining)}</strong></div>
            </div>
            <div class="client-deal-progress"><span style="width:${percent}%"></span></div>
            <small class="client-deal-progress-label">${percent}% settled${remaining > 0 && installments > 1 ? ' &middot; about ' + clientMoney(perInstallment) + ' per installment' : ''}</small>
            ${deal.notes ? `<p class="client-deal-notes"><i class="fas fa-file-lines"></i> ${escapeClientHtml(deal.notes)}</p>` : ''}
            <div class="client-deal-payments">
                <h4>Payment history</h4>
                ${history}
            </div>
            ${payForm}
        </article>`;
}

// Uploads the proof first, then the payments row: a failed insert only leaves
// an orphan object in the bucket instead of a payment pointing at nothing.
window.submitDealPayment = async function (event, dealId) {
    if (event) event.preventDefault();
    const form = event && event.target ? event.target : null;
    if (!form || !dealId) return;

    const btn = form.querySelector('button[type="submit"]');
    const original = btn ? btn.innerHTML : '';

    const amount = clientNumber(form.elements.amount ? form.elements.amount.value : 0);
    const paymentType = form.elements.payment_type ? form.elements.payment_type.value : 'installment';
    const method = form.elements.method ? String(form.elements.method.value || '').trim() : '';
    const clientNote = form.elements.client_note ? String(form.elements.client_note.value || '').trim() : '';
    const proofInput = form.elements.proof;
    const file = proofInput && proofInput.files ? proofInput.files[0] : null;

    if (!isFinite(amount) || amount <= 0) {
        if (typeof nxToast === 'function') nxToast('Enter the amount you paid.', 'error');
        return;
    }
    if (['advance', 'installment', 'full'].indexOf(paymentType) === -1) {
        if (typeof nxToast === 'function') nxToast('Choose what this payment is for.', 'error');
        return;
    }
    if (!file) {
        if (typeof nxToast === 'function') nxToast('Attach the payment screenshot or receipt.', 'error');
        return;
    }
    const type = String(file.type || '').toLowerCase();
    const looksAllowed = /^image\//.test(type) || type === 'application/pdf'
        || /\.(png|jpe?g|webp|gif|heic|pdf)$/i.test(file.name || '');
    if (!looksAllowed) {
        if (typeof nxToast === 'function') nxToast('The proof must be an image or a PDF.', 'error');
        return;
    }
    if (file.size > DEAL_PROOF_MAX_BYTES) {
        if (typeof nxToast === 'function') nxToast('That file is larger than 5 MB. Please compress it first.', 'error');
        return;
    }

    if (btn) { btn.disabled = true; btn.innerHTML = 'Uploading...'; }

    try {
        const user = await getClientSessionUser();
        if (!user) {
            if (typeof nxToast === 'function') nxToast('Your session expired. Sign in again to upload the proof.', 'error');
            openPageModal('loginPage');
            return;
        }

        // Path convention: <client uuid>/<deal uuid>/<timestamp>-<name>
        const extension = (String(file.name || '').split('.').pop() || 'png')
            .toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8) || 'png';
        const objectPath = user.id + '/' + dealId + '/' + Date.now() + '-'
            + Math.random().toString(36).slice(2, 8) + '.' + extension;

        const upload = await window.supabaseClient.storage
            .from(DEAL_PROOF_BUCKET)
            .upload(objectPath, file, { cacheControl: '3600', upsert: false, contentType: file.type || undefined });
        if (upload.error) throw upload.error;

        const publicUrl = window.supabaseClient.storage.from(DEAL_PROOF_BUCKET).getPublicUrl(objectPath).data.publicUrl;

        // status stays pending_approval: the RLS policy refuses any other value
        // from a client, and the balance only moves once an admin approves.
        const insert = await window.supabaseClient.from('payments').insert([{
            deal_id: dealId,
            client_id: user.id,
            amount_paid: amount,
            payment_type: paymentType,
            method: method || null,
            client_note: clientNote || null,
            screenshot_url: publicUrl,
            status: 'pending_approval'
        }]).select('id');

        if (insert.error) throw insert.error;

        if (typeof nxToast === 'function') nxToast('Proof uploaded. The team reviews it and the balance updates once approved.', 'success');
        form.reset();
        await loadClientMyDeals();
    } catch (err) {
        const message = clientDealsSchemaMissing(err)
            ? 'Payments are not available yet. The team still has to run ' + DEALS_SQL_FILE + '.'
            : (err && err.message ? err.message : 'Could not upload the payment proof.');
        if (typeof nxToast === 'function') nxToast(message, 'error');
        console.error('deal payment upload failed:', err);
    } finally {
        if (btn) { btn.disabled = false; btn.innerHTML = original; }
    }
};




const regForm = document.getElementById('registerForm');
if(regForm) {
    regForm.addEventListener('submit', async function(e) {
        e.preventDefault();
        const name = document.getElementById('regName').value.trim();
        const email = document.getElementById('regEmail').value.trim();
        const password = document.getElementById('regPassword').value;
        const confirm = document.getElementById('regConfirm').value;

        if (password !== confirm) { alert('Passwords do not match.'); return; }
        if (password.length < 6) { alert('Password must be at least 6 characters.'); return; }

        try {
            const { data, error } = await window.supabaseClient.auth.signUp({
                email: email, password: password, options: { data: { name: name } } 
            });
            if (error) { alert('Registration error: ' + error.message); return; }

            // Admin notification (email now, in-app bell through the
            // notify_on_profile trigger). Fire-and-forget.
            notifyAdminByEmail({
                type: 'New Client Signup',
                name: name,
                email: email,
                phone: '',
                city: '',
                business: '',
                biz_type: ''
            });

            // With "Confirm email" enabled (Supabase -> Authentication -> Sign In /
            // Providers -> Email) signUp() returns the user but NO session: the
            // account cannot be used until the link in the inbox is clicked.
            // Saying "you can now sign in" at that point is wrong, because the
            // very next attempt fails with "Email not confirmed".
            const needsEmailConfirmation = !!(data && data.user && !data.session);
            const successBox = document.getElementById('registerSuccess');
            const successText = document.getElementById('registerSuccessText');
            if (needsEmailConfirmation) {
                if (successText) {
                    successText.innerHTML = '<i class="fas fa-envelope-open-text"></i> Account created! <strong>Please check your email to verify your account</strong>' +
                        (email ? ' (' + escapeAuthText(email) + ')' : '') +
                        '. Click the verification link in that message, then come back and sign in.';
                }
                if (successBox) successBox.style.display = 'block';
                this.reset();
                return; // stay on the register page: there is no session to use yet
            }

            if (successBox) successBox.style.display = 'block';
            this.reset();
            setTimeout(() => {
                closePageModal('registerPage');
                alert('Registration successful! Please sign in.');
                openPageModal('loginPage');
            }, 1000);
        } catch (err) { alert('Error registering user.'); }
    });
}

const logForm = document.getElementById('loginForm');
if(logForm) {
    logForm.addEventListener('submit', async function(e) {
        e.preventDefault();
        const email = document.getElementById('loginEmail').value.trim();
        const password = document.getElementById('loginPassword').value;

        // A missing client (blocked CDN) used to throw inside the try below and be
        // reported as "Invalid email or password" - a dead end the visitor cannot
        // act on. Say what actually broke instead.
        if (!window.supabaseClient) {
            setAuthStatus('loginStatus', 'error',
                '<i class="fas fa-plug"></i> Sign-in is unavailable on this page load: the database client did not start. '
                + escapeAuthText(window.supabaseConfigError || 'The Supabase library did not load.')
                + ' Reload the page to try again.');
            return;
        }

        try {
            const { data, error } = await window.supabaseClient.auth.signInWithPassword({ email, password });
            if (error) {
                // A CORS / offline failure is returned as an error too, and it is NOT
                // a wrong password, so it must not use the credentials box below.
                if (window.isNetworkError && window.isNetworkError(error)) {
                    setAuthStatus('loginStatus', 'error',
                        '<i class="fas fa-plug"></i> ' + escapeAuthText(window.describeSupabaseFailure(error)));
                    return;
                }
                // "Email not confirmed" is not a wrong password: the account exists
                // but Supabase refuses to mint a session until the link is clicked.
                // Offer the resend action instead of a dead end.
                if (/email not confirmed/i.test(String(error.message || ''))) {
                    setAuthStatus('loginStatus', 'info',
                        '<i class="fas fa-envelope-open-text"></i> Your email address is not verified yet. ' +
                        'Please check your inbox for the verification link. ' +
                        '<button type="button" class="auth-link-btn" data-resend-email="' + escapeAuthText(email) + '">Resend verification email</button>');
                    return;
                }
                document.getElementById('loginError').style.display = 'block';
                setTimeout(() => { document.getElementById('loginError').style.display = 'none'; }, 3000);
                return;
            }
            clearAuthStatus('loginStatus');
            closePageModal('loginPage');
            // Land on the dashboard that belongs to the account's real role.
            await routeAfterPasswordLogin(data && data.session);
        } catch (err) {
            // signInWithPassword() rejects instead of returning `error` when the
            // request never completes - "TypeError: Failed to fetch" on a CORS block
            // or a paused project arrives here, not in the `if (error)` branch.
            if (window.isNetworkError && window.isNetworkError(err)) {
                setAuthStatus('loginStatus', 'error',
                    '<i class="fas fa-plug"></i> ' + escapeAuthText(window.describeSupabaseFailure(err)));
                return;
            }
            document.getElementById('loginError').style.display = 'block';
            setTimeout(() => { document.getElementById('loginError').style.display = 'none'; }, 3000);
        }
    });
}

const profForm = document.getElementById('profileForm');
if(profForm) {
    // Live dirty state: the Save button only becomes clickable once a field
    // actually differs from what the database holds.
    profForm.addEventListener('input', () => { syncProfileSaveState(); clearProfileBanner(); });
    profForm.addEventListener('change', () => { syncProfileSaveState(); clearProfileBanner(); });

    profForm.addEventListener('submit', async function(e) {
        e.preventDefault();
        if (!currentUser) { alert('Please sign in first.'); return; }
        if (!window.supabaseClient) {
            setProfileBanner('error', 'The database client did not start. Reload the page and try again.');
            return;
        }

        const updatedData = {
            name: document.getElementById('profileName').value.trim(),
            email: document.getElementById('profileEmail').value.trim(),
            phone: document.getElementById('profilePhone').value.trim(),
            city: document.getElementById('profileCity').value.trim(),
            business: document.getElementById('profileBusiness').value.trim(),
            biz_type: document.getElementById('profileBizType').value.trim()
        };

        if (!updatedData.name) { setProfileBanner('error', 'Your full name cannot be empty.'); return; }
        if (!updatedData.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(updatedData.email)) {
            setProfileBanner('error', 'Please enter a valid contact email address.');
            return;
        }

        setProfileSaving(true);
        clearProfileBanner();

        try {
            // `.select()` is what tells a blocked write (row level security
            // returns 0 rows and no error) apart from a real save.
            const { data, error } = await window.supabaseClient
                .from('profiles')
                .update(updatedData)
                .eq('id', currentUser.id)
                .select('*');

            if (error) {
                setProfileSaving(false);
                setProfileBanner('error', 'Could not save your profile: ' + (error.message || 'unknown error'));
                return;
            }
            if (!data || !data.length) {
                setProfileSaving(false);
                setProfileBanner('error', 'Nothing was saved - the profiles row level security policies blocked this account.');
                return;
            }

            // The database row is the source of truth; the returned row is used
            // so any server-side default (status, client_reg_id, created_at) is
            // reflected immediately.
            currentUser = { ...currentUser, ...(data[0] || updatedData) };
            updateNavbarUser();
            renderClientDashboardHead(currentUser);
            markProfileFormClean();
            setProfileSaving(false);
            cacheClientProfile(currentUser);
            setProfileBanner('success', 'Profile updated successfully. The admin team sees these details right away.');
        } catch (err) {
            setProfileSaving(false);
            setProfileBanner('error', 'Could not save your profile. Check your connection and try again.');
        }
    });
}

// ============================================================
// 5b. GOOGLE OAUTH (sign-in + sign-up) & AUTH STATUS HELPERS
// ============================================================
// Supabase appends either `?code=...` (PKCE) or `#access_token=...` (implicit)
// to the redirect target. Both survive a sessionStorage marker, so the "did this
// page load come back from Google?" question is answered by the marker instead of
// by parsing those parameters (which differ per flow).
const OAUTH_PENDING_KEY = 'nexify_oauth_pending';
const OAUTH_INTENT_KEY  = 'nexify_oauth_intent';

function escapeAuthText(value) {
    return String(value == null ? '' : value)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function setAuthStatus(elementId, tone, html) {
    const el = document.getElementById(elementId);
    if (!el) { return; }
    el.className = 'auth-status is-visible is-' + (tone || 'info');
    el.innerHTML = html;
    el.style.display = 'block';
}

function clearAuthStatus(elementId) {
    const el = document.getElementById(elementId);
    if (!el) { return; }
    el.className = 'auth-status';
    el.innerHTML = '';
    el.style.display = 'none';
}

// Small, dependency-free toast so the auth flows do not depend on alert().
function nxToast(message, tone) {
    try {
        const existing = document.getElementById('nxToast');
        if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
        const el = document.createElement('div');
        el.id = 'nxToast';
        el.setAttribute('role', 'status');
        el.setAttribute('aria-live', 'polite');
        const toneColour = tone === 'error' ? 'var(--danger)' : (tone === 'success' ? 'var(--success)' : 'var(--text-primary)');
        const toneBg = tone === 'error' ? 'var(--danger-bg)' : (tone === 'success' ? 'var(--success-bg)' : 'var(--bg-card)');
        const toneBorder = tone === 'error' ? 'var(--danger-border)' : (tone === 'success' ? 'var(--success-border)' : 'var(--border-subtle)');
        el.style.cssText = 'position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:100000;' +
            'max-width:min(92vw,460px);padding:14px 20px;border-radius:12px;font-family:Inter,sans-serif;' +
            'font-size:0.9rem;line-height:1.5;font-weight:600;text-align:center;color:' + toneColour + ';background:' + toneBg + ';' +
            'border:1px solid ' + toneBorder + ';box-shadow:var(--shadow-pop);';
        el.textContent = message;
        document.body.appendChild(el);
        setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 5200);
    } catch (err) { console.warn('Toast failed:', err && err.message); }
}

// Which redirect target belongs to this attempt. `/admin` is used when the user
// came in through /admin (or the #admin hash) so admin.js can pick the session up
// on return; everyone else comes back to the site root.
function resolveOAuthIntent(intent) {
    if (intent === 'admin') return 'admin';
    if (typeof window.isAdminRoute === 'function' && window.isAdminRoute()) return 'admin';
    try {
        if (sessionStorage.getItem('adminRequested') === 'true') return 'admin';
    } catch (e) { /* private mode */ }
    return 'site';
}

function buildOAuthRedirect(intent) {
    // window.location.origin is the host the browser is actually on; in
    // production that is https://www.nexifynova.co.uk (the apex 308-redirects).
    // Both origins must be listed in Supabase -> Authentication -> URL
    // Configuration -> Redirect URLs, otherwise Supabase ignores redirectTo and
    // falls back to the Site URL.
    return window.location.origin + (intent === 'admin' ? '/admin' : '/');
}

window.startGoogleLogin = async function (intent, button) {
    const intentResolved = resolveOAuthIntent(intent);
    const registerModal = document.getElementById('registerPage');
    const onRegisterPage = !!(registerModal && registerModal.style.display === 'block');
    const statusId = onRegisterPage ? 'googleRegisterStatus' : 'loginStatus';
    clearAuthStatus(statusId);

    if (!window.supabaseClient || !window.supabaseClient.auth) {
        setAuthStatus(statusId, 'error', 'Sign-in is unavailable right now: the Supabase client did not load. Please use your email and password.');
        return;
    }

    const originalHtml = button ? button.innerHTML : '';
    if (button) { button.disabled = true; }

    try {
        sessionStorage.setItem(OAUTH_PENDING_KEY, '1');
        sessionStorage.setItem(OAUTH_INTENT_KEY, intentResolved);
        const { error } = await window.supabaseClient.auth.signInWithOAuth({
            provider: 'google',
            options: {
                redirectTo: buildOAuthRedirect(intentResolved),
                queryParams: { prompt: 'select_account' }
            }
        });
        if (error) throw error;
        if (button) { button.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Redirecting to Googleâ€¦'; }
        setAuthStatus(statusId, 'info', 'Redirecting to Googleâ€¦');
    } catch (err) {
        try {
            sessionStorage.removeItem(OAUTH_PENDING_KEY);
            sessionStorage.removeItem(OAUTH_INTENT_KEY);
        } catch (e) { /* ignore */ }
        if (button) { button.disabled = false; button.innerHTML = originalHtml; }
        setAuthStatus(statusId, 'error',
            'Could not start Google sign-in: ' + escapeAuthText(err && err.message ? err.message : 'unknown error') +
            '. Please try again, or use your email and password.');
    }
};

// Google (and Supabase) send the user back with `error=access_denied` when the
// consent screen is cancelled. Nothing in the old code read those parameters, so
// cancelling looked like the button silently doing nothing.
function readOAuthErrorFromUrl() {
    let query, hashParams;
    try {
        query = new URLSearchParams(window.location.search || '');
        hashParams = new URLSearchParams(String(window.location.hash || '').replace(/^#/, ''));
    } catch (e) { return null; }

    const code = query.get('error') || hashParams.get('error');
    if (!code) return null;
    const description = query.get('error_description') || hashParams.get('error_description') || '';
    const errorCode = query.get('error_code') || hashParams.get('error_code') || '';

    // Strip the OAuth parameters so a refresh does not replay the message.
    try {
        ['error', 'error_description', 'error_code', 'state'].forEach(k => query.delete(k));
        const rest = query.toString();
        window.history.replaceState({}, document.title,
            window.location.pathname + (rest ? '?' + rest : ''));
    } catch (e) { /* history may be unavailable */ }

    return { code: code, description: description, errorCode: errorCode };
}

function handleOAuthErrorFromUrl() {
    const failure = readOAuthErrorFromUrl();
    if (!failure) return false;

    let wasPending = false;
    try {
        wasPending = sessionStorage.getItem(OAUTH_PENDING_KEY) === '1';
        sessionStorage.removeItem(OAUTH_PENDING_KEY);
        sessionStorage.removeItem(OAUTH_INTENT_KEY);
    } catch (e) { /* ignore */ }

    const cancelled = /access_denied/i.test(failure.code) || /access_denied/i.test(failure.errorCode);
    const message = cancelled
        ? 'Google sign-in was cancelled, so you are not signed in. You can try again or use your email and password.'
        : 'Google sign-in failed: ' +
            escapeAuthText(failure.description || failure.code || 'unknown error') +
            '. Please try again, or use your email and password.';

    if (wasPending) {
        if (typeof window.isAdminRoute === 'function' && window.isAdminRoute() &&
            typeof window.openAdminLogin === 'function') {
            window.openAdminLogin();
        } else if (typeof window.openPageModal === 'function') {
            window.openPageModal('loginPage');
        }
    }
    setAuthStatus('loginStatus', cancelled ? 'info' : 'error', message);
    return true;
}

// Runs once per OAuth return, after the session and the profile exist. This is
// the single router for a Google (or e-mail confirmation) return: every branch
// must end on a dashboard, and the outsider-user branch is the one that used to
// stop after the toast, leaving the visitor on the home page.
async function finishGoogleLogin(session, viaGoogle) {
    let intent = 'site';
    try {
        intent = sessionStorage.getItem(OAUTH_INTENT_KEY) || 'site';
        sessionStorage.removeItem(OAUTH_PENDING_KEY);
        sessionStorage.removeItem(OAUTH_INTENT_KEY);
    } catch (e) { /* ignore */ }

    // That marker is gone after a cross-origin redirect (nexifynova.co.uk ->
    // www.nexifynova.co.uk), in private mode and after a reload. /admin in the
    // address bar still means "this was an admin attempt".
    if (intent !== 'admin' && typeof window.isAdminRoute === 'function' && window.isAdminRoute()) {
        intent = 'admin';
    }

    if (!currentUser && session && session.user) {
        await fetchUserProfile(session.user.id);
    }

    const role = currentUser && currentUser.role ? String(currentUser.role).toLowerCase() : 'client';
    const name = (currentUser && currentUser.name) || (session && session.user && session.user.email) || '';
    const prefix = (viaGoogle === false) ? 'Signed in' : 'Signed in with Google';
    const who = name ? (' as ' + name) : '';

    if (intent === 'admin') {
        if (role === 'admin') {
            closePageModal('loginPage');
            if (typeof window.openAdminPanel === 'function') { await window.openAdminPanel(); }
            return;
        }
        // A non-admin must not be left on /admin staring at an empty page.
        nxToast(prefix + who + ', but this account does not have admin access.', 'error');
        try {
            if (/(^|\/)admin(\.html)?$/i.test((window.location.pathname || '').replace(/\/+$/, ''))) {
                window.history.replaceState({}, document.title, '/');
            }
        } catch (e) { /* ignore */ }
        return;
    }

    if (role === 'employee') {
        nxToast(prefix + who + '. Opening your employee dashboard.', 'success');
        if (typeof window.openEmployeeDashboard === 'function') { await window.openEmployeeDashboard(); }
        return;
    }

    closePageModal('loginPage');
    closePageModal('registerPage');
    closeUserDropdown();
    nxToast(prefix + who + '. Opening your client dashboard.', 'success');
    if (typeof window.openClientServices === 'function') {
        await window.openClientServices();
    } else if (typeof window.openClientDashboard === 'function') {
        // Client dashboard module unavailable: the profile page (now a real
        // dashboard) is the closest real page.
        await window.openClientDashboard('profile');
    } else {
        openAuthPageModal('profilePage');
        if (typeof loadProfile === 'function') loadProfile();
    }
}

// One welcome email per account: the API is idempotent (it stores
// `welcome_email_sent_at` in auth app_metadata); these markers only avoid a
// pointless round-trip on every page load.
async function maybeSendWelcomeEmail(session) {
    try {
        const user = session && session.user;
        if (!user || !user.email || !session.access_token) return;
        if (!user.email_confirmed_at && !user.confirmed_at) return; // unverified: nothing to welcome yet

        const marker = 'nexify_welcome_email_' + user.id;
        if (sessionStorage.getItem(marker) === '1') return;
        if (localStorage.getItem(marker) === '1') return;
        sessionStorage.setItem(marker, '1');

        const res = await fetch('/api/welcome-email', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': 'Bearer ' + session.access_token
            },
            body: JSON.stringify({ email: user.email })
        });
        if (!res.ok) {
            console.warn('Welcome email route answered HTTP ' + res.status + ' (the sign-in itself is unaffected).');
            return;
        }
        const payload = await res.json().catch(() => ({}));
        if (payload && (payload.sent === true || payload.reason === 'already_sent')) {
            try { localStorage.setItem(marker, '1'); } catch (e) { /* private mode */ }
        }
    } catch (err) {
        console.warn('Welcome email skipped:', err && err.message);
    }
}

// "Resend verification email" button injected by the login handler above.
document.addEventListener('click', async function (event) {
    const target = (event.target && event.target.closest) ? event.target.closest('[data-resend-email]') : null;
    if (!target) return;
    event.preventDefault();
    const email = target.getAttribute('data-resend-email');
    if (!email) return;
    target.disabled = true;
    target.textContent = 'Sendingâ€¦';
    try {
        const { error } = await window.supabaseClient.auth.resend({
            type: 'signup',
            email: email,
            options: { emailRedirectTo: window.location.origin + '/' }
        });
        if (error) throw error;
        setAuthStatus('loginStatus', 'success',
            'Verification email sent to ' + escapeAuthText(email) + '. Check your inbox (and the spam folder) before signing in.');
    } catch (err) {
        setAuthStatus('loginStatus', 'error',
            'Could not resend the verification email: ' + escapeAuthText(err && err.message ? err.message : 'unknown error') + '.');
        target.disabled = false;
        target.textContent = 'Resend verification email';
    }
});

// ------------------------------------------------------------
// OAUTH / CONFIRMATION RETURN (driven by the URL, not by storage)
// ------------------------------------------------------------
// supabase-js normally turns `#access_token=...` into a session by itself, but
// that is not guaranteed: a blocked initialise, an interrupted redirect or an
// older SDK build leaves the tokens sitting in the address bar with no session,
// which is exactly "the Google redirect does nothing". These helpers make the
// return path explicit and independent of sessionStorage.
function hasOAuthPendingMarker() {
    try { return sessionStorage.getItem(OAUTH_PENDING_KEY) === '1'; } catch (e) { return false; }
}

function readOAuthTokensFromUrl() {
    let params;
    try { params = new URLSearchParams(String(window.location.hash || '').replace(/^#/, '')); }
    catch (e) { return null; }
    const accessToken = params.get('access_token');
    if (!accessToken) return null;
    return { access_token: accessToken, refresh_token: params.get('refresh_token') || '' };
}

// Reads the URL captured in js/supabase-config.js, because the SDK usually
// strips the hash before this file gets to look at it.
function detectAuthRedirect() {
    let hash = '', search = '';
    try {
        const captured = window.NEXIFY_AUTH_REDIRECT || null;
        hash = String((captured && captured.hash) || window.location.hash || '');
        search = String((captured && captured.search) || window.location.search || '');
    } catch (e) { return null; }

    // js/password-reset.js owns the recovery link; routing it here would open a
    // dashboard underneath the "choose a new password" form.
    if (/type=recovery/.test(hash)) return null;

    let isPkce = false;
    try { isPkce = !!new URLSearchParams(search).get('code'); } catch (e) { isPkce = false; }
    if (!/access_token=/.test(hash) && !isPkce) return null;

    return {
        tokens: readOAuthTokensFromUrl(),
        // Only an OAuth return carries provider_token, which is what separates
        // "signed in with Google" from a plain e-mail confirmation link.
        viaGoogle: /provider_token=|provider_refresh_token=/.test(hash) || hasOAuthPendingMarker()
    };
}

function clearAuthRedirectFromUrl() {
    try {
        window.NEXIFY_AUTH_REDIRECT = {
            hash: '', search: window.location.search || '', pathname: window.location.pathname || '/'
        };
        if (/access_token=|refresh_token=|provider_token=/.test(window.location.hash || '')) {
            window.history.replaceState({}, document.title, window.location.pathname + window.location.search);
        }
    } catch (e) { /* ignore */ }
}

// One routing pass per user, whichever path (this one or onAuthStateChange)
// arrives first - two passes would open a dashboard twice.
let authRedirectRoutedFor = '';
async function handleAuthCompletion(session, viaGoogle) {
    try {
        if (!session || !session.user) return;
        if (authRedirectRoutedFor === session.user.id) return;
        authRedirectRoutedFor = session.user.id;
        await finishGoogleLogin(session, viaGoogle);
    } catch (err) {
        console.error('Auth redirect routing failed:', err);
    }
}

async function completeAuthRedirect() {
    const info = detectAuthRedirect();
    if (!info) return false;
    if (!window.supabaseClient || !window.supabaseClient.auth) { clearAuthRedirectFromUrl(); return false; }

    let session = null;
    if (info.tokens) {
        try {
            const { data, error } = await window.supabaseClient.auth.setSession({
                access_token: info.tokens.access_token,
                refresh_token: info.tokens.refresh_token
            });
            if (error) throw error;
            session = (data && data.session) || null;
        } catch (err) {
            console.warn('Could not restore the session from the URL:', err && err.message);
        }
    }
    if (!session) {
        try {
            const { data } = await window.supabaseClient.auth.getSession();
            session = (data && data.session) || null;
        } catch (e) { /* ignore */ }
    }

    // The tokens are single use: drop them so a reload cannot replay them.
    clearAuthRedirectFromUrl();

    if (!session) {
        if (info.viaGoogle) {
            nxToast('Google sent you back, but the session could not be read. Please sign in again.', 'error');
        }
        return false;
    }
    await handleAuthCompletion(session, info.viaGoogle);
    return true;
}
window.completeAuthRedirect = completeAuthRedirect;

if (!window.supabaseClient) {
    // No client means no session can ever be read: release the auth gate so the
    // navbar is not left behind html.auth-loading, and say why in the console.
    if (typeof updateNavbarUser === 'function') updateNavbarUser();
    console.error('Auth listener skipped:', window.supabaseConfigError || 'supabaseClient is missing');
} else window.supabaseClient.auth.onAuthStateChange((event, session) => {
    if (session) {
        setTimeout(async () => {
            // The stored marker is the normal signal; the URL covers the cases
            // where it did not survive the redirect (different origin, private
            // mode, blocked storage).
            const redirectInfo = detectAuthRedirect();
            const oauthPending = hasOAuthPendingMarker() || !!(redirectInfo && redirectInfo.viaGoogle);
            await fetchUserProfile(session.user.id);
            if (oauthPending) {
                await handleAuthCompletion(session, true);
            }
            // A confirmation link also lands here: Supabase appends the tokens to
            // the redirect target, so the session only exists once verified.
            maybeSendWelcomeEmail(session);
        }, 0);
    } else {
        currentUser = null;
        currentEmployeeDetails = null;
        updateNavbarUser();
    }
});

document.addEventListener('DOMContentLoaded', function () {
    handleOAuthErrorFromUrl();
    // Covers a return whose tokens the SDK did not consume itself, and routes by
    // role when the stored intent was lost on the way back.
    completeAuthRedirect();
});

// ============================================================
// 6. EMPLOYEE REGISTRATION LOGIC
// ============================================================
const empRegForm = document.getElementById('employeeRegisterForm');
if(empRegForm) {
    empRegForm.addEventListener('submit', async function(e) {
        e.preventDefault();
        const btn = document.getElementById('empSubmitBtn');
        const originalText = btn.innerHTML;

        const name = document.getElementById('empName').value.trim();
        const email = document.getElementById('empEmail').value.trim();
        const password = document.getElementById('empPassword').value;
        const fatherName = document.getElementById('empFather').value.trim();
        const motherName = document.getElementById('empMother').value.trim();
        const cnic = document.getElementById('empCnic').value.trim();
        const phone1 = document.getElementById('empPhone1').value.trim();
        const phone2 = document.getElementById('empPhone2').value.trim();
        const address = document.getElementById('empAddress').value.trim();
        const specialization = document.getElementById('empSpecialization').value.trim();

        if (password.length < 6) { alert('Password must be at least 6 characters.'); return; }

        btn.disabled = true;
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Submitting...';

        try {
            const { data: authData, error: authError } = await window.supabaseClient.auth.signUp({
                email: email, password: password,
                options: { 
                    data: { 
                        name: name, role: 'employee', father_name: fatherName, mother_name: motherName,
                        cnic: cnic, phone1: phone1, phone2: phone2, address: address, specialization: specialization
                    } 
                }
            });

            if (authError) throw authError;

            document.getElementById('employeeRegisterSuccess').style.display = 'block';
            this.reset();
            
            setTimeout(() => {
                closePageModal('employeeRegisterPage');
                alert('Application submitted successfully! Please wait for Admin approval before signing in.');
                document.getElementById('employeeRegisterSuccess').style.display = 'none'; 
                btn.disabled = false;
                btn.innerHTML = originalText;
            }, 2000);

        } catch (err) {
            alert('Registration error: ' + err.message);
            btn.disabled = false;
            btn.innerHTML = originalText;
        }
    });
}

// ============================================================
// 7. EMPLOYEE DASHBOARD & ORDER FORM LOGIC
// ============================================================
window.openEmployeeDashboard = async function() {
    if (!currentUser || currentUser.role !== 'employee') {
        alert('Please sign in as an Employee first.');
        if (typeof setAuthIntent === 'function') setAuthIntent('employee');
        openPageModal('loginPage');
        return;
    }

    if (currentUser.status === 'pending') {
        alert('Your application is pending Admin approval. You cannot access the dashboard yet.');
        return;
    }
    if (currentUser.status === 'deactivated') {
        alert('Your account has been deactivated. Please contact the Admin.');
        return;
    }

    const setT = (id, val) => { const el = document.getElementById(id); if(el) el.textContent = val; };
    setT('empDashName', currentUser.name || 'Employee');
    setT('ed_empId', currentEmployeeDetails?.employee_id || 'N/A');
    setT('ed_name', currentUser.name || 'N/A');
    setT('ed_email', currentUser.email || 'N/A');
    setT('ed_spec', currentEmployeeDetails?.specialization || 'N/A');
    setT('ed_cnic', currentEmployeeDetails?.cnic || 'N/A');
    setT('ed_father', currentEmployeeDetails?.father_name || 'N/A');
    setT('ed_mother', currentEmployeeDetails?.mother_name || 'N/A');
    setT('ed_phone1', currentEmployeeDetails?.phone1 || 'N/A');
    setT('ed_phone2', currentEmployeeDetails?.phone2 || 'N/A');
    setT('ed_address', currentEmployeeDetails?.address || 'N/A');

    loadEmployeeOrders();
    loadEmployeeInvoices();
    
    // Inject Chat Button in Tabs (Next to My Invoices)
    const tabContainer = document.querySelector('#employeeDashboardPage .admin-tabs');
    if (tabContainer && !document.getElementById('empDashChatBtn')) {
        const chatBtn = document.createElement('button');
        chatBtn.id = 'empDashChatBtn';
        chatBtn.className = 'btn-pulse-multi';
        chatBtn.style.cssText = 'border: 2px solid var(--accent-gold); border-radius: 50px; padding: 10px 22px; margin-left: auto; background: transparent; color: var(--text-primary); font-weight: bold; display: flex; align-items: center; gap: 8px;';
        chatBtn.innerHTML = '<i class="fas fa-comments"></i> Chat with Admin';
        chatBtn.onclick = window.openLatestEmployeeChat;
        tabContainer.appendChild(chatBtn);
    }

    switchEmployeeDashTab('profile');
    openPageModal('employeeDashboardPage');
};

window.switchEmployeeDashTab = function(tab) {
    const tabs = document.querySelectorAll('#employeeDashboardPage .admin-tabs button');
    tabs.forEach(t => t.classList.remove('active'));
    
    const hide = (id) => { const el = document.getElementById(id); if(el) el.style.display = 'none'; };
    const show = (id) => { const el = document.getElementById(id); if(el) el.style.display = 'block'; };
    
    hide('empProfileTab'); hide('empOrdersTab'); hide('empInvoicesTab');

    if (tab === 'profile') { tabs[0].classList.add('active'); show('empProfileTab'); } 
    else if (tab === 'orders') { tabs[1].classList.add('active'); show('empOrdersTab'); } 
    else if (tab === 'invoices') { tabs[2].classList.add('active'); show('empInvoicesTab'); }
};

window.openLatestEmployeeChat = async function() {
    try {
        const { data } = await window.supabaseClient.from('employee_orders').select('id').eq('employee_id', currentUser.id).order('id', { ascending: false }).limit(1).maybeSingle();
        if (data && data.id) {
            openEmployeeChat(data.id);
        } else {
            alert('You have no orders yet. Please submit an order first to chat with the admin.');
        }
    } catch (err) {
        console.error(err);
        alert('Error opening chat: ' + err.message);
    }
};

const empOrderForm = document.getElementById('employeeOrderForm');
if(empOrderForm) {
    empOrderForm.addEventListener('submit', async function(e) {
        e.preventDefault();
        const btn = document.getElementById('empSubmitOrderBtn');
        const originalText = btn.innerHTML;
        
        const clientName = document.getElementById('empOrderClientName').value.trim();
        const companyName = document.getElementById('empOrderCompanyName').value.trim();
        const phone = document.getElementById('empOrderClientPhone').value.trim();
        const address = document.getElementById('empOrderClientAddress').value.trim();
        const budget = parseFloat(document.getElementById('empOrderClientBudget').value);
        const offeredPrice = parseFloat(document.getElementById('empOrderOfferedPrice').value);
        const nature = document.getElementById('empOrderWebsiteNature').value.trim();
        const requirement = document.getElementById('empOrderRequirement').value.trim();
        
        const newOrderId = 'ORD-' + Math.floor(1000 + Math.random() * 9000);

        btn.disabled = true;
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Submitting...';

        try {
            const { error } = await window.supabaseClient.from('employee_orders').insert([{
                employee_id: currentUser.id, order_id: newOrderId, client_name: clientName, company_name: companyName,
                client_phone: phone, address: address, client_budget: budget, employee_offered_price: offeredPrice,
                website_nature: nature, client_requirement: requirement, status: 'pending_review',
                payment_status: 'unpaid', has_new_update: true
            }]);

            if (error) throw error;

            alert(`âœ… Order ${newOrderId} submitted successfully! Waiting for Admin review.`);
            this.reset();
            loadEmployeeOrders();
            checkNavbarNotifications();

        } catch (err) {
            alert('Error submitting order: ' + err.message);
        } finally {
            btn.disabled = false;
            btn.innerHTML = originalText;
        }
    });
}

async function loadEmployeeOrders() {
    const list = document.getElementById('empOrdersList');
    if(!list) return;
    list.innerHTML = '<p style="text-align:center;">Loading orders...</p>';

    const { data, error } = await window.supabaseClient.from('employee_orders').select('*').eq('employee_id', currentUser.id).order('id', { ascending: false });

    if (error) { list.innerHTML = '<p style="color:red;text-align:center;">Error loading orders.</p>'; return; }
    if (!data || data.length === 0) { list.innerHTML = '<p style="color:var(--text-muted);text-align:center;">No orders submitted yet.</p>'; return; }

    list.innerHTML = '';
    data.forEach(order => {
        let statusColor = 'var(--warning)'; let actionHtml = '';
        
        const chatBlinkClass = order.employee_chat_unread ? 'btn-pulse-green' : '';
        let chatBtn = `<button class="btn btn-outline ${chatBlinkClass}" onclick="openEmployeeChat(${order.id})" style="padding:4px 10px; font-size:0.75rem; margin-left:5px;"><i class="fas fa-comments"></i> Chat</button>`;
        
        if (order.status === 'pending_review') {
            statusColor = 'var(--warning)'; 
            actionHtml = `<p style="color:${statusColor}; font-weight:bold; font-size:0.85rem; margin-top:10px;">Waiting for Admin Review...</p>`;
        } else if (order.status === 'price_set') {
            statusColor = 'var(--accent)'; 
            actionHtml = `
                <div style="margin-top:15px; padding:15px; background:var(--accent-tint); border-radius:8px; border-left:4px solid var(--accent);">
                    <p style="font-size:0.9rem; margin-bottom:10px;">Admin has set the Final Price: <strong style="color:var(--accent); font-size:1.1rem;">${order.admin_final_price} PKR</strong></p>
                    <div style="display:flex; gap:10px;">
                        <button class="btn btn-primary" onclick="acceptOrderPrice(${order.id})" style="padding:6px 16px; font-size:0.85rem;"><i class="fas fa-check"></i> Accept</button>
                        <button class="btn btn-outline" onclick="rejectOrderPrice(${order.id})" style="padding:6px 16px; font-size:0.85rem; color:var(--danger); border-color:var(--danger);"><i class="fas fa-times"></i> Reject</button>
                    </div>
                </div>
            `;
        } else if (order.status === 'accepted') {
            statusColor = '#7c3aed'; 
            actionHtml = `<p style="color:${statusColor}; font-weight:bold; font-size:0.85rem; margin-top:10px;">You accepted the price. Waiting for Admin to complete the order.</p>`;
        } else if (order.status === 'rejected') {
            statusColor = 'var(--danger)'; 
            actionHtml = `<p style="color:${statusColor}; font-weight:bold; font-size:0.85rem; margin-top:10px;">You rejected this order.</p>`;
        } else if (order.status === 'completed') {
            statusColor = 'var(--success)'; 
            actionHtml = `
                <div style="margin-top:15px; padding-top:15px; border-top:1px solid var(--border-subtle); display:flex; justify-content:space-between; align-items:center;">
                    <span style="color:var(--success); font-weight:bold;">Order Completed (${order.payment_status || 'unpaid'})</span>
                    <div>
                        ${order.payment_status === 'unpaid' ? `<button class="btn btn-primary" onclick="markOrderAsPaid(${order.id})" style="padding:4px 10px; font-size:0.75rem; background:var(--success); border:none; margin-right:5px;"><i class="fas fa-money-bill"></i> Mark as Paid</button>` : ''}
                        <button class="btn btn-outline" onclick="generateInvoice(${order.id})" style="padding:4px 10px; font-size:0.75rem;"><i class="fas fa-file-invoice"></i> View Invoice</button>
                    </div>
                </div>
            `;
        }

        list.innerHTML += `
            <div class="admin-item" style="flex-direction:column; align-items:stretch; border-left-color:${statusColor}; margin-bottom:15px;">
                <div style="display:flex; justify-content:space-between; align-items:flex-start;">
                    <div>
                        <strong>Client: ${order.client_name} <span style="color:var(--accent-gold);font-size:0.8rem;">(${order.order_id})</span></strong>
                        <small style="display:block;"><i class="fas fa-building"></i> ${order.company_name || 'N/A'} | <i class="fas fa-phone"></i> ${order.client_phone || 'N/A'}</small>
                        <small style="display:block;"><i class="fas fa-map-marker-alt"></i> ${order.address || 'N/A'}</small>
                        <div style="margin-top:10px; font-size:0.85rem; color:var(--text-secondary);">
                            <strong>Req:</strong> ${order.client_requirement}<br>
                            <strong>Nature:</strong> ${order.website_nature}
                        </div>
                    </div>
                    <div style="text-align:right;">
                        <span style="background:var(--bg-primary); padding:4px 10px; border-radius:4px; font-size:0.8rem; font-weight:bold; text-transform:uppercase; color:${statusColor};">
                            ${order.status.replace('_', ' ')}
                        </span>
                        <div style="margin-top:10px; font-size:0.85rem;">
                            <strong>Client Budget:</strong> ${order.client_budget} PKR<br>
                            <strong>Your Offer:</strong> ${order.employee_offered_price} PKR
                        </div>
                    </div>
                </div>
                <div style="display:flex; justify-content:space-between; align-items:center; margin-top:10px;">
                    ${actionHtml}
                    <div>${chatBtn}</div>
                </div>
            </div>
        `;
    });
}

window.acceptOrderPrice = async function(orderId) {
    if (!confirm('Are you sure you want to accept this price?')) return;
    try {
        await window.supabaseClient.from('employee_orders').update({ status: 'accepted', has_new_update: true }).eq('id', orderId);
        alert('âœ… Price accepted!');
        loadEmployeeOrders();
        checkNavbarNotifications();
    } catch (err) { alert('Error: ' + err.message); }
};

window.rejectOrderPrice = async function(orderId) {
    if (!confirm('Are you sure you want to reject this order?')) return;
    try {
        await window.supabaseClient.from('employee_orders').update({ status: 'rejected', has_new_update: true }).eq('id', orderId);
        alert('âŒ Order rejected.');
        loadEmployeeOrders();
        checkNavbarNotifications();
    } catch (err) { alert('Error: ' + err.message); }
};

window.markOrderAsPaid = async function(orderId) {
    if (!confirm('Have you received the payment from the client?')) return;
    try {
        await window.supabaseClient.from('employee_orders').update({ payment_status: 'paid', has_new_update: true }).eq('id', orderId);
        alert('âœ… Payment status updated to PAID. Waiting for Admin verification.');
        loadEmployeeOrders();
        checkNavbarNotifications();
    } catch (err) { alert('Error: ' + err.message); }
};

window.openEmployeeChat = async function(orderId) {
    currentChatOrderId = orderId;
    const disp = document.getElementById('chatOrderIdDisplay');
    if(disp) disp.textContent = `Order ID: ${orderId}`;
    const input = document.getElementById('chatInput');
    if(input) input.value = '';
    openPageModal('chatModal');
    
    const chatArea = document.getElementById('chatMessagesArea');
    if(!chatArea) return;
    chatArea.innerHTML = '<p style="text-align:center;">Loading messages...</p>';
    
    const { data, error } = await window.supabaseClient.from('chat_messages').select('*, profiles(name)').eq('order_id', orderId).order('created_at', { ascending: true });

    if (error) { chatArea.innerHTML = '<p style="color:red;">Error loading chat.</p>'; return; }
    
    chatArea.innerHTML = '';
    if (data.length === 0) {
        chatArea.innerHTML = '<p style="text-align:center; color:var(--text-muted);">No messages yet. Say hi!</p>';
    } else {
        data.forEach(msg => {
            const isAdmin = msg.sender_role === 'admin';
            const bubbleBg = isAdmin ? 'var(--accent-gold)' : 'var(--bg-card)';
            const bubbleColor = isAdmin ? 'var(--bg-primary)' : 'var(--text-primary)';
            const alignment = isAdmin ? 'flex-end' : 'flex-start';
            
            chatArea.innerHTML += `
                <div style="max-width: 80%; align-self: ${alignment}; padding: 10px 15px; border-radius: 12px; font-size: 0.9rem; background: ${bubbleBg}; color: ${bubbleColor}; margin-bottom: 8px;">
                    <strong style="display:block; font-size:0.75rem; margin-bottom:3px; opacity:0.8;">${msg.profiles?.name || 'User'} (${msg.sender_role})</strong>
                    ${msg.message}
                </div>
            `;
        });
    }
    chatArea.scrollTop = chatArea.scrollHeight;
    
    await window.supabaseClient.from('employee_orders').update({ employee_chat_unread: false }).eq('id', orderId);
    checkNavbarNotifications();
};

window.sendChatMessage = async function() {
    const input = document.getElementById('chatInput');
    if(!input) return;
    const msg = input.value.trim();
    if (!msg) return;

    input.value = '';
    
    try {
        const { error } = await window.supabaseClient.from('chat_messages').insert([{
            order_id: currentChatOrderId, sender_id: currentUser.id, sender_role: 'employee', message: msg
        }]);
        if (error) throw error;
        
        await window.supabaseClient.from('employee_orders').update({ admin_chat_unread: true }).eq('id', currentChatOrderId);
        openEmployeeChat(currentChatOrderId);
    } catch (err) { alert('Error sending message: ' + err.message); }
};

async function loadEmployeeInvoices() {
    const list = document.getElementById('empInvoicesList');
    if(!list) return;
    list.innerHTML = '<p style="text-align:center;">Loading invoices...</p>';

    const { data, error } = await window.supabaseClient.from('invoices').select('*, employee_orders!inner(employee_id, client_name, order_id)').eq('employee_orders.employee_id', currentUser.id).order('id', { ascending: false });

    if (error) { list.innerHTML = '<p style="color:red;text-align:center;">Error loading invoices.</p>'; return; }
    if (!data || data.length === 0) { list.innerHTML = '<p style="color:var(--text-muted);text-align:center;">No invoices generated yet.</p>'; return; }

    list.innerHTML = '';
    data.forEach(inv => {
        let statusColor = inv.status === 'paid' ? 'var(--success)' : (inv.status === 'verified' ? 'var(--accent)' : 'var(--danger)');
        list.innerHTML += `
            <div class="admin-item" style="margin-bottom:10px; border-left-color:${statusColor};">
                <div class="item-content">
                    <strong>${inv.invoice_number} <span style="color:${statusColor};font-size:0.8rem;">(${inv.status.toUpperCase()})</span></strong>
                    <small>Order: ${inv.employee_orders.order_id} | Client: ${inv.employee_orders.client_name}</small>
                    <p style="color:var(--accent-gold); font-weight:bold; margin-top:5px;">Amount: ${inv.amount} PKR</p>
                </div>
                <div class="item-actions">
                    <button class="icon-btn profile-btn" onclick="generateInvoice(${inv.order_id})" title="Print Invoice"><i class="fas fa-print"></i></button>
                </div>
            </div>
        `;
    });
}

window.generateInvoice = async function(orderId) {
    try {
        const { data: order, error: oErr } = await window.supabaseClient.from('employee_orders').select('*').eq('id', orderId).maybeSingle();
        if (oErr) throw oErr;

        const { data: inv, error: iErr } = await window.supabaseClient.from('invoices').select('*').eq('order_id', orderId).maybeSingle();
        const { data: payMethod } = await window.supabaseClient.from('payment_methods').select('*').limit(1).maybeSingle();

        const setT = (id, val) => { const el = document.getElementById(id); if(el) el.textContent = val; };
        
        setT('invNumber', inv ? inv.invoice_number : 'DRAFT');
        setT('invOrderId', order.order_id);
        setT('invDate', inv ? new Date(inv.date).toLocaleDateString() : new Date().toLocaleDateString());
        setT('invStatus', inv ? inv.status.toUpperCase() : 'PENDING');
        setT('invClientName', order.client_name);
        setT('invCompanyName', order.company_name || 'N/A');
        setT('invAddress', order.address || 'N/A');
        setT('invEmpName', currentUser.name);
        setT('invEmpId', currentEmployeeDetails?.employee_id || 'N/A');
        setT('invTotal', order.admin_final_price);
        setT('invTotal2', order.admin_final_price + ' PKR');

        if (payMethod) {
            setT('invPayMethod', payMethod.method_name);
            setT('invPayTitle', payMethod.account_title);
            setT('invPayNumber', payMethod.account_number);
        }

        openPageModal('invoiceModal');
    } catch (err) { alert('Error loading invoice data: ' + err.message); }
};

// ============================================================
// 8. CONTACT FORMS
// ============================================================
const cForm = document.getElementById('contactForm');
if(cForm) {
    cForm.addEventListener('submit', async function(e) {
        e.preventDefault();
        const name = document.getElementById('contactName').value.trim();
        const email = document.getElementById('contactEmail').value.trim();
        const phone = document.getElementById('contactPhone').value.trim();
        const message = document.getElementById('contactMessage').value.trim();

        if (!name || !email || !message) { alert('Please fill in all required fields.'); return; }

        try {
            const { error } = await window.supabaseClient.from('messages').insert([{ name, email, phone: phone || '', message, date: new Date().toLocaleString() }]);
            if (error) { alert('Error sending message: ' + error.message); return; }

            await fetch('/api/send-email', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name, email, phone, message, type: 'Contact Message' })
            }).catch(err => console.error("Email API Error:", err));

            document.getElementById('successMsg').style.display = 'block';
            this.reset();
            setTimeout(() => { document.getElementById('successMsg').style.display = 'none'; }, 5000);
            alert('âœ… Thank you! Your message has been received.');
            if(typeof updateDashboardStats === 'function') updateDashboardStats();
        } catch (err) { alert('Error sending message.'); }
    });
}

const cFormModal = document.getElementById('contactFormModal');
if(cFormModal) {
    cFormModal.addEventListener('submit', async function(e) {
        e.preventDefault();
        const name = document.getElementById('contactNameModal').value.trim();
        const email = document.getElementById('contactEmailModal').value.trim();
        const phone = document.getElementById('contactPhoneModal').value.trim();
        const message = document.getElementById('contactMessageModal').value.trim();

        if (!name || !email || !message) { alert('Please fill in all required fields.'); return; }

        try {
            const { error } = await window.supabaseClient.from('messages').insert([{ name, email, phone: phone || '', message, date: new Date().toLocaleString() }]);
            if (error) { alert('Error sending message: ' + error.message); return; }

            await fetch('/api/send-email', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name, email, phone, message, type: 'Contact Message' })
            }).catch(err => console.error("Email API Error:", err));

            document.getElementById('successMsgModal').style.display = 'block';
            this.reset();
            setTimeout(() => { document.getElementById('successMsgModal').style.display = 'none'; }, 5000);
            alert('âœ… Thank you! Your message has been received.');
            if(typeof updateDashboardStats === 'function') updateDashboardStats();
        } catch (err) { alert('Error sending message.'); }
    });
}

// ============================================================
// 9. CAREER FORM SUBMIT
// ============================================================
const careerF = document.getElementById('careerForm');
if(careerF) {
    careerF.addEventListener('submit', async function(e) {
        e.preventDefault();
        const btn = document.getElementById('careerSubmitBtn');
        const name = document.getElementById('careerName').value.trim();
        const email = document.getElementById('careerEmail').value.trim();
        const phone = document.getElementById('careerPhone').value.trim();
        const position = document.getElementById('careerPosition').value;
        const file = document.getElementById('careerCV').files[0];

        if (!name || !email || !position || !file) { alert('Please fill all required fields and upload your CV.'); return; }

        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Uploading...';
        btn.disabled = true;

        try {
            const fileExt = file.name.split('.').pop();
            const fileName = `${Date.now()}_${name.replace(/ /g, '_')}.${fileExt}`;
            const { data: uploadData, error: uploadError } = await window.supabaseClient.storage.from('cvs').upload(fileName, file);
            if (uploadError) throw uploadError;

            const { data: urlData } = window.supabaseClient.storage.from('cvs').getPublicUrl(fileName);

            const { error: dbError } = await window.supabaseClient.from('job_applications').insert([{
                name, email, phone, position, cv_url: urlData.publicUrl, date: new Date().toLocaleString()
            }]);
            if (dbError) throw dbError;

            await fetch('/api/send-email', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    name, email, phone, 
                    message: `Applied for position: <strong>${position}</strong>.<br><br><a href="${urlData.publicUrl}">Click here to download CV</a>`, 
                    type: 'Job Application'
                })
            }).catch(err => console.error("Email API Error:", err));

            document.getElementById('careerSuccessMsg').style.display = 'block';
            this.reset();
            document.getElementById('cvFileName').innerHTML = '<i class="fas fa-upload"></i> Choose File';
            setTimeout(() => { document.getElementById('careerSuccessMsg').style.display = 'none'; }, 5000);
            alert('âœ… Application submitted successfully!');
        } catch (error) {
            console.error(error);
            alert('Error submitting application: ' + error.message);
        } finally {
            btn.innerHTML = 'Submit Application';
            btn.disabled = false;
        }
    });
}

// ============================================================
// 10. SITE SETTINGS APPLY
// ============================================================
async function loadAndApplySettings() {
    // Rendering + cache-busting live in js/site-settings.js so that hidden
    // sections never flash on screen before the DB state is known.
    if (typeof window.refreshSiteSettings === 'function') return window.refreshSiteSettings();
    return null;
}

// ============================================================
// 11. SCROLL & ANIMATIONS
// ============================================================
const backToTopBtn = document.getElementById('backToTop');
if(backToTopBtn) {
    window.addEventListener('scroll', function() {
        if (window.scrollY > 400) { backToTopBtn.classList.add('visible'); } else { backToTopBtn.classList.remove('visible'); }
    });
    backToTopBtn.addEventListener('click', function() { window.scrollTo({ top: 0, behavior: 'smooth' }); });
}

window.addEventListener('scroll', function() {
    const scrollTop = window.scrollY;
    const docHeight = document.documentElement.scrollHeight - window.innerHeight;
    const scrollPercent = docHeight > 0 ? (scrollTop / docHeight) * 100 : 0;
    document.documentElement.style.setProperty('--scroll-progress', scrollPercent + '%');
});

const counters = document.querySelectorAll('.counter-number');
let countersAnimated = false;
function animateCounters() {
    if (countersAnimated) return;
    const trustBar = document.getElementById('trustBar');
    if(!trustBar) return;
    const rect = trustBar.getBoundingClientRect();
    if (rect.top < window.innerHeight - 100) {
        countersAnimated = true;
        counters.forEach(counter => {
            const target = parseInt(counter.getAttribute('data-target'));
            let current = 0;
            const increment = target / 60;
            const timer = setInterval(() => {
                current += increment;
                if (current >= target) { counter.textContent = target; clearInterval(timer); } 
                else { counter.textContent = Math.floor(current); }
            }, 20);
        });
    }
}
window.addEventListener('scroll', animateCounters);
window.addEventListener('load', function() { setTimeout(animateCounters, 500); });

(function typingAnimation() {
    const heading = document.getElementById('typingHeading');
    if(!heading) return;
    const part1 = "Intelligent Digital Systems for a ";
    const part2 = "Global Economy";
    heading.innerHTML = '<span id="typingPart1"></span><span id="typingPart2"></span><span class="typing-cursor" id="typingCursor"></span>';
    const part1Span = document.getElementById('typingPart1');
    const part2Span = document.getElementById('typingPart2');
    const newCursor = document.getElementById('typingCursor');
    let index1 = 0, index2 = 0, isPart2 = false;

    function typeNext() {
        if (!isPart2) {
            if (index1 < part1.length) {
                part1Span.textContent += part1.charAt(index1);
                index1++;
                setTimeout(typeNext, 40);
            } else {
                isPart2 = true;
                part2Span.innerHTML = '<span style="color:var(--accent-gold);"></span>';
                setTimeout(typeNext, 200);
            }
        } else {
            const goldSpan = part2Span.querySelector('span');
            if (index2 < part2.length) {
                goldSpan.textContent += part2.charAt(index2);
                index2++;
                setTimeout(typeNext, 40);
            } else { newCursor.classList.add('hidden-cursor'); }
        }
    }
    setTimeout(typeNext, 800);
})();

/* Theme migration: the old dark/light toggle no longer exists. A value
   saved by that build ('light' / 'dark' …) is discarded so a returning
   visitor can never land on a half-themed page — but the three skins
   owned by js/theme.js (modern / classic / vibrant) are preserved,
   because that module is now the only writer of this key. */
document.body.classList.remove('light-mode');
(function () {
    var NEXIFY_THEMES = ['modern', 'classic', 'vibrant'];
    var saved = null;
    try { saved = localStorage.getItem('nexify_theme'); } catch (e) { return; }
    if (saved !== null && NEXIFY_THEMES.indexOf(saved) === -1) {
        try { localStorage.removeItem('nexify_theme'); } catch (e) { /* ignore */ }
    }
})();

const filterButtons = document.querySelectorAll('.btn-filter');
filterButtons.forEach(button => {
    button.addEventListener('click', function() {
        filterButtons.forEach(btn => btn.classList.remove('active'));
        this.classList.add('active');
        const filterValue = this.getAttribute('data-filter');
        document.querySelectorAll('.project-card').forEach(card => {
            if (filterValue === 'all' || card.getAttribute('data-category') === filterValue) {
                card.style.display = 'block';
                setTimeout(() => { card.style.opacity = '1'; card.style.transform = 'scale(1)'; }, 10);
            } else {
                card.style.opacity = '0';
                card.style.transform = 'scale(0.9)';
                setTimeout(() => { card.style.display = 'none'; }, 300);
            }
        });
    });
});

const fadeElements = document.querySelectorAll('.fade-in');
if(fadeElements.length > 0) {
    const observer = new IntersectionObserver(function(entries) {
        entries.forEach(entry => {
            if (entry.isIntersecting) { entry.target.classList.add('in-view'); }
        });
    }, { root: null, rootMargin: '0px 0px -80px 0px', threshold: 0.1 });
    fadeElements.forEach(el => observer.observe(el));
}

// Works for both /admin (Vercel rewrite) and the legacy #admin hash link.
function checkAdminHash() {
    // js/admin.js normally supplies isAdminRoute(); fall back to the URL so a
    // broken <script> can never make /admin look like an ordinary home page.
    const adminPath = /(^|\/)admin(\.html)?$/i.test((window.location.pathname || '').replace(/\/+$/, ''));
    const onAdminRoute = (typeof window.isAdminRoute === 'function')
        ? window.isAdminRoute()
        : (adminPath || window.location.hash === '#admin');
    if (!onAdminRoute) return;

    let pending = null;
    if (typeof window.ensureAdminAccess === 'function') {
        pending = window.ensureAdminAccess();
    } else if (typeof window.promptAdmin === 'function') {
        pending = window.promptAdmin();
    } else {
        // /admin with no admin panel script: say it on screen, not only in a
        // console nobody opens on a production site.
        console.error('Admin route detected, but js/admin.js is not loaded — check the <script> '
            + 'tags in index.html and run `node tools/check-globals.js` for a parse clash.');
        if (typeof window.showAdminLoginNotice === 'function') window.showAdminLoginNotice(true);
        if (typeof window.nxToast === 'function') {
            window.nxToast('The admin panel could not load. Please refresh the page.', 'error');
        }
        return;
    }

    // A rejection here used to be completely silent: /admin showed an ordinary
    // home page with no admin sign-in popup and nothing in the console.
    if (pending && typeof pending.catch === 'function') {
        pending.catch(function (err) {
            console.error('Admin route check failed:', err);
            if (typeof window.openAdminLogin === 'function') window.openAdminLogin();
        });
    }
}

document.addEventListener('DOMContentLoaded', function() {
    // /admin comes first and is isolated: any failure further down this handler
    // used to leave the admin route showing an ordinary home page with no
    // sign-in popup, which is the whole reason the visitor went to /admin.
    try { checkAdminHash(); } catch (err) { console.error('Admin route check failed:', err); }
    try { setAuthIntent(authIntent); } catch (err) { console.error('Could not restore the sign-in intent:', err); }
    try { loadAndApplySettings(); } catch (err) { console.error('Could not load the site settings:', err); }
});

window.checkAdminHash = checkAdminHash;
window.addEventListener('hashchange', checkAdminHash);
window.addEventListener('popstate', checkAdminHash);

/* ============================================================
   CLIENT DASHBOARD â€” SERVICES & ORDER PLACEMENT (CRM phase 2)
   A client opens "Connect to Company / Place Order" from the profile
   page, picks an active service and sends an inquiry. The admin panel
   reads the same rows in the "Orders From Outsider" tab.
   Tables: public.services / public.offers / public.inquiries
   SQL:    supabase/migrations/20261211_inquiries_client_orders.sql
   ============================================================ */

const INQUIRIES_MIGRATION_FILE = 'supabase/migrations/20261211_inquiries_client_orders.sql';
const SERVICE_PLANS_MIGRATION_FILE = 'supabase/migrations/20261214_service_plans_admin_notifications.sql';
const INQUIRY_STATUS_LABELS = {
    pending: 'Pending',
    in_discussion: 'In Discussion',
    deal_done: 'Deal Done',
    cancelled: 'Cancelled'
};
const INQUIRY_STATUS_ICONS = {
    pending: 'fa-hourglass-half',
    in_discussion: 'fa-comments',
    deal_done: 'fa-handshake',
    cancelled: 'fa-ban'
};

let clientServicesCache = [];
let clientOffersCache = [];
// Installment plans per service (public.service_plans, active rows only).
let clientPlansCache = [];
let clientPlansByService = {};
// What the open inquiry / offer modal is currently showing.
let activeServiceContext = null;

function escapeClientHtml(value) {
    return String(value === null || value === undefined ? '' : value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function clientMoney(value) {
    const num = Number(value);
    if (!isFinite(num)) return 'On request';
    return 'PKR ' + num.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

/* ---------- SMART DISCOUNT PRICING ----------
   An offer only stores free text ("20% OFF for the first 5 clients"), so the
   percentage is read out of it. Text without a "%" (e.g. "Free hosting") is
   treated as a label only â€” showing a "discounted" price that was never
   discounted would be wrong, so the plain price is kept in that case. */
function parseOfferPercent(text) {
    if (!text) return 0;
    const match = String(text).match(/(\d{1,3}(?:\.\d+)?)\s*%/);
    if (!match) return 0;
    const percent = Number(match[1]);
    return isFinite(percent) && percent > 0 && percent < 100 ? percent : 0;
}

function clientPricing(service, offer) {
    const base = Number(service && service.base_price);
    const hasBase = isFinite(base) && base > 0;
    const active = !!offer && offer.is_active !== false;
    const percent = active ? parseOfferPercent(offer.discount_text || offer.title || '') : 0;
    const discounted = (hasBase && percent)
        ? Math.round(base * (1 - percent / 100) * 100) / 100
        : base;
    const saving = hasBase ? Math.max(0, Math.round((base - discounted) * 100) / 100) : 0;
    return {
        base: hasBase ? base : 0,
        hasBase,
        percent,
        discounted: hasBase ? discounted : 0,
        saving,
        hasDiscount: hasBase && percent > 0 && saving > 0
    };
}

// A plan stores down payment, monthly installment, months and total cost. When
// the admin ticked "discount applies to all plans", the linked offer's
// percentage is taken off every plan as well.
function clientPlanPrice(plan, pricing, applyToPlans) {
    const down = Number(plan && plan.down_payment) || 0;
    const monthly = Number(plan && plan.monthly_installment) || 0;
    const months = Math.max(0, Math.round(Number(plan && plan.total_months) || 0));
    const storedTotal = Number(plan && plan.total_cost) || (down + monthly * months);
    const factor = (applyToPlans && pricing && pricing.percent) ? (1 - pricing.percent / 100) : 1;
    const total = Math.round(storedTotal * factor * 100) / 100;
    const downNow = Math.round(down * factor * 100) / 100;
    const monthlyNow = months > 0
        ? Math.round(((total - downNow) / months) * 100) / 100
        : Math.round(monthly * factor * 100) / 100;
    return {
        down: downNow,
        monthly: monthlyNow,
        months,
        total,
        storedTotal,
        discounted: factor < 1,
        isOneTime: months <= 0
    };
}

function offerPercentLabel(percent) {
    if (!percent) return '';
    return (Math.round(percent * 100) / 100) + '% OFF';
}

// Fire-and-forget admin email. The server endpoint (api/send-email.js) owns the
// Resend key; a failure here must never block the client's own action.
function notifyAdminByEmail(payload) {
    try {
        fetch('/api/send-email', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
            keepalive: true
        }).catch(function (err) {
            console.warn('Admin notification email skipped:', err && err.message);
        });
    } catch (err) {
        console.warn('Admin notification email skipped:', err && err.message);
    }
}

function clientDate(value) {
    if (!value) return 'â€”';
    const d = new Date(value);
    return isNaN(d.getTime()) ? 'â€”' : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

function inquiryStatusPill(status) {
    const key = String(status || 'pending').toLowerCase();
    const label = INQUIRY_STATUS_LABELS[key] || 'Pending';
    const icon = INQUIRY_STATUS_ICONS[key] || INQUIRY_STATUS_ICONS.pending;
    return `<span class="admin-status-pill ${escapeClientHtml(key)}"><i class="fas ${icon}"></i> ${escapeClientHtml(label)}</span>`;
}

// getUser() validates (and when needed refreshes) the access token, so an
// expired session cannot insert a row with a stale user id.
async function getClientSessionUser() {
    try {
        const { data, error } = await window.supabaseClient.auth.getUser();
        if (error || !data || !data.user) return null;
        return data.user;
    } catch (err) {
        console.error('Could not read the signed-in user:', err);
        return null;
    }
}

async function loadClientServices() {
    const grid = document.getElementById('clientServicesGrid');
    if (!grid) return;
    grid.innerHTML = '<p class="admin-table-empty">Loading servicesâ€¦</p>';

    const [servicesRes, offersRes, plansRes] = await Promise.all([
        window.supabaseClient.from('services').select('*').eq('is_active', true).order('created_at', { ascending: false }),
        window.supabaseClient.from('offers').select('*'),
        // A missing service_plans table must not hide the service list: the
        // caller only needs the error, the grid falls back to base prices.
        window.supabaseClient.from('service_plans').select('*').eq('is_active', true).order('sort_order', { ascending: true })
    ]);

    if (servicesRes.error) {
        grid.innerHTML = `<p class="admin-table-empty admin-table-error">${escapeClientHtml(servicesRes.error.message || 'Could not load services.')}<br><small>If the tables do not exist yet, run ${escapeClientHtml(SERVICE_PLANS_MIGRATION_FILE)} in the Supabase SQL Editor.</small></p>`;
        return;
    }

    clientServicesCache = servicesRes.data || [];
    clientOffersCache = offersRes.data || [];

    if (plansRes && plansRes.error) {
        console.warn('service_plans could not be read:', plansRes.error.message);
    }
    clientPlansCache = (plansRes && !plansRes.error && plansRes.data) ? plansRes.data : [];
    clientPlansByService = {};
    clientPlansCache.forEach(plan => {
        if (!plan || !plan.service_id) return;
        if (!clientPlansByService[plan.service_id]) clientPlansByService[plan.service_id] = [];
        clientPlansByService[plan.service_id].push(plan);
    });

    if (!clientServicesCache.length) {
        grid.innerHTML = '<p class="admin-table-empty">No services are available right now. Please check back soon or contact us directly.</p>';
        return;
    }

    const offerById = {};
    clientOffersCache.forEach(o => { offerById[o.id] = o; });

    grid.innerHTML = clientServicesCache.map(service => {
        const offer = service.offer_id ? offerById[service.offer_id] : null;
        const pricing = clientPricing(service, offer);
        const plans = clientPlansByService[service.id] || [];
        const badgeText = offer ? (offer.discount_text || offer.title || 'Special offer') : '';

        // Card photo + category pill (both optional: an un-migrated project
        // simply renders the card without them).
        const imageUrl = /^https?:\/\//i.test(String(service.image_url || '')) ? service.image_url : '';
        const media = imageUrl
            ? `<div class="nx-client-media"><img src="${escapeClientHtml(imageUrl)}" alt="${escapeClientHtml(service.name || 'Service')}" loading="lazy" /></div>`
            : `<div class="nx-client-media is-fallback"><i class="fas fa-cloud"></i></div>`;
        const categoryPill = service.category
            ? `<span class="nx-client-category"><i class="fas fa-tag"></i> ${escapeClientHtml(service.category)}</span>`
            : '';

        const badge = offer
            ? `<span class="offer-badge"><i class="fas fa-tag"></i> ${escapeClientHtml(badgeText)}</span>`
            : '';

        // Original price struck through, discounted price in gold + "Save X%".
        const priceRow = pricing.hasDiscount
            ? `<div class="service-price-row">
                    <span class="service-price-label">Starting from</span>
                    <span class="service-price-old"><del>${clientMoney(pricing.base)}</del></span>
                    <span class="service-price">${clientMoney(pricing.discounted)}</span>
                    <span class="service-save-badge">Save ${escapeClientHtml(offerPercentLabel(pricing.percent))}</span>
               </div>
               <p class="service-save-note">You save ${clientMoney(pricing.saving)} on the one-time price.</p>`
            : `<div class="service-price-row">
                    <span class="service-price-label">Starting from</span>
                    <span class="service-price">${clientMoney(pricing.base)}</span>
               </div>`;

        // Cheapest monthly installment, so a client sees the entry point first.
        let installmentNote = '';
        if (plans.length) {
            const monthlyOptions = plans
                .map(plan => clientPlanPrice(plan, pricing, service.discount_applies_to_all_plans === true))
                .filter(plan => plan.months > 0 && plan.monthly > 0)
                .map(plan => plan.monthly);
            const cheapest = monthlyOptions.length ? Math.min.apply(null, monthlyOptions) : 0;
            installmentNote = `<p class="service-installment-note"><i class="fas fa-calendar-alt"></i> `
                + (cheapest > 0
                    ? `Installments from <strong>${clientMoney(cheapest)}/month</strong> Â· `
                    : '')
                + `${plans.length} plan${plans.length === 1 ? '' : 's'} available</p>`;
        }

        return `
            <div class="client-service-card">
                ${media}
                ${badge}
                <h3>${escapeClientHtml(service.name || 'Service')}</h3>
                ${categoryPill}
                <p class="service-desc">${escapeClientHtml(service.description || 'Contact us for the full scope of this service.')}</p>
                ${priceRow}
                ${installmentNote}
                <div class="service-card-actions">
                    <button type="button" class="btn btn-outline" onclick="openServiceOffer('${escapeClientHtml(service.id)}')"><i class="fas fa-tags"></i> View Offer Details</button>
                    <button type="button" class="btn btn-primary" onclick="openInquiryForm('${escapeClientHtml(service.id)}')"><i class="fas fa-paper-plane"></i> Inquire / Order Now</button>
                    <button type="button" class="btn btn-outline" data-chat-service="${escapeClientHtml(service.id)}" data-chat-service-name="${escapeClientHtml(service.name || '')}"><i class="fas fa-comments"></i> Chat With Us</button>
                </div>
            </div>`;
    }).join('');
}
window.loadClientServices = loadClientServices;

// Delegated once: the "Chat With Us" button on each card opens the project chat
// without any inline handler or user text inside an attribute. The error
// listener (capture, because 'error' does not bubble) swaps a broken photo for
// the fallback tile.
(function wireClientServiceCardActions() {
    const grid = document.getElementById('clientServicesGrid');
    if (!grid) return;

    grid.addEventListener('click', (event) => {
        const btn = event.target && event.target.closest ? event.target.closest('[data-chat-service]') : null;
        if (!btn) return;
        if (typeof window.openProjectChat === 'function') {
            const name = btn.getAttribute('data-chat-service-name') || '';
            window.openProjectChat(btn.getAttribute('data-chat-service'), name);
        }
    });

    grid.addEventListener('error', (event) => {
        const img = event.target;
        if (!img || img.tagName !== 'IMG') return;
        const media = img.parentNode;
        if (!media || !media.classList || !media.classList.contains('nx-client-media')) return;
        media.classList.add('is-fallback');
        img.remove();
    }, true);
})();


async function loadClientInquiries() {
    const list = document.getElementById('clientInquiriesList');
    if (!list) return;

    const user = await getClientSessionUser();
    if (!user) {
        list.innerHTML = '<p class="admin-table-empty">Sign in to see your inquiries.</p>';
        return;
    }

    list.innerHTML = '<p class="admin-table-empty">Loading your inquiriesâ€¦</p>';
    const { data, error } = await window.supabaseClient
        .from('inquiries')
        .select('id, service_id, message, status, created_at')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });

    if (error) {
        list.innerHTML = `<p class="admin-table-empty admin-table-error">${escapeClientHtml(error.message || 'Could not load your inquiries.')}<br><small>If the table does not exist yet, run ${escapeClientHtml(INQUIRIES_MIGRATION_FILE)} in the Supabase SQL Editor.</small></p>`;
        return;
    }

    if (!data || !data.length) {
        list.innerHTML = '<p class="admin-table-empty">You have not sent an inquiry yet. Pick a service above and place your first order.</p>';
        return;
    }

    const serviceById = {};
    (clientServicesCache || []).forEach(s => { serviceById[s.id] = s; });

    list.innerHTML = data.map(item => {
        const service = item.service_id ? serviceById[item.service_id] : null;
        return `
            <div class="client-inquiry-card">
                <div class="inquiry-top">
                    <span class="inquiry-service">${escapeClientHtml(service && service.name ? service.name : 'Service inquiry')}</span>
                    <span class="inquiry-date">${clientDate(item.created_at)}</span>
                    ${inquiryStatusPill(item.status)}
                </div>
                <p class="inquiry-message">${escapeClientHtml(item.message || '')}</p>
            </div>`;
    }).join('');
}

// Entry point behind the "Connect to Company / Place Order" button.
window.openClientServices = async function () {
    const user = await getClientSessionUser();
    if (!user) {
        closePageModal('profilePage');
        if (typeof setAuthIntent === 'function') setAuthIntent('client');
        openPageModal('loginPage');
        setAuthStatus('loginStatus', 'info', 'Please sign in to connect with the company and place an order.');
        return;
    }
    openPageModal('clientServicesPage');
    await Promise.all([loadClientServices(), loadClientInquiries(), loadClientOrders()]);
};

// Everything the pricing UI needs for one service, in one place.
function serviceContext(serviceId) {
    const service = (clientServicesCache || []).find(s => s.id === serviceId);
    if (!service) return null;
    const offer = service.offer_id ? (clientOffersCache || []).find(o => o.id === service.offer_id) : null;
    const pricing = clientPricing(service, offer);
    const applyToPlans = service.discount_applies_to_all_plans === true;
    const plans = (clientPlansByService[service.id] || []).map(plan => ({
        plan: plan,
        price: clientPlanPrice(plan, pricing, applyToPlans)
    }));
    return { service: service, offer: offer, pricing: pricing, plans: plans, applyToPlans: applyToPlans };
}

/* ---------- INQUIRY MODAL ---------- */
window.openInquiryForm = function (serviceId, planId) {
    const ctx = serviceContext(serviceId);
    if (!ctx) {
        alert('That service is no longer available. Please refresh the list.');
        return;
    }
    activeServiceContext = ctx;

    let offerText = 'No offer attached';
    if (ctx.offer) {
        offerText = ctx.offer.discount_text || ctx.offer.title || 'Special offer';
        if (ctx.pricing.hasDiscount) offerText += ' Â· ' + offerPercentLabel(ctx.pricing.percent);
    }

    document.getElementById('inquiryServiceId').value = ctx.service.id;
    document.getElementById('inquiryServiceName').value = ctx.service.name || 'Service';
    document.getElementById('inquiryServicePrice').value = ctx.pricing.hasDiscount
        ? clientMoney(ctx.pricing.discounted) + ' (was ' + clientMoney(ctx.pricing.base) + ')'
        : clientMoney(ctx.pricing.base);
    document.getElementById('inquiryServiceOffer').value = offerText;

    renderInquiryPlans(planId || '');
    updateInquiryPlanSummary();

    const messageField = document.getElementById('inquiryMessage');
    if (messageField) messageField.value = '';
    const success = document.getElementById('inquirySuccessMsg');
    if (success) success.style.display = 'none';
    clearAuthStatus('inquiryStatus');

    openPageModal('inquiryModal');
    if (messageField) setTimeout(() => { try { messageField.focus(); } catch (e) { /* ignore */ } }, 250);
};

// Fills the plan dropdown inside the inquiry modal.
function renderInquiryPlans(selectedPlanId) {
    const select = document.getElementById('inquiryPlanSelect');
    if (!select) return;
    const ctx = activeServiceContext;
    if (!ctx || !ctx.plans.length) {
        select.innerHTML = '<option value="">One-time payment</option>';
        select.value = '';
        select.disabled = true;
        return;
    }
    select.disabled = false;
    select.innerHTML = '<option value="">One-time payment (full price)</option>' + ctx.plans.map(entry => {
        const price = entry.price;
        const label = price.months > 0
            ? `${entry.plan.plan_name || 'Plan'} â€” ${clientMoney(price.down)} down + ${clientMoney(price.monthly)}/month Ã— ${price.months}`
            : `${entry.plan.plan_name || 'Plan'} â€” ${clientMoney(price.total)}`;
        return `<option value="${escapeClientHtml(entry.plan.id)}">${escapeClientHtml(label)}</option>`;
    }).join('');
    select.value = (selectedPlanId && ctx.plans.some(entry => entry.plan.id === selectedPlanId))
        ? selectedPlanId
        : '';
}

// Money breakdown under the plan dropdown. Re-rendered on every change.
window.updateInquiryPlanSummary = function () {
    const ctx = activeServiceContext;
    const summary = document.getElementById('inquiryPlanSummary');
    if (!ctx || !summary) return;
    const select = document.getElementById('inquiryPlanSelect');
    const planId = select ? select.value : '';
    const pricing = ctx.pricing;

    let html = pricing.hasDiscount
        ? `<div class="inquiry-price-line"><span>Discounted price</span><span><del>${clientMoney(pricing.base)}</del> <strong>${clientMoney(pricing.discounted)}</strong></span></div>`
          + `<div class="inquiry-price-save"><i class="fas fa-tag"></i> ${escapeClientHtml(offerPercentLabel(pricing.percent))} applied â€” you save ${clientMoney(pricing.saving)}</div>`
        : `<div class="inquiry-price-line"><span>Price</span><span><strong>${clientMoney(pricing.base)}</strong></span></div>`;

    if (planId) {
        const entry = ctx.plans.find(item => item.plan.id === planId);
        if (entry) {
            const price = entry.price;
            html += `<div class="inquiry-plan-breakdown">
                <div class="inquiry-plan-title">${escapeClientHtml(entry.plan.plan_name || 'Installment plan')}${price.discounted ? ` <span class="plan-discount-tag">${escapeClientHtml(offerPercentLabel(pricing.percent))}</span>` : ''}</div>
                <div class="inquiry-price-line"><span>Down payment</span><span>${clientMoney(price.down)}</span></div>
                ${price.months > 0
                    ? `<div class="inquiry-price-line"><span>Monthly installment</span><span>${clientMoney(price.monthly)} Ã— ${price.months} months</span></div>`
                    : ''}
                <div class="inquiry-price-line inquiry-total"><span>Total cost</span><span>${clientMoney(price.total)}</span></div>
            </div>`;
        }
    }
    summary.innerHTML = html;
};

/* ---------- FULL-SCREEN OFFER PAGE ----------
   A dark + gold page that shows the strike-through original price, the
   oversized discounted price and every installment plan, then hands the
   selected plan over to the inquiry modal. */
let offerSelectedPlanId = '';

window.openServiceOffer = function (serviceId) {
    const ctx = serviceContext(serviceId);
    const body = document.getElementById('offerPageBody');
    if (!ctx || !body) {
        alert('That service is no longer available. Please refresh the list.');
        return;
    }
    activeServiceContext = ctx;
    offerSelectedPlanId = '';
    body.innerHTML = renderOfferPageHtml(ctx);
    openPageModal('offerPage');
};

function renderOfferPageHtml(ctx) {
    const pricing = ctx.pricing;
    const service = ctx.service;
    const badgeText = ctx.offer
        ? (ctx.offer.title || ctx.offer.discount_text || 'Limited Time Offer')
        : 'Transparent Pricing';

    const planCards = ctx.plans.length
        ? ctx.plans.map(entry => {
            const price = entry.price;
            return `<button type="button" class="offer-plan-card" data-plan-id="${escapeClientHtml(entry.plan.id)}" aria-pressed="false" onclick="selectOfferCard(this, '${escapeClientHtml(entry.plan.id)}')">
                <span class="offer-plan-name">${escapeClientHtml(entry.plan.plan_name || 'Installment plan')}</span>
                ${price.discounted ? `<span class="plan-discount-tag">${escapeClientHtml(offerPercentLabel(pricing.percent))} applied</span>` : ''}
                <span class="offer-plan-down">Down payment <strong>${clientMoney(price.down)}</strong></span>
                ${price.months > 0
                    ? `<span class="offer-plan-monthly"><strong>${clientMoney(price.monthly)}</strong><small>/month Ã— ${price.months}</small></span>`
                    : ''}
                <span class="offer-plan-total">Total ${clientMoney(price.total)}</span>
            </button>`;
        }).join('')
        : '<p class="offer-empty-plans">Installment plans are available on request â€” send an inquiry and the team will tailor one for you.</p>';

    return `
        <div class="offer-hero">
            <span class="offer-hero-badge"><i class="fas fa-bolt"></i> ${escapeClientHtml(badgeText)}</span>
            <h1 class="offer-hero-title">${escapeClientHtml(service.name || 'Service')}</h1>
            <p class="offer-hero-sub">${escapeClientHtml(service.description || 'A complete, production-ready solution built around your business.')}</p>
        </div>

        <div class="offer-price-block">
            ${pricing.hasDiscount
                ? `<div class="offer-price-old"><del>${clientMoney(pricing.base)}</del></div>
                   <div class="offer-price-new">${clientMoney(pricing.discounted)}</div>
                   <div class="offer-save">You save ${clientMoney(pricing.saving)} <span>(${escapeClientHtml(offerPercentLabel(pricing.percent))})</span></div>`
                : `<div class="offer-price-new">${clientMoney(pricing.base)}</div>
                   <div class="offer-save">One-time payment Â· no hidden charges</div>`}
            ${ctx.offer && ctx.offer.discount_text ? `<p class="offer-terms"><i class="fas fa-circle-info"></i> ${escapeClientHtml(ctx.offer.discount_text)}</p>` : ''}
        </div>

        <div class="offer-plans">
            <h2 class="offer-section-title">Choose how you want to pay</h2>
            <div class="offer-plan-grid">
                <button type="button" class="offer-plan-card selected" data-plan-id="" aria-pressed="true" onclick="selectOfferCard(this, '')">
                    <span class="offer-plan-name">One-Time Payment</span>
                    <span class="offer-plan-monthly"><strong>${clientMoney(pricing.discounted)}</strong><small>paid once</small></span>
                    <span class="offer-plan-total">${pricing.hasDiscount ? `Save ${clientMoney(pricing.saving)} today` : 'Full project price'}</span>
                </button>
                ${planCards}
            </div>
            ${ctx.plans.length && !ctx.applyToPlans && pricing.hasDiscount
                ? '<p class="offer-terms"><i class="fas fa-circle-info"></i> The offer applies to the one-time price only; installment plans are quoted at their listed totals.</p>'
                : ''}
        </div>

        <div class="offer-actions">
            <button type="button" class="btn btn-primary offer-cta" onclick="proceedFromOfferPage()"><i class="fas fa-arrow-right"></i> Proceed to Order</button>
            <button type="button" class="btn btn-outline" onclick="closePageModal('offerPage')"><i class="fas fa-arrow-left"></i> Back to services</button>
        </div>
    `;
}

window.selectOfferCard = function (element, planId) {
    offerSelectedPlanId = planId || '';
    const body = document.getElementById('offerPageBody');
    if (!body) return;
    body.querySelectorAll('.offer-plan-card').forEach(card => {
        const isTarget = card === element;
        card.classList.toggle('selected', isTarget);
        card.setAttribute('aria-pressed', isTarget ? 'true' : 'false');
    });
};

window.proceedFromOfferPage = function () {
    const ctx = activeServiceContext;
    if (!ctx) { closePageModal('offerPage'); return; }
    closePageModal('offerPage');
    window.openInquiryForm(ctx.service.id, offerSelectedPlanId);
};

const inquiryForm = document.getElementById('inquiryForm');
if (inquiryForm) {
    inquiryForm.addEventListener('submit', async function (e) {
        e.preventDefault();
        const btn = document.getElementById('inquirySubmitBtn');
        const originalText = btn ? btn.innerHTML : '';
        const serviceId = document.getElementById('inquiryServiceId').value || null;
        const planSelect = document.getElementById('inquiryPlanSelect');
        const planId = (planSelect && !planSelect.disabled) ? (planSelect.value || null) : null;
        const text = (document.getElementById('inquiryMessage').value || '').trim();
        const success = document.getElementById('inquirySuccessMsg');

        if (success) success.style.display = 'none';
        if (text.length < 10) {
            setAuthStatus('inquiryStatus', 'error', 'Please describe what you need in at least 10 characters.');
            return;
        }

        if (btn) { btn.disabled = true; btn.innerHTML = 'Sendingâ€¦'; }
        try {
            const user = await getClientSessionUser();
            if (!user) {
                setAuthStatus('inquiryStatus', 'error', 'Your session expired. Please sign in again to send this inquiry.');
                openPageModal('loginPage');
                return;
            }

            const { data, error } = await window.supabaseClient
                .from('inquiries')
                .insert([{ user_id: user.id, service_id: serviceId, plan_id: planId, message: text }])
                .select('id');

            if (error) throw error;
            // PostgREST answers 200 OK with zero rows when RLS swallows a write.
            if (!data || !data.length) {
                throw new Error('Nothing was saved â€” the "inquiries" row level security policies are blocking this account. Run ' + INQUIRIES_MIGRATION_FILE + ' in the Supabase SQL Editor.');
            }

            // Notify the admin by email (Resend key lives in api/send-email.js).
            // This is fire-and-forget: the inquiry is already saved.
            const ctx = activeServiceContext;
            const selectedPlan = (ctx && planId)
                ? ctx.plans.find(item => item.plan.id === planId)
                : null;
            notifyAdminByEmail({
                type: 'Service Inquiry',
                name: (currentUser && currentUser.name) || '',
                email: user.email || (currentUser && currentUser.email) || '',
                phone: (currentUser && currentUser.phone) || '',
                service_name: ctx ? (ctx.service.name || '') : '',
                price: ctx
                    ? (ctx.pricing.hasDiscount ? clientMoney(ctx.pricing.discounted) : clientMoney(ctx.pricing.base))
                    : '',
                offer: (ctx && ctx.offer) ? (ctx.offer.discount_text || ctx.offer.title || '') : '',
                message: text,
                plan_name: selectedPlan ? (selectedPlan.plan.plan_name || '') : '',
                plan_down: selectedPlan ? clientMoney(selectedPlan.price.down) : '',
                plan_monthly: selectedPlan ? clientMoney(selectedPlan.price.monthly) : '',
                plan_months: selectedPlan ? selectedPlan.price.months : 0,
                plan_total: selectedPlan ? clientMoney(selectedPlan.price.total) : ''
            });

            clearAuthStatus('inquiryStatus');
            document.getElementById('inquiryMessage').value = '';
            if (success) success.style.display = 'block';
            await loadClientInquiries();
        } catch (err) {
            const raw = (err && err.message) || 'Could not send your inquiry.';
            const friendly = (/does not exist|relation/i.test(raw) && !/row level security/i.test(raw))
                ? 'The "inquiries" table does not exist yet. Run ' + INQUIRIES_MIGRATION_FILE + ' in the Supabase SQL Editor.'
                : raw;
            setAuthStatus('inquiryStatus', 'error', escapeClientHtml(friendly));
        } finally {
            if (btn) { btn.disabled = false; btn.innerHTML = originalText; }
        }
    });
}

console.log('âœ… Client dashboard (services & inquiries) loaded.');

/* ============================================================
   CRM PHASE 3 â€” CLIENT ORDERS, ORDER TRACKING & PAYMENT SLIPS
   An inquiry becomes an order when the admin marks it "Deal Done".
   The admin slip generator stores printable slips in public.slips;
   the client reads them from "My Orders" -> View Slip.
   Tables: public.orders / public.slips
   SQL:    supabase/migrations/20261212_crm_deals_orders_revenue.sql
   ============================================================ */

const DEALS_MIGRATION_FILE = 'supabase/migrations/20261212_crm_deals_orders_revenue.sql';
const CLIENT_ORDER_STATUS_LABELS = { in_process: 'In Process', completed: 'Completed', cancelled: 'Cancelled' };
const CLIENT_ORDER_STATUS_ICONS = { in_process: 'fa-gears', completed: 'fa-circle-check', cancelled: 'fa-ban' };
const CLIENT_PAYMENT_STATUS_LABELS = { unpaid: 'Unpaid', partial: 'Partially Paid', paid: 'Paid' };
const CLIENT_PAYMENT_STATUS_ICONS = { unpaid: 'fa-clock', partial: 'fa-hourglass-half', paid: 'fa-check' };

let clientOrdersCache = [];
let clientSlipsByOrder = {};

function clientNumber(value) {
    const num = Number(value);
    return isFinite(num) ? num : 0;
}

function clientOrderStatusPill(status) {
    const key = String(status || 'in_process').toLowerCase();
    const safe = CLIENT_ORDER_STATUS_LABELS[key] ? key : 'in_process';
    return `<span class="admin-status-pill ${safe}"><i class="fas ${CLIENT_ORDER_STATUS_ICONS[safe]}"></i> ${CLIENT_ORDER_STATUS_LABELS[safe]}</span>`;
}

function clientPaymentStatusPill(status) {
    const key = String(status || 'unpaid').toLowerCase();
    const safe = CLIENT_PAYMENT_STATUS_LABELS[key] ? key : 'unpaid';
    return `<span class="admin-status-pill ${safe}"><i class="fas ${CLIENT_PAYMENT_STATUS_ICONS[safe]}"></i> ${CLIENT_PAYMENT_STATUS_LABELS[safe]}</span>`;
}

/* ===== SHARED PRINTABLE SLIP =====
   Used by the admin slip generator ("Print") and by the client dashboard
   ("View Slip"), so both sides always render the same document. */
function slipContext(slipData) {
    const d = slipData || {};
    const cur = String(d.currency || 'PKR').toUpperCase();
    const rateValue = Number(d.exchangeRate);
    const rate = isFinite(rateValue) && rateValue > 0 ? rateValue : 1;
    const total = clientNumber(d.totalAmount);
    const advance = clientNumber(d.advancePaid);
    const balance = total - advance;
    const paymentLabel = CLIENT_PAYMENT_STATUS_LABELS[String(d.paymentStatus || '').toLowerCase()]
        || (total > 0 && balance <= 0 ? 'Paid' : (advance > 0 ? 'Partially Paid' : 'Unpaid'));
    return { d: d, cur: cur, rate: rate, total: total, advance: advance, balance: balance, paymentLabel: paymentLabel };
}

function slipMoney(ctx, value) {
    return ctx.cur + ' ' + clientNumber(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function slipPkr(value) {
    return 'PKR ' + clientNumber(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function slipRow(label, value) {
    return value ? `<p><strong>${escapeClientHtml(label)}:</strong> ${escapeClientHtml(value)}</p>` : '';
}

window.renderSlipHtml = function (slipData) {
    const ctx = slipContext(slipData);
    return '<article class="slip-doc">'
        + renderSlipHead(ctx)
        + renderSlipMeta(ctx)
        + renderSlipParties(ctx)
        + renderSlipTable(ctx)
        + renderSlipTotals(ctx)
        + renderSlipFooter(ctx)
        + '</article>';
};

function renderSlipHead(ctx) {
    const d = ctx.d;
    const contactLine = [d.companyPhone, d.companyEmail].filter(Boolean).join(' Â· ');
    return `
        <div class="slip-head">
            <div class="slip-brand">
                <h2>${escapeClientHtml(d.companyName || 'NEXIFY NOVA')}</h2>
                ${d.companyAddress ? `<p>${escapeClientHtml(d.companyAddress)}</p>` : ''}
                ${contactLine ? `<p>${escapeClientHtml(contactLine)}</p>` : ''}
                ${d.companyWebsite ? `<p>${escapeClientHtml(d.companyWebsite)}</p>` : ''}
            </div>
            <div class="slip-title">
                <h3>Payment Slip</h3>
                <p><strong>Slip #:</strong> ${escapeClientHtml(d.slipNumber || 'â€”')}</p>
                <p><strong>Date:</strong> ${escapeClientHtml(d.date || clientDate(new Date()))}</p>
                <p><span class="slip-currency-chip">${escapeClientHtml(ctx.cur)}</span></p>
            </div>
        </div>`;
}

function renderSlipMeta(ctx) {
    const d = ctx.d;
    return `
        <div class="slip-meta">
            <div><span>Order ID</span><strong>${escapeClientHtml(d.orderId || 'â€”')}</strong></div>
            <div><span>Party ID</span><strong>${escapeClientHtml(d.partyId || 'â€”')}</strong></div>
            <div><span>Prepared By</span><strong>${escapeClientHtml(d.employeeName || 'Admin')}</strong></div>
            <div><span>Payment Status</span><strong>${escapeClientHtml(ctx.paymentLabel)}</strong></div>
        </div>`;
}

function renderSlipParties(ctx) {
    const d = ctx.d;
    return `
        <div class="slip-parties">
            <div class="slip-panel">
                <h4>Client Details</h4>
                <p><strong>${escapeClientHtml(d.clientName || 'â€”')}</strong></p>
                ${slipRow('Company', d.clientCompany)}
                ${slipRow('Address', d.clientAddress)}
                ${slipRow('Phone', d.clientPhone)}
                ${slipRow('Email', d.clientEmail)}
            </div>
            <div class="slip-panel">
                <h4>Bank Details</h4>
                ${slipRow('Bank', d.bankName)}
                ${slipRow('Account Title', d.accountTitle)}
                ${slipRow('Account No', d.accountNumber)}
                ${slipRow('IBAN', d.bankIban)}
            </div>
        </div>`;
}

function renderSlipTable(ctx) {
    const d = ctx.d;
    return `
        <table class="slip-table">
            <thead>
                <tr>
                    <th>Description</th>
                    <th class="amount">Amount (${escapeClientHtml(ctx.cur)})</th>
                </tr>
            </thead>
            <tbody>
                <tr>
                    <td>${escapeClientHtml(d.description || 'Digital services as agreed')}</td>
                    <td class="amount">${slipMoney(ctx, ctx.total)}</td>
                </tr>
            </tbody>
        </table>`;
}

function renderSlipTotals(ctx) {
    const pkrFooter = ctx.cur === 'PKR'
        ? `<div class="grand"><span>Balance in PKR</span><span>${slipPkr(ctx.balance)}</span></div>`
        : `<div><span>PKR Exchange Rate</span><span>1 ${escapeClientHtml(ctx.cur)} = ${ctx.rate.toLocaleString('en-US')} PKR</span></div>
           <div class="grand"><span>Total in PKR</span><span>${slipPkr(ctx.total * ctx.rate)}</span></div>`;
    return `
        <div class="slip-totals">
            <div><span>Total Amount</span><span>${slipMoney(ctx, ctx.total)}</span></div>
            <div><span>Advance Paid</span><span>${slipMoney(ctx, ctx.advance)}</span></div>
            <div class="balance"><span>Balance Due</span><span>${slipMoney(ctx, ctx.balance)}</span></div>
            ${pkrFooter}
        </div>`;
}

function renderSlipFooter(ctx) {
    const d = ctx.d;
    return `
        <p class="slip-note">This slip is issued by ${escapeClientHtml(d.companyName || 'NEXIFY NOVA')} for the order and amount shown above. Please quote the Order ID with every transfer â€” any bank charges are payable by the client.</p>
        <div class="slip-sign">
            <div><span></span>Authorised Signature</div>
            <div><span></span>Client Signature</div>
        </div>`;
}

// Opens the shared printable slip modal (admin + client).
window.openSlipModal = function (slipData) {
    const body = document.getElementById('slipViewBody');
    if (!body) return;
    body.innerHTML = window.renderSlipHtml(slipData);
    openPageModal('slipViewModal');
};

// Printing has to happen from the modal: it is the top level fixed layer the
// @media print rules in css/pages.css target.
window.printSlipDocument = function (slipData) {
    window.openSlipModal(slipData);
    setTimeout(function () {
        try { window.print(); } catch (err) { console.error('Print failed:', err); }
    }, 250);
};

/* ---------- MY ORDERS (client dashboard) ---------- */

window.switchClientView = function (view) {
    const isOrders = view === 'orders';
    const inquiriesSection = document.getElementById('clientInquiriesSection');
    const ordersSection = document.getElementById('clientOrdersSection');
    const inquiriesTab = document.getElementById('clientTabInquiries');
    const ordersTab = document.getElementById('clientTabOrders');
    if (inquiriesSection) inquiriesSection.style.display = isOrders ? 'none' : 'block';
    if (ordersSection) ordersSection.style.display = isOrders ? 'block' : 'none';
    if (inquiriesTab) inquiriesTab.classList.toggle('active', !isOrders);
    if (ordersTab) ordersTab.classList.toggle('active', isOrders);
    if (isOrders) loadClientOrders();
};

async function loadClientOrders() {
    const list = document.getElementById('clientOrdersList');
    if (!list) return;

    const user = await getClientSessionUser();
    if (!user) {
        list.innerHTML = '<p class="admin-table-empty">Sign in to see your orders.</p>';
        return;
    }

    list.innerHTML = '<p class="admin-table-empty">Loading your ordersâ€¦</p>';
    const { data, error } = await window.supabaseClient
        .from('orders')
        .select('id, order_id_string, service_id, status, payment_status, total_amount, advance_paid, expected_delivery_date, created_at')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });

    if (error) {
        list.innerHTML = `<p class="admin-table-empty admin-table-error">${escapeClientHtml(error.message || 'Could not load your orders.')}<br><small>If the order columns are missing, run ${escapeClientHtml(DEALS_MIGRATION_FILE)} in the Supabase SQL Editor.</small></p>`;
        return;
    }

    clientOrdersCache = data || [];
    if (!clientOrdersCache.length) {
        list.innerHTML = '<p class="admin-table-empty">No confirmed orders yet. When the admin confirms one of your inquiries it shows up here with its delivery date and payment slip.</p>';
        return;
    }

    const serviceIds = [...new Set(clientOrdersCache.map(o => o.service_id).filter(Boolean))];
    const orderIds = clientOrdersCache.map(o => o.id);

    const [servicesRes, slipsRes] = await Promise.all([
        serviceIds.length
            ? window.supabaseClient.from('services').select('id, name').in('id', serviceIds)
            : Promise.resolve({ data: [], error: null }),
        window.supabaseClient
            .from('slips')
            .select('id, order_id, slip_data, created_at')
            .in('order_id', orderIds)
            .order('created_at', { ascending: false })
    ]);

    if (servicesRes.error) console.warn('Order service lookup failed:', servicesRes.error.message);
    // A client without a slip yet simply gets zero rows back â€” never let that
    // hide the order list itself.
    if (slipsRes.error) console.warn('Order slip lookup failed:', slipsRes.error.message);

    const serviceById = {};
    (clientServicesCache || []).forEach(s => { serviceById[s.id] = s; });
    (servicesRes.data || []).forEach(s => { serviceById[s.id] = s; });

    clientSlipsByOrder = {};
    (slipsRes.data || []).forEach(slip => {
        if (slip.order_id && !clientSlipsByOrder[slip.order_id]) clientSlipsByOrder[slip.order_id] = slip;
    });

    list.innerHTML = clientOrdersCache.map(order => {
        const service = order.service_id ? serviceById[order.service_id] : null;
        const serviceName = service ? service.name : (order.service_id ? 'Service' : 'No service linked');
        const total = clientNumber(order.total_amount);
        const advance = clientNumber(order.advance_paid);
        const balance = total - advance;
        const slip = clientSlipsByOrder[order.id];
        const slipButton = slip
            ? `<button type="button" class="btn btn-primary" onclick="viewClientSlip('${escapeClientHtml(order.id)}')"><i class="fas fa-file-invoice"></i> View Slip</button>`
            : '<button type="button" class="btn btn-outline" disabled><i class="fas fa-file-invoice"></i> Slip not issued</button>';
        return `
            <div class="client-order-card">
                <div class="order-top">
                    <span class="order-id">${escapeClientHtml(order.order_id_string || 'Order')}<small>${escapeClientHtml(serviceName)}</small></span>
                    <span class="order-pills">${clientOrderStatusPill(order.status)}${clientPaymentStatusPill(order.payment_status)}</span>
                </div>
                <div class="order-grid">
                    <div class="order-field"><span>Total</span><strong>${clientMoney(total)}</strong></div>
                    <div class="order-field"><span>Advance Paid</span><strong>${clientMoney(advance)}</strong></div>
                    <div class="order-field"><span>Balance</span><strong>${clientMoney(balance)}</strong></div>
                    <div class="order-field"><span>Expected Delivery</span><strong>${clientDate(order.expected_delivery_date)}</strong></div>
                </div>
                <div class="order-actions">${slipButton}</div>
            </div>`;
    }).join('');
}
window.loadClientOrders = loadClientOrders;

window.viewClientSlip = function (orderId) {
    const slip = clientSlipsByOrder[orderId];
    if (!slip || !slip.slip_data) {
        alert('No slip has been issued for this order yet.');
        return;
    }
    window.openSlipModal(slip.slip_data);
};




