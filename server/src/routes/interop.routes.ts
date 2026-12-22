import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok, fail } from '../utils/response';
import { AuthRequest } from '../middleware/auth.middleware';
import { writeAudit } from '../middleware/audit.middleware';

export const interopRouter = Router();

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
    create: { key, value: JSON.stringify(value), group: 'INTEROP' },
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
    create: { key, value: JSON.stringify(value), group: 'INTEROP' },
  });
}

function dayOffset(days: number): string {
  return new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
}

// ── 1. INTEROP (HL7 v2 / FHIR R4) ────────────────────────────────────────────
export type QueueStatus = 'DELIVERED' | 'RETRYING' | 'FAILED' | 'QUEUED';

interface EndpointMeta {
  direction?: 'INBOUND' | 'OUTBOUND' | 'BIDIRECTIONAL';
  latencyMs?: number;
  lastHeartbeat?: string;
  messagesToday?: number;
  errorRatePct?: number;
}

interface MessageMeta {
  msgCode?: string;
  endpointName?: string;
  direction?: 'INBOUND' | 'OUTBOUND';
  queueStatus?: QueueStatus;
  attempts?: number;
  latencyMs?: number;
  errorMessage?: string | null;
  patientRef?: string;
}

function normalizeQueueStatus(raw: string, metaStatus?: QueueStatus): QueueStatus {
  if (metaStatus && ['DELIVERED', 'RETRYING', 'FAILED', 'QUEUED'].includes(metaStatus)) return metaStatus;
  const s = raw.toUpperCase();
  if (s === 'FAILED' || s === 'ERROR') return 'FAILED';
  if (s === 'RETRYING' || s === 'RETRY') return 'RETRYING';
  if (s === 'QUEUED' || s === 'PENDING') return 'QUEUED';
  return 'DELIVERED';
}

