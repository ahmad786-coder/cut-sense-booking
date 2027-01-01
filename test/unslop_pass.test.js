const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('(a) booking web removes Quick Book with AI, sparkle glyph, Inter, radial glow, and em dashes', () => {
  const files = [
    'index.html',
    'styles.css',
    'app.js',
    'assistant.js',
    'kiosk.html',
    'kiosk.js',
    'tv.html',
    'owner/index.html',
    'owner/owner.css',
    'owner/app.js',
    'privacy.html',
    'terms.html',
  ];
  for (const rel of files) {
    const text = read(rel);
    assert.doesNotMatch(text, /Quick Book with AI/i, `${rel} still contains Quick Book with AI`);
    assert.doesNotMatch(text, /✦|✨/, `${rel} still contains sparkle icon`);
    assert.doesNotMatch(text, /'Inter'|\"Inter\"/, `${rel} still references Inter font`);
    assert.doesNotMatch(text, /radial-gradient/i, `${rel} still contains radial-gradient glow`);
    assert.doesNotMatch(text, /backdrop-filter/i, `${rel} still contains glass backdrop-filter`);
    assert.doesNotMatch(text, /—/, `${rel} still contains em dash`);
  }
});

test('(b) checkered floor signature, card hierarchy, and slogan are present', () => {
  assert.match(read('styles.css'), /\.checker-rule\s*\{[\s\S]*conic-gradient/);
  assert.match(read('styles.css'), /\.card-catalog\s*\{/);
  assert.match(read('styles.css'), /\.card-primary\s*\{[\s\S]*border-top:\s*2px solid var\(--gold\)/);
  assert.match(read('index.html'), /GOOD HAIR GOOD MOOD/);
  assert.match(read('kiosk.html'), /class="checker-rule"/);
  assert.match(read('tv.html'), /class="checker-rule"/);
  assert.match(read('owner/index.html'), /checker-rule/);
});

test('(c) Privacy and Terms pages exist and are linked from booking, kiosk, and owner dashboard', () => {
  assert.ok(fs.existsSync(path.join(root, 'privacy.html')));
  assert.ok(fs.existsSync(path.join(root, 'terms.html')));
  for (const rel of ['index.html', 'kiosk.html', 'owner/index.html']) {
    const text = read(rel);
    assert.match(text, /privacy\.html/, `${rel} missing Privacy link`);
    assert.match(text, /terms\.html/, `${rel} missing Terms link`);
  }
});

test('(d) booking page formats package prices with thousands separators (Rs 1,499)', () => {
  const appJs = read('app.js');
  assert.match(appJs, /toLocaleString\('en-US'\)/);
});
