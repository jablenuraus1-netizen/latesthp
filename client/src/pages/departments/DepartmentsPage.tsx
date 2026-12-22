import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, DollarSign, Pencil, Plus, Search, Trash2, Users } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal } from '../../components/ui/QuickModal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { fmtCurrency, fmtEnum, sortByNameAsc } from '../../lib/utils';

const EMPTY = { code: '', name: '', description: '', budget: '250000', headId: '', costCenter: '', location: '' };

export function DepartmentsPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [staffDept, setStaffDept] = useState<any | null>(null);
  const [delTarget, setDelTarget] = useState<any | null>(null);

  const { data: departments = [], isLoading } = useQuery<any[]>({ queryKey: ['departments'], queryFn: () => apiFetch('/departments') });
  const { data: empRes } = useQuery<any>({ queryKey: ['employees-all'], queryFn: () => apiFetch('/employees?limit=100') });
  const employees: any[] = empRes?.items ?? [];
  const headOptions = useMemo(
    () =>
      employees.map((e: any) => ({
        value: e.id,
        label: `${e.firstName} ${e.lastName}`,
        sublabel: e.designation ?? undefined,
      })),
    [employees],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return departments;
    return departments.filter((d) => `${d.code} ${d.name} ${d.description ?? ''} ${d.headName ?? ''} ${d.costCenter ?? ''} ${d.location ?? ''}`.toLowerCase().includes(q));
  }, [departments, search]);

  const totalBudget = departments.reduce((s, d) => s + Number(d.budget ?? 0), 0);
  const totalStaff = departments.reduce((s, d) => s + Number(d._count?.employees ?? 0), 0);

  const saveMut = useMutation({
    mutationFn: () =>
      apiFetch(editing ? `/departments/${editing.id}` : '/departments', {
        method: editing ? 'PATCH' : 'POST',
        body: JSON.stringify({ ...form, budget: Number(form.budget), headId: form.headId || null }),
      }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['departments'] }); toast.success(editing ? 'Department updated' : 'Department created'); setModalOpen(false); },
    onError: (e: Error) => toast.error(e.message),
  });

  const delMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/departments/${id}`, { method: 'DELETE' }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['departments'] }); toast.success('Department deleted'); setDelTarget(null); },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Departments</h1>
          <p className="text-sm text-slate-500">Clinical and operational units, department heads, budgets, cost centers, and assigned staff.</p>
        </div>
        <Button onClick={() => { setEditing(null); setForm(EMPTY); setModalOpen(true); }}><Plus className="h-4 w-4" /> Add Department</Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Card className="p-4 flex items-center gap-3"><Building2 className="h-5 w-5 text-emerald-600" /><div><p className="text-xs text-slate-500">Total Departments</p><p className="text-xl font-bold">{departments.length}</p></div></Card>
        <Card className="p-4 flex items-center gap-3"><Users className="h-5 w-5 text-blue-600" /><div><p className="text-xs text-slate-500">Assigned Staff</p><p className="text-xl font-bold">{totalStaff}</p></div></Card>
        <Card className="p-4 flex items-center gap-3"><DollarSign className="h-5 w-5 text-indigo-600" /><div><p className="text-xs text-slate-500">Combined Annual Budget</p><p className="text-xl font-bold">{fmtCurrency(totalBudget)}</p></div></Card>
      </div>

      <Card className="p-4 space-y-3">
        <div className="relative max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search department, head, cost center..." className="pl-8" />
        </div>

        <div className="overflow-x-auto">
          {isLoading ? <p className="text-sm text-slate-500 py-6 text-center">Loading departments...</p> : (
            <table className="w-full text-sm text-left border-collapse">
              <thead><tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 bg-slate-50 dark:bg-slate-900"><th className="px-3 py-2.5">Department</th><th className="px-3 py-2.5">Description</th><th className="px-3 py-2.5">Head of Dept</th><th className="px-3 py-2.5">Location</th><th className="px-3 py-2.5 text-right">Budget</th><th className="px-3 py-2.5 text-center">Staff</th><th className="px-3 py-2.5 text-right">Actions</th></tr></thead>
              <tbody>
                {filtered.map((d) => {
                  const staffCount = Number(d._count?.employees ?? 0);
                  return (
                    <tr key={d.id} className="border-b border-slate-100 dark:border-slate-800/70 align-top">
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <div className="font-semibold">{d.name}</div>
                      </td>
                      <td className="px-3 py-2.5 text-xs text-slate-600 dark:text-slate-400 max-w-xs">{d.description || '—'}</td>
                      <td className="px-3 py-2.5 text-xs font-medium whitespace-nowrap">{d.headName ?? 'Unassigned'}</td>
                      <td className="px-3 py-2.5 text-xs">
                        <div className="text-slate-600 dark:text-slate-300">{d.location ?? 'Main Campus'}</div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-medium whitespace-nowrap">{fmtCurrency(Number(d.budget))}</td>
                      <td className="px-3 py-2.5 text-center">
                        <button type="button" onClick={() => setStaffDept(d)} className="inline-flex">
                          <Badge tone={staffCount > 0 ? 'emerald' : 'neutral'}>{staffCount} staff</Badge>
                        </button>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap text-right space-x-1">
                        <Button variant="ghost" className="py-1 px-1.5" onClick={() => { setEditing(d); setForm({ code: d.code, name: d.name, description: d.description ?? '', budget: String(d.budget), headId: d.headId ?? '', costCenter: d.costCenter ?? '', location: d.location ?? '' }); setModalOpen(true); }}><Pencil className="h-3.5 w-3.5" /></Button>
                        <Button variant="ghost" className="py-1 px-1.5 text-rose-600 disabled:opacity-40" disabled={staffCount > 0} title={staffCount > 0 ? `Cannot delete: ${staffCount} staff assigned` : 'Delete department'} onClick={() => setDelTarget(d)}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </Card>

      {modalOpen && (
        <QuickModal title={editing ? `Edit Department — ${editing.code}` : 'Add Department'} onClose={() => setModalOpen(false)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); saveMut.mutate(); }}>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Code *</label><Input required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Name *</label><Input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            </div>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Description</label><Input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Head of Department</label><SearchableSelect value={form.headId} onChange={(v) => setForm({ ...form, headId: v })} options={headOptions} placeholder="Select head..." searchPlaceholder="Search staff..." /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Annual Budget (৳)</label><Input type="number" min={0} value={form.budget} onChange={(e) => setForm({ ...form, budget: e.target.value })} /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Cost Center</label><Input value={form.costCenter} onChange={(e) => setForm({ ...form, costCenter: e.target.value })} placeholder="CC-CARD" /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Location</label><Input value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} placeholder="Wing A, Floor 2" /></div>
            </div>
            <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button><Button type="submit" disabled={saveMut.isPending}>Save Department</Button></div>
          </form>
        </QuickModal>
      )}

      {staffDept && (
        <QuickModal title={`Assigned Staff — ${staffDept.name}`} onClose={() => setStaffDept(null)}>
          {(staffDept.employees ?? []).length === 0 ? (
            <p className="text-sm text-slate-500 py-4 text-center">No staff currently assigned.</p>
          ) : (
            <table className="w-full text-xs">
              <thead><tr className="border-b border-slate-200 dark:border-slate-700 text-slate-500"><th className="py-2 text-left">Name</th><th className="py-2 text-left">Role</th><th className="py-2 text-left">Status</th></tr></thead>
              <tbody>
                {sortByNameAsc(staffDept.employees ?? [], (e: any) => `${e.firstName} ${e.lastName}`).map((e: any) => (
                  <tr key={e.id} className="border-b border-slate-100 dark:border-slate-800">
                    <td className="py-1.5 font-medium">{e.firstName} {e.lastName}</td>
                    <td className="py-1.5">{e.designation}</td>
                    <td className="py-1.5"><Badge tone={e.status === 'ACTIVE' ? 'emerald' : 'amber'}>{fmtEnum(e.status)}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </QuickModal>
      )}

      {delTarget && (
        <QuickModal title="Delete Department" onClose={() => setDelTarget(null)}>
          <p className="text-sm text-slate-600 dark:text-slate-300">Delete department <strong>{delTarget.name}</strong>?</p>
          <div className="flex justify-end gap-2 pt-4"><Button variant="secondary" onClick={() => setDelTarget(null)}>Cancel</Button><Button variant="danger" onClick={() => delMut.mutate(delTarget.id)}>Delete</Button></div>
        </QuickModal>
      )}
    </div>
  );
}
