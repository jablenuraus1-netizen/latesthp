import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok, fail } from '../utils/response';
import { AuthRequest } from '../middleware/auth.middleware';
import { writeAudit } from '../middleware/audit.middleware';

export const complianceRouter = Router();

// ── Shared Setting Metadata Helpers ──────────────────────────────────────────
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

async function setMeta(prefix: string, id: string, value: unknown) {
  const key = `${prefix}:${id}`;
  await prisma.setting.upsert({
    where: { key },
    update: { value: JSON.stringify(value) },
    create: { key, value: JSON.stringify(value), group: 'COMPLIANCE' },
  });
}

async function getSettingJson<T>(key: string, fallback: T): Promise<T> {
  const row = await prisma.setting.findUnique({ where: { key } });
  if (!row) return fallback;
  try {
    return JSON.parse(row.value) as T;
  } catch {
    return fallback;
  }
}

async function setSettingJson(key: string, value: unknown) {
  await prisma.setting.upsert({
    where: { key },
    update: { value: JSON.stringify(value) },
    create: { key, value: JSON.stringify(value), group: 'COMPLIANCE' },
  });
}

function dayOffset(days: number): string {
  return new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
}

// ── 4. CLINICAL AUDIT & RESEARCH ─────────────────────────────────────────────
export type AuditSeverity = 'CRITICAL' | 'MAJOR' | 'MINOR' | 'OBSERVATION';
export type AuditStatus = 'COMPLIANT' | 'ACTION_REQUIRED' | 'UNDER_REVIEW';
export type ActionStatus = 'OPEN' | 'IN_PROGRESS' | 'VERIFIED' | 'CLOSED';

interface ClinicalAuditMeta {
  auditCode?: string;
  topic?: string;
  targetPct?: number;
  leadAuditor?: string;
  findingSeverity?: AuditSeverity;
  findingsSummary?: string;
  status?: AuditStatus;
  reviewDate?: string;
  period?: string;
}

export interface AuditActionPlan {
  id: string;
  auditId: string;
  auditCode: string;
  topic: string;
  title: string;
  owner: string;
  department: string;
  severity: AuditSeverity;
  dueDate: string;
  reviewDate: string;
  status: ActionStatus;
  notes?: string;
}

const DEFAULT_ACTION_PLANS: AuditActionPlan[] = [
  {
    id: 'ca-act-1',
    auditId: '',
    auditCode: 'AUD-001',
    topic: 'Sepsis Bundle Compliance',
    title: 'Deploy automated 1-hour lactate & blood culture alert in ER order set',
    owner: 'Dr. Farhana Rahman',
    department: 'Emergency',
    severity: 'CRITICAL',
    dueDate: dayOffset(5),
    reviewDate: dayOffset(14),
    status: 'IN_PROGRESS',
    notes: 'IT EHR build 80% complete; bedside sepsis cart restocked.',
  },
  {
    id: 'ca-act-2',
    auditId: '',
    auditCode: 'AUD-002',
    topic: 'Hand Hygiene',
    title: 'Add evening-shift alcohol rub dispensers outside Ward B bay doors',
    owner: 'Infection Control Officer',
    department: 'Internal Medicine',
    severity: 'MAJOR',
    dueDate: dayOffset(9),
    reviewDate: dayOffset(21),
    status: 'OPEN',
    notes: 'Evening shift compliance trailed day shift by 9.2%.',
  },
  {
    id: 'ca-act-3',
    auditId: '',
    auditCode: 'AUD-003',
    topic: 'Surgical Safety Checklist',
    title: 'Mandate digital sign-out sponge & implant count before OT exit',
    owner: 'Dr. Kamrul Islam',
    department: 'Surgery',
    severity: 'MINOR',
    dueDate: dayOffset(16),
    reviewDate: dayOffset(30),
    status: 'IN_PROGRESS',
    notes: 'Pre-op timeout is at 98%; sign-out section needs hard stop.',
  },
  {
    id: 'ca-act-4',
    auditId: '',
    auditCode: 'AUD-004',
    topic: 'Antibiotic Stewardship',
    title: 'Enforce 48-hour restricted carbapenem de-escalation sign-off',
    owner: 'Sadia Afrin, PharmD',
    department: 'ICU',
    severity: 'MAJOR',
    dueDate: dayOffset(-2),
    reviewDate: dayOffset(10),
    status: 'VERIFIED',
    notes: 'Weekly ID pharmacist review reduced DOT by 11%.',
  },
];

