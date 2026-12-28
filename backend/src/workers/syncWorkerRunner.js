require('module-alias/register');
const mongoose = require('mongoose');
const { globSync } = require('glob');
const path = require('path');

require('dotenv').config({ path: '.env' });
require('dotenv').config({ path: '.env.local' });

const { startSyncWorker } = require('../services/syncWorker');

async function startStandaloneWorker() {
  const databaseUrl = process.env.DATABASE?.trim();
  if (!databaseUrl) {
    throw new Error('DATABASE is not set for syncWorkerRunner');
  }

  await mongoose.connect(databaseUrl);

  const modelsFiles = globSync('./src/models/**/*.js');
  for (const filePath of modelsFiles) {
    require(path.resolve(filePath));
  }

  console.log('🚀 Standalone Sync Worker connected to local MongoDB');
  startSyncWorker();
}

startStandaloneWorker().catch((err) => {
  console.error('Standalone Sync Worker failed:', err.message);
  process.exit(1);
});
