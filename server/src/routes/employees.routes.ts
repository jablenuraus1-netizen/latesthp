import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok, fail } from '../utils/response';
import { nextCode } from '../utils/codeGenerator';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { requireRoles } from '../middleware/rbac.middleware';
import { validateBody } from '../middleware/validate.middleware';
import { writeAudit } from '../middleware/audit.middleware';
import { sendSpreadsheet } from '../services/export.service';
import { employeeSchema } from '../validators/phase1.validators';
import { mapPrismaError, normalizeEmail, normalizeIdNumber, normalizePhone, sendDuplicate } from '../utils/duplicateCheck';

const router = Router();
router.use(authenticate);

router.get('/', async (req, res) => {
  const page = Math.max(1, Number(req.query.page ?? 1));
  const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 10)));
  const search = String(req.query.search ?? '').trim();
  const status = String(req.query.status ?? '').trim();
  const departmentId = String(req.query.departmentId ?? '').trim();

  const where = {
    deletedAt: null,
    ...(status ? { status } : {}),
    ...(departmentId ? { departmentId } : {}),
    ...(search
      ? {
          OR: [
            { firstName: { contains: search } },
            { lastName: { contains: search } },
            { email: { contains: search } },
            { employeeCode: { contains: search } },
            { designation: { contains: search } },
          ],
        }
      : {}),
  };

  const sortBy = String(req.query.sortBy ?? 'employeeCode');
  const sortDir: 'asc' | 'desc' = String(req.query.sortDir).toLowerCase() === 'desc' ? 'desc' : 'asc';
  const orderBy: any =
    sortBy === 'name'
      ? { firstName: sortDir }
      : sortBy === 'salary'
        ? { baseSalary: sortDir }
        : sortBy === 'status'
          ? { status: sortDir }
          : sortBy === 'hireDate'
            ? { hireDate: sortDir }
            : { employeeCode: sortDir };

  const [items, total] = await Promise.all([
    prisma.employee.findMany({
      where,
      skip: (page - 1) * limit,
      take: limit,
      orderBy,
      include: {
        department: { select: { id: true, name: true, code: true } },
        shifts: { take: 5, orderBy: { date: 'desc' } },
        credentials: { take: 8 },
        trainingRecords: { take: 5 },
      },
    }),
    prisma.employee.count({ where }),
  ]);
  return ok(res, { items, total, page, limit, totalPages: Math.ceil(total / limit) });
});

router.get('/export/csv', requireRoles('ADMIN', 'HR'), async (_req, res) => {
  const rows = await prisma.employee.findMany({
    where: { deletedAt: null },
    include: { department: { select: { name: true } } },
  });
  sendSpreadsheet(
    res,
    rows.map((e) => ({
      Code: e.employeeCode,
      Name: `${e.firstName} ${e.lastName}`,
      Email: e.email,
      Phone: e.phone,
      Department: e.department?.name ?? '',
      Designation: e.designation,
      Status: e.status,
      BaseSalary: e.baseSalary,
      ConsultationFeeBDT: e.consultationFee,
      FollowUpFeeBDT: e.followUpFee,
    })),
    'employees-export',
  );
});

router.get('/:id', async (req, res) => {
  const emp = await prisma.employee.findUnique({
    where: { id: String(req.params.id) },
    include: {
      department: true,
      attendances: { take: 30, orderBy: { date: 'desc' } },
      leaveRequests: { take: 15, orderBy: { createdAt: 'desc' } },
      leaveBalances: true,
      payrolls: { take: 12, orderBy: [{ year: 'desc' }, { month: 'desc' }] },
      shifts: { take: 14, orderBy: { date: 'desc' } },
      credentials: { orderBy: { expiryDate: 'asc' } },
      privileges: true,
      trainingRecords: { orderBy: { completedAt: 'desc' } },
      performanceReviews: true,
      documents: true,
    },
  });
  if (!emp || emp.deletedAt) return fail(res, 'Employee not found', 404);
  return ok(res, emp);
});

async function findEmployeeDuplicate(
  input: { email?: string; phone?: string; licenseNumber?: string | null },
  excludeId?: string,
) {
  const normEmail = normalizeEmail(input.email);
  const normPhone = normalizePhone(input.phone);
  const normLic = normalizeIdNumber(input.licenseNumber);
  const rows = await prisma.employee.findMany({
    where: excludeId ? { id: { not: excludeId } } : undefined,
    select: { id: true, employeeCode: true, firstName: true, lastName: true, email: true, phone: true, licenseNumber: true, deletedAt: true },
  });
  for (const e of rows) {
    const reasons: string[] = [];
    if (normEmail && normalizeEmail(e.email) === normEmail) reasons.push('Email');
    if (normPhone.length >= 6 && normalizePhone(e.phone) === normPhone) reasons.push('Phone');
    if (normLic.length >= 4 && e.licenseNumber && normalizeIdNumber(e.licenseNumber) === normLic) reasons.push('License Number');
    if (reasons.length > 0) return { employee: e, reasons };
  }
  return null;
}