function inferTopic(title: string): string {
  const t = title.toLowerCase();
  if (t.includes('sepsis')) return 'Sepsis Bundle Compliance';
  if (t.includes('hand') || t.includes('hygiene')) return 'Hand Hygiene';
  if (t.includes('surg') || t.includes('checklist') || t.includes('timeout')) return 'Surgical Safety Checklist';
  if (t.includes('antibiotic') || t.includes('antimicrob') || t.includes('steward')) return 'Antibiotic Stewardship';
  if (t.includes('fall')) return 'Fall Risk Assessment';
  if (t.includes('medic') || t.includes('reconcil')) return 'Medication Reconciliation';
  return 'Clinical Quality Audit';
}

function inferTarget(topic: string): number {
  if (topic === 'Surgical Safety Checklist') return 98;
  if (topic === 'Sepsis Bundle Compliance') return 90;
  if (topic === 'Hand Hygiene') return 90;
  if (topic === 'Antibiotic Stewardship') return 92;
  return 90;
}

function inferSeverity(compliance: number, targetPct: number): AuditSeverity {
  const gap = targetPct - compliance;
  if (gap >= 12) return 'CRITICAL';
  if (gap >= 6) return 'MAJOR';
  if (gap > 0) return 'MINOR';
  return 'OBSERVATION';
}

function inferStatus(compliance: number, targetPct: number): AuditStatus {
  if (compliance >= targetPct) return 'COMPLIANT';
  if (targetPct - compliance >= 5) return 'ACTION_REQUIRED';
  return 'UNDER_REVIEW';
}

