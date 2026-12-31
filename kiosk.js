(function () {
  'use strict';

  const cfg = window.CUT_SENSE_CONFIG;
  const L = window.CutSenseKioskLogic;
  const AUTO_CLEAR_MS = 30000;

  const phoneInput = document.getElementById('kiosk-phone');
  const lookupBtn = document.getElementById('kiosk-lookup-btn');
  const statusMsg = document.getElementById('kiosk-status');

  const stepLookup = document.getElementById('step-lookup');
  const stepConfirm = document.getElementById('step-confirm');
  const stepToken = document.getElementById('step-token');

  const clientNameEl = document.getElementById('kiosk-client-name');
  const membershipBadgeEl = document.getElementById('kiosk-membership-badge');
  const serviceSelect = document.getElementById('kiosk-service');
  const issueBtn = document.getElementById('kiosk-issue-btn');
  const backBtn = document.getElementById('kiosk-back-btn');

  const tokenNumberEl = document.getElementById('kiosk-token-number');
  const tokenClientEl = document.getElementById('kiosk-token-client');
  const tokenServiceEl = document.getElementById('kiosk-token-service');
  const tokenNoteEl = document.getElementById('kiosk-token-note');
  const doneBtn = document.getElementById('kiosk-done-btn');

  const wifiBtn = document.getElementById('kiosk-wifi-btn');
  const wifiModal = document.getElementById('wifi-modal');
  const wifiSsidEl = document.getElementById('wifi-ssid-label');
  const wifiQrBox = document.getElementById('wifi-qr-box');
  const wifiCloseBtn = document.getElementById('wifi-close-btn');

  let currentPhone = '';
  let currentWifiClaim = '';

  const screenAutoClear = L.createAutoClearController(resetToStart, AUTO_CLEAR_MS);
  const wifiAutoClear = L.createAutoClearController(closeWifiModal, AUTO_CLEAR_MS);

  async function callRpc(fnName, body) {
    const res = await fetch(`${cfg.supabaseUrl}/rest/v1/rpc/${fnName}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: cfg.supabaseAnonKey,
        Authorization: `Bearer ${cfg.supabaseAnonKey}`,
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const err = new Error(`RPC ${fnName} failed: ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return res.json();
  }

  function showStep(step) {
    stepLookup.classList.toggle('hidden', step !== 'lookup');
    stepConfirm.classList.toggle('hidden', step !== 'confirm');
    stepToken.classList.toggle('hidden', step !== 'token');
  }

  function resetToStart() {
    screenAutoClear.cancel();
    currentPhone = '';
    currentWifiClaim = '';
    phoneInput.value = '';
    statusMsg.textContent = '';
    statusMsg.classList.add('hidden');
    membershipBadgeEl.classList.add('hidden');
    membershipBadgeEl.textContent = '';
    showStep('lookup');
  }

  function showStatus(msg) {
    statusMsg.textContent = msg;
    statusMsg.classList.remove('hidden');
  }

  function populateServices(preselected) {
    const all = [
      ...(cfg.packages || []).map((p) => p.name),
      ...(cfg.singleServices || []),
      'Walk-in',
    ];
    serviceSelect.innerHTML = '';
    if (preselected && !all.includes(preselected)) {
      all.unshift(preselected);
    }
    for (const name of all) {
      const opt = document.createElement('option');
      opt.value = name;
      opt.textContent = name;
      if (preselected && name === preselected) {
        opt.selected = true;
      }
      serviceSelect.appendChild(opt);
    }
  }

  async function handleLookup() {
    const norm = L.normalizeWhatsappPk(phoneInput.value);
    if (norm.length < 10) {
      showStatus('Sahih WhatsApp number likhein (masalan 03083051009).');
      return;
    }
    lookupBtn.disabled = true;
    statusMsg.classList.add('hidden');
    try {
      const raw = await callRpc('kiosk_lookup_client', {
        p_shop_id: cfg.shopId,
        p_whatsapp: norm,
      });
      const state = L.formatLookupState(raw);
      if (!state.found) {
        showStatus(state.neutralMessage);
        screenAutoClear.schedule();
        return;
      }
      currentPhone = norm;
      clientNameEl.textContent = state.clientName;
      const badgeText = L.formatMembershipBadge(state.membershipDaysLeft);
      if (badgeText) {
        membershipBadgeEl.textContent = badgeText;
        membershipBadgeEl.classList.remove('hidden');
      } else {
        membershipBadgeEl.textContent = '';
        membershipBadgeEl.classList.add('hidden');
      }

      if (state.todayToken) {
        renderTokenScreen({
          tokenNumber: state.todayToken,
          clientName: state.clientName,
          service: state.lastService,
          alreadyIssued: true,
          wifiClaimCode: state.wifiClaimCode || '',
        });
        return;
      }

      populateServices(state.lastService);
      showStep('confirm');
      screenAutoClear.schedule();
    } catch (err) {
      if (err && err.status === 429) {
        showStatus('Bohat zyada koshishain — thori der baad dobara koshish karein.');
      } else {
        showStatus('Rabta nahi ho saka. Dobara koshish karein.');
      }
    } finally {
      lookupBtn.disabled = false;
    }
  }

  function renderTokenScreen({ tokenNumber, clientName, service, alreadyIssued, wifiClaimCode }) {
    currentWifiClaim = wifiClaimCode || '';
    tokenNumberEl.textContent = tokenNumber;
    tokenClientEl.textContent = clientName;
    tokenServiceEl.textContent = service || 'Walk-in';
    tokenNoteEl.textContent = alreadyIssued
      ? 'Aap ka aaj ka token pehle se bana hua hai.'
      : 'Aap ka token ban gaya hai. TV screen par apna number dekhein.';
    showStep('token');
    screenAutoClear.schedule();
  }

  async function handleIssueToken() {
    if (!currentPhone) return;
    issueBtn.disabled = true;
    try {
      const res = await callRpc('kiosk_issue_token', {
        p_shop_id: cfg.shopId,
        p_whatsapp: currentPhone,
        p_service: serviceSelect.value,
      });
      if (res && res.found) {
        renderTokenScreen({
          tokenNumber: res.token_number,
          clientName: res.client_name,
          service: res.service,
          alreadyIssued: Boolean(res.already_issued),
          wifiClaimCode: res.wifi_claim_code || '',
        });
      }
    } catch (err) {
      if (err && err.status === 429) {
        showStatus('Bohat zyada koshishain — thori der baad dobara koshish karein.');
      } else {
        showStatus('Token nahi ban saka. Staff se rabta karein.');
      }
    } finally {
      issueBtn.disabled = false;
    }
  }

  function closeWifiModal() {
    wifiAutoClear.cancel();
    wifiModal.classList.add('hidden');
    wifiQrBox.innerHTML = '';
  }

  async function openWifiModal() {
    if (!currentWifiClaim) {
      wifiSsidEl.textContent = 'Pehle apna token lein, phir Shop WiFi QR khule ga.';
      wifiQrBox.innerHTML = '';
      wifiModal.classList.remove('hidden');
      wifiAutoClear.schedule();
      return;
    }
    wifiQrBox.innerHTML = '<p style="color:#AEB6C2;">Loading WiFi QR...</p>';
    wifiModal.classList.remove('hidden');
    wifiAutoClear.schedule();
    try {
      const data = await callRpc('get_kiosk_wifi_for_token', {
        p_shop_id: cfg.shopId,
        p_claim_code: currentWifiClaim,
      });
      const model = L.buildWifiModalModel(data);
      if (!model.visible) {
        wifiSsidEl.textContent = 'Shop WiFi abhi band hai';
        wifiQrBox.innerHTML = '';
        return;
      }
      wifiSsidEl.textContent = `Network: ${model.ssid}`;
      if (typeof window.qrcode === 'function') {
        const qr = window.qrcode(0, 'M');
        qr.addData(model.qrPayload);
        qr.make();
        wifiQrBox.innerHTML = qr.createSvgTag({ cellSize: 6, margin: 4 });
      } else {
        wifiQrBox.textContent = 'QR ready';
      }
    } catch (_) {
      wifiSsidEl.textContent = 'WiFi QR load nahi ho saka';
      wifiQrBox.innerHTML = '';
    }
  }

  document.querySelectorAll('[data-key]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const k = btn.getAttribute('data-key');
      if (k === 'back') {
        phoneInput.value = phoneInput.value.slice(0, -1);
      } else if (k === 'clear') {
        phoneInput.value = '';
      } else if (phoneInput.value.length < 15) {
        phoneInput.value += k;
      }
    });
  });

  lookupBtn.addEventListener('click', handleLookup);
  issueBtn.addEventListener('click', handleIssueToken);
  backBtn.addEventListener('click', () => screenAutoClear.doneNow());
  doneBtn.addEventListener('click', () => screenAutoClear.doneNow());
  wifiBtn.addEventListener('click', openWifiModal);
  wifiCloseBtn.addEventListener('click', () => wifiAutoClear.doneNow());
})();
