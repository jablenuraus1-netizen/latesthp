import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok, fail } from '../utils/response';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { writeAudit } from '../middleware/audit.middleware';
import { emitEvent } from '../services/socket.service';
import { sendDuplicate } from '../utils/duplicateCheck';

const router = Router();
router.use(authenticate);

const ACUITY_RANK: Record<string, number> = {
  RED: 0,
  ORANGE: 1,
  YELLOW: 2,
  GREEN: 3,
  BLACK: 4,
};

router.get('/', async (_req, res) => {
  const [items, employees] = await Promise.all([
    prisma.emergencyCase.findMany({
      orderBy: { arrivedAt: 'asc' },
      take: 150,
      include: {
        patient: {
          select: {
            id: true,
            patientCode: true,
            firstName: true,
            lastName: true,
            phone: true,
            nationalId: true,
            guardianName: true,
            guardianRelation: true,
            guardianPhone: true,
            guardianNid: true,
            guardianAddress: true,
          },
        },
      },
    }),
    prisma.employee.findMany({ select: { id: true, firstName: true, lastName: true, designation: true } }),
  ]);
  const empMap = new Map(employees.map((e) => [e.id, e]));
  const enriched = items
    .map((c) => ({
      ...c,
      assignedDoctor: c.assignedDocId ? empMap.get(c.assignedDocId) ?? null : null,
    }))
    .sort((a, b) => {
      const ra = ACUITY_RANK[a.triageLevel] ?? 9;
      const rb = ACUITY_RANK[b.triageLevel] ?? 9;
      if (ra !== rb) return ra - rb;
      return new Date(a.arrivedAt).getTime() - new Date(b.arrivedAt).getTime();
    });
  return ok(res, enriched);
});

router.post('/', async (req: AuthRequest, res) => {
  const patientId = req.body.patientId ? String(req.body.patientId) : null;
  if (patientId) {
    const activeCase = await prisma.emergencyCase.findFirst({
      where: { patientId, status: { in: ['WAITING', 'TRIAGED', 'IN_TREATMENT'] } },
      include: { patient: { select: { firstName: true, lastName: true, patientCode: true } } },
    });
    if (activeCase) {
      const label = activeCase.patient ? `${activeCase.patient.firstName} ${activeCase.patient.lastName} (${activeCase.patient.patientCode})` : activeCase.patientName;
      return sendDuplicate(
        res,
        `${label} already has an active Emergency case (${activeCase.status.replace('_', ' ')}${activeCase.bedRef ? ` — ${activeCase.bedRef}` : ''}).`,
        {
          entity: 'EmergencyCase',
          existingId: activeCase.id,
          existingLabel: label,
          matchReasons: ['Active ER Case'],
        },
      );
    }
  }
  const created = await prisma.emergencyCase.create({
    data: {
      patientId,
      patientName: String(req.body.patientName).trim(),
      triageLevel: String(req.body.triageLevel ?? 'YELLOW'),
      chiefComplaint: String(req.body.chiefComplaint).trim(),
      assignedDocId: req.body.assignedDocId || null,
      bedRef: req.body.bedRef ? String(req.body.bedRef).trim() : null,
      status: String(req.body.status ?? 'WAITING'),
    },
    include: {
      patient: {
        select: {
          id: true, patientCode: true, firstName: true, lastName: true, phone: true,
          guardianName: true, guardianRelation: true, guardianPhone: true,
        },
      },
    },
  });
  emitEvent('emergency:updated', created);
  await writeAudit(req, 'CREATE', 'EmergencyCase', created.id, null, created);
  return ok(res, created, 201);
});

router.patch('/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const existing = await prisma.emergencyCase.findUnique({ where: { id } });
  if (!existing) return fail(res, 'Emergency case not found', 404);
  const { triageLevel, status, assignedDocId, bedRef, disposition, chiefComplaint } = req.body ?? {};
  const updated = await prisma.emergencyCase.update({
    where: { id },
    data: {
      ...(triageLevel !== undefined ? { triageLevel: String(triageLevel) } : {}),
      ...(status !== undefined ? { status: String(status) } : {}),
      ...(assignedDocId !== undefined ? { assignedDocId: assignedDocId || null } : {}),
      ...(bedRef !== undefined ? { bedRef: bedRef ? String(bedRef).trim() : null } : {}),
      ...(disposition !== undefined ? { disposition: disposition ? String(disposition) : null } : {}),
      ...(chiefComplaint !== undefined ? { chiefComplaint: String(chiefComplaint) } : {}),
    },
  });
  emitEvent('emergency:updated', updated);
  await writeAudit(req, 'UPDATE', 'EmergencyCase', id, existing, updated);
  return ok(res, updated);
});

router.patch('/:id/status', async (req: AuthRequest, res) => {
  const updated = await prisma.emergencyCase.update({
    where: { id: String(req.params.id) },
    data: {
      status: String(req.body.status),
      disposition: req.body.disposition !== undefined ? req.body.disposition : undefined,
    },
  });
  emitEvent('emergency:updated', updated);
  await writeAudit(req, 'UPDATE', 'EmergencyCase', updated.id, null, updated);
  return ok(res, updated);
});

export default router;
