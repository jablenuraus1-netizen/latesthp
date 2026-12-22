import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok, fail } from '../utils/response';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { validateBody } from '../middleware/validate.middleware';
import { writeAudit } from '../middleware/audit.middleware';
import { streamHospitalPdf } from '../services/pdf.service';
import { prescriptionSchema } from '../validators/phase1.validators';

const router = Router();
router.use(authenticate);

const KNOWN_INTERACTIONS: Array<[string, string, string]> = [
  ['aspirin', 'warfarin', 'Major: Increased bleeding risk (Aspirin + Warfarin)'],
  ['acetylsalicylic acid', 'warfarin', 'Major: Increased bleeding risk (Aspirin + Warfarin)'],
  ['ibuprofen', 'aspirin', 'Moderate: Reduced cardioprotection & GI bleeding risk (Ibuprofen + Aspirin)'],
  ['ibuprofen', 'warfarin', 'Major: Severe GI bleeding risk (Ibuprofen + Warfarin)'],
  ['paracetamol', 'warfarin', 'Moderate: Monitor INR closely with prolonged use (Paracetamol + Warfarin)'],
  ['acetaminophen', 'warfarin', 'Moderate: Monitor INR closely with prolonged use (Paracetamol + Warfarin)'],
  ['naproxen', 'warfarin', 'Major: Increased bleeding risk (Naproxen + Warfarin)'],
  ['diclofenac', 'warfarin', 'Major: Increased bleeding risk (Diclofenac + Warfarin)'],
  ['naproxen', 'aspirin', 'Moderate: Increased GI bleeding risk (Naproxen + Aspirin)'],
  ['diclofenac', 'aspirin', 'Moderate: Increased GI bleeding risk (Diclofenac + Aspirin)'],
  ['clopidogrel', 'omeprazole', 'Moderate: Reduced antiplatelet efficacy (Clopidogrel + Omeprazole)'],
  ['clopidogrel', 'warfarin', 'Major: High bleeding risk (Clopidogrel + Warfarin)'],
  ['clopidogrel', 'aspirin', 'Moderate: Dual antiplatelet bleeding risk (Clopidogrel + Aspirin)'],
  ['atorvastatin', 'clarithromycin', 'Major: Increased myopathy/rhabdomyolysis risk (Atorvastatin + Clarithromycin)'],
  ['simvastatin', 'amlodipine', 'Moderate: Limit Simvastatin to 20mg daily (Simvastatin + Amlodipine)'],
  ['amoxicillin', 'methotrexate', 'Major: Increased methotrexate toxicity (Amoxicillin + Methotrexate)'],
  ['spironolactone', 'lisinopril', 'Moderate: Monitor potassium for hyperkalemia (Spironolactone + Lisinopril)'],
  ['spironolactone', 'losartan', 'Moderate: Monitor potassium for hyperkalemia (Spironolactone + Losartan)'],
  ['sertraline', 'ibuprofen', 'Moderate: Increased GI bleeding risk (Sertraline + Ibuprofen)'],
  ['escitalopram', 'aspirin', 'Moderate: Increased GI bleeding risk (Escitalopram + Aspirin)'],
];