complianceRouter.get('/clinical-audit', async (_req, res) => {
  const [rows, actionPlans] = await Promise.all([
    prisma.clinicalAudit.findMany({ orderBy: { auditedAt: 'desc' }, take: 100 }),
    getSettingJson<AuditActionPlan[]>('compliance:clinical_audit_actions', DEFAULT_ACTION_PLANS),
  ]);
  const metaMap = await getMetaMap<ClinicalAuditMeta>('ca_meta', rows.map((r) => r.id));

  const audits = rows.map((r, idx) => {
    const m = metaMap.get(r.id) ?? {};
    const topic = m.topic ?? inferTopic(r.title);
    const targetPct = m.targetPct ?? inferTarget(topic);
    const compliance = Math.round(Number(r.compliance) * 10) / 10;
    const findingSeverity = m.findingSeverity ?? inferSeverity(compliance, targetPct);
    const status = m.status ?? inferStatus(compliance, targetPct);
    const auditCode = m.auditCode ?? `AUD-${String(rows.length - idx).padStart(3, '0')}`;
    const compliantCases = Math.round((r.sampleSize * compliance) / 100);
    const linkedActions = actionPlans.filter((a) => a.auditId === r.id || a.auditCode === auditCode || a.topic === topic);

    return {
      id: r.id,
      auditCode,
      title: r.title,
      topic,
      department: r.department,
      sampleSize: r.sampleSize,
      compliantCases,
      compliance,
      targetPct,
      variancePct: Math.round((compliance - targetPct) * 10) / 10,
      leadAuditor: m.leadAuditor ?? 'Clinical Quality Committee',
      findingSeverity,
      findingsSummary: m.findingsSummary ?? (compliance >= targetPct
        ? 'Meets institutional benchmark with minor documentation reminders.'
        : `Compliance trailing target by ${Math.round((targetPct - compliance) * 10) / 10}%; corrective plan active.`),
      status,
      period: m.period ?? 'Dec 2026',
      reviewDate: m.reviewDate ?? dayOffset(14 + (idx % 4) * 7),
      auditedAt: r.auditedAt.toISOString(),
      openActionCount: linkedActions.filter((a) => a.status !== 'CLOSED' && a.status !== 'VERIFIED').length,
    };
  });

  const totalAudited = audits.reduce((s, a) => s + a.sampleSize, 0);
  const avgCompliance = audits.length > 0
    ? Math.round((audits.reduce((s, a) => s + a.compliance, 0) / audits.length) * 10) / 10
    : 0;
  const avgTarget = audits.length > 0
    ? Math.round((audits.reduce((s, a) => s + a.targetPct, 0) / audits.length) * 10) / 10
    : 90;

  const chartData = audits.slice(0, 8).map((a) => ({
    label: a.topic.length > 18 ? a.topic.slice(0, 17).trim() + '…' : a.topic,
    fullTopic: `${a.topic} (${a.department})`,
    sampleSize: a.sampleSize,
    compliance: a.compliance,
    target: a.targetPct,
    department: a.department,
  }));

  const normalizedActions = actionPlans.map((a) => ({
    ...a,
    overdue: a.status !== 'CLOSED' && a.status !== 'VERIFIED' && new Date(a.dueDate).getTime() < Date.now(),
  }));

  return ok(res, {
    audits,
    actionPlans: normalizedActions,
    chartData,
    summary: {
      totalAudits: audits.length,
      totalCasesSampled: totalAudited,
      avgCompliance,
      avgTarget,
      compliantCount: audits.filter((a) => a.status === 'COMPLIANT').length,
      actionRequiredCount: audits.filter((a) => a.status === 'ACTION_REQUIRED').length,
      criticalFindings: audits.filter((a) => a.findingSeverity === 'CRITICAL' || a.findingSeverity === 'MAJOR').length,
      openActionPlans: normalizedActions.filter((a) => a.status === 'OPEN' || a.status === 'IN_PROGRESS').length,
    },
  });
});

complianceRouter.post('/clinical-audit', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.title || !b.department || b.sampleSize === undefined || b.compliance === undefined) {
    return fail(res, 'Audit title, department, sample size, and compliance % are required', 400);
  }
  const sampleSize = Math.max(1, Number(b.sampleSize));
  const compliance = Math.max(0, Math.min(100, Number(b.compliance)));
  const topic = String(b.topic || inferTopic(String(b.title))).trim();
  const targetPct = Math.max(1, Math.min(100, Number(b.targetPct ?? inferTarget(topic))));

  const created = await prisma.clinicalAudit.create({
    data: {
      title: String(b.title).trim(),
      department: String(b.department).trim(),
      sampleSize,
      compliance,
      auditedAt: b.auditedAt ? new Date(String(b.auditedAt)) : new Date(),
    },
  });
  const count = await prisma.clinicalAudit.count();
  await setMeta('ca_meta', created.id, {
    auditCode: `AUD-${String(count).padStart(3, '0')}`,
    topic,
    targetPct,
    leadAuditor: b.leadAuditor ? String(b.leadAuditor).trim() : 'Clinical Quality Committee',
    findingSeverity: ['CRITICAL', 'MAJOR', 'MINOR', 'OBSERVATION'].includes(b.findingSeverity)
      ? b.findingSeverity
      : inferSeverity(compliance, targetPct),
    findingsSummary: b.findingsSummary ? String(b.findingsSummary).trim() : undefined,
    status: ['COMPLIANT', 'ACTION_REQUIRED', 'UNDER_REVIEW'].includes(b.status)
      ? b.status
      : inferStatus(compliance, targetPct),
    reviewDate: b.reviewDate ? String(b.reviewDate).slice(0, 10) : dayOffset(21),
    period: b.period ? String(b.period).trim() : 'Dec 2026',
  });
  await writeAudit(req, 'CREATE', 'ClinicalAudit', created.id, null, created);
  return ok(res, created, 201);
});

