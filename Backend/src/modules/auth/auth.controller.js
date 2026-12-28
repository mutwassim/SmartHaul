const bcrypt = require('bcryptjs');
const prisma = require('../../config/db');
const { generateToken, revokeToken, retireToken, verifyToken } = require('../../utils/token');
const { encrypt, hashDeterministic } = require('../../services/encryption.service');
const { logAuthEvent } = require('../../services/audit.service');
const { registerDeviceToken, dispatchNotification } = require('../../services/fcm.service');
const logger = require('../../utils/logger');
const { successResponse, errorResponse } = require('../../utils/response');
const { ROLES, ACCOUNT_STATUS, SECURITY } = require('../../config/constants');
const mail = require('../../services/email.service');
const codeError = (res) => errorResponse(res, 'INVALID_CODE', 'Enter a valid, unexpired six-digit email code.', 400);
const unavailable = (res) => errorResponse(res, 'EMAIL_UNAVAILABLE', 'Email delivery is unavailable. Try again later.', 503);

// Used to spend the same time on unknown accounts as on real ones
const DUMMY_HASH = bcrypt.hashSync('smarthaul-timing-equaliser', 10);

const cookieOptions = {
  path: '/api/v1', httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production',
};

function sessionPayload(req, res, token) {
  if (req.headers?.['x-requested-with'] !== 'SmartHaul') return { token };
  res.cookie('sh_session', token, cookieOptions);
  return {};
}

/** Rolls the registration back, so the email code stays usable. */
class DuplicateAccount extends Error {
  constructor(field) {
    super('Duplicate account');
    this.field = field;
  }
}

function duplicateError(res, field) {
  const [code, message] = {
    phone: ['PHONE_ALREADY_REGISTERED', 'An account with this contact number already exists for the selected role.'],
    email: ['EMAIL_ALREADY_REGISTERED', 'An account with this email address already exists for the selected role.'],
    cnicHash: ['CNIC_ALREADY_REGISTERED', 'This CNIC number is already associated with another account in the selected role (BR-2).'],
  }[field];
  return errorResponse(res, code, message, 409);
}

