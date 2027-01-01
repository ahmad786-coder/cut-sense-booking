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
  const SHOP_WHATSAPP =
    (cfg && cfg.salon && cfg.salon.phoneE164) || '923083051009';
  if (cfg && cfg.salon && typeof document.getElementById === 'function') {
    const sName = document.getElementById('salon-name');
    const sSub = document.getElementById('salon-subtitle');
    const sMeta = document.getElementById('salon-meta');
    const sCall = document.getElementById('salon-call-link');
    const sWa = document.getElementById('salon-whatsapp-link');
    if (sName && cfg.salon.name) sName.textContent = cfg.salon.name;
    if (sSub && cfg.salon.tagline) sSub.textContent = cfg.salon.tagline;
    if (sMeta && cfg.salon.hours && cfg.salon.shortAddress) {
      sMeta.textContent = `${cfg.salon.hours} • ${cfg.salon.shortAddress}`;
    }
    if (sCall && cfg.salon.phoneDisplay) {
      sCall.textContent = `Call ${cfg.salon.phoneDisplay}`;
      sCall.href = `tel:${cfg.salon.phoneDisplay.replace(/\D+/g, '')}`;
    }
    if (sWa && cfg.salon.phoneE164) {
      sWa.href = `https://wa.me/${cfg.salon.phoneE164}`;
    }
  }
  let serviceDurations = new Map();
  let durationCatalogReady = false;

  function normalizeWhatsApp(raw) {
    let digits = (raw || '').replace(/\D+/g, '');
    if (digits.startsWith('0')) digits = digits.slice(1);
    if (digits.length === 10 && digits.startsWith('3')) digits = '92' + digits;
    return digits;
  }

  // Item 94: free wa.me confirmation back to the shop. No WhatsApp API, no
  // monthly cost. The client presses the button and their own WhatsApp opens
  // with the details already typed; they still have to press send.
  function buildShopConfirmMessage({ name, reference, dateLabel, timeLabel, services, barber }) {
    const who = (name || 'ji').trim();
    const ref = reference || '';
    const barberName = (barber || '').trim() || 'Any available barber';
    return [
      `Assalam-o-Alaikum ${who}! Cut Sense Salon par aap ki booking confirm hai.`,
      `Ref: ${ref}`,
      `Service: ${services.join(' + ')}`,
      `Barber: ${barberName}`,
      `Date: ${dateLabel}`,
      `Time: ${timeLabel}`,
      'Baray meharbani 10 minute pehle tashreef layein. 10 minute late hone par slot cancel ho sakta hai.',
      'Shukriya!',
    ].join('\n');
  }

  function buildShopWhatsAppLink(message) {
    return `https://wa.me/${SHOP_WHATSAPP}?text=${encodeURIComponent(message)}`;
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

  const pkgGrid = document.getElementById('packages-grid');
  const serviceSelect = document.getElementById('service-select');
  const params = new URLSearchParams(window.location.search);
  const preService = params.get('service');

  function durationLabel(name) {
    const minutes = serviceDurations.get(name);
    return Number.isInteger(minutes) ? `${minutes} min` : 'Duration unavailable';
  }

  function selectedServiceNames() {
    const selected = Array.from(serviceSelect.options)
      .filter((option) => option.selected)
      .map((option) => option.value);
    if (selected.length > 0) return selected;
    return serviceSelect.value ? [serviceSelect.value] : [];
  }

  function selectServices(names) {
    const selected = new Set(names);
    Array.from(serviceSelect.options).forEach((option) => {
      option.selected = selected.has(option.value);
    });
  }

  function renderCatalog() {
    pkgGrid.innerHTML = PACKAGES.map((p) => `
      <div class="pkg">
        <div class="pkg-title">${p.name} · ${durationLabel(p.name)}</div>
        <div class="pkg-price">Rs ${Number(p.price).toLocaleString('en-US')}</div>
        <ul class="pkg-items">${p.items.map((i) => `<li>${i}</li>`).join('')}</ul>
      </div>
    `).join('');
    document.getElementById('single-services').textContent = SINGLES
      .map((name) => `${name} · ${durationLabel(name)}`)
      .join(' • ');
    serviceSelect.innerHTML = '';
    const names = [...PACKAGES.map((p) => p.name), ...SINGLES];
    names.forEach((name, index) => {
      const opt = document.createElement('option');
      opt.value = name;
      opt.textContent = `${name} · ${durationLabel(name)}`;
      opt.selected = index === 0;
      opt.defaultSelected = index === 0;
      serviceSelect.appendChild(opt);
    });
    if (preService) {
      const match = names.find((name) => name.toLowerCase() === preService.toLowerCase());
      if (match) selectServices([match]);
    }
  }

  async function loadServiceDurations() {
    try {
      const rows = await rpc('get_public_service_durations', { p_shop_id: cfg.shopId });
      if (!Array.isArray(rows) || rows.length === 0) {
        throw new Error('No service durations are configured.');
      }
      serviceDurations = new Map(
        (rows || []).map((row) => [row.service_name, Number(row.duration_minutes)]),
      );
      durationCatalogReady = serviceDurations.size > 0 &&
        Array.from(serviceDurations.values()).every(
          (minutes) => Number.isInteger(minutes) && minutes > 0 && minutes <= 960,
        );
      if (!durationCatalogReady) throw new Error('No service durations are configured.');
      renderCatalog();
      await loadSlots();
    } catch (error) {
      document.getElementById('availability-note').textContent =
        `Unable to load service durations: ${error.message || 'Please try again.'}`;
      slotsGrid.innerHTML = '';
    }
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

  function timeLabel(time) {
    const [hour, minute] = String(time || '').split(':').map(Number);
    if (!Number.isFinite(hour) || !Number.isFinite(minute)) return String(time || '');
    const period = hour >= 12 ? 'PM' : 'AM';
    const hour12 = hour === 0 ? 12 : (hour > 12 ? hour - 12 : hour);
    return `${hour12}:${String(minute).padStart(2, '0')} ${period}`;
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
  const availabilityNote = document.getElementById('availability-note');
  const ANY_BARBER_LABEL = 'Any Available Barber | کوئی بھی دستیاب باربر';
  let selectedTime = null;
  let baseAvailabilityNote = '';
  // Item 92: the server policy drives who takes bookings and whether pilot
  // mode is on. Read best-effort so older mocks/tests without the RPC still work.
  let bookingPolicy = null;
  let bookingPolicyLoaded = false;
  const PILOT_NOTE =
    'Pilot mode: booking link is for the owner\'s regulars only (not public or Google listed).';

  async function loadBookingPolicy() {
    try {
      const rows = await rpc('get_booking_policy', { p_shop_id: cfg.shopId });
      const row = Array.isArray(rows) ? rows[0] : rows;
      if (!row || typeof row !== 'object') return;
      bookingPolicy = row;
      bookingPolicyLoaded = true;
      if (row.bookings_enabled === false) {
        const form = document.getElementById('booking-form');
        if (form) form.classList.add('hidden');
        const note = document.getElementById('availability-note');
        if (note) note.textContent = 'Online booking is closed right now. Please call the salon.';
      } else if (row.pilot_mode === true) {
        const note = document.getElementById('availability-note');
        if (note && !note.textContent.trim()) note.textContent = PILOT_NOTE;
      }
    } catch (_) {
      // Policy unavailable: the server still enforces every booking rule.
    }
  }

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

  // The server decides who is free for the full service duration. The page only
  // renders that result: a busy barber is not selectable for that slot, and when
  // exactly one barber is free the slot belongs to that barber.
  function resetBarberOptions() {
    Array.from(empSelect.options).forEach((option) => {
      option.disabled = false;
    });
  }

  function applyBarberAvailability(freeIds, freeNames) {
    if (!Array.isArray(freeIds)) return;
    const free = new Set(freeIds.map(String));
    const barberOptions = Array.from(empSelect.options).filter((o) => o.value);
    barberOptions.forEach((option) => {
      option.disabled = !free.has(String(option.value));
    });
    if (free.size === 1) {
      const only = barberOptions.find((o) => free.has(String(o.value)));
      if (only) empSelect.value = only.value;
      const name = (freeNames && freeNames[0]) || (only && only.textContent) || '';
      availabilityNote.textContent = [
        baseAvailabilityNote,
        `Sirf ${name} available hai. Wohi barber assign hoga.`,
      ]
        .filter(Boolean)
        .join(' ');
    } else if (
      free.size > 1 &&
      empSelect.value &&
      !free.has(String(empSelect.value))
    ) {
      empSelect.value = '';
    }
  }

  async function loadSlots() {
    selectedTime = null;
    slotsGrid.innerHTML = '';
    availabilityNote.textContent = '';
    baseAvailabilityNote = '';
    resetBarberOptions();
    if (bookingPolicy && bookingPolicy.bookings_enabled === false) {
      availabilityNote.textContent = 'Online booking is closed right now. Please call the salon.';
      const bookingForm = document.getElementById('booking-form');
      if (bookingForm) bookingForm.classList.add('hidden');
      return;
    }
    const services = selectedServiceNames();
    if (!durationCatalogReady || services.length === 0) {
      availabilityNote.textContent = services.length === 0
        ? 'Select at least one service.'
        : 'Service durations are not available.';
      return;
    }
    let rows;
    try {
      rows = await rpc('get_public_booking_options', {
        p_shop_id: cfg.shopId,
        p_date: dateInput.value,
        p_employee_id: empSelect.value || null,
        p_services: services,
      });
      if (
        !Array.isArray(rows) ||
        rows.length === 0 ||
        rows.some((row) =>
          typeof row.time !== 'string' ||
          typeof row.available !== 'boolean' ||
          !Number.isInteger(Number(row.duration_minutes))
        )
      ) {
        throw new Error('The availability service returned invalid slot data.');
      }
    } catch (error) {
      availabilityNote.textContent =
        `Unable to load slot availability: ${error.message || 'Please retry.'}`;
      return;
    }

    (rows || []).forEach((s) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-slot';
      btn.textContent = timeLabel(s.time);
      btn.freeEmployeeIds = Array.isArray(s.free_employee_ids)
        ? s.free_employee_ids
        : null;
      btn.freeEmployeeNames = Array.isArray(s.free_employee_names)
        ? s.free_employee_names
        : null;
      // A taken slot and an already-elapsed slot today get the identical
      // disabled appearance (styles.css .slot-btn:disabled).
      const elapsedToday =
        dateInput.value === todayLocalString() &&
        (minutesOfDay(s.time) ?? 0) <= nowLocalMinutes();
      btn.disabled = s.available !== true || elapsedToday;
      btn.addEventListener('click', () => {
        slotsGrid.querySelectorAll('.btn-slot').forEach((b) => b.classList.remove('selected'));
        btn.classList.add('selected');
        selectedTime = s.time;
        applyBarberAvailability(btn.freeEmployeeIds, btn.freeEmployeeNames);
      });
      slotsGrid.appendChild(btn);
    });
    const duration = Number(rows && rows[0] && rows[0].duration_minutes);
    const next = (rows || []).find((row) => row.next_available_date && row.next_available_time);
    baseAvailabilityNote = [
      bookingPolicy && bookingPolicy.pilot_mode === true ? PILOT_NOTE : '',
      Number.isFinite(duration) && duration > 0 ? `Selected services: ${duration} min.` : '',
      next
        ? `Next available: ${displayDate(next.next_available_date)} ${timeLabel(next.next_available_time)}${next.next_available_employee_name ? `, ${next.next_available_employee_name}` : ''}.`
        : '',
    ].filter(Boolean).join(' ');
    availabilityNote.textContent = baseAvailabilityNote;
  }

  serviceSelect.addEventListener('change', loadSlots);
  dateInput.addEventListener('change', () => {
    if (dateLabel) dateLabel.textContent = displayDate(dateInput.value);
    loadSlots();
  });
  empSelect.addEventListener('change', loadSlots);

  const form = document.getElementById('booking-form');
  const errorEl = document.getElementById('form-error');
  const confirmBox = document.getElementById('confirmation-box');
  const confirmDetails = document.getElementById('confirm-details');
  const confirmWhatsAppBtn = document.getElementById('confirm-whatsapp-btn');

  // Remember the client on their OWN device only: name + WhatsApp are saved in
  // localStorage after a successful booking and offered back on the next visit.
  // There is deliberately no server lookup, so a WhatsApp number can never be
  // resolved to a name from this page.
  const CLIENT_STORAGE_KEY = 'cutsense_client';

  function getClientStore() {
    try {
      if (typeof localStorage !== 'undefined' && localStorage) return localStorage;
    } catch (error) {
      // Storage can be blocked (private mode); remember-me then stays off.
    }
    return null;
  }

  function readRememberedClient() {
    const store = getClientStore();
    if (!store) return null;
    try {
      const raw = store.getItem(CLIENT_STORAGE_KEY);
      if (!raw) return null;
      const saved = JSON.parse(raw);
      const name = typeof saved.name === 'string' ? saved.name.trim() : '';
      const whatsapp = typeof saved.whatsapp === 'string' ? saved.whatsapp.trim() : '';
      return name || whatsapp ? { name, whatsapp } : null;
    } catch (error) {
      return null;
    }
  }

  const rememberLine = document.getElementById('remember-line');
  const rememberGreeting = document.getElementById('remember-greeting');

  function applyRememberedClient() {
    const saved = readRememberedClient();
    if (!saved) {
      if (rememberLine) rememberLine.classList.add('hidden');
      return null;
    }
    const nameInput = document.getElementById('name-input');
    const whatsappInput = document.getElementById('whatsapp-input');
    if (nameInput && saved.name) nameInput.value = saved.name;
    if (whatsappInput && saved.whatsapp) whatsappInput.value = saved.whatsapp;
    if (rememberGreeting) rememberGreeting.textContent = saved.name || 'there';
    if (rememberLine) rememberLine.classList.remove('hidden');
    return saved;
  }

  function saveRememberedClient(name, whatsapp) {
    const store = getClientStore();
    if (!store) return;
    try {
      store.setItem(CLIENT_STORAGE_KEY, JSON.stringify({ name, whatsapp }));
    } catch (error) {
      // Never block a confirmed booking on a storage failure.
    }
  }

  const forgetButton = document.getElementById('forget-client');
  if (forgetButton) {
    forgetButton.addEventListener('click', () => {
      const store = getClientStore();
      if (store) {
        try {
          store.removeItem(CLIENT_STORAGE_KEY);
        } catch (error) {
          // Nothing to clear if storage is unavailable.
        }
      }
      const nameInput = document.getElementById('name-input');
      const whatsappInput = document.getElementById('whatsapp-input');
      if (nameInput) nameInput.value = '';
      if (whatsappInput) whatsappInput.value = '';
      if (rememberLine) rememberLine.classList.add('hidden');
      if (nameInput && typeof nameInput.focus === 'function') nameInput.focus();
    });
  }

  applyRememberedClient();

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    errorEl.classList.add('hidden');
    if (!selectedTime) {
      errorEl.textContent = 'Please select a time slot.';
      errorEl.classList.remove('hidden');
      return;
    }
    const services = selectedServiceNames();
    if (services.length === 0) {
      errorEl.textContent = 'Please select at least one service.';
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
        'Guzri hui tareekh / waqt pe booking nahi ho sakti - aaj ya aane wali tareekh chunein';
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
      const bookingParams = {
        p_shop_id: cfg.shopId,
        p_name: document
          .getElementById('name-input')
          .value.normalize('NFC')
          .replace(/\s+/g, ' ')
          .trim(),
        p_whatsapp: norm,
        p_date: dateInput.value,
        p_time: selectedTime,
        p_employee_id: empSelect.value || null,
      };
      const bookingId = await rpc(
        services.length === 1 ? 'create_public_booking' : 'create_public_booking_multi',
        services.length === 1
          ? { ...bookingParams, p_service: services[0] }
          : { ...bookingParams, p_services: services },
      );

      // Item 94: optional marketing consent, saved only if the box was ticked.
      // Best-effort: a consent failure never fails a confirmed booking.
      const optInEl = document.getElementById('whatsapp-optin');
      if (optInEl && optInEl.checked) {
        try {
          await rpc('set_public_whatsapp_consent', {
            p_shop_id: cfg.shopId,
            p_whatsapp: norm,
            p_opt_in: true,
          });
        } catch (consentError) {
          // Ignore; the booking itself already succeeded.
        }
      }

      const ref = String(bookingId).slice(0, 8);
      const dateLabel = displayDate(dateInput.value);
      const timeLabel = selectedTime.slice(0, 5);
      form.classList.add('hidden');
      confirmDetails.textContent = `Ref: ${ref} • ${services.join(' + ')} • ${dateLabel} ${selectedTime}`;
      if (confirmWhatsAppBtn) {
        const selectedBarberOption = Array.from(empSelect.options).find(
          (option) => option.value === empSelect.value,
        );
        const barberName = empSelect.value
          ? (selectedBarberOption ? selectedBarberOption.textContent : '')
          : 'Any available barber';
        const message = buildShopConfirmMessage({
          name: bookingParams.p_name,
          reference: ref,
          dateLabel,
          timeLabel,
          services,
          barber: barberName,
        });
        confirmWhatsAppBtn.href = buildShopWhatsAppLink(message);
        confirmWhatsAppBtn.classList.remove('hidden');
      }
      confirmBox.classList.remove('hidden');
      // Saved only after the server confirmed the booking, so a failed attempt
      // never leaves remembered data behind.
      saveRememberedClient(bookingParams.p_name, norm);
    } catch (err) {
      errorEl.textContent = err.message || 'Slot unavailable. Please pick another slot.';
      errorEl.classList.remove('hidden');
      loadSlots();
    }
  });

  document.getElementById('book-another-btn').addEventListener('click', () => {
    confirmBox.classList.add('hidden');
    if (confirmWhatsAppBtn) {
      confirmWhatsAppBtn.classList.add('hidden');
      confirmWhatsAppBtn.removeAttribute('href');
    }
    form.classList.remove('hidden');
    form.reset();
    applyRememberedClient();
    dateInput.value = todayLocalString();
    selectServices([PACKAGES[0].name]);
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
        if (serviceMatch) selectServices([serviceMatch.value]);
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
  loadBookingPolicy();
  loadServiceDurations();
})();
