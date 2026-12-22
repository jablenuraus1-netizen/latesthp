import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok, fail } from '../utils/response';
import { AuthRequest } from '../middleware/auth.middleware';
import { writeAudit } from '../middleware/audit.middleware';
import { streamHospitalPdf } from '../services/pdf.service';
import { normalizeText, sendDuplicate } from '../utils/duplicateCheck';

export const governanceRouter = Router();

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
      // ignore malformed JSON
    }
  }
  return map;
}

async function setMeta(prefix: string, id: string, value: unknown) {
  const key = `${prefix}:${id}`;
  await prisma.setting.upsert({
    where: { key },
    update: { value: JSON.stringify(value) },
    create: { key, value: JSON.stringify(value), group: 'META' },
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
    create: { key, value: JSON.stringify(value), group: 'GOVERNANCE' },
  });
}

function dayOffset(days: number): string {
  return new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
}

// ── 1. QUALITY & ACCREDITATION ───────────────────────────────────────────────
interface ChecklistItem {
  id: string;
  standard: 'NABH' | 'JCI' | 'ISO';
  chapter: string;
  code: string;
  requirement: string;
  department: string;
  owner: string;
  status: 'MET' | 'IN_PROGRESS' | 'GAP';
  evidenceNote?: string;
  dueDate?: string;
}

interface MockAuditItem {
  id: string;
  title: string;
  standard: 'NABH' | 'JCI' | 'ISO';
  department: string;
  scheduledDate: string;
  leadAuditor: string;
  scope: string;
  status: 'SCHEDULED' | 'IN_PROGRESS' | 'COMPLETED';
  focusAreas: string;
}

interface IndicatorMeta {
  category?: string;
  direction?: 'LOWER_BETTER' | 'HIGHER_BETTER';
  department?: string;
  benchmark?: number;
  trend?: string;
}

interface AuditMeta {
  leadAuditor?: string;
  status?: 'COMPLETED' | 'FOLLOW_UP' | 'ACTION_REQUIRED';
  nonConformities?: number;
}

interface CapaMeta {
  department?: string;
  severity?: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  source?: string;
  code?: string;
  verificationNotes?: string;
}

interface IncidentMeta {
  department?: string;
  category?: string;
}

const DEFAULT_CHECKLIST: ChecklistItem[] = [
  { id: 'chk-nabh-1', standard: 'NABH', chapter: 'Access, Assessment & Continuity', code: 'AAC.1', requirement: 'Uniform triage criteria documented within 10 min of ER arrival', department: 'Emergency', owner: 'Dr. Farhana Rahman', status: 'MET', evidenceNote: 'Verified across 40 consecutive triage logs' },
  { id: 'chk-nabh-2', standard: 'NABH', chapter: 'Care of Patients', code: 'COP.4', requirement: 'Surgical safety WHO checklist signed for 100% of OT cases', department: 'Surgery', owner: 'Dr. Kamrul Islam', status: 'MET', evidenceNote: 'Digital timeout audit at 98.6%' },
  { id: 'chk-nabh-3', standard: 'NABH', chapter: 'Management of Medication', code: 'MOM.6', requirement: 'Independent double-check for high-alert & look-alike medications', department: 'Pharmacy', owner: 'Nusrat Chowdhury', status: 'IN_PROGRESS', evidenceNote: 'MAR co-sign rollout 78% complete', dueDate: dayOffset(12) },
  { id: 'chk-nabh-4', standard: 'NABH', chapter: 'Hospital Infection Control', code: 'HIC.3', requirement: 'Monthly hand-hygiene observation audits across ICU & inpatient wards', department: 'ICU', owner: 'Infection Control Officer', status: 'MET', evidenceNote: '92.4% compliance across 5 moments' },
  { id: 'chk-jci-1', standard: 'JCI', chapter: 'Patient Safety Goals', code: 'IPSG.1', requirement: 'Two-identifier verification prior to specimen collection & blood issue', department: 'Laboratory', owner: 'Tariqul Hasan', status: 'MET', evidenceNote: 'Barcode scanner compliance 99.1%' },
  { id: 'chk-jci-2', standard: 'JCI', chapter: 'Patient Safety Goals', code: 'IPSG.6', requirement: 'Morse Fall Scale reassessment on every shift change & post-sedation', department: 'Internal Medicine', owner: 'Senior Nurse Lead', status: 'IN_PROGRESS', evidenceNote: 'Ward B evening shift completion at 84%', dueDate: dayOffset(18) },
  { id: 'chk-jci-3', standard: 'JCI', chapter: 'Anesthesia & Surgical Care', code: 'ASC.3', requirement: 'Pre-anesthesia evaluation documented within 24h before elective surgery', department: 'Anesthesiology', owner: 'Dr. Rezaul Karim', status: 'GAP', evidenceNote: '3 of 25 day-care cases lacked airway score', dueDate: dayOffset(7) },
  { id: 'chk-jci-4', standard: 'JCI', chapter: 'Medication Management', code: 'MMU.5', requirement: 'Antibiotic stewardship review within 48h for restricted antimicrobials', department: 'ICU', owner: 'Clinical Pharmacist', status: 'MET', evidenceNote: 'Weekly ID rounds active' },
  { id: 'chk-iso-1', standard: 'ISO', chapter: 'Document & Record Control', code: 'ISO.7.5', requirement: 'Controlled SOP revision history & obsolete policy archival', department: 'Quality & Governance', owner: 'Quality Manager', status: 'MET', evidenceNote: 'DMS version lock enabled' },
  { id: 'chk-iso-2', standard: 'ISO', chapter: 'Equipment & Calibration', code: 'ISO.7.1.5', requirement: 'Traceable calibration certificates for all critical biomedical assets', department: 'Radiology', owner: 'Biomedical Engineer', status: 'IN_PROGRESS', evidenceNote: 'CT gantry certificate renewal pending vendor', dueDate: dayOffset(9) },
  { id: 'chk-iso-3', standard: 'ISO', chapter: 'Clinical Lab Competence', code: 'ISO.15189', requirement: 'Daily Westgard QC rule review and EQA participation records', department: 'Laboratory', owner: 'Pathology Director', status: 'MET', evidenceNote: 'Zero unhandled 1-3s violations' },
  { id: 'chk-iso-4', standard: 'ISO', chapter: 'Risk & CAPA Management', code: 'ISO.10.2', requirement: 'Root-cause closure verification within 30 days of incident logging', department: 'Quality & Governance', owner: 'Quality Manager', status: 'GAP', evidenceNote: '2 medication-safety CAPAs require effectiveness check', dueDate: dayOffset(5) },
];

const DEFAULT_MOCK_AUDITS: MockAuditItem[] = [
  { id: 'ma-1', title: 'ICU & Critical Care Infection Control Tracer', standard: 'NABH', department: 'ICU', scheduledDate: dayOffset(6), leadAuditor: 'Dr. Mehjabin Sultana', scope: 'CLABSI/CAUTI bundles, isolation rooms, crash cart seal checks', status: 'SCHEDULED', focusAreas: 'Hand Hygiene, Ventilator Bundle' },
  { id: 'ma-2', title: 'High-Alert Medication & Pharmacy Safety Walk', standard: 'JCI', department: 'Pharmacy', scheduledDate: dayOffset(14), leadAuditor: 'Sadia Afrin, PharmD', scope: 'LASA labeling, narcotics reconciliation, cold-chain logs', status: 'SCHEDULED', focusAreas: 'IPSG.3, MMU Storage' },
  { id: 'ma-3', title: 'Surgical Consent & Timeout Documentation Review', standard: 'JCI', department: 'Surgery', scheduledDate: dayOffset(21), leadAuditor: 'Dr. Arifur Rahman', scope: 'Pre-op consent completeness, site marking, WHO checklist', status: 'SCHEDULED', focusAreas: 'ASC.3, Informed Consent' },
  { id: 'ma-4', title: 'Biomedical Calibration & Lab QC Surveillance', standard: 'ISO', department: 'Laboratory', scheduledDate: dayOffset(29), leadAuditor: 'Eng. Mahmudul Haque', scope: 'ISO 15189 analyzer logs, reagent lot traceability, PM stickers', status: 'SCHEDULED', focusAreas: 'Calibration, Westgard QC' },
];

