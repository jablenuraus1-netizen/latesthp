import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok, fail } from '../utils/response';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { writeAudit } from '../middleware/audit.middleware';
import { streamHospitalPdf } from '../services/pdf.service';
import { supportOpsRouter } from './support-ops.routes';

const router = Router();
router.use(authenticate);

// ── Helpers for additive metadata in Setting (group: 'META') ────────────────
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

async function getMetaMap<T>(prefix: string, ids: string[]): Promise<Map<string, T>> {
  if (ids.length === 0) return new Map();
  const rows = await prisma.setting.findMany({ where: { key: { in: ids.map((id) => `${prefix}:${id}`) } } });
  const map = new Map<string, T>();
  for (const r of rows) {
    try { map.set(r.key.slice(prefix.length + 1), JSON.parse(r.value) as T); } catch { /* ignore */ }
  }
  return map;
}

async function setMeta(prefix: string, id: string, value: unknown) {
  await setSettingJson(`${prefix}:${id}`, value);
}

async function buildPatientInfo(ids: string[]) {
  const uniq = Array.from(new Set(ids.filter(Boolean)));
  if (uniq.length === 0) return new Map<string, { name: string; code: string; allergies: string | null; bedLabel: string | null }>();
  const [patients, admissions] = await Promise.all([
    prisma.patient.findMany({ where: { id: { in: uniq } }, select: { id: true, patientCode: true, firstName: true, lastName: true, allergies: true } }),
    prisma.admission.findMany({ where: { patientId: { in: uniq }, status: 'ADMITTED' }, include: { bed: { include: { ward: { select: { name: true } } } } } }),
  ]);
  const bedMap = new Map<string, string>();
  for (const a of admissions) {
    if (a.bed) bedMap.set(a.patientId, `${a.bed.ward?.name ?? 'Ward'} · ${a.bed.bedNumber}`);
  }
  const map = new Map<string, { name: string; code: string; allergies: string | null; bedLabel: string | null }>();
  for (const p of patients) {
    const allergyText = Array.isArray(p.allergies) && p.allergies.length > 0
      ? p.allergies.map((a) => a.allergen).filter(Boolean).join(', ')
      : null;
    map.set(p.id, { name: `${p.firstName} ${p.lastName}`, code: p.patientCode, allergies: allergyText, bedLabel: bedMap.get(p.id) ?? null });
  }
  return map;
}

async function buildDoctorNameMap(ids: (string | null | undefined)[]) {
  const uniq = Array.from(new Set(ids.filter((x): x is string => Boolean(x))));
  if (uniq.length === 0) return new Map<string, string>();
  const [emps, users] = await Promise.all([
    prisma.employee.findMany({ where: { id: { in: uniq } }, select: { id: true, firstName: true, lastName: true } }),
    prisma.user.findMany({ where: { id: { in: uniq } }, select: { id: true, firstName: true, lastName: true, email: true } }),
  ]);
  const map = new Map<string, string>();
  for (const e of emps) map.set(e.id, `Dr. ${e.firstName} ${e.lastName}`);
  for (const u of users) if (!map.has(u.id)) map.set(u.id, u.firstName ? `Dr. ${u.firstName} ${u.lastName}` : u.email);
  return map;
}

function normCpoeStatus(raw: string): 'PENDING' | 'VERIFIED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED' {
  const s = String(raw || '').toUpperCase();
  if (s === 'COMPLETED' || s === 'APPROVED' || s === 'REPORTED' || s === 'DISPENSED') return 'COMPLETED';
  if (s === 'CANCELLED' || s === 'CANCELED') return 'CANCELLED';
  if (s === 'VERIFIED' || s === 'SCHEDULED') return 'VERIFIED';
  if (s === 'IN_PROGRESS' || s === 'COLLECTED' || s === 'PROCESSING' || s === 'PERFORMED') return 'IN_PROGRESS';
  return 'PENDING';
}

const DEFAULT_ORDER_SETS = [
  { id: 'os-sepsis', name: 'Sepsis 1-Hour Bundle', type: 'Lab', priority: 'STAT', summary: 'Serum Lactate, Blood Culture x2, CBC, CMP + Broad-Spectrum Antibiotics', items: ['Lab: Lactate + Blood Culture x2', 'Medication: Ceftriaxone 2g IV', 'Nursing: Hourly vitals & I/O'] },
  { id: 'os-acs', name: 'Chest Pain / ACS Workup', type: 'Radiology', priority: 'STAT', summary: 'Serial Troponin-I q3h, Portable CXR, 12-lead ECG, Aspirin 300mg PO', items: ['Lab: Troponin-I + CBC + BMP', 'Radiology: Portable Chest X-Ray', 'Medication: Aspirin 300mg PO'] },
  { id: 'os-preop', name: 'Pre-Op Standard Order Set', type: 'Nursing', priority: 'URGENT', summary: 'NPO from midnight, Type & Screen, Consent check, Anesthesia eval', items: ['Diet: NPO from midnight', 'Lab: CBC + Coagulation + Group & Screen', 'Nursing: Pre-op checklist & IV access'] },
  { id: 'os-dm', name: 'Diabetic Admission Protocol', type: 'Diet', priority: 'ROUTINE', summary: 'HbA1c, AC/HS capillary glucose, Diabetic Low-Sodium diet', items: ['Diet: Diabetic Low-Sodium 1800 kcal', 'Lab: HbA1c + Fasting Lipid Panel', 'Nursing: Sliding-scale glucose q6h'] },
];

// 43. CPOE (unified orders across Lab, Radiology, Medication, Nursing, Diet)
interface CpoeMeta {
  priority?: 'STAT' | 'URGENT' | 'ROUTINE';
  status?: 'PENDING' | 'VERIFIED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
  orderedByName?: string;
  orderSet?: string;
  signedBy?: string;
  signedAt?: string;
}

