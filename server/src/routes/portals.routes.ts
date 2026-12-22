import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok, fail } from '../utils/response';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { requireRoles } from '../middleware/rbac.middleware';
import { writeAudit } from '../middleware/audit.middleware';
import { emitEvent } from '../services/socket.service';
import { normalizeText, sendDuplicate } from '../utils/duplicateCheck';

const router = Router();
router.use(authenticate);

// ── Helpers ──────────────────────────────────────────────────────────────────
async function getSettingJson<T>(key: string, fallback: T): Promise<T> {
  const row = await prisma.setting.findUnique({ where: { key } });
  if (!row) return fallback;
  try {
    return JSON.parse(row.value) as T;
  } catch {
    return fallback;
  }
}

async function setSettingJson(key: string, value: unknown, group = 'META') {
  await prisma.setting.upsert({
    where: { key },
    update: { value: JSON.stringify(value) },
    create: { key, value: JSON.stringify(value), group },
  });
}

async function getMetaMap<T>(prefix: string, ids: string[]): Promise<Map<string, T>> {
  if (ids.length === 0) return new Map();
  const rows = await prisma.setting.findMany({
    where: { key: { in: ids.map((id) => `${prefix}:${id}`) } },
  });
  const map = new Map<string, T>();
  for (const r of rows) {
    try {
      map.set(r.key.slice(prefix.length + 1), JSON.parse(r.value) as T);
    } catch {
      // ignore invalid JSON
    }
  }
  return map;
}

function isAdminUser(req: AuthRequest): boolean {
  const roles = req.user?.roles ?? [];
  return roles.includes('SUPER_ADMIN') || roles.includes('ADMIN');
}

function dayBounds(date = new Date()) {
  const start = new Date(date);
  start.setHours(0, 0, 0, 0);
  const end = new Date(date);
  end.setHours(23, 59, 59, 999);
  return { start, end };
}

function isSameCalendarDay(a: Date | string, b = new Date()): boolean {
  const d = new Date(a);
  return (
    d.getFullYear() === b.getFullYear() &&
    d.getMonth() === b.getMonth() &&
    d.getDate() === b.getDate()
  );
}

function computeAcuity(
  wardType: string | undefined,
  icu?: { sofaScore: number; news2Score: number } | null,
  vital?: { spo2?: number | null; heartRate?: number | null; bpSystolic?: number | null; temperatureC?: number | null } | null,
): 'CRITICAL' | 'HIGH' | 'MODERATE' | 'STABLE' {
  if (icu && (icu.news2Score >= 7 || icu.sofaScore >= 6)) return 'CRITICAL';
  if (vital) {
    if ((vital.spo2 && vital.spo2 < 92) || (vital.heartRate && vital.heartRate > 125) || (vital.bpSystolic && vital.bpSystolic < 90)) {
      return 'CRITICAL';
    }
    if ((vital.temperatureC && vital.temperatureC >= 38.5) || (vital.heartRate && vital.heartRate > 105) || (vital.bpSystolic && vital.bpSystolic > 165)) {
      return 'HIGH';
    }
  }
  if (icu && (icu.news2Score >= 4 || icu.sofaScore >= 3)) return 'HIGH';
  if (wardType === 'ICU') return 'HIGH';
  return vital ? 'MODERATE' : 'STABLE';
}

