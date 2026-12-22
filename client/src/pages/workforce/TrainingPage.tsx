import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { GraduationCap, Paperclip, Pencil, Plus, Search, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal } from '../../components/ui/QuickModal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { fmtDateOnly, fmtEnum, sortByNameAsc } from '../../lib/utils';
import { TRAINING_CATEGORIES } from '../../lib/options';

const COURSE_PRESETS = [
  { title: 'BLS / Basic Life Support Renewal', category: 'Clinical Safety', mandatory: true },
  { title: 'ACLS Advanced Cardiac Life Support', category: 'Critical Care', mandatory: true },
  { title: 'Infection Prevention & Control (IPC)', category: 'Patient Safety', mandatory: true },
  { title: 'Fire & Hospital Evacuation Drill', category: 'Facility Safety', mandatory: true },
  { title: 'HIPAA & Patient Data Privacy', category: 'Compliance', mandatory: true },
  { title: 'Radiation Safety & ALARA Protocol', category: 'Diagnostics', mandatory: false },
];

const statusTone = (s: string) => {
  switch (String(s).toUpperCase()) {
    case 'COMPLETED': return 'emerald';
    case 'IN_PROGRESS': return 'blue';
    case 'OVERDUE':
    case 'FAILED': return 'rose';
    default: return 'amber';
  }
};

