const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const logic = require('../owner/logic.js');

const SHOP_ID = 'c075e05e-0001-4000-8000-000000000001';
const ownerDir = path.resolve(__dirname, '..', 'owner');

test('assertOwnerProfile rejects employee and client accounts', () => {
  const emp = logic.assertOwnerProfile(
    { id: 'u1', shop_id: SHOP_ID, role: 'employee', active: true, status: 'active' },
    SHOP_ID,
  );
  assert.equal(emp.allowed, false);
  assert.match(emp.reason, /Employee|Owner/i);

  const client = logic.assertOwnerProfile(
    { id: 'u2', shop_id: SHOP_ID, role: 'client', active: true, status: 'active' },
    SHOP_ID,
  );
  assert.equal(client.allowed, false);

  const inactiveOwner = logic.assertOwnerProfile(
    { id: 'u3', shop_id: SHOP_ID, role: 'owner', active: false, status: 'active' },
    SHOP_ID,
  );
  assert.equal(inactiveOwner.allowed, false);
});

test('assertOwnerProfile accepts active owner and co-owner for the shop', () => {
  const primary = logic.assertOwnerProfile(
    { id: 'u1', shop_id: SHOP_ID, role: 'owner', active: true, status: 'active' },
    SHOP_ID,
  );
  assert.equal(primary.allowed, true);

  const coOwner = logic.assertOwnerProfile(
    { id: 'u2', shop_id: SHOP_ID, role: 'owner', active: true, status: 'active' },
    SHOP_ID,
  );
  assert.equal(coOwner.allowed, true);
});

test('computeOwnerProfit matches exact app formula (60% per line + retail margin - expenses - consumables)', () => {
  const summary = logic.computeOwnerProfit({
    visits: [
      // Paid multi-line visit: 499 + 1000 = 1499 (with tip 100 excluded)
      { id: 'v1', amount_rs: 1499, tip_rs: 100, payment_status: 'paid', payment_method: 'Cash' },
      // Pending visit must be excluded completely
      { id: 'v2', amount_rs: 999, payment_status: 'pending', payment_method: 'pending' },
    ],
    visitLines: [
      // 499 -> emp 200, owner 299; 1000 -> emp 400, owner 600
      { visit_id: 'v1', net_rs: 499, owner_share_rs: 299, employee_share_rs: 200 },
      { visit_id: 'v1', net_rs: 1000, owner_share_rs: 600, employee_share_rs: 400 },
    ],
    productSales: [
      // Retail total 600, qty 2, cost_price_rs from product fallback = 150 -> margin = 600 - 300 = 300
      { id: 'ps1', product_id: 'p1', qty: 2, total_amount_rs: 600 },
    ],
    products: [{ id: 'p1', cost_price_rs: 150 }],
    expenses: [{ id: 'ex1', amount_rs: 250 }],
    consumableUsage: [
      { id: 'cu1', visit_id: 'v1', cost_rs: 45 },
      // Pending visit consumable usage excluded (matches OwnerProfitCalculator)
      { id: 'cu2', visit_id: 'v2', cost_rs: 90 },
    ],
  });

  assert.equal(summary.salesRs, 1499);
  assert.equal(summary.ownerShareRs, 899); // 299 + 600
  assert.equal(summary.staffShareRs, 600); // 200 + 400
  assert.equal(summary.retailMarginRs, 300); // 600 - 2*150
  assert.equal(summary.expensesRs, 250);
  assert.equal(summary.consumableCostRs, 45);
  // 899 + 300 - 250 - 45 = 904
  assert.equal(summary.ownerProfitRs, 904);
});

test('computeGallaSummary and generateCsvReport compute expected cash & RFC-4180 CSV', () => {
  const galla = logic.computeGallaSummary({
    visits: [{ id: 'v1', amount_rs: 1000, payment_status: 'paid', payment_method: 'Split' }],
    paymentParts: [
      { visit_id: 'v1', method: 'cash', amount_rs: 600 },
      { visit_id: 'v1', method: 'jazzcash', amount_rs: 400 },
      { visit_id: 'v1', method: 'gift_card', amount_rs: 200 },
    ],
    productSales: [{ payment_method: 'Cash', total_amount_rs: 500 }],
    payoutEntries: [
      { amount_rs: 300, payment_source: 'cash' },
      { amount_rs: 200, payment_source: 'online' },
    ],
    expenses: [{ amount_rs: 150, payment_source: 'cash' }],
  });

  assert.equal(galla.cashSalesRs, 1100); // 600 + 500
  assert.equal(galla.onlineSalesRs, 400);
  assert.equal(galla.expectedCashRs, 650); // 1100 - 300 - 150

  const csv = logic.generateCsvReport({
    monthLabel: '2026-12',
    summary: {
      salesRs: 1000,
      ownerShareRs: 600,
      staffShareRs: 400,
      retailMarginRs: 300,
      expensesRs: 150,
      consumableCostRs: 20,
      ownerProfitRs: 730,
    },
    employeeRows: [
      {
        name: 'Haider',
        payMode: 'commission',
        jobs: 2,
        salesRs: 1000,
        employeeShareRs: 400,
        ownerShareRs: 600,
        tipsRs: 50,
        paidRs: 300,
      },
    ],
    visits: [
      {
        visit_at: '2026-12-17T10:00:00Z',
        service: 'CutSense Special',
        employee_name: 'Haider',
        amount_rs: 499,
        tip_rs: 0,
        payment_method: 'Cash',
        payment_status: 'paid',
        notes: 'VIP, corner seat',
      },
    ],
  });

  assert.match(csv, /Net Owner Profit,730/);
  assert.match(csv, /Haider,commission,2,1000,400,600,50,300/);
  assert.match(csv, /"VIP, corner seat"/);
});

test('wifiQrString escapes reserved characters and owner assets contain no service keys', () => {
  assert.equal(
    logic.wifiQrString({ ssid: 'Cut:Sense;Shop', password: 'pa"ss\\1' }),
    'WIFI:T:WPA;S:Cut\\:Sense\\;Shop;P:pa\\"ss\\\\1;;',
  );

  for (const file of ['index.html', 'app.js', 'logic.js', 'owner.css']) {
    const src = fs.readFileSync(path.join(ownerDir, file), 'utf8');
    assert.doesNotMatch(src, /service_role|SUPABASE_SERVICE/i, `${file} must never contain a service role key`);
  }
});
