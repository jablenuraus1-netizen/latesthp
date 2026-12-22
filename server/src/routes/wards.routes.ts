import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok, fail } from '../utils/response';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { writeAudit } from '../middleware/audit.middleware';
import { emitEvent } from '../services/socket.service';
import { normalizeText, sendDuplicate } from '../utils/duplicateCheck';

const router = Router();
router.use(authenticate);

const cleanFloor = (floor: string | null | undefined) =>
  String(floor ?? '')
    .replace(/^floor\s+/i, '')
    .trim();

router.get('/', async (_req, res) => {
  const wards = await prisma.ward.findMany({
    include: {
      beds: {
        orderBy: { bedNumber: 'asc' },
        include: {
          admissions: {
            where: { status: 'ADMITTED' },
            take: 1,
            orderBy: { admittedAt: 'desc' },
            include: {
              patient: { select: { id: true, firstName: true, lastName: true, patientCode: true } },
            },
          },
        },
      },
    },
    orderBy: { name: 'asc' },
  });

  const enriched = wards.map((w) => ({
    ...w,
    floor: cleanFloor(w.floor),
    beds: w.beds.map((b) => ({
      ...b,
      activeAdmission: b.admissions[0] ?? null,
    })),
  }));
  return ok(res, enriched);
});

router.post('/', async (req: AuthRequest, res) => {
  const { name, wardType, floor, capacity, dailyRate, initialBeds } = req.body;
  const wardName = String(name ?? '').trim();
  if (!wardName) return fail(res, 'Ward name is required', 400);
  const allWards = await prisma.ward.findMany({ select: { id: true, name: true } });
  const dupWard = allWards.find((w) => normalizeText(w.name) === normalizeText(wardName));
  if (dupWard) {
    return sendDuplicate(res, `A ward named "${dupWard.name}" already exists.`, {
      entity: 'Ward', field: 'name', existingId: dupWard.id, existingLabel: dupWard.name, matchReasons: ['Ward Name'],
    });
  }

  const cap = Math.max(1, Number(capacity ?? 10));
  const rate = Math.max(0, Number(dailyRate ?? 150));
  const bedsToCreate = Math.min(cap, Math.max(0, Number(initialBeds ?? Math.min(cap, 6))));
  const prefix = wardName
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .toUpperCase()
    .slice(0, 3) || 'B';

  const ward = await prisma.$transaction(async (tx) => {
    const created = await tx.ward.create({
      data: {
        name: wardName,
        wardType: String(wardType ?? 'GENERAL'),
        floor: cleanFloor(floor || '1st Floor'),
        capacity: cap,
        dailyRate: rate,
      },
    });
    if (bedsToCreate > 0) {
      await tx.bed.createMany({
        data: Array.from({ length: bedsToCreate }, (_, i) => ({
          wardId: created.id,
          bedNumber: `${prefix}-${String(i + 1).padStart(2, '0')}`,
          status: 'AVAILABLE',
          dailyRate: rate,
        })),
      });
    }
    return tx.ward.findUnique({ where: { id: created.id }, include: { beds: true } });
  });

  await writeAudit(req, 'CREATE', 'Ward', ward!.id, null, ward);
  return ok(res, ward, 201);
});

router.patch('/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const existing = await prisma.ward.findUnique({ where: { id } });
  if (!existing) return fail(res, 'Ward not found', 404);
  const { name, wardType, floor, capacity, dailyRate } = req.body ?? {};
  if (name !== undefined) {
    const trimmed = String(name).trim();
    const others = await prisma.ward.findMany({ where: { id: { not: id } }, select: { id: true, name: true } });
    const dupWard = others.find((w) => normalizeText(w.name) === normalizeText(trimmed));
    if (dupWard) {
      return sendDuplicate(res, `A ward named "${dupWard.name}" already exists.`, {
        entity: 'Ward', field: 'name', existingId: dupWard.id, existingLabel: dupWard.name, matchReasons: ['Ward Name'],
      });
    }
  }
  const updated = await prisma.ward.update({
    where: { id },
    data: {
      ...(name !== undefined ? { name: String(name).trim() } : {}),
      ...(wardType !== undefined ? { wardType: String(wardType) } : {}),
      ...(floor !== undefined ? { floor: cleanFloor(String(floor)) } : {}),
      ...(capacity !== undefined ? { capacity: Math.max(1, Number(capacity)) } : {}),
      ...(dailyRate !== undefined ? { dailyRate: Math.max(0, Number(dailyRate)) } : {}),
    },
  });
  await writeAudit(req, 'UPDATE', 'Ward', id, existing, updated);
  return ok(res, updated);
});

