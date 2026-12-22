import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok, fail } from '../utils/response';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { writeAudit } from '../middleware/audit.middleware';

const router = Router();
router.use(authenticate);

router.get('/theaters', async (_req, res) => ok(res, await prisma.operatingTheater.findMany({ orderBy: { name: 'asc' } })));

router.get('/', async (_req, res) => {
  const [items, employees] = await Promise.all([
    prisma.surgery.findMany({
      orderBy: { scheduledAt: 'asc' },
      include: {
        patient: { select: { id: true, firstName: true, lastName: true, patientCode: true } },
        theater: { select: { id: true, name: true, specialty: true } },
        team: true,
      },
    }),
    prisma.employee.findMany({ select: { id: true, firstName: true, lastName: true, specialization: true, designation: true } }),
  ]);
  const empMap = new Map(employees.map((e) => [e.id, e]));
  const enriched = items.map((s) => ({
    ...s,
    surgeon: s.surgeonId ? empMap.get(s.surgeonId) ?? null : null,
    anesthetist: s.anesthetistId ? empMap.get(s.anesthetistId) ?? null : null,
    teamMembers: s.team.map((tm) => ({
      ...tm,
      employee: empMap.get(tm.employeeId) ?? null,
    })),
  }));
  return ok(res, enriched);
});

router.post('/', async (req: AuthRequest, res) => {
  const { patientId, theaterId, procedureName, scheduledAt, durationMin, surgeonId, anesthetistId, preOpNotes, postOpNotes } = req.body;
  const created = await prisma.surgery.create({
    data: {
      patientId: String(patientId),
      theaterId: String(theaterId),
      procedureName: String(procedureName),
      scheduledAt: new Date(scheduledAt),
      durationMin: Number(durationMin ?? 90),
      surgeonId: surgeonId || null,
      anesthetistId: anesthetistId || null,
      preOpNotes: preOpNotes || null,
      postOpNotes: postOpNotes || null,
    },
  });
  await writeAudit(req, 'CREATE', 'Surgery', created.id, null, created);
  return ok(res, created, 201);
});

router.patch('/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const existing = await prisma.surgery.findUnique({ where: { id } });
  if (!existing) return fail(res, 'Surgery not found', 404);
  const { theaterId, procedureName, scheduledAt, durationMin, surgeonId, anesthetistId, preOpNotes, postOpNotes, complications, status } = req.body ?? {};
  const updated = await prisma.surgery.update({
    where: { id },
    data: {
      ...(theaterId !== undefined ? { theaterId: String(theaterId) } : {}),
      ...(procedureName !== undefined ? { procedureName: String(procedureName).trim() } : {}),
      ...(scheduledAt !== undefined ? { scheduledAt: new Date(scheduledAt) } : {}),
      ...(durationMin !== undefined ? { durationMin: Math.max(15, Number(durationMin)) } : {}),
      ...(surgeonId !== undefined ? { surgeonId: surgeonId || null } : {}),
      ...(anesthetistId !== undefined ? { anesthetistId: anesthetistId || null } : {}),
      ...(preOpNotes !== undefined ? { preOpNotes: preOpNotes || null } : {}),
      ...(postOpNotes !== undefined ? { postOpNotes: postOpNotes || null } : {}),
      ...(complications !== undefined ? { complications: complications || null } : {}),
      ...(status !== undefined ? { status: String(status) } : {}),
    },
  });
  await writeAudit(req, 'UPDATE', 'Surgery', id, existing, updated);
  return ok(res, updated);
});

router.patch('/:id/status', async (req: AuthRequest, res) => {
  const updated = await prisma.surgery.update({
    where: { id: String(req.params.id) },
    data: { status: String(req.body.status) },
  });
  await writeAudit(req, 'UPDATE', 'Surgery', updated.id, null, updated);
  return ok(res, updated);
});

export default router;
