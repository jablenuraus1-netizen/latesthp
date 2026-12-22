import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok, fail } from '../utils/response';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { writeAudit } from '../middleware/audit.middleware';

const router = Router();
router.use(authenticate);

// Helpers for additive metadata in Setting (group: 'META')
async function getMetaMap<T>(prefix: string, ids: string[]): Promise<Map<string, T>> {
  if (ids.length === 0) return new Map();
  const rows = await prisma.setting.findMany({ where: { key: { in: ids.map((id) => `${prefix}:${id}`) } } });
  const map = new Map<string, T>();
  for (const r of rows) {
    try { map.set(r.key.slice(prefix.length + 1), JSON.parse(r.value) as T); } catch { /* ignore */ }
  }
  return map;
}

async function getSettingJson<T>(key: string, fallback: T): Promise<T> {
  const row = await prisma.setting.findUnique({ where: { key } });
  if (!row) return fallback;
  try { return JSON.parse(row.value) as T; } catch { return fallback; }
}

async function setSettingJson(key: string, value: unknown) {
  await prisma.setting.upsert({
    where: { key },
    update: { value: JSON.stringify(value) },
    create: { key, value: JSON.stringify(value), group: 'META' },
  });
}

async function setMeta(prefix: string, id: string, value: unknown) {
  await setSettingJson(`${prefix}:${id}`, value);
}

function calcAge(dob: Date | string | null | undefined): number | null {
  if (!dob) return null;
  const d = new Date(dob);
  if (Number.isNaN(d.getTime())) return null;
  return Math.max(0, Math.floor((Date.now() - d.getTime()) / (365.25 * 86400000)));
}

function roundFio2(val: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return 0.21;
  return Math.round(n * 100) / 100;
}

async function buildPatientMap(patientIds: string[]) {
  const uniq = Array.from(new Set(patientIds.filter(Boolean)));
  if (uniq.length === 0) return new Map<string, any>();
  const [patients, admissions] = await Promise.all([
    prisma.patient.findMany({
      where: { id: { in: uniq } },
      select: { id: true, patientCode: true, firstName: true, lastName: true, gender: true, dateOfBirth: true, bloodGroup: true },
    }),
    prisma.admission.findMany({
      where: { patientId: { in: uniq }, status: 'ADMITTED' },
      include: { bed: { include: { ward: { select: { name: true } } } } },
    }),
  ]);
  const bedMap = new Map<string, string>();
  for (const a of admissions) {
    if (a.bed) bedMap.set(a.patientId, `${a.bed.ward?.name ?? 'Ward'} · ${a.bed.bedNumber}`);
  }
  const map = new Map<string, any>();
  for (const p of patients) {
    const age = calcAge(p.dateOfBirth);
    map.set(p.id, {
      patientName: `${p.firstName} ${p.lastName}`,
      patientCode: p.patientCode,
      patientGender: p.gender,
      patientAge: age,
      patientBloodGroup: p.bloodGroup ?? null,
      bedLabel: bedMap.get(p.id) ?? null,
    });
  }
  return map;
}

function attachPatient<T extends { patientId: string }>(rows: T[], pMap: Map<string, any>) {
  return rows.map((r) => ({
    ...r,
    ...(pMap.get(r.patientId) ?? { patientName: r.patientId, patientCode: '—', patientGender: null, patientAge: null, bedLabel: null }),
  }));
}

// ============================================================================
// 31. ICU / Critical Care
// ============================================================================
interface IcuMeta {
  gcs?: number;
  spo2?: number;
  abgPh?: string;
  abgPao2?: string;
  abgPaco2?: string;
  abgLactate?: string;
  infusions?: string;
  fluidInMl?: number;
  fluidOutMl?: number;
  bedLabel?: string;
  sofaBreakdown?: Record<string, number>;
  news2Breakdown?: Record<string, number>;
}

router.get('/icu', async (_req, res) => {
  const [records, ventilators] = await Promise.all([
    prisma.iCURecord.findMany({ orderBy: { recordedAt: 'desc' }, take: 50 }),
    prisma.ventilatorLog.findMany({ orderBy: { recordedAt: 'desc' }, take: 50 }),
  ]);
  const [pMap, metaMap] = await Promise.all([
    buildPatientMap([...records.map((r) => r.patientId), ...ventilators.map((v) => v.patientId)]),
    getMetaMap<IcuMeta>('icu_meta', records.map((r) => r.id)),
  ]);
  const enrichedRecords = attachPatient(records, pMap).map((r) => {
    const m = metaMap.get(r.id) ?? {};
    const fluidBalanceMl = (Number(m.fluidInMl ?? 0) - Number(m.fluidOutMl ?? 0));
    return { ...r, ...m, bedLabel: m.bedLabel ?? r.bedLabel, fluidBalanceMl };
  });
  const enrichedVents = attachPatient(ventilators, pMap).map((v) => ({
    ...v,
    fio2: roundFio2(v.fio2),
    fio2Pct: Math.round(roundFio2(v.fio2) * 100),
  }));
  return ok(res, { records: enrichedRecords, ventilators: enrichedVents });
});

router.post('/icu', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.patientId) return fail(res, 'Patient is required', 400);
  const rec = await prisma.iCURecord.create({
    data: {
      patientId: String(b.patientId),
      sofaScore: Number(b.sofaScore ?? 0),
      news2Score: Number(b.news2Score ?? 0),
      notes: b.notes ? String(b.notes) : null,
    },
  });
  await setMeta('icu_meta', rec.id, {
    gcs: b.gcs !== undefined && b.gcs !== '' ? Number(b.gcs) : undefined,
    spo2: b.spo2 !== undefined && b.spo2 !== '' ? Number(b.spo2) : undefined,
    abgPh: b.abgPh || undefined,
    abgPao2: b.abgPao2 || undefined,
    abgPaco2: b.abgPaco2 || undefined,
    abgLactate: b.abgLactate || undefined,
    infusions: b.infusions || undefined,
    fluidInMl: b.fluidInMl !== undefined && b.fluidInMl !== '' ? Number(b.fluidInMl) : undefined,
    fluidOutMl: b.fluidOutMl !== undefined && b.fluidOutMl !== '' ? Number(b.fluidOutMl) : undefined,
    bedLabel: b.bedLabel || undefined,
    sofaBreakdown: b.sofaBreakdown || undefined,
    news2Breakdown: b.news2Breakdown || undefined,
  });
  await writeAudit(req, 'CREATE', 'ICURecord', rec.id, null, rec);
  return ok(res, rec, 201);
});

router.patch('/icu/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const b = req.body ?? {};
  const existing = await prisma.iCURecord.findUnique({ where: { id } });
  if (!existing) return fail(res, 'ICU record not found', 404);
  const updated = await prisma.iCURecord.update({
    where: { id },
    data: {
      ...(b.sofaScore !== undefined ? { sofaScore: Number(b.sofaScore) } : {}),
      ...(b.news2Score !== undefined ? { news2Score: Number(b.news2Score) } : {}),
      ...(b.notes !== undefined ? { notes: String(b.notes) } : {}),
    },
  });
  const prev = (await getMetaMap<IcuMeta>('icu_meta', [id])).get(id) ?? {};
  await setMeta('icu_meta', id, {
    ...prev,
    ...(b.gcs !== undefined ? { gcs: Number(b.gcs) } : {}),
    ...(b.spo2 !== undefined ? { spo2: Number(b.spo2) } : {}),
    ...(b.abgPh !== undefined ? { abgPh: b.abgPh } : {}),
    ...(b.abgPao2 !== undefined ? { abgPao2: b.abgPao2 } : {}),
    ...(b.abgPaco2 !== undefined ? { abgPaco2: b.abgPaco2 } : {}),
    ...(b.abgLactate !== undefined ? { abgLactate: b.abgLactate } : {}),
    ...(b.infusions !== undefined ? { infusions: b.infusions } : {}),
    ...(b.fluidInMl !== undefined ? { fluidInMl: Number(b.fluidInMl) } : {}),
    ...(b.fluidOutMl !== undefined ? { fluidOutMl: Number(b.fluidOutMl) } : {}),
    ...(b.bedLabel !== undefined ? { bedLabel: b.bedLabel } : {}),
  });
  return ok(res, updated);
});

