const mongoose = require('mongoose');

const syncStateSchema = new mongoose.Schema(
  {
    branchId: {
      type: String,
      required: true,
      unique: true,
      default: () => process.env.BRANCH_ID || 'SHOP-001',
    },
    internetStatus: {
      type: String,
      enum: ['ONLINE', 'OFFLINE'],
      default: 'OFFLINE',
    },
    syncStatus: {
      type: String,
      enum: ['ONLINE', 'OFFLINE', 'SYNCING', 'SYNC COMPLETED', 'SYNC FAILED'],
      default: 'OFFLINE',
    },
    lastSuccessfulSyncAt: {
      type: Date,
      default: null,
    },
    lastCloudPullAt: {
      type: Date,
      default: null,
    },
    lastAttemptAt: {
      type: Date,
      default: null,
    },
    lastError: {
      type: String,
      default: '',
    },
    totalSyncedInvoices: {
      type: Number,
      default: 0,
    },
    updatedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { versionKey: false }
);

module.exports = mongoose.model('SyncState', syncStateSchema);