router.get('/cpoe', async (_req, res) => {
  const [labs, prescriptions, rads, plans, diets, customOrders] = await Promise.all([
    prisma.labOrder.findMany({ take: 25, orderBy: { orderedAt: 'desc' }, include: { patient: { select: { id: true, firstName: true, lastName: true, patientCode: true, allergies: true } }, items: { include: { labTest: { select: { name: true } } } } } }),
    prisma.prescription.findMany({ take: 25, orderBy: { createdAt: 'desc' }, include: { patient: { select: { id: true, firstName: true, lastName: true, patientCode: true, allergies: true } }, items: { include: { medicine: { select: { name: true, interactions: true } } } } } }),
    prisma.radiologyOrder.findMany({ take: 20, orderBy: { createdAt: 'desc' }, include: { patient: { select: { id: true, firstName: true, lastName: true, patientCode: true, allergies: true } } } }),
    prisma.nursingCarePlan.findMany({ take: 15, orderBy: { createdAt: 'desc' } }),
    prisma.dietOrder.findMany({ take: 15, orderBy: { createdAt: 'desc' } }),
    getSettingJson<any[]>('cpoe_custom_orders', []),
  ]);

  const allIds = [...labs.map((x) => x.id), ...prescriptions.map((x) => x.id), ...rads.map((x) => x.id), ...plans.map((x) => x.id), ...diets.map((x) => x.id)];
  const allPids = [...labs.map((x) => x.patientId), ...prescriptions.map((x) => x.patientId), ...rads.map((x) => x.patientId), ...plans.map((x) => x.patientId), ...diets.map((x) => x.patientId)];
  const allDocs = [...labs.map((x) => x.orderedBy), ...prescriptions.map((x) => x.doctorId), ...rads.map((x) => x.radiologist)];

  const [pInfo, docMap, metaMap, orderSets] = await Promise.all([
    buildPatientInfo(allPids),
    buildDoctorNameMap(allDocs),
    getMetaMap<CpoeMeta>('cpoe_meta', allIds),
    getSettingJson<any[]>('cpoe_order_sets', DEFAULT_ORDER_SETS),
  ]);

  const orders: any[] = [];
  for (const l of labs) {
    const p = pInfo.get(l.patientId);
    const m = metaMap.get(l.id) ?? {};
    const testNames = l.items.map((i) => i.labTest?.name).filter(Boolean).join(', ');
    orders.push({
      id: l.id, sourceType: 'LAB', orderType: 'Lab', orderCode: l.orderCode,
      patientId: l.patientId, patientName: p?.name ?? `${l.patient.firstName} ${l.patient.lastName}`, patientCode: p?.code ?? l.patient.patientCode, bedLabel: p?.bedLabel ?? null,
      summary: testNames || 'Laboratory Test Panel',
      orderedByName: m.orderedByName ?? (l.orderedBy ? docMap.get(l.orderedBy) ?? l.orderedBy : 'Dr. Attending Physician'),
      priority: m.priority ?? (['STAT', 'URGENT', 'ROUTINE'].includes(l.priority) ? l.priority : 'ROUTINE'),
      status: m.status ?? normCpoeStatus(l.status),
      orderedAt: l.orderedAt.toISOString(),
      orderSet: m.orderSet ?? null,
      signedBy: m.signedBy ?? null,
      signedAt: m.signedAt ?? null,
      allergies: p?.allergies ?? null,
      alerts: [] as string[],
    });
  }
  for (const rx of prescriptions) {
    const p = pInfo.get(rx.patientId);
    const m = metaMap.get(rx.id) ?? {};
    const meds = rx.items.map((i) => `${i.medicine?.name ?? 'Medication'} ${i.dosage}`).join('; ');
    const alerts: string[] = [];
    if (p?.allergies && meds && meds.toLowerCase().includes(p.allergies.toLowerCase().split(',')[0].trim())) {
      alerts.push(`Allergy alert: ${p.allergies}`);
    }
    const interact = rx.items.find((i) => i.medicine?.interactions)?.medicine?.interactions;
    if (interact) alerts.push(`Drug interaction: ${interact}`);
    orders.push({
      id: rx.id, sourceType: 'MEDICATION', orderType: 'Medication', orderCode: `RX-${rx.id.slice(-5).toUpperCase()}`,
      patientId: rx.patientId, patientName: p?.name ?? `${rx.patient.firstName} ${rx.patient.lastName}`, patientCode: p?.code ?? rx.patient.patientCode, bedLabel: p?.bedLabel ?? null,
      summary: meds || 'Medication Order',
      orderedByName: m.orderedByName ?? docMap.get(rx.doctorId) ?? 'Dr. Prescribing MD',
      priority: m.priority ?? 'ROUTINE',
      status: m.status ?? normCpoeStatus(rx.status),
      orderedAt: rx.createdAt.toISOString(),
      orderSet: m.orderSet ?? null,
      signedBy: m.signedBy ?? null,
      signedAt: m.signedAt ?? null,
      allergies: p?.allergies ?? null,
      alerts,
    });
  }
  for (const rad of rads) {
    const p = pInfo.get(rad.patientId);
    const m = metaMap.get(rad.id) ?? {};
    orders.push({
      id: rad.id, sourceType: 'RADIOLOGY', orderType: 'Radiology', orderCode: `RAD-${rad.id.slice(-5).toUpperCase()}`,
      patientId: rad.patientId, patientName: p?.name ?? `${rad.patient.firstName} ${rad.patient.lastName}`, patientCode: p?.code ?? rad.patient.patientCode, bedLabel: p?.bedLabel ?? null,
      summary: `${rad.modality}: ${rad.studyName}`,
      orderedByName: m.orderedByName ?? (rad.radiologist ? docMap.get(rad.radiologist) ?? rad.radiologist : 'Dr. Ordering MD'),
      priority: m.priority ?? (rad.studyName.toLowerCase().includes('stat') || rad.modality === 'CT' ? 'URGENT' : 'ROUTINE'),
      status: m.status ?? normCpoeStatus(rad.status),
      orderedAt: rad.createdAt.toISOString(),
      orderSet: m.orderSet ?? null,
      signedBy: m.signedBy ?? null,
      signedAt: m.signedAt ?? null,
      allergies: p?.allergies ?? null,
      alerts: [],
    });
  }
  for (const n of plans) {
    const p = pInfo.get(n.patientId);
    const m = metaMap.get(n.id) ?? {};
    orders.push({
      id: n.id, sourceType: 'NURSING', orderType: 'Nursing', orderCode: `NUR-${n.id.slice(-5).toUpperCase()}`,
      patientId: n.patientId, patientName: p?.name ?? n.patientId, patientCode: p?.code ?? '—', bedLabel: p?.bedLabel ?? null,
      summary: n.plan,
      orderedByName: m.orderedByName ?? 'Dr. Attending MD',
      priority: m.priority ?? 'ROUTINE',
      status: m.status ?? normCpoeStatus(n.status),
      orderedAt: n.createdAt.toISOString(),
      orderSet: m.orderSet ?? null,
      signedBy: m.signedBy ?? null,
      signedAt: m.signedAt ?? null,
      allergies: p?.allergies ?? null,
      alerts: [],
    });
  }
  for (const d of diets) {
    const p = pInfo.get(d.patientId);
    const m = metaMap.get(d.id) ?? {};
    orders.push({
      id: d.id, sourceType: 'DIET', orderType: 'Diet', orderCode: `DIET-${d.id.slice(-5).toUpperCase()}`,
      patientId: d.patientId, patientName: p?.name ?? d.patientId, patientCode: p?.code ?? '—', bedLabel: p?.bedLabel ?? null,
      summary: `${d.dietType}${d.notes ? ` — ${d.notes}` : ''}`,
      orderedByName: m.orderedByName ?? 'Dr. Attending MD',
      priority: m.priority ?? (d.dietType.toUpperCase().includes('NPO') ? 'URGENT' : 'ROUTINE'),
      status: m.status ?? 'VERIFIED',
      orderedAt: d.createdAt.toISOString(),
      orderSet: m.orderSet ?? null,
      signedBy: m.signedBy ?? null,
      signedAt: m.signedAt ?? null,
      allergies: p?.allergies ?? null,
      alerts: [],
    });
  }
  for (const c of customOrders) {
    const p = pInfo.get(c.patientId);
    orders.push({
      ...c,
      patientName: p?.name ?? c.patientName ?? 'Patient',
      patientCode: p?.code ?? c.patientCode ?? '—',
      bedLabel: p?.bedLabel ?? null,
      alerts: c.alerts ?? [],
    });
  }

  // Duplicate order detection (same patient + orderType + similar summary within list)
  const seen = new Map<string, number>();
  for (const o of orders) {
    const key = `${o.patientId}|${o.orderType}|${String(o.summary).toLowerCase().slice(0, 28)}`;
    seen.set(key, (seen.get(key) ?? 0) + 1);
  }
  for (const o of orders) {
    const key = `${o.patientId}|${o.orderType}|${String(o.summary).toLowerCase().slice(0, 28)}`;
    if ((seen.get(key) ?? 0) > 1 && o.status !== 'CANCELLED') {
      o.alerts.push('Possible duplicate order detected');
    }
  }

  orders.sort((a, b) => new Date(b.orderedAt).getTime() - new Date(a.orderedAt).getTime());

  return ok(res, { labs, prescriptions, orders, orderSets });
});

router.post('/cpoe', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.patientId || !b.orderType || !b.summary) return fail(res, 'Patient, order type, and summary required', 400);
  const type = String(b.orderType).toUpperCase();
  const priority = ['STAT', 'URGENT', 'ROUTINE'].includes(String(b.priority).toUpperCase()) ? String(b.priority).toUpperCase() : 'ROUTINE';
  let orderedByName = b.orderedByName || req.user?.email || 'Dr. Attending MD';
  if (b.orderedById) {
    const emp = await prisma.employee.findUnique({ where: { id: String(b.orderedById) }, select: { firstName: true, lastName: true } });
    if (emp) orderedByName = `Dr. ${emp.firstName} ${emp.lastName}`;
  }

  const p = await prisma.patient.findUnique({ where: { id: String(b.patientId) }, select: { firstName: true, lastName: true, patientCode: true, allergies: true } });
  const now = new Date();
  let createdId = `cpoe-${Date.now()}`;
  let sourceType = type;

  if (type === 'RADIOLOGY') {
    const r = await prisma.radiologyOrder.create({
      data: { patientId: String(b.patientId), modality: String(b.modality || 'XRAY'), studyName: String(b.summary), status: 'ORDERED', radiologist: orderedByName },
    });
    createdId = r.id;
  } else if (type === 'NURSING') {
    const n = await prisma.nursingCarePlan.create({
      data: { patientId: String(b.patientId), plan: String(b.summary), status: 'ACTIVE' },
    });
    createdId = n.id;
  } else if (type === 'DIET') {
    const d = await prisma.dietOrder.create({
      data: { patientId: String(b.patientId), dietType: String(b.summary), screening: 'MUST', notes: b.orderSet ? `From ${b.orderSet}` : null },
    });
    createdId = d.id;
  } else {
    const custom = await getSettingJson<any[]>('cpoe_custom_orders', []);
    const alerts: string[] = [];
    const allergyList = Array.isArray(p?.allergies) ? p.allergies.map((a) => a.allergen).filter(Boolean) : [];
    const summaryLower = String(b.summary).toLowerCase();
    const hit = allergyList.find((al) => summaryLower.includes(al.toLowerCase()));
    if (type === 'MEDICATION' && hit) {
      alerts.push(`Allergy alert: patient allergic to ${allergyList.join(', ')}`);
    }
    const entry = {
      id: createdId,
      sourceType: type,
      orderType: type === 'LAB' ? 'Lab' : type === 'MEDICATION' ? 'Medication' : b.orderType,
      orderCode: `${type.slice(0, 3)}-${String(Date.now()).slice(-5)}`,
      patientId: String(b.patientId),
      patientName: p ? `${p.firstName} ${p.lastName}` : 'Patient',
      patientCode: p?.patientCode ?? '—',
      summary: String(b.summary),
      orderedByName,
      priority,
      status: 'PENDING',
      orderedAt: now.toISOString(),
      orderSet: b.orderSet || null,
      signedBy: null,
      signedAt: null,
      alerts,
    };
    await setSettingJson('cpoe_custom_orders', [entry, ...custom].slice(0, 80));
    await writeAudit(req, 'CREATE', 'CPOEOrder', entry.id, null, entry);
    return ok(res, entry, 201);
  }

  await setMeta('cpoe_meta', createdId, { priority, status: 'PENDING', orderedByName, orderSet: b.orderSet || undefined });
  return ok(res, { id: createdId, sourceType, status: 'PENDING' }, 201);
});

router.patch('/cpoe/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const b = req.body ?? {};
  const newStatus = b.status ? String(b.status).toUpperCase() : undefined;
  const signer = req.user?.email ?? 'Attending Physician';

  if (id.startsWith('cpoe-')) {
    const custom = await getSettingJson<any[]>('cpoe_custom_orders', []);
    const updated = custom.map((c) => c.id === id ? {
      ...c,
      ...(newStatus ? { status: newStatus } : {}),
      ...(b.sign ? { status: 'VERIFIED', signedBy: signer, signedAt: new Date().toISOString() } : {}),
    } : c);
    await setSettingJson('cpoe_custom_orders', updated);
    return ok(res, { id, updated: true });
  }

  const prev = (await getMetaMap<CpoeMeta>('cpoe_meta', [id])).get(id) ?? {};
  await setMeta('cpoe_meta', id, {
    ...prev,
    ...(newStatus ? { status: newStatus } : {}),
    ...(b.priority ? { priority: b.priority } : {}),
    ...(b.sign ? { status: 'VERIFIED', signedBy: signer, signedAt: new Date().toISOString() } : {}),
  });

  if (b.sourceType === 'LAB' && (newStatus || b.sign)) {
    const labStatus = b.sign ? 'VERIFIED' : newStatus === 'CANCELLED' ? 'CANCELLED' : newStatus === 'COMPLETED' ? 'COMPLETED' : newStatus;
    await prisma.labOrder.update({ where: { id }, data: { status: labStatus, ...(b.sign ? { verifiedAt: new Date() } : {}) } }).catch(() => {});
  }
  if (b.sourceType === 'RADIOLOGY' && (newStatus || b.sign)) {
    const radStatus = b.sign ? 'SCHEDULED' : newStatus === 'CANCELLED' ? 'CANCELLED' : newStatus === 'COMPLETED' ? 'APPROVED' : newStatus;
    await prisma.radiologyOrder.update({ where: { id }, data: { status: radStatus } }).catch(() => {});
  }
  return ok(res, { id, status: b.sign ? 'VERIFIED' : newStatus });
});

