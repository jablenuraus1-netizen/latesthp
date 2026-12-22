import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok, fail } from '../utils/response';
import { AuthRequest } from '../middleware/auth.middleware';
import { writeAudit } from '../middleware/audit.middleware';
import { mapPrismaError, normalizeText, sendDuplicate } from '../utils/duplicateCheck';

export const supportOpsRouter = Router();

// ── Shared Setting Metadata Helpers ──────────────────────────────────────────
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
    create: { key, value: JSON.stringify(value), group: 'SUPPORT_OPS' },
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

const dayOff = (d: number) => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);

// ── 55. FACILITY MAINTENANCE ─────────────────────────────────────────────────
type FacCategory = 'HVAC' | 'Electrical' | 'Plumbing' | 'Medical Gas' | 'Elevators' | 'Fire Safety';
type FacPriority = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
type FacStatus = 'OPEN' | 'IN_PROGRESS' | 'RESOLVED';

interface FacilityMeta {
  code?: string;
  location?: string;
  assignedTech?: string;
  slaHours?: number;
  downtimeHours?: number;
  dueAt?: string;
  notes?: string;
  photoUrl?: string | null;
}

interface PmScheduleItem {
  id: string;
  asset: string;
  category: FacCategory;
  location: string;
  frequency: 'Weekly' | 'Monthly' | 'Quarterly' | 'Semi-Annual';
  technician: string;
  nextDue: string;
  lastDone: string;
  status: 'SCHEDULED' | 'DUE_SOON' | 'COMPLETED';
}

const DEFAULT_PM_SCHEDULE: PmScheduleItem[] = [
  { id: 'pm-1', asset: 'Medical Oxygen Manifold & Vacuum Plant', category: 'Medical Gas', location: 'Plant Room B1', frequency: 'Weekly', technician: 'Eng. Rafiqul Islam', nextDue: dayOff(2), lastDone: dayOff(-5), status: 'DUE_SOON' },
  { id: 'pm-2', asset: 'ICU Chiller Unit #1 & #2 Air Handlers', category: 'HVAC', location: 'Roof Deck North', frequency: 'Monthly', technician: 'Eng. Sohel Rana', nextDue: dayOff(9), lastDone: dayOff(-21), status: 'SCHEDULED' },
  { id: 'pm-3', asset: 'Standby Diesel Generator (1250 kVA)', category: 'Electrical', location: 'Substation East', frequency: 'Monthly', technician: 'Tech. Mizanur Rahman', nextDue: dayOff(5), lastDone: dayOff(-25), status: 'DUE_SOON' },
  { id: 'pm-4', asset: 'Patient Bed Elevators A–D', category: 'Elevators', location: 'Central Tower', frequency: 'Quarterly', technician: 'Otis Service Team', nextDue: dayOff(18), lastDone: dayOff(-72), status: 'SCHEDULED' },
  { id: 'pm-5', asset: 'RO Water & Hot Water Booster Pumps', category: 'Plumbing', location: 'Utility Block', frequency: 'Monthly', technician: 'Tech. Kabir Hossain', nextDue: dayOff(-1), lastDone: dayOff(-31), status: 'DUE_SOON' },
  { id: 'pm-6', asset: 'Fire Hydrant & Sprinkler Pressure Test', category: 'Fire Safety', location: 'All Floors', frequency: 'Quarterly', technician: 'Safety Officer Nabil', nextDue: dayOff(26), lastDone: dayOff(-64), status: 'COMPLETED' },
];

function normFacCategory(raw: string): FacCategory {
  const c = raw.toLowerCase();
  if (c.includes('hvac') || c.includes('chill') || c.includes('air')) return 'HVAC';
  if (c.includes('elec') || c.includes('power') || c.includes('gen')) return 'Electrical';
  if (c.includes('plumb') || c.includes('water') || c.includes('pipe')) return 'Plumbing';
  if (c.includes('gas') || c.includes('oxygen') || c.includes('vacuum')) return 'Medical Gas';
  if (c.includes('elev') || c.includes('lift')) return 'Elevators';
  return 'Fire Safety';
}

function normFacPriority(raw: string): FacPriority {
  const p = raw.toUpperCase();
  if (p === 'CRITICAL') return 'CRITICAL';
  if (p === 'HIGH') return 'HIGH';
  if (p === 'LOW') return 'LOW';
  return 'MEDIUM';
}

function facSlaHours(p: FacPriority): number {
  if (p === 'CRITICAL') return 2;
  if (p === 'HIGH') return 6;
  if (p === 'MEDIUM') return 24;
  return 48;
}

