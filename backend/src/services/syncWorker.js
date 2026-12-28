const dns = require('dns').promises;
const mongoose = require('mongoose');
const syncConfig = require('@/config/syncConfig');
const { getEntityPriority } = require('./syncOutboxService');
const { applySyncEventToConnection } = require('./syncConflictService');

let workerTimer = null;
let isCycleRunning = false;
let atlasConn = null;

async function checkInternetConnectivity() {
  if (syncConfig.cloudSyncUrl) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4000);
      const res = await fetch(`${syncConfig.cloudSyncUrl}/api/health`, {
        signal: controller.signal,
      });
      clearTimeout(timeout);
      return res.ok;
    } catch (e) {
      return false;
    }
  }

  if (syncConfig.atlasUri) {
    try {
      await dns.lookup('cluster0.mongodb.net').catch(() => null);
      const conn = await getAtlasConnection();
      return Boolean(conn && conn.readyState === 1);
    } catch (e) {
      return false;
    }
  }

  return false;
}

async function getAtlasConnection() {
  if (!syncConfig.atlasUri) return null;
  if (atlasConn && atlasConn.readyState === 1) return atlasConn;

  if (atlasConn) {
    try {
      await atlasConn.close();
    } catch (e) {}
  }

  atlasConn = mongoose.createConnection(syncConfig.atlasUri, {
    serverSelectionTimeoutMS: 5000,
    socketTimeoutMS: 15000,
  });

  await atlasConn.asPromise();

  // Register models on secondary Atlas connection using existing schemas
  const modelNames = [
    'Supplier',
    'Product',
    'Client',
    'Quote',
    'Invoice',
    'Payment',
    'Expense',
    'StockMovement',
    'Setting',
    'Admin',
    'ProcessedSyncEvent',
  ];
  for (const name of modelNames) {
    if (!atlasConn.models[name] && mongoose.models[name]) {
      atlasConn.model(name, mongoose.model(name).schema);
    }
  }

  return atlasConn;
}

async function updateSyncState(patch) {
  const SyncState = mongoose.model('SyncState');
  await SyncState.updateOne(
    { branchId: syncConfig.branchId },
    {
      $set: {
        ...patch,
        updatedAt: new Date(),
      },
      $setOnInsert: {
        branchId: syncConfig.branchId,
      },
    },
    { upsert: true }
  );
}

async function recoverStaleProcessingEvents() {
  const SyncOutbox = mongoose.model('SyncOutbox');
  await SyncOutbox.updateMany(
    { status: 'processing' },
    { $set: { status: 'pending', nextRetryAt: new Date() } }
  );
}

async function pushEventsViaHttp(events) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  const res = await fetch(`${syncConfig.cloudSyncUrl}/api/sync/push`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-sync-secret': syncConfig.syncSharedSecret,
      'x-branch-id': syncConfig.branchId,
    },
    body: JSON.stringify({ events }),
    signal: controller.signal,
  });
  clearTimeout(timeout);
  if (!res.ok) {
    const errText = await res.text().catch(() => res.statusText);
    throw new Error(`Cloud push HTTP ${res.status}: ${errText}`);
  }
  return await res.json();
}

async function pushEventsDirectlyToAtlas(events) {
  const conn = await getAtlasConnection();
  if (!conn) throw new Error('Atlas connection not configured');

  const appliedEventIds = [];
  const failedEvents = [];

  for (const evt of events) {
    try {
      const outcome = await applySyncEventToConnection(conn, evt);
      if (outcome.status === 'conflict') {
        failedEvents.push({ eventId: evt.eventId, error: outcome.message, conflict: true });
      } else {
        appliedEventIds.push(evt.eventId);
      }
    } catch (err) {
      failedEvents.push({ eventId: evt.eventId, error: err.message });
    }
  }

  return { success: true, appliedEventIds, failedEvents };
}

