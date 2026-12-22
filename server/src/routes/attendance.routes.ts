import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok, fail } from '../utils/response';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { validateBody } from '../middleware/validate.middleware';
import { writeAudit } from '../middleware/audit.middleware';
import { sendSpreadsheet } from '../services/export.service';
import { attendanceSchema } from '../validators/phase1.validators';

const router = Router();
router.use(authenticate);

router.get('/', async (req, res) => {
  const dateParam = req.query.date ? new Date(String(req.query.date)) : new Date();
  dateParam.setUTCHours(0, 0, 0, 0);
  const nextDay = new Date(dateParam.getTime() + 86400000);
  const [items, shifts] = await Promise.all([
    prisma.attendance.findMany({
      where: { date: { gte: dateParam, lt: nextDay } },
      include: {
        employee: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            employeeCode: true,
            designation: true,
            departmentId: true,
            department: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: { employee: { employeeCode: 'asc' } },
    }),
    prisma.shift.findMany({ where: { date: { gte: dateParam, lt: nextDay } } }),
  ]);
  const shiftMap = new Map(shifts.map((s) => [s.employeeId, s]));
  const enriched = items.map((a) => {
    const isLeaveOrAbsent = ['LEAVE', 'ABSENT', 'HOLIDAY'].includes(a.status);
    const overtime = isLeaveOrAbsent ? 0 : Number(a.overtime ?? 0);
    const hoursWorked =
      a.checkIn && a.checkOut && !isLeaveOrAbsent
        ? Math.max(0, Math.round(((new Date(a.checkOut).getTime() - new Date(a.checkIn).getTime()) / 3600000) * 10) / 10)
        : 0;
    return {
      ...a,
      overtime,
      hoursWorked,
      shift: shiftMap.get(a.employeeId) ?? null,
    };
  });
  return ok(res, enriched);
});

router.get('/export/csv', async (_req, res) => {
  const rows = await prisma.attendance.findMany({
    take: 500,
    orderBy: { date: 'desc' },
    include: { employee: { select: { employeeCode: true, firstName: true, lastName: true, department: { select: { name: true } } } } },
  });
  sendSpreadsheet(
    res,
    rows.map((r) => ({
      Code: r.employee.employeeCode,
      Employee: `${r.employee.firstName} ${r.employee.lastName}`,
      Department: r.employee.department?.name ?? '',
      Date: r.date.toISOString().slice(0, 10),
      Status: r.status,
      OvertimeHrs: ['LEAVE', 'ABSENT', 'HOLIDAY'].includes(r.status) ? 0 : r.overtime,
    })),
    'attendance-export',
  );
});

router.post('/', validateBody(attendanceSchema), async (req: AuthRequest, res) => {
  const dt = new Date(req.body.date);
  dt.setUTCHours(0, 0, 0, 0);
  const isLeaveOrAbsent = ['LEAVE', 'ABSENT', 'HOLIDAY'].includes(req.body.status);
  const overtime = isLeaveOrAbsent ? 0 : Number(req.body.overtime ?? 0);
  const checkIn = isLeaveOrAbsent ? null : req.body.checkIn ? new Date(String(req.body.checkIn)) : new Date(dt.getTime() + 9 * 3600000);
  const checkOut = isLeaveOrAbsent ? null : req.body.checkOut ? new Date(String(req.body.checkOut)) : new Date(dt.getTime() + 17 * 3600000);
  const record = await prisma.attendance.upsert({
    where: { employeeId_date: { employeeId: req.body.employeeId, date: dt } },
    update: { status: req.body.status, overtime, notes: req.body.notes, checkIn, checkOut },
    create: {
      employeeId: req.body.employeeId,
      date: dt,
      status: req.body.status,
      overtime,
      notes: req.body.notes,
      checkIn,
      checkOut,
    },
  });
  await writeAudit(req, 'UPDATE', 'Attendance', record.id, null, record);
  return ok(res, record, 201);
});

router.post('/bulk', async (req: AuthRequest, res) => {
  const { date, status = 'PRESENT', departmentId, employeeIds } = req.body ?? {};
  const dt = date ? new Date(String(date)) : new Date();
  dt.setUTCHours(0, 0, 0, 0);
  const emps = await prisma.employee.findMany({
    where: {
      deletedAt: null,
      status: 'ACTIVE',
      ...(departmentId ? { departmentId: String(departmentId) } : {}),
      ...(Array.isArray(employeeIds) && employeeIds.length > 0 ? { id: { in: employeeIds.map(String) } } : {}),
    },
    select: { id: true },
  });
  const isLeaveOrAbsent = ['LEAVE', 'ABSENT', 'HOLIDAY'].includes(String(status));
  for (const e of emps) {
    await prisma.attendance.upsert({
      where: { employeeId_date: { employeeId: e.id, date: dt } },
      update: { status: String(status), overtime: isLeaveOrAbsent ? 0 : 0 },
      create: {
        employeeId: e.id,
        date: dt,
        status: String(status),
        overtime: 0,
        checkIn: isLeaveOrAbsent ? null : new Date(dt.getTime() + 9 * 3600000),
        checkOut: isLeaveOrAbsent ? null : new Date(dt.getTime() + 17 * 3600000),
      },
    });
  }
  await writeAudit(req, 'CREATE', 'AttendanceBulk', dt.toISOString().slice(0, 10), null, { count: emps.length, status });
  return ok(res, { count: emps.length, status });
});

router.patch('/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const existing = await prisma.attendance.findUnique({ where: { id } });
  if (!existing) return fail(res, 'Attendance record not found', 404);
  const b = req.body ?? {};
  const nextStatus = b.status ? String(b.status) : existing.status;
  const isLeaveOrAbsent = ['LEAVE', 'ABSENT', 'HOLIDAY'].includes(nextStatus);
  const updated = await prisma.attendance.update({
    where: { id },
    data: {
      status: nextStatus,
      overtime: isLeaveOrAbsent ? 0 : b.overtime !== undefined ? Number(b.overtime) : existing.overtime,
      checkIn: isLeaveOrAbsent ? null : b.checkIn !== undefined ? (b.checkIn ? new Date(String(b.checkIn)) : null) : existing.checkIn,
      checkOut: isLeaveOrAbsent ? null : b.checkOut !== undefined ? (b.checkOut ? new Date(String(b.checkOut)) : null) : existing.checkOut,
      ...(b.notes !== undefined ? { notes: b.notes ? String(b.notes) : null } : {}),
    },
  });
  await writeAudit(req, 'UPDATE', 'Attendance', id, existing, updated);
  return ok(res, updated);
});

router.delete('/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  await prisma.attendance.delete({ where: { id } });
  await writeAudit(req, 'DELETE', 'Attendance', id);
  return ok(res, { deleted: true });
});

export default router;
