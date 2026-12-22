import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok, fail } from '../utils/response';
import { nextCode } from '../utils/codeGenerator';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { writeAudit } from '../middleware/audit.middleware';
import { streamHospitalPdf } from '../services/pdf.service';
import { sendSpreadsheet } from '../services/export.service';
import { normalizeText, sendDuplicate } from '../utils/duplicateCheck';

const router = Router();
router.use(authenticate);

interface InvoiceMeta {
  taxRate?: number;
  taxExempt?: boolean;
  discountType?: 'FIXED' | 'PERCENT';
  discountValue?: number;
  issueDate?: string;
  notes?: string;
  payerId?: string;
  payerName?: string;
}

const metaKey = (id: string) => `invoice_meta:${id}`;

async function readMetaMap(ids: string[]): Promise<Map<string, InvoiceMeta>> {
  if (ids.length === 0) return new Map();
  const rows = await prisma.setting.findMany({ where: { key: { in: ids.map(metaKey) } } });
  const map = new Map<string, InvoiceMeta>();
  for (const r of rows) {
    try {
      map.set(r.key.replace('invoice_meta:', ''), JSON.parse(r.value) as InvoiceMeta);
    } catch {
      // ignore invalid JSON
    }
  }
  return map;
}

async function saveMeta(id: string, meta: InvoiceMeta) {
  await prisma.setting.upsert({
    where: { key: metaKey(id) },
    update: { value: JSON.stringify(meta) },
    create: { key: metaKey(id), value: JSON.stringify(meta), group: 'META' },
  });
}

function calcInvoiceTotals(
  items: { quantity: number; unitPrice: number }[],
  taxRate: number,
  taxExempt: boolean,
  discountType: 'FIXED' | 'PERCENT',
  discountValue: number,
) {
  const subtotal = Math.round(items.reduce((s, it) => s + Number(it.quantity) * Number(it.unitPrice), 0) * 100) / 100;
  const rawDiscount = discountType === 'PERCENT' ? subtotal * (Math.max(0, Math.min(100, discountValue)) / 100) : Math.max(0, discountValue);
  const discount = Math.round(Math.min(subtotal, rawDiscount) * 100) / 100;
  const taxableBase = Math.max(0, subtotal - discount);
  const effectiveRate = taxExempt ? 0 : Math.max(0, taxRate);
  const taxAmount = Math.round(taxableBase * (effectiveRate / 100) * 100) / 100;
  const totalAmount = Math.round(Math.max(0, taxableBase + taxAmount) * 100) / 100;
  return { subtotal, discount, taxAmount, totalAmount, effectiveRate };
}

router.get('/invoices', async (_req, res) => {
  const items = await prisma.invoice.findMany({
    orderBy: { createdAt: 'desc' },
    include: {
      patient: { select: { id: true, firstName: true, lastName: true, patientCode: true } },
      items: true,
      payments: { include: { refunds: true } },
      claims: { include: { provider: { select: { id: true, name: true } } } },
    },
  });
  const metaMap = await readMetaMap(items.map((i) => i.id));
  const enriched = items.map((inv) => {
    const meta = metaMap.get(inv.id) ?? {};
    const inferredRate = inv.subtotal > 0 ? Math.round((inv.taxAmount / Math.max(1, inv.subtotal - inv.discount)) * 1000) / 10 : 5;
    const hasPayments = inv.payments.length > 0;
    const grossPaid = hasPayments
      ? Math.round(inv.payments.reduce((s, p) => s + Number(p.amount ?? 0), 0) * 100) / 100
      : Math.round(Number(inv.paidAmount ?? 0) * 100) / 100;
    const refundedAmount = hasPayments
      ? Math.round(
          inv.payments.reduce(
            (s, p) => s + p.refunds.reduce((rs, r) => rs + Number(r.amount ?? 0), 0),
            0,
          ) * 100,
        ) / 100
      : 0;
    const netPaid = Math.max(0, Math.round((grossPaid - refundedAmount) * 100) / 100);
    const reconciledStatus =
      inv.status === 'VOID'
        ? 'VOID'
        : netPaid >= Number(inv.totalAmount) && Number(inv.totalAmount) > 0
          ? 'PAID'
          : netPaid > 0
            ? 'PARTIAL'
            : inv.status === 'OVERDUE'
              ? 'OVERDUE'
              : 'UNPAID';
    const balanceDue =
      reconciledStatus === 'VOID'
        ? 0
        : Math.max(0, Math.round((Number(inv.totalAmount) - netPaid) * 100) / 100);
    return {
      ...inv,
      grossPaid,
      refundedAmount,
      paidAmount: netPaid,
      status: reconciledStatus,
      balanceDue,
      issueDate: meta.issueDate ?? inv.createdAt.toISOString(),
      dueDate: inv.dueDate ? inv.dueDate.toISOString() : new Date(inv.createdAt.getTime() + 30 * 86400000).toISOString(),
      taxRate: meta.taxRate ?? (meta.taxExempt ? 0 : inferredRate),
      taxExempt: Boolean(meta.taxExempt ?? inv.taxAmount === 0),
      discountType: meta.discountType ?? 'FIXED',
      discountValue: meta.discountValue ?? inv.discount,
      notes: meta.notes ?? null,
      payerId: meta.payerId ?? inv.claims?.[0]?.provider?.id ?? null,
      payerName: meta.payerName ?? inv.claims?.[0]?.provider?.name ?? null,
    };
  });
  return ok(res, enriched);
});

