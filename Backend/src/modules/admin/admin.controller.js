const bcrypt = require('bcryptjs');
const prisma = require('../../config/db');
const { decrypt } = require('../../services/encryption.service');
const { today } = require('../../utils/deliveryDate');
const { logAdminAction, logDocumentLinks } = require('../../services/audit.service');
const { generateSignedReadUrl } = require('../../services/storage.service');
const { dispatchNotification } = require('../../services/fcm.service');
const { recomputeForUsers } = require('../matching/matching.service');
const { getPaginationParams, buildPaginationMeta } = require('../../utils/pagination');
const { parsePeriod } = require('../../utils/period');
const { successResponse, errorResponse } = require('../../utils/response');
const {
  ROLES,
  ACCOUNT_STATUS,
  SHIPMENT_STATUS,
  BID_STATUS,
  COMPLAINT_CATEGORIES,
} = require('../../config/constants');

const COMPLAINT_STATUSES = ['PENDING', 'UNDER_REVIEW', 'RESOLVED', 'REJECTED', 'WITHDRAWN'];
// From booking until delivery the shipment is in progress (FR-AD-5, FR-AD-8)
const ACTIVE_SHIPMENT_STATUSES = ['BOOKED', 'REACHED_PICKUP', 'CARGO_LOADED', 'IN_TRANSIT', 'REACHED_DESTINATION'];
const WINDOW_UNITS = { days: 1, months: 30, years: 365 };
const OPEN_COMPLAINT_STATUSES = ['PENDING', 'UNDER_REVIEW'];

/**
 * Provision new administrator account
 * Requirement: FR-AD-1 (Administrators are provisioned, not self-registered)
 */
async function provisionAdmin(req, res, next) {
  try {
    const { name, email, phone, password } = req.body;

    // Check unique email and phone for ADMIN role (BR-1)
    const existing = await prisma.user.findFirst({
      where: {
        role: ROLES.ADMIN,
        OR: [{ email }, { phone }],
      },
    });

    if (existing) {
      return errorResponse(res, 'ADMIN_ALREADY_EXISTS', 'An admin with this email or phone already exists', 409);
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const admin = await prisma.user.create({
      data: {
        role: ROLES.ADMIN,
        name,
        email,
        phone,
        passwordHash,
        accountStatus: ACCOUNT_STATUS.ACTIVE,
      },
      select: {
        id: true,
        role: true,
        name: true,
        email: true,
        phone: true,
        accountStatus: true,
        createdAt: true,
      },
    });

    await logAdminAction({
      adminId: req.user.id,
      action: 'PROVISION_ADMIN_ACCOUNT',
      targetType: 'USER',
      targetId: admin.id,
      newState: { email: admin.email, name: admin.name },
      reason: 'Admin account provisioned by administrator',
      ipAddress: req.ip,
    });

    return successResponse(res, admin, 'Administrator account provisioned successfully (FR-AD-1)', 201);
  } catch (error) {
    next(error);
  }
}

/**
 * Display pending verification queue
 * Requirement: FR-AD-2, UC-13
 */
async function getVerificationQueue(req, res, next) {
  try {
    const { page, limit, skip } = getPaginationParams(req.query);
    const pendingUsers = await prisma.user.findMany({
      where: {
        role: { in: [ROLES.DRIVER, ROLES.FLEET_OWNER] },
        OR: [
          { accountStatus: ACCOUNT_STATUS.PENDING },
          // A verified user who sent a replacement document, such as a renewed licence
          { accountStatus: ACCOUNT_STATUS.VERIFIED, documents: { some: { verificationStatus: 'PENDING' } } },
        ],
      },
      select: {
        id: true,
        accountStatus: true,
        name: true,
        role: true,
        phone: true,
        email: true,
        createdAt: true,
        documents: { select: { createdAt: true } },
        driverVehicle: { select: { id: true } },
        fleetVehicles: { select: { id: true } },
      },
    });

    // Submission time is the last document upload, not the registration time (C-53).
    const withSubmission = pendingUsers.map((u) => ({
      ...u,
      submittedAt: u.documents.length
        ? new Date(Math.max(...u.documents.map((d) => d.createdAt.getTime())))
        : u.createdAt,
    }));
    withSubmission.sort((a, b) => a.submittedAt - b.submittedAt || a.id.localeCompare(b.id));

    const now = new Date();
    const queue = withSubmission.slice(skip, skip + limit).map((u) => {
      const elapsedHours = Math.round((now - u.submittedAt) / (1000 * 60 * 60));
      return {
        id: u.id,
        name: u.name,
        role: u.role,
        accountStatus: u.accountStatus,
        phone: u.phone,
        email: u.email,
        submittedAt: u.submittedAt,
        elapsedWaitingHours: elapsedHours,
        documentsCount: u.documents.length,
        hasVehicles: u.driverVehicle ? true : u.fleetVehicles.length > 0,
      };
    });

    return successResponse(res, queue, 'Verification queue retrieved (FR-AD-2)', 200, buildPaginationMeta(withSubmission.length, page, limit));
  } catch (error) {
    next(error);
  }
}

/**
 * Review uploaded documents for user with time-limited signed links
 * Requirement: FR-AD-3, SEC-8, SI-4.2
 */
async function getUserVerificationDocuments(req, res, next) {
  try {
    const { id: userId } = req.params;

    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        documents: true,
        driverVehicle: true,
        fleetVehicles: true,
      },
    });

    if (!user) {
      return errorResponse(res, 'USER_NOT_FOUND', 'User not found', 404);
    }

    const docsWithSignedUrls = user.documents.map((doc) => ({
      id: doc.id,
      documentType: doc.documentType,
      verificationStatus: doc.verificationStatus,
      expiryDate: doc.expiryDate,
      originalFilename: doc.originalFilename,
      fileSizeBytes: doc.fileSizeBytes,
      signedUrl: generateSignedReadUrl(doc.storageKey, 900), // 15-minute link (SEC-8)
      uploadedAt: doc.createdAt,
    }));

    // Every signed link to an identity document is logged with the administrator and the document (SD-6)
    if (user.documents.length) {
      logDocumentLinks(req.user.id, user.documents);
      await logAdminAction({
        adminId: req.user.id,
        action: 'DOCUMENTS_VIEWED',
        targetType: 'USER',
        targetId: userId,
        newState: { documentIds: user.documents.map((doc) => doc.id) },
        ipAddress: req.ip,
      });
    }

    return successResponse(
      res,
      {
        user: {
          id: user.id,
          name: user.name,
          role: user.role,
          phone: user.phone,
          email: user.email,
          businessName: user.businessName,
          cnicNumber: user.cnicEncrypted ? decrypt(user.cnicEncrypted, user.cnicIv, user.cnicTag) : null,
          accountStatus: user.accountStatus,
        },
        documents: docsWithSignedUrls,
      },
      'User verification documents retrieved'
    );
  } catch (error) {
    next(error);
  }
}

