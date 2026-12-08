// Remember-me on the public booking page.
//
// (a) a successful booking saves name + WhatsApp to localStorage; a failed
//     attempt saves nothing.
// (b) on load with saved data the form pre-fills both fields and shows the
//     "Welcome back, <name> — Not you? Change" line.
// (c) "Not you? Change" clears localStorage and empties both fields.
// (d) without saved data the form asks for name + WhatsApp exactly as today.
// (e) a booking submitted with pre-filled values still goes through the normal
//     submit path, and a corrected value overwrites the saved one.
//
// The page runs inside a vm with a fake localStorage and a Date subclass whose
// local getters report Asia/Karachi wall-clock values, so the tests pin the
// timezone and never touch a real browser store.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const STORAGE_KEY = 'cutsense_client';

class Element {
  constructor(id = '') {
    this.id = id;
    this._value = '';
    this.disabled = false;
    this.children = [];
    this.listeners = {};
    this.style = {};
    this.textContent = '';
    this.className = '';
    this.scrollTop = 0;
    const classes = new Set();
    this.classList = {
      add: (name) => classes.add(name),
      remove: (name) => classes.delete(name),
      contains: (name) => classes.has(name),
    };
  }

  get value() {
    if (this.id === 'service-select') {
      return this.children.find((child) => child.selected)?.value || this._value;
    }
    return this._value;
  }

  set value(value) {
    this._value = value;
    if (this.id === 'service-select') {
      this.children.forEach((child) => {
        child.selected = child.value === value;
      });
    }
  }

  set innerHTML(value) {
    this.children = [];
    this._innerHTML = value;
  }

  get innerHTML() {
    return this._innerHTML || '';
  }

  get options() {
    return this.children;
  }

  addEventListener(type, listener) {
    this.listeners[type] = listener;
  }

  appendChild(child) {
    this.children.push(child);
    return child;
  }

  querySelectorAll(selector) {
    return selector === '.slot-btn'
      ? this.children.filter((child) => child.className === 'slot-btn')
      : [];
  }

  click() {
    if (!this.disabled) this.listeners.click?.();
  }

  reset() {}
}

function memoryStorage(seed) {
  const map = new Map(seed ? Object.entries(seed) : []);
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)); },
    removeItem: (key) => { map.delete(key); },
    dump: () => Object.fromEntries(map),
  };
}

const PKT = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Karachi',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

function pktParts(ms) {
  const parts = {};
  for (const part of PKT.formatToParts(new Date(ms))) {
    if (part.type !== 'literal') parts[part.type] = Number(part.value);
  }
  return parts;
}

// 01:00 PKT on 3 Dec 2026: today is 2026-12-03 and every slot is still ahead.
const PKT_0100_3DEC = Date.UTC(2026, 11, 2, 20, 0, 0);