router.post('/invoices', async (req: AuthRequest, res) => {
  const {
    patientId,
    items,
    discount = 0,
    discountType = 'FIXED',
    discountValue,
    taxRate = 5,
    taxExempt = false,
    issueDate,
    dueDate,
    notes,
    payerId,
  } = req.body ?? {};

  if (!patientId || !Array.isArray(items) || items.length === 0) {
    return fail(res, 'Patient and at least one line item are required', 400);
  }
  const discType: 'FIXED' | 'PERCENT' = String(discountType).toUpperCase() === 'PERCENT' ? 'PERCENT' : 'FIXED';
  const discVal = discountValue !== undefined ? Number(discountValue) : Number(discount);
  const { subtotal, discount: calcDiscount, taxAmount, totalAmount, effectiveRate } = calcInvoiceTotals(
    items,
    Number(taxRate ?? 5),
    Boolean(taxExempt),
    discType,
    Number.isFinite(discVal) ? discVal : 0,
  );
  const suppliedCode = req.body?.invoiceCode ? String(req.body.invoiceCode).trim().toUpperCase() : '';
  if (suppliedCode) {
    const existingInv = await prisma.invoice.findMany({ select: { id: true, invoiceCode: true } });
    const dupInv = existingInv.find((i) => normalizeText(i.invoiceCode) === normalizeText(suppliedCode));
    if (dupInv) {
      return sendDuplicate(res, `Invoice code "${dupInv.invoiceCode}" already exists.`, {
        entity: 'Invoice', field: 'invoiceCode', existingId: dupInv.id, existingCode: dupInv.invoiceCode, existingLabel: dupInv.invoiceCode, matchReasons: ['Invoice Code'],
      });
    }
  }
  const invoiceCode = suppliedCode || (await nextCode('INV'));
  const createdAt = issueDate ? new Date(String(issueDate)) : new Date();
  const parsedDue = dueDate ? new Date(String(dueDate)) : new Date(createdAt.getTime() + 30 * 86400000);

  // Guard against accidental identical double-submitted invoice for the same patient on the same day
  if (!req.body?.allowDuplicate && totalAmount > 0) {
    const dayStart = new Date(createdAt); dayStart.setHours(0, 0, 0, 0);
    const dayEnd = new Date(createdAt); dayEnd.setHours(23, 59, 59, 999);
    const sameDay = await prisma.invoice.findMany({
      where: {
        patientId: String(patientId),
        status: { not: 'VOID' },
        createdAt: { gte: dayStart, lte: dayEnd },
      },
      include: { items: true, patient: { select: { firstName: true, lastName: true, patientCode: true } } },
    });
    const sig = items.map((it: any) => `${normalizeText(it.description)}:${Number(it.quantity ?? 1)}:${Number(it.unitPrice ?? 0)}`).sort().join('|');
    const dupSame = sameDay.find((inv) => {
      if (Math.abs(inv.totalAmount - totalAmount) > 0.01) return false;
      const eSig = inv.items.map((it) => `${normalizeText(it.description)}:${it.quantity}:${it.unitPrice}`).sort().join('|');
      return eSig === sig;
    });
    if (dupSame) {
      return sendDuplicate(
        res,
        `Identical invoice (${dupSame.invoiceCode}) already exists for ${dupSame.patient.firstName} ${dupSame.patient.lastName} today.`,
        { entity: 'Invoice', existingId: dupSame.id, existingCode: dupSame.invoiceCode, existingLabel: `${dupSame.patient.firstName} ${dupSame.patient.lastName}`, matchReasons: ['Same Patient, Date & Line Items'] },
      );
    }
  }

  let payerName: string | undefined;
  if (payerId) {
    const prov = await prisma.insuranceProvider.findUnique({ where: { id: String(payerId) }, select: { name: true } });
    payerName = prov?.name;
  }

  const inv = await prisma.invoice.create({
    data: {
      invoiceCode,
      patientId: String(patientId),
      subtotal,
      taxAmount,
      discount: calcDiscount,
      totalAmount,
      status: 'UNPAID',
      dueDate: parsedDue,
      createdAt,
      items: {
        create: items.map((it: any) => ({
          description: String(it.description || 'Clinical Service'),
          category: String(it.category || 'CONSULTATION'),
          quantity: Math.max(1, Number(it.quantity ?? 1)),
          unitPrice: Math.max(0, Number(it.unitPrice ?? 0)),
          totalPrice: Math.round(Math.max(1, Number(it.quantity ?? 1)) * Math.max(0, Number(it.unitPrice ?? 0)) * 100) / 100,
        })),
      },
    },
    include: { items: true, patient: { select: { firstName: true, lastName: true, patientCode: true } } },
  });

  await saveMeta(inv.id, {
    taxRate: effectiveRate,
    taxExempt: Boolean(taxExempt),
    discountType: discType,
    discountValue: Number.isFinite(discVal) ? discVal : 0,
    issueDate: createdAt.toISOString(),
    notes: notes ? String(notes).trim() : undefined,
    payerId: payerId ? String(payerId) : undefined,
    payerName,
  });

  await writeAudit(req, 'CREATE', 'Invoice', inv.id, null, inv);
  return ok(res, inv, 201);
});

