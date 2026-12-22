import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CalendarDays,
  List,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal } from '../../components/ui/QuickModal';
import { Avatar } from '../../components/ui/Avatar';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { fmtDateOnly, fmtEnum, sortByNameAsc } from '../../lib/utils';

const SHIFT_HOURS: Record<string, { startTime: string; endTime: string; label: string }> = {
  MORNING: { startTime: '08:00', endTime: '16:00', label: '08:00 – 16:00' },
  EVENING: { startTime: '16:00', endTime: '00:00', label: '16:00 – 00:00' },
  NIGHT: { startTime: '00:00', endTime: '08:00', label: '00:00 – 08:00' },
  ON_CALL: { startTime: 'Flexible', endTime: 'Flexible', label: 'Flexible' },
};

const shiftTone = (t: string) => {
  switch (String(t).toUpperCase()) {
    case 'MORNING': return 'amber';
    case 'EVENING': return 'blue';
    case 'NIGHT': return 'indigo';
    case 'ON_CALL': return 'teal';
    default: return 'neutral';
  }
};

export function ShiftsPage() {
  const qc = useQueryClient();
  const today = new Date().toISOString().slice(0, 10);

  const [view, setView] = useState<'list' | 'weekly'>('list');
  const [search, setSearch] = useState('');
  const [shiftFilter, setShiftFilter] = useState('ALL');
  const [deptFilter, setDeptFilter] = useState('ALL');

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [err, setErr] = useState('');
  const [form, setForm] = useState({
    employeeId: '',
    date: today,
    shiftType: 'MORNING',
    startTime: '08:00',
    endTime: '16:00',
    wardName: '',
    notes: '',
  });

  const { data: items = [], isLoading } = useQuery<any[]>({
    queryKey: ['shifts'],
    queryFn: () => apiFetch('/shifts'),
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
    items.forEach((s) => {
      if (s.employee?.department?.name) set.add(s.employee.department.name);
    });
    return sortByNameAsc(Array.from(set));
  }, [items]);
  const sortedEmployees = useMemo(
    () => sortByNameAsc(employees, (e: any) => `${e.firstName ?? ''} ${e.lastName ?? ''}`.trim()),
    [employees],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((s) => {
      if (shiftFilter !== 'ALL' && s.shiftType !== shiftFilter) return false;
      if (deptFilter !== 'ALL' && s.employee?.department?.name !== deptFilter) return false;
      if (!q) return true;
      const hay = [
        s.employee?.firstName,
        s.employee?.lastName,
        s.employee?.employeeCode,
        s.employee?.department?.name,
        s.wardName,
        s.shiftType,
      ].filter(Boolean).join(' ').toLowerCase();
      return hay.includes(q);
    });
  }, [items, search, shiftFilter, deptFilter]);

  const coverage = useMemo(() => {
    const counts = { MORNING: 0, EVENING: 0, NIGHT: 0, ON_CALL: 0, conflicts: 0 };
    items.forEach((s) => {
      if (s.shiftType in counts) counts[s.shiftType as keyof typeof counts] += 1;
      if (s.hasLeaveConflict) counts.conflicts += 1;
    });
    return counts;
  }, [items]);

  const weeklyDates = useMemo(() => {
    const dates = Array.from(new Set(filtered.map((s) => new Date(s.date).toISOString().slice(0, 10)))).sort();
    return dates.slice(0, 7);
  }, [filtered]);

  const saveMut = useMutation({
    mutationFn: () =>
      editing
        ? apiFetch(`/shifts/${editing.id}`, {
            method: 'PATCH',
            body: JSON.stringify(form),
          })
        : apiFetch('/shifts', {
            method: 'POST',
            body: JSON.stringify(form),
          }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['shifts'] });
      setOpen(false);
      setEditing(null);
      setErr('');
      toast.success(editing ? 'Shift updated.' : 'Shift assigned.');
    },
    onError: (e: any) => setErr(e?.message || 'Failed to save shift'),
  });

  const delMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/shifts/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['shifts'] });
      toast.success('Shift removed.');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to remove shift'),
  });

  const handleShiftTypeChange = (nextType: string) => {
    const def = SHIFT_HOURS[nextType] ?? SHIFT_HOURS.MORNING;
    setForm((prev) => ({
      ...prev,
      shiftType: nextType,
      startTime: def.startTime,
      endTime: def.endTime,
    }));
  };

  const openCreate = () => {
    setEditing(null);
    setErr('');
    setForm({
      employeeId: employees[0]?.id ?? '',
      date: today,
      shiftType: 'MORNING',
      startTime: '08:00',
      endTime: '16:00',
      wardName: '',
      notes: '',
    });
    setOpen(true);
  };

  const openEdit = (s: any) => {
    setEditing(s);
    setErr('');
    setForm({
      employeeId: s.employeeId,
      date: new Date(s.date).toISOString().slice(0, 10),
      shiftType: s.shiftType,
      startTime: SHIFT_HOURS[s.shiftType]?.startTime ?? s.startTime,
      endTime: SHIFT_HOURS[s.shiftType]?.endTime ?? s.endTime,
      wardName: s.wardName ?? '',
      notes: s.notes ?? '',
    });
    setOpen(true);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Shift Roster</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Schedule clinical and support shifts with standardized hours and automatic leave conflict detection.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5">
            <button
              type="button"
              onClick={() => setView('list')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition ${
                view === 'list' ? 'bg-emerald-600 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <List className="h-3.5 w-3.5" /> List
            </button>
            <button
              type="button"
              onClick={() => setView('weekly')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition ${
                view === 'weekly' ? 'bg-emerald-600 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <CalendarDays className="h-3.5 w-3.5" /> Weekly Grid
            </button>
          </div>
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" /> Assign Shift
          </Button>
        </div>
      </div>

      {/* Coverage KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Card className="p-4">
          <p className="text-xs font-medium text-amber-600">Morning (08:00–16:00)</p>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">{coverage.MORNING}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-blue-600">Evening (16:00–00:00)</p>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">{coverage.EVENING}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-indigo-600">Night (00:00–08:00)</p>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">{coverage.NIGHT}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-teal-600">On Call (Flexible)</p>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">{coverage.ON_CALL}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-orange-600">Leave Conflicts</p>
          <p className={`text-2xl font-bold mt-1 ${coverage.conflicts > 0 ? 'text-orange-600' : 'text-emerald-600'}`}>
            {coverage.conflicts}
          </p>
        </Card>
      </div>

      {/* Filters */}
      <Card className="p-3">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search employee, code, ward..."
              className="pl-9"
            />
          </div>
          <Select value={shiftFilter} onChange={(e) => setShiftFilter(e.target.value)}>
            <option value="ALL">All Shift Types</option>
            {sortByNameAsc(
              [
                { value: 'EVENING', label: 'Evening (16:00–00:00)' },
                { value: 'MORNING', label: 'Morning (08:00–16:00)' },
                { value: 'NIGHT', label: 'Night (00:00–08:00)' },
                { value: 'ON_CALL', label: 'On Call (Flexible)' },
              ],
              (o) => o.label,
            ).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </Select>
          <Select value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)}>
            <option value="ALL">All Departments</option>
            {departments.map((d) => <option key={d} value={d}>{d}</option>)}
          </Select>
        </div>
      </Card>

      {view === 'list' ? (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            {isLoading ? (
              <p className="p-6 text-sm text-slate-500">Loading shifts...</p>
            ) : filtered.length === 0 ? (
              <p className="p-6 text-sm text-slate-500">No shifts match your filters.</p>
            ) : (
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500 bg-slate-50 dark:bg-slate-800/50">
                    <th className="px-2 py-2">Date</th>
                    <th className="px-2 py-2">Employee</th>
                    <th className="px-2 py-2">Department / Ward</th>
                    <th className="px-2 py-2">Shift</th>
                    <th className="px-2 py-2">Hours</th>
                    <th className="px-2 py-2">Leave Check</th>
                    <th className="px-2 py-2">Status</th>
                    <th className="px-2 py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((s: any) => {
                    const canon = SHIFT_HOURS[s.shiftType];
                    const hrs = s.shiftType === 'ON_CALL' ? 'Flexible' : `${canon?.startTime ?? s.startTime} – ${canon?.endTime ?? s.endTime}`;
                    return (
                      <tr key={s.id} className="border-b border-slate-100 dark:border-slate-800/60 hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                        <td className="px-2 py-2 whitespace-nowrap font-medium">{fmtDateOnly(s.date)}</td>
                        <td className="px-2 py-2">
                          <div className="flex items-center gap-2">
                            <Avatar
                              src={s.employee?.avatarUrl}
                              name={`${s.employee?.firstName ?? ''} ${s.employee?.lastName ?? ''}`.trim()}
                              size="sm"
                            />
                            <div className="min-w-0 leading-tight">
                              <div className="font-medium text-slate-900 dark:text-slate-100">
                                {s.employee?.firstName} {s.employee?.lastName}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {s.employee?.designation ?? '—'}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-2 py-2 text-[11px] leading-tight">
                          <div className="text-slate-700 dark:text-slate-300">{s.employee?.department?.name ?? '—'}</div>
                          {s.wardName && <div className="text-slate-500">{s.wardName}</div>}
                        </td>
                        <td className="px-2 py-2 whitespace-nowrap">
                          <Badge tone={shiftTone(s.shiftType)}>{fmtEnum(s.shiftType)}</Badge>
                        </td>
                        <td className="px-2 py-2 text-[11px] font-mono whitespace-nowrap">{hrs}</td>
                        <td className="px-2 py-2 whitespace-nowrap">
                          {s.hasLeaveConflict ? (
                            <Badge tone="orange" className="gap-1">
                              <AlertTriangle className="h-3 w-3" /> Conflict
                            </Badge>
                          ) : (
                            <Badge tone="emerald">Clear</Badge>
                          )}
                        </td>
                        <td className="px-2 py-2 whitespace-nowrap">
                          <Badge tone={s.status === 'SCHEDULED' ? 'emerald' : 'neutral'}>{fmtEnum(s.status)}</Badge>
                        </td>
                        <td className="px-2 py-2 whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1">
                            <Button variant="secondary" title="Edit / Swap shift" className="px-2 py-1 text-xs whitespace-nowrap" onClick={() => openEdit(s)}>
                              <Pencil className="h-3 w-3" /> Edit
                            </Button>
                            <Button
                              variant="secondary"
                              className="px-2 py-1 text-xs border-rose-300 text-rose-700 hover:bg-rose-50 whitespace-nowrap"
                              onClick={() => delMut.mutate(s.id)}
                            >
                              <Trash2 className="h-3 w-3" /> Delete
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </Card>
      ) : (
        <Card className="p-4 overflow-x-auto">
          {weeklyDates.length === 0 ? (
            <p className="text-sm text-slate-500">No shifts scheduled in the filtered view.</p>
          ) : (
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
                  <th className="px-3 py-2 text-left font-semibold text-slate-600 dark:text-slate-300">Shift Block</th>
                  {weeklyDates.map((d) => (
                    <th key={d} className="px-2.5 py-2 text-left font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {fmtDateOnly(d)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(['MORNING', 'EVENING', 'NIGHT', 'ON_CALL'] as const).map((type) => (
                  <tr key={type} className="border-b border-slate-100 dark:border-slate-800/60 align-top">
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <Badge tone={shiftTone(type)}>{fmtEnum(type)}</Badge>
                      <div className="text-[10px] font-mono text-slate-500 mt-1">{SHIFT_HOURS[type].label}</div>
                    </td>
                    {weeklyDates.map((d) => {
                      const matches = filtered.filter(
                        (s) => s.shiftType === type && new Date(s.date).toISOString().slice(0, 10) === d,
                      );
                      return (
                        <td key={d} className="px-2 py-2 min-w-[140px]">
                          {matches.length === 0 ? (
                            <span className="text-[11px] text-slate-400">Open</span>
                          ) : (
                            <div className="space-y-1">
                              {matches.map((m: any) => (
                                <button
                                  type="button"
                                  key={m.id}
                                  onClick={() => openEdit(m)}
                                  className={`w-full text-left rounded border px-2 py-1 transition ${
                                    m.hasLeaveConflict
                                      ? 'border-orange-300 bg-orange-50 text-orange-800'
                                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-400'
                                  }`}
                                >
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <Avatar
                                      src={m.employee?.avatarUrl}
                                      name={`${m.employee?.firstName ?? ''} ${m.employee?.lastName ?? ''}`.trim()}
                                      size="xs"
                                    />
                                    <div className="min-w-0 flex-1">
                                      <div className="font-medium truncate">
                                        {m.employee?.firstName} {m.employee?.lastName}
                                      </div>
                                      <div className="text-[10px] text-slate-500 truncate">
                                        {m.employee?.department?.name ?? '—'}
                                      </div>
                                    </div>
                                  </div>
                                </button>
                              ))}
                            </div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      )}

      {open && (
        <QuickModal title={editing ? 'Edit / Reassign Shift' : 'Assign Shift'} onClose={() => setOpen(false)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); saveMut.mutate(); }}>
            {err && (
              <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 p-2.5 rounded-lg flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{err}</span>
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Employee</label>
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
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Date</label>
                <Input required type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Shift Type</label>
                <Select value={form.shiftType} onChange={(e) => handleShiftTypeChange(e.target.value)}>
                  {sortByNameAsc(
                    [
                      { value: 'EVENING', label: 'Evening (16:00–00:00)' },
                      { value: 'MORNING', label: 'Morning (08:00–16:00)' },
                      { value: 'NIGHT', label: 'Night (00:00–08:00)' },
                      { value: 'ON_CALL', label: 'On Call (Flexible)' },
                    ],
                    (o) => o.label,
                  ).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Start Time</label>
                <Input
                  readOnly={form.shiftType === 'ON_CALL'}
                  type={form.shiftType === 'ON_CALL' ? 'text' : 'time'}
                  value={form.startTime}
                  onChange={(e) => setForm({ ...form, startTime: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">End Time</label>
                <Input
                  readOnly={form.shiftType === 'ON_CALL'}
                  type={form.shiftType === 'ON_CALL' ? 'text' : 'time'}
                  value={form.endTime}
                  onChange={(e) => setForm({ ...form, endTime: e.target.value })}
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Ward / Station (optional)</label>
              <Input value={form.wardName} onChange={(e) => setForm({ ...form, wardName: e.target.value })} placeholder="e.g., ICU Floor 3, Emergency Bay A" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={saveMut.isPending}>
                {saveMut.isPending ? 'Saving...' : editing ? 'Save Changes' : 'Assign Shift'}
              </Button>
            </div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