router.post('/icu/ventilators', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.patientId || !b.mode) return fail(res, 'Patient and mode required', 400);
  const v = await prisma.ventilatorLog.create({
    data: {
      patientId: String(b.patientId),
      mode: String(b.mode),
      fio2: roundFio2(Number(b.fio2 ?? 0.4)),
      peep: Math.round(Number(b.peep ?? 6) * 10) / 10,
      tidalVolume: Math.round(Number(b.tidalVolume ?? 460)),
    },
  });
  return ok(res, v, 201);
});

// ============================================================================
// 32. Nursing Station
// ============================================================================
interface MarMeta {
  route?: string;
  frequency?: string;
  scheduledAt?: string;
  status?: 'SCHEDULED' | 'GIVEN' | 'HELD' | 'REFUSED' | 'MISSED';
  coSignedBy?: string;
  coSignedAt?: string;
  notes?: string;
}

function splitMedString(raw: string): { cleanMed: string; detectedRoute: string } {
  const match = String(raw ?? '').match(/\b(IV|PO|IM|SC|SL|INH|PR|TOP)\b/i);
  const detectedRoute = match ? match[1].toUpperCase() : 'PO';
  const cleanMed = String(raw ?? '').replace(/\b(IV|PO|IM|SC|SL|INH|PR|TOP)\b/gi, '').replace(/\s{2,}/g, ' ').trim();
  return { cleanMed: cleanMed || raw, detectedRoute };
}

router.get('/nursing', async (_req, res) => {
  const [carePlans, mar, vitals, handovers] = await Promise.all([
    prisma.nursingCarePlan.findMany({ orderBy: { createdAt: 'desc' }, take: 50 }),
    prisma.mARRecord.findMany({ orderBy: { administeredAt: 'desc' }, take: 60 }),
    prisma.vital.findMany({ orderBy: { recordedAt: 'desc' }, take: 25 }),
    getSettingJson<any[]>('nursing_handovers', []),
  ]);
  const [pMap, marMeta] = await Promise.all([
    buildPatientMap([
      ...carePlans.map((c) => c.patientId),
      ...mar.map((m) => m.patientId),
      ...vitals.map((v) => v.patientId),
    ]),
    getMetaMap<MarMeta>('mar_meta', mar.map((m) => m.id)),
  ]);
  const enrichedPlans = attachPatient(carePlans, pMap);
  const enrichedMar = attachPatient(mar, pMap).map((m) => {
    const meta = marMeta.get(m.id) ?? {};
    const split = splitMedString(m.medication);
    return {
      ...m,
      medicationClean: split.cleanMed,
      route: meta.route ?? split.detectedRoute,
      frequency: meta.frequency ?? 'q8h',
      scheduledAt: meta.scheduledAt ?? m.administeredAt.toISOString(),
      status: meta.status ?? 'GIVEN',
      coSignedBy: meta.coSignedBy ?? null,
      coSignedAt: meta.coSignedAt ?? null,
      notes: meta.notes ?? null,
    };
  });
  const enrichedVitals = attachPatient(vitals, pMap);
  return ok(res, { carePlans: enrichedPlans, mar: enrichedMar, vitals: enrichedVitals, handovers });
});

router.post('/nursing/plans', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.patientId || !b.plan) return fail(res, 'Patient and care plan required', 400);
  const rec = await prisma.nursingCarePlan.create({
    data: { patientId: String(b.patientId), plan: String(b.plan).trim(), status: String(b.status || 'ACTIVE') },
  });
  return ok(res, rec, 201);
});

router.patch('/nursing/plans/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const b = req.body ?? {};
  const rec = await prisma.nursingCarePlan.update({
    where: { id },
    data: {
      ...(b.plan !== undefined ? { plan: String(b.plan).trim() } : {}),
      ...(b.status !== undefined ? { status: String(b.status) } : {}),
    },
  });
  return ok(res, rec);
});

router.post('/nursing/mar', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.patientId || !b.medication || !b.dose) return fail(res, 'Patient, medication, and dose required', 400);
  const rec = await prisma.mARRecord.create({
    data: {
      patientId: String(b.patientId),
      medication: String(b.medication).trim(),
      dose: String(b.dose).trim(),
      administeredBy: b.administeredBy ? String(b.administeredBy) : (req.user?.email ?? 'Nurse on Duty'),
      administeredAt: b.administeredAt ? new Date(String(b.administeredAt)) : new Date(),
    },
  });
  await setMeta('mar_meta', rec.id, {
    route: b.route || 'PO',
    frequency: b.frequency || 'q8h',
    scheduledAt: b.scheduledAt || rec.administeredAt.toISOString(),
    status: b.status || 'GIVEN',
    notes: b.notes || undefined,
  });
  return ok(res, rec, 201);
});

router.patch('/nursing/mar/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const b = req.body ?? {};
  const prev = (await getMetaMap<MarMeta>('mar_meta', [id])).get(id) ?? {};
  const next: MarMeta = {
    ...prev,
    ...(b.status !== undefined ? { status: b.status } : {}),
    ...(b.notes !== undefined ? { notes: b.notes } : {}),
    ...(b.coSign ? { coSignedBy: req.user?.email ?? 'Charge Nurse', coSignedAt: new Date().toISOString() } : {}),
  };
  await setMeta('mar_meta', id, next);
  return ok(res, next);
});

router.post('/nursing/handovers', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.situation || !b.recommendation) return fail(res, 'SBAR situation and recommendation required', 400);
  const list = await getSettingJson<any[]>('nursing_handovers', []);
  const entry = {
    id: `sbar-${Date.now()}`,
    shift: b.shift || 'Morning → Evening',
    patientId: b.patientId || null,
    patientLabel: b.patientLabel || 'General Ward',
    situation: String(b.situation),
    background: String(b.background || ''),
    assessment: String(b.assessment || ''),
    recommendation: String(b.recommendation),
    author: req.user?.email ?? 'Charge Nurse',
    createdAt: new Date().toISOString(),
  };
  await setSettingJson('nursing_handovers', [entry, ...list].slice(0, 30));
  return ok(res, entry, 201);
});

// ============================================================================
// 33. Blood Bank & Transfusion
// ============================================================================
interface BloodDonorMeta { ttiStatus?: 'NEGATIVE' | 'REACTIVE' | 'PENDING'; eligible?: boolean; hemoglobin?: number; deferredReason?: string }
interface BloodUnitMeta { collectedAt?: string; storageTempC?: number; recipientName?: string; issuedAt?: string; reaction?: string; volumeMl?: number }
interface CrossmatchMeta { method?: string; performedBy?: string; status?: 'COMPATIBLE' | 'INCOMPATIBLE' | 'ISSUED'; reaction?: string; notes?: string }

