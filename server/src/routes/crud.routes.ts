import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok, fail } from '../utils/response';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { writeAudit } from '../middleware/audit.middleware';
import { mapPrismaError, normalizeText, sendDuplicate } from '../utils/duplicateCheck';

// Safe allowlist mapping URL resource key -> Prisma delegate name
const MODEL_MAP: Record<string, string> = {
  icuRecords: 'iCURecord',
  ventilatorLogs: 'ventilatorLog',
  nursingCarePlans: 'nursingCarePlan',
  marRecords: 'mARRecord',
  bloodDonors: 'bloodDonor',
  bloodUnits: 'bloodUnit',
  crossmatches: 'crossmatch',
  dialysisSessions: 'dialysisSession',
  chemoProtocols: 'chemoProtocol',
  pregnancyRecords: 'pregnancyRecord',
  antenatalVisits: 'antenatalVisit',
  toothCharts: 'toothChart',
  eyeRecords: 'eyeRecord',
  physioSessions: 'physioSession',
  dietOrders: 'dietOrder',
  endoscopyProcedures: 'endoscopyProcedure',
  cardiologyStudies: 'cardiologyStudy',
  qcSamples: 'qCSample',
  cssdCycles: 'cSSDCycle',
  instrumentSets: 'instrumentSet',
  infectionSurveillance: 'infectionSurveillance',
  biomedicalAssets: 'biomedicalAsset',
  drgCodes: 'dRGCode',
  mortuary: 'mortuary',
  housekeepingTasks: 'housekeepingTask',
  linenInventory: 'linenInventory',
  visitorLogs: 'visitorLog',
  facilityWorkOrders: 'facilityWorkOrder',
  vehicles: 'vehicle',
  cafeteriaMenu: 'cafeteriaMenu',
  parkingSlots: 'parkingSlot',
  budgets: 'budget',
  fixedAssets: 'fixedAsset',
  taxFilings: 'taxFiling',
  payerContracts: 'payerContract',
  qualityIndicators: 'qualityIndicator',
  qualityAudits: 'qualityAudit',
  capas: 'cAPA',
  incidents: 'incident',
  consents: 'consent',
  grievances: 'grievance',
  feedback: 'feedback',
  clinicalAudits: 'clinicalAudit',
  integrationEndpoints: 'integrationEndpoint',
  hl7Messages: 'hL7Message',
  fhirResources: 'fHIRResource',
  mpiMatches: 'mPI_Match',
  documents: 'document',
  deviceFeeds: 'deviceFeed',
  leads: 'lead',
  campaigns: 'campaign',
  referrals: 'referral',
  healthPackages: 'healthPackage',
  recruitments: 'recruitment',
  trainingRecords: 'trainingRecord',
  credentials: 'credential',
  privileges: 'privilege',
  branches: 'branch',
  drDrills: 'disasterRecoveryDrill',
};

const INT_FIELDS = new Set([
  'sofaScore', 'news2Score', 'tidalVolume', 'cycle', 'totalCycles',
  'gravida', 'para', 'gestationWeeks', 'fetalHeartRate', 'toothNumber',
  'parLevel', 'inStock', 'soiled', 'fiscalYear', 'rating', 'npsScore',
  'sampleSize', 'reach', 'vacancies', 'applicants', 'rtoMinutes', 'rpoMinutes',
]);

const FLOAT_FIELDS = new Set([
  'fio2', 'peep', 'ktvValue', 'weightKg', 'iopRight', 'iopLeft',
  'result', 'expected', 'weight', 'price', 'allocated', 'spent',
  'purchaseCost', 'depreciation', 'amount', 'target', 'actual',
  'score', 'compliance', 'confidence',
]);

const BOOL_FIELDS = new Set([
  'indicatorOk', 'isolated', 'available', 'isActive', 'legalHold',
  'verified', 'passed', 'isMain',
]);

const DATE_FIELDS = new Set([
  'dateOfDeath', 'releasedAt', 'nextCalibration', 'expiryDate',
  'lmpDate', 'eddDate', 'lastDonated', 'purchaseDate', 'validFrom',
  'validUntil', 'dueDate', 'closingDate',
]);

