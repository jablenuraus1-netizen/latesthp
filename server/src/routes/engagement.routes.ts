import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok, fail } from '../utils/response';
import { AuthRequest } from '../middleware/auth.middleware';
import { writeAudit } from '../middleware/audit.middleware';

export const engagementRouter = Router();

// ── Shared Metadata Helpers (Setting JSON store) ─────────────────────────────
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
    create: { key, value: JSON.stringify(value), group: 'ENGAGEMENT' },
  });
}

async function getMetaMap<T>(prefix: string, ids: string[]): Promise<Map<string, T>> {
  if (ids.length === 0) return new Map();
  const rows = await prisma.setting.findMany({ where: { key: { in: ids.map((id) => `${prefix}:${id}`) } } });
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
  await setSettingJson(`${prefix}:${id}`, value);
}

// ── Label Normalizers ────────────────────────────────────────────────────────
function humanizeCampaignStatus(s: string): 'Draft' | 'Scheduled' | 'Active' | 'Paused' | 'Completed' {
  const u = s.toUpperCase();
  if (u === 'DRAFT') return 'Draft';
  if (u === 'SCHEDULED') return 'Scheduled';
  if (u === 'PAUSED') return 'Paused';
  if (u === 'COMPLETED') return 'Completed';
  return 'Active';
}

function humanizeLeadStatus(s: string): 'New' | 'Contacted' | 'Qualified' | 'Enrolled' | 'Closed' {
  const u = s.toUpperCase();
  if (u === 'CONTACTED') return 'Contacted';
  if (u === 'QUALIFIED') return 'Qualified';
  if (u === 'ENROLLED' || u === 'CONVERTED') return 'Enrolled';
  if (u === 'CLOSED' || u === 'LOST') return 'Closed';
  return 'New';
}

function humanizeRefStatus(s: string): 'Pending' | 'Accepted' | 'Scheduled' | 'Completed' | 'Declined' {
  const u = s.toUpperCase();
  if (u === 'ACCEPTED') return 'Accepted';
  if (u === 'SCHEDULED') return 'Scheduled';
  if (u === 'COMPLETED') return 'Completed';
  if (u === 'DECLINED' || u === 'REJECTED') return 'Declined';
  return 'Pending';
}

function parseChannels(raw: string): string[] {
  const parts = raw.split(/[/,&]+/).map((p) => p.trim()).filter(Boolean);
  const norm = parts.map((p) => {
    const l = p.toLowerCase();
    if (l.includes('whatsapp')) return 'WhatsApp';
    if (l.includes('sms')) return 'SMS';
    if (l.includes('email')) return 'Email';
    if (l.includes('push')) return 'Push';
    return p;
  });
  return norm.length > 0 ? Array.from(new Set(norm)) : ['SMS'];
}

// ── 1. CRM & CAMPAIGNS ───────────────────────────────────────────────────────
interface CampaignMeta {
  campaignCode?: string;
  category?: string;
  segmentName?: string;
  deliveryRate?: number;
  openRate?: number;
  conversionRate?: number;
  owner?: string;
  scheduledDate?: string;
  description?: string;
}

interface LeadMeta {
  leadCode?: string;
  interest?: string;
  campaignName?: string;
  assignedTo?: string;
  notes?: string;
}