/**
 * Approve or Reject verification
 * Requirement: FR-AD-4, BR-3, BR-28, SEC-15
 */
async function processVerificationDecision(req, res, next) {
  try {
    const { id: userId } = req.params;
    const { decision, rejectionReason } = req.body;

    const user = await prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      return errorResponse(res, 'USER_NOT_FOUND', 'User not found', 404);
    }

    // Only drivers and fleet owners go through verification (BR-3)
    if (user.role !== ROLES.DRIVER && user.role !== ROLES.FLEET_OWNER) {
      return errorResponse(res, 'ROLE_NOT_VERIFIABLE', 'Only driver and fleet owner accounts are verified.', 400);
    }

    // A decision is only valid on a request that is waiting for one. A verified user waits only
    // while a replacement document is unreviewed (checked below).
    const notPending = () => errorResponse(
      res,
      'NOT_PENDING_VERIFICATION',
      `This account is ${user.accountStatus} and has no pending verification request.`,
      409
    );
    const isRenewal = user.accountStatus === ACCOUNT_STATUS.VERIFIED;
    if (user.accountStatus !== ACCOUNT_STATUS.PENDING && !isRenewal) return notPending();

    if (decision === 'REJECTED' && !rejectionReason) {
      return errorResponse(
        res,
        'REASON_REQUIRED',
        'A recorded reason is mandatory when rejecting a verification request (FR-AD-4).',
        400
      );
    }

    const documents = await prisma.verificationDocument.findMany({
      where: { userId }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { id: true, documentType: true, expiryDate: true, verificationStatus: true },
    });
    const pending = documents.filter(d => d.verificationStatus === 'PENDING');
    if (!pending.length) {
      if (isRenewal) return notPending();
      return errorResponse(res, 'NO_DOCUMENTS_TO_REVIEW', 'The user has no submitted documents to review.', 409);
    }

    // Newest first, so the first document of a type that was not rejected is the one in force
    const current = new Map();
    for (const doc of documents) {
      if (doc.verificationStatus !== 'REJECTED' && !current.has(doc.documentType)) current.set(doc.documentType, doc);
    }

    if (decision === 'APPROVED') {
      const required = ['CNIC_FRONT', 'CNIC_BACK', ...(user.role === ROLES.DRIVER
        ? ['DRIVING_LICENCE', 'VEHICLE_REGISTRATION'] : ['BUSINESS_REGISTRATION'])];
      const missing = required.filter(type => {
        const doc = current.get(type);
        return !doc || (doc.expiryDate && doc.expiryDate < new Date());
      });
      if (missing.length) return errorResponse(res, 'INCOMPLETE_DOCUMENTS', 'Missing or expired: ' + missing.join(', '), 409);
    }

    // A rejected replacement leaves the verified account on the document approved before
    const newStatus = decision === 'APPROVED' || isRenewal ? ACCOUNT_STATUS.VERIFIED : ACCOUNT_STATUS.REJECTED;
    const inForce = new Set([...current.values()].map((d) => d.id));
    const decidedIds = decision === 'APPROVED' ? pending.filter((d) => inForce.has(d.id)).map((d) => d.id) : pending.map((d) => d.id);
    // Older copies are retired on approval. Left approved, an old licence would expire and send the
    // account back to Pending although its replacement is valid.
    const replacedIds = decision === 'APPROVED'
      ? documents.filter((d) => d.verificationStatus !== 'REJECTED' && !inForce.has(d.id)).map((d) => d.id)
      : [];

    // Compare-and-set: two administrators deciding at once cannot both succeed
    const decided = await prisma.$transaction(async (tx) => {
      const moved = await tx.user.updateMany({
        where: { id: userId, accountStatus: user.accountStatus },
        data: { accountStatus: newStatus },
      });
      if (moved.count === 0) return false;
      const reviewed = await tx.verificationDocument.updateMany({
        where: { userId, id: { in: decidedIds }, verificationStatus: 'PENDING' },
        data: {
          verificationStatus: decision,
          rejectionReason: decision === 'REJECTED' ? rejectionReason : null,
          verifiedByAdminId: req.user.id,
          verifiedAt: new Date(),
        },
      });
      // A renewal does not change the account status, so its documents decide which administrator was first
      if (isRenewal && decidedIds.length && reviewed.count === 0) return false;
      if (replacedIds.length) {
        await tx.verificationDocument.updateMany({
          where: { userId, id: { in: replacedIds } },
          data: { verificationStatus: 'REJECTED', rejectionReason: 'Replaced by a newer document', verifiedByAdminId: req.user.id, verifiedAt: new Date() },
        });
      }
      await logAdminAction({
        adminId: req.user.id,
        action: decision === 'APPROVED' ? 'APPROVE_VERIFICATION' : 'REJECT_VERIFICATION',
        targetType: 'USER',
        targetId: userId,
        previousState: { accountStatus: user.accountStatus },
        newState: { accountStatus: newStatus },
        reason: rejectionReason || 'Documents verified and approved',
        ipAddress: req.ip,
      }, tx);
      return true;
    });
    if (!decided) {
      return errorResponse(res, 'NOT_PENDING_VERIFICATION', 'Another administrator has already decided this request.', 409);
    }

    await recomputeForUsers([userId]); // verification changes who is eligible (FR-RM-11)

    // Notify user of verification outcome (FR-NC-2)
    const noticeMessage =
      isRenewal
        ? decision === 'APPROVED'
          ? 'Your new document was approved. Your account stays verified.'
          : `Your new document was not accepted: ${rejectionReason}. Your account stays verified on the earlier document. Please upload a corrected one before it expires.`
        : decision === 'APPROVED'
        ? 'Congratulations! Your account has been verified. You can now bid and participate on SmartHaul.'
        : `Verification unsuccessful: ${rejectionReason}. Please update your documents and resubmit.`;

    await dispatchNotification({
      recipientId: userId,
      type: 'VERIFICATION_OUTCOME',
      title: isRenewal
        ? decision === 'APPROVED' ? 'Document Approved' : 'Document Rejected'
        : decision === 'APPROVED' ? 'Account Verified' : 'Verification Rejected',
      message: noticeMessage,
    });

    return successResponse(res, { accountStatus: newStatus }, `Verification ${decision.toLowerCase()} successfully`);
  } catch (error) {
    next(error);
  }
}