interopRouter.get('/interop', async (_req, res) => {
  const [rawEndpoints, rawHl7, rawFhir] = await Promise.all([
    prisma.integrationEndpoint.findMany({ orderBy: { name: 'asc' } }),
    prisma.hL7Message.findMany({ take: 60, orderBy: { createdAt: 'desc' } }),
    prisma.fHIRResource.findMany({ take: 60, orderBy: { createdAt: 'desc' } }),
  ]);

  const [epMeta, hl7Meta, fhirMeta] = await Promise.all([
    getMetaMap<EndpointMeta>('iep_meta', rawEndpoints.map((e) => e.id)),
    getMetaMap<MessageMeta>('hl7_meta', rawHl7.map((m) => m.id)),
    getMetaMap<MessageMeta>('fhir_meta', rawFhir.map((f) => f.id)),
  ]);

  const endpoints = rawEndpoints.map((e, idx) => {
    const m = epMeta.get(e.id) ?? {};
    return {
      id: e.id,
      name: e.name,
      protocol: e.protocol,
      url: e.url,
      isActive: e.isActive,
      direction: m.direction ?? (e.protocol === 'HL7_V2' ? 'INBOUND' : 'BIDIRECTIONAL'),
      latencyMs: m.latencyMs ?? [42, 118, 64, 95, 140][idx % 5],
      messagesToday: m.messagesToday ?? [482, 319, 144, 210, 88][idx % 5],
      errorRatePct: m.errorRatePct ?? [0.2, 1.4, 0.0, 0.8, 2.1][idx % 5],
      lastHeartbeat: m.lastHeartbeat ?? new Date(Date.now() - (idx + 1) * 45000).toISOString(),
    };
  });

  const hl7Messages = rawHl7.map((m, idx) => {
    const meta = hl7Meta.get(m.id) ?? {};
    const status = normalizeQueueStatus(m.status, meta.queueStatus);
    return {
      id: m.id,
      msgCode: meta.msgCode ?? `HL7-${String(rawHl7.length - idx).padStart(4, '0')}`,
      protocol: 'HL7 v2',
      messageType: m.messageType,
      endpointName: meta.endpointName ?? (m.messageType.startsWith('ORU') ? 'Central Lab Analyzer Bridge' : 'ADT Hospital Feed'),
      direction: meta.direction ?? (m.messageType.startsWith('ORU') ? 'INBOUND' : 'OUTBOUND'),
      status,
      attempts: meta.attempts ?? (status === 'RETRYING' ? 2 : status === 'FAILED' ? 3 : 1),
      latencyMs: meta.latencyMs ?? [38, 52, 84, 145, 29][idx % 5],
      errorMessage: meta.errorMessage ?? (status === 'FAILED' ? 'MLLP ACK timeout after 3 retries' : status === 'RETRYING' ? 'Upstream socket reset — backoff 60s' : null),
      patientRef: meta.patientRef ?? 'PAT-0001',
      payload: m.payload,
      createdAt: m.createdAt.toISOString(),
    };
  });

  const fhirResources = rawFhir.map((f, idx) => {
    const meta = fhirMeta.get(f.id) ?? {};
    const status = normalizeQueueStatus('PROCESSED', meta.queueStatus);
    return {
      id: f.id,
      msgCode: meta.msgCode ?? `FHIR-${String(rawFhir.length - idx).padStart(4, '0')}`,
      protocol: 'FHIR R4',
      resourceType: f.resourceType,
      messageType: `FHIR ${f.resourceType}`,
      externalId: f.externalId,
      endpointName: meta.endpointName ?? 'National Health Exchange',
      direction: meta.direction ?? 'OUTBOUND',
      status,
      attempts: meta.attempts ?? 1,
      latencyMs: meta.latencyMs ?? [104, 132, 92, 168][idx % 4],
      errorMessage: meta.errorMessage ?? null,
      patientRef: meta.patientRef ?? f.externalId,
      payload: f.bodyJson,
      createdAt: f.createdAt.toISOString(),
    };
  });

  const allMessages = [...hl7Messages, ...fhirResources].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
  const actualCountByEndpoint = new Map<string, number>();
  for (const m of allMessages) {
    actualCountByEndpoint.set(m.endpointName, (actualCountByEndpoint.get(m.endpointName) ?? 0) + 1);
  }
  const endpointsSynced = endpoints.map((e) => ({
    ...e,
    messagesToday: actualCountByEndpoint.get(e.name) ?? 0,
  }));
  const delivered = allMessages.filter((m) => m.status === 'DELIVERED').length;
  const retrying = allMessages.filter((m) => m.status === 'RETRYING').length;
  const failed = allMessages.filter((m) => m.status === 'FAILED').length;
  const queued = allMessages.filter((m) => m.status === 'QUEUED').length;
  const totalThroughput = allMessages.length;
  const errorRate = allMessages.length > 0 ? Math.round(((failed + retrying) / allMessages.length) * 1000) / 10 : 0;

  return ok(res, {
    endpoints: endpointsSynced,
    hl7Messages,
    fhirResources,
    messages: allMessages,
    summary: {
      activeEndpoints: endpointsSynced.filter((e) => e.isActive).length,
      totalEndpoints: endpointsSynced.length,
      throughputToday: totalThroughput,
      errorRatePct: errorRate,
      delivered,
      retrying,
      failed,
      queued,
    },
  });
});

interopRouter.post('/interop/endpoints', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.name || !b.url) return fail(res, 'Endpoint name and URL are required', 400);
  const created = await prisma.integrationEndpoint.create({
    data: {
      name: String(b.name).trim(),
      protocol: ['HL7_V2', 'FHIR_R4', 'REST'].includes(b.protocol) ? b.protocol : 'FHIR_R4',
      url: String(b.url).trim(),
      isActive: b.isActive !== false,
    },
  });
  await setMeta('iep_meta', created.id, {
    direction: ['INBOUND', 'OUTBOUND', 'BIDIRECTIONAL'].includes(b.direction) ? b.direction : 'BIDIRECTIONAL',
    latencyMs: 65,
    messagesToday: 0,
    errorRatePct: 0,
    lastHeartbeat: new Date().toISOString(),
  });
  await writeAudit(req, 'CREATE', 'IntegrationEndpoint', created.id, null, created);
  return ok(res, created, 201);
});

interopRouter.patch('/interop/endpoints/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const b = req.body ?? {};
  const existing = await prisma.integrationEndpoint.findUnique({ where: { id } });
  if (!existing) return fail(res, 'Endpoint not found', 404);
  const updated = await prisma.integrationEndpoint.update({
    where: { id },
    data: { isActive: b.isActive !== undefined ? Boolean(b.isActive) : !existing.isActive },
  });
  await writeAudit(req, 'UPDATE', 'IntegrationEndpoint', id, existing, updated);
  return ok(res, updated);
});

