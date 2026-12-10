/* ============================================================
   js/chat.js
   ------------------------------------------------------------
   Real-time client <-> admin project chat with file sharing.

   The whole file is one IIFE: index.html loads every script into a
   single global scope, so a second top-level `let state` or
   `function esc()` would be a fatal SyntaxError. Only window.*
   entry points are exported (they are used by inline onclick
   handlers in index.html).

   Database shape: supabase/migrations/20261215_services_media_and_project_chat.sql
     chat_messages(id, client_id, sender_id, receiver_id, is_admin,
                   message, file_url, file_name, file_type, created_at)
     Storage bucket: chat-files

   Degraded mode: if that migration has not been run yet the queries
   fail on the missing client_id / file_url columns. Instead of a
   dead modal the UI then explains which file to run, which is the
   only honest thing to do without access to the database.
   ============================================================ */
(function () {
    'use strict';

    var MIGRATION_FILE = 'supabase/migrations/20261215_services_media_and_project_chat.sql';
    var BUCKET = 'chat-files';
    var MAX_FILE_BYTES = 10 * 1024 * 1024;   // 10 MB
    // One notification mail per burst: a client typing six messages in a row
    // should not queue six Resend requests (the API rejects after 10 / 10 min).
    var NOTIFY_COOLDOWN_MS = 2 * 60 * 1000;

    var state = {
        userId: null,
        userEmail: '',
        userName: '',
        serviceName: '',
        messages: [],
        schemaReady: null,      // null = unknown, false = migration missing
        channel: null,
        sending: false,
        uploading: false,
        lastNotifyAt: 0,
        reloadTimer: null,

        // Admin pane
        adminId: null,
        adminClients: [],
        adminActiveId: null,
        adminMessages: [],
        adminChannel: null,
        adminSending: false,
        adminProfiles: {}
    };

    function byId(id) { return document.getElementById(id); }

    function client() {
        return window.supabaseClient || null;
    }

    function esc(value) {
        return String(value === null || value === undefined ? '' : value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function toast(message, tone) {
        if (typeof window.nxToast === 'function') { window.nxToast(message, tone); return; }
        if (tone === 'error') console.warn('chat:', message);
    }

    // A column/table that does not exist yet is not a bug the visitor can fix,
    // so it is reported once, calmly, with the file name to run.
    function isMissingSchema(error) {
        if (!error) return false;
        var code = String(error.code || '');
        var message = String(error.message || '');
        if (code === '42P01' || code === '42703' || code === 'PGRST204' || code === 'PGRST205') return true;
        return /does not exist|schema cache|column .* not found|could not find the table/i.test(message);
    }

    function schemaNoticeHtml() {
        return '<div class="nx-chat-notice">'
            + '<strong><i class="fas fa-database"></i> Chat needs one database update</strong><br>'
            + 'The chat tables are not ready yet. Run <code>' + esc(MIGRATION_FILE) + '</code> '
            + 'in the Supabase SQL Editor, then reload this page. Everything else on the site keeps working.'
            + '</div>';
    }


    function shortTime(iso) {
        var date = new Date(iso);
        if (isNaN(date.getTime())) return '';
        return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }

    function dayLabel(iso) {
        var date = new Date(iso);
        if (isNaN(date.getTime())) return '';
        var today = new Date();
        var yesterday = new Date();
        yesterday.setDate(today.getDate() - 1);
        if (date.toDateString() === today.toDateString()) return 'Today';
        if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
        return date.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
    }

    function relativeTime(iso) {
        var date = new Date(iso);
        if (isNaN(date.getTime())) return '';
        var diff = Date.now() - date.getTime();
        if (diff < 60000) return 'now';
        if (diff < 3600000) return Math.floor(diff / 60000) + 'm ago';
        if (diff < 86400000) return Math.floor(diff / 3600000) + 'h ago';
        return dayLabel(iso);
    }

    function initials(name) {
        var parts = String(name || '?').trim().split(/\s+/).slice(0, 2);
        var out = parts.map(function (part) { return part.charAt(0).toUpperCase(); }).join('');
        return out || '?';
    }

    function fileIcon(type, name) {
        var mime = String(type || '');
        var lower = String(name || '').toLowerCase();
        if (mime.indexOf('image/') === 0) return 'fa-file-image';
        if (mime.indexOf('pdf') !== -1 || /\.pdf$/.test(lower)) return 'fa-file-pdf';
        if (/word|\.docx?$/.test(mime + lower)) return 'fa-file-word';
        if (/excel|sheet|\.xlsx?$/.test(mime + lower)) return 'fa-file-excel';
        if (/zip|compressed|\.zip$/.test(mime + lower)) return 'fa-file-zipper';
        return 'fa-file-lines';
    }

    function isImage(type, name) {
        if (String(type || '').indexOf('image/') === 0) return true;
        return /\.(png|jpe?g|gif|webp|avif)$/i.test(String(name || ''));
    }

    // Only absolute http(s) URLs are ever put into href/src.
    function safeUrl(url) {
        var value = String(url || '').trim();
        if (/^https?:\/\//i.test(value)) return value;
        return '';
    }

    // ------------------------------------------------------------
    // MESSAGE BUBBLE (shared by the client modal and the admin pane)
    // ------------------------------------------------------------
    function bubbleHtml(msg, mine) {
        var when = shortTime(msg.created_at);
        var label = mine ? 'You' : (msg.is_admin ? 'Nexify Nova' : 'Client');
        var body = '';

        if (msg.message) body += esc(msg.message);

        var url = safeUrl(msg.file_url);
        if (url) {
            if (isImage(msg.file_type, msg.file_name)) {
                body += '<a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">'
                    + '<img class="nx-bubble-image" src="' + esc(url) + '" alt="'
                    + esc(msg.file_name || 'Attachment') + '" loading="lazy" /></a>';
            }
            body += '<a class="nx-bubble-file" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">'
                + '<i class="fas ' + fileIcon(msg.file_type, msg.file_name) + '"></i>'
                + '<span>' + esc(msg.file_name || 'Attachment') + '</span></a>';
        }

        if (!body) body = '<em>Empty message</em>';

        return '<div class="nx-bubble ' + (mine ? 'is-mine' : 'is-theirs') + '">'
            + '<span class="nx-bubble-meta">' + esc(label) + ' · ' + esc(when) + '</span>'
            + body
            + '</div>';
    }

    function messagesHtml(list, mineFn) {
        if (!list.length) {
            return '<p class="nx-chat-empty"><i class="fas fa-comment-dots"></i>'
                + 'No messages yet — say hello and we will pick it up right away.</p>';
        }
        var html = '';
        var lastDay = '';
        list.forEach(function (msg) {
            var day = dayLabel(msg.created_at);
            if (day && day !== lastDay) {
                html += '<span class="nx-chat-day">' + esc(day) + '</span>';
                lastDay = day;
            }
            html += bubbleHtml(msg, mineFn(msg));
        });
        return html;
    }

    function scrollToBottom(node) {
        if (!node) return;
        node.scrollTop = node.scrollHeight;
    }

    function setBusy(buttonId, busy, busyText, idleText) {
        var btn = byId(buttonId);
        if (!btn) return;
        btn.disabled = !!busy;
        btn.innerHTML = busy ? busyText : idleText;
    }

    function setUploadStatus(text) {
        var node = byId('projectChatUploadStatus');
        if (!node) return;
        node.textContent = text || '';
        if (text) node.classList.add('is-visible');
        else node.classList.remove('is-visible');
    }

    // ------------------------------------------------------------
    // SHARED: signed-in user
    // ------------------------------------------------------------
    function currentUser() {
        var supabase = client();
        if (!supabase || !supabase.auth || typeof supabase.auth.getUser !== 'function') {
            return Promise.resolve(null);
        }
        return supabase.auth.getUser()
            .then(function (res) { return res && res.data ? res.data.user : null; })
            .catch(function () { return null; });
    }

    function sanitizeName(name) {
        return String(name || 'file').replace(/[^a-zA-Z0-9._-]/g, '_').slice(-80) || 'file';
    }

    // Uploads one attachment and returns everything the chat row needs.
    async function uploadChatFile(file, ownerId) {
        var supabase = client();
        var path = 'chat/' + ownerId + '/' + Date.now() + '-' + sanitizeName(file.name);
        var upload = await supabase.storage.from(BUCKET).upload(path, file, {
            cacheControl: '3600',
            upsert: false,
            contentType: file.type || 'application/octet-stream'
        });

        if (upload.error) {
            if (/bucket/i.test(String(upload.error.message || ''))) {
                throw new Error('The "' + BUCKET + '" storage bucket does not exist yet. Run '
                    + MIGRATION_FILE + ' in the Supabase SQL Editor.');
            }
            throw upload.error;
        }

        var pub = supabase.storage.from(BUCKET).getPublicUrl(path);
        return {
            url: pub && pub.data ? pub.data.publicUrl : '',
            name: file.name,
            type: file.type || '',
            path: path
        };
    }

    // ============================================================
    // CLIENT SIDE
    // ============================================================
    window.openProjectChat = async function (serviceId, serviceName) {
        var supabase = client();
        if (!supabase) {
            toast('Chat is unavailable right now. Please email info@nexifynova.co.uk.', 'error');
            return;
        }

        var user = await currentUser();
        if (!user) {
            // Same gate as openClientServices(): chat needs an account so the
            // admin can tell who they are talking to.
            if (typeof window.closePageModal === 'function') window.closePageModal('clientServicesPage');
            if (typeof window.setAuthIntent === 'function') window.setAuthIntent('client');
            if (typeof window.openPageModal === 'function') window.openPageModal('loginPage');
            if (typeof window.setAuthStatus === 'function') {
                window.setAuthStatus('loginStatus', 'info', 'Please sign in to chat with the team about your project.');
            }
            return;
        }

        state.userId = user.id;
        state.userEmail = user.email || '';
        var meta = user.user_metadata || {};
        state.userName = meta.name || meta.full_name || '';
        state.serviceName = serviceName || '';

        var title = byId('projectChatTitle');
        if (title) title.textContent = state.serviceName ? 'Chat: ' + state.serviceName : 'Talk To Us';
        var subtitle = byId('projectChatSubtitle');
        if (subtitle) subtitle.textContent = 'Real-time chat with the Nexify Nova team · share files up to 10 MB';

        if (typeof window.openPageModal === 'function') window.openPageModal('projectChatModal');
        await window.loadProjectChatMessages(true);
        subscribeProjectChat();
    };

    window.loadProjectChatMessages = async function (showSpinner) {
        var body = byId('projectChatBody');
        var supabase = client();
        if (!body || !supabase || !state.userId) return;

        if (state.schemaReady === false) { body.innerHTML = schemaNoticeHtml(); return; }
        if (showSpinner) {
            body.innerHTML = '<p class="nx-chat-empty"><i class="fas fa-comment-dots"></i>Loading this conversation…</p>';
        }

        var res = await supabase.from('chat_messages')
            .select('*')
            .eq('client_id', state.userId)
            .order('created_at', { ascending: true })
            .limit(300);

        if (res.error) {
            if (isMissingSchema(res.error)) {
                state.schemaReady = false;
                body.innerHTML = schemaNoticeHtml();
                return;
            }
            body.innerHTML = '<p class="nx-chat-empty">Could not load the conversation. '
                + esc(res.error.message || 'Please try again.') + '</p>';
            return;
        }

        state.schemaReady = true;
        state.messages = res.data || [];
        body.innerHTML = messagesHtml(state.messages, function (msg) {
            return msg.is_admin !== true;   // in the client view, everything not written by the admin is mine
        });
        scrollToBottom(body);
        markClientMessagesRead();
    };

    // ------------------------------------------------------------
    // Shared: one IM row, used by client + admin panes
    // ------------------------------------------------------------
    async function insertChatRow(row) {
        var supabase = client();
        var res = await supabase.from('chat_messages').insert([row]).select('id');
        if (res.error) return res.error;
        if (!res.data || !res.data.length) {
            return new Error('The message was not saved — the chat_messages row level security '
                + 'policies are blocking this account. Run ' + MIGRATION_FILE + ' in the Supabase SQL Editor.');
        }
        return null;
    }

    function notifyAdmin(message, fileName) {
        var now = Date.now();
        if (now - state.lastNotifyAt < NOTIFY_COOLDOWN_MS) return;   // one mail per burst
        state.lastNotifyAt = now;
        try {
            fetch('/api/send-email', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    type: 'New Chat Message',
                    name: state.userName || state.userEmail || 'A client',
                    email: state.userEmail || '',
                    message: message || '(file attached)',
                    service_name: state.serviceName || '',
                    attachment: fileName || ''
                })
            }).catch(function (err) {
                console.warn('chat notification not sent:', err && err.message);
            });
        } catch (err) {
            console.warn('chat notification not sent:', err && err.message);
        }
    }

    function markClientMessagesRead() {
        var supabase = client();
        if (!supabase || !state.userId) return;
        try {
            supabase.from('chat_messages')
                .update({ read_by_client: true })
                .eq('client_id', state.userId)
                .eq('is_admin', true)
                .eq('read_by_client', false)
                .then(function () {})
                .catch(function () {});
        } catch (err) {
            console.warn('chat read-flag update skipped:', err && err.message);
        }
    }

    window.sendProjectChatMessage = async function () {
        var input = byId('projectChatInput');
        var supabase = client();
        var text = input ? input.value.trim() : '';
        if (!text || !supabase || !state.userId || state.sending) return;

        if (state.schemaReady === false) {
            toast('Chat is not set up yet — run ' + MIGRATION_FILE + ' in the Supabase SQL Editor.', 'error');
            return;
        }

        state.sending = true;
        setBusy('projectChatSendBtn', true,
            '<i class="fas fa-circle-notch fa-spin"></i>', '<i class="fas fa-paper-plane"></i> Send');
        try {
            var error = await insertChatRow({
                client_id: state.userId,
                sender_id: state.userId,
                receiver_id: null,          // any admin may answer
                is_admin: false,
                sender_role: 'client',
                message: text,
                read_by_client: true
            });
            if (error) throw error;

            if (input) input.value = '';
            await window.loadProjectChatMessages();
            notifyAdmin(text, '');
        } catch (err) {
            console.error('chat send failed:', err);
            if (isMissingSchema(err)) {
                state.schemaReady = false;
                if (byId('projectChatBody')) byId('projectChatBody').innerHTML = schemaNoticeHtml();
            }
            toast('Message not sent: ' + (err.message || err), 'error');
        } finally {
            state.sending = false;
            setBusy('projectChatSendBtn', false,
                '<i class="fas fa-circle-notch fa-spin"></i>', '<i class="fas fa-paper-plane"></i> Send');
        }
    };

    window.handleProjectChatFile = async function (input) {
        var file = input && input.files && input.files[0];
        var supabase = client();
        if (!file || !supabase || !state.userId) return;

        if (file.size > MAX_FILE_BYTES) {
            toast('"' + file.name + '" is larger than 10 MB. Please pick a smaller file.', 'error');
            input.value = '';
            return;
        }
        if (state.schemaReady === false) {
            toast('Chat is not set up yet — run ' + MIGRATION_FILE + ' in the Supabase SQL Editor.', 'error');
            input.value = '';
            return;
        }

        var note = byId('projectChatInput');
        var text = note ? note.value.trim() : '';

        state.uploading = true;
        setUploadStatus('Uploading ' + file.name + '…');
        setBusy('projectChatAttachBtn', true,
            '<i class="fas fa-circle-notch fa-spin"></i> Uploading', '<i class="fas fa-paperclip"></i> Attach File');

        try {
            var uploaded = await uploadChatFile(file, state.userId);
            var error = await insertChatRow({
                client_id: state.userId,
                sender_id: state.userId,
                receiver_id: null,
                is_admin: false,
                sender_role: 'client',
                message: text || '',
                file_url: uploaded.url,
                file_name: uploaded.name,
                file_type: uploaded.type,
                read_by_client: true
            });
            if (error) throw error;

            if (note) note.value = '';
            await window.loadProjectChatMessages();
            notifyAdmin(text, uploaded.name);
            setUploadStatus('');
            toast('"' + uploaded.name + '" sent to the team.', 'success');
        } catch (err) {
            console.error('chat upload failed:', err);
            setUploadStatus('');
            toast('Upload failed: ' + (err.message || err), 'error');
        } finally {
            state.uploading = false;
            input.value = '';
            setBusy('projectChatAttachBtn', false,
                '<i class="fas fa-circle-notch fa-spin"></i> Uploading', '<i class="fas fa-paperclip"></i> Attach File');
        }
    };

    // ------------------------------------------------------------
    // Realtime: Postgres changes on this client's rows.
    // If realtime is disabled for the table the chat still works —
    // it just needs the refresh button.
    // ------------------------------------------------------------
    function scheduleReload() {
        if (state.reloadTimer) return;
        state.reloadTimer = window.setTimeout(function () {
            state.reloadTimer = null;
            var modal = byId('projectChatModal');
            if (modal && modal.style.display === 'block') window.loadProjectChatMessages();
        }, 150);
    }

    function subscribeProjectChat() {
        var supabase = client();
        if (!supabase || !state.userId || state.channel) return;
        try {
            state.channel = supabase
                .channel('project-chat-' + state.userId)
                .on('postgres_changes', {
                    event: 'INSERT',
                    schema: 'public',
                    table: 'chat_messages',
                    filter: 'client_id=eq.' + state.userId
                }, function (payload) {
                    var row = payload && payload.new;
                    if (!row) return;
                    // Our own insert is already on screen; only react to admin replies.
                    if (row.is_admin !== true) return;
                    scheduleReload();
                })
                .subscribe(function (status) {
                    if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
                        console.warn('chat realtime unavailable — use the refresh button');
                    }
                });
        } catch (err) {
            console.warn('chat realtime subscribe failed:', err && err.message);
        }
    }

    function unsubscribeProjectChat() {
        var supabase = client();
        if (state.channel && supabase && typeof supabase.removeChannel === 'function') {
            try { supabase.removeChannel(state.channel); } catch (err) {
                console.warn('chat realtime unsubscribe failed:', err && err.message);
            }
        }
        state.channel = null;
    }

    window.closeProjectChat = function () {
        unsubscribeProjectChat();
        setUploadStatus('');
        state.messages = [];
        if (typeof window.closePageModal === 'function') window.closePageModal('projectChatModal');
    };

    // ============================================================
    // ADMIN SIDE — renders into #liveChatsList / #liveChatThread
    // ============================================================
    // Client ids are UUIDs; nothing else is ever placed in an onclick.
    function idAttr(id) {
        return String(id || '').replace(/[^a-zA-Z0-9-]/g, '');
    }

    async function adminUserId() {
        if (state.adminId) return state.adminId;
        var user = await currentUser();
        state.adminId = user ? user.id : null;
        return state.adminId;
    }

    async function loadAdminProfiles(ids) {
        var supabase = client();
        var missing = ids.filter(function (id) { return !state.adminProfiles[id]; });
        if (!supabase || !missing.length) return;
        var res = await supabase.from('profiles').select('*').in('id', missing);
        if (res.error) {
            console.warn('chat: profiles not readable —', res.error.message);
            return;
        }
        (res.data || []).forEach(function (profile) {
            state.adminProfiles[profile.id] = {
                name: profile.name || profile.full_name || profile.display_name || '',
                email: profile.email || '',
                company: profile.company || profile.business_name || ''
            };
        });
    }

    function threadTitle(thread) {
        var profile = state.adminProfiles[thread.id] || {};
        var name = profile.name || profile.email || ('Client ' + String(thread.id).slice(0, 6));
        return name;
    }

    function renderAdminChatList() {
        var list = byId('liveChatsList');
        if (!list) return;

        if (!state.adminClients.length) {
            list.innerHTML = '<p class="admin-table-empty">No conversations yet. A client message shows up here the moment it is sent.</p>';
            return;
        }

        list.innerHTML = state.adminClients.map(function (thread) {
            var name = threadTitle(thread);
            var profile = state.adminProfiles[thread.id] || {};
            var last = thread.last || {};
            var preview = last.message ? last.message : (last.file_name ? 'Attachment: ' + last.file_name : '');
            var active = state.adminActiveId === thread.id ? ' active' : '';
            return '<button type="button" class="nx-livechat-item' + active
                + '" onclick="openAdminLiveChat(\'' + idAttr(thread.id) + '\')">'
                + '<span class="nx-livechat-avatar">' + esc(initials(name)) + '</span>'
                + '<span class="nx-livechat-item-text">'
                + '<span class="nx-livechat-name">'
                + (thread.unread ? '<i class="nx-unread-dot"></i>' : '')
                + esc(name) + '</span>'
                + (profile.email ? '<span class="nx-livechat-email">' + esc(profile.email) + '</span>' : '')
                + '<span class="nx-livechat-preview">' + esc(preview.slice(0, 72)) + '</span>'
                + '</span>'
                + '<span class="nx-livechat-time">' + esc(relativeTime(last.created_at)) + '</span>'
                + '</button>';
        }).join('');
    }

    window.loadAdminLiveChats = async function () {
        var list = byId('liveChatsList');
        var supabase = client();
        if (!list || !supabase) return;

        list.innerHTML = '<p class="admin-table-empty">Loading conversations…</p>';

        var res = await supabase.from('chat_messages')
            .select('id, client_id, is_admin, message, file_name, created_at, read_by_admin')
            .not('client_id', 'is', null)
            .order('created_at', { ascending: false })
            .limit(400);

        if (res.error) {
            list.innerHTML = isMissingSchema(res.error)
                ? schemaNoticeHtml()
                : '<p class="admin-table-empty">Could not load conversations. '
                    + esc(res.error.message || '') + '</p>';
            return;
        }

        var order = [];
        var threads = {};
        (res.data || []).forEach(function (row) {
            if (!row.client_id) return;
            if (!threads[row.client_id]) {
                threads[row.client_id] = { id: row.client_id, unread: 0, last: row };
                order.push(row.client_id);
            }
            if (row.is_admin !== true && row.read_by_admin !== true) {
                threads[row.client_id].unread += 1;
            }
        });

        state.adminClients = order.map(function (id) { return threads[id]; });
        await loadAdminProfiles(state.adminClients.map(function (t) { return t.id; }));
        renderAdminChatList();
    };

    window.openAdminLiveChat = async function (clientId) {
        var thread = byId('liveChatThread');
        var supabase = client();
        if (!thread || !supabase || !clientId) return;

        state.adminActiveId = clientId;
        await loadAdminProfiles([clientId]);

        var profile = state.adminProfiles[clientId] || {};
        var name = profile.name || profile.email || ('Client ' + String(clientId).slice(0, 6));
        var sub = [profile.email, profile.company].filter(Boolean).join(' · ');

        thread.innerHTML = ''
            + '<div class="nx-livechat-thread-head">'
            + '<span class="nx-livechat-avatar">' + esc(initials(name)) + '</span>'
            + '<div class="nx-livechat-thread-title"><strong>' + esc(name) + '</strong>'
            + '<span>' + esc(sub || 'Signed-in client') + '</span></div>'
            + '</div>'
            + '<div class="nx-chat-body" id="adminChatBody">'
            + '<p class="nx-chat-empty"><i class="fas fa-comment-dots"></i>Loading…</p></div>'
            + '<div class="nx-chat-composer">'
            + '<input type="file" id="adminChatFileInput" style="display:none;" accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.txt,.zip" onchange="handleAdminChatFile(this)" />'
            + '<button type="button" class="nx-attach-btn" id="adminChatAttachBtn" onclick="document.getElementById(&#39;adminChatFileInput&#39;).click()">'
            + '<i class="fas fa-paperclip"></i> Attach</button>'
            + '<input type="text" id="adminChatInput" autocomplete="off" placeholder="Reply to ' + esc(name) + '…"'
            + ' onkeydown="if (event.key === &#39;Enter&#39; && !event.shiftKey) { event.preventDefault(); sendAdminChatMessage(); }" />'
            + '<button type="button" class="nx-send-btn" id="adminChatSendBtn" onclick="sendAdminChatMessage()">'
            + '<i class="fas fa-paper-plane"></i> Send</button>'
            + '</div>';

        renderAdminChatList();
        await loadAdminThread();
        subscribeAdminThread(clientId);
    };

    async function loadAdminThread() {
        var body = byId('adminChatBody');
        var supabase = client();
        if (!body || !supabase || !state.adminActiveId) return;

        var res = await supabase.from('chat_messages')
            .select('*')
            .eq('client_id', state.adminActiveId)
            .order('created_at', { ascending: true })
            .limit(300);

        if (res.error) {
            body.innerHTML = isMissingSchema(res.error)
                ? schemaNoticeHtml()
                : '<p class="nx-chat-empty">Could not load this conversation. '
                    + esc(res.error.message || '') + '</p>';
            return;
        }

        state.adminMessages = res.data || [];
        body.innerHTML = messagesHtml(state.adminMessages, function (msg) {
            return msg.is_admin === true;   // in the admin view, admin rows are mine
        });
        scrollToBottom(body);
        markAdminMessagesRead();
    }

    function markAdminMessagesRead() {
        var supabase = client();
        if (!supabase || !state.adminActiveId) return;
        var clientId = state.adminActiveId;
        try {
            supabase.from('chat_messages')
                .update({ read_by_admin: true })
                .eq('client_id', clientId)
                .eq('is_admin', false)
                .eq('read_by_admin', false)
                .then(function () {
                    // The dot in the list is drawn from the cached thread rows, so
                    // clear it here rather than waiting for the next list refresh.
                    state.adminClients.forEach(function (t) {
                        if (t.id === clientId) t.unread = 0;
                    });
                    renderAdminChatList();
                })
                .catch(function () {});
        } catch (err) {
            console.warn('chat read-flag update skipped:', err && err.message);
        }
    }

    window.sendAdminChatMessage = async function () {
        var input = byId('adminChatInput');
        var text = input ? input.value.trim() : '';
        if (!text || state.adminSending || !state.adminActiveId) return;

        var supabase = client();
        var adminId = await adminUserId();
        if (!supabase || !adminId) {
            toast('Please sign in as an admin to reply.', 'error');
            return;
        }

        state.adminSending = true;
        setBusy('adminChatSendBtn', true,
            '<i class="fas fa-circle-notch fa-spin"></i>', '<i class="fas fa-paper-plane"></i> Send');
        try {
            var error = await insertChatRow({
                client_id: state.adminActiveId,
                sender_id: adminId,
                receiver_id: state.adminActiveId,
                is_admin: true,
                sender_role: 'admin',
                message: text,
                read_by_admin: true
            });
            if (error) throw error;

            if (input) input.value = '';
            await loadAdminThread();
            window.loadAdminLiveChats();
        } catch (err) {
            console.error('admin chat send failed:', err);
            toast('Reply not sent: ' + (err.message || err), 'error');
        } finally {
            state.adminSending = false;
            setBusy('adminChatSendBtn', false,
                '<i class="fas fa-circle-notch fa-spin"></i>', '<i class="fas fa-paper-plane"></i> Send');
        }
    };

    window.handleAdminChatFile = async function (input) {
        var file = input && input.files && input.files[0];
        var supabase = client();
        if (!file || !supabase || !state.adminActiveId) return;

        if (file.size > MAX_FILE_BYTES) {
            toast('"' + file.name + '" is larger than 10 MB. Please pick a smaller file.', 'error');
            input.value = '';
            return;
        }

        var adminId = await adminUserId();
        if (!adminId) {
            toast('Please sign in as an admin to send files.', 'error');
            input.value = '';
            return;
        }

        var note = byId('adminChatInput');
        var text = note ? note.value.trim() : '';
        setBusy('adminChatAttachBtn', true,
            '<i class="fas fa-circle-notch fa-spin"></i> Uploading', '<i class="fas fa-paperclip"></i> Attach');

        try {
            var uploaded = await uploadChatFile(file, state.adminActiveId);
            var error = await insertChatRow({
                client_id: state.adminActiveId,
                sender_id: adminId,
                receiver_id: state.adminActiveId,
                is_admin: true,
                sender_role: 'admin',
                message: text || '',
                file_url: uploaded.url,
                file_name: uploaded.name,
                file_type: uploaded.type,
                read_by_admin: true
            });
            if (error) throw error;

            if (note) note.value = '';
            await loadAdminThread();
            window.loadAdminLiveChats();
            toast('"' + uploaded.name + '" sent.', 'success');
        } catch (err) {
            console.error('admin chat upload failed:', err);
            toast('Upload failed: ' + (err.message || err), 'error');
        } finally {
            input.value = '';
            setBusy('adminChatAttachBtn', false,
                '<i class="fas fa-circle-notch fa-spin"></i> Uploading', '<i class="fas fa-paperclip"></i> Attach');
        }
    };

    // ------------------------------------------------------------
    // Admin realtime: one channel per open conversation.
    // ------------------------------------------------------------
    function unsubscribeAdminThread() {
        var supabase = client();
        if (state.adminChannel && supabase && typeof supabase.removeChannel === 'function') {
            try { supabase.removeChannel(state.adminChannel); } catch (err) {
                console.warn('admin chat realtime unsubscribe failed:', err && err.message);
            }
        }
        state.adminChannel = null;
    }

    function subscribeAdminThread(clientId) {
        var supabase = client();
        if (!supabase || !clientId) return;
        unsubscribeAdminThread();
        try {
            state.adminChannel = supabase
                .channel('admin-chat-' + clientId)
                .on('postgres_changes', {
                    event: 'INSERT',
                    schema: 'public',
                    table: 'chat_messages',
                    filter: 'client_id=eq.' + clientId
                }, function (payload) {
                    var row = payload && payload.new;
                    if (!row) return;
                    if (row.is_admin === true) return;          // our own reply is already rendered
                    if (state.adminActiveId === clientId) loadAdminThread();
                    window.loadAdminLiveChats();
                })
                .subscribe(function (status) {
                    if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
                        console.warn('admin chat realtime unavailable — use Refresh');
                    }
                });
        } catch (err) {
            console.warn('admin chat realtime subscribe failed:', err && err.message);
        }
    }

    // Called by switchTab('livechats') in js/admin.js.
    window.initAdminLiveChatsTab = function () {
        window.loadAdminLiveChats();
    };
})();



