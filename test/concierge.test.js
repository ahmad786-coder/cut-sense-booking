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
    this.dataset = {};
    this.attributes = {};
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

  get innerHTML() { return this._innerHTML || ''; }
  get options() { return this.children; }

  addEventListener(type, listener) { this.listeners[type] = listener; }
  appendChild(child) { this.children.push(child); return child; }
  setAttribute(name, value) { this.attributes[name] = String(value); }

  querySelectorAll(selector) {
    if (selector === '.btn-slot') return this.children.filter((child) => child.className.includes('btn-slot'));
    if (selector === '[data-message]') return this.children.filter((child) => Boolean(child.dataset.message));
    return [];
  }

  click() {
    if (!this.disabled) this.listeners.click?.();
  }

  scrollIntoView() { this.scrolledIntoView = true; }
  reset() {}
}

function loadConciergePage({ reply = 'Assalam-o-Alaikum!' } = {}) {
  const ids = [
    'packages-grid', 'single-services', 'service-select', 'date-input', 'date-label',
    'employee-select', 'slots-grid', 'availability-note', 'booking-form', 'form-error', 'confirmation-box',
    'confirm-details', 'book-another-btn', 'name-input', 'whatsapp-input', 'submit-btn',
    'chat-log', 'chat-form', 'chat-input', 'chat-send', 'concierge-button',
    'concierge-drawer', 'concierge-backdrop', 'concierge-close', 'hero-ai-link',
    'quick-actions', 'booking-section',
  ];
  const elements = new Map(ids.map((id) => [id, new Element(id)]));
  const quickActions = elements.get('quick-actions');
  [
    'Aaj sham 7 baje haircut mil jayega?',
    'Groom / Facial packages ke rates kya hain?',
    'Kaun sa barber abhi free hai?',
  ].forEach((text) => {
    const chip = new Element('quick-chip');
    chip.className = 'btn btn-pill quick-chip-layout';
    chip.textContent = text;
    chip.dataset.message = text;
    quickActions.appendChild(chip);
  });
  const document = {
    getElementById: (id) => elements.get(id) || null,
    createElement: (tag) => new Element(tag),
  };
  const windowListeners = {};
  class CustomEvent {
    constructor(type, options) {
      this.type = type;
      this.detail = options?.detail;
    }
  }
  const window = {
    CUT_SENSE_CONFIG: {
      supabaseUrl: 'https://example.supabase.co',
      supabaseAnonKey: 'public-test-key',
      shopId: 'test-shop',
    },
    location: { search: '' },
    addEventListener(type, listener) { windowListeners[type] = listener; },
    dispatchEvent(event) { windowListeners[event.type]?.({ detail: event.detail }); },
  };
  const requests = [];
  const fetch = async (url, options) => {
    requests.push(url);
    if (url.endsWith('/functions/v1/salon-assistant')) {
      return { ok: true, json: async () => ({ reply }) };
    }
    if (url.endsWith('/get_public_employees')) {
      return { ok: true, json: async () => [{ id: 'barber-1', name: 'Ali' }] };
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
            duration_minutes: 60,
            next_available_date: body.p_date,
            next_available_time: '08:00:00',
          };
        }),
      };
    }
    throw new Error(`Unexpected request: ${url}`);
  };
  const context = {
    document,
    window,
    fetch,
    CustomEvent,
    URLSearchParams,
    Date,
    Set,
    String,
    Math,
  };
  const root = path.resolve(__dirname, '..');
  vm.runInNewContext(fs.readFileSync(path.join(root, 'app.js'), 'utf8'), context, { filename: 'app.js' });
  vm.runInNewContext(fs.readFileSync(path.join(root, 'assistant.js'), 'utf8'), context, { filename: 'assistant.js' });
  return {
    elements,
    requests,
    async flush() { await new Promise((resolve) => setTimeout(resolve, 0)); },
  };
}

test('(a) floating concierge button renders bottom-right and opens the drawer', () => {
  const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
  const css = fs.readFileSync(path.resolve(__dirname, '..', 'styles.css'), 'utf8');
  assert.match(html, /id="concierge-button"[^>]*>[\s\S]*Quick Book with AI/);
  assert.match(css, /\.concierge-fab-pos\s*\{[\s\S]*position:\s*fixed;[\s\S]*right:\s*16px;[\s\S]*bottom:\s*16px;/);
  const page = loadConciergePage();
  const button = page.elements.get('concierge-button');
  button.listeners.click();
  assert.equal(page.elements.get('concierge-drawer').attributes['aria-hidden'], 'false');
  assert.equal(button.attributes['aria-expanded'], 'true');
});

test('(b) drawer closes and the booking form remains usable', () => {
  const page = loadConciergePage();
  page.elements.get('concierge-button').listeners.click();
  page.elements.get('concierge-close').listeners.click();
  assert.equal(page.elements.get('concierge-drawer').attributes['aria-hidden'], 'true');
  assert.equal(page.elements.get('booking-form').classList.contains('hidden'), false);
});

test('(c) each quick-action chip sends its exact text', async () => {
  const page = loadConciergePage();
  const chips = [
    'Aaj sham 7 baje haircut mil jayega?',
    'Groom / Facial packages ke rates kya hain?',
    'Kaun sa barber abhi free hai?',
  ];
  const quickActions = page.elements.get('quick-actions');
  const rendered = quickActions.querySelectorAll('[data-message]');
  assert.equal(rendered.length, 3);
  for (let i = 0; i < rendered.length; i += 1) {
    await rendered[i].listeners.click();
    await page.flush();
  }
  const chatText = page.elements.get('chat-log').children
    .map((child) => child.textContent)
    .join('\n');
  chips.forEach((text) => assert.match(chatText, new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))));
});

test('(d) marker fields auto-fill the form, close the drawer, and surface Confirm', async () => {
  const reply = '[BOOKING_READY:{"service":"Gold","barber":"Ali","date":"2026-12-10","time":"19:00:00"}]';
  const page = loadConciergePage({ reply });
  await page.flush();
  page.elements.get('chat-input').value = 'Book Gold with Ali';
  await page.elements.get('chat-form').listeners.submit({ preventDefault() {} });
  await page.flush();
  await page.flush();

  assert.equal(page.elements.get('concierge-drawer').attributes['aria-hidden'], 'true');
  assert.equal(page.elements.get('service-select').value, 'Gold');
  assert.equal(page.elements.get('employee-select').value, 'barber-1');
  assert.equal(page.elements.get('date-input').value, '2026-12-10');
  assert.equal(page.elements.get('submit-btn').scrolledIntoView, true);
  assert.ok(page.elements.get('slots-grid').children.some(
    (button) => button.className === 'btn btn-slot' && button.classList.contains('selected'),
  ));
});

test('(e) assistant is not in the hero or page flow and the hero trigger is present', () => {
  const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
  assert.doesNotMatch(html, /<section[^>]*id="assistant-section"/);
  assert.match(html, /id="hero-ai-link"/);
  assert.match(html, /Jaldi mein hain\? AI Assistant se 10 seconds mein slot book karein →/);
  assert.ok(html.indexOf('id="booking-section"') < html.indexOf('id="concierge-drawer"'));
  assert.doesNotMatch(html.slice(html.indexOf('<header'), html.indexOf('<main')), /concierge-drawer|assistant-section/);
});