// 44. CDSS (Clinical Decision Support Rules + Simulator + Drug Interactions)
interface CdssRule {
  id: string;
  name: string;
  category: 'Drug Safety' | 'Sepsis' | 'Lab Critical' | 'Fall Risk';
  severity: 'CRITICAL' | 'WARNING' | 'INFO';
  target: string;
  condition: string;
  threshold: string;
  action: string;
  active: boolean;
  triggerCount: number;
  lastTriggeredAt?: string;
}

const DEFAULT_CDSS_RULES: CdssRule[] = [
  { id: 'cdss-1', name: 'Warfarin + NSAID Major Bleeding Alert', category: 'Drug Safety', severity: 'CRITICAL', target: 'Warfarin / Ibuprofen', condition: 'Concurrent prescription detected', threshold: 'Active pair', action: 'Block sign-off until GI bleed justification logged', active: true, triggerCount: 14, lastTriggeredAt: new Date(Date.now() - 3600000 * 5).toISOString() },
  { id: 'cdss-2', name: 'Sepsis Early Warning (SOFA + Lactate)', category: 'Sepsis', severity: 'CRITICAL', target: 'ICU / Emergency', condition: 'SOFA >= threshold OR Serum Lactate >= 2.0 mmol/L', threshold: 'Lactate ≥ 2.0 / SOFA ≥ 6', action: 'Trigger Sepsis 1-Hour Bundle CPOE alert', active: true, triggerCount: 22, lastTriggeredAt: new Date(Date.now() - 3600000 * 2).toISOString() },
  { id: 'cdss-3', name: 'Critical Hyperkalemia Panic Value', category: 'Lab Critical', severity: 'CRITICAL', target: 'Serum Potassium (K+)', condition: 'Lab result exceeds upper panic limit', threshold: 'K+ ≥ 6.0 mmol/L', action: 'Immediate STAT page to attending & order ECG', active: true, triggerCount: 9, lastTriggeredAt: new Date(Date.now() - 86400000).toISOString() },
  { id: 'cdss-4', name: 'Penicillin Cross-Reactivity Check', category: 'Drug Safety', severity: 'WARNING', target: 'Beta-lactam Antibiotics', condition: 'Documented penicillin allergy on patient chart', threshold: 'Allergy match', action: 'Suggest Azithromycin or Aztreonam alternative', active: true, triggerCount: 19, lastTriggeredAt: new Date(Date.now() - 3600000 * 9).toISOString() },
  { id: 'cdss-5', name: 'Severe Neutropenia Pre-Chemo Gate', category: 'Lab Critical', severity: 'CRITICAL', target: 'ANC (Oncology)', condition: 'Absolute Neutrophil Count below safety floor', threshold: 'ANC < 1.5 ×10⁹/L', action: 'Place chemotherapy protocol On Hold', active: true, triggerCount: 6, lastTriggeredAt: new Date(Date.now() - 86400000 * 2).toISOString() },
  { id: 'cdss-6', name: 'High Fall Risk Inpatient Precaution', category: 'Fall Risk', severity: 'WARNING', target: 'Nursing Station', condition: 'Morse Fall Scale score elevated or age ≥ 70 on sedatives', threshold: 'Score ≥ 45', action: 'Enable yellow wristband, bed alarm & q2h rounding', active: true, triggerCount: 31, lastTriggeredAt: new Date(Date.now() - 3600000 * 3).toISOString() },
  { id: 'cdss-7', name: 'Renal Dose Adjustment Reminder', category: 'Drug Safety', severity: 'INFO', target: 'Vancomycin / Gentamicin', condition: 'eGFR reduced below dosing threshold', threshold: 'eGFR < 50 mL/min', action: 'Prompt pharmacist therapeutic drug monitoring', active: true, triggerCount: 12, lastTriggeredAt: new Date(Date.now() - 86400000 * 3).toISOString() },
  { id: 'cdss-8', name: 'Post-Op DVT Prophylaxis Nudge', category: 'Fall Risk', severity: 'INFO', target: 'Surgery / IPD', condition: 'Surgical patient >24h without anticoagulant or SCD', threshold: '> 24 hrs post-op', action: 'Recommend Enoxaparin 40mg SC or compression device', active: false, triggerCount: 4, lastTriggeredAt: new Date(Date.now() - 86400000 * 7).toISOString() },
];

router.get('/cdss', async (_req, res) => {
  const [meds, rules, fireLog] = await Promise.all([
    prisma.medicine.findMany({ where: { interactions: { not: null } }, take: 25, select: { code: true, name: true, genericName: true, interactions: true } }),
    getSettingJson<CdssRule[]>('cdss_rules', DEFAULT_CDSS_RULES),
    getSettingJson<any[]>('cdss_fire_log', []),
  ]);
  return ok(res, { rules, fireLog, drugInteractions: meds });
});

router.post('/cdss/rules', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.name || !b.condition || !b.target) return fail(res, 'Rule name, target, and condition required', 400);
  const rules = await getSettingJson<CdssRule[]>('cdss_rules', DEFAULT_CDSS_RULES);
  const rule: CdssRule = {
    id: `cdss-${Date.now()}`,
    name: String(b.name).trim(),
    category: (['Drug Safety', 'Sepsis', 'Lab Critical', 'Fall Risk'].includes(b.category) ? b.category : 'Drug Safety') as CdssRule['category'],
    severity: (['CRITICAL', 'WARNING', 'INFO'].includes(b.severity) ? b.severity : 'WARNING') as CdssRule['severity'],
    target: String(b.target).trim(),
    condition: String(b.condition).trim(),
    threshold: String(b.threshold || 'Custom rule'),
    action: String(b.action || 'Display clinical alert to ordering clinician'),
    active: b.active !== false,
    triggerCount: 0,
  };
  await setSettingJson('cdss_rules', [rule, ...rules]);
  return ok(res, rule, 201);
});

router.patch('/cdss/rules/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const b = req.body ?? {};
  const rules = await getSettingJson<CdssRule[]>('cdss_rules', DEFAULT_CDSS_RULES);
  const updated = rules.map((r) => r.id === id ? {
    ...r,
    ...(b.name !== undefined ? { name: String(b.name) } : {}),
    ...(b.category !== undefined ? { category: b.category } : {}),
    ...(b.severity !== undefined ? { severity: b.severity } : {}),
    ...(b.target !== undefined ? { target: String(b.target) } : {}),
    ...(b.condition !== undefined ? { condition: String(b.condition) } : {}),
    ...(b.threshold !== undefined ? { threshold: String(b.threshold) } : {}),
    ...(b.action !== undefined ? { action: String(b.action) } : {}),
    ...(b.active !== undefined ? { active: Boolean(b.active) } : {}),
  } : r);
  await setSettingJson('cdss_rules', updated);
  return ok(res, updated.find((r) => r.id === id) ?? null);
});

router.delete('/cdss/rules/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const rules = await getSettingJson<CdssRule[]>('cdss_rules', DEFAULT_CDSS_RULES);
  await setSettingJson('cdss_rules', rules.filter((r) => r.id !== id));
  return ok(res, { deleted: true });
});

router.post('/cdss/simulate', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  const drug = String(b.drug || '').toLowerCase();
  const allergy = String(b.allergy || '').toLowerCase();
  const lactate = Number(b.lactate || 0);
  const sofa = Number(b.sofaScore || 0);
  const potassium = Number(b.potassium || 0);
  const anc = b.anc !== '' && b.anc !== undefined ? Number(b.anc) : 99;
  const fallScore = Number(b.fallScore || 0);

  const rules = await getSettingJson<CdssRule[]>('cdss_rules', DEFAULT_CDSS_RULES);
  const matched: CdssRule[] = [];

  for (const r of rules) {
    if (!r.active) continue;
    if (r.id === 'cdss-1' && drug.includes('warfarin') && (drug.includes('ibuprofen') || drug.includes('nsaid'))) matched.push(r);
    else if (r.id === 'cdss-2' && (lactate >= 2.0 || sofa >= 6)) matched.push(r);
    else if (r.id === 'cdss-3' && potassium >= 6.0) matched.push(r);
    else if (r.id === 'cdss-4' && allergy.includes('penicillin') && (drug.includes('amox') || drug.includes('amp') || drug.includes('penicillin') || drug.includes('piperacillin'))) matched.push(r);
    else if (r.id === 'cdss-5' && anc < 1.5) matched.push(r);
    else if (r.id === 'cdss-6' && fallScore >= 45) matched.push(r);
  }

  const now = new Date().toISOString();
  if (matched.length > 0) {
    const matchedIds = new Set(matched.map((m) => m.id));
    await setSettingJson('cdss_rules', rules.map((r) => matchedIds.has(r.id) ? { ...r, triggerCount: r.triggerCount + 1, lastTriggeredAt: now } : r));
    const logs = await getSettingJson<any[]>('cdss_fire_log', []);
    const newLogs = matched.map((m) => ({
      id: `fire-${Date.now()}-${m.id}`,
      ruleId: m.id,
      ruleName: m.name,
      category: m.category,
      severity: m.severity,
      patientLabel: b.patientLabel || 'Simulation Test Case',
      detail: m.action,
      firedAt: now,
    }));
    await setSettingJson('cdss_fire_log', [...newLogs, ...logs].slice(0, 50));
  }
  return ok(res, { matchedCount: matched.length, matched });
});

// 45. RIS/PACS Archive
interface RisMeta {
  accessionNumber?: string;
  referringMd?: string;
  seriesCount?: number;
  imageCount?: number;
  keyFinding?: string;
}

