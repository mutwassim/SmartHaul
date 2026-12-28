const bcrypt = require('bcryptjs');
const prisma = require('../../config/db');
const logger = require('../../utils/logger');
const mail = require('../../services/email.service');
const { logAuthEvent, logDocumentLinks } = require('../../services/audit.service');
const { uploadVerificationDocument, generateSignedReadUrl } = require('../../services/storage.service');
const { successResponse, errorResponse } = require('../../utils/response');
const { ROLES, ACCOUNT_STATUS } = require('../../config/constants');
const { recomputeForUsers } = require('../matching/matching.service');

const MAX_DOCUMENTS_PER_USER = 20;

/**
 * Get current user profile
 */
async function getProfile(req, res, next) {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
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
        isFleetAvailable: true,
        preferredLanguage: true,
        avgRating: true,
        totalRatings: true,
        completedTripsCount: true,
        isAcceptingBids: true,
        createdAt: true,
        driverVehicle: {
          select: {
            id: true,
            vehicleType: true,
            ratedCapacity: true,
            model: true,
            year: true,
            availabilityStatus: true,
          },
        },
        fleetDrivers: {
          select: {
            driver: {
              select: { id: true, name: true, phone: true, accountStatus: true },
            },
          },
        },
      },
    });

    return successResponse(res, user, 'Profile retrieved');
  } catch (error) {
    next(error);
  }
}

/**
 * Update user profile
 * Requirement: FR-CO-1, FR-DR-2, FR-FO-2
 */
async function updateProfile(req, res, next) {
  try {
    const { name, phone, email, businessName, businessAddress, serviceArea, preferredLanguage, isFleetAvailable } = req.body;

    if (isFleetAvailable !== undefined && req.user.role !== ROLES.FLEET_OWNER) {
      return errorResponse(res, 'NOT_A_FLEET', 'Only a fleet owner can change fleet availability.', 403);
    }

    const changingEmail = email && email !== req.user.email;
    if (changingEmail || (phone && phone !== req.user.phone)) {
      const account = await prisma.user.findUnique({ where: { id: req.user.id } });
      if (!req.body.currentPassword || !await bcrypt.compare(req.body.currentPassword, account.passwordHash)) {
        return errorResponse(res, 'REAUTH_REQUIRED', 'Confirm your current password to change contact details.', 403);
      }
    }
    // If phone is updated, check uniqueness within role (BR-1)
    if (phone && phone !== req.user.phone) {
      const existing = await prisma.user.findFirst({
        where: { phone, role: req.user.role, NOT: { id: req.user.id } },
      });
      if (existing) {
        return errorResponse(res, 'PHONE_ALREADY_EXISTS', 'Phone number is already registered by another account in this role', 409);
      }
    }

    // An email already used in this role is refused (FR-CO-1, BR-1)
    if (changingEmail) {
      const existing = await prisma.user.findFirst({ where: { email, role: req.user.role } });
      if (existing) return errorResponse(res, 'EMAIL_ALREADY_EXISTS', 'Email already registered for this role.', 409);
      const target = { ...req.user, email };
      if (!req.body.emailCode) {
        let issued;
        try { issued = await mail.issue('Change email', target); }
        catch { return errorResponse(res, 'EMAIL_UNAVAILABLE', 'Unable to send verification email.', 503); }
        return errorResponse(res, 'EMAIL_CODE_REQUIRED', 'Enter the code sent to your new email, then save again.', 403, issued);
      }
    }

    // A verified driver or fleet owner who changes their name must be verified again (BR-3)
    const needsReverification =
      name &&
      name !== req.user.name &&
      req.user.accountStatus === ACCOUNT_STATUS.VERIFIED &&
      (req.user.role === ROLES.DRIVER || req.user.role === ROLES.FLEET_OWNER);

    // One transaction: a refused save gives the email code back, and a renamed carrier is never left
    // Pending with approved documents
    const updated = await prisma.$transaction(async (tx) => {
      if (changingEmail && !await mail.consume(tx, 'Change email', { ...req.user, email }, req.body.emailCode)) return null;
      if (needsReverification) {
        await tx.verificationDocument.updateMany({
          where: { userId: req.user.id, verificationStatus: 'APPROVED' },
          data: { verificationStatus: 'PENDING', verifiedAt: null, verifiedByAdminId: null },
        });
      }
      return tx.user.update({
        where: { id: req.user.id },
        data: {
          ...(needsReverification ? { accountStatus: ACCOUNT_STATUS.PENDING } : {}),
          ...(name ? { name } : {}),
          ...(phone ? { phone } : {}),
          ...(changingEmail ? { email, emailVerifiedAt: new Date() } : {}),
          ...(businessName !== undefined ? { businessName } : {}),
          ...(businessAddress !== undefined ? { businessAddress } : {}),
          ...(serviceArea ? { serviceArea } : {}),
          ...(preferredLanguage ? { preferredLanguage } : {}),
          ...(isFleetAvailable !== undefined ? { isFleetAvailable } : {}),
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
          isFleetAvailable: true,
          preferredLanguage: true,
        },
      });
    });
    if (!updated) return errorResponse(res, 'INVALID_CODE', 'Invalid or expired email code.', 400);

    if (changingEmail) mail.send(req.user.email, 'Email changed', 'Your SmartHaul email changed. Contact support if this was unexpected.')
      .catch(() => logger.error('Email change notice failed'));

    // A new service area, fleet availability or a return to Pending changes the matched lists (FR-RM-4, FR-FO-2, FR-RM-11)
    if (needsReverification || serviceArea || isFleetAvailable !== undefined) await recomputeForUsers([req.user.id]);

    await logAuthEvent({
      userId: req.user.id,
      identifier: req.user.email,
      action: 'PROFILE_UPDATED',
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });

    return successResponse(res, updated, 'Profile updated successfully');
  } catch (error) {
    // Someone else took the email or phone between the check and the save: the index decides (BR-1)
    if (error.code === 'P2002') {
      const taken = (error.meta?.target || []).includes('email') ? 'email' : 'phone';
      return errorResponse(res, `${taken.toUpperCase()}_ALREADY_EXISTS`, `This ${taken} is already registered for this role.`, 409);
    }
    next(error);
  }
}