export function TrainingPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [deptFilter, setDeptFilter] = useState('ALL');

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [form, setForm] = useState({
    employeeId: '',
    title: '',
    category: 'Clinical Safety',
    status: 'SCHEDULED',
    score: '',
    completedAt: '',
    expiryDate: '',
    mandatory: true,
    fileName: '',
  });

  const { data: records = [], isLoading } = useQuery<any[]>({
    queryKey: ['enterprise', 'training'],
    queryFn: () => apiFetch('/enterprise/training'),
  });

  const { data: employees = [] } = useQuery<any[]>({
    queryKey: ['employees-min'],
    queryFn: async () => {
      const r = await apiFetch<any>('/employees?limit=100');
      return Array.isArray(r) ? r : r?.items ?? [];
    },
  });

  const departments = useMemo(() => {
    const set = new Set<string>();
    records.forEach((r) => {
      if (r.departmentName && r.departmentName !== '—') set.add(r.departmentName);
    });
    return sortByNameAsc(Array.from(set));
  }, [records]);
  const sortedEmployees = useMemo(
    () => sortByNameAsc(employees, (e: any) => `${e.firstName ?? ''} ${e.lastName ?? ''}`.trim()),
    [employees],
  );
  const categoryOptions = useMemo(
    () => sortByNameAsc(Array.from(new Set([...TRAINING_CATEGORIES, ...(form.category ? [form.category] : [])]))),
    [form.category],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter((r) => {
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (deptFilter !== 'ALL' && r.departmentName !== deptFilter) return false;
      if (!q) return true;
      return [r.employeeName, r.departmentName, r.title, r.category].filter(Boolean).join(' ').toLowerCase().includes(q);
    });
  }, [records, search, statusFilter, deptFilter]);

  const complianceByDept = useMemo(() => {
    const map = new Map<string, { total: number; completed: number }>();
    records.forEach((r) => {
      const dept = r.departmentName || 'General';
      const cur = map.get(dept) ?? { total: 0, completed: 0 };
      cur.total += 1;
      if (r.status === 'COMPLETED') cur.completed += 1;
      map.set(dept, cur);
    });
    return Array.from(map.entries())
      .map(([department, v]) => ({
        department,
        total: v.total,
        completed: v.completed,
        pct: v.total > 0 ? Math.round((v.completed / v.total) * 100) : 0,
      }))
      .sort((a, b) => b.pct - a.pct);
  }, [records]);

  const kpis = useMemo(() => {
    const completed = records.filter((r) => r.status === 'COMPLETED').length;
    const mandatory = records.filter((r) => r.mandatory).length;
    const mandatoryDone = records.filter((r) => r.mandatory && r.status === 'COMPLETED').length;
    const pct = records.length > 0 ? Math.round((completed / records.length) * 100) : 0;
    return { total: records.length, completed, pct, mandatory, mandatoryDone };
  }, [records]);

  const saveMut = useMutation({
    mutationFn: () =>
      editing
        ? apiFetch(`/enterprise/training/${editing.id}`, {
            method: 'PATCH',
            body: JSON.stringify(form),
          })
        : apiFetch('/enterprise/training', {
            method: 'POST',
            body: JSON.stringify(form),
          }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['enterprise', 'training'] });
      setOpen(false);
      setEditing(null);
      toast.success(editing ? 'Training record updated.' : 'Training assigned.');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to save training record'),
  });

  const openCreate = () => {
    setEditing(null);
    setForm({
      employeeId: employees[0]?.id ?? '',
      title: COURSE_PRESETS[0].title,
      category: COURSE_PRESETS[0].category,
      status: 'SCHEDULED',
      score: '',
      completedAt: '',
      expiryDate: '',
      mandatory: true,
      fileName: '',
    });
    setOpen(true);
  };

  const openEdit = (r: any) => {
    setEditing(r);
    setForm({
      employeeId: r.employeeId,
      title: r.title,
      category: r.category,
      status: r.status,
      score: r.score !== null && r.score !== undefined ? String(r.score) : '',
      completedAt: r.completedAt ? new Date(r.completedAt).toISOString().slice(0, 10) : '',
      expiryDate: r.expiryDate ? new Date(r.expiryDate).toISOString().slice(0, 10) : '',
      mandatory: Boolean(r.mandatory),
      fileName: r.fileName ?? '',
    });
    setOpen(true);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Training &amp; Competency</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Track mandatory clinical certifications, course completions, scores, expiry dates, and department compliance.
          </p>
        </div>
        <Button onClick={openCreate}>
          <Plus className="h-4 w-4" /> Assign Training
        </Button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Total Assignments</p>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">{kpis.total}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-emerald-600">Completed</p>
          <p className="text-2xl font-bold text-emerald-600 mt-1">{kpis.completed}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-blue-600">Overall Compliance</p>
          <p className="text-2xl font-bold text-blue-600 mt-1">{kpis.pct}%</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-amber-600">Mandatory Done</p>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">
            {kpis.mandatoryDone} / {kpis.mandatory}
          </p>
        </Card>
      </div>

      {/* Department Compliance Breakdown */}
      {complianceByDept.length > 0 && (
        <Card className="p-4">
          <div className="flex items-center gap-2 mb-3">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Department Compliance</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {complianceByDept.map((d) => (
              <div key={d.department} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300 truncate">{d.department}</span>
                  <span className="text-slate-500 tabular-nums">{d.completed}/{d.total} ({d.pct}%)</span>
                </div>
                <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full transition-all ${d.pct >= 80 ? 'bg-emerald-500' : d.pct >= 50 ? 'bg-amber-500' : 'bg-rose-500'}`}
                    style={{ width: `${d.pct}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Filters */}
      <Card className="p-3">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search employee, course, category..."
              className="pl-9"
            />
          </div>
          <Select value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)}>
            <option value="ALL">All Departments</option>
            {departments.map((d) => <option key={d} value={d}>{d}</option>)}
          </Select>
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="ALL">All Statuses</option>
            {sortByNameAsc(['COMPLETED', 'IN_PROGRESS', 'OVERDUE', 'SCHEDULED'], fmtEnum).map((st) => (
              <option key={st} value={st}>{fmtEnum(st)}</option>
            ))}
          </Select>
        </div>
      </Card>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          {isLoading ? (
            <p className="p-6 text-sm text-slate-500">Loading training records...</p>
          ) : filtered.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">No training records match your filters.</p>
          ) : (
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500 bg-slate-50 dark:bg-slate-800/50">
                  <th className="px-2 py-2">Employee</th>
                  <th className="px-2 py-2">Department</th>
                  <th className="px-2 py-2 min-w-[180px]">Course Title</th>
                  <th className="px-2 py-2">Category</th>
                  <th className="px-2 py-2">Score</th>
                  <th className="px-2 py-2">Completed</th>
                  <th className="px-2 py-2">Expiry</th>
                  <th className="px-2 py-2">Status</th>
                  <th className="px-2 py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((r: any) => (
                  <tr key={r.id} className="border-b border-slate-100 dark:border-slate-800/60 hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="px-2 py-2 font-medium text-slate-900 dark:text-slate-100 max-w-[120px] leading-tight">
                      {r.employeeName}
                    </td>
                    <td className="px-2 py-2 text-xs text-slate-600 dark:text-slate-300 leading-tight">{r.departmentName}</td>
                    <td className="px-2 py-2 min-w-[180px]">
                      <div className="flex items-start gap-1.5 font-medium text-slate-800 dark:text-slate-200 leading-tight">
                        <GraduationCap className="h-3.5 w-3.5 text-emerald-600 shrink-0 mt-0.5" />
                        <span>{r.title}</span>
                      </div>
                      <div className="flex items-center gap-2 mt-0.5">
                        {r.mandatory && <Badge tone="rose" className="text-[10px] py-0 px-1.5">Mandatory</Badge>}
                        {r.fileName && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700">
                            <Paperclip className="h-3 w-3" /> {r.fileName}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-2 py-2 text-xs text-slate-600 dark:text-slate-300 leading-tight">{r.category}</td>
                    <td className="px-2 py-2 text-xs tabular-nums font-medium whitespace-nowrap">
                      {r.score !== null && r.score !== undefined ? `${r.score}%` : '—'}
                    </td>
                    <td className="px-2 py-2 text-[11px] whitespace-nowrap">{fmtDateOnly(r.completedAt)}</td>
                    <td className="px-2 py-2 text-[11px] whitespace-nowrap">{fmtDateOnly(r.expiryDate)}</td>
                    <td className="px-2 py-2 whitespace-nowrap">
                      <Badge tone={statusTone(r.status)}>{fmtEnum(r.status)}</Badge>
                    </td>
                    <td className="px-2 py-2 text-right whitespace-nowrap">
                      <Button variant="secondary" className="px-2 py-1 text-xs" onClick={() => openEdit(r)}>
                        <Pencil className="h-3 w-3" /> Edit
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </Card>

      {open && (
        <QuickModal title={editing ? 'Edit Training Record' : 'Assign Training'} onClose={() => setOpen(false)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); saveMut.mutate(); }}>
            {!editing && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Course Preset (quick fill)</label>
                  <div className="flex flex-wrap gap-1.5">
                    {COURSE_PRESETS.slice(0, 4).map((p) => (
                      <button
                        type="button"
                        key={p.title}
                        onClick={() => setForm((prev) => ({ ...prev, title: p.title, category: p.category, mandatory: p.mandatory }))}
                        className="text-[11px] rounded-md border border-slate-200 dark:border-slate-700 px-2 py-1 hover:border-emerald-400 hover:text-emerald-700 transition"
                      >
                        {p.title.split(' ').slice(0, 3).join(' ')}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Employee</label>
                  <SearchableSelect
                    required
                    value={form.employeeId}
                    onChange={(v) => setForm({ ...form, employeeId: v })}
                    placeholder="Select employee..."
                    searchPlaceholder="Search staff member..."
                    options={sortedEmployees.map((e: any) => ({
                      value: e.id,
                      label: `${e.firstName} ${e.lastName}`,
                      sublabel: e.department?.name || e.designation || 'General',
                    }))}
                  />
                </div>
              </>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Course Title</label>
                <Input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Category</label>
                <Select required value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                  {categoryOptions.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Status</label>
                <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                  {sortByNameAsc(['COMPLETED', 'IN_PROGRESS', 'OVERDUE', 'SCHEDULED'], fmtEnum).map((st) => (
                    <option key={st} value={st}>{fmtEnum(st)}</option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Score (%)</label>
                <Input type="number" min={0} max={100} value={form.score} onChange={(e) => setForm({ ...form, score: e.target.value })} placeholder="e.g., 94" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Completed Date</label>
                <Input type="date" value={form.completedAt} onChange={(e) => setForm({ ...form, completedAt: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Expiry Date</label>
                <Input type="date" value={form.expiryDate} onChange={(e) => setForm({ ...form, expiryDate: e.target.value })} />
              </div>
            </div>
            <div className="flex items-center gap-2">
              <input
                id="mandatory-chk"
                type="checkbox"
                checked={form.mandatory}
                onChange={(e) => setForm({ ...form, mandatory: e.target.checked })}
                className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              <label htmlFor="mandatory-chk" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Mandatory hospital compliance course
              </label>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Certificate Upload (optional)</label>
              <Input
                type="file"
                accept=".pdf,.png,.jpg,.jpeg"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) setForm((prev) => ({ ...prev, fileName: f.name }));
                }}
              />
              {form.fileName && <p className="text-[11px] text-emerald-700 mt-1">Selected: {form.fileName}</p>}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={saveMut.isPending}>
                {saveMut.isPending ? 'Saving...' : editing ? 'Save Changes' : 'Assign Course'}
              </Button>
            </div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