router.get('/blood-bank', async (_req, res) => {
  const [donors, units, crossmatches, coldChain, requests] = await Promise.all([
    prisma.bloodDonor.findMany({ orderBy: { createdAt: 'desc' }, take: 50 }),
    prisma.bloodUnit.findMany({ orderBy: { expiryDate: 'asc' }, take: 80 }),
    prisma.crossmatch.findMany({ orderBy: { testedAt: 'desc' }, take: 40 }),
    getSettingJson<any[]>('bb_cold_chain', []),
    getSettingJson<any[]>('bb_requests', []),
  ]);
  const [donorMeta, unitMeta, cmMeta, pMap] = await Promise.all([
    getMetaMap<BloodDonorMeta>('bb_donor_meta', donors.map((d) => d.id)),
    getMetaMap<BloodUnitMeta>('bb_unit_meta', units.map((u) => u.id)),
    getMetaMap<CrossmatchMeta>('bb_cm_meta', crossmatches.map((c) => c.id)),
    buildPatientMap(crossmatches.map((c) => c.patientId)),
  ]);
  const unitMap = new Map(units.map((u) => [u.id, u]));
  const enrichedDonors = donors.map((d) => {
    const m = donorMeta.get(d.id) ?? {};
    return { ...d, ttiStatus: m.ttiStatus ?? 'NEGATIVE', eligible: m.eligible ?? true, hemoglobin: m.hemoglobin ?? 13.8, deferredReason: m.deferredReason ?? null };
  });
  const enrichedUnits = units.map((u) => {
    const m = unitMeta.get(u.id) ?? {};
    const daysToExpiry = Math.ceil((new Date(u.expiryDate).getTime() - Date.now()) / 86400000);
    return { ...u, daysToExpiry, volumeMl: m.volumeMl ?? (u.component === 'FFP' ? 250 : 350), storageTempC: m.storageTempC ?? (u.component === 'FFP' ? -24.5 : 3.8), recipientName: m.recipientName ?? null, issuedAt: m.issuedAt ?? null, reaction: m.reaction ?? null };
  });
  const enrichedCrossmatches = attachPatient(crossmatches, pMap).map((c) => {
    const u = unitMap.get(c.unitId);
    const m = cmMeta.get(c.id) ?? {};
    return {
      ...c,
      bagCode: u?.bagCode ?? c.unitId,
      bloodGroup: u?.bloodGroup ?? '—',
      component: u?.component ?? '—',
      method: m.method ?? 'IAT / Gel Card',
      performedBy: m.performedBy ?? 'Blood Bank Officer',
      status: m.status ?? (c.compatible ? 'COMPATIBLE' : 'INCOMPATIBLE'),
      reaction: m.reaction ?? 'None',
      notes: m.notes ?? null,
    };
  });
  const inventoryByGroup: Record<string, number> = {};
  for (const g of ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']) inventoryByGroup[g] = 0;
  for (const u of enrichedUnits) {
    if (u.status === 'AVAILABLE' && u.daysToExpiry >= 0) inventoryByGroup[u.bloodGroup] = (inventoryByGroup[u.bloodGroup] ?? 0) + 1;
  }
  return ok(res, { donors: enrichedDonors, units: enrichedUnits, crossmatches: enrichedCrossmatches, inventoryByGroup, coldChain, requests });
});

router.post('/blood-bank/donors', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.fullName || !b.bloodGroup || !b.phone) return fail(res, 'Name, blood group, and phone required', 400);
  const d = await prisma.bloodDonor.create({
    data: { fullName: String(b.fullName).trim(), bloodGroup: String(b.bloodGroup), phone: String(b.phone), lastDonated: b.lastDonated ? new Date(String(b.lastDonated)) : null },
  });
  await setMeta('bb_donor_meta', d.id, { ttiStatus: b.ttiStatus || 'NEGATIVE', eligible: b.ttiStatus !== 'REACTIVE', hemoglobin: b.hemoglobin ? Number(b.hemoglobin) : 13.8 });
  return ok(res, d, 201);
});

router.post('/blood-bank/units', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.bagCode || !b.bloodGroup || !b.component || !b.expiryDate) return fail(res, 'Bag code, group, component, and expiry required', 400);
  const u = await prisma.bloodUnit.create({
    data: { bagCode: String(b.bagCode).trim().toUpperCase(), bloodGroup: String(b.bloodGroup), component: String(b.component), expiryDate: new Date(String(b.expiryDate)), status: String(b.status || 'AVAILABLE') },
  });
  await setMeta('bb_unit_meta', u.id, { volumeMl: Number(b.volumeMl || 350), storageTempC: b.component === 'FFP' ? -24.5 : 3.8 });
  return ok(res, u, 201);
});

router.patch('/blood-bank/units/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const b = req.body ?? {};
  const u = await prisma.bloodUnit.update({ where: { id }, data: { ...(b.status ? { status: String(b.status) } : {}) } });
  const prev = (await getMetaMap<BloodUnitMeta>('bb_unit_meta', [id])).get(id) ?? {};
  await setMeta('bb_unit_meta', id, {
    ...prev,
    ...(b.recipientName !== undefined ? { recipientName: b.recipientName } : {}),
    ...(b.status === 'TRANSFUSED' || b.status === 'ISSUED' ? { issuedAt: new Date().toISOString() } : {}),
    ...(b.reaction !== undefined ? { reaction: b.reaction } : {}),
  });
  return ok(res, u);
});

router.post('/blood-bank/crossmatches', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.patientId || !b.unitId) return fail(res, 'Patient and blood unit required', 400);
  const compatible = b.compatible === true || b.compatible === 'true';
  const cm = await prisma.crossmatch.create({
    data: { patientId: String(b.patientId), unitId: String(b.unitId), compatible },
  });
  await setMeta('bb_cm_meta', cm.id, {
    method: b.method || 'IAT / Gel Card',
    performedBy: req.user?.email ?? 'Blood Bank Officer',
    status: compatible ? 'COMPATIBLE' : 'INCOMPATIBLE',
    reaction: 'None',
    notes: b.notes || undefined,
  });
  if (compatible) {
    await prisma.bloodUnit.update({ where: { id: String(b.unitId) }, data: { status: 'RESERVED' } }).catch(() => {});
  }
  return ok(res, cm, 201);
});

router.patch('/blood-bank/crossmatches/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const b = req.body ?? {};
  const prev = (await getMetaMap<CrossmatchMeta>('bb_cm_meta', [id])).get(id) ?? {};
  const next = { ...prev, ...(b.status ? { status: b.status } : {}), ...(b.reaction !== undefined ? { reaction: b.reaction } : {}), ...(b.notes !== undefined ? { notes: b.notes } : {}) };
  await setMeta('bb_cm_meta', id, next);
  if (b.status === 'ISSUED') {
    const cm = await prisma.crossmatch.findUnique({ where: { id } });
    if (cm) await prisma.bloodUnit.update({ where: { id: cm.unitId }, data: { status: 'TRANSFUSED' } }).catch(() => {});
  }
  return ok(res, next);
});

router.post('/blood-bank/cold-chain', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  const list = await getSettingJson<any[]>('bb_cold_chain', []);
  const temp = Number(b.tempC ?? 4.0);
  const isFreezer = String(b.unitName || '').toLowerCase().includes('freezer') || String(b.unitName || '').toLowerCase().includes('ffp');
  const inRange = isFreezer ? (temp <= -18 && temp >= -35) : (temp >= 2 && temp <= 6);
  const entry = {
    id: `cc-${Date.now()}`,
    unitName: b.unitName || 'PRBC Fridge A',
    tempC: Math.round(temp * 10) / 10,
    targetRange: isFreezer ? '-30°C to -18°C' : '2°C to 6°C',
    inRange,
    recordedBy: req.user?.email ?? 'Blood Bank Officer',
    recordedAt: new Date().toISOString(),
  };
  await setSettingJson('bb_cold_chain', [entry, ...list].slice(0, 40));
  return ok(res, entry, 201);
});

router.post('/blood-bank/requests', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.patientName || !b.bloodGroup || !b.component) return fail(res, 'Patient, blood group, and component required', 400);
  const list = await getSettingJson<any[]>('bb_requests', []);
  const entry = {
    id: `req-${Date.now()}`,
    patientId: b.patientId || null,
    patientName: String(b.patientName),
    bloodGroup: String(b.bloodGroup),
    component: String(b.component),
    units: Number(b.units || 1),
    urgency: String(b.urgency || 'ROUTINE'),
    status: 'PENDING',
    requestedAt: new Date().toISOString(),
  };
  await setSettingJson('bb_requests', [entry, ...list].slice(0, 40));
  return ok(res, entry, 201);
});