engagementRouter.get('/crm', async (_req, res) => {
  const [rawCampaigns, rawLeads, totalPatientsCount] = await Promise.all([
    prisma.campaign.findMany({ orderBy: { createdAt: 'desc' } }),
    prisma.lead.findMany({ orderBy: { createdAt: 'desc' } }),
    prisma.patient.count({ where: { deletedAt: null } }),
  ]);

  const [campMetaMap, leadMetaMap] = await Promise.all([
    getMetaMap<CampaignMeta>('camp_meta', rawCampaigns.map((c) => c.id)),
    getMetaMap<LeadMeta>('lead_meta', rawLeads.map((l) => l.id)),
  ]);

  const campaigns = rawCampaigns.map((c, idx) => {
    const meta = campMetaMap.get(c.id) ?? {};
    const status = humanizeCampaignStatus(c.status);
    const channels = parseChannels(c.channel);
    const deliveryRate = meta.deliveryRate ?? (status === 'Draft' || status === 'Scheduled' ? 0 : 94.6);
    const openRate = meta.openRate ?? (status === 'Draft' || status === 'Scheduled' ? 0 : 48.2);
    const conversionRate = meta.conversionRate ?? (status === 'Draft' || status === 'Scheduled' ? 0 : 12.4);
    const deliveredCount = Math.round((c.reach * deliveryRate) / 100);
    const conversions = Math.round((c.reach * conversionRate) / 100);
    return {
      id: c.id,
      campaignCode: meta.campaignCode ?? `CMP-${String(1001 + idx)}`,
      name: c.name,
      category: meta.category ?? 'Preventive Screening',
      channels,
      channelLabel: channels.join(', '),
      status,
      segmentName: meta.segmentName ?? 'Outpatient Adults (35+ yrs)',
      segmentSize: c.reach,
      deliveredCount,
      deliveryRate,
      openRate,
      conversionRate,
      conversions,
      owner: meta.owner ?? 'Patient Outreach Desk',
      scheduledDate: meta.scheduledDate ?? c.createdAt.toISOString().slice(0, 10),
      description: meta.description ?? 'Targeted patient engagement and preventive appointment reminder sequence.',
      createdAt: c.createdAt.toISOString(),
    };
  });

  const leads = rawLeads.map((l, idx) => {
    const meta = leadMetaMap.get(l.id) ?? {};
    return {
      id: l.id,
      leadCode: meta.leadCode ?? `LD-${String(501 + idx)}`,
      name: l.name,
      phone: l.phone,
      source: l.source,
      status: humanizeLeadStatus(l.status),
      interest: meta.interest ?? 'Annual Health Checkup',
      campaignName: meta.campaignName ?? 'Direct Website Inquiry',
      assignedTo: meta.assignedTo ?? 'Nadia Karim',
      notes: meta.notes ?? 'Requested callback regarding appointment slots.',
      createdAt: l.createdAt.toISOString(),
    };
  });

  const launched = campaigns.filter((c) => c.status !== 'Draft' && c.status !== 'Scheduled' && c.segmentSize > 0);
  const avgDelivery = launched.length ? Math.round((launched.reduce((s, c) => s + c.deliveryRate, 0) / launched.length) * 10) / 10 : 0;
  const avgOpen = launched.length ? Math.round((launched.reduce((s, c) => s + c.openRate, 0) / launched.length) * 10) / 10 : 0;
  const avgConversion = launched.length ? Math.round((launched.reduce((s, c) => s + c.conversionRate, 0) / launched.length) * 10) / 10 : 0;

  return ok(res, {
    campaigns,
    leads,
    chartData: campaigns.slice(0, 6).map((c) => ({
      name: c.name,
      shortName: c.name.length > 26 ? `${c.name.slice(0, 24)}…` : c.name,
      delivery: c.deliveryRate,
      open: c.openRate,
      conversion: c.conversionRate,
    })),
    summary: {
      totalCampaigns: campaigns.length,
      activeCampaigns: campaigns.filter((c) => c.status === 'Active').length,
      totalReach: campaigns.reduce((s, c) => s + c.segmentSize, 0),
      totalPatientsCount,
      totalConversions: campaigns.reduce((s, c) => s + c.conversions, 0),
      avgDeliveryRate: avgDelivery,
      avgOpenRate: avgOpen,
      avgConversionRate: avgConversion,
      qualifiedLeads: leads.filter((l) => l.status === 'Qualified' || l.status === 'Enrolled').length,
    },
  });
});

engagementRouter.post('/crm/campaigns', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.name || !b.channel) return fail(res, 'Campaign name and channel are required', 400);
  const statusUpper = String(b.status || 'SCHEDULED').toUpperCase();
  const created = await prisma.campaign.create({
    data: {
      name: String(b.name).trim(),
      channel: Array.isArray(b.channels) ? b.channels.join(' / ') : String(b.channel).trim(),
      status: ['DRAFT', 'SCHEDULED', 'ACTIVE', 'PAUSED', 'COMPLETED'].includes(statusUpper) ? statusUpper : 'SCHEDULED',
      reach: Math.max(0, Number(b.segmentSize ?? b.reach ?? 500)),
    },
  });
  const count = await prisma.campaign.count();
  await setMeta('camp_meta', created.id, {
    campaignCode: `CMP-${1000 + count}`,
    category: b.category || 'Annual Checkup Reminders',
    segmentName: b.segmentName || 'Active Outpatient Cohort',
    owner: b.owner || 'Patient Outreach Desk',
    scheduledDate: b.scheduledDate || new Date().toISOString().slice(0, 10),
    description: b.description || 'Targeted patient outreach campaign.',
    deliveryRate: statusUpper === 'ACTIVE' ? 94.2 : 0,
    openRate: statusUpper === 'ACTIVE' ? 46.5 : 0,
    conversionRate: statusUpper === 'ACTIVE' ? 11.8 : 0,
  });
  await writeAudit(req, 'CREATE', 'Campaign', created.id, null, created);
  return ok(res, created, 201);
});

engagementRouter.patch('/crm/campaigns/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const existing = await prisma.campaign.findUnique({ where: { id } });
  if (!existing) return fail(res, 'Campaign not found', 404);
  const b = req.body ?? {};
  const nextStatus = b.status ? String(b.status).toUpperCase() : existing.status;
  const updated = await prisma.campaign.update({
    where: { id },
    data: {
      ...(b.name ? { name: String(b.name).trim() } : {}),
      ...(b.channel ? { channel: String(b.channel).trim() } : {}),
      ...(b.status ? { status: ['DRAFT', 'SCHEDULED', 'ACTIVE', 'PAUSED', 'COMPLETED'].includes(nextStatus) ? nextStatus : existing.status } : {}),
      ...(b.segmentSize !== undefined ? { reach: Math.max(0, Number(b.segmentSize)) } : {}),
    },
  });
  const prev = (await getMetaMap<CampaignMeta>('camp_meta', [id])).get(id) ?? {};
  await setMeta('camp_meta', id, {
    ...prev,
    ...(nextStatus === 'ACTIVE' && (!prev.deliveryRate || prev.deliveryRate === 0)
      ? { deliveryRate: 93.8, openRate: 44.1, conversionRate: 10.6 }
      : {}),
  });
  await writeAudit(req, 'UPDATE', 'Campaign', id, existing, updated);
  return ok(res, updated);
});

