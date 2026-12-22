import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok, fail } from '../utils/response';
import { nextCode } from '../utils/codeGenerator';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { validateBody } from '../middleware/validate.middleware';
import { writeAudit } from '../middleware/audit.middleware';
import { streamHospitalPdf } from '../services/pdf.service';
import { sendSpreadsheet } from '../services/export.service';
import { patientSchema } from '../validators/phase1.validators';
import { findPatientDuplicates, mapPrismaError, sendDuplicate } from '../utils/duplicateCheck';

const router = Router();
router.use(authenticate);

router.get('/', async (req, res) => {
  const page = Math.max(1, Number(req.query.page ?? 1));
  const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 10)));
  const search = String(req.query.search ?? '').trim();
  const gender = String(req.query.gender ?? '').trim();
  const bloodGroup = String(req.query.bloodGroup ?? '').trim();
  const city = String(req.query.city ?? '').trim();
  const includeArchived = req.query.includeArchived === 'true';
  const sortByRaw = String(req.query.sortBy ?? 'createdAt');
  const sortDir = String(req.query.sortDir ?? 'desc') === 'asc' ? 'asc' : 'desc';
  const ALLOWED_SORT = new Set(['patientCode', 'firstName', 'lastName', 'gender', 'bloodGroup', 'city', 'createdAt']);
  const sortBy = ALLOWED_SORT.has(sortByRaw) ? sortByRaw : 'createdAt';

  const where = {
    ...(includeArchived ? {} : { deletedAt: null }),
    ...(gender ? { gender } : {}),
    ...(bloodGroup ? { bloodGroup } : {}),
    ...(city ? { city } : {}),
    ...(search
      ? {
          OR: [
            { firstName: { contains: search } },
            { lastName: { contains: search } },
            { phone: { contains: search } },
            { email: { contains: search } },
            { nationalId: { contains: search } },
            { patientCode: { contains: search } },
            { guardianName: { contains: search } },
            { guardianPhone: { contains: search } },
            { city: { contains: search } },
          ],
        }
      : {}),
  };
  const [items, total] = await Promise.all([
    prisma.patient.findMany({ where, skip: (page - 1) * limit, take: limit, orderBy: { [sortBy]: sortDir } }),
    prisma.patient.count({ where }),
  ]);
  return ok(res, { items, total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) });
});

router.get('/meta/cities', async (_req, res) => {
  const rows = await prisma.patient.findMany({
    where: { deletedAt: null, city: { not: null } },
    select: { city: true },
    distinct: ['city'],
  });
  return ok(res, rows.map((r) => r.city).filter(Boolean).sort());
});

router.get('/check-duplicate', async (req, res) => {
  const excludeId = req.query.excludeId ? String(req.query.excludeId) : undefined;
  const matches = await findPatientDuplicates(
    {
      firstName: req.query.firstName ? String(req.query.firstName) : undefined,
      lastName: req.query.lastName ? String(req.query.lastName) : undefined,
      phone: req.query.phone ? String(req.query.phone) : undefined,
      email: req.query.email ? String(req.query.email) : undefined,
      nationalId: req.query.nationalId ? String(req.query.nationalId) : undefined,
      dateOfBirth: req.query.dateOfBirth ? String(req.query.dateOfBirth) : undefined,
    },
    excludeId,
  );
  return ok(res, { hasDuplicate: matches.length > 0, matches });
});

router.get('/export/csv', async (_req, res) => {
  const rows = await prisma.patient.findMany({ where: { deletedAt: null }, orderBy: { patientCode: 'asc' } });
  sendSpreadsheet(
    res,
    rows.map((p) => ({
      Code: p.patientCode,
      Name: `${p.firstName} ${p.lastName}`,
      Phone: p.phone,
      Email: p.email ?? '',
      NationalID: p.nationalId ?? '',
      Gender: p.gender,
      BloodGroup: p.bloodGroup ?? '',
      City: p.city ?? '',
      GuardianName: p.guardianName ?? '',
      GuardianRelation: p.guardianRelation ?? '',
      GuardianPhone: p.guardianPhone ?? '',
      GuardianNID: p.guardianNid ?? '',
    })),
    'patients-export',
  );
});

