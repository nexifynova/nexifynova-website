/* ============================================================
   tools/check-globals.js
   ------------------------------------------------------------
   Catches cross-file "already declared" crashes.

   index.html loads every page script as a CLASSIC script (no
   type="module"), so all of them share ONE global lexical
   scope. A `const`/`let`/`class` name used by two files is not a
   style issue — the second file fails to parse, and the browser
   silently skips the WHOLE file. That is exactly what took down
   /admin, the Projects/Blog grids and the Sign In buttons.

     node tools/check-globals.js      → exit 0 when clean

   ============================================================ */

'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');

// Same order the browser parses them in index.html (body scripts first,
// deferred head scripts afterwards — order only decides *which* file blows up).
const FILES = [
    'js/supabase-config.js',
    'js/site-settings.js',
    'js/main.js',
    'js/admin.js',
    'js/chat.js',
    'js/home-services.js',
    'js/social-proof.js',
    'js/password-reset.js',
    'js/theme.js',
    'js/router.js'
];

// Only block-scoped declarations collide. A repeated `var` or `function`
// is legal in a classic script and is not reported.
const DECLARATION = /^(?:const|let|class)\s+([A-Za-z_$][\w$]*)/;

function topLevelNames(file, source) {
    const names = [];
    source.split(/\r?\n/).forEach(function (line, index) {
        const match = line.match(DECLARATION);
        if (match) names.push({ name: match[1], file: file, line: index + 1 });
    });
    return names;
}

const sources = [];
const seen = new Map();
const clashes = [];
let firstParseFailure = null;

FILES.forEach(function (rel) {
    const full = path.join(ROOT, rel.split('/').join(path.sep));
    if (!fs.existsSync(full)) {
        console.warn('skip (missing): ' + rel);
        return;
    }

    const source = fs.readFileSync(full, 'utf8');
    sources.push('/* ==== ' + rel + ' ==== */\n' + source);

    // 1. Block-scoped name reused by an earlier file?
    topLevelNames(rel, source).forEach(function (entry) {
        const previous = seen.get(entry.name);
        if (previous) {
            clashes.push({ name: entry.name, first: previous, second: entry });
        } else {
            seen.set(entry.name, entry);
        }
    });

    // 2. Authoritative check: compile everything loaded so far. This is what
    //    the browser's parser does, so it also catches syntax errors that
    //    have nothing to do with duplicate names.
    if (!firstParseFailure) {
        try {
            new vm.Script(sources.join('\n;\n'), { filename: 'page-bundle.js' });
        } catch (err) {
            firstParseFailure = { file: rel, error: err };
        }
    }
});

console.log('checked ' + seen.size + ' top-level declarations across ' + FILES.length + ' page scripts');

if (clashes.length) {
    console.error('\nDUPLICATE BLOCK-SCOPED NAMES');
    clashes.forEach(function (c) {
        console.error('  ' + c.name);
        console.error('    first : ' + c.first.file + ':' + c.first.line);
        console.error('    again : ' + c.second.file + ':' + c.second.line);
    });
}

if (firstParseFailure) {
    console.error('\nPARSE FAILURE while loading ' + firstParseFailure.file
        + ' — this file (and every script after it) would be skipped in the browser:');
    console.error('  ' + firstParseFailure.error.message);
}

if (clashes.length || firstParseFailure) {
    console.error('\nFAIL — rename one side, or move the constant into its own namespace.');
    process.exit(1);
}

console.log('OK — no cross-file declaration clashes.');
