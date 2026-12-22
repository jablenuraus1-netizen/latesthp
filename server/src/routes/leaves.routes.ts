import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok, fail } from '../utils/response';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { requireRoles } from '../middleware/rbac.middleware';
import { validateBody } from '../middleware/validate.middleware';
import { writeAudit } from '../middleware/audit.middleware';
import { leaveRequestSchema, leaveReviewSchema } from '../validators/phase1.validators';

const router = Router();
router.use(authenticate);

router.get('/', async (_req, res) => {
  const [items, shifts, balances] = await Promise.all([
    prisma.leaveRequest.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        employee: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            employeeCode: true,
            designation: true,
            department: { select: { id: true, name: true } },
          },
        },
      },
    }),
    prisma.shift.findMany({ where: { status: 'SCHEDULED' } }),
    prisma.leaveBalance.findMany({ where: { year: new Date().getFullYear() } }),
  ]);

  const balMap = new Map<string, any[]>();
  for (const b of balances) {
    const arr = balMap.get(b.employeeId) ?? [];
    arr.push(b);
    balMap.set(b.employeeId, arr);
  }

  const enriched = items.map((lv) => {
    const startMs = new Date(lv.startDate).setHours(0, 0, 0, 0);
    const endMs = new Date(lv.endDate).setHours(23, 59, 59, 999);
    const shiftConflicts = shifts.filter(
      (s) => s.employeeId === lv.employeeId && new Date(s.date).getTime() >= startMs && new Date(s.date).getTime() <= endMs,
    );
    return {
      ...lv,
      shiftConflictCount: shiftConflicts.length,
      shiftConflicts: shiftConflicts.map((s) => ({ id: s.id, date: s.date, shiftType: s.shiftType, startTime: s.startTime, endTime: s.endTime })),
      balances: balMap.get(lv.employeeId) ?? [],
    };
  });
  return ok(res, enriched);
});

router.get('/balances/:employeeId', async (req, res) => {
  const balances = await prisma.leaveBalance.findMany({ where: { employeeId: String(req.params.employeeId) } });
  return ok(res, balances);
});

router.post('/', validateBody(leaveRequestSchema), async (req: AuthRequest, res) => {
  const start = new Date(req.body.startDate);
  const end = new Date(req.body.endDate);
  if (end < start) return fail(res, 'End date must be on or after start date', 400);
  const days = Math.max(1, Math.ceil((end.getTime() - start.getTime()) / 86400000) + 1);
  const conflicts = await prisma.shift.count({
    where: { employeeId: req.body.employeeId, date: { gte: start, lte: end }, status: 'SCHEDULED' },
  });
  const created = await prisma.leaveRequest.create({
    data: {
      employeeId: req.body.employeeId,
      leaveType: req.body.leaveType,
      startDate: start,
      endDate: end,
      days,
      reason: req.body.reason,
      attachment: req.body.attachment ? String(req.body.attachment) : null,
    },
  });
  await writeAudit(req, 'CREATE', 'LeaveRequest', created.id, null, created);
  return ok(res, { ...created, shiftConflictCount: conflicts }, 201);
});

router.patch('/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const existing = await prisma.leaveRequest.findUnique({ where: { id } });
  if (!existing) return fail(res, 'Leave request not found', 404);
  if (existing.status !== 'PENDING') return fail(res, 'Only pending leave requests can be edited', 409);
  const b = req.body ?? {};
  const start = b.startDate ? new Date(String(b.startDate)) : existing.startDate;
  const end = b.endDate ? new Date(String(b.endDate)) : existing.endDate;
  const days = Math.max(1, Math.ceil((end.getTime() - start.getTime()) / 86400000) + 1);
  const updated = await prisma.leaveRequest.update({
    where: { id },
    data: {
      ...(b.leaveType ? { leaveType: String(b.leaveType) } : {}),
      startDate: start,
      endDate: end,
      days,
      ...(b.reason !== undefined ? { reason: String(b.reason) } : {}),
      ...(b.attachment !== undefined ? { attachment: b.attachment ? String(b.attachment) : null } : {}),
    },
  });
  await writeAudit(req, 'UPDATE', 'LeaveRequest', id, existing, updated);
  return ok(res, updated);
});

router.patch('/:id/review', requireRoles('ADMIN', 'HR'), validateBody(leaveReviewSchema), async (req: AuthRequest, res) => {
  const existing = await prisma.leaveRequest.findUnique({ where: { id: String(req.params.id) } });
  if (!existing) return fail(res, 'Leave request not found', 404);
  const updated = await prisma.leaveRequest.update({
    where: { id: String(req.params.id) },
    data: { status: req.body.status, reviewNote: req.body.reviewNote, approverId: req.user!.userId },
  });
  await writeAudit(req, 'UPDATE', 'LeaveRequest', updated.id, existing, updated);
  return ok(res, updated);
});

export default router;
