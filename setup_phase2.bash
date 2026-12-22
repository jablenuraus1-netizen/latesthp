#!/usr/bin/env bash
set -euo pipefail

# Hospital Management System (hospital-hms) — Phase 2 Patch Script
# Adds Modules 13–25: Wards/Beds, Admissions, Emergency Kanban, Ambulance,
# Surgery/OT, LIS (Lab), RIS/PACS (Radiology), Pharmacy (FEFO), Inventory,
# Suppliers & POs, Billing/Invoicing, Payments/Cash, Insurance & Claims.

PROJECT_DIR="${1:-hospital-hms}"
if [ ! -d "${PROJECT_DIR}" ]; then
  echo "Error: Directory '${PROJECT_DIR}' not found. Run setup-phase1.sh first."
  exit 1
fi
cd "${PROJECT_DIR}"
echo "==> Applying Phase 2 (Modules 13–25) to ./${PROJECT_DIR}"

mkdir -p \
  client/src/pages/wards \
  client/src/pages/admissions \
  client/src/pages/emergency \
  client/src/pages/ambulances \
  client/src/pages/surgery \
  client/src/pages/lab \
  client/src/pages/radiology \
  client/src/pages/pharmacy \
  client/src/pages/inventory \
  client/src/pages/suppliers \
  client/src/pages/billing \
  client/src/pages/payments \
  client/src/pages/insurance

# ─────────────────────────────────────────────────────────────────────────────
# 1. SERVER ROUTES FOR MODULES 13–25
# ─────────────────────────────────────────────────────────────────────────────
cat << 'EOF' > server/src/routes/wards.routes.ts
import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok, fail } from '../utils/response';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { writeAudit } from '../middleware/audit.middleware';
import { emitEvent } from '../services/socket.service';

const router = Router();
router.use(authenticate);

router.get('/', async (_req, res) => {
  const wards = await prisma.ward.findMany({
    include: { beds: { orderBy: { bedNumber: 'asc' } } },
    orderBy: { name: 'asc' },
  });
  return ok(res, wards);
});

router.post('/', async (req: AuthRequest, res) => {
  const { name, wardType, floor, capacity, dailyRate } = req.body;
  const ward = await prisma.ward.create({
    data: { name, wardType: wardType ?? 'GENERAL', floor: floor ?? '1st', capacity: Number(capacity ?? 10), dailyRate: Number(dailyRate ?? 150) },
  });
  await writeAudit(req, 'CREATE', 'Ward', ward.id, null, ward);
  return ok(res, ward, 201);
});

router.patch('/beds/:id/status', async (req: AuthRequest, res) => {
  const status = String(req.body.status ?? '');
  if (!['AVAILABLE', 'OCCUPIED', 'CLEANING', 'MAINTENANCE', 'RESERVED'].includes(status)) {
    return fail(res, 'Invalid bed status', 400);
  }
  const bed = await prisma.bed.update({ where: { id: req.params.id }, data: { status } });
  emitEvent('bed:updated', bed);
  await writeAudit(req, 'UPDATE', 'Bed', bed.id, null, bed);
  return ok(res, bed);
});

export default router;
EOF

cat << 'EOF' > server/src/routes/admissions.routes.ts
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

router.get('/', async (_req, res) => {
  const items = await prisma.admission.findMany({
    orderBy: { admittedAt: 'desc' },
    include: {
      patient: { select: { id: true, firstName: true, lastName: true, patientCode: true } },
      bed: { include: { ward: { select: { name: true } } } },
    },
  });
  return ok(res, items);
});

router.post('/', async (req: AuthRequest, res) => {
  const { patientId, bedId, diagnosis } = req.body;
  const targetBed = bedId
    ? await prisma.bed.findUnique({ where: { id: bedId } })
    : await prisma.bed.findFirst({ where: { status: 'AVAILABLE' } });
  if (!targetBed || targetBed.status !== 'AVAILABLE') {
    return fail(res, 'No available bed found for admission', 409);
  }
  const admissionCode = await nextCode('ADM');
  const admission = await prisma.$transaction(async (tx) => {
    await tx.bed.update({ where: { id: targetBed.id }, data: { status: 'OCCUPIED' } });
    return tx.admission.create({
      data: { admissionCode, patientId, bedId: targetBed.id, diagnosis, status: 'ADMITTED' },
      include: { patient: true, bed: { include: { ward: true } } },
    });
  });
  emitEvent('bed:updated', { id: targetBed.id, status: 'OCCUPIED' });
  await writeAudit(req, 'CREATE', 'Admission', admission.id, null, admission);
  return ok(res, admission, 201);
});

router.post('/:id/discharge', async (req: AuthRequest, res) => {
  const existing = await prisma.admission.findUnique({ where: { id: req.params.id }, include: { bed: true } });
  if (!existing || existing.status === 'DISCHARGED') return fail(res, 'Active admission not found', 404);
  const days = Math.max(1, Math.ceil((Date.now() - existing.admittedAt.getTime()) / 86400000));
  const bedCharge = days * existing.bed.dailyRate;
  const taxAmount = Math.round(bedCharge * 0.05 * 100) / 100;
  const invoiceCode = await nextCode('INV');

  const result = await prisma.$transaction(async (tx) => {
    const adm = await tx.admission.update({
      where: { id: existing.id },
      data: { status: 'DISCHARGED', dischargedAt: new Date(), dischargeSummary: String(req.body.dischargeSummary ?? 'Discharged in stable condition.') },
    });
    await tx.bed.update({ where: { id: existing.bedId }, data: { status: 'CLEANING' } });
    const inv = await tx.invoice.create({
      data: {
        invoiceCode,
        patientId: existing.patientId,
        subtotal: bedCharge,
        taxAmount,
        totalAmount: bedCharge + taxAmount,
        status: 'UNPAID',
        items: { create: [{ description: `Inpatient Stay (${days} day(s) @ $${existing.bed.dailyRate}/day)`, category: 'BED', quantity: days, unitPrice: existing.bed.dailyRate, totalPrice: bedCharge }] },
      },
    });
    return { admission: adm, invoice: inv };
  });
  emitEvent('bed:updated', { id: existing.bedId, status: 'CLEANING' });
  await writeAudit(req, 'UPDATE', 'Admission', existing.id, existing, result.admission);
  return ok(res, result);
});

router.get('/:id/discharge-pdf', async (req, res) => {
  const adm = await prisma.admission.findUnique({
    where: { id: req.params.id },
    include: { patient: true, bed: { include: { ward: true } } },
  });
  if (!adm) return fail(res, 'Admission not found', 404);
  streamHospitalPdf(res, `discharge-${adm.admissionCode}`, 'Hospital Discharge Summary', (doc) => {
    doc.text(`Admission Code: ${adm.admissionCode}`);
    doc.text(`Patient: ${adm.patient.firstName} ${adm.patient.lastName} (${adm.patient.patientCode})`);
    doc.text(`Ward / Bed: ${adm.bed.ward.name} — ${adm.bed.bedNumber}`);
    doc.text(`Admitted: ${adm.admittedAt.toISOString().slice(0, 10)}`);
    doc.text(`Discharged: ${adm.dischargedAt ? adm.dischargedAt.toISOString().slice(0, 10) : 'Active'}`);
    doc.moveDown().font('Helvetica-Bold').text('Diagnosis:').font('Helvetica').text(adm.diagnosis ?? 'N/A');
    doc.moveDown().font('Helvetica-Bold').text('Summary & Instructions:').font('Helvetica').text(adm.dischargeSummary ?? 'Pending final summary.');
  });
});

