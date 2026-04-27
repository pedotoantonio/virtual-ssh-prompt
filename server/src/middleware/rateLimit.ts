/**
 * Rate Limiting Middleware
 * Comprehensive rate limiting for all API endpoints
 */

import rateLimit from 'express-rate-limit';
import { Request, Response } from 'express';

// Session types are declared in types/index.ts

/**
 * Key generator that combines user ID and IP
 * Uses user ID when authenticated, falls back to IP
 */
const getUserOrIPKey = (req: Request): string => {
  if (req.session?.userId) {
    return `user:${req.session.userId}`;
  }
  return `ip:${req.ip || 'unknown'}`;
};

/**
 * Login rate limiter
 * Very strict: 5 attempts per 15 minutes per IP
 */
export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5,
  message: {
    error: 'Too many login attempts. Please try again in 15 minutes.',
    retryAfter: 15 * 60,
  },
  keyGenerator: (req: Request) => `login:${req.ip || 'unknown'}`,
  standardHeaders: true,
  legacyHeaders: false,
  skipFailedRequests: false,
  skipSuccessfulRequests: true, // Only count failed attempts
});

/**
 * MFA verification limiter
 * 10 attempts per 15 minutes
 */
export const mfaLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10,
  message: {
    error: 'Too many MFA verification attempts. Please try again later.',
    retryAfter: 15 * 60,
  },
  keyGenerator: (req: Request) => `mfa:${req.ip || 'unknown'}`,
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * Password change limiter
 * 3 attempts per hour per user
 */
export const passwordChangeLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 3,
  message: {
    error: 'Too many password change attempts. Please try again later.',
    retryAfter: 60 * 60,
  },
  keyGenerator: (req: Request) => `pwchange:${req.session?.userId || req.ip}`,
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * General API limiter
 * 100 requests per minute per user/IP
 */
export const apiLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 100,
  message: {
    error: 'Rate limit exceeded. Please slow down.',
    retryAfter: 60,
  },
  keyGenerator: getUserOrIPKey,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req: Request) => {
    // Skip health check endpoint
    return req.path === '/api/health';
  },
});

/**
 * SFTP operations limiter
 * 60 file operations per minute per user
 */
export const sftpLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 60,
  message: {
    error: 'Too many file operations. Please slow down.',
    retryAfter: 60,
  },
  keyGenerator: (req: Request) => `sftp:${req.session?.userId || req.ip}`,
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * AI operations limiter
 * 20 AI requests per minute per user
 */
export const aiLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 20,
  message: {
    error: 'Too many AI requests. Please slow down.',
    retryAfter: 60,
  },
  keyGenerator: (req: Request) => `ai:${req.session?.userId || req.ip}`,
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * Server creation limiter
 * 10 servers per hour per user
 */
export const serverCreationLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 10,
  message: {
    error: 'Too many server creation attempts. Please try again later.',
    retryAfter: 60 * 60,
  },
  keyGenerator: (req: Request) => `server:${req.session?.userId || req.ip}`,
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * User creation limiter (admin only)
 * 20 users per hour per admin
 */
export const userCreationLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 20,
  message: {
    error: 'Too many user creation attempts. Please try again later.',
    retryAfter: 60 * 60,
  },
  keyGenerator: (req: Request) => `usercreate:${req.session?.userId || req.ip}`,
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * Vault operations limiter
 * 100 vault operations per minute
 */
export const vaultLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 100,
  message: {
    error: 'Too many vault operations. Please slow down.',
    retryAfter: 60,
  },
  keyGenerator: (req: Request) => `vault:${req.session?.userId || req.ip}`,
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * Procedure operations limiter
 * 30 procedure operations per minute
 */
export const procedureLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 30,
  message: {
    error: 'Too many procedure operations. Please slow down.',
    retryAfter: 60,
  },
  keyGenerator: (req: Request) => `procedure:${req.session?.userId || req.ip}`,
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * Email OTP sending limiter
 * 3 OTP emails per 10 minutes per IP
 */
export const otpEmailLimiter = rateLimit({
  windowMs: 10 * 60 * 1000, // 10 minutes
  max: 3,
  message: {
    error: 'Too many OTP requests. Please wait before requesting another code.',
    retryAfter: 10 * 60,
  },
  keyGenerator: (req: Request) => `otp:${req.ip || 'unknown'}`,
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * Strict limiter for sensitive operations
 * 5 requests per 5 minutes
 */
export const strictLimiter = rateLimit({
  windowMs: 5 * 60 * 1000, // 5 minutes
  max: 5,
  message: {
    error: 'Too many requests. Please wait before trying again.',
    retryAfter: 5 * 60,
  },
  keyGenerator: getUserOrIPKey,
  standardHeaders: true,
  legacyHeaders: false,
});