router.get('/ris-pacs', async (_req, res) => {
  const rows = await prisma.radiologyOrder.findMany({
    take: 50,
    orderBy: { createdAt: 'desc' },
    include: {
      patient: { select: { id: true, firstName: true, lastName: true, patientCode: true } },
      studies: { orderBy: { capturedAt: 'desc' }, take: 3 },
    },
  });
  const metaMap = await getMetaMap<RisMeta>('ris_meta', rows.map((r) => r.id));
  const enriched = rows.map((r, i) => {
    const m = metaMap.get(r.id) ?? {};
    const st = r.studies[0];
    return {
      ...r,
      patientName: `${r.patient.firstName} ${r.patient.lastName}`,
      patientCode: r.patient.patientCode,
      accessionNumber: m.accessionNumber ?? `ACC-2026-${String(1040 + i)}`,
      studyUid: st?.studyUid ?? `1.2.840.113619.2.55.${1000 + i}`,
      dicomPath: st?.dicomPath ?? `/pacs/${r.modality.toLowerCase()}/${r.id.slice(-6)}.dcm`,
      referringMd: m.referringMd ?? 'Dr. Referring Physician',
      radiologistName: r.radiologist ?? 'Dr. Senior Radiologist',
      seriesCount: m.seriesCount ?? (r.modality === 'MRI' ? 6 : r.modality === 'CT' ? 4 : 2),
      imageCount: m.imageCount ?? (r.modality === 'CT' ? 248 : r.modality === 'MRI' ? 186 : r.modality === 'XRAY' ? 2 : 24),
      keyFinding: m.keyFinding ?? (r.reportText ? r.reportText.slice(0, 120) : 'Awaiting final radiologist impression.'),
      studyDate: st?.capturedAt ?? r.createdAt,
    };
  });
  return ok(res, enriched);
});

router.post('/ris-pacs', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.patientId || !b.modality || !b.studyName) return fail(res, 'Patient, modality, and study name required', 400);
  const order = await prisma.radiologyOrder.create({
    data: {
      patientId: String(b.patientId),
      modality: String(b.modality).toUpperCase(),
      studyName: String(b.studyName).trim(),
      status: String(b.status || 'PERFORMED'),
      radiologist: b.radiologistName || 'Dr. Senior Radiologist',
      reportText: b.reportText || null,
    },
  });
  const acc = b.accessionNumber || `ACC-${new Date().getFullYear()}-${String(Math.floor(2000 + Math.random() * 7999))}`;
  await prisma.imagingStudy.create({
    data: {
      radiologyOrderId: order.id,
      modality: order.modality,
      dicomPath: `/pacs/${order.modality.toLowerCase()}/${acc}.dcm`,
      studyUid: `1.2.840.113619.2.55.${Date.now().toString().slice(-6)}`,
    },
  });
  await setMeta('ris_meta', order.id, {
    accessionNumber: acc,
    referringMd: b.referringMd || 'Dr. Attending MD',
    seriesCount: Number(b.seriesCount || 2),
    imageCount: Number(b.imageCount || 48),
    keyFinding: b.keyFinding || b.reportText || 'Preliminary imaging archived.',
  });
  return ok(res, order, 201);
});

router.patch('/ris-pacs/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const b = req.body ?? {};
  const rec = await prisma.radiologyOrder.update({
    where: { id },
    data: {
      ...(b.status ? { status: String(b.status) } : {}),
      ...(b.reportText !== undefined ? { reportText: String(b.reportText) } : {}),
      ...(b.radiologistName !== undefined ? { radiologist: String(b.radiologistName) } : {}),
    },
  });
  const prev = (await getMetaMap<RisMeta>('ris_meta', [id])).get(id) ?? {};
  await setMeta('ris_meta', id, { ...prev, ...(b.keyFinding !== undefined ? { keyFinding: b.keyFinding } : {}) });
  return ok(res, rec);
});

router.get('/ris-pacs/:id/pdf', async (req, res) => {
  const id = String(req.params.id);
  const r = await prisma.radiologyOrder.findUnique({ where: { id }, include: { patient: true, studies: true } });
  if (!r) return fail(res, 'Study not found', 404);
  const m = (await getMetaMap<RisMeta>('ris_meta', [id])).get(id) ?? {};
  streamHospitalPdf(res, `ris-${m.accessionNumber || id.slice(-6)}`, `Radiology Imaging Report — ${r.modality}`, (doc) => {
    doc.text(`Accession #: ${m.accessionNumber || `ACC-${id.slice(-6).toUpperCase()}`}`);
    doc.text(`Patient: ${r.patient.firstName} ${r.patient.lastName} (${r.patient.patientCode})`);
    doc.text(`Study: ${r.studyName} (${r.modality})`);
    doc.text(`Study Date: ${r.createdAt.toISOString().slice(0, 10)}`);
    doc.text(`Referring MD: ${m.referringMd || 'Dr. Referring Physician'}`);
    doc.text(`Reporting Radiologist: ${r.radiologist || 'Dr. Senior Radiologist'}`);
    doc.text(`Status: ${r.status}`);
    doc.moveDown();
    doc.text(`Key Finding: ${m.keyFinding || r.reportText || 'Pending impression.'}`);
    doc.moveDown();
    doc.text(`Full Report: ${r.reportText || 'No additional narrative provided.'}`);
  });
});

// 46. LIS & Analyzer QC (with Levey-Jennings SD & Westgard Rules)
interface QcMeta {
  analyte?: string;
  unit?: string;
  controlLevel?: 'L1' | 'L2' | 'L3';
  sd?: number;
  calibrationStatus?: 'VALID' | 'DUE_SOON' | 'EXPIRED';
  calibrationDue?: string;
  correctiveAction?: string;
  correctedBy?: string;
  correctedAt?: string;
}

router.get('/lis-qc', async (_req, res) => {
  const rows = await prisma.qCSample.findMany({ orderBy: { testedAt: 'asc' }, take: 120 });
  const metaMap = await getMetaMap<QcMeta>('lis_qc_meta', rows.map((r) => r.id));

  // Compute z-score & Westgard flags grouped by analyzer + analyte + controlLevel
  const prevZByKey = new Map<string, number>();
  const enriched = rows.map((r) => {
    const m = metaMap.get(r.id) ?? {};
    const sd = m.sd ?? Math.max(0.1, Math.round(r.expected * 0.04 * 100) / 100);
    const zScore = Math.round(((r.result - r.expected) / sd) * 100) / 100;
    const key = `${r.analyzer}|${m.analyte || 'General'}|${m.controlLevel || 'L2'}`;
    const prevZ = prevZByKey.get(key);
    const flags: string[] = [];
    if (Math.abs(zScore) > 3) flags.push('1-3s');
    else if (Math.abs(zScore) > 2) flags.push('1-2s');
    if (prevZ !== undefined && ((zScore > 2 && prevZ > 2) || (zScore < -2 && prevZ < -2))) {
      flags.push('2-2s');
    }
    prevZByKey.set(key, zScore);
    const outOfControl = flags.includes('1-3s') || flags.includes('2-2s') || !r.passed;
    return {
      ...r,
      analyte: m.analyte ?? (r.analyzer.includes('Cobas') ? 'Glucose' : 'WBC'),
      unit: m.unit ?? (r.analyzer.includes('Cobas') ? 'mg/dL' : '×10⁹/L'),
      controlLevel: m.controlLevel ?? 'L2',
      mean: r.expected,
      sd,
      zScore,
      westgardFlags: flags,
      outOfControl,
      calibrationStatus: m.calibrationStatus ?? 'VALID',
      calibrationDue: m.calibrationDue ?? new Date(Date.now() + 21 * 86400000).toISOString().slice(0, 10),
      correctiveAction: m.correctiveAction ?? null,
      correctedBy: m.correctedBy ?? null,
      correctedAt: m.correctedAt ?? null,
    };
  });

  // Sort newest first for table display while preserving Levey-Jennings sequence in UI
  enriched.reverse();
  return ok(res, enriched);
});

router.post('/lis-qc', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.analyzer || !b.controlLot || b.result === undefined || b.expected === undefined) {
    return fail(res, 'Analyzer, control lot, result, and target mean required', 400);
  }
  const result = Number(b.result);
  const expected = Number(b.expected);
  const sd = Number(b.sd || Math.max(0.1, Math.round(expected * 0.04 * 100) / 100));
  const passed = Math.abs((result - expected) / sd) <= 2;
  const rec = await prisma.qCSample.create({
    data: {
      analyzer: String(b.analyzer).trim(),
      controlLot: String(b.controlLot).trim().toUpperCase(),
      result,
      expected,
      passed,
      testedAt: b.testedAt ? new Date(String(b.testedAt)) : new Date(),
    },
  });
  await setMeta('lis_qc_meta', rec.id, {
    analyte: b.analyte || 'Glucose',
    unit: b.unit || 'mg/dL',
    controlLevel: b.controlLevel || 'L2',
    sd,
    calibrationStatus: b.calibrationStatus || 'VALID',
    calibrationDue: b.calibrationDue || new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
    correctiveAction: b.correctiveAction || undefined,
  });
  return ok(res, rec, 201);
});

router.patch('/lis-qc/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const b = req.body ?? {};
  const prev = (await getMetaMap<QcMeta>('lis_qc_meta', [id])).get(id) ?? {};
  const next: QcMeta = {
    ...prev,
    ...(b.correctiveAction !== undefined ? { correctiveAction: String(b.correctiveAction), correctedBy: req.user?.email ?? 'Lab Supervisor', correctedAt: new Date().toISOString() } : {}),
    ...(b.calibrationStatus !== undefined ? { calibrationStatus: b.calibrationStatus } : {}),
    ...(b.calibrationDue !== undefined ? { calibrationDue: b.calibrationDue } : {}),
  };
  await setMeta('lis_qc_meta', id, next);
  return ok(res, next);
});

