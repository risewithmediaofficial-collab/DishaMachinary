const express = require('express');
const { catchErrors } = require('@/handlers/errorHandlers');
const syncController = require('@/controllers/syncController');
const adminAuth = require('@/controllers/coreControllers/adminAuth');

const router = express.Router();

// Local UI Sync Dashboard endpoints (authenticated user)
router.route('/sync/status').get(adminAuth.isValidAuthToken, catchErrors(syncController.status));
router.route('/sync/retry').post(adminAuth.isValidAuthToken, catchErrors(syncController.retry));
router.route('/sync/trigger').post(adminAuth.isValidAuthToken, catchErrors(syncController.trigger));

// Cloud Sync Receiver / Pull endpoints (verified via x-sync-secret in controller)
router.route('/sync/push').post(catchErrors(syncController.push));
router.route('/sync/pull').get(catchErrors(syncController.pull));

module.exports = router;
