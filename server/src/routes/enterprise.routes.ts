import { Router } from 'express';
import crypto from 'crypto';
import { prisma } from '../utils/prisma';
import { ok, fail } from '../utils/response';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { writeAudit } from '../middleware/audit.middleware';
import { streamHospitalPdf } from '../services/pdf.service';
import { governanceRouter } from './governance.routes';
import { complianceRouter } from './compliance.routes';
import { interopRouter } from './interop.routes';
import { techPlatformRouter } from './tech-platform.routes';
import { engagementRouter } from './engagement.routes';

const router = Router();
router.use(authenticate);

// Helper for additive metadata stored in Setting (group: 'META')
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
  const key = `${prefix}:${id}`;
  await prisma.setting.upsert({
    where: { key },
    update: { value: JSON.stringify(value) },
    create: { key, value: JSON.stringify(value), group: 'META' },
  });
}

function daysBetween(a: Date, b: Date): number {
  return Math.max(0, Math.floor((b.getTime() - a.getTime()) / 86400000));
}

function agingBucket(days: number): '0-30' | '31-60' | '61-90' | '90+' {
  if (days <= 30) return '0-30';
  if (days <= 60) return '31-60';
  if (days <= 90) return '61-90';
  return '90+';
}

// 59. RCM (preserves { invoices, claims } groupBy arrays and enriches totals, charge capture, aging, KPIs)
router.get('/rcm', async (req, res) => {
  const from = req.query.from ? new Date(String(req.query.from)) : null;
  const to = req.query.to ? new Date(String(req.query.to)) : null;
  const invWhere: any = {};
  const claimWhere: any = {};
  if (from && !Number.isNaN(from.getTime())) {
    invWhere.createdAt = { ...(invWhere.createdAt ?? {}), gte: from };
    claimWhere.submittedAt = { ...(claimWhere.submittedAt ?? {}), gte: from };
  }
  if (to && !Number.isNaN(to.getTime())) {
    const end = new Date(to);
    end.setHours(23, 59, 59, 999);
    invWhere.createdAt = { ...(invWhere.createdAt ?? {}), lte: end };
    claimWhere.submittedAt = { ...(claimWhere.submittedAt ?? {}), lte: end };
  }

  const [invoices, claims, allInvoices, allClaims] = await Promise.all([
    prisma.invoice.groupBy({ by: ['status'], where: invWhere, _count: true, _sum: { totalAmount: true, paidAmount: true } }),
    prisma.insuranceClaim.groupBy({ by: ['status'], where: claimWhere, _count: true, _sum: { claimedAmount: true, approvedAmount: true } }),
    prisma.invoice.findMany({ where: invWhere, include: { items: true } }),
    prisma.insuranceClaim.findMany({ where: claimWhere }),
  ]);

  const now = new Date();
  const activeInvoices = allInvoices.filter((i) => i.status !== 'VOID');
  const totalBilled = activeInvoices.reduce((s, i) => s + i.totalAmount, 0);
  const totalCollected = activeInvoices.reduce((s, i) => s + i.paidAmount, 0);
  const totalOutstanding = activeInvoices.reduce((s, i) => s + Math.max(0, i.totalAmount - i.paidAmount), 0);

  const agingMap: Record<string, { bucket: string; count: number; amount: number }> = {
    '0-30': { bucket: '0–30 days', count: 0, amount: 0 },
    '31-60': { bucket: '31–60 days', count: 0, amount: 0 },
    '61-90': { bucket: '61–90 days', count: 0, amount: 0 },
    '90+': { bucket: '90+ days', count: 0, amount: 0 },
  };
  let arDaysWeighted = 0;
  let arWeight = 0;
  for (const inv of activeInvoices) {
    const due = Math.max(0, inv.totalAmount - inv.paidAmount);
    if (due <= 0.01) continue;
    const age = daysBetween(inv.dueDate ?? inv.createdAt, now);
    const key = agingBucket(age);
    agingMap[key].count += 1;
    agingMap[key].amount = Math.round((agingMap[key].amount + due) * 100) / 100;
    arDaysWeighted += age * due;
    arWeight += due;
  }

  const chargeMap = new Map<string, { category: string; count: number; amount: number }>();
  let taxTotal = 0;
  let taxCount = 0;
  let discountTotal = 0;
  let discountCount = 0;
  for (const inv of activeInvoices) {
    for (const it of inv.items) {
      const curr = chargeMap.get(it.category) ?? { category: it.category, count: 0, amount: 0 };
      curr.count += it.quantity;
      curr.amount = Math.round((curr.amount + it.totalPrice) * 100) / 100;
      chargeMap.set(it.category, curr);
    }
    if (Number(inv.taxAmount ?? 0) > 0) {
      taxTotal = Math.round((taxTotal + Number(inv.taxAmount)) * 100) / 100;
      taxCount += 1;
    }
    if (Number(inv.discount ?? 0) > 0) {
      discountTotal = Math.round((discountTotal + Number(inv.discount)) * 100) / 100;
      discountCount += 1;
    }
  }
  if (taxTotal > 0) {
    chargeMap.set('TAX_VAT', { category: 'Tax / VAT (5%)', count: taxCount, amount: taxTotal });
  }
  if (discountTotal > 0) {
    chargeMap.set('DISCOUNT', { category: 'Discounts Applied', count: discountCount, amount: -discountTotal });
  }

  const totalClaims = allClaims.length;
  const totalClaimed = allClaims.reduce((s, c) => s + c.claimedAmount, 0);
  const totalApproved = allClaims.reduce((s, c) => s + (c.approvedAmount ?? 0), 0);
  const deniedCount = allClaims.filter((c) => ['REJECTED', 'DENIED'].includes(c.status)).length;
  const cleanClaimRate = totalClaims > 0 ? Math.round(((totalClaims - deniedCount) / totalClaims) * 1000) / 10 : 100;
  const denialRate = totalClaims > 0 ? Math.round((deniedCount / totalClaims) * 1000) / 10 : 0;
  const daysInAr = arWeight > 0 ? Math.round(arDaysWeighted / arWeight) : 0;

  return ok(res, {
    invoices,
    claims,
    totals: {
      totalInvoices: allInvoices.length,
      activeInvoices: activeInvoices.length,
      totalClaims,
      totalBilled: Math.round(totalBilled * 100) / 100,
      totalCollected: Math.round(totalCollected * 100) / 100,
      totalOutstanding: Math.round(totalOutstanding * 100) / 100,
      totalClaimed: Math.round(totalClaimed * 100) / 100,
      totalApproved: Math.round(totalApproved * 100) / 100,
      daysInAr,
      cleanClaimRate,
      denialRate,
      collectionRate: totalBilled > 0 ? Math.round((totalCollected / totalBilled) * 1000) / 10 : 0,
    },
    chargeCapture: Array.from(chargeMap.values()).sort((a, b) => b.amount - a.amount),
    arAging: Object.values(agingMap),
  });
});