function detectInteractionsByName(names: string[], dbMeds: { name: string; genericName: string; interactions: string | null }[] = []): string[] {
  const normalized = names.map((n) => n.trim().toLowerCase()).filter(Boolean);
  const warnings = new Set<string>();

  // Match known clinical pairs (even with partial strength/brand suffixes)
  for (const [a, b, msg] of KNOWN_INTERACTIONS) {
    const hasA = normalized.some((n) => n.includes(a));
    const hasB = normalized.some((n) => n.includes(b));
    if (hasA && hasB) warnings.add(msg);
  }

  // Also check DB-defined interaction metadata
  for (let i = 0; i < dbMeds.length; i++) {
    const interacts = (dbMeds[i].interactions ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
    for (let j = i + 1; j < dbMeds.length; j++) {
      if (interacts.includes(dbMeds[j].genericName.toLowerCase()) || interacts.includes(dbMeds[j].name.toLowerCase())) {
        warnings.add(`Potential interaction between ${dbMeds[i].name} and ${dbMeds[j].name}`);
      }
    }
  }

  return Array.from(warnings);
}

router.get('/medicines', async (req, res) => {
  const q = String(req.query.q ?? '').trim();
  const meds = await prisma.medicine.findMany({
    where: {
      deletedAt: null,
      ...(q ? { OR: [{ name: { contains: q } }, { genericName: { contains: q } }] } : {}),
    },
    take: 60,
    orderBy: { name: 'asc' },
  });
  return ok(res, meds);
});

router.get('/', async (req, res) => {
  const search = String(req.query.search ?? '').trim();
  const status = String(req.query.status ?? '').trim();
  const items = await prisma.prescription.findMany({
    where: {
      deletedAt: null,
      ...(status ? { status } : {}),
      ...(search
        ? {
            OR: [
              { patient: { OR: [{ firstName: { contains: search } }, { lastName: { contains: search } }, { patientCode: { contains: search } }] } },
              { doctor: { OR: [{ firstName: { contains: search } }, { lastName: { contains: search } }] } },
              { items: { some: { medicineName: { contains: search } } } },
            ],
          }
        : {}),
    },
    take: 150,
    orderBy: { createdAt: 'desc' },
    include: {
      patient: { select: { id: true, firstName: true, lastName: true, patientCode: true } },
      doctor: { select: { id: true, firstName: true, lastName: true } },
      items: true,
    },
  });
  const allMeds = await prisma.medicine.findMany({ select: { name: true, genericName: true, interactions: true } });
  const enriched = items.map((rx) => {
    const rxNames = rx.items.map((it) => it.medicineName);
    const matchedMeds = allMeds.filter((m) => rxNames.some((n) => n.toLowerCase().includes(m.name.toLowerCase())));
    return {
      ...rx,
      interactionWarnings: detectInteractionsByName(rxNames, matchedMeds),
    };
  });
  return ok(res, enriched);
});

router.post('/check-interactions', async (req, res) => {
  const names = (req.body.medicines ?? []) as string[];
  const allMeds = await prisma.medicine.findMany({ select: { name: true, genericName: true, interactions: true } });
  const matched = allMeds.filter((m) =>
    names.some((n) => n.toLowerCase().includes(m.name.toLowerCase()) || n.toLowerCase().includes(m.genericName.toLowerCase())),
  );
  return ok(res, { warnings: detectInteractionsByName(names, matched) });
});

router.post('/', validateBody(prescriptionSchema), async (req: AuthRequest, res) => {
  const { patientId, doctorId, medicalRecordId, notes, items } = req.body;
  const created = await prisma.prescription.create({
    data: {
      patientId, doctorId, medicalRecordId: medicalRecordId || null, notes, status: 'ACTIVE',
      items: { create: items },
    },
    include: { items: true },
  });
  await writeAudit(req, 'CREATE', 'Prescription', created.id, null, created);
  return ok(res, created, 201);
});

router.patch('/:id', async (req: AuthRequest, res) => {
  const existing = await prisma.prescription.findUnique({ where: { id: String(req.params.id) }, include: { items: true } });
  if (!existing) return fail(res, 'Prescription not found', 404);
  const { notes, items, status } = req.body ?? {};
  const updated = await prisma.$transaction(async (tx) => {
    if (Array.isArray(items) && items.length > 0) {
      await tx.prescriptionItem.deleteMany({ where: { prescriptionId: existing.id } });
      await tx.prescriptionItem.createMany({
        data: items.map((it: any) => ({
          prescriptionId: existing.id,
          medicineId: it.medicineId || null,
          medicineName: String(it.medicineName),
          dosage: String(it.dosage),
          frequency: String(it.frequency),
          duration: String(it.duration),
          route: String(it.route || 'ORAL'),
          quantity: Number(it.quantity) || 1,
          instructions: it.instructions || null,
        })),
      });
    }
    return tx.prescription.update({
      where: { id: existing.id },
      data: {
        ...(notes !== undefined ? { notes: notes ? String(notes) : null } : {}),
        ...(status ? { status: String(status) } : {}),
      },
      include: { items: true },
    });
  });
  await writeAudit(req, 'UPDATE', 'Prescription', updated.id, existing, updated);
  return ok(res, updated);
});

router.patch('/:id/dispense', async (req: AuthRequest, res) => {
  const existing = await prisma.prescription.findUnique({ where: { id: String(req.params.id) } });
  if (!existing) return fail(res, 'Prescription not found', 404);
  if (existing.status === 'DISPENSED') return fail(res, 'Already dispensed', 409);
  if (existing.status === 'CANCELLED') return fail(res, 'Cannot dispense a cancelled prescription', 409);
  const updated = await prisma.prescription.update({
    where: { id: String(req.params.id) },
    data: { status: 'DISPENSED', dispensedAt: new Date(), dispensedBy: req.user!.userId },
  });
  await writeAudit(req, 'UPDATE', 'Prescription', updated.id, existing, updated);
  return ok(res, updated);
});

router.patch('/:id/cancel', async (req: AuthRequest, res) => {
  const existing = await prisma.prescription.findUnique({ where: { id: String(req.params.id) } });
  if (!existing) return fail(res, 'Prescription not found', 404);
  const updated = await prisma.prescription.update({
    where: { id: String(req.params.id) },
    data: { status: 'CANCELLED', notes: req.body?.reason ? `${existing.notes ? existing.notes + ' | ' : ''}Cancelled: ${req.body.reason}` : existing.notes },
  });
  await writeAudit(req, 'UPDATE', 'Prescription', updated.id, existing, updated);
  return ok(res, updated);
});

router.post('/:id/refill', async (req: AuthRequest, res) => {
  const existing = await prisma.prescription.findUnique({
    where: { id: String(req.params.id) },
    include: { items: true },
  });
  if (!existing) return fail(res, 'Prescription not found', 404);
  const refilled = await prisma.prescription.create({
    data: {
      patientId: existing.patientId,
      doctorId: existing.doctorId,
      medicalRecordId: existing.medicalRecordId,
      status: 'ACTIVE',
      notes: `Refill of prescription dated ${existing.createdAt.toISOString().slice(0, 10)}${existing.notes ? ` — ${existing.notes}` : ''}`,
      items: {
        create: existing.items.map((it) => ({
          medicineId: it.medicineId,
          medicineName: it.medicineName,
          dosage: it.dosage,
          frequency: it.frequency,
          duration: it.duration,
          route: it.route,
          quantity: it.quantity,
          instructions: it.instructions,
        })),
      },
    },
    include: { items: true },
  });
  await writeAudit(req, 'CREATE', 'Prescription', refilled.id, null, { refillOf: existing.id });
  return ok(res, refilled, 201);
});

router.get('/:id/pdf', async (req, res) => {
  const rx = await prisma.prescription.findUnique({
    where: { id: String(req.params.id) },
    include: { patient: true, doctor: true, items: true },
  });
  if (!rx) return fail(res, 'Prescription not found', 404);
  streamHospitalPdf(res, `rx-${rx.patient.patientCode}`, 'Medical Prescription (Rx)', (doc) => {
    doc.text(`Patient: ${rx.patient.firstName} ${rx.patient.lastName} (${rx.patient.patientCode})`);
    doc.text(`Prescribing Physician: Dr. ${rx.doctor.firstName} ${rx.doctor.lastName}`);
    doc.text(`Status: ${rx.status}`);
    doc.moveDown();
    rx.items.forEach((item, idx) => {
      doc.text(`${idx + 1}. ${item.medicineName} — ${item.dosage} | ${item.frequency} | ${item.duration} | Qty: ${item.quantity} (${item.route})`);
    });
    if (rx.notes) {
      doc.moveDown().text(`Notes: ${rx.notes}`);
    }
  });
});

export default router;