// 47. CSSD (+ Cycle PDF)
router.get('/cssd', async (_req, res) => ok(res, {
  cycles: await prisma.cSSDCycle.findMany({ orderBy: { ranAt: 'desc' }, take: 30 }),
  instruments: await prisma.instrumentSet.findMany({ orderBy: { code: 'asc' }, take: 30 }),
}));
router.get('/cssd/:id/pdf', async (req, res) => {
  const c = await prisma.cSSDCycle.findUnique({ where: { id: String(req.params.id) } });
  if (!c) return fail(res, 'CSSD cycle not found', 404);
  streamHospitalPdf(res, `cssd-${c.cycleNumber}`, `CSSD Sterilization Cycle Report (${c.cycleNumber})`, (doc) => {
    doc.text(`Sterilizer: ${c.sterilizer}`);
    doc.text(`Biological / Chemical Indicator: ${c.indicatorOk ? 'PASS' : 'FAIL'}`);
    doc.text(`Cycle Date: ${c.ranAt.toISOString()}`);
  });
});

// 48. Infection Control (IPC)
router.get('/ipc', async (_req, res) => ok(res, await prisma.infectionSurveillance.findMany({ orderBy: { notifiedAt: 'desc' }, take: 30 })));

// 49. Biomedical Equipment (Assets + Calibration/PM + Warranty + Work Orders + Downtime KPIs)
interface BioWorkOrder {
  id: string;
  woNumber: string;
  type: 'REPAIR' | 'PM' | 'CALIBRATION';
  priority: 'CRITICAL' | 'HIGH' | 'NORMAL';
  issue: string;
  technicianId?: string | null;
  technicianName: string;
  status: 'OPEN' | 'IN_PROGRESS' | 'COMPLETED';
  downtimeHours: number;
  cost: number;
  resolutionNote?: string;
  openedAt: string;
  closedAt?: string | null;
}

interface BioMeta {
  manufacturer?: string;
  model?: string;
  serialNumber?: string;
  location?: string;
  riskClass?: 'HIGH' | 'MEDIUM' | 'LOW';
  pmDueDate?: string | null;
  warrantyUntil?: string | null;
  warrantyProvider?: string;
  purchaseDate?: string | null;
  purchaseCost?: number;
  lastServicedAt?: string | null;
  photoUrl?: string | null;
  workOrders?: BioWorkOrder[];
}

function computeDueStatus(dateInput: Date | string | null | undefined, warnDays = 30): 'OVERDUE' | 'DUE_SOON' | 'COMPLIANT' | 'UNSCHEDULED' {
  if (!dateInput) return 'UNSCHEDULED';
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return 'UNSCHEDULED';
  const diffDays = (d.getTime() - Date.now()) / 86400000;
  if (diffDays < 0) return 'OVERDUE';
  if (diffDays <= warnDays) return 'DUE_SOON';
  return 'COMPLIANT';
}

function computeWarrantyStatus(dateInput: string | null | undefined): 'ACTIVE' | 'EXPIRING_SOON' | 'EXPIRED' | 'NONE' {
  if (!dateInput) return 'NONE';
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return 'NONE';
  const diffDays = (d.getTime() - Date.now()) / 86400000;
  if (diffDays < 0) return 'EXPIRED';
  if (diffDays <= 60) return 'EXPIRING_SOON';
  return 'ACTIVE';
}

router.get('/biomedical', async (_req, res) => {
  const rows = await prisma.biomedicalAsset.findMany({ orderBy: { assetCode: 'asc' }, take: 100 });
  const metaMap = await getMetaMap<BioMeta>('bio_meta', rows.map((r) => r.id));

  const enriched = rows.map((r, idx) => {
    const m = metaMap.get(r.id) ?? {};
    const workOrders = Array.isArray(m.workOrders) ? m.workOrders : [];
    const downtimeHours = Math.round(workOrders.reduce((s, w) => s + Number(w.downtimeHours || 0), 0) * 10) / 10;
    const openWorkOrders = workOrders.filter((w) => w.status !== 'COMPLETED').length;
    const pmDueDate = m.pmDueDate ?? (r.nextCalibration ? new Date(r.nextCalibration.getTime() - 14 * 86400000).toISOString() : null);
    const warrantyUntil = m.warrantyUntil ?? null;

    return {
      ...r,
      manufacturer: m.manufacturer ?? (r.name.split(' ')[0] || 'OEM Clinical'),
      model: m.model ?? r.name,
      serialNumber: m.serialNumber ?? `SN-${r.assetCode.replace(/[^A-Z0-9]/g, '')}-${1040 + idx}`,
      location: m.location ?? `${r.department} Suite`,
      riskClass: m.riskClass ?? 'HIGH',
      pmDueDate,
      warrantyUntil,
      warrantyProvider: m.warrantyProvider ?? 'OEM Comprehensive Service',
      purchaseDate: m.purchaseDate ?? null,
      purchaseCost: m.purchaseCost ?? 0,
      lastServicedAt: m.lastServicedAt ?? null,
      photoUrl: m.photoUrl ?? null,
      calibrationStatus: computeDueStatus(r.nextCalibration, 30),
      pmStatus: computeDueStatus(pmDueDate, 30),
      warrantyStatus: computeWarrantyStatus(warrantyUntil),
      downtimeHours,
      openWorkOrders,
      workOrders,
    };
  });

  return ok(res, enriched);
});

router.post('/biomedical', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.name || !b.department) return fail(res, 'Equipment name and department are required', 400);

  let assetCode = String(b.assetCode || '').trim().toUpperCase();
  if (!assetCode) {
    const count = await prisma.biomedicalAsset.count();
    assetCode = `BIO-${String(count + 1).padStart(3, '0')}`;
  }

  try {
    const created = await prisma.biomedicalAsset.create({
      data: {
        assetCode,
        name: String(b.name).trim(),
        department: String(b.department).trim(),
        nextCalibration: b.nextCalibration ? new Date(String(b.nextCalibration)) : null,
        status: ['OPERATIONAL', 'MAINTENANCE', 'DOWN', 'RETIRED'].includes(String(b.status).toUpperCase())
          ? String(b.status).toUpperCase()
          : 'OPERATIONAL',
      },
    });
    const meta: BioMeta = {
      manufacturer: b.manufacturer ? String(b.manufacturer).trim() : undefined,
      model: b.model ? String(b.model).trim() : undefined,
      serialNumber: b.serialNumber ? String(b.serialNumber).trim() : undefined,
      location: b.location ? String(b.location).trim() : undefined,
      riskClass: ['HIGH', 'MEDIUM', 'LOW'].includes(String(b.riskClass).toUpperCase()) ? (String(b.riskClass).toUpperCase() as BioMeta['riskClass']) : 'MEDIUM',
      pmDueDate: b.pmDueDate ? String(b.pmDueDate) : null,
      warrantyUntil: b.warrantyUntil ? String(b.warrantyUntil) : null,
      warrantyProvider: b.warrantyProvider ? String(b.warrantyProvider).trim() : undefined,
      purchaseDate: b.purchaseDate ? String(b.purchaseDate) : null,
      purchaseCost: b.purchaseCost ? Number(b.purchaseCost) : 0,
      lastServicedAt: b.lastServicedAt || null,
      photoUrl: b.photoUrl ? String(b.photoUrl).trim() : null,
      workOrders: [],
    };
    await setMeta('bio_meta', created.id, meta);
    await writeAudit(req, 'CREATE', 'BiomedicalAsset', created.id, null, { ...created, ...meta });
    return ok(res, { ...created, ...meta }, 201);
  } catch (err: any) {
    if (err?.code === 'P2002') return fail(res, `Asset Tag "${assetCode}" already exists`, 409);
    throw err;
  }
});

router.patch('/biomedical/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const b = req.body ?? {};
  const existing = await prisma.biomedicalAsset.findUnique({ where: { id } });
  if (!existing) return fail(res, 'Biomedical asset not found', 404);

  const updated = await prisma.biomedicalAsset.update({
    where: { id },
    data: {
      ...(b.assetCode !== undefined ? { assetCode: String(b.assetCode).trim().toUpperCase() } : {}),
      ...(b.name !== undefined ? { name: String(b.name).trim() } : {}),
      ...(b.department !== undefined ? { department: String(b.department).trim() } : {}),
      ...(b.nextCalibration !== undefined ? { nextCalibration: b.nextCalibration ? new Date(String(b.nextCalibration)) : null } : {}),
      ...(b.status !== undefined ? { status: String(b.status).toUpperCase() } : {}),
    },
  });

  const prev = (await getMetaMap<BioMeta>('bio_meta', [id])).get(id) ?? {};
  const nextMeta: BioMeta = {
    ...prev,
    ...(b.manufacturer !== undefined ? { manufacturer: String(b.manufacturer) } : {}),
    ...(b.model !== undefined ? { model: String(b.model) } : {}),
    ...(b.serialNumber !== undefined ? { serialNumber: String(b.serialNumber) } : {}),
    ...(b.location !== undefined ? { location: String(b.location) } : {}),
    ...(b.riskClass !== undefined ? { riskClass: b.riskClass } : {}),
    ...(b.pmDueDate !== undefined ? { pmDueDate: b.pmDueDate || null } : {}),
    ...(b.warrantyUntil !== undefined ? { warrantyUntil: b.warrantyUntil || null } : {}),
    ...(b.warrantyProvider !== undefined ? { warrantyProvider: String(b.warrantyProvider) } : {}),
    ...(b.purchaseDate !== undefined ? { purchaseDate: b.purchaseDate || null } : {}),
    ...(b.purchaseCost !== undefined ? { purchaseCost: Number(b.purchaseCost || 0) } : {}),
    ...(b.photoUrl !== undefined ? { photoUrl: b.photoUrl ? String(b.photoUrl).trim() : null } : {}),
  };
  await setMeta('bio_meta', id, nextMeta);
  await writeAudit(req, 'UPDATE', 'BiomedicalAsset', id, existing, { ...updated, ...nextMeta });
  return ok(res, { ...updated, ...nextMeta });
});

