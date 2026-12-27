const express = require('express');
const multer = require('multer');
const router = express.Router();
const complaintController = require('./complaint.controller');
const { authenticate } = require('../../middleware/auth.middleware');
const { blockSuspendedWrites } = require('../../middleware/verification.middleware');
const { LIMITS } = require('../../config/constants');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: LIMITS.MAX_FILE_SIZE_BYTES + 1 }, // multer refuses a file that reaches its limit; 5 MB itself is allowed
});

router.use(authenticate);
// A suspended user may still view their own records (FR-SV-7)
router.use(blockSuspendedWrites);

router.post('/', upload.array('attachments', LIMITS.MAX_COMPLAINT_IMAGES), complaintController.createComplaint);
router.get('/', complaintController.listMyComplaints);
router.put('/:id/withdraw', complaintController.withdrawComplaint);

module.exports = router;