router.get('/:id', async (req: AuthRequest, res) => {
  const patient = await prisma.patient.findUnique({
    where: { id: String(req.params.id) },
    include: {
      allergies: { orderBy: { notedAt: 'desc' } },
      vitals: { take: 20, orderBy: { recordedAt: 'desc' } },
      appointments: { take: 20, orderBy: { scheduledAt: 'desc' }, include: { doctor: { select: { firstName: true, lastName: true } } } },
      medicalRecords: { take: 20, orderBy: { visitDate: 'desc' }, include: { doctor: { select: { firstName: true, lastName: true } } } },
      prescriptions: { take: 20, orderBy: { createdAt: 'desc' }, include: { items: true, doctor: { select: { firstName: true, lastName: true } } } },
      invoices: { take: 20, orderBy: { createdAt: 'desc' } },
      insurances: { include: { provider: true }, orderBy: { createdAt: 'desc' } },
      labOrders: { take: 20, orderBy: { orderedAt: 'desc' }, include: { items: { include: { labTest: true } } } },
      radiologyOrders: { take: 20, orderBy: { createdAt: 'desc' }, include: { studies: true } },
      documents: { take: 30, orderBy: { createdAt: 'desc' } },
      admissions: { take: 15, orderBy: { admittedAt: 'desc' }, include: { bed: { include: { ward: true } } } },
      diagnoses: { take: 20, orderBy: { diagnosedAt: 'desc' } },
    },
  });
  if (!patient || patient.deletedAt) return fail(res, 'Patient not found', 404);
  await writeAudit(req, 'VIEW_PHI', 'Patient', patient.id);
  return ok(res, patient);
});

router.post('/', validateBody(patientSchema), async (req: AuthRequest, res) => {
  const cleanStr = (v: unknown) => {
    const s = String(v ?? '').trim();
    return s || null;
  };
  const payload = {
    ...req.body,
    firstName: String(req.body.firstName).trim(),
    lastName: String(req.body.lastName).trim(),
    phone: String(req.body.phone).trim(),
    email: cleanStr(req.body.email),
    nationalId: cleanStr(req.body.nationalId),
    address: cleanStr(req.body.address),
    city: cleanStr(req.body.city),
    emergencyName: cleanStr(req.body.emergencyName),
    emergencyPhone: cleanStr(req.body.emergencyPhone),
    emergencyRelation: cleanStr(req.body.emergencyRelation),
    guardianName: cleanStr(req.body.guardianName),
    guardianRelation: cleanStr(req.body.guardianRelation),
    guardianPhone: cleanStr(req.body.guardianPhone),
    guardianNid: cleanStr(req.body.guardianNid),
    guardianAddress: cleanStr(req.body.guardianAddress),
    guardianPhotoUrl: cleanStr(req.body.guardianPhotoUrl),
    photoUrl: cleanStr(req.body.photoUrl),
    chronicConditions: cleanStr(req.body.chronicConditions),
    dateOfBirth: new Date(req.body.dateOfBirth),
  };

  const dupes = await findPatientDuplicates(payload);
  if (dupes.length > 0) {
    const first = dupes[0];
    const reasons = first.matchReasons.join(', ');
    return sendDuplicate(
      res,
      `Duplicate patient detected: ${first.name} (${first.patientCode}) already matches on ${reasons}${first.isArchived ? ' [Archived]' : ''}.`,
      {
        entity: 'Patient',
        existingId: first.id,
        existingCode: first.patientCode,
        existingLabel: first.name,
        matchReasons: first.matchReasons,
        matches: dupes.map((d) => ({
          id: d.id,
          code: d.patientCode,
          label: d.name,
          matchReasons: d.matchReasons,
          meta: { phone: d.phone, email: d.email, nationalId: d.nationalId, dateOfBirth: d.dateOfBirth, isArchived: d.isArchived },
        })),
      },
    );
  }

  try {
    const patientCode = await nextCode('PAT');
    const created = await prisma.patient.create({ data: { ...payload, patientCode } });
    await writeAudit(req, 'CREATE', 'Patient', created.id, null, created);
    return ok(res, created, 201);
  } catch (err) {
    const mapped = mapPrismaError(err, 'patient');
    if (mapped) return mapped.isDuplicate ? sendDuplicate(res, mapped.message) : fail(res, mapped.message, mapped.status);
    throw err;
  }
});

