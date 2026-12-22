import { Router } from 'express';
import { prisma } from '../utils/prisma';
import { ok, fail } from '../utils/response';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { requireRoles } from '../middleware/rbac.middleware';
import { validateBody } from '../middleware/validate.middleware';
import { writeAudit } from '../middleware/audit.middleware';
import { streamHospitalPdf } from '../services/pdf.service';
import { sendSpreadsheet } from '../services/export.service';
import { payrollGenerateSchema } from '../validators/phase1.validators';

const router = Router();
router.use(authenticate);

router.get('/', async (req, res) => {
  const month = req.query.month ? Number(req.query.month) : undefined;
  const year = req.query.year ? Number(req.query.year) : undefined;
  const items = await prisma.payroll.findMany({
    where: { ...(month ? { month } : {}), ...(year ? { year } : {}) },
    include: {
      employee: {
        select: {
          firstName: true,
          lastName: true,
          employeeCode: true,
          designation: true,
          bankAccount: true,
          department: { select: { id: true, name: true } },
        },
      },
    },
    orderBy: [{ year: 'desc' }, { month: 'desc' }, { employee: { employeeCode: 'asc' } }],
  });
  return ok(res, items);
});

router.post('/generate', requireRoles('ADMIN', 'HR', 'ACCOUNTANT'), validateBody(payrollGenerateSchema), async (req: AuthRequest, res) => {
  const { month, year } = req.body as { month: number; year: number };
  const employees = await prisma.employee.findMany({ where: { deletedAt: null, status: 'ACTIVE' } });
  const startMonth = new Date(year, month - 1, 1);
  const endMonth = new Date(year, month, 0, 23, 59, 59, 999);
  const generated = [];
  for (const emp of employees) {
    const otRows = await prisma.attendance.findMany({
      where: { employeeId: emp.id, date: { gte: startMonth, lte: endMonth }, status: { notIn: ['LEAVE', 'ABSENT', 'HOLIDAY'] } },
      select: { overtime: true },
    });
    const otHours = otRows.reduce((s, r) => s + Number(r.overtime ?? 0), 0);
    const hourlyRate = emp.baseSalary / 176;
    const overtimePay = Math.round(otHours * hourlyRate * 1.5);
    const allowances = Math.round(emp.baseSalary * 0.15);
    const grossSalary = emp.baseSalary + allowances + overtimePay;
    const taxDeduction = Math.round(grossSalary * 0.08);
    const pfDeduction = Math.round(emp.baseSalary * 0.05);
    const netSalary = grossSalary - taxDeduction - pfDeduction;
    const p = await prisma.payroll.upsert({
      where: { employeeId_month_year: { employeeId: emp.id, month, year } },
      update: {},
      create: {
        employeeId: emp.id,
        month,
        year,
        baseSalary: emp.baseSalary,
        allowances,
        overtimePay,
        grossSalary,
        taxDeduction,
        pfDeduction,
        netSalary,
        status: 'DRAFT',
      },
    });
    generated.push(p);
  }
  await writeAudit(req, 'CREATE', 'PayrollBatch', `${year}-${month}`, null, { count: generated.length });
  return ok(res, { count: generated.length, month, year }, 201);
});

router.patch('/:id/status', requireRoles('ADMIN', 'HR', 'ACCOUNTANT'), async (req: AuthRequest, res) => {
  const status = String(req.body.status ?? '');
  if (!['APPROVED', 'PAID'].includes(status)) return fail(res, 'Invalid payroll status transition', 400);
  const updated = await prisma.payroll.update({
    where: { id: String(req.params.id) },
    data: { status, ...(status === 'PAID' ? { paidAt: new Date() } : {}) },
  });
  await writeAudit(req, 'UPDATE', 'Payroll', updated.id, null, updated);
  return ok(res, updated);
});

router.get('/:id/payslip', async (req, res) => {
  const p = await prisma.payroll.findUnique({ where: { id: String(req.params.id) }, include: { employee: { include: { department: true } } } });
  if (!p) return fail(res, 'Payroll record not found', 404);
  streamHospitalPdf(res, `payslip-${p.employee.employeeCode}-${p.year}-${p.month}`, `Salary Payslip (${p.month}/${p.year})`, (doc) => {
    doc.text(`Employee: ${p.employee.firstName} ${p.employee.lastName} (${p.employee.employeeCode})`);
    doc.text(`Role: ${p.employee.designation} | Department: ${p.employee.department?.name ?? '—'}`);
    doc.text(`Bank Account: ${p.employee.bankAccount ?? 'N/A'}`);
    doc.moveDown();
    doc.text(`Base Salary: BDT ${p.baseSalary.toLocaleString('en-BD', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
    doc.text(`Allowances: BDT ${p.allowances.toLocaleString('en-BD', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
    doc.text(`Overtime Pay: BDT ${p.overtimePay.toLocaleString('en-BD', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
    doc.text(`Gross Salary: BDT ${p.grossSalary.toLocaleString('en-BD', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
    doc.text(`Tax Deduction: -BDT ${p.taxDeduction.toLocaleString('en-BD', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
    doc.text(`PF Deduction: -BDT ${p.pfDeduction.toLocaleString('en-BD', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
    doc.moveDown();
    doc.font('Helvetica-Bold').fontSize(12).text(`Net Payable: BDT ${p.netSalary.toLocaleString('en-BD', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
  });
});

router.get('/export/bank-csv', requireRoles('ADMIN', 'HR', 'ACCOUNTANT'), async (_req, res) => {
  const rows = await prisma.payroll.findMany({ include: { employee: { include: { department: true } } } });
  sendSpreadsheet(
    res,
    rows.map((p) => ({
      EmployeeCode: p.employee.employeeCode,
      Name: `${p.employee.firstName} ${p.employee.lastName}`,
      Department: p.employee.department?.name ?? '',
      Role: p.employee.designation,
      BankAccount: p.employee.bankAccount ?? '',
      Period: `${p.month}/${p.year}`,
      GrossSalary: p.grossSalary.toFixed(2),
      NetSalary: p.netSalary.toFixed(2),
      Status: p.status,
    })),
    'payroll-bank-export',
  );
});

export default router;