async function pullMasterUpdatesFromCloud() {
  const SyncState = mongoose.model('SyncState');
  const state = await SyncState.findOne({ branchId: syncConfig.branchId }).lean();
  const since = state?.lastCloudPullAt
    ? new Date(state.lastCloudPullAt).toISOString()
    : new Date(0).toISOString();

  let recordsByEntity = null;

  if (syncConfig.cloudSyncUrl) {
    const res = await fetch(
      `${syncConfig.cloudSyncUrl}/api/sync/pull?since=${encodeURIComponent(since)}&branchId=${encodeURIComponent(syncConfig.branchId)}`,
      {
        headers: {
          'x-sync-secret': syncConfig.syncSharedSecret,
        },
      }
    );
    if (res.ok) {
      const body = await res.json();
      recordsByEntity = body.result || null;
    }
  } else if (syncConfig.atlasUri) {
    const conn = await getAtlasConnection();
    const pullModels = ['Supplier', 'Product', 'Client', 'Setting'];
    recordsByEntity = {};
    for (const modelName of pullModels) {
      const CloudModel = conn.model(modelName);
      recordsByEntity[modelName] = await CloudModel.find({
        updatedAt: { $gt: new Date(since) },
      })
        .limit(100)
        .lean();
    }
  }

  if (!recordsByEntity) return;

  for (const [modelName, docs] of Object.entries(recordsByEntity)) {
    if (!Array.isArray(docs) || docs.length === 0 || !mongoose.models[modelName]) continue;
    const LocalModel = mongoose.model(modelName);
    for (const remoteDoc of docs) {
      const localDoc = await LocalModel.findOne({
        $or: [
          ...(remoteDoc.syncId ? [{ syncId: remoteDoc.syncId }] : []),
          ...(remoteDoc._id ? [{ _id: remoteDoc._id }] : []),
        ],
      }).lean();

      // Only pull if missing locally or remote has strictly higher version and local is not pending
      if (!localDoc) {
        await LocalModel.create({ ...remoteDoc, syncStatus: 'synced' }).catch(() => null);
      } else if (
        localDoc.syncStatus !== 'pending' &&
        Number(remoteDoc.version || 1) > Number(localDoc.version || 1)
      ) {
        const updatePayload = { ...remoteDoc, syncStatus: 'synced' };
        delete updatePayload._id;
        await LocalModel.updateOne({ _id: localDoc._id }, { $set: updatePayload });
      }
    }
  }

  await updateSyncState({ lastCloudPullAt: new Date() });
}

async function runSyncCycle({ forceRetry = false } = {}) {
  if (syncConfig.appMode === 'cloud') {
    return { skipped: true, reason: 'cloud_mode' };
  }
  if (isCycleRunning) {
    return { skipped: true, reason: 'already_running' };
  }
  if (!syncConfig.cloudSyncUrl && !syncConfig.atlasUri) {
    await updateSyncState({
      internetStatus: 'OFFLINE',
      syncStatus: 'OFFLINE',
      lastError: 'Cloud sync target (CLOUD_SYNC_URL or ATLAS_URI) not configured',
    });
    return { skipped: true, reason: 'no_cloud_target' };
  }

  isCycleRunning = true;
  const SyncOutbox = mongoose.model('SyncOutbox');

  try {
    if (forceRetry) {
      await SyncOutbox.updateMany(
        { status: 'failed' },
        { $set: { status: 'pending', nextRetryAt: new Date(), lastError: '' } }
      );
    }

    const online = await checkInternetConnectivity();
    if (!online) {
      await updateSyncState({
        internetStatus: 'OFFLINE',
        syncStatus: 'OFFLINE',
        lastAttemptAt: new Date(),
      });
      return { online: false, synced: 0 };
    }

    const now = new Date();
    const pendingEvents = await SyncOutbox.find({
      status: 'pending',
      nextRetryAt: { $lte: now },
    })
      .sort({ createdAt: 1 })
      .limit(50)
      .lean();

    if (pendingEvents.length === 0) {
      await updateSyncState({
        internetStatus: 'ONLINE',
        syncStatus: 'ONLINE',
        lastAttemptAt: new Date(),
        lastError: '',
      });
      await pullMasterUpdatesFromCloud().catch(() => null);
      return { online: true, synced: 0 };
    }

    await updateSyncState({
      internetStatus: 'ONLINE',
      syncStatus: 'SYNCING',
      lastAttemptAt: new Date(),
    });

    // Dependency-aware sorting
    pendingEvents.sort((a, b) => {
      const pDiff = getEntityPriority(a.entityType) - getEntityPriority(b.entityType);
      if (pDiff !== 0) return pDiff;
      return new Date(a.createdAt) - new Date(b.createdAt);
    });

    const eventIds = pendingEvents.map((e) => e.eventId);
    await SyncOutbox.updateMany(
      { eventId: { $in: eventIds } },
      { $set: { status: 'processing' } }
    );

    const pushResult = syncConfig.cloudSyncUrl
      ? await pushEventsViaHttp(pendingEvents)
      : await pushEventsDirectlyToAtlas(pendingEvents);

    const appliedSet = new Set(pushResult.appliedEventIds || []);
    const failedMap = new Map(
      (pushResult.failedEvents || []).map((f) => [f.eventId, f])
    );

    let syncedInvoicesInBatch = 0;

    for (const evt of pendingEvents) {
      if (appliedSet.has(evt.eventId)) {
        await SyncOutbox.updateOne(
          { eventId: evt.eventId },
          { $set: { status: 'synced', syncedAt: new Date(), lastError: '' } }
        );
        // Mark local entity synced
        const modelMap = {
          supplier: 'Supplier',
          product: 'Product',
          client: 'Client',
          quote: 'Quote',
          invoice: 'Invoice',
          payment: 'Payment',
          expense: 'Expense',
          stockmovement: 'StockMovement',
          setting: 'Setting',
          admin: 'Admin',
        };
        const mName = modelMap[evt.entityType];
        if (mName && mongoose.models[mName]) {
          await mongoose.model(mName).updateOne(
            { _id: evt.mongoId },
            { $set: { syncStatus: 'synced' } }
          );
        }
        if (evt.entityType === 'invoice' && evt.operation === 'create') {
          syncedInvoicesInBatch += 1;
        }
      } else {
        const failInfo = failedMap.get(evt.eventId) || { error: 'Cloud did not confirm event' };
        const nextRetryCount = Number(evt.retryCount || 0) + 1;
        const backoffMs = Math.min(15000 * Math.pow(2, nextRetryCount - 1), 15 * 60 * 1000);
        const exhausted = nextRetryCount >= syncConfig.maxRetries;

        await SyncOutbox.updateOne(
          { eventId: evt.eventId },
          {
            $set: {
              status: exhausted ? 'failed' : 'pending',
              retryCount: nextRetryCount,
              nextRetryAt: new Date(Date.now() + backoffMs),
              lastError: failInfo.error || 'Sync failed',
            },
          }
        );
      }
    }

    const remainingFailed = await SyncOutbox.countDocuments({ status: 'failed' });
    const Invoice = mongoose.model('Invoice');
    const totalSyncedInvoices = await Invoice.countDocuments({
      removed: false,
      syncStatus: 'synced',
    });

    await updateSyncState({
      internetStatus: 'ONLINE',
      syncStatus: remainingFailed > 0 ? 'SYNC FAILED' : 'SYNC COMPLETED',
      lastSuccessfulSyncAt: appliedSet.size > 0 ? new Date() : undefined,
      totalSyncedInvoices,
      lastError: remainingFailed > 0 ? `${remainingFailed} event(s) failed sync` : '',
    });

    await pullMasterUpdatesFromCloud().catch(() => null);

    return {
      online: true,
      synced: appliedSet.size,
      failed: failedMap.size,
      syncedInvoicesInBatch,
    };
  } catch (err) {
    await SyncOutbox.updateMany(
      { status: 'processing' },
      { $set: { status: 'pending', nextRetryAt: new Date(Date.now() + 15000) } }
    );
    await updateSyncState({
      syncStatus: 'SYNC FAILED',
      lastError: err.message,
      lastAttemptAt: new Date(),
    });
    return { online: false, error: err.message };
  } finally {
    isCycleRunning = false;
  }
}

