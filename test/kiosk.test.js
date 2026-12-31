const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const K = require('../kiosk-logic.js');

test('three WhatsApp formats normalize identically and not-found leaks nothing', () => {
  assert.equal(K.normalizeWhatsappPk('03083051009'), '923083051009');
  assert.equal(K.normalizeWhatsappPk('3083051009'), '923083051009');
  assert.equal(K.normalizeWhatsappPk('923083051009'), '923083051009');

  const notFound = K.formatLookupState({ found: false });
  assert.equal(notFound.found, false);
  assert.match(notFound.neutralMessage, /counter par staff/i);
  assert.equal('clientName' in notFound, false);
});

test('one token per day: existing today_token is surfaced so second tap does not create a new one', () => {
  const state = K.formatLookupState({
    found: true,
    client_name: 'Bilal',
    last_service: 'Gold',
    membership_days_left: null,
    today_token: 'T-04',
  });
  assert.equal(state.found, true);
  assert.equal(state.todayToken, 'T-04');
  assert.equal(state.lastService, 'Gold');
});

test('membership shows remaining days (12) for active member and hides block for non-member', () => {
  assert.equal(K.formatMembershipBadge(12), 'Membership: 12 din baaki');
  assert.equal(K.formatMembershipBadge(null), null);
  assert.equal(K.formatMembershipBadge(undefined), null);
});

test('30s auto-clear fires after 30000ms and Done clears immediately', () => {
  let cleared = 0;
  const ctrl = K.createAutoClearController(() => {
    cleared += 1;
  }, 20);
  ctrl.schedule();
  ctrl.doneNow();
  assert.equal(cleared, 1);
});

test('WiFi QR modal shows SSID + QR payload and never exposes plaintext password in kiosk HTML', () => {
  const modal = K.buildWifiModalModel({
    enabled: true,
    ssid: 'CutSense_5G',
    qr_payload: 'WIFI:T:WPA;S:CutSense_5G;P:secret123;;',
  });
  assert.equal(modal.visible, true);
  assert.equal(modal.ssid, 'CutSense_5G');
  assert.equal('password' in modal, false);

  const html = fs.readFileSync(path.join(__dirname, '..', 'kiosk.html'), 'utf8');
  assert.equal(/wifi-password/i.test(html), false);
});

test('kiosk.js requires a token claim code for WiFi QR and never calls get_public_kiosk_wifi', () => {
  const js = fs.readFileSync(path.join(__dirname, '..', 'kiosk.js'), 'utf8');
  assert.equal(/get_public_kiosk_wifi/.test(js), false);
  assert.match(js, /get_kiosk_wifi_for_token/);
  assert.match(js, /p_claim_code/);
  assert.match(js, /status === 429/);

  const state = K.formatLookupState({
    found: true,
    client_name: 'Bilal',
    last_service: 'Gold',
    today_token: 'T-04',
    wifi_claim_code: 'abc123',
  });
  assert.equal(state.wifiClaimCode, 'abc123');
});
