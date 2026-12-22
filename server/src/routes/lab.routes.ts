import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok, fail } from '../utils/response';
import { nextCode } from '../utils/codeGenerator';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { writeAudit } from '../middleware/audit.middleware';
import { emitEvent } from '../services/socket.service';
import { streamHospitalPdf } from '../services/pdf.service';

const router = Router();
router.use(authenticate);

router.get('/tests', async (_req, res) => ok(res, await prisma.labTest.findMany({ orderBy: { name: 'asc' } })));

router.get('/orders', async (_req, res) => {
  const [items, employees] = await Promise.all([
    prisma.labOrder.findMany({
      orderBy: { orderedAt: 'desc' },
      include: {
        patient: { select: { id: true, firstName: true, lastName: true, patientCode: true, gender: true } },
        items: { include: { labTest: true } },
        specimens: { orderBy: { collectedAt: 'desc' } },
      },
    }),
    prisma.employee.findMany({ select: { id: true, firstName: true, lastName: true, designation: true } }),
  ]);
  const empMap = new Map(employees.map((e) => [e.id, e]));
  const enriched = items.map((o) => {
    const doc = o.orderedBy ? empMap.get(o.orderedBy) ?? null : null;
    const hasResults = o.items.some((it) => Boolean(it.result && String(it.result).trim()));
    return {
      ...o,
      orderingDoctor: doc,
      orderingDoctorName: doc ? `Dr. ${doc.firstName} ${doc.lastName}` : o.orderedBy || null,
      specimenBarcode: o.specimens[0]?.barcode ?? null,
      hasResults,
    };
  });
  return ok(res, enriched);
});

router.post('/orders', async (req: AuthRequest, res) => {
  const orderCode = await nextCode('LAB');
  const testIds = (req.body.testIds ?? []) as string[];
  if (testIds.length === 0) return fail(res, 'Select at least one lab test', 400);
  const specimenBarcode = `SPEC-${new Date().getFullYear()}-${String(Math.floor(1000 + Math.random() * 9000))}`;
  const created = await prisma.labOrder.create({
    data: {
      orderCode,
      patientId: String(req.body.patientId),
      orderedBy: req.body.orderedBy ? String(req.body.orderedBy) : req.user?.email ?? null,
      priority: String(req.body.priority ?? 'ROUTINE'),
      status: 'ORDERED',
      items: { create: testIds.map((labTestId) => ({ labTestId })) },
      specimens: {
        create: [{ barcode: specimenBarcode, sampleType: String(req.body.sampleType ?? 'BLOOD'), status: 'RECEIVED' }],
      },
    },
    include: { items: { include: { labTest: true } }, specimens: true },
  });
  await writeAudit(req, 'CREATE', 'LabOrder', created.id, null, created);
  return ok(res, created, 201);
});

router.patch('/orders/:id/result', async (req: AuthRequest, res) => {
  const orderId = String(req.params.id);
  const { itemId, result, isAbnormal, notes, results } = req.body ?? {};
  if (Array.isArray(results) && results.length > 0) {
    for (const row of results) {
      if (!row.itemId) continue;
      await prisma.labOrderItem.update({
        where: { id: String(row.itemId) },
        data: {
          result: row.result !== undefined && String(row.result).trim() !== '' ? String(row.result).trim() : null,
          isAbnormal: Boolean(row.isAbnormal),
          ...(row.notes !== undefined ? { notes: row.notes ? String(row.notes) : null } : {}),
        },
      });
    }
  } else if (itemId) {
    await prisma.labOrderItem.update({
      where: { id: String(itemId) },
      data: {
        result: String(result ?? '').trim(),
        isAbnormal: Boolean(isAbnormal),
        ...(notes !== undefined ? { notes: notes ? String(notes) : null } : {}),
      },
    });
  }

  const allItems = await prisma.labOrderItem.findMany({ where: { labOrderId: orderId } });
  const anyFilled = allItems.some((it) => Boolean(it.result && it.result.trim()));
  const allFilled = allItems.length > 0 && allItems.every((it) => Boolean(it.result && it.result.trim()));
  const nextStatus = allFilled ? 'COMPLETED' : anyFilled ? 'PROCESSING' : 'ORDERED';

  const order = await prisma.labOrder.update({
    where: { id: orderId },
    data: {
      status: nextStatus,
      verifiedAt: allFilled ? new Date() : null,
    },
    include: { items: { include: { labTest: true } }, specimens: true },
  });
  emitEvent('lab:result_ready', order);
  await writeAudit(req, 'UPDATE', 'LabOrder', order.id, null, order);
  return ok(res, order);
});

router.get('/orders/:id/pdf', async (req, res) => {
  const o = await prisma.labOrder.findUnique({
    where: { id: String(req.params.id) },
    include: { patient: true, items: { include: { labTest: true } }, specimens: true },
  });
  if (!o) return fail(res, 'Lab order not found', 404);
  if (!o.items.some((it) => Boolean(it.result && it.result.trim()))) {
    return fail(res, 'Results have not been entered yet for this order', 409);
  }
  streamHospitalPdf(res, `lab-${o.orderCode}`, `Laboratory Report (${o.orderCode})`, (doc) => {
    doc.text(`Patient: ${o.patient.firstName} ${o.patient.lastName} (${o.patient.patientCode})`);
    doc.text(`Priority: ${o.priority} | Status: ${o.status}`);
    doc.text(`Specimen ID: ${o.specimens[0]?.barcode ?? 'N/A'}`);
    doc.text(`Ordered: ${o.orderedAt.toISOString().slice(0, 16).replace('T', ' ')}`);
    if (o.verifiedAt) doc.text(`Verified: ${o.verifiedAt.toISOString().slice(0, 16).replace('T', ' ')}`);
    doc.moveDown();
    o.items.forEach((it) => {
      doc.text(`${it.labTest.name}: ${it.result ?? 'Pending'} ${it.labTest.unit ?? ''} (Ref: ${it.labTest.normalRange ?? 'N/A'}) ${it.isAbnormal ? '[ABNORMAL]' : '[NORMAL]'}`);
    });
  });
});

export default router;
