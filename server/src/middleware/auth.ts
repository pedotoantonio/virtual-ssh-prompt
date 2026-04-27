/**
 * Authentication Middleware
 */

import { Request, Response, NextFunction } from 'express';
import { query } from '../db/connection.js';
import type { UserRole, SafeUser } from '../types/index.js';

// Extend Express Request to include user
declare global {
  namespace Express {
    interface Request {
      user?: SafeUser;
    }
  }
}

/**
 * Require authentication
 * Checks if user session exists
 */
export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  if (!req.session.userId) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  next();
}

/**
 * Require admin role
 */
export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!req.session.userId) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  if (req.session.userRole !== 'admin') {
    res.status(403).json({ error: 'Admin access required' });
    return;
  }

  next();
}

/**
 * Load user data into request
 */
export async function loadUser(req: Request, res: Response, next: NextFunction): Promise<void> {
  if (req.session.userId) {
    try {
      const result = await query<SafeUser>(
        'SELECT id, email, role, created_at FROM users WHERE id = $1',
        [req.session.userId]
      );

      if (result.rows.length > 0) {
        req.user = result.rows[0];
      }
    } catch (error) {
      console.error('[Auth] Error loading user:', error);
    }
  }
  next();
}

/**
 * Check if user has access to a specific server
 */
export async function checkServerAccess(
  userId: number,
  serverId: number,
  userRole: UserRole
): Promise<boolean> {
  // Admins have access to all servers
  if (userRole === 'admin') {
    return true;
  }

  // Check user_server_access table
  const result = await query(
    'SELECT id FROM user_server_access WHERE user_id = $1 AND server_id = $2',
    [userId, serverId]
  );

  return result.rows.length > 0;
}

/**
 * Middleware to check server access
 */
export function requireServerAccess(paramName: string = 'serverId') {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (!req.session.userId || !req.session.userRole) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    const serverId = parseInt(req.params[paramName] || req.body[paramName] || req.query[paramName] as string);

    if (isNaN(serverId)) {
      res.status(400).json({ error: 'Invalid server ID' });
      return;
    }

    const hasAccess = await checkServerAccess(
      req.session.userId,
      serverId,
      req.session.userRole as UserRole
    );

    if (!hasAccess) {
      res.status(403).json({ error: 'Access denied to this server' });
      return;
    }

    next();
  };
}

export default {
  requireAuth,
  requireAdmin,
  loadUser,
  checkServerAccess,
  requireServerAccess,
};