// 60. AR / AP (excludes DRAFT & CANCELLED POs from open payables)
router.get('/ar-ap', async (_req, res) => {
  const [rawAr, rawAp] = await Promise.all([
    prisma.invoice.findMany({
      where: { status: { in: ['UNPAID', 'PARTIAL', 'OVERDUE'] } },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: { patient: { select: { id: true, firstName: true, lastName: true, patientCode: true } } },
    }),
    prisma.purchaseOrder.findMany({
      where: { status: { in: ['APPROVED', 'RECEIVED'] } },
      orderBy: { orderedAt: 'desc' },
      take: 100,
      include: { supplier: { select: { id: true, name: true } }, items: true },
    }),
  ]);
  const [poMetaMap, poPayMap] = await Promise.all([
    getMetaMap<{ expectedDate?: string; notes?: string }>('po_meta', rawAp.map((p) => p.id)),
    getMetaMap<{ paidAmount?: number; lastPaidAt?: string; reference?: string }>('po_payment', rawAp.map((p) => p.id)),
  ]);
  const now = new Date();

  const receivables = rawAr.map((inv) => {
    const due = inv.dueDate ?? new Date(inv.createdAt.getTime() + 30 * 86400000);
    const balanceDue = Math.max(0, Math.round((inv.totalAmount - inv.paidAmount) * 100) / 100);
    const daysOld = daysBetween(due, now);
    return {
      ...inv,
      patientName: `${inv.patient.firstName} ${inv.patient.lastName}`,
      dueDate: due.toISOString(),
      balanceDue,
      daysOld,
      agingBucket: agingBucket(daysOld),
    };
  });

  const payables = rawAp.map((po) => {
    const computedTotal = po.items.reduce((s, it) => s + it.quantity * it.unitCost, 0);
    const totalCost = computedTotal > 0 ? Math.round(computedTotal * 100) / 100 : po.totalCost;
    const settled = Math.round(Number(poPayMap.get(po.id)?.paidAmount ?? 0) * 100) / 100;
    const balanceDue = Math.max(0, Math.round((totalCost - settled) * 100) / 100);
    const due = poMetaMap.get(po.id)?.expectedDate
      ? new Date(String(poMetaMap.get(po.id)?.expectedDate))
      : new Date(po.orderedAt.getTime() + 30 * 86400000);
    const daysOld = daysBetween(due, now);
    return {
      ...po,
      supplierName: po.supplier.name,
      totalCost,
      paidAmount: settled,
      balanceDue,
      dueDate: due.toISOString(),
      daysOld,
      agingBucket: agingBucket(daysOld),
      payableStatus: balanceDue <= 0.01 ? 'SETTLED' : settled > 0 ? 'PARTIAL' : 'OPEN',
      lastPaidAt: poPayMap.get(po.id)?.lastPaidAt ?? null,
    };
  });

  return ok(res, { receivables, payables });
});

router.post('/ar-ap/settle-payable', async (req: AuthRequest, res) => {
  const { poId, amount, reference } = req.body ?? {};
  const po = await prisma.purchaseOrder.findUnique({ where: { id: String(poId) }, include: { items: true } });
  if (!po) return fail(res, 'Purchase order not found', 404);
  if (po.status === 'DRAFT' || po.status === 'CANCELLED') return fail(res, 'Draft or cancelled POs cannot be settled', 409);

  const totalCost = po.items.reduce((s, it) => s + it.quantity * it.unitCost, 0) || po.totalCost;
  const prevMap = await getMetaMap<{ paidAmount?: number }>('po_payment', [po.id]);
  const prevPaid = Number(prevMap.get(po.id)?.paidAmount ?? 0);
  const payAmt = Math.round(Number(amount) * 100) / 100;
  if (!Number.isFinite(payAmt) || payAmt <= 0) return fail(res, 'Settlement amount must be positive', 400);

  const nextPaid = Math.min(totalCost, Math.round((prevPaid + payAmt) * 100) / 100);
  await setMeta('po_payment', po.id, {
    paidAmount: nextPaid,
    lastPaidAt: new Date().toISOString(),
    reference: reference ? String(reference).trim() : `AP-${Date.now().toString().slice(-6)}`,
  });
  await writeAudit(req, 'UPDATE', 'PurchaseOrder', po.id, { paidAmount: prevPaid }, { paidAmount: nextPaid });
  return ok(res, { poId: po.id, paidAmount: nextPaid, balanceDue: Math.max(0, Math.round((totalCost - nextPaid) * 100) / 100) });
});

// 61. Cost Accounting & Budgeting
router.get('/cost-accounting', async (_req, res) => {
  const rows = await prisma.budget.findMany({
    orderBy: [{ fiscalYear: 'desc' }, { department: { name: 'asc' } }],
    include: { department: { select: { id: true, name: true, code: true } } },
  });
  const enriched = rows.map((b) => {
    const remaining = Math.round((b.allocated - b.spent) * 100) / 100;
    const utilizationPct = b.allocated > 0 ? Math.round((b.spent / b.allocated) * 1000) / 10 : 0;
    return {
      ...b,
      departmentName: b.department.name,
      remaining,
      variance: remaining,
      utilizationPct,
    };
  });
  return ok(res, enriched);
});