router.patch('/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const before = await prisma.patient.findUnique({ where: { id } });
  if (!before) return fail(res, 'Patient not found', 404);
  const cleanOpt = (v: unknown) => {
    if (v === undefined) return undefined;
    const s = String(v ?? '').trim();
    return s || null;
  };
  const data: Record<string, unknown> = { ...req.body };
  for (const key of [
    'email', 'nationalId', 'address', 'city', 'emergencyName', 'emergencyPhone',
    'emergencyRelation', 'guardianName', 'guardianRelation', 'guardianPhone',
    'guardianNid', 'guardianAddress', 'guardianPhotoUrl', 'photoUrl', 'chronicConditions',
  ]) {
    if (key in req.body) data[key] = cleanOpt(req.body[key]);
  }
  if (typeof data.dateOfBirth === 'string' && data.dateOfBirth) {
    data.dateOfBirth = new Date(data.dateOfBirth);
  }

  const merged = {
    firstName: (data.firstName as string | undefined) ?? before.firstName,
    lastName: (data.lastName as string | undefined) ?? before.lastName,
    phone: (data.phone as string | undefined) ?? before.phone,
    email: data.email !== undefined ? (data.email as string | null) : before.email,
    nationalId: data.nationalId !== undefined ? (data.nationalId as string | null) : before.nationalId,
    dateOfBirth: (data.dateOfBirth as Date | undefined) ?? before.dateOfBirth,
  };
  const dupes = await findPatientDuplicates(merged, id);
  if (dupes.length > 0) {
    const first = dupes[0];
    return sendDuplicate(
      res,
      `Duplicate patient detected: ${first.name} (${first.patientCode}) already matches on ${first.matchReasons.join(', ')}.`,
      {
        entity: 'Patient',
        existingId: first.id,
        existingCode: first.patientCode,
        existingLabel: first.name,
        matchReasons: first.matchReasons,
        matches: dupes.map((d) => ({
          id: d.id,
          code: d.patientCode,
          label: d.name,
          matchReasons: d.matchReasons,
        })),
      },
    );
  }

  try {
    const updated = await prisma.patient.update({ where: { id }, data });
    await writeAudit(req, 'UPDATE', 'Patient', updated.id, before, updated);
    return ok(res, updated);
  } catch (err) {
    const mapped = mapPrismaError(err, 'patient');
    if (mapped) return mapped.isDuplicate ? sendDuplicate(res, mapped.message) : fail(res, mapped.message, mapped.status);
    throw err;
  }
});

router.post('/:id/restore', async (req: AuthRequest, res) => {
  const updated = await prisma.patient.update({
    where: { id: String(req.params.id) },
    data: { deletedAt: null, isActive: true },
  });
  await writeAudit(req, 'UPDATE', 'Patient', updated.id, null, { restored: true });
  return ok(res, updated);
});

router.post('/:id/allergies', async (req: AuthRequest, res) => {
  const { allergen, reaction, severity = 'MODERATE' } = req.body ?? {};
  if (!String(allergen ?? '').trim()) return fail(res, 'Allergen is required', 400);
  const created = await prisma.allergy.create({
    data: {
      patientId: String(req.params.id),
      allergen: String(allergen).trim(),
      reaction: reaction ? String(reaction).trim() : null,
      severity: String(severity),
    },
  });
  await writeAudit(req, 'CREATE', 'Allergy', created.id, null, created);
  return ok(res, created, 201);
});

router.patch('/:id/allergies/:allergyId', async (req: AuthRequest, res) => {
  const { allergen, reaction, severity } = req.body ?? {};
  const updated = await prisma.allergy.update({
    where: { id: String(req.params.allergyId) },
    data: {
      ...(allergen !== undefined ? { allergen: String(allergen).trim() } : {}),
      ...(reaction !== undefined ? { reaction: reaction ? String(reaction).trim() : null } : {}),
      ...(severity !== undefined ? { severity: String(severity) } : {}),
    },
  });
  return ok(res, updated);
});

router.delete('/:id/allergies/:allergyId', async (req: AuthRequest, res) => {
  await prisma.allergy.delete({ where: { id: String(req.params.allergyId) } });
  return ok(res, { deleted: true });
});

router.post('/:id/vitals', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  const toNum = (v: unknown) => (v === '' || v === null || v === undefined ? null : Number(v));
  const created = await prisma.vital.create({
    data: {
      patientId: String(req.params.id),
      temperatureC: toNum(b.temperatureC),
      heartRate: toNum(b.heartRate) !== null ? Math.round(Number(b.heartRate)) : null,
      bpSystolic: toNum(b.bpSystolic) !== null ? Math.round(Number(b.bpSystolic)) : null,
      bpDiastolic: toNum(b.bpDiastolic) !== null ? Math.round(Number(b.bpDiastolic)) : null,
      respRate: toNum(b.respRate) !== null ? Math.round(Number(b.respRate)) : null,
      spo2: toNum(b.spo2),
      weightKg: toNum(b.weightKg),
      heightCm: toNum(b.heightCm),
      recordedBy: req.user?.email ?? 'clinician',
    },
  });
  await writeAudit(req, 'CREATE', 'Vital', created.id, null, created);
  return ok(res, created, 201);
});

