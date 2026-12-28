const createCRUDController = require('@/controllers/middlewaresControllers/createCRUDController');
const mongoose = require('mongoose');
const { buildDateRangeFilter } = require('@/utils/dateFilter');
const methods = createCRUDController('Payment');

const create = require('./create');
const summary = require('./summary');
const update = require('./update');
const remove = require('./remove');
const sendMail = require('./sendMail');

methods.mail = sendMail;
methods.create = create;
methods.update = update;
methods.delete = remove;
methods.summary = summary;

methods.modeSummary = async (req, res) => {
  const Payment = mongoose.model('Payment');
  const dateFilter = buildDateRangeFilter(req.query, 'date');
  const rows = await Payment.aggregate([
    {
      $match: {
        removed: { $ne: true },
        status: { $ne: 'reversed' },
        ...dateFilter,
      },
    },
    {
      $group: {
        _id: { $ifNull: ['$method', 'cash'] },
        amount: { $sum: { $ifNull: ['$amount', 0] } },
        count: { $sum: 1 },
      },
    },
  ]);

  const result = {
    cash: 0,
    upi: 0,
    card: 0,
    bank_transfer: 0,
    other: 0,
    totalCollected: 0,
  };
  for (const r of rows) {
    const key = ['cash', 'upi', 'card', 'bank_transfer'].includes(r._id) ? r._id : 'other';
    const amt = Number(Number(r.amount || 0).toFixed(2));
    result[key] = Number((result[key] + amt).toFixed(2));
    result.totalCollected = Number((result.totalCollected + amt).toFixed(2));
  }

  return res.status(200).json({
    success: true,
    result,
    message: 'Payment mode summary fetched',
  });
};

module.exports = methods;
