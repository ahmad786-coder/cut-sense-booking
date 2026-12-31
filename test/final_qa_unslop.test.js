const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('(a) owner dashboard leave requests use real Supabase columns from_date / to_date', () => {
  const ownerApp = read('owner/app.js');
  assert.doesNotMatch(ownerApp, /lr\.start_date/);
  assert.doesNotMatch(ownerApp, /lr\.end_date/);
  assert.match(ownerApp, /lr\.from_date/);
  assert.match(ownerApp, /lr\.to_date/);
});

test('(b) concierge drawer starts inert and assistant.js toggles inert with aria-hidden', () => {
  const indexHtml = read('index.html');
  const assistantJs = read('assistant.js');
  assert.match(indexHtml, /id="concierge-drawer"[^>]*\binert\b/);
  assert.match(assistantJs, /removeAttribute\??\.\('inert'\)/);
  assert.match(assistantJs, /setAttribute\??\.\('inert',\s*''\)/);
});

test('(c) booking page removes sparkle glyph, uses Cinzel + Plus Jakarta Sans, and guards grid overflow', () => {
  const indexHtml = read('index.html');
  const stylesCss = read('styles.css');
  assert.doesNotMatch(indexHtml, /✦/);
  assert.match(indexHtml, /family=Cinzel/);
  assert.match(indexHtml, /family=Plus\+Jakarta\+Sans/);
  assert.match(stylesCss, /Cinzel/);
  assert.match(stylesCss, /Plus Jakarta Sans/);
  assert.match(stylesCss, /\.card[\s\S]*min-width:\s*0/);
});

test('(d) kiosk page allows viewport zoom and uses Cinzel + Plus Jakarta Sans', () => {
  const kioskHtml = read('kiosk.html');
  assert.doesNotMatch(kioskHtml, /user-scalable=no/i);
  assert.doesNotMatch(kioskHtml, /maximum-scale=1/i);
  assert.match(kioskHtml, /family=Cinzel/);
  assert.match(kioskHtml, /family=Plus\+Jakarta\+Sans/);
  assert.match(kioskHtml, /data-key="clear">Saaf<\/button>/);
  assert.match(kioskHtml, /data-key="back" aria-label="Backspace"><svg aria-hidden="true"/);
});

test('(e) TV queue page has main landmark, shop logo, brand fonts, and flat solid serving card', () => {
  const tvHtml = read('tv.html');
  assert.match(tvHtml, /<main[\s>]/);
  assert.match(tvHtml, /<\/main>/);
  assert.match(tvHtml, /src="logo_gold\.png"/);
  assert.match(tvHtml, /family=Cinzel/);
  assert.match(tvHtml, /family=Plus\+Jakarta\+Sans/);
  assert.doesNotMatch(tvHtml, /\.serving-card\s*\{[^}]*linear-gradient/i);
});

test('(f) owner dashboard login removes radial glow orb and button gradient', () => {
  const ownerCss = read('owner/owner.css');
  assert.doesNotMatch(ownerCss, /\.login-shell\s*\{[^}]*radial-gradient/i);
  assert.doesNotMatch(ownerCss, /\.btn-gold\s*\{[^}]*linear-gradient/i);
});
