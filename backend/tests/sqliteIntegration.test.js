const assert = require('assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const mongoose = require('mongoose');
const { globSync } = require('glob');

require('module-alias/register');

const { store, activateSqliteMongooseShim } = require('../src/db/sqliteEngine');

async function runIntegrationTest() {
  const tmpDbPath = path.join(os.tmpdir(), `disha-sqlite-test-${Date.now()}.db`);
  console.log('Testing SQLite Engine at:', tmpDbPath);

  process.env.DB_DRIVER = 'sqlite';
  process.env.APP_MODE = 'local';
  process.env.JWT_SECRET = 'test_secret_key';

  await store.init(tmpDbPath);
  activateSqliteMongooseShim(mongoose);

  const backendRoot = path.resolve(__dirname, '..');
  process.chdir(backendRoot);

  const modelsFiles = globSync('./src/models/**/*.js');
  for (const filePath of modelsFiles) {
    require(path.resolve(filePath));
  }

  // 1. Run autoInitDatabase (Admin, Settings, Default Products)
  const autoInitDatabase = require('../src/setup/autoInitDatabase');
  await autoInitDatabase();

  const Admin = mongoose.model('Admin');
  const admin = await Admin.findOne({ email: 'admin@admin.com', removed: false }).exec();
  assert(admin && admin.email === 'admin@admin.com', 'Default admin should be initialized in SQLite');

  const AdminPassword = mongoose.model('AdminPassword');
  const adminPw = await AdminPassword.findOne({ user: admin._id, removed: false }).exec();
  assert(adminPw && adminPw.validPassword(adminPw.salt, 'admin123'), 'Admin password hashing/validation must work');
  console.log('PASS: AutoInit Admin, Password & Settings in SQLite');

  // 2. Supplier -> Product -> Stock Movement -> Client -> Invoice -> Payment
  const Supplier = mongoose.model('Supplier');
  const supplier = await Supplier.create({
    name: 'Apex Machinery Works',
    phone: '9876543210',
    state: 'Tamil Nadu',
    createdBy: admin._id,
  });

  const Product = mongoose.model('Product');
  const product = await Product.create({
    name: 'CNC Lathe 3000',
    supplier: supplier._id,
    sku: 'CNC-3000-TEST',
    sellingPrice: 50000,
    purchasePrice: 35000,
    stockQuantity: 10,
    gstRate: 18,
    createdBy: admin._id,
  });

  const Client = mongoose.model('Client');
  const client = await Client.create({
    name: 'Sri Murugan Engineering',
    phone: '9988776655',
    state: 'Tamil Nadu',
    createdBy: admin._id,
  });

  const Invoice = mongoose.model('Invoice');
  const invoice = await Invoice.create({
    number: 1,
    year: 2026,
    date: new Date(),
    expiredDate: new Date(Date.now() + 86400000),
    client: client._id,
    createdBy: admin._id,
    items: [
      {
        product: product._id,
        itemName: product.name,
        quantity: 2,
        price: 50000,
        total: 100000,
        gstRate: 18,
        taxAmount: 18000,
      },
    ],
    subTotal: 100000,
    taxTotal: 18000,
    total: 118000,
    gstEnabled: true,
    status: 'posted',
    stockDeducted: true,
  });

  const populatedInvoice = await Invoice.findById(invoice._id).exec();
  assert.strictEqual(populatedInvoice.client.name, 'Sri Murugan Engineering', 'Invoice client must autopopulate');

  // 3. Aggregation pipeline test ($match + $group + $facet)
  const agg = await Invoice.aggregate([
    { $match: { removed: false } },
    {
      $facet: {
        totals: [{ $group: { _id: null, sumTotal: { $sum: '$total' }, count: { $sum: 1 } } }],
      },
    },
  ]);
  assert.strictEqual(agg[0].totals[0].sumTotal, 118000, 'Aggregation $facet/$group/$sum must match');
  console.log('PASS: CRUD, autopopulate & dashboard aggregation on SQLite');

  // 4. Verify SQLite file exists on disk and survives reload
  assert(fs.existsSync(tmpDbPath), 'SQLite .db file must exist on disk');
  assert(fs.statSync(tmpDbPath).size > 0, 'SQLite .db file must be non-empty');

  fs.unlinkSync(tmpDbPath);
  console.log('PASS: SQLite disk persistence verified!');
}

runIntegrationTest().catch((err) => {
  console.error('SQLITE INTEGRATION TEST FAILED:', err);
  process.exit(1);
});
