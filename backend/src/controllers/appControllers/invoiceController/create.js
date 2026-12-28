const mongoose = require('mongoose');

const Model = mongoose.model('Invoice');

const { calculate } = require('@/helpers');
const { increaseBySettingKey } = require('@/middlewares/settings');
const schema = require('./schemaValidate');
const { prepareInvoice } = require('./prepareInvoice');
const { applyInvoiceStock } = require('./invoiceStock');
const { runInTransaction } = require('@/utils/dbTransaction');
const { getNextSequence } = require('@/services/counterService');
const { enqueueOutboxEvent } = require('@/services/syncOutboxService');

const create = async (req, res) => {
  let body = { ...req.body };

  const { error, value } = schema.validate(body);
  if (error) {
    const { details } = error;
    return res.status(400).json({
      success: false,
      result: null,
      message: details[0]?.message,
    });
  }

  const { items = [], taxRate = 0, discount = 0, gstEnabled = false } = value;
  let invoiceTotals;
  try {
    invoiceTotals = await prepareInvoice({ items, client: value.client, gstEnabled, taxRate, discount });
  } catch (error) {
    return res.status(400).json({ success: false, result: null, message: error.message });
  }

  Object.assign(body, invoiceTotals, { taxRate, discount });

  let paymentStatus = calculate.sub(invoiceTotals.total, discount) === 0 ? 'paid' : 'unpaid';

  body['paymentStatus'] = paymentStatus;
  body['createdBy'] = req.admin._id;
  body['stockDeducted'] = ['sent', 'posted'].includes(value.status);
  body['syncStatus'] = 'pending';
  body.currency = 'INR';

  let updateResult;
  try {
    updateResult = await runInTransaction(async (session) => {
      // Atomic invoice numbering to prevent collisions
      const existingSameNumber = await Model.findOne({
        year: body.year,
        number: body.number,
        removed: false,
      })
        .session(session)
        .lean();

      if (!body.number || existingSameNumber) {
        body.number = await getNextSequence({
          entity: 'invoice',
          year: body.year,
          session,
          seedFromModel: 'Invoice',
        });
      } else {
        // Keep Counter in sync with manually supplied number
        const Counter = mongoose.model('Counter');
        const key = `invoice:${body.year}:${process.env.BRANCH_ID || 'SHOP-001'}`;
        await Counter.updateOne(
          { _id: key },
          { $max: { seq: Number(body.number) } },
          { upsert: true, session }
        );
      }

      const [result] = await Model.create([body], session ? { session } : {});

      if (result.stockDeducted) {
        await applyInvoiceStock({
          invoiceId: result._id,
          items: result.items,
          direction: -1,
          createdBy: req.admin._id,
          session,
        });
      }

      const fileId = 'invoice-' + result._id + '.pdf';

      let paidAmount = 0;
      const rawBreakdown = Array.isArray(body.paymentBreakdown)
        ? body.paymentBreakdown
            .map((b) => ({ method: b.method || 'cash', amount: Math.max(0, Number(b.amount || 0)) }))
            .filter((b) => b.amount > 0)
        : [];

      if (rawBreakdown.length > 0) {
        const sumBreakdown = rawBreakdown.reduce((s, b) => s + b.amount, 0);
        paidAmount = Math.min(sumBreakdown, Number(result.total || 0));
      } else if (body.paidNow !== undefined && body.paidNow !== null && Number(body.paidNow) >= 0) {
        paidAmount = Math.min(Number(body.paidNow), Number(result.total || 0));
      } else if (body.paidAmount !== undefined && body.paidAmount !== null && Number(body.paidAmount) >= 0) {
        paidAmount = Math.min(Number(body.paidAmount), Number(result.total || 0));
      } else if (result.paymentStatus === 'paid') {
        paidAmount = Number(result.total || 0);
      }

      const finalBreakdown =
        rawBreakdown.length > 0
          ? rawBreakdown
          : paidAmount > 0
            ? [{ method: body.paymentMethod || 'cash', amount: paidAmount }]
            : [];

      const paymentRecords = [];
      if (paidAmount > 0) {
        const Payment = mongoose.model('Payment');
        let remainingToRecord = paidAmount;
        for (const leg of finalBreakdown) {
          const legAmt = Math.min(leg.amount, remainingToRecord);
          if (legAmt <= 0) continue;
          remainingToRecord = Number((remainingToRecord - legAmt).toFixed(2));

          const paymentNumber = await getNextSequence({
            entity: 'payment',
            session,
            seedFromModel: 'Payment',
          });
          const [createdPayment] = await Payment.create(
            [
              {
                number: paymentNumber,
                client: result.client,
                invoice: result._id,
                date: result.date || new Date(),
                amount: legAmt,
                method: leg.method || 'cash',
                currency: result.currency || 'INR',
                createdBy: req.admin._id,
                status: 'posted',
                syncStatus: 'pending',
                ref: `Bill #${result.number}/${result.year}`,
                description: `Payment (${leg.method || 'cash'}) recorded for Bill #${result.number}/${result.year}`,
              },
            ],
            session ? { session } : {}
          );
          const paymentPdf = 'payment-' + createdPayment._id + '.pdf';
          const updatedPay = await Payment.findOneAndUpdate(
            { _id: createdPayment._id },
            { $set: { pdf: paymentPdf } },
            { new: true, ...(session ? { session } : {}) }
          );
          paymentRecords.push(updatedPay);
        }
      }

      const newPaymentStatus =
        paidAmount >= result.total ? 'paid' : (paidAmount > 0 ? 'partially' : 'unpaid');
      const updatePayload = {
        $set: {
          pdf: fileId,
          credit: paidAmount,
          paymentStatus: newPaymentStatus,
          paymentBreakdown: finalBreakdown,
          syncStatus: 'pending',
        },
      };
      if (paymentRecords.length > 0) {
        updatePayload.$addToSet = { payment: { $each: paymentRecords.map((p) => p._id) } };
      }

      const finalInvoice = await Model.findOneAndUpdate(
        { _id: result._id },
        updatePayload,
        {
          new: true,
          ...(session ? { session } : {}),
        }
      )
        .populate('client')
        .exec();

      await mongoose.model('AuditLog').create(
        [
          {
            user: req.admin._id,
            action: result.stockDeducted ? 'invoice.post' : 'invoice.create_draft',
            entity: 'Invoice',
            entityId: result._id,
            changes: { number: result.number, year: result.year, total: result.total, status: result.status },
          },
        ],
        session ? { session } : {}
      );

      await enqueueOutboxEvent({
        entityType: 'invoice',
        doc: finalInvoice,
        operation: 'create',
        terminalId: req.headers['x-terminal-id'],
        session,
      });

      for (const paymentRecord of paymentRecords) {
        await enqueueOutboxEvent({
          entityType: 'payment',
          doc: paymentRecord,
          operation: 'create',
          dependencies: [finalInvoice.syncId],
          terminalId: req.headers['x-terminal-id'],
          session,
        });
      }

      return finalInvoice;
    });
  } catch (err) {
    return res.status(400).json({ success: false, result: null, message: err.message });
  }

  increaseBySettingKey({
    settingKey: 'last_invoice_number',
  });

  return res.status(200).json({
    success: true,
    result: updateResult,
    message: 'Invoice created successfully',
  });
};

module.exports = create;