// 62. Fixed Assets
interface FixedAssetMeta {
  method?: 'STRAIGHT_LINE' | 'DECLINING_BALANCE';
  usefulLifeYears?: number;
  salvageValue?: number;
  department?: string;
  location?: string;
  serialNumber?: string;
  warrantyExpiry?: string;
  notes?: string;
  photoUrl?: string | null;
}

function computeAssetMetrics(a: { purchaseCost: number; purchaseDate: Date; depreciation: number }, meta: FixedAssetMeta) {
  const usefulLifeYears = Math.max(1, Number(meta.usefulLifeYears ?? 10));
  const salvageValue = Math.max(0, Number(meta.salvageValue ?? Math.round(a.purchaseCost * 0.1)));
  const method = meta.method ?? 'STRAIGHT_LINE';
  const depreciable = Math.max(0, a.purchaseCost - salvageValue);
  const annualDep = method === 'DECLINING_BALANCE'
    ? Math.round((a.purchaseCost * (2 / usefulLifeYears)) * 100) / 100
    : Math.round((depreciable / usefulLifeYears) * 100) / 100;
  const startYear = new Date(a.purchaseDate).getFullYear();

  const schedule: { year: number; openingNbv: number; depreciation: number; accumulated: number; closingNbv: number }[] = [];
  let bookValue = a.purchaseCost;
  let accumulated = 0;
  for (let y = 0; y < usefulLifeYears; y++) {
    const opening = Math.round(bookValue * 100) / 100;
    let dep = method === 'DECLINING_BALANCE'
      ? Math.round((bookValue * (2 / usefulLifeYears)) * 100) / 100
      : Math.round((depreciable / usefulLifeYears) * 100) / 100;
    if (bookValue - dep < salvageValue || y === usefulLifeYears - 1) {
      dep = Math.max(0, Math.round((bookValue - salvageValue) * 100) / 100);
    }
    accumulated = Math.round((accumulated + dep) * 100) / 100;
    bookValue = Math.round((bookValue - dep) * 100) / 100;
    schedule.push({ year: startYear + y, openingNbv: opening, depreciation: dep, accumulated, closingNbv: bookValue });
  }

  const netBookValue = Math.max(salvageValue, Math.round((a.purchaseCost - a.depreciation) * 100) / 100);
  return {
    method,
    usefulLifeYears,
    salvageValue,
    annualDepreciation: annualDep,
    netBookValue,
    schedule,
  };
}

router.get('/fixed-assets', async (_req, res) => {
  const assets = await prisma.fixedAsset.findMany({ orderBy: { assetTag: 'asc' } });
  const metaMap = await getMetaMap<FixedAssetMeta>('fixed_asset_meta', assets.map((a) => a.id));
  const enriched = assets.map((a) => {
    const meta = metaMap.get(a.id) ?? {};
    const calc = computeAssetMetrics(a, meta);
    return {
      ...a,
      ...calc,
      department: meta.department ?? (a.category === 'Medical Imaging' ? 'Radiology' : 'Facilities'),
      location: meta.location ?? 'Main Building',
      serialNumber: meta.serialNumber ?? `SN-${a.assetTag.replace(/[^A-Z0-9]/gi, '')}`,
      warrantyExpiry: meta.warrantyExpiry ?? null,
      notes: meta.notes ?? null,
      photoUrl: meta.photoUrl ?? null,
    };
  });
  return ok(res, enriched);
});

router.post('/fixed-assets', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.assetTag || !b.name || !b.purchaseCost) return fail(res, 'Asset tag, name, and purchase cost are required', 400);
  const created = await prisma.fixedAsset.create({
    data: {
      assetTag: String(b.assetTag).trim().toUpperCase(),
      name: String(b.name).trim(),
      category: String(b.category || 'Equipment'),
      purchaseCost: Number(b.purchaseCost),
      purchaseDate: b.purchaseDate ? new Date(String(b.purchaseDate)) : new Date(),
      depreciation: Number(b.depreciation ?? 0),
      status: String(b.status || 'ACTIVE'),
    },
  });
  await setMeta('fixed_asset_meta', created.id, {
    method: b.method === 'DECLINING_BALANCE' ? 'DECLINING_BALANCE' : 'STRAIGHT_LINE',
    usefulLifeYears: Number(b.usefulLifeYears ?? 10),
    salvageValue: Number(b.salvageValue ?? 0),
    department: b.department ? String(b.department) : undefined,
    location: b.location ? String(b.location) : undefined,
    serialNumber: b.serialNumber ? String(b.serialNumber) : undefined,
    warrantyExpiry: b.warrantyExpiry ? String(b.warrantyExpiry) : undefined,
    notes: b.notes ? String(b.notes) : undefined,
    photoUrl: b.photoUrl ? String(b.photoUrl).trim() : null,
  });
  await writeAudit(req, 'CREATE', 'FixedAsset', created.id, null, created);
  return ok(res, created, 201);
});