export default router;
EOF

cat << 'EOF' > server/src/routes/emergency.routes.ts
import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok } from '../utils/response';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { writeAudit } from '../middleware/audit.middleware';
import { emitEvent } from '../services/socket.service';

const router = Router();
router.use(authenticate);

router.get('/', async (_req, res) => {
  const items = await prisma.emergencyCase.findMany({ orderBy: { arrivedAt: 'desc' }, take: 100 });
  return ok(res, items);
});

router.post('/', async (req: AuthRequest, res) => {
  const created = await prisma.emergencyCase.create({
    data: {
      patientName: String(req.body.patientName),
      triageLevel: String(req.body.triageLevel ?? 'YELLOW'),
      chiefComplaint: String(req.body.chiefComplaint),
      status: 'WAITING',
    },
  });
  emitEvent('emergency:updated', created);
  await writeAudit(req, 'CREATE', 'EmergencyCase', created.id, null, created);
  return ok(res, created, 201);
});

router.patch('/:id/status', async (req: AuthRequest, res) => {
  const updated = await prisma.emergencyCase.update({
    where: { id: req.params.id },
    data: { status: String(req.body.status), disposition: req.body.disposition },
  });
  emitEvent('emergency:updated', updated);
  await writeAudit(req, 'UPDATE', 'EmergencyCase', updated.id, null, updated);
  return ok(res, updated);
});

export default router;
EOF

cat << 'EOF' > server/src/routes/ambulances.routes.ts
import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok } from '../utils/response';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { writeAudit } from '../middleware/audit.middleware';

const router = Router();
router.use(authenticate);

router.get('/', async (_req, res) => ok(res, await prisma.ambulance.findMany({ orderBy: { plateNumber: 'asc' } })));

router.post('/', async (req: AuthRequest, res) => {
  const created = await prisma.ambulance.create({
    data: {
      plateNumber: String(req.body.plateNumber),
      vehicleType: String(req.body.vehicleType ?? 'ALS'),
      driverName: req.body.driverName,
      status: 'AVAILABLE',
    },
  });
  await writeAudit(req, 'CREATE', 'Ambulance', created.id, null, created);
  return ok(res, created, 201);
});

router.patch('/:id/status', async (req: AuthRequest, res) => {
  const updated = await prisma.ambulance.update({ where: { id: req.params.id }, data: { status: String(req.body.status) } });
  await writeAudit(req, 'UPDATE', 'Ambulance', updated.id, null, updated);
  return ok(res, updated);
});

export default router;
EOF

cat << 'EOF' > server/src/routes/surgery.routes.ts
import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok } from '../utils/response';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { writeAudit } from '../middleware/audit.middleware';

const router = Router();
router.use(authenticate);

router.get('/theaters', async (_req, res) => ok(res, await prisma.operatingTheater.findMany({ orderBy: { name: 'asc' } })));

router.get('/', async (_req, res) => {
  const items = await prisma.surgery.findMany({
    orderBy: { scheduledAt: 'desc' },
    include: {
      patient: { select: { firstName: true, lastName: true, patientCode: true } },
      theater: { select: { name: true, specialty: true } },
    },
  });
  return ok(res, items);
});

router.post('/', async (req: AuthRequest, res) => {
  const created = await prisma.surgery.create({
    data: {
      patientId: String(req.body.patientId),
      theaterId: String(req.body.theaterId),
      procedureName: String(req.body.procedureName),
      scheduledAt: new Date(req.body.scheduledAt),
      durationMin: Number(req.body.durationMin ?? 90),
    },
  });
  await writeAudit(req, 'CREATE', 'Surgery', created.id, null, created);
  return ok(res, created, 201);
});

router.patch('/:id/status', async (req: AuthRequest, res) => {
  const updated = await prisma.surgery.update({ where: { id: req.params.id }, data: { status: String(req.body.status) } });
  await writeAudit(req, 'UPDATE', 'Surgery', updated.id, null, updated);
  return ok(res, updated);
});

export default router;
EOF

cat << 'EOF' > server/src/routes/lab.routes.ts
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
  const items = await prisma.labOrder.findMany({
    orderBy: { orderedAt: 'desc' },
    include: {
      patient: { select: { firstName: true, lastName: true, patientCode: true } },
      items: { include: { labTest: true } },
    },
  });
  return ok(res, items);
});

router.post('/orders', async (req: AuthRequest, res) => {
  const orderCode = await nextCode('LAB');
  const testIds = (req.body.testIds ?? []) as string[];
  const created = await prisma.labOrder.create({
    data: {
      orderCode,
      patientId: String(req.body.patientId),
      priority: String(req.body.priority ?? 'ROUTINE'),
      status: 'ORDERED',
      items: { create: testIds.map((labTestId) => ({ labTestId })) },
    },
    include: { items: { include: { labTest: true } } },
  });
  await writeAudit(req, 'CREATE', 'LabOrder', created.id, null, created);
  return ok(res, created, 201);
});

router.patch('/orders/:id/result', async (req: AuthRequest, res) => {
  const { itemId, result, isAbnormal } = req.body;
  await prisma.labOrderItem.update({
    where: { id: itemId },
    data: { result: String(result), isAbnormal: Boolean(isAbnormal) },
  });
  const order = await prisma.labOrder.update({
    where: { id: req.params.id },
    data: { status: 'COMPLETED', verifiedAt: new Date() },
  });
  emitEvent('lab:result_ready', order);
  await writeAudit(req, 'UPDATE', 'LabOrder', order.id, null, order);
  return ok(res, order);
});

router.get('/orders/:id/pdf', async (req, res) => {
  const o = await prisma.labOrder.findUnique({
    where: { id: req.params.id },
    include: { patient: true, items: { include: { labTest: true } } },
  });
  if (!o) return fail(res, 'Lab order not found', 404);
  streamHospitalPdf(res, `lab-${o.orderCode}`, `Laboratory Report (${o.orderCode})`, (doc) => {
    doc.text(`Patient: ${o.patient.firstName} ${o.patient.lastName} (${o.patient.patientCode})`);
    doc.text(`Priority: ${o.priority} | Status: ${o.status}`);
    doc.moveDown();
    o.items.forEach((it) => {
      doc.text(`${it.labTest.name}: ${it.result ?? 'Pending'} ${it.labTest.unit ?? ''} (Ref: ${it.labTest.normalRange ?? 'N/A'}) ${it.isAbnormal ? '[ABNORMAL]' : ''}`);
    });
  });
});

export default router;
EOF

cat << 'EOF' > server/src/routes/radiology.routes.ts
import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok } from '../utils/response';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { writeAudit } from '../middleware/audit.middleware';

const router = Router();
router.use(authenticate);

router.get('/', async (_req, res) => {
  const items = await prisma.radiologyOrder.findMany({
    orderBy: { createdAt: 'desc' },
    include: { patient: { select: { firstName: true, lastName: true, patientCode: true } } },
  });
  return ok(res, items);
});

