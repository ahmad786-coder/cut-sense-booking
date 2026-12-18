// Item 43: Live TV queue page (tv.html) tests inside the booking repo.
// Verifies get_public_queue RPC contract, serving/waiting rendering, XSS escaping,
// voice announcement activation/graceful fallback, and offline handling.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function createTvEnvironment({ speechSupported = true, rows = [], failFetch = false } = {}) {
  const html = fs.readFileSync(path.resolve(__dirname, '..', 'tv.html'), 'utf8');
  const scriptMatch = html.match(/<script src="config\.js"><\/script>\s*<script>([\s\S]*?)<\/script>/);
  assert.ok(scriptMatch, 'tv.html inline script must exist');
  const script = scriptMatch[1];

  const makeEl = (id) => ({
    id,
    innerHTML: '',
    textContent: '',
    disabled: false,
    listeners: {},
    classes: new Set(),
    classList: {
      add(cls) { this._owner.classes.add(cls); },
      contains(cls) { return this._owner.classes.has(cls); },
    },
    addEventListener(type, fn) {
      this.listeners[type] = fn;
    },
  });

  const elements = {};
  for (const id of ['serving-grid', 'waiting-list', 'waiting-title', 'last-updated', 'tv-clock', 'sound-btn']) {
    const el = makeEl(id);
    el.classList._owner = el;
    elements[id] = el;
  }

  const spoken = [];
  const fetchCalls = [];
  const intervals = [];

  class FakeUtterance {
    constructor(text) {
      this.text = text;
      this.lang = '';
      this.rate = 1;
      this.voice = null;
    }
  }

  const windowObj = {
    CUT_SENSE_CONFIG: {
      supabaseUrl: 'https://example.supabase.co',
      supabaseAnonKey: 'anon-key',
      shopId: 'shop-uuid-1',
    },
    ...(speechSupported
      ? {
          speechSynthesis: {
            getVoices: () => [{ name: 'Google Urdu Female', lang: 'ur-PK' }],
            speak: (utter) => spoken.push(utter),
          },
        }
      : {}),
  };

  const context = vm.createContext({
    window: windowObj,
    document: {
      getElementById: (id) => elements[id],
    },
    SpeechSynthesisUtterance: speechSupported ? FakeUtterance : undefined,
    fetch: async (url, init) => {
      fetchCalls.push({ url, init });
      if (failFetch) {
        throw new Error('network error');
      }
      return {
        ok: true,
        json: async () => rows,
      };
    },
    setInterval: (fn, ms) => {
      intervals.push({ fn, ms });
      return intervals.length;
    },
    Date,
    Set,
    Array,
    JSON,
  });

  vm.runInContext(script, context);
  return { elements, spoken, fetchCalls, intervals };
}

test('tv.html fetches get_public_queue, caps 4 serving cards, escapes HTML, and lists waiting tokens', async () => {
  const rows = [
    { token_label: 'T-01', first_name: 'Bilal', service: 'Gold', chair_name: 'Ali', state: 'in_service' },
    { token_label: 'T-02', first_name: 'Hamza', service: 'Silver', chair_name: 'Zain', state: 'in_service' },
    { token_label: 'T-03', first_name: 'Usman', service: 'Diamond', chair_name: 'Kashi', state: 'in_service' },
    { token_label: 'T-04', first_name: '<script>xss</script>', service: 'Hair Cutting', chair_name: 'Ali', state: 'in_service' },
    { token_label: 'T-05', first_name: 'Extra', service: 'Facial', chair_name: 'Ali', state: 'in_service' },
    { token_label: 'T-06', first_name: 'Salman', service: 'Platinum', chair_name: 'Any Chair', state: 'waiting' },
  ];

  const env = createTvEnvironment({ speechSupported: true, rows });
  await new Promise((r) => setTimeout(r, 10));

  assert.equal(env.fetchCalls.length, 1);
  assert.equal(env.fetchCalls[0].url, 'https://example.supabase.co/rest/v1/rpc/get_public_queue');
  assert.deepEqual(JSON.parse(env.fetchCalls[0].init.body), { p_shop_id: 'shop-uuid-1' });

  // Capped at 4 serving cards and escaped XSS payload
  const servingCount = (env.elements['serving-grid'].innerHTML.match(/class="serving-card"/g) || []).length;
  assert.equal(servingCount, 4);
  assert.doesNotMatch(env.elements['serving-grid'].innerHTML, /<script>xss<\/script>/);
  assert.match(env.elements['serving-grid'].innerHTML, /&lt;script&gt;xss&lt;\/script&gt;/);

  // Waiting count + item rendered
  assert.match(env.elements['waiting-title'].textContent, /\(1\)/);
  assert.match(env.elements['waiting-list'].innerHTML, /T-06/);
  assert.match(env.elements['waiting-list'].innerHTML, /Salman/);
});

test('tv.html empty queue state renders clean placeholders', async () => {
  const env = createTvEnvironment({ speechSupported: false, rows: [] });
  await new Promise((r) => setTimeout(r, 10));

  assert.equal(env.elements['sound-btn'].disabled, true);
  assert.equal(env.elements['sound-btn'].textContent, 'Voice not supported');
  assert.match(env.elements['serving-grid'].innerHTML, /No chairs currently serving/);
  assert.match(env.elements['waiting-list'].innerHTML, /No one waiting/);
  assert.equal(env.elements['waiting-title'].textContent, 'Waiting • انتظار میں (0)');
});

test('tv.html voice announcement speaks once per token+chair when sound enabled and retries when offline', async () => {
  const rows = [
    { token_label: 'T-01', first_name: 'Bilal', service: 'Gold', chair_name: 'Ali', state: 'in_service' },
  ];
  const env = createTvEnvironment({ speechSupported: true, rows });
  await new Promise((r) => setTimeout(r, 10));

  assert.equal(env.spoken.length, 0);
  env.elements['sound-btn'].listeners.click();
  assert.equal(env.elements['sound-btn'].classList.contains('active'), true);
  // Prime utterance spoke; trigger a 15s refresh interval to announce serving token once
  const refreshInterval = env.intervals.find((i) => i.ms === 15000);
  assert.ok(refreshInterval, '15s refresh interval registered');
  await refreshInterval.fn();
  await refreshInterval.fn();

  const announced = env.spoken.filter((u) => u.text.includes('Token T-01'));
  assert.equal(announced.length, 1);

  const offlineEnv = createTvEnvironment({ failFetch: true });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(offlineEnv.elements['last-updated'].textContent, 'Offline — retrying...');
});