function inferIndicatorDefaults(name: string): IndicatorMeta {
  const n = name.toLowerCase();
  if (n.includes('infection') || n.includes('clabsi') || n.includes('ssi') || n.includes('hai')) {
    return { category: 'Infection Control', direction: 'LOWER_BETTER', department: 'ICU & Wards', benchmark: 1.5, trend: '-0.3 vs last mo' };
  }
  if (n.includes('fall')) {
    return { category: 'Patient Safety', direction: 'LOWER_BETTER', department: 'Inpatient Nursing', benchmark: 2.0, trend: '-0.2 vs last mo' };
  }
  if (n.includes('medication') || n.includes('error')) {
    return { category: 'Medication Safety', direction: 'LOWER_BETTER', department: 'Pharmacy & Wards', benchmark: 0.5, trend: '-0.1 vs last mo' };
  }
  if (n.includes('wait') || n.includes('triage') || n.includes('turnaround')) {
    return { category: 'Access & Flow', direction: 'LOWER_BETTER', department: 'Emergency', benchmark: 15, trend: '-1.8 vs last mo' };
  }
  if (n.includes('hygiene')) {
    return { category: 'Infection Control', direction: 'HIGHER_BETTER', department: 'Hospital-Wide', benchmark: 90, trend: '+2.1% vs last mo' };
  }
  if (n.includes('readmission')) {
    return { category: 'Clinical Outcomes', direction: 'LOWER_BETTER', department: 'Internal Medicine', benchmark: 5.0, trend: '-0.4% vs last mo' };
  }
  return { category: 'Clinical Quality', direction: 'HIGHER_BETTER', department: 'Hospital-Wide', benchmark: 90, trend: 'Stable' };
}

function computeIndicatorStatus(actual: number, target: number, direction: 'LOWER_BETTER' | 'HIGHER_BETTER'): 'ON_TRACK' | 'WATCH' | 'BREACH' {
  if (direction === 'LOWER_BETTER') {
    if (actual <= target) return 'ON_TRACK';
    if (actual <= target * 1.2) return 'WATCH';
    return 'BREACH';
  }
  if (actual >= target) return 'ON_TRACK';
  if (actual >= target * 0.92) return 'WATCH';
  return 'BREACH';
}

governanceRouter.get('/quality', async (_req, res) => {
  const [rawIndicators, rawAudits, rawCapas, rawIncidents, checklist, mockAudits, departments] = await Promise.all([
    prisma.qualityIndicator.findMany({ orderBy: { createdAt: 'desc' } }),
    prisma.qualityAudit.findMany({ orderBy: { auditedAt: 'desc' } }),
    prisma.cAPA.findMany({ orderBy: { createdAt: 'desc' } }),
    prisma.incident.findMany({ orderBy: { occurredAt: 'desc' }, take: 50 }),
    getSettingJson<ChecklistItem[]>('governance:quality_checklist', DEFAULT_CHECKLIST),
    getSettingJson<MockAuditItem[]>('governance:mock_audits', DEFAULT_MOCK_AUDITS),
    prisma.department.findMany({ where: { deletedAt: null }, select: { id: true, name: true, code: true }, orderBy: { name: 'asc' }, take: 12 }),
  ]);

  const [indMeta, auditMeta, capaMeta, incMeta] = await Promise.all([
    getMetaMap<IndicatorMeta>('qi_meta', rawIndicators.map((i) => i.id)),
    getMetaMap<AuditMeta>('qa_meta', rawAudits.map((a) => a.id)),
    getMetaMap<CapaMeta>('capa_meta', rawCapas.map((c) => c.id)),
    getMetaMap<IncidentMeta>('inc_meta', rawIncidents.map((i) => i.id)),
  ]);

  const indicators = rawIndicators.map((ind) => {
    const def = inferIndicatorDefaults(ind.name);
    const meta = indMeta.get(ind.id) ?? {};
    const direction = meta.direction ?? def.direction ?? 'HIGHER_BETTER';
    return {
      ...ind,
      category: meta.category ?? def.category ?? 'Clinical Quality',
      direction,
      department: meta.department ?? def.department ?? 'Hospital-Wide',
      benchmark: meta.benchmark ?? def.benchmark ?? ind.target,
      trend: meta.trend ?? def.trend ?? 'Stable',
      status: computeIndicatorStatus(ind.actual, ind.target, direction),
    };
  });

  const audits = rawAudits.map((a) => {
    const meta = auditMeta.get(a.id) ?? {};
    const derivedStatus = a.score >= 92 ? 'COMPLETED' : a.score >= 82 ? 'FOLLOW_UP' : 'ACTION_REQUIRED';
    return {
      ...a,
      leadAuditor: meta.leadAuditor ?? 'Quality Accreditation Team',
      status: meta.status ?? derivedStatus,
      nonConformities: meta.nonConformities ?? (a.score >= 94 ? 0 : a.score >= 88 ? 1 : 3),
    };
  });

  const now = Date.now();
  const capas = rawCapas.map((c, idx) => {
    const meta = capaMeta.get(c.id) ?? {};
    const fallbackDue = new Date(c.createdAt.getTime() + (idx % 3 === 0 ? 10 : 21) * 86400000);
    const dueDate = c.dueDate ?? fallbackDue;
    const daysUntilDue = Math.ceil((dueDate.getTime() - now) / 86400000);
    const overdue = c.status !== 'CLOSED' && daysUntilDue < 0;
    return {
      ...c,
      dueDate: dueDate.toISOString(),
      code: meta.code ?? `CAPA-${String(rawCapas.length - idx).padStart(3, '0')}`,
      department: meta.department ?? (c.owner?.toLowerCase().includes('nurs') ? 'Inpatient Nursing' : 'Quality & Governance'),
      severity: meta.severity ?? (c.title.toLowerCase().includes('high-alert') || c.title.toLowerCase().includes('infection') ? 'HIGH' : 'MEDIUM'),
      source: meta.source ?? 'Internal Audit',
      verificationNotes: meta.verificationNotes ?? null,
      daysUntilDue,
      overdue,
    };
  });

  const incidents = rawIncidents.map((inc, idx) => {
    const meta = incMeta.get(inc.id) ?? {};
    return {
      ...inc,
      code: `INC-${String(rawIncidents.length - idx).padStart(3, '0')}`,
      department: meta.department ?? (inc.reportedBy?.toLowerCase().includes('lab') ? 'Laboratory' : 'General Ward'),
      category: meta.category ?? inc.type,
    };
  });

  // Compute department compliance scores using checklist + real department names
  const baseDeptScores = new Map<string, { total: number; scoreSum: number; openGaps: number }>();
  for (const item of checklist) {
    const cur = baseDeptScores.get(item.department) ?? { total: 0, scoreSum: 0, openGaps: 0 };
    cur.total += 1;
    cur.scoreSum += item.status === 'MET' ? 100 : item.status === 'IN_PROGRESS' ? 72 : 38;
    if (item.status === 'GAP') cur.openGaps += 1;
    baseDeptScores.set(item.department, cur);
  }
  const presetNames = ['Emergency', 'ICU', 'Surgery', 'Pharmacy', 'Laboratory', 'Radiology', 'Internal Medicine', 'Quality & Governance'];
  const deptSeedNames = Array.from(new Set([...presetNames, ...departments.slice(0, 6).map((d) => d.name)])).slice(0, 8);
  const departmentScores = deptSeedNames.map((dept, i) => {
    const stat = baseDeptScores.get(dept);
    const matchingAudit = audits.find((a) => a.area.toLowerCase().includes(dept.toLowerCase()));
    const computedScore = stat
      ? Math.round(stat.scoreSum / stat.total)
      : matchingAudit
        ? Math.round(matchingAudit.score)
        : [94, 92, 89, 86, 95, 88, 91, 90][i % 8];
    const target = 90;
    const openGaps = stat?.openGaps ?? (computedScore < 85 ? 2 : computedScore < 90 ? 1 : 0);
    const standard = i % 3 === 0 ? 'NABH' : i % 3 === 1 ? 'JCI' : 'ISO';
    return {
      department: dept,
      score: computedScore,
      target,
      openGaps,
      standard,
      status: computedScore >= target ? 'COMPLIANT' : computedScore >= 80 ? 'NEAR_TARGET' : 'AT_RISK',
    };
  }).sort((a, b) => b.score - a.score);

  const byStandard = (['NABH', 'JCI', 'ISO'] as const).map((std) => {
    const items = checklist.filter((i) => i.standard === std);
    const met = items.filter((i) => i.status === 'MET').length;
    const pct = items.length > 0 ? Math.round(((met + items.filter((i) => i.status === 'IN_PROGRESS').length * 0.5) / items.length) * 100) : 0;
    return { standard: std, total: items.length, met, inProgress: items.filter((i) => i.status === 'IN_PROGRESS').length, gaps: items.filter((i) => i.status === 'GAP').length, readinessPct: pct };
  });

  const avgCompliance = audits.length > 0 ? Math.round((audits.reduce((s, a) => s + a.score, 0) / audits.length) * 10) / 10 : 0;
  const openCapas = capas.filter((c) => c.status !== 'CLOSED').length;
  const overdueCapas = capas.filter((c) => c.overdue).length;
  const metTotal = checklist.filter((c) => c.status === 'MET').length;
  const overallReadiness = checklist.length > 0 ? Math.round(((metTotal + checklist.filter((c) => c.status === 'IN_PROGRESS').length * 0.5) / checklist.length) * 100) : 0;

  return ok(res, {
    indicators,
    audits,
    capas,
    incidents,
    checklist,
    departmentScores,
    mockAudits: [...mockAudits].sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate)),
    summary: {
      overallReadiness,
      checklistMet: metTotal,
      checklistInProgress: checklist.filter((i) => i.status === 'IN_PROGRESS').length,
      checklistTotal: checklist.length,
      avgCompliance,
      openCapas,
      overdueCapas,
      totalIncidents: incidents.length,
      openIncidents: incidents.filter((i) => i.status !== 'CLOSED').length,
      upcomingMockAudits: mockAudits.filter((m) => m.status !== 'COMPLETED').length,
      indicatorsOnTrack: indicators.filter((i) => i.status === 'ON_TRACK').length,
      indicatorsTotal: indicators.length,
      byStandard,
    },
  });
});