router.post('/', async (req: AuthRequest, res) => {
  const created = await prisma.radiologyOrder.create({
    data: {
      patientId: String(req.body.patientId),
      modality: String(req.body.modality ?? 'XRAY'),
      studyName: String(req.body.studyName),
      price: Number(req.body.price ?? 85),
    },
  });
  await writeAudit(req, 'CREATE', 'RadiologyOrder', created.id, null, created);
  return ok(res, created, 201);
});

router.patch('/:id/report', async (req: AuthRequest, res) => {
  const updated = await prisma.radiologyOrder.update({
    where: { id: req.params.id },
    data: { reportText: String(req.body.reportText), status: 'REPORTED', radiologist: req.user?.email },
  });
  await writeAudit(req, 'UPDATE', 'RadiologyOrder', updated.id, null, updated);
  return ok(res, updated);
});

export default router;
EOF

cat << 'EOF' > server/src/routes/pharmacy.routes.ts
import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok } from '../utils/response';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { writeAudit } from '../middleware/audit.middleware';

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

router.get('/movements', async (_req, res) => {
  const rows = await prisma.stockMovement.findMany({
    take: 100,
    orderBy: { createdAt: 'desc' },
    include: { medicine: { select: { name: true, code: true } } },
  });
  return ok(res, rows);
});

router.post('/batches', async (req: AuthRequest, res) => {
  const { medicineId, batchNumber, quantity, costPrice, expiryDate } = req.body;
  const batch = await prisma.medicineBatch.create({
    data: { medicineId, batchNumber, quantity: Number(quantity), costPrice: Number(costPrice), expiryDate: new Date(expiryDate) },
  });
  await prisma.stockMovement.create({
    data: { medicineId, type: 'IN', quantity: Number(quantity), reference: batchNumber, notes: 'Batch stock received' },
  });
  await writeAudit(req, 'CREATE', 'MedicineBatch', batch.id, null, batch);
  return ok(res, batch, 201);
});

export default router;
EOF

cat << 'EOF' > server/src/routes/inventory.routes.ts
import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok } from '../utils/response';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { writeAudit } from '../middleware/audit.middleware';

const router = Router();
router.use(authenticate);

router.get('/low-stock', async (_req, res) => {
  const meds = await prisma.medicine.findMany({ include: { batches: true } });
  const flagged = meds
    .map((m) => ({
      id: m.id,
      code: m.code,
      name: m.name,
      reorderLevel: m.reorderLevel,
      totalQty: m.batches.reduce((sum, b) => sum + b.quantity, 0),
    }))
    .filter((m) => m.totalQty <= m.reorderLevel);
  return ok(res, flagged);
});

router.post('/adjust', async (req: AuthRequest, res) => {
  const { medicineId, quantity, notes } = req.body;
  const mv = await prisma.stockMovement.create({
    data: { medicineId, type: 'ADJUSTMENT', quantity: Number(quantity), notes: String(notes ?? 'Manual adjustment') },
  });
  await writeAudit(req, 'CREATE', 'StockMovement', mv.id, null, mv);
  return ok(res, mv, 201);
});

export default router;
EOF

cat << 'EOF' > server/src/routes/suppliers.routes.ts
import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok } from '../utils/response';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { writeAudit } from '../middleware/audit.middleware';

const router = Router();
router.use(authenticate);

router.get('/', async (_req, res) => ok(res, await prisma.supplier.findMany({ orderBy: { name: 'asc' } })));

router.post('/', async (req: AuthRequest, res) => {
  const s = await prisma.supplier.create({ data: req.body });
  await writeAudit(req, 'CREATE', 'Supplier', s.id, null, s);
  return ok(res, s, 201);
});

router.get('/pos', async (_req, res) => {
  const pos = await prisma.purchaseOrder.findMany({
    orderBy: { orderedAt: 'desc' },
    include: { supplier: true, items: { include: { medicine: true } } },
  });
  return ok(res, pos);
});

router.patch('/pos/:id/receive', async (req: AuthRequest, res) => {
  const updated = await prisma.purchaseOrder.update({
    where: { id: req.params.id },
    data: { status: 'RECEIVED', receivedAt: new Date() },
  });
  await writeAudit(req, 'UPDATE', 'PurchaseOrder', updated.id, null, updated);
  return ok(res, updated);
});

export default router;
EOF

cat << 'EOF' > server/src/routes/billing.routes.ts
import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok, fail } from '../utils/response';
import { nextCode } from '../utils/codeGenerator';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { writeAudit } from '../middleware/audit.middleware';
import { streamHospitalPdf } from '../services/pdf.service';
import { sendSpreadsheet } from '../services/export.service';

const router = Router();
router.use(authenticate);

router.get('/invoices', async (_req, res) => {
  const items = await prisma.invoice.findMany({
    orderBy: { createdAt: 'desc' },
    include: {
      patient: { select: { firstName: true, lastName: true, patientCode: true } },
      items: true,
      payments: true,
    },
  });
  return ok(res, items);
});

router.post('/invoices', async (req: AuthRequest, res) => {
  const { patientId, items, discount = 0 } = req.body as {
    patientId: string;
    discount?: number;
    items: { description: string; category: string; quantity: number; unitPrice: number }[];
  };
  const subtotal = items.reduce((s, it) => s + Number(it.quantity) * Number(it.unitPrice), 0);
  const taxAmount = Math.round(subtotal * 0.05 * 100) / 100;
  const totalAmount = Math.max(0, subtotal + taxAmount - Number(discount));
  const invoiceCode = await nextCode('INV');

  const inv = await prisma.invoice.create({
    data: {
      invoiceCode,
      patientId,
      subtotal,
      taxAmount,
      discount: Number(discount),
      totalAmount,
      status: 'UNPAID',
      items: {
        create: items.map((it) => ({
          description: it.description,
          category: it.category,
          quantity: Number(it.quantity),
          unitPrice: Number(it.unitPrice),
          totalPrice: Number(it.quantity) * Number(it.unitPrice),
        })),
      },
    },
    include: { items: true },
  });
  await writeAudit(req, 'CREATE', 'Invoice', inv.id, null, inv);
  return ok(res, inv, 201);
});

router.get('/invoices/:id/pdf', async (req, res) => {
  const inv = await prisma.invoice.findUnique({ where: { id: req.params.id }, include: { patient: true, items: true } });
  if (!inv) return fail(res, 'Invoice not found', 404);
  streamHospitalPdf(res, `invoice-${inv.invoiceCode}`, `Tax Invoice (${inv.invoiceCode})`, (doc) => {
    doc.text(`Patient: ${inv.patient.firstName} ${inv.patient.lastName} (${inv.patient.patientCode})`);
    doc.text(`Status: ${inv.status}`);
    doc.moveDown();
    inv.items.forEach((it) => doc.text(`${it.description} (${it.category}) — ${it.quantity} x $${it.unitPrice.toFixed(2)} = $${it.totalPrice.toFixed(2)}`));
    doc.moveDown();
    doc.text(`Subtotal: $${inv.subtotal.toFixed(2)}`);
    doc.text(`Tax (5%): $${inv.taxAmount.toFixed(2)}`);
    doc.text(`Discount: -$${inv.discount.toFixed(2)}`);
    doc.font('Helvetica-Bold').fontSize(12).text(`Total: $${inv.totalAmount.toFixed(2)} | Paid: $${inv.paidAmount.toFixed(2)}`);
  });
});

