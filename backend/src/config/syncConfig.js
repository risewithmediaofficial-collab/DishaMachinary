const syncConfig = {
  appMode: (process.env.APP_MODE || 'local').toLowerCase(), // 'local' | 'cloud'
  branchId: process.env.BRANCH_ID || 'SHOP-001',
  terminalId: process.env.TERMINAL_ID || 'POS-1',
  atlasUri: (process.env.ATLAS_URI || '').trim(),
  cloudSyncUrl: (process.env.CLOUD_SYNC_URL || '').trim().replace(/\/+$/, ''),
  syncSharedSecret: (process.env.SYNC_SHARED_SECRET || '').trim(),
  syncIntervalMs: Number(process.env.SYNC_INTERVAL_MS || 15000),
  maxRetries: Number(process.env.SYNC_MAX_RETRIES || 10),
};

module.exports = syncConfig;