governanceRouter.get('/quality/:id/pdf', async (req, res) => {
  const a = await prisma.qualityAudit.findUnique({ where: { id: String(req.params.id) } });
  if (!a) return fail(res, 'Quality audit not found', 404);
  streamHospitalPdf(res, `quality-audit-${a.standard}`, `Quality Accreditation Audit (${a.standard})`, (doc) => {
    doc.text(`Area: ${a.area}`);
    doc.text(`Compliance Score: ${a.score}%`);
    doc.text(`Findings: ${a.findings ?? 'No critical non-conformities.'}`);
    doc.text(`Audit Date: ${a.auditedAt.toISOString().slice(0, 10)}`);
  });
});

governanceRouter.post('/quality/indicators', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.name || b.target === undefined || b.actual === undefined) {
    return fail(res, 'Indicator name, target, and actual value are required', 400);
  }
  const created = await prisma.qualityIndicator.create({
    data: {
      name: String(b.name).trim(),
      target: Number(b.target),
      actual: Number(b.actual),
      unit: String(b.unit || '%').trim(),
      period: String(b.period || 'Dec 2026').trim(),
    },
  });
  await setMeta('qi_meta', created.id, {
    category: b.category || 'Clinical Quality',
    direction: b.direction === 'LOWER_BETTER' ? 'LOWER_BETTER' : 'HIGHER_BETTER',
    department: b.department || 'Hospital-Wide',
    benchmark: b.benchmark !== undefined ? Number(b.benchmark) : Number(b.target),
    trend: b.trend || 'New baseline',
  });
  await writeAudit(req, 'CREATE', 'QualityIndicator', created.id, null, created);
  return ok(res, created, 201);
});

governanceRouter.patch('/quality/indicators/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const b = req.body ?? {};
  const existing = await prisma.qualityIndicator.findUnique({ where: { id } });
  if (!existing) return fail(res, 'Indicator not found', 404);
  const updated = await prisma.qualityIndicator.update({
    where: { id },
    data: {
      ...(b.name !== undefined ? { name: String(b.name).trim() } : {}),
      ...(b.target !== undefined ? { target: Number(b.target) } : {}),
      ...(b.actual !== undefined ? { actual: Number(b.actual) } : {}),
      ...(b.unit !== undefined ? { unit: String(b.unit).trim() } : {}),
      ...(b.period !== undefined ? { period: String(b.period).trim() } : {}),
    },
  });
  const prev = (await getMetaMap<IndicatorMeta>('qi_meta', [id])).get(id) ?? {};
  await setMeta('qi_meta', id, {
    ...prev,
    ...(b.category !== undefined ? { category: String(b.category) } : {}),
    ...(b.direction !== undefined ? { direction: b.direction } : {}),
    ...(b.department !== undefined ? { department: String(b.department) } : {}),
    ...(b.trend !== undefined ? { trend: String(b.trend) } : {}),
  });
  await writeAudit(req, 'UPDATE', 'QualityIndicator', id, existing, updated);
  return ok(res, updated);
});

governanceRouter.post('/quality/capas', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.title || !b.rootCause || !b.actionPlan) {
    return fail(res, 'Title, root cause, and action plan are required', 400);
  }
  const created = await prisma.cAPA.create({
    data: {
      title: String(b.title).trim(),
      rootCause: String(b.rootCause).trim(),
      actionPlan: String(b.actionPlan).trim(),
      owner: b.owner ? String(b.owner).trim() : 'Quality Manager',
      dueDate: b.dueDate ? new Date(String(b.dueDate)) : new Date(Date.now() + 14 * 86400000),
      status: String(b.status || 'OPEN'),
    },
  });
  const total = await prisma.cAPA.count();
  await setMeta('capa_meta', created.id, {
    code: `CAPA-${String(total).padStart(3, '0')}`,
    department: b.department || 'Quality & Governance',
    severity: b.severity || 'MEDIUM',
    source: b.source || 'Internal Audit',
    verificationNotes: b.verificationNotes || undefined,
  });
  await writeAudit(req, 'CREATE', 'CAPA', created.id, null, created);
  return ok(res, created, 201);
});

