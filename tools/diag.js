/* ============================================================
   tools/diag.js
   ------------------------------------------------------------
   Headless-Chrome diagnostic: loads a URL from the local static
   server, records every console message / exception / failed
   request and then dumps the DOM state we care about.

     node tools/diag.js <url> [waitMs]
   ============================================================ */

'use strict';

const { spawn } = require('child_process');
const os = require('os');
const path = require('path');
const fs = require('fs');

const CHROME = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
].find(function (p) { try { return fs.existsSync(p); } catch (e) { return false; } });

const URL_TO_TEST = process.argv[2] || 'http://127.0.0.1:5599/';
const WAIT_MS = Number(process.argv[3] || 9000);
// Optional CSS selector: clicked after the page settles, so the probe below
// reports the state the click produced (e.g. did the Sign In modal open?).
const CLICK_SELECTOR = (process.argv[4] || '').trim();
const PORT = 9333;

const PROBE = `(function () {
    function state(id) {
        var el = document.getElementById(id);
        if (!el) return 'MISSING';
        var cs = getComputedStyle(el);
        return 'display=' + cs.display + ' (inline:' + (el.style.display || '-') + ')';
    }
    function count(sel) { return document.querySelectorAll(sel).length; }
    function text(id) {
        var el = document.getElementById(id);
        return el ? String(el.textContent || '').trim().slice(0, 120) : 'MISSING';
    }
    return JSON.stringify({
        url: location.pathname + location.hash,
        htmlClass: document.documentElement.className,
        bodyRoute: document.body.getAttribute('data-route'),
        hasSupabaseClient: !!window.supabaseClient,
        supabaseError: window.supabaseConfigError || null,
        adminLoginModal: state('adminLoginModal'),
        adminPage: state('adminPage'),
        loginPage: state('loginPage'),
        adminNotice: state('adminLoginNotice'),
        projectsGridHtml: text('projectsGrid'),
        projectCards: count('#projectsGrid .project-card'),
        blogGridHtml: text('blogGrid'),
        blogCards: count('#blogGrid .blog-card'),
        heroVisible: state('home'),
        clientDetailPage: state('clientDetailPage'),
        clientSubnavTabs: count('.client-subnav button'),
        clientTabProfile: state('clientTabProfile'),
        clientTabChat: state('clientTabChat'),
        clientTabDeals: state('clientTabDeals'),
        chatMountChildren: count('#clientChatMount > *'),
        threadHomeChildren: count('#liveChatThreadHome > *'),
        guestRows: count('.crm-click-row'),
        guestModal: state('guestInquiryModal'),
        dealCards: count('#clientDealPayList .client-deal-card'),
        dealStats: count('#clientDealSummary .client-deal-stat')
    }, null, 2);
})()`;

function fetchJson(url) {
    return fetch(url).then(function (r) { return r.json(); });
}

function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

(async function main() {
    if (!CHROME) { console.error('No Chrome/Edge binary found.'); process.exit(1); }

    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'diag-profile-'));
    const chrome = spawn(CHROME, [
        '--headless=new',
        '--disable-gpu',
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-extensions',
        '--remote-debugging-port=' + PORT,
        '--user-data-dir=' + profile,
        'about:blank'
    ], { stdio: ['ignore', 'pipe', 'pipe'] });

    const cleanup = function () {
        try { chrome.kill(); } catch (e) { /* ignore */ }
        try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) { /* ignore */ }
    };
    process.on('exit', cleanup);

    let targets = null;
    for (let i = 0; i < 60; i++) {
        try {
            targets = await fetchJson('http://127.0.0.1:' + PORT + '/json/list');
            if (targets && targets.length) break;
        } catch (e) { /* not up yet */ }
        await sleep(250);
    }
    if (!targets || !targets.length) { console.error('Chrome debug endpoint never came up.'); cleanup(); process.exit(1); }

    const page = targets.find(function (t) { return t.type === 'page'; }) || targets[0];
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    const logs = [];
    let id = 0;
    const pending = new Map();

    ws.addEventListener('message', function (event) {
        const msg = JSON.parse(event.data);
        if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); return; }

        if (msg.method === 'Runtime.consoleAPICalled') {
            const args = (msg.params.args || []).map(function (a) {
                return a.value !== undefined ? String(a.value) : (a.description || a.type);
            }).join(' ');
            logs.push('[' + msg.params.type + '] ' + args);
        } else if (msg.method === 'Runtime.exceptionThrown') {
            const d = msg.params.exceptionDetails;
            logs.push('[exception] ' + ((d.exception && d.exception.description) || d.text));
        } else if (msg.method === 'Log.entryAdded') {
            const e = msg.params.entry;
            logs.push('[' + e.level + '/' + (e.source || '') + '] ' + e.text);
        } else if (msg.method === 'Network.loadingFailed') {
            logs.push('[network-failed] ' + msg.params.errorText + ' ' + (msg.params.type || ''));
        } else if (msg.method === 'Network.responseReceived') {
            const r = msg.params.response;
            if (r.status >= 400) logs.push('[http ' + r.status + '] ' + String(r.url).slice(0, 160));
        }
    });

    const send = function (method, params) {
        return new Promise(function (resolve) {
            const msgId = ++id;
            pending.set(msgId, resolve);
            ws.send(JSON.stringify({ id: msgId, method: method, params: params || {} }));
        });
    };

    await new Promise(function (resolve) { ws.addEventListener('open', resolve, { once: true }); });

    await send('Runtime.enable');
    await send('Log.enable');
    await send('Network.enable');
    await send('Page.enable');

    await send('Page.navigate', { url: URL_TO_TEST });
    await sleep(WAIT_MS);

    if (CLICK_SELECTOR) {
        const clickScript = '(function () {'
            + ' var el = document.querySelector(' + JSON.stringify(CLICK_SELECTOR) + ');'
            + ' if (!el) return "MISSING";'
            + ' if (typeof el.click === "function") { el.click(); } else {'
            + '   el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })); }'
            + ' return "clicked"; })()';
        const clicked = await send('Runtime.evaluate', { expression: clickScript, returnByValue: true });
        const value = clicked.result && clicked.result.result ? clicked.result.result.value : 'unknown';
        console.log('--- CLICK ' + CLICK_SELECTOR + ' -> ' + value + ' ---');
        await sleep(1500);
    }

    const probe = await send('Runtime.evaluate', { expression: PROBE, returnByValue: true, awaitPromise: true });

    console.log('=== ' + URL_TO_TEST + ' ===');
    console.log('--- DOM / STATE ---');
    console.log(probe.result && probe.result.result ? probe.result.result.value : JSON.stringify(probe));
    console.log('--- CONSOLE (' + logs.length + ' entries) ---');
    logs.forEach(function (l) { console.log(l); });

    ws.close();
    cleanup();
    process.exit(0);
})().catch(function (err) { console.error('diag failed:', err); process.exit(1); });