// ============================================================================
// 34. Dialysis / Renal Care
// ============================================================================
interface DialysisMeta {
  durationMin?: number;
  dialyzer?: string;
  dryWeightKg?: number;
  preWeightKg?: number;
  postWeightKg?: number;
  ufMl?: number;
  qbMlMin?: number;
  qdMlMin?: number;
  vascularAccess?: string;
  preBp?: string;
  midBp?: string;
  postBp?: string;
  pulse?: number;
}

router.get('/dialysis', async (_req, res) => {
  const rows = await prisma.dialysisSession.findMany({ orderBy: { sessionDate: 'desc' }, take: 50 });
  const [pMap, metaMap] = await Promise.all([
    buildPatientMap(rows.map((r) => r.patientId)),
    getMetaMap<DialysisMeta>('dialysis_meta', rows.map((r) => r.id)),
  ]);
  const enriched = attachPatient(rows, pMap).map((r) => ({ ...r, ...(metaMap.get(r.id) ?? {}) }));
  return ok(res, enriched);
});

router.post('/dialysis', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.patientId || !b.machineCode) return fail(res, 'Patient and machine code required', 400);
  const rec = await prisma.dialysisSession.create({
    data: {
      patientId: String(b.patientId),
      machineCode: String(b.machineCode).trim(),
      zone: String(b.zone || 'NEGATIVE'),
      ktvValue: b.ktvValue !== undefined && b.ktvValue !== '' ? Math.round(Number(b.ktvValue) * 100) / 100 : null,
      sessionDate: b.sessionDate ? new Date(String(b.sessionDate)) : new Date(),
      notes: b.notes ? String(b.notes) : null,
    },
  });
  await setMeta('dialysis_meta', rec.id, {
    durationMin: Number(b.durationMin || 240),
    dialyzer: b.dialyzer || 'FX-80 High Flux',
    dryWeightKg: b.dryWeightKg ? Number(b.dryWeightKg) : undefined,
    preWeightKg: b.preWeightKg ? Number(b.preWeightKg) : undefined,
    postWeightKg: b.postWeightKg ? Number(b.postWeightKg) : undefined,
    ufMl: b.ufMl ? Number(b.ufMl) : undefined,
    qbMlMin: b.qbMlMin ? Number(b.qbMlMin) : 300,
    qdMlMin: b.qdMlMin ? Number(b.qdMlMin) : 500,
    vascularAccess: b.vascularAccess || 'AV Fistula (Left Forearm)',
    preBp: b.preBp || '138/84',
    midBp: b.midBp || '126/78',
    postBp: b.postBp || '122/76',
    pulse: b.pulse ? Number(b.pulse) : 78,
  });
  return ok(res, rec, 201);
});

router.patch('/dialysis/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const b = req.body ?? {};
  const rec = await prisma.dialysisSession.update({
    where: { id },
    data: {
      ...(b.zone ? { zone: String(b.zone) } : {}),
      ...(b.ktvValue !== undefined && b.ktvValue !== '' ? { ktvValue: Math.round(Number(b.ktvValue) * 100) / 100 } : {}),
      ...(b.notes !== undefined ? { notes: String(b.notes) } : {}),
    },
  });
  const prev = (await getMetaMap<DialysisMeta>('dialysis_meta', [id])).get(id) ?? {};
  await setMeta('dialysis_meta', id, { ...prev, ...b });
  return ok(res, rec);
});

// ============================================================================
// 35. Oncology / Chemotherapy
// ============================================================================
interface ChemoMeta {
  diagnosis?: string;
  tnmStage?: string;
  heightCm?: number;
  weightKg?: number;
  bsaM2?: number;
  doseMgPerM2?: number;
  calculatedDoseMg?: number;
  anc?: number;
  platelets?: number;
  alt?: number;
  bilirubin?: number;
  labCleared?: boolean;
  cycleDate?: string;
  nextCycleDate?: string;
  infusionChair?: string;
  ctcaeGrade?: number;
  pharmacySignedBy?: string;
  pharmacySignedAt?: string;
}

router.get('/oncology', async (_req, res) => {
  const rows = await prisma.chemoProtocol.findMany({ orderBy: { createdAt: 'desc' }, take: 50 });
  const [pMap, metaMap] = await Promise.all([
    buildPatientMap(rows.map((r) => r.patientId)),
    getMetaMap<ChemoMeta>('chemo_meta', rows.map((r) => r.id)),
  ]);
  const enriched = attachPatient(rows, pMap).map((r) => {
    const m = metaMap.get(r.id) ?? {};
    const anc = m.anc ?? 2.4;
    const platelets = m.platelets ?? 195;
    const alt = m.alt ?? 28;
    const bilirubin = m.bilirubin ?? 0.8;
    const labCleared = m.labCleared ?? (anc >= 1.5 && platelets >= 100 && alt <= 120 && bilirubin <= 1.5);
    return { ...r, ...m, anc, platelets, alt, bilirubin, labCleared };
  });
  return ok(res, enriched);
});

router.post('/oncology', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.patientId || !b.regimen) return fail(res, 'Patient and regimen required', 400);
  const h = Number(b.heightCm || 168);
  const w = Number(b.weightKg || 68);
  const bsa = Math.round(Math.sqrt((h * w) / 3600) * 100) / 100;
  const dosePerM2 = Number(b.doseMgPerM2 || 85);
  const rec = await prisma.chemoProtocol.create({
    data: {
      patientId: String(b.patientId),
      regimen: String(b.regimen).trim(),
      cycle: Number(b.cycle || 1),
      totalCycles: Number(b.totalCycles || 6),
      toxicity: b.toxicity || (Number(b.ctcaeGrade || 0) === 0 ? 'None' : `Grade ${b.ctcaeGrade}`),
      status: String(b.status || 'ACTIVE'),
    },
  });
  const anc = Number(b.anc ?? 2.2);
  const platelets = Number(b.platelets ?? 180);
  const alt = Number(b.alt ?? 32);
  const bilirubin = Number(b.bilirubin ?? 0.8);
  await setMeta('chemo_meta', rec.id, {
    diagnosis: b.diagnosis || 'Solid Tumor Protocol',
    tnmStage: b.tnmStage || 'Stage II (T2N0M0)',
    heightCm: h,
    weightKg: w,
    bsaM2: bsa,
    doseMgPerM2: dosePerM2,
    calculatedDoseMg: Math.round(bsa * dosePerM2),
    anc,
    platelets,
    alt,
    bilirubin,
    labCleared: anc >= 1.5 && platelets >= 100 && alt <= 120 && bilirubin <= 1.5,
    cycleDate: b.cycleDate || new Date().toISOString().slice(0, 10),
    nextCycleDate: b.nextCycleDate || new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
    infusionChair: b.infusionChair || 'Chair A-02',
    ctcaeGrade: Number(b.ctcaeGrade || 0),
  });
  return ok(res, rec, 201);
});

router.patch('/oncology/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const b = req.body ?? {};
  const rec = await prisma.chemoProtocol.update({
    where: { id },
    data: {
      ...(b.cycle !== undefined ? { cycle: Number(b.cycle) } : {}),
      ...(b.status !== undefined ? { status: String(b.status) } : {}),
      ...(b.toxicity !== undefined ? { toxicity: String(b.toxicity) } : {}),
    },
  });
  const prev = (await getMetaMap<ChemoMeta>('chemo_meta', [id])).get(id) ?? {};
  await setMeta('chemo_meta', id, {
    ...prev,
    ...(b.ctcaeGrade !== undefined ? { ctcaeGrade: Number(b.ctcaeGrade) } : {}),
    ...(b.pharmacySignOff ? { pharmacySignedBy: req.user?.email ?? 'Clinical Pharmacist', pharmacySignedAt: new Date().toISOString() } : {}),
  });
  return ok(res, rec);
});