router.patch('/fixed-assets/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const existing = await prisma.fixedAsset.findUnique({ where: { id } });
  if (!existing) return fail(res, 'Fixed asset not found', 404);
  const b = req.body ?? {};
  const updated = await prisma.fixedAsset.update({
    where: { id },
    data: {
      ...(b.name !== undefined ? { name: String(b.name).trim() } : {}),
      ...(b.category !== undefined ? { category: String(b.category) } : {}),
      ...(b.purchaseCost !== undefined ? { purchaseCost: Number(b.purchaseCost) } : {}),
      ...(b.purchaseDate !== undefined ? { purchaseDate: new Date(String(b.purchaseDate)) } : {}),
      ...(b.depreciation !== undefined ? { depreciation: Number(b.depreciation) } : {}),
      ...(b.status !== undefined ? { status: String(b.status) } : {}),
    },
  });
  const prev = (await getMetaMap<FixedAssetMeta>('fixed_asset_meta', [id])).get(id) ?? {};
  await setMeta('fixed_asset_meta', id, {
    ...prev,
    ...(b.method !== undefined ? { method: b.method } : {}),
    ...(b.usefulLifeYears !== undefined ? { usefulLifeYears: Number(b.usefulLifeYears) } : {}),
    ...(b.salvageValue !== undefined ? { salvageValue: Number(b.salvageValue) } : {}),
    ...(b.department !== undefined ? { department: String(b.department) } : {}),
    ...(b.location !== undefined ? { location: String(b.location) } : {}),
    ...(b.serialNumber !== undefined ? { serialNumber: String(b.serialNumber) } : {}),
    ...(b.warrantyExpiry !== undefined ? { warrantyExpiry: String(b.warrantyExpiry) } : {}),
    ...(b.notes !== undefined ? { notes: String(b.notes) } : {}),
    ...(b.photoUrl !== undefined ? { photoUrl: b.photoUrl ? String(b.photoUrl).trim() : null } : {}),
  });
  await writeAudit(req, 'UPDATE', 'FixedAsset', id, existing, updated);
  return ok(res, updated);
});

router.delete('/fixed-assets/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  await prisma.fixedAsset.delete({ where: { id } });
  await writeAudit(req, 'DELETE', 'FixedAsset', id);
  return ok(res, { deleted: true });
});

// 63. e-Invoicing & Tax Compliance
interface TaxMeta {
  irn?: string;
  uuid?: string;
  dueDate?: string;
  filedAt?: string;
  referenceNumber?: string;
  notes?: string;
}

function periodOfDate(d: Date): string {
  const q = Math.floor(d.getMonth() / 3) + 1;
  return `${d.getFullYear()}-Q${q}`;
}

function defaultQuarterDue(period: string): string {
  const m = period.match(/^(\d{4})-Q([1-4])$/);
  if (!m) return new Date(Date.now() + 30 * 86400000).toISOString();
  const y = Number(m[1]);
  const q = Number(m[2]);
  const dueMonth = q === 4 ? 0 : q * 3;
  const dueYear = q === 4 ? y + 1 : y;
  return new Date(dueYear, dueMonth, 20).toISOString();
}

router.get('/tax-compliance', async (_req, res) => {
  const [filings, invoices] = await Promise.all([
    prisma.taxFiling.findMany({ orderBy: { period: 'desc' } }),
    prisma.invoice.findMany({ where: { status: { not: 'VOID' } }, select: { createdAt: true, subtotal: true, taxAmount: true, totalAmount: true } }),
  ]);
  const metaMap = await getMetaMap<TaxMeta>('tax_meta', filings.map((f) => f.id));

  const quarterlyVat = new Map<string, { tax: number; taxable: number; count: number }>();
  for (const inv of invoices) {
    const p = periodOfDate(inv.createdAt);
    const curr = quarterlyVat.get(p) ?? { tax: 0, taxable: 0, count: 0 };
    curr.tax += inv.taxAmount;
    curr.taxable += inv.subtotal;
    curr.count += 1;
    quarterlyVat.set(p, curr);
  }

  const enriched = filings.map((f) => {
    const meta = metaMap.get(f.id) ?? {};
    const live = quarterlyVat.get(f.period);
    return {
      ...f,
      computedVat: live ? Math.round(live.tax * 100) / 100 : null,
      invoiceCount: live?.count ?? 0,
      taxableSales: live ? Math.round(live.taxable * 100) / 100 : 0,
      irn: meta.irn ?? null,
      uuid: meta.uuid ?? null,
      dueDate: meta.dueDate ?? defaultQuarterDue(f.period),
      filedAt: meta.filedAt ?? (f.status === 'FILED' || f.status === 'PAID' ? f.createdAt.toISOString() : null),
      referenceNumber: meta.referenceNumber ?? `TX-${f.period}-${f.id.slice(-4).toUpperCase()}`,
      notes: meta.notes ?? null,
    };
  });
  return ok(res, enriched);
});

router.get('/tax-compliance/summary', async (_req, res) => {
  const invoices = await prisma.invoice.findMany({ where: { status: { not: 'VOID' } }, select: { createdAt: true, subtotal: true, taxAmount: true, totalAmount: true } });
  const map = new Map<string, { period: string; invoiceCount: number; taxableSales: number; collectedTax: number }>();
  for (const inv of invoices) {
    const period = periodOfDate(inv.createdAt);
    const curr = map.get(period) ?? { period, invoiceCount: 0, taxableSales: 0, collectedTax: 0 };
    curr.invoiceCount += 1;
    curr.taxableSales = Math.round((curr.taxableSales + inv.subtotal) * 100) / 100;
    curr.collectedTax = Math.round((curr.collectedTax + inv.taxAmount) * 100) / 100;
    map.set(period, curr);
  }
  return ok(res, Array.from(map.values()).sort((a, b) => b.period.localeCompare(a.period)));
});

router.post('/tax-compliance', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  const period = String(b.period || periodOfDate(new Date())).trim();
  const created = await prisma.taxFiling.create({
    data: {
      period,
      taxType: String(b.taxType || 'VAT'),
      amount: Number(b.amount ?? 0),
      status: String(b.status || 'PENDING'),
    },
  });
  await setMeta('tax_meta', created.id, {
    dueDate: b.dueDate || defaultQuarterDue(period),
    referenceNumber: b.referenceNumber || `TX-${period}-${created.id.slice(-4).toUpperCase()}`,
    notes: b.notes || undefined,
    filedAt: b.status === 'FILED' || b.status === 'PAID' ? new Date().toISOString() : undefined,
  });
  await writeAudit(req, 'CREATE', 'TaxFiling', created.id, null, created);
  return ok(res, created, 201);
});