complianceRouter.patch('/clinical-audit/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const b = req.body ?? {};
  const existing = await prisma.clinicalAudit.findUnique({ where: { id } });
  if (!existing) return fail(res, 'Clinical audit not found', 404);
  const prev = (await getMetaMap<ClinicalAuditMeta>('ca_meta', [id])).get(id) ?? {};

  const compliance = b.compliance !== undefined ? Math.max(0, Math.min(100, Number(b.compliance))) : existing.compliance;
  const targetPct = b.targetPct !== undefined ? Math.max(1, Math.min(100, Number(b.targetPct))) : (prev.targetPct ?? 90);

  const updated = await prisma.clinicalAudit.update({
    where: { id },
    data: {
      ...(b.title !== undefined ? { title: String(b.title).trim() } : {}),
      ...(b.department !== undefined ? { department: String(b.department).trim() } : {}),
      ...(b.sampleSize !== undefined ? { sampleSize: Math.max(1, Number(b.sampleSize)) } : {}),
      compliance,
    },
  });
  await setMeta('ca_meta', id, {
    ...prev,
    targetPct,
    ...(b.topic !== undefined ? { topic: String(b.topic).trim() } : {}),
    ...(b.leadAuditor !== undefined ? { leadAuditor: String(b.leadAuditor).trim() } : {}),
    ...(b.findingSeverity && ['CRITICAL', 'MAJOR', 'MINOR', 'OBSERVATION'].includes(b.findingSeverity)
      ? { findingSeverity: b.findingSeverity }
      : {}),
    ...(b.findingsSummary !== undefined ? { findingsSummary: String(b.findingsSummary).trim() } : {}),
    ...(b.status && ['COMPLIANT', 'ACTION_REQUIRED', 'UNDER_REVIEW'].includes(b.status)
      ? { status: b.status }
      : { status: inferStatus(compliance, targetPct) }),
    ...(b.reviewDate ? { reviewDate: String(b.reviewDate).slice(0, 10) } : {}),
    ...(b.period ? { period: String(b.period).trim() } : {}),
  });
  await writeAudit(req, 'UPDATE', 'ClinicalAudit', id, existing, updated);
  return ok(res, updated);
});

complianceRouter.delete('/clinical-audit/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  await prisma.clinicalAudit.delete({ where: { id } });
  await writeAudit(req, 'DELETE', 'ClinicalAudit', id);
  return ok(res, { deleted: true });
});

complianceRouter.post('/clinical-audit/actions', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.title || !b.owner) return fail(res, 'Action title and owner are required', 400);
  const actions = await getSettingJson<AuditActionPlan[]>('compliance:clinical_audit_actions', DEFAULT_ACTION_PLANS);
  const entry: AuditActionPlan = {
    id: `ca-act-${Date.now()}`,
    auditId: String(b.auditId || ''),
    auditCode: String(b.auditCode || 'AUD-GEN'),
    topic: String(b.topic || 'Clinical Quality Audit'),
    title: String(b.title).trim(),
    owner: String(b.owner).trim(),
    department: String(b.department || 'Clinical Quality').trim(),
    severity: ['CRITICAL', 'MAJOR', 'MINOR', 'OBSERVATION'].includes(b.severity) ? b.severity : 'MAJOR',
    dueDate: b.dueDate ? String(b.dueDate).slice(0, 10) : dayOffset(14),
    reviewDate: b.reviewDate ? String(b.reviewDate).slice(0, 10) : dayOffset(28),
    status: ['OPEN', 'IN_PROGRESS', 'VERIFIED', 'CLOSED'].includes(b.status) ? b.status : 'OPEN',
    notes: b.notes ? String(b.notes).trim() : undefined,
  };
  await setSettingJson('compliance:clinical_audit_actions', [entry, ...actions]);
  await writeAudit(req, 'CREATE', 'ClinicalAuditAction', entry.id, null, entry);
  return ok(res, entry, 201);
});

