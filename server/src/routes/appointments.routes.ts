import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok, fail } from '../utils/response';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { validateBody } from '../middleware/validate.middleware';
import { writeAudit } from '../middleware/audit.middleware';
import { emitEvent } from '../services/socket.service';
import { sendSpreadsheet } from '../services/export.service';
import { appointmentSchema, appointmentStatusSchema } from '../validators/phase1.validators';
import { findAppointmentConflicts, sendDuplicate } from '../utils/duplicateCheck';

const ALLOWED_TRANSITIONS: Record<string, string[]> = {
  SCHEDULED: ['CONFIRMED', 'CHECKED_IN', 'CANCELLED', 'NO_SHOW'],
  CONFIRMED: ['CHECKED_IN', 'CANCELLED', 'NO_SHOW'],
  CHECKED_IN: ['IN_PROGRESS', 'CANCELLED', 'NO_SHOW'],
  IN_PROGRESS: ['COMPLETED'],
  COMPLETED: [],
  CANCELLED: [],
  NO_SHOW: [],
};

const router = Router();
router.use(authenticate);

router.get('/', async (req, res) => {
  const status = String(req.query.status ?? '').trim();
  const doctorId = String(req.query.doctorId ?? '').trim();
  const date = String(req.query.date ?? '').trim();
  const search = String(req.query.search ?? '').trim();

  let dateFilter: { gte: Date; lte: Date } | undefined;
  if (date) {
    const start = new Date(`${date}T00:00:00`);
    const end = new Date(`${date}T23:59:59.999`);
    if (!Number.isNaN(start.getTime())) dateFilter = { gte: start, lte: end };
  }

  const items = await prisma.appointment.findMany({
    where: {
      deletedAt: null,
      ...(status ? { status } : {}),
      ...(doctorId ? { doctorId } : {}),
      ...(dateFilter ? { scheduledAt: dateFilter } : {}),
      ...(search
        ? {
            OR: [
              { reason: { contains: search } },
              { patient: { OR: [{ firstName: { contains: search } }, { lastName: { contains: search } }, { patientCode: { contains: search } }] } },
              { doctor: { OR: [{ firstName: { contains: search } }, { lastName: { contains: search } }] } },
            ],
          }
        : {}),
    },
    take: 250,
    orderBy: { scheduledAt: 'desc' },
    include: {
      patient: { select: { id: true, firstName: true, lastName: true, patientCode: true, phone: true, photoUrl: true } },
      doctor: { select: { id: true, firstName: true, lastName: true, designation: true, specialization: true, avatarUrl: true, consultationFee: true, followUpFee: true } },
    },
  });
  return ok(res, items);
});

router.get('/export/csv', async (_req, res) => {
  const rows = await prisma.appointment.findMany({
    where: { deletedAt: null },
    orderBy: { scheduledAt: 'desc' },
    take: 500,
    include: {
      patient: { select: { firstName: true, lastName: true, patientCode: true } },
      doctor: { select: { firstName: true, lastName: true } },
    },
  });
  sendSpreadsheet(
    res,
    rows.map((a) => ({
      Queue: a.queueNumber ?? '',
      Patient: `${a.patient.firstName} ${a.patient.lastName}`,
      PatientCode: a.patient.patientCode,
      Doctor: `Dr. ${a.doctor.firstName} ${a.doctor.lastName}`,
      ScheduledAt: a.scheduledAt.toISOString(),
      VisitType: a.visitType,
      Status: a.status,
      Reason: a.reason ?? '',
    })),
    'appointments-export',
  );
});

router.get('/check-conflict', async (req, res) => {
  const doctorId = String(req.query.doctorId ?? '').trim();
  const patientId = String(req.query.patientId ?? '').trim();
  const scheduledAtRaw = String(req.query.scheduledAt ?? '').trim();
  const durationMin = Number(req.query.durationMin ?? 30) || 30;
  const excludeId = req.query.excludeId ? String(req.query.excludeId) : undefined;
  if (!doctorId || !scheduledAtRaw) {
    return ok(res, { doctorOverlap: null, samePatientSameDay: null });
  }
  const scheduledAt = new Date(scheduledAtRaw);
  if (Number.isNaN(scheduledAt.getTime())) {
    return ok(res, { doctorOverlap: null, samePatientSameDay: null });
  }
  const result = await findAppointmentConflicts({ doctorId, patientId, scheduledAt, durationMin }, excludeId);
  return ok(res, result);
});

