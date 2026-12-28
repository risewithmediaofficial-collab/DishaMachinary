const mongoose = require('mongoose');
const syncConfig = require('@/config/syncConfig');
const { applySyncEventToConnection } = require('@/services/syncConflictService');
const { getEntityPriority } = require('@/services/syncOutboxService');
const { getSyncStatus, runSyncCycle } = require('@/services/syncWorker');

exports.status = async (req, res) => {
  const result = await getSyncStatus();
  return res.status(200).json({
    success: true,
    result,
    message: 'Sync status fetched',
  });
};

exports.retry = async (req, res) => {
  const cycleResult = await runSyncCycle({ forceRetry: true });
  const status = await getSyncStatus();
  return res.status(200).json({
    success: true,
    result: { ...status, cycleResult },
    message: 'Manual sync retry executed',
  });
};

exports.trigger = async (req, res) => {
  const cycleResult = await runSyncCycle({ forceRetry: false });
  const status = await getSyncStatus();
  return res.status(200).json({
    success: true,
    result: { ...status, cycleResult },
    message: 'Sync cycle completed',
  });
};

/**
 * Cloud endpoint: receives batched outbox events from shop local server.
 */
exports.push = async (req, res) => {
  const secret = req.headers['x-sync-secret'];
  if (syncConfig.syncSharedSecret && secret !== syncConfig.syncSharedSecret && !req.admin) {
    return res.status(401).json({ success: false, message: 'Invalid sync secret' });
  }

  const events = Array.isArray(req.body?.events) ? [...req.body.events] : [];
  events.sort((a, b) => {
    const pDiff = getEntityPriority(a.entityType) - getEntityPriority(b.entityType);
    if (pDiff !== 0) return pDiff;
    return new Date(a.createdAt) - new Date(b.createdAt);
  });

  const appliedEventIds = [];
  const failedEvents = [];

  for (const evt of events) {
    try {
      const outcome = await applySyncEventToConnection(mongoose.connection, evt);
      if (outcome.status === 'conflict') {
        failedEvents.push({ eventId: evt.eventId, error: outcome.message, conflict: true });
      } else {
        appliedEventIds.push(evt.eventId);
      }
    } catch (err) {
      failedEvents.push({ eventId: evt.eventId, error: err.message });
    }
  }

  return res.status(200).json({
    success: true,
    appliedEventIds,
    failedEvents,
  });
};

/**
 * Cloud endpoint: pulls master updates changed in cloud since timestamp.
 */
exports.pull = async (req, res) => {
  const secret = req.headers['x-sync-secret'];
  if (syncConfig.syncSharedSecret && secret !== syncConfig.syncSharedSecret && !req.admin) {
    return res.status(401).json({ success: false, message: 'Invalid sync secret' });
  }

  const sinceDate = req.query.since ? new Date(req.query.since) : new Date(0);
  const pullModels = ['Supplier', 'Product', 'Client', 'Setting'];
  const result = {};

  for (const modelName of pullModels) {
    const Model = mongoose.model(modelName);
    result[modelName] = await Model.find({
      updatedAt: { $gt: sinceDate },
    })
      .limit(100)
      .lean();
  }

  return res.status(200).json({
    success: true,
    result,
  });
};