complianceRouter.patch('/clinical-audit/actions/:actionId', async (req: AuthRequest, res) => {
  const actionId = String(req.params.actionId);
  const b = req.body ?? {};
  const actions = await getSettingJson<AuditActionPlan[]>('compliance:clinical_audit_actions', DEFAULT_ACTION_PLANS);
  const idx = actions.findIndex((a) => a.id === actionId);
  if (idx === -1) return fail(res, 'Action plan not found', 404);
  actions[idx] = {
    ...actions[idx],
    ...(b.status && ['OPEN', 'IN_PROGRESS', 'VERIFIED', 'CLOSED'].includes(b.status) ? { status: b.status } : {}),
    ...(b.owner ? { owner: String(b.owner).trim() } : {}),
    ...(b.reviewDate ? { reviewDate: String(b.reviewDate).slice(0, 10) } : {}),
    ...(b.notes !== undefined ? { notes: String(b.notes).trim() } : {}),
  };
  await setSettingJson('compliance:clinical_audit_actions', actions);
  await writeAudit(req, 'UPDATE', 'ClinicalAuditAction', actionId, null, actions[idx]);
  return ok(res, actions[idx]);
});

// ── 5. STATUTORY & REGULATORY REPORTING ──────────────────────────────────────
export type StatutoryStatus = 'DRAFT' | 'SUBMITTED' | 'ACKNOWLEDGED' | 'OVERDUE';
export type StatutoryCategory =
  | 'Birth/Death Registry'
  | 'Notifiable Diseases'
  | 'Biomedical Waste'
  | 'Narcotics/Controlled Drugs'
  | 'Radiation Safety';

export interface StatutoryFiling {
  id: string;
  filingCode: string;
  category: StatutoryCategory;
  title: string;
  authority: string;
  frequency: 'Weekly' | 'Monthly' | 'Quarterly' | 'Annual';
  period: string;
  dueDate: string;
  submittedAt: string | null;
  ackNumber: string | null;
  preparedBy: string;
  status: StatutoryStatus;
  recordCount: number;
  notes: string;
}