supportOpsRouter.get('/facility', async (_req, res) => {
  const [rows, pmSchedule] = await Promise.all([
    prisma.facilityWorkOrder.findMany({ orderBy: { createdAt: 'desc' }, take: 80 }),
    getSettingJson<PmScheduleItem[]>('ops:facility_pm', DEFAULT_PM_SCHEDULE),
  ]);
  const metaMap = await getMetaMap<FacilityMeta>('fac_meta', rows.map((r) => r.id));
  const now = Date.now();

  const workOrders = rows.map((r, idx) => {
    const m = metaMap.get(r.id) ?? {};
    const category = normFacCategory(r.category);
    const priority = normFacPriority(r.priority);
    const slaHours = m.slaHours ?? facSlaHours(priority);
    const dueMs = m.dueAt ? new Date(m.dueAt).getTime() : r.createdAt.getTime() + slaHours * 3600000;
    const rawStatus = r.status.toUpperCase();
    const status: FacStatus = rawStatus === 'CLOSED' || rawStatus === 'RESOLVED' || rawStatus === 'COMPLETED'
      ? 'RESOLVED'
      : rawStatus === 'IN_PROGRESS'
        ? 'IN_PROGRESS'
        : 'OPEN';
    const hrsLeft = Math.round(((dueMs - now) / 3600000) * 10) / 10;
    const slaBreached = status !== 'RESOLVED' && hrsLeft < 0;

    return {
      id: r.id,
      code: m.code ?? `WO-${String(rows.length - idx).padStart(3, '0')}`,
      title: r.title,
      category,
      priority,
      status,
      location: m.location ?? 'Main Building',
      assignedTech: m.assignedTech ?? 'Unassigned',
      slaHours,
      slaHoursRemaining: hrsLeft,
      slaBreached,
      downtimeHours: m.downtimeHours ?? (priority === 'CRITICAL' ? 2.5 : priority === 'HIGH' ? 1.0 : 0),
      notes: m.notes ?? null,
      photoUrl: m.photoUrl ?? null,
      createdAt: r.createdAt.toISOString(),
    };
  });

  return ok(res, {
    workOrders,
    pmSchedule,
    summary: {
      total: workOrders.length,
      open: workOrders.filter((w) => w.status === 'OPEN').length,
      inProgress: workOrders.filter((w) => w.status === 'IN_PROGRESS').length,
      resolved: workOrders.filter((w) => w.status === 'RESOLVED').length,
      critical: workOrders.filter((w) => w.priority === 'CRITICAL' && w.status !== 'RESOLVED').length,
      slaBreached: workOrders.filter((w) => w.slaBreached).length,
      totalDowntimeHours: Math.round(workOrders.reduce((s, w) => s + w.downtimeHours, 0) * 10) / 10,
      pmDueSoon: pmSchedule.filter((p) => p.status === 'DUE_SOON').length,
    },
  });
});

supportOpsRouter.post('/facility', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.title) return fail(res, 'Work order title is required', 400);
  const category = normFacCategory(String(b.category || 'HVAC'));
  const priority = normFacPriority(String(b.priority || 'MEDIUM'));
  const slaHours = facSlaHours(priority);
  const created = await prisma.facilityWorkOrder.create({
    data: {
      title: String(b.title).trim(),
      category,
      priority,
      status: ['OPEN', 'IN_PROGRESS', 'RESOLVED'].includes(b.status) ? b.status : 'OPEN',
    },
  });
  const count = await prisma.facilityWorkOrder.count();
  await setMeta('fac_meta', created.id, {
    code: `WO-${String(count).padStart(3, '0')}`,
    location: String(b.location || 'Main Tower').trim(),
    assignedTech: String(b.assignedTech || 'Facility Duty Engineer').trim(),
    slaHours,
    downtimeHours: Number(b.downtimeHours ?? 0),
    dueAt: new Date(Date.now() + slaHours * 3600000).toISOString(),
    notes: b.notes ? String(b.notes).trim() : undefined,
    photoUrl: b.photoUrl ? String(b.photoUrl).trim() : null,
  });
  await writeAudit(req, 'CREATE', 'FacilityWorkOrder', created.id, null, created);
  return ok(res, created, 201);
});

supportOpsRouter.patch('/facility/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const b = req.body ?? {};
  const existing = await prisma.facilityWorkOrder.findUnique({ where: { id } });
  if (!existing) return fail(res, 'Work order not found', 404);
  const updated = await prisma.facilityWorkOrder.update({
    where: { id },
    data: {
      ...(b.status ? { status: String(b.status).toUpperCase() } : {}),
      ...(b.priority ? { priority: normFacPriority(String(b.priority)) } : {}),
      ...(b.category ? { category: normFacCategory(String(b.category)) } : {}),
    },
  });
  const prev = (await getMetaMap<FacilityMeta>('fac_meta', [id])).get(id) ?? {};
  await setMeta('fac_meta', id, {
    ...prev,
    ...(b.assignedTech !== undefined ? { assignedTech: String(b.assignedTech).trim() } : {}),
    ...(b.location !== undefined ? { location: String(b.location).trim() } : {}),
    ...(b.downtimeHours !== undefined ? { downtimeHours: Number(b.downtimeHours) } : {}),
    ...(b.notes !== undefined ? { notes: String(b.notes).trim() } : {}),
    ...(b.photoUrl !== undefined ? { photoUrl: b.photoUrl ? String(b.photoUrl).trim() : null } : {}),
  });
  await writeAudit(req, 'UPDATE', 'FacilityWorkOrder', id, existing, updated);
  return ok(res, updated);
});

