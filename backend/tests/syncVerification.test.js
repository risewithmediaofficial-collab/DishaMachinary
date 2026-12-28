const assert = require('assert');
const path = require('path');

require('module-alias/register');

const { getEntityPriority } = require('@/services/syncOutboxService');
const { applySyncEventToConnection } = require('@/services/syncConflictService');

async function runTests() {
  console.log('Running Offline-First Sync & Conflict Verification Tests...');

  // 1. Dependency-aware ordering check
  assert(getEntityPriority('supplier') < getEntityPriority('product'), 'Supplier must sync before Product');
  assert(getEntityPriority('product') < getEntityPriority('invoice'), 'Product must sync before Invoice');
  assert(getEntityPriority('client') < getEntityPriority('invoice'), 'Client must sync before Invoice');
  assert(getEntityPriority('invoice') < getEntityPriority('payment'), 'Invoice must sync before Payment');
  console.log('PASS: Dependency-aware event ordering');

  // 2. Idempotency check (duplicate eventId skipped)
  const processedStore = new Map();
  const invoiceStore = new Map();

  const mockConn = {
    model(name) {
      if (name === 'ProcessedSyncEvent') {
        return {
          findOne: ({ eventId }) => ({
            lean: async () => processedStore.get(eventId) || null,
          }),
          create: async (doc) => {
            processedStore.set(doc.eventId, doc);
            return doc;
          },
        };
      }
      if (name === 'Invoice') {
        return {
          findOne: () => ({
            exec: async () => null,
          }),
          create: async (doc) => {
            invoiceStore.set(doc.syncId, doc);
            return doc;
          },
        };
      }
      throw new Error(`Unexpected model ${name}`);
    },
  };

  const evt = {
    eventId: 'evt-001',
    entityType: 'invoice',
    entityId: 'inv-uuid-1',
    operation: 'create',
    branchId: 'SHOP-001',
    payload: { _id: '660000000000000000000001', syncId: 'inv-uuid-1', number: 1, year: 2026, total: 5000, status: 'posted' },
  };

  const first = await applySyncEventToConnection(mockConn, evt);
  assert.strictEqual(first.status, 'applied', 'First invoice event should apply');
  assert.strictEqual(invoiceStore.size, 1, 'One invoice should exist');

  const second = await applySyncEventToConnection(mockConn, evt);
  assert.strictEqual(second.status, 'duplicate_skipped', 'Duplicate eventId must be skipped');
  assert.strictEqual(invoiceStore.size, 1, 'Duplicate invoice must NOT be created');
  console.log('PASS: Idempotency & duplicate invoice prevention');

  // 3. Version conflict detection on Product
  const productStore = new Map([
    ['prod-uuid-1', { _id: '660000000000000000000002', syncId: 'prod-uuid-1', name: 'Lathe', version: 5 }],
  ]);
  const conflictConn = {
    model(name) {
      if (name === 'ProcessedSyncEvent') {
        return {
          findOne: ({ eventId }) => ({ lean: async () => processedStore.get(eventId) || null }),
          create: async (doc) => processedStore.set(doc.eventId, doc),
        };
      }
      if (name === 'Product') {
        return {
          findOne: () => ({ exec: async () => productStore.get('prod-uuid-1') }),
          updateOne: async () => {
            throw new Error('Must not overwrite newer cloud version');
          },
        };
      }
      throw new Error(`Unexpected model ${name}`);
    },
  };

  const staleProductEvt = {
    eventId: 'evt-002',
    entityType: 'product',
    entityId: 'prod-uuid-1',
    operation: 'update',
    branchId: 'SHOP-001',
    payload: { _id: '660000000000000000000002', syncId: 'prod-uuid-1', name: 'Old Lathe', version: 3 },
  };

  const conflictRes = await applySyncEventToConnection(conflictConn, staleProductEvt);
  assert.strictEqual(conflictRes.status, 'conflict', 'Stale version must trigger conflict instead of blind overwrite');
  console.log('PASS: Version-based conflict detection');

  console.log('All sync verification tests passed!');
}

runTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