const DEFAULT_STATUTORY_FILINGS: StatutoryFiling[] = [
  {
    id: 'stat-1',
    filingCode: 'REG-BDR-202612',
    category: 'Birth/Death Registry',
    title: 'Monthly Vital Events — Birth & Death Register',
    authority: 'Civil Registration & Vital Statistics Office',
    frequency: 'Monthly',
    period: 'Dec 2026',
    dueDate: dayOffset(9),
    submittedAt: null,
    ackNumber: null,
    preparedBy: 'Medical Records Officer',
    status: 'DRAFT',
    recordCount: 64,
    notes: '52 live births, 12 deaths verified against death certificate counterfoils.',
  },
  {
    id: 'stat-2',
    filingCode: 'REG-NDS-2026W51',
    category: 'Notifiable Diseases',
    title: 'Weekly Notifiable Disease Surveillance (IDSR)',
    authority: 'Directorate General of Health Services (MOH)',
    frequency: 'Weekly',
    period: 'Dec 2026',
    dueDate: dayOffset(-2),
    submittedAt: dayOffset(-3),
    ackNumber: 'MOH-IDSR-88412',
    preparedBy: 'Infection Control Officer',
    status: 'ACKNOWLEDGED',
    recordCount: 19,
    notes: '11 Dengue, 5 TB, 3 Hepatitis B cases notified with serology confirmation.',
  },
  {
    id: 'stat-3',
    filingCode: 'REG-BMW-202611',
    category: 'Biomedical Waste',
    title: 'Hazardous & Infectious Waste Manifest Return',
    authority: 'Department of Environment — Waste Division',
    frequency: 'Monthly',
    period: 'Nov 2026',
    dueDate: dayOffset(-6),
    submittedAt: null,
    ackNumber: null,
    preparedBy: 'Facility Safety Lead',
    status: 'OVERDUE',
    recordCount: 418,
    notes: 'Awaiting signed incineration weight slip from licensed vendor (418 kg infectious).',
  },
  {
    id: 'stat-4',
    filingCode: 'REG-NAR-202612',
    category: 'Narcotics/Controlled Drugs',
    title: 'Schedule II/III Narcotics & Psychotropics Ledger',
    authority: 'Department of Narcotics Control',
    frequency: 'Monthly',
    period: 'Dec 2026',
    dueDate: dayOffset(14),
    submittedAt: dayOffset(-1),
    ackNumber: 'DNC-2026-4419',
    preparedBy: 'Chief Pharmacist',
    status: 'SUBMITTED',
    recordCount: 127,
    notes: 'Morphine, Fentanyl, and Midazolam vials reconciled 100% with OT wastage log.',
  },
  {
    id: 'stat-5',
    filingCode: 'REG-RAD-2026Q4',
    category: 'Radiation Safety',
    title: 'TLD Dosimetry & X-Ray/CT Equipment Safety Filing',
    authority: 'Atomic Energy Regulatory Authority',
    frequency: 'Quarterly',
    period: 'Q4 2026',
    dueDate: dayOffset(18),
    submittedAt: null,
    ackNumber: null,
    preparedBy: 'Radiation Safety Officer (RSO)',
    status: 'DRAFT',
    recordCount: 38,
    notes: '38 radiology staff badge readings collated; zero readings above 5 mSv threshold.',
  },
  {
    id: 'stat-6',
    filingCode: 'REG-BDR-202611',
    category: 'Birth/Death Registry',
    title: 'Monthly Vital Events — Birth & Death Register',
    authority: 'Civil Registration & Vital Statistics Office',
    frequency: 'Monthly',
    period: 'Nov 2026',
    dueDate: dayOffset(-18),
    submittedAt: dayOffset(-20),
    ackNumber: 'CRVS-1126-908',
    preparedBy: 'Medical Records Officer',
    status: 'ACKNOWLEDGED',
    recordCount: 58,
    notes: 'All neonatal and inpatient vital events reconciled and acknowledged.',
  },
  {
    id: 'stat-7',
    filingCode: 'REG-NDS-202611',
    category: 'Notifiable Diseases',
    title: 'Monthly Vector-Borne & Communicable Disease Summary',
    authority: 'Directorate General of Health Services (MOH)',
    frequency: 'Monthly',
    period: 'Nov 2026',
    dueDate: dayOffset(-15),
    submittedAt: dayOffset(-16),
    ackNumber: 'MOH-VBD-202611',
    preparedBy: 'Epidemiology Coordinator',
    status: 'ACKNOWLEDGED',
    recordCount: 31,
    notes: 'Consolidated weekly surveillance forms W45–W48 submitted on time.',
  },
  {
    id: 'stat-8',
    filingCode: 'REG-RAD-2026Q3',
    category: 'Radiation Safety',
    title: 'Q3 Dosimetry & Fluoroscopy Calibration Return',
    authority: 'Atomic Energy Regulatory Authority',
    frequency: 'Quarterly',
    period: 'Q3 2026',
    dueDate: dayOffset(-72),
    submittedAt: dayOffset(-75),
    ackNumber: 'AERA-2026Q3-312',
    preparedBy: 'Radiation Safety Officer (RSO)',
    status: 'ACKNOWLEDGED',
    recordCount: 36,
    notes: 'C-Arm and CT suite leak tests passed within regulatory limits.',
  },
];