governanceRouter.patch('/quality/capas/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const b = req.body ?? {};
  const existing = await prisma.cAPA.findUnique({ where: { id } });
  if (!existing) return fail(res, 'CAPA item not found', 404);
  const updated = await prisma.cAPA.update({
    where: { id },
    data: {
      ...(b.title !== undefined ? { title: String(b.title).trim() } : {}),
      ...(b.rootCause !== undefined ? { rootCause: String(b.rootCause).trim() } : {}),
      ...(b.actionPlan !== undefined ? { actionPlan: String(b.actionPlan).trim() } : {}),
      ...(b.owner !== undefined ? { owner: String(b.owner).trim() } : {}),
      ...(b.dueDate !== undefined ? { dueDate: b.dueDate ? new Date(String(b.dueDate)) : null } : {}),
      ...(b.status !== undefined ? { status: String(b.status) } : {}),
    },
  });
  const prev = (await getMetaMap<CapaMeta>('capa_meta', [id])).get(id) ?? {};
  await setMeta('capa_meta', id, {
    ...prev,
    ...(b.department !== undefined ? { department: String(b.department) } : {}),
    ...(b.severity !== undefined ? { severity: b.severity } : {}),
    ...(b.source !== undefined ? { source: String(b.source) } : {}),
    ...(b.verificationNotes !== undefined ? { verificationNotes: String(b.verificationNotes) } : {}),
  });
  await writeAudit(req, 'UPDATE', 'CAPA', id, existing, updated);
  return ok(res, updated);
});

governanceRouter.delete('/quality/capas/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  await prisma.cAPA.delete({ where: { id } });
  await writeAudit(req, 'DELETE', 'CAPA', id);
  return ok(res, { deleted: true });
});

governanceRouter.patch('/quality/checklist/:itemId', async (req: AuthRequest, res) => {
  const itemId = String(req.params.itemId);
  const b = req.body ?? {};
  const list = await getSettingJson<ChecklistItem[]>('governance:quality_checklist', DEFAULT_CHECKLIST);
  const idx = list.findIndex((i) => i.id === itemId);
  if (idx === -1) return fail(res, 'Checklist item not found', 404);
  list[idx] = {
    ...list[idx],
    ...(b.status && ['MET', 'IN_PROGRESS', 'GAP'].includes(b.status) ? { status: b.status } : {}),
    ...(b.evidenceNote !== undefined ? { evidenceNote: String(b.evidenceNote) } : {}),
    ...(b.owner !== undefined ? { owner: String(b.owner) } : {}),
  };
  await setSettingJson('governance:quality_checklist', list);
  await writeAudit(req, 'UPDATE', 'QualityChecklist', itemId, null, list[idx]);
  return ok(res, list[idx]);
});

governanceRouter.post('/quality/mock-audits', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.title || !b.department || !b.scheduledDate) {
    return fail(res, 'Audit title, department, and scheduled date are required', 400);
  }
  const list = await getSettingJson<MockAuditItem[]>('governance:mock_audits', DEFAULT_MOCK_AUDITS);
  const item: MockAuditItem = {
    id: `ma-${Date.now()}`,
    title: String(b.title).trim(),
    standard: ['NABH', 'JCI', 'ISO'].includes(b.standard) ? b.standard : 'NABH',
    department: String(b.department).trim(),
    scheduledDate: String(b.scheduledDate).slice(0, 10),
    leadAuditor: String(b.leadAuditor || 'Quality Assurance Lead').trim(),
    scope: String(b.scope || 'Tracer methodology & compliance review').trim(),
    status: 'SCHEDULED',
    focusAreas: String(b.focusAreas || 'Patient Safety, Documentation').trim(),
  };
  list.push(item);
  await setSettingJson('governance:mock_audits', list);
  await writeAudit(req, 'CREATE', 'MockAudit', item.id, null, item);
  return ok(res, item, 201);
});

governanceRouter.patch('/quality/mock-audits/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const b = req.body ?? {};
  const list = await getSettingJson<MockAuditItem[]>('governance:mock_audits', DEFAULT_MOCK_AUDITS);
  const idx = list.findIndex((m) => m.id === id);
  if (idx === -1) return fail(res, 'Mock audit not found', 404);
  list[idx] = {
    ...list[idx],
    ...(b.status && ['SCHEDULED', 'IN_PROGRESS', 'COMPLETED'].includes(b.status) ? { status: b.status } : {}),
    ...(b.scheduledDate ? { scheduledDate: String(b.scheduledDate).slice(0, 10) } : {}),
    ...(b.leadAuditor ? { leadAuditor: String(b.leadAuditor).trim() } : {}),
  };
  await setSettingJson('governance:mock_audits', list);
  await writeAudit(req, 'UPDATE', 'MockAudit', id, null, list[idx]);
  return ok(res, list[idx]);
});

governanceRouter.post('/quality/audits', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.standard || !b.area || b.score === undefined) return fail(res, 'Standard, area, and score are required', 400);
  const created = await prisma.qualityAudit.create({
    data: {
      standard: String(b.standard),
      area: String(b.area).trim(),
      score: Number(b.score),
      findings: b.findings ? String(b.findings).trim() : null,
      auditedAt: b.auditedAt ? new Date(String(b.auditedAt)) : new Date(),
    },
  });
  await setMeta('qa_meta', created.id, {
    leadAuditor: b.leadAuditor || 'Quality Assurance Lead',
    nonConformities: Number(b.nonConformities ?? 0),
    status: Number(b.score) >= 92 ? 'COMPLETED' : Number(b.score) >= 82 ? 'FOLLOW_UP' : 'ACTION_REQUIRED',
  });
  await writeAudit(req, 'CREATE', 'QualityAudit', created.id, null, created);
  return ok(res, created, 201);
});

governanceRouter.post('/quality/incidents', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.type || !b.description) return fail(res, 'Incident type and description are required', 400);
  const created = await prisma.incident.create({
    data: {
      type: String(b.type).trim(),
      severity: String(b.severity || 'LOW'),
      description: String(b.description).trim(),
      reportedBy: b.reportedBy ? String(b.reportedBy).trim() : 'Clinical Staff',
      status: String(b.status || 'OPEN'),
    },
  });
  await setMeta('inc_meta', created.id, { department: b.department || 'General Ward', category: b.category || b.type });
  await writeAudit(req, 'CREATE', 'Incident', created.id, null, created);
  return ok(res, created, 201);
});

// ── 2. CONSENT MANAGEMENT ────────────────────────────────────────────────────
export type ConsentTemplateKey =
  | 'SURGICAL'
  | 'ANESTHESIA'
  | 'BLOOD_TRANSFUSION'
  | 'DISCHARGE_AMA'
  | 'IMAGING_CONTRAST'
  | 'DATA_PRIVACY'
  | 'RESEARCH';

interface ConsentTemplate {
  key: ConsentTemplateKey;
  name: string;
  dbType: string;
  category: string;
  validityDays: number;
  witnessRequired: boolean;
  riskSummary: string;
  keyClauses: string[];
  version: string;
}

interface ConsentMeta {
  templateType?: ConsentTemplateKey;
  displayStatus?: 'SIGNED' | 'PENDING' | 'REVOKED' | 'EXPIRED';
  witnessName?: string;
  witnessRole?: string;
  clinicianName?: string;
  clinicianRole?: string;
  verifiedByClinician?: boolean;
  verifiedAt?: string;
  encounterRef?: string;
  procedureName?: string;
  department?: string;
  signatureMethod?: string;
  language?: string;
  expiresAt?: string;
  notes?: string;
  version?: string;
}

