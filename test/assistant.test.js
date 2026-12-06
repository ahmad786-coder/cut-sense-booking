const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

class Element {
  constructor(id = '') {
    this.id = id;
    this.value = '';
    this.disabled = false;
    this.children = [];
    this.listeners = {};
    this.style = {};
    this.textContent = '';
    this.className = '';
    this.scrollTop = 0;
    this.classList = {
      add: () => {},
      remove: () => {},
    };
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

test('(f) AI outage shows fallback and the booking form still submits', async () => {
  const ids = [
    'packages-grid',
    'single-services',
    'service-select',
    'date-input',
    'employee-select',
    'slots-grid',
    'booking-form',
    'form-error',
    'confirmation-box',
    'confirm-details',
    'book-another-btn',
    'name-input',
    'whatsapp-input',
    'chat-log',
    'chat-form',
    'chat-input',
    'chat-send',
  ];
  const elements = new Map(ids.map((id) => [id, new Element(id)]));
  const document = {
    getElementById: (id) => elements.get(id) || null,
    createElement: (tag) => new Element(tag),
  };
  const requests = [];
  let assistantRequests = 0;
  const fetch = async (url) => {
    requests.push(url);
    if (url.endsWith('/functions/v1/salon-assistant')) {
      assistantRequests += 1;
      if (assistantRequests === 1) throw new Error('simulated assistant outage');
      return {
        ok: false,
        json: async () => ({
          error: "You have reached today's assistant limit. Please use the booking form.",
        }),
      };
    }
    if (url.endsWith('/get_public_employees')) {
      return { ok: true, json: async () => [] };
    }
    if (url.endsWith('/get_public_slot_availability')) {
      return { ok: true, json: async () => [] };
    }
    if (url.endsWith('/create_public_booking')) {
      return { ok: true, json: async () => 'test-booking-id' };
    }
    throw new Error(`Unexpected request: ${url}`);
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
    fetch,
    URLSearchParams,
    Date,
    Set,
    String,
    Math,
  };
  const root = path.resolve(__dirname, '..');
  for (const script of ['app.js', 'assistant.js']) {
    vm.runInNewContext(
      fs.readFileSync(path.join(root, script), 'utf8'),
      context,
      { filename: script },
    );
  }

  await new Promise((resolve) => setTimeout(resolve, 0));
  const chatInput = elements.get('chat-input');
  chatInput.value = 'Can I book Gold?';
  await elements.get('chat-form').listeners.submit({ preventDefault() {} });

  const chatText = elements.get('chat-log').children
    .map((child) => child.textContent)
    .join('\n');
  assert.match(chatText, /AI assistant abhi unavailable hai/);
  assert.equal(elements.get('chat-send').disabled, false);

  chatInput.value = 'Can I try the assistant again?';
  await elements.get('chat-form').listeners.submit({ preventDefault() {} });
  assert.match(
    elements.get('chat-log').children.map((child) => child.textContent).join('\n'),
    /You have reached today's assistant limit/,
  );

  elements.get('service-select').value = 'Gold';
  elements.get('name-input').value = 'TEST — Delete Me';
  elements.get('whatsapp-input').value = '923000000001';
  // The form now disables today's elapsed slots, so pick a future date.
  const dateInput = elements.get('date-input');
  const future = new Date(Date.now() + 2 * 86400000);
  dateInput.value = `${future.getFullYear()}-${String(future.getMonth() + 1).padStart(2, '0')}-${String(future.getDate()).padStart(2, '0')}`;
  dateInput.listeners.change();
  await new Promise((resolve) => setTimeout(resolve, 0));
  const slot = elements.get('slots-grid').children.find(
    (button) => button.textContent === '9:00 AM',
  );
  assert.ok(slot, 'booking slot controls remain rendered');
  slot.click();
  await elements.get('booking-form').listeners.submit({ preventDefault() {} });

  assert.ok(requests.some((url) => url.endsWith('/create_public_booking')));
  assert.match(elements.get('confirm-details').textContent, /Gold/);
});