engagementRouter.patch('/crm/leads/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const existing = await prisma.lead.findUnique({ where: { id } });
  if (!existing) return fail(res, 'Lead not found', 404);
  const statusUpper = String(req.body?.status || existing.status).toUpperCase();
  const updated = await prisma.lead.update({
    where: { id },
    data: { status: ['NEW', 'CONTACTED', 'QUALIFIED', 'ENROLLED', 'CLOSED'].includes(statusUpper) ? statusUpper : existing.status },
  });
  await writeAudit(req, 'UPDATE', 'Lead', id, existing, updated);
  return ok(res, updated);
});

// ── 2. PATIENT EDUCATION ─────────────────────────────────────────────────────
interface EducationItem {
  id: string;
  code: string;
  title: string;
  topic: string;
  audience: string;
  languages: string[];
  format: 'Article' | 'Video' | 'Checklist';
  clinicianStatus: 'Approved' | 'In Review' | 'Draft';
  reviewedBy: string;
  reviewedAt: string;
  assignedCount: number;
  completionRate: number;
  durationLabel: string;
  summary: string;
}

interface EducationAssignment {
  id: string;
  resourceId: string;
  resourceTitle: string;
  format: 'Article' | 'Video' | 'Checklist';
  patientName: string;
  patientCode: string;
  assignedBy: string;
  language: string;
  status: 'Sent' | 'Viewed' | 'Completed';
  assignedAt: string;
}

const DEFAULT_EDU_LIBRARY: EducationItem[] = [
  {
    id: 'edu-1',
    code: 'EDU-101',
    title: 'Post-Operative Wound Care & Recovery Guide',
    topic: 'Post-Op Care',
    audience: 'Surgical Patients',
    languages: ['English', 'Bengali'],
    format: 'Checklist',
    clinicianStatus: 'Approved',
    reviewedBy: 'Dr. Farhan Ahmed, MS',
    reviewedAt: '2026-12-08',
    assignedCount: 142,
    completionRate: 88,
    durationLabel: '6 min read',
    summary: 'Daily dressing changes, warning signs of infection, pain control steps, and follow-up timeline.',
  },
  {
    id: 'edu-2',
    code: 'EDU-102',
    title: 'Balanced Diabetes Meal Planning Plate',
    topic: 'Diabetes Diet',
    audience: 'Endocrinology & OPD',
    languages: ['English', 'Bengali', 'Hindi'],
    format: 'Article',
    clinicianStatus: 'Approved',
    reviewedBy: 'Dr. Nusrat Sultana, MD',
    reviewedAt: '2026-12-04',
    assignedCount: 218,
    completionRate: 82,
    durationLabel: '8 min read',
    summary: 'Low-glycemic local food swaps, portion guide, carbohydrate spacing, and hypoglycemia rescue steps.',
  },
  {
    id: 'edu-3',
    code: 'EDU-103',
    title: 'Asthma Inhaler Technique & Spacer Demo',
    topic: 'Asthma Inhaler Guide',
    audience: 'Pulmonology & Pediatrics',
    languages: ['English', 'Bengali'],
    format: 'Video',
    clinicianStatus: 'Approved',
    reviewedBy: 'Dr. Kamal Hossain, FCCP',
    reviewedAt: '2026-12-12',
    assignedCount: 96,
    completionRate: 91,
    durationLabel: '4 min video',
    summary: 'Step-by-step MDI and spacer demonstration, breath-hold timing, and cleaning schedule.',
  },
  {
    id: 'edu-4',
    code: 'EDU-104',
    title: 'Trimester-by-Trimester Prenatal Care Plan',
    topic: 'Prenatal Care',
    audience: 'Obstetrics & Maternity',
    languages: ['English', 'Bengali'],
    format: 'Article',
    clinicianStatus: 'Approved',
    reviewedBy: 'Dr. Tasnim Rahman, FCPS',
    reviewedAt: '2026-11-29',
    assignedCount: 164,
    completionRate: 86,
    durationLabel: '10 min read',
    summary: 'Routine scan schedule, folic acid and iron guidance, red-flag symptoms, and birth preparedness.',
  },
  {
    id: 'edu-5',
    code: 'EDU-105',
    title: 'Home Blood Pressure Logging Routine',
    topic: 'Chronic Care',
    audience: 'Cardiology',
    languages: ['English', 'Bengali'],
    format: 'Checklist',
    clinicianStatus: 'Approved',
    reviewedBy: 'Dr. Tanvir Siddique, MD',
    reviewedAt: '2026-12-01',
    assignedCount: 189,
    completionRate: 79,
    durationLabel: '5 min checklist',
    summary: 'Cuff sizing, 5-minute seated rest protocol, morning/evening reading targets, and escalation rules.',
  },
  {
    id: 'edu-6',
    code: 'EDU-106',
    title: 'Heart-Healthy Low-Sodium Cooking Video',
    topic: 'Diabetes Diet',
    audience: 'Cardiology & Nutrition',
    languages: ['English', 'Hindi'],
    format: 'Video',
    clinicianStatus: 'In Review',
    reviewedBy: 'Clinical Nutrition Board',
    reviewedAt: '2026-12-18',
    assignedCount: 24,
    completionRate: 74,
    durationLabel: '7 min video',
    summary: 'Flavorful spice substitutions and reading nutrition labels to stay below 2,000 mg sodium/day.',
  },
  {
    id: 'edu-7',
    code: 'EDU-107',
    title: 'Safe Discharge Medication Reconciliation Sheet',
    topic: 'Post-Op Care',
    audience: 'Inpatient Discharge',
    languages: ['English', 'Bengali'],
    format: 'Checklist',
    clinicianStatus: 'Approved',
    reviewedBy: 'Chief Clinical Pharmacist',
    reviewedAt: '2026-12-10',
    assignedCount: 274,
    completionRate: 93,
    durationLabel: '4 min checklist',
    summary: 'When to resume chronic meds, antibiotic completion tracking, and drug-food precautions.',
  },
  {
    id: 'edu-8',
    code: 'EDU-108',
    title: 'Gestational Diabetes Kick-Count & Sugar Diary',
    topic: 'Prenatal Care',
    audience: 'Maternity Clinic',
    languages: ['English', 'Bengali'],
    format: 'Checklist',
    clinicianStatus: 'Draft',
    reviewedBy: 'Pending OB/GYN Sign-off',
    reviewedAt: '2026-12-19',
    assignedCount: 0,
    completionRate: 0,
    durationLabel: '5 min checklist',
    summary: 'Printable fasting/post-meal glucose log paired with daily fetal movement tracking.',
  },
];