const CONSENT_TEMPLATES: ConsentTemplate[] = [
  {
    key: 'SURGICAL',
    name: 'Surgical Procedure Consent',
    dbType: 'PROCEDURE',
    category: 'Operative',
    validityDays: 30,
    witnessRequired: true,
    version: 'v3.2',
    riskSummary: 'Bleeding, infection, wound dehiscence, organ injury, and unplanned additional procedures.',
    keyClauses: ['Explanation of surgical indication, expected benefits, and alternatives', 'Site/side verification and possibility of conversion to open surgery', 'Right to ask questions and withdraw consent before induction'],
  },
  {
    key: 'ANESTHESIA',
    name: 'Anesthesia & Sedation Consent',
    dbType: 'PROCEDURE',
    category: 'Perioperative',
    validityDays: 30,
    witnessRequired: true,
    version: 'v2.8',
    riskSummary: 'Nausea, sore throat, airway trauma, dental injury, hypotension, rare allergic reaction.',
    keyClauses: ['Modalities discussed: General, Regional, Spinal, or Conscious Sedation', 'Fasting compliance and disclosed medication/allergy history', 'Continuous perioperative monitoring and post-anesthesia recovery plan'],
  },
  {
    key: 'BLOOD_TRANSFUSION',
    name: 'Blood & Component Transfusion',
    dbType: 'TRANSFUSION',
    category: 'Transfusion Medicine',
    validityDays: 7,
    witnessRequired: true,
    version: 'v3.0',
    riskSummary: 'Febrile or allergic reactions, volume overload, rare transfusion-transmitted infection.',
    keyClauses: ['Indication for PRBC, platelets, FFP, or cryoprecipitate explained', 'Pre-transfusion crossmatch verification and ABO identity check', 'Emergency refusal or alternative blood conservation strategies discussed'],
  },
  {
    key: 'DISCHARGE_AMA',
    name: 'Discharge Against Medical Advice (AMA)',
    dbType: 'PROCEDURE',
    category: 'Discharge Risk',
    validityDays: 1,
    witnessRequired: true,
    version: 'v2.4',
    riskSummary: 'Clinical deterioration, permanent disability, delayed treatment, or life-threatening complications.',
    keyClauses: ['Patient/surrogate counseled on ongoing risks of leaving prematurely', 'Hospital released from liability for complications arising post-AMA', 'Follow-up instructions, warning signs, and return-to-ER guidance provided'],
  },
  {
    key: 'IMAGING_CONTRAST',
    name: 'Radiology Contrast Administration',
    dbType: 'PROCEDURE',
    category: 'Diagnostic Imaging',
    validityDays: 14,
    witnessRequired: false,
    version: 'v2.1',
    riskSummary: 'Warm flushing, mild rash, contrast extravasation, rare renal impairment or anaphylaxis.',
    keyClauses: ['Screening completed for prior iodine/gadolinium contrast allergy and asthma', 'Recent eGFR / serum creatinine reviewed for renal safety', 'Post-imaging hydration guidance and emergency response readiness'],
  },
];

function inferTemplateFromConsent(title: string, consentType: string): ConsentTemplateKey {
  const t = `${title} ${consentType}`.toLowerCase();
  if (t.includes('anesthes') || t.includes('sedation')) return 'ANESTHESIA';
  if (t.includes('blood') || t.includes('transfus')) return 'BLOOD_TRANSFUSION';
  if (t.includes('ama') || t.includes('against medical')) return 'DISCHARGE_AMA';
  if (t.includes('contrast') || t.includes('imaging') || t.includes('ct ') || t.includes('mri')) return 'IMAGING_CONTRAST';
  if (t.includes('privacy') || t.includes('data')) return 'DATA_PRIVACY';
  if (t.includes('research') || t.includes('trial')) return 'RESEARCH';
  return 'SURGICAL';
}

function mapConsentDisplayStatus(dbStatus: string, meta?: ConsentMeta): 'SIGNED' | 'PENDING' | 'REVOKED' | 'EXPIRED' {
  if (meta?.displayStatus && ['SIGNED', 'PENDING', 'REVOKED', 'EXPIRED'].includes(meta.displayStatus)) {
    return meta.displayStatus;
  }
  const s = dbStatus.toUpperCase();
  if (s === 'WITHDRAWN' || s === 'REVOKED') return 'REVOKED';
  if (s === 'EXPIRED') return 'EXPIRED';
  if (s === 'PENDING') return 'PENDING';
  return 'SIGNED';
}

governanceRouter.get('/consents', async (_req, res) => {
  const [rows, patients, doctors, admissions] = await Promise.all([
    prisma.consent.findMany({
      take: 100,
      orderBy: { signedAt: 'desc' },
      include: {
        patient: {
          select: { id: true, firstName: true, lastName: true, patientCode: true, phone: true, gender: true, dateOfBirth: true },
        },
      },
    }),
    prisma.patient.findMany({
      take: 60,
      orderBy: { firstName: 'asc' },
      select: { id: true, firstName: true, lastName: true, patientCode: true },
    }),
    prisma.employee.findMany({
      where: { deletedAt: null },
      take: 40,
      orderBy: { firstName: 'asc' },
      select: { id: true, firstName: true, lastName: true, designation: true, department: { select: { name: true } } },
    }),
    prisma.admission.findMany({
      take: 25,
      orderBy: { admittedAt: 'desc' },
      include: { patient: { select: { id: true, patientCode: true } }, bed: { select: { bedNumber: true, ward: { select: { name: true } } } } },
    }),
  ]);

  const metaMap = await getMetaMap<ConsentMeta>('consent_meta', rows.map((r) => r.id));
  const admByPatient = new Map<string, string>();
  for (const adm of admissions) {
    if (!admByPatient.has(adm.patientId)) {
      const bed = adm.bed ? `${adm.bed.ward?.name ?? 'Ward'} · Bed ${adm.bed.bedNumber}` : 'Inpatient Admission';
      admByPatient.set(adm.patientId, `ADM-${adm.admittedAt.toISOString().slice(2, 7).replace('-', '')} · ${bed}`);
    }
  }

  const consents = rows.map((c, idx) => {
    const meta = metaMap.get(c.id) ?? {};
    const templateType = meta.templateType ?? inferTemplateFromConsent(c.title, c.consentType);
    const tpl = CONSENT_TEMPLATES.find((t) => t.key === templateType);
    const displayStatus = mapConsentDisplayStatus(c.status, meta);
    const docDate = new Date(c.signedAt);
    const expiresAt = meta.expiresAt ?? new Date(docDate.getTime() + (tpl?.validityDays ?? 30) * 86400000).toISOString();
    return {
      id: c.id,
      consentRef: `CNS-${String(rows.length - idx).padStart(4, '0')}`,
      patientId: c.patientId,
      patientName: `${c.patient.firstName} ${c.patient.lastName}`,
      patientCode: c.patient.patientCode,
      patientPhone: c.patient.phone,
      title: c.title,
      consentType: c.consentType,
      templateType,
      templateLabel: tpl?.name ?? c.title,
      status: displayStatus,
      rawStatus: c.status,
      signedAt: c.signedAt.toISOString(),
      withdrawnAt: c.withdrawnAt ? c.withdrawnAt.toISOString() : null,
      expiresAt,
      witnessName: meta.witnessName ?? null,
      witnessRole: meta.witnessRole ?? 'Staff Nurse',
      clinicianName: meta.clinicianName ?? (doctors[idx % Math.max(1, doctors.length)] ? `Dr. ${doctors[idx % doctors.length].firstName} ${doctors[idx % doctors.length].lastName}` : 'Attending Physician'),
      clinicianRole: meta.clinicianRole ?? 'Attending Consultant',
      verifiedByClinician: meta.verifiedByClinician ?? displayStatus === 'SIGNED',
      verifiedAt: meta.verifiedAt ?? (displayStatus === 'SIGNED' ? c.signedAt.toISOString() : null),
      encounterRef: meta.encounterRef ?? admByPatient.get(c.patientId) ?? `OPD-${c.patient.patientCode.replace(/[^0-9]/g, '').slice(-4) || '1042'} · Outpatient Visit`,
      procedureName: meta.procedureName ?? (tpl?.category ? `${tpl.category} Procedure` : 'Clinical Procedure'),
      department: meta.department ?? tpl?.category ?? 'General Surgery',
      signatureMethod: meta.signatureMethod ?? 'Digital Pad (Patient)',
      language: meta.language ?? 'English / Bengali',
      notes: meta.notes ?? null,
      version: meta.version ?? tpl?.version ?? 'v3.0',
      riskSummary: tpl?.riskSummary ?? 'Standard procedural risks and alternatives explained.',
      documentUrl: c.documentUrl,
    };
  });

  const summary = {
    total: consents.length,
    signed: consents.filter((c) => c.status === 'SIGNED').length,
    pending: consents.filter((c) => c.status === 'PENDING').length,
    revoked: consents.filter((c) => c.status === 'REVOKED').length,
    expired: consents.filter((c) => c.status === 'EXPIRED').length,
    verifiedCount: consents.filter((c) => c.verifiedByClinician).length,
    byTemplate: CONSENT_TEMPLATES.map((t) => ({
      key: t.key,
      name: t.name,
      count: consents.filter((c) => c.templateType === t.key).length,
      signed: consents.filter((c) => c.templateType === t.key && c.status === 'SIGNED').length,
    })),
  };

  return ok(res, {
    consents,
    templates: CONSENT_TEMPLATES,
    patients,
    doctors: doctors.map((d) => ({
      id: d.id,
      name: `${d.designation?.toLowerCase().includes('dr') || d.designation?.toLowerCase().includes('consult') || d.designation?.toLowerCase().includes('surgeon') ? 'Dr. ' : ''}${d.firstName} ${d.lastName}`,
      designation: d.designation,
      department: d.department?.name ?? 'Clinical',
    })),
    summary,
  });
});

