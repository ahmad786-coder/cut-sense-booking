(function () {
  'use strict';

  const cfg = window.CUT_SENSE_CONFIG;
  const L = window.CutSenseOwnerLogic;
  const SESSION_KEY = 'cut_sense_owner_session_v1';

  const state = {
    session: null,
    profile: null,
    activeTab: 'dashboard',
    reportMonth: L.toKarachiDateStr(new Date()).slice(0, 7),
    clientQuery: '',
    selectedClientId: null,
    data: {
      visits: [],
      visitLines: [],
      paymentParts: [],
      productSales: [],
      products: [],
      expenses: [],
      consumables: [],
      consumableUsage: [],
      clients: [],
      employees: [],
      workSessions: [],
      leaveRequests: [],
      bookings: [],
      queueEntries: [],
      payoutEntries: [],
      gallaCloses: [],
      bookingPolicy: null,
      whatsappSettings: null,
      wifiSettings: null,
    },
  };

  // DOM refs
  const loginView = document.getElementById('login-view');
  const appShell = document.getElementById('app-shell');
  const loginForm = document.getElementById('login-form');
  const loginEmail = document.getElementById('login-email');
  const loginPassword = document.getElementById('login-password');
  const loginSubmit = document.getElementById('login-submit');
  const loginError = document.getElementById('login-error');
  const globalError = document.getElementById('global-error');
  const ownerNameEl = document.getElementById('owner-name');
  const ownerEmailEl = document.getElementById('owner-email');
  const ownerSalonMetaEl = document.getElementById('owner-salon-meta');
  if (ownerSalonMetaEl && cfg && cfg.salon) {
    ownerSalonMetaEl.textContent =
      `${cfg.salon.name} • ${cfg.salon.hours} • ${cfg.salon.phoneDisplay}`;
  }
  const pageTitleEl = document.getElementById('page-title');
  const pageSubtitleEl = document.getElementById('page-subtitle');
  const syncStatusEl = document.getElementById('sync-status');

  const TAB_META = {
    dashboard: { title: 'Dashboard', sub: 'Today sales, Owner Net Profit & Galla drawer' },
    reports: { title: 'Reports & CSV', sub: 'Monthly owner profit, staff breakdown & CSV export' },
    clients: { title: 'Clients', sub: 'Search shop clients and view visit history' },
    employees: { title: 'Employees & Attendance', sub: 'Staff roster, pay mode, clock-in & leaves' },
    stock: { title: 'Stock & Consumables', sub: 'Retail products, internal consumables & usage cost' },
    bookings: { title: 'Bookings & Queue', sub: 'Today online bookings and live token queue' },
    settings: { title: 'Shop Settings', sub: 'WiFi QR print, booking fairness & WhatsApp toggles' },
  };

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function showLoginError(msg) {
    if (!msg) {
      loginError.classList.add('hidden');
      loginError.textContent = '';
    } else {
      loginError.classList.remove('hidden');
      loginError.textContent = msg;
    }
  }

  function showGlobalError(msg) {
    if (!msg) {
      globalError.classList.add('hidden');
      globalError.textContent = '';
    } else {
      globalError.classList.remove('hidden');
      globalError.textContent = msg;
    }
  }

  function saveSession(session) {
    state.session = session;
    try {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    } catch (_) {}
  }

  function clearSession() {
    state.session = null;
    state.profile = null;
    try {
      sessionStorage.removeItem(SESSION_KEY);
    } catch (_) {}
  }

  function loadStoredSession() {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch (_) {
      return null;
    }
  }

  async function signInWithPassword(email, password) {
    const res = await fetch(`${cfg.supabaseUrl}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: {
        apikey: cfg.supabaseAnonKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ email: email.trim(), password }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body.access_token || !body.user) {
      throw new Error(body.error_description || body.msg || body.message || 'Email ya password ghalat hai.');
    }
    return body;
  }

  async function restGet(path) {
    const token = state.session && state.session.access_token;
    const res = await fetch(`${cfg.supabaseUrl}/rest/v1/${path}`, {
      headers: {
        apikey: cfg.supabaseAnonKey,
        Authorization: `Bearer ${token}`,
      },
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      if (res.status === 401) {
        clearSession();
        showLoginView('Session khatam ho gayi hai. Dobara login karein.');
      }
      throw new Error((data && data.message) || `Error ${res.status}`);
    }
    return data;
  }

  async function restUpsert(table, payload, conflictCol = 'shop_id') {
    const token = state.session && state.session.access_token;
    const res = await fetch(`${cfg.supabaseUrl}/rest/v1/${table}?on_conflict=${encodeURIComponent(conflictCol)}`, {
      method: 'POST',
      headers: {
        apikey: cfg.supabaseAnonKey,
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=representation',
      },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      throw new Error((data && data.message) || `Save failed (${res.status})`);
    }
    return Array.isArray(data) ? data[0] : data;
  }

  async function verifyAndEnterDashboard(session) {
    state.session = session;
    const uid = session.user && session.user.id;
    const rows = await restGet(
      `profiles?id=eq.${encodeURIComponent(uid)}&select=id,shop_id,name,email,role,active,status&limit=1`,
    );
    const profile = Array.isArray(rows) ? rows[0] : null;
    const gate = L.assertOwnerProfile(profile, cfg.shopId);
    if (!gate.allowed) {
      clearSession();
      showLoginView(gate.reason);
      return false;
    }
    state.profile = profile;
    saveSession(session);
    ownerNameEl.textContent = profile.name || 'Owner';
    ownerEmailEl.textContent = profile.email || '';
    loginView.classList.add('hidden');
    appShell.classList.remove('hidden');
    await refreshAll();
    return true;
  }

  function showLoginView(errorMsg = '') {
    appShell.classList.add('hidden');
    loginView.classList.remove('hidden');
    showLoginError(errorMsg);
  }

  async function safeQuery(promise, fallback) {
    try {
      const r = await promise;
      return r == null ? fallback : r;
    } catch (_) {
      return fallback;
    }
  }

  async function refreshAll() {
    if (!state.session) return;
    syncStatusEl.textContent = 'Syncing...';
    syncStatusEl.className = 'badge badge-gold';
    showGlobalError('');

    const sid = encodeURIComponent(cfg.shopId);
    try {
      const [
        visits,
        visitLines,
        paymentParts,
        productSales,
        products,
        expenses,
        consumables,
        consumableUsage,
        clients,
        employees,
        workSessions,
        leaveRequests,
        bookings,
        queueEntries,
        payoutEntries,
        gallaCloses,
        bookingPolicies,
        whatsappList,
        wifiList,
      ] = await Promise.all([
        restGet(`visits?shop_id=eq.${sid}&order=visit_at.desc&limit=1000`),
        safeQuery(restGet(`visit_lines?shop_id=eq.${sid}&limit=2500`), []),
        safeQuery(restGet(`payment_parts?shop_id=eq.${sid}&limit=1500`), []),
        safeQuery(restGet(`product_sales?shop_id=eq.${sid}&order=created_at.desc&limit=500`), []),
        safeQuery(restGet(`products?shop_id=eq.${sid}&order=name.asc`), []),
        safeQuery(restGet(`expenses?shop_id=eq.${sid}&order=date.desc,created_at.desc&limit=500`), []),
        safeQuery(restGet(`consumables?shop_id=eq.${sid}&order=name.asc`), []),
        safeQuery(restGet(`consumable_usage?shop_id=eq.${sid}&order=used_at.desc&limit=1000`), []),
        restGet(`clients?shop_id=eq.${sid}&order=created_at.desc&limit=1500`),
        restGet(`employees?shop_id=eq.${sid}&order=name.asc`),
        safeQuery(restGet(`work_sessions?shop_id=eq.${sid}&order=clock_in.desc&limit=500`), []),
        safeQuery(restGet(`leave_requests?shop_id=eq.${sid}&order=created_at.desc&limit=200`), []),
        restGet(`bookings?shop_id=eq.${sid}&order=created_at.desc&limit=500`),
        safeQuery(restGet(`queue_entries?shop_id=eq.${sid}&order=created_at.desc&limit=200`), []),
        safeQuery(restGet(`payout_entries?shop_id=eq.${sid}&order=date.desc,created_at.desc&limit=500`), []),
        safeQuery(restGet(`galla_closes?shop_id=eq.${sid}&order=date.desc&limit=30`), []),
        safeQuery(restGet(`booking_policy?shop_id=eq.${sid}&limit=1`), []),
        safeQuery(restGet(`whatsapp_settings?shop_id=eq.${sid}&limit=1`), []),
        safeQuery(restGet(`wifi_settings?shop_id=eq.${sid}&limit=1`), []),
      ]);

      state.data = {
        visits: visits || [],
        visitLines: visitLines || [],
        paymentParts: paymentParts || [],
        productSales: productSales || [],
        products: products || [],
        expenses: expenses || [],
        consumables: consumables || [],
        consumableUsage: consumableUsage || [],
        clients: clients || [],
        employees: employees || [],
        workSessions: workSessions || [],
        leaveRequests: leaveRequests || [],
        bookings: bookings || [],
        queueEntries: queueEntries || [],
        payoutEntries: payoutEntries || [],
        gallaCloses: gallaCloses || [],
        bookingPolicy: bookingPolicies[0] || {
          shop_id: cfg.shopId,
          bookings_enabled: true,
          booking_barber_ids: [],
          bookings_per_hour: 1,
          hold_chair: true,
          pilot_mode: true,
          late_cancel_minutes: 10,
        },
        whatsappSettings: whatsappList[0] || {
          shop_id: cfg.shopId,
          booking_confirmation: true,
          sale_receipt: true,
          membership_expiry: true,
        },
        wifiSettings: wifiList[0] || {
          shop_id: cfg.shopId,
          ssid: '',
          password: '',
          enabled: true,
        },
      };

      const nowTime = new Date().toLocaleTimeString('en-PK', {
        timeZone: 'Asia/Karachi',
        hour: '2-digit',
        minute: '2-digit',
      });
      syncStatusEl.textContent = `Live • ${nowTime}`;
      syncStatusEl.className = 'badge badge-green';
      renderActiveTab();
    } catch (err) {
      syncStatusEl.textContent = 'Sync Error';
      syncStatusEl.className = 'badge badge-red';
      showGlobalError(`Data load nahi ho saka: ${err.message}`);
    }
  }

  function switchTab(tab) {
    state.activeTab = tab;
    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tab);
    });
    document.querySelectorAll('.tab-panel').forEach((el) => {
      el.classList.toggle('hidden', el.id !== `tab-${tab}`);
    });
    const meta = TAB_META[tab] || TAB_META.dashboard;
    pageTitleEl.textContent = meta.title;
    pageSubtitleEl.textContent = meta.sub;
    renderActiveTab();
  }

  function renderActiveTab() {
    switch (state.activeTab) {
      case 'dashboard':
        renderDashboard();
        break;
      case 'reports':
        renderReports();
        break;
      case 'clients':
        renderClients();
        break;
      case 'employees':
        renderEmployees();
        break;
      case 'stock':
        renderStock();
        break;
      case 'bookings':
        renderBookings();
        break;
      case 'settings':
        renderSettings();
        break;
    }
  }

  function renderDashboard() {
    const today = L.toKarachiDateStr(new Date());
    const d = state.data;

    const todayVisits = d.visits.filter((v) => L.toKarachiDateStr(v.visit_at) === today);
    const todayVisitIds = new Set(todayVisits.map((v) => v.id));
    const todayLines = d.visitLines.filter((l) => todayVisitIds.has(l.visit_id));
    const todayParts = d.paymentParts.filter((p) => todayVisitIds.has(p.visit_id));
    const todayRetail = d.productSales.filter((s) => L.toKarachiDateStr(s.created_at) === today);
    const todayExpenses = d.expenses.filter((e) => L.toKarachiDateStr(e.date) === today);
    const todayUsage = d.consumableUsage.filter((u) => L.toKarachiDateStr(u.used_at) === today);
    const todayPayouts = d.payoutEntries.filter((p) => L.toKarachiDateStr(p.date) === today);
    const todayClose = d.gallaCloses.find((g) => L.toKarachiDateStr(g.date) === today) || null;
    const pendingBills = d.visits.filter(
      (v) => (v.payment_status || '').toLowerCase() === 'pending' || (v.payment_method || '').toLowerCase() === 'pending',
    );

    const profit = L.computeOwnerProfit({
      visits: todayVisits,
      visitLines: todayLines,
      productSales: todayRetail,
      products: d.products,
      expenses: todayExpenses,
      consumableUsage: todayUsage,
    });
    const galla = L.computeGallaSummary({
      visits: todayVisits,
      paymentParts: todayParts,
      productSales: todayRetail,
      payoutEntries: todayPayouts,
      expenses: todayExpenses,
      gallaClose: todayClose,
    });

    const profitClass = profit.ownerProfitRs >= 0 ? 'green' : 'red';
    const clientNameMap = new Map(d.clients.map((c) => [c.id, c.name]));

    document.getElementById('tab-dashboard').innerHTML = `
      <div class="kpi-grid">
        <div class="card gold-border">
          <div class="kpi-label">Aaj Ki Sales (${today})</div>
          <div class="kpi-value gold">${L.formatPkr(profit.salesRs + profit.retailSalesRs)}</div>
          <div class="kpi-sub">Services: ${L.formatPkr(profit.salesRs)} • Retail: ${L.formatPkr(profit.retailSalesRs)}</div>
        </div>
        <div class="card gold-border">
          <div class="kpi-label">Owner Net Profit</div>
          <div class="kpi-value ${profitClass}">${L.formatPkr(profit.ownerProfitRs)}</div>
          <div class="kpi-sub">60% Share ${L.formatPkr(profit.ownerShareRs)} + Margin ${L.formatPkr(profit.retailMarginRs)}</div>
        </div>
        <div class="card">
          <div class="kpi-label">Galla (Expected Cash)</div>
          <div class="kpi-value">${L.formatPkr(galla.expectedCashRs)}</div>
          <div class="kpi-sub">Cash ${L.formatPkr(galla.cashSalesRs)} − Payouts ${L.formatPkr(galla.cashPayoutsRs)} − Exp ${L.formatPkr(galla.cashExpensesRs)}</div>
        </div>
        <div class="card">
          <div class="kpi-label">Galla Status &amp; Pending</div>
          <div class="kpi-value">${galla.isClosed ? 'Closed' : 'Open'}</div>
          <div class="kpi-sub">Online sales: ${L.formatPkr(galla.onlineSalesRs)} • Pending bills: ${pendingBills.length}</div>
        </div>
      </div>

      <div class="two-col">
        <div class="card">
          <h3 class="section-title">Owner Profit Breakdown (Today)</h3>
          <div class="table-wrap">
            <table>
              <tbody>
                <tr><td>Paid Service Sales</td><td><strong>${L.formatPkr(profit.salesRs)}</strong></td></tr>
                <tr><td>Owner 60% Service Share</td><td><span class="badge badge-gold">+ ${L.formatPkr(profit.ownerShareRs)}</span></td></tr>
                <tr><td>Staff 40% Share</td><td>${L.formatPkr(profit.staffShareRs)}</td></tr>
                <tr><td>Retail Margin (Sell − Cost)</td><td><span class="badge badge-green">+ ${L.formatPkr(profit.retailMarginRs)}</span></td></tr>
                <tr><td>Expenses Today</td><td><span class="badge badge-red">− ${L.formatPkr(profit.expensesRs)}</span></td></tr>
                <tr><td>Consumables Used Cost</td><td><span class="badge badge-red">− ${L.formatPkr(profit.consumableCostRs)}</span></td></tr>
                <tr><td><strong>Net Owner Profit</strong></td><td><strong style="color:var(--gold);">${L.formatPkr(profit.ownerProfitRs)}</strong></td></tr>
              </tbody>
            </table>
          </div>
        </div>

        <div class="card">
          <h3 class="section-title">Recent Visits Today (${todayVisits.length})</h3>
          <div class="table-wrap">
            <table>
              <thead>
                <tr><th>Client</th><th>Service</th><th>Staff</th><th>Amount</th><th>Status</th></tr>
              </thead>
              <tbody>
                ${
                  todayVisits.length === 0
                    ? '<tr><td colspan="5" style="color:var(--muted);">Aaj abhi koi visit darj nahi hui.</td></tr>'
                    : todayVisits
                        .slice(0, 12)
                        .map((v) => {
                          const isPending = (v.payment_status || '').toLowerCase() === 'pending';
                          return `
                            <tr>
                              <td>${esc(clientNameMap.get(v.client_id) || 'Client')}</td>
                              <td>${esc(v.service)}</td>
                              <td>${esc(v.employee_name)}</td>
                              <td>${L.formatPkr(v.amount_rs)}</td>
                              <td><span class="badge ${isPending ? 'badge-red' : 'badge-green'}">${isPending ? 'Pending' : esc(v.payment_method)}</span></td>
                            </tr>
                          `;
                        })
                        .join('')
                }
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;
  }

  function renderReports() {
    const m = state.reportMonth;
    const d = state.data;
    const monthVisits = d.visits.filter((v) => L.toKarachiDateStr(v.visit_at).startsWith(m));
    const visitIds = new Set(monthVisits.map((v) => v.id));
    const monthLines = d.visitLines.filter((l) => visitIds.has(l.visit_id));
    const monthRetail = d.productSales.filter((s) => L.toKarachiDateStr(s.created_at).startsWith(m));
    const monthExpenses = d.expenses.filter((e) => L.toKarachiDateStr(e.date).startsWith(m));
    const monthUsage = d.consumableUsage.filter((u) => L.toKarachiDateStr(u.used_at).startsWith(m));
    const monthPayouts = d.payoutEntries.filter((p) => L.toKarachiDateStr(p.date).startsWith(m));

    const summary = L.computeOwnerProfit({
      visits: monthVisits,
      visitLines: monthLines,
      productSales: monthRetail,
      products: d.products,
      expenses: monthExpenses,
      consumableUsage: monthUsage,
    });

    const empRows = L.buildEmployeeReportRows({
      employees: d.employees,
      visits: monthVisits,
      visitLines: monthLines,
      payoutEntries: monthPayouts,
    });

    document.getElementById('tab-reports').innerHTML = `
      <div class="card" style="margin-bottom: 20px; display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:12px;">
        <div style="display:flex; align-items:center; gap:12px;">
          <label for="report-month-input" style="font-weight:600; color:var(--muted);">Mahina Chunein:</label>
          <input id="report-month-input" class="input rect" style="width:auto;" type="month" value="${esc(m)}" />
        </div>
        <button id="export-csv-btn" class="btn-gold" type="button">Download CSV Report</button>
      </div>

      <div class="kpi-grid">
        <div class="card"><div class="kpi-label">Monthly Service Sales</div><div class="kpi-value gold">${L.formatPkr(summary.salesRs)}</div></div>
        <div class="card"><div class="kpi-label">Retail Margin</div><div class="kpi-value green">${L.formatPkr(summary.retailMarginRs)}</div></div>
        <div class="card"><div class="kpi-label">Expenses + Consumables</div><div class="kpi-value red">${L.formatPkr(summary.expensesRs + summary.consumableCostRs)}</div></div>
        <div class="card gold-border"><div class="kpi-label">Owner Net Profit</div><div class="kpi-value ${summary.ownerProfitRs >= 0 ? 'green' : 'red'}">${L.formatPkr(summary.ownerProfitRs)}</div></div>
      </div>

      <div class="card">
        <h3 class="section-title">Employee Hisaab (${esc(m)})</h3>
        <div class="table-wrap">
          <table>
            <thead>
              <tr><th>Employee</th><th>Pay Mode</th><th>Jobs</th><th>Sales</th><th>Staff Share</th><th>Owner Share</th><th>Tips</th><th>Paid Out</th></tr>
            </thead>
            <tbody>
              ${empRows
                .map(
                  (r) => `
                <tr>
                  <td><strong>${esc(r.name)}</strong></td>
                  <td><span class="badge badge-gold">${esc(r.payMode)}</span></td>
                  <td>${r.jobs}</td>
                  <td>${L.formatPkr(r.salesRs)}</td>
                  <td>${L.formatPkr(r.employeeShareRs)}</td>
                  <td>${L.formatPkr(r.ownerShareRs)}</td>
                  <td>${L.formatPkr(r.tipsRs)}</td>
                  <td>${L.formatPkr(r.paidRs)}</td>
                </tr>`,
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    document.getElementById('report-month-input').addEventListener('change', (e) => {
      state.reportMonth = e.target.value || state.reportMonth;
      renderReports();
    });
    document.getElementById('export-csv-btn').addEventListener('click', () => {
      const csv = L.generateCsvReport({
        monthLabel: m,
        summary,
        employeeRows: empRows,
        visits: monthVisits,
      });
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `cut-sense-report-${m}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    });
  }

  function renderClients() {
    const q = state.clientQuery.trim().toLowerCase();
    const clients = state.data.clients.filter((c) => {
      if (!q) return true;
      return (
        (c.name || '').toLowerCase().includes(q) ||
        (c.whatsapp || '').toLowerCase().includes(q) ||
        (c.email || '').toLowerCase().includes(q)
      );
    });
    const selected = state.selectedClientId
      ? state.data.clients.find((c) => c.id === state.selectedClientId)
      : null;
    const selectedVisits = selected
      ? state.data.visits.filter((v) => v.client_id === selected.id)
      : [];

    document.getElementById('tab-clients').innerHTML = `
      <div class="card" style="margin-bottom:20px;">
        <input id="client-search-input" class="input" type="search" placeholder="Search client by name, WhatsApp number, or email..." value="${esc(state.clientQuery)}" />
      </div>

      <div class="two-col">
        <div class="card">
          <h3 class="section-title">Clients (${clients.length})</h3>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Name</th><th>WhatsApp</th><th>WA Opt-in</th><th></th></tr></thead>
              <tbody>
                ${clients
                  .slice(0, 80)
                  .map(
                    (c) => `
                  <tr>
                    <td><strong>${esc(c.name)}</strong></td>
                    <td>${esc(c.whatsapp)}</td>
                    <td><span class="badge ${c.whatsapp_opt_in ? 'badge-green' : 'badge-muted'}">${c.whatsapp_opt_in ? 'Yes' : 'No'}</span></td>
                    <td><button class="btn-outline" data-client-id="${esc(c.id)}" type="button" style="padding:5px 12px; font-size:0.8rem;">History</button></td>
                  </tr>`,
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        </div>

        <div class="card">
          <h3 class="section-title">${selected ? `History: ${esc(selected.name)}` : 'Client History'}</h3>
          ${
            !selected
              ? '<p style="color:var(--muted);">Kisi bhi client ke saamne History dabaein.</p>'
              : selectedVisits.length === 0
                ? '<p style="color:var(--muted);">Abhi koi visit nahi hai.</p>'
                : `<div class="table-wrap"><table>
                    <thead><tr><th>Date</th><th>Service</th><th>Barber</th><th>Amount</th></tr></thead>
                    <tbody>
                      ${selectedVisits
                        .slice(0, 40)
                        .map(
                          (v) => `
                        <tr>
                          <td>${esc(L.toKarachiDateStr(v.visit_at))}</td>
                          <td>${esc(v.service)}</td>
                          <td>${esc(v.employee_name)}</td>
                          <td>${L.formatPkr(v.amount_rs)}</td>
                        </tr>`,
                        )
                        .join('')}
                    </tbody>
                  </table></div>`
          }
        </div>
      </div>
    `;

    const searchInput = document.getElementById('client-search-input');
    searchInput.addEventListener('input', (e) => {
      state.clientQuery = e.target.value;
      renderClients();
      const restored = document.getElementById('client-search-input');
      if (restored) {
        restored.focus();
        restored.setSelectionRange(restored.value.length, restored.value.length);
      }
    });
    document.querySelectorAll('[data-client-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.selectedClientId = btn.dataset.clientId;
        renderClients();
      });
    });
  }

  function renderEmployees() {
    const today = L.toKarachiDateStr(new Date());
    const d = state.data;
    const todaySessions = new Map();
    for (const ws of d.workSessions) {
      if (L.toKarachiDateStr(ws.clock_in) === today && !todaySessions.has(ws.employee_id)) {
        todaySessions.set(ws.employee_id, ws);
      }
    }
    const empNameMap = new Map(d.employees.map((e) => [e.id, e.name]));

    document.getElementById('tab-employees').innerHTML = `
      <div class="card" style="margin-bottom:20px;">
        <h3 class="section-title">Staff &amp; Today Attendance (${today})</h3>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Name</th><th>Phone / Email</th><th>Account Link</th><th>Pay Mode</th><th>Attendance Today</th></tr></thead>
            <tbody>
              ${d.employees
                .filter((e) => e.active !== false)
                .map((e) => {
                  const ws = todaySessions.get(e.id);
                  const attBadge = !ws
                    ? '<span class="badge badge-muted">Not clocked in</span>'
                    : ws.clock_out
                      ? `<span class="badge badge-gold">Out ${new Date(ws.clock_out).toLocaleTimeString('en-PK', { timeZone: 'Asia/Karachi', hour: '2-digit', minute: '2-digit' })}</span>`
                      : `<span class="badge badge-green">In ${new Date(ws.clock_in).toLocaleTimeString('en-PK', { timeZone: 'Asia/Karachi', hour: '2-digit', minute: '2-digit' })}</span>`;
                  const payLabel =
                    e.pay_mode === 'salary'
                      ? `Salary ${L.formatPkr(e.monthly_salary_rs)}`
                      : 'Commission 40%';
                  return `
                    <tr>
                      <td><strong>${esc(e.name)}</strong></td>
                      <td>${esc(e.phone)}<br><small style="color:var(--muted);">${esc(e.email || 'No email')}</small></td>
                      <td><span class="badge ${e.auth_user_id ? 'badge-green' : 'badge-red'}">${e.auth_user_id ? 'Linked' : 'Not linked'}</span></td>
                      <td><span class="badge badge-gold">${esc(payLabel)}</span></td>
                      <td>${attBadge}</td>
                    </tr>`;
                })
                .join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <h3 class="section-title">Recent Leave Requests</h3>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Employee</th><th>From</th><th>To</th><th>Reason</th><th>Status</th></tr></thead>
            <tbody>
              ${
                d.leaveRequests.length === 0
                  ? '<tr><td colspan="5" style="color:var(--muted);">Koi leave request nahi.</td></tr>'
                  : d.leaveRequests
                      .slice(0, 20)
                      .map(
                        (lr) => `
                      <tr>
                        <td>${esc(empNameMap.get(lr.employee_id) || 'Staff')}</td>
                        <td>${esc(lr.from_date)}</td>
                        <td>${esc(lr.to_date)}</td>
                        <td>${esc(lr.reason || '-')}</td>
                        <td><span class="badge ${lr.status === 'approved' ? 'badge-green' : lr.status === 'rejected' ? 'badge-red' : 'badge-gold'}">${esc(lr.status)}</span></td>
                      </tr>`,
                      )
                      .join('')
              }
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderStock() {
    const d = state.data;
    document.getElementById('tab-stock').innerHTML = `
      <div class="two-col">
        <div class="card">
          <h3 class="section-title">Retail Products (${d.products.length})</h3>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Product</th><th>Qty</th><th>Cost</th><th>Sell</th><th>Status</th></tr></thead>
              <tbody>
                ${d.products
                  .map((p) => {
                    const low = p.quantity <= (p.reorder_level || 0);
                    return `
                      <tr>
                        <td><strong>${esc(p.name)}</strong> (${esc(p.unit)})</td>
                        <td>${p.quantity}</td>
                        <td>${L.formatPkr(p.cost_price_rs)}</td>
                        <td>${L.formatPkr(p.selling_price_rs)}</td>
                        <td><span class="badge ${p.quantity < 0 ? 'badge-red' : low ? 'badge-gold' : 'badge-green'}">${p.quantity < 0 ? 'NEGATIVE' : low ? 'LOW STOCK' : 'OK'}</span></td>
                      </tr>`;
                  })
                  .join('')}
              </tbody>
            </table>
          </div>
        </div>

        <div class="card">
          <h3 class="section-title">Service Consumables (${d.consumables.length})</h3>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Item</th><th>Qty</th><th>Cost / Unit</th><th>Status</th></tr></thead>
              <tbody>
                ${d.consumables
                  .map((c) => {
                    const low = c.quantity <= (c.low_stock_level || 0);
                    return `
                      <tr>
                        <td><strong>${esc(c.name)}</strong> (${esc(c.unit)})</td>
                        <td>${c.quantity}</td>
                        <td>${L.formatPkr(c.cost_price_rs)}</td>
                        <td><span class="badge ${c.quantity < 0 ? 'badge-red' : low ? 'badge-gold' : 'badge-green'}">${c.quantity < 0 ? 'Stock Minus Mein' : low ? 'LOW STOCK' : 'OK'}</span></td>
                      </tr>`;
                  })
                  .join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;
  }

  function renderBookings() {
    const today = L.toKarachiDateStr(new Date());
    const d = state.data;
    const empMap = new Map(d.employees.map((e) => [e.id, e.name]));
    const clientMap = new Map(d.clients.map((c) => [c.id, c.name]));

    const todayBookings = d.bookings.filter((b) => String(b.date) === today);
    const todayQueue = d.queueEntries.filter((q) => String(q.queue_date) === today);

    document.getElementById('tab-bookings').innerHTML = `
      <div class="two-col">
        <div class="card">
          <h3 class="section-title">Aaj Ki Bookings (${today} • ${todayBookings.length})</h3>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Time</th><th>Client</th><th>Service</th><th>Barber</th><th>Status</th></tr></thead>
              <tbody>
                ${
                  todayBookings.length === 0
                    ? '<tr><td colspan="5" style="color:var(--muted);">Aaj koi online booking nahi hai.</td></tr>'
                    : todayBookings
                        .map(
                          (b) => `
                        <tr>
                          <td>${esc(String(b.time || '').slice(0, 5))}</td>
                          <td>${esc(clientMap.get(b.client_id) || 'Client')}</td>
                          <td>${esc(b.service)}</td>
                          <td>${esc(b.employee_id ? (empMap.get(b.employee_id) || 'Staff') : 'Any (Pool)')}</td>
                          <td><span class="badge badge-gold">${esc(b.status)}</span></td>
                        </tr>`,
                        )
                        .join('')
                }
              </tbody>
            </table>
          </div>
        </div>

        <div class="card">
          <h3 class="section-title">Live Token Queue (${todayQueue.length})</h3>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Token</th><th>Client</th><th>Kind</th><th>Service</th><th>Status</th></tr></thead>
              <tbody>
                ${
                  todayQueue.length === 0
                    ? '<tr><td colspan="5" style="color:var(--muted);">Aaj abhi queue khali hai.</td></tr>'
                    : todayQueue
                        .map(
                          (q) => `
                        <tr>
                          <td><strong style="color:var(--gold);">${esc(q.token_number)}</strong></td>
                          <td>${esc(q.client_name)}</td>
                          <td><span class="badge badge-muted">${esc(q.kind || 'walk_in')}</span></td>
                          <td>${esc(q.service)}</td>
                          <td><span class="badge ${q.state === 'in_service' ? 'badge-green' : 'badge-gold'}">${esc(q.state)}</span></td>
                        </tr>`,
                        )
                        .join('')
                }
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;
  }

  function renderSettings() {
    const bp = state.data.bookingPolicy;
    const wa = state.data.whatsappSettings;
    const wifi = state.data.wifiSettings;
    const activeEmployees = state.data.employees.filter((e) => e.active !== false);
    const chosenBarbers = new Set(bp.booking_barber_ids || []);
    const qrPayload = wifi.ssid ? L.wifiQrString({ ssid: wifi.ssid, password: wifi.password || '' }) : '';

    document.getElementById('tab-settings').innerHTML = `
      <div class="two-col">
        <!-- WiFi QR Settings -->
        <div class="card gold-border">
          <h3 class="section-title">Customer WiFi QR (App ke saath Sync)</h3>
          <div class="switch-row">
            <div><strong>Customer WiFi QR Show Karein</strong><br><small style="color:var(--muted);">Shop display &amp; print ke liye</small></div>
            <input id="wifi-enabled" class="switch-input" type="checkbox" ${wifi.enabled !== false ? 'checked' : ''} />
          </div>
          <div class="field" style="margin-top:12px;">
            <label for="wifi-ssid">WiFi Name (SSID)</label>
            <input id="wifi-ssid" class="input rect" type="text" value="${esc(wifi.ssid || '')}" placeholder="CutSense_5G" />
          </div>
          <div class="field">
            <label for="wifi-password">WiFi Password</label>
            <input id="wifi-password" class="input rect" type="text" value="${esc(wifi.password || '')}" placeholder="Router password" />
          </div>
          <div style="display:flex; gap:10px; flex-wrap:wrap; align-items:center;">
            <button id="save-wifi-btn" class="btn-gold" type="button">Save WiFi Settings</button>
            <button id="print-wifi-btn" class="btn-outline" type="button">Print WiFi QR Card</button>
          </div>
          <div id="wifi-save-msg" class="success-pill hidden" style="margin-top:10px;"></div>
          <div id="wifi-print-card" class="qr-preview ${qrPayload && wifi.enabled !== false ? '' : 'hidden'}">
            <div style="font-weight:800; font-size:1rem; margin-bottom:4px;">CUT SENSE SALON WiFi</div>
            <div style="font-size:0.82rem; margin-bottom:10px;">Network: <strong>${esc(wifi.ssid)}</strong></div>
            <div id="wifi-qr-box"></div>
            <div style="font-size:0.74rem; margin-top:8px;">Phone camera se scan karein</div>
          </div>
        </div>

        <!-- WhatsApp Toggles -->
        <div class="card">
          <h3 class="section-title">WhatsApp Free Toggles (wa.me)</h3>
          <div class="switch-row">
            <div><strong>Booking Confirmation Link</strong><br><small style="color:var(--muted);">Client confirm message toggle</small></div>
            <input id="wa-booking" class="switch-input" type="checkbox" ${wa.booking_confirmation !== false ? 'checked' : ''} />
          </div>
          <div class="switch-row">
            <div><strong>Sale Receipt Link</strong><br><small style="color:var(--muted);">Visit complete hone par receipt share</small></div>
            <input id="wa-receipt" class="switch-input" type="checkbox" ${wa.sale_receipt !== false ? 'checked' : ''} />
          </div>
          <div class="switch-row">
            <div><strong>Membership Expiry Reminder</strong><br><small style="color:var(--muted);">30-din membership khatam yaad-dihani</small></div>
            <input id="wa-expiry" class="switch-input" type="checkbox" ${wa.membership_expiry !== false ? 'checked' : ''} />
          </div>
          <button id="save-wa-btn" class="btn-gold" type="button" style="margin-top:14px;">Save WhatsApp Toggles</button>
          <div id="wa-save-msg" class="success-pill hidden" style="margin-top:10px;"></div>
        </div>
      </div>

      <!-- Booking Fairness Settings -->
      <div class="card">
        <h3 class="section-title">Booking Fairness Policy (Item 92 | Toggle-First)</h3>
        <div class="switch-row">
          <div><strong>Online Bookings Enabled</strong><br><small style="color:var(--muted);">Band ho to booking page closed notice dikhata hai</small></div>
          <input id="bp-enabled" class="switch-input" type="checkbox" ${bp.bookings_enabled !== false ? 'checked' : ''} />
        </div>
        <div class="switch-row">
          <div><strong>Held Chair (Promised Time Guard)</strong><br><small style="color:var(--muted);">Walk-in kabhi booked waqt aage nahi dhakelta</small></div>
          <input id="bp-hold-chair" class="switch-input" type="checkbox" ${bp.hold_chair !== false ? 'checked' : ''} />
        </div>
        <div class="switch-row">
          <div><strong>Pilot Mode</strong><br><small style="color:var(--muted);">Regular clients ke liye private booking mode</small></div>
          <input id="bp-pilot" class="switch-input" type="checkbox" ${bp.pilot_mode !== false ? 'checked' : ''} />
        </div>

        <div style="margin-top:16px;">
          <strong style="font-size:0.9rem; display:block; margin-bottom:8px;">Booking Barbers (Tap to toggle):</strong>
          <div class="chip-row" id="bp-barbers-chips">
            ${activeEmployees
              .map(
                (emp) => `
              <button type="button" class="toggle-chip ${chosenBarbers.has(emp.id) ? 'active' : ''}" data-barber-id="${esc(emp.id)}">${esc(emp.name)}</button>`,
              )
              .join('')}
          </div>
        </div>

        <div style="margin-top:16px;">
          <strong style="font-size:0.9rem; display:block; margin-bottom:8px;">Max Bookings Per Hour / Barber:</strong>
          <div class="chip-row" id="bp-cap-chips">
            ${[1, 2, 3, 4, 5]
              .map(
                (n) => `<button type="button" class="toggle-chip ${Number(bp.bookings_per_hour) === n ? 'active' : ''}" data-cap="${n}">${n}/hr</button>`,
              )
              .join('')}
          </div>
        </div>

        <div style="margin-top:16px;">
          <strong style="font-size:0.9rem; display:block; margin-bottom:8px;">Late Auto-Cancel Minutes:</strong>
          <div class="chip-row" id="bp-late-chips">
            ${[5, 10, 15, 20]
              .map(
                (m) => `<button type="button" class="toggle-chip ${Number(bp.late_cancel_minutes) === m ? 'active' : ''}" data-late="${m}">${m} min</button>`,
              )
              .join('')}
          </div>
        </div>

        <button id="save-bp-btn" class="btn-gold" type="button" style="margin-top:18px;">Save Booking Policy</button>
        <div id="bp-save-msg" class="success-pill hidden" style="margin-top:10px;"></div>
      </div>
    `;

    // Render scannable QR SVG if qrcode-generator loaded
    const qrBox = document.getElementById('wifi-qr-box');
    if (qrBox && qrPayload && typeof window.qrcode === 'function') {
      const qr = window.qrcode(0, 'M');
      qr.addData(qrPayload);
      qr.make();
      qrBox.innerHTML = qr.createSvgTag({ cellSize: 5, margin: 2 });
    } else if (qrBox && qrPayload) {
      qrBox.textContent = qrPayload;
    }

    document.getElementById('print-wifi-btn').addEventListener('click', () => window.print());

    document.getElementById('save-wifi-btn').addEventListener('click', async () => {
      const msg = document.getElementById('wifi-save-msg');
      msg.classList.add('hidden');
      try {
        const saved = await restUpsert('wifi_settings', {
          shop_id: cfg.shopId,
          ssid: document.getElementById('wifi-ssid').value.trim(),
          password: document.getElementById('wifi-password').value,
          enabled: document.getElementById('wifi-enabled').checked,
          updated_at: new Date().toISOString(),
        });
        state.data.wifiSettings = saved || state.data.wifiSettings;
        renderSettings();
        const freshMsg = document.getElementById('wifi-save-msg');
        freshMsg.textContent = 'WiFi settings saved & synced!';
        freshMsg.classList.remove('hidden');
      } catch (err) {
        showGlobalError(err.message);
      }
    });

    document.getElementById('save-wa-btn').addEventListener('click', async () => {
      const msg = document.getElementById('wa-save-msg');
      msg.classList.add('hidden');
      try {
        const saved = await restUpsert('whatsapp_settings', {
          shop_id: cfg.shopId,
          booking_confirmation: document.getElementById('wa-booking').checked,
          sale_receipt: document.getElementById('wa-receipt').checked,
          membership_expiry: document.getElementById('wa-expiry').checked,
          updated_at: new Date().toISOString(),
        });
        state.data.whatsappSettings = saved || state.data.whatsappSettings;
        msg.textContent = 'WhatsApp toggles saved & synced!';
        msg.classList.remove('hidden');
      } catch (err) {
        showGlobalError(err.message);
      }
    });

    document.querySelectorAll('[data-barber-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.barberId;
        const set = new Set(state.data.bookingPolicy.booking_barber_ids || []);
        if (set.has(id)) set.delete(id);
        else set.add(id);
        state.data.bookingPolicy.booking_barber_ids = Array.from(set);
        btn.classList.toggle('active');
      });
    });

    document.querySelectorAll('[data-cap]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.data.bookingPolicy.bookings_per_hour = Number(btn.dataset.cap);
        document.querySelectorAll('[data-cap]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
      });
    });

    document.querySelectorAll('[data-late]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.data.bookingPolicy.late_cancel_minutes = Number(btn.dataset.late);
        document.querySelectorAll('[data-late]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
      });
    });

    document.getElementById('save-bp-btn').addEventListener('click', async () => {
      const msg = document.getElementById('bp-save-msg');
      msg.classList.add('hidden');
      try {
        const saved = await restUpsert('booking_policy', {
          shop_id: cfg.shopId,
          bookings_enabled: document.getElementById('bp-enabled').checked,
          booking_barber_ids: state.data.bookingPolicy.booking_barber_ids || [],
          bookings_per_hour: state.data.bookingPolicy.bookings_per_hour || 1,
          hold_chair: document.getElementById('bp-hold-chair').checked,
          pilot_mode: document.getElementById('bp-pilot').checked,
          late_cancel_minutes: state.data.bookingPolicy.late_cancel_minutes || 10,
          updated_at: new Date().toISOString(),
        });
        state.data.bookingPolicy = saved || state.data.bookingPolicy;
        msg.textContent = 'Booking fairness policy saved & synced!';
        msg.classList.remove('hidden');
      } catch (err) {
        showGlobalError(err.message);
      }
    });
  }

  // Event wiring
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  document.getElementById('refresh-btn').addEventListener('click', refreshAll);

  document.getElementById('logout-btn').addEventListener('click', () => {
    clearSession();
    showLoginView('');
  });

  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    showLoginError('');
    loginSubmit.disabled = true;
    loginSubmit.textContent = 'Checking owner access...';
    try {
      const session = await signInWithPassword(loginEmail.value, loginPassword.value);
      await verifyAndEnterDashboard(session);
    } catch (err) {
      showLoginError(err.message);
    } finally {
      loginSubmit.disabled = false;
      loginSubmit.textContent = 'Sign In as Owner';
    }
  });

  // Auto-restore owner session if valid
  (async function boot() {
    switchTab('dashboard');
    const existing = loadStoredSession();
    if (existing && existing.access_token && existing.user) {
      try {
        await verifyAndEnterDashboard(existing);
      } catch (_) {
        clearSession();
        showLoginView('');
      }
    }
  })();
})();