// ── 1. DOCTOR PORTAL ─────────────────────────────────────────────────────────
router.get('/doctor', requireRoles('ADMIN', 'DOCTOR'), async (req: AuthRequest, res) => {
  const admin = isAdminUser(req);
  const requestedDocId = admin && req.query.doctorId ? String(req.query.doctorId) : null;

  const [currentUser, allDoctors] = await Promise.all([
    prisma.user.findUnique({
      where: { id: req.user!.userId },
      include: {
        employee: { include: { department: { select: { id: true, name: true } } } },
      },
    }),
    prisma.employee.findMany({
      where: {
        deletedAt: null,
        status: { not: 'TERMINATED' },
        OR: [
          { licenseNumber: { startsWith: 'BMDC' } },
          { designation: { contains: 'Physician' } },
          { designation: { contains: 'Surgeon' } },
          { designation: { contains: 'Cardiologist' } },
          { designation: { contains: 'Neurologist' } },
          { designation: { contains: 'Pediatrician' } },
          { designation: { contains: 'Internist' } },
          { designation: { contains: 'OB/GYN' } },
        ],
      },
      orderBy: { employeeCode: 'asc' },
      include: { department: { select: { id: true, name: true } } },
    }),
  ]);

  let actingDoctor =
    (requestedDocId ? allDoctors.find((d) => d.id === requestedDocId) : null) ??
    (currentUser?.employee ? allDoctors.find((d) => d.id === currentUser.employee!.id) : null) ??
    allDoctors[0] ??
    currentUser?.employee ??
    null;

  if (!actingDoctor) {
    return fail(res, 'No doctor profile available', 404);
  }

  const currentYear = new Date().getFullYear();

  const [
    doctorAppts,
    admissions,
    icuRecords,
    labOrders,
    radOrders,
    recentPrescriptions,
    recentRecords,
    shifts,
    leaveBalances,
    leaveRequests,
    medicines,
    patientsMin,
    reviewedOrderIds,
  ] = await Promise.all([
    prisma.appointment.findMany({
      where: { doctorId: actingDoctor.id, deletedAt: null },
      orderBy: { scheduledAt: 'asc' },
      take: 60,
      include: {
        patient: {
          select: {
            id: true,
            patientCode: true,
            firstName: true,
            lastName: true,
            gender: true,
            dateOfBirth: true,
            bloodGroup: true,
            phone: true,
            photoUrl: true,
            chronicConditions: true,
            allergies: { select: { id: true, allergen: true, severity: true } },
            vitals: { take: 1, orderBy: { recordedAt: 'desc' } },
          },
        },
      },
    }),
    prisma.admission.findMany({
      where: { status: 'ADMITTED' },
      orderBy: { admittedAt: 'desc' },
      take: 24,
      include: {
        patient: {
          select: {
            id: true,
            patientCode: true,
            firstName: true,
            lastName: true,
            gender: true,
            bloodGroup: true,
            photoUrl: true,
            allergies: { select: { allergen: true, severity: true } },
            vitals: { take: 1, orderBy: { recordedAt: 'desc' } },
          },
        },
        bed: { include: { ward: { select: { name: true, wardType: true } } } },
      },
    }),
    prisma.iCURecord.findMany({
      orderBy: { recordedAt: 'desc' },
      take: 10,
    }),
    prisma.labOrder.findMany({
      orderBy: { orderedAt: 'desc' },
      take: 16,
      include: {
        patient: { select: { id: true, firstName: true, lastName: true, patientCode: true, photoUrl: true } },
        items: { include: { labTest: { select: { code: true, name: true, normalRange: true, unit: true } } } },
      },
    }),
    prisma.radiologyOrder.findMany({
      orderBy: { createdAt: 'desc' },
      take: 12,
      include: {
        patient: { select: { id: true, firstName: true, lastName: true, patientCode: true, photoUrl: true } },
      },
    }),
    prisma.prescription.findMany({
      where: { deletedAt: null },
      orderBy: { createdAt: 'desc' },
      take: 10,
      include: {
        patient: { select: { id: true, firstName: true, lastName: true, patientCode: true, photoUrl: true } },
        doctor: { select: { firstName: true, lastName: true } },
        items: true,
      },
    }),
    prisma.medicalRecord.findMany({
      where: { deletedAt: null },
      orderBy: { visitDate: 'desc' },
      take: 10,
      include: {
        patient: { select: { id: true, firstName: true, lastName: true, patientCode: true, photoUrl: true } },
        doctor: { select: { firstName: true, lastName: true } },
      },
    }),
    prisma.shift.findMany({
      where: { employeeId: actingDoctor.id },
      orderBy: { date: 'asc' },
      take: 14,
    }),
    prisma.leaveBalance.findMany({
      where: { employeeId: actingDoctor.id, year: currentYear },
    }),
    prisma.leaveRequest.findMany({
      where: { employeeId: actingDoctor.id },
      orderBy: { createdAt: 'desc' },
      take: 6,
    }),
    prisma.medicine.findMany({
      where: { deletedAt: null },
      orderBy: { name: 'asc' },
      take: 40,
      select: { id: true, name: true, genericName: true, dosageForm: true, strength: true },
    }),
    prisma.patient.findMany({
      where: { deletedAt: null, isActive: true },
      orderBy: { firstName: 'asc' },
      take: 50,
      select: { id: true, patientCode: true, firstName: true, lastName: true, photoUrl: true },
    }),
    getSettingJson<Record<string, string>>('doc_reviewed_orders', {}),
  ]);

  const icuPatientIds = Array.from(new Set(icuRecords.map((r) => r.patientId)));
  const [icuMetaMap, icuPatients] = await Promise.all([
    getMetaMap<{ gcs?: number; spo2?: number; bedLabel?: string }>('icu_meta', icuRecords.map((r) => r.id)),
    icuPatientIds.length > 0
      ? prisma.patient.findMany({
          where: { id: { in: icuPatientIds } },
          select: {
            id: true,
            patientCode: true,
            firstName: true,
            lastName: true,
            photoUrl: true,
            admissions: {
              where: { status: 'ADMITTED' },
              take: 1,
              include: { bed: { include: { ward: { select: { name: true } } } } },
            },
          },
        })
      : Promise.resolve([]),
  ]);
  const icuPatientMap = new Map(icuPatients.map((p) => [p.id, p]));

  const today = new Date();
  const queuePriority = { IN_PROGRESS: 0, CHECKED_IN: 1, CONFIRMED: 2, SCHEDULED: 3, COMPLETED: 4, CANCELLED: 5, NO_SHOW: 6 } as Record<string, number>;
  const sortedAppts = [...doctorAppts].sort((a, b) => {
    const pa = queuePriority[a.status] ?? 9;
    const pb = queuePriority[b.status] ?? 9;
    if (pa !== pb) return pa - pb;
    return new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime();
  });

  const activeQueue = sortedAppts.filter((a) => !['COMPLETED', 'CANCELLED', 'NO_SHOW'].includes(a.status));
  const todayAppts = sortedAppts.filter((a) => isSameCalendarDay(a.scheduledAt, today));
  const nextPatient = activeQueue[0] ?? sortedAppts[0] ?? null;

  const assignedAdmissions = admissions.filter((a) => a.admittingDocId === actingDoctor.id);
  const inpatients = (assignedAdmissions.length > 0 ? assignedAdmissions : admissions).map((a) => ({
    ...a,
    isDirectlyAssigned: a.admittingDocId === actingDoctor.id,
    bedLabel: `${a.bed.ward.name} · ${a.bed.bedNumber}`,
    wardType: a.bed.ward.wardType,
  }));

  const icuAlerts = icuRecords.map((r) => {
    const m = icuMetaMap.get(r.id) ?? {};
    const pat = icuPatientMap.get(r.patientId);
    const admBed = pat?.admissions?.[0]?.bed;
    const bedLabel = m.bedLabel ?? (admBed ? `${admBed.ward.name} · ${admBed.bedNumber}` : 'ICU Bay');
    const severity = r.news2Score >= 7 || r.sofaScore >= 6 ? 'CRITICAL' : r.news2Score >= 4 ? 'HIGH' : 'WATCH';
    return {
      id: r.id,
      patientId: r.patientId,
      patientName: pat ? `${pat.firstName} ${pat.lastName}` : 'ICU Patient',
      patientCode: pat?.patientCode ?? '—',
      photoUrl: pat?.photoUrl ?? null,
      bedLabel,
      sofaScore: r.sofaScore,
      news2Score: r.news2Score,
      spo2: m.spo2 ?? null,
      gcs: m.gcs ?? null,
      notes: r.notes,
      severity,
      recordedAt: r.recordedAt,
    };
  });

  const pendingLabs = labOrders.map((l) => ({
    ...l,
    reviewedAt: reviewedOrderIds[l.id] ?? null,
    testSummary: l.items.map((it) => it.labTest?.name).filter(Boolean).join(', ') || 'Laboratory Panel',
  }));

  const pendingRadiology = radOrders.map((r) => ({
    ...r,
    reviewedAt: reviewedOrderIds[r.id] ?? null,
  }));

  return ok(res, {
    profile: {
      id: actingDoctor.id,
      employeeCode: actingDoctor.employeeCode,
      firstName: actingDoctor.firstName,
      lastName: actingDoctor.lastName,
      email: actingDoctor.email,
      phone: actingDoctor.phone,
      avatarUrl: actingDoctor.avatarUrl ?? currentUser?.avatarUrl ?? null,
      designation: actingDoctor.designation,
      specialization: actingDoctor.specialization,
      licenseNumber: actingDoctor.licenseNumber,
      department: actingDoctor.department?.name ?? 'Clinical Medicine',
      status: actingDoctor.status,
    },
    isAdminPreview: admin,
    doctorOptions: admin
      ? allDoctors.map((d) => ({
          id: d.id,
          name: `Dr. ${d.firstName} ${d.lastName}`,
          designation: d.designation,
          specialization: d.specialization,
        }))
      : [],
    kpis: {
      todayCount: todayAppts.length,
      activeQueueCount: activeQueue.length,
      inpatientsCount: inpatients.length,
      icuAlertsCount: icuAlerts.filter((a) => a.severity === 'CRITICAL' || a.severity === 'HIGH').length,
      pendingLabsCount: pendingLabs.filter((l) => l.status !== 'COMPLETED' || !l.reviewedAt).length,
      pendingRadCount: pendingRadiology.filter((r) => r.status !== 'REPORTED' || !r.reviewedAt).length,
    },
    nextPatient,
    appointments: sortedAppts,
    inpatients,
    icuAlerts,
    pendingLabs,
    pendingRadiology,
    recentPrescriptions,
    recentRecords,
    shifts,
    leaveBalances,
    leaveRequests,
    medicines,
    patients: patientsMin,
  });
});