function loadPage({ nowMs, storage }) {
  let nowRef = nowMs;
  const ids = [
    'packages-grid',
    'single-services',
    'service-select',
    'date-input',
    'date-label',
    'employee-select',
    'slots-grid',
    'availability-note',
    'booking-form',
    'form-error',
    'confirmation-box',
    'confirm-details',
    'book-another-btn',
    'name-input',
    'whatsapp-input',
    'remember-line',
    'remember-greeting',
    'forget-client',
  ];
  const elements = new Map(ids.map((id) => [id, new Element(id)]));
  const document = {
    getElementById: (id) => elements.get(id) || null,
    createElement: (tag) => new Element(tag),
  };

  const requests = [];
  const fetch = async (url, options) => {
    requests.push({ url, body: options && options.body ? JSON.parse(options.body) : null });
    if (url.endsWith('/get_public_employees')) {
      return { ok: true, json: async () => [] };
    }
    if (url.endsWith('/get_public_service_durations')) {
      return {
        ok: true,
        json: async () => [
          { service_name: 'Gold', duration_minutes: 60 },
          { service_name: 'Hair Cutting', duration_minutes: 30 },
        ],
      };
    }
    if (url.endsWith('/get_public_booking_options')) {
      const body = JSON.parse(options.body);
      return {
        ok: true,
        json: async () => Array.from({ length: 32 }, (_, index) => {
          const minutes = 480 + index * 30;
          const hour = Math.floor(minutes / 60);
          const minute = minutes % 60;
          return {
            time: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00`,
            available: true,
            duration_minutes: body.p_services.length === 2 ? 75 : 60,
            next_available_date: body.p_date,
            next_available_time: '08:00:00',
          };
        }),
      };
    }
    if (
      url.endsWith('/create_public_booking') ||
      url.endsWith('/create_public_booking_multi')
    ) {
      return { ok: true, json: async () => 'abcdef12-3456-7890-abcd-ef1234567890' };
    }
    throw new Error(`Unexpected request: ${url}`);
  };

  class PktDate extends Date {
    constructor(...args) {
      if (args.length === 0) super(nowRef);
      else super(...args);
    }
    getFullYear() { return pktParts(this.getTime()).year; }
    getMonth() { return pktParts(this.getTime()).month - 1; }
    getDate() { return pktParts(this.getTime()).day; }
    getHours() { return pktParts(this.getTime()).hour % 24; }
    getMinutes() { return pktParts(this.getTime()).minute; }
  }

  const store = storage || memoryStorage();
  const context = {
    document,
    window: {
      CUT_SENSE_CONFIG: {
        supabaseUrl: 'https://example.supabase.co',
        supabaseAnonKey: 'public-test-key',
        shopId: 'test-shop',
      },
      location: { search: '' },
    },
    localStorage: store,
    fetch,
    URLSearchParams,
    Date: PktDate,
    Set,
    String,
    JSON,
    Math,
  };

  const source = fs.readFileSync(path.resolve(__dirname, '..', 'app.js'), 'utf8');
  vm.runInNewContext(source, context, { filename: 'app.js' });

  return {
    elements,
    requests,
    storage: store,
    async flush() {
      await new Promise((resolve) => setTimeout(resolve, 0));
    },
  };
}

function slot(elements, label) {
  const found = elements.get('slots-grid').children.find((b) => b.textContent === label);
  assert.ok(found, `slot ${label} rendered`);
  return found;
}

async function submitOnce(page, { name, whatsapp, service = 'Gold' }) {
  page.elements.get('service-select').value = service;
  page.elements.get('name-input').value = name;
  page.elements.get('whatsapp-input').value = whatsapp;
  await page.elements.get('booking-form').listeners.submit({ preventDefault() {} });
}

test('(a) a successful booking saves name + WhatsApp; a failed attempt saves nothing', async () => {
  const page = loadPage({ nowMs: PKT_0100_3DEC });
  await page.flush();
  slot(page.elements, '9:00 AM').click();

  // Failed attempt: the local guard rejects a malformed number before the RPC.
  await submitOnce(page, { name: 'Remember Test', whatsapp: '12345' });
  assert.match(page.elements.get('form-error').textContent, /valid Pakistani WhatsApp/);
  assert.ok(!page.storage.dump()[STORAGE_KEY], 'a failed attempt must not save anything');
  assert.ok(
    !page.requests.some((r) => r.url.endsWith('/create_public_booking')),
    'the malformed attempt never reached the RPC',
  );

  // Successful attempt saves both fields.
  await submitOnce(page, { name: 'Remember Test', whatsapp: '923000000099' });
  assert.match(page.elements.get('confirm-details').textContent, /Ref: abcdef12/);
  const saved = JSON.parse(page.storage.getItem(STORAGE_KEY));
  assert.deepEqual(saved, { name: 'Remember Test', whatsapp: '923000000099' });
});

test('(b) saved data pre-fills both fields and shows the Welcome back line on load', async () => {
  const storage = memoryStorage({
    [STORAGE_KEY]: JSON.stringify({ name: 'Ahmad Test', whatsapp: '923000000001' }),
  });
  const page = loadPage({ nowMs: PKT_0100_3DEC, storage });
  await page.flush();

  assert.equal(page.elements.get('name-input').value, 'Ahmad Test');
  assert.equal(page.elements.get('whatsapp-input').value, '923000000001');
  assert.equal(page.elements.get('remember-line').classList.contains('hidden'), false);
  assert.equal(page.elements.get('remember-greeting').textContent, 'Ahmad Test');

  const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /id="remember-line"/);
  assert.match(html, /Not you\? Change/);
});

test('(c) "Not you? Change" clears storage and empties both fields', async () => {
  const storage = memoryStorage({
    [STORAGE_KEY]: JSON.stringify({ name: 'Ahmad Test', whatsapp: '923000000001' }),
  });
  const page = loadPage({ nowMs: PKT_0100_3DEC, storage });
  await page.flush();

  page.elements.get('forget-client').click();

  assert.equal(page.storage.getItem(STORAGE_KEY), null);
  assert.equal(page.elements.get('name-input').value, '');
  assert.equal(page.elements.get('whatsapp-input').value, '');
  assert.equal(page.elements.get('remember-line').classList.contains('hidden'), true);

  // A fresh load no longer pre-fills (a different person can book).
  const next = loadPage({ nowMs: PKT_0100_3DEC, storage });
  await next.flush();
  assert.equal(next.elements.get('name-input').value, '');
  assert.equal(next.elements.get('whatsapp-input').value, '');
  assert.equal(next.elements.get('remember-line').classList.contains('hidden'), true);
});

test('(d) without saved data the form asks for name + WhatsApp as today', async () => {
  const page = loadPage({ nowMs: PKT_0100_3DEC });
  await page.flush();

  assert.equal(page.elements.get('name-input').value, '');
  assert.equal(page.elements.get('whatsapp-input').value, '');
  assert.equal(page.elements.get('remember-line').classList.contains('hidden'), true);

  const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /id="name-input"[^>]*required/);
  assert.match(html, /id="whatsapp-input"[^>]*required/);
});

test('(e) pre-filled values still use the normal submit path and corrections overwrite', async () => {
  const storage = memoryStorage({
    [STORAGE_KEY]: JSON.stringify({ name: 'Ahmad Test', whatsapp: '923000000001' }),
  });
  const page = loadPage({ nowMs: PKT_0100_3DEC, storage });
  await page.flush();
  slot(page.elements, '9:00 AM').click();
  page.elements.get('service-select').value = 'Gold';

  // Submitted exactly as pre-filled: the RPC gets the remembered data.
  await page.elements.get('booking-form').listeners.submit({ preventDefault() {} });
  const created = page.requests.find((r) => r.url.endsWith('/create_public_booking'));
  assert.ok(created, 'the booking still goes through the normal RPC');
  assert.equal(created.body.p_name, 'Ahmad Test');
  assert.equal(created.body.p_whatsapp, '923000000001');
  assert.match(page.elements.get('confirm-details').textContent, /Ref: abcdef12/);

  // "Book Another" keeps the remembered data filled in.
  page.elements.get('book-another-btn').click();
  await page.flush();
  assert.equal(page.elements.get('name-input').value, 'Ahmad Test');
  assert.equal(page.elements.get('whatsapp-input').value, '923000000001');

  // A corrected value overwrites the saved copy on the next success.
  page.elements.get('service-select').value = 'Hair Cutting';
  await page.flush();
  slot(page.elements, '10:00 AM').click();
  await submitOnce(page, { name: 'Corrected Name', whatsapp: '923000000123', service: 'Hair Cutting' });
  const saved = JSON.parse(page.storage.getItem(STORAGE_KEY));
  assert.deepEqual(saved, { name: 'Corrected Name', whatsapp: '923000000123' });
});
