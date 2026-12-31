(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.CutSenseKioskLogic = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function normalizeWhatsappPk(raw) {
    let digits = String(raw || '').replace(/\D/g, '');
    if (digits.startsWith('0')) {
      digits = digits.slice(1);
    }
    if (digits.length === 10 && digits.startsWith('3')) {
      digits = '92' + digits;
    }
    return digits;
  }

  function formatLookupState(rpcResult) {
    if (!rpcResult || rpcResult.found !== true) {
      return {
        found: false,
        neutralMessage: 'Number check kar lein ya counter par staff se rabta karein.',
      };
    }
    return {
      found: true,
      clientName: String(rpcResult.client_name || 'Guest'),
      lastService: rpcResult.last_service ? String(rpcResult.last_service) : 'Walk-in',
      membershipDaysLeft:
        typeof rpcResult.membership_days_left === 'number' &&
        rpcResult.membership_days_left >= 0
          ? rpcResult.membership_days_left
          : null,
      todayToken: rpcResult.today_token ? String(rpcResult.today_token) : null,
      wifiClaimCode: rpcResult.wifi_claim_code ? String(rpcResult.wifi_claim_code) : null,
    };
  }

  function formatMembershipBadge(daysLeft) {
    if (typeof daysLeft !== 'number' || !Number.isFinite(daysLeft) || daysLeft < 0) {
      return null;
    }
    return `Membership: ${daysLeft} din baaki`;
  }

  function buildWifiModalModel(wifiData) {
    if (!wifiData || wifiData.enabled !== true || !wifiData.ssid || !wifiData.qr_payload) {
      return {
        visible: false,
        ssid: null,
        qrPayload: null,
      };
    }
    return {
      visible: true,
      ssid: String(wifiData.ssid),
      qrPayload: String(wifiData.qr_payload),
    };
  }

  function createAutoClearController(onClear, delayMs = 30000) {
    let timerId = null;
    function schedule() {
      cancel();
      timerId = setTimeout(() => {
        timerId = null;
        onClear();
      }, delayMs);
    }
    function cancel() {
      if (timerId !== null) {
        clearTimeout(timerId);
        timerId = null;
      }
    }
    function doneNow() {
      cancel();
      onClear();
    }
    return { schedule, cancel, doneNow };
  }

  return {
    normalizeWhatsappPk,
    formatLookupState,
    formatMembershipBadge,
    buildWifiModalModel,
    createAutoClearController,
  };
});