router.patch('/doctor/appointments/:id/status', requireRoles('ADMIN', 'DOCTOR'), async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const status = String(req.body?.status ?? '').toUpperCase();
  const allowed = new Set(['CONFIRMED', 'CHECKED_IN', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'NO_SHOW']);
  if (!allowed.has(status)) return fail(res, 'Invalid appointment status', 400);

  const current = await prisma.appointment.findUnique({ where: { id } });
  if (!current || current.deletedAt) return fail(res, 'Appointment not found', 404);

  const updated = await prisma.appointment.update({ where: { id }, data: { status } });
  emitEvent('appointment:updated', updated);
  await writeAudit(req, 'UPDATE', 'Appointment', id, current, updated);
  return ok(res, updated);
});

router.patch('/doctor/orders/ack', requireRoles('ADMIN', 'DOCTOR'), async (req: AuthRequest, res) => {
  const orderId = String(req.body?.orderId ?? '').trim();
  if (!orderId) return fail(res, 'orderId is required', 400);
  const reviewed = await getSettingJson<Record<string, string>>('doc_reviewed_orders', {});
  reviewed[orderId] = new Date().toISOString();
  await setSettingJson('doc_reviewed_orders', reviewed);
  await writeAudit(req, 'APPROVE', 'DiagnosticResult', orderId, null, { reviewedBy: req.user?.email, reviewedAt: reviewed[orderId] });
  return ok(res, { orderId, reviewedAt: reviewed[orderId] });
});