interopRouter.post('/interop/messages/:protocol/:id/retry', async (req: AuthRequest, res) => {
  const protocol = String(req.params.protocol).toLowerCase();
  const id = String(req.params.id);
  if (protocol.includes('hl7')) {
    const existing = await prisma.hL7Message.findUnique({ where: { id } });
    if (!existing) return fail(res, 'HL7 message not found', 404);
    const prev = (await getMetaMap<MessageMeta>('hl7_meta', [id])).get(id) ?? {};
    await prisma.hL7Message.update({ where: { id }, data: { status: 'PROCESSED' } });
    await setMeta('hl7_meta', id, {
      ...prev,
      queueStatus: 'DELIVERED',
      attempts: (prev.attempts ?? 1) + 1,
      errorMessage: null,
      latencyMs: 48,
    });
    await writeAudit(req, 'UPDATE', 'HL7Message', id, { status: existing.status }, { status: 'DELIVERED' });
    return ok(res, { id, status: 'DELIVERED' });
  }
  const existing = await prisma.fHIRResource.findUnique({ where: { id } });
  if (!existing) return fail(res, 'FHIR message not found', 404);
  const prev = (await getMetaMap<MessageMeta>('fhir_meta', [id])).get(id) ?? {};
  await setMeta('fhir_meta', id, {
    ...prev,
    queueStatus: 'DELIVERED',
    attempts: (prev.attempts ?? 1) + 1,
    errorMessage: null,
    latencyMs: 96,
  });
  await writeAudit(req, 'UPDATE', 'FHIRResource', id, { status: prev.queueStatus }, { status: 'DELIVERED' });
  return ok(res, { id, status: 'DELIVERED' });
});

// ── 2. MASTER PATIENT INDEX (MPI) ────────────────────────────────────────────
interface MpiMeta {
  caseCode?: string;
  matchedFields?: string[];
  reviewedBy?: string;
  reviewedAt?: string;
  decisionNote?: string;
  survivorPatientId?: string;
}

interface MpiAuditEntry {
  id: string;
  caseCode: string;
  action: 'MERGED' | 'DISMISSED';
  survivorCode: string;
  survivorName: string;
  duplicateCode: string;
  duplicateName: string;
  confidencePct: number;
  performedBy: string;
  performedAt: string;
  note: string;
}

function normalizePhoneDigits(p: string | null | undefined): string {
  return String(p ?? '').replace(/\D/g, '');
}

function compareField(a: string | null | undefined, b: string | null | undefined): 'MATCH' | 'PARTIAL' | 'DIFF' {
  const va = String(a ?? '').trim().toLowerCase();
  const vb = String(b ?? '').trim().toLowerCase();
  if (!va && !vb) return 'DIFF';
  if (va === vb) return 'MATCH';
  if (va && vb && (va.includes(vb) || vb.includes(va) || va.slice(0, 4) === vb.slice(0, 4))) return 'PARTIAL';
  return 'DIFF';
}