router.post('/', validateBody(appointmentSchema), async (req: AuthRequest, res) => {
  const scheduledAt = new Date(req.body.scheduledAt);
  const durationMin = Number(req.body.durationMin ?? 30) || 30;
  const conflicts = await findAppointmentConflicts({
    doctorId: req.body.doctorId,
    patientId: req.body.patientId,
    scheduledAt,
    durationMin,
  });
  if (conflicts.doctorOverlap) {
    const ov = conflicts.doctorOverlap;
    const slotLabel = new Date(ov.scheduledAt).toLocaleString('en-BD', {
      month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit',
    });
    return sendDuplicate(
      res,
      `Double-booking conflict: ${ov.doctorName} already has an appointment with ${ov.patientName} (${ov.patientCode}) at ${slotLabel} (${ov.durationMin} min).`,
      {
        entity: 'Appointment',
        field: 'scheduledAt',
        existingId: ov.id,
        existingCode: ov.patientCode,
        existingLabel: `${ov.doctorName} · ${slotLabel}`,
        matchReasons: ['Overlapping Doctor Slot'],
      },
    );
  }

  const dayStart = new Date(scheduledAt); dayStart.setHours(0, 0, 0, 0);
  const dayEnd = new Date(scheduledAt); dayEnd.setHours(23, 59, 59, 999);
  const agg = await prisma.appointment.aggregate({
    where: { doctorId: req.body.doctorId, scheduledAt: { gte: dayStart, lte: dayEnd }, deletedAt: null },
    _max: { queueNumber: true },
  });
  const created = await prisma.appointment.create({
    data: { ...req.body, scheduledAt, durationMin, queueNumber: (agg._max.queueNumber ?? 0) + 1, status: 'SCHEDULED' },
    include: {
      patient: { select: { firstName: true, lastName: true, patientCode: true, photoUrl: true } },
      doctor: { select: { firstName: true, lastName: true, avatarUrl: true, consultationFee: true, followUpFee: true } },
    },
  });
  emitEvent('appointment:updated', created);
  await writeAudit(req, 'CREATE', 'Appointment', created.id, null, created);
  const warning = conflicts.samePatientSameDay
    ? `Note: ${conflicts.samePatientSameDay.patientName} already has another appointment with ${conflicts.samePatientSameDay.doctorName} on the same day.`
    : null;
  return ok(res, warning ? { ...created, warning } : created, 201);
});

router.patch('/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const current = await prisma.appointment.findUnique({ where: { id } });
  if (!current) return fail(res, 'Appointment not found', 404);
  const { doctorId, scheduledAt, visitType, reason, notes, durationMin } = req.body ?? {};
  const nextDoctorId = doctorId ? String(doctorId) : current.doctorId;
  const nextDate = scheduledAt ? new Date(scheduledAt) : current.scheduledAt;
  const nextDur = durationMin ? Number(durationMin) : current.durationMin;

  if (doctorId !== undefined || scheduledAt !== undefined || durationMin !== undefined) {
    const conflicts = await findAppointmentConflicts(
      { doctorId: nextDoctorId, patientId: current.patientId, scheduledAt: nextDate, durationMin: nextDur },
      id,
    );
    if (conflicts.doctorOverlap) {
      const ov = conflicts.doctorOverlap;
      const slotLabel = new Date(ov.scheduledAt).toLocaleString('en-BD', {
        month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit',
      });
      return sendDuplicate(
        res,
        `Double-booking conflict: ${ov.doctorName} already has an appointment with ${ov.patientName} (${ov.patientCode}) at ${slotLabel} (${ov.durationMin} min).`,
        {
          entity: 'Appointment',
          field: 'scheduledAt',
          existingId: ov.id,
          existingCode: ov.patientCode,
          existingLabel: `${ov.doctorName} · ${slotLabel}`,
          matchReasons: ['Overlapping Doctor Slot'],
        },
      );
    }
  }

  let nextQueue = current.queueNumber;
  if (doctorId !== undefined || scheduledAt !== undefined) {
    const dayStart = new Date(nextDate); dayStart.setHours(0, 0, 0, 0);
    const dayEnd = new Date(nextDate); dayEnd.setHours(23, 59, 59, 999);
    const sameDaySameDoc =
      nextDoctorId === current.doctorId &&
      current.scheduledAt >= dayStart &&
      current.scheduledAt <= dayEnd;
    if (!sameDaySameDoc) {
      const agg = await prisma.appointment.aggregate({
        where: { doctorId: nextDoctorId, scheduledAt: { gte: dayStart, lte: dayEnd }, deletedAt: null },
        _max: { queueNumber: true },
      });
      nextQueue = (agg._max.queueNumber ?? 0) + 1;
    }
  }
  const updated = await prisma.appointment.update({
    where: { id },
    data: {
      doctorId: nextDoctorId,
      scheduledAt: nextDate,
      queueNumber: nextQueue,
      ...(visitType ? { visitType: String(visitType) } : {}),
      ...(reason !== undefined ? { reason: reason ? String(reason).trim() : null } : {}),
      ...(notes !== undefined ? { notes: notes ? String(notes).trim() : null } : {}),
      ...(durationMin ? { durationMin: nextDur } : {}),
    },
    include: {
      patient: { select: { id: true, firstName: true, lastName: true, patientCode: true, phone: true, photoUrl: true } },
      doctor: { select: { id: true, firstName: true, lastName: true, designation: true, specialization: true, avatarUrl: true, consultationFee: true, followUpFee: true } },
    },
  });
  emitEvent('appointment:updated', updated);
  await writeAudit(req, 'UPDATE', 'Appointment', updated.id, current, updated);
  return ok(res, updated);
});

router.patch('/:id/status', validateBody(appointmentStatusSchema), async (req: AuthRequest, res) => {
  const current = await prisma.appointment.findUnique({ where: { id: String(req.params.id) } });
  if (!current) return fail(res, 'Appointment not found', 404);
  const nextStatus = req.body.status as string;
  if (nextStatus !== current.status && !(ALLOWED_TRANSITIONS[current.status] ?? []).includes(nextStatus)) {
    return fail(res, `Invalid transition from ${current.status} to ${nextStatus}`, 409);
  }
  const updated = await prisma.appointment.update({
    where: { id: String(req.params.id) },
    data: { status: nextStatus, cancelReason: req.body.cancelReason },
  });
  emitEvent('appointment:updated', updated);
  await writeAudit(req, 'UPDATE', 'Appointment', updated.id, current, updated);
  return ok(res, updated);
});

export default router;
