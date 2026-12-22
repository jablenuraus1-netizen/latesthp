import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok, fail } from '../utils/response';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { writeAudit } from '../middleware/audit.middleware';

const router = Router();
router.use(authenticate);

interface AmbulanceMeta {
  photoUrl?: string | null;
  driverPhone?: string;
  paramedicName?: string;
  activeTrip?: {
    patientName?: string;
    pickup?: string;
    destination?: string;
    dispatchTime?: string;
    eta?: string;
    paramedic?: string;
  } | null;
  maintenanceLog?: Array<{
    date: string;
    type: string;
    notes: string;
    cost?: number;
  }>;
}

const metaKey = (id: string) => `ambulance_meta:${id}`;

async function readMetaMap(ids: string[]): Promise<Map<string, AmbulanceMeta>> {
  if (ids.length === 0) return new Map();
  const rows = await prisma.setting.findMany({ where: { key: { in: ids.map(metaKey) } } });
  const map = new Map<string, AmbulanceMeta>();
  for (const r of rows) {
    try {
      const id = r.key.replace('ambulance_meta:', '');
      map.set(id, JSON.parse(r.value) as AmbulanceMeta);
    } catch {
      // ignore invalid JSON
    }
  }
  return map;
}

async function saveMeta(id: string, meta: AmbulanceMeta) {
  await prisma.setting.upsert({
    where: { key: metaKey(id) },
    update: { value: JSON.stringify(meta) },
    create: { key: metaKey(id), value: JSON.stringify(meta), group: 'META' },
  });
}

router.get('/', async (_req, res) => {
  const vehicles = await prisma.ambulance.findMany({ orderBy: { plateNumber: 'asc' } });
  const metaMap = await readMetaMap(vehicles.map((v) => v.id));
  const enriched = vehicles.map((v) => {
    const meta = metaMap.get(v.id) ?? {};
    return {
      ...v,
      photoUrl: meta.photoUrl ?? null,
      driverPhone: meta.driverPhone ?? null,
      paramedicName: meta.paramedicName ?? null,
      activeTrip: v.status === 'DISPATCHED' ? meta.activeTrip ?? null : null,
      maintenanceLog: meta.maintenanceLog ?? [],
    };
  });
  return ok(res, enriched);
});

router.post('/', async (req: AuthRequest, res) => {
  const plateNumber = String(req.body.plateNumber ?? '').trim().toUpperCase();
  if (!plateNumber) return fail(res, 'Plate number is required', 400);
  const exists = await prisma.ambulance.findUnique({ where: { plateNumber } });
  if (exists) return fail(res, 'An ambulance with that plate number already exists', 409);

  const created = await prisma.ambulance.create({
    data: {
      plateNumber,
      vehicleType: String(req.body.vehicleType ?? 'ALS'),
      driverName: req.body.driverName ? String(req.body.driverName).trim() : null,
      status: String(req.body.status ?? 'AVAILABLE'),
      lastService: req.body.lastService ? new Date(req.body.lastService) : new Date(),
    },
  });
  const meta: AmbulanceMeta = {
    photoUrl: req.body.photoUrl ? String(req.body.photoUrl).trim() : null,
    driverPhone: req.body.driverPhone ? String(req.body.driverPhone).trim() : undefined,
    paramedicName: req.body.paramedicName ? String(req.body.paramedicName).trim() : undefined,
    activeTrip: req.body.activeTrip ?? null,
    maintenanceLog: Array.isArray(req.body.maintenanceLog) ? req.body.maintenanceLog : [],
  };
  await saveMeta(created.id, meta);
  await writeAudit(req, 'CREATE', 'Ambulance', created.id, null, created);
  return ok(res, { ...created, ...meta }, 201);
});

router.patch('/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const existing = await prisma.ambulance.findUnique({ where: { id } });
  if (!existing) return fail(res, 'Ambulance not found', 404);
  const { plateNumber, vehicleType, driverName, status, lastService, driverPhone, paramedicName, photoUrl, activeTrip, maintenanceEntry } = req.body ?? {};
  const updated = await prisma.ambulance.update({
    where: { id },
    data: {
      ...(plateNumber !== undefined ? { plateNumber: String(plateNumber).trim().toUpperCase() } : {}),
      ...(vehicleType !== undefined ? { vehicleType: String(vehicleType) } : {}),
      ...(driverName !== undefined ? { driverName: driverName ? String(driverName).trim() : null } : {}),
      ...(status !== undefined ? { status: String(status) } : {}),
      ...(lastService !== undefined ? { lastService: lastService ? new Date(lastService) : null } : {}),
    },
  });
  const metaMap = await readMetaMap([id]);
  const meta: AmbulanceMeta = { ...(metaMap.get(id) ?? {}) };
  if (photoUrl !== undefined) meta.photoUrl = photoUrl ? String(photoUrl).trim() : null;
  if (driverPhone !== undefined) meta.driverPhone = String(driverPhone || '').trim() || undefined;
  if (paramedicName !== undefined) meta.paramedicName = String(paramedicName || '').trim() || undefined;
  if (activeTrip !== undefined) meta.activeTrip = activeTrip;
  if (status === 'AVAILABLE') meta.activeTrip = null;
  if (maintenanceEntry && maintenanceEntry.type) {
    meta.maintenanceLog = [
      {
        date: maintenanceEntry.date || new Date().toISOString().slice(0, 10),
        type: String(maintenanceEntry.type),
        notes: String(maintenanceEntry.notes ?? ''),
        cost: maintenanceEntry.cost ? Number(maintenanceEntry.cost) : undefined,
      },
      ...(meta.maintenanceLog ?? []),
    ];
  }
  await saveMeta(id, meta);
  await writeAudit(req, 'UPDATE', 'Ambulance', id, existing, updated);
  return ok(res, { ...updated, ...meta });
});

router.patch('/:id/status', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const status = String(req.body.status);
  const updated = await prisma.ambulance.update({ where: { id }, data: { status } });
  const metaMap = await readMetaMap([id]);
  const meta: AmbulanceMeta = { ...(metaMap.get(id) ?? {}) };
  if (req.body.activeTrip !== undefined) meta.activeTrip = req.body.activeTrip;
  if (status === 'AVAILABLE') meta.activeTrip = null;
  await saveMeta(id, meta);
  await writeAudit(req, 'UPDATE', 'Ambulance', id, null, updated);
  return ok(res, { ...updated, ...meta });
});

router.delete('/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  await prisma.ambulance.delete({ where: { id } });
  await prisma.setting.deleteMany({ where: { key: metaKey(id) } });
  await writeAudit(req, 'DELETE', 'Ambulance', id);
  return ok(res, { deleted: true });
});

export default router;