supportOpsRouter.patch('/facility/pm/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const list = await getSettingJson<PmScheduleItem[]>('ops:facility_pm', DEFAULT_PM_SCHEDULE);
  const idx = list.findIndex((p) => p.id === id);
  if (idx === -1) return fail(res, 'PM schedule item not found', 404);
  const nextStatus = req.body?.status ?? 'COMPLETED';
  list[idx] = {
    ...list[idx],
    status: nextStatus,
    ...(nextStatus === 'COMPLETED' ? { lastDone: new Date().toISOString().slice(0, 10) } : {}),
  };
  await setSettingJson('ops:facility_pm', list);
  return ok(res, list[idx]);
});

// ── 56. TRANSPORT & FLEET (Non-Ambulance) ────────────────────────────────────
interface VehicleMeta {
  unitCode?: string;
  fuelLevelPct?: number;
  odometerKm?: number;
  nextServiceDueKm?: number;
  nextServiceDate?: string;
  assignedRoute?: string;
  capacity?: string;
  notes?: string;
}

interface TripLogItem {
  id: string;
  plateNumber: string;
  vehicleType: string;
  driverName: string;
  purpose: string;
  origin: string;
  destination: string;
  departureAt: string;
  distanceKm: number;
  status: 'IN_TRANSIT' | 'COMPLETED' | 'SCHEDULED';
}

interface FuelMaintItem {
  id: string;
  plateNumber: string;
  entryType: 'FUEL' | 'MAINTENANCE';
  date: string;
  liters?: number;
  cost: number;
  odometerKm: number;
  note: string;
}

const DEFAULT_TRIPS: TripLogItem[] = [
  { id: 'trp-1', plateNumber: 'DHA-FLT-202', vehicleType: 'Supply Van', driverName: 'Rubel Mia', purpose: 'Lab Specimen & Reagent Shuttle', origin: 'Central Lab', destination: 'Diagnostic Annex B', departureAt: new Date(Date.now() - 2 * 3600000).toISOString(), distanceKm: 18, status: 'IN_TRANSIT' },
  { id: 'trp-2', plateNumber: 'DHA-FLT-201', vehicleType: 'Staff Shuttle', driverName: 'Anwar Hossain', purpose: 'Morning Shift Staff Pickup', origin: 'Uttara Hub', destination: 'Main Campus Gate 2', departureAt: new Date(Date.now() - 5 * 3600000).toISOString(), distanceKm: 24, status: 'COMPLETED' },
  { id: 'trp-3', plateNumber: 'DHA-FLT-204', vehicleType: 'Mobile Clinic', driverName: 'Kamal Uddin', purpose: 'Community Diabetes Screening Camp', origin: 'Main Campus', destination: 'Gazipur Outreach Center', departureAt: new Date(Date.now() + 4 * 3600000).toISOString(), distanceKm: 52, status: 'SCHEDULED' },
];

const DEFAULT_FUEL_MAINT: FuelMaintItem[] = [
  { id: 'fm-1', plateNumber: 'DHA-FLT-201', entryType: 'FUEL', date: dayOff(-1), liters: 42, cost: 48.5, odometerKm: 48210, note: 'Full diesel refill' },
  { id: 'fm-2', plateNumber: 'DHA-FLT-202', entryType: 'MAINTENANCE', date: dayOff(-4), cost: 165.0, odometerKm: 61880, note: 'Brake pad replacement & cold-box gasket check' },
  { id: 'fm-3', plateNumber: 'DHA-FLT-204', entryType: 'FUEL', date: dayOff(-2), liters: 55, cost: 63.0, odometerKm: 29450, note: 'Pre-outreach top-up' },
];

