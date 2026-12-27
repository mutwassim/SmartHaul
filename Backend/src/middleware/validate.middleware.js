const { z } = require('zod');
const { errorResponse } = require('../utils/response');

// Clients show these messages, so a missing field is simply "Required"
z.config({ customError: (issue) => (issue.input === undefined ? 'Required' : undefined) });

const MAX_LIST_ITEMS = 500; // The longest list any request may hold (a batch of offline positions)
const MAX_ERROR_DETAILS = 50;

/**
 * Zod Schema Validation Middleware
 * Requirement: SEC-11
 */
function validateRequest({ body = null, query = null, params = null }) {
  return (req, res, next) => {
    try {
      if (body) {
        // Refuse a list that is too long before any of its items is checked (SEC-11)
        const long = Object.entries(req.body || {}).find(([, v]) => Array.isArray(v) && v.length > MAX_LIST_ITEMS);
        if (long) {
          return errorResponse(res, 'VALIDATION_ERROR', 'Invalid request payload or parameters', 422, [
            { field: long[0], message: `At most ${MAX_LIST_ITEMS} items can be sent at once` },
          ]);
        }
        req.body = body.parse(req.body);
      }
      if (query) {
        req.query = query.parse(req.query);
      }
      if (params) {
        req.params = params.parse(req.params);
      }
      next();
    } catch (error) {
      if (error.issues) {
        const details = error.issues.slice(0, MAX_ERROR_DETAILS).map((e) => ({
          field: e.path.join('.'),
          message: e.message,
        }));
        return errorResponse(res, 'VALIDATION_ERROR', 'Invalid request payload or parameters', 422, details);
      }
      return errorResponse(res, 'VALIDATION_ERROR', error.message, 422);
    }
  };
}

module.exports = {
  validateRequest,
};
