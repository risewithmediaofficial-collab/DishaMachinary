const { runInTransaction } = require('@/utils/dbTransaction');
const { enqueueOutboxEvent } = require('@/services/syncOutboxService');

const SYNCABLE_MODELS = new Set([
  'Client', 'Supplier', 'Product', 'Expense', 'Quote', 'Invoice', 'Payment', 'Setting', 'Admin',
]);

const update = async (Model, req, res) => {
  req.body.removed = false;
  const updateBody = { ...req.body };
  delete updateBody.version;
  delete updateBody._id;

  const result = await runInTransaction(async (session) => {
    const updated = await Model.findOneAndUpdate(
      {
        _id: req.params.id,
        removed: false,
      },
      {
        $set: { ...updateBody, syncStatus: 'pending', updatedAt: new Date() },
        $inc: { version: 1 },
      },
      {
        new: true,
        runValidators: true,
        ...(session ? { session } : {}),
      }
    ).exec();

    if (updated && SYNCABLE_MODELS.has(Model.modelName)) {
      await enqueueOutboxEvent({
        entityType: Model.modelName.toLowerCase(),
        doc: updated,
        operation: 'update',
        terminalId: req.headers['x-terminal-id'],
        session,
      });
    }
    return updated;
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
      message: 'we update this document ',
    });
  }
};

module.exports = update;