router.patch('/invoices/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const existing = await prisma.invoice.findUnique({ where: { id }, include: { items: true } });
  if (!existing) return fail(res, 'Invoice not found', 404);
  if (existing.status === 'VOID') return fail(res, 'Voided invoices cannot be edited', 409);

  const b = req.body ?? {};
  const prevMeta = (await readMetaMap([id])).get(id) ?? {};
  const nextItems = Array.isArray(b.items) && b.items.length > 0 ? b.items : existing.items;
  const discType: 'FIXED' | 'PERCENT' =
    b.discountType !== undefined
      ? String(b.discountType).toUpperCase() === 'PERCENT' ? 'PERCENT' : 'FIXED'
      : prevMeta.discountType ?? 'FIXED';
  const discVal =
    b.discountValue !== undefined
      ? Number(b.discountValue)
      : b.discount !== undefined
        ? Number(b.discount)
        : prevMeta.discountValue ?? existing.discount;
  const taxExempt = b.taxExempt !== undefined ? Boolean(b.taxExempt) : Boolean(prevMeta.taxExempt);
  const taxRate = b.taxRate !== undefined ? Number(b.taxRate) : prevMeta.taxRate ?? 5;

  const { subtotal, discount: calcDiscount, taxAmount, totalAmount, effectiveRate } = calcInvoiceTotals(
    nextItems,
    taxRate,
    taxExempt,
    discType,
    Number.isFinite(discVal) ? discVal : 0,
  );

  const nextStatus = existing.paidAmount >= totalAmount && totalAmount > 0 ? 'PAID' : existing.paidAmount > 0 ? 'PARTIAL' : existing.status === 'OVERDUE' ? 'OVERDUE' : 'UNPAID';

  const updated = await prisma.$transaction(async (tx) => {
    if (Array.isArray(b.items) && b.items.length > 0) {
      await tx.invoiceItem.deleteMany({ where: { invoiceId: id } });
      await tx.invoiceItem.createMany({
        data: b.items.map((it: any) => ({
          invoiceId: id,
          description: String(it.description || 'Clinical Service'),
          category: String(it.category || 'CONSULTATION'),
          quantity: Math.max(1, Number(it.quantity ?? 1)),
          unitPrice: Math.max(0, Number(it.unitPrice ?? 0)),
          totalPrice: Math.round(Math.max(1, Number(it.quantity ?? 1)) * Math.max(0, Number(it.unitPrice ?? 0)) * 100) / 100,
        })),
      });
    }
    return tx.invoice.update({
      where: { id },
      data: {
        ...(b.patientId ? { patientId: String(b.patientId) } : {}),
        ...(b.dueDate !== undefined ? { dueDate: b.dueDate ? new Date(String(b.dueDate)) : null } : {}),
        subtotal,
        discount: calcDiscount,
        taxAmount,
        totalAmount,
        status: nextStatus,
      },
      include: { items: true, patient: { select: { firstName: true, lastName: true, patientCode: true } } },
    });
  });

  let payerName = prevMeta.payerName;
  if (b.payerId !== undefined) {
    if (b.payerId) {
      const prov = await prisma.insuranceProvider.findUnique({ where: { id: String(b.payerId) }, select: { name: true } });
      payerName = prov?.name;
    } else {
      payerName = undefined;
    }
  }
  await saveMeta(id, {
    ...prevMeta,
    taxRate: effectiveRate,
    taxExempt,
    discountType: discType,
    discountValue: Number.isFinite(discVal) ? discVal : 0,
    ...(b.issueDate ? { issueDate: new Date(String(b.issueDate)).toISOString() } : {}),
    ...(b.notes !== undefined ? { notes: String(b.notes).trim() || undefined } : {}),
    ...(b.payerId !== undefined ? { payerId: b.payerId ? String(b.payerId) : undefined, payerName } : {}),
  });

  await writeAudit(req, 'UPDATE', 'Invoice', id, existing, updated);
  return ok(res, updated);
});

