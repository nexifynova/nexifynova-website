// ============================================================
// NEXIFY NOVA â€” PASSWORD RESET (client side)
// ------------------------------------------------------------
// Part 1: "Forgot Password?" form inside the admin sign-in modal.
//         POST /api/request-password-reset -> Resend mail.
//         Falls back to Supabase's own mailer when the serverless
//         endpoint cannot send (no service-role / Resend key).
// Part 2: /reset-password page -> verifies the one-time token and
//         calls supabase.auth.updateUser({ password }).
// ============================================================

(function () {
    'use strict';

    var RESET_PAGE_PATH = '/reset-password';

    // password-reset.html does not load main.js, so provide the eye-toggle helper.
    if (typeof window.togglePasswordVisibility !== 'function') {
        window.togglePasswordVisibility = function (inputId, iconElement) {
            var input = document.getElementById(inputId);
            if (!input || !iconElement) return;
            var show = input.type === 'password';
            input.type = show ? 'text' : 'password';
            iconElement.classList.toggle('fa-eye', !show);
            iconElement.classList.toggle('fa-eye-slash', show);
        };
    }

    function setStatus(el, message, kind) {
        if (!el) return;
        el.textContent = message;
        el.className = 'auth-status is-visible '
            + (kind === 'success' ? 'is-success' : kind === 'error' ? 'is-error' : 'is-info');
    }

    function clearStatus(el) {
        if (!el) return;
        el.className = 'auth-status';
        el.textContent = '';
    }

    function isValidEmail(value) {
        return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value || '');
    }

    function safeRedirectUrl() {
        return window.location.origin + RESET_PAGE_PATH;
    }

    // ------------------------------------------------------------
    // PART 1 â€” "Forgot Password?" form (admin sign-in modal)
    // ------------------------------------------------------------
    function initForgotForm() {
        var form = document.getElementById('forgotPasswordForm');
        if (!form) return;

        var emailInput = document.getElementById('forgotEmail');
        var statusEl = document.getElementById('forgotPasswordStatus');
        var submitBtn = document.getElementById('forgotSubmitBtn');
        var originalLabel = submitBtn ? submitBtn.innerHTML : '';

        async function fallbackToSupabase(email, statusEl) {
            var result = await window.supabaseClient.auth.resetPasswordForEmail(email, {
                redirectTo: safeRedirectUrl()
            });
            if (result && result.error) {
                setStatus(statusEl, result.error.message, 'error');
                return false;
            }
            setStatus(statusEl, 'If that email belongs to an admin account, a password reset link is on its way. Please check your inbox and spam folder.', 'success');
            form.reset();
            return true;
        }

        form.addEventListener('submit', async function (event) {
            event.preventDefault();
            var email = (emailInput && emailInput.value || '').trim().toLowerCase();
            clearStatus(statusEl);

            if (!isValidEmail(email)) {
                setStatus(statusEl, 'Please enter a valid email address.', 'error');
                if (emailInput) emailInput.focus();
                return;
            }

            if (submitBtn) { submitBtn.disabled = true; submitBtn.innerHTML = 'Sending...'; }
            setStatus(statusEl, 'Sending your reset linkâ€¦', 'info');

            try {
                var response = await fetch('/api/request-password-reset', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ email: email })
                });
                var data = await response.json().catch(function () { return {}; });

                if (response.status === 429 || response.status === 400) {
                    setStatus(statusEl, data.error || 'Please check the email address and try again.', 'error');
                    return;
                }

                if (data && data.fallback) {
                    await fallbackToSupabase(email, statusEl);
                    return;
                }

                setStatus(statusEl, data.message || 'If that email belongs to an admin account, a password reset link is on its way.', 'success');
                form.reset();
            } catch (err) {
                // Endpoint unavailable (offline / static preview): use Supabase directly.
                console.warn('Reset endpoint unavailable, using Supabase mailer:', err.message);
                try {
                    await fallbackToSupabase(email, statusEl);
                } catch (fallbackErr) {
                    setStatus(statusEl, 'We could not send the reset email. Please try again in a moment.', 'error');
                }
            } finally {
                if (submitBtn) { submitBtn.disabled = false; submitBtn.innerHTML = originalLabel; }
            }
        });
    }

    window.openForgotPassword = function () {
        if (typeof closePageModal === 'function') closePageModal('loginPage');
        if (typeof openPageModal === 'function') openPageModal('forgotPasswordPage');
        var emailInput = document.getElementById('forgotEmail');
        var loginEmail = document.getElementById('loginEmail');
        if (emailInput) {
            if (loginEmail && loginEmail.value && !emailInput.value) emailInput.value = loginEmail.value;
            setTimeout(function () { try { emailInput.focus(); } catch (e) {} }, 250);
        }
    };

    window.closeForgotPassword = function () {
        if (typeof closePageModal === 'function') closePageModal('forgotPasswordPage');
        if (typeof openPageModal === 'function') openPageModal('loginPage');
    };

    // ------------------------------------------------------------
    // PART 2 â€” /reset-password page
    // ------------------------------------------------------------
    function initResetPage() {
        var form = document.getElementById('resetPasswordForm');
        if (!form) return;

        var formWrap = document.getElementById('resetFormWrap');
        var statusEl = document.getElementById('resetPasswordStatus');
        var passwordInput = document.getElementById('newPassword');
        var confirmInput = document.getElementById('confirmNewPassword');
        var submitBtn = document.getElementById('resetSubmitBtn');
        var originalLabel = submitBtn ? submitBtn.innerHTML : '';
        var sessionReady = false;

        function enableForm(message) {
            sessionReady = true;
            if (formWrap) formWrap.style.display = 'block';
            setStatus(statusEl, message || 'Choose a new password for your admin account.', 'info');
        }

        function fail(message) {
            sessionReady = false;
            if (formWrap) formWrap.style.display = 'none';
            setStatus(statusEl, message, 'error');
        }

        (async function establishSession() {
            var search = new URLSearchParams(window.location.search);
            var hash = new URLSearchParams((window.location.hash || '').replace(/^#/, ''));

            var errorDescription = search.get('error_description') || hash.get('error_description');
            var errorCode = search.get('error') || hash.get('error');
            if (errorDescription || errorCode) {
                fail(decodeURIComponent((errorDescription || errorCode).replace(/\+/g, ' ')));
                return;
            }

            var tokenHash = search.get('token_hash');
            var type = search.get('type') || hash.get('type') || 'recovery';
            var code = search.get('code');

            try {
                if (tokenHash) {
                    var verify = await window.supabaseClient.auth.verifyOtp({ type: type, token_hash: tokenHash });
                    if (verify.error) {
                        fail('This reset link is invalid or has expired. Please request a new one from the sign-in page.');
                        return;
                    }
                    enableForm();
                    return;
                }

                if (code) {
                    var exchange = await window.supabaseClient.auth.exchangeCodeForSession(code);
                    if (exchange.error) {
                        fail('This reset link is invalid or has expired. Please request a new one from the sign-in page.');
                        return;
                    }
                    enableForm();
                    return;
                }

                var sessionResult = await window.supabaseClient.auth.getSession();
                if (sessionResult && sessionResult.data && sessionResult.data.session) {
                    enableForm();
                    return;
                }

                fail('This page needs a valid reset link. Open the link from your reset email, or request a new one from the sign-in page.');
            } catch (err) {
                console.error('Reset link verification failed:', err);
                fail('This reset link is invalid or has expired. Please request a new one from the sign-in page.');
            }
        })();

        window.supabaseClient.auth.onAuthStateChange(function (event, session) {
            if (event === 'PASSWORD_RECOVERY' && session) enableForm();
        });

        form.addEventListener('submit', async function (event) {
            event.preventDefault();
            if (!sessionReady) {
                setStatus(statusEl, 'Your reset link is no longer valid. Please request a new one.', 'error');
                return;
            }

            var password = passwordInput ? passwordInput.value : '';
            var confirm = confirmInput ? confirmInput.value : '';

            if (password.length < 8) {
                setStatus(statusEl, 'Please use at least 8 characters for your new password.', 'error');
                if (passwordInput) passwordInput.focus();
                return;
            }
            if (password !== confirm) {
                setStatus(statusEl, 'The two passwords do not match.', 'error');
                if (confirmInput) confirmInput.focus();
                return;
            }

            if (submitBtn) { submitBtn.disabled = true; submitBtn.innerHTML = 'Updating...'; }
            setStatus(statusEl, 'Updating your passwordâ€¦', 'info');

            try {
                var update = await window.supabaseClient.auth.updateUser({ password: password });
                if (update.error) {
                    setStatus(statusEl, update.error.message, 'error');
                    return;
                }
                setStatus(statusEl, 'Password updated. Redirecting you to the admin sign-in pageâ€¦', 'success');
                form.reset();
                if (formWrap) formWrap.style.display = 'none';
                try { await window.supabaseClient.auth.signOut(); } catch (e) {}
                setTimeout(function () { window.location.href = '/admin?password_reset=1'; }, 2200);
            } catch (err) {
                console.error('Password update failed:', err);
                setStatus(statusEl, 'We could not update the password. Please request a new reset link.', 'error');
            } finally {
                if (submitBtn) { submitBtn.disabled = false; submitBtn.innerHTML = originalLabel; }
            }
        });
    }

    // ------------------------------------------------------------
    // PART 3 â€” Success notice after the redirect back to /admin
    // ------------------------------------------------------------
    function initPostResetNotice() {
        var params = new URLSearchParams(window.location.search);
        if (params.get('password_reset') !== '1') return;
        var notice = document.getElementById('loginError');
        if (!notice) return;
        notice.textContent = 'âœ… Password updated successfully. Please sign in with your new password.';
        notice.style.color = 'var(--success)';
        notice.style.background = 'rgba(46,125,50,0.15)';
        notice.style.display = 'block';
        setTimeout(function () { notice.style.display = 'none'; }, 9000);
        if (window.history && window.history.replaceState) {
            window.history.replaceState({}, document.title, window.location.pathname);
        }
    }

    function init() {
        initForgotForm();
        initResetPage();
        initPostResetNotice();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init, { once: true });
    } else {
        init();
    }
})();
