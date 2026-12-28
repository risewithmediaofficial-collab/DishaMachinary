const { runInTransaction } = require('@/utils/dbTransaction');
const { enqueueOutboxEvent } = require('@/services/syncOutboxService');

const SYNCABLE_MODELS = new Set([
  'Client', 'Supplier', 'Product', 'Expense', 'Quote', 'Invoice', 'Payment', 'Setting', 'Admin',
]);

const remove = async (Model, req, res) => {
  const result = await runInTransaction(async (session) => {
    const deleted = await Model.findOneAndUpdate(
      { _id: req.params.id },
      {
        $set: {
          removed: true,
          deletedAt: new Date(),
          syncStatus: 'pending',
          updatedAt: new Date(),
        },
        $inc: { version: 1 },
      },
      {
        new: true,
        ...(session ? { session } : {}),
      }
    ).exec();

    if (deleted && SYNCABLE_MODELS.has(Model.modelName)) {
      await enqueueOutboxEvent({
        entityType: Model.modelName.toLowerCase(),
        doc: deleted,
        operation: 'delete',
        terminalId: req.headers['x-terminal-id'],
        session,
      });
    }
    return deleted;
  });

  if (!result) {
    return res.status(404).json({
      success: false,
      result: null,
      message: 'No document found ',
    });
  } else {
    return res.status(200).json({
      success: true,
      result,
      message: 'Successfully Deleted the document ',
    });
  }
};

module.exports = remove;