router.post('/', requireRoles('ADMIN', 'HR'), validateBody(employeeSchema), async (req: AuthRequest, res) => {
  const dup = await findEmployeeDuplicate({
    email: req.body.email,
    phone: req.body.phone,
    licenseNumber: req.body.licenseNumber,
  });
  if (dup) {
    const e = dup.employee;
    return sendDuplicate(
      res,
      `Duplicate staff/doctor record: ${e.firstName} ${e.lastName} (${e.employeeCode}) already uses this ${dup.reasons.join(', ')}.`,
      { entity: 'Employee', existingId: e.id, existingCode: e.employeeCode, existingLabel: `${e.firstName} ${e.lastName}`, matchReasons: dup.reasons },
    );
  }
  try {
    const employeeCode = await nextCode('EMP');
    const created = await prisma.employee.create({
      data: {
        ...req.body,
        email: normalizeEmail(req.body.email),
        avatarUrl: req.body.avatarUrl ? String(req.body.avatarUrl).trim() : null,
        employeeCode,
      },
    });
    await writeAudit(req, 'CREATE', 'Employee', created.id, null, created);
    return ok(res, created, 201);
  } catch (err) {
    const mapped = mapPrismaError(err, 'staff record');
    if (mapped) return mapped.isDuplicate ? sendDuplicate(res, mapped.message) : fail(res, mapped.message, mapped.status);
    throw err;
  }
});

router.patch('/:id', requireRoles('ADMIN', 'HR'), async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const before = await prisma.employee.findUnique({ where: { id } });
  if (!before) return fail(res, 'Employee not found', 404);
  const dup = await findEmployeeDuplicate(
    {
      email: req.body.email ?? before.email,
      phone: req.body.phone ?? before.phone,
      licenseNumber: req.body.licenseNumber !== undefined ? req.body.licenseNumber : before.licenseNumber,
    },
    id,
  );
  if (dup) {
    const e = dup.employee;
    return sendDuplicate(
      res,
      `Duplicate staff/doctor record: ${e.firstName} ${e.lastName} (${e.employeeCode}) already uses this ${dup.reasons.join(', ')}.`,
      { entity: 'Employee', existingId: e.id, existingCode: e.employeeCode, existingLabel: `${e.firstName} ${e.lastName}`, matchReasons: dup.reasons },
    );
  }
  try {
    const patchData: any = { ...req.body };
    if ('avatarUrl' in patchData) {
      patchData.avatarUrl = patchData.avatarUrl ? String(patchData.avatarUrl).trim() : null;
    }
    if ('departmentId' in patchData && !patchData.departmentId) {
      patchData.departmentId = null;
    }
    for (const numField of ['baseSalary', 'consultationFee', 'followUpFee'] as const) {
      if (numField in patchData) {
        const n = Number(patchData[numField]);
        if (!Number.isFinite(n) || n < 0) return fail(res, `Invalid ${numField}`, 400);
        patchData[numField] = n;
      }
    }
    const updated = await prisma.employee.update({ where: { id }, data: patchData });
    await writeAudit(req, 'UPDATE', 'Employee', updated.id, before, updated);
    return ok(res, updated);
  } catch (err) {
    const mapped = mapPrismaError(err, 'staff record');
    if (mapped) return mapped.isDuplicate ? sendDuplicate(res, mapped.message) : fail(res, mapped.message, mapped.status);
    throw err;
  }
});

router.delete('/:id', requireRoles('ADMIN', 'HR'), async (req: AuthRequest, res) => {
  const before = await prisma.employee.findUnique({ where: { id: String(req.params.id) } });
  if (!before) return fail(res, 'Employee not found', 404);
  await prisma.employee.update({
    where: { id: String(req.params.id) },
    data: { deletedAt: new Date(), status: 'TERMINATED', deactivationReason: String(req.body?.reason ?? 'Deactivated') },
  });
  await writeAudit(req, 'DELETE', 'Employee', before.id, before, null);
  return ok(res, { deleted: true });
});

export default router;
