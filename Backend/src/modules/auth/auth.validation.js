const { z } = require('zod');
const { ROLES } = require('../../config/constants');

// CNIC Format: XXXXX-XXXXXXX-X (13 digits with hyphens)
const cnicRegex = /^[0-9]{5}-[0-9]{7}-[0-9]{1}$/;

// Password Policy: min 8 chars, 1 uppercase, 1 lowercase, 1 number, 1 special char (SEC-1)
const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&#^()_+\-=[\]{};':"\\|,.<>/?]).{8,}$/;

/**
 * Password policy that names each condition the password fails, not only the whole rule (FR-SV-3, SEC-1).
 * Accepts exactly what passwordRegex accepts.
 */
const PASSWORD_CONDITIONS = [
  [(p) => p.length >= 8, 'Password must be at least 8 characters long'],
  [(p) => /[A-Z]/.test(p), 'Password must contain an uppercase letter'],
  [(p) => /[a-z]/.test(p), 'Password must contain a lowercase letter'],
  [(p) => /\d/.test(p), 'Password must contain a number'],
  [(p) => /[@$!%*?&#^()_+\-=[\]{};':"\\|,.<>/?]/.test(p), 'Password must contain a special character'],
];

const passwordSchema = z.string().superRefine((p, ctx) => {
  for (const [ok, message] of PASSWORD_CONDITIONS) {
    if (!ok(p)) ctx.addIssue({ code: 'custom', message });
  }
});

/**
 * Canonical forms so the same person is never stored twice (BR-1):
 * emails are lower-case, Pakistani numbers use the +92 format.
 */
function normalizePhone(raw) {
  let p = String(raw).replace(/[\s\-().]/g, '');
  if (p.startsWith('00')) p = `+${p.slice(2)}`;
  if (/^03\d{9}$/.test(p)) return `+92${p.slice(1)}`;
  if (/^92\d{10}$/.test(p)) return `+${p}`;
  return p;
}

function normalizeIdentifier(raw) {
  const t = String(raw).trim();
  return t.includes('@') ? t.toLowerCase() : normalizePhone(t);
}

const phoneSchema = z
  .string()
  .transform(normalizePhone)
  .refine((p) => /^\+\d{10,15}$/.test(p), 'Valid phone number required (e.g. +923001234567)');

const emailSchema = z
  .string()
  .trim()
  .email('Invalid email address format')
  .transform((e) => e.toLowerCase());

const registerSchema = z.object({
  emailCode: z.string().regex(/^\d{6}$/, 'Enter the six-digit code').optional(),
  role: z.enum([ROLES.CARGO_OWNER, ROLES.DRIVER, ROLES.FLEET_OWNER], {
    error: () => 'Role must be CARGO_OWNER, DRIVER, or FLEET_OWNER. Admin registration is prohibited.',
  }),
  name: z.string().min(2, 'Name must be at least 2 characters'),
  phone: phoneSchema,
  email: emailSchema,
  password: passwordSchema,
  cnicNumber: z.string().regex(cnicRegex, 'CNIC must follow format XXXXX-XXXXXXX-X (e.g. 37405-1234567-1)').optional(),
  businessName: z.string().optional(),
  businessAddress: z.string().optional(),
  preferredLanguage: z.enum(['EN', 'UR']).default('EN'),
}).refine((b) => b.role === ROLES.CARGO_OWNER || Boolean(b.cnicNumber), {
  message: 'CNIC number is required for drivers and fleet owners (FR-SV-9)',
  path: ['cnicNumber'],
});

const loginSchema = z.object({
  emailCode: z.string().regex(/^\d{6}$/, 'Enter the six-digit code').optional(),
  identifier: z.string().min(1, 'Email or phone number is required').transform(normalizeIdentifier),
  password: z.string().min(1, 'Password is required'),
  role: z.enum([ROLES.CARGO_OWNER, ROLES.DRIVER, ROLES.FLEET_OWNER, ROLES.ADMIN]),
  deviceToken: z.string().optional(),
  platform: z.enum(['android', 'ios', 'web']).default('android'),
});

const passwordRecoveryRequestSchema = z.object({
  identifier: z.string().min(1, 'Email or phone number is required').transform(normalizeIdentifier),
  role: z.enum([ROLES.CARGO_OWNER, ROLES.DRIVER, ROLES.FLEET_OWNER, ROLES.ADMIN]),
});

/** Registration codes are only for the roles that can register themselves (FR-AD-1). */
const registrationCodeSchema = z.object({
  email: emailSchema,
  role: z.enum([ROLES.CARGO_OWNER, ROLES.DRIVER, ROLES.FLEET_OWNER]),
});

const passwordResetSchema = passwordRecoveryRequestSchema.extend({
  token: z.string().min(1, 'Reset token is required'),
  newPassword: passwordSchema,
});

module.exports = {
  registrationCodeSchema,
  registerSchema,
  loginSchema,
  passwordRecoveryRequestSchema,
  passwordResetSchema,
  passwordRegex,
  passwordSchema,
  normalizePhone,
  normalizeIdentifier,
  phoneSchema,
  emailSchema,
};
