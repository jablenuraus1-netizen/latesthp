import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok, fail } from '../utils/response';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { validateBody } from '../middleware/validate.middleware';
import { writeAudit } from '../middleware/audit.middleware';
import { streamHospitalPdf } from '../services/pdf.service';
import { emrSchema } from '../validators/phase1.validators';

const ICD10_CATALOG = [
  { code: 'I10', label: 'Essential (primary) hypertension' },
  { code: 'E11', label: 'Type 2 diabetes mellitus' },
  { code: 'J06.9', label: 'Acute upper respiratory infection' },
  { code: 'M54.5', label: 'Low back pain' },
  { code: 'K21.9', label: 'Gastro-esophageal reflux disease' },
  { code: 'J45.909', label: 'Unspecified asthma, uncomplicated' },
  { code: 'R50.9', label: 'Fever, unspecified' },
  { code: 'R07.9', label: 'Chest pain, unspecified' },
];

const router = Router();
router.use(authenticate);

router.get('/icd10', (req, res) => {
  const q = String(req.query.q ?? '').toLowerCase();
  return ok(res, ICD10_CATALOG.filter((c) => c.code.toLowerCase().includes(q) || c.label.toLowerCase().includes(q)));
});

router.get('/', async (req, res) => {
  const patientId = req.query.patientId ? String(req.query.patientId) : undefined;
  const items = await prisma.medicalRecord.findMany({
    where: { deletedAt: null, ...(patientId ? { patientId } : {}) },
    orderBy: { visitDate: 'desc' },
    take: 100,
    include: {
      patient: { select: { firstName: true, lastName: true, patientCode: true } },
      doctor: { select: { firstName: true, lastName: true, designation: true } },
    },
  });
  return ok(res, items);
});

router.post('/', validateBody(emrSchema), async (req: AuthRequest, res) => {
  const created = await prisma.medicalRecord.create({
    data: { ...req.body, followUpDate: req.body.followUpDate ? new Date(req.body.followUpDate) : null },
  });
  await writeAudit(req, 'CREATE', 'MedicalRecord', created.id, null, created);
  return ok(res, created, 201);
});

router.get('/:id/pdf', async (req, res) => {
  const mr = await prisma.medicalRecord.findUnique({
    where: { id: String(req.params.id) },
    include: { patient: true, doctor: true },
  });
  if (!mr) return fail(res, 'Medical record not found', 404);
  streamHospitalPdf(res, `emr-${mr.patient.patientCode}`, 'Clinical Consultation Note (SOAP)', (doc) => {
    doc.text(`Patient: ${mr.patient.firstName} ${mr.patient.lastName} (${mr.patient.patientCode})`);
    doc.text(`Attending Doctor: Dr. ${mr.doctor.firstName} ${mr.doctor.lastName}`);
    doc.text(`ICD-10: ${mr.icd10Code ?? 'N/A'} — ${mr.icd10Label ?? ''}`);
    doc.moveDown();
    doc.font('Helvetica-Bold').text('Subjective:').font('Helvetica').text(mr.subjective).moveDown(0.5);
    doc.font('Helvetica-Bold').text('Objective:').font('Helvetica').text(mr.objective).moveDown(0.5);
    doc.font('Helvetica-Bold').text('Assessment:').font('Helvetica').text(mr.assessment).moveDown(0.5);
    doc.font('Helvetica-Bold').text('Plan:').font('Helvetica').text(mr.plan);
  });
});

export default router;