router.post('/:id/insurances', async (req: AuthRequest, res) => {
  const { providerId, policyNumber, groupNumber, coveragePct = 80, validFrom, validUntil, isPrimary = true } = req.body ?? {};
  if (!providerId || !String(policyNumber ?? '').trim()) {
    return fail(res, 'Provider and policy number are required', 400);
  }
  const now = new Date();
  const nextYear = new Date(now);
  nextYear.setFullYear(nextYear.getFullYear() + 1);
  const created = await prisma.patientInsurance.create({
    data: {
      patientId: String(req.params.id),
      providerId: String(providerId),
      policyNumber: String(policyNumber).trim(),
      groupNumber: groupNumber ? String(groupNumber).trim() : null,
      coveragePct: Number(coveragePct) || 80,
      validFrom: validFrom ? new Date(validFrom) : now,
      validUntil: validUntil ? new Date(validUntil) : nextYear,
      isPrimary: Boolean(isPrimary),
    },
    include: { provider: true },
  });
  await writeAudit(req, 'CREATE', 'PatientInsurance', created.id, null, created);
  return ok(res, created, 201);
});

router.patch('/:id/insurances/:insId', async (req: AuthRequest, res) => {
  const { providerId, policyNumber, groupNumber, coveragePct, validFrom, validUntil, isPrimary } = req.body ?? {};
  const updated = await prisma.patientInsurance.update({
    where: { id: String(req.params.insId) },
    data: {
      ...(providerId ? { providerId: String(providerId) } : {}),
      ...(policyNumber !== undefined ? { policyNumber: String(policyNumber).trim() } : {}),
      ...(groupNumber !== undefined ? { groupNumber: groupNumber ? String(groupNumber).trim() : null } : {}),
      ...(coveragePct !== undefined ? { coveragePct: Number(coveragePct) } : {}),
      ...(validFrom ? { validFrom: new Date(validFrom) } : {}),
      ...(validUntil ? { validUntil: new Date(validUntil) } : {}),
      ...(typeof isPrimary === 'boolean' ? { isPrimary } : {}),
    },
    include: { provider: true },
  });
  return ok(res, updated);
});

router.post('/:id/documents', async (req: AuthRequest, res) => {
  const { title, category = 'GENERAL', fileUrl = '#', mimeType } = req.body ?? {};
  if (!String(title ?? '').trim()) return fail(res, 'Document title is required', 400);
  const created = await prisma.document.create({
    data: {
      patientId: String(req.params.id),
      title: String(title).trim(),
      category: String(category),
      fileUrl: String(fileUrl || '#'),
      ...(mimeType ? { mimeType: String(mimeType) } : {}),
      uploadedBy: req.user?.email ?? 'clinician',
    },
  });
  return ok(res, created, 201);
});

router.get('/:id/id-card', async (req, res) => {
  const p = await prisma.patient.findUnique({ where: { id: String(req.params.id) } });
  if (!p) return fail(res, 'Patient not found', 404);
  streamHospitalPdf(res, `patient-card-${p.patientCode}`, 'Patient Identification Card', (doc) => {
    doc.rect(48, 130, 340, 195).strokeColor('#059669').lineWidth(2).stroke();
    doc.fontSize(13).font('Helvetica-Bold').fillColor('#065F46').text(`${p.firstName} ${p.lastName}`, 64, 150);
    doc.fontSize(10).font('Helvetica').fillColor('#334155');
    doc.text(`Patient ID: ${p.patientCode}`, 64, 178);
    doc.text(`Gender: ${p.gender} | Blood Group: ${p.bloodGroup ?? 'N/A'}`, 64, 196);
    doc.text(`DOB: ${p.dateOfBirth.toISOString().slice(0, 10)}${p.nationalId ? ` | NID: ${p.nationalId}` : ''}`, 64, 214);
    doc.text(`Phone: ${p.phone}`, 64, 232);
    doc.text(`Guardian: ${p.guardianName ?? 'N/A'}${p.guardianRelation ? ` (${p.guardianRelation})` : ''}${p.guardianPhone ? ` - ${p.guardianPhone}` : ''}`, 64, 250);
    doc.text(`Emergency: ${p.emergencyName ?? 'N/A'} (${p.emergencyPhone ?? 'N/A'})`, 64, 268);
  });
});

router.delete('/:id', async (req: AuthRequest, res) => {
  await prisma.patient.update({ where: { id: String(req.params.id) }, data: { deletedAt: new Date(), isActive: false } });
  await writeAudit(req, 'DELETE', 'Patient', String(req.params.id));
  return ok(res, { deleted: true });
});

export default router;
