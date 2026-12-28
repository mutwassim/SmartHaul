const { z } = require('zod');
const { phoneSchema, emailSchema } = require('../auth/auth.validation');

const DOCUMENT_TYPES = ['CNIC_FRONT', 'CNIC_BACK', 'DRIVING_LICENCE', 'VEHICLE_REGISTRATION', 'BUSINESS_REGISTRATION'];

const updateProfileSchema = z.object({
  currentPassword: z.string().max(256).optional(),
  emailCode: z.string().max(6).optional(),
  name: z.string().trim().min(2).max(100).optional(),
  phone: phoneSchema.optional(),
  email: emailSchema.optional(),
  businessName: z.string().trim().max(150).optional(),
  businessAddress: z.string().trim().max(300).optional(),
  serviceArea: z.array(z.string().trim().min(1).max(60)).max(30).optional(),
  preferredLanguage: z.enum(['EN', 'UR']).optional(),
  isFleetAvailable: z.boolean().optional(),
});

const uploadDocumentSchema = z.object({
  documentType: z.enum(DOCUMENT_TYPES, {
    error: () => `documentType must be one of ${DOCUMENT_TYPES.join(', ')}`,
  }),
  expiryDate: z
    .string()
    .optional()
    .refine((v) => v === undefined || v === '' || !Number.isNaN(Date.parse(v)), 'expiryDate must be a valid date')
    .refine((v) => !v || Date.parse(v) > Date.now(), 'expiryDate must be in the future'),
}).refine((d) => d.documentType !== 'DRIVING_LICENCE' || d.expiryDate, {
  message: 'Enter the expiry date of the driving licence', // needed to re-verify on expiry (FR-SV-12)
  path: ['expiryDate'],
});

const savedLocationSchema = z.object({
  label: z.string().trim().min(1).max(50),
  address: z.string().trim().min(1).max(300),
  latitude: z.coerce.number().min(-90).max(90),
  longitude: z.coerce.number().min(-180).max(180),
  isDefault: z.boolean().optional(),
});

module.exports = { updateProfileSchema, uploadDocumentSchema, savedLocationSchema, DOCUMENT_TYPES };
