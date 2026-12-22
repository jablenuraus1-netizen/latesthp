import { Response, NextFunction } from 'express';
import { AuthRequest } from './auth.middleware';
import { fail } from '../utils/response';

export const requireRoles = (...allowedRoles: string[]) =>
  (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) return fail(res, 'Authentication required', 401);
    const hasAccess = req.user.roles.some(
      (r) => r === 'SUPER_ADMIN' || allowedRoles.includes(r),
    );
    if (!hasAccess) {
      return fail(res, 'Insufficient role permissions for this action', 403);
    }
    return next();
  };
