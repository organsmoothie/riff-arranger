#!/usr/bin/env bash
# "Is the app still working?" check for every pull request.
# Serves the repo on localhost, opens index.html in headless Chromium (Playwright), waits for the
# synthesised demo riffs to load, and fails if the page logs any console error or an uncaught error.
#
# Run from the repo root in Git Bash:  bash tools/dev/verify.sh
# One-time setup, from the repo root:  npm install --no-save playwright && npx playwright install chromium
#
# Exit codes: 0 = PASS, 1 = the app failed a check, 2 = Playwright or Chromium is not installed.
set -u
cd "$(dirname "$0")/../.." || exit 1

SETUP='Playwright or Chromium is not installed. From the repo root run: npm install --no-save playwright && npx playwright install chromium'

if ! command -v node >/dev/null 2>&1; then
  echo "verify: Node.js is not installed (needed to run the check). Install Node 18 or newer, then re-run."
  exit 2
fi

node - <<'JS'
const fs = require('fs');
const http = require('http');
const { spawnSync } = require('child_process');
const path = require('path');

const SETUP =
  'Playwright or Chromium is not installed. From the repo root run: npm install --no-save playwright && npx playwright install chromium';
const ROOT = process.cwd();
const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.webp': 'image/webp',
  '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.mp3': 'audio/mpeg', '.wav': 'audio/wav'
};

function startServer() {
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const file = path.join(ROOT, url === '/' ? 'index.html' : url);
    if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404).end('not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

/* Browsers do not say which file a syntax error is in, so ask node to parse each script on failure */
function syntaxErrors() {
  const dir = path.join(ROOT, 'js');
  return fs
    .readdirSync(dir)
    .filter(f => f.endsWith('.js'))
    .filter(f => spawnSync(process.execPath, ['--check', path.join(dir, f)]).status !== 0)
    .map(f => 'js/' + f);
}

async function run() {
  let chromium;
  try {
    ({ chromium } = require('playwright'));
  } catch (e) {
    console.log('verify: ' + SETUP);
    return 2;
  }

  const server = await startServer();
  const base = 'http://127.0.0.1:' + server.address().port + '/';
  let browser = null;
  const errors = [];
  try {
    try {
      browser = await chromium.launch();
    } catch (e) {
      if (/Executable doesn't exist|browserType\.launch/.test(String(e.message))) {
        console.log('verify: ' + SETUP);
        return 2;
      }
      throw e;
    }
    const context = await browser.newContext({ serviceWorkers: 'block' });
    const page = await context.newPage();
    page.on('console', m => {
      if (m.type() === 'error') errors.push(m.text());
    });
    page.on('pageerror', e => errors.push('Uncaught: ' + e.message));

    // Drive, the shared store, Google Fonts and sign-in are out of scope: answer them with empty
    // replies so the check stays offline and a refused key or sign-in is not counted as an app error.
    await page.route(
      u => !u.href.startsWith(base),
      route => {
        const type = route.request().resourceType();
        const isCss = type === 'stylesheet';
        const isJs = type === 'script';
        return route.fulfill({
          status: 200,
          contentType: isCss ? 'text/css' : isJs ? 'text/javascript' : 'application/json',
          body: isCss || isJs ? '' : '{"files":[]}'
        });
      }
    );
    await page.goto(base + 'index.html', { waitUntil: 'load' });
    const t0 = Date.now();
    let demos = 0;
    try {
      await page.waitForFunction(
        () =>
          typeof riffs !== 'undefined' &&
          typeof blocks !== 'undefined' &&
          [...riffs.values()].some(r => r.demo) &&
          blocks.length > 0,
        null,
        { timeout: 20000 }
      );
      demos = await page.evaluate(() => [...riffs.values()].filter(r => r.demo).length);
    } catch (e) {
      errors.push('Demo riffs did not load within 20 s (the app script may have failed to start)');
    }
    // give start-up code a moment to log anything it throws after the riffs load
    await page.waitForTimeout(1500);

    if (errors.length) {
      console.log('FAIL: the page logged ' + errors.length + ' error(s):');
      for (const msg of errors) console.log('  - ' + msg.split('\n')[0]);
      for (const bad of syntaxErrors()) console.log('  - Syntax error in ' + bad + ' (node --check)');
      return 1;
    }
    console.log(
      'PASS: ' + demos + ' demo riffs loaded in ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s, no console errors.'
    );
    return 0;
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.close();
    server.closeAllConnections();
  }
}

run().then(
  code => process.exit(code),
  e => {
    console.log('FAIL: the check crashed: ' + (e && e.message ? e.message : e));
    process.exit(1);
  }
);
JS