// ── 2. NURSE PORTAL ──────────────────────────────────────────────────────────
router.get('/nurse', requireRoles('ADMIN', 'NURSE'), async (req: AuthRequest, res) => {
  const admin = isAdminUser(req);
  const requestedNurseId = admin && req.query.nurseId ? String(req.query.nurseId) : null;

  const [currentUser, allNurses] = await Promise.all([
    prisma.user.findUnique({
      where: { id: req.user!.userId },
      include: { employee: { include: { department: { select: { id: true, name: true } } } } },
    }),
    prisma.employee.findMany({
      where: {
        deletedAt: null,
        status: { not: 'TERMINATED' },
        OR: [
          { designation: { contains: 'Nurse' } },
          { specialization: { contains: 'Nursing' } },
        ],
      },
      orderBy: { employeeCode: 'asc' },
      include: { department: { select: { id: true, name: true } } },
    }),
  ]);

  const userLinkedNurse = currentUser?.employee
    ? allNurses.find((n) => n.id === currentUser.employee!.id)
    : null;
  const actingNurse =
    (requestedNurseId ? allNurses.find((n) => n.id === requestedNurseId) : null) ??
    userLinkedNurse ??
    allNurses[0] ??
    currentUser?.employee ??
    null;

  if (!actingNurse) return fail(res, 'No nurse profile available', 404);

  const currentYear = new Date().getFullYear();

  const [
    wards,
    carePlans,
    marRecords,
    vitals,
    icuRecords,
    activePrescriptions,
    handovers,
    nurseShifts,
    leaveBalances,
    leaveRequests,
  ] = await Promise.all([
    prisma.ward.findMany({
      orderBy: { name: 'asc' },
      include: {
        beds: {
          orderBy: { bedNumber: 'asc' },
          include: {
            admissions: {
              where: { status: 'ADMITTED' },
              take: 1,
              orderBy: { admittedAt: 'desc' },
              include: {
                patient: {
                  select: {
                    id: true,
                    patientCode: true,
                    firstName: true,
                    lastName: true,
                    gender: true,
                    dateOfBirth: true,
                    bloodGroup: true,
                    photoUrl: true,
                    allergies: { select: { allergen: true, severity: true } },
                    vitals: { take: 1, orderBy: { recordedAt: 'desc' } },
                  },
                },
              },
            },
          },
        },
      },
    }),
    prisma.nursingCarePlan.findMany({ orderBy: { createdAt: 'desc' }, take: 30 }),
    prisma.mARRecord.findMany({ orderBy: { administeredAt: 'desc' }, take: 40 }),
    prisma.vital.findMany({ orderBy: { recordedAt: 'desc' }, take: 30 }),
    prisma.iCURecord.findMany({ orderBy: { recordedAt: 'desc' }, take: 20 }),
    prisma.prescription.findMany({
      where: { status: { in: ['ACTIVE', 'DISPENSED'] }, deletedAt: null },
      take: 15,
      orderBy: { createdAt: 'desc' },
      include: {
        patient: { select: { id: true, firstName: true, lastName: true, patientCode: true, photoUrl: true } },
        items: true,
      },
    }),
    getSettingJson<any[]>('nursing_handovers', []),
    prisma.shift.findMany({
      where: { employeeId: { in: allNurses.map((n) => n.id) } },
      orderBy: { date: 'asc' },
      take: 24,
      include: { employee: { select: { id: true, firstName: true, lastName: true, designation: true, avatarUrl: true } } },
    }),
    prisma.leaveBalance.findMany({
      where: { employeeId: currentUser?.employee?.id ?? actingNurse.id, year: currentYear },
    }),
    prisma.leaveRequest.findMany({
      where: { employeeId: currentUser?.employee?.id ?? actingNurse.id },
      orderBy: { createdAt: 'desc' },
      take: 6,
    }),
  ]);

  const icuByPatient = new Map<string, { sofaScore: number; news2Score: number }>();
  for (const r of icuRecords) {
    if (!icuByPatient.has(r.patientId)) icuByPatient.set(r.patientId, { sofaScore: r.sofaScore, news2Score: r.sofaScore ? r.news2Score : r.news2Score });
  }

  const bedByPatient = new Map<string, string>();
  const admittedPatients: Array<{ id: string; name: string; code: string; photoUrl: string | null; bedLabel: string }> = [];

  const enrichedWards = wards.map((w) => ({
    ...w,
    beds: w.beds.map((b) => {
      const adm = b.admissions[0] ?? null;
      const patient = adm?.patient ?? null;
      const latestVital = patient?.vitals?.[0] ?? null;
      const icu = patient ? icuByPatient.get(patient.id) ?? null : null;
      const acuity = patient ? computeAcuity(w.wardType, icu, latestVital) : null;
      if (patient) {
        const bedLabel = `${w.name} · ${b.bedNumber}`;
        bedByPatient.set(patient.id, bedLabel);
        admittedPatients.push({
          id: patient.id,
          name: `${patient.firstName} ${patient.lastName}`,
          code: patient.patientCode,
          photoUrl: patient.photoUrl,
          bedLabel,
        });
      }
      return {
        id: b.id,
        bedNumber: b.bedNumber,
        status: b.status,
        wardName: w.name,
        wardType: w.wardType,
        acuity,
        admission: adm
          ? {
              id: adm.id,
              admissionCode: adm.admissionCode,
              diagnosis: adm.diagnosis,
              admittedAt: adm.admittedAt,
              patient: patient
                ? {
                    ...patient,
                    latestVital,
                  }
                : null,
            }
          : null,
      };
    }),
  }));

  // Map all referenced patients for Care Plans & MAR
  const patientIds = Array.from(
    new Set([
      ...carePlans.map((c) => c.patientId),
      ...marRecords.map((m) => m.patientId),
      ...vitals.map((v) => v.patientId),
    ]),
  );
  const pRows = await prisma.patient.findMany({
    where: { id: { in: patientIds } },
    select: { id: true, firstName: true, lastName: true, patientCode: true, photoUrl: true },
  });
  const pLookup = new Map(pRows.map((p) => [p.id, p]));
  const marMeta = await getMetaMap<{ route?: string; frequency?: string; scheduledAt?: string; status?: string; notes?: string }>(
    'mar_meta',
    marRecords.map((m) => m.id),
  );

  const enrichedCarePlans = carePlans.map((c) => {
    const p = pLookup.get(c.patientId);
    return {
      ...c,
      patientName: p ? `${p.firstName} ${p.lastName}` : 'Patient',
      patientCode: p?.patientCode ?? '—',
      photoUrl: p?.photoUrl ?? null,
      bedLabel: bedByPatient.get(c.patientId) ?? 'General Ward',
    };
  });

  const enrichedMar = marRecords.map((m) => {
    const p = pLookup.get(m.patientId);
    const meta = marMeta.get(m.id) ?? {};
    return {
      ...m,
      patientName: p ? `${p.firstName} ${p.lastName}` : 'Patient',
      patientCode: p?.patientCode ?? '—',
      photoUrl: p?.photoUrl ?? null,
      bedLabel: bedByPatient.get(m.patientId) ?? 'Ward Bed',
      route: meta.route ?? 'PO',
      frequency: meta.frequency ?? 'q8h',
      scheduledAt: meta.scheduledAt ?? m.administeredAt.toISOString(),
      status: meta.status ?? 'GIVEN',
      notes: meta.notes ?? null,
    };
  });

  // Synthesize actionable "Due Now" items from active inpatient/recent prescriptions not yet marked GIVEN in latest MAR
  const givenKeys = new Set(
    enrichedMar
      .filter((m) => m.status === 'GIVEN')
      .map((m) => `${m.patientId}:${m.medication.toLowerCase().split(' ')[0]}`),
  );
  const dueMedications: any[] = [];
  for (const rx of activePrescriptions) {
    for (const item of rx.items) {
      const key = `${rx.patientId}:${item.medicineName.toLowerCase().split(' ')[0]}`;
      if (!givenKeys.has(key) && dueMedications.length < 10) {
        dueMedications.push({
          key: `${rx.id}:${item.id}`,
          patientId: rx.patientId,
          patientName: `${rx.patient.firstName} ${rx.patient.lastName}`,
          patientCode: rx.patient.patientCode,
          photoUrl: rx.patient.photoUrl,
          bedLabel: bedByPatient.get(rx.patientId) ?? 'Ward / OPD Hold',
          medication: item.medicineName,
          dose: item.dosage,
          route: item.route || 'PO',
          frequency: item.frequency,
          status: 'DUE_NOW',
        });
      }
    }
  }

  // Fallback patient options if fewer admitted patients
  const patientOptions =
    admittedPatients.length > 0
      ? admittedPatients
      : (
          await prisma.patient.findMany({
            where: { deletedAt: null },
            take: 25,
            select: { id: true, firstName: true, lastName: true, patientCode: true, photoUrl: true },
          })
        ).map((p) => ({
          id: p.id,
          name: `${p.firstName} ${p.lastName}`,
          code: p.patientCode,
          photoUrl: p.photoUrl,
          bedLabel: bedByPatient.get(p.id) ?? 'General Floor',
        }));

  const allBeds = enrichedWards.flatMap((w) => w.beds);
  const occupiedBeds = allBeds.filter((b) => b.status === 'OCCUPIED');

  return ok(res, {
    profile: {
      id: actingNurse.id,
      leaveEmployeeId: currentUser?.employee?.id ?? actingNurse.id,
      employeeCode: actingNurse.employeeCode,
      firstName: actingNurse.firstName,
      lastName: actingNurse.lastName,
      designation: actingNurse.designation,
      specialization: actingNurse.specialization ?? 'Inpatient Nursing',
      licenseNumber: actingNurse.licenseNumber,
      department: actingNurse.department?.name ?? 'Nursing Services',
      avatarUrl: actingNurse.avatarUrl ?? currentUser?.avatarUrl ?? null,
    },
    isAdminPreview: admin,
    nurseOptions: admin
      ? allNurses.map((n) => ({
          id: n.id,
          name: `${n.firstName} ${n.lastName}`,
          designation: n.designation,
          department: n.department?.name ?? 'Nursing',
        }))
      : [],
    kpis: {
      occupiedBeds: occupiedBeds.length,
      totalBeds: allBeds.length,
      criticalAcuity: occupiedBeds.filter((b) => b.acuity === 'CRITICAL' || b.acuity === 'HIGH').length,
      activeCarePlans: enrichedCarePlans.filter((c) => c.status === 'ACTIVE').length,
      dueMedications: dueMedications.length + enrichedMar.filter((m) => m.status === 'SCHEDULED').length,
      handoversCount: handovers.length,
    },
    wards: enrichedWards,
    carePlans: enrichedCarePlans,
    marRecords: enrichedMar,
    dueMedications,
    recentVitals: vitals.slice(0, 12).map((v) => {
      const p = pLookup.get(v.patientId);
      return {
        ...v,
        patientName: p ? `${p.firstName} ${p.lastName}` : 'Patient',
        patientCode: p?.patientCode ?? '—',
        bedLabel: bedByPatient.get(v.patientId) ?? 'Ward',
      };
    }),
    handovers,
    shifts: nurseShifts,
    leaveBalances,
    leaveRequests,
    patientOptions,
  });
});

