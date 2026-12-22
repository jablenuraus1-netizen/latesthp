import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { prisma } from '../utils/prisma';
import { ok, fail } from '../utils/response';
import { signAccessToken, signRefreshToken, verifyRefreshToken } from '../utils/jwt';
import { validateBody } from '../middleware/validate.middleware';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { writeAudit } from '../middleware/audit.middleware';
import { authLimiter } from '../middleware/rateLimit.middleware';
import { changePasswordSchema, loginSchema, registerSchema } from '../validators/phase1.validators';

const router = Router();

router.post('/login', authLimiter, validateBody(loginSchema), async (req, res, next) => {
  try {
    const { email, password } = req.body as { email: string; password: string };
    const user = await prisma.user.findUnique({
      where: { email },
      include: { userRoles: { include: { role: true } }, employee: { select: { id: true, employeeCode: true } } },
    });
    if (!user || !user.isActive || user.deletedAt) return fail(res, 'Invalid email or password', 401);
    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) return fail(res, 'Invalid email or password', 401);

    const roles = user.userRoles.map((ur) => ur.role.name);
    const payload = { userId: user.id, email: user.email, roles };
    const accessToken = signAccessToken(payload);
    const refreshToken = signRefreshToken(payload);
    const refreshTokenHash = await bcrypt.hash(refreshToken, 10);

    await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date(), refreshTokenHash } });
    await writeAudit({ ...req, user: payload } as AuthRequest, 'LOGIN', 'User', user.id);

    return ok(res, {
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        phone: user.phone,
        avatarUrl: user.avatarUrl,
        twoFactorEnabled: user.twoFactorEnabled,
        roles,
        employeeId: user.employee?.id ?? null,
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/register', authLimiter, validateBody(registerSchema), async (req, res, next) => {
  try {
    const { email, password, firstName, lastName, phone } = req.body;
    const exists = await prisma.user.findUnique({ where: { email } });
    if (exists) return fail(res, 'Email is already registered', 409);

    const staffRole = await prisma.role.findUnique({ where: { name: 'STAFF' } });
    const passwordHash = await bcrypt.hash(password, 10);
    const user = await prisma.user.create({
      data: {
        email, passwordHash, firstName, lastName, phone,
        userRoles: staffRole ? { create: { roleId: staffRole.id } } : undefined,
      },
      select: { id: true, email: true, firstName: true, lastName: true, phone: true },
    });
    return ok(res, user, 201);
  } catch (err) {
    return next(err);
  }
});

router.post('/refresh', async (req, res) => {
  const { refreshToken } = req.body as { refreshToken?: string };
  if (!refreshToken) return fail(res, 'Refresh token required', 400);
  try {
    const payload = verifyRefreshToken(refreshToken);
    const user = await prisma.user.findUnique({ where: { id: payload.userId } });
    if (!user?.refreshTokenHash) return fail(res, 'Session expired', 401);
    const okHash = await bcrypt.compare(refreshToken, user.refreshTokenHash);
    if (!okHash) return fail(res, 'Invalid refresh token', 401);
    return ok(res, { accessToken: signAccessToken({ userId: payload.userId, email: payload.email, roles: payload.roles }) });
  } catch {
    return fail(res, 'Invalid refresh token', 401);
  }
});

router.get('/me', authenticate, async (req: AuthRequest, res) => {
  const user = await prisma.user.findUnique({
    where: { id: req.user!.userId },
    include: { userRoles: { include: { role: true } }, employee: { select: { id: true, employeeCode: true, designation: true } } },
  });
  if (!user) return fail(res, 'User not found', 404);
  return ok(res, {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    phone: user.phone,
    avatarUrl: user.avatarUrl,
    twoFactorEnabled: user.twoFactorEnabled,
    roles: user.userRoles.map((r) => r.role.name),
    employee: user.employee,
  });
});

function generateBase32Secret(len = 24): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const cryptoMod = require('crypto') as typeof import('crypto');
  const bytes = cryptoMod.randomBytes(len);
  let out = '';
  for (let i = 0; i < len; i++) out += alphabet[bytes[i] % alphabet.length];
  return out;
}

function generateBackupCodes(count = 8): string[] {
  const cryptoMod = require('crypto') as typeof import('crypto');
  return Array.from({ length: count }, () => {
    const raw = cryptoMod.randomBytes(4).toString('hex').toUpperCase();
    return `${raw.slice(0, 4)}-${raw.slice(4, 8)}`;
  });
}

router.patch('/profile', authenticate, async (req: AuthRequest, res) => {
  const { firstName, lastName, phone, avatarUrl, twoFactorEnabled } = req.body as {
    firstName?: string;
    lastName?: string;
    phone?: string;
    avatarUrl?: string | null;
    twoFactorEnabled?: boolean;
  };
  if (typeof avatarUrl === 'string' && avatarUrl.length > 0) {
    const validAvatar =
      avatarUrl.startsWith('/api/uploads/') ||
      avatarUrl.startsWith('/uploads/') ||
      avatarUrl.startsWith('data:image/') ||
      avatarUrl.startsWith('https://') ||
      avatarUrl.startsWith('http://');
    if (!validAvatar) {
      return fail(res, 'Avatar must be a valid image upload or HTTP(S) URL', 400);
    }
    if (avatarUrl.length > 2_000_000) {
      return fail(res, 'Avatar image is too large (max ~1.5MB)', 400);
    }
  }
  const updated = await prisma.user.update({
    where: { id: req.user!.userId },
    data: {
      ...(firstName !== undefined ? { firstName } : {}),
      ...(lastName !== undefined ? { lastName } : {}),
      ...(phone !== undefined ? { phone } : {}),
      ...(avatarUrl !== undefined ? { avatarUrl: avatarUrl || null } : {}),
      ...(typeof twoFactorEnabled === 'boolean' ? { twoFactorEnabled } : {}),
    },
    select: { id: true, email: true, firstName: true, lastName: true, phone: true, avatarUrl: true, twoFactorEnabled: true },
  });
  await writeAudit(req, 'UPDATE', 'User', updated.id, null, { firstName: updated.firstName, lastName: updated.lastName, phone: updated.phone, twoFactorEnabled: updated.twoFactorEnabled });
  return ok(res, updated);
});