governanceRouter.post('/consents', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.patientId || !b.title) return fail(res, 'Patient and consent title are required', 400);
  const templateType: ConsentTemplateKey = (b.templateType as ConsentTemplateKey) || inferTemplateFromConsent(String(b.title), String(b.consentType || 'PROCEDURE'));
  const tpl = CONSENT_TEMPLATES.find((t) => t.key === templateType);
  const displayStatus: 'SIGNED' | 'PENDING' | 'REVOKED' | 'EXPIRED' =
    ['SIGNED', 'PENDING', 'REVOKED', 'EXPIRED'].includes(b.status) ? b.status : 'PENDING';
  const dbStatus = displayStatus === 'REVOKED' ? 'WITHDRAWN' : displayStatus === 'EXPIRED' ? 'EXPIRED' : 'GRANTED';

  const existingConsents = await prisma.consent.findMany({
    where: { patientId: String(b.patientId), status: 'GRANTED' },
    include: { patient: { select: { firstName: true, lastName: true, patientCode: true } } },
  });
  const dupConsent = existingConsents.find((c) => normalizeText(c.title) === normalizeText(String(b.title)));
  if (dupConsent) {
    return sendDuplicate(
      res,
      `Active consent "${dupConsent.title}" already exists for ${dupConsent.patient.firstName} ${dupConsent.patient.lastName} (${dupConsent.patient.patientCode}). Revoke or update the existing record first.`,
      { entity: 'Consent', field: 'title', existingId: dupConsent.id, existingCode: dupConsent.patient.patientCode, existingLabel: dupConsent.title, matchReasons: ['Same Patient & Active Consent'] },
    );
  }

  const created = await prisma.consent.create({
    data: {
      patientId: String(b.patientId),
      consentType: tpl?.dbType ?? String(b.consentType || 'PROCEDURE'),
      title: String(b.title).trim(),
      status: dbStatus,
      documentUrl: b.documentUrl ? String(b.documentUrl).trim() : null,
      signedAt: b.signedAt ? new Date(String(b.signedAt)) : new Date(),
      withdrawnAt: displayStatus === 'REVOKED' ? new Date() : null,
    },
  });

  const expiresAt = b.expiresAt
    ? new Date(String(b.expiresAt)).toISOString()
    : new Date(created.signedAt.getTime() + (tpl?.validityDays ?? 30) * 86400000).toISOString();

  await setMeta('consent_meta', created.id, {
    templateType,
    displayStatus,
    witnessName: b.witnessName ? String(b.witnessName).trim() : undefined,
    witnessRole: b.witnessRole ? String(b.witnessRole).trim() : 'Staff Nurse',
    clinicianName: b.clinicianName ? String(b.clinicianName).trim() : undefined,
    clinicianRole: b.clinicianRole ? String(b.clinicianRole).trim() : 'Attending Consultant',
    verifiedByClinician: Boolean(b.verifiedByClinician ?? displayStatus === 'SIGNED'),
    verifiedAt: b.verifiedByClinician || displayStatus === 'SIGNED' ? new Date().toISOString() : undefined,
    encounterRef: b.encounterRef ? String(b.encounterRef).trim() : undefined,
    procedureName: b.procedureName ? String(b.procedureName).trim() : String(b.title).trim(),
    department: b.department ? String(b.department).trim() : tpl?.category ?? 'Surgery',
    signatureMethod: b.signatureMethod ? String(b.signatureMethod).trim() : 'Digital Pad (Patient)',
    language: b.language ? String(b.language).trim() : 'English / Bengali',
    expiresAt,
    notes: b.notes ? String(b.notes).trim() : undefined,
    version: tpl?.version ?? 'v3.0',
  });
  await writeAudit(req, 'CREATE', 'Consent', created.id, null, created);
  return ok(res, created, 201);
});

governanceRouter.patch('/consents/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const b = req.body ?? {};
  const existing = await prisma.consent.findUnique({ where: { id } });
  if (!existing) return fail(res, 'Consent record not found', 404);
  const prev = (await getMetaMap<ConsentMeta>('consent_meta', [id])).get(id) ?? {};
  const nextDisplay = b.status && ['SIGNED', 'PENDING', 'REVOKED', 'EXPIRED'].includes(b.status)
    ? (b.status as 'SIGNED' | 'PENDING' | 'REVOKED' | 'EXPIRED')
    : mapConsentDisplayStatus(existing.status, prev);
  const dbStatus = nextDisplay === 'REVOKED' ? 'WITHDRAWN' : nextDisplay === 'EXPIRED' ? 'EXPIRED' : 'GRANTED';

  const updated = await prisma.consent.update({
    where: { id },
    data: {
      ...(b.title !== undefined ? { title: String(b.title).trim() } : {}),
      ...(b.documentUrl !== undefined ? { documentUrl: b.documentUrl ? String(b.documentUrl).trim() : null } : {}),
      status: dbStatus,
      ...(nextDisplay === 'REVOKED' ? { withdrawnAt: existing.withdrawnAt ?? new Date() } : {}),
      ...(nextDisplay === 'SIGNED' && b.status === 'SIGNED' ? { signedAt: new Date(), withdrawnAt: null } : {}),
    },
  });

  await setMeta('consent_meta', id, {
    ...prev,
    displayStatus: nextDisplay,
    ...(b.templateType !== undefined ? { templateType: b.templateType } : {}),
    ...(b.witnessName !== undefined ? { witnessName: String(b.witnessName).trim() } : {}),
    ...(b.witnessRole !== undefined ? { witnessRole: String(b.witnessRole).trim() } : {}),
    ...(b.clinicianName !== undefined ? { clinicianName: String(b.clinicianName).trim() } : {}),
    ...(b.clinicianRole !== undefined ? { clinicianRole: String(b.clinicianRole).trim() } : {}),
    ...(b.verifiedByClinician !== undefined ? { verifiedByClinician: Boolean(b.verifiedByClinician), verifiedAt: b.verifiedByClinician ? new Date().toISOString() : undefined } : {}),
    ...(b.encounterRef !== undefined ? { encounterRef: String(b.encounterRef).trim() } : {}),
    ...(b.procedureName !== undefined ? { procedureName: String(b.procedureName).trim() } : {}),
    ...(b.department !== undefined ? { department: String(b.department).trim() } : {}),
    ...(b.notes !== undefined ? { notes: String(b.notes).trim() } : {}),
  });
  await writeAudit(req, 'UPDATE', 'Consent', id, existing, updated);
  return ok(res, updated);
});