interopRouter.get('/mpi', async (_req, res) => {
  const [matches, auditTrail] = await Promise.all([
    prisma.mPI_Match.findMany({ orderBy: { confidence: 'desc' }, take: 50 }),
    getSettingJson<MpiAuditEntry[]>('interop:mpi_audit_trail', []),
  ]);

  const patientIds = Array.from(new Set(matches.flatMap((m) => [m.patientAId, m.patientBId])));
  const patients = patientIds.length > 0
    ? await prisma.patient.findMany({
        where: { id: { in: patientIds } },
        select: {
          id: true,
          patientCode: true,
          firstName: true,
          lastName: true,
          dateOfBirth: true,
          gender: true,
          phone: true,
          email: true,
          nationalId: true,
          address: true,
          city: true,
          bloodGroup: true,
          isActive: true,
          mergedIntoId: true,
          createdAt: true,
        },
      })
    : [];
  const patMap = new Map(patients.map((p) => [p.id, p]));
  const metaMap = await getMetaMap<MpiMeta>('mpi_meta', matches.map((m) => m.id));

  const formatPat = (p: (typeof patients)[number] | undefined) =>
    p
      ? {
          id: p.id,
          patientCode: p.patientCode,
          fullName: `${p.firstName} ${p.lastName}`,
          dateOfBirth: p.dateOfBirth.toISOString().slice(0, 10),
          gender: p.gender,
          phone: p.phone,
          email: p.email ?? '—',
          nationalId: p.nationalId ?? 'Not recorded',
          address: [p.address, p.city].filter(Boolean).join(', ') || '—',
          bloodGroup: p.bloodGroup ?? '—',
          isActive: p.isActive,
          mergedIntoId: p.mergedIntoId,
          registeredAt: p.createdAt.toISOString().slice(0, 10),
        }
      : null;

  const candidates = matches
    .map((m, idx) => {
      const a = formatPat(patMap.get(m.patientAId));
      const b = formatPat(patMap.get(m.patientBId));
      if (!a || !b) return null;
      const meta = metaMap.get(m.id) ?? {};
      const confidencePct = Math.round((m.confidence <= 1 ? m.confidence * 100 : m.confidence) * 10) / 10;
      const status = m.status.toUpperCase() === 'REJECTED' ? 'DISMISSED' : m.status.toUpperCase() === 'MERGED' ? 'MERGED' : 'PENDING';

      const fieldComparisons = [
        { field: 'Full Name', valueA: a.fullName, valueB: b.fullName, match: compareField(a.fullName, b.fullName) },
        { field: 'Date of Birth', valueA: a.dateOfBirth, valueB: b.dateOfBirth, match: compareField(a.dateOfBirth, b.dateOfBirth) },
        {
          field: 'Phone',
          valueA: a.phone,
          valueB: b.phone,
          match: normalizePhoneDigits(a.phone).slice(-6) && normalizePhoneDigits(a.phone).slice(-6) === normalizePhoneDigits(b.phone).slice(-6)
            ? 'MATCH'
            : compareField(a.phone, b.phone),
        },
        { field: 'National ID', valueA: a.nationalId, valueB: b.nationalId, match: compareField(a.nationalId, b.nationalId) },
        { field: 'Gender', valueA: a.gender, valueB: b.gender, match: compareField(a.gender, b.gender) },
        { field: 'Address', valueA: a.address, valueB: b.address, match: compareField(a.address, b.address) },
      ];

      return {
        id: m.id,
        caseCode: meta.caseCode ?? `MPI-${String(idx + 1).padStart(3, '0')}`,
        patientA: a,
        patientB: b,
        confidencePct,
        status,
        matchedFields: meta.matchedFields ?? fieldComparisons.filter((f) => f.match !== 'DIFF').map((f) => f.field),
        fieldComparisons,
        reviewedBy: meta.reviewedBy ?? null,
        reviewedAt: meta.reviewedAt ?? null,
        decisionNote: meta.decisionNote ?? null,
        createdAt: m.createdAt.toISOString(),
      };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  return ok(res, {
    candidates,
    auditTrail,
    summary: {
      totalCandidates: candidates.length,
      pending: candidates.filter((c) => c.status === 'PENDING').length,
      highConfidence: candidates.filter((c) => c.status === 'PENDING' && c.confidencePct >= 80).length,
      merged: candidates.filter((c) => c.status === 'MERGED').length,
      dismissed: candidates.filter((c) => c.status === 'DISMISSED').length,
    },
  });
});

interopRouter.post('/mpi/:id/merge', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const { survivorId, note } = req.body ?? {};
  const match = await prisma.mPI_Match.findUnique({ where: { id } });
  if (!match) return fail(res, 'MPI candidate pair not found', 404);
  if (match.status === 'MERGED') return fail(res, 'This candidate pair has already been merged', 409);

  const chosenSurvivor = survivorId === match.patientBId ? match.patientBId : match.patientAId;
  const duplicateId = chosenSurvivor === match.patientAId ? match.patientBId : match.patientAId;

  const [survivor, duplicate] = await Promise.all([
    prisma.patient.findUnique({ where: { id: chosenSurvivor } }),
    prisma.patient.findUnique({ where: { id: duplicateId } }),
  ]);
  if (!survivor || !duplicate) return fail(res, 'One or both patient records could not be found', 404);

  // Non-destructive merge: mark duplicate inactive and link mergedIntoId
  await prisma.$transaction([
    prisma.patient.update({
      where: { id: duplicate.id },
      data: { mergedIntoId: survivor.id, isActive: false },
    }),
    prisma.mPI_Match.update({
      where: { id },
      data: { status: 'MERGED' },
    }),
  ]);

  const prevMeta = (await getMetaMap<MpiMeta>('mpi_meta', [id])).get(id) ?? {};
  const actor = req.user?.email ?? 'mpi-steward@evercare-hms.com';
  const nowIso = new Date().toISOString();
  const caseCode = prevMeta.caseCode ?? `MPI-${id.slice(-3).toUpperCase()}`;
  const decisionNote = String(note || `Merged ${duplicate.patientCode} into surviving master record ${survivor.patientCode} (non-destructive archive).`).trim();

  await setMeta('mpi_meta', id, {
    ...prevMeta,
    caseCode,
    survivorPatientId: survivor.id,
    reviewedBy: actor,
    reviewedAt: nowIso,
    decisionNote,
  });

  const trail = await getSettingJson<MpiAuditEntry[]>('interop:mpi_audit_trail', []);
  const entry: MpiAuditEntry = {
    id: `mrg-${Date.now()}`,
    caseCode,
    action: 'MERGED',
    survivorCode: survivor.patientCode,
    survivorName: `${survivor.firstName} ${survivor.lastName}`,
    duplicateCode: duplicate.patientCode,
    duplicateName: `${duplicate.firstName} ${duplicate.lastName}`,
    confidencePct: Math.round((match.confidence <= 1 ? match.confidence * 100 : match.confidence) * 10) / 10,
    performedBy: actor,
    performedAt: nowIso,
    note: decisionNote,
  };
  await setSettingJson('interop:mpi_audit_trail', [entry, ...trail]);
  await writeAudit(req, 'UPDATE', 'MPI_Match', id, { status: match.status }, { status: 'MERGED', survivor: survivor.patientCode, duplicate: duplicate.patientCode });
  return ok(res, { merged: true, survivorCode: survivor.patientCode, duplicateCode: duplicate.patientCode });
});

interopRouter.post('/mpi/:id/dismiss', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const { note } = req.body ?? {};
  const match = await prisma.mPI_Match.findUnique({ where: { id } });
  if (!match) return fail(res, 'MPI candidate pair not found', 404);
  if (match.status === 'MERGED') return fail(res, 'Merged records cannot be dismissed', 409);

  const [patA, patB] = await Promise.all([
    prisma.patient.findUnique({ where: { id: match.patientAId } }),
    prisma.patient.findUnique({ where: { id: match.patientBId } }),
  ]);

  await prisma.mPI_Match.update({ where: { id }, data: { status: 'REJECTED' } });
  const prevMeta = (await getMetaMap<MpiMeta>('mpi_meta', [id])).get(id) ?? {};
  const actor = req.user?.email ?? 'mpi-steward@evercare-hms.com';
  const nowIso = new Date().toISOString();
  const caseCode = prevMeta.caseCode ?? `MPI-${id.slice(-3).toUpperCase()}`;
  const decisionNote = String(note || 'Verified distinct individuals — match dismissed.').trim();

  await setMeta('mpi_meta', id, {
    ...prevMeta,
    caseCode,
    reviewedBy: actor,
    reviewedAt: nowIso,
    decisionNote,
  });

  const trail = await getSettingJson<MpiAuditEntry[]>('interop:mpi_audit_trail', []);
  const entry: MpiAuditEntry = {
    id: `dis-${Date.now()}`,
    caseCode,
    action: 'DISMISSED',
    survivorCode: patA?.patientCode ?? '—',
    survivorName: patA ? `${patA.firstName} ${patA.lastName}` : 'Record A',
    duplicateCode: patB?.patientCode ?? '—',
    duplicateName: patB ? `${patB.firstName} ${patB.lastName}` : 'Record B',
    confidencePct: Math.round((match.confidence <= 1 ? match.confidence * 100 : match.confidence) * 10) / 10,
    performedBy: actor,
    performedAt: nowIso,
    note: decisionNote,
  };
  await setSettingJson('interop:mpi_audit_trail', [entry, ...trail]);
  await writeAudit(req, 'UPDATE', 'MPI_Match', id, { status: match.status }, { status: 'REJECTED' });
  return ok(res, { dismissed: true });
});