router.patch('/invoices/:id/void', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const existing = await prisma.invoice.findUnique({ where: { id } });
  if (!existing) return fail(res, 'Invoice not found', 404);
  if (existing.status === 'VOID') return fail(res, 'Invoice is already void', 409);
  const updated = await prisma.invoice.update({ where: { id }, data: { status: 'VOID' } });
  if (req.body?.reason) {
    const prev = (await readMetaMap([id])).get(id) ?? {};
    await saveMeta(id, { ...prev, notes: `${prev.notes ? prev.notes + ' | ' : ''}VOIDED: ${String(req.body.reason)}` });
  }
  await writeAudit(req, 'UPDATE', 'Invoice', id, existing, updated);
  return ok(res, updated);
});

router.get('/invoices/:id/pdf', async (req, res) => {
  const id = String(req.params.id);
  const inv = await prisma.invoice.findUnique({
    where: { id },
    include: { patient: true, items: true, payments: { include: { refunds: true } } },
  });
  if (!inv) return fail(res, 'Invoice not found', 404);
  const meta = (await readMetaMap([id])).get(id) ?? {};
  const hasPayments = inv.payments.length > 0;
  const grossPaid = hasPayments ? inv.payments.reduce((s, p) => s + Number(p.amount), 0) : inv.paidAmount;
  const refunded = hasPayments ? inv.payments.reduce((s, p) => s + p.refunds.reduce((rs, r) => rs + Number(r.amount), 0), 0) : 0;
  const netPaid = Math.max(0, grossPaid - refunded);
  const status =
    inv.status === 'VOID'
      ? 'VOID'
      : netPaid >= inv.totalAmount && inv.totalAmount > 0
        ? 'PAID'
        : netPaid > 0
          ? 'PARTIAL'
          : inv.status;
  const balance = status === 'VOID' ? 0 : Math.max(0, inv.totalAmount - netPaid);
  streamHospitalPdf(res, `invoice-${inv.invoiceCode}`, `Tax Invoice (${inv.invoiceCode})`, (doc) => {
    doc.text(`Patient: ${inv.patient.firstName} ${inv.patient.lastName} (${inv.patient.patientCode})`);
    doc.text(`Status: ${status}`);
    doc.text(`Issue Date: ${(meta.issueDate ?? inv.createdAt.toISOString()).slice(0, 10)}`);
    doc.text(`Due Date: ${(inv.dueDate ? inv.dueDate.toISOString() : new Date(inv.createdAt.getTime() + 30 * 86400000).toISOString()).slice(0, 10)}`);
    if (meta.payerName) doc.text(`Insurance / Payer: ${meta.payerName}`);
    doc.moveDown();
    inv.items.forEach((it) => doc.text(`${it.description} (${it.category}) — ${it.quantity} x BDT ${it.unitPrice.toFixed(2)} = BDT ${it.totalPrice.toFixed(2)}`));
    doc.moveDown();
    doc.text(`Subtotal: BDT ${inv.subtotal.toFixed(2)}`);
    doc.text(`Discount: -BDT ${inv.discount.toFixed(2)}`);
    doc.text(`Tax (${meta.taxExempt ? 'Exempt' : `${meta.taxRate ?? 5}%`}): BDT ${inv.taxAmount.toFixed(2)}`);
    if (refunded > 0) doc.text(`Gross Paid: BDT ${grossPaid.toFixed(2)} | Refunded: -BDT ${refunded.toFixed(2)}`);
    doc.font('Helvetica-Bold').fontSize(12).text(`Total: BDT ${inv.totalAmount.toFixed(2)} | Net Paid: BDT ${netPaid.toFixed(2)} | Balance Due: BDT ${balance.toFixed(2)}`);
    if (meta.notes) doc.moveDown().font('Helvetica').fontSize(10).text(`Notes: ${meta.notes}`);
  });
});

