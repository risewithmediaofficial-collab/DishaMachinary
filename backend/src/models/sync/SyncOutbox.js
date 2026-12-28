const mongoose = require('mongoose');
const crypto = require('crypto');

const syncOutboxSchema = new mongoose.Schema(
  {
    eventId: {
      type: String,
      required: true,
      unique: true,
      default: () => crypto.randomUUID(),
    },
    entityType: {
      type: String,
      required: true,
      index: true,
    },
    entityId: {
      type: String,
      required: true,
      index: true,
    },
    mongoId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      index: true,
    },
    operation: {
      type: String,
      enum: ['create', 'update', 'delete', 'reverse', 'adjust_stock', 'convert'],
      required: true,
    },
    branchId: {
      type: String,
      required: true,
      default: () => process.env.BRANCH_ID || 'SHOP-001',
    },
    terminalId: {
      type: String,
      default: () => process.env.TERMINAL_ID || 'POS-1',
    },
    version: {
      type: Number,
      default: 1,
    },
    payload: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
    },
    dependencies: {
      type: [String],
      default: [],
    },
    status: {
      type: String,
      enum: ['pending', 'processing', 'synced', 'failed'],
      default: 'pending',
      index: true,
    },
    retryCount: {
      type: Number,
      default: 0,
    },
    nextRetryAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
    lastError: {
      type: String,
      default: '',
    },
    createdAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
    syncedAt: {
      type: Date,
      default: null,
    },
  },
  { versionKey: false }
);

syncOutboxSchema.index({ status: 1, nextRetryAt: 1, createdAt: 1 });

module.exports = mongoose.model('SyncOutbox', syncOutboxSchema);