governanceRouter.delete('/consents/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  await prisma.consent.delete({ where: { id } });
  await writeAudit(req, 'DELETE', 'Consent', id);
  return ok(res, { deleted: true });
});

// ── 3. GRIEVANCES & FEEDBACK ─────────────────────────────────────────────────
interface GrievanceMeta {
  caseCode?: string;
  severity?: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  reporterName?: string;
  reporterType?: 'PATIENT' | 'FAMILY' | 'VISITOR';
  patientCode?: string;
  contactPhone?: string;
  assignedOwner?: string;
  department?: string;
  slaTargetHours?: number;
  slaDueAt?: string;
  resolvedAt?: string;
  escalatedReason?: string;
  rootCause?: string;
}

interface FeedbackMeta {
  department?: string;
  channel?: string;
}

function normalizeGrievanceCategory(raw: string): 'Clinical' | 'Billing' | 'Wait Time' | 'Hygiene' | 'Staff Behavior' {
  const c = raw.toLowerCase();
  if (c.includes('bill') || c.includes('charge') || c.includes('invoice') || c.includes('insur')) return 'Billing';
  if (c.includes('wait') || c.includes('delay') || c.includes('queue') || c.includes('time')) return 'Wait Time';
  if (c.includes('hygien') || c.includes('clean') || c.includes('sanit') || c.includes('linen')) return 'Hygiene';
  if (c.includes('staff') || c.includes('behav') || c.includes('rude') || c.includes('communicat')) return 'Staff Behavior';
  return 'Clinical';
}

function defaultSlaHours(severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW'): number {
  if (severity === 'CRITICAL') return 4;
  if (severity === 'HIGH') return 12;
  if (severity === 'MEDIUM') return 24;
  return 48;
}

governanceRouter.get('/grievances', async (_req, res) => {
  const [rawGrievances, rawFeedback, patients, staff] = await Promise.all([
    prisma.grievance.findMany({ orderBy: { createdAt: 'desc' } }),
    prisma.feedback.findMany({ orderBy: { createdAt: 'desc' }, take: 100 }),
    prisma.patient.findMany({ take: 100, select: { id: true, firstName: true, lastName: true, patientCode: true } }),
    prisma.employee.findMany({ where: { deletedAt: null }, take: 25, select: { id: true, firstName: true, lastName: true, designation: true } }),
  ]);

  const [grvMeta, fbMeta] = await Promise.all([
    getMetaMap<GrievanceMeta>('grv_meta', rawGrievances.map((g) => g.id)),
    getMetaMap<FeedbackMeta>('fb_meta', rawFeedback.map((f) => f.id)),
  ]);
  const patMap = new Map(patients.map((p) => [p.id, p]));
  const now = Date.now();

  const grievances = rawGrievances.map((g, idx) => {
    const meta = grvMeta.get(g.id) ?? {};
    const category = normalizeGrievanceCategory(g.category);
    const severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' =
      meta.severity ?? (category === 'Clinical' ? 'HIGH' : category === 'Billing' ? 'MEDIUM' : 'LOW');
    const slaTargetHours = meta.slaTargetHours ?? defaultSlaHours(severity);
    const slaDueMs = meta.slaDueAt ? new Date(meta.slaDueAt).getTime() : g.createdAt.getTime() + slaTargetHours * 3600000;
    const rawHoursLeft = (slaDueMs - now) / 3600000;
    const status = ['OPEN', 'INVESTIGATING', 'RESOLVED', 'ESCALATED'].includes(g.status.toUpperCase())
      ? (g.status.toUpperCase() as 'OPEN' | 'INVESTIGATING' | 'RESOLVED' | 'ESCALATED')
      : 'OPEN';
    const slaBreached = status !== 'RESOLVED' && rawHoursLeft < 0;
    return {
      id: g.id,
      caseCode: meta.caseCode ?? `GRV-${String(rawGrievances.length - idx).padStart(3, '0')}`,
      source: g.source,
      category,
      summary: g.summary,
      status,
      severity,
      resolution: g.resolution,
      reporterName: meta.reporterName ?? 'Anonymous / Walk-in',
      reporterType: meta.reporterType ?? 'PATIENT',
      patientCode: meta.patientCode ?? null,
      contactPhone: meta.contactPhone ?? null,
      assignedOwner: meta.assignedOwner ?? (category === 'Billing' ? 'Patient Billing Desk' : category === 'Hygiene' ? 'Housekeeping Supervisor' : 'Patient Relations Officer'),
      department: meta.department ?? (category === 'Billing' ? 'Billing & Finance' : category === 'Hygiene' ? 'Housekeeping' : 'Patient Relations'),
      slaTargetHours,
      slaDueAt: new Date(slaDueMs).toISOString(),
      slaHoursRemaining: Math.round(rawHoursLeft * 10) / 10,
      slaBreached,
      resolvedAt: meta.resolvedAt ?? (status === 'RESOLVED' ? g.updatedAt.toISOString() : null),
      escalatedReason: meta.escalatedReason ?? null,
      rootCause: meta.rootCause ?? null,
      createdAt: g.createdAt.toISOString(),
      updatedAt: g.updatedAt.toISOString(),
    };
  });

  const feedback = rawFeedback.map((f, idx) => {
    const meta = fbMeta.get(f.id) ?? {};
    const pat = f.patientId ? patMap.get(f.patientId) : null;
    const nps = f.npsScore ?? (f.rating >= 5 ? 9 : f.rating === 4 ? 8 : f.rating === 3 ? 6 : 3);
    const npsSegment: 'PROMOTER' | 'PASSIVE' | 'DETRACTOR' = nps >= 9 ? 'PROMOTER' : nps >= 7 ? 'PASSIVE' : 'DETRACTOR';
    return {
      id: f.id,
      patientName: pat ? `${pat.firstName} ${pat.lastName}` : 'Verified Patient',
      patientCode: pat?.patientCode ?? null,
      rating: f.rating,
      npsScore: nps,
      npsSegment,
      comment: f.comment,
      department: meta.department ?? ['Inpatient Nursing', 'Outpatient Clinic', 'Emergency', 'Pharmacy', 'Diagnostics'][idx % 5],
      channel: meta.channel ?? ['QR Survey', 'SMS Follow-Up', 'Patient Portal', 'Discharge Desk'][idx % 4],
      createdAt: f.createdAt.toISOString(),
    };
  });

  const totalResp = feedback.length;
  const promoters = feedback.filter((f) => f.npsSegment === 'PROMOTER').length;
  const passives = feedback.filter((f) => f.npsSegment === 'PASSIVE').length;
  const detractors = feedback.filter((f) => f.npsSegment === 'DETRACTOR').length;
  const promoterPct = totalResp > 0 ? Math.round((promoters / totalResp) * 100) : 0;
  const passivePct = totalResp > 0 ? Math.round((passives / totalResp) * 100) : 0;
  const detractorPct = totalResp > 0 ? Math.round((detractors / totalResp) * 100) : 0;
  const npsScore = promoterPct - detractorPct;
  const avgRating = totalResp > 0 ? Math.round((feedback.reduce((s, f) => s + f.rating, 0) / totalResp) * 10) / 10 : 0;

  const ratingDistribution = [5, 4, 3, 2, 1].map((stars) => ({
    label: `${stars} ★`,
    count: feedback.filter((f) => f.rating === stars).length,
  }));

  const categories = ['Clinical', 'Billing', 'Wait Time', 'Hygiene', 'Staff Behavior'] as const;
  const categoryBreakdown = categories.map((cat) => ({
    category: cat,
    open: grievances.filter((g) => g.category === cat && g.status !== 'RESOLVED').length,
    resolved: grievances.filter((g) => g.category === cat && g.status === 'RESOLVED').length,
    total: grievances.filter((g) => g.category === cat).length,
  }));

  const npsTrend = [
    { month: 'Jul', nps: Math.max(-20, npsScore - 11), satisfaction: 4.1 },
    { month: 'Aug', nps: Math.max(-20, npsScore - 8), satisfaction: 4.2 },
    { month: 'Sep', nps: Math.max(-20, npsScore - 4), satisfaction: 4.3 },
    { month: 'Oct', nps: Math.max(-20, npsScore - 2), satisfaction: 4.4 },
    { month: 'Nov', nps: Math.max(-20, npsScore - 1), satisfaction: 4.5 },
    { month: 'Dec', nps: npsScore, satisfaction: avgRating || 4.5 },
  ];

  return ok(res, {
    grievances,
    feedback,
    staffOptions: staff.map((s) => `${s.firstName} ${s.lastName} (${s.designation})`),
    npsSummary: {
      npsScore,
      promoters,
      passives,
      detractors,
      promoterPct,
      passivePct,
      detractorPct,
      avgRating,
      totalResponses: totalResp,
      ratingDistribution,
      categoryBreakdown,
      npsTrend,
    },
    summary: {
      totalGrievances: grievances.length,
      open: grievances.filter((g) => g.status === 'OPEN').length,
      investigating: grievances.filter((g) => g.status === 'INVESTIGATING').length,
      escalated: grievances.filter((g) => g.status === 'ESCALATED').length,
      resolved: grievances.filter((g) => g.status === 'RESOLVED').length,
      slaBreached: grievances.filter((g) => g.slaBreached).length,
    },
  });
});