// ============================================================================
// 36. Maternity / Antenatal
// ============================================================================
interface PregMeta { highRisk?: boolean; riskFactors?: string; ultrasoundLog?: string; deliveryMode?: string; apgar1?: number; apgar5?: number; birthWeightKg?: number; deliveredAt?: string }
interface VisitMeta { fundalHeightCm?: number; presentation?: string; urineProtein?: string }

router.get('/maternity', async (_req, res) => {
  const [pregnancies, visits] = await Promise.all([
    prisma.pregnancyRecord.findMany({ orderBy: { createdAt: 'desc' }, take: 50 }),
    prisma.antenatalVisit.findMany({ orderBy: { visitDate: 'desc' }, take: 80 }),
  ]);
  const [pMap, pregMeta, visitMeta] = await Promise.all([
    buildPatientMap(pregnancies.map((p) => p.patientId)),
    getMetaMap<PregMeta>('preg_meta', pregnancies.map((p) => p.id)),
    getMetaMap<VisitMeta>('anc_visit_meta', visits.map((v) => v.id)),
  ]);
  const enrichedPreg = attachPatient(pregnancies, pMap).map((p) => {
    const gaWeeks = Math.max(0, Math.min(44, Math.floor((Date.now() - new Date(p.lmpDate).getTime()) / (7 * 86400000))));
    return { ...p, gestationWeeksNow: gaWeeks, ...(pregMeta.get(p.id) ?? {}) };
  });
  const pregLookup = new Map(enrichedPreg.map((p) => [p.id, p]));
  const enrichedVisits = visits.map((v) => {
    const parent = pregLookup.get(v.pregnancyRecordId);
    return {
      ...v,
      patientId: parent?.patientId ?? null,
      patientName: parent?.patientName ?? 'Unknown Patient',
      patientCode: parent?.patientCode ?? '—',
      ...(visitMeta.get(v.id) ?? {}),
    };
  });
  return ok(res, { pregnancies: enrichedPreg, visits: enrichedVisits });
});

router.post('/maternity/pregnancies', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.patientId || !b.lmpDate) return fail(res, 'Patient and LMP date required', 400);
  const lmp = new Date(String(b.lmpDate));
  const edd = b.eddDate ? new Date(String(b.eddDate)) : new Date(lmp.getTime() + 280 * 86400000);
  const rec = await prisma.pregnancyRecord.create({
    data: {
      patientId: String(b.patientId),
      lmpDate: lmp,
      eddDate: edd,
      gravida: Number(b.gravida || 1),
      para: Number(b.para || 0),
      status: String(b.status || 'ACTIVE'),
    },
  });
  await setMeta('preg_meta', rec.id, {
    highRisk: Boolean(b.highRisk),
    riskFactors: b.riskFactors || undefined,
    ultrasoundLog: b.ultrasoundLog || undefined,
  });
  return ok(res, rec, 201);
});

router.patch('/maternity/pregnancies/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const b = req.body ?? {};
  const rec = await prisma.pregnancyRecord.update({
    where: { id },
    data: { ...(b.status ? { status: String(b.status) } : {}) },
  });
  const prev = (await getMetaMap<PregMeta>('preg_meta', [id])).get(id) ?? {};
  await setMeta('preg_meta', id, {
    ...prev,
    ...(b.highRisk !== undefined ? { highRisk: Boolean(b.highRisk) } : {}),
    ...(b.riskFactors !== undefined ? { riskFactors: b.riskFactors } : {}),
    ...(b.ultrasoundLog !== undefined ? { ultrasoundLog: b.ultrasoundLog } : {}),
    ...(b.deliveryMode !== undefined ? { deliveryMode: b.deliveryMode } : {}),
    ...(b.apgar1 !== undefined ? { apgar1: Number(b.apgar1) } : {}),
    ...(b.apgar5 !== undefined ? { apgar5: Number(b.apgar5) } : {}),
    ...(b.birthWeightKg !== undefined ? { birthWeightKg: Number(b.birthWeightKg) } : {}),
    ...(b.deliveredAt !== undefined ? { deliveredAt: b.deliveredAt } : {}),
  });
  return ok(res, rec);
});

router.post('/maternity/visits', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.pregnancyRecordId || !b.gestationWeeks) return fail(res, 'Pregnancy record and gestation weeks required', 400);
  const rec = await prisma.antenatalVisit.create({
    data: {
      pregnancyRecordId: String(b.pregnancyRecordId),
      gestationWeeks: Number(b.gestationWeeks),
      weightKg: b.weightKg ? Number(b.weightKg) : null,
      bloodPressure: b.bloodPressure || null,
      fetalHeartRate: b.fetalHeartRate ? Number(b.fetalHeartRate) : null,
      notes: b.notes || null,
    },
  });
  await setMeta('anc_visit_meta', rec.id, {
    fundalHeightCm: b.fundalHeightCm ? Number(b.fundalHeightCm) : undefined,
    presentation: b.presentation || 'Cephalic',
    urineProtein: b.urineProtein || 'Negative',
  });
  return ok(res, rec, 201);
});

// ============================================================================
// 37. Dental
// ============================================================================
interface DentalMeta { surfaces?: string[]; cdtCode?: string; providerName?: string; xrayFile?: string; status?: 'PLANNED' | 'IN_PROGRESS' | 'COMPLETED' }

router.get('/dental', async (_req, res) => {
  const rows = await prisma.toothChart.findMany({ orderBy: { updatedAt: 'desc' }, take: 100 });
  const [pMap, metaMap] = await Promise.all([
    buildPatientMap(rows.map((r) => r.patientId)),
    getMetaMap<DentalMeta>('dental_meta', rows.map((r) => r.id)),
  ]);
  const enriched = attachPatient(rows, pMap).map((r) => ({ ...r, ...(metaMap.get(r.id) ?? {}) }));
  return ok(res, enriched);
});

router.post('/dental', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.patientId || !b.toothNumber || !b.condition) return fail(res, 'Patient, tooth number, and condition required', 400);
  const rec = await prisma.toothChart.create({
    data: {
      patientId: String(b.patientId),
      toothNumber: Number(b.toothNumber),
      condition: String(b.condition),
      procedure: b.procedure ? String(b.procedure) : null,
    },
  });
  await setMeta('dental_meta', rec.id, {
    surfaces: Array.isArray(b.surfaces) ? b.surfaces : [],
    cdtCode: b.cdtCode || undefined,
    providerName: b.providerName || req.user?.email || 'Dental Surgeon',
    xrayFile: b.xrayFile || undefined,
    status: b.status || 'PLANNED',
  });
  return ok(res, rec, 201);
});

router.patch('/dental/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const b = req.body ?? {};
  const rec = await prisma.toothChart.update({
    where: { id },
    data: {
      ...(b.condition !== undefined ? { condition: String(b.condition) } : {}),
      ...(b.procedure !== undefined ? { procedure: String(b.procedure) } : {}),
    },
  });
  const prev = (await getMetaMap<DentalMeta>('dental_meta', [id])).get(id) ?? {};
  await setMeta('dental_meta', id, { ...prev, ...(b.surfaces ? { surfaces: b.surfaces } : {}), ...(b.cdtCode !== undefined ? { cdtCode: b.cdtCode } : {}), ...(b.providerName !== undefined ? { providerName: b.providerName } : {}), ...(b.xrayFile !== undefined ? { xrayFile: b.xrayFile } : {}), ...(b.status !== undefined ? { status: b.status } : {}) });
  return ok(res, rec);
});

router.delete('/dental/:id', async (req: AuthRequest, res) => {
  await prisma.toothChart.delete({ where: { id: String(req.params.id) } });
  return ok(res, { deleted: true });
});