engagementRouter.get('/patient-education', async (_req, res) => {
  const [library, patients, savedAssignments] = await Promise.all([
    getSettingJson<EducationItem[]>('eng:education_library', DEFAULT_EDU_LIBRARY),
    prisma.patient.findMany({ where: { deletedAt: null }, take: 20, orderBy: { createdAt: 'asc' }, select: { id: true, firstName: true, lastName: true, patientCode: true } }),
    getSettingJson<EducationAssignment[] | null>('eng:education_assignments', null),
  ]);

  let assignments = savedAssignments;
  if (!assignments) {
    const p = (i: number, name: string, code: string) =>
      patients[i] ? { name: `${patients[i].firstName} ${patients[i].lastName}`, code: patients[i].patientCode } : { name, code };
    const p0 = p(0, 'Amina Islam', 'PAT-0001');
    const p1 = p(1, 'Rohan Das', 'PAT-0002');
    const p2 = p(2, 'Farhana Akter', 'PAT-0003');
    const p3 = p(3, 'Imran Ahmed', 'PAT-0004');
    const p4 = p(4, 'Zoya Chowdhury', 'PAT-0005');
    assignments = [
      { id: 'ea-1', resourceId: 'edu-1', resourceTitle: 'Post-Operative Wound Care & Recovery Guide', format: 'Checklist', patientName: p0.name, patientCode: p0.code, assignedBy: 'Dr. Farhan Ahmed', language: 'English', status: 'Completed', assignedAt: new Date(Date.now() - 2 * 86400000).toISOString() },
      { id: 'ea-2', resourceId: 'edu-2', resourceTitle: 'Balanced Diabetes Meal Planning Plate', format: 'Article', patientName: p1.name, patientCode: p1.code, assignedBy: 'Dr. Nusrat Sultana', language: 'Bengali', status: 'Viewed', assignedAt: new Date(Date.now() - 86400000).toISOString() },
      { id: 'ea-3', resourceId: 'edu-3', resourceTitle: 'Asthma Inhaler Technique & Spacer Demo', format: 'Video', patientName: p2.name, patientCode: p2.code, assignedBy: 'Dr. Kamal Hossain', language: 'English', status: 'Completed', assignedAt: new Date(Date.now() - 3 * 86400000).toISOString() },
      { id: 'ea-4', resourceId: 'edu-4', resourceTitle: 'Trimester-by-Trimester Prenatal Care Plan', format: 'Article', patientName: p3.name, patientCode: p3.code, assignedBy: 'Dr. Tasnim Rahman', language: 'Bengali', status: 'Sent', assignedAt: new Date(Date.now() - 6 * 3600000).toISOString() },
      { id: 'ea-5', resourceId: 'edu-5', resourceTitle: 'Home Blood Pressure Logging Routine', format: 'Checklist', patientName: p4.name, patientCode: p4.code, assignedBy: 'Dr. Tanvir Siddique', language: 'English', status: 'Viewed', assignedAt: new Date(Date.now() - 18 * 3600000).toISOString() },
    ];
    await setSettingJson('eng:education_assignments', assignments);
  }

  const totalAssigned = library.reduce((s, r) => s + r.assignedCount, 0);
  const activeItems = library.filter((r) => r.assignedCount > 0);
  const avgCompletion = activeItems.length
    ? Math.round(activeItems.reduce((s, r) => s + r.completionRate, 0) / activeItems.length)
    : 0;

  return ok(res, {
    items: library,
    assignments,
    patients,
    summary: {
      totalResources: library.length,
      approvedCount: library.filter((r) => r.clinicianStatus === 'Approved').length,
      inReviewCount: library.filter((r) => r.clinicianStatus !== 'Approved').length,
      totalAssigned,
      avgCompletionPct: avgCompletion,
      languagesCount: new Set(library.flatMap((r) => r.languages)).size,
    },
  });
});

