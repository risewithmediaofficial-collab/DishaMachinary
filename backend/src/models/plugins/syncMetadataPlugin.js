const crypto = require('crypto');

/**
 * Adds hybrid offline-first synchronization metadata to any Mongoose schema
 * without altering existing _id / ObjectId relationships.
 */
function syncMetadataPlugin(schema) {
  const fieldsToAdd = {};

  if (!schema.path('syncId')) {
    fieldsToAdd.syncId = {
      type: String,
      default: () => crypto.randomUUID(),
      index: true,
    };
  }
  if (!schema.path('branchId')) {
    fieldsToAdd.branchId = {
      type: String,
      default: () => process.env.BRANCH_ID || 'SHOP-001',
      index: true,
    };
  }
  if (!schema.path('terminalId')) {
    fieldsToAdd.terminalId = {
      type: String,
      default: () => process.env.TERMINAL_ID || 'POS-1',
    };
  }
  if (!schema.path('version')) {
    fieldsToAdd.version = {
      type: Number,
      default: 1,
    };
  }
  if (!schema.path('syncStatus')) {
    fieldsToAdd.syncStatus = {
      type: String,
      enum: ['pending', 'synced', 'failed', 'conflict'],
      default: 'pending',
      index: true,
    };
  }
  if (!schema.path('deletedAt')) {
    fieldsToAdd.deletedAt = {
      type: Date,
      default: null,
    };
  }
  if (!schema.path('createdAt')) {
    fieldsToAdd.createdAt = {
      type: Date,
      default: Date.now,
    };
  }
  if (!schema.path('updatedAt')) {
    fieldsToAdd.updatedAt = {
      type: Date,
      default: Date.now,
    };
  }

  if (Object.keys(fieldsToAdd).length > 0) {
    schema.add(fieldsToAdd);
  }

  schema.index({ syncId: 1 }, { unique: true, sparse: true });

  schema.pre('save', function (next) {
    if (!this.syncId) {
      this.syncId = crypto.randomUUID();
    }
    if (!this.branchId) {
      this.branchId = process.env.BRANCH_ID || 'SHOP-001';
    }
    this.updatedAt = new Date();
    if (this.removed && !this.deletedAt) {
      this.deletedAt = new Date();
    }
    next();
  });

  const touchUpdate = function (next) {
    const update = this.getUpdate() || {};
    if (!update.$set) update.$set = {};
    update.$set.updatedAt = new Date();
    if (update.$set.removed === true && !update.$set.deletedAt) {
      update.$set.deletedAt = new Date();
    }
    this.setUpdate(update);
    next();
  };

  schema.pre('findOneAndUpdate', touchUpdate);
  schema.pre('updateOne', touchUpdate);
}

module.exports = syncMetadataPlugin;
