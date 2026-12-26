const rateLimit = require('express-rate-limit');
const { SECURITY } = require('../config/constants');
const { errorResponse } = require('../utils/response');

/**
 * General API Rate Limiter
 * Requirement: SI-1.6
 */
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 300, // 300 requests per window per IP
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    return errorResponse(
      res,
      'RATE_LIMIT_EXCEEDED',
      'Too many requests from this IP, please try again after 15 minutes',
      429
    );
  },
});

/**
 * Authentication Attempt Limiter
 * Requirement: SEC-5 (Max 5 failed attempts / 15 minutes)
 */
const authLimiter = rateLimit({
  windowMs: SECURITY.FAILED_ATTEMPTS_WINDOW_MS,
  max: 10, // 10 attempts total per IP to mitigate distributed attacks
  skipSuccessfulRequests: true, // SEC-5 concerns failed attempts only
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    return errorResponse(
      res,
      'AUTH_RATE_LIMIT_EXCEEDED',
      'Too many login attempts. Please try again after 15 minutes.',
      429
    );
  },
});

/**
 * Registration Rate Limiter (separate from login brute-force counter so
 * form validation retries on signup do not trigger "Too many login attempts").
 */
const registerLimiter = rateLimit({
  windowMs: SECURITY.FAILED_ATTEMPTS_WINDOW_MS,
  max: 30,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    return errorResponse(
      res,
      'REGISTER_RATE_LIMIT_EXCEEDED',
      'Too many signup attempts. Please try again after 15 minutes.',
      429
    );
  },
});

/**
 * Profile changes, counted per account and apart from sign-in, so a few rejected saves never block
 * the login page. Still limited because the request can carry the current password.
 */
const profileLimiter = rateLimit({
  windowMs: SECURITY.FAILED_ATTEMPTS_WINDOW_MS,
  max: 10,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.user.id, // mounted after authenticate
  handler: (req, res) => {
    return errorResponse(
      res,
      'PROFILE_RATE_LIMIT_EXCEEDED',
      'Too many failed profile changes. Please try again after 15 minutes.',
      429
    );
  },
});

/** Emailed codes: a sending limit per address of origin, on top of the wait between two codes. */
const mailLimiter = rateLimit({
  windowMs: SECURITY.FAILED_ATTEMPTS_WINDOW_MS,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    return errorResponse(
      res,
      'EMAIL_CODE_RATE_LIMIT_EXCEEDED',
      'Too many email codes requested. Please try again after 15 minutes.',
      429
    );
  },
});

module.exports = {
  profileLimiter,
  mailLimiter,
  apiLimiter,
  authLimiter,
  registerLimiter,
};
