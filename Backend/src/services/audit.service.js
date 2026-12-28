const prisma = require('../config/db');
const logger = require('../utils/logger');

/**
 * Appends an immutable record to the administrative audit log
 * Requirement: BR-28, SEC-15, FR-AD-13
 */
async function logAdminAction({
  adminId,
  action,
  targetType,
  targetId,
  previousState = null,
  newState = null,
  reason = null,
  ipAddress = null,
}, client = prisma) {
  try {
    const logEntry = await client.adminAuditLog.create({
      data: {
        adminId,
        action,
        targetType,
        targetId: targetId.toString(),
        previousState: previousState ? JSON.parse(JSON.stringify(previousState)) : undefined,
        newState: newState ? JSON.parse(JSON.stringify(newState)) : undefined,
        reason,
        ipAddress,
      },
    });

    logger.info(`[ADMIN_AUDIT] Admin ${adminId} performed ${action} on ${targetType}:${targetId}`);
    return logEntry;
  } catch (error) {
    logger.error('Failed to create admin audit log entry:', error);
    // Audit logging failure should not silently pass in production
    throw error;
  }
}

/**
 * Records an authentication event
 * Requirement: FR-SV-13
 */
async function logAuthEvent({
  userId = null,
  identifier,
  action,
  ipAddress,
  userAgent = null,
}) {
  try {
    return await prisma.authLog.create({
      data: {
        userId,
        identifier,
        action,
        ipAddress: ipAddress || 'unknown',
        userAgent,
      },
    });
  } catch (error) {
    logger.error('Failed to log auth event:', error);
  }
}

/**
 * Logs each signed link issued to an identity document, with the user it was issued to (SD-6)
 */
function logDocumentLinks(userId, documents) {
  for (const { id } of documents) logger.info(`[DOCUMENT_LINK] User ${userId} was given a signed link to document ${id}`);
}

module.exports = {
  logAdminAction,
  logDocumentLinks,
  logAuthEvent,
};
