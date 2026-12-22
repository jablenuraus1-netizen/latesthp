import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok, fail } from '../utils/response';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { writeAudit } from '../middleware/audit.middleware';

const router = Router();
router.use(authenticate);

router.get('/low-stock', async (_req, res) => {
  const meds = await prisma.medicine.findMany({
    where: { deletedAt: null },
    include: { batches: { orderBy: { expiryDate: 'asc' } } },
    orderBy: { name: 'asc' },
  });
  const flagged = meds
    .map((m) => {
      const totalQty = m.batches.reduce((sum, b) => sum + b.quantity, 0);
      const deficit = Math.max(0, m.reorderLevel - totalQty);
      const suggestedReorderQty = deficit > 0 ? Math.max(deficit, m.reorderLevel) : 0;
      const avgUnitCost =
        m.batches.length > 0
          ? Number((m.batches.reduce((s, b) => s + b.costPrice, 0) / m.batches.length).toFixed(2))
          : Number((m.unitPrice * 0.6).toFixed(2));
      return {
        id: m.id,
        code: m.code,
        name: m.name,
        genericName: m.genericName,
        category: m.category,
        reorderLevel: m.reorderLevel,
        totalQty,
        deficit,
        suggestedReorderQty,
        unitCost: avgUnitCost,
        earliestExpiry: m.batches[0]?.expiryDate ?? null,
      };
    })
    .filter((m) => m.totalQty <= m.reorderLevel)
    .sort((a, b) => a.totalQty - b.totalQty);
  return ok(res, flagged);
});

router.get('/expiring', async (req, res) => {
  const days = Math.max(1, Number(req.query.days ?? 120));
  const cutoff = new Date(Date.now() + days * 86400000);
  const batches = await prisma.medicineBatch.findMany({
    where: {
      quantity: { gt: 0 },
      expiryDate: { lte: cutoff },
      medicine: { deletedAt: null },
    },
    include: { medicine: { select: { id: true, code: true, name: true, genericName: true, category: true } } },
    orderBy: { expiryDate: 'asc' },
  });
  const now = Date.now();
  const rows = batches.map((b) => {
    const daysLeft = Math.ceil((new Date(b.expiryDate).getTime() - now) / 86400000);
    return {
      id: b.id,
      batchNumber: b.batchNumber,
      medicineId: b.medicineId,
      medicine: b.medicine,
      quantity: b.quantity,
      costPrice: b.costPrice,
      stockValue: Number((b.quantity * b.costPrice).toFixed(2)),
      expiryDate: b.expiryDate,
      daysLeft,
      status: daysLeft < 0 ? 'EXPIRED' : daysLeft <= 30 ? 'CRITICAL' : 'EXPIRING_SOON',
    };
  });
  return ok(res, rows);
});

router.post('/adjust', async (req: AuthRequest, res) => {
  const { medicineId, quantity, notes } = req.body;
  const qty = Number(quantity);
  if (!medicineId || !Number.isFinite(qty) || qty === 0) {
    return fail(res, 'Medicine and non-zero quantity change required', 400);
  }
  const med = await prisma.medicine.findUnique({
    where: { id: String(medicineId) },
    include: { batches: { orderBy: { expiryDate: 'asc' } } },
  });
  if (!med) return fail(res, 'Medicine not found', 404);

  const mv = await prisma.$transaction(async (tx) => {
    if (qty > 0) {
      const target = med.batches[0];
      if (target) {
        await tx.medicineBatch.update({ where: { id: target.id }, data: { quantity: target.quantity + qty } });
      } else {
        await tx.medicineBatch.create({
          data: {
            medicineId: med.id,
            batchNumber: `ADJ-${Date.now().toString().slice(-6)}`,
            quantity: qty,
            costPrice: Number((med.unitPrice * 0.6).toFixed(2)),
            expiryDate: new Date(Date.now() + 365 * 86400000),
          },
        });
      }
    } else {
      let toDeduct = Math.abs(qty);
      for (const b of med.batches) {
        if (toDeduct <= 0) break;
        const take = Math.min(b.quantity, toDeduct);
        if (take > 0) {
          await tx.medicineBatch.update({ where: { id: b.id }, data: { quantity: b.quantity - take } });
          toDeduct -= take;
        }
      }
    }
    return tx.stockMovement.create({
      data: {
        medicineId: String(medicineId),
        type: 'ADJUSTMENT',
        quantity: qty,
        notes: String(notes ?? 'Manual adjustment'),
      },
    });
  });

  await writeAudit(req, 'CREATE', 'StockMovement', mv.id, null, mv);
  return ok(res, mv, 201);
});

export default router;
