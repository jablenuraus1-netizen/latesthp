import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok, fail } from '../utils/response';
import { nextCode } from '../utils/codeGenerator';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { writeAudit } from '../middleware/audit.middleware';
import { emitEvent } from '../services/socket.service';
import { streamHospitalPdf } from '../services/pdf.service';
import { sendSpreadsheet } from '../services/export.service';

const router = Router();
router.use(authenticate);

const metaKey = (id: string) => `payment_meta:${id}`;

async function readMetaMap(ids: string[]): Promise<Map<string, { notes?: string }>> {
  if (ids.length === 0) return new Map();
  const rows = await prisma.setting.findMany({ where: { key: { in: ids.map(metaKey) } } });
  const map = new Map<string, { notes?: string }>();
  for (const r of rows) {
    try {
      map.set(r.key.replace('payment_meta:', ''), JSON.parse(r.value));
    } catch {
      // ignore
    }
  }
  return map;
}

router.get('/', async (_req, res) => {
  const rows = await prisma.payment.findMany({
    orderBy: { paidAt: 'desc' },
    include: {
      patient: { select: { firstName: true, lastName: true, patientCode: true } },
      invoice: { select: { invoiceCode: true, totalAmount: true, paidAmount: true, status: true } },
      refunds: { orderBy: { createdAt: 'desc' } },
    },
  });
  const metaMap = await readMetaMap(rows.map((r) => r.id));
  const enriched = rows.map((p) => {
    const refundedAmount = Math.round(p.refunds.reduce((s, r) => s + Number(r.amount), 0) * 100) / 100;
    const status = refundedAmount >= p.amount ? 'REFUNDED' : refundedAmount > 0 ? 'PARTIAL' : 'PAID';
    return {
      ...p,
      refundedAmount,
      netAmount: Math.max(0, Math.round((p.amount - refundedAmount) * 100) / 100),
      status,
      notes: metaMap.get(p.id)?.notes ?? null,
    };
  });
  return ok(res, enriched);
});

router.post('/', async (req: AuthRequest, res) => {
  const { invoiceId, amount, method = 'CASH', reference, paidAt, notes } = req.body ?? {};
  const inv = await prisma.invoice.findUnique({ where: { id: String(invoiceId) } });
  if (!inv) return fail(res, 'Invoice not found', 404);
  if (inv.status === 'VOID') return fail(res, 'Cannot record payment on a voided invoice', 409);
  const amt = Math.round(Number(amount) * 100) / 100;
  if (!Number.isFinite(amt) || amt <= 0) return fail(res, 'Payment amount must be greater than 0', 400);
  const paymentCode = await nextCode('PAY');

  const result = await prisma.$transaction(async (tx) => {
    const payment = await tx.payment.create({
      data: {
        paymentCode,
        invoiceId: inv.id,
        patientId: inv.patientId,
        amount: amt,
        method: String(method),
        reference: reference ? String(reference).trim() : null,
        receivedBy: req.user?.email ?? 'cashier@hospital.com',
        paidAt: paidAt ? new Date(String(paidAt)) : new Date(),
      },
    });
    const newPaid = Math.round((inv.paidAmount + amt) * 100) / 100;
    const status = newPaid >= inv.totalAmount ? 'PAID' : 'PARTIAL';
    const updatedInv = await tx.invoice.update({ where: { id: inv.id }, data: { paidAmount: newPaid, status } });
    return { payment, invoice: updatedInv };
  });

  if (notes && String(notes).trim()) {
    await prisma.setting.upsert({
      where: { key: metaKey(result.payment.id) },
      update: { value: JSON.stringify({ notes: String(notes).trim() }) },
      create: { key: metaKey(result.payment.id), value: JSON.stringify({ notes: String(notes).trim() }), group: 'META' },
    });
  }

  emitEvent('payment:received', result.payment);
  await writeAudit(req, 'CREATE', 'Payment', result.payment.id, null, result.payment);
  return ok(res, result, 201);
});

