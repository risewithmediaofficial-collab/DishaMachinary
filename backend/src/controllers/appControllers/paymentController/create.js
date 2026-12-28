const mongoose = require('mongoose');

const Model = mongoose.model('Payment');
const Invoice = mongoose.model('Invoice');

const { calculate } = require('@/helpers');
const { runInTransaction } = require('@/utils/dbTransaction');
const { getNextSequence } = require('@/services/counterService');
const { enqueueOutboxEvent } = require('@/services/syncOutboxService');

const create = async (req, res) => {
  const amountToRecord = Number(req.body.amount);
  if (!Number.isFinite(amountToRecord) || amountToRecord < 0) {
    return res.status(202).json({
      success: false,
      result: null,
      message: `The Amount cannot be negative`,
    });
  }

  const currentInvoice = await Invoice.findOne({
    _id: req.body.invoice,
    removed: false,
  });

  if (!currentInvoice || !currentInvoice.stockDeducted || ['cancelled', 'reversed'].includes(currentInvoice.status)) {
    return res.status(409).json({
      success: false,
      result: null,
      message: 'Payments can only be recorded against a posted invoice',
    });
  }

  const {
    total: previousTotal,
    discount: previousDiscount,
    credit: previousCredit,
  } = currentInvoice;

  const maxAmount = calculate.sub(calculate.sub(previousTotal, previousDiscount), previousCredit);

  if (req.body.amount > maxAmount) {
    return res.status(202).json({
      success: false,
      result: null,
      message: `The Max Amount you can add is ${maxAmount}`,
    });
  }
  req.body['createdBy'] = req.admin._id;
  req.body.currency = 'INR';
  req.body.syncStatus = 'pending';

  const newCredit = calculate.add(previousCredit, amountToRecord);
  const paymentStatus = calculate.sub(previousTotal, previousDiscount) === newCredit ? 'paid' : 'partially';

  let updatePath;
  try {
    updatePath = await runInTransaction(async (session) => {
      const paymentNumber = await getNextSequence({
        entity: 'payment',
        session,
        seedFromModel: 'Payment',
      });

      const [created] = await Model.create(
        [{ ...req.body, number: paymentNumber }],
        session ? { session } : {}
      );

      const fileId = 'payment-' + created._id + '.pdf';
      const updatedPayment = await Model.findOneAndUpdate(
        { _id: created._id, removed: false },
        { $set: { pdf: fileId } },
        { new: true, ...(session ? { session } : {}) }
      ).exec();

      const updatedInvoice = await Invoice.findOneAndUpdate(
        {
          _id: currentInvoice._id,
          removed: false,
          stockDeducted: true,
          credit: previousCredit,
          $expr: {
            $gte: [
              { $subtract: [{ $subtract: ['$total', { $ifNull: ['$discount', 0] }] }, { $ifNull: ['$credit', 0] }] },
              amountToRecord,
            ],
          },
        },
        {
          $inc: { credit: amountToRecord, version: 1 },
          $set: { paymentStatus, syncStatus: 'pending', updatedAt: new Date() },
          $push: { payment: created._id },
        },
        { new: true, ...(session ? { session } : {}) }
      );

      if (!updatedInvoice) {
        throw new Error('Invoice balance changed. Refresh and try again.');
      }

      await enqueueOutboxEvent({
        entityType: 'payment',
        doc: updatedPayment,
        operation: 'create',
        dependencies: [updatedInvoice.syncId],
        terminalId: req.headers['x-terminal-id'],
        session,
      });

      await enqueueOutboxEvent({
        entityType: 'invoice',
        doc: updatedInvoice,
        operation: 'update',
        terminalId: req.headers['x-terminal-id'],
        session,
      });

      return updatedPayment;
    });
  } catch (err) {
    return res.status(409).json({
      success: false,
      result: null,
      message: err.message,
    });
  }

  return res.status(200).json({
    success: true,
    result: updatePath,
    message: 'Payment Invoice created successfully',
  });
};

module.exports = create;