router.delete('/biomedical/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const existing = await prisma.biomedicalAsset.findUnique({ where: { id } });
  if (!existing) return fail(res, 'Biomedical asset not found', 404);
  await prisma.biomedicalAsset.delete({ where: { id } });
  await prisma.setting.deleteMany({ where: { key: `bio_meta:${id}` } });
  await writeAudit(req, 'DELETE', 'BiomedicalAsset', id, existing, null);
  return ok(res, { deleted: true });
});

router.post('/biomedical/:id/work-orders', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const b = req.body ?? {};
  if (!b.issue) return fail(res, 'Issue / work description is required', 400);
  const asset = await prisma.biomedicalAsset.findUnique({ where: { id } });
  if (!asset) return fail(res, 'Biomedical asset not found', 404);

  let technicianName = String(b.technicianName || 'Biomedical Engineering Team');
  if (b.technicianId) {
    const emp = await prisma.employee.findUnique({ where: { id: String(b.technicianId) }, select: { firstName: true, lastName: true, employeeCode: true } });
    if (emp) technicianName = `${emp.firstName} ${emp.lastName} (${emp.employeeCode})`;
  }

  const prev = (await getMetaMap<BioMeta>('bio_meta', [id])).get(id) ?? {};
  const list = Array.isArray(prev.workOrders) ? prev.workOrders : [];
  const status = (['OPEN', 'IN_PROGRESS', 'COMPLETED'].includes(String(b.status).toUpperCase()) ? String(b.status).toUpperCase() : 'OPEN') as BioWorkOrder['status'];
  const type = (['REPAIR', 'PM', 'CALIBRATION'].includes(String(b.type).toUpperCase()) ? String(b.type).toUpperCase() : 'REPAIR') as BioWorkOrder['type'];
  const wo: BioWorkOrder = {
    id: `wo-${Date.now()}`,
    woNumber: `BMWO-${String(Date.now()).slice(-5)}`,
    type,
    priority: (['CRITICAL', 'HIGH', 'NORMAL'].includes(String(b.priority).toUpperCase()) ? String(b.priority).toUpperCase() : 'NORMAL') as BioWorkOrder['priority'],
    issue: String(b.issue).trim(),
    technicianId: b.technicianId || null,
    technicianName,
    status,
    downtimeHours: Number(b.downtimeHours || 0),
    cost: Number(b.cost || 0),
    resolutionNote: b.resolutionNote ? String(b.resolutionNote) : undefined,
    openedAt: new Date().toISOString(),
    closedAt: status === 'COMPLETED' ? new Date().toISOString() : null,
  };

  let nextCal = asset.nextCalibration;
  let nextPm = prev.pmDueDate;
  let nextAssetStatus = asset.status;
  if (status !== 'COMPLETED' && type === 'REPAIR') {
    nextAssetStatus = b.assetStatus ? String(b.assetStatus).toUpperCase() : 'MAINTENANCE';
  } else if (status === 'COMPLETED') {
    nextAssetStatus = 'OPERATIONAL';
    if (type === 'CALIBRATION') nextCal = new Date(Date.now() + 180 * 86400000);
    if (type === 'PM') nextPm = new Date(Date.now() + 90 * 86400000).toISOString();
  }

  await prisma.biomedicalAsset.update({ where: { id }, data: { status: nextAssetStatus, nextCalibration: nextCal } });
  await setMeta('bio_meta', id, {
    ...prev,
    pmDueDate: nextPm,
    lastServicedAt: status === 'COMPLETED' ? new Date().toISOString() : prev.lastServicedAt,
    workOrders: [wo, ...list],
  });
  await writeAudit(req, 'CREATE', 'BiomedicalWorkOrder', wo.id, null, { assetCode: asset.assetCode, ...wo });
  return ok(res, wo, 201);
});

router.patch('/biomedical/:id/work-orders/:woId', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const woId = String(req.params.woId);
  const b = req.body ?? {};
  const asset = await prisma.biomedicalAsset.findUnique({ where: { id } });
  if (!asset) return fail(res, 'Biomedical asset not found', 404);

  const prev = (await getMetaMap<BioMeta>('bio_meta', [id])).get(id) ?? {};
  const list = Array.isArray(prev.workOrders) ? prev.workOrders : [];
  const nextStatus = (['OPEN', 'IN_PROGRESS', 'COMPLETED'].includes(String(b.status).toUpperCase()) ? String(b.status).toUpperCase() : 'COMPLETED') as BioWorkOrder['status'];

  const updatedList = list.map((w) => {
    if (w.id !== woId) return w;
    return {
      ...w,
      status: nextStatus,
      ...(b.downtimeHours !== undefined ? { downtimeHours: Number(b.downtimeHours) } : {}),
      ...(b.cost !== undefined ? { cost: Number(b.cost) } : {}),
      ...(b.resolutionNote !== undefined ? { resolutionNote: String(b.resolutionNote) } : {}),
      closedAt: nextStatus === 'COMPLETED' ? new Date().toISOString() : null,
    };
  });

  const targetWo = updatedList.find((w) => w.id === woId);
  let nextCal = asset.nextCalibration;
  let nextPm = prev.pmDueDate;
  if (nextStatus === 'COMPLETED') {
    if (targetWo?.type === 'CALIBRATION') nextCal = new Date(Date.now() + 180 * 86400000);
    if (targetWo?.type === 'PM') nextPm = new Date(Date.now() + 90 * 86400000).toISOString();
    await prisma.biomedicalAsset.update({ where: { id }, data: { status: 'OPERATIONAL', nextCalibration: nextCal } });
  }

  await setMeta('bio_meta', id, {
    ...prev,
    pmDueDate: nextPm,
    lastServicedAt: nextStatus === 'COMPLETED' ? new Date().toISOString() : prev.lastServicedAt,
    workOrders: updatedList,
  });
  return ok(res, updatedList.find((w) => w.id === woId) ?? null);
});

// 50. Medical Coding / DRG (Encounters + ICD-10-CM + CPT/PCS + CMI + Reimbursement + Queries)
const DRG_BASE_RATE = 6200;

const ICD10_CATALOG = [
  { code: 'J18.9', description: 'Pneumonia, unspecified organism (Community-Acquired)' },
  { code: 'J44.1', description: 'Chronic obstructive pulmonary disease with acute exacerbation' },
  { code: 'I20.0', description: 'Unstable angina' },
  { code: 'I50.23', description: 'Acute on chronic systolic (congestive) heart failure' },
  { code: 'N10', description: 'Acute pyelonephritis' },
  { code: 'N17.9', description: 'Acute kidney failure, unspecified' },
  { code: 'E11.65', description: 'Type 2 diabetes mellitus with hyperglycemia' },
  { code: 'E11.9', description: 'Type 2 diabetes mellitus without complications' },
  { code: 'I10', description: 'Essential (primary) hypertension' },
  { code: 'K21.9', description: 'Gastro-esophageal reflux disease without esophagitis' },
  { code: 'M17.11', description: 'Unilateral primary osteoarthritis, right knee' },
  { code: 'A41.9', description: 'Sepsis, unspecified organism' },
  { code: 'R65.20', description: 'Severe sepsis without septic shock' },
  { code: 'I48.91', description: 'Unspecified atrial fibrillation' },
  { code: 'K80.10', description: 'Calculus of gallbladder with chronic cholecystitis' },
  { code: 'G43.909', description: 'Migraine, unspecified, not intractable' },
  { code: 'J06.9', description: 'Acute upper respiratory infection, unspecified' },
  { code: 'D64.9', description: 'Anemia, unspecified' },
  { code: 'E87.6', description: 'Hypokalemia' },
  { code: 'Z87.891', description: 'Personal history of nicotine dependence' },
];

const CPT_CATALOG = [
  { code: '99223', description: 'Initial hospital inpatient care, high complexity' },
  { code: '99233', description: 'Subsequent hospital care, high complexity' },
  { code: '99238', description: 'Hospital discharge day management, <= 30 min' },
  { code: '94002', description: 'Ventilation assist & management, initial hospital day' },
  { code: '93458', description: 'Left heart catheterization w/ coronary angiography' },
  { code: '92928', description: 'Percutaneous transcatheter placement of intracoronary stent' },
  { code: '27447', description: 'Arthroplasty, knee, condyle and plateau (Total Knee)' },
  { code: '43239', description: 'Esophagogastroduodenoscopy (EGD) w/ biopsy' },
  { code: '45380', description: 'Colonoscopy w/ biopsy, single or multiple' },
  { code: '71260', description: 'CT thorax / chest with contrast material' },
  { code: '90935', description: 'Hemodialysis procedure with single physician evaluation' },
  { code: '36556', description: 'Insertion of non-tunneled centrally inserted venous catheter' },
  { code: '93306', description: 'Transthoracic echocardiography (TTE) complete w/ Doppler' },
  { code: '0BH17EZ', description: 'ICD-10-PCS: Insertion of Endotracheal Airway via Natural Opening' },
  { code: '5A1945Z', description: 'ICD-10-PCS: Respiratory Ventilation, 24-96 Consecutive Hours' },
  { code: '0SRD0J9', description: 'ICD-10-PCS: Replacement of Left Knee Joint w/ Synthetic Substitute' },
];

interface CodingQuery {
  id: string;
  type: 'PHYSICIAN_QUERY' | 'PAYER_REJECTION' | 'AUDIT_FLAG';
  reason: string;
  targetRole: string;
  raisedBy: string;
  raisedAt: string;
  status: 'OPEN' | 'ANSWERED' | 'RESOLVED' | 'REJECTED';
  resolutionNote?: string;
  resolvedAt?: string | null;
}

interface CodingEncounterRecord {
  id: string;
  admissionId?: string | null;
  encounterCode: string;
  patientId: string;
  primaryIcd10: { code: string; description: string } | null;
  secondaryIcd10s: { code: string; description: string }[];
  procedures: { code: string; description: string }[];
  drgId?: string | null;
  drgCode?: string | null;
  status: 'UN_CODED' | 'IN_REVIEW' | 'CODED' | 'AUDITED' | 'BILLED';
  coderId?: string | null;
  coderName?: string | null;
  codedAt?: string | null;
  auditorName?: string | null;
  auditedAt?: string | null;
  expectedReimbursement?: number;
  actualReimbursement?: number;
  payerName?: string;
  notes?: string;
  queries: CodingQuery[];
  updatedAt: string;
}