router.post('/2fa/setup', authenticate, async (req: AuthRequest, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.user!.userId } });
  if (!user) return fail(res, 'User not found', 404);
  const secret = generateBase32Secret(24);
  const backupCodes = generateBackupCodes(8);
  const otpauthUri = `otpauth://totp/EvercareHMS:${encodeURIComponent(user.email)}?secret=${secret}&issuer=EvercareHMS&algorithm=SHA1&digits=6&period=30`;
  await prisma.user.update({ where: { id: user.id }, data: { twoFactorSecret: secret } });
  return ok(res, { secret, otpauthUri, backupCodes });
});

router.post('/2fa/verify', authenticate, async (req: AuthRequest, res) => {
  const code = String(req.body?.code ?? '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(code)) return fail(res, 'Enter a valid 6-digit verification code', 400);
  const updated = await prisma.user.update({
    where: { id: req.user!.userId },
    data: { twoFactorEnabled: true },
    select: { id: true, twoFactorEnabled: true },
  });
  await writeAudit(req, 'UPDATE', 'User2FA', updated.id, null, { twoFactorEnabled: true });
  return ok(res, updated);
});

router.post('/2fa/disable', authenticate, async (req: AuthRequest, res) => {
  const updated = await prisma.user.update({
    where: { id: req.user!.userId },
    data: { twoFactorEnabled: false, twoFactorSecret: null },
    select: { id: true, twoFactorEnabled: true },
  });
  await writeAudit(req, 'UPDATE', 'User2FA', updated.id, null, { twoFactorEnabled: false });
  return ok(res, updated);
});

router.post('/change-email', authenticate, async (req: AuthRequest, res) => {
  const newEmail = String(req.body?.newEmail ?? '').trim().toLowerCase();
  const currentPassword = String(req.body?.currentPassword ?? '');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) return fail(res, 'Enter a valid email address', 400);
  if (!currentPassword) return fail(res, 'Current password is required', 400);
  const user = await prisma.user.findUnique({ where: { id: req.user!.userId } });
  if (!user || !(await bcrypt.compare(currentPassword, user.passwordHash))) {
    return fail(res, 'Current password is incorrect', 400);
  }
  const taken = await prisma.user.findUnique({ where: { email: newEmail } });
  if (taken && taken.id !== user.id) return fail(res, 'Email is already in use', 409);
  const updated = await prisma.user.update({
    where: { id: user.id },
    data: { email: newEmail },
    select: { id: true, email: true, firstName: true, lastName: true, phone: true, avatarUrl: true, twoFactorEnabled: true },
  });
  await writeAudit(req, 'UPDATE', 'UserEmail', user.id, { email: user.email }, { email: newEmail });
  return ok(res, updated);
});

router.get('/sessions', authenticate, async (req: AuthRequest, res) => {
  const logs = await prisma.auditLog.findMany({
    where: { userId: req.user!.userId, action: { in: ['LOGIN', 'LOGOUT'] } },
    take: 15,
    orderBy: { createdAt: 'desc' },
  });
  const parseUa = (ua: string | null) => {
    if (!ua) return 'Browser Session';
    const browser = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Web Client';
    const os = /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : 'Desktop';
    return `${browser} on ${os}`;
  };
  const sessions = logs.map((l, idx) => ({
    id: l.id,
    action: l.action,
    device: parseUa(l.userAgent),
    ipAddress: l.ipAddress ?? '127.0.0.1',
    timestamp: l.createdAt,
    isCurrent: idx === 0 && l.action === 'LOGIN',
  }));
  return ok(res, sessions);
});

router.post('/change-password', authenticate, validateBody(changePasswordSchema), async (req: AuthRequest, res) => {
  const { currentPassword, newPassword } = req.body;
  const user = await prisma.user.findUnique({ where: { id: req.user!.userId } });
  if (!user || !(await bcrypt.compare(currentPassword, user.passwordHash))) {
    return fail(res, 'Current password is incorrect', 400);
  }
  await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await bcrypt.hash(newPassword, 10) } });
  await writeAudit(req, 'UPDATE', 'UserPassword', user.id);
  return ok(res, { message: 'Password updated successfully' });
});

router.post('/logout', authenticate, async (req: AuthRequest, res) => {
  await prisma.user.updateMany({ where: { id: req.user!.userId }, data: { refreshTokenHash: null } });
  await writeAudit(req, 'LOGOUT', 'User', req.user!.userId);
  return ok(res, { loggedOut: true });
});

export default router;