// ============================================================================
// 38. Ophthalmology
// ============================================================================
interface EyeMeta {
  ucvaRight?: string; ucvaLeft?: string; bcvaRight?: string; bcvaLeft?: string;
  odSphere?: string; odCyl?: string; odAxis?: string; odAdd?: string;
  osSphere?: string; osCyl?: string; osAxis?: string; osAdd?: string;
  pdMm?: string; slitLampNotes?: string; fundusNotes?: string; examiner?: string;
}

router.get('/ophthalmology', async (_req, res) => {
  const rows = await prisma.eyeRecord.findMany({ orderBy: { recordedAt: 'desc' }, take: 50 });
  const [pMap, metaMap] = await Promise.all([
    buildPatientMap(rows.map((r) => r.patientId)),
    getMetaMap<EyeMeta>('eye_meta', rows.map((r) => r.id)),
  ]);
  const enriched = attachPatient(rows, pMap).map((r) => {
    const m = metaMap.get(r.id) ?? {};
    const elevatedIop = Number(r.iopRight ?? 0) > 21 || Number(r.iopLeft ?? 0) > 21;
    return { ...r, ...m, elevatedIop };
  });
  return ok(res, enriched);
});

router.post('/ophthalmology', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.patientId) return fail(res, 'Patient is required', 400);
  const summaryRx = b.prescription || `OD ${b.odSphere || 'Plano'} ${b.odCyl ? b.odCyl + 'x' + (b.odAxis || '180') : ''} | OS ${b.osSphere || 'Plano'} ${b.osCyl ? b.osCyl + 'x' + (b.osAxis || '180') : ''}${b.pdMm ? ' PD ' + b.pdMm + 'mm' : ''}`.trim();
  const rec = await prisma.eyeRecord.create({
    data: {
      patientId: String(b.patientId),
      vaRight: b.bcvaRight || b.vaRight || null,
      vaLeft: b.bcvaLeft || b.vaLeft || null,
      iopRight: b.iopRight !== undefined && b.iopRight !== '' ? Number(b.iopRight) : null,
      iopLeft: b.iopLeft !== undefined && b.iopLeft !== '' ? Number(b.iopLeft) : null,
      prescription: summaryRx,
    },
  });
  await setMeta('eye_meta', rec.id, {
    ucvaRight: b.ucvaRight || b.vaRight || '',
    ucvaLeft: b.ucvaLeft || b.vaLeft || '',
    bcvaRight: b.bcvaRight || b.vaRight || '',
    bcvaLeft: b.bcvaLeft || b.vaLeft || '',
    odSphere: b.odSphere || 'Plano',
    odCyl: b.odCyl || '',
    odAxis: b.odAxis || '',
    odAdd: b.odAdd || '',
    osSphere: b.osSphere || 'Plano',
    osCyl: b.osCyl || '',
    osAxis: b.osAxis || '',
    osAdd: b.osAdd || '',
    pdMm: b.pdMm || '63',
    slitLampNotes: b.slitLampNotes || '',
    fundusNotes: b.fundusNotes || '',
    examiner: b.examiner || req.user?.email || 'Ophthalmologist',
  });
  return ok(res, rec, 201);
});

// ============================================================================
// Helper: resolve Employee/Staff display info
// ============================================================================
async function buildStaffMap(staffIds: (string | undefined)[]) {
  const uniq = Array.from(new Set(staffIds.filter((x): x is string => Boolean(x))));
  if (uniq.length === 0) return new Map<string, { name: string; code: string; designation: string }>();
  const rows = await prisma.employee.findMany({
    where: { id: { in: uniq } },
    select: { id: true, firstName: true, lastName: true, employeeCode: true, designation: true },
  });
  const map = new Map<string, { name: string; code: string; designation: string }>();
  for (const e of rows) {
    map.set(e.id, { name: `${e.firstName} ${e.lastName}`, code: e.employeeCode, designation: e.designation });
  }
  return map;
}

// ============================================================================
// 39. Physiotherapy & Rehab
// ============================================================================
interface PhysioMeta {
  therapistId?: string;
  therapistName?: string;
  durationMin?: number;
  sessionNumber?: number;
  totalSessions?: number;
  vasPre?: number;
  vasPost?: number;
  romMetric?: string;
  attendanceStatus?: 'SCHEDULED' | 'ATTENDED' | 'MISSED' | 'CANCELLED';
  homeExercisePlan?: string;
  modality?: string;
}

router.get('/physio', async (_req, res) => {
  const rows = await prisma.physioSession.findMany({ orderBy: { sessionAt: 'desc' }, take: 60 });
  const [pMap, metaMap] = await Promise.all([
    buildPatientMap(rows.map((r) => r.patientId)),
    getMetaMap<PhysioMeta>('physio_meta', rows.map((r) => r.id)),
  ]);
  const staffMap = await buildStaffMap(Array.from(metaMap.values()).map((m) => m.therapistId));
  const enriched = attachPatient(rows, pMap).map((r) => {
    const m = metaMap.get(r.id) ?? {};
    const staff = m.therapistId ? staffMap.get(m.therapistId) : undefined;
    return {
      ...r,
      ...m,
      therapistName: m.therapistName ?? staff?.name ?? r.therapist ?? 'Unassigned',
      therapistCode: (m as any).therapistCode ?? staff?.code ?? null,
      therapistDesignation: (m as any).therapistDesignation ?? staff?.designation ?? 'Physiotherapist',
      durationMin: m.durationMin ?? 45,
      sessionNumber: m.sessionNumber ?? 1,
      totalSessions: m.totalSessions ?? 8,
      vasPre: m.vasPre ?? 6,
      vasPost: m.vasPost ?? 4,
      attendanceStatus: m.attendanceStatus ?? 'ATTENDED',
    };
  });
  return ok(res, enriched);
});

router.post('/physio', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.patientId || !b.plan) return fail(res, 'Patient and treatment plan required', 400);
  let therapistLabel = b.therapistName || b.therapist || 'Physiotherapist';
  if (b.therapistId) {
    const emp = await prisma.employee.findUnique({ where: { id: String(b.therapistId) }, select: { firstName: true, lastName: true } });
    if (emp) therapistLabel = `${emp.firstName} ${emp.lastName}`;
  }
  const rec = await prisma.physioSession.create({
    data: {
      patientId: String(b.patientId),
      therapist: therapistLabel,
      plan: String(b.plan).trim(),
      outcome: b.outcome ? String(b.outcome).trim() : null,
      sessionAt: b.sessionAt ? new Date(String(b.sessionAt)) : new Date(),
    },
  });
  await setMeta('physio_meta', rec.id, {
    therapistId: b.therapistId || undefined,
    therapistName: therapistLabel,
    durationMin: Number(b.durationMin || 45),
    sessionNumber: Number(b.sessionNumber || 1),
    totalSessions: Number(b.totalSessions || 8),
    vasPre: b.vasPre !== undefined && b.vasPre !== '' ? Number(b.vasPre) : 6,
    vasPost: b.vasPost !== undefined && b.vasPost !== '' ? Number(b.vasPost) : 4,
    romMetric: b.romMetric || undefined,
    attendanceStatus: b.attendanceStatus || 'ATTENDED',
    homeExercisePlan: b.homeExercisePlan || undefined,
    modality: b.modality || undefined,
  });
  await writeAudit(req, 'CREATE', 'PhysioSession', rec.id, null, rec);
  return ok(res, rec, 201);
});

