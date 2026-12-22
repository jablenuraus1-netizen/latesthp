import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok, fail } from '../utils/response';
import { nextCode } from '../utils/codeGenerator';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { writeAudit } from '../middleware/audit.middleware';
import { streamHospitalPdf } from '../services/pdf.service';
import { mapPrismaError, normalizeText, sendDuplicate } from '../utils/duplicateCheck';

const router = Router();
router.use(authenticate);

const metaKey = (id: string) => `po_meta:${id}`;

async function readPoMetaMap(ids: string[]): Promise<Map<string, { expectedDate?: string; notes?: string }>> {
  if (ids.length === 0) return new Map();
  const rows = await prisma.setting.findMany({ where: { key: { in: ids.map(metaKey) } } });
  const map = new Map<string, { expectedDate?: string; notes?: string }>();
  for (const r of rows) {
    try {
      map.set(r.key.replace('po_meta:', ''), JSON.parse(r.value));
    } catch {
      // ignore
    }
  }
  return map;
}

async function savePoMeta(id: string, meta: { expectedDate?: string; notes?: string }) {
  await prisma.setting.upsert({
    where: { key: metaKey(id) },
    update: { value: JSON.stringify(meta) },
    create: { key: metaKey(id), value: JSON.stringify(meta), group: 'META' },
  });
}

router.get('/', async (_req, res) => {
  const rows = await prisma.supplier.findMany({
    orderBy: { name: 'asc' },
    include: { _count: { select: { purchaseOrders: true } } },
  });
  return ok(res, rows);
});

router.post('/', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  const name = String(b.name ?? '').trim();
  if (!name) return fail(res, 'Supplier name is required', 400);
  const allSup = await prisma.supplier.findMany({ select: { id: true, name: true } });
  const dupSup = allSup.find((s) => normalizeText(s.name) === normalizeText(name));
  if (dupSup) {
    return sendDuplicate(res, `Supplier "${dupSup.name}" already exists.`, {
      entity: 'Supplier', field: 'name', existingId: dupSup.id, existingLabel: dupSup.name, matchReasons: ['Supplier Name'],
    });
  }
  const s = await prisma.supplier.create({
    data: {
      name,
      contact: b.contact ?? b.contactName ?? null,
      email: b.email || null,
      phone: b.phone || null,
      address: b.address || null,
      rating: b.rating ? Number(b.rating) : 4.5,
    },
  });
  await writeAudit(req, 'CREATE', 'Supplier', s.id, null, s);
  return ok(res, s, 201);
});

router.patch('/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const existing = await prisma.supplier.findUnique({ where: { id } });
  if (!existing) return fail(res, 'Supplier not found', 404);
  const b = req.body ?? {};
  const updated = await prisma.supplier.update({
    where: { id },
    data: {
      ...(b.name !== undefined ? { name: String(b.name).trim() } : {}),
      ...(b.contact !== undefined || b.contactName !== undefined
        ? { contact: String(b.contact ?? b.contactName ?? '').trim() || null }
        : {}),
      ...(b.email !== undefined ? { email: b.email ? String(b.email).trim() : null } : {}),
      ...(b.phone !== undefined ? { phone: b.phone ? String(b.phone).trim() : null } : {}),
      ...(b.address !== undefined ? { address: b.address ? String(b.address).trim() : null } : {}),
      ...(b.rating !== undefined ? { rating: Number(b.rating) } : {}),
    },
  });
  await writeAudit(req, 'UPDATE', 'Supplier', id, existing, updated);
  return ok(res, updated);
});

router.delete('/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const poCount = await prisma.purchaseOrder.count({ where: { supplierId: id } });
  if (poCount > 0) {
    return fail(res, `Cannot delete supplier with ${poCount} linked purchase order(s).`, 409);
  }
  await prisma.supplier.delete({ where: { id } });
  await writeAudit(req, 'DELETE', 'Supplier', id);
  return ok(res, { deleted: true });
});

router.get('/pos', async (_req, res) => {
  const pos = await prisma.purchaseOrder.findMany({
    orderBy: { orderedAt: 'desc' },
    include: { supplier: true, items: { include: { medicine: true } } },
  });
  const metaMap = await readPoMetaMap(pos.map((p) => p.id));
  const enriched = pos.map((po) => {
    const computedTotal = po.items.reduce((s, it) => s + Number(it.quantity) * Number(it.unitCost), 0);
    const meta = metaMap.get(po.id) ?? {};
    const defaultExpected = new Date(new Date(po.orderedAt).getTime() + 7 * 86400000).toISOString();
    return {
      ...po,
      totalCost: computedTotal > 0 ? Number(computedTotal.toFixed(2)) : Number(po.totalCost),
      expectedDate: meta.expectedDate ?? defaultExpected,
      notes: meta.notes ?? null,
    };
  });
  return ok(res, enriched);
});

