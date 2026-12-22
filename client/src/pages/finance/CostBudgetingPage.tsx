import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, DollarSign, FileDown, Pencil, Plus, Search, Trash2, TrendingDown, TrendingUp } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal } from '../../components/ui/QuickModal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { downloadCsvFile, fmtCurrency, sortByNameAsc } from '../../lib/utils';

export function CostBudgetingPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [yearFilter, setYearFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [delTarget, setDelTarget] = useState<any | null>(null);
  const [form, setForm] = useState({ departmentId: '', fiscalYear: '2026', allocated: '50000', spent: '0' });

  const { data: budgets = [], isLoading } = useQuery<any[]>({ queryKey: ['enterprise', 'cost-accounting'], queryFn: () => apiFetch('/enterprise/cost-accounting') });
  const { data: departments = [] } = useQuery<any[]>({ queryKey: ['departments'], queryFn: () => apiFetch('/departments') });

  const sortedDepartments = useMemo(() => sortByNameAsc(departments, (d) => d.name ?? ''), [departments]);
  const years = useMemo(() => Array.from(new Set(budgets.map((b) => String(b.fiscalYear)))).sort(), [budgets]);
  const fiscalYearOptions = useMemo(() => ['2023', '2024', '2025', '2026', '2027', '2028'], []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return budgets.filter((b) => {
      if (yearFilter && String(b.fiscalYear) !== yearFilter) return false;
      if (!q) return true;
      return `${b.department?.name ?? b.departmentName ?? ''} ${b.department?.code ?? ''} ${b.fiscalYear}`.toLowerCase().includes(q);
    });
  }, [budgets, search, yearFilter]);

  const kpis = useMemo(() => {
    const allocated = filtered.reduce((s, b) => s + Number(b.allocated), 0);
    const spent = filtered.reduce((s, b) => s + Number(b.spent), 0);
    const remaining = allocated - spent;
    const util = allocated > 0 ? Math.round((spent / allocated) * 1000) / 10 : 0;
    return { allocated, spent, remaining, util };
  }, [filtered]);

  const invalidate = () => qc.invalidateQueries({ queryKey: ['enterprise', 'cost-accounting'] });

  const saveMut = useMutation({
    mutationFn: () =>
      apiFetch(editing ? `/crud/budgets/${editing.id}` : '/crud/budgets', {
        method: editing ? 'PATCH' : 'POST',
        body: JSON.stringify({
          departmentId: form.departmentId,
          fiscalYear: Number(form.fiscalYear),
          allocated: Number(form.allocated),
          spent: Number(form.spent),
        }),
      }),
    onSuccess: () => { invalidate(); toast.success(editing ? 'Budget updated' : 'Department budget created'); setModalOpen(false); setEditing(null); },
    onError: (e: Error) => toast.error(e.message),
  });

  const delMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/crud/budgets/${id}`, { method: 'DELETE' }),
    onSuccess: () => { invalidate(); toast.success('Budget deleted'); setDelTarget(null); },
    onError: (e: Error) => toast.error(e.message),
  });

  const handleExport = () => {
    downloadCsvFile(
      'department-budgets.csv',
      ['Department', 'Code', 'Fiscal Year', 'Allocated (৳)', 'Spent (৳)', 'Remaining (৳)', 'Utilization (%)', 'Variance (৳)'],
      filtered.map((b) => [b.department?.name ?? '', b.department?.code ?? '', b.fiscalYear, Number(b.allocated).toFixed(2), Number(b.spent).toFixed(2), Number(b.remaining).toFixed(2), b.utilizationPct, Number(b.variance).toFixed(2)]),
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Cost &amp; Budgeting</h1>
          <p className="text-sm text-slate-500">Department fiscal budgets, actual spend tracking, utilization, and variance analysis.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={handleExport}><FileDown className="h-4 w-4" /> Export CSV</Button>
          <Button onClick={() => { setEditing(null); setForm({ departmentId: departments[0]?.id ?? '', fiscalYear: '2026', allocated: '50000', spent: '0' }); setModalOpen(true); }}>
            <Plus className="h-4 w-4" /> Add Budget
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card className="p-4 flex items-center gap-3"><DollarSign className="h-5 w-5 text-blue-600 shrink-0" /><div><p className="text-xs text-slate-500">Total Allocated</p><p className="text-xl font-bold">{fmtCurrency(kpis.allocated)}</p></div></Card>
        <Card className="p-4 flex items-center gap-3"><TrendingDown className="h-5 w-5 text-amber-600 shrink-0" /><div><p className="text-xs text-slate-500">Total Spent</p><p className="text-xl font-bold text-amber-600">{fmtCurrency(kpis.spent)}</p></div></Card>
        <Card className="p-4 flex items-center gap-3"><TrendingUp className="h-5 w-5 text-emerald-600 shrink-0" /><div><p className="text-xs text-slate-500">Remaining Balance</p><p className={`text-xl font-bold ${kpis.remaining >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>{fmtCurrency(kpis.remaining)}</p></div></Card>
        <Card className="p-4 flex items-center gap-3"><Building2 className="h-5 w-5 text-indigo-600 shrink-0" /><div><p className="text-xs text-slate-500">Overall Utilization</p><p className="text-xl font-bold">{kpis.util}%</p></div></Card>
      </div>

      <Card className="p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search department name or code..." className="pl-8" />
          </div>
          <Select value={yearFilter} onChange={(e) => setYearFilter(e.target.value)} className="w-40">
            <option value="">All Fiscal Years</option>
            {years.map((y) => <option key={y} value={y}>FY {y}</option>)}
          </Select>
        </div>

        <div className="overflow-x-auto">
          {isLoading ? <p className="text-sm text-slate-500 py-6 text-center">Loading budgets...</p> : (
            <table className="w-full text-sm text-left border-collapse">
              <thead><tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 bg-slate-50 dark:bg-slate-900"><th className="px-3 py-2.5">Department</th><th className="px-3 py-2.5">Fiscal Year</th><th className="px-3 py-2.5 text-right">Allocated</th><th className="px-3 py-2.5 text-right">Spent</th><th className="px-3 py-2.5 text-right">Remaining / Variance</th><th className="px-3 py-2.5 w-44">% Utilized</th><th className="px-3 py-2.5 text-right">Actions</th></tr></thead>
              <tbody>
                {filtered.map((b) => {
                  const pct = Math.min(100, Math.max(0, Number(b.utilizationPct ?? 0)));
                  const over = Number(b.remaining) < 0;
                  return (
                    <tr key={b.id} className="border-b border-slate-100 dark:border-slate-800/70">
                      <td className="px-3 py-2.5">
                        <div className="font-medium">{b.department?.name ?? b.departmentName ?? '—'}</div>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-xs">FY {b.fiscalYear}</td>
                      <td className="px-3 py-2.5 text-right">{fmtCurrency(Number(b.allocated))}</td>
                      <td className="px-3 py-2.5 text-right">{fmtCurrency(Number(b.spent))}</td>
                      <td className={`px-3 py-2.5 text-right font-semibold ${over ? 'text-rose-600' : 'text-emerald-600'}`}>
                        {fmtCurrency(Number(b.remaining))}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-2 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                            <div className={`h-full rounded-full ${over ? 'bg-rose-600' : pct > 80 ? 'bg-amber-500' : 'bg-emerald-600'}`} style={{ width: `${pct}%` }} />
                          </div>
                          <Badge tone={over ? 'rose' : pct > 80 ? 'amber' : 'emerald'}>{b.utilizationPct}%</Badge>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap space-x-1">
                        <Button variant="ghost" className="py-1 px-1.5" onClick={() => { setEditing(b); setForm({ departmentId: b.departmentId, fiscalYear: String(b.fiscalYear), allocated: String(b.allocated), spent: String(b.spent) }); setModalOpen(true); }}><Pencil className="h-3.5 w-3.5" /></Button>
                        <Button variant="ghost" className="py-1 px-1.5 text-rose-600" onClick={() => setDelTarget(b)}><Trash2 className="h-3.5 w-3.5" /></Button>
                      </td>
                    </tr>
                  );
                })}
                {filtered.length === 0 && <tr><td colSpan={7} className="py-8 text-center text-sm text-slate-400">No budgets match your filters.</td></tr>}
              </tbody>
            </table>
          )}
        </div>
      </Card>

      {modalOpen && (
        <QuickModal title={editing ? 'Edit Department Budget' : 'New Department Budget'} onClose={() => setModalOpen(false)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); saveMut.mutate(); }}>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Department *</label>
              <SearchableSelect
                required
                value={form.departmentId}
                onChange={(val) => setForm({ ...form, departmentId: val })}
                placeholder="Select department..."
                searchPlaceholder="Search department..."
                options={sortedDepartments.map((d: any) => ({ value: d.id, label: d.name }))}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Fiscal Year *</label>
              <Select required value={form.fiscalYear} onChange={(e) => setForm({ ...form, fiscalYear: e.target.value })}>
                {fiscalYearOptions.map((y) => <option key={y} value={y}>FY {y}</option>)}
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Allocated (৳) *</label><Input required type="number" min={0} step="0.01" value={form.allocated} onChange={(e) => setForm({ ...form, allocated: e.target.value })} /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Spent (৳)</label><Input type="number" min={0} step="0.01" value={form.spent} onChange={(e) => setForm({ ...form, spent: e.target.value })} /></div>
            </div>
            <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button><Button type="submit" disabled={saveMut.isPending}>{editing ? 'Save Changes' : 'Create Budget'}</Button></div>
          </form>
        </QuickModal>
      )}

      {delTarget && (
        <QuickModal title="Delete Department Budget" onClose={() => setDelTarget(null)}>
          <p className="text-sm text-slate-600 dark:text-slate-300">Delete the FY {delTarget.fiscalYear} budget for <strong>{delTarget.department?.name}</strong>?</p>
          <div className="flex justify-end gap-2 pt-4"><Button variant="secondary" onClick={() => setDelTarget(null)}>Cancel</Button><Button variant="danger" onClick={() => delMut.mutate(delTarget.id)}>Delete</Button></div>
        </QuickModal>
      )}
    </div>
  );
}