router.post('/nurse/vitals', requireRoles('ADMIN', 'NURSE', 'DOCTOR'), async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.patientId) return fail(res, 'Patient is required', 400);
  const created = await prisma.vital.create({
    data: {
      patientId: String(b.patientId),
      temperatureC: b.temperatureC !== undefined && b.temperatureC !== '' ? Number(b.temperatureC) : null,
      heartRate: b.heartRate !== undefined && b.heartRate !== '' ? Number(b.heartRate) : null,
      bpSystolic: b.bpSystolic !== undefined && b.bpSystolic !== '' ? Number(b.bpSystolic) : null,
      bpDiastolic: b.bpDiastolic !== undefined && b.bpDiastolic !== '' ? Number(b.bpDiastolic) : null,
      respRate: b.respRate !== undefined && b.respRate !== '' ? Number(b.respRate) : null,
      spo2: b.spo2 !== undefined && b.spo2 !== '' ? Number(b.spo2) : null,
      recordedBy: req.user?.email ?? 'Nurse on Duty',
    },
  });
  await writeAudit(req, 'CREATE', 'Vital', created.id, null, created);
  return ok(res, created, 201);
});

router.post('/nurse/mar', requireRoles('ADMIN', 'NURSE', 'DOCTOR'), async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.patientId || !b.medication || !b.dose) {
    return fail(res, 'Patient, medication, and dose are required', 400);
  }
  const status = ['GIVEN', 'HELD', 'REFUSED', 'SCHEDULED'].includes(String(b.status).toUpperCase())
    ? String(b.status).toUpperCase()
    : 'GIVEN';
  const rec = await prisma.mARRecord.create({
    data: {
      patientId: String(b.patientId),
      medication: String(b.medication).trim(),
      dose: String(b.dose).trim(),
      administeredBy: req.user?.email ?? 'Nurse on Duty',
      administeredAt: new Date(),
    },
  });
  await setSettingJson(`mar_meta:${rec.id}`, {
    route: b.route ? String(b.route) : 'PO',
    frequency: b.frequency ? String(b.frequency) : 'q8h',
    scheduledAt: new Date().toISOString(),
    status,
    notes: b.notes ? String(b.notes) : undefined,
  });
  await writeAudit(req, 'CREATE', 'MARRecord', rec.id, null, { ...rec, status });
  return ok(res, { ...rec, status }, 201);
});

