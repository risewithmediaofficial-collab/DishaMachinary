const mongoose = require('mongoose');

/**
 * Tracks processed sync eventIds on the cloud/receiving side
 * to guarantee idempotency and prevent duplicate invoices or payments.
 */
const processedSyncEventSchema = new mongoose.Schema(
  {
    eventId: {
      type: String,
      required: true,
      unique: true,
    },
    entityType: {
      type: String,
      required: true,
    },
    entityId: {
      type: String,
      required: true,
    },
    branchId: {
      type: String,
      required: true,
    },
    operation: {
      type: String,
      required: true,
    },
    processedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { versionKey: false }
);

module.exports = mongoose.model('ProcessedSyncEvent', processedSyncEventSchema);
