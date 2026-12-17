// 3d: the public page renders the server's per-barber availability result.
//
// The server (get_public_booking_options) decides who is free for the full
// service duration. These tests pin the page's four cases:
//   3 free  -> every barber selectable, Any barber allowed,
//   2 free  -> the busy barber is not selectable for that slot,
//   1 free  -> that barber is forced and named ("Sirf X available hai"),
//   0 free  -> the slot is not offered and the next available barber is named.
// The page never recomputes availability itself; it only mirrors the RPC rows.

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

// 20:00 PKT on 3 Dec 2026 (15:00Z the same day).
const PKT_2000_3DEC = Date.UTC(2026, 11, 3, 15, 0, 0);
const BARBERS = [
  { id: 'barber-ali', name: 'Ali' },
  { id: 'barber-haider', name: 'Haider' },
  { id: 'barber-kashi', name: 'Kashi' },
];

function loadPage({ freeByTime = {}, next = null, policy = null }) {
  const nowRef = PKT_2000_3DEC;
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
      return { ok: true, json: async () => BARBERS };
    }
    if (url.endsWith('/get_booking_policy')) {
      if (!policy) throw new Error('No policy configured in this test');
      return { ok: true, json: async () => [policy] };
    }
    if (url.endsWith('/get_public_service_durations')) {
      return {
        ok: true,
        json: async () => [{ service_name: 'Hair Cutting', duration_minutes: 30 }],
      };
    }
    if (url.endsWith('/get_public_booking_options')) {
      const body = JSON.parse(options.body);
      return {
        ok: true,
        json: async () =>
          Array.from({ length: 32 }, (_, index) => {
            const minutes = 480 + index * 30;
            const hour = Math.floor(minutes / 60);
            const minute = minutes % 60;
            const time = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00`;
            const free = freeByTime[time] ?? {
              ids: BARBERS.map((b) => b.id),
              names: BARBERS.map((b) => b.name),
            };
            return {
              time,
              available: free.ids.length > 0,
              duration_minutes: 30,
              next_available_date: next ? next.date : body.p_date,
              next_available_time: next ? next.time : time,
              next_available_employee_name: next ? next.barber : 'Ali',
              free_employee_ids: free.ids,
              free_employee_names: free.names,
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
    getFullYear() {
      return pktParts(this.getTime()).year;
    }
    getMonth() {
      return pktParts(this.getTime()).month - 1;
    }
    getDate() {
      return pktParts(this.getTime()).day;
    }
    getHours() {
      return pktParts(this.getTime()).hour % 24;
    }
    getMinutes() {
      return pktParts(this.getTime()).minute;
    }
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
    async flush() {
      await new Promise((resolve) => setTimeout(resolve, 0));
    },
  };
}

async function pickFutureDate(page) {
  const dateInput = page.elements.get('date-input');
  dateInput.value = '2026-12-04';
  dateInput.listeners.change();
  await page.flush();
}

function slot(page, label) {
  const found = page.elements.get('slots-grid').children.find((b) => b.textContent === label);
  assert.ok(found, `slot ${label} rendered`);
  return found;
}

function barberOption(page, id) {
  return page.elements.get('employee-select').children.find((o) => o.value === id);
}

test('(a) three free barbers: every barber selectable and Any stays possible', async () => {
  const page = loadPage({});
  await page.flush();
  await pickFutureDate(page);

  slot(page, '9:00 AM').click();

  for (const barber of BARBERS) {
    assert.equal(barberOption(page, barber.id).disabled, false);
  }
  assert.equal(page.elements.get('employee-select').value, '');
  assert.doesNotMatch(page.elements.get('availability-note').textContent, /Sirf /);
});

test('(b) two free barbers: the busy barber is not selectable for that slot', async () => {
  const page = loadPage({
    freeByTime: {
      '09:00:00': { ids: ['barber-ali', 'barber-haider'], names: ['Ali', 'Haider'] },
    },
  });
  await page.flush();
  await pickFutureDate(page);

  slot(page, '9:00 AM').click();

  assert.equal(barberOption(page, 'barber-ali').disabled, false);
  assert.equal(barberOption(page, 'barber-haider').disabled, false);
  assert.equal(barberOption(page, 'barber-kashi').disabled, true);
});

test('(c) one free barber: he is forced and the note names him', async () => {
  const page = loadPage({
    freeByTime: {
      '09:00:00': { ids: ['barber-kashi'], names: ['Kashi'] },
    },
  });
  await page.flush();
  await pickFutureDate(page);

  slot(page, '9:00 AM').click();

  assert.equal(page.elements.get('employee-select').value, 'barber-kashi');
  assert.equal(barberOption(page, 'barber-ali').disabled, true);
  assert.match(
    page.elements.get('availability-note').textContent,
    /Sirf Kashi available hai/,
  );
});

test('(d) zero free barbers: the slot is disabled and the next barber is named', async () => {
  const page = loadPage({
    freeByTime: {
      '09:00:00': { ids: [], names: [] },
    },
    next: { date: '2026-12-05', time: '19:30:00', barber: 'Ali' },
  });
  await page.flush();
  await pickFutureDate(page);

  assert.equal(slot(page, '9:00 AM').disabled, true);
  assert.match(
    page.elements.get('availability-note').textContent,
    /Next available: 05 Dec 2026 7:30 PM, Ali\./,
  );
});

test('(e) Any barber sends a null employee id so the server keeps the pool', async () => {
  const page = loadPage({});
  await page.flush();
  await pickFutureDate(page);

  slot(page, '9:00 AM').click();
  page.elements.get('name-input').value = 'Any Barber Test';
  page.elements.get('whatsapp-input').value = '923000000001';
  await page.elements.get('booking-form').listeners.submit({ preventDefault() {} });

  const createRequest = page.requests.find((r) => r.url.endsWith('/create_public_booking'));
  assert.ok(createRequest, 'the page created the booking');
  assert.equal(createRequest.body.p_employee_id, null);
});

test('(f) pilot mode: the page shows the regulars-only note', async () => {
  const page = loadPage({
    policy: {
      shop_id: 'test-shop',
      bookings_enabled: true,
      booking_barber_ids: ['barber-ali'],
      bookings_per_hour: 1,
      pilot_mode: true,
      late_cancel_minutes: 10,
      hold_chair: true,
    },
  });
  await page.flush();
  await pickFutureDate(page);

  assert.match(
    page.elements.get('availability-note').textContent,
    /Pilot mode: booking link is for the owner's regulars only/,
  );
  assert.equal(page.elements.get('booking-form').classList.contains('hidden'), false);
});

test('(g) bookings disabled: the form is hidden and the note says closed', async () => {
  const page = loadPage({
    policy: {
      shop_id: 'test-shop',
      bookings_enabled: false,
      booking_barber_ids: [],
      bookings_per_hour: 1,
      pilot_mode: true,
      late_cancel_minutes: 10,
      hold_chair: true,
    },
  });
  await page.flush();
  await pickFutureDate(page);

  assert.equal(page.elements.get('booking-form').classList.contains('hidden'), true);
  assert.match(
    page.elements.get('availability-note').textContent,
    /Online booking is closed right now/,
  );
});