router.patch('/nurse/mar/:id', requireRoles('ADMIN', 'NURSE', 'DOCTOR'), async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const b = req.body ?? {};
  const existing = await prisma.mARRecord.findUnique({ where: { id } });
  if (!existing) return fail(res, 'MAR record not found', 404);
  const prev = (await getMetaMap<Record<string, unknown>>('mar_meta', [id])).get(id) ?? {};
  const next = {
    ...prev,
    ...(b.status ? { status: String(b.status).toUpperCase() } : {}),
    ...(b.notes !== undefined ? { notes: String(b.notes) } : {}),
    administeredBy: req.user?.email ?? existing.administeredBy,
  };
  await setSettingJson(`mar_meta:${id}`, next);
  await writeAudit(req, 'UPDATE', 'MARRecord', id, prev, next);
  return ok(res, next);
});

router.post('/nurse/care-plans', requireRoles('ADMIN', 'NURSE', 'DOCTOR'), async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.patientId || !b.plan) return fail(res, 'Patient and care plan text are required', 400);
  const rec = await prisma.nursingCarePlan.create({
    data: {
      patientId: String(b.patientId),
      plan: String(b.plan).trim(),
      status: 'ACTIVE',
    },
  });
  await writeAudit(req, 'CREATE', 'NursingCarePlan', rec.id, null, rec);
  return ok(res, rec, 201);
});

router.patch('/nurse/care-plans/:id', requireRoles('ADMIN', 'NURSE', 'DOCTOR'), async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const b = req.body ?? {};
  const existing = await prisma.nursingCarePlan.findUnique({ where: { id } });
  if (!existing) return fail(res, 'Care plan not found', 404);
  const updated = await prisma.nursingCarePlan.update({
    where: { id },
    data: {
      ...(b.status ? { status: String(b.status).toUpperCase() } : {}),
      ...(b.plan ? { plan: String(b.plan).trim() } : {}),
    },
  });
  await writeAudit(req, 'UPDATE', 'NursingCarePlan', id, existing, updated);
  return ok(res, updated);
});

router.post('/nurse/handover', requireRoles('ADMIN', 'NURSE', 'DOCTOR'), async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.situation || !b.recommendation) {
    return fail(res, 'SBAR situation and recommendation are required', 400);
  }
  const list = await getSettingJson<any[]>('nursing_handovers', []);
  const entry = {
    id: `sbar-${Date.now()}`,
    shift: String(b.shift || 'Morning → Evening'),
    patientId: b.patientId || null,
    patientLabel: String(b.patientLabel || 'Assigned Ward'),
    situation: String(b.situation).trim(),
    background: String(b.background || '').trim(),
    assessment: String(b.assessment || '').trim(),
    recommendation: String(b.recommendation).trim(),
    author: req.user?.email ?? 'Nurse on Duty',
    createdAt: new Date().toISOString(),
  };
  await setSettingJson('nursing_handovers', [entry, ...list].slice(0, 40));
  await writeAudit(req, 'CREATE', 'SBARHandover', entry.id, null, entry);
  return ok(res, entry, 201);
});

