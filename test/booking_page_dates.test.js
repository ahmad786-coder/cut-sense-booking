// Date/time correctness for the public booking page.
//
// (a) Pinning test for the 3 Dec 2026 bug: at 01:00 PKT the picker must show
//     the LOCAL date (2026-12-03), never the UTC date (2026-12-02).
// (b) Elapsed slots on today are disabled; a future date enables everything.
// (c) Submit-time guard rejects a past date without calling the RPC.
// (d) Submit-time guard rejects a today slot that elapsed while the page was open.
//
// The page runs inside a vm with a Date subclass whose local getters report
// Asia/Karachi wall-clock values, so the tests pin the timezone explicitly and
// do not depend on the machine's TZ.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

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

// 01:00 PKT on 3 Dec 2026 == 2026-12-02T20:00:00Z (yesterday in UTC).
const PKT_0100_3DEC = Date.UTC(2026, 11, 2, 20, 0, 0);
// 20:00 PKT on 3 Dec 2026 == 15:00Z the same day.
const PKT_2000_3DEC = Date.UTC(2026, 11, 3, 15, 0, 0);

function loadPage({ nowMs }) {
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
          { service_name: 'CutSense Special', duration_minutes: 45 },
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
    fetch,
    URLSearchParams,
    Date: PktDate,
    Set,
    String,
    Math,
  };

  const source = fs.readFileSync(path.resolve(__dirname, '..', 'app.js'), 'utf8');
  vm.runInNewContext(source, context, { filename: 'app.js' });

  return {
    elements,
    requests,
    context,
    setNow(ms) { nowRef = ms; },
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

function fillDetails(elements) {
  elements.get('service-select').value = 'Gold';
  elements.get('name-input').value = 'Date Guard Test';
  elements.get('whatsapp-input').value = '923000000099';
}

test('(a) picker uses the LOCAL date at 01:00 PKT, never the UTC date', async () => {
  const page = loadPage({ nowMs: PKT_0100_3DEC });
  await page.flush();

  const dateInput = page.elements.get('date-input');
  const utcDate = new page.context.Date().toISOString().split('T')[0];

  assert.equal(utcDate, '2026-12-02', 'UTC clock really is still 2 Dec at 01:00 PKT');
  assert.equal(dateInput.value, '2026-12-03');
  assert.equal(dateInput.min, '2026-12-03');
  assert.notEqual(dateInput.value, utcDate, 'the bug: value must not be the UTC date');
  assert.equal(dateInput.max, '2027-01-02');
  assert.equal(page.elements.get('date-label').textContent, '03 Dec 2026');
});

test('(b) elapsed slots today are disabled, future dates keep every slot enabled', async () => {
  const page = loadPage({ nowMs: PKT_2000_3DEC });
  await page.flush();

  // 20:00 PKT: every slot up to and including 8:00 PM has already started.
  assert.equal(slot(page.elements, '8:00 AM').disabled, true);
  assert.equal(slot(page.elements, '7:30 PM').disabled, true);
  assert.equal(slot(page.elements, '8:00 PM').disabled, true);
  assert.equal(slot(page.elements, '8:30 PM').disabled, false);
  assert.equal(slot(page.elements, '11:30 PM').disabled, false);

  const enabledToday = page.elements
    .get('slots-grid')
    .children.filter((b) => !b.disabled);
  assert.equal(enabledToday.length, 7, 'only 8:30 PM .. 11:30 PM remain today');

  const dateInput = page.elements.get('date-input');
  dateInput.value = '2026-12-04';
  dateInput.listeners.change();
  await page.flush();

  const allSlots = page.elements.get('slots-grid').children;
  assert.equal(allSlots.length, 32);
  assert.equal(allSlots.filter((b) => !b.disabled).length, 32);
  assert.equal(page.elements.get('date-label').textContent, '04 Dec 2026');
});

test('(c) submit guard blocks a past date and never calls create_public_booking', async () => {
  const page = loadPage({ nowMs: PKT_2000_3DEC });
  await page.flush();

  const dateInput = page.elements.get('date-input');
  dateInput.value = '2026-12-02';
  dateInput.listeners.change();
  await page.flush();

  slot(page.elements, '9:00 AM').click();
  fillDetails(page.elements);
  await page.elements.get('booking-form').listeners.submit({ preventDefault() {} });

  assert.match(page.elements.get('form-error').textContent, /Guzri hui tareekh/);
  assert.equal(page.elements.get('form-error').classList.contains('hidden'), false);
  assert.ok(
    !page.requests.some((r) => r.url.endsWith('/create_public_booking')),
    'the RPC must not be called for a past date',
  );
});

test('(d) submit guard blocks a today slot that elapsed after the page loaded', async () => {
  const page = loadPage({ nowMs: PKT_0100_3DEC });
  await page.flush();

  // At 01:00 every slot is still ahead, so 9:00 AM is selectable.
  const nineAm = slot(page.elements, '9:00 AM');
  assert.equal(nineAm.disabled, false);
  nineAm.click();
  fillDetails(page.elements);

  // The visitor leaves the page open until 20:00.
  page.setNow(PKT_2000_3DEC);
  await page.elements.get('booking-form').listeners.submit({ preventDefault() {} });

  assert.match(page.elements.get('form-error').textContent, /Guzri hui tareekh/);
  assert.ok(
    !page.requests.some((r) => r.url.endsWith('/create_public_booking')),
    'the RPC must not be called for an elapsed slot',
  );

  // Sanity: a future date still submits normally.
  const dateInput = page.elements.get('date-input');
  dateInput.value = '2026-12-04';
  dateInput.listeners.change();
  await page.flush();
  slot(page.elements, '9:00 AM').click();
  await page.elements.get('booking-form').listeners.submit({ preventDefault() {} });

  assert.ok(page.requests.some((r) => r.url.endsWith('/create_public_booking')));
  assert.match(page.elements.get('confirm-details').textContent, /04 Dec 2026/);
});

test('(e) page allows multiple services and sends every line to the server', async () => {
  const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /<select id="service-select" required multiple\b/);

  const page = loadPage({ nowMs: PKT_0100_3DEC });
  await page.flush();
  const serviceSelect = page.elements.get('service-select');
  serviceSelect.children.forEach((option) => { option.selected = false; });
  const services = ['Gold', 'Hair Cutting'];
  services.forEach((name) => {
    const option = serviceSelect.children.find((item) => item.value === name);
    assert.ok(option, `${name} option rendered`);
    option.selected = true;
  });
  serviceSelect.listeners.change();
  await page.flush();

  const optionsRequests = page.requests.filter(
    (request) => request.url.endsWith('/get_public_booking_options'),
  );
  const optionsRequest = optionsRequests[optionsRequests.length - 1];
  assert.deepEqual(optionsRequest.body.p_services, services);
  assert.match(page.elements.get('availability-note').textContent, /75 min/);
  assert.match(serviceSelect.children.find((option) => option.value === 'Gold').textContent, /60 min/);
  assert.match(serviceSelect.children.find((option) => option.value === 'Hair Cutting').textContent, /30 min/);

  slot(page.elements, '9:00 AM').click();
  page.elements.get('name-input').value = 'Multiple Service Test';
  page.elements.get('whatsapp-input').value = '923000000099';
  await page.elements.get('booking-form').listeners.submit({ preventDefault() {} });

  const createRequest = page.requests.find(
    (request) => request.url.endsWith('/create_public_booking_multi'),
  );
  assert.ok(createRequest, 'multiple selections use the multi-service RPC');
  assert.deepEqual(createRequest.body.p_services, services);
  assert.match(page.elements.get('confirm-details').textContent, /Gold \+ Hair Cutting/);
});