supportOpsRouter.get('/transport', async (_req, res) => {
  const [rows, trips, fuelLogs] = await Promise.all([
    prisma.vehicle.findMany({ orderBy: { plateNumber: 'asc' }, take: 50 }),
    getSettingJson<TripLogItem[]>('ops:fleet_trips', DEFAULT_TRIPS),
    getSettingJson<FuelMaintItem[]>('ops:fleet_fuel_logs', DEFAULT_FUEL_MAINT),
  ]);
  const metaMap = await getMetaMap<VehicleMeta>('veh_meta', rows.map((r) => r.id));

  const vehicles = rows.map((v, idx) => {
    const m = metaMap.get(v.id) ?? {};
    const odometerKm = m.odometerKm ?? 32000 + idx * 11400;
    const nextServiceDueKm = m.nextServiceDueKm ?? Math.ceil((odometerKm + 2200) / 5000) * 5000;
    const nextServiceDate = m.nextServiceDate ?? dayOff(idx === 2 ? 4 : 28);
    const daysToService = Math.ceil((new Date(nextServiceDate).getTime() - Date.now()) / 86400000);
    const serviceAlert = daysToService <= 7 || nextServiceDueKm - odometerKm <= 800 || v.status === 'MAINTENANCE';

    return {
      id: v.id,
      unitCode: m.unitCode ?? `FLT-${String(idx + 1).padStart(2, '0')}`,
      plateNumber: v.plateNumber,
      type: v.type,
      driverName: v.driverName ?? 'Unassigned',
      status: v.status,
      fuelLevelPct: m.fuelLevelPct ?? [82, 54, 68, 35, 91][idx % 5],
      odometerKm,
      nextServiceDueKm,
      nextServiceDate,
      daysToService,
      serviceAlert,
      assignedRoute: m.assignedRoute ?? (v.type.toLowerCase().includes('shuttle') ? 'Staff Loop A' : 'Campus Logistics'),
      capacity: m.capacity ?? (v.type.toLowerCase().includes('shuttle') ? '18 Passengers' : v.type.toLowerCase().includes('clinic') ? '4 Exam Bays' : '1.5 Ton Cargo'),
    };
  });

  const totalFuelCost = Math.round(fuelLogs.filter((f) => f.entryType === 'FUEL').reduce((s, f) => s + f.cost, 0) * 100) / 100;
  const totalMaintCost = Math.round(fuelLogs.filter((f) => f.entryType === 'MAINTENANCE').reduce((s, f) => s + f.cost, 0) * 100) / 100;

  return ok(res, {
    vehicles,
    trips,
    fuelLogs,
    summary: {
      total: vehicles.length,
      available: vehicles.filter((v) => v.status === 'AVAILABLE').length,
      inUse: vehicles.filter((v) => v.status === 'IN_USE').length,
      maintenance: vehicles.filter((v) => v.status === 'MAINTENANCE').length,
      serviceAlerts: vehicles.filter((v) => v.serviceAlert).length,
      activeTrips: trips.filter((t) => t.status === 'IN_TRANSIT').length,
      totalFuelCost,
      totalMaintCost,
    },
  });
});

supportOpsRouter.post('/transport', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.plateNumber || !b.type) return fail(res, 'Plate number and vehicle type are required', 400);
  const created = await prisma.vehicle.create({
    data: {
      plateNumber: String(b.plateNumber).trim().toUpperCase(),
      type: String(b.type).trim(),
      driverName: b.driverName ? String(b.driverName).trim() : null,
      status: ['AVAILABLE', 'IN_USE', 'MAINTENANCE'].includes(b.status) ? b.status : 'AVAILABLE',
    },
  });
  await setMeta('veh_meta', created.id, {
    fuelLevelPct: Number(b.fuelLevelPct ?? 100),
    odometerKm: Number(b.odometerKm ?? 0),
    nextServiceDate: b.nextServiceDate || dayOff(90),
    assignedRoute: b.assignedRoute || 'Campus Logistics',
    capacity: b.capacity || 'Standard',
  });
  await writeAudit(req, 'CREATE', 'Vehicle', created.id, null, created);
  return ok(res, created, 201);
});

supportOpsRouter.patch('/transport/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const b = req.body ?? {};
  const existing = await prisma.vehicle.findUnique({ where: { id } });
  if (!existing) return fail(res, 'Vehicle not found', 404);
  const updated = await prisma.vehicle.update({
    where: { id },
    data: {
      ...(b.status ? { status: String(b.status).toUpperCase() } : {}),
      ...(b.driverName !== undefined ? { driverName: b.driverName ? String(b.driverName).trim() : null } : {}),
    },
  });
  const prev = (await getMetaMap<VehicleMeta>('veh_meta', [id])).get(id) ?? {};
  await setMeta('veh_meta', id, {
    ...prev,
    ...(b.fuelLevelPct !== undefined ? { fuelLevelPct: Number(b.fuelLevelPct) } : {}),
    ...(b.assignedRoute !== undefined ? { assignedRoute: String(b.assignedRoute) } : {}),
    ...(b.nextServiceDate !== undefined ? { nextServiceDate: String(b.nextServiceDate) } : {}),
  });
  await writeAudit(req, 'UPDATE', 'Vehicle', id, existing, updated);
  return ok(res, updated);
});

supportOpsRouter.post('/transport/trips', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.plateNumber || !b.purpose || !b.destination) return fail(res, 'Vehicle, purpose, and destination are required', 400);
  const trips = await getSettingJson<TripLogItem[]>('ops:fleet_trips', DEFAULT_TRIPS);
  const trip: TripLogItem = {
    id: `trp-${Date.now()}`,
    plateNumber: String(b.plateNumber).trim().toUpperCase(),
    vehicleType: String(b.vehicleType || 'Supply Van'),
    driverName: String(b.driverName || 'Duty Driver').trim(),
    purpose: String(b.purpose).trim(),
    origin: String(b.origin || 'Main Campus').trim(),
    destination: String(b.destination).trim(),
    departureAt: new Date().toISOString(),
    distanceKm: Number(b.distanceKm ?? 12),
    status: ['IN_TRANSIT', 'COMPLETED', 'SCHEDULED'].includes(b.status) ? b.status : 'IN_TRANSIT',
  };
  await setSettingJson('ops:fleet_trips', [trip, ...trips].slice(0, 50));
  return ok(res, trip, 201);
});