engagementRouter.post('/patient-education', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.title || !b.topic) return fail(res, 'Title and topic are required', 400);
  const library = await getSettingJson<EducationItem[]>('eng:education_library', DEFAULT_EDU_LIBRARY);
  const item: EducationItem = {
    id: `edu-${Date.now()}`,
    code: `EDU-${101 + library.length}`,
    title: String(b.title).trim(),
    topic: String(b.topic).trim(),
    audience: String(b.audience || 'Outpatient Care').trim(),
    languages: Array.isArray(b.languages) && b.languages.length > 0 ? b.languages : ['English'],
    format: ['Article', 'Video', 'Checklist'].includes(b.format) ? b.format : 'Article',
    clinicianStatus: ['Approved', 'In Review', 'Draft'].includes(b.clinicianStatus) ? b.clinicianStatus : 'In Review',
    reviewedBy: b.reviewedBy || (b.clinicianStatus === 'Approved' ? 'Medical Director Review' : 'Pending Clinician Sign-off'),
    reviewedAt: new Date().toISOString().slice(0, 10),
    assignedCount: 0,
    completionRate: 0,
    durationLabel: b.durationLabel || (b.format === 'Video' ? '5 min video' : '6 min read'),
    summary: String(b.summary || 'Structured patient education material.').trim(),
  };
  library.unshift(item);
  await setSettingJson('eng:education_library', library);
  await writeAudit(req, 'CREATE', 'PatientEducation', item.id, null, item);
  return ok(res, item, 201);
});

engagementRouter.patch('/patient-education/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const library = await getSettingJson<EducationItem[]>('eng:education_library', DEFAULT_EDU_LIBRARY);
  const idx = library.findIndex((r) => r.id === id);
  if (idx === -1) return fail(res, 'Education resource not found', 404);
  const status = req.body?.clinicianStatus;
  if (!['Approved', 'In Review', 'Draft'].includes(status)) return fail(res, 'Invalid approval status', 400);
  library[idx] = {
    ...library[idx],
    clinicianStatus: status,
    reviewedBy: status === 'Approved' ? (req.user?.email || 'Clinician Board') : library[idx].reviewedBy,
    reviewedAt: new Date().toISOString().slice(0, 10),
  };
  await setSettingJson('eng:education_library', library);
  await writeAudit(req, 'UPDATE', 'PatientEducation', id, null, { clinicianStatus: status });
  return ok(res, library[idx]);
});

engagementRouter.post('/patient-education/:id/assign', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const { patientId, language } = req.body ?? {};
  const [library, assignments, patient] = await Promise.all([
    getSettingJson<EducationItem[]>('eng:education_library', DEFAULT_EDU_LIBRARY),
    getSettingJson<EducationAssignment[]>('eng:education_assignments', []),
    patientId ? prisma.patient.findUnique({ where: { id: String(patientId) }, select: { firstName: true, lastName: true, patientCode: true } }) : null,
  ]);
  const idx = library.findIndex((r) => r.id === id);
  if (idx === -1) return fail(res, 'Education resource not found', 404);
  if (!patient) return fail(res, 'Please select a valid patient', 400);

  library[idx] = { ...library[idx], assignedCount: library[idx].assignedCount + 1 };
  const record: EducationAssignment = {
    id: `ea-${Date.now()}`,
    resourceId: library[idx].id,
    resourceTitle: library[idx].title,
    format: library[idx].format,
    patientName: `${patient.firstName} ${patient.lastName}`,
    patientCode: patient.patientCode,
    assignedBy: 'Care Coordination Team',
    language: language || library[idx].languages[0] || 'English',
    status: 'Sent',
    assignedAt: new Date().toISOString(),
  };
  assignments.unshift(record);
  await Promise.all([
    setSettingJson('eng:education_library', library),
    setSettingJson('eng:education_assignments', assignments),
  ]);
  await writeAudit(req, 'CREATE', 'EducationAssignment', record.id, null, record);
  return ok(res, record, 201);
});

// ── 3. REFERRALS ─────────────────────────────────────────────────────────────
interface ReferralMeta {
  refCode?: string;
  referringPhysician?: string;
  specialty?: string;
  urgency?: 'Stat' | 'Urgent' | 'Routine';
  turnaroundHours?: number;
  reason?: string;
  targetDepartment?: string;
  scheduledDate?: string;
  notes?: string;
}

