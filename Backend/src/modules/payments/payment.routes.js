const express = require('express');
const router = express.Router();
const paymentController = require('./payment.controller');
const { authenticate } = require('../../middleware/auth.middleware');
const { blockSuspendedWrites } = require('../../middleware/verification.middleware');
const { validateRequest } = require('../../middleware/validate.middleware');
const {
  updatePaymentStatusSchema,
  raisePaymentDisputeSchema,
} = require('./payment.validation');

router.use(authenticate);
// A suspended user may still view their own records (FR-SV-7)
router.use(blockSuspendedWrites);

router.get('/', paymentController.listPaymentRecords);
router.get('/:id', paymentController.getPaymentRecordById);

router.post(
  '/:id/status',
  validateRequest({ body: updatePaymentStatusSchema }),
  paymentController.updatePaymentStatus
);

router.post(
  '/:id/dispute',
  validateRequest({ body: raisePaymentDisputeSchema }),
  paymentController.raisePaymentDispute
);

module.exports = router;