router.post('/pos', async (req: AuthRequest, res) => {
  const { supplierId, items, expectedDate, notes } = req.body ?? {};
  if (!supplierId || !Array.isArray(items) || items.length === 0) {
    return fail(res, 'Supplier and at least one line item are required', 400);
  }
  const cleanItems = items
    .map((it: any) => ({
      medicineId: String(it.medicineId),
      quantity: Math.max(1, Number(it.quantity ?? 1)),
      unitCost: Math.max(0, Number(it.unitCost ?? 0)),
    }))
    .filter((it: any) => Boolean(it.medicineId));
  if (cleanItems.length === 0) return fail(res, 'Valid line items are required', 400);

  const totalCost = Number(cleanItems.reduce((s: number, it: any) => s + it.quantity * it.unitCost, 0).toFixed(2));
  const suppliedPo = req.body?.poNumber ? String(req.body.poNumber).trim().toUpperCase() : '';
  if (suppliedPo) {
    const existingPos = await prisma.purchaseOrder.findMany({ select: { id: true, poNumber: true } });
    const dupPo = existingPos.find((p) => normalizeText(p.poNumber) === normalizeText(suppliedPo));
    if (dupPo) {
      return sendDuplicate(res, `Purchase Order number "${dupPo.poNumber}" already exists.`, {
        entity: 'PurchaseOrder', field: 'poNumber', existingId: dupPo.id, existingCode: dupPo.poNumber, existingLabel: dupPo.poNumber, matchReasons: ['PO Number'],
      });
    }
  }
  const poNumber = suppliedPo || (await nextCode('PO'));

  const created = await prisma.purchaseOrder.create({
    data: {
      poNumber,
      supplierId: String(supplierId),
      status: 'DRAFT',
      totalCost,
      items: { create: cleanItems },
    },
    include: { supplier: true, items: { include: { medicine: true } } },
  });
  await savePoMeta(created.id, {
    expectedDate: expectedDate || new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
    notes: notes ? String(notes) : undefined,
  });
  await writeAudit(req, 'CREATE', 'PurchaseOrder', created.id, null, created);
  return ok(res, created, 201);
});

router.patch('/pos/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const existing = await prisma.purchaseOrder.findUnique({ where: { id }, include: { items: true } });
  if (!existing) return fail(res, 'Purchase order not found', 404);
  if (existing.status === 'RECEIVED' || existing.status === 'CANCELLED') {
    return fail(res, `Cannot edit a ${existing.status.toLowerCase()} purchase order`, 409);
  }
  const { supplierId, items, expectedDate, notes } = req.body ?? {};
  const updated = await prisma.$transaction(async (tx) => {
    let totalCost = existing.totalCost;
    if (Array.isArray(items) && items.length > 0) {
      await tx.purchaseOrderItem.deleteMany({ where: { purchaseOrderId: id } });
      const cleanItems = items.map((it: any) => ({
        purchaseOrderId: id,
        medicineId: String(it.medicineId),
        quantity: Math.max(1, Number(it.quantity ?? 1)),
        unitCost: Math.max(0, Number(it.unitCost ?? 0)),
      }));
      await tx.purchaseOrderItem.createMany({ data: cleanItems });
      totalCost = Number(cleanItems.reduce((s: number, it: any) => s + it.quantity * it.unitCost, 0).toFixed(2));
    }
    return tx.purchaseOrder.update({
      where: { id },
      data: {
        ...(supplierId ? { supplierId: String(supplierId) } : {}),
        totalCost,
      },
      include: { supplier: true, items: { include: { medicine: true } } },
    });
  });
  if (expectedDate !== undefined || notes !== undefined) {
    const prev = (await readPoMetaMap([id])).get(id) ?? {};
    await savePoMeta(id, {
      expectedDate: expectedDate !== undefined ? expectedDate : prev.expectedDate,
      notes: notes !== undefined ? notes : prev.notes,
    });
  }
  await writeAudit(req, 'UPDATE', 'PurchaseOrder', id, existing, updated);
  return ok(res, updated);
});