engagementRouter.get('/referrals', async (_req, res) => {
  const [rows, patients] = await Promise.all([
    prisma.referral.findMany({ orderBy: { createdAt: 'desc' } }),
    prisma.patient.findMany({ where: { deletedAt: null }, take: 30, orderBy: { createdAt: 'asc' }, select: { id: true, firstName: true, lastName: true, patientCode: true } }),
  ]);
  const metaMap = await getMetaMap<ReferralMeta>('ref_meta', rows.map((r) => r.id));
  const patMap = new Map(patients.map((p) => [p.id, p]));

  const referrals = rows.map((r, idx) => {
    const meta = metaMap.get(r.id) ?? {};
    const pat = r.patientId ? patMap.get(r.patientId) : patients[idx % Math.max(1, patients.length)];
    const direction: 'Inbound' | 'Outbound' = r.direction.toUpperCase() === 'OUTBOUND' ? 'Outbound' : 'Inbound';
    const status = humanizeRefStatus(r.status);
    return {
      id: r.id,
      refCode: meta.refCode ?? `REF-${2001 + idx}`,
      patientId: r.patientId ?? pat?.id ?? null,
      patientName: pat ? `${pat.firstName} ${pat.lastName}` : 'External Patient',
      patientCode: pat?.patientCode ?? 'External',
      direction,
      provider: r.provider,
      referringPhysician: meta.referringPhysician ?? 'Dr. Tariqul Islam',
      specialty: meta.specialty ?? 'Cardiology',
      urgency: meta.urgency ?? 'Routine',
      status,
      turnaroundHours: meta.turnaroundHours ?? (status === 'Pending' ? 6 : 14),
      reason: meta.reason ?? 'Specialist evaluation and diagnostic review.',
      targetDepartment: meta.targetDepartment ?? 'Cardiology OPD',
      scheduledDate: meta.scheduledDate ?? null,
      notes: meta.notes ?? 'Referral packet received with summary notes.',
      createdAt: r.createdAt.toISOString(),
    };
  });

  const avgTurnaround = referrals.length
    ? Math.round((referrals.reduce((s, r) => s + r.turnaroundHours, 0) / referrals.length) * 10) / 10
    : 0;

  return ok(res, {
    referrals,
    patients,
    chartData: [
      { stage: 'Pending', count: referrals.filter((r) => r.status === 'Pending').length },
      { stage: 'Accepted', count: referrals.filter((r) => r.status === 'Accepted').length },
      { stage: 'Scheduled', count: referrals.filter((r) => r.status === 'Scheduled').length },
      { stage: 'Completed', count: referrals.filter((r) => r.status === 'Completed').length },
      { stage: 'Declined', count: referrals.filter((r) => r.status === 'Declined').length },
    ],
    summary: {
      total: referrals.length,
      inbound: referrals.filter((r) => r.direction === 'Inbound').length,
      outbound: referrals.filter((r) => r.direction === 'Outbound').length,
      statUrgentOpen: referrals.filter((r) => (r.urgency === 'Stat' || r.urgency === 'Urgent') && ['Pending', 'Accepted', 'Scheduled'].includes(r.status)).length,
      avgTurnaroundHours: avgTurnaround,
      completedCount: referrals.filter((r) => r.status === 'Completed').length,
    },
  });
});

engagementRouter.post('/referrals', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.provider) return fail(res, 'Referring hospital or clinic is required', 400);
  const direction = String(b.direction || 'INBOUND').toUpperCase() === 'OUTBOUND' ? 'OUTBOUND' : 'INBOUND';
  const created = await prisma.referral.create({
    data: {
      patientId: b.patientId ? String(b.patientId) : null,
      direction,
      provider: String(b.provider).trim(),
      status: String(b.status || 'PENDING').toUpperCase(),
    },
  });
  const count = await prisma.referral.count();
  await setMeta('ref_meta', created.id, {
    refCode: `REF-${2000 + count}`,
    referringPhysician: b.referringPhysician || 'Dr. External Specialist',
    specialty: b.specialty || 'Internal Medicine',
    urgency: ['Stat', 'Urgent', 'Routine'].includes(b.urgency) ? b.urgency : 'Routine',
    turnaroundHours: Number(b.turnaroundHours ?? 2),
    reason: b.reason || 'Specialist consultation requested.',
    targetDepartment: b.targetDepartment || b.specialty || 'Specialist OPD',
    scheduledDate: b.scheduledDate || null,
    notes: b.notes || 'Created via referral tracker.',
  });
  await writeAudit(req, 'CREATE', 'Referral', created.id, null, created);
  return ok(res, created, 201);
});

engagementRouter.patch('/referrals/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const existing = await prisma.referral.findUnique({ where: { id } });
  if (!existing) return fail(res, 'Referral not found', 404);
  const b = req.body ?? {};
  const nextStatus = b.status ? String(b.status).toUpperCase() : existing.status;
  const updated = await prisma.referral.update({
    where: { id },
    data: {
      status: ['PENDING', 'ACCEPTED', 'SCHEDULED', 'COMPLETED', 'DECLINED'].includes(nextStatus) ? nextStatus : existing.status,
    },
  });
  const prev = (await getMetaMap<ReferralMeta>('ref_meta', [id])).get(id) ?? {};
  await setMeta('ref_meta', id, {
    ...prev,
    ...(b.notes !== undefined ? { notes: String(b.notes) } : {}),
    ...(b.scheduledDate !== undefined ? { scheduledDate: String(b.scheduledDate) } : {}),
    ...(b.turnaroundHours !== undefined ? { turnaroundHours: Number(b.turnaroundHours) } : {}),
  });
  await writeAudit(req, 'UPDATE', 'Referral', id, existing, updated);
  return ok(res, updated);
});