router.get('/coding', async (_req, res) => {
  const [drgCodes, admissions, employees, invoices, diagnoses, storedEncounters] = await Promise.all([
    prisma.dRGCode.findMany({ orderBy: { code: 'asc' }, take: 100 }),
    prisma.admission.findMany({
      orderBy: { admittedAt: 'desc' },
      take: 50,
      include: {
        patient: { select: { id: true, patientCode: true, firstName: true, lastName: true } },
        bed: { include: { ward: { select: { name: true } } } },
      },
    }),
    prisma.employee.findMany({
      where: { deletedAt: null },
      select: { id: true, employeeCode: true, firstName: true, lastName: true, designation: true },
    }),
    prisma.invoice.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: { patientId: true, totalAmount: true, paidAmount: true, status: true },
    }),
    prisma.diagnosis.findMany({ take: 100, orderBy: { diagnosedAt: 'desc' } }),
    getSettingJson<CodingEncounterRecord[]>('coding_encounters_v1', []),
  ]);

  const empMap = new Map(employees.map((e) => [e.id, e]));
  const drgById = new Map(drgCodes.map((d) => [d.id, d]));
  const drgByCode = new Map(drgCodes.map((d) => [d.code, d]));
  const admMap = new Map(admissions.map((a) => [a.id, a]));
  const diagByPatient = new Map<string, { code: string; description: string }>();
  for (const dg of diagnoses) {
    if (!diagByPatient.has(dg.patientId)) diagByPatient.set(dg.patientId, { code: dg.icd10Code, description: dg.description });
  }
  const invByPatient = new Map<string, { total: number; paid: number }>();
  for (const inv of invoices) {
    const prev = invByPatient.get(inv.patientId) ?? { total: 0, paid: 0 };
    invByPatient.set(inv.patientId, { total: prev.total + Number(inv.totalAmount || 0), paid: prev.paid + Number(inv.paidAmount || 0) });
  }

  const allPids = Array.from(new Set([...storedEncounters.map((e) => e.patientId), ...admissions.map((a) => a.patientId)]));
  const pInfo = await buildPatientInfo(allPids);

  // Merge stored encounters + any admissions not yet stored
  const byAdmId = new Set(storedEncounters.map((e) => e.admissionId).filter(Boolean));
  const combined: CodingEncounterRecord[] = [...storedEncounters];
  for (const adm of admissions) {
    if (!byAdmId.has(adm.id)) {
      const dg = diagByPatient.get(adm.patientId) ?? null;
      combined.push({
        id: `enc-${adm.id}`,
        admissionId: adm.id,
        encounterCode: adm.admissionCode,
        patientId: adm.patientId,
        primaryIcd10: dg,
        secondaryIcd10s: [],
        procedures: [],
        drgId: null,
        drgCode: null,
        status: 'UN_CODED',
        coderId: null,
        coderName: null,
        codedAt: null,
        auditorName: null,
        auditedAt: null,
        expectedReimbursement: 0,
        actualReimbursement: Math.round((invByPatient.get(adm.patientId)?.paid ?? 0) * 100) / 100,
        payerName: 'Hospital Self-Pay / Insurance',
        notes: adm.diagnosis ?? '',
        queries: [],
        updatedAt: adm.admittedAt.toISOString(),
      });
    }
  }

  const enriched = combined.map((enc) => {
    const p = pInfo.get(enc.patientId);
    const adm = enc.admissionId ? admMap.get(enc.admissionId) : undefined;
    const drg = (enc.drgId && drgById.get(enc.drgId)) || (enc.drgCode && drgByCode.get(enc.drgCode)) || null;
    const coderEmp = enc.coderId ? empMap.get(enc.coderId) : undefined;
    const docEmp = adm?.admittingDocId ? empMap.get(adm.admittingDocId) : undefined;

    const weight = drg ? Number(drg.weight) : 0;
    const expected = enc.expectedReimbursement && enc.expectedReimbursement > 0
      ? Number(enc.expectedReimbursement)
      : Math.round(weight * DRG_BASE_RATE * 100) / 100;
    const actual = Number(enc.actualReimbursement ?? 0);
    const variance = Math.round((actual - expected) * 100) / 100;
    const queries = Array.isArray(enc.queries) ? enc.queries : [];
    const openQueryCount = queries.filter((q) => q.status === 'OPEN' || q.status === 'REJECTED').length;

    return {
      ...enc,
      patientName: p?.name ?? (adm ? `${adm.patient.firstName} ${adm.patient.lastName}` : 'Patient'),
      patientCode: p?.code ?? adm?.patient.patientCode ?? '—',
      bedLabel: p?.bedLabel ?? (adm?.bed ? `${adm.bed.ward?.name ?? 'Ward'} · ${adm.bed.bedNumber}` : 'OPD / Discharged'),
      admittingDiagnosis: adm?.diagnosis ?? enc.notes ?? '—',
      attendingDoctor: docEmp ? `Dr. ${docEmp.firstName} ${docEmp.lastName}` : 'Dr. Attending MD',
      admittedAt: adm?.admittedAt ? adm.admittedAt.toISOString() : enc.updatedAt,
      dischargedAt: adm?.dischargedAt ? adm.dischargedAt.toISOString() : null,
      drgId: drg?.id ?? enc.drgId ?? null,
      drgCode: drg?.code ?? enc.drgCode ?? null,
      drgDescription: drg?.description ?? null,
      drgWeight: weight || null,
      coderName: coderEmp ? `${coderEmp.firstName} ${coderEmp.lastName} (${coderEmp.employeeCode})` : enc.coderName ?? null,
      expectedReimbursement: expected,
      actualReimbursement: actual,
      variance,
      queries,
      openQueryCount,
    };
  });

  const weighted = enriched.filter((e) => Number(e.drgWeight || 0) > 0);
  const cmi = weighted.length > 0
    ? Math.round((weighted.reduce((s, e) => s + Number(e.drgWeight || 0), 0) / weighted.length) * 1000) / 1000
    : 0;
  const totalExpected = Math.round(enriched.reduce((s, e) => s + Number(e.expectedReimbursement || 0), 0) * 100) / 100;
  const totalActual = Math.round(enriched.reduce((s, e) => s + Number(e.actualReimbursement || 0), 0) * 100) / 100;

  return ok(res, {
    encounters: enriched,
    drgCodes,
    icd10Catalog: ICD10_CATALOG,
    cptCatalog: CPT_CATALOG,
    admissions: admissions.map((a) => ({
      id: a.id,
      admissionCode: a.admissionCode,
      patientId: a.patientId,
      patientName: `${a.patient.firstName} ${a.patient.lastName}`,
      patientCode: a.patient.patientCode,
      diagnosis: a.diagnosis,
      admittedAt: a.admittedAt.toISOString(),
      status: a.status,
    })),
    summary: {
      totalEncounters: enriched.length,
      uncodedCount: enriched.filter((e) => e.status === 'UN_CODED').length,
      inReviewCount: enriched.filter((e) => e.status === 'IN_REVIEW').length,
      codedCount: enriched.filter((e) => ['CODED', 'AUDITED', 'BILLED'].includes(e.status)).length,
      auditedCount: enriched.filter((e) => e.status === 'AUDITED').length,
      billedCount: enriched.filter((e) => e.status === 'BILLED').length,
      openQueries: enriched.reduce((s, e) => s + e.openQueryCount, 0),
      cmi,
      totalExpected,
      totalActual,
      netVariance: Math.round((totalActual - totalExpected) * 100) / 100,
    },
  });
});

router.post('/coding/encounters', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.patientId) return fail(res, 'Patient / encounter selection is required', 400);

  const list = await getSettingJson<CodingEncounterRecord[]>('coding_encounters_v1', []);
  const drg = b.drgId ? await prisma.dRGCode.findUnique({ where: { id: String(b.drgId) } }) : null;
  const coder = b.coderId ? await prisma.employee.findUnique({ where: { id: String(b.coderId) }, select: { firstName: true, lastName: true, employeeCode: true } }) : null;
  const adm = b.admissionId ? await prisma.admission.findUnique({ where: { id: String(b.admissionId) } }) : null;

  const status = (['UN_CODED', 'IN_REVIEW', 'CODED', 'AUDITED', 'BILLED'].includes(String(b.status).toUpperCase())
    ? String(b.status).toUpperCase()
    : b.drgId ? 'CODED' : 'IN_REVIEW') as CodingEncounterRecord['status'];

  const entry: CodingEncounterRecord = {
    id: b.id ? String(b.id) : `enc-${Date.now()}`,
    admissionId: b.admissionId || null,
    encounterCode: adm?.admissionCode || b.encounterCode || `ENC-${String(Date.now()).slice(-4)}`,
    patientId: String(b.patientId),
    primaryIcd10: b.primaryIcd10 || null,
    secondaryIcd10s: Array.isArray(b.secondaryIcd10s) ? b.secondaryIcd10s : [],
    procedures: Array.isArray(b.procedures) ? b.procedures : [],
    drgId: drg?.id ?? (b.drgId || null),
    drgCode: drg?.code ?? (b.drgCode || null),
    status,
    coderId: b.coderId || null,
    coderName: coder ? `${coder.firstName} ${coder.lastName} (${coder.employeeCode})` : (b.coderName || req.user?.email || 'Medical Coder'),
    codedAt: ['CODED', 'AUDITED', 'BILLED'].includes(status) ? new Date().toISOString() : null,
    auditorName: status === 'AUDITED' || status === 'BILLED' ? (b.auditorName || req.user?.email || 'Coding Auditor') : null,
    auditedAt: status === 'AUDITED' || status === 'BILLED' ? new Date().toISOString() : null,
    expectedReimbursement: b.expectedReimbursement ? Number(b.expectedReimbursement) : (drg ? Math.round(drg.weight * DRG_BASE_RATE * 100) / 100 : 0),
    actualReimbursement: Number(b.actualReimbursement || 0),
    payerName: b.payerName || 'Commercial / National Payer',
    notes: b.notes || '',
    queries: Array.isArray(b.queries) ? b.queries : [],
    updatedAt: new Date().toISOString(),
  };

  const existsIdx = list.findIndex((e) => e.id === entry.id || (entry.admissionId && e.admissionId === entry.admissionId));
  const next = existsIdx >= 0
    ? list.map((e, i) => (i === existsIdx ? { ...e, ...entry, id: e.id } : e))
    : [entry, ...list];

  await setSettingJson('coding_encounters_v1', next);
  await writeAudit(req, existsIdx >= 0 ? 'UPDATE' : 'CREATE', 'CodingEncounter', entry.id, null, entry);
  return ok(res, entry, existsIdx >= 0 ? 200 : 201);
});

