/**
 * Security Headers Middleware
 * Implements CSP, HSTS, X-Frame-Options, and other security headers
 */

import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';

/**
 * Security headers middleware
 * Adds comprehensive security headers to all responses
 */
export function securityHeaders(req: Request, res: Response, next: NextFunction): void {
  // Generate nonce for CSP (for inline scripts if needed)
  const nonce = crypto.randomBytes(16).toString('base64');
  res.locals.cspNonce = nonce;

  // Content Security Policy
  // Allows self, WebSocket connections, and necessary resources for xterm.js
  res.setHeader('Content-Security-Policy', [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}'`,
    "style-src 'self' 'unsafe-inline'", // Required for xterm.js inline styles
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self' wss: ws:", // WebSocket connections
    "frame-ancestors 'none'", // Prevent embedding in iframes
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
    "upgrade-insecure-requests",
  ].join('; '));

  // HTTP Strict Transport Security (HSTS)
  // 1 year with subdomains and preload
  res.setHeader(
    'Strict-Transport-Security',
    'max-age=31536000; includeSubDomains; preload'
  );

  // Prevent clickjacking
  res.setHeader('X-Frame-Options', 'DENY');

  // Prevent MIME type sniffing
  res.setHeader('X-Content-Type-Options', 'nosniff');

  // XSS Protection (legacy but still useful for older browsers)
  res.setHeader('X-XSS-Protection', '1; mode=block');

  // Referrer Policy - don't leak referrer to external sites
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

  // Permissions Policy - disable unnecessary browser features
  res.setHeader(
    'Permissions-Policy',
    'camera=(), microphone=(), geolocation=(), payment=(), usb=(), magnetometer=(), gyroscope=(), accelerometer=()'
  );

  // Cache Control for API responses
  if (req.path.startsWith('/api/')) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
  }

  next();
}

/**
 * Validate WebSocket origin
 * Returns true if the origin is allowed
 * In production, requires valid origin header and strict matching
 */
export function validateWebSocketOrigin(origin: string | undefined): boolean {
  const isProduction = process.env.NODE_ENV === 'production';

  if (!origin) {
    // In production, always require origin header for security
    // In development, allow same-origin requests without origin
    if (isProduction) {
      console.warn('[Security] WebSocket connection without origin header rejected in production');
      return false;
    }
    return true;
  }

  const allowedOrigins = (process.env.CORS_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map(o => o.trim());

  try {
    const originUrl = new URL(origin);
    return allowedOrigins.some(allowed => {
      try {
        const allowedUrl = new URL(allowed);
        // Use strict origin matching (protocol + host + port)
        // This prevents subdomain bypass attacks
        return originUrl.origin === allowedUrl.origin;
      } catch {
        return false;
      }
    });
  } catch {
    return false;
  }
}

/**
 * IP extraction helper
 * Handles proxy scenarios correctly
 */
export function getClientIP(req: Request): string {
  // Trust X-Forwarded-For when behind trusted proxy
  const forwardedFor = req.headers['x-forwarded-for'];
  if (forwardedFor) {
    const ips = (Array.isArray(forwardedFor) ? forwardedFor[0] : forwardedFor).split(',');
    return ips[0].trim();
  }

  return req.ip || req.socket.remoteAddress || 'unknown';
}

/**
 * Session IP binding check
 * Ensures session is used from the same IP that created it
 */
export function checkSessionIPBinding(
  sessionIP: string | undefined,
  currentIP: string
): boolean {
  if (!process.env.SESSION_IP_BINDING || process.env.SESSION_IP_BINDING !== 'true') {
    return true; // IP binding disabled
  }

  if (!sessionIP) {
    return true; // No IP stored yet (new session)
  }

  return sessionIP === currentIP;
}

/**
 * Request ID middleware
 * Adds unique request ID for tracing
 */
export function requestId(req: Request, res: Response, next: NextFunction): void {
  const id = crypto.randomUUID();
  req.requestId = id;
  res.setHeader('X-Request-ID', id);
  next();
}

// Extend Express Request type
declare global {
  namespace Express {
    interface Request {
      requestId?: string;
    }
  }
}