// ── 4. HEALTH PACKAGES ───────────────────────────────────────────────────────
interface PackageTest {
  name: string;
  dept: 'Lab' | 'Radiology' | 'Cardiology' | 'Consult';
}

interface PackageMeta {
  pkgCode?: string;
  category?: string;
  originalPrice?: number;
  validityLabel?: string;
  validUntil?: string;
  activeEnrollments?: number;
  completedCount?: number;
  bookingStatus?: 'Open' | 'Limited Slots' | 'Waitlist' | 'Paused';
  prepNote?: string;
  includedTests?: PackageTest[];
}

interface PackageEnrollment {
  id: string;
  packageId: string;
  packageName: string;
  patientName: string;
  patientCode: string;
  pricePaid: number;
  scheduledDate: string;
  status: 'Confirmed' | 'Checked In' | 'Completed' | 'Cancelled';
}

function defaultTestsFromDesc(desc: string | null): PackageTest[] {
  if (!desc) return [{ name: 'Physician Consultation', dept: 'Consult' }];
  return desc.split(',').map((s) => s.trim()).filter(Boolean).map((name) => {
    const l = name.toLowerCase();
    const dept: PackageTest['dept'] = l.includes('x-ray') || l.includes('mri') || l.includes('ultrasound') || l.includes('mammo') || l.includes('dexa')
      ? 'Radiology'
      : l.includes('ecg') || l.includes('echo') || l.includes('tmt')
        ? 'Cardiology'
        : l.includes('consult') || l.includes('review')
          ? 'Consult'
          : 'Lab';
    return { name, dept };
  });
}

engagementRouter.get('/health-packages', async (_req, res) => {
  const [rows, patients, savedEnrollments] = await Promise.all([
    prisma.healthPackage.findMany({ orderBy: { price: 'asc' } }),
    prisma.patient.findMany({ where: { deletedAt: null }, take: 25, orderBy: { createdAt: 'asc' }, select: { id: true, firstName: true, lastName: true, patientCode: true } }),
    getSettingJson<PackageEnrollment[] | null>('eng:pkg_enrollments', null),
  ]);
  const metaMap = await getMetaMap<PackageMeta>('pkg_meta', rows.map((p) => p.id));

  const packages = rows.map((p, idx) => {
    const meta = metaMap.get(p.id) ?? {};
    const includedTests = meta.includedTests ?? defaultTestsFromDesc(p.description);
    const originalPrice = meta.originalPrice ?? Math.round(p.price * 1.25);
    return {
      id: p.id,
      pkgCode: meta.pkgCode ?? `PKG-${301 + idx}`,
      name: p.name,
      category: meta.category ?? 'Executive Health',
      description: p.description ?? '',
      includedTests,
      originalPrice,
      price: p.price,
      savingsPct: originalPrice > p.price ? Math.round(((originalPrice - p.price) / originalPrice) * 100) : 0,
      isActive: p.isActive,
      activeEnrollments: meta.activeEnrollments ?? (p.isActive ? 18 : 0),
      completedCount: meta.completedCount ?? 42,
      validityLabel: meta.validityLabel ?? 'Valid 90 days',
      validUntil: meta.validUntil ?? '2027-06-30',
      bookingStatus: !p.isActive ? 'Paused' : (meta.bookingStatus ?? 'Open'),
      prepNote: meta.prepNote ?? '10–12 hrs overnight fasting recommended before sample collection.',
      createdAt: p.createdAt.toISOString(),
    };
  });

  let enrollments = savedEnrollments;
  if (!enrollments && packages.length > 0) {
    const pat = (i: number, name: string, code: string) =>
      patients[i] ? { name: `${patients[i].firstName} ${patients[i].lastName}`, code: patients[i].patientCode } : { name, code };
    const p0 = pat(0, 'Amina Islam', 'PAT-0001');
    const p1 = pat(1, 'Rohan Das', 'PAT-0002');
    const p2 = pat(2, 'Farhana Akter', 'PAT-0003');
    const p3 = pat(3, 'Imran Ahmed', 'PAT-0004');
    enrollments = [
      { id: 'pe-1', packageId: packages[0].id, packageName: packages[0].name, patientName: p0.name, patientCode: p0.code, pricePaid: packages[0].price, scheduledDate: '2026-12-23', status: 'Confirmed' },
      { id: 'pe-2', packageId: packages[Math.min(1, packages.length - 1)].id, packageName: packages[Math.min(1, packages.length - 1)].name, patientName: p1.name, patientCode: p1.code, pricePaid: packages[Math.min(1, packages.length - 1)].price, scheduledDate: '2026-12-22', status: 'Checked In' },
      { id: 'pe-3', packageId: packages[Math.min(2, packages.length - 1)].id, packageName: packages[Math.min(2, packages.length - 1)].name, patientName: p2.name, patientCode: p2.code, pricePaid: packages[Math.min(2, packages.length - 1)].price, scheduledDate: '2026-12-19', status: 'Completed' },
      { id: 'pe-4', packageId: packages[0].id, packageName: packages[0].name, patientName: p3.name, patientCode: p3.code, pricePaid: packages[0].price, scheduledDate: '2026-12-27', status: 'Confirmed' },
    ];
    await setSettingJson('eng:pkg_enrollments', enrollments);
  }

  return ok(res, {
    packages,
    enrollments: enrollments ?? [],
    patients,
    summary: {
      totalPackages: packages.length,
      openForBooking: packages.filter((p) => p.bookingStatus === 'Open' || p.bookingStatus === 'Limited Slots').length,
      activeEnrollments: packages.reduce((s, p) => s + p.activeEnrollments, 0),
      completedScreenings: packages.reduce((s, p) => s + p.completedCount, 0),
      projectedRevenue: Math.round(packages.reduce((s, p) => s + p.activeEnrollments * p.price, 0)),
    },
  });
});

