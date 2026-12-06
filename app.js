(function () {
  const cfg = window.CUT_SENSE_CONFIG;
  const PACKAGES = [
    { name: 'CutSense Special', price: 499, items: ['Hair Cutting', 'Hair Styling', 'Beard/Shave', 'Hair Wash', 'Face Scrubbing', 'Face Cleansing'] },
    { name: 'Silver', price: 699, items: ['Hair Cutting', 'Hair Styling', 'Beard/Shave', 'Hair Wash', 'Hair Dandruff/Color', 'Face Cleansing'] },
    { name: 'Gold', price: 999, items: ['Hair Cutting', 'Hair Styling', 'Special Khat/Shave', 'Hair Wash', 'Hair Dandruff/Color', 'Half Facial'] },
    { name: 'Diamond', price: 1499, items: ['Hair Cutting', 'Hair Styling', 'Special Khat/Shave', 'Hair Wash', 'Hair Dandruff/Color', 'Face Skin Polish', 'Half Facial'] },
    { name: 'Platinum', price: 1999, items: ['Hair Cutting', 'Hair Styling', 'Special Khat/Shave', 'Hair Wash', 'Hair Dandruff/Color', 'Face Skin Polish', 'Full Facial'] },
  ];
  const SINGLES = ['Hair Cutting', 'Hair Styling', 'Khat/Shave', 'Hair Shiner', 'Skin Polish', 'Electric Massage', 'Face Massage', 'Facial', 'Cleansing', 'Hair Color'];

  function normalizeWhatsApp(raw) {
    let digits = (raw || '').replace(/\D+/g, '');
    if (digits.startsWith('0')) digits = digits.slice(1);
    if (digits.length === 10 && digits.startsWith('3')) digits = '92' + digits;
    return digits;
  }

  function generateDailySlots() {
    const slots = [];
    for (let m = 8 * 60; m < 24 * 60; m += 30) {
      const h = Math.floor(m / 60);
      const min = m % 60;
      const time = `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}:00`;
      const period = h >= 12 ? 'PM' : 'AM';
      const h12 = h === 0 ? 12 : (h > 12 ? h - 12 : h);
      const label = `${h12}:${String(min).padStart(2, '0')} ${period}`;
      slots.push({ time, label });
    }
    return slots;
  }

  async function rpc(fn, body) {
    const res = await fetch(`${cfg.supabaseUrl}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: {
        'apikey': cfg.supabaseAnonKey,
        'Authorization': `Bearer ${cfg.supabaseAnonKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new Error((data && data.message) || 'Request failed');
    return data;
  }

  // Render packages & singles
  const pkgGrid = document.getElementById('packages-grid');
  pkgGrid.innerHTML = PACKAGES.map((p) => `
    <div class="pkg">
      <div class="pkg-title">${p.name}</div>
      <div class="pkg-price">IN JUST Rs ${p.price}</div>
      <ul class="pkg-items">${p.items.map((i) => `<li>${i}</li>`).join('')}</ul>
    </div>
  `).join('');
  document.getElementById('single-services').textContent = SINGLES.join(' • ');

  // Populate service select + ?service= support
  const serviceSelect = document.getElementById('service-select');
  [...PACKAGES.map((p) => p.name), ...SINGLES].forEach((name) => {
    const opt = document.createElement('option');
    opt.value = name;
    opt.textContent = name;
    serviceSelect.appendChild(opt);
  });
  const params = new URLSearchParams(window.location.search);
  const preService = params.get('service');
  if (preService) {
    const match = Array.from(serviceSelect.options).find((o) => o.value.toLowerCase() === preService.toLowerCase());
    if (match) serviceSelect.value = match.value;
  }

  // Date bounds: today .. +30 days, in the VISITOR'S LOCAL timezone.
  // Never use toISOString() here: that returns the UTC date, which is still
  // "yesterday" between 00:00 and 04:59 Pakistan time (UTC+5), so the page
  // used to offer a past date as bookable every night.
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const pad2 = (n) => String(n).padStart(2, '0');

  function localDateString(d) {
    const y = d.getFullYear();
    const m = pad2(d.getMonth() + 1);
    const day = pad2(d.getDate());
    return `${y}-${m}-${day}`;
  }

  function todayLocalString() {
    return localDateString(new Date());
  }

  // Calendar arithmetic on a plain YYYY-MM-DD (timezone-independent).
  function isoAddDays(iso, days) {
    const parts = String(iso).split('-').map(Number);
    if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return iso;
    const base = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + days));
    return `${base.getUTCFullYear()}-${pad2(base.getUTCMonth() + 1)}-${pad2(base.getUTCDate())}`;
  }

  // Unambiguous display label ("03 Dec 2026"). The native <input type="date">
  // renders in the browser locale (MM/DD/YYYY here) and cannot be restyled.
  function displayDate(iso) {
    const parts = String(iso || '').split('-').map(Number);
    if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return '';
    return `${String(parts[2]).padStart(2, '0')} ${MONTHS[parts[1] - 1] || ''} ${parts[0]}`.trim();
  }

  // Minutes since local midnight for an ISO "HH:MM(:SS)" value.
  function minutesOfDay(time) {
    const [h, m] = String(time || '').split(':').map(Number);
    if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
    return h * 60 + m;
  }

  function nowLocalMinutes() {
    const n = new Date();
    return n.getHours() * 60 + n.getMinutes();
  }

  const dateInput = document.getElementById('date-input');
  const dateLabel = document.getElementById('date-label');
  const todayIso = todayLocalString();
  dateInput.min = todayIso;
  dateInput.max = isoAddDays(todayIso, 30);
  dateInput.value = todayIso;
  if (dateLabel) dateLabel.textContent = displayDate(dateInput.value);

  const empSelect = document.getElementById('employee-select');
  const slotsGrid = document.getElementById('slots-grid');
  let selectedTime = null;

  async function loadEmployees() {
    try {
      const emps = await rpc('get_public_employees', { p_shop_id: cfg.shopId });
      (emps || []).forEach((e) => {
        const opt = document.createElement('option');
        opt.value = e.id;
        opt.textContent = e.name;
        empSelect.appendChild(opt);
      });
    } catch (_) {}
  }

  async function loadSlots() {
    selectedTime = null;
    slotsGrid.innerHTML = '';
    let takenSet = new Set();
    try {
      const rows = await rpc('get_public_slot_availability', {
        p_shop_id: cfg.shopId,
        p_date: dateInput.value,
        p_employee_id: empSelect.value || null,
      });
      takenSet = new Set((rows || []).map((r) => r.time));
    } catch (_) {}

    generateDailySlots().forEach((s) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'slot-btn';
      btn.textContent = s.label;
      // A taken slot and an already-elapsed slot today get the identical
      // disabled appearance (styles.css .slot-btn:disabled).
      const elapsedToday =
        dateInput.value === todayLocalString() &&
        (minutesOfDay(s.time) ?? 0) <= nowLocalMinutes();
      btn.disabled = takenSet.has(s.time) || elapsedToday;
      btn.addEventListener('click', () => {
        slotsGrid.querySelectorAll('.slot-btn').forEach((b) => b.classList.remove('selected'));
        btn.classList.add('selected');
        selectedTime = s.time;
      });
      slotsGrid.appendChild(btn);
    });
  }

  dateInput.addEventListener('change', () => {
    if (dateLabel) dateLabel.textContent = displayDate(dateInput.value);
    loadSlots();
  });
  empSelect.addEventListener('change', loadSlots);

  const form = document.getElementById('booking-form');
  const errorEl = document.getElementById('form-error');
  const confirmBox = document.getElementById('confirmation-box');
  const confirmDetails = document.getElementById('confirm-details');

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    errorEl.classList.add('hidden');
    if (!selectedTime) {
      errorEl.textContent = 'Please select a time slot.';
      errorEl.classList.remove('hidden');
      return;
    }
    // Client guard (the server enforces this too): a typed-in past date or an
    // elapsed slot must never reach the RPC.
    const chosenDate = dateInput.value;
    const todayStr = todayLocalString();
    const chosenMinutes = minutesOfDay(selectedTime) ?? 0;
    if (
      chosenDate < todayStr ||
      (chosenDate === todayStr && chosenMinutes <= nowLocalMinutes())
    ) {
      errorEl.textContent =
        'Guzri hui tareekh / waqt pe booking nahi ho sakti — aaj ya aane wali tareekh chunein';
      errorEl.classList.remove('hidden');
      loadSlots();
      return;
    }
    const norm = normalizeWhatsApp(document.getElementById('whatsapp-input').value);
    if (norm.length !== 12 || !norm.startsWith('923')) {
      errorEl.textContent = 'Please enter a valid Pakistani WhatsApp number (03XX-XXXXXXX).';
      errorEl.classList.remove('hidden');
      return;
    }

    try {
      const bookingId = await rpc('create_public_booking', {
        p_shop_id: cfg.shopId,
        p_name: document.getElementById('name-input').value.trim(),
        p_whatsapp: norm,
        p_service: serviceSelect.value,
        p_date: dateInput.value,
        p_time: selectedTime,
        p_employee_id: empSelect.value || null,
      });
      form.classList.add('hidden');
      confirmDetails.textContent = `Ref: ${String(bookingId).slice(0, 8)} • ${serviceSelect.value} • ${displayDate(dateInput.value)} ${selectedTime}`;
      confirmBox.classList.remove('hidden');
    } catch (err) {
      errorEl.textContent = err.message || 'Slot unavailable. Please pick another slot.';
      errorEl.classList.remove('hidden');
      loadSlots();
    }
  });

  document.getElementById('book-another-btn').addEventListener('click', () => {
    confirmBox.classList.add('hidden');
    form.classList.remove('hidden');
    form.reset();
    dateInput.value = todayLocalString();
    if (dateLabel) dateLabel.textContent = displayDate(dateInput.value);
    loadSlots();
  });

  if (typeof window.addEventListener === 'function') {
    window.addEventListener('cutSenseBookingIntent', (event) => {
      const intent = event && event.detail ? event.detail : {};

      if (intent.service) {
        const serviceMatch = Array.from(serviceSelect.options).find(
          (option) => option.value.toLowerCase() === String(intent.service).toLowerCase(),
        );
        if (serviceMatch) serviceSelect.value = serviceMatch.value;
      }

      if (intent.barber) {
        const barberMatch = Array.from(empSelect.options).find((option) =>
          option.value === String(intent.barber) ||
          option.textContent.toLowerCase() === String(intent.barber).toLowerCase()
        );
        if (barberMatch) empSelect.value = barberMatch.value;
      }

      if (intent.date && /^\d{4}-\d{2}-\d{2}$/.test(String(intent.date))) {
        dateInput.value = String(intent.date);
        if (dateLabel) dateLabel.textContent = displayDate(dateInput.value);
      }

      Promise.resolve(loadSlots()).then(() => {
        if (intent.time) {
          const match = /^(\d{1,2}):(\d{2})(:\d{2})?$/.exec(String(intent.time));
          if (match) {
            const h = Number(match[1]);
            const m = Number(match[2]);
            const period = h >= 12 ? 'PM' : 'AM';
            const h12 = h === 0 ? 12 : (h > 12 ? h - 12 : h);
            const label = `${h12}:${String(m).padStart(2, '0')} ${period}`;
            const slotButton = slotsGrid.children.find(
              (button) => button.textContent === label && !button.disabled,
            );
            if (slotButton) slotButton.click();
          }
        }

        const submitButton = document.getElementById('submit-btn');
        if (submitButton && typeof submitButton.scrollIntoView === 'function') {
          submitButton.scrollIntoView({ behavior: 'smooth', block: 'center' });
        } else if (typeof document.getElementById('booking-section')?.scrollIntoView === 'function') {
          document.getElementById('booking-section').scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    });
  }

  loadEmployees();
  loadSlots();
})();