async function register(req, res, next) {
  try {
    const {
      role,
      name,
      phone,
      email,
      password,
      cnicNumber,
      businessName,
      businessAddress,
      preferredLanguage,
    } = req.body;

    // Security Gate: Reject admin self-registration (FR-AD-1)
    if (role === ROLES.ADMIN) {
      return errorResponse(
        res,
        'ADMIN_SELF_REGISTRATION_PROHIBITED',
        'Administrator accounts cannot be self-registered. They must be provisioned directly by an authorized administrator (FR-AD-1).',
        403
      );
    }

    // 1. Hash the password (SEC-2, CON-11) and protect the CNIC (SEC-7, CON-12) before the transaction opens
    const passwordHash = await bcrypt.hash(password, 10);
    const cnicHash = cnicNumber ? hashDeterministic(cnicNumber) : null;
    const cnic = cnicNumber ? encrypt(cnicNumber) : null;

    // 2. Cargo owners are immediately ACTIVE; Drivers and Fleet Owners are PENDING verification (BR-1, Table C-2)
    const initialStatus =
      role === ROLES.CARGO_OWNER ? ACCOUNT_STATUS.ACTIVE : ACCOUNT_STATUS.PENDING;

    try { mail.settings(); } catch { return unavailable(res); }

    // 3. Use the email code and create the account in one step. When the account cannot be created the
    // code is given back, so the person corrects the detail and submits the same code. Nothing about
    // existing accounts is revealed without a valid code.
    let newUser;
    try {
      newUser = await prisma.$transaction(async (tx) => {
        if (!await mail.consume(tx, 'Registration', { email, role }, req.body.emailCode)) return null;

        // One account per phone, email and CNIC in each role (BR-1, BR-2)
        const taken = async (where) => Boolean(await tx.user.findFirst({ where: { ...where, role }, select: { id: true } }));
        if (await taken({ phone })) throw new DuplicateAccount('phone');
        if (await taken({ email })) throw new DuplicateAccount('email');
        if (cnicHash && await taken({ cnicHash })) throw new DuplicateAccount('cnicHash');

        return tx.user.create({
          data: {
            role,
            name,
            phone,
            email,
            passwordHash,
            emailVerifiedAt: new Date(),
            accountStatus: initialStatus,
            cnicEncrypted: cnic ? cnic.encryptedData : null,
            cnicIv: cnic ? cnic.iv : null,
            cnicTag: cnic ? cnic.authTag : null,
            cnicHash,
            businessName: businessName || null,
            businessAddress: businessAddress || null,
            preferredLanguage: preferredLanguage || 'EN',
          },
          select: {
            id: true,
            role: true,
            name: true,
            phone: true,
            email: true,
            accountStatus: true,
            businessName: true,
            businessAddress: true,
            serviceArea: true,
            preferredLanguage: true,
            createdAt: true,
          },
        });
      });
    } catch (createError) {
      if (createError instanceof DuplicateAccount) return duplicateError(res, createError.field);
      // Two simultaneous registrations: the database index decides (BR-1, BR-2)
      if (createError.code === 'P2002') {
        const fields = createError.meta?.target || [];
        return duplicateError(res, ['email', 'phone'].find((f) => fields.includes(f)) || 'cnicHash');
      }
      throw createError;
    }
    if (!newUser) return codeError(res);

    // 6. Log authentication & registration activity (FR-SV-14)
    await logAuthEvent({
      userId: newUser.id,
      identifier: email,
      action: 'REGISTERED',
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });

    // 7. Dispatch welcome notification (FR-NC-1)
    // Names the role registered and, for drivers and fleet owners, the steps that remain
    const ROLE_LABEL = { CARGO_OWNER: 'cargo owner', DRIVER: 'driver', FLEET_OWNER: 'fleet owner' };
    const verificationNotice =
      role === ROLES.CARGO_OWNER
        ? 'Welcome to SmartHaul! Your cargo owner account is ready. You can now create shipment requests.'
        : `Welcome to SmartHaul! Your ${ROLE_LABEL[role]} account has been created. Next steps: upload your identity` +
          `${role === ROLES.DRIVER ? ', licence and vehicle' : ' and business'} documents, then an administrator reviews them. ` +
          'You can bid once your account is verified.';

    await dispatchNotification({
      recipientId: newUser.id,
      type: 'REGISTRATION_CONFIRMED',
      title: 'Welcome to SmartHaul',
      message: verificationNotice,
    });

    // Generate JWT token
    const token = generateToken(newUser);

    return successResponse(
      res,
      {
        user: newUser,
        ...sessionPayload(req, res, token),
      },
      'Registration successful',
      201
    );
  } catch (error) {
    next(error);
  }
}

/**
 * User login with lockout protection
 * Requirement: SEC-5, FR-SV-2
 */
