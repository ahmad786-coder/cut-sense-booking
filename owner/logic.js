(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.CutSenseOwnerLogic = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /**
   * Formats an ISO timestamp or Date into YYYY-MM-DD in Asia/Karachi (+05:00).
   */
  function toKarachiDateStr(input) {
    if (!input && input !== 0) return '';
    if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.trim())) {
      return input.trim();
    }
    const d = input instanceof Date ? input : new Date(input);
    if (Number.isNaN(d.getTime())) return '';
    const pkt = new Date(d.getTime() + 5 * 60 * 60 * 1000);
    return pkt.toISOString().slice(0, 10);
  }

  /**
   * Half-up 40% employee share matching app `computeEmployeeShareRs`.
   */
  function computeEmployeeShareRs(amountRs) {
    const safe = Math.max(0, Math.trunc(Number(amountRs) || 0));
    return Math.floor((safe * 40 + 50) / 100);
  }

  /**
   * Verifies that a signed-in profile belongs to an active Shop Owner / Co-Owner.
   * Rejects employee and client accounts cleanly.
   */
  function assertOwnerProfile(profile, expectedShopId) {
    if (!profile) {
      return {
        allowed: false,
        reason: 'Profile nahi mili. Dobara login karein ya Shop Owner se rabta karein.',
      };
    }
    if (expectedShopId && profile.shop_id && profile.shop_id !== expectedShopId) {
      return {
        allowed: false,
        reason: 'Yeh account is shop se munsalik nahi hai.',
      };
    }
    const role = String(profile.role || '').trim().toLowerCase();
    if (role !== 'owner') {
      return {
        allowed: false,
        reason:
          'Sirf Shop Owner ya Co-Owner web dashboard khol sakta hai. Employee aur Client accounts ko ijazat nahi hai.',
      };
    }
    if (profile.active === false) {
      return {
        allowed: false,
        reason: 'Aapka account deactivate kar diya gaya hai.',
      };
    }
    const status = String(profile.status || 'active').trim().toLowerCase();
    if (status && status !== 'active') {
      return {
        allowed: false,
        reason: 'Aapka account abhi active nahi hai.',
      };
    }
    return { allowed: true, reason: null };
  }

  /**
   * Exact Item 86 + Item 87 app profit formula:
   * ownerProfitRs = ownerShareRs (60% per line w/ remainder)
   *               + retailMarginRs (sell - cost)
   *               - expensesRs
   *               - consumableCostRs (consumable usage on PAID visits)
   * Pending visits & tips are excluded.
   */
  function computeOwnerProfit({
    visits = [],
    visitLines = [],
    productSales = [],
    products = [],
    expenses = [],
    consumableUsage = [],
  } = {}) {
    let salesRs = 0;
    let ownerShareRs = 0;
    let staffShareRs = 0;
    let productCostRs = 0;
    let consumableCostRs = 0;
    const paidVisitIds = new Set();

    const linesByVisit = new Map();
    for (const line of visitLines) {
      const vid = line && line.visit_id;
      if (!vid) continue;
      if (!linesByVisit.has(vid)) linesByVisit.set(vid, []);
      linesByVisit.get(vid).push(line);
    }

    for (const visit of visits) {
      if (!visit) continue;
      const status = String(visit.payment_status || '').trim().toLowerCase();
      const method = String(visit.payment_method || '').trim().toLowerCase();
      if (status === 'pending' || method === 'pending') continue;

      const amount = Math.max(0, Math.trunc(Number(visit.amount_rs) || 0));
      salesRs += amount;
      if (visit.id) paidVisitIds.add(visit.id);
      productCostRs += Math.max(0, Math.trunc(Number(visit.product_cost_rs) || 0));

      const lines = visit.id ? linesByVisit.get(visit.id) : null;
      if (lines && lines.length > 0) {
        for (const line of lines) {
          const net = Math.max(0, Math.trunc(Number(line.net_rs) || 0));
          const hasSavedShares =
            line.owner_share_rs != null &&
            line.employee_share_rs != null &&
            (Number(line.owner_share_rs) > 0 || Number(line.employee_share_rs) > 0 || net === 0);
          if (hasSavedShares) {
            ownerShareRs += Math.max(0, Math.trunc(Number(line.owner_share_rs) || 0));
            staffShareRs += Math.max(0, Math.trunc(Number(line.employee_share_rs) || 0));
          } else {
            const emp = computeEmployeeShareRs(net);
            staffShareRs += emp;
            ownerShareRs += net - emp;
          }
        }
      } else {
        const emp = computeEmployeeShareRs(amount);
        staffShareRs += emp;
        ownerShareRs += amount - emp;
      }
    }

    const productById = new Map();
    for (const p of products) {
      if (p && p.id) productById.set(p.id, p);
    }

    let retailSalesRs = 0;
    let retailMarginRs = 0;
    for (const sale of productSales) {
      if (!sale) continue;
      const qty = Math.max(0, Math.trunc(Number(sale.qty) || 0));
      const total = Math.max(0, Math.trunc(Number(sale.total_amount_rs) || 0));
      retailSalesRs += total;
      let unitCost = sale.unit_cost_price_rs;
      if (unitCost == null && sale.product_id && productById.has(sale.product_id)) {
        unitCost = productById.get(sale.product_id).cost_price_rs;
      }
      const costTotal = Math.max(0, Math.trunc(Number(unitCost) || 0)) * qty;
      retailMarginRs += total - costTotal;
    }

    let expensesRs = 0;
    for (const exp of expenses) {
      if (!exp) continue;
      expensesRs += Math.max(0, Math.trunc(Number(exp.amount_rs) || 0));
    }

    for (const usage of consumableUsage) {
      if (!usage) continue;
      if (!usage.visit_id || !paidVisitIds.has(usage.visit_id)) continue;
      consumableCostRs += Math.max(0, Math.trunc(Number(usage.cost_rs) || 0));
    }

    const ownerProfitRs =
      ownerShareRs + retailMarginRs - expensesRs - consumableCostRs;

    return {
      salesRs,
      retailSalesRs,
      ownerShareRs,
      staffShareRs,
      retailMarginRs,
      productCostRs,
      consumableCostRs,
      expensesRs,
      ownerProfitRs,
    };
  }

  /**
   * Computes daily Galla (expected cash drawer) matching the app formula.
   */
  function computeGallaSummary({
    visits = [],
    paymentParts = [],
    productSales = [],
    payoutEntries = [],
    expenses = [],
    gallaClose = null,
  } = {}) {
    let cashSalesRs = 0;
    let onlineSalesRs = 0;

    function addMethodAmount(methodRaw, amt) {
      const safe = Math.max(0, Math.trunc(Number(amt) || 0));
      if (safe <= 0) return;
      const m = String(methodRaw || 'cash').trim().toLowerCase();
      if (m === 'gift_card') return;
      if (m === 'cash') {
        cashSalesRs += safe;
      } else {
        onlineSalesRs += safe;
      }
    }

    const partsByVisit = new Map();
    for (const part of paymentParts) {
      if (!part || !part.visit_id) continue;
      if (!partsByVisit.has(part.visit_id)) partsByVisit.set(part.visit_id, []);
      partsByVisit.get(part.visit_id).push(part);
    }

    for (const visit of visits) {
      if (!visit) continue;
      const status = String(visit.payment_status || '').trim().toLowerCase();
      const method = String(visit.payment_method || '').trim().toLowerCase();
      if (status === 'pending' || method === 'pending') continue;

      const parts = visit.id ? partsByVisit.get(visit.id) : null;
      if (parts && parts.length > 0) {
        for (const p of parts) addMethodAmount(p.method, p.amount_rs);
      } else {
        addMethodAmount(visit.payment_method, visit.amount_rs);
      }
    }

    for (const sale of productSales) {
      if (!sale) continue;
      let parts = sale.payment_parts_json;
      if (typeof parts === 'string' && parts.trim()) {
        try {
          parts = JSON.parse(parts);
        } catch (_) {
          parts = null;
        }
      }
      if (Array.isArray(parts) && parts.length > 0) {
        for (const p of parts) addMethodAmount(p.method, p.amount_rs);
      } else {
        addMethodAmount(sale.payment_method, sale.total_amount_rs);
      }
    }

    let cashPayoutsRs = 0;
    let onlinePayoutsRs = 0;
    for (const entry of payoutEntries) {
      if (!entry) continue;
      const amt = Math.trunc(Number(entry.amount_rs) || 0);
      const src = String(entry.payment_source || 'cash').trim().toLowerCase();
      if (src === 'cash') cashPayoutsRs += amt;
      else onlinePayoutsRs += amt;
    }

    let cashExpensesRs = 0;
    let onlineExpensesRs = 0;
    for (const exp of expenses) {
      if (!exp) continue;
      const amt = Math.max(0, Math.trunc(Number(exp.amount_rs) || 0));
      const src = String(exp.payment_source || 'cash').trim().toLowerCase();
      if (src === 'cash') cashExpensesRs += amt;
      else onlineExpensesRs += amt;
    }

    const expectedCashRs = cashSalesRs - cashPayoutsRs - cashExpensesRs;

    return {
      cashSalesRs,
      onlineSalesRs,
      cashPayoutsRs,
      onlinePayoutsRs,
      cashExpensesRs,
      onlineExpensesRs,
      expectedCashRs,
      isClosed: Boolean(gallaClose),
      countedCashRs: gallaClose ? gallaClose.counted_cash_rs : null,
      differenceRs: gallaClose ? gallaClose.difference_rs : null,
    };
  }

  /**
   * Builds per-employee breakdown rows for Reports screen.
   */
  function buildEmployeeReportRows({
    employees = [],
    visits = [],
    visitLines = [],
    payoutEntries = [],
  } = {}) {
    const byId = new Map();
    for (const emp of employees) {
      if (!emp || !emp.id) continue;
      byId.set(emp.id, {
        id: emp.id,
        name: emp.name || 'Unnamed',
        payMode: emp.pay_mode || 'commission',
        jobs: 0,
        salesRs: 0,
        employeeShareRs: 0,
        ownerShareRs: 0,
        tipsRs: 0,
        paidRs: 0,
      });
    }

    function ensureRow(empId, fallbackName) {
      if (!byId.has(empId)) {
        byId.set(empId, {
          id: empId,
          name: fallbackName || 'Staff',
          payMode: 'commission',
          jobs: 0,
          salesRs: 0,
          employeeShareRs: 0,
          ownerShareRs: 0,
          tipsRs: 0,
          paidRs: 0,
        });
      }
      return byId.get(empId);
    }

    const linesByVisit = new Map();
    for (const l of visitLines) {
      if (!l || !l.visit_id) continue;
      if (!linesByVisit.has(l.visit_id)) linesByVisit.set(l.visit_id, []);
      linesByVisit.get(l.visit_id).push(l);
    }

    for (const v of visits) {
      if (!v) continue;
      const status = String(v.payment_status || '').trim().toLowerCase();
      const method = String(v.payment_method || '').trim().toLowerCase();
      if (status === 'pending' || method === 'pending') continue;

      const lines = v.id ? linesByVisit.get(v.id) : null;
      if (lines && lines.length > 0) {
        const seenInVisit = new Set();
        for (const l of lines) {
          const eid = l.employee_id || v.employee_id;
          if (!eid) continue;
          const row = ensureRow(eid, v.employee_name);
          if (!seenInVisit.has(eid)) {
            row.jobs += 1;
            seenInVisit.add(eid);
          }
          const net = Math.max(0, Math.trunc(Number(l.net_rs) || 0));
          row.salesRs += net;
          if (l.employee_share_rs != null || l.owner_share_rs != null) {
            row.employeeShareRs += Math.max(0, Math.trunc(Number(l.employee_share_rs) || 0));
            row.ownerShareRs += Math.max(0, Math.trunc(Number(l.owner_share_rs) || 0));
          } else {
            const empShare = computeEmployeeShareRs(net);
            row.employeeShareRs += empShare;
            row.ownerShareRs += net - empShare;
          }
          row.tipsRs += Math.max(0, Math.trunc(Number(l.tip_rs) || 0));
        }
      } else if (v.employee_id) {
        const row = ensureRow(v.employee_id, v.employee_name);
        const amt = Math.max(0, Math.trunc(Number(v.amount_rs) || 0));
        const empShare = computeEmployeeShareRs(amt);
        row.jobs += 1;
        row.salesRs += amt;
        row.employeeShareRs += empShare;
        row.ownerShareRs += amt - empShare;
        row.tipsRs += Math.max(0, Math.trunc(Number(v.tip_rs) || 0));
      }
    }

    for (const p of payoutEntries) {
      if (!p || !p.employee_id) continue;
      const row = ensureRow(p.employee_id, 'Staff');
      row.paidRs += Math.trunc(Number(p.amount_rs) || 0);
    }

    return Array.from(byId.values()).sort((a, b) => b.salesRs - a.salesRs);
  }

  function csvEscape(value) {
    const str = value == null ? '' : String(value);
    if (/[",\r\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  /**
   * Generates RFC-4180 CSV report containing monthly profit summary and visits.
   */
  function generateCsvReport({ monthLabel = '', summary, employeeRows = [], visits = [] } = {}) {
    const lines = [];
    lines.push(['Cut Sense Salon Owner Report', monthLabel].map(csvEscape).join(','));
    if (summary) {
      lines.push('');
      lines.push('Metric,Amount (Rs)');
      lines.push(`Service Sales,${summary.salesRs}`);
      lines.push(`Owner 60% Share,${summary.ownerShareRs}`);
      lines.push(`Staff 40% Share,${summary.staffShareRs}`);
      lines.push(`Retail Margin,${summary.retailMarginRs}`);
      lines.push(`Expenses,${summary.expensesRs}`);
      lines.push(`Consumables Used,${summary.consumableCostRs}`);
      lines.push(`Net Owner Profit,${summary.ownerProfitRs}`);
    }
    if (employeeRows.length > 0) {
      lines.push('');
      lines.push('Employee,Pay Mode,Jobs,Sales Rs,Staff Share Rs,Owner Share Rs,Tips Rs,Paid Out Rs');
      for (const r of employeeRows) {
        lines.push(
          [r.name, r.payMode, r.jobs, r.salesRs, r.employeeShareRs, r.ownerShareRs, r.tipsRs, r.paidRs]
            .map(csvEscape)
            .join(','),
        );
      }
    }
    lines.push('');
    lines.push('Date (PKT),Service,Employee,Amount Rs,Tip Rs,Payment Method,Status,Notes');
    for (const v of visits) {
      lines.push(
        [
          toKarachiDateStr(v.visit_at),
          v.service || '',
          v.employee_name || '',
          v.amount_rs ?? 0,
          v.tip_rs ?? 0,
          v.payment_method || '',
          v.payment_status || 'paid',
          v.notes || '',
        ]
          .map(csvEscape)
          .join(','),
      );
    }
    return lines.join('\r\n');
  }

  /**
   * Standard WiFi QR payload matching `wifiQrString` in Dart.
   */
  function wifiQrString({ ssid = '', password = '', security = 'WPA' } = {}) {
    const escape = (val) => String(val).replace(/[\\;,:"]/g, (m) => `\\${m}`);
    return `WIFI:T:${security};S:${escape(ssid)};P:${escape(password)};;`;
  }

  function formatPkr(amount) {
    const n = Math.trunc(Number(amount) || 0);
    const sign = n < 0 ? '-' : '';
    return `${sign}Rs ${Math.abs(n).toLocaleString('en-US')}`;
  }

  return {
    toKarachiDateStr,
    computeEmployeeShareRs,
    assertOwnerProfile,
    computeOwnerProfit,
    computeGallaSummary,
    buildEmployeeReportRows,
    generateCsvReport,
    wifiQrString,
    formatPkr,
  };
});
