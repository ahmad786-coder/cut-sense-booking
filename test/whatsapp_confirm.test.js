// Item 94: free-route WhatsApp confirmation + opt-in on the public booking page.
//
// (a) Confirmation shows a "WhatsApp par confirm karein" wa.me link to the shop
//     with the client name, ref, service, barber, date/time and 10-minute rule.
// (b) The opt-in checkbox posts consent only when ticked; unticked sends none.
// (c) The button is hidden again on "Book Another".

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
    this.checked = false;
    this.href = '';
    this.attributes = {};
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

  removeAttribute(name) {
    this.attributes[name] = '';
    if (name === 'href') this.href = '';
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

const PKT_0100_3DEC = Date.UTC(2026, 11, 2, 20, 0, 0);

function loadPage({ nowMs }) {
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
    'confirm-whatsapp-btn',
    'book-another-btn',
    'name-input',
    'whatsapp-input',
    'whatsapp-optin',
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
      return {
        ok: true,
        json: async () => [{ id: 'emp-1', name: 'Zain' }],
      };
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
            duration_minutes: 60,
            next_available_date: body.p_date,
            next_available_time: '08:00:00',
            free_employee_ids: ['emp-1'],
            free_employee_names: ['Zain'],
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
    if (url.endsWith('/set_public_whatsapp_consent')) {
      return { ok: true, json: async () => true };
    }
    throw new Error(`Unexpected request: ${url}`);
  };

  class PktDate extends Date {
    constructor(...args) {
      if (args.length === 0) super(nowMs);
      else super(...args);
    }
    getFullYear() { return pktParts(this.getTime()).year; }
    getMonth() { return pktParts(this.getTime()).month - 1; }
    getDate() { return pktParts(this.getTime()).day; }
    getHours() { return pktParts(this.getTime()).hour % 24; }
    getMinutes() { return pktParts(this.getTime()).minute; }
  }

  const store = {
    getItem: () => null,
    setItem: () => {},
    removeItem: () => {},
  };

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
    encodeURIComponent,
  };

  const source = fs.readFileSync(path.resolve(__dirname, '..', 'app.js'), 'utf8');
  vm.runInNewContext(source, context, { filename: 'app.js' });

  return {
    elements,
    requests,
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

async function submitBooking(page) {
  page.elements.get('service-select').value = 'Gold';
  page.elements.get('name-input').value = 'Ali Raza';
  page.elements.get('whatsapp-input').value = '0308-3051009';
  await page.elements.get('booking-form').listeners.submit({ preventDefault() {} });
}

test('(a) confirmation button links to shop WhatsApp with all booking details', async () => {
  const page = loadPage({ nowMs: PKT_0100_3DEC });
  await page.flush();
  slot(page.elements, '9:00 AM').click();
  await submitBooking(page);

  const btn = page.elements.get('confirm-whatsapp-btn');
  assert.equal(btn.classList.contains('hidden'), false, 'button is visible');
  assert.ok(btn.href.startsWith('https://wa.me/923083051009?text='));
  const text = decodeURIComponent(btn.href.split('?text=')[1]);
  assert.match(text, /Ali Raza/);
  assert.match(text, /Cut Sense Salon/);
  assert.match(text, /Ref: abcdef12/);
  assert.match(text, /Service: Gold/);
  assert.match(text, /Barber: Zain/);
  assert.match(text, /Date: /);
  assert.match(text, /Time: 09:00/);
  assert.match(text, /10 minute pehle/);
  assert.match(text, /10 minute late/);

  const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /WhatsApp par confirm karein/);
  assert.match(html, /Deals aur offers WhatsApp par bhejein/);
});

test('(b) ticked opt-in posts consent with the normalized number', async () => {
  const page = loadPage({ nowMs: PKT_0100_3DEC });
  await page.flush();
  slot(page.elements, '9:00 AM').click();
  page.elements.get('whatsapp-optin').checked = true;
  await submitBooking(page);

  const consent = page.requests.find((r) => r.url.endsWith('/set_public_whatsapp_consent'));
  assert.ok(consent, 'consent RPC called');
  assert.deepEqual(consent.body, {
    p_shop_id: 'test-shop',
    p_whatsapp: '923083051009',
    p_opt_in: true,
  });
});

test('(c) unticked opt-in sends no consent, and Book Another hides the button', async () => {
  const page = loadPage({ nowMs: PKT_0100_3DEC });
  await page.flush();
  slot(page.elements, '9:00 AM').click();
  page.elements.get('whatsapp-optin').checked = false;
  await submitBooking(page);

  assert.ok(
    !page.requests.some((r) => r.url.endsWith('/set_public_whatsapp_consent')),
    'no consent RPC when unchecked',
  );

  page.elements.get('book-another-btn').click();
  await page.flush();
  const btn = page.elements.get('confirm-whatsapp-btn');
  assert.equal(btn.classList.contains('hidden'), true);
  assert.equal(btn.href, '');
});