function coercePayload(raw: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (['id', 'createdAt', 'updatedAt'].includes(k)) continue;
    if (v === '' || v === undefined) continue;
    if (BOOL_FIELDS.has(k)) out[k] = v === true || v === 'true';
    else if (INT_FIELDS.has(k)) out[k] = Number.parseInt(String(v), 10);
    else if (FLOAT_FIELDS.has(k)) out[k] = Number.parseFloat(String(v));
    else if (DATE_FIELDS.has(k)) out[k] = new Date(String(v));
    else out[k] = v;
  }
  return out;
}

const router = Router();
router.use(authenticate);

function getDelegate(resource: string) {
  const name = MODEL_MAP[resource];
  if (!name) return null;
  return { name, delegate: (prisma as unknown as Record<string, any>)[name] };
}

router.get('/:resource', async (req, res) => {
  const resource = String(req.params.resource);
  const entry = getDelegate(resource);
  if (!entry) return fail(res, `Unknown resource: ${resource}`, 404);
  try {
    const rows: any[] = await entry.delegate.findMany({ take: 100 });
    const pregIds = Array.from(new Set(rows.map((r) => r.pregnancyRecordId).filter(Boolean)));
    const pregMap = new Map<string, string>();
    if (pregIds.length > 0) {
      const pregs = await prisma.pregnancyRecord.findMany({ where: { id: { in: pregIds } }, select: { id: true, patientId: true } });
      pregs.forEach((p) => pregMap.set(p.id, p.patientId));
    }
    const patIds = Array.from(new Set([
      ...rows.map((r) => r.patientId).filter(Boolean),
      ...Array.from(pregMap.values()),
    ]));
    const patMap = new Map<string, any>();
    if (patIds.length > 0) {
      const pats = await prisma.patient.findMany({
        where: { id: { in: patIds } },
        select: { id: true, firstName: true, lastName: true, patientCode: true, gender: true, dateOfBirth: true },
      });
      for (const p of pats) {
        const age = p.dateOfBirth ? Math.max(0, Math.floor((Date.now() - new Date(p.dateOfBirth).getTime()) / (365.25 * 86400000))) : null;
        patMap.set(p.id, {
          patientName: `${p.firstName} ${p.lastName}`,
          patientCode: p.patientCode,
          patientMeta: `${p.patientCode}${age !== null ? ` · ${age}y` : ''}${p.gender ? ` ${p.gender[0]}` : ''}`,
        });
      }
    }
    const unitIds = Array.from(new Set(rows.map((r) => r.unitId).filter(Boolean)));
    const unitMap = new Map<string, string>();
    if (unitIds.length > 0) {
      const units = await prisma.bloodUnit.findMany({ where: { id: { in: unitIds } }, select: { id: true, bagCode: true, bloodGroup: true } });
      units.forEach((u) => unitMap.set(u.id, `${u.bagCode} (${u.bloodGroup})`));
    }
    const enriched = rows.map((r) => {
      const out = { ...r };
      if (typeof out.fio2 === 'number') out.fio2 = Math.round(out.fio2 * 100) / 100;
      const pid = out.patientId ?? (out.pregnancyRecordId ? pregMap.get(out.pregnancyRecordId) : null);
      if (pid && patMap.has(pid)) {
        Object.assign(out, patMap.get(pid));
      }
      if (out.unitId && unitMap.has(out.unitId)) out.unitLabel = unitMap.get(out.unitId);
      return out;
    });
    return ok(res, enriched);
  } catch (err) {
    return fail(res, err instanceof Error ? err.message : 'Failed to list records', 400);
  }
});