async function login(req, res, next) {
  try {
    const { identifier, password, role, deviceToken, platform } = req.body;
    const ipAddress = req.ip;

    // Search user by email or phone within the given role
    const user = await prisma.user.findFirst({
      where: {
        role,
        OR: [{ email: identifier }, { phone: identifier }],
      },
    });

    // Generic invalid credential response to avoid account enumeration (FR-SV-2)
    const invalidCredsResponse = () => {
      return errorResponse(res, 'INVALID_CREDENTIALS', 'Invalid identifier, password, or role combination', 401);
    };

    if (!user) {
      // Same work as a real attempt so response time does not reveal whether the account exists
      await bcrypt.compare(password, DUMMY_HASH);
      await logAuthEvent({
        identifier,
        action: 'LOGIN_FAILED',
        ipAddress,
        userAgent: req.headers['user-agent'],
      });
      return invalidCredsResponse();
    }

    // Check account lockout (SEC-5, FR-SV-2)
    const now = new Date();
    if (user.lockoutUntil && user.lockoutUntil > now) {
      // The password is not looked at, so guessing learns nothing while the account is locked
      const minutesRemaining = Math.ceil((user.lockoutUntil - now) / (60 * 1000));
      return errorResponse(
        res,
        'ACCOUNT_LOCKED',
        `Account is temporarily locked due to repeated failed login attempts. Please try again in ${minutesRemaining} minutes (SEC-5).`,
        423
      );
    }

    // Check if password matches
    const isPasswordValid = await bcrypt.compare(password, user.passwordHash);

    if (!isPasswordValid) {
      // Failures count inside a 15-minute window (SEC-5). The increment is done by the database,
      // so simultaneous wrong guesses cannot slip past the limit.
      const windowStart = new Date(Date.now() - SECURITY.FAILED_ATTEMPTS_WINDOW_MS);
      const restarted = await prisma.user.updateMany({
        where: { id: user.id, OR: [{ firstFailedAt: null }, { firstFailedAt: { lt: windowStart } }] },
        data: { failedLoginAttempts: 1, firstFailedAt: new Date(), lockoutUntil: null },
      });
      let failedAttempts = 1;
      if (restarted.count === 0) {
        const counted = await prisma.user.update({
          where: { id: user.id },
          data: { failedLoginAttempts: { increment: 1 } },
          select: { failedLoginAttempts: true },
        });
        failedAttempts = counted.failedLoginAttempts;
      }

      if (failedAttempts >= SECURITY.MAX_FAILED_LOGIN_ATTEMPTS) {
        await prisma.user.update({
          where: { id: user.id },
          data: { lockoutUntil: new Date(Date.now() + SECURITY.LOCKOUT_DURATION_MS) },
        });
        await logAuthEvent({
          userId: user.id,
          identifier,
          action: 'ACCOUNT_LOCKED',
          ipAddress,
          userAgent: req.headers['user-agent'],
        });
        // The holder is told the account is locked (SEC-5)
        await dispatchNotification({
          recipientId: user.id,
          type: 'ACCOUNT_SUSPENDED_OR_REINSTATED',
          title: 'Account temporarily locked',
          message: 'Your account was locked for 30 minutes after repeated failed login attempts. If this was not you, contact an administrator.',
        });
      } else {
        await logAuthEvent({
          userId: user.id,
          identifier,
          action: 'LOGIN_FAILED',
          ipAddress,
          userAgent: req.headers['user-agent'],
        });
      }

      return invalidCredsResponse();
    }

    if (user.emailVerifiedAt === null) {
      if (!req.body.emailCode) {
        let issued;
        try { issued = await mail.issue('Verify sign-in', user); } catch { return unavailable(res); }
        return errorResponse(res, 'EMAIL_CODE_REQUIRED', 'Enter the code sent to your registered email.', 403, issued);
      }
      const verified = await prisma.$transaction(async tx => {
        if (!await mail.consume(tx, 'Verify sign-in', user, req.body.emailCode)) return false;
        const result = await tx.user.updateMany({
          where: { id: user.id, email: user.email, tokenVersion: user.tokenVersion },
          data: { emailVerifiedAt: new Date() },
        });
        return result.count === 1;
      });
      if (!verified) return codeError(res);
    }

    // Reset failed login counter on successful authentication
    await prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: 0,
        firstFailedAt: null,
        lockoutUntil: null,
        lastLoginAt: now,
      },
    });

    // Register device token for push notifications if provided (SI-3.2)
    if (deviceToken) {
      await registerDeviceToken(user.id, deviceToken, platform);
    }

    // Log auth success (FR-SV-13)
    await logAuthEvent({
      userId: user.id,
      identifier,
      action: 'LOGIN_SUCCESS',
      ipAddress,
      userAgent: req.headers['user-agent'],
    });

    // Generate JWT token (SEC-3, SEC-4)
    const token = generateToken(user);

    return successResponse(
      res,
      {
        user: {
          id: user.id,
          role: user.role,
          name: user.name,
          phone: user.phone,
          email: user.email,
          accountStatus: user.accountStatus,
          businessName: user.businessName,
          businessAddress: user.businessAddress,
          serviceArea: user.serviceArea,
          isFleetAvailable: user.isFleetAvailable,
          preferredLanguage: user.preferredLanguage,
          avgRating: user.avgRating,
          completedTripsCount: user.completedTripsCount,
        },
        ...sessionPayload(req, res, token),
      },
      'Login successful'
    );
  } catch (error) {
    next(error);
  }
}

/**
 * User logout
 * Invalidates current session token (SEC-4)
 */