// ── 3. DOCUMENT MANAGEMENT SYSTEM (DMS) ──────────────────────────────────────
type DmsCategory = 'Discharge Summaries' | 'Lab PDFs' | 'Clinical Reports' | 'Consent Scans' | 'Insurance Policies' | 'SOPs' | 'Immunization Records';
type AccessLevel = 'RESTRICTED_PHI' | 'CLINICAL_TEAM' | 'ADMIN_ONLY' | 'PUBLIC_STAFF';

interface DocMeta {
  docCode?: string;
  displayCategory?: DmsCategory;
  accessLevel?: AccessLevel;
  expiresAt?: string;
  retentionYears?: number;
  department?: string;
  fileSizeKb?: number;
  summary?: string;
}

function mapDmsCategory(raw: string, title: string): DmsCategory {
  const s = `${raw} ${title}`.toLowerCase();
  if (s.includes('discharge')) return 'Discharge Summaries';
  if (s.includes('lab') || s.includes('pathology') || s.includes('blood report') || s.includes('cbc')) return 'Lab PDFs';
  if (s.includes('consent')) return 'Consent Scans';
  if (s.includes('insur') || s.includes('tpa') || s.includes('policy') || s.includes('pre-auth')) return 'Insurance Policies';
  if (s.includes('sop') || s.includes('protocol') || s.includes('guideline') || s.includes('manual')) return 'SOPs';
  if (s.includes('clinical_report') || s.includes('ecg') || s.includes('echo') || s.includes('radiology') || s.includes('imaging')) return 'Clinical Reports';
  return 'Immunization Records';
}

