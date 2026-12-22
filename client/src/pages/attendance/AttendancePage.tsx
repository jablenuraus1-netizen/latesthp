import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Calendar, CheckCircle2, Clock, FileDown, Pencil, Plus, Search, Trash2, Users, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch, downloadAuthedFile } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal } from '../../components/ui/QuickModal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { fmtEnum, sortByNameAsc } from '../../lib/utils';

const fmtClock = (iso?: string | null) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
};

export function AttendancePage() {
  const qc = useQueryClient();
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [form, setForm] = useState({ employeeId: '', status: 'PRESENT', overtime: '0', notes: '' });
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkForm, setBulkForm] = useState({ status: 'PRESENT', departmentId: '' });

  const { data: rows = [], isLoading } = useQuery<any[]>({ queryKey: ['attendance', date], queryFn: () => apiFetch(`/attendance?date=${date}`) });
  const { data: empRes } = useQuery<any>({ queryKey: ['employees-all'], queryFn: () => apiFetch('/employees?limit=100') });
  const { data: departments = [] } = useQuery<any[]>({ queryKey: ['departments'], queryFn: () => apiFetch('/departments') });
  const employees: any[] = empRes?.items ?? [];
  const sortedEmployees = useMemo(
    () => sortByNameAsc(employees, (e: any) => `${e.firstName ?? ''} ${e.lastName ?? ''}`.trim()),
    [employees],
  );
  const sortedDepartments = useMemo(() => sortByNameAsc(departments, (d: any) => d.name ?? ''), [departments]);

  const invalidate = () => qc.invalidateQueries({ queryKey: ['attendance'] });

  const saveMut = useMutation({
    mutationFn: () =>
      editing
        ? apiFetch(`/attendance/${editing.id}`, { method: 'PATCH', body: JSON.stringify({ status: form.status, overtime: Number(form.overtime), notes: form.notes }) })
        : apiFetch('/attendance', { method: 'POST', body: JSON.stringify({ employeeId: form.employeeId, date, status: form.status, overtime: Number(form.overtime), notes: form.notes }) }),
    onSuccess: () => { invalidate(); toast.success(editing ? 'Attendance updated' : 'Attendance recorded'); setModalOpen(false); setEditing(null); },
    onError: (e: Error) => toast.error(e.message),
  });

  const bulkMut = useMutation({
    mutationFn: () => apiFetch('/attendance/bulk', { method: 'POST', body: JSON.stringify({ date, status: bulkForm.status, departmentId: bulkForm.departmentId || undefined }) }),
    onSuccess: (d: any) => { invalidate(); toast.success(`Marked ${d.count} staff as ${fmtEnum(d.status)}`); setBulkOpen(false); },
    onError: (e: Error) => toast.error(e.message),
  });

  const delMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/attendance/${id}`, { method: 'DELETE' }),
    onSuccess: () => { invalidate(); toast.success('Record deleted'); },
    onError: (e: Error) => toast.error(e.message),
  });

  const kpis = useMemo(() => ({
    present: rows.filter((r) => r.status === 'PRESENT').length,
    late: rows.filter((r) => r.status === 'LATE').length,
    leave: rows.filter((r) => r.status === 'LEAVE').length,
    absent: rows.filter((r) => r.status === 'ABSENT').length,
  }), [rows]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (deptFilter && r.employee?.departmentId !== deptFilter) return false;
      if (statusFilter && r.status !== statusFilter) return false;
      if (!q) return true;
      return `${r.employee?.firstName ?? ''} ${r.employee?.lastName ?? ''} ${r.employee?.employeeCode ?? ''} ${r.employee?.department?.name ?? ''}`.toLowerCase().includes(q);
    });
  }, [rows, search, deptFilter, statusFilter]);

  const statusTone = (s: string) => (s === 'PRESENT' ? 'emerald' : s === 'LATE' ? 'amber' : s === 'LEAVE' ? 'blue' : 'rose');

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Attendance</h1>
          <p className="text-sm text-slate-500">Daily clock-in/out tracking, shift linkage, overtime controls, and bulk marking.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => downloadAuthedFile('/attendance/export/csv', 'attendance-export.csv')}><FileDown className="h-4 w-4" /> Export CSV</Button>
          <Button variant="secondary" onClick={() => setBulkOpen(true)}><Users className="h-4 w-4" /> Bulk Mark</Button>
          <Button onClick={() => { setEditing(null); setForm({ employeeId: employees[0]?.id ?? '', status: 'PRESENT', overtime: '0', notes: '' }); setModalOpen(true); }}><Plus className="h-4 w-4" /> Mark Attendance</Button>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card className="p-4 flex items-center gap-3"><CheckCircle2 className="h-5 w-5 text-emerald-600" /><div><p className="text-xs text-slate-500">Present</p><p className="text-xl font-bold text-emerald-600">{kpis.present}</p></div></Card>
        <Card className="p-4 flex items-center gap-3"><Clock className="h-5 w-5 text-amber-600" /><div><p className="text-xs text-slate-500">Late</p><p className="text-xl font-bold text-amber-600">{kpis.late}</p></div></Card>
        <Card className="p-4 flex items-center gap-3"><Calendar className="h-5 w-5 text-blue-600" /><div><p className="text-xs text-slate-500">On Leave</p><p className="text-xl font-bold text-blue-600">{kpis.leave}</p></div></Card>
        <Card className="p-4 flex items-center gap-3"><XCircle className="h-5 w-5 text-rose-600" /><div><p className="text-xs text-slate-500">Absent</p><p className="text-xl font-bold text-rose-600">{kpis.absent}</p></div></Card>
      </div>

      <Card className="p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-40" />
          <div className="relative flex-1 min-w-[180px] max-w-xs">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search employee..." className="pl-8" />
          </div>
          <Select value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)} className="w-44">
            <option value="">All Departments</option>
            {sortedDepartments.map((d: any) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </Select>
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-36">
            <option value="">All Statuses</option>
            {sortByNameAsc(['ABSENT', 'HALF_DAY', 'LATE', 'LEAVE', 'PRESENT'], fmtEnum).map((st) => (
              <option key={st} value={st}>{fmtEnum(st)}</option>
            ))}
          </Select>
        </div>

        <div className="overflow-x-auto">
          {isLoading ? <p className="text-sm text-slate-500 py-6 text-center">Loading attendance...</p> : (
            <table className="w-full text-sm text-left border-collapse">
              <thead><tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 bg-slate-50 dark:bg-slate-900"><th className="px-3 py-2.5">Employee</th><th className="px-3 py-2.5">Department / Shift</th><th className="px-3 py-2.5">Clock In / Out</th><th className="px-3 py-2.5 text-right">Hours / OT</th><th className="px-3 py-2.5">Status</th><th className="px-3 py-2.5 text-right">Actions</th></tr></thead>
              <tbody>
                {filtered.map((r) => (
                  <tr key={r.id} className="border-b border-slate-100 dark:border-slate-800/70">
                    <td className="px-3 py-2.5">
                      <div className="font-medium">{r.employee?.firstName} {r.employee?.lastName}</div>
                      {r.employee?.designation && <div className="text-xs text-slate-400">{r.employee.designation}</div>}
                    </td>
                    <td className="px-3 py-2.5 text-xs">
                      <div>{r.employee?.department?.name ?? '—'}</div>
                      <div className="text-slate-500">{r.shift ? `${fmtEnum(r.shift.shiftType)} (${r.shift.startTime}–${r.shift.endTime})` : 'Standard'}</div>
                    </td>
                    <td className="px-3 py-2.5 text-xs whitespace-nowrap">
                      <div>In: {fmtClock(r.checkIn)} | Out: {fmtClock(r.checkOut)}</div>
                    </td>
                    <td className="px-3 py-2.5 text-right text-xs font-mono">
                      <div>{Number(r.hoursWorked ?? 0).toFixed(1)}h</div>
                      <div className="text-slate-500">OT: {['LEAVE', 'ABSENT'].includes(r.status) ? '0.0' : Number(r.overtime ?? 0).toFixed(1)}h</div>
                    </td>
                    <td className="px-3 py-2.5"><Badge tone={statusTone(r.status)}>{fmtEnum(r.status)}</Badge></td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap space-x-1">
                      <Button variant="ghost" className="py-1 px-1.5" onClick={() => { setEditing(r); setForm({ employeeId: r.employeeId, status: r.status, overtime: String(r.overtime ?? 0), notes: r.notes ?? '' }); setModalOpen(true); }}><Pencil className="h-3.5 w-3.5" /></Button>
                      <Button variant="ghost" className="py-1 px-1.5 text-rose-600" onClick={() => delMut.mutate(r.id)}><Trash2 className="h-3.5 w-3.5" /></Button>
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && <tr><td colSpan={6} className="py-8 text-center text-sm text-slate-400">No attendance rows for this date.</td></tr>}
              </tbody>
            </table>
          )}
        </div>
      </Card>

      {modalOpen && (
        <QuickModal title={editing ? 'Edit Attendance' : 'Mark Attendance'} onClose={() => setModalOpen(false)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); saveMut.mutate(); }}>
            {!editing && (
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Employee *</label>
                <SearchableSelect
                  required
                  value={form.employeeId}
                  onChange={(v) => setForm({ ...form, employeeId: v })}
                  placeholder="Select employee..."
                  searchPlaceholder="Search staff member..."
                  options={sortedEmployees.map((e: any) => ({
                    value: e.id,
                    label: `${e.firstName} ${e.lastName}`,
                    sublabel: e.department?.name || e.designation || undefined,
                  }))}
                />
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Status</label><Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value, overtime: ['LEAVE', 'ABSENT'].includes(e.target.value) ? '0' : form.overtime })}>{sortByNameAsc(['ABSENT', 'HALF_DAY', 'LATE', 'LEAVE', 'PRESENT'], fmtEnum).map((st) => <option key={st} value={st}>{fmtEnum(st)}</option>)}</Select></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Overtime (hrs)</label><Input type="number" step="0.5" min={0} disabled={['LEAVE', 'ABSENT'].includes(form.status)} value={['LEAVE', 'ABSENT'].includes(form.status) ? '0' : form.overtime} onChange={(e) => setForm({ ...form, overtime: e.target.value })} /></div>
            </div>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Notes</label><Input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
            <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button><Button type="submit" disabled={saveMut.isPending}>Save</Button></div>
          </form>
        </QuickModal>
      )}

      {bulkOpen && (
        <QuickModal title={`Bulk Mark Attendance — ${date}`} onClose={() => setBulkOpen(false)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); bulkMut.mutate(); }}>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Department Scope</label><Select value={bulkForm.departmentId} onChange={(e) => setBulkForm({ ...bulkForm, departmentId: e.target.value })}><option value="">All Active Staff</option>{sortedDepartments.map((d: any) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></div>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Mark As</label><Select value={bulkForm.status} onChange={(e) => setBulkForm({ ...bulkForm, status: e.target.value })}>{sortByNameAsc(['ABSENT', 'HOLIDAY', 'PRESENT'], fmtEnum).map((st) => <option key={st} value={st}>{fmtEnum(st)}</option>)}</Select></div>
            <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="secondary" onClick={() => setBulkOpen(false)}>Cancel</Button><Button type="submit" disabled={bulkMut.isPending}>Apply Bulk Mark</Button></div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