// ── 3. RECEPTIONIST PORTAL ───────────────────────────────────────────────────
router.get('/receptionist', requireRoles('ADMIN', 'RECEPTIONIST'), async (req: AuthRequest, res) => {
  const currentUser = await prisma.user.findUnique({
    where: { id: req.user!.userId },
    include: { employee: { include: { department: { select: { name: true } } } } },
  });

  const [
    appointments,
    doctors,
    patients,
    visitors,
    invoices,
    frontDeskShifts,
  ] = await Promise.all([
    prisma.appointment.findMany({
      where: { deletedAt: null },
      orderBy: { scheduledAt: 'asc' },
      take: 80,
      include: {
        patient: {
          select: {
            id: true,
            patientCode: true,
            firstName: true,
            lastName: true,
            phone: true,
            photoUrl: true,
            guardianName: true,
            guardianPhone: true,
          },
        },
        doctor: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            designation: true,
            specialization: true,
            avatarUrl: true,
            consultationFee: true,
            followUpFee: true,
          },
        },
      },
    }),
    prisma.employee.findMany({
      where: {
        deletedAt: null,
        status: 'ACTIVE',
        OR: [
          { licenseNumber: { startsWith: 'BMDC' } },
          { designation: { contains: 'Physician' } },
          { designation: { contains: 'Surgeon' } },
          { designation: { contains: 'Cardiologist' } },
          { designation: { contains: 'Neurologist' } },
          { designation: { contains: 'Pediatrician' } },
          { designation: { contains: 'Internist' } },
          { designation: { contains: 'OB/GYN' } },
        ],
      },
      orderBy: { firstName: 'asc' },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        designation: true,
        specialization: true,
        avatarUrl: true,
        consultationFee: true,
        followUpFee: true,
      },
    }),
    prisma.patient.findMany({
      where: { deletedAt: null, isActive: true },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: {
        id: true,
        patientCode: true,
        firstName: true,
        lastName: true,
        phone: true,
        gender: true,
        bloodGroup: true,
        photoUrl: true,
        guardianName: true,
        guardianRelation: true,
        guardianPhone: true,
        createdAt: true,
      },
    }),
    prisma.visitorLog.findMany({
      orderBy: { checkIn: 'desc' },
      take: 30,
    }),
    prisma.invoice.findMany({
      orderBy: { createdAt: 'desc' },
      take: 35,
      include: {
        patient: { select: { id: true, firstName: true, lastName: true, patientCode: true, phone: true } },
        payments: { orderBy: { paidAt: 'desc' } },
        items: true,
      },
    }),
    prisma.shift.findMany({
      orderBy: { date: 'asc' },
      take: 10,
      include: { employee: { select: { firstName: true, lastName: true, designation: true } } },
    }),
  ]);

  const nowDate = new Date();
  const todayStart = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate()).getTime();
  const todayEnd = todayStart + 86400000;
  const dateBucket = (d: Date | string) => {
    const t = new Date(d).getTime();
    if (t >= todayStart && t < todayEnd) return 0; // Today
    if (t >= todayEnd) return 1; // Upcoming future
    return 2; // Past
  };
  const queuePriority = { CHECKED_IN: 0, IN_PROGRESS: 1, CONFIRMED: 2, SCHEDULED: 3, COMPLETED: 4, CANCELLED: 5, NO_SHOW: 6 } as Record<string, number>;
  const sortedQueue = [...appointments].sort((a, b) => {
    const ba = dateBucket(a.scheduledAt);
    const bb = dateBucket(b.scheduledAt);
    if (ba !== bb) return ba - bb;
    const pa = queuePriority[a.status] ?? 9;
    const pb = queuePriority[b.status] ?? 9;
    if (pa !== pb) return pa - pb;
    return new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime();
  });

  const enrichedInvoices = invoices.map((inv) => ({
    ...inv,
    balanceDue: inv.status === 'VOID' ? 0 : Math.max(0, Math.round((inv.totalAmount - inv.paidAmount) * 100) / 100),
  }));

  const checkedInQueue = sortedQueue.filter((a) => a.status === 'CHECKED_IN' || a.status === 'IN_PROGRESS');
  const activeVisitors = visitors.filter((v) => !v.checkOut);
  const unpaidInvoices = enrichedInvoices.filter((i) => i.balanceDue > 0 && i.status !== 'VOID');

  return ok(res, {
    profile: {
      id: currentUser?.id,
      firstName: currentUser?.firstName ?? 'Front',
      lastName: currentUser?.lastName ?? 'Desk',
      email: currentUser?.email,
      avatarUrl: currentUser?.avatarUrl ?? null,
      designation: 'Front Desk & Patient Access',
      department: 'Admissions & Registration',
    },
    kpis: {
      checkedInCount: checkedInQueue.length,
      upcomingQueueCount: sortedQueue.filter((a) => ['SCHEDULED', 'CONFIRMED'].includes(a.status)).length,
      activeVisitorsCount: activeVisitors.length,
      pendingInvoicesCount: unpaidInvoices.length,
      totalPatientsCount: patients.length,
    },
    queue: sortedQueue,
    callingTokens: checkedInQueue.slice(0, 8),
    doctors,
    patients,
    visitors,
    invoices: enrichedInvoices,
    shifts: frontDeskShifts,
  });
});