supportOpsRouter.patch('/transport/trips/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const trips = await getSettingJson<TripLogItem[]>('ops:fleet_trips', DEFAULT_TRIPS);
  const idx = trips.findIndex((t) => t.id === id);
  if (idx === -1) return fail(res, 'Trip not found', 404);
  trips[idx] = { ...trips[idx], status: req.body?.status ?? 'COMPLETED' };
  await setSettingJson('ops:fleet_trips', trips);
  return ok(res, trips[idx]);
});

supportOpsRouter.post('/transport/logs', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.plateNumber || !b.cost) return fail(res, 'Vehicle and cost are required', 400);
  const logs = await getSettingJson<FuelMaintItem[]>('ops:fleet_fuel_logs', DEFAULT_FUEL_MAINT);
  const entry: FuelMaintItem = {
    id: `fm-${Date.now()}`,
    plateNumber: String(b.plateNumber).trim().toUpperCase(),
    entryType: b.entryType === 'MAINTENANCE' ? 'MAINTENANCE' : 'FUEL',
    date: b.date ? String(b.date).slice(0, 10) : new Date().toISOString().slice(0, 10),
    liters: b.liters ? Number(b.liters) : undefined,
    cost: Number(b.cost),
    odometerKm: Number(b.odometerKm ?? 0),
    note: String(b.note || '').trim(),
  };
  await setSettingJson('ops:fleet_fuel_logs', [entry, ...logs].slice(0, 60));
  return ok(res, entry, 201);
});

// ── 57. CAFETERIA & PATIENT DIETARY ──────────────────────────────────────────
type DietTag = 'Regular' | 'Diabetic' | 'Low-Sodium' | 'Soft';

interface CafeteriaMeta {
  dietType?: DietTag;
  calories?: number;
  sodiumMg?: number;
  carbsG?: number;
  allergens?: string;
  mealSlot?: 'Breakfast' | 'Lunch' | 'Dinner' | 'All Day';
  soldToday?: number;
}

interface PrepBatch {
  id: string;
  batchCode: string;
  dietType: DietTag;
  mealSlot: 'Breakfast' | 'Lunch' | 'Dinner';
  trays: number;
  wardTarget: string;
  status: 'QUEUED' | 'COOKING' | 'QUALITY_CHECK' | 'DISPATCHED';
  tempC: number;
  updatedAt: string;
}

interface TempLogItem {
  id: string;
  station: string;
  zone: 'Cold Storage' | 'Hot Holding' | 'Blast Chiller' | 'Serving Line';
  tempC: number;
  safeRange: string;
  status: 'SAFE' | 'ALERT';
  checkedBy: string;
  checkedAt: string;
}

const DEFAULT_BATCHES: PrepBatch[] = [
  { id: 'bat-1', batchCode: 'LN-REG-01', dietType: 'Regular', mealSlot: 'Lunch', trays: 48, wardTarget: 'General Wards A & B', status: 'DISPATCHED', tempC: 68.4, updatedAt: new Date(Date.now() - 40 * 60000).toISOString() },
  { id: 'bat-2', batchCode: 'LN-DM-02', dietType: 'Diabetic', mealSlot: 'Lunch', trays: 22, wardTarget: 'Internal Medicine & Cardio', status: 'QUALITY_CHECK', tempC: 66.1, updatedAt: new Date(Date.now() - 18 * 60000).toISOString() },
  { id: 'bat-3', batchCode: 'LN-LS-03', dietType: 'Low-Sodium', mealSlot: 'Lunch', trays: 19, wardTarget: 'Cardiology & Renal Unit', status: 'COOKING', tempC: 72.0, updatedAt: new Date(Date.now() - 10 * 60000).toISOString() },
  { id: 'bat-4', batchCode: 'LN-SFT-04', dietType: 'Soft', mealSlot: 'Lunch', trays: 14, wardTarget: 'Post-Op Surgical & Elderly', status: 'QUEUED', tempC: 24.0, updatedAt: new Date().toISOString() },
];

const DEFAULT_TEMP_LOGS: TempLogItem[] = [
  { id: 'tmp-1', station: 'Walk-in Cold Room #1', zone: 'Cold Storage', tempC: 3.1, safeRange: '0–4°C', status: 'SAFE', checkedBy: 'Chef Mahmud', checkedAt: new Date(Date.now() - 45 * 60000).toISOString() },
  { id: 'tmp-2', station: 'Bain-Marie Hot Line A', zone: 'Hot Holding', tempC: 67.5, safeRange: '≥ 63°C', status: 'SAFE', checkedBy: 'Supervisor Rina', checkedAt: new Date(Date.now() - 25 * 60000).toISOString() },
  { id: 'tmp-3', station: 'Dairy & Prep Chiller #2', zone: 'Cold Storage', tempC: 5.4, safeRange: '0–4°C', status: 'ALERT', checkedBy: 'Chef Mahmud', checkedAt: new Date(Date.now() - 15 * 60000).toISOString() },
  { id: 'tmp-4', station: 'Tray Dispatch Cart #3', zone: 'Serving Line', tempC: 64.2, safeRange: '≥ 60°C', status: 'SAFE', checkedBy: 'Food Safety Lead', checkedAt: new Date(Date.now() - 10 * 60000).toISOString() },
];