governanceRouter.post('/grievances', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.category || !b.summary) return fail(res, 'Category and complaint summary are required', 400);
  const severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' =
    ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'].includes(b.severity) ? b.severity : 'MEDIUM';
  const slaTargetHours = Number(b.slaTargetHours) || defaultSlaHours(severity);
  const created = await prisma.grievance.create({
    data: {
      source: String(b.source || 'DESK'),
      category: normalizeGrievanceCategory(String(b.category)),
      summary: String(b.summary).trim(),
      status: ['OPEN', 'INVESTIGATING', 'RESOLVED', 'ESCALATED'].includes(b.status) ? b.status : 'OPEN',
      resolution: b.resolution ? String(b.resolution).trim() : null,
    },
  });
  const count = await prisma.grievance.count();
  await setMeta('grv_meta', created.id, {
    caseCode: `GRV-${String(count).padStart(3, '0')}`,
    severity,
    reporterName: b.reporterName ? String(b.reporterName).trim() : 'Walk-in Reporter',
    reporterType: ['PATIENT', 'FAMILY', 'VISITOR'].includes(b.reporterType) ? b.reporterType : 'PATIENT',
    patientCode: b.patientCode ? String(b.patientCode).trim() : undefined,
    contactPhone: b.contactPhone ? String(b.contactPhone).trim() : undefined,
    assignedOwner: b.assignedOwner ? String(b.assignedOwner).trim() : 'Patient Relations Officer',
    department: b.department ? String(b.department).trim() : 'Patient Relations',
    slaTargetHours,
    slaDueAt: new Date(Date.now() + slaTargetHours * 3600000).toISOString(),
  });
  await writeAudit(req, 'CREATE', 'Grievance', created.id, null, created);
  return ok(res, created, 201);
});

governanceRouter.patch('/grievances/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const b = req.body ?? {};
  const existing = await prisma.grievance.findUnique({ where: { id } });
  if (!existing) return fail(res, 'Grievance record not found', 404);
  const prev = (await getMetaMap<GrievanceMeta>('grv_meta', [id])).get(id) ?? {};
  const nextStatus = b.status && ['OPEN', 'INVESTIGATING', 'RESOLVED', 'ESCALATED'].includes(b.status) ? b.status : existing.status;

  const updated = await prisma.grievance.update({
    where: { id },
    data: {
      status: nextStatus,
      ...(b.category !== undefined ? { category: normalizeGrievanceCategory(String(b.category)) } : {}),
      ...(b.summary !== undefined ? { summary: String(b.summary).trim() } : {}),
      ...(b.resolution !== undefined ? { resolution: b.resolution ? String(b.resolution).trim() : null } : {}),
    },
  });

  await setMeta('grv_meta', id, {
    ...prev,
    ...(b.severity && ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'].includes(b.severity) ? { severity: b.severity } : {}),
    ...(b.assignedOwner !== undefined ? { assignedOwner: String(b.assignedOwner).trim() } : {}),
    ...(b.department !== undefined ? { department: String(b.department).trim() } : {}),
    ...(b.escalatedReason !== undefined ? { escalatedReason: String(b.escalatedReason).trim() } : {}),
    ...(b.rootCause !== undefined ? { rootCause: String(b.rootCause).trim() } : {}),
    ...(nextStatus === 'RESOLVED' ? { resolvedAt: prev.resolvedAt ?? new Date().toISOString() } : {}),
  });
  await writeAudit(req, 'UPDATE', 'Grievance', id, existing, updated);
  return ok(res, updated);
});

governanceRouter.delete('/grievances/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  await prisma.grievance.delete({ where: { id } });
  await writeAudit(req, 'DELETE', 'Grievance', id);
  return ok(res, { deleted: true });
});

governanceRouter.post('/grievances/feedback', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  const rating = Math.max(1, Math.min(5, Number(b.rating ?? 5)));
  const npsScore = Math.max(0, Math.min(10, Number(b.npsScore ?? rating * 2)));
  const created = await prisma.feedback.create({
    data: {
      patientId: b.patientId ? String(b.patientId) : null,
      rating,
      npsScore,
      comment: b.comment ? String(b.comment).trim() : null,
    },
  });
  await setMeta('fb_meta', created.id, {
    department: b.department ? String(b.department).trim() : 'Outpatient Clinic',
    channel: b.channel ? String(b.channel).trim() : 'QR Survey',
  });
  await writeAudit(req, 'CREATE', 'Feedback', created.id, null, created);
  return ok(res, created, 201);
});