/**
 * Upload verification document
 * Requirement: FR-SV-8, SI-4.1, SI-4.3
 */
async function uploadDocument(req, res, next) {
  try {
    if (!req.file) {
      return errorResponse(res, 'FILE_MISSING', 'Document file is required', 400);
    }

    const { documentType, expiryDate } = req.body;

    // Upload quota per user (storage abuse)
    const stored = await prisma.verificationDocument.count({ where: { userId: req.user.id } });
    if (stored >= MAX_DOCUMENTS_PER_USER) {
      return errorResponse(res, 'DOCUMENT_LIMIT_REACHED', `At most ${MAX_DOCUMENTS_PER_USER} documents can be stored per account.`, 409);
    }

    // A verified user who replaces a document that is still valid keeps bidding on it until the new one
    // is reviewed. Anything else a verified user uploads needs a fresh review first (FR-SV-12).
    const verified = req.user.accountStatus === ACCOUNT_STATUS.VERIFIED;
    const isRenewal = verified && (await prisma.verificationDocument.count({
      where: {
        userId: req.user.id,
        documentType,
        verificationStatus: 'APPROVED',
        OR: [{ expiryDate: null }, { expiryDate: { gte: new Date() } }],
      },
    })) > 0;

    // Save to file storage
    const uploadResult = await uploadVerificationDocument(req.file, req.user.id, documentType);

    // Save metadata in database (FR-SV-10)
    const doc = await prisma.verificationDocument.create({
      data: {
        userId: req.user.id,
        documentType,
        storageKey: uploadResult.storageKey,
        originalFilename: uploadResult.originalFilename,
        mimeType: uploadResult.mimeType,
        fileSizeBytes: uploadResult.fileSizeBytes,
        expiryDate: expiryDate ? new Date(expiryDate) : null,
        verificationStatus: 'PENDING',
      },
    });

    await logAuthEvent({
      userId: req.user.id,
      identifier: req.user.email,
      action: 'DOCUMENT_UPLOADED',
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });

    // A rejected user who uploads again re-enters the verification queue (FR-AD-4)
    if (req.user.accountStatus === ACCOUNT_STATUS.REJECTED || (verified && !isRenewal)) {
      await prisma.user.updateMany({
        where: { id: req.user.id, accountStatus: req.user.accountStatus },
        data: { accountStatus: ACCOUNT_STATUS.PENDING },
      });
    }

    if (verified && !isRenewal) await recomputeForUsers([req.user.id]);
    return successResponse(
      res,
      {
        id: doc.id,
        documentType: doc.documentType,
        verificationStatus: doc.verificationStatus,
        expiryDate: doc.expiryDate,
        createdAt: doc.createdAt,
      },
      'Document uploaded successfully and queued for administrator verification',
      201
    );
  } catch (error) {
    next(error);
  }
}

/**
 * List uploaded documents for user
 */
async function listDocuments(req, res, next) {
  try {
    const docs = await prisma.verificationDocument.findMany({
      where: { userId: req.user.id },
      orderBy: { createdAt: 'desc' },
    });

    const transformed = docs.map((d) => ({
      id: d.id,
      documentType: d.documentType,
      verificationStatus: d.verificationStatus,
      expiryDate: d.expiryDate,
      rejectionReason: d.rejectionReason,
      viewUrl: generateSignedReadUrl(d.storageKey),
      createdAt: d.createdAt,
    }));

    logDocumentLinks(req.user.id, docs);
    return successResponse(res, transformed, 'Documents retrieved');
  } catch (error) {
    next(error);
  }
}

/**
 * Saved locations management (FR-CO-1)
 */
async function getSavedLocations(req, res, next) {
  try {
    const locations = await prisma.savedLocation.findMany({
      where: { userId: req.user.id },
      orderBy: { isDefault: 'desc' },
    });
    return successResponse(res, locations, 'Saved locations retrieved');
  } catch (error) {
    next(error);
  }
}

async function addSavedLocation(req, res, next) {
  try {
    const { label, address, latitude, longitude, isDefault } = req.body;

    if (isDefault) {
      // Unset existing defaults
      await prisma.savedLocation.updateMany({
        where: { userId: req.user.id },
        data: { isDefault: false },
      });
    }

    const location = await prisma.savedLocation.create({
      data: {
        userId: req.user.id,
        label,
        address,
        latitude,
        longitude,
        isDefault: isDefault || false,
      },
    });

    return successResponse(res, location, 'Saved location added', 201);
  } catch (error) {
    next(error);
  }
}

async function deleteSavedLocation(req, res, next) {
  try {
    const { id } = req.params;
    await prisma.savedLocation.deleteMany({
      where: { id, userId: req.user.id },
    });
    return successResponse(res, null, 'Saved location removed');
  } catch (error) {
    next(error);
  }
}

module.exports = {
  getProfile,
  updateProfile,
  uploadDocument,
  listDocuments,
  getSavedLocations,
  addSavedLocation,
  deleteSavedLocation,
};