router.patch('/pos/:id/approve', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const existing = await prisma.purchaseOrder.findUnique({ where: { id } });
  if (!existing) return fail(res, 'Purchase order not found', 404);
  if (existing.status !== 'DRAFT') {
    return fail(res, `Only DRAFT purchase orders can be approved (current: ${existing.status})`, 409);
  }
  const updated = await prisma.purchaseOrder.update({ where: { id }, data: { status: 'APPROVED' } });
  await writeAudit(req, 'UPDATE', 'PurchaseOrder', id, existing, updated);
  return ok(res, updated);
});

router.patch('/pos/:id/cancel', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const existing = await prisma.purchaseOrder.findUnique({ where: { id } });
  if (!existing) return fail(res, 'Purchase order not found', 404);
  if (existing.status === 'RECEIVED') {
    return fail(res, 'Cannot cancel a purchase order that has already been received', 409);
  }
  const updated = await prisma.purchaseOrder.update({ where: { id }, data: { status: 'CANCELLED' } });
  await writeAudit(req, 'UPDATE', 'PurchaseOrder', id, existing, updated);
  return ok(res, updated);
});

router.patch('/pos/:id/receive', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const existing = await prisma.purchaseOrder.findUnique({ where: { id }, include: { items: true } });
  if (!existing) return fail(res, 'Purchase order not found', 404);
  if (existing.status !== 'APPROVED') {
    return fail(res, `Purchase order must be APPROVED before receiving (current: ${existing.status})`, 409);
  }
  const updated = await prisma.$transaction(async (tx) => {
    for (const it of existing.items) {
      const batchNumber = `${existing.poNumber}-${it.medicineId.slice(-4).toUpperCase()}`;
      await tx.medicineBatch.upsert({
        where: { medicineId_batchNumber: { medicineId: it.medicineId, batchNumber } },
        update: { quantity: { increment: it.quantity }, costPrice: it.unitCost },
        create: {
          medicineId: it.medicineId,
          batchNumber,
          quantity: it.quantity,
          costPrice: it.unitCost,
          expiryDate: new Date(Date.now() + 365 * 86400000),
        },
      });
      await tx.stockMovement.create({
        data: {
          medicineId: it.medicineId,
          type: 'IN',
          quantity: it.quantity,
          reference: existing.poNumber,
          notes: `Received from PO ${existing.poNumber}`,
        },
      });
    }
    return tx.purchaseOrder.update({ where: { id }, data: { status: 'RECEIVED', receivedAt: new Date() } });
  });
  await writeAudit(req, 'UPDATE', 'PurchaseOrder', id, existing, updated);
  return ok(res, updated);
});

router.get('/pos/:id/pdf', async (req, res) => {
  const id = String(req.params.id);
  const po = await prisma.purchaseOrder.findUnique({
    where: { id },
    include: { supplier: true, items: { include: { medicine: true } } },
  });
  if (!po) return fail(res, 'Purchase order not found', 404);
  const meta = (await readPoMetaMap([id])).get(id) ?? {};
  streamHospitalPdf(res, `po-${po.poNumber}`, `Purchase Order (${po.poNumber})`, (doc) => {
    doc.text(`Supplier: ${po.supplier.name}`);
    doc.text(`Contact: ${po.supplier.contact ?? 'N/A'} | ${po.supplier.phone ?? ''} | ${po.supplier.email ?? ''}`);
    if (po.supplier.address) doc.text(`Address: ${po.supplier.address}`);
    doc.text(`Status: ${po.status}`);
    doc.text(`Ordered: ${po.orderedAt.toISOString().slice(0, 10)} | Expected Delivery: ${meta.expectedDate ? String(meta.expectedDate).slice(0, 10) : 'TBD'}`);
    doc.moveDown().font('Helvetica-Bold').text('Line Items:');
    doc.font('Helvetica');
    let total = 0;
    po.items.forEach((it, idx) => {
      const lineTotal = it.quantity * it.unitCost;
      total += lineTotal;
      doc.text(`${idx + 1}. ${it.medicine.name} (${it.medicine.code}) — Qty: ${it.quantity} x BDT ${it.unitCost.toFixed(2)} = BDT ${lineTotal.toFixed(2)}`);
    });
    doc.moveDown().font('Helvetica-Bold').text(`Total Cost: BDT ${total.toFixed(2)}`);
    if (meta.notes) doc.moveDown().font('Helvetica').text(`Notes: ${meta.notes}`);
  });
});

export default router;