function inferDietTag(name: string): DietTag {
  const n = name.toLowerCase();
  if (n.includes('diabet') || n.includes('low-gi') || n.includes('oats')) return 'Diabetic';
  if (n.includes('sodium') || n.includes('dash') || n.includes('salt')) return 'Low-Sodium';
  if (n.includes('soft') || n.includes('khichuri') || n.includes('soup') || n.includes('puree')) return 'Soft';
  return 'Regular';
}

supportOpsRouter.get('/cafeteria', async (_req, res) => {
  const [rows, dietOrders, batches, tempLogs] = await Promise.all([
    prisma.cafeteriaMenu.findMany({ orderBy: { category: 'asc' }, take: 60 }),
    prisma.dietOrder.findMany({ take: 25, orderBy: { createdAt: 'desc' } }),
    getSettingJson<PrepBatch[]>('ops:cafeteria_batches', DEFAULT_BATCHES),
    getSettingJson<TempLogItem[]>('ops:cafeteria_temps', DEFAULT_TEMP_LOGS),
  ]);
  const metaMap = await getMetaMap<CafeteriaMeta>('cafe_meta', rows.map((r) => r.id));

  const patientIds = Array.from(new Set(dietOrders.map((d) => d.patientId)));
  const patients = patientIds.length > 0
    ? await prisma.patient.findMany({ where: { id: { in: patientIds } }, select: { id: true, firstName: true, lastName: true, patientCode: true } })
    : [];
  const patMap = new Map(patients.map((p) => [p.id, p]));

  const menu = rows.map((r, idx) => {
    const m = metaMap.get(r.id) ?? {};
    const dietType = m.dietType ?? inferDietTag(r.name);
    const soldToday = m.soldToday ?? [32, 27, 19, 14, 24, 18][idx % 6];
    return {
      id: r.id,
      name: r.name,
      category: r.category,
      price: r.price,
      available: r.available,
      dietType,
      calories: m.calories ?? (dietType === 'Diabetic' ? 320 : dietType === 'Soft' ? 280 : 480),
      sodiumMg: m.sodiumMg ?? (dietType === 'Low-Sodium' ? 240 : 580),
      carbsG: m.carbsG ?? (dietType === 'Diabetic' ? 32 : 54),
      allergens: m.allergens ?? 'None declared',
      mealSlot: m.mealSlot ?? 'Lunch',
      soldToday,
      revenueToday: Math.round(soldToday * r.price * 100) / 100,
    };
  });

  const npoPatients = dietOrders
    .filter((d) => d.dietType.toUpperCase().includes('NPO'))
    .map((d) => {
      const p = patMap.get(d.patientId);
      return {
        id: d.id,
        patientName: p ? `${p.firstName} ${p.lastName}` : 'Admitted Patient',
        patientCode: p?.patientCode ?? '—',
        dietType: d.dietType,
        notes: d.notes ?? 'Hold all oral food & fluids until cleared by physician.',
        createdAt: d.createdAt.toISOString(),
      };
    });

  const totalPosRevenue = Math.round(menu.reduce((s, m) => s + m.revenueToday, 0) * 100) / 100;
  const staffOrdersCount = menu.reduce((s, m) => s + m.soldToday, 0);

  return ok(res, {
    menu,
    batches,
    tempLogs,
    npoChecks: npoPatients,
    summary: {
      menuItems: menu.length,
      availableItems: menu.filter((m) => m.available).length,
      totalPosRevenue,
      staffOrdersCount,
      avgTicket: staffOrdersCount > 0 ? Math.round((totalPosRevenue / staffOrdersCount) * 100) / 100 : 0,
      patientTrays: batches.reduce((s, b) => s + b.trays, 0),
      npoFlagged: npoPatients.length,
      tempAlerts: tempLogs.filter((t) => t.status === 'ALERT').length,
    },
  });
});

supportOpsRouter.post('/cafeteria', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.name || b.price === undefined) return fail(res, 'Menu item name and price are required', 400);
  const created = await prisma.cafeteriaMenu.create({
    data: {
      name: String(b.name).trim(),
      category: String(b.category || 'Patient Meal').trim(),
      price: Number(b.price),
      available: b.available !== false,
    },
  });
  await setMeta('cafe_meta', created.id, {
    dietType: b.dietType || 'Regular',
    calories: Number(b.calories ?? 400),
    sodiumMg: Number(b.sodiumMg ?? 400),
    carbsG: Number(b.carbsG ?? 45),
    allergens: b.allergens || 'None declared',
    mealSlot: b.mealSlot || 'Lunch',
    soldToday: 0,
  });
  await writeAudit(req, 'CREATE', 'CafeteriaMenu', created.id, null, created);
  return ok(res, created, 201);
});