router.patch('/tax-compliance/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const existing = await prisma.taxFiling.findUnique({ where: { id } });
  if (!existing) return fail(res, 'Tax filing not found', 404);
  const b = req.body ?? {};
  const updated = await prisma.taxFiling.update({
    where: { id },
    data: {
      ...(b.period !== undefined ? { period: String(b.period).trim() } : {}),
      ...(b.taxType !== undefined ? { taxType: String(b.taxType) } : {}),
      ...(b.amount !== undefined ? { amount: Number(b.amount) } : {}),
      ...(b.status !== undefined ? { status: String(b.status) } : {}),
    },
  });
  const prev = (await getMetaMap<TaxMeta>('tax_meta', [id])).get(id) ?? {};
  await setMeta('tax_meta', id, {
    ...prev,
    ...(b.dueDate !== undefined ? { dueDate: String(b.dueDate) } : {}),
    ...(b.referenceNumber !== undefined ? { referenceNumber: String(b.referenceNumber) } : {}),
    ...(b.notes !== undefined ? { notes: String(b.notes) } : {}),
    ...(b.status === 'FILED' || b.status === 'PAID' ? { filedAt: prev.filedAt ?? new Date().toISOString() } : {}),
  });
  await writeAudit(req, 'UPDATE', 'TaxFiling', id, existing, updated);
  return ok(res, updated);
});

router.post('/tax-compliance/:id/generate-irn', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const f = await prisma.taxFiling.findUnique({ where: { id } });
  if (!f) return fail(res, 'Tax filing not found', 404);
  const uuid = crypto.randomUUID();
  const irn = crypto.createHash('sha256').update(`${f.id}:${f.period}:${f.amount}:${Date.now()}`).digest('hex').slice(0, 32).toUpperCase();
  const prev = (await getMetaMap<TaxMeta>('tax_meta', [id])).get(id) ?? {};
  await setMeta('tax_meta', id, { ...prev, irn, uuid });
  return ok(res, { id, irn, uuid });
});

router.delete('/tax-compliance/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  await prisma.taxFiling.delete({ where: { id } });
  await writeAudit(req, 'DELETE', 'TaxFiling', id);
  return ok(res, { deleted: true });
});

// 64. Payer / TPA Contracts
interface ContractMeta {
  copayPct?: number;
  discountPct?: number;
  creditLimit?: number;
  slaTurnaroundDays?: number;
  contactName?: string;
  contactEmail?: string;
  contactPhone?: string;
  fileName?: string;
  rateCard?: { service: string; category: string; contractedRate: number; standardRate: number }[];
}

function contractStatus(validUntil: Date): 'ACTIVE' | 'EXPIRING' | 'EXPIRED' {
  const days = Math.ceil((validUntil.getTime() - Date.now()) / 86400000);
  if (days < 0) return 'EXPIRED';
  if (days <= 60) return 'EXPIRING';
  return 'ACTIVE';
}

router.get('/payer-contracts', async (_req, res) => {
  const contracts = await prisma.payerContract.findMany({
    orderBy: { validUntil: 'asc' },
    include: { provider: { select: { id: true, name: true, code: true, phone: true, email: true } } },
  });
  const metaMap = await getMetaMap<ContractMeta>('contract_meta', contracts.map((c) => c.id));
  const enriched = contracts.map((c) => {
    const meta = metaMap.get(c.id) ?? {};
    const status = contractStatus(c.validUntil);
    return {
      ...c,
      providerName: c.provider.name,
      status,
      daysRemaining: Math.ceil((c.validUntil.getTime() - Date.now()) / 86400000),
      copayPct: meta.copayPct ?? 10,
      discountPct: meta.discountPct ?? 12,
      creditLimit: meta.creditLimit ?? 150000,
      slaTurnaroundDays: meta.slaTurnaroundDays ?? 21,
      contactName: meta.contactName ?? `${c.provider.name} Claims Desk`,
      contactEmail: meta.contactEmail ?? c.provider.email ?? `claims@${c.provider.code.toLowerCase()}.insure`,
      contactPhone: meta.contactPhone ?? c.provider.phone ?? '+880-2-9880000',
      fileName: meta.fileName ?? null,
      rateCard: meta.rateCard ?? [
        { service: 'OPD Specialist Consultation', category: 'CONSULTATION', standardRate: 120, contractedRate: 95 },
        { service: 'CBC / Metabolic Panel', category: 'LAB', standardRate: 65, contractedRate: 52 },
        { service: 'Chest X-Ray (2 Views)', category: 'RADIOLOGY', standardRate: 110, contractedRate: 88 },
        { service: 'General Ward Bed (Per Day)', category: 'BED', standardRate: 250, contractedRate: 210 },
      ],
    };
  });
  return ok(res, enriched);
});

router.post('/payer-contracts', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.providerId || !b.name || !b.validFrom || !b.validUntil) {
    return fail(res, 'Provider, contract name, and validity dates are required', 400);
  }
  const created = await prisma.payerContract.create({
    data: {
      providerId: String(b.providerId),
      name: String(b.name).trim(),
      feeSchedule: b.feeSchedule ? String(b.feeSchedule) : 'Standard Contracted Rate',
      validFrom: new Date(String(b.validFrom)),
      validUntil: new Date(String(b.validUntil)),
    },
    include: { provider: { select: { id: true, name: true, code: true } } },
  });
  await setMeta('contract_meta', created.id, {
    copayPct: Number(b.copayPct ?? 10),
    discountPct: Number(b.discountPct ?? 10),
    creditLimit: Number(b.creditLimit ?? 150000),
    slaTurnaroundDays: Number(b.slaTurnaroundDays ?? 21),
    contactName: b.contactName || undefined,
    contactEmail: b.contactEmail || undefined,
    contactPhone: b.contactPhone || undefined,
    fileName: b.fileName || undefined,
    rateCard: Array.isArray(b.rateCard) ? b.rateCard : undefined,
  });
  await writeAudit(req, 'CREATE', 'PayerContract', created.id, null, created);
  return ok(res, created, 201);
});