router.patch('/physio/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const b = req.body ?? {};
  const existing = await prisma.physioSession.findUnique({ where: { id } });
  if (!existing) return fail(res, 'Physio session not found', 404);
  const rec = await prisma.physioSession.update({
    where: { id },
    data: {
      ...(b.plan !== undefined ? { plan: String(b.plan).trim() } : {}),
      ...(b.outcome !== undefined ? { outcome: String(b.outcome).trim() } : {}),
      ...(b.therapist !== undefined ? { therapist: String(b.therapist) } : {}),
    },
  });
  const prev = (await getMetaMap<PhysioMeta>('physio_meta', [id])).get(id) ?? {};
  await setMeta('physio_meta', id, {
    ...prev,
    ...(b.attendanceStatus !== undefined ? { attendanceStatus: b.attendanceStatus } : {}),
    ...(b.vasPre !== undefined ? { vasPre: Number(b.vasPre) } : {}),
    ...(b.vasPost !== undefined ? { vasPost: Number(b.vasPost) } : {}),
    ...(b.romMetric !== undefined ? { romMetric: b.romMetric } : {}),
    ...(b.homeExercisePlan !== undefined ? { homeExercisePlan: b.homeExercisePlan } : {}),
    ...(b.sessionNumber !== undefined ? { sessionNumber: Number(b.sessionNumber) } : {}),
  });
  return ok(res, rec);
});

router.delete('/physio/:id', async (req: AuthRequest, res) => {
  await prisma.physioSession.delete({ where: { id: String(req.params.id) } });
  return ok(res, { deleted: true });
});

// ============================================================================
// 40. Dietary & Nutrition
// ============================================================================
interface DietMeta {
  allergies?: string;
  intolerances?: string;
  npo?: boolean;
  heightCm?: number;
  weightKg?: number;
  bmi?: number;
  screeningScore?: number;
  riskTier?: 'LOW' | 'MEDIUM' | 'HIGH';
  calorieTargetKcal?: number;
  proteinG?: number;
  carbsG?: number;
  fatG?: number;
  fluidMl?: number;
  mealTrayStatus?: 'PENDING' | 'PREPARING' | 'DELIVERED' | 'HELD_NPO';
  dietitianSignedBy?: string;
  dietitianSignedAt?: string;
}

function calcNutritionRisk(tool: string, score: number): 'LOW' | 'MEDIUM' | 'HIGH' {
  const t = String(tool || 'MUST').toUpperCase();
  if (t === 'MNA') {
    if (score >= 12) return 'LOW';
    if (score >= 8) return 'MEDIUM';
    return 'HIGH';
  }
  if (t === 'SGA') {
    if (score <= 1) return 'LOW';
    if (score === 2) return 'MEDIUM';
    return 'HIGH';
  }
  // MUST: 0 Low, 1 Medium, >=2 High
  if (score >= 2) return 'HIGH';
  if (score === 1) return 'MEDIUM';
  return 'LOW';
}

router.get('/dietary', async (_req, res) => {
  const rows = await prisma.dietOrder.findMany({ orderBy: { createdAt: 'desc' }, take: 60 });
  const [pMap, metaMap] = await Promise.all([
    buildPatientMap(rows.map((r) => r.patientId)),
    getMetaMap<DietMeta>('diet_meta', rows.map((r) => r.id)),
  ]);
  const enriched = attachPatient(rows, pMap).map((r) => {
    const m = metaMap.get(r.id) ?? {};
    const h = m.heightCm ?? 168;
    const w = m.weightKg ?? 66;
    const bmi = m.bmi ?? Math.round((w / ((h / 100) * (h / 100))) * 10) / 10;
    const score = m.screeningScore ?? 0;
    const riskTier = m.riskTier ?? calcNutritionRisk(r.screening || 'MUST', score);
    const npo = Boolean(m.npo);
    return {
      ...r,
      ...m,
      heightCm: h,
      weightKg: w,
      bmi,
      screeningScore: score,
      riskTier,
      npo,
      mealTrayStatus: npo ? 'HELD_NPO' : (m.mealTrayStatus ?? 'PENDING'),
      calorieTargetKcal: m.calorieTargetKcal ?? 1800,
      proteinG: m.proteinG ?? 75,
      carbsG: m.carbsG ?? 210,
      fatG: m.fatG ?? 60,
      fluidMl: m.fluidMl ?? 1800,
    };
  });
  return ok(res, enriched);
});

router.post('/dietary', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.patientId || !b.dietType) return fail(res, 'Patient and diet type required', 400);
  const tool = String(b.screening || 'MUST').toUpperCase();
  const h = Number(b.heightCm || 168);
  const w = Number(b.weightKg || 66);
  const bmi = h > 0 ? Math.round((w / ((h / 100) * (h / 100))) * 10) / 10 : 0;
  const score = Number(b.screeningScore ?? 0);
  const npo = Boolean(b.npo);
  const rec = await prisma.dietOrder.create({
    data: {
      patientId: String(b.patientId),
      dietType: npo ? 'NPO (Nil By Mouth)' : String(b.dietType).trim(),
      screening: tool,
      notes: b.notes ? String(b.notes).trim() : null,
    },
  });
  await setMeta('diet_meta', rec.id, {
    allergies: b.allergies ? String(b.allergies).trim() : undefined,
    intolerances: b.intolerances ? String(b.intolerances).trim() : undefined,
    npo,
    heightCm: h,
    weightKg: w,
    bmi,
    screeningScore: score,
    riskTier: calcNutritionRisk(tool, score),
    calorieTargetKcal: Number(b.calorieTargetKcal || 1800),
    proteinG: Number(b.proteinG || 75),
    carbsG: Number(b.carbsG || 210),
    fatG: Number(b.fatG || 60),
    fluidMl: Number(b.fluidMl || 1800),
    mealTrayStatus: npo ? 'HELD_NPO' : (b.mealTrayStatus || 'PENDING'),
  });
  return ok(res, rec, 201);
});

router.patch('/dietary/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const b = req.body ?? {};
  const prev = (await getMetaMap<DietMeta>('diet_meta', [id])).get(id) ?? {};
  const npo = b.npo !== undefined ? Boolean(b.npo) : Boolean(prev.npo);
  const next: DietMeta = {
    ...prev,
    ...(b.allergies !== undefined ? { allergies: b.allergies } : {}),
    ...(b.intolerances !== undefined ? { intolerances: b.intolerances } : {}),
    npo,
    ...(b.mealTrayStatus !== undefined ? { mealTrayStatus: npo ? 'HELD_NPO' : b.mealTrayStatus } : npo ? { mealTrayStatus: 'HELD_NPO' } : prev.mealTrayStatus === 'HELD_NPO' ? { mealTrayStatus: 'PENDING' } : {}),
    ...(b.dietitianSignOff ? { dietitianSignedBy: req.user?.email ?? 'Clinical Dietitian', dietitianSignedAt: new Date().toISOString() } : {}),
  };
  await setMeta('diet_meta', id, next);
  if (b.dietType !== undefined || b.notes !== undefined) {
    await prisma.dietOrder.update({
      where: { id },
      data: {
        ...(b.dietType !== undefined ? { dietType: String(b.dietType) } : {}),
        ...(b.notes !== undefined ? { notes: String(b.notes) } : {}),
      },
    });
  }
  return ok(res, next);
});

// ============================================================================
// 41. Endoscopy
// ============================================================================
interface EndoMeta {
  endoscopistId?: string;
  endoscopistName?: string;
  sedationDrug?: string;
  sedationDose?: string;
  bostonPrepScore?: number | null;
  biopsyTaken?: boolean;
  histopathologyStatus?: 'NOT_TAKEN' | 'PENDING' | 'BENIGN' | 'ABNORMAL' | 'REPORTED';
  histopathologyResult?: string;
  hldCycleId?: string;
  hldStatus?: 'STERILE_READY' | 'IN_REPROCESSING' | 'PASSED' | 'QUARANTINED';
  hldVerifiedBy?: string;
  hldVerifiedAt?: string;
  recoveryNotes?: string;
  complications?: string;
}