router.post('/:resource', async (req: AuthRequest, res) => {
  const resource = String(req.params.resource);
  const entry = getDelegate(resource);
  if (!entry) return fail(res, `Unknown resource: ${resource}`, 404);
  try {
    const data = coercePayload(req.body ?? {});

    // Natural-key duplicate guards for generic CRUD resources
    if (resource === 'visitorLogs' && data.badgeNumber) {
      const activeVisitors = await prisma.visitorLog.findMany({ where: { checkOut: null } });
      const dupV = activeVisitors.find((v) => normalizeText(v.badgeNumber) === normalizeText(String(data.badgeNumber)));
      if (dupV) {
        return sendDuplicate(
          res,
          `Visitor pass/badge "${dupV.badgeNumber}" is currently checked in for ${dupV.visitorName}. Check out the active pass first.`,
          { entity: 'VisitorLog', field: 'badgeNumber', existingId: dupV.id, existingCode: dupV.badgeNumber, existingLabel: dupV.visitorName, matchReasons: ['Active Visitor Badge'] },
        );
      }
    }
    if (resource === 'vehicles' && data.plateNumber) {
      const vehicles = await prisma.vehicle.findMany({ select: { id: true, plateNumber: true, type: true } });
      const dupVeh = vehicles.find((v) => normalizeText(v.plateNumber) === normalizeText(String(data.plateNumber)));
      if (dupVeh) {
        return sendDuplicate(res, `Vehicle plate "${dupVeh.plateNumber}" is already registered.`, {
          entity: 'Vehicle', field: 'plateNumber', existingId: dupVeh.id, existingCode: dupVeh.plateNumber, existingLabel: dupVeh.type, matchReasons: ['Plate Number'],
        });
      }
    }
    if (resource === 'parkingSlots' && data.slotCode) {
      const slots = await prisma.parkingSlot.findMany({ select: { id: true, slotCode: true, zone: true } });
      const dupSlot = slots.find((s) => normalizeText(s.slotCode) === normalizeText(String(data.slotCode)));
      if (dupSlot) {
        return sendDuplicate(res, `Parking slot "${dupSlot.slotCode}" already exists in ${dupSlot.zone}.`, {
          entity: 'ParkingSlot', field: 'slotCode', existingId: dupSlot.id, existingCode: dupSlot.slotCode, existingLabel: dupSlot.zone, matchReasons: ['Slot Code'],
        });
      }
    }

    const created = await entry.delegate.create({ data });
    await writeAudit(req, 'CREATE', entry.name, created.id, null, created);
    return ok(res, created, 201);
  } catch (err) {
    const mapped = mapPrismaError(err, entry.name);
    if (mapped) return mapped.isDuplicate ? sendDuplicate(res, mapped.message) : fail(res, mapped.message, mapped.status);
    return fail(res, err instanceof Error ? err.message : 'Failed to create record', 400);
  }
});

router.patch('/:resource/:id', async (req: AuthRequest, res) => {
  const entry = getDelegate(String(req.params.resource));
  if (!entry) return fail(res, `Unknown resource: ${String(req.params.resource)}`, 404);
  try {
    const data = coercePayload(req.body ?? {});
    const before = await entry.delegate.findUnique({ where: { id: String(req.params.id) } });
    if (!before) return fail(res, 'Record not found', 404);
    const updated = await entry.delegate.update({ where: { id: String(req.params.id) }, data });
    await writeAudit(req, 'UPDATE', entry.name, updated.id, before, updated);
    return ok(res, updated);
  } catch (err) {
    const mapped = mapPrismaError(err, entry.name);
    if (mapped) return mapped.isDuplicate ? sendDuplicate(res, mapped.message) : fail(res, mapped.message, mapped.status);
    return fail(res, err instanceof Error ? err.message : 'Failed to update record', 400);
  }
});

router.delete('/:resource/:id', async (req: AuthRequest, res) => {
  const entry = getDelegate(String(req.params.resource));
  if (!entry) return fail(res, `Unknown resource: ${String(req.params.resource)}`, 404);
  try {
    const before = await entry.delegate.findUnique({ where: { id: String(req.params.id) } });
    if (!before) return fail(res, 'Record not found', 404);
    await entry.delegate.delete({ where: { id: String(req.params.id) } });
    await writeAudit(req, 'DELETE', entry.name, String(req.params.id), before, null);
    return ok(res, { deleted: true });
  } catch (err) {
    const mapped = mapPrismaError(err, entry.name);
    if (mapped) return fail(res, mapped.message, mapped.status);
    return fail(res, err instanceof Error ? err.message : 'Failed to delete record', 400);
  }
});

export default router;
