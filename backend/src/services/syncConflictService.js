const mongoose = require('mongoose');

const ENTITY_MODEL_MAP = {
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

/**
 * Applies a single sync event idempotently to a target Mongoose connection
 * (either the cloud VPS local connection or a secondary Atlas connection).
 */
async function applySyncEventToConnection(conn, event) {
  const ProcessedSyncEvent = conn.model('ProcessedSyncEvent');
  const already = await ProcessedSyncEvent.findOne({ eventId: event.eventId }).lean();
  if (already) {
    return { status: 'duplicate_skipped', eventId: event.eventId };
  }

  const modelName = ENTITY_MODEL_MAP[String(event.entityType).toLowerCase()];
  if (!modelName) {
    throw new Error(`Unsupported sync entityType: ${event.entityType}`);
  }

  const Model = conn.model(modelName);
  const payload = { ...(event.payload || {}) };
  payload.syncStatus = 'synced';

  const existing = await Model.findOne({
    $or: [
      ...(payload.syncId ? [{ syncId: payload.syncId }] : []),
      ...(payload._id ? [{ _id: payload._id }] : []),
    ],
  }).exec();

  const entity = String(event.entityType).toLowerCase();

  // Rule 1: Finalized invoices are immutable; only payment/reversal updates allowed
  if (entity === 'invoice' && existing) {
    if (event.operation === 'create') {
      // Idempotent invoice create: already exists
      await ProcessedSyncEvent.create({
        eventId: event.eventId,
        entityType: event.entityType,
        entityId: event.entityId,
        branchId: event.branchId,
        operation: event.operation,
      });
      return { status: 'idempotent_ok', eventId: event.eventId };
    }
    if (['sent', 'posted'].includes(existing.status) && event.operation === 'update') {
      // Only allow payment/credit/status-to-reversed/pdf updates on finalized invoices
      const safeSet = {
        credit: payload.credit,
        paymentStatus: payload.paymentStatus,
        payment: payload.payment,
        status: payload.status,
        updatedAt: new Date(),
        syncStatus: 'synced',
        version: Math.max(Number(existing.version || 1), Number(payload.version || 1)),
      };
      await Model.updateOne({ _id: existing._id }, { $set: safeSet });
    } else if (event.operation === 'reverse' || event.operation === 'delete') {
      await Model.updateOne({ _id: existing._id }, { $set: payload });
    } else {
      await Model.updateOne({ _id: existing._id }, { $set: payload });
    }
  }
  // Rule 2: Payments and StockMovements are append-only
  else if ((entity === 'payment' || entity === 'stockmovement') && existing) {
    if (entity === 'payment' && event.operation === 'reverse') {
      await Model.updateOne(
        { _id: existing._id },
        {
          $set: {
            status: 'reversed',
            reversedAt: payload.reversedAt || new Date(),
            reversalReason: payload.reversalReason || '',
            syncStatus: 'synced',
            updatedAt: new Date(),
          },
        }
      );
    }
    // Otherwise append-only: skip duplicate create
  }
  // Rule 3: Version-based conflict detection for mutable masters (Product, Client, Supplier, Quote, Expense, Setting)
  else if (existing) {
    const incomingVer = Number(payload.version || 1);
    const existingVer = Number(existing.version || 1);

    if (event.operation === 'delete') {
      await Model.updateOne(
        { _id: existing._id },
        {
          $set: {
            removed: true,
            deletedAt: payload.deletedAt || new Date(),
            version: Math.max(incomingVer, existingVer + 1),
            syncStatus: 'synced',
            updatedAt: new Date(),
          },
        }
      );
    } else if (incomingVer < existingVer) {
      // Cloud has a newer version; record conflict status without blindly overwriting
      return {
        status: 'conflict',
        eventId: event.eventId,
        message: `Version conflict on ${modelName} (${event.entityId}): cloud v${existingVer} > local v${incomingVer}`,
      };
    } else {
      const updateDoc = { ...payload };
      delete updateDoc._id;
      await Model.updateOne({ _id: existing._id }, { $set: updateDoc });
    }
  } else {
    // Insert new document preserving _id and syncId
    await Model.create(payload);
  }

  await ProcessedSyncEvent.create({
    eventId: event.eventId,
    entityType: event.entityType,
    entityId: event.entityId,
    branchId: event.branchId,
    operation: event.operation,
  });

  return { status: 'applied', eventId: event.eventId };
}

module.exports = {
  applySyncEventToConnection,
  ENTITY_MODEL_MAP,
};
