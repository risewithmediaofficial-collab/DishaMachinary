const assert = require('assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const mongoose = require('mongoose');
const { globSync } = require('glob');

require('module-alias/register');

const { store, activateSqliteMongooseShim } = require('../src/db/sqliteEngine');

async function apiRequest(port, method, urlPath, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null;
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: urlPath,
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(payload ? { 'Content-Length': Buffer.byteLength(payload) } : {}),
        },
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => (data += chunk));
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode, body: JSON.parse(data) });
          } catch (e) {
            resolve({ status: res.statusCode, body: data });
          }
        });
      }
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function runE2E() {
  const tmpDbPath = path.join(os.tmpdir(), `disha-e2e-${Date.now()}.db`);
  process.env.DB_DRIVER = 'sqlite';
  process.env.APP_MODE = 'local';
  process.env.JWT_SECRET = 'e2e_test_secret_2026';

  await store.init(tmpDbPath);
  activateSqliteMongooseShim(mongoose);

  const backendRoot = path.resolve(__dirname, '..');
  process.chdir(backendRoot);

  const modelsFiles = globSync('./src/models/**/*.js');
  for (const filePath of modelsFiles) {
    require(path.resolve(filePath));
  }

  const autoInitDatabase = require('../src/setup/autoInitDatabase');
  await autoInitDatabase();

  const app = require('../src/app');
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const port = server.address().port;

  try {
    // 1. Login
    const loginRes = await apiRequest(port, 'POST', '/api/login', {
      email: 'admin@admin.com',
      password: 'admin123',
    });
    assert.strictEqual(loginRes.status, 200, 'Login must succeed');
    const token = loginRes.body.result.token;
    assert(token, 'JWT token must be returned');
    console.log('PASS: Login & JWT authentication');

    // 2. Create Supplier
    const supRes = await apiRequest(
      port,
      'POST',
      '/api/supplier/create',
      { name: 'Bharath Tools', phone: '9876543210', state: 'Tamil Nadu' },
      token
    );
    assert.strictEqual(supRes.status, 200, 'Supplier create must succeed');
    const supplierId = supRes.body.result._id;

    // 3. Create Product with openingStock = 10
    const prodRes = await apiRequest(
      port,
      'POST',
      '/api/product/create',
      {
        name: 'Industrial Grinder',
        supplier: supplierId,
        sku: 'IND-GRIND-01',
        sellingPrice: 10000,
        purchasePrice: 7000,
        openingStock: 10,
        gstRate: 18,
        trackInventory: true,
      },
      token
    );
    assert.strictEqual(prodRes.status, 200, 'Product create must succeed');
    const productId = prodRes.body.result._id;
    assert.strictEqual(prodRes.body.result.stockQuantity, 10, 'Opening stock must be 10');
    console.log('PASS: Supplier & Product created with opening stock 10');

    // 4. Create Client
    const cliRes = await apiRequest(
      port,
      'POST',
      '/api/client/create',
      { name: 'Raja Engineering', phone: '9123456789', state: 'Tamil Nadu' },
      token
    );
    assert.strictEqual(cliRes.status, 200, 'Client create must succeed');
    const clientId = cliRes.body.result._id;

    // 5. Create Posted Invoice with Split Payment (cash: 15000 + upi: 5000 = 20000)
    const invRes = await apiRequest(
      port,
      'POST',
      '/api/invoice/create',
      {
        client: clientId,
        number: 1,
        year: 2026,
        status: 'posted',
        date: new Date().toISOString(),
        expiredDate: new Date().toISOString(),
        gstEnabled: true,
        paidNow: 20000,
        paymentMethod: 'cash',
        paymentBreakdown: [
          { method: 'cash', amount: 15000 },
          { method: 'upi', amount: 5000 },
        ],
        items: [
          {
            product: productId,
            itemName: 'Industrial Grinder',
            quantity: 3,
            price: 12000,
            gstRate: 18,
          },
        ],
      },
      token
    );
    assert.strictEqual(invRes.status, 200, `Invoice create failed: ${JSON.stringify(invRes.body)}`);
    const inv = invRes.body.result;
    assert.strictEqual(inv.subTotal, 36000, 'Custom item price 12000 * 3 = 36000 must be honored');
    assert.strictEqual(inv.total, 42480, 'Total with 18% GST must be 42480');
    assert.strictEqual(inv.credit, 20000, 'Paid credit must be 20000');
    assert.strictEqual(inv.paymentStatus, 'partially', 'Payment status must be partially');
    assert.strictEqual(inv.paymentBreakdown.length, 2, 'Split payment breakdown must store 2 legs');
    assert.strictEqual(inv.payment.length, 2, 'Split payment must create 2 Payment records');
    assert.strictEqual(inv.stockDeducted, true, 'stockDeducted must be true');

    // 6. Verify Product stock reduced from 10 to 7
    const prodAfter = await apiRequest(port, 'GET', `/api/product/read/${productId}`, null, token);
    assert.strictEqual(prodAfter.body.result.stockQuantity, 7, 'Stock must reduce from 10 to 7 after billing 3');
    console.log('PASS: Invoice billed (custom price honored, payment recorded, stock reduced 10 -> 7)');

    // 7. Oversell check: billing 10 when only 7 left must fail
    const oversellRes = await apiRequest(
      port,
      'POST',
      '/api/invoice/create',
      {
        client: clientId,
        number: 2,
        year: 2026,
        status: 'posted',
        date: new Date().toISOString(),
        expiredDate: new Date().toISOString(),
        gstEnabled: false,
        items: [{ product: productId, itemName: 'Industrial Grinder', quantity: 10, price: 12000 }],
      },
      token
    );
    assert.strictEqual(oversellRes.status, 400, 'Overselling stock must return 400');
    const prodStill7 = await apiRequest(port, 'GET', `/api/product/read/${productId}`, null, token);
    assert.strictEqual(prodStill7.body.result.stockQuantity, 7, 'Stock must remain 7 after failed oversell');
    console.log('PASS: Oversell protection verified');

    // 8. Create Quote & Convert to Invoice
    const quoteRes = await apiRequest(
      port,
      'POST',
      '/api/quote/create',
      {
        client: clientId,
        gstEnabled: true,
        items: [{ product: productId, itemName: 'Industrial Grinder', quantity: 1, price: 12000, gstRate: 18 }],
      },
      token
    );
    assert.strictEqual(quoteRes.status, 200, 'Quote create must succeed');
    const convRes = await apiRequest(port, 'GET', `/api/quote/convert/${quoteRes.body.result._id}`, null, token);
    assert.strictEqual(convRes.status, 200, 'Quote convert to invoice must succeed');
    console.log('PASS: Quote creation & conversion to Invoice');

    // 9. Dashboard summary & Payment mode-summary
    const dashRes = await apiRequest(port, 'GET', '/api/dashboard/summary', null, token);
    assert.strictEqual(dashRes.status, 200, 'Dashboard summary must return 200');
    const modeRes = await apiRequest(port, 'GET', '/api/payment/mode-summary?datePreset=today', null, token);
    assert.strictEqual(modeRes.status, 200, 'Payment mode summary must return 200');
    assert.strictEqual(modeRes.body.result.cash, 15000, 'Cash total must be 15000');
    assert.strictEqual(modeRes.body.result.upi, 5000, 'UPI total must be 5000');
    assert.strictEqual(modeRes.body.result.totalCollected, 20000, 'Total collected must be 20000');
    console.log('PASS: Dashboard summary & Payment mode-summary API');

    console.log('ALL E2E API & STOCK REDUCTION TESTS PASSED!');
  } finally {
    server.close();
    if (fs.existsSync(tmpDbPath)) fs.unlinkSync(tmpDbPath);
  }
}

runE2E().catch((err) => {
  console.error('E2E TEST FAILED:', err);
  process.exit(1);
});