router.delete('/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const activeCount = await prisma.admission.count({
    where: { status: 'ADMITTED', bed: { wardId: id } },
  });
  if (activeCount > 0) {
    return fail(res, 'Cannot delete a ward with active admitted patients. Transfer or discharge them first.', 409);
  }
  const hasHistory = await prisma.admission.count({ where: { bed: { wardId: id } } });
  if (hasHistory > 0) {
    return fail(res, 'Cannot delete a ward that has historical admission records.', 409);
  }
  await prisma.ward.delete({ where: { id } });
  await writeAudit(req, 'DELETE', 'Ward', id);
  return ok(res, { deleted: true });
});

router.post('/:id/beds', async (req: AuthRequest, res) => {
  const wardId = String(req.params.id);
  const ward = await prisma.ward.findUnique({ where: { id: wardId }, include: { beds: true } });
  if (!ward) return fail(res, 'Ward not found', 404);
  const bedNumber = String(req.body.bedNumber ?? '').trim() || `B-${String(ward.beds.length + 1).padStart(2, '0')}`;
  const dupBed = ward.beds.find((b) => normalizeText(b.bedNumber) === normalizeText(bedNumber));
  if (dupBed) {
    return sendDuplicate(res, `Bed "${dupBed.bedNumber}" already exists in ${ward.name}.`, {
      entity: 'Bed', field: 'bedNumber', existingId: dupBed.id, existingCode: dupBed.bedNumber, existingLabel: `${ward.name} — ${dupBed.bedNumber}`, matchReasons: ['Bed Code in Ward'],
    });
  }
  const bed = await prisma.bed.create({
    data: {
      wardId,
      bedNumber,
      status: String(req.body.status ?? 'AVAILABLE'),
      dailyRate: Number(req.body.dailyRate ?? ward.dailyRate),
    },
  });
  emitEvent('bed:updated', bed);
  await writeAudit(req, 'CREATE', 'Bed', bed.id, null, bed);
  return ok(res, bed, 201);
});

router.delete('/beds/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const active = await prisma.admission.count({ where: { bedId: id, status: 'ADMITTED' } });
  if (active > 0) return fail(res, 'Cannot remove an occupied bed with an active admission', 409);
  const anyAdm = await prisma.admission.count({ where: { bedId: id } });
  if (anyAdm > 0) return fail(res, 'Cannot remove a bed linked to historical admissions', 409);
  await prisma.bed.delete({ where: { id } });
  emitEvent('bed:updated', { id, deleted: true });
  await writeAudit(req, 'DELETE', 'Bed', id);
  return ok(res, { deleted: true });
});

router.patch('/beds/:id/status', async (req: AuthRequest, res) => {
  const status = String(req.body.status ?? '');
  if (!['AVAILABLE', 'OCCUPIED', 'CLEANING', 'MAINTENANCE', 'RESERVED'].includes(status)) {
    return fail(res, 'Invalid bed status', 400);
  }
  const bed = await prisma.bed.update({ where: { id: String(req.params.id) }, data: { status } });
  emitEvent('bed:updated', bed);
  await writeAudit(req, 'UPDATE', 'Bed', bed.id, null, bed);
  return ok(res, bed);
});

router.post('/beds/transfer', async (req: AuthRequest, res) => {
  const { admissionId, toBedId, reason } = req.body ?? {};
  if (!admissionId || !toBedId) return fail(res, 'Admission and destination bed are required', 400);
  const admission = await prisma.admission.findUnique({ where: { id: String(admissionId) }, include: { bed: true } });
  if (!admission || admission.status !== 'ADMITTED') return fail(res, 'Active admission not found', 404);
  const toBed = await prisma.bed.findUnique({ where: { id: String(toBedId) } });
  if (!toBed || toBed.status !== 'AVAILABLE') return fail(res, 'Destination bed is not available', 409);
  if (toBed.id === admission.bedId) return fail(res, 'Patient is already assigned to this bed', 400);

  const result = await prisma.$transaction(async (tx) => {
    await tx.bed.update({ where: { id: admission.bedId }, data: { status: 'CLEANING' } });
    await tx.bed.update({ where: { id: toBed.id }, data: { status: 'OCCUPIED' } });
    const updatedAdm = await tx.admission.update({
      where: { id: admission.id },
      data: { bedId: toBed.id },
      include: { patient: true, bed: { include: { ward: true } } },
    });
    const transfer = await tx.bedTransfer.create({
      data: {
        admissionId: admission.id,
        fromBedId: admission.bedId,
        toBedId: toBed.id,
        reason: reason ? String(reason).trim() : 'Clinical bed transfer',
      },
    });
    return { admission: updatedAdm, transfer };
  });

  emitEvent('bed:updated', { id: admission.bedId, status: 'CLEANING' });
  emitEvent('bed:updated', { id: toBed.id, status: 'OCCUPIED' });
  await writeAudit(req, 'UPDATE', 'BedTransfer', result.transfer.id, null, result.transfer);
  return ok(res, result);
});

export default router;