router.get('/endoscopy', async (_req, res) => {
  const rows = await prisma.endoscopyProcedure.findMany({ orderBy: { performedAt: 'desc' }, take: 60 });
  const [pMap, metaMap] = await Promise.all([
    buildPatientMap(rows.map((r) => r.patientId)),
    getMetaMap<EndoMeta>('endo_meta', rows.map((r) => r.id)),
  ]);
  const staffMap = await buildStaffMap(Array.from(metaMap.values()).map((m) => m.endoscopistId));
  const enriched = attachPatient(rows, pMap).map((r) => {
    const m = metaMap.get(r.id) ?? {};
    const staff = m.endoscopistId ? staffMap.get(m.endoscopistId) : undefined;
    return {
      ...r,
      ...m,
      endoscopistName: staff?.name ?? m.endoscopistName ?? 'Gastroenterologist',
      hldStatus: m.hldStatus ?? 'STERILE_READY',
      histopathologyStatus: m.histopathologyStatus ?? (m.biopsyTaken ? 'PENDING' : 'NOT_TAKEN'),
    };
  });
  return ok(res, enriched);
});

router.post('/endoscopy', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.patientId || !b.scopeCode || !b.procedure) return fail(res, 'Patient, scope code, and procedure required', 400);
  let endoName = b.endoscopistName || 'Gastroenterologist';
  if (b.endoscopistId) {
    const emp = await prisma.employee.findUnique({ where: { id: String(b.endoscopistId) }, select: { firstName: true, lastName: true } });
    if (emp) endoName = `Dr. ${emp.firstName} ${emp.lastName}`;
  }
  const rec = await prisma.endoscopyProcedure.create({
    data: {
      patientId: String(b.patientId),
      scopeCode: String(b.scopeCode).trim().toUpperCase(),
      procedure: String(b.procedure).trim(),
      findings: b.findings ? String(b.findings).trim() : null,
      performedAt: b.performedAt ? new Date(String(b.performedAt)) : new Date(),
    },
  });
  const isColono = String(b.procedure).toLowerCase().includes('colon');
  const biopsyTaken = Boolean(b.biopsyTaken);
  await setMeta('endo_meta', rec.id, {
    endoscopistId: b.endoscopistId || undefined,
    endoscopistName: endoName,
    sedationDrug: b.sedationDrug || 'Midazolam + Fentanyl',
    sedationDose: b.sedationDose || '2 mg + 50 mcg IV',
    bostonPrepScore: isColono && b.bostonPrepScore !== '' && b.bostonPrepScore !== undefined ? Number(b.bostonPrepScore) : null,
    biopsyTaken,
    histopathologyStatus: b.histopathologyStatus || (biopsyTaken ? 'PENDING' : 'NOT_TAKEN'),
    histopathologyResult: b.histopathologyResult || undefined,
    hldCycleId: b.hldCycleId || `HLD-${new Date().getFullYear()}-${String(Math.floor(100 + Math.random() * 899))}`,
    hldStatus: b.hldStatus || 'IN_REPROCESSING',
    recoveryNotes: b.recoveryNotes || 'Aldrete ≥ 9; stable vitals; post-procedure diet precautions given.',
    complications: b.complications || 'None',
  });
  return ok(res, rec, 201);
});

router.patch('/endoscopy/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const b = req.body ?? {};
  const prev = (await getMetaMap<EndoMeta>('endo_meta', [id])).get(id) ?? {};
  const next: EndoMeta = {
    ...prev,
    ...(b.hldStatus !== undefined ? { hldStatus: b.hldStatus } : {}),
    ...(b.hldStatus === 'PASSED' || b.hldStatus === 'STERILE_READY' ? { hldVerifiedBy: req.user?.email ?? 'CSSD Officer', hldVerifiedAt: new Date().toISOString() } : {}),
    ...(b.histopathologyStatus !== undefined ? { histopathologyStatus: b.histopathologyStatus } : {}),
    ...(b.histopathologyResult !== undefined ? { histopathologyResult: b.histopathologyResult } : {}),
    ...(b.recoveryNotes !== undefined ? { recoveryNotes: b.recoveryNotes } : {}),
  };
  await setMeta('endo_meta', id, next);
  if (b.findings !== undefined) {
    await prisma.endoscopyProcedure.update({ where: { id }, data: { findings: String(b.findings) } });
  }
  return ok(res, next);
});

// ============================================================================
// 42. Cardiology Diagnostics
// ============================================================================
interface CardioMeta {
  cardiologistId?: string;
  cardiologistName?: string;
  criticalResult?: boolean;
  criticalReason?: string;
  criticalAckBy?: string;
  reportFile?: string;
  waveformFile?: string;
  structured?: Record<string, string | number | boolean>;
}

router.get('/cardiology', async (_req, res) => {
  const rows = await prisma.cardiologyStudy.findMany({ orderBy: { performedAt: 'desc' }, take: 60 });
  const [pMap, metaMap] = await Promise.all([
    buildPatientMap(rows.map((r) => r.patientId)),
    getMetaMap<CardioMeta>('cardio_meta', rows.map((r) => r.id)),
  ]);
  const staffMap = await buildStaffMap(Array.from(metaMap.values()).map((m) => m.cardiologistId));
  const enriched = attachPatient(rows, pMap).map((r) => {
    const m = metaMap.get(r.id) ?? {};
    const staff = m.cardiologistId ? staffMap.get(m.cardiologistId) : undefined;
    return {
      ...r,
      ...m,
      cardiologistName: staff?.name ?? m.cardiologistName ?? 'Consultant Cardiologist',
      criticalResult: Boolean(m.criticalResult),
      structured: m.structured ?? {},
    };
  });
  return ok(res, enriched);
});

router.post('/cardiology', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.patientId || !b.studyType) return fail(res, 'Patient and study type required', 400);
  let cardioName = b.cardiologistName || 'Consultant Cardiologist';
  if (b.cardiologistId) {
    const emp = await prisma.employee.findUnique({ where: { id: String(b.cardiologistId) }, select: { firstName: true, lastName: true } });
    if (emp) cardioName = `Dr. ${emp.firstName} ${emp.lastName}`;
  }
  const rec = await prisma.cardiologyStudy.create({
    data: {
      patientId: String(b.patientId),
      studyType: String(b.studyType).toUpperCase(),
      findings: b.findings ? String(b.findings).trim() : null,
      performedAt: b.performedAt ? new Date(String(b.performedAt)) : new Date(),
    },
  });
  await setMeta('cardio_meta', rec.id, {
    cardiologistId: b.cardiologistId || undefined,
    cardiologistName: cardioName,
    criticalResult: Boolean(b.criticalResult),
    criticalReason: b.criticalReason || undefined,
    reportFile: b.reportFile || undefined,
    waveformFile: b.waveformFile || undefined,
    structured: b.structured && typeof b.structured === 'object' ? b.structured : {},
  });
  return ok(res, rec, 201);
});

router.patch('/cardiology/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const b = req.body ?? {};
  const prev = (await getMetaMap<CardioMeta>('cardio_meta', [id])).get(id) ?? {};
  const next: CardioMeta = {
    ...prev,
    ...(b.criticalResult !== undefined ? { criticalResult: Boolean(b.criticalResult) } : {}),
    ...(b.criticalReason !== undefined ? { criticalReason: b.criticalReason } : {}),
    ...(b.acknowledgeCritical ? { criticalAckBy: req.user?.email ?? 'Cardiologist' } : {}),
    ...(b.reportFile !== undefined ? { reportFile: b.reportFile } : {}),
    ...(b.waveformFile !== undefined ? { waveformFile: b.waveformFile } : {}),
    ...(b.structured ? { structured: { ...(prev.structured ?? {}), ...b.structured } } : {}),
  };
  await setMeta('cardio_meta', id, next);
  if (b.findings !== undefined) {
    await prisma.cardiologyStudy.update({ where: { id }, data: { findings: String(b.findings) } });
  }
  return ok(res, next);
});

export default router;
