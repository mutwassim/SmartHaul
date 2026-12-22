const { z } = require('zod');
const { passwordSchema, phoneSchema, emailSchema } = require('../auth/auth.validation');

const provisionAdminSchema = z.object({
  name: z.string().min(2, 'Name is required'),
  email: emailSchema,
  phone: phoneSchema,
  password: passwordSchema,
});

const verificationDecisionSchema = z.object({
  decision: z.enum(['APPROVED', 'REJECTED']),
  rejectionReason: z.string().optional(),
});

const updateUserStatusSchema = z.object({
  status: z.enum(['VERIFIED', 'ACTIVE', 'SUSPENDED']),
  reason: z.string().min(3, 'Reason is required for status change (BR-28)'),
});

const issueResetTokenSchema = z.object({
  reason: z.string().min(3, 'Reason is required (identity check performed)'),
});

const resolveComplaintSchema = z.object({
  // UNDER_REVIEW takes a Pending complaint up; RESOLVED and REJECTED close it (FR-AD-10)
  decision: z.enum(['UNDER_REVIEW', 'RESOLVED', 'REJECTED']),
  adminRemarks: z.string().trim().optional(),
  adjustedFare: z.number().positive().optional(),
  adjustedPaymentStatus: z.enum(['PENDING', 'PARTIAL', 'PAID']).optional(),
  waivePenalty: z.boolean().optional(), // Cancellation disputes only: lifts the no-show penalty
}).refine((b) => b.decision === 'UNDER_REVIEW' || (b.adminRemarks && b.adminRemarks.length >= 3), {
  message: 'Written remarks are required to resolve or reject a complaint (FR-AD-10)',
  path: ['adminRemarks'],
});

const broadcastAnnouncementSchema = z.object({
  title: z.string().min(3, 'Title is required'),
  message: z.string().min(5, 'Message content is required'),
  targetRole: z.enum(['ALL', 'CARGO_OWNER', 'DRIVER', 'FLEET_OWNER']).default('ALL'),
});

module.exports = {
  provisionAdminSchema,
  verificationDecisionSchema,
  updateUserStatusSchema,
  issueResetTokenSchema,
  resolveComplaintSchema,
  broadcastAnnouncementSchema,
};