engagementRouter.post('/health-packages', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.name || !b.price) return fail(res, 'Package name and price are required', 400);
  const name = String(b.name).trim();
  const existing = await prisma.healthPackage.findUnique({ where: { name } });
  if (existing) return fail(res, 'A health package with that name already exists', 409);
  const price = Math.max(1, Number(b.price));
  const testsStr = String(b.description || 'CBC, Lipid Profile, Physician Consult').trim();
  const created = await prisma.healthPackage.create({
    data: {
      name,
      description: testsStr,
      price,
      isActive: b.bookingStatus !== 'Paused',
    },
  });
  const count = await prisma.healthPackage.count();
  await setMeta('pkg_meta', created.id, {
    pkgCode: `PKG-${300 + count}`,
    category: b.category || 'Executive Health',
    originalPrice: b.originalPrice ? Number(b.originalPrice) : Math.round(price * 1.25),
    validityLabel: b.validityLabel || 'Valid 90 days',
    validUntil: b.validUntil || '2027-06-30',
    activeEnrollments: 0,
    completedCount: 0,
    bookingStatus: ['Open', 'Limited Slots', 'Waitlist', 'Paused'].includes(b.bookingStatus) ? b.bookingStatus : 'Open',
    prepNote: b.prepNote || '10–12 hrs overnight fasting recommended.',
    includedTests: defaultTestsFromDesc(testsStr),
  });
  await writeAudit(req, 'CREATE', 'HealthPackage', created.id, null, created);
  return ok(res, created, 201);
});

engagementRouter.patch('/health-packages/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const existing = await prisma.healthPackage.findUnique({ where: { id } });
  if (!existing) return fail(res, 'Health package not found', 404);
  const b = req.body ?? {};
  const bookingStatus = b.bookingStatus;
  const updated = await prisma.healthPackage.update({
    where: { id },
    data: {
      ...(b.price !== undefined ? { price: Math.max(1, Number(b.price)) } : {}),
      ...(bookingStatus ? { isActive: bookingStatus !== 'Paused' } : {}),
    },
  });
  const prev = (await getMetaMap<PackageMeta>('pkg_meta', [id])).get(id) ?? {};
  await setMeta('pkg_meta', id, {
    ...prev,
    ...(bookingStatus && ['Open', 'Limited Slots', 'Waitlist', 'Paused'].includes(bookingStatus) ? { bookingStatus } : {}),
  });
  await writeAudit(req, 'UPDATE', 'HealthPackage', id, existing, updated);
  return ok(res, updated);
});

engagementRouter.post('/health-packages/:id/enroll', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const { patientId, scheduledDate } = req.body ?? {};
  const [pkg, patient, enrollments] = await Promise.all([
    prisma.healthPackage.findUnique({ where: { id } }),
    patientId ? prisma.patient.findUnique({ where: { id: String(patientId) }, select: { firstName: true, lastName: true, patientCode: true } }) : null,
    getSettingJson<PackageEnrollment[]>('eng:pkg_enrollments', []),
  ]);
  if (!pkg) return fail(res, 'Health package not found', 404);
  if (!patient) return fail(res, 'Please select a valid patient', 400);

  const prev = (await getMetaMap<PackageMeta>('pkg_meta', [id])).get(id) ?? {};
  await setMeta('pkg_meta', id, { ...prev, activeEnrollments: (prev.activeEnrollments ?? 0) + 1 });

  const enrollment: PackageEnrollment = {
    id: `pe-${Date.now()}`,
    packageId: pkg.id,
    packageName: pkg.name,
    patientName: `${patient.firstName} ${patient.lastName}`,
    patientCode: patient.patientCode,
    pricePaid: pkg.price,
    scheduledDate: scheduledDate || new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10),
    status: 'Confirmed',
  };
  enrollments.unshift(enrollment);
  await setSettingJson('eng:pkg_enrollments', enrollments);
  await writeAudit(req, 'CREATE', 'HealthPackageEnrollment', enrollment.id, null, enrollment);
  return ok(res, enrollment, 201);
});
