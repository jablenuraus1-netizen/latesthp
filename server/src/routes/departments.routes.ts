import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok, fail } from '../utils/response';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { requireRoles } from '../middleware/rbac.middleware';
import { validateBody } from '../middleware/validate.middleware';
import { writeAudit } from '../middleware/audit.middleware';
import { departmentSchema } from '../validators/phase1.validators';
import { mapPrismaError, normalizeText, sendDuplicate } from '../utils/duplicateCheck';

const router = Router();
router.use(authenticate);

interface DeptMeta { costCenter?: string; location?: string }
const metaKey = (id: string) => `dept_meta:${id}`;

async function readMetaMap(ids: string[]): Promise<Map<string, DeptMeta>> {
  if (ids.length === 0) return new Map();
  const rows = await prisma.setting.findMany({ where: { key: { in: ids.map(metaKey) } } });
  const map = new Map<string, DeptMeta>();
  for (const r of rows) {
    try { map.set(r.key.replace('dept_meta:', ''), JSON.parse(r.value)); } catch { /* ignore */ }
  }
  return map;
}

router.get('/', async (_req, res) => {
  const [items, employees] = await Promise.all([
    prisma.department.findMany({
      where: { deletedAt: null },
      include: {
        employees: {
          where: { deletedAt: null },
          select: { id: true, employeeCode: true, firstName: true, lastName: true, designation: true, status: true },
          orderBy: { employeeCode: 'asc' },
        },
        _count: { select: { employees: { where: { deletedAt: null } } } },
      },
      orderBy: { name: 'asc' },
    }),
    prisma.employee.findMany({
      where: { deletedAt: null },
      select: { id: true, firstName: true, lastName: true, employeeCode: true, designation: true },
    }),
  ]);
  const empMap = new Map(employees.map((e) => [e.id, e]));
  const metaMap = await readMetaMap(items.map((d) => d.id));
  const enriched = items.map((d) => {
    const head = d.headId ? empMap.get(d.headId) ?? null : null;
    const meta = metaMap.get(d.id) ?? {};
    return {
      ...d,
      head,
      headName: head ? `${head.firstName} ${head.lastName}` : null,
      costCenter: meta.costCenter ?? `CC-${d.code}`,
      location: meta.location ?? 'Main Hospital Campus',
    };
  });
  return ok(res, enriched);
});

async function findDeptDuplicate(code: string | undefined, name: string | undefined, excludeId?: string) {
  const normCode = normalizeText(code);
  const normName = normalizeText(name);
  const rows = await prisma.department.findMany({
    where: excludeId ? { id: { not: excludeId } } : undefined,
    select: { id: true, code: true, name: true },
  });
  for (const d of rows) {
    const reasons: string[] = [];
    if (normCode && normalizeText(d.code) === normCode) reasons.push('Code');
    if (normName && normalizeText(d.name) === normName) reasons.push('Name');
    if (reasons.length > 0) return { dept: d, reasons };
  }
  return null;
}

router.post('/', requireRoles('ADMIN', 'HR'), validateBody(departmentSchema), async (req: AuthRequest, res) => {
  const { costCenter, location, ...data } = req.body ?? {};
  const dup = await findDeptDuplicate(data.code, data.name);
  if (dup) {
    return sendDuplicate(
      res,
      `Duplicate department: "${dup.dept.name}" (${dup.dept.code}) already matches on ${dup.reasons.join(' & ')}.`,
      { entity: 'Department', existingId: dup.dept.id, existingCode: dup.dept.code, existingLabel: dup.dept.name, matchReasons: dup.reasons },
    );
  }
  try {
    const created = await prisma.department.create({ data: { ...data, code: String(data.code).trim().toUpperCase(), name: String(data.name).trim() } });
    if (costCenter || location) {
      await prisma.setting.upsert({
        where: { key: metaKey(created.id) },
        update: { value: JSON.stringify({ costCenter, location }) },
        create: { key: metaKey(created.id), value: JSON.stringify({ costCenter, location }), group: 'META' },
      });
    }
    await writeAudit(req, 'CREATE', 'Department', created.id, null, created);
    return ok(res, created, 201);
  } catch (err) {
    const mapped = mapPrismaError(err, 'department');
    if (mapped) return mapped.isDuplicate ? sendDuplicate(res, mapped.message) : fail(res, mapped.message, mapped.status);
    throw err;
  }
});

router.patch('/:id', requireRoles('ADMIN', 'HR'), async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const before = await prisma.department.findUnique({ where: { id } });
  if (!before) return fail(res, 'Department not found', 404);
  const { costCenter, location, ...rest } = req.body ?? {};
  const dup = await findDeptDuplicate(rest.code ?? before.code, rest.name ?? before.name, id);
  if (dup) {
    return sendDuplicate(
      res,
      `Duplicate department: "${dup.dept.name}" (${dup.dept.code}) already matches on ${dup.reasons.join(' & ')}.`,
      { entity: 'Department', existingId: dup.dept.id, existingCode: dup.dept.code, existingLabel: dup.dept.name, matchReasons: dup.reasons },
    );
  }
  try {
    const updated = await prisma.department.update({ where: { id }, data: rest });
    if (costCenter !== undefined || location !== undefined) {
      const prev = (await readMetaMap([id])).get(id) ?? {};
      await prisma.setting.upsert({
        where: { key: metaKey(id) },
        update: { value: JSON.stringify({ costCenter: costCenter ?? prev.costCenter, location: location ?? prev.location }) },
        create: { key: metaKey(id), value: JSON.stringify({ costCenter: costCenter ?? prev.costCenter, location: location ?? prev.location }), group: 'META' },
      });
    }
    await writeAudit(req, 'UPDATE', 'Department', updated.id, before, updated);
    return ok(res, updated);
  } catch (err) {
    const mapped = mapPrismaError(err, 'department');
    if (mapped) return mapped.isDuplicate ? sendDuplicate(res, mapped.message) : fail(res, mapped.message, mapped.status);
    throw err;
  }
});

router.delete('/:id', requireRoles('ADMIN', 'HR'), async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const assignedCount = await prisma.employee.count({ where: { departmentId: id, deletedAt: null } });
  if (assignedCount > 0) {
    return fail(res, `Cannot delete department with ${assignedCount} active staff member(s). Reassign staff first.`, 409);
  }
  await prisma.department.update({ where: { id }, data: { deletedAt: new Date(), isActive: false } });
  await writeAudit(req, 'DELETE', 'Department', id);
  return ok(res, { deleted: true });
});

export default router;
