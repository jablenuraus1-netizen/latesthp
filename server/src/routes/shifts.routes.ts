import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok, fail } from '../utils/response';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { validateBody } from '../middleware/validate.middleware';
import { writeAudit } from '../middleware/audit.middleware';
import { shiftSchema } from '../validators/phase1.validators';

const router = Router();
router.use(authenticate);

export const SHIFT_HOURS: Record<string, { startTime: string; endTime: string }> = {
  MORNING: { startTime: '08:00', endTime: '16:00' },
  EVENING: { startTime: '16:00', endTime: '00:00' },
  NIGHT: { startTime: '00:00', endTime: '08:00' },
  ON_CALL: { startTime: 'Flexible', endTime: 'Flexible' },
};

router.get('/', async (_req, res) => {
  const [items, leaves] = await Promise.all([
    prisma.shift.findMany({
      orderBy: [{ date: 'asc' }, { startTime: 'asc' }],
      take: 200,
      include: {
        employee: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            employeeCode: true,
            designation: true,
            avatarUrl: true,
            department: { select: { id: true, name: true } },
          },
        },
      },
    }),
    prisma.leaveRequest.findMany({ where: { status: 'APPROVED' } }),
  ]);

  const enriched = items.map((s) => {
    const dt = new Date(s.date).getTime();
    const leaveConflict = leaves.find(
      (l) => l.employeeId === s.employeeId && dt >= new Date(l.startDate).setHours(0, 0, 0, 0) && dt <= new Date(l.endDate).setHours(23, 59, 59, 999),
    );
    return {
      ...s,
      hasLeaveConflict: Boolean(leaveConflict),
      leaveConflictReason: leaveConflict ? `${leaveConflict.leaveType} leave (${new Date(leaveConflict.startDate).toISOString().slice(0, 10)})` : null,
    };
  });
  return ok(res, enriched);
});

router.post('/', validateBody(shiftSchema), async (req: AuthRequest, res) => {
  const date = new Date(req.body.date);
  date.setHours(0, 0, 0, 0);
  const endOfDay = new Date(date.getTime() + 86400000 - 1);

  const leaveConflict = await prisma.leaveRequest.findFirst({
    where: {
      employeeId: req.body.employeeId,
      status: 'APPROVED',
      startDate: { lte: endOfDay },
      endDate: { gte: date },
    },
  });
  if (leaveConflict) {
    return fail(res, `Cannot assign shift: employee has an approved ${leaveConflict.leaveType.toLowerCase()} leave on this date.`, 409);
  }

  const conflict = await prisma.shift.findFirst({
    where: { employeeId: req.body.employeeId, date, shiftType: req.body.shiftType, status: 'SCHEDULED' },
  });
  if (conflict) return fail(res, 'Shift conflict: employee already assigned to this shift type on this date', 409);

  const defaults = SHIFT_HOURS[req.body.shiftType] ?? SHIFT_HOURS.MORNING;
  const created = await prisma.shift.create({
    data: {
      ...req.body,
      date,
      startTime: req.body.shiftType === 'ON_CALL' ? 'Flexible' : defaults.startTime,
      endTime: req.body.shiftType === 'ON_CALL' ? 'Flexible' : defaults.endTime,
    },
  });
  await writeAudit(req, 'CREATE', 'Shift', created.id, null, created);
  return ok(res, created, 201);
});

router.patch('/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const existing = await prisma.shift.findUnique({ where: { id } });
  if (!existing) return fail(res, 'Shift not found', 404);
  const b = req.body ?? {};
  const nextEmpId = b.employeeId ? String(b.employeeId) : existing.employeeId;
  const nextDate = b.date ? new Date(String(b.date)) : existing.date;
  nextDate.setHours(0, 0, 0, 0);
  const endOfDay = new Date(nextDate.getTime() + 86400000 - 1);

  if (b.employeeId || b.date) {
    const leaveConflict = await prisma.leaveRequest.findFirst({
      where: { employeeId: nextEmpId, status: 'APPROVED', startDate: { lte: endOfDay }, endDate: { gte: nextDate } },
    });
    if (leaveConflict) return fail(res, `Conflict: employee has approved ${leaveConflict.leaveType.toLowerCase()} leave on this date.`, 409);
  }

  const nextType = b.shiftType ? String(b.shiftType) : existing.shiftType;
  const defaults = SHIFT_HOURS[nextType] ?? SHIFT_HOURS.MORNING;
  const updated = await prisma.shift.update({
    where: { id },
    data: {
      employeeId: nextEmpId,
      date: nextDate,
      shiftType: nextType,
      startTime: nextType === 'ON_CALL' ? 'Flexible' : b.startTime ?? defaults.startTime,
      endTime: nextType === 'ON_CALL' ? 'Flexible' : b.endTime ?? defaults.endTime,
      ...(b.wardName !== undefined ? { wardName: b.wardName ? String(b.wardName) : null } : {}),
      ...(b.status ? { status: String(b.status) } : {}),
      ...(b.swapWithId !== undefined ? { swapWithId: b.swapWithId ? String(b.swapWithId) : null } : {}),
      ...(b.notes !== undefined ? { notes: b.notes ? String(b.notes) : null } : {}),
    },
  });
  await writeAudit(req, 'UPDATE', 'Shift', id, existing, updated);
  return ok(res, updated);
});

router.delete('/:id', async (req: AuthRequest, res) => {
  await prisma.shift.delete({ where: { id: String(req.params.id) } });
  await writeAudit(req, 'DELETE', 'Shift', String(req.params.id));
  return ok(res, { deleted: true });
});

export default router;
