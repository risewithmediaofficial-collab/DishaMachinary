const mongoose = require('mongoose');

let replicaSetChecked = false;
let supportsTransactions = false;

async function checkTransactionSupport() {
  if (replicaSetChecked) return supportsTransactions;
  if ((process.env.DB_DRIVER || '').toLowerCase() === 'sqlite') {
    replicaSetChecked = true;
    supportsTransactions = false;
    return false;
  }
  try {
    const adminDb = mongoose.connection.db.admin();
    const hello = await adminDb.command({ hello: 1 });
    supportsTransactions = Boolean(hello.setName || hello.msg === 'isdbgrid');
  } catch (err) {
    supportsTransactions = false;
  }
  replicaSetChecked = true;
  if (!supportsTransactions) {
    console.warn(
      '⚠️ MongoDB is not running as a replica set (rs0). Multi-document transactions will fall back to sequential writes.'
    );
  }
  return supportsTransactions;
}

/**
 * Executes work inside a MongoDB transaction when replica set is active,
 * or falls back cleanly with session=null on standalone MongoDB.
 */
async function runInTransaction(workFn) {
  const canTx = await checkTransactionSupport();
  if (!canTx) {
    return await workFn(null);
  }

  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await workFn(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}

module.exports = { runInTransaction, checkTransactionSupport };