router.get('/export/csv', async (_req, res) => {
  const rows = await prisma.invoice.findMany({ include: { patient: true } });
  sendSpreadsheet(
    res,
    rows.map((i) => ({
      Code: i.invoiceCode,
      Patient: `${i.patient.firstName} ${i.patient.lastName}`,
      Total: i.totalAmount,
      Paid: i.paidAmount,
      Status: i.status,
    })),
    'invoices-export',
  );
});

export default router;
EOF

cat << 'EOF' > server/src/routes/payments.routes.ts
import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok, fail } from '../utils/response';
import { nextCode } from '../utils/codeGenerator';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { writeAudit } from '../middleware/audit.middleware';
import { emitEvent } from '../services/socket.service';

const router = Router();
router.use(authenticate);

router.get('/', async (_req, res) => {
  const rows = await prisma.payment.findMany({
    orderBy: { paidAt: 'desc' },
    include: {
      patient: { select: { firstName: true, lastName: true, patientCode: true } },
      invoice: { select: { invoiceCode: true, totalAmount: true } },
    },
  });
  return ok(res, rows);
});

router.post('/', async (req: AuthRequest, res) => {
  const { invoiceId, amount, method = 'CASH', reference } = req.body;
  const inv = await prisma.invoice.findUnique({ where: { id: invoiceId } });
  if (!inv) return fail(res, 'Invoice not found', 404);
  const amt = Number(amount);
  const paymentCode = await nextCode('PAY');

  const result = await prisma.$transaction(async (tx) => {
    const payment = await tx.payment.create({
      data: { paymentCode, invoiceId, patientId: inv.patientId, amount: amt, method, reference, receivedBy: req.user?.email },
    });
    const newPaid = inv.paidAmount + amt;
    const status = newPaid >= inv.totalAmount ? 'PAID' : 'PARTIAL';
    const updatedInv = await tx.invoice.update({ where: { id: invoiceId }, data: { paidAmount: newPaid, status } });
    return { payment, invoice: updatedInv };
  });
  emitEvent('payment:received', result.payment);
  await writeAudit(req, 'CREATE', 'Payment', result.payment.id, null, result.payment);
  return ok(res, result, 201);
});

router.post('/:id/refund', async (req: AuthRequest, res) => {
  const { amount, reason } = req.body;
  const refund = await prisma.refund.create({
    data: { paymentId: req.params.id, amount: Number(amount), reason: String(reason ?? 'Refund requested') },
  });
  await writeAudit(req, 'CREATE', 'Refund', refund.id, null, refund);
  return ok(res, refund, 201);
});

export default router;
EOF

cat << 'EOF' > server/src/routes/insurance.routes.ts
import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok } from '../utils/response';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { writeAudit } from '../middleware/audit.middleware';

const router = Router();
router.use(authenticate);

router.get('/providers', async (_req, res) => ok(res, await prisma.insuranceProvider.findMany({ orderBy: { name: 'asc' } })));

router.get('/claims', async (_req, res) => {
  const claims = await prisma.insuranceClaim.findMany({
    orderBy: { submittedAt: 'desc' },
    include: { provider: true, invoice: { include: { patient: true } } },
  });
  return ok(res, claims);
});

router.post('/claims', async (req: AuthRequest, res) => {
  const claim = await prisma.insuranceClaim.create({
    data: {
      invoiceId: String(req.body.invoiceId),
      providerId: String(req.body.providerId),
      claimNumber: `CLM-${Date.now().toString().slice(-6)}`,
      claimedAmount: Number(req.body.claimedAmount),
      status: 'SUBMITTED',
    },
  });
  await writeAudit(req, 'CREATE', 'InsuranceClaim', claim.id, null, claim);
  return ok(res, claim, 201);
});

router.patch('/claims/:id/status', async (req: AuthRequest, res) => {
  const updated = await prisma.insuranceClaim.update({
    where: { id: req.params.id },
    data: { status: String(req.body.status), approvedAmount: req.body.approvedAmount ? Number(req.body.approvedAmount) : undefined },
  });
  await writeAudit(req, 'UPDATE', 'InsuranceClaim', updated.id, null, updated);
  return ok(res, updated);
});

export default router;
EOF

# Update server/src/app.ts with Phase 2 routes
cat << 'EOF' > server/src/app.ts
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import path from 'path';
import fs from 'fs';
import { apiLimiter } from './middleware/rateLimit.middleware';
import { errorHandler } from './middleware/error.middleware';
import authRoutes from './routes/auth.routes';
import dashboardRoutes from './routes/dashboard.routes';
import employeesRoutes from './routes/employees.routes';
import departmentsRoutes from './routes/departments.routes';
import attendanceRoutes from './routes/attendance.routes';
import leavesRoutes from './routes/leaves.routes';
import payrollRoutes from './routes/payroll.routes';
import shiftsRoutes from './routes/shifts.routes';
import patientsRoutes from './routes/patients.routes';
import appointmentsRoutes from './routes/appointments.routes';
import emrRoutes from './routes/emr.routes';
import prescriptionsRoutes from './routes/prescriptions.routes';
import wardsRoutes from './routes/wards.routes';
import admissionsRoutes from './routes/admissions.routes';
import emergencyRoutes from './routes/emergency.routes';
import ambulancesRoutes from './routes/ambulances.routes';
import surgeryRoutes from './routes/surgery.routes';
import labRoutes from './routes/lab.routes';
import radiologyRoutes from './routes/radiology.routes';
import pharmacyRoutes from './routes/pharmacy.routes';
import inventoryRoutes from './routes/inventory.routes';
import suppliersRoutes from './routes/suppliers.routes';
import billingRoutes from './routes/billing.routes';
import paymentsRoutes from './routes/payments.routes';
import insuranceRoutes from './routes/insurance.routes';

const uploadsDir = path.resolve(__dirname, '../../uploads');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

export const app = express();
app.use(helmet());
app.use(cors({ origin: process.env.CLIENT_URL ?? 'http://localhost:5173', credentials: true }));
app.use(express.json({ limit: '5mb' }));
app.use('/uploads', express.static(uploadsDir));
app.use('/api', apiLimiter);

app.get('/api/health', (_req, res) => res.json({ success: true, data: { status: 'ok', phase: 2 } }));

