import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok, fail } from '../utils/response';
import { nextCode } from '../utils/codeGenerator';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { writeAudit } from '../middleware/audit.middleware';
import { emitEvent } from '../services/socket.service';
import { streamHospitalPdf } from '../services/pdf.service';
import { sendDuplicate } from '../utils/duplicateCheck';

const router = Router();
router.use(authenticate);

router.get('/', async (_req, res) => {
  const [items, employees] = await Promise.all([
    prisma.admission.findMany({
      orderBy: { admittedAt: 'desc' },
      include: {
        patient: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            patientCode: true,
            phone: true,
            nationalId: true,
            guardianName: true,
            guardianRelation: true,
            guardianPhone: true,
            guardianNid: true,
            guardianAddress: true,
          },
        },
        bed: { include: { ward: { select: { id: true, name: true, dailyRate: true } } } },
        transfers: { orderBy: { transferredAt: 'desc' }, take: 5 },
      },
    }),
    prisma.employee.findMany({
      select: { id: true, firstName: true, lastName: true, specialization: true, designation: true },
    }),
  ]);

  const empMap = new Map(employees.map((e) => [e.id, e]));
  const enriched = items.map((a) => {
    const endMs = a.dischargedAt ? new Date(a.dischargedAt).getTime() : Date.now();
    const losDays = Math.max(1, Math.ceil((endMs - new Date(a.admittedAt).getTime()) / 86400000));
    const dailyRate = Number(a.bed?.dailyRate ?? a.bed?.ward?.dailyRate ?? 150);
    const accruedCharges = losDays * dailyRate;
    return {
      ...a,
      admittingDoctor: a.admittingDocId ? empMap.get(a.admittingDocId) ?? null : null,
      losDays,
      dailyRate,
      accruedCharges,
    };
  });
  return ok(res, enriched);
});

router.post('/', async (req: AuthRequest, res) => {
  const { patientId, bedId, diagnosis, admittingDocId, admittedAt } = req.body;
  if (!patientId) return fail(res, 'Patient is required for admission', 400);

  const activeAdm = await prisma.admission.findFirst({
    where: { patientId: String(patientId), status: 'ADMITTED' },
    include: {
      patient: { select: { firstName: true, lastName: true, patientCode: true } },
      bed: { include: { ward: { select: { name: true } } } },
    },
  });
  if (activeAdm) {
    return sendDuplicate(
      res,
      `${activeAdm.patient.firstName} ${activeAdm.patient.lastName} (${activeAdm.patient.patientCode}) already has an active admission (${activeAdm.admissionCode}) in ${activeAdm.bed.ward.name} — Bed ${activeAdm.bed.bedNumber}.`,
      {
        entity: 'Admission',
        existingId: activeAdm.id,
        existingCode: activeAdm.admissionCode,
        existingLabel: `${activeAdm.patient.firstName} ${activeAdm.patient.lastName}`,
        matchReasons: ['Active Inpatient Admission'],
      },
    );
  }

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
      data: {
        admissionCode,
        patientId,
        bedId: targetBed.id,
        admittingDocId: admittingDocId || null,
        admittedAt: admittedAt ? new Date(admittedAt) : new Date(),
        diagnosis,
        status: 'ADMITTED',
      },
      include: { patient: true, bed: { include: { ward: true } } },
    });
  });
  emitEvent('bed:updated', { id: targetBed.id, status: 'OCCUPIED' });
  await writeAudit(req, 'CREATE', 'Admission', admission.id, null, admission);
  return ok(res, admission, 201);
});

router.patch('/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const current = await prisma.admission.findUnique({ where: { id }, include: { bed: true } });
  if (!current) return fail(res, 'Admission not found', 404);
  const { diagnosis, admittingDocId, bedId, transferReason } = req.body ?? {};

  const updated = await prisma.$transaction(async (tx) => {
    let nextBedId = current.bedId;
    if (bedId && bedId !== current.bedId && current.status === 'ADMITTED') {
      const targetBed = await tx.bed.findUnique({ where: { id: String(bedId) } });
      if (!targetBed || targetBed.status !== 'AVAILABLE') {
        throw new Error('BED_UNAVAILABLE');
      }
      await tx.bed.update({ where: { id: current.bedId }, data: { status: 'CLEANING' } });
      await tx.bed.update({ where: { id: targetBed.id }, data: { status: 'OCCUPIED' } });
      await tx.bedTransfer.create({
        data: {
          admissionId: current.id,
          fromBedId: current.bedId,
          toBedId: targetBed.id,
          reason: transferReason ? String(transferReason).trim() : 'Bed transfer from Admissions',
        },
      });
      nextBedId = targetBed.id;
    }
    return tx.admission.update({
      where: { id },
      data: {
        bedId: nextBedId,
        ...(diagnosis !== undefined ? { diagnosis: String(diagnosis).trim() } : {}),
        ...(admittingDocId !== undefined ? { admittingDocId: admittingDocId || null } : {}),
      },
      include: { patient: true, bed: { include: { ward: true } } },
    });
  }).catch((e) => {
    if (e?.message === 'BED_UNAVAILABLE') return null;
    throw e;
  });

  if (!updated) return fail(res, 'Selected destination bed is not available', 409);
  if (bedId && bedId !== current.bedId) {
    emitEvent('bed:updated', { id: current.bedId, status: 'CLEANING' });
    emitEvent('bed:updated', { id: bedId, status: 'OCCUPIED' });
  }
  await writeAudit(req, 'UPDATE', 'Admission', id, current, updated);
  return ok(res, updated);
});

router.post('/:id/discharge', async (req: AuthRequest, res) => {
  const existing = await prisma.admission.findUnique({ where: { id: String(req.params.id) }, include: { bed: true } });
  if (!existing || existing.status === 'DISCHARGED') return fail(res, 'Active admission not found', 404);
  const days = Math.max(1, Math.ceil((Date.now() - existing.admittedAt.getTime()) / 86400000));
  const bedCharge = days * existing.bed.dailyRate;
  const taxAmount = Math.round(bedCharge * 0.05 * 100) / 100;
  const invoiceCode = await nextCode('INV');

  const result = await prisma.$transaction(async (tx) => {
    const adm = await tx.admission.update({
      where: { id: existing.id },
      data: {
        status: 'DISCHARGED',
        dischargedAt: new Date(),
        dischargeSummary: String(req.body.dischargeSummary ?? 'Discharged in stable condition.'),
      },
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
        items: {
          create: [
            {
              description: `Inpatient Stay (${days} day(s) @ BDT ${existing.bed.dailyRate}/day)`,
              category: 'BED',
              quantity: days,
              unitPrice: existing.bed.dailyRate,
              totalPrice: bedCharge,
            },
          ],
        },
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
    where: { id: String(req.params.id) },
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