router.patch('/payer-contracts/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const existing = await prisma.payerContract.findUnique({ where: { id } });
  if (!existing) return fail(res, 'Contract not found', 404);
  const b = req.body ?? {};
  const updated = await prisma.payerContract.update({
    where: { id },
    data: {
      ...(b.providerId ? { providerId: String(b.providerId) } : {}),
      ...(b.name !== undefined ? { name: String(b.name).trim() } : {}),
      ...(b.feeSchedule !== undefined ? { feeSchedule: String(b.feeSchedule) } : {}),
      ...(b.validFrom ? { validFrom: new Date(String(b.validFrom)) } : {}),
      ...(b.validUntil ? { validUntil: new Date(String(b.validUntil)) } : {}),
    },
  });
  const prev = (await getMetaMap<ContractMeta>('contract_meta', [id])).get(id) ?? {};
  await setMeta('contract_meta', id, {
    ...prev,
    ...(b.copayPct !== undefined ? { copayPct: Number(b.copayPct) } : {}),
    ...(b.discountPct !== undefined ? { discountPct: Number(b.discountPct) } : {}),
    ...(b.creditLimit !== undefined ? { creditLimit: Number(b.creditLimit) } : {}),
    ...(b.slaTurnaroundDays !== undefined ? { slaTurnaroundDays: Number(b.slaTurnaroundDays) } : {}),
    ...(b.contactName !== undefined ? { contactName: String(b.contactName) } : {}),
    ...(b.contactEmail !== undefined ? { contactEmail: String(b.contactEmail) } : {}),
    ...(b.contactPhone !== undefined ? { contactPhone: String(b.contactPhone) } : {}),
    ...(b.fileName !== undefined ? { fileName: String(b.fileName) } : {}),
    ...(Array.isArray(b.rateCard) ? { rateCard: b.rateCard } : {}),
  });
  await writeAudit(req, 'UPDATE', 'PayerContract', id, existing, updated);
  return ok(res, updated);
});

router.delete('/payer-contracts/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  await prisma.payerContract.delete({ where: { id } });
  await writeAudit(req, 'DELETE', 'PayerContract', id);
  return ok(res, { deleted: true });
});

// 65–67. Quality & Accreditation, Consent Management, Grievances & Feedback
router.use(governanceRouter);

// 68–69. Clinical Audit & Statutory / Regulatory Reporting
router.use(complianceRouter);

// 70–72. Interop (HL7 / FHIR), Master Patient Index (MPI), Document Management (DMS)
router.use(interopRouter);

// 73–75. Mobile Apps / PWA, AI & Analytics Platform, IoT / Device Integration
router.use(techPlatformRouter);

// 76–79. CRM & Campaigns, Patient Education, Referrals, Health Packages
router.use(engagementRouter);

// 80. Recruitment / ATS
interface RecruitMeta {
  description?: string;
  salaryRange?: string;
  candidates?: { id: string; name: string; email: string; stage: 'APPLIED' | 'SCREENING' | 'INTERVIEW' | 'OFFER' | 'HIRED' | 'REJECTED'; interviewDate?: string; notes?: string }[];
}

router.get('/recruitment', async (_req, res) => {
  const [jobs, depts] = await Promise.all([
    prisma.recruitment.findMany({ orderBy: { createdAt: 'desc' } }),
    prisma.department.findMany({ where: { deletedAt: null }, select: { id: true, name: true, code: true } }),
  ]);
  const metaMap = await getMetaMap<RecruitMeta>('recruit_meta', jobs.map((j) => j.id));
  const deptMap = new Map(depts.map((d) => [d.name.toLowerCase(), d]));
  const enriched = jobs.map((j) => {
    const meta = metaMap.get(j.id) ?? {};
    const dept = deptMap.get(j.department.toLowerCase()) ?? null;
    const defaultCandidates = meta.candidates ?? [
      { id: `${j.id}-c1`, name: 'Samira Akter', email: 'samira.akter@example.com', stage: 'INTERVIEW' as const, interviewDate: new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10), notes: 'Strong clinical background' },
      { id: `${j.id}-c2`, name: 'David Bennett', email: 'david.bennett@example.com', stage: 'SCREENING' as const, notes: 'License verified' },
      { id: `${j.id}-c3`, name: 'Ruma Haque', email: 'ruma.haque@example.com', stage: 'APPLIED' as const },
    ];
    return {
      ...j,
      departmentId: dept?.id ?? null,
      departmentValid: Boolean(dept),
      description: meta.description ?? `Full-time ${j.jobTitle} joining our ${j.department} clinical team.`,
      salaryRange: meta.salaryRange ?? (/doctor|consultant|physician|surgeon|radiolog/i.test(j.jobTitle) ? '৳1,20,000 – ৳2,20,000 / mo' : '৳30,000 – ৳55,000 / mo'),
      candidates: defaultCandidates,
    };
  });
  return ok(res, enriched);
});

router.patch('/recruitment/:id/meta', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const existing = await prisma.recruitment.findUnique({ where: { id } });
  if (!existing) return fail(res, 'Job requisition not found', 404);
  const prev = (await getMetaMap<RecruitMeta>('recruit_meta', [id])).get(id) ?? {};
  const next: RecruitMeta = {
    description: req.body.description !== undefined ? String(req.body.description) : prev.description,
    salaryRange: req.body.salaryRange !== undefined ? String(req.body.salaryRange) : prev.salaryRange,
    candidates: Array.isArray(req.body.candidates) ? req.body.candidates : prev.candidates,
  };
  await setMeta('recruit_meta', id, next);
  if (Array.isArray(req.body.candidates)) {
    await prisma.recruitment.update({ where: { id }, data: { applicants: req.body.candidates.length } });
  }
  return ok(res, next);
});

// 81. Training & Competency
interface TrainingMeta { mandatory?: boolean; expiryDate?: string; fileName?: string; courseCode?: string }

