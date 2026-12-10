/* ============================================================
   tools/static-server.js
   ------------------------------------------------------------
   Local stand-in for Vercel, used only for diagnostics:

     node tools/static-server.js [port]

   It serves the repository as static files and applies the same
   rewrites as vercel.json, so `/admin`, `/projects`, `/blog`, ...
   land on index.html exactly like they do in production.
   ============================================================ */

'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.argv[2] || 5599);

// Mirrors the rewrites in vercel.json.
const REWRITES = new Set([
    '/admin', '/reset-password',
    '/services', '/portfolio', '/projects', '/testimonials', '/blog', '/contact',
    '/home', '/showcase', '/solutions', '/work', '/case-studies',
    '/reviews', '/insights', '/articles', '/get-in-touch'
]);

const MIME = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.woff2': 'font/woff2'
};

function send(res, status, body, type) {
    res.writeHead(status, { 'Content-Type': type || 'text/plain; charset=utf-8' });
    res.end(body);
}

const server = http.createServer(function (req, res) {
    let pathname = decodeURIComponent((req.url || '/').split('?')[0]);
    if (pathname.length > 1) pathname = pathname.replace(/\/+$/, '');

    // The Vercel functions get a stub: site-settings.js falls back to Supabase.
    if (pathname.indexOf('/api/') === 0) {
        send(res, 404, JSON.stringify({ error: 'not available in the local test server' }),
            'application/json; charset=utf-8');
        return;
    }

    let filePath = REWRITES.has(pathname)
        ? path.join(ROOT, 'index.html')
        : path.join(ROOT, pathname === '/' ? 'index.html' : pathname);

    if (!filePath.startsWith(ROOT)) { send(res, 403, 'Forbidden'); return; }

    fs.readFile(filePath, function (err, data) {
        if (err) { send(res, 404, 'Not found: ' + pathname); return; }
        send(res, 200, data, MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream');
    });
});

server.listen(PORT, '127.0.0.1', function () {
    console.log('static server: http://127.0.0.1:' + PORT + '/');
});