app.use('/api/auth', authRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/employees', employeesRoutes);
app.use('/api/departments', departmentsRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/leaves', leavesRoutes);
app.use('/api/payroll', payrollRoutes);
app.use('/api/shifts', shiftsRoutes);
app.use('/api/patients', patientsRoutes);
app.use('/api/appointments', appointmentsRoutes);
app.use('/api/emr', emrRoutes);
app.use('/api/prescriptions', prescriptionsRoutes);
app.use('/api/wards', wardsRoutes);
app.use('/api/admissions', admissionsRoutes);
app.use('/api/emergency', emergencyRoutes);
app.use('/api/ambulances', ambulancesRoutes);
app.use('/api/surgery', surgeryRoutes);
app.use('/api/lab', labRoutes);
app.use('/api/radiology', radiologyRoutes);
app.use('/api/pharmacy', pharmacyRoutes);
app.use('/api/inventory', inventoryRoutes);
app.use('/api/suppliers', suppliersRoutes);
app.use('/api/billing', billingRoutes);
app.use('/api/payments', paymentsRoutes);
app.use('/api/insurance', insuranceRoutes);

app.use(errorHandler);
EOF

# ─────────────────────────────────────────────────────────────────────────────
# 2. CLIENT PAGES FOR MODULES 13–25
# ─────────────────────────────────────────────────────────────────────────────
cat << 'EOF' > client/src/pages/wards/WardsPage.tsx
import React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Card } from '../../components/ui/Primitives';

interface Bed { id: string; bedNumber: string; status: string; dailyRate: number; }
interface Ward { id: string; name: string; wardType: string; floor: string; beds: Bed[]; }

export function WardsPage() {
  const qc = useQueryClient();
  const { data: wards = [] } = useQuery({ queryKey: ['wards'], queryFn: () => apiFetch<Ward[]>('/wards') });
  const setStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) => apiFetch(`/wards/beds/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['wards'] }); toast.success('Bed status updated'); },
    onError: (e: Error) => toast.error(e.message),
  });

  const colorMap: Record<string, string> = {
    AVAILABLE: 'border-emerald-300 bg-emerald-50 dark:bg-emerald-950/40',
    OCCUPIED: 'border-rose-300 bg-rose-50 dark:bg-rose-950/40',
    CLEANING: 'border-amber-300 bg-amber-50 dark:bg-amber-950/40',
    MAINTENANCE: 'border-slate-300 bg-slate-100 dark:bg-slate-800',
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Ward & Bed Map</h1>
      {wards.map((w) => (
        <Card key={w.id} className="p-5 space-y-4">
          <div className="flex justify-between items-center">
            <div><h2 className="font-semibold">{w.name}</h2><p className="text-xs text-slate-500">{w.wardType} • {w.floor}</p></div>
            <Badge tone="blue">{w.beds.filter((b) => b.status === 'AVAILABLE').length} / {w.beds.length} Free</Badge>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-3">
            {w.beds.map((b) => (
              <button
                key={b.id}
                onClick={() => setStatus.mutate({ id: b.id, status: b.status === 'AVAILABLE' ? 'CLEANING' : b.status === 'CLEANING' ? 'AVAILABLE' : b.status })}
                className={`rounded-lg border p-3 text-left transition ${colorMap[b.status] ?? 'border-slate-200'}`}
              >
                <p className="font-mono font-bold text-sm">{b.bedNumber}</p>
                <p className="text-[11px] font-medium mt-1">{b.status}</p>
                <p className="text-[11px] text-slate-500">${b.dailyRate}/day</p>
              </button>
            ))}
          </div>
        </Card>
      ))}
    </div>
  );
}
EOF

cat << 'EOF' > client/src/pages/admissions/AdmissionsPage.tsx
import React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { apiFetch, downloadAuthedFile } from '../../lib/api';
import { fmtDate } from '../../lib/utils';
import { Badge, Button, Card } from '../../components/ui/Primitives';

interface Adm {
  id: string; admissionCode: string; status: string; admittedAt: string; diagnosis?: string;
  patient: { firstName: string; lastName: string; patientCode: string };
  bed: { bedNumber: string; ward: { name: string } };
}

export function AdmissionsPage() {
  const qc = useQueryClient();
  const { data = [] } = useQuery({ queryKey: ['admissions'], queryFn: () => apiFetch<Adm[]>('/admissions') });
  const discharge = useMutation({
    mutationFn: (id: string) => apiFetch(`/admissions/${id}/discharge`, { method: 'POST', body: JSON.stringify({}) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admissions'] }); qc.invalidateQueries({ queryKey: ['wards'] }); toast.success('Patient discharged & invoice generated'); },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Admissions & Discharges</h1>
      <Card className="p-4 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
            <tr><th className="py-2">Code</th><th>Patient</th><th>Ward / Bed</th><th>Admitted</th><th>Status</th><th>Actions</th></tr>
          </thead>
          <tbody>
            {data.map((a) => (
              <tr key={a.id} className="border-b border-slate-100 dark:border-slate-800/60">
                <td className="py-2.5 font-mono text-xs">{a.admissionCode}</td>
                <td className="font-medium">{a.patient.firstName} {a.patient.lastName}</td>
                <td>{a.bed.ward.name} / {a.bed.bedNumber}</td>
                <td>{fmtDate(a.admittedAt, 'MMM dd, yyyy')}</td>
                <td><Badge tone={a.status === 'ADMITTED' ? 'blue' : 'emerald'}>{a.status}</Badge></td>
                <td className="flex gap-2 py-2">
                  {a.status === 'ADMITTED' && <Button variant="secondary" className="py-1 px-2 text-xs" onClick={() => discharge.mutate(a.id)}>Discharge</Button>}
                  <Button variant="secondary" className="py-1 px-2 text-xs" onClick={() => downloadAuthedFile(`/admissions/${a.id}/discharge-pdf`, `discharge-${a.admissionCode}.pdf`)}>PDF</Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
EOF

cat << 'EOF' > client/src/pages/emergency/EmergencyPage.tsx
import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';

interface ERCase { id: string; patientName: string; triageLevel: string; chiefComplaint: string; status: string; arrivedAt: string; }

export function EmergencyPage() {
  const qc = useQueryClient();
  const [form, setForm] = useState({ patientName: '', triageLevel: 'YELLOW', chiefComplaint: '' });
  const { data = [] } = useQuery({ queryKey: ['emergency'], queryFn: () => apiFetch<ERCase[]>('/emergency') });
  const create = useMutation({
    mutationFn: () => apiFetch('/emergency', { method: 'POST', body: JSON.stringify(form) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['emergency'] }); setForm({ patientName: '', triageLevel: 'YELLOW', chiefComplaint: '' }); toast.success('Emergency case logged'); },
  });
  const advance = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) => apiFetch(`/emergency/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['emergency'] }); toast.success('Case status updated'); },
  });

  const lanes = ['RED', 'ORANGE', 'YELLOW', 'GREEN'];
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Emergency Triage Board</h1>
      <Card className="p-4 grid sm:grid-cols-4 gap-3">
        <Input placeholder="Patient Name" value={form.patientName} onChange={(e) => setForm({ ...form, patientName: e.target.value })} />
        <Select value={form.triageLevel} onChange={(e) => setForm({ ...form, triageLevel: e.target.value })}>
          <option value="RED">RED (Resuscitation)</option><option value="ORANGE">ORANGE (Emergent)</option>
          <option value="YELLOW">YELLOW (Urgent)</option><option value="GREEN">GREEN (Non-Urgent)</option>
        </Select>
        <Input placeholder="Chief Complaint" value={form.chiefComplaint} onChange={(e) => setForm({ ...form, chiefComplaint: e.target.value })} />
        <Button onClick={() => create.mutate()}>+ Log Case</Button>
      </Card>
      <div className="grid md:grid-cols-4 gap-4">
        {lanes.map((lane) => (
          <Card key={lane} className="p-4 space-y-3">
            <div className="flex justify-between items-center">
              <Badge tone={lane === 'RED' ? 'rose' : lane === 'ORANGE' ? 'amber' : lane === 'YELLOW' ? 'blue' : 'emerald'}>{lane}</Badge>
              <span className="text-xs text-slate-500">{data.filter((c) => c.triageLevel === lane).length}</span>
            </div>
            {data.filter((c) => c.triageLevel === lane).map((c) => (
              <div key={c.id} className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 space-y-1.5">
                <p className="font-semibold text-sm">{c.patientName}</p>
                <p className="text-xs text-slate-500">{c.chiefComplaint}</p>
                <div className="flex justify-between items-center pt-1">
                  <span className="text-[11px] font-medium">{c.status}</span>
                  {c.status !== 'DISCHARGED' && (
                    <Button variant="secondary" className="py-0.5 px-2 text-[11px]" onClick={() => advance.mutate({ id: c.id, status: c.status === 'WAITING' ? 'IN_TREATMENT' : 'DISCHARGED' })}>Advance</Button>
                  )}
                </div>
              </div>
            ))}
          </Card>
        ))}
      </div>
    </div>
  );
}
EOF