router.get('/training', async (_req, res) => {
  const rows = await prisma.trainingRecord.findMany({
    include: { employee: { select: { id: true, firstName: true, lastName: true, employeeCode: true, designation: true, department: { select: { id: true, name: true } } } } },
    orderBy: { createdAt: 'desc' },
    take: 200,
  });
  const metaMap = await getMetaMap<TrainingMeta>('training_meta', rows.map((r) => r.id));
  const enriched = rows.map((r) => {
    const meta = metaMap.get(r.id) ?? {};
    return {
      ...r,
      employeeName: `${r.employee.firstName} ${r.employee.lastName} (${r.employee.employeeCode})`,
      departmentName: r.employee.department?.name ?? '—',
      mandatory: meta.mandatory ?? /BLS|ACLS|IPC|Fire|Safety|HIPAA|Hand/i.test(r.title),
      expiryDate: meta.expiryDate ?? (r.completedAt ? new Date(new Date(r.completedAt).getTime() + 365 * 86400000).toISOString() : null),
      fileName: meta.fileName ?? null,
    };
  });
  return ok(res, enriched);
});

router.post('/training', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.employeeId || !b.title) return fail(res, 'Employee and course title required', 400);
  const created = await prisma.trainingRecord.create({
    data: {
      employeeId: String(b.employeeId),
      title: String(b.title).trim(),
      category: String(b.category || 'Clinical Safety'),
      status: String(b.status || 'SCHEDULED'),
      score: b.score !== undefined && b.score !== '' ? Number(b.score) : null,
      completedAt: b.status === 'COMPLETED' ? (b.completedAt ? new Date(String(b.completedAt)) : new Date()) : null,
    },
  });
  await setMeta('training_meta', created.id, {
    mandatory: Boolean(b.mandatory),
    expiryDate: b.expiryDate || undefined,
    fileName: b.fileName || undefined,
  });
  await writeAudit(req, 'CREATE', 'TrainingRecord', created.id, null, created);
  return ok(res, created, 201);
});

router.patch('/training/:id', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const b = req.body ?? {};
  const updated = await prisma.trainingRecord.update({
    where: { id },
    data: {
      ...(b.title !== undefined ? { title: String(b.title).trim() } : {}),
      ...(b.category !== undefined ? { category: String(b.category) } : {}),
      ...(b.status !== undefined ? { status: String(b.status) } : {}),
      ...(b.score !== undefined ? { score: b.score === '' ? null : Number(b.score) } : {}),
      ...(b.status === 'COMPLETED' ? { completedAt: b.completedAt ? new Date(String(b.completedAt)) : new Date() } : {}),
    },
  });
  const prev = (await getMetaMap<TrainingMeta>('training_meta', [id])).get(id) ?? {};
  await setMeta('training_meta', id, {
    mandatory: b.mandatory !== undefined ? Boolean(b.mandatory) : prev.mandatory,
    expiryDate: b.expiryDate !== undefined ? b.expiryDate : prev.expiryDate,
    fileName: b.fileName !== undefined ? b.fileName : prev.fileName,
  });
  return ok(res, updated);
});

// 82. Credentialing & Privileging
interface CredMeta { licenseNumber?: string; issueDate?: string; fileName?: string; verifiedBy?: string; verifiedAt?: string; committeeApproved?: boolean }

router.get('/credentialing', async (_req, res) => {
  const [credentials, privileges, employees] = await Promise.all([
    prisma.credential.findMany({
      include: { employee: { select: { id: true, firstName: true, lastName: true, employeeCode: true, designation: true, licenseNumber: true, department: { select: { name: true } } } } },
      orderBy: { expiryDate: 'asc' },
    }),
    prisma.privilege.findMany({
      orderBy: { id: 'desc' },
    }),
    prisma.employee.findMany({
      select: { id: true, firstName: true, lastName: true, employeeCode: true, designation: true, department: { select: { name: true } } },
    }),
  ]);
  const empMap = new Map(employees.map((e) => [e.id, e]));
  const metaMap = await getMetaMap<CredMeta>('cred_meta', credentials.map((c) => c.id));
  const enrichedCreds = credentials.map((c) => {
    const meta = metaMap.get(c.id) ?? {};
    const daysLeft = c.expiryDate ? Math.ceil((new Date(c.expiryDate).getTime() - Date.now()) / 86400000) : null;
    return {
      ...c,
      employeeName: `${c.employee.firstName} ${c.employee.lastName} (${c.employee.employeeCode})`,
      departmentName: c.employee.department?.name ?? '—',
      licenseNumber: meta.licenseNumber ?? c.employee.licenseNumber ?? '—',
      issueDate: meta.issueDate ?? null,
      fileName: meta.fileName ?? null,
      verifiedBy: meta.verifiedBy ?? (c.verified ? 'credentialing@evercare-hms.com' : null),
      verifiedAt: meta.verifiedAt ?? null,
      committeeApproved: meta.committeeApproved ?? c.verified,
      daysToExpiry: daysLeft,
    };
  });
  const enrichedPrivs = privileges.map((p) => {
    const emp = empMap.get(p.employeeId);
    return {
      ...p,
      employeeName: emp ? `${emp.firstName} ${emp.lastName} (${emp.employeeCode})` : p.employeeId,
      departmentName: emp?.department?.name ?? '—',
    };
  });
  return ok(res, { credentials: enrichedCreds, privileges: enrichedPrivs });
});

router.post('/credentialing/credentials', async (req: AuthRequest, res) => {
  const b = req.body ?? {};
  if (!b.employeeId || !b.name || !b.issuer) return fail(res, 'Employee, credential name, and issuer required', 400);
  const created = await prisma.credential.create({
    data: {
      employeeId: String(b.employeeId),
      name: String(b.name).trim(),
      issuer: String(b.issuer).trim(),
      expiryDate: b.expiryDate ? new Date(String(b.expiryDate)) : null,
      verified: Boolean(b.verified),
    },
  });
  await setMeta('cred_meta', created.id, {
    licenseNumber: b.licenseNumber || undefined,
    issueDate: b.issueDate || undefined,
    fileName: b.fileName || undefined,
    committeeApproved: Boolean(b.committeeApproved),
    verifiedBy: b.verified ? req.user?.email : undefined,
    verifiedAt: b.verified ? new Date().toISOString() : undefined,
  });
  return ok(res, created, 201);
});

