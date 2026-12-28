const mongoose = require('mongoose');
const syncConfig = require('@/config/syncConfig');

/**
 * Atomically generates the next sequence number for invoices, quotes, and payments.
 * Prevents duplicate numbers under concurrent requests.
 */
async function getNextSequence({ entity, year, branchId = syncConfig.branchId, session = null, seedFromModel = null }) {
  const Counter = mongoose.model('Counter');
  const key = year ? `${entity}:${year}:${branchId}` : `${entity}:${branchId}`;

  // Ensure counter is seeded at least to the current max number in the collection
  const existingCounter = await Counter.findById(key).session(session).lean();
  if (!existingCounter && seedFromModel) {
    const Model = mongoose.model(seedFromModel);
    const query = year ? { year, removed: false } : { removed: false };
    const latest = await Model.findOne(query).sort({ number: -1 }).select('number').session(session).lean();
    const initialSeq = Number(latest?.number || 0);
    await Counter.updateOne(
      { _id: key },
      { $setOnInsert: { seq: initialSeq } },
      { upsert: true, session }
    );
  }

  const updated = await Counter.findOneAndUpdate(
    { _id: key },
    { $inc: { seq: 1 } },
    { upsert: true, new: true, session }
  ).lean();

  return updated.seq;
}

module.exports = { getNextSequence };