complianceRouter.get('/statutory', async (req, res) => {
  const periodFilter = req.query.period ? String(req.query.period) : 'ALL';
  const [filings, patientCount, admissionCount, labCount] = await Promise.all([
    getSettingJson<StatutoryFiling[]>('compliance:statutory_filings', DEFAULT_STATUTORY_FILINGS),
    prisma.patient.count({ where: { deletedAt: null } }),
    prisma.admission.count(),
    prisma.labOrder.count(),
  ]);

  const now = Date.now();
  const enriched = filings.map((f) => {
    const dueMs = new Date(f.dueDate).getTime();
    const daysUntilDue = Math.ceil((dueMs - now) / 86400000);
    const effectiveStatus: StatutoryStatus =
      f.status === 'DRAFT' && daysUntilDue < 0 ? 'OVERDUE' : f.status;

    let keyMetrics: { label: string; value: string }[] = [];
    if (f.category === 'Birth/Death Registry') {
      keyMetrics = [
        { label: 'Vital Events Logged', value: String(f.recordCount) },
        { label: 'Active Patients in Registry', value: String(patientCount) },
        { label: 'Total Admissions Ref.', value: String(admissionCount) },
      ];
    } else if (f.category === 'Notifiable Diseases') {
      keyMetrics = [
        { label: 'Notified Cases', value: String(f.recordCount) },
        { label: 'Lab Orders Cross-Checked', value: String(labCount) },
        { label: 'Authority SLA', value: 'Weekly / 24h Critical' },
      ];
    } else if (f.category === 'Biomedical Waste') {
      keyMetrics = [
        { label: 'Hazardous Mass Logged', value: `${f.recordCount} kg` },
        { label: 'Segregation Compliance', value: '98.4%' },
        { label: 'Manifest Status', value: effectiveStatus === 'OVERDUE' ? 'Pending Vendor Slip' : 'Verified' },
      ];
    } else if (f.category === 'Narcotics/Controlled Drugs') {
      keyMetrics = [
        { label: 'Controlled Transactions', value: String(f.recordCount) },
        { label: 'Balance Discrepancy', value: '0 units' },
        { label: 'Dual-Witness Sign-Off', value: '100%' },
      ];
    } else {
      keyMetrics = [
        { label: 'Staff Badges Monitored', value: String(f.recordCount) },
        { label: 'Exceedances (>5 mSv)', value: '0' },
        { label: 'Calibration Status', value: 'Current' },
      ];
    }

    return {
      ...f,
      status: effectiveStatus,
      daysUntilDue,
      keyMetrics,
    };
  });

  const periods = Array.from(new Set(enriched.map((f) => f.period)));
  const scoped = periodFilter !== 'ALL' ? enriched.filter((f) => f.period === periodFilter) : enriched;

  const acknowledged = scoped.filter((f) => f.status === 'ACKNOWLEDGED').length;
  const submitted = scoped.filter((f) => f.status === 'SUBMITTED').length;
  const drafts = scoped.filter((f) => f.status === 'DRAFT').length;
  const overdue = scoped.filter((f) => f.status === 'OVERDUE').length;
  const onTimeRate = scoped.length > 0 ? Math.round(((acknowledged + submitted) / scoped.length) * 100) : 100;

  return ok(res, {
    filings: enriched,
    periods,
    calendar: [...enriched]
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
      .map((f) => ({
        id: f.id,
        filingCode: f.filingCode,
        category: f.category,
        title: f.title,
        authority: f.authority,
        dueDate: f.dueDate,
        daysUntilDue: f.daysUntilDue,
        status: f.status,
        period: f.period,
        frequency: f.frequency,
      })),
    summary: {
      total: scoped.length,
      acknowledged,
      submitted,
      drafts,
      overdue,
      onTimeRate,
      dueNext14Days: enriched.filter((f) => (f.status === 'DRAFT' || f.status === 'OVERDUE') && f.daysUntilDue <= 14).length,
    },
  });
});