/**
 * Suspend or Reinstate User Account
 * Requirement: FR-AD-5, BR-13, BR-28, SEC-15
 */
async function updateUserAccountStatus(req, res, next) {
  try {
    const { id: userId } = req.params;
    const { status, reason } = req.body;

    const user = await prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      return errorResponse(res, 'USER_NOT_FOUND', 'User not found', 404);
    }

    if (user.role === ROLES.ADMIN) {
      return errorResponse(res, 'CANNOT_SUSPEND_ADMIN', 'Cannot modify administrator status via this endpoint', 400);
    }

    const suspending = status === ACCOUNT_STATUS.SUSPENDED;
    let targetStatus = status;

    if (suspending) {
      if (user.accountStatus === ACCOUNT_STATUS.SUSPENDED) {
        return errorResponse(res, 'ALREADY_SUSPENDED', 'This account is already suspended.', 409);
      }
    } else {
      // Reinstating restores the status held before suspension, so verification cannot be bypassed
      if (user.accountStatus !== ACCOUNT_STATUS.SUSPENDED) {
        return errorResponse(res, 'NOT_SUSPENDED', 'Only a suspended account can be reinstated.', 409);
      }
      targetStatus =
        user.statusBeforeSuspension ||
        (user.role === ROLES.CARGO_OWNER ? ACCOUNT_STATUS.ACTIVE : ACCOUNT_STATUS.PENDING);
      if (status !== targetStatus) {
        return errorResponse(
          res,
          'STATUS_MISMATCH',
          `Reinstatement restores the previous status (${targetStatus}).`,
          409
        );
      }
    }

    // Suspension withdraws open bids (FR-AD-5) and ends every session of the user (SEC-4), in one step
    const updatedUser = await prisma.$transaction(async (tx) => {
      if (suspending) {
        await tx.bid.updateMany({
          where: { bidderId: userId, status: BID_STATUS.ACTIVE },
          data: { status: BID_STATUS.WITHDRAWN },
        });
      }
      await logAdminAction({
        adminId: req.user.id,
        action: status === ACCOUNT_STATUS.SUSPENDED ? 'SUSPEND_ACCOUNT' : 'REINSTATE_ACCOUNT',
        targetType: 'USER',
        targetId: userId,
        previousState: { accountStatus: user.accountStatus },
        newState: { accountStatus: targetStatus },
        reason,
        ipAddress: req.ip,
      }, tx);
      return tx.user.update({
        where: { id: userId },
        data: {
          accountStatus: targetStatus,
          statusBeforeSuspension: suspending ? user.accountStatus : null,
          ...(suspending ? { tokenVersion: { increment: 1 } } : {}),
        },
        select: { id: true, role: true, name: true, accountStatus: true },
      });
    });

    await recomputeForUsers([userId]); // suspension and reinstatement change who is eligible (FR-RM-11)

    // Notify user
    await dispatchNotification({
      recipientId: userId,
      type: 'ACCOUNT_SUSPENDED_OR_REINSTATED',
      title: `Account ${status === ACCOUNT_STATUS.SUSPENDED ? 'Suspended' : 'Reinstated'}`,
      message: `Your account status has been updated to ${targetStatus}. Reason: ${reason}`,
    });

    return successResponse(res, updatedUser, `Account status updated to ${targetStatus} (FR-AD-5)`);
  } catch (error) {
    next(error);
  }
}


