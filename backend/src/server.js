require('module-alias/register');
const mongoose = require('mongoose');
const { globSync } = require('glob');
const path = require('path');

// Make sure we are running node 7.6+
const [major, minor] = process.versions.node.split('.').map(parseFloat);
if (major < 20) {
  console.log('Please upgrade your node.js version at least 20 or greater. 👌\n ');
  process.exit();
}

// import environmental variables from our variables.env file
require('dotenv').config({ path: '.env' });
require('dotenv').config({ path: '.env.local' });

mongoose.connection.on('error', (error) => {
  console.error(`MongoDB connection error: ${error.message}`);
});

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled Promise Rejection:', reason);
});

process.on('uncaughtException', (err) => {
  console.error('Uncaught Exception:', err);
});

async function startServer() {
  const dbDriver = (process.env.DB_DRIVER || '').toLowerCase();
  const databaseUrl = process.env.DATABASE?.trim();

  if (dbDriver === 'sqlite' || (!databaseUrl && (process.env.APP_MODE || 'local') === 'local')) {
    const sqlitePath =
      process.env.SQLITE_PATH?.trim() || path.resolve(process.cwd(), 'data', 'disha-machinary.db');
    const { store, activateSqliteMongooseShim } = require('./db/sqliteEngine');
    await store.init(sqlitePath);
    activateSqliteMongooseShim(mongoose);
  } else {
    if (!databaseUrl) {
      throw new Error('DATABASE is not set. Add your MongoDB connection URI to backend/.env.');
    }
    await mongoose.connect(databaseUrl);
  }

  const modelsFiles = globSync('./src/models/**/*.js');
  for (const filePath of modelsFiles) {
    require(path.resolve(filePath));
  }

  const autoInitDatabase = require('./setup/autoInitDatabase');
  await autoInitDatabase();

  const { checkTransactionSupport } = require('./utils/dbTransaction');
  await checkTransactionSupport();

  const app = require('./app');
  const port = process.env.PORT || 8888;
  const host = process.env.HOST || '0.0.0.0';
  app.set('port', port);
  const server = app.listen(port, host, () => {
    console.log(`Express running → http://${host}:${server.address().port} [mode=${process.env.APP_MODE || 'local'}]`);
    if (process.env.DISABLE_EMBEDDED_SYNC_WORKER !== 'true') {
      const { startSyncWorker } = require('./services/syncWorker');
      startSyncWorker();
    }
  });
}

if (require.main === module) {
  startServer().catch((error) => {
    console.error(`Backend startup failed: ${error.message}`);
    process.exit(1);
  });
}

module.exports = { startServer };
