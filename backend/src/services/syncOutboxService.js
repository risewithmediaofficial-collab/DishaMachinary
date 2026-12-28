const crypto = require('crypto');
const mongoose = require('mongoose');
const syncConfig = require('@/config/syncConfig');

const ENTITY_PRIORITY = {
  setting: 1,
  admin: 2,
  supplier: 3,
  product: 4,
  client: 5,
  quote: 6,
  invoice: 7,
  payment: 8,
  stockmovement: 9,
  expense: 10,
};

/**
 * Enqueues a sync event into SyncOutbox (within an optional Mongoose session).
 * Runs only in local/hybrid mode; cloud VPS does not enqueue outgoing shop events.
 */
async function enqueueOutboxEvent({
  entityType,
  doc,
  operation,
  dependencies = [],
  terminalId,
  session = null,
}) {
  if (syncConfig.appMode === 'cloud') {
    return null;
  }
  if (!doc) return null;

  const SyncOutbox = mongoose.model('SyncOutbox');
  const plain = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  const entityId = plain.syncId || String(plain._id);

  const eventDoc = {
    eventId: crypto.randomUUID(),
    entityType: String(entityType).toLowerCase(),
    entityId,
    mongoId: plain._id,
    operation,
    branchId: plain.branchId || syncConfig.branchId,
    terminalId: terminalId || plain.terminalId || syncConfig.terminalId,
    version: plain.version || 1,
    payload: plain,
    dependencies,
    status: 'pending',
    retryCount: 0,
    nextRetryAt: new Date(),
    createdAt: new Date(),
    syncedAt: null,
  };

  if (session) {
    const [created] = await SyncOutbox.create([eventDoc], { session });
    return created;
  }
  return await SyncOutbox.create(eventDoc);
}

function getEntityPriority(entityType) {
  return ENTITY_PRIORITY[String(entityType).toLowerCase()] || 99;
}

module.exports = {
  enqueueOutboxEvent,
  getEntityPriority,
  ENTITY_PRIORITY,
};
