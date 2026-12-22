import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok, fail } from '../utils/response';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { writeAudit } from '../middleware/audit.middleware';
import { sendSpreadsheet } from '../services/export.service';

const router = Router();
router.use(authenticate);

interface ClaimMeta {
  policyNumber?: string;
  preAuthNumber?: string;
  icd10Code?: string;
  cptCode?: string;
  decisionDate?: string;
  notes?: string;
}

const metaKey = (id: string) => `claim_meta:${id}`;

async function readMetaMap(ids: string[]): Promise<Map<string, ClaimMeta>> {
  if (ids.length === 0) return new Map();
  const rows = await prisma.setting.findMany({ where: { key: { in: ids.map(metaKey) } } });
  const map = new Map<string, ClaimMeta>();
  for (const r of rows) {
    try {
      map.set(r.key.replace('claim_meta:', ''), JSON.parse(r.value) as ClaimMeta);
    } catch {
      // ignore
    }
  }
  return map;
}

async function saveMeta(id: string, meta: ClaimMeta) {
  await prisma.setting.upsert({
    where: { key: metaKey(id) },
    update: { value: JSON.stringify(meta) },
    create: { key: metaKey(id), value: JSON.stringify(meta), group: 'META' },
  });
}

router.get('/providers', async (_req, res) => ok(res, await prisma.insuranceProvider.findMany({ orderBy: { name: 'asc' } })));

router.get('/claims', async (_req, res) => {
  const claims = await prisma.insuranceClaim.findMany({
    orderBy: [{ submittedAt: 'desc' }, { claimNumber: 'desc' }],
    include: { provider: true, invoice: { include: { patient: true } } },
  });
  const metaMap = await readMetaMap(claims.map((c) => c.id));
  const enriched = claims.map((c) => {
    const meta = metaMap.get(c.id) ?? {};
    return {
      ...c,
      policyNumber: meta.policyNumber ?? null,
      preAuthNumber: meta.preAuthNumber ?? null,
      icd10Code: meta.icd10Code ?? null,
      cptCode: meta.cptCode ?? null,
      decisionDate: meta.decisionDate ?? (['APPROVED', 'PARTIAL', 'REJECTED', 'PAID'].includes(c.status) ? c.updatedAt.toISOString() : null),
      notes: meta.notes ?? null,
    };
  });
  return ok(res, enriched);
});

router.post('/claims', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  const claim = await prisma.insuranceClaim.create({
    data: {
      invoiceId: String(b.invoiceId),
      providerId: String(b.providerId),
      claimNumber: `CLM-${new Date().getFullYear()}-${Date.now().toString().slice(-5)}`,
      claimedAmount: Number(b.claimedAmount),
      status: 'SUBMITTED',
      submittedAt: b.submittedAt ? new Date(String(b.submittedAt)) : new Date(),
    },
    include: { provider: true, invoice: { include: { patient: true } } },
  });
  const meta: ClaimMeta = {
    policyNumber: b.policyNumber ? String(b.policyNumber).trim() : undefined,
    preAuthNumber: b.preAuthNumber ? String(b.preAuthNumber).trim() : undefined,
    icd10Code: b.icd10Code ? String(b.icd10Code).trim() : undefined,
    cptCode: b.cptCode ? String(b.cptCode).trim() : undefined,
    notes: b.notes ? String(b.notes).trim() : undefined,
  };
  await saveMeta(claim.id, meta);
  await writeAudit(req, 'CREATE', 'InsuranceClaim', claim.id, null, claim);
  return ok(res, { ...claim, ...meta }, 201);
});

router.patch('/claims/:id/status', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const existing = await prisma.insuranceClaim.findUnique({ where: { id } });
  if (!existing) return fail(res, 'Claim not found', 404);
  const nextStatus = String(req.body.status ?? existing.status).toUpperCase();

  if (['APPROVED', 'PAID'].includes(existing.status) && ['REJECTED', 'DENIED'].includes(nextStatus)) {
    return fail(res, `Cannot reject a claim that is already ${existing.status.toLowerCase()}.`, 409);
  }

  const approvedAmount =
    req.body.approvedAmount !== undefined && req.body.approvedAmount !== ''
      ? Number(req.body.approvedAmount)
      : nextStatus === 'APPROVED' && existing.approvedAmount == null
        ? existing.claimedAmount
        : nextStatus === 'REJECTED'
          ? 0
          : existing.approvedAmount;

  const updated = await prisma.insuranceClaim.update({
    where: { id },
    data: {
      status: nextStatus,
      approvedAmount,
      ...(req.body.denialReason !== undefined ? { denialReason: req.body.denialReason ? String(req.body.denialReason).trim() : null } : {}),
    },
  });

  const prev = (await readMetaMap([id])).get(id) ?? {};
  const meta: ClaimMeta = {
    ...prev,
    ...(req.body.policyNumber !== undefined ? { policyNumber: req.body.policyNumber ? String(req.body.policyNumber) : undefined } : {}),
    ...(req.body.preAuthNumber !== undefined ? { preAuthNumber: req.body.preAuthNumber ? String(req.body.preAuthNumber) : undefined } : {}),
    ...(req.body.icd10Code !== undefined ? { icd10Code: req.body.icd10Code ? String(req.body.icd10Code) : undefined } : {}),
    ...(req.body.cptCode !== undefined ? { cptCode: req.body.cptCode ? String(req.body.cptCode) : undefined } : {}),
    ...(req.body.notes !== undefined ? { notes: req.body.notes ? String(req.body.notes) : undefined } : {}),
    decisionDate: ['APPROVED', 'PARTIAL', 'REJECTED', 'PAID'].includes(nextStatus)
      ? req.body.decisionDate || new Date().toISOString()
      : prev.decisionDate,
  };
  await saveMeta(id, meta);

  await writeAudit(req, 'UPDATE', 'InsuranceClaim', updated.id, existing, updated);
  return ok(res, { ...updated, ...meta });
});

router.get('/export/csv', async (_req, res) => {
  const claims = await prisma.insuranceClaim.findMany({
    orderBy: [{ submittedAt: 'desc' }, { claimNumber: 'desc' }],
    include: { provider: true, invoice: { include: { patient: true } } },
  });
  const metaMap = await readMetaMap(claims.map((c) => c.id));
  sendSpreadsheet(
    res,
    claims.map((c) => {
      const m = metaMap.get(c.id) ?? {};
      return {
        ClaimNumber: c.claimNumber,
        Invoice: c.invoice.invoiceCode,
        Patient: `${c.invoice.patient.firstName} ${c.invoice.patient.lastName}`,
        Provider: c.provider.name,
        PolicyNo: m.policyNumber ?? '',
        PreAuthNo: m.preAuthNumber ?? '',
        ICD10: m.icd10Code ?? '',
        CPT: m.cptCode ?? '',
        Claimed: c.claimedAmount.toFixed(2),
        Approved: c.approvedAmount != null ? c.approvedAmount.toFixed(2) : '',
        Submitted: c.submittedAt.toISOString().slice(0, 10),
        DecisionDate: m.decisionDate ? m.decisionDate.slice(0, 10) : '',
        DenialReason: c.denialReason ?? '',
        Status: c.status,
      };
    }),
    'insurance-claims-export',
  );
});

export default router;
