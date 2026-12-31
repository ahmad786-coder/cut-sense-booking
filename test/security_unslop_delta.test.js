const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('(a) #12 booking page applies Unicode NFC normalization on client name', () => {
  const appJs = read('app.js');
  assert.match(appJs, /\.normalize\('NFC'\)/);
});

test('(b) #15 tv.html and owner/app.js explicitly format times in Asia/Karachi', () => {
  const tvHtml = read('tv.html');
  const ownerApp = read('owner/app.js');
  assert.match(tvHtml, /timeZone:\s*'Asia\/Karachi'/);
  assert.match(ownerApp, /timeZone:\s*'Asia\/Karachi'/);
});

test('(c) unslop delta: tabular-nums and :active button squeeze present on web surfaces', () => {
  const styles = read('styles.css');
  const kiosk = read('kiosk.html');
  const ownerCss = read('owner/owner.css');
  assert.match(styles, /tabular-nums/);
  assert.match(styles, /scale\(0\.97\)/);
  assert.match(kiosk, /tabular-nums/);
  assert.match(kiosk, /scale\(0\.97\)/);
  assert.match(ownerCss, /tabular-nums/);
  assert.match(ownerCss, /scale\(0\.97\)/);
});

test('(d) unslop delta: em-dash copy removed from owner dashboard and tv offline banner', () => {
  const ownerHtml = read('owner/index.html');
  const ownerApp = read('owner/app.js');
  const tvHtml = read('tv.html');
  assert.doesNotMatch(ownerHtml, /—/);
  assert.doesNotMatch(ownerApp, /Item 92 — Toggle-First/);
  assert.doesNotMatch(tvHtml, /Offline — retrying/);
});
