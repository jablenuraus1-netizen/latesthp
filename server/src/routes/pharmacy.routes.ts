import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok, fail } from '../utils/response';
import { nextCode } from '../utils/codeGenerator';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { writeAudit } from '../middleware/audit.middleware';
import { normalizeText, sendDuplicate } from '../utils/duplicateCheck';

const router = Router();
router.use(authenticate);

router.get('/medicines', async (_req, res) => {
  const meds = await prisma.medicine.findMany({
    where: { deletedAt: null },
    include: { batches: { orderBy: { expiryDate: 'asc' } } },
    orderBy: { name: 'asc' },
  });
  return ok(res, meds);
});

router.post('/medicines', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!String(b.name ?? '').trim()) return fail(res, 'Medicine name is required', 400);
  const code = String(b.code ?? '').trim().toUpperCase() || (await nextCode('MED'));
  const medName = String(b.name).trim();
  const medStrength = String(b.strength ?? '500mg').trim();
  const medForm = String(b.dosageForm ?? 'Tablet').trim();
  const existingMeds = await prisma.medicine.findMany({
    where: { deletedAt: null },
    select: { id: true, code: true, name: true, strength: true, dosageForm: true },
  });
  const dupCode = existingMeds.find((m) => normalizeText(m.code) === normalizeText(code));
  if (dupCode) {
    return sendDuplicate(res, `Medicine code ${dupCode.code} is already assigned to "${dupCode.name}".`, {
      entity: 'Medicine', field: 'code', existingId: dupCode.id, existingCode: dupCode.code, existingLabel: dupCode.name, matchReasons: ['Medicine Code'],
    });
  }
  const dupDrug = existingMeds.find(
    (m) =>
      normalizeText(m.name) === normalizeText(medName) &&
      normalizeText(m.strength) === normalizeText(medStrength) &&
      normalizeText(m.dosageForm) === normalizeText(medForm),
  );
  if (dupDrug) {
    return sendDuplicate(res, `Duplicate medicine: "${dupDrug.name} ${dupDrug.strength} (${dupDrug.dosageForm})" already exists (${dupDrug.code}).`, {
      entity: 'Medicine', field: 'name', existingId: dupDrug.id, existingCode: dupDrug.code, existingLabel: `${dupDrug.name} ${dupDrug.strength}`, matchReasons: ['Name + Strength + Form'],
    });
  }

  const created = await prisma.medicine.create({
    data: {
      code,
      name: String(b.name).trim(),
      genericName: String(b.genericName ?? b.name).trim(),
      category: String(b.category ?? 'General'),
      dosageForm: String(b.dosageForm ?? 'Tablet'),
      strength: String(b.strength ?? '500mg'),
      manufacturer: b.manufacturer ? String(b.manufacturer).trim() : null,
      unitPrice: Number(b.unitPrice ?? 1),
      reorderLevel: Number(b.reorderLevel ?? 50),
      requiresRx: b.requiresRx !== undefined ? Boolean(b.requiresRx) : true,
      interactions: b.interactions ? String(b.interactions).trim() : null,
    },
    include: { batches: true },
  });
  await writeAudit(req, 'CREATE', 'Medicine', created.id, null, created);
  return ok(res, created, 201);
});

router.patch('/medicines/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const existing = await prisma.medicine.findUnique({ where: { id } });
  if (!existing) return fail(res, 'Medicine not found', 404);
  const b = req.body ?? {};
  const updated = await prisma.medicine.update({
    where: { id },
    data: {
      ...(b.name !== undefined ? { name: String(b.name).trim() } : {}),
      ...(b.genericName !== undefined ? { genericName: String(b.genericName).trim() } : {}),
      ...(b.category !== undefined ? { category: String(b.category) } : {}),
      ...(b.dosageForm !== undefined ? { dosageForm: String(b.dosageForm) } : {}),
      ...(b.strength !== undefined ? { strength: String(b.strength) } : {}),
      ...(b.manufacturer !== undefined ? { manufacturer: b.manufacturer ? String(b.manufacturer).trim() : null } : {}),
      ...(b.unitPrice !== undefined ? { unitPrice: Number(b.unitPrice) } : {}),
      ...(b.reorderLevel !== undefined ? { reorderLevel: Number(b.reorderLevel) } : {}),
      ...(b.requiresRx !== undefined ? { requiresRx: Boolean(b.requiresRx) } : {}),
      ...(b.interactions !== undefined ? { interactions: b.interactions ? String(b.interactions) : null } : {}),
    },
    include: { batches: { orderBy: { expiryDate: 'asc' } } },
  });
  await writeAudit(req, 'UPDATE', 'Medicine', id, existing, updated);
  return ok(res, updated);
});

