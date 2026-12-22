import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok, fail } from '../utils/response';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { writeAudit } from '../middleware/audit.middleware';
import { streamHospitalPdf } from '../services/pdf.service';

const router = Router();
router.use(authenticate);

interface RadiologyMeta {
  orderCode?: string;
  priority?: string;
  orderingDoctor?: string;
}

const metaKey = (id: string) => `radiology_meta:${id}`;

async function readMetaMap(ids: string[]): Promise<Map<string, RadiologyMeta>> {
  if (ids.length === 0) return new Map();
  const rows = await prisma.setting.findMany({ where: { key: { in: ids.map(metaKey) } } });
  const map = new Map<string, RadiologyMeta>();
  for (const r of rows) {
    try {
      map.set(r.key.replace('radiology_meta:', ''), JSON.parse(r.value) as RadiologyMeta);
    } catch {
      // ignore
    }
  }
  return map;
}

async function saveMeta(id: string, meta: RadiologyMeta) {
  await prisma.setting.upsert({
    where: { key: metaKey(id) },
    update: { value: JSON.stringify(meta) },
    create: { key: metaKey(id), value: JSON.stringify(meta), group: 'META' },
  });
}

router.get('/', async (_req, res) => {
  const items = await prisma.radiologyOrder.findMany({
    orderBy: { createdAt: 'desc' },
    include: {
      patient: { select: { id: true, firstName: true, lastName: true, patientCode: true, gender: true } },
      studies: { orderBy: { capturedAt: 'desc' } },
    },
  });
  const metaMap = await readMetaMap(items.map((i) => i.id));
  const enriched = items.map((r, idx) => {
    const meta = metaMap.get(r.id) ?? {};
    return {
      ...r,
      orderCode: meta.orderCode ?? `RAD-${String(items.length - idx).padStart(4, '0')}`,
      priority: meta.priority ?? 'ROUTINE',
      orderingDoctor: meta.orderingDoctor ?? null,
    };
  });
  return ok(res, enriched);
});

router.post('/', async (req: AuthRequest, res) => {
  const { patientId, modality, studyName, price, priority, orderingDoctor } = req.body;
  const patient = await prisma.patient.findUnique({ where: { id: String(patientId) } });
  if (!patient) return fail(res, 'Patient not found', 404);
  if (
    String(modality).toUpperCase().includes('MAMMO') &&
    String(patient.gender).toUpperCase() === 'MALE'
  ) {
    return fail(res, 'Mammography screening cannot be ordered for a male patient without specialist override.', 400);
  }
  const created = await prisma.radiologyOrder.create({
    data: {
      patientId: String(patientId),
      modality: String(modality ?? 'XRAY'),
      studyName: String(studyName),
      price: Number(price ?? 85),
    },
  });
  const count = await prisma.radiologyOrder.count();
  const meta: RadiologyMeta = {
    orderCode: `RAD-${String(count).padStart(4, '0')}`,
    priority: String(priority ?? 'ROUTINE'),
    orderingDoctor: orderingDoctor ? String(orderingDoctor).trim() : req.user?.email ?? undefined,
  };
  await saveMeta(created.id, meta);
  await writeAudit(req, 'CREATE', 'RadiologyOrder', created.id, null, created);
  return ok(res, { ...created, ...meta }, 201);
});

router.patch('/:id/report', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const updated = await prisma.radiologyOrder.update({
    where: { id },
    data: {
      reportText: String(req.body.reportText),
      status: 'REPORTED',
      radiologist: req.body.radiologist ? String(req.body.radiologist) : req.user?.email ?? 'Radiologist',
    },
  });
  await writeAudit(req, 'UPDATE', 'RadiologyOrder', updated.id, null, updated);
  return ok(res, updated);
});

router.get('/:id/pdf', async (req, res) => {
  const id = String(req.params.id);
  const r = await prisma.radiologyOrder.findUnique({
    where: { id },
    include: { patient: true, studies: true },
  });
  if (!r) return fail(res, 'Radiology order not found', 404);
  const metaMap = await readMetaMap([id]);
  const meta = metaMap.get(id) ?? {};
  const code = meta.orderCode ?? `RAD-${id.slice(-6).toUpperCase()}`;
  streamHospitalPdf(res, `rad-${code}`, `Radiology Report (${code})`, (doc) => {
    doc.text(`Patient: ${r.patient.firstName} ${r.patient.lastName} (${r.patient.patientCode})`);
    doc.text(`Modality: ${r.modality} | Study: ${r.studyName}`);
    doc.text(`Priority: ${meta.priority ?? 'ROUTINE'} | Status: ${r.status}`);
    doc.text(`Ordering Physician: ${meta.orderingDoctor ?? 'N/A'}`);
    doc.text(`Reporting Radiologist: ${r.radiologist ?? 'Pending'}`);
    doc.text(`Date: ${r.createdAt.toISOString().slice(0, 16).replace('T', ' ')}`);
    doc.moveDown().font('Helvetica-Bold').text('Findings & Impression:');
    doc.font('Helvetica').text(r.reportText ?? 'Report pending.');
  });
});

export default router;