router.patch('/credentialing/credentials/:id/verify', async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const updated = await prisma.credential.update({ where: { id }, data: { verified: Boolean(req.body.verified ?? true) } });
  const prev = (await getMetaMap<CredMeta>('cred_meta', [id])).get(id) ?? {};
  await setMeta('cred_meta', id, {
    ...prev,
    verifiedBy: req.user?.email ?? 'credentialing@evercare-hms.com',
    verifiedAt: new Date().toISOString(),
    committeeApproved: req.body.committeeApproved !== undefined ? Boolean(req.body.committeeApproved) : prev.committeeApproved ?? true,
  });
  return ok(res, updated);
});

// 83. Workforce Analytics
router.get('/workforce-analytics', async (req, res) => {
  const days = Math.max(7, Math.min(90, Number(req.query.days ?? 14)));
  const todayStart = new Date();
  todayStart.setUTCHours(0, 0, 0, 0);
  const todayEnd = new Date(todayStart.getTime() + 86400000);
  const cutoff = new Date(todayStart);
  cutoff.setUTCDate(cutoff.getUTCDate() - days);

  const [empCount, onLeaveCount, presentCount, leaveCount, payrollRows, depts, attRows, credCount, trainingCount] = await Promise.all([
    prisma.employee.count({ where: { deletedAt: null, status: 'ACTIVE' } }),
    prisma.attendance.count({ where: { status: 'LEAVE', date: { gte: todayStart, lt: todayEnd } } }),
    prisma.attendance.count({ where: { status: 'PRESENT', date: { gte: cutoff } } }),
    prisma.leaveRequest.count({ where: { status: 'APPROVED' } }),
    prisma.payroll.findMany({ include: { employee: { select: { department: { select: { name: true } } } } } }),
    prisma.department.findMany({ where: { deletedAt: null }, include: { _count: { select: { employees: { where: { deletedAt: null } } } } } }),
    prisma.attendance.findMany({ where: { date: { gte: cutoff } }, orderBy: { date: 'asc' } }),
    prisma.credential.count({ where: { verified: true } }),
    prisma.trainingRecord.count({ where: { status: 'COMPLETED' } }),
  ]);

  const grossPayroll = payrollRows.reduce((s, p) => s + p.grossSalary, 0);
  const netPayroll = payrollRows.reduce((s, p) => s + p.netSalary, 0);
  const baseTotal = payrollRows.reduce((s, p) => s + p.baseSalary, 0);
  const allowancesTotal = payrollRows.reduce((s, p) => s + p.allowances, 0);
  const overtimeTotal = payrollRows.reduce((s, p) => s + p.overtimePay, 0);
  const deductionsTotal = payrollRows.reduce((s, p) => s + p.taxDeduction + p.pfDeduction, 0);

  const attByDay = new Map<string, { date: string; present: number; late: number; leave: number; overtime: number }>();
  for (const r of attRows) {
    const key = r.date.toISOString().slice(0, 10);
    const curr = attByDay.get(key) ?? { date: key, present: 0, late: 0, leave: 0, overtime: 0 };
    if (r.status === 'PRESENT') curr.present += 1;
    else if (r.status === 'LATE') curr.late += 1;
    else if (r.status === 'LEAVE') curr.leave += 1;
    if (!['LEAVE', 'ABSENT', 'HOLIDAY'].includes(r.status)) curr.overtime = Math.round((curr.overtime + Number(r.overtime ?? 0)) * 10) / 10;
    attByDay.set(key, curr);
  }

  return ok(res, {
    kpis: {
      activeHeadcount: empCount,
      onLeaveCount,
      presentMarks: presentCount,
      approvedLeaves: leaveCount,
      grossPayroll: Math.round(grossPayroll * 100) / 100,
      netPayroll: Math.round(netPayroll * 100) / 100,
      verifiedCredentials: credCount,
      completedTrainings: trainingCount,
      attendanceRate: attRows.length > 0 ? Math.round((attRows.filter((r) => r.status === 'PRESENT' || r.status === 'LATE').length / attRows.length) * 1000) / 10 : 0,
    },
    headcountByDept: depts.map((d) => ({ department: d.name, code: d.code, count: d._count.employees, budget: d.budget })),
    attendanceTrend: Array.from(attByDay.values()),
    payrollBreakdown: [
      { category: 'Base Salary', amount: Math.round(baseTotal * 100) / 100 },
      { category: 'Allowances', amount: Math.round(allowancesTotal * 100) / 100 },
      { category: 'Overtime Pay', amount: Math.round(overtimeTotal * 100) / 100 },
      { category: 'Tax & PF Deductions', amount: Math.round(deductionsTotal * 100) / 100 },
    ],
  });
});

// 84. Multi-Branch
router.get('/branches', async (_req, res) => ok(res, await prisma.branch.findMany({ include: { _count: { select: { users: true, departments: true, patients: true } } } })));

// 85. Offline Sync
router.get('/offline-sync', async (_req, res) => ok(res, [
  { store: 'Patients Directory Cache', status: 'SYNCED', strategy: 'Stale-While-Revalidate' },
  { store: 'Appointments Queue', status: 'SYNCED', strategy: 'Network-First + Retry' },
  { store: 'Drug Interaction Catalog', status: 'SYNCED', strategy: 'Cache-First' },
]));

// 86. Disaster Recovery & Continuity
router.get('/disaster-recovery', async (_req, res) => ok(res, {
  drills: await prisma.disasterRecoveryDrill.findMany({ orderBy: { drilledAt: 'desc' } }),
  backups: await prisma.backupLog.findMany({ orderBy: { createdAt: 'desc' }, take: 10 }),
}));

export default router;
