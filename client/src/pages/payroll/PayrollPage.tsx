import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, CreditCard, Download, FileText, Plus, Search } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal, downloadAuthFile } from '../../components/ui/QuickModal';
import { fmtCurrency, fmtEnum, sortByNameAsc } from '../../lib/utils';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function PayrollPage() {
  const qc = useQueryClient();
  const now = new Date();
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());

  const [search, setSearch] = useState('');
  const [periodFilter, setPeriodFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [deptFilter, setDeptFilter] = useState('ALL');

  const { data: items = [], isLoading } = useQuery<any[]>({
    queryKey: ['payroll'],
    queryFn: () => apiFetch('/payroll'),
  });

  const periods = useMemo(() => {
    const set = new Set<string>();
    items.forEach((p) => set.add(`${p.year}-${String(p.month).padStart(2, '0')}`));
    return Array.from(set).sort().reverse();
  }, [items]);

  const departments = useMemo(() => {
    const set = new Set<string>();
    items.forEach((p) => {
      if (p.employee?.department?.name) set.add(p.employee.department.name);
    });
    return sortByNameAsc(Array.from(set));
  }, [items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((p) => {
      const pKey = `${p.year}-${String(p.month).padStart(2, '0')}`;
      if (periodFilter !== 'ALL' && pKey !== periodFilter) return false;
      if (statusFilter !== 'ALL' && p.status !== statusFilter) return false;
      if (deptFilter !== 'ALL' && p.employee?.department?.name !== deptFilter) return false;
      if (!q) return true;
      const hay = [
        p.employee?.firstName,
        p.employee?.lastName,
        p.employee?.employeeCode,
        p.employee?.designation,
        p.employee?.department?.name,
      ].filter(Boolean).join(' ').toLowerCase();
      return hay.includes(q);
    });
  }, [items, search, periodFilter, statusFilter, deptFilter]);

  const totals = useMemo(() => {
    return filtered.reduce(
      (acc, p) => {
        acc.base += Number(p.baseSalary ?? 0);
        acc.allowances += Number(p.allowances ?? 0);
        acc.overtime += Number(p.overtimePay ?? 0);
        acc.gross += Number(p.grossSalary ?? 0);
        acc.deductions += Number(p.taxDeduction ?? 0) + Number(p.pfDeduction ?? 0);
        acc.tax += Number(p.taxDeduction ?? 0);
        acc.pf += Number(p.pfDeduction ?? 0);
        acc.net += Number(p.netSalary ?? 0);
        return acc;
      },
      { base: 0, allowances: 0, overtime: 0, gross: 0, deductions: 0, tax: 0, pf: 0, net: 0 },
    );
  }, [filtered]);

  const genMut = useMutation({
    mutationFn: () =>
      apiFetch<any>('/payroll/generate', {
        method: 'POST',
        body: JSON.stringify({ month: Number(month), year: Number(year) }),
      }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['payroll'] });
      setOpen(false);
      toast.success(`Payroll generated for ${res?.count ?? 0} ${(res?.count ?? 0) === 1 ? 'employee' : 'employees'}.`);
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to generate payroll'),
  });

  const statusMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiFetch(`/payroll/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
    onSuccess: (_res, vars) => {
      qc.invalidateQueries({ queryKey: ['payroll'] });
      toast.success(`Payroll marked as ${fmtEnum(vars.status)}.`);
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to update payroll status'),
  });

  const formatPeriod = (m: number, y: number) => `${MONTHS[m - 1] ?? m} ${y}`;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Payroll</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Generate monthly payroll runs with overtime &amp; deductions, approve payouts, download payslips, and export bank CSV.
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="secondary"
            onClick={() => downloadAuthFile('/api/payroll/export/bank-csv', 'payroll-bank-export.csv')}
          >
            <Download className="h-4 w-4" /> Bank CSV
          </Button>
          <Button onClick={() => setOpen(true)}>
            <Plus className="h-4 w-4" /> Generate Payroll
          </Button>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Gross Payroll</p>
          <p className="text-xl font-bold text-slate-900 dark:text-slate-100 mt-1">{fmtCurrency(totals.gross)}</p>
          <p className="text-[11px] text-slate-500 mt-0.5">{filtered.length} {filtered.length === 1 ? 'payslip' : 'payslips'} shown</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-emerald-600">Net Payable</p>
          <p className="text-xl font-bold text-emerald-600 mt-1">{fmtCurrency(totals.net)}</p>
          <p className="text-[11px] text-slate-500 mt-0.5">After tax &amp; PF deductions</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-blue-600">Overtime &amp; Allowances</p>
          <p className="text-xl font-bold text-blue-600 mt-1">{fmtCurrency(totals.allowances + totals.overtime)}</p>
          <p className="text-[11px] text-slate-500 mt-0.5">OT: {fmtCurrency(totals.overtime)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-rose-600">Total Deductions</p>
          <p className="text-xl font-bold text-rose-600 mt-1">{fmtCurrency(totals.deductions)}</p>
          <p className="text-[11px] text-slate-500 mt-0.5">Tax: {fmtCurrency(totals.tax)} · PF: {fmtCurrency(totals.pf)}</p>
        </Card>
      </div>

      {/* Filters */}
      <Card className="p-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, code, role..."
              className="pl-9"
            />
          </div>
          <Select value={periodFilter} onChange={(e) => setPeriodFilter(e.target.value)}>
            <option value="ALL">All Periods</option>
            {periods.map((key) => {
              const [y, m] = key.split('-').map(Number);
              return <option key={key} value={key}>{formatPeriod(m, y)}</option>;
            })}
          </Select>
          <Select value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)}>
            <option value="ALL">All Departments</option>
            {departments.map((d) => <option key={d} value={d}>{d}</option>)}
          </Select>
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="ALL">All Statuses</option>
            {sortByNameAsc(['APPROVED', 'DRAFT', 'PAID', 'PENDING'], fmtEnum).map((st) => (
              <option key={st} value={st}>{fmtEnum(st)}</option>
            ))}
          </Select>
        </div>
      </Card>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          {isLoading ? (
            <p className="p-6 text-sm text-slate-500">Loading payroll...</p>
          ) : filtered.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">No payroll records match your filters.</p>
          ) : (
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500 bg-slate-50 dark:bg-slate-800/50">
                  <th className="px-2 py-2">Employee</th>
                  <th className="px-2 py-2">Role &amp; Dept</th>
                  <th className="px-2 py-2">Period</th>
                  <th className="px-2 py-2 text-right">Base</th>
                  <th className="px-2 py-2 text-right">Allow.</th>
                  <th className="px-2 py-2 text-right">OT</th>
                  <th className="px-2 py-2 text-right">Tax+PF</th>
                  <th className="px-2 py-2 text-right">Gross</th>
                  <th className="px-2 py-2 text-right">Net</th>
                  <th className="px-2 py-2">Status</th>
                  <th className="px-2 py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((p: any) => {
                  const deductions = Number(p.taxDeduction ?? 0) + Number(p.pfDeduction ?? 0);
                  return (
                    <tr key={p.id} className="border-b border-slate-100 dark:border-slate-800/60 hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="px-2 py-2 max-w-[115px] leading-tight">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {p.employee?.firstName} {p.employee?.lastName}
                        </div>
                      </td>
                      <td className="px-2 py-2 text-[11px] max-w-[125px] leading-tight">
                        <div className="font-medium text-slate-700 dark:text-slate-300">{p.employee?.designation ?? '—'}</div>
                        <div className="text-slate-500">{p.employee?.department?.name ?? '—'}</div>
                      </td>
                      <td className="px-2 py-2 text-[11px] font-medium leading-tight">{formatPeriod(p.month, p.year)}</td>
                      <td className="px-2 py-2 text-right tabular-nums whitespace-nowrap text-slate-700 dark:text-slate-300">{fmtCurrency(p.baseSalary)}</td>
                      <td className="px-2 py-2 text-right tabular-nums whitespace-nowrap text-slate-700 dark:text-slate-300">{fmtCurrency(p.allowances)}</td>
                      <td className="px-2 py-2 text-right tabular-nums whitespace-nowrap text-blue-600">{fmtCurrency(p.overtimePay)}</td>
                      <td className="px-2 py-2 text-right tabular-nums whitespace-nowrap text-rose-600" title={`Tax: ${fmtCurrency(p.taxDeduction)} | PF: ${fmtCurrency(p.pfDeduction)}`}>
                        -{fmtCurrency(deductions)}
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums whitespace-nowrap font-medium">{fmtCurrency(p.grossSalary)}</td>
                      <td className="px-2 py-2 text-right tabular-nums whitespace-nowrap font-semibold text-emerald-700 dark:text-emerald-400">
                        {fmtCurrency(p.netSalary)}
                      </td>
                      <td className="px-2 py-2 whitespace-nowrap">
                        <Badge tone={p.status === 'PAID' ? 'emerald' : p.status === 'APPROVED' ? 'blue' : 'amber'}>
                          {fmtEnum(p.status)}
                        </Badge>
                      </td>
                      <td className="px-2 py-2">
                        <div className="flex items-center justify-end gap-1 flex-nowrap">
                          {(p.status === 'DRAFT' || p.status === 'PENDING') && (
                            <Button
                              variant="secondary"
                              className="px-1.5 py-1 text-[11px] border-emerald-300 text-emerald-700 hover:bg-emerald-50 whitespace-nowrap"
                              disabled={statusMut.isPending}
                              onClick={() => statusMut.mutate({ id: p.id, status: 'APPROVED' })}
                            >
                              <CheckCircle2 className="h-3 w-3" /> Approve
                            </Button>
                          )}
                          {p.status === 'APPROVED' && (
                            <Button
                              variant="secondary"
                              title="Mark Paid"
                              className="px-1.5 py-1 text-[11px] border-emerald-300 text-emerald-700 hover:bg-emerald-50 whitespace-nowrap"
                              disabled={statusMut.isPending}
                              onClick={() => statusMut.mutate({ id: p.id, status: 'PAID' })}
                            >
                              <CreditCard className="h-3 w-3" /> Paid
                            </Button>
                          )}
                          <Button
                            variant="secondary"
                            title="Payslip PDF"
                            className="px-1.5 py-1 text-[11px] whitespace-nowrap"
                            onClick={() =>
                              downloadAuthFile(
                                `/api/payroll/${p.id}/payslip`,
                                `payslip-${p.employee?.employeeCode ?? p.id}-${p.year}-${p.month}.pdf`,
                              )
                            }
                          >
                            <FileText className="h-3 w-3" /> PDF
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 font-semibold text-xs">
                  <td colSpan={3} className="px-2 py-2.5 text-slate-700 dark:text-slate-200">
                    Totals ({filtered.length} record{filtered.length === 1 ? '' : 's'})
                  </td>
                  <td className="px-2 py-2.5 text-right tabular-nums whitespace-nowrap">{fmtCurrency(totals.base)}</td>
                  <td className="px-2 py-2.5 text-right tabular-nums whitespace-nowrap">{fmtCurrency(totals.allowances)}</td>
                  <td className="px-2 py-2.5 text-right tabular-nums whitespace-nowrap text-blue-600">{fmtCurrency(totals.overtime)}</td>
                  <td className="px-2 py-2.5 text-right tabular-nums whitespace-nowrap text-rose-600">-{fmtCurrency(totals.deductions)}</td>
                  <td className="px-2 py-2.5 text-right tabular-nums whitespace-nowrap">{fmtCurrency(totals.gross)}</td>
                  <td className="px-2 py-2.5 text-right tabular-nums whitespace-nowrap text-emerald-700 dark:text-emerald-400">{fmtCurrency(totals.net)}</td>
                  <td colSpan={2} />
                </tr>
              </tfoot>
            </table>
          )}
        </div>
      </Card>

      {open && (
        <QuickModal title="Generate Monthly Payroll" onClose={() => setOpen(false)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); genMut.mutate(); }}>
            <p className="text-xs text-slate-500">
              Automatically calculates base salary, 15% allowances, overtime pay from attendance logs, and tax/PF deductions for all active staff.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Month</label>
                <Select value={String(month)} onChange={(e) => setMonth(Number(e.target.value))}>
                  {MONTHS.map((mName, idx) => (
                    <option key={mName} value={idx + 1}>{mName}</option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Year</label>
                <Input required type="number" min={2020} max={2035} value={year} onChange={(e) => setYear(Number(e.target.value))} />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={genMut.isPending}>
                {genMut.isPending ? 'Generating...' : 'Generate Payroll'}
              </Button>
            </div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