/**
 * List platform users with role, status and search filters
 * Requirement: FR-SV-11
 */
async function listUsers(req, res, next) {
  try {
    const { page, limit, skip } = getPaginationParams(req.query);
    const { role, accountStatus } = req.query;
    const search = req.query.search ? String(req.query.search) : null;

    const whereClause = {
      ...(Object.values(ROLES).includes(role) ? { role } : {}),
      ...(Object.values(ACCOUNT_STATUS).includes(accountStatus) ? { accountStatus } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' } },
              { email: { contains: search, mode: 'insensitive' } },
              { phone: { contains: search } },
            ],
          }
        : {}),
    };

    const [total, users] = await Promise.all([
      prisma.user.count({ where: whereClause }),
      prisma.user.findMany({
        where: whereClause,
        skip,
        take: limit,
        select: {
          id: true,
          role: true,
          name: true,
          email: true,
          phone: true,
          accountStatus: true,
          statusBeforeSuspension: true,
          createdAt: true,
          lastLoginAt: true,
        },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    // Tell the administrator before suspending someone whose trip is in progress (FR-AD-5)
    const ids = users.map((u) => u.id);
    const busy = ids.length
      ? await prisma.trip.findMany({
          where: {
            OR: [{ driverId: { in: ids } }, { fleetOwnerId: { in: ids } }],
            shipment: { status: { in: ACTIVE_SHIPMENT_STATUSES } },
          },
          select: { driverId: true, fleetOwnerId: true, shipment: { select: { shipmentNumber: true } } },
        })
      : [];
    const activeTrip = new Map();
    for (const t of busy) {
      for (const id of [t.driverId, t.fleetOwnerId]) if (id && !activeTrip.has(id)) activeTrip.set(id, t.shipment.shipmentNumber);
    }
    const withTrips = users.map((u) => ({ ...u, activeTripShipment: activeTrip.get(u.id) || null }));

    return successResponse(res, withTrips, 'Users retrieved', 200, buildPaginationMeta(total, page, limit));
  } catch (error) {
    next(error);
  }
}

const AUTH_ACTIONS = [
  'LOGIN_SUCCESS',
  'LOGIN_FAILED',
  'REGISTERED',
  'PROFILE_UPDATED',
  'DOCUMENT_UPLOADED',
  'LOGOUT',
  'PASSWORD_RESET_REQUESTED',
  'PASSWORD_RESET_SUCCESS',
  'ACCOUNT_LOCKED',
];

/**
 * Authentication records: every login attempt with its outcome and network address, and
 * account events such as registration and password reset (FR-SV-13, FR-SV-14).
 * Filters: action, role (of the account), search (identifier or address), from and to (dates).
 */
async function listAuthLogs(req, res, next) {
  try {
    const { page, limit, skip } = getPaginationParams(req.query);
    const { action, role, search, from, to } = req.query;

    if (action && !AUTH_ACTIONS.includes(action)) {
      return errorResponse(res, 'INVALID_ACTION_FILTER', `Action must be one of ${AUTH_ACTIONS.join(', ')}`, 400);
    }
    if (role && !Object.values(ROLES).includes(role)) {
      return errorResponse(res, 'INVALID_ROLE_FILTER', 'Role is not a platform role', 400);
    }
    const period = parsePeriod({ from, to });
    if (period.error) return errorResponse(res, 'INVALID_DATE_FILTER', period.error, 400);

    const whereClause = {
      ...(action ? { action } : {}),
      ...(role ? { user: { role } } : {}),
      ...(period.range ? { timestamp: period.range } : {}),
      ...(search
        ? {
            OR: [
              { identifier: { contains: String(search), mode: 'insensitive' } },
              { ipAddress: { contains: String(search) } },
            ],
          }
        : {}),
    };

    const [total, logs] = await Promise.all([
      prisma.authLog.count({ where: whereClause }),
      prisma.authLog.findMany({
        where: whereClause,
        skip,
        take: limit,
        include: { user: { select: { id: true, name: true, role: true } } },
        orderBy: { timestamp: 'desc' },
      }),
    ]);

    return successResponse(res, logs, 'Authentication records retrieved (FR-SV-13)', 200, buildPaginationMeta(total, page, limit));
  } catch (error) {
    next(error);
  }
}

/**
 * Shipments that need attention: delayed beyond the expected delivery date while still in progress,
 * cancelled within a chosen window, or with an open complaint or payment dispute. Each row says why.
 * Window: ?cancelledWithin=<n>&unit=days|months|years (default 30 days).
 * Requirement: FR-AD-8
 */
async function getExceptionalShipments(req, res, next) {
  try {
    const now = new Date();
    const amount = req.query.cancelledWithin === undefined ? 30 : Number(req.query.cancelledWithin);
    const unit = req.query.unit === undefined ? 'days' : String(req.query.unit);
    if (!Number.isInteger(amount) || amount < 1 || amount > 3650 || !WINDOW_UNITS[unit]) {
      return errorResponse(
        res,
        'INVALID_WINDOW',
        'cancelledWithin must be a whole number from 1 and unit one of days, months or years',
        400
      );
    }
    const since = new Date(now);
    if (unit === 'days') since.setDate(since.getDate() - amount);
    else if (unit === 'months') since.setMonth(since.getMonth() - amount);
    else since.setFullYear(since.getFullYear() - amount);

    // The few disputed shipments are looked up first, so the main query need not join every payment and complaint (PER-2)
    const [complained, frozen] = await Promise.all([
      prisma.complaint.findMany({ where: { status: { in: OPEN_COMPLAINT_STATUSES } }, select: { shipmentId: true } }),
      prisma.paymentRecord.findMany({ where: { isFrozen: true }, select: { shipmentId: true } }),
    ]);

    const shipments = await prisma.shipment.findMany({
      where: {
        OR: [
          { status: { in: ACTIVE_SHIPMENT_STATUSES }, expectedDeliveryDate: { lt: today() } },
          { status: SHIPMENT_STATUS.CANCELLED, updatedAt: { gte: since } },
          { id: { in: [...new Set([...complained, ...frozen].map((row) => row.shipmentId))] } },
        ],
      },
      include: {
        cargoOwner: { select: { id: true, name: true, phone: true } },
        trip: {
          include: {
            driver: { select: { id: true, name: true, phone: true } },
            vehicle: true,
          },
        },
        complaints: { where: { status: { in: OPEN_COMPLAINT_STATUSES } } },
        paymentRecord: { select: { isFrozen: true, status: true, agreedFare: true } },
      },
      orderBy: { updatedAt: 'desc' },
      take: 200,
      omit: { routePolyline: true }, // C-33
    });

    const withReasons = shipments.map((s) => {
      const reasons = [];
      if (ACTIVE_SHIPMENT_STATUSES.includes(s.status) && s.expectedDeliveryDate < today()) reasons.push('DELAYED');
      if (s.status === SHIPMENT_STATUS.CANCELLED) reasons.push('CANCELLED');
      if (s.complaints.some((c) => c.category !== COMPLAINT_CATEGORIES.PAYMENT_DISPUTE)) reasons.push('OPEN_COMPLAINT');
      if (s.complaints.some((c) => c.category === COMPLAINT_CATEGORIES.PAYMENT_DISPUTE) || (s.paymentRecord && s.paymentRecord.isFrozen)) {
        reasons.push('PAYMENT_DISPUTE');
      }
      return { ...s, exceptionReasons: reasons };
    });

    return successResponse(res, withReasons, `Exceptional shipments retrieved; cancelled since ${since.toISOString()} (FR-AD-8)`);
  } catch (error) {
    next(error);
  }
}

/**
 * List submitted complaints
 * Requirement: FR-AD-9
 */
async function listComplaints(req, res, next) {
  try {
    const { page, limit, skip } = getPaginationParams(req.query);
    const { status, category } = req.query;

    if (status && !COMPLAINT_STATUSES.includes(status)) {
      return errorResponse(res, 'INVALID_STATUS_FILTER', `Status must be one of ${COMPLAINT_STATUSES.join(', ')}`, 400);
    }
    if (category && !Object.prototype.hasOwnProperty.call(COMPLAINT_CATEGORIES, category)) {
      return errorResponse(res, 'INVALID_CATEGORY_FILTER', 'Category is not one of the complaint categories (Table C-4)', 400);
    }

    const whereClause = {
      ...(status ? { status } : {}),
      ...(category ? { category } : {}),
    };

    const [total, complaints] = await Promise.all([
      prisma.complaint.count({ where: whereClause }),
      prisma.complaint.findMany({
        where: whereClause,
        skip,
        take: limit,
        include: {
          submitter: { select: { id: true, name: true, role: true, phone: true } },
          counterparty: { select: { id: true, name: true, role: true, phone: true } },
          shipment: { select: { id: true, shipmentNumber: true, status: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    // Attachments are opened through short-lived signed links (FR-AD-9, SEC-8)
    const withAttachments = complaints.map((c) => ({
      ...c,
      signedAttachmentUrls: (c.attachmentKeys || []).map((k) => generateSignedReadUrl(k)),
    }));

    return successResponse(
      res,
      withAttachments,
      'Complaints retrieved',
      200,
      buildPaginationMeta(total, page, limit)
    );
  } catch (error) {
    next(error);
  }
}

/**
 * Resolve complaint & payment dispute
 * Requirement: FR-AD-10, FR-AD-11, BR-23, BR-25, BR-28
 */
async function resolveComplaint(req, res, next) {
  try {
    const { id: complaintId } = req.params;
    const { decision, adminRemarks, adjustedFare, adjustedPaymentStatus, waivePenalty } = req.body;

    const complaint = await prisma.complaint.findUnique({
      where: { id: complaintId },
      include: { shipment: { include: { paymentRecord: true } } },
    });

    if (!complaint) {
      return errorResponse(res, 'COMPLAINT_NOT_FOUND', 'Complaint not found', 404);
    }

    const isPaymentDispute = complaint.category === COMPLAINT_CATEGORIES.PAYMENT_DISPUTE;

    // A resolved or withdrawn complaint is final: resolving it again would adjust the fare again (C-40)
    if (!OPEN_COMPLAINT_STATUSES.includes(complaint.status)) {
      return errorResponse(
        res,
        'COMPLAINT_ALREADY_CLOSED',
        `This complaint is already ${complaint.status} and cannot be resolved again.`,
        409
      );
    }

    // Taking a complaint under review: no outcome yet, so no adjustment and the freeze stays (FR-AD-10)
    if (decision === 'UNDER_REVIEW') {
      if (complaint.status !== 'PENDING') {
        return errorResponse(res, 'ALREADY_UNDER_REVIEW', 'This complaint is already under review.', 409);
      }
      if (adjustedFare !== undefined || adjustedPaymentStatus !== undefined || waivePenalty === true) {
        return errorResponse(res, 'ADJUSTMENT_NOT_ALLOWED', 'Adjustments are made only when resolving the complaint.', 400);
      }
      const moved = await prisma.complaint.updateMany({
        where: { id: complaintId, status: 'PENDING' },
        data: { status: 'UNDER_REVIEW', ...(adminRemarks ? { adminRemarks } : {}) },
      });
      if (moved.count !== 1) {
        return errorResponse(res, 'ALREADY_UNDER_REVIEW', 'This complaint was taken up by someone else a moment ago.', 409);
      }
      await logAdminAction({
        adminId: req.user.id,
        action: 'COMPLAINT_UNDER_REVIEW',
        targetType: 'COMPLAINT',
        targetId: complaintId,
        previousState: { status: complaint.status },
        newState: { status: 'UNDER_REVIEW' },
        reason: adminRemarks || 'Taken under review',
        ipAddress: req.ip,
      });
      for (const recipientId of [complaint.submitterId, complaint.counterpartyId].filter(Boolean)) {
        await dispatchNotification({
          recipientId,
          type: 'COMPLAINT_STATUS_CHANGED',
          title: 'Complaint Under Review',
          message: `Complaint ${complaint.referenceCode} is now under review by an administrator.`,
          relatedShipmentId: complaint.shipmentId,
        });
      }
      return successResponse(res, { status: 'UNDER_REVIEW' }, 'Complaint taken under review (FR-AD-10)');
    }

    // Adjustments belong to a resolved payment dispute only
    const hasAdjustment = adjustedFare !== undefined || adjustedPaymentStatus !== undefined;
    if (hasAdjustment && !(isPaymentDispute && decision === 'RESOLVED')) {
      return errorResponse(
        res,
        'ADJUSTMENT_NOT_ALLOWED',
        'A fare or payment status can be adjusted only when resolving a payment dispute.',
        400
      );
    }

    // Lifting a no-show penalty belongs to a resolved cancellation dispute only
    const waiving = waivePenalty === true;
    if (waiving && !(complaint.category === COMPLAINT_CATEGORIES.CANCELLATION_DISPUTE && decision === 'RESOLVED')) {
      return errorResponse(
        res,
        'PENALTY_WAIVER_NOT_ALLOWED',
        'A penalty can be waived only when resolving a cancellation dispute.',
        400
      );
    }

    let adjustment = null;
    if (isPaymentDispute && complaint.shipment && complaint.shipment.paymentRecord) {
      const pr = complaint.shipment.paymentRecord;
      const fare = adjustedFare !== undefined ? adjustedFare : pr.agreedFare;
      let received = pr.amountReceived;
      const status = adjustedPaymentStatus !== undefined ? adjustedPaymentStatus : pr.status;
      if (status === 'PAID') received = fare;
      else if (status === 'PENDING') received = 0;
      if (received > fare) {
        return errorResponse(
          res,
          'AMOUNT_EXCEEDS_AGREED_FARE',
          `The amount already received (PKR ${received}) exceeds the adjusted fare (PKR ${fare}). Adjust the payment status too.`,
          400
        );
      }
      if (status === 'PARTIAL' && (received <= 0 || received >= fare)) {
        return errorResponse(
          res,
          'INVALID_PARTIAL_AMOUNT',
          'A Partial payment needs an amount received between 0 and the fare.',
          400
        );
      }
      adjustment = { fare, received, status };
    }

    const closed = await prisma.$transaction(async (tx) => {
      // 1. Update complaint status and remarks (FR-AD-10). Conditional on it still being open.
      const updated = await tx.complaint.updateMany({
        where: { id: complaintId, status: { in: OPEN_COMPLAINT_STATUSES } },
        data: {
          status: decision,
          adminRemarks,
          resolvedByAdminId: req.user.id,
          resolvedAt: new Date(),
        },
      });
      if (updated.count !== 1) return false;

      // The complainant's no-show penalty on this shipment is lifted; a suspension stays until an admin reinstates
      if (waiving) {
        await tx.driverPenalty.updateMany({
          where: { shipmentId: complaint.shipmentId, userId: complaint.submitterId, status: 'ACTIVE' },
          data: { status: 'WAIVED', waivedAt: new Date() },
        });
      }

      // 2. If payment dispute, unfreeze (only when no other dispute is open) and amend fare/status (FR-AD-11, BR-23)
      if (isPaymentDispute && complaint.shipment && complaint.shipment.paymentRecord) {
        const paymentRecord = complaint.shipment.paymentRecord;
        const previousFare = paymentRecord.agreedFare;

        const stillOpen = await tx.complaint.count({
          where: {
            shipmentId: complaint.shipmentId,
            category: COMPLAINT_CATEGORIES.PAYMENT_DISPUTE,
            status: { in: OPEN_COMPLAINT_STATUSES },
          },
        });

        await tx.paymentRecord.update({
          where: { id: paymentRecord.id },
          data: {
            ...(stillOpen === 0 ? { isFrozen: false } : {}),
            ...(hasAdjustment
              ? { agreedFare: adjustment.fare, amountReceived: adjustment.received, status: adjustment.status }
              : {}),
          },
        });

        // Log payment status log
        await tx.paymentStatusLog.create({
          data: {
            paymentRecordId: paymentRecord.id,
            previousStatus: paymentRecord.status,
            newStatus: adjustment.status,
            amountReceived: adjustment.received,
            changedById: req.user.id,
            note: `Administrator resolved dispute: ${adminRemarks}`,
          },
        });

        // Log admin audit action (BR-28, SEC-15)
        await logAdminAction({
          adminId: req.user.id,
          action: 'RESOLVE_PAYMENT_DISPUTE',
          targetType: 'PAYMENT',
          targetId: paymentRecord.id,
          previousState: { agreedFare: previousFare, status: paymentRecord.status, amountReceived: paymentRecord.amountReceived },
          newState: { agreedFare: adjustment.fare, status: adjustment.status, amountReceived: adjustment.received },
          reason: adminRemarks,
          ipAddress: req.ip,
        });
      } else {
        // Standard complaint resolution audit log
        await logAdminAction({
          adminId: req.user.id,
          action: `COMPLAINT_${decision}`,
          targetType: 'COMPLAINT',
          targetId: complaintId,
          previousState: { status: complaint.status },
          newState: { status: decision },
          reason: adminRemarks,
          ipAddress: req.ip,
        });
      }
      return true;
    });

    if (!closed) {
      return errorResponse(res, 'COMPLAINT_ALREADY_CLOSED', 'This complaint was closed by someone else a moment ago.', 409);
    }

    // Notify submitter and counterparty (FR-NC-10)
    await dispatchNotification({
      recipientId: complaint.submitterId,
      type: 'COMPLAINT_STATUS_CHANGED',
      title: `Complaint ${decision}`,
      message: `Your complaint (${complaint.referenceCode}) has been marked as ${decision}. Remarks: ${adminRemarks}`,
      relatedShipmentId: complaint.shipmentId,
    });

    if (complaint.counterpartyId) {
      await dispatchNotification({
        recipientId: complaint.counterpartyId,
        type: 'COMPLAINT_STATUS_CHANGED',
        title: `Complaint ${decision}`,
        message: `Complaint (${complaint.referenceCode}) against you has been marked as ${decision}. Remarks: ${adminRemarks}`,
        relatedShipmentId: complaint.shipmentId,
      });
    }

    return successResponse(res, null, `Complaint ${decision.toLowerCase()} successfully (FR-AD-10)`);
  } catch (error) {
    next(error);
  }
}

/**
 * View immutable admin audit trail
 * Requirement: FR-AD-13, BR-28, SEC-15
 */
async function getAuditLogs(req, res, next) {
  try {
    const { page, limit, skip } = getPaginationParams(req.query);
    const { targetType, adminId } = req.query;

    const whereClause = {
      ...(targetType ? { targetType } : {}),
      ...(adminId ? { adminId } : {}),
    };

    const [total, logs] = await Promise.all([
      prisma.adminAuditLog.count({ where: whereClause }),
      prisma.adminAuditLog.findMany({
        where: whereClause,
        skip,
        take: limit,
        include: {
          admin: { select: { id: true, name: true, email: true } },
        },
        orderBy: { timestamp: 'desc' },
      }),
    ]);

    return successResponse(res, logs, 'Admin audit logs retrieved', 200, buildPaginationMeta(total, page, limit));
  } catch (error) {
    next(error);
  }
}

/**
 * Broadcast platform announcement
 * Requirement: FR-AD-14
 */
async function broadcastAnnouncement(req, res, next) {
  try {
    const { title, message, targetRole } = req.body;

    const whereClause = targetRole && targetRole !== 'ALL' ? { role: targetRole } : {};
    const users = await prisma.user.findMany({
      where: whereClause,
      select: { id: true },
    });

    // Create notifications for all matching users
    if (users.length > 0) {
      await prisma.notification.createMany({
        data: users.map((u) => ({
          recipientId: u.id,
          type: 'PLATFORM_ANNOUNCEMENT',
          title,
          message,
        })),
      });
    }

    await logAdminAction({
      adminId: req.user.id,
      action: 'BROADCAST_ANNOUNCEMENT',
      targetType: 'PLATFORM',
      targetId: 'ALL',
      newState: { title, targetRole, recipientCount: users.length },
      reason: message,
      ipAddress: req.ip,
    });

    return successResponse(res, { recipientCount: users.length }, 'Announcement broadcasted successfully (FR-AD-14)');
  } catch (error) {
    next(error);
  }
}

/**
 * List all shipments platform-wide with status filter and search
 * Requirement: FR-AD-6
 */
async function listAllShipments(req, res, next) {
  try {
    const { page, limit, skip } = getPaginationParams(req.query);
    const { status, search, pickup, dropoff, party } = req.query;

    if (status && !Object.values(SHIPMENT_STATUS).includes(status)) {
      return errorResponse(res, 'INVALID_STATUS_FILTER', 'Status is not a shipment status', 400);
    }
    const period = parsePeriod(req.query); // creation date (FR-AD-6)
    if (period.error) return errorResponse(res, 'INVALID_DATE_FILTER', period.error, 400);

    const like = (value) => ({ contains: String(value), mode: 'insensitive' });
    const and = [];
    if (search) {
      and.push({ OR: [{ shipmentNumber: like(search) }, { pickupAddress: like(search) }, { dropoffAddress: like(search) }] });
    }
    // Parties: the cargo owner, the assigned driver or fleet owner, matched by name or phone (FR-AD-6)
    if (party) {
      const person = { OR: [{ name: like(party) }, { phone: { contains: String(party) } }, { businessName: like(party) }] };
      and.push({
        OR: [
          { cargoOwner: person },
          { trip: { driver: person } },
          { bids: { some: { status: 'ACCEPTED', bidder: person } } },
        ],
      });
    }

    const whereClause = {
      ...(status ? { status } : {}),
      ...(pickup ? { pickupAddress: like(pickup) } : {}),
      ...(dropoff ? { dropoffAddress: like(dropoff) } : {}),
      ...(period.range ? { createdAt: period.range } : {}),
      ...(and.length ? { AND: and } : {}),
    };

    const [total, shipments] = await Promise.all([
      prisma.shipment.count({ where: whereClause }),
      prisma.shipment.findMany({
        where: whereClause,
        skip,
        take: limit,
        omit: { routePolyline: true }, // C-33
        include: {
          cargoOwner: { select: { id: true, name: true, phone: true, email: true } },
          trip: {
            include: {
              driver: { select: { id: true, name: true, phone: true } },
              vehicle: true,
            },
          },
          paymentRecord: true,
          complaints: true,
        },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    // Bids are counted for this page only; an included count would group every bid on the platform (PER-2)
    const bidCounts = await prisma.bid.groupBy({
      by: ['shipmentId'],
      where: { shipmentId: { in: shipments.map((s) => s.id) } },
      _count: { _all: true },
    });
    const bidsOf = new Map(bidCounts.map((row) => [row.shipmentId, row._count._all]));

    return successResponse(
      res,
      shipments.map((s) => ({ ...s, _count: { bids: bidsOf.get(s.id) || 0 } })),
      'Platform shipments retrieved (FR-AD-6)',
      200,
      buildPaginationMeta(total, page, limit)
    );
  } catch (error) {
    next(error);
  }
}

/**
 * Stored matching result of one shipment, best first: who was recommended, the score and why
 * Requirement: FR-RM-10
 */
async function getShipmentRecommendations(req, res, next) {
  try {
    const shipment = await prisma.shipment.findUnique({
      where: { id: req.params.id },
      select: { id: true, shipmentNumber: true },
    });
    if (!shipment) return errorResponse(res, 'SHIPMENT_NOT_FOUND', 'Shipment not found', 404);

    const rows = await prisma.recommendationLog.findMany({
      where: { shipmentId: shipment.id },
      orderBy: { matchScore: 'desc' },
    });
    const people = await prisma.user.findMany({
      where: { id: { in: rows.map((row) => row.candidateId) } },
      select: { id: true, name: true, role: true, businessName: true },
    });
    const personById = new Map(people.map((person) => [person.id, person]));

    return successResponse(
      res,
      {
        shipment,
        recommendations: rows.map((row) => ({
          id: row.id,
          candidate: personById.get(row.candidateId) || null,
          matchType: row.isSharedLoad ? 'SHARED_LOAD' : row.isReturnLoad ? 'RETURN_LOAD' : 'ELIGIBLE',
          score: row.matchScore,
          reasons: row.matchReasons,
          computedAt: row.computedAt,
        })),
      },
      'Recommendations retrieved'
    );
  } catch (error) {
    next(error);
  }
}

module.exports = {
  getShipmentRecommendations,
  provisionAdmin,
  getVerificationQueue,
  getUserVerificationDocuments,
  processVerificationDecision,
  updateUserAccountStatus,
  listUsers,
  listAllShipments,
  getExceptionalShipments,
  listComplaints,
  resolveComplaint,
  getAuditLogs,
  listAuthLogs,
  broadcastAnnouncement,
};
