const mongoose = require('mongoose');
const { runInTransaction } = require('@/utils/dbTransaction');
const { enqueueOutboxEvent } = require('@/services/syncOutboxService');

const Model = mongoose.model('Payment');
const Invoice = mongoose.model('Invoice');

const remove = async (req, res) => {
  const previousPayment = await Model.findOne({
    _id: req.params.id,
    removed: false,
  });

  if (!previousPayment) {
    return res.status(404).json({
      success: false,
      result: null,
      message: 'Payment not found',
    });
  }

  const reason = String(req.body?.reason || 'Payment deleted / reversed').trim();
  const paymentAmount = Number(previousPayment.amount || 0);
  const invoiceId = previousPayment.invoice?._id || previousPayment.invoice;

  const result = await runInTransaction(async (session) => {
    const updatedPayment = await Model.findOneAndUpdate(
      { _id: req.params.id, removed: false },
      {
        $set: {
          removed: true,
          deletedAt: new Date(),
          status: 'reversed',
          reversedAt: new Date(),
          reversalReason: reason,
          syncStatus: 'pending',
          updatedAt: new Date(),
        },
        $inc: { version: 1 },
      },
      { new: true, ...(session ? { session } : {}) }
    ).exec();

    if (updatedPayment) {
      await enqueueOutboxEvent({
        entityType: 'payment',
        doc: updatedPayment,
        operation: 'reverse',
        terminalId: req.headers['x-terminal-id'],
        session,
      });
    }

    if (invoiceId) {
      const invoice = await Invoice.findOne({ _id: invoiceId, removed: false }).session(session);
      if (invoice) {
        const currentCredit = Number(invoice.credit || 0);
        const newCredit = Math.max(0, currentCredit - paymentAmount);
        const invoiceTotal = Number(invoice.total || 0);
        const invoiceDiscount = Number(invoice.discount || 0);
        const netPayable = Math.max(0, invoiceTotal - invoiceDiscount);

        const newPaymentStatus =
          newCredit >= netPayable ? 'paid' : newCredit > 0 ? 'partially' : 'unpaid';

        const updatedInvoice = await Invoice.findOneAndUpdate(
          { _id: invoiceId },
          {
            $set: {
              credit: newCredit,
              paymentStatus: newPaymentStatus,
              syncStatus: 'pending',
              updatedAt: new Date(),
            },
            $inc: { version: 1 },
            $pull: { payment: previousPayment._id },
          },
          { new: true, ...(session ? { session } : {}) }
        );
        if (updatedInvoice) {
          await enqueueOutboxEvent({
            entityType: 'invoice',
            doc: updatedInvoice,
            operation: 'update',
            terminalId: req.headers['x-terminal-id'],
            session,
          });
        }
      }
    }

    await mongoose.model('AuditLog').create(
      [
        {
          user: req.admin._id,
          action: 'payment.delete',
          entity: 'Payment',
          entityId: previousPayment._id,
          reason,
          changes: { amount: paymentAmount, invoice: invoiceId },
        },
      ],
      session ? { session } : {}
    );

    return updatedPayment;
  });

  return res.status(200).json({
    success: true,
    result,
    message: 'Payment deleted successfully',
  });
};

module.exports = remove;
