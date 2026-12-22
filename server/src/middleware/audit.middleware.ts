import { prisma } from '../utils/prisma';
import { AuthRequest } from './auth.middleware';

function safeJson(val: unknown): string | null {
  if (val === undefined || val === null) return null;
  try {
    return JSON.stringify(val);
  } catch {
    return String(val);
  }
}

export async function writeAudit(
  req: AuthRequest,
  action: string,
  entity: string,
  entityId?: string | null,
  beforeData?: unknown,
  afterData?: unknown,
) {
  try {
    let validUserId: string | null = null;
    if (req.user?.userId) {
      const byId = await prisma.user.findUnique({ where: { id: req.user.userId }, select: { id: true } });
      if (byId) {
        validUserId = byId.id;
      } else if (req.user.email) {
        const byEmail = await prisma.user.findUnique({ where: { email: req.user.email }, select: { id: true } });
        if (byEmail) validUserId = byEmail.id;
      }
    }

    await prisma.auditLog.create({
      data: {
        userId: validUserId,
        action: String(action),
        entity: String(entity),
        entityId: entityId ? String(entityId) : null,
        beforeJson: safeJson(beforeData),
        afterJson: safeJson(afterData),
        ipAddress: req.ip ?? null,
        userAgent: typeof req?.headers?.['user-agent'] === 'string' ? req.headers['user-agent'] : null,
      },
    });
  } catch (err) {
    console.error('Audit log write error:', err);
  }
}