router.delete('/medicines/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  await prisma.medicine.update({ where: { id }, data: { deletedAt: new Date() } });
  await writeAudit(req, 'DELETE', 'Medicine', id);
  return ok(res, { deleted: true });
});

router.get('/movements', async (_req, res) => {
  const rows = await prisma.stockMovement.findMany({
    take: 150,
    orderBy: { createdAt: 'desc' },
    include: { medicine: { select: { name: true, code: true } } },
  });
  return ok(res, rows);
});

router.post('/batches', async (req: AuthRequest, res) => {
  const { medicineId, batchNumber, quantity, costPrice, expiryDate } = req.body;
  const qty = Number(quantity);
  if (!medicineId || !batchNumber || qty <= 0) return fail(res, 'Medicine, batch number, and positive quantity required', 400);
  const cleanBatch = String(batchNumber).trim();
  const existingBatches = await prisma.medicineBatch.findMany({
    where: { medicineId: String(medicineId) },
    include: { medicine: { select: { name: true, code: true } } },
  });
  const dupBatch = existingBatches.find((b) => normalizeText(b.batchNumber) === normalizeText(cleanBatch));
  if (dupBatch) {
    return sendDuplicate(
      res,
      `Duplicate batch: "${dupBatch.batchNumber}" already exists for ${dupBatch.medicine.name} (${dupBatch.medicine.code}).`,
      { entity: 'MedicineBatch', field: 'batchNumber', existingId: dupBatch.id, existingCode: dupBatch.batchNumber, existingLabel: dupBatch.medicine.name, matchReasons: ['Drug + Batch Number'] },
    );
  }
  const batch = await prisma.medicineBatch.create({
    data: { medicineId, batchNumber: cleanBatch, quantity: qty, costPrice: Number(costPrice), expiryDate: new Date(expiryDate) },
  });
  await prisma.stockMovement.create({
    data: { medicineId, type: 'IN', quantity: qty, reference: String(batchNumber).trim(), notes: 'Batch stock received' },
  });
  await writeAudit(req, 'CREATE', 'MedicineBatch', batch.id, null, batch);
  return ok(res, batch, 201);
});

// FEFO Dispense: deduct earliest-expiring batches first
router.post('/dispense', async (req: AuthRequest, res) => {
  const { medicineId, quantity, notes, reference } = req.body ?? {};
  let remaining = Math.max(0, Number(quantity ?? 0));
  if (!medicineId || remaining <= 0) return fail(res, 'Medicine and positive quantity are required', 400);

  const batches = await prisma.medicineBatch.findMany({
    where: { medicineId: String(medicineId), quantity: { gt: 0 } },
    orderBy: { expiryDate: 'asc' },
  });
  const totalAvailable = batches.reduce((s, b) => s + b.quantity, 0);
  if (totalAvailable < remaining) {
    return fail(res, `Insufficient stock. Available: ${totalAvailable}`, 409);
  }

  const usedBatches: string[] = [];
  await prisma.$transaction(async (tx) => {
    for (const b of batches) {
      if (remaining <= 0) break;
      const take = Math.min(b.quantity, remaining);
      await tx.medicineBatch.update({ where: { id: b.id }, data: { quantity: b.quantity - take } });
      usedBatches.push(`${b.batchNumber} (-${take})`);
      remaining -= take;
    }
    await tx.stockMovement.create({
      data: {
        medicineId: String(medicineId),
        type: 'DISPENSE',
        quantity: Number(quantity),
        reference: reference ? String(reference) : usedBatches.join(', '),
        notes: notes ? String(notes) : `FEFO dispensed from: ${usedBatches.join(', ')}`,
      },
    });
  });
  await writeAudit(req, 'CREATE', 'StockMovement', String(medicineId), null, { dispensed: quantity, batches: usedBatches });
  return ok(res, { dispensed: Number(quantity), batches: usedBatches });
});

export default router;
