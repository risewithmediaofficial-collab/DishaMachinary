const { runInTransaction } = require('@/utils/dbTransaction');
const { enqueueOutboxEvent } = require('@/services/syncOutboxService');

const SYNCABLE_MODELS = new Set([
  'Client', 'Supplier', 'Product', 'Expense', 'Quote', 'Invoice', 'Payment', 'Setting', 'Admin',
]);

const create = async (Model, req, res) => {
  req.body.removed = false;
  if (Model.schema.path('createdBy') && req.admin?._id) {
    req.body.createdBy = req.admin._id;
  }
  req.body.syncStatus = 'pending';

  const result = await runInTransaction(async (session) => {
    const doc = new Model({ ...req.body });
    const saved = await doc.save(session ? { session } : {});
    if (SYNCABLE_MODELS.has(Model.modelName)) {
      await enqueueOutboxEvent({
        entityType: Model.modelName.toLowerCase(),
        doc: saved,
        operation: 'create',
        terminalId: req.headers['x-terminal-id'],
        session,
      });
    }
    return saved;
  });

  return res.status(200).json({
    success: true,
    result,
    message: 'Successfully Created the document in Model ',
  });
};

module.exports = create;
