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
    
    if(typeof loadProjectsFromSupabase === 'function') loadProjectsFromSupabase();
    if(typeof loadBlogsFromSupabase === 'function') loadBlogsFromSupabase();
    if(typeof updateDashboardStats === 'function') updateDashboardStats();
});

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
            this.opacity = Math.random() * 0.3 + 0.1;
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
            ctx.fillStyle = 'rgba(212, 160, 43, ' + this.opacity + ')';
            ctx.fill();
            for (let i = 0; i < particles.length; i++) {
                const dx = this.x - particles[i].x;
                const dy = this.y - particles[i].y;
                const distance = Math.sqrt(dx * dx + dy * dy);
                if (distance < 120) {
                    ctx.beginPath();
                    ctx.moveTo(this.x, this.y);
                    ctx.lineTo(particles[i].x, particles[i].y);
                    ctx.strokeStyle = 'rgba(212, 160, 43, ' + (0.06 * (1 - distance / 120)) + ')';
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
        const clientProfile = document.getElementById('clientProfileModal');
        if (clientProfile && clientProfile.style.display === 'flex') { closeClientProfile(); }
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

async function fetchUserProfile(userId) {
    try {
        const { data, error } = await window.supabaseClient.from('profiles').select('*').eq('id', userId).maybeSingle();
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

function updateNavbarUser() {
    const label = document.getElementById('userDropdownLabel');
    const loginItem = document.querySelector('#userDropdownMenu li:nth-child(1)');
    const registerItem = document.querySelector('#userDropdownMenu li:nth-child(2)');
    const divider = document.getElementById('dropdownDivider');
    const empDashItem = document.getElementById('employeeDashboardDropdownItem');
    const profileItem = document.getElementById('profileDropdownItem');
    const logoutItem = document.getElementById('logoutDropdownItem');

    if (!label) return;

    if (currentUser) {
        label.textContent = currentUser.name || 'User';
        if(loginItem) loginItem.style.display = 'none';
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
        if(loginItem) loginItem.style.display = 'block';
        if(registerItem) registerItem.style.display = 'block';
        if(divider) divider.style.display = 'none';
        if(empDashItem) empDashItem.style.display = 'none';
        if(profileItem) profileItem.style.display = 'none';
        if(logoutItem) logoutItem.style.display = 'none';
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
            label.style.color = '#2ecc71';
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
            label.style.color = '#2ecc71';
            label.style.fontWeight = 'bold';
        } else if ((orderCount || 0) > 0) {
            label.style.color = '#f39c12';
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
    const setVal = (id, val) => { const el = document.getElementById(id); if(el) el.value = val; };
    setVal('profileName', currentUser.name || '');
    setVal('profileEmail', currentUser.email || '');
    setVal('profilePhone', currentUser.phone || '');
    setVal('profileCity', currentUser.city || '');
    setVal('profileBusiness', currentUser.business || '');
    setVal('profileBizType', currentUser.biz_type || '');
}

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
            document.getElementById('registerSuccess').style.display = 'block';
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

        try {
            const { data, error } = await window.supabaseClient.auth.signInWithPassword({ email, password });
            if (error) {
                document.getElementById('loginError').style.display = 'block';
                setTimeout(() => { document.getElementById('loginError').style.display = 'none'; }, 3000);
                return;
            }
            closePageModal('loginPage');
            alert('Welcome back!');
        } catch (err) {
            document.getElementById('loginError').style.display = 'block';
            setTimeout(() => { document.getElementById('loginError').style.display = 'none'; }, 3000);
        }
    });
}

const profForm = document.getElementById('profileForm');
if(profForm) {
    profForm.addEventListener('submit', async function(e) {
        e.preventDefault();
        if (!currentUser) { alert('Please sign in first.'); return; }

        const updatedData = {
            name: document.getElementById('profileName').value.trim(),
            phone: document.getElementById('profilePhone').value.trim(),
            city: document.getElementById('profileCity').value.trim(),
            business: document.getElementById('profileBusiness').value.trim(),
            biz_type: document.getElementById('profileBizType').value.trim()
        };

        try {
            const { error } = await window.supabaseClient.from('profiles').update(updatedData).eq('id', currentUser.id);
            if (error) { alert('Error updating profile: ' + error.message); return; }
            
            currentUser = { ...currentUser, ...updatedData };
            updateNavbarUser();
            document.getElementById('profileSuccess').style.display = 'block';
            setTimeout(() => { document.getElementById('profileSuccess').style.display = 'none'; }, 3000);
        } catch (err) { alert('Error updating profile.'); }
    });
}

window.supabaseClient.auth.onAuthStateChange((event, session) => {
    if (session) {
        setTimeout(() => {
            fetchUserProfile(session.user.id);
        }, 0);
    } else {
        currentUser = null;
        currentEmployeeDetails = null;
        updateNavbarUser();
    }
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

            alert(`✅ Order ${newOrderId} submitted successfully! Waiting for Admin review.`);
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
        let statusColor = '#f39c12'; let actionHtml = '';
        
        const chatBlinkClass = order.employee_chat_unread ? 'btn-pulse-green' : '';
        let chatBtn = `<button class="btn btn-outline ${chatBlinkClass}" onclick="openEmployeeChat(${order.id})" style="padding:4px 10px; font-size:0.75rem; margin-left:5px;"><i class="fas fa-comments"></i> Chat</button>`;
        
        if (order.status === 'pending_review') {
            statusColor = '#f39c12'; 
            actionHtml = `<p style="color:${statusColor}; font-weight:bold; font-size:0.85rem; margin-top:10px;">Waiting for Admin Review...</p>`;
        } else if (order.status === 'price_set') {
            statusColor = '#3498db'; 
            actionHtml = `
                <div style="margin-top:15px; padding:15px; background:rgba(52,152,219,0.1); border-radius:8px; border-left:4px solid #3498db;">
                    <p style="font-size:0.9rem; margin-bottom:10px;">Admin has set the Final Price: <strong style="color:#3498db; font-size:1.1rem;">${order.admin_final_price} PKR</strong></p>
                    <div style="display:flex; gap:10px;">
                        <button class="btn btn-primary" onclick="acceptOrderPrice(${order.id})" style="padding:6px 16px; font-size:0.85rem;"><i class="fas fa-check"></i> Accept</button>
                        <button class="btn btn-outline" onclick="rejectOrderPrice(${order.id})" style="padding:6px 16px; font-size:0.85rem; color:#e74c3c; border-color:#e74c3c;"><i class="fas fa-times"></i> Reject</button>
                    </div>
                </div>
            `;
        } else if (order.status === 'accepted') {
            statusColor = '#9b59b6'; 
            actionHtml = `<p style="color:${statusColor}; font-weight:bold; font-size:0.85rem; margin-top:10px;">You accepted the price. Waiting for Admin to complete the order.</p>`;
        } else if (order.status === 'rejected') {
            statusColor = '#e74c3c'; 
            actionHtml = `<p style="color:${statusColor}; font-weight:bold; font-size:0.85rem; margin-top:10px;">You rejected this order.</p>`;
        } else if (order.status === 'completed') {
            statusColor = '#2ecc71'; 
            actionHtml = `
                <div style="margin-top:15px; padding-top:15px; border-top:1px solid var(--border-subtle); display:flex; justify-content:space-between; align-items:center;">
                    <span style="color:#2ecc71; font-weight:bold;">Order Completed (${order.payment_status || 'unpaid'})</span>
                    <div>
                        ${order.payment_status === 'unpaid' ? `<button class="btn btn-primary" onclick="markOrderAsPaid(${order.id})" style="padding:4px 10px; font-size:0.75rem; background:#2ecc71; border:none; margin-right:5px;"><i class="fas fa-money-bill"></i> Mark as Paid</button>` : ''}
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
        alert('✅ Price accepted!');
        loadEmployeeOrders();
        checkNavbarNotifications();
    } catch (err) { alert('Error: ' + err.message); }
};

window.rejectOrderPrice = async function(orderId) {
    if (!confirm('Are you sure you want to reject this order?')) return;
    try {
        await window.supabaseClient.from('employee_orders').update({ status: 'rejected', has_new_update: true }).eq('id', orderId);
        alert('❌ Order rejected.');
        loadEmployeeOrders();
        checkNavbarNotifications();
    } catch (err) { alert('Error: ' + err.message); }
};

window.markOrderAsPaid = async function(orderId) {
    if (!confirm('Have you received the payment from the client?')) return;
    try {
        await window.supabaseClient.from('employee_orders').update({ payment_status: 'paid', has_new_update: true }).eq('id', orderId);
        alert('✅ Payment status updated to PAID. Waiting for Admin verification.');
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
        let statusColor = inv.status === 'paid' ? '#2ecc71' : (inv.status === 'verified' ? '#3498db' : '#e74c3c');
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
            alert('✅ Thank you! Your message has been received.');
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
            alert('✅ Thank you! Your message has been received.');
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
            alert('✅ Application submitted successfully!');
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
    try {
        const { data, error } = await window.supabaseClient.from('site_settings').select('*').eq('id', 1).maybeSingle();
        if (error || !data) return;

        const hiddenNavs = data.nav_items || [];
        const savedOrder = data.nav_order;
        const hiddenSecs = data.hidden_sections || [];
        const contactInfo = data.contact_info || {};

        if (savedOrder && savedOrder.length > 0) {
            const container = document.getElementById('dynamicNavContainer');
            if (container) {
                const children = Array.from(container.children);
                children.sort((a, b) => {
                    const indexA = savedOrder.indexOf(a.id);
                    const indexB = savedOrder.indexOf(b.id);
                    if (indexA === -1) return 1;
                    if (indexB === -1) return -1;
                    return indexA - indexB;
                });
                children.forEach(child => container.appendChild(child));
            }
        }

        hiddenNavs.forEach(id => {
            document.querySelectorAll(`[id="${id}"]`).forEach(el => { el.style.display = 'none'; });
        });

        hiddenSecs.forEach(id => {
            const el = document.getElementById(id);
            if (el) el.style.display = 'none';
        });

        const logoAlign = contactInfo.logo_align || 'center';
        const navAlign = contactInfo.nav_align || 'center';

        const topRow = document.querySelector('.navbar-top-row');
        if (topRow) topRow.style.justifyContent = logoAlign === 'left' ? 'flex-start' : (logoAlign === 'right' ? 'flex-end' : 'center');

        const navContainer = document.getElementById('dynamicNavContainer');
        if (navContainer) navContainer.style.justifyContent = navAlign === 'left' ? 'flex-start' : (navAlign === 'right' ? 'flex-end' : 'center');

        if (contactInfo) {
            const updateText = (id, value, isLink = false) => {
                const el = document.getElementById(id);
                if (el && value) {
                    el.textContent = value;
                    if (isLink) {
                        if (id.includes('email')) el.href = `mailto:${value}`;
                        if (id.includes('website')) el.href = value.startsWith('http') ? value : `https://${value}`;
                    }
                }
            };
            updateText('contact-address', contactInfo.address);
            updateText('contact-phone1', contactInfo.phone1);
            updateText('contact-phone2', contactInfo.phone2);
            updateText('contact-email1', contactInfo.email1, true);
            updateText('contact-email2', contactInfo.email2, true);
            updateText('contact-website', contactInfo.website, true);

            updateText('modal-contact-address', contactInfo.address);
            updateText('modal-contact-phone1', contactInfo.phone1);
            updateText('modal-contact-phone2', contactInfo.phone2);
            updateText('modal-contact-email1', contactInfo.email1, true);
            updateText('modal-contact-email2', contactInfo.email2, true);
            updateText('modal-contact-website', contactInfo.website, true);

            updateText('cta-phone1', contactInfo.phone1);
            updateText('cta-phone2', contactInfo.phone2);
            updateText('cta-email1', contactInfo.email1, true);
            updateText('cta-address', contactInfo.address);
        }
    } catch (err) { console.error("Error applying settings:", err); }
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