function inferAccessLevel(cat: DmsCategory): AccessLevel {
  if (cat === 'SOPs') return 'PUBLIC_STAFF';
  if (cat === 'Insurance Policies') return 'ADMIN_ONLY';
  if (cat === 'Consent Scans' || cat === 'Discharge Summaries') return 'RESTRICTED_PHI';
  return 'CLINICAL_TEAM';
}

interopRouter.get('/dms', async (_req, res) => {
  const [docs, patients] = await Promise.all([
    prisma.document.findMany({
      take: 100,
      orderBy: { createdAt: 'desc' },
      include: {
        patient: { select: { id: true, firstName: true, lastName: true, patientCode: true } },
      },
    }),
    prisma.patient.findMany({
      where: { deletedAt: null },
      take: 40,
      orderBy: { firstName: 'asc' },
      select: { id: true, firstName: true, lastName: true, patientCode: true },
    }),
  ]);
  const metaMap = await getMetaMap<DocMeta>('dms_meta', docs.map((d) => d.id));
  const now = Date.now();

  const documents = docs.map((d, idx) => {
    const m = metaMap.get(d.id) ?? {};
    const category = m.displayCategory ?? mapDmsCategory(d.category, d.title);
    const accessLevel = m.accessLevel ?? inferAccessLevel(category);
    const retentionYears = m.retentionYears ?? (category === 'SOPs' ? 3 : category === 'Insurance Policies' ? 5 : 7);
    const expiresAt = m.expiresAt ?? new Date(d.createdAt.getTime() + retentionYears * 365 * 86400000).toISOString().slice(0, 10);
    const daysToExpiry = Math.ceil((new Date(expiresAt).getTime() - now) / 86400000);
    const retentionTag = d.legalHold
      ? 'LEGAL_HOLD'
      : daysToExpiry < 0
        ? 'EXPIRED'
        : daysToExpiry <= 60
          ? 'EXPIRING_SOON'
          : 'ACTIVE';

    return {
      id: d.id,
      docCode: m.docCode ?? `DOC-${String(docs.length - idx).padStart(4, '0')}`,
      title: d.title,
      category,
      rawCategory: d.category,
      version: d.version,
      versionLabel: `v${d.version}.0`,
      patientId: d.patientId,
      patientName: d.patient ? `${d.patient.firstName} ${d.patient.lastName}` : 'Institutional / All Units',
      patientCode: d.patient?.patientCode ?? null,
      fileUrl: d.fileUrl,
      mimeType: d.mimeType ?? 'application/pdf',
      fileSizeKb: m.fileSizeKb ?? [420, 185, 640, 310, 920][idx % 5],
      legalHold: d.legalHold,
      retentionYears,
      expiresAt,
      daysToExpiry,
      retentionTag,
      accessLevel,
      department: m.department ?? (category === 'SOPs' ? 'Quality & Governance' : category === 'Insurance Policies' ? 'Billing & TPA' : 'Clinical Records'),
      summary: m.summary ?? 'Verified hospital repository document stored with version audit history.',
      uploadedBy: d.uploadedBy ?? 'Medical Records',
      createdAt: d.createdAt.toISOString(),
      updatedAt: d.updatedAt.toISOString(),
    };
  });

  return ok(res, {
    documents,
    patients,
    summary: {
      total: documents.length,
      legalHold: documents.filter((d) => d.legalHold).length,
      expiringSoon: documents.filter((d) => d.retentionTag === 'EXPIRING_SOON').length,
      restrictedPhi: documents.filter((d) => d.accessLevel === 'RESTRICTED_PHI').length,
      sopCount: documents.filter((d) => d.category === 'SOPs').length,
      clinicalCount: documents.filter((d) => ['Discharge Summaries', 'Lab PDFs', 'Clinical Reports', 'Consent Scans'].includes(d.category)).length,
    },
  });
});