supportOpsRouter.patch('/cafeteria/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const b = req.body ?? {};
  const updated = await prisma.cafeteriaMenu.update({
    where: { id },
    data: {
      ...(b.available !== undefined ? { available: Boolean(b.available) } : {}),
      ...(b.price !== undefined ? { price: Number(b.price) } : {}),
    },
  });
  return ok(res, updated);
});

supportOpsRouter.patch('/cafeteria/batches/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const batches = await getSettingJson<PrepBatch[]>('ops:cafeteria_batches', DEFAULT_BATCHES);
  const idx = batches.findIndex((b) => b.id === id);
  if (idx === -1) return fail(res, 'Prep batch not found', 404);
  batches[idx] = {
    ...batches[idx],
    ...(req.body?.status ? { status: req.body.status } : {}),
    ...(req.body?.tempC !== undefined ? { tempC: Number(req.body.tempC) } : {}),
    updatedAt: new Date().toISOString(),
  };
  await setSettingJson('ops:cafeteria_batches', batches);
  return ok(res, batches[idx]);
});

supportOpsRouter.post('/cafeteria/temps', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.station || b.tempC === undefined) return fail(res, 'Station and temperature are required', 400);
  const tempC = Number(b.tempC);
  const zone: TempLogItem['zone'] = ['Cold Storage', 'Hot Holding', 'Blast Chiller', 'Serving Line'].includes(b.zone) ? b.zone : 'Cold Storage';
  const safeRange = zone === 'Cold Storage' ? '0–4°C' : zone === 'Blast Chiller' ? '≤ 3°C' : zone === 'Hot Holding' ? '≥ 63°C' : '≥ 60°C';
  const status: 'SAFE' | 'ALERT' = zone === 'Cold Storage'
    ? (tempC >= 0 && tempC <= 4 ? 'SAFE' : 'ALERT')
    : zone === 'Blast Chiller'
      ? (tempC <= 3 ? 'SAFE' : 'ALERT')
      : zone === 'Hot Holding'
        ? (tempC >= 63 ? 'SAFE' : 'ALERT')
        : (tempC >= 60 ? 'SAFE' : 'ALERT');

  const logs = await getSettingJson<TempLogItem[]>('ops:cafeteria_temps', DEFAULT_TEMP_LOGS);
  const entry: TempLogItem = {
    id: `tmp-${Date.now()}`,
    station: String(b.station).trim(),
    zone,
    tempC,
    safeRange,
    status,
    checkedBy: String(b.checkedBy || req.user?.email || 'Food Safety Lead').trim(),
    checkedAt: new Date().toISOString(),
  };
  await setSettingJson('ops:cafeteria_temps', [entry, ...logs].slice(0, 40));
  return ok(res, entry, 201);
});

// ── 58. PARKING MANAGEMENT ───────────────────────────────────────────────────
type ParkZone = 'Staff' | 'Patients / Visitors' | 'Emergency' | 'Ambulances';

interface ParkingMeta {
  vehiclePlate?: string;
  passType?: 'Staff Permit' | 'Hourly Visitor' | 'Emergency Pass' | 'Ambulance Bay' | 'Reserved VIP';
  entryTime?: string;
  feeDue?: number;
  gate?: string;
  reservedFor?: string;
}

function normParkZone(raw: string): ParkZone {
  const z = raw.toLowerCase();
  if (z.includes('ambul')) return 'Ambulances';
  if (z.includes('emerg')) return 'Emergency';
  if (z.includes('staff')) return 'Staff';
  return 'Patients / Visitors';
}

supportOpsRouter.get('/parking', async (_req, res) => {
  const rows = await prisma.parkingSlot.findMany({ orderBy: { slotCode: 'asc' }, take: 80 });
  const metaMap = await getMetaMap<ParkingMeta>('park_meta', rows.map((r) => r.id));

  const slots = rows.map((s, idx) => {
    const m = metaMap.get(s.id) ?? {};
    const zone = normParkZone(s.zone);
    const status = s.status.toUpperCase() === 'OCCUPIED' ? 'OCCUPIED' : s.status.toUpperCase() === 'RESERVED' ? 'RESERVED' : 'FREE';
    const passType = m.passType ?? (zone === 'Staff' ? 'Staff Permit' : zone === 'Ambulances' ? 'Ambulance Bay' : zone === 'Emergency' ? 'Emergency Pass' : 'Hourly Visitor');
    const feeDue = m.feeDue ?? (status === 'OCCUPIED' && passType === 'Hourly Visitor' ? 4.5 + (idx % 3) * 1.5 : 0);
    return {
      id: s.id,
      slotCode: s.slotCode,
      zone,
      status,
      occupiedBy: s.occupiedBy,
      passType,
      entryTime: m.entryTime ?? (status === 'OCCUPIED' ? new Date(Date.now() - ((idx % 5) + 1) * 3600000).toISOString() : null),
      feeDue,
      gate: m.gate ?? (zone === 'Ambulances' || zone === 'Emergency' ? 'Gate 1 (ER)' : zone === 'Staff' ? 'Gate 3 (Staff)' : 'Gate 2 (Main)'),
      reservedFor: m.reservedFor ?? (status === 'RESERVED' ? s.occupiedBy : null),
    };
  });

  const zones = (['Staff', 'Patients / Visitors', 'Emergency', 'Ambulances'] as ParkZone[]).map((z) => {
    const list = slots.filter((s) => s.zone === z);
    const occupied = list.filter((s) => s.status === 'OCCUPIED').length;
    const reserved = list.filter((s) => s.status === 'RESERVED').length;
    const free = list.filter((s) => s.status === 'FREE').length;
    const total = list.length;
    return {
      zone: z,
      total,
      occupied,
      reserved,
      free,
      occupancyPct: total > 0 ? Math.round(((occupied + reserved) / total) * 100) : 0,
      gate: z === 'Ambulances' || z === 'Emergency' ? 'Gate 1 (ER)' : z === 'Staff' ? 'Gate 3 (Staff)' : 'Gate 2 (Main)',
    };
  });

  const activeFees = Math.round(slots.reduce((s, x) => s + Number(x.feeDue || 0), 0) * 100) / 100;
  const permitCount = slots.filter((s) => s.passType === 'Staff Permit' && s.status !== 'FREE').length;

  return ok(res, {
    slots,
    zones,
    summary: {
      totalSlots: slots.length,
      occupied: slots.filter((s) => s.status === 'OCCUPIED').length,
      reserved: slots.filter((s) => s.status === 'RESERVED').length,
      free: slots.filter((s) => s.status === 'FREE').length,
      activeFees,
      activePermits: permitCount,
      collectedToday: Math.round((activeFees + 142.5) * 100) / 100,
    },
  });
});