const themeToggle = document.getElementById('themeToggle');
const themeIcon = document.getElementById('themeIcon');
const savedTheme = localStorage.getItem('nexify_theme');
if (savedTheme === 'light' && themeIcon) {
    document.body.classList.add('light-mode');
    themeIcon.className = 'fas fa-sun';
}
if(themeToggle) {
    themeToggle.addEventListener('click', function() {
        document.body.classList.toggle('light-mode');
        const isLight = document.body.classList.contains('light-mode');
        if(themeIcon) themeIcon.className = isLight ? 'fas fa-sun' : 'fas fa-moon';
        localStorage.setItem('nexify_theme', isLight ? 'light' : 'dark');
    });
}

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
    const onAdminRoute = (typeof window.isAdminRoute === 'function')
        ? window.isAdminRoute()
        : window.location.hash === '#admin';
    if (!onAdminRoute) return;
    if (typeof window.ensureAdminAccess === 'function') {
        window.ensureAdminAccess();
    } else if (typeof window.promptAdmin === 'function') {
        window.promptAdmin();
    }
}

document.addEventListener('DOMContentLoaded', function() {
    loadAndApplySettings();
    checkAdminHash();
});

window.checkAdminHash = checkAdminHash;
window.addEventListener('hashchange', checkAdminHash);
window.addEventListener('popstate', checkAdminHash);