cat << 'EOF' > client/src/pages/ambulances/AmbulancesPage.tsx
import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';

interface Ambulance { id: string; plateNumber: string; vehicleType: string; driverName?: string; status: string; }

export function AmbulancesPage() {
  const qc = useQueryClient();
  const [form, setForm] = useState({ plateNumber: '', vehicleType: 'ALS', driverName: '' });
  const { data = [] } = useQuery({ queryKey: ['ambulances'], queryFn: () => apiFetch<Ambulance[]>('/ambulances') });
  const add = useMutation({
    mutationFn: () => apiFetch('/ambulances', { method: 'POST', body: JSON.stringify(form) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['ambulances'] }); setForm({ plateNumber: '', vehicleType: 'ALS', driverName: '' }); toast.success('Ambulance added'); },
  });
  const toggle = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) => apiFetch(`/ambulances/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['ambulances'] }),
  });

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Ambulance Fleet</h1>
      <Card className="p-4 grid sm:grid-cols-4 gap-3">
        <Input placeholder="Plate Number" value={form.plateNumber} onChange={(e) => setForm({ ...form, plateNumber: e.target.value })} />
        <Select value={form.vehicleType} onChange={(e) => setForm({ ...form, vehicleType: e.target.value })}>
          <option value="ALS">ALS</option><option value="BLS">BLS</option><option value="NEONATAL">Neonatal</option>
        </Select>
        <Input placeholder="Driver Name" value={form.driverName} onChange={(e) => setForm({ ...form, driverName: e.target.value })} />
        <Button onClick={() => add.mutate()}>Add Vehicle</Button>
      </Card>
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {data.map((a) => (
          <Card key={a.id} className="p-4 space-y-2">
            <div className="flex justify-between"><span className="font-mono font-bold">{a.plateNumber}</span><Badge tone={a.status === 'AVAILABLE' ? 'emerald' : 'amber'}>{a.status}</Badge></div>
            <p className="text-xs text-slate-500">{a.vehicleType} • Driver: {a.driverName ?? 'Unassigned'}</p>
            <Button variant="secondary" className="w-full py-1 text-xs" onClick={() => toggle.mutate({ id: a.id, status: a.status === 'AVAILABLE' ? 'DISPATCHED' : 'AVAILABLE' })}>
              {a.status === 'AVAILABLE' ? 'Dispatch' : 'Mark Available'}
            </Button>
          </Card>
        ))}
      </div>
    </div>
  );
}
EOF

cat << 'EOF' > client/src/pages/surgery/SurgeryPage.tsx
import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../../lib/api';
import { fmtDate } from '../../lib/utils';
import { Badge, Card } from '../../components/ui/Primitives';

interface Surgery { id: string; procedureName: string; scheduledAt: string; status: string; patient: { firstName: string; lastName: string }; theater: { name: string }; }

export function SurgeryPage() {
  const { data = [] } = useQuery({ queryKey: ['surgery'], queryFn: () => apiFetch<Surgery[]>('/surgery') });
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Surgery & Operating Theaters</h1>
      <Card className="p-4 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
            <tr><th className="py-2">Procedure</th><th>Patient</th><th>Theater</th><th>Scheduled</th><th>Status</th></tr>
          </thead>
          <tbody>
            {data.map((s) => (
              <tr key={s.id} className="border-b border-slate-100 dark:border-slate-800/60">
                <td className="py-2.5 font-medium">{s.procedureName}</td>
                <td>{s.patient.firstName} {s.patient.lastName}</td>
                <td>{s.theater.name}</td>
                <td>{fmtDate(s.scheduledAt)}</td>
                <td><Badge tone="blue">{s.status}</Badge></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
EOF

cat << 'EOF' > client/src/pages/lab/LabPage.tsx
import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch, downloadAuthedFile } from '../../lib/api';
import { Badge, Button, Card } from '../../components/ui/Primitives';

interface LabOrder {
  id: string; orderCode: string; priority: string; status: string;
  patient: { firstName: string; lastName: string; patientCode: string };
  items: { id: string; result?: string; isAbnormal: boolean; labTest: { name: string; unit?: string; normalRange?: string } }[];
}

export function LabPage() {
  const { data = [] } = useQuery({ queryKey: ['lab-orders'], queryFn: () => apiFetch<LabOrder[]>('/lab/orders') });
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Laboratory Information System (LIS)</h1>
      <Card className="p-4 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
            <tr><th className="py-2">Order</th><th>Patient</th><th>Tests</th><th>Priority</th><th>Status</th><th>Report</th></tr>
          </thead>
          <tbody>
            {data.map((o) => (
              <tr key={o.id} className="border-b border-slate-100 dark:border-slate-800/60">
                <td className="py-2.5 font-mono text-xs">{o.orderCode}</td>
                <td className="font-medium">{o.patient.firstName} {o.patient.lastName}</td>
                <td>{o.items.map((it) => `${it.labTest.name}: ${it.result ?? 'Pending'}`).join(', ')}</td>
                <td><Badge tone={o.priority === 'STAT' ? 'rose' : 'neutral'}>{o.priority}</Badge></td>
                <td><Badge tone={o.status === 'COMPLETED' ? 'emerald' : 'amber'}>{o.status}</Badge></td>
                <td><Button variant="secondary" className="py-1 px-2 text-xs" onClick={() => downloadAuthedFile(`/lab/orders/${o.id}/pdf`, `lab-${o.orderCode}.pdf`)}>PDF</Button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
EOF

cat << 'EOF' > client/src/pages/radiology/RadiologyPage.tsx
import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../../lib/api';
import { Badge, Card } from '../../components/ui/Primitives';

interface Rad { id: string; modality: string; studyName: string; status: string; price: number; patient: { firstName: string; lastName: string }; }

export function RadiologyPage() {
  const { data = [] } = useQuery({ queryKey: ['radiology'], queryFn: () => apiFetch<Rad[]>('/radiology') });
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Radiology (RIS / PACS)</h1>
      <Card className="p-4 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
            <tr><th className="py-2">Patient</th><th>Modality</th><th>Study</th><th>Status</th></tr>
          </thead>
          <tbody>
            {data.map((r) => (
              <tr key={r.id} className="border-b border-slate-100 dark:border-slate-800/60">
                <td className="py-2.5 font-medium">{r.patient.firstName} {r.patient.lastName}</td>
                <td><Badge tone="blue">{r.modality}</Badge></td>
                <td>{r.studyName}</td>
                <td><Badge tone={r.status === 'REPORTED' ? 'emerald' : 'amber'}>{r.status}</Badge></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
EOF

cat << 'EOF' > client/src/pages/pharmacy/PharmacyPage.tsx
import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../../lib/api';
import { fmtCurrency, fmtDate } from '../../lib/utils';
import { Badge, Card } from '../../components/ui/Primitives';

interface Med { id: string; code: string; name: string; genericName: string; strength: string; unitPrice: number; batches: { id: string; batchNumber: string; quantity: number; expiryDate: string }[]; }

export function PharmacyPage() {
  const { data = [] } = useQuery({ queryKey: ['pharmacy-meds'], queryFn: () => apiFetch<Med[]>('/pharmacy/medicines') });
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Pharmacy Inventory (FEFO)</h1>
      <Card className="p-4 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
            <tr><th className="py-2">Code</th><th>Medicine</th><th>Price</th><th>Stock</th><th>Earliest Expiry</th></tr>
          </thead>
          <tbody>
            {data.map((m) => {
              const total = m.batches.reduce((s, b) => s + b.quantity, 0);
              const earliest = m.batches[0]?.expiryDate;
              return (
                <tr key={m.id} className="border-b border-slate-100 dark:border-slate-800/60">
                  <td className="py-2.5 font-mono text-xs">{m.code}</td>
                  <td className="font-medium">{m.name} <span className="text-xs text-slate-400">({m.strength})</span></td>
                  <td>{fmtCurrency(m.unitPrice)}</td>
                  <td><Badge tone={total < 50 ? 'rose' : 'emerald'}>{total}</Badge></td>
                  <td>{fmtDate(earliest, 'MMM dd, yyyy')}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
EOF

cat << 'EOF' > client/src/pages/inventory/InventoryPage.tsx
import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../../lib/api';
import { Badge, Card } from '../../components/ui/Primitives';

interface LowStock { id: string; code: string; name: string; reorderLevel: number; totalQty: number; }

export function InventoryPage() {
  const { data = [] } = useQuery({ queryKey: ['low-stock'], queryFn: () => apiFetch<LowStock[]>('/inventory/low-stock') });
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Inventory & Reorder Alerts</h1>
      <Card className="p-4">
        {data.length === 0 ? (
          <p className="text-sm text-emerald-600 font-medium">All tracked inventory items are above reorder thresholds.</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
              <tr><th className="py-2">Code</th><th>Item</th><th>Reorder Level</th><th>Current Stock</th></tr>
            </thead>
            <tbody>
              {data.map((i) => (
                <tr key={i.id} className="border-b border-slate-100 dark:border-slate-800/60">
                  <td className="py-2.5 font-mono text-xs">{i.code}</td><td>{i.name}</td><td>{i.reorderLevel}</td>
                  <td><Badge tone="rose">{i.totalQty}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
EOF

cat << 'EOF' > client/src/pages/suppliers/SuppliersPage.tsx
import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../../lib/api';
import { fmtCurrency } from '../../lib/utils';
import { Badge, Card } from '../../components/ui/Primitives';

interface PO { id: string; poNumber: string; status: string; totalCost: number; supplier: { name: string }; }

export function SuppliersPage() {
  const { data = [] } = useQuery({ queryKey: ['pos'], queryFn: () => apiFetch<PO[]>('/suppliers/pos') });
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Suppliers & Purchase Orders</h1>
      <Card className="p-4 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
            <tr><th className="py-2">PO#</th><th>Supplier</th><th>Total</th><th>Status</th></tr>
          </thead>
          <tbody>
            {data.map((po) => (
              <tr key={po.id} className="border-b border-slate-100 dark:border-slate-800/60">
                <td className="py-2.5 font-mono text-xs">{po.poNumber}</td><td>{po.supplier.name}</td>
                <td>{fmtCurrency(po.totalCost)}</td><td><Badge tone="emerald">{po.status}</Badge></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
EOF

cat << 'EOF' > client/src/pages/billing/BillingPage.tsx
import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch, downloadAuthedFile } from '../../lib/api';
import { fmtCurrency } from '../../lib/utils';
import { Badge, Button, Card } from '../../components/ui/Primitives';

interface Inv { id: string; invoiceCode: string; totalAmount: number; paidAmount: number; status: string; patient: { firstName: string; lastName: string; patientCode: string }; }

export function BillingPage() {
  const { data = [] } = useQuery({ queryKey: ['invoices'], queryFn: () => apiFetch<Inv[]>('/billing/invoices') });
  return (
    <div className="space-y-5">
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold">Billing & Invoicing</h1>
        <Button variant="secondary" onClick={() => downloadAuthedFile('/billing/export/csv', 'invoices.csv')}>Export CSV</Button>
      </div>
      <Card className="p-4 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
            <tr><th className="py-2">Invoice</th><th>Patient</th><th>Total</th><th>Paid</th><th>Status</th><th>PDF</th></tr>
          </thead>
          <tbody>
            {data.map((i) => (
              <tr key={i.id} className="border-b border-slate-100 dark:border-slate-800/60">
                <td className="py-2.5 font-mono text-xs">{i.invoiceCode}</td>
                <td className="font-medium">{i.patient.firstName} {i.patient.lastName}</td>
                <td>{fmtCurrency(i.totalAmount)}</td>
                <td>{fmtCurrency(i.paidAmount)}</td>
                <td><Badge tone={i.status === 'PAID' ? 'emerald' : i.status === 'PARTIAL' ? 'amber' : 'rose'}>{i.status}</Badge></td>
                <td><Button variant="secondary" className="py-1 px-2 text-xs" onClick={() => downloadAuthedFile(`/billing/invoices/${i.id}/pdf`, `invoice-${i.invoiceCode}.pdf`)}>PDF</Button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
EOF

cat << 'EOF' > client/src/pages/payments/PaymentsPage.tsx
import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../../lib/api';
import { fmtCurrency, fmtDate } from '../../lib/utils';
import { Badge, Card } from '../../components/ui/Primitives';

interface Pay { id: string; paymentCode: string; amount: number; method: string; paidAt: string; patient: { firstName: string; lastName: string }; invoice: { invoiceCode: string }; }

export function PaymentsPage() {
  const { data = [] } = useQuery({ queryKey: ['payments'], queryFn: () => apiFetch<Pay[]>('/payments') });
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Payments & Cash Management</h1>
      <Card className="p-4 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
            <tr><th className="py-2">Payment#</th><th>Invoice</th><th>Patient</th><th>Amount</th><th>Method</th><th>Date</th></tr>
          </thead>
          <tbody>
            {data.map((p) => (
              <tr key={p.id} className="border-b border-slate-100 dark:border-slate-800/60">
                <td className="py-2.5 font-mono text-xs">{p.paymentCode}</td>
                <td className="font-mono text-xs">{p.invoice.invoiceCode}</td>
                <td>{p.patient.firstName} {p.patient.lastName}</td>
                <td className="font-semibold text-emerald-600">{fmtCurrency(p.amount)}</td>
                <td><Badge tone="blue">{p.method}</Badge></td>
                <td>{fmtDate(p.paidAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
EOF

cat << 'EOF' > client/src/pages/insurance/InsurancePage.tsx
import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../../lib/api';
import { fmtCurrency } from '../../lib/utils';
import { Badge, Card } from '../../components/ui/Primitives';

interface Claim { id: string; claimNumber: string; claimedAmount: number; status: string; provider: { name: string }; invoice: { invoiceCode: string }; }

export function InsurancePage() {
  const { data = [] } = useQuery({ queryKey: ['insurance-claims'], queryFn: () => apiFetch<Claim[]>('/insurance/claims') });
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Insurance & Claims</h1>
      <Card className="p-4 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
            <tr><th className="py-2">Claim#</th><th>Invoice</th><th>Provider</th><th>Claimed</th><th>Status</th></tr>
          </thead>
          <tbody>
            {data.map((c) => (
              <tr key={c.id} className="border-b border-slate-100 dark:border-slate-800/60">
                <td className="py-2.5 font-mono text-xs">{c.claimNumber}</td>
                <td className="font-mono text-xs">{c.invoice.invoiceCode}</td>
                <td>{c.provider.name}</td>
                <td>{fmtCurrency(c.claimedAmount)}</td>
                <td><Badge tone={c.status === 'APPROVED' || c.status === 'PAID' ? 'emerald' : 'amber'}>{c.status}</Badge></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
EOF

# Update Sidebar Nav (Phase 1 + Phase 2)
cat << 'EOF' > client/src/lib/constants.ts
export interface NavItem {
  label: string;
  to: string;
  group: string;
  roles?: string[];
}

export const NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', to: '/', group: 'Core Platform' },
  { label: 'Profile & Security', to: '/profile', group: 'Core Platform' },
  { label: 'Patients', to: '/patients', group: 'Core Clinical' },
  { label: 'Appointments', to: '/appointments', group: 'Core Clinical' },
  { label: 'Medical Records (EMR)', to: '/emr', group: 'Core Clinical' },
  { label: 'Prescriptions', to: '/prescriptions', group: 'Core Clinical' },
  { label: 'Wards & Beds', to: '/wards', group: 'Inpatient & Ops' },
  { label: 'Admissions', to: '/admissions', group: 'Inpatient & Ops' },
  { label: 'Emergency Board', to: '/emergency', group: 'Inpatient & Ops' },
  { label: 'Ambulances', to: '/ambulances', group: 'Inpatient & Ops' },
  { label: 'Surgery / OT', to: '/surgery', group: 'Inpatient & Ops' },
  { label: 'Laboratory (LIS)', to: '/lab', group: 'Diagnostics & Pharmacy' },
  { label: 'Radiology (RIS)', to: '/radiology', group: 'Diagnostics & Pharmacy' },
  { label: 'Pharmacy (FEFO)', to: '/pharmacy', group: 'Diagnostics & Pharmacy' },
  { label: 'Inventory Alerts', to: '/inventory', group: 'Diagnostics & Pharmacy' },
  { label: 'Suppliers & POs', to: '/suppliers', group: 'Diagnostics & Pharmacy' },
  { label: 'Billing & Invoices', to: '/billing', group: 'Billing & Finance' },
  { label: 'Payments & Cash', to: '/payments', group: 'Billing & Finance' },
  { label: 'Insurance Claims', to: '/insurance', group: 'Billing & Finance' },
  { label: 'Employees', to: '/employees', group: 'Human Resources', roles: ['ADMIN', 'HR'] },
  { label: 'Departments', to: '/departments', group: 'Human Resources', roles: ['ADMIN', 'HR'] },
  { label: 'Attendance', to: '/attendance', group: 'Human Resources' },
  { label: 'Leave Requests', to: '/leaves', group: 'Human Resources' },
  { label: 'Payroll', to: '/payroll', group: 'Human Resources', roles: ['ADMIN', 'HR', 'ACCOUNTANT'] },
  { label: 'Shift Roster', to: '/shifts', group: 'Human Resources' },
];
EOF

# Update App.tsx Router (Phase 1 + Phase 2)
cat << 'EOF' > client/src/App.tsx
import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { useAuthStore } from './store/auth.store';
import { AppLayout } from './components/layout/AppLayout';
import { ErrorBoundary } from './components/ui/Primitives';
import { LoginPage } from './pages/auth/LoginPage';
import { RegisterPage } from './pages/auth/RegisterPage';
import { ProfilePage } from './pages/auth/ProfilePage';
import { DashboardPage } from './pages/dashboard/DashboardPage';
import { EmployeesPage } from './pages/employees/EmployeesPage';
import { DepartmentsPage } from './pages/departments/DepartmentsPage';
import { AttendancePage } from './pages/attendance/AttendancePage';
import { LeavesPage } from './pages/leaves/LeavesPage';
import { PayrollPage } from './pages/payroll/PayrollPage';
import { ShiftsPage } from './pages/shifts/ShiftsPage';
import { PatientsPage } from './pages/patients/PatientsPage';
import { AppointmentsPage } from './pages/appointments/AppointmentsPage';
import { EmrPage } from './pages/emr/EmrPage';
import { PrescriptionsPage } from './pages/prescriptions/PrescriptionsPage';
import { WardsPage } from './pages/wards/WardsPage';
import { AdmissionsPage } from './pages/admissions/AdmissionsPage';
import { EmergencyPage } from './pages/emergency/EmergencyPage';
import { AmbulancesPage } from './pages/ambulances/AmbulancesPage';
import { SurgeryPage } from './pages/surgery/SurgeryPage';
import { LabPage } from './pages/lab/LabPage';
import { RadiologyPage } from './pages/radiology/RadiologyPage';
import { PharmacyPage } from './pages/pharmacy/PharmacyPage';
import { InventoryPage } from './pages/inventory/InventoryPage';
import { SuppliersPage } from './pages/suppliers/SuppliersPage';
import { BillingPage } from './pages/billing/BillingPage';
import { PaymentsPage } from './pages/payments/PaymentsPage';
import { InsurancePage } from './pages/insurance/InsurancePage';

function Protected({ children }: { children: React.ReactNode }) {
  const token = useAuthStore((s) => s.accessToken);
  return token ? <>{children}</> : <Navigate to="/login" replace />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route element={<Protected><AppLayout /></Protected>}>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/profile" element={<ProfilePage />} />
            <Route path="/employees" element={<EmployeesPage />} />
            <Route path="/departments" element={<DepartmentsPage />} />
            <Route path="/attendance" element={<AttendancePage />} />
            <Route path="/leaves" element={<LeavesPage />} />
            <Route path="/payroll" element={<PayrollPage />} />
            <Route path="/shifts" element={<ShiftsPage />} />
            <Route path="/patients" element={<PatientsPage />} />
            <Route path="/appointments" element={<AppointmentsPage />} />
            <Route path="/emr" element={<EmrPage />} />
            <Route path="/prescriptions" element={<PrescriptionsPage />} />
            <Route path="/wards" element={<WardsPage />} />
            <Route path="/admissions" element={<AdmissionsPage />} />
            <Route path="/emergency" element={<EmergencyPage />} />
            <Route path="/ambulances" element={<AmbulancesPage />} />
            <Route path="/surgery" element={<SurgeryPage />} />
            <Route path="/lab" element={<LabPage />} />
            <Route path="/radiology" element={<RadiologyPage />} />
            <Route path="/pharmacy" element={<PharmacyPage />} />
            <Route path="/inventory" element={<InventoryPage />} />
            <Route path="/suppliers" element={<SuppliersPage />} />
            <Route path="/billing" element={<BillingPage />} />
            <Route path="/payments" element={<PaymentsPage />} />
            <Route path="/insurance" element={<InsurancePage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
EOF

echo "==> Phase 2 (Modules 13–25) applied cleanly to ./${PROJECT_DIR}!"
echo "==> Restart 'npm run dev' (no new npm dependencies required)."