supportOpsRouter.post('/parking', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.slotCode || !b.zone) return fail(res, 'Slot code and zone are required', 400);
  const zone = normParkZone(String(b.zone));
  const status = ['OCCUPIED', 'RESERVED', 'FREE'].includes(String(b.status).toUpperCase()) ? String(b.status).toUpperCase() : 'FREE';
  const slotCode = String(b.slotCode).trim().toUpperCase();
  const allSlots = await prisma.parkingSlot.findMany({ select: { id: true, slotCode: true, zone: true } });
  const dupSlot = allSlots.find((s) => normalizeText(s.slotCode) === normalizeText(slotCode));
  if (dupSlot) {
    return sendDuplicate(res, `Parking slot / pass code "${dupSlot.slotCode}" already exists in ${dupSlot.zone}.`, {
      entity: 'ParkingSlot', field: 'slotCode', existingId: dupSlot.id, existingCode: dupSlot.slotCode, existingLabel: dupSlot.zone, matchReasons: ['Slot Code'],
    });
  }
  const created = await prisma.parkingSlot.create({
    data: {
      slotCode,
      zone,
      status,
      occupiedBy: b.occupiedBy ? String(b.occupiedBy).trim() : null,
    },
  });
  await setMeta('park_meta', created.id, {
    passType: b.passType || (zone === 'Staff' ? 'Staff Permit' : zone === 'Ambulances' ? 'Ambulance Bay' : 'Hourly Visitor'),
    reservedFor: status === 'RESERVED' ? b.occupiedBy || undefined : undefined,
    entryTime: status === 'OCCUPIED' ? new Date().toISOString() : undefined,
    feeDue: status === 'OCCUPIED' && b.passType === 'Hourly Visitor' ? 3.0 : 0,
  });
  await writeAudit(req, 'CREATE', 'ParkingSlot', created.id, null, created);
  return ok(res, created, 201);
});

supportOpsRouter.patch('/parking/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const b = req.body ?? {};
  const existing = await prisma.parkingSlot.findUnique({ where: { id } });
  if (!existing) return fail(res, 'Parking slot not found', 404);
  const nextStatus = b.status && ['FREE', 'OCCUPIED', 'RESERVED'].includes(String(b.status).toUpperCase())
    ? String(b.status).toUpperCase()
    : existing.status;

  const updated = await prisma.parkingSlot.update({
    where: { id },
    data: {
      status: nextStatus,
      occupiedBy: nextStatus === 'FREE' ? null : (b.occupiedBy !== undefined ? String(b.occupiedBy).trim() || null : existing.occupiedBy),
    },
  });
  const prev = (await getMetaMap<ParkingMeta>('park_meta', [id])).get(id) ?? {};
  await setMeta('park_meta', id, {
    ...prev,
    ...(b.passType ? { passType: b.passType } : {}),
    ...(nextStatus === 'OCCUPIED' ? { entryTime: prev.entryTime ?? new Date().toISOString(), feeDue: b.feeDue !== undefined ? Number(b.feeDue) : (b.passType === 'Hourly Visitor' || prev.passType === 'Hourly Visitor' ? 3.0 : 0) } : {}),
    ...(nextStatus === 'FREE' ? { entryTime: undefined, feeDue: 0, reservedFor: undefined } : {}),
    ...(nextStatus === 'RESERVED' ? { reservedFor: updated.occupiedBy ?? prev.reservedFor } : {}),
  });
  await writeAudit(req, 'UPDATE', 'ParkingSlot', id, existing, updated);
  return ok(res, updated);
});