async function logout(req, res, next) {
  try {
    if (req.headers?.['x-requested-with'] === 'SmartHaul') res.clearCookie('sh_session', cookieOptions);
    if (req.token) {
      await revokeToken(req.token);
    }

    // Stop pushes to this device after logout (SI-3.2)
    const deviceToken = req.body && req.body.deviceToken;
    if (typeof deviceToken === 'string' && deviceToken.length > 0) {
      await prisma.deviceToken.deleteMany({ where: { token: deviceToken, userId: req.user.id } });
    }

    if (req.user) {
      await logAuthEvent({
        userId: req.user.id,
        identifier: req.user.email,
        action: 'LOGOUT',
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });
    }

    return successResponse(res, null, 'Successfully logged out and session invalidated');
  } catch (error) {
    next(error);
  }
}

async function requestRegistrationCode(req, res) {
  try {
    const issued = await mail.issue('Registration', req.body);
    return successResponse(res, issued, issued.sent
      ? 'Check your email for the verification code.'
      : `A code was sent moments ago. Enter that code, or ask for a new one in ${issued.retryAfterSeconds} seconds.`);
  } catch { return unavailable(res); }
}

function findAccount({ identifier, role }) {
  return prisma.user.findFirst({ where: { role, OR: [{ email: identifier }, { phone: identifier }] } });
}

async function requestPasswordRecovery(req, res, next) {
  try {
    let cooldown;
    try { ({ cooldown } = mail.settings()); } catch { return unavailable(res); }
    const user = await findAccount(req.body);
    if (user) {
      await logAuthEvent({ userId: user.id, identifier: user.email, action: 'PASSWORD_RESET_REQUESTED', ipAddress: req.ip });
      mail.issue('Password reset', user).catch(() => logger.error('Password reset delivery failed'));
    }
    // The same reply for every request, so it never shows whether the account exists
    return successResponse(res, { retryAfterSeconds: cooldown },
      `If an account matches, a code is on its way. You can ask for another after ${cooldown} seconds.`);
  } catch (err) { next(err); }
}

async function resetPassword(req, res, next) {
  try {
    const user = await findAccount(req.body);
    if (!user) return codeError(res);
    const passwordHash = await bcrypt.hash(req.body.newPassword, 10);
    const ok = await prisma.$transaction(async tx => {
      if (!await mail.consume(tx, 'Password reset', user, req.body.token)) return false;
      const result = await tx.user.updateMany({
        where: { id: user.id, email: user.email, tokenVersion: user.tokenVersion },
        // The code reached the registered mailbox, so it also proves an address not verified before
        data: { passwordHash, emailVerifiedAt: user.emailVerifiedAt || new Date(), failedLoginAttempts: 0, firstFailedAt: null, lockoutUntil: null, tokenVersion: { increment: 1 } },
      });
      return result.count === 1;
    });
    if (!ok) return codeError(res);
    await logAuthEvent({ userId: user.id, identifier: user.email, action: 'PASSWORD_RESET_SUCCESS', ipAddress: req.ip });
    mail.send(user.email, 'Password changed', 'Your password was changed. Contact support if this was unexpected.')
      .catch(() => logger.error('Password change notification failed'));
    return successResponse(res, null, 'Password changed. Sign in again.');
  } catch (err) { next(err); }
}

/**
 * Issue a fresh token for an active session, so a user who keeps working is not logged out
 * mid-task (SEC-3, FR-SV-2). The 30-day absolute limit still counts from the original login.
 */
async function refreshSession(req, res, next) {
  try {
    // A suspended user may read their account until the session ends, but not extend it (FR-AD-5)
    if (req.user.accountStatus === ACCOUNT_STATUS.SUSPENDED) {
      return errorResponse(res, 'ACCOUNT_SUSPENDED', 'Your account is suspended, so this session cannot be extended.', 403);
    }
    const decoded = verifyToken(req.token);
    const token = generateToken(
      { id: req.user.id, role: req.user.role, accountStatus: req.user.accountStatus, tokenVersion: req.user.tokenVersion },
      { issuedAt: decoded.createdAt }
    );
    await retireToken(req.token);
    return successResponse(res, sessionPayload(req, res, token), 'Session refreshed');
  } catch (error) {
    next(error);
  }
}

module.exports = {
  requestRegistrationCode,
  register,
  refreshSession,
  login,
  logout,
  requestPasswordRecovery,
  resetPassword,
};
