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

  // Date bounds: today .. +30 days
  const dateInput = document.getElementById('date-input');
  const today = new Date();
  const maxDate = new Date(today.getTime() + 30 * 86400000);
  const fmt = (d) => d.toISOString().split('T')[0];
  dateInput.min = fmt(today);
  dateInput.max = fmt(maxDate);
  dateInput.value = fmt(today);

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
      btn.disabled = takenSet.has(s.time);
      btn.addEventListener('click', () => {
        slotsGrid.querySelectorAll('.slot-btn').forEach((b) => b.classList.remove('selected'));
        btn.classList.add('selected');
        selectedTime = s.time;
      });
      slotsGrid.appendChild(btn);
    });
  }

  dateInput.addEventListener('change', loadSlots);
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
      confirmDetails.textContent = `Ref: ${String(bookingId).slice(0, 8)} • ${serviceSelect.value} • ${dateInput.value} ${selectedTime}`;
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
    dateInput.value = fmt(today);
    loadSlots();
  });

  loadEmployees();
  loadSlots();
})();