router.patch('/receptionist/appointments/:id/status', requireRoles('ADMIN', 'RECEPTIONIST'), async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const status = String(req.body?.status ?? '').toUpperCase();
  const allowed = new Set(['CONFIRMED', 'CHECKED_IN', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'NO_SHOW']);
  if (!allowed.has(status)) return fail(res, 'Invalid appointment status', 400);

  const current = await prisma.appointment.findUnique({ where: { id } });
  if (!current || current.deletedAt) return fail(res, 'Appointment not found', 404);

  let queueNumber = current.queueNumber;
  if (status === 'CHECKED_IN' && !queueNumber) {
    const { start, end } = dayBounds(current.scheduledAt);
    const agg = await prisma.appointment.aggregate({
      where: { doctorId: current.doctorId, scheduledAt: { gte: start, lte: end }, deletedAt: null },
      _max: { queueNumber: true },
    });
    queueNumber = (agg._max.queueNumber ?? 0) + 1;
  }

  const updated = await prisma.appointment.update({
    where: { id },
    data: { status, queueNumber },
  });
  emitEvent('appointment:updated', updated);
  await writeAudit(req, 'UPDATE', 'Appointment', id, current, updated);
  return ok(res, updated);
});

router.post('/receptionist/visitors', requireRoles('ADMIN', 'RECEPTIONIST'), async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  const visitorName = String(b.visitorName ?? '').trim();
  const visiting = String(b.visiting ?? b.patientRef ?? b.purpose ?? '').trim();
  if (!visitorName || !visiting) {
    return fail(res, 'Visitor name and visiting patient/department are required', 400);
  }

  const requestedBadge = String(b.badgeNumber || b.badgeNo || '').trim();
  const activePasses = await prisma.visitorLog.findMany({ where: { checkOut: null } });
  const dup = activePasses.find(
    (v) =>
      (requestedBadge && normalizeText(v.badgeNumber) === normalizeText(requestedBadge)) ||
      (normalizeText(v.visitorName) === normalizeText(visitorName) &&
        normalizeText(v.visiting) === normalizeText(visiting)),
  );
  if (dup) {
    return sendDuplicate(
      res,
      `Active visitor pass "${dup.badgeNumber}" is already issued for ${dup.visitorName}.`,
      {
        entity: 'VisitorLog',
        field: requestedBadge && normalizeText(dup.badgeNumber) === normalizeText(requestedBadge) ? 'badgeNumber' : 'visitorName',
        existingId: dup.id,
        existingCode: dup.badgeNumber,
        existingLabel: `${dup.visitorName} (${dup.badgeNumber})`,
        matchReasons: [
          requestedBadge && normalizeText(dup.badgeNumber) === normalizeText(requestedBadge)
            ? 'Active Badge Number'
            : 'Active Visitor Pass',
        ],
      },
    );
  }

  const badgeNumber = requestedBadge || `VIS-${String(Math.floor(100 + Math.random() * 900))}`;
  const created = await prisma.visitorLog.create({
    data: {
      visitorName,
      visiting,
      badgeNumber,
      photoUrl: b.photoUrl ? String(b.photoUrl).trim() : null,
    },
  });
  await writeAudit(req, 'CREATE', 'VisitorLog', created.id, null, created);
  return ok(res, created, 201);
});

router.patch('/receptionist/visitors/:id/checkout', requireRoles('ADMIN', 'RECEPTIONIST'), async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const existing = await prisma.visitorLog.findUnique({ where: { id } });
  if (!existing) return fail(res, 'Visitor pass not found', 404);
  const updated = await prisma.visitorLog.update({
    where: { id },
    data: { checkOut: new Date() },
  });
  await writeAudit(req, 'UPDATE', 'VisitorLog', id, existing, updated);
  return ok(res, updated);
});

// ── 4. PORTAL LEAVE REQUEST SHORTCUT (Self-service + Admin) ──────────────────
router.post('/leave-request', requireRoles('ADMIN', 'DOCTOR', 'NURSE', 'RECEPTIONIST', 'HR', 'STAFF'), async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  const leaveType = String(b.leaveType ?? 'ANNUAL').toUpperCase();
  const reason = String(b.reason ?? '').trim();
  const startDate = new Date(String(b.startDate ?? ''));
  const endDate = new Date(String(b.endDate ?? ''));
  if (!reason || Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
    return fail(res, 'Leave type, valid dates, and reason are required', 400);
  }
  if (endDate < startDate) {
    return fail(res, 'End date must be on or after start date', 400);
  }

  const user = await prisma.user.findUnique({
    where: { id: req.user!.userId },
    include: { employee: { select: { id: true } } },
  });

  const canTargetAny = isAdminUser(req) || (req.user?.roles ?? []).includes('HR');
  const employeeId = canTargetAny && b.employeeId ? String(b.employeeId) : user?.employee?.id;
  if (!employeeId) {
    return fail(res, 'No employee record linked to this account', 400);
  }

  const days = Math.max(1, Math.ceil((endDate.getTime() - startDate.getTime()) / 86400000) + 1);
  const created = await prisma.leaveRequest.create({
    data: {
      employeeId,
      leaveType,
      startDate,
      endDate,
      days,
      reason,
    },
  });
  await writeAudit(req, 'CREATE', 'LeaveRequest', created.id, null, created);
  return ok(res, created, 201);
});

export default router;
