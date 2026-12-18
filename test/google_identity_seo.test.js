const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');

test('booking page has Google search title, Rahim Yar Khan services description, and Open Graph tags', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(html, /<title>Cut Sense Salon — Rahim Yar Khan \| Online Booking<\/title>/);
  assert.match(html, /<meta[^>]+name="description"[^>]+Rahim Yar Khan/);
  assert.match(html, /<meta[^>]+name="description"[^>]+Hair Cutting/);
  assert.match(html, /<meta[^>]+property="og:title"[^>]+Cut Sense Salon — Rahim Yar Khan \| Online Booking/);
  assert.match(html, /<meta[^>]+property="og:description"/);
  assert.match(html, /<meta[^>]+property="og:image"[^>]+logo_gold\.png/);
});

test('config.js provides single source of truth salon info used by booking page and owner dashboard', () => {
  const cfgSrc = fs.readFileSync(path.join(root, 'config.js'), 'utf8');
  const sandbox = { window: {} };
  vm.runInNewContext(cfgSrc, sandbox);
  const salon = sandbox.window.CUT_SENSE_CONFIG.salon;

  assert.equal(salon.name, 'Cut Sense Salon');
  assert.equal(salon.phoneDisplay, '0308-3051009');
  assert.equal(salon.hours, '8:00 AM – 12:00 AM Daily');
  assert.match(salon.address, /Shahnawaz Colony.*Foji Chowk.*Rahim Yar Khan/);

  const bookingApp = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  const ownerApp = fs.readFileSync(path.join(root, 'owner', 'app.js'), 'utf8');
  assert.match(bookingApp, /cfg\.salon/);
  assert.match(ownerApp, /cfg\.salon/);
});