async function getSyncStatus() {
  const SyncOutbox = mongoose.model('SyncOutbox');
  const SyncState = mongoose.model('SyncState');
  const Invoice = mongoose.model('Invoice');

  const [state, pendingCount, failedCount, syncedCount, totalSyncedInvoices, recentFailures] =
    await Promise.all([
      SyncState.findOne({ branchId: syncConfig.branchId }).lean(),
      SyncOutbox.countDocuments({ status: { $in: ['pending', 'processing'] } }),
      SyncOutbox.countDocuments({ status: 'failed' }),
      SyncOutbox.countDocuments({ status: 'synced' }),
      Invoice.countDocuments({ removed: false, syncStatus: 'synced' }),
      SyncOutbox.find({ status: 'failed' })
        .sort({ createdAt: -1 })
        .limit(20)
        .select('eventId entityType entityId operation retryCount lastError createdAt')
        .lean(),
    ]);

  return {
    appMode: syncConfig.appMode,
    branchId: syncConfig.branchId,
    internetStatus: state?.internetStatus || 'OFFLINE',
    syncStatus: state?.syncStatus || 'OFFLINE',
    lastSuccessfulSyncAt: state?.lastSuccessfulSyncAt || null,
    lastAttemptAt: state?.lastAttemptAt || null,
    lastError: state?.lastError || '',
    pendingCount,
    failedCount,
    syncedCount,
    totalSyncedInvoices,
    recentFailures,
    cloudConfigured: Boolean(syncConfig.cloudSyncUrl || syncConfig.atlasUri),
  };
}

function startSyncWorker() {
  if (syncConfig.appMode === 'cloud') {
    console.log('☁️ Running in CLOUD mode — local sync worker disabled.');
    return;
  }
  recoverStaleProcessingEvents().catch((err) =>
    console.error('Failed to recover stale sync events:', err.message)
  );
  if (workerTimer) clearInterval(workerTimer);
  workerTimer = setInterval(() => {
    runSyncCycle().catch((err) => console.error('Sync cycle error:', err.message));
  }, syncConfig.syncIntervalMs);

  // Initial sync run shortly after boot
  setTimeout(() => {
    runSyncCycle().catch(() => null);
  }, 3000);

  console.log(`🔄 Sync Worker active (interval=${syncConfig.syncIntervalMs}ms, branch=${syncConfig.branchId})`);
}

function stopSyncWorker() {
  if (workerTimer) {
    clearInterval(workerTimer);
    workerTimer = null;
  }
}

module.exports = {
  startSyncWorker,
  stopSyncWorker,
  runSyncCycle,
  getSyncStatus,
  checkInternetConnectivity,
};