router.get('/export/csv', async (_req, res) => {
  const rows = await prisma.invoice.findMany({
    orderBy: { createdAt: 'desc' },
    include: { patient: true, payments: { include: { refunds: true } } },
  });
  const metaMap = await readMetaMap(rows.map((r) => r.id));
  sendSpreadsheet(
    res,
    rows.map((i) => {
      const meta = metaMap.get(i.id) ?? {};
      const hasPayments = i.payments.length > 0;
      const grossPaid = hasPayments ? i.payments.reduce((s, p) => s + Number(p.amount), 0) : i.paidAmount;
      const refunded = hasPayments ? i.payments.reduce((s, p) => s + p.refunds.reduce((rs, r) => rs + Number(r.amount), 0), 0) : 0;
      const netPaid = Math.max(0, grossPaid - refunded);
      const status =
        i.status === 'VOID'
          ? 'VOID'
          : netPaid >= i.totalAmount && i.totalAmount > 0
            ? 'PAID'
            : netPaid > 0
              ? 'PARTIAL'
              : i.status;
      return {
        Code: i.invoiceCode,
        Patient: `${i.patient.firstName} ${i.patient.lastName}`,
        Payer: meta.payerName ?? 'Self-Pay',
        IssueDate: (meta.issueDate ?? i.createdAt.toISOString()).slice(0, 10),
        DueDate: i.dueDate ? i.dueDate.toISOString().slice(0, 10) : '',
        Subtotal: i.subtotal.toFixed(2),
        Discount: i.discount.toFixed(2),
        Tax: i.taxAmount.toFixed(2),
        Total: i.totalAmount.toFixed(2),
        GrossPaid: grossPaid.toFixed(2),
        Refunded: refunded.toFixed(2),
        NetPaid: netPaid.toFixed(2),
        BalanceDue: (status === 'VOID' ? 0 : Math.max(0, i.totalAmount - netPaid)).toFixed(2),
        Status: status,
      };
    }),
    'invoices-export',
  );
});

export default router;