interopRouter.post('/dms', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.title || !b.category) return fail(res, 'Document title and category are required', 400);
  const category = b.category as DmsCategory;
  const created = await prisma.document.create({
    data: {
      title: String(b.title).trim(),
      category: String(category).toUpperCase().replace(/[^A-Z0-9]+/g, '_'),
      patientId: b.patientId ? String(b.patientId) : null,
      version: Math.max(1, Number(b.version ?? 1)),
      fileUrl: String(b.fileUrl || `#dms-${Date.now()}`),
      mimeType: String(b.mimeType || 'application/pdf'),
      legalHold: Boolean(b.legalHold),
      uploadedBy: req.user?.email ?? String(b.uploadedBy || 'records@evercare-hms.com'),
    },
  });
  const count = await prisma.document.count();
  await setMeta('dms_meta', created.id, {
    docCode: `DOC-${String(count).padStart(4, '0')}`,
    displayCategory: category,
    accessLevel: ['RESTRICTED_PHI', 'CLINICAL_TEAM', 'ADMIN_ONLY', 'PUBLIC_STAFF'].includes(b.accessLevel)
      ? b.accessLevel
      : inferAccessLevel(category),
    retentionYears: Math.max(1, Number(b.retentionYears ?? 7)),
    expiresAt: b.expiresAt ? String(b.expiresAt).slice(0, 10) : dayOffset(Math.max(1, Number(b.retentionYears ?? 7)) * 365),
    department: b.department ? String(b.department).trim() : 'Clinical Records',
    fileSizeKb: Math.max(10, Number(b.fileSizeKb ?? 320)),
    summary: b.summary ? String(b.summary).trim() : undefined,
  });
  await writeAudit(req, 'CREATE', 'Document', created.id, null, created);
  return ok(res, created, 201);
});

interopRouter.patch('/dms/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const b = req.body ?? {};
  const existing = await prisma.document.findUnique({ where: { id } });
  if (!existing) return fail(res, 'Document not found', 404);
  const updated = await prisma.document.update({
    where: { id },
    data: {
      ...(b.legalHold !== undefined ? { legalHold: Boolean(b.legalHold) } : {}),
      ...(b.fileUrl !== undefined ? { fileUrl: String(b.fileUrl || '#') } : {}),
      ...(b.mimeType !== undefined ? { mimeType: b.mimeType ? String(b.mimeType) : 'application/pdf' } : {}),
      ...(b.bumpVersion ? { version: existing.version + 1 } : {}),
    },
  });
  const prev = (await getMetaMap<DocMeta>('dms_meta', [id])).get(id) ?? {};
  await setMeta('dms_meta', id, {
    ...prev,
    ...(b.accessLevel && ['RESTRICTED_PHI', 'CLINICAL_TEAM', 'ADMIN_ONLY', 'PUBLIC_STAFF'].includes(b.accessLevel)
      ? { accessLevel: b.accessLevel }
      : {}),
    ...(b.expiresAt ? { expiresAt: String(b.expiresAt).slice(0, 10) } : {}),
    ...(b.summary !== undefined ? { summary: String(b.summary).trim() } : {}),
  });
  await writeAudit(req, 'UPDATE', 'Document', id, existing, updated);
  return ok(res, updated);
});