router.post('/:id/refund', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const payment = await prisma.payment.findUnique({ where: { id }, include: { refunds: true, invoice: true } });
  if (!payment) return fail(res, 'Payment not found', 404);
  const alreadyRefunded = payment.refunds.reduce((s, r) => s + Number(r.amount), 0);
  const refundable = Math.max(0, Math.round((payment.amount - alreadyRefunded) * 100) / 100);
  const amt = Math.round(Number(req.body.amount) * 100) / 100;
  if (!Number.isFinite(amt) || amt <= 0) return fail(res, 'Refund amount must be positive', 400);
  if (amt > refundable + 0.001) return fail(res, `Refund exceeds refundable balance (৳${refundable.toFixed(2)})`, 409);

  const refund = await prisma.$transaction(async (tx) => {
    const r = await tx.refund.create({
      data: { paymentId: id, amount: amt, reason: String(req.body.reason ?? 'Refund requested').trim() },
    });
    const nextPaid = Math.max(0, Math.round((payment.invoice.paidAmount - amt) * 100) / 100);
    const nextStatus = nextPaid >= payment.invoice.totalAmount ? 'PAID' : nextPaid > 0 ? 'PARTIAL' : 'UNPAID';
    await tx.invoice.update({ where: { id: payment.invoiceId }, data: { paidAmount: nextPaid, status: nextStatus } });
    return r;
  });

  await writeAudit(req, 'CREATE', 'Refund', refund.id, null, refund);
  return ok(res, refund, 201);
});

router.get('/:id/receipt', async (req, res) => {
  const id = String(req.params.id);
  const p = await prisma.payment.findUnique({
    where: { id },
    include: { patient: true, invoice: true, refunds: true },
  });
  if (!p) return fail(res, 'Payment not found', 404);
  const meta = (await readMetaMap([id])).get(id) ?? {};
  const refunded = p.refunds.reduce((s, r) => s + Number(r.amount), 0);
  streamHospitalPdf(res, `receipt-${p.paymentCode}`, `Payment Receipt (${p.paymentCode})`, (doc) => {
    doc.text(`Date: ${p.paidAt.toISOString().slice(0, 16).replace('T', ' ')}`);
    doc.text(`Patient: ${p.patient.firstName} ${p.patient.lastName} (${p.patient.patientCode})`);
    doc.text(`Invoice: ${p.invoice.invoiceCode} (Total: BDT ${p.invoice.totalAmount.toFixed(2)})`);
    doc.text(`Payment Method: ${p.method}`);
    if (p.reference) doc.text(`Reference: ${p.reference}`);
    doc.text(`Received By: ${p.receivedBy ?? 'Cashier Desk'}`);
    doc.moveDown();
    doc.font('Helvetica-Bold').fontSize(12).text(`Amount Paid: BDT ${p.amount.toFixed(2)}`);
    if (refunded > 0) doc.font('Helvetica').fontSize(10).text(`Total Refunded: -BDT ${refunded.toFixed(2)} | Net Kept: BDT ${Math.max(0, p.amount - refunded).toFixed(2)}`);
    if (meta.notes) doc.moveDown().font('Helvetica').fontSize(10).text(`Notes: ${meta.notes}`);
  });
});

router.get('/export/csv', async (_req, res) => {
  const rows = await prisma.payment.findMany({
    orderBy: { paidAt: 'desc' },
    include: { patient: true, invoice: true, refunds: true },
  });
  sendSpreadsheet(
    res,
    rows.map((p) => {
      const refunded = p.refunds.reduce((s, r) => s + Number(r.amount), 0);
      const status = refunded >= p.amount ? 'REFUNDED' : refunded > 0 ? 'PARTIAL' : 'PAID';
      return {
        Receipt: p.paymentCode,
        Invoice: p.invoice.invoiceCode,
        Patient: `${p.patient.firstName} ${p.patient.lastName}`,
        Date: p.paidAt.toISOString().slice(0, 10),
        Method: p.method,
        Amount: p.amount.toFixed(2),
        Refunded: refunded.toFixed(2),
        Net: Math.max(0, p.amount - refunded).toFixed(2),
        Reference: p.reference ?? '',
        Status: status,
      };
    }),
    'payments-export',
  );
});

export default router;