complianceRouter.post('/statutory', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.category || !b.title || !b.period || !b.dueDate) {
    return fail(res, 'Category, title, reporting period, and due date are required', 400);
  }
  const filings = await getSettingJson<StatutoryFiling[]>('compliance:statutory_filings', DEFAULT_STATUTORY_FILINGS);
  const catShort: Record<string, string> = {
    'Birth/Death Registry': 'BDR',
    'Notifiable Diseases': 'NDS',
    'Biomedical Waste': 'BMW',
    'Narcotics/Controlled Drugs': 'NAR',
    'Radiation Safety': 'RAD',
  };
  const prefix = catShort[String(b.category)] ?? 'REG';
  const entry: StatutoryFiling = {
    id: `stat-${Date.now()}`,
    filingCode: `REG-${prefix}-${String(b.period).replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 8)}`,
    category: b.category as StatutoryCategory,
    title: String(b.title).trim(),
    authority: String(b.authority || 'National Health Regulatory Authority').trim(),
    frequency: ['Weekly', 'Monthly', 'Quarterly', 'Annual'].includes(b.frequency) ? b.frequency : 'Monthly',
    period: String(b.period).trim(),
    dueDate: String(b.dueDate).slice(0, 10),
    submittedAt: b.status === 'SUBMITTED' || b.status === 'ACKNOWLEDGED' ? new Date().toISOString().slice(0, 10) : null,
    ackNumber: b.ackNumber ? String(b.ackNumber).trim() : null,
    preparedBy: String(b.preparedBy || req.user?.email || 'Compliance Officer').trim(),
    status: ['DRAFT', 'SUBMITTED', 'ACKNOWLEDGED', 'OVERDUE'].includes(b.status) ? b.status : 'DRAFT',
    recordCount: Math.max(0, Number(b.recordCount ?? 0)),
    notes: String(b.notes || '').trim(),
  };
  await setSettingJson('compliance:statutory_filings', [entry, ...filings]);
  await writeAudit(req, 'CREATE', 'StatutoryFiling', entry.id, null, entry);
  return ok(res, entry, 201);
});

complianceRouter.patch('/statutory/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const b = req.body ?? {};
  const filings = await getSettingJson<StatutoryFiling[]>('compliance:statutory_filings', DEFAULT_STATUTORY_FILINGS);
  const idx = filings.findIndex((f) => f.id === id);
  if (idx === -1) return fail(res, 'Statutory filing not found', 404);
  const current = filings[idx];
  const nextStatus: StatutoryStatus = ['DRAFT', 'SUBMITTED', 'ACKNOWLEDGED', 'OVERDUE'].includes(b.status)
    ? b.status
    : current.status;
  filings[idx] = {
    ...current,
    status: nextStatus,
    ...(b.submittedAt !== undefined ? { submittedAt: b.submittedAt } : {}),
    ...(nextStatus === 'SUBMITTED' && !current.submittedAt ? { submittedAt: new Date().toISOString().slice(0, 10) } : {}),
    ...(nextStatus === 'ACKNOWLEDGED' && !current.ackNumber
      ? {
          submittedAt: current.submittedAt ?? new Date().toISOString().slice(0, 10),
          ackNumber: b.ackNumber ? String(b.ackNumber).trim() : `ACK-${new Date().getFullYear()}-${String(Date.now()).slice(-4)}`,
        }
      : {}),
    ...(b.ackNumber !== undefined && b.ackNumber !== '' ? { ackNumber: String(b.ackNumber).trim() } : {}),
    ...(b.notes !== undefined ? { notes: String(b.notes).trim() } : {}),
    ...(b.recordCount !== undefined ? { recordCount: Number(b.recordCount) } : {}),
    ...(b.preparedBy !== undefined ? { preparedBy: String(b.preparedBy).trim() } : {}),
  };
  await setSettingJson('compliance:statutory_filings', filings);
  await writeAudit(req, 'UPDATE', 'StatutoryFiling', id, current, filings[idx]);
  return ok(res, filings[idx]);
});

complianceRouter.delete('/statutory/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const filings = await getSettingJson<StatutoryFiling[]>('compliance:statutory_filings', DEFAULT_STATUTORY_FILINGS);
  const next = filings.filter((f) => f.id !== id);
  if (next.length === filings.length) return fail(res, 'Statutory filing not found', 404);
  await setSettingJson('compliance:statutory_filings', next);
  await writeAudit(req, 'DELETE', 'StatutoryFiling', id);
  return ok(res, { deleted: true });
});
