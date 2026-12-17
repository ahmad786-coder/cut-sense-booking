// Item 95: the customer WiFi QR is shop-only. The public booking page and the
// public TV page are static pages served without owner auth, so neither may
// contain a WiFi payload, SSID/password fields, or a WiFi QR renderer.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const publicPages = ['index.html', 'app.js', 'tv.html', 'assistant.js', 'config.js'];

test('public booking/TV pages contain no WiFi QR payload or WiFi settings', () => {
  for (const file of publicPages) {
    const source = fs.readFileSync(path.join(root, file), 'utf8');
    assert.doesNotMatch(source, /WIFI:/, `${file} must not contain a WIFI: QR payload`);
    assert.doesNotMatch(source, /wifi_settings|wifi_qr|wifi-optin|wifiSettings/i, `${file} must not reference WiFi settings`);
  }
});