router.patch('/coding/encounters/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const b = req.body ?? {};
  const list = await getSettingJson<CodingEncounterRecord[]>('coding_encounters_v1', []);

  let existing = list.find((e) => e.id === id);
  if (!existing && id.startsWith('enc-')) {
    const admId = id.slice(4);
    const adm = await prisma.admission.findUnique({ where: { id: admId } });
    if (adm) {
      existing = {
        id,
        admissionId: adm.id,
        encounterCode: adm.admissionCode,
        patientId: adm.patientId,
        primaryIcd10: null,
        secondaryIcd10s: [],
        procedures: [],
        drgId: null,
        drgCode: null,
        status: 'UN_CODED',
        queries: [],
        updatedAt: new Date().toISOString(),
      };
    }
  }
  if (!existing) return fail(res, 'Coding encounter not found', 404);

  const drg = b.drgId !== undefined
    ? (b.drgId ? await prisma.dRGCode.findUnique({ where: { id: String(b.drgId) } }) : null)
    : undefined;
  const coder = b.coderId
    ? await prisma.employee.findUnique({ where: { id: String(b.coderId) }, select: { firstName: true, lastName: true, employeeCode: true } })
    : undefined;
  const nextStatus = (b.status ? String(b.status).toUpperCase() : existing.status) as CodingEncounterRecord['status'];
  const now = new Date().toISOString();

  const updated: CodingEncounterRecord = {
    ...existing,
    ...(b.primaryIcd10 !== undefined ? { primaryIcd10: b.primaryIcd10 } : {}),
    ...(b.secondaryIcd10s !== undefined ? { secondaryIcd10s: b.secondaryIcd10s } : {}),
    ...(b.procedures !== undefined ? { procedures: b.procedures } : {}),
    ...(drg !== undefined ? { drgId: drg?.id ?? null, drgCode: drg?.code ?? null } : {}),
    status: nextStatus,
    ...(b.coderId !== undefined ? { coderId: b.coderId || null } : {}),
    ...(coder ? { coderName: `${coder.firstName} ${coder.lastName} (${coder.employeeCode})` } : b.coderName !== undefined ? { coderName: b.coderName } : {}),
    ...(!existing.codedAt && ['CODED', 'AUDITED', 'BILLED'].includes(nextStatus) ? { codedAt: now, coderName: existing.coderName || req.user?.email || 'Medical Coder' } : {}),
    ...(nextStatus === 'AUDITED' || nextStatus === 'BILLED' ? { auditorName: b.auditorName || existing.auditorName || req.user?.email || 'Coding Auditor', auditedAt: existing.auditedAt || now } : {}),
    ...(b.expectedReimbursement !== undefined ? { expectedReimbursement: Number(b.expectedReimbursement) } : drg ? { expectedReimbursement: Math.round(drg.weight * DRG_BASE_RATE * 100) / 100 } : {}),
    ...(b.actualReimbursement !== undefined ? { actualReimbursement: Number(b.actualReimbursement) } : {}),
    ...(b.payerName !== undefined ? { payerName: String(b.payerName) } : {}),
    ...(b.notes !== undefined ? { notes: String(b.notes) } : {}),
    updatedAt: now,
  };

  const exists = list.some((e) => e.id === id);
  const nextList = exists ? list.map((e) => (e.id === id ? updated : e)) : [updated, ...list];
  await setSettingJson('coding_encounters_v1', nextList);
  await writeAudit(req, 'UPDATE', 'CodingEncounter', id, existing, updated);
  return ok(res, updated);
});

router.post('/coding/encounters/:id/queries', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const b = req.body ?? {};
  if (!b.reason) return fail(res, 'Query / rejection reason is required', 400);
  const list = await getSettingJson<CodingEncounterRecord[]>('coding_encounters_v1', []);
  const existing = list.find((e) => e.id === id);
  if (!existing) return fail(res, 'Coding encounter not found (save encounter coding first)', 404);

  const q: CodingQuery = {
    id: `cq-${Date.now()}`,
    type: (['PHYSICIAN_QUERY', 'PAYER_REJECTION', 'AUDIT_FLAG'].includes(String(b.type).toUpperCase())
      ? String(b.type).toUpperCase()
      : 'PHYSICIAN_QUERY') as CodingQuery['type'],
    reason: String(b.reason).trim(),
    targetRole: String(b.targetRole || 'Attending Physician'),
    raisedBy: req.user?.email ?? 'Coding Team',
    raisedAt: new Date().toISOString(),
    status: String(b.type).toUpperCase() === 'PAYER_REJECTION' ? 'REJECTED' : 'OPEN',
  };

  const next = list.map((e) => (e.id === id ? { ...e, queries: [q, ...(e.queries || [])], updatedAt: new Date().toISOString() } : e));
  await setSettingJson('coding_encounters_v1', next);
  return ok(res, q, 201);
});

router.patch('/coding/encounters/:id/queries/:qid', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const qid = String(req.params.qid);
  const b = req.body ?? {};
  const list = await getSettingJson<CodingEncounterRecord[]>('coding_encounters_v1', []);
  const nextStatus = (['OPEN', 'ANSWERED', 'RESOLVED', 'REJECTED'].includes(String(b.status).toUpperCase()) ? String(b.status).toUpperCase() : 'RESOLVED') as CodingQuery['status'];

  const next = list.map((e) => {
    if (e.id !== id) return e;
    return {
      ...e,
      queries: (e.queries || []).map((q) => (q.id === qid ? {
        ...q,
        status: nextStatus,
        ...(b.resolutionNote !== undefined ? { resolutionNote: String(b.resolutionNote) } : {}),
        resolvedAt: nextStatus === 'RESOLVED' ? new Date().toISOString() : q.resolvedAt,
      } : q)),
      updatedAt: new Date().toISOString(),
    };
  });
  await setSettingJson('coding_encounters_v1', next);
  return ok(res, { updated: true });
});

router.post('/coding/drg', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.code || !b.description) return fail(res, 'DRG code and description are required', 400);
  const code = String(b.code).trim().toUpperCase();
  try {
    const rec = await prisma.dRGCode.create({
      data: { code, description: String(b.description).trim(), weight: Number(b.weight || 1) },
    });
    await writeAudit(req, 'CREATE', 'DRGCode', rec.id, null, rec);
    return ok(res, rec, 201);
  } catch (err: any) {
    if (err?.code === 'P2002') return fail(res, `DRG Code "${code}" already exists`, 409);
    throw err;
  }
});

router.patch('/coding/drg/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const b = req.body ?? {};
  const rec = await prisma.dRGCode.update({
    where: { id },
    data: {
      ...(b.code !== undefined ? { code: String(b.code).trim().toUpperCase() } : {}),
      ...(b.description !== undefined ? { description: String(b.description).trim() } : {}),
      ...(b.weight !== undefined ? { weight: Number(b.weight) } : {}),
    },
  });
  return ok(res, rec);
});

router.delete('/coding/drg/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  await prisma.dRGCode.delete({ where: { id } });
  return ok(res, { deleted: true });
});

// 51. Mortuary (+ Death Certificate PDF)
router.get('/mortuary', async (_req, res) => ok(res, await prisma.mortuary.findMany({ orderBy: { dateOfDeath: 'desc' }, take: 30 })));
router.get('/mortuary/:id/death-cert', async (req, res) => {
  const m = await prisma.mortuary.findUnique({ where: { id: String(req.params.id) } });
  if (!m) return fail(res, 'Mortuary record not found', 404);
  streamHospitalPdf(res, `death-cert-${m.compartment}`, 'Medical Certificate of Death', (doc) => {
    doc.text(`Deceased Name: ${m.deceasedName}`);
    doc.text(`Compartment: ${m.compartment}`);
    doc.text(`Date of Death: ${m.dateOfDeath.toISOString().slice(0, 10)}`);
    doc.text(`Cause of Death: ${m.causeOfDeath ?? 'Pending Coroner Review'}`);
    doc.text(`Status: ${m.status}`);
  });
});

// 52. Housekeeping
router.get('/housekeeping', async (_req, res) => ok(res, await prisma.housekeepingTask.findMany({ orderBy: { createdAt: 'desc' }, take: 30 })));

// 53. Laundry & Linen
router.get('/linen', async (_req, res) => ok(res, await prisma.linenInventory.findMany({ orderBy: { itemName: 'asc' }, take: 30 })));

// 54. Security & Visitors
router.get('/visitors', async (_req, res) => ok(res, await prisma.visitorLog.findMany({ orderBy: { checkIn: 'desc' }, take: 30 })));
router.post('/visitors', async (req: AuthRequest, res) => {
  const v = await prisma.visitorLog.create({
    data: { visitorName: String(req.body.visitorName), badgeNumber: `BDG-${Date.now().toString().slice(-4)}`, visiting: String(req.body.visiting) },
  });
  await writeAudit(req, 'CREATE', 'VisitorLog', v.id, null, v);
  return ok(res, v, 201);
});

// 55–58. Facility, Transport & Fleet, Cafeteria & Dietary, Parking Management
router.use(supportOpsRouter);

export default router;
