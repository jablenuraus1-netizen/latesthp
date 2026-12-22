import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Calendar as CalendarIcon,
  CheckCircle2,
  List,
  Paperclip,
  Pencil,
  Plus,
  Search,
  Wallet,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal } from '../../components/ui/QuickModal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { fmtDateOnly, fmtEnum, sortByNameAsc } from '../../lib/utils';

const LEAVE_TYPES = ['ANNUAL', 'SICK', 'EMERGENCY', 'MATERNITY', 'PATERNITY', 'UNPAID'];

const statusTone = (status: string) => {
  switch (String(status).toUpperCase()) {
    case 'APPROVED': return 'emerald';
    case 'REJECTED': return 'rose';
    case 'CANCELLED': return 'neutral';
    default: return 'amber';
  }
};

const typeTone = (type: string) => {
  switch (String(type).toUpperCase()) {
    case 'SICK': return 'rose';
    case 'MATERNITY':
    case 'PATERNITY': return 'indigo';
    case 'CASUAL': return 'teal';
    case 'UNPAID': return 'neutral';
    default: return 'blue';
  }
};

export function LeavesPage() {
  const qc = useQueryClient();
  const today = new Date().toISOString().slice(0, 10);

  const [view, setView] = useState<'list' | 'calendar'>('list');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [calendarMonth, setCalendarMonth] = useState(today.slice(0, 7));

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [form, setForm] = useState({
    employeeId: '',
    leaveType: 'ANNUAL',
    startDate: today,
    endDate: today,
    reason: '',
    attachment: '',
  });

  const [rejectTarget, setRejectTarget] = useState<any | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [balanceTarget, setBalanceTarget] = useState<any | null>(null);

  const { data: items = [], isLoading } = useQuery<any[]>({
    queryKey: ['leaves'],
    queryFn: () => apiFetch('/leaves'),
  });

  const { data: employees = [] } = useQuery<any[]>({
    queryKey: ['employees-min'],
    queryFn: async () => {
      const r = await apiFetch<any>('/employees?limit=100');
      return Array.isArray(r) ? r : r?.items ?? [];
    },
  });

  const departments = useMemo(() => {
    const names = new Set<string>();
    items.forEach((l) => {
      if (l.employee?.department?.name) names.add(l.employee.department.name);
    });
    return sortByNameAsc(Array.from(names));
  }, [items]);
  const sortedEmployees = useMemo(
    () => sortByNameAsc(employees, (e: any) => `${e.firstName ?? ''} ${e.lastName ?? ''}`.trim()),
    [employees],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((l) => {
      if (statusFilter !== 'ALL' && l.status !== statusFilter) return false;
      if (typeFilter !== 'ALL' && l.leaveType !== typeFilter) return false;
      if (deptFilter !== 'ALL' && l.employee?.department?.name !== deptFilter) return false;
      if (!q) return true;
      const hay = [
        l.employee?.firstName,
        l.employee?.lastName,
        l.employee?.employeeCode,
        l.employee?.department?.name,
        l.reason,
        l.leaveType,
      ].filter(Boolean).join(' ').toLowerCase();
      return hay.includes(q);
    });
  }, [items, search, statusFilter, typeFilter, deptFilter]);

  const kpis = useMemo(() => {
    const pending = items.filter((l) => l.status === 'PENDING').length;
    const approved = items.filter((l) => l.status === 'APPROVED').length;
    const rejected = items.filter((l) => l.status === 'REJECTED').length;
    const conflicts = items.filter((l) => (l.shiftConflictCount ?? 0) > 0).length;
    return { total: items.length, pending, approved, rejected, conflicts };
  }, [items]);

  const selectedEmpBalance = useMemo(() => {
    if (!form.employeeId) return [];
    const hit = items.find((l) => l.employeeId === form.employeeId && Array.isArray(l.balances) && l.balances.length > 0);
    return hit?.balances ?? [];
  }, [form.employeeId, items]);

  const calendarDays = useMemo(() => {
    const [yStr, mStr] = calendarMonth.split('-');
    const y = Number(yStr);
    const m = Number(mStr) - 1;
    const first = new Date(y, m, 1);
    const lastDay = new Date(y, m + 1, 0).getDate();
    const startPad = first.getDay();
    const cells: { day: number | null; dateStr: string; leaves: any[] }[] = [];
    for (let i = 0; i < startPad; i++) cells.push({ day: null, dateStr: '', leaves: [] });
    for (let d = 1; d <= lastDay; d++) {
      const dateObj = new Date(y, m, d);
      const ms = dateObj.setHours(12, 0, 0, 0);
      const dateStr = `${yStr}-${mStr}-${String(d).padStart(2, '0')}`;
      const leaves = filtered.filter((l) => {
        if (l.status === 'REJECTED' || l.status === 'CANCELLED') return false;
        const s = new Date(l.startDate).setHours(0, 0, 0, 0);
        const e = new Date(l.endDate).setHours(23, 59, 59, 999);
        return ms >= s && ms <= e;
      });
      cells.push({ day: d, dateStr, leaves });
    }
    return cells;
  }, [calendarMonth, filtered]);

  const saveMut = useMutation({
    mutationFn: () =>
      editing
        ? apiFetch(`/leaves/${editing.id}`, {
            method: 'PATCH',
            body: JSON.stringify({
              leaveType: form.leaveType,
              startDate: form.startDate,
              endDate: form.endDate,
              reason: form.reason,
              attachment: form.attachment || null,
            }),
          })
        : apiFetch('/leaves', {
            method: 'POST',
            body: JSON.stringify({
              ...form,
              attachment: form.attachment || undefined,
            }),
          }),
    onSuccess: (res: any) => {
      qc.invalidateQueries({ queryKey: ['leaves'] });
      setOpen(false);
      setEditing(null);
      if (res?.shiftConflictCount > 0) {
        toast.warning(`Leave saved with ${res.shiftConflictCount} shift roster conflict(s) flagged.`);
      } else {
        toast.success(editing ? 'Leave request updated.' : 'Leave request submitted.');
      }
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to save leave request'),
  });

  const reviewMut = useMutation({
    mutationFn: ({ id, status, reviewNote }: { id: string; status: string; reviewNote: string }) =>
      apiFetch(`/leaves/${id}/review`, {
        method: 'PATCH',
        body: JSON.stringify({ status, reviewNote }),
      }),
    onSuccess: (_res, vars) => {
      qc.invalidateQueries({ queryKey: ['leaves'] });
      setRejectTarget(null);
      setRejectReason('');
      toast.success(`Leave request ${fmtEnum(vars.status).toLowerCase()}.`);
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to review leave request'),
  });

  const openCreate = () => {
    setEditing(null);
    setForm({
      employeeId: employees[0]?.id ?? '',
      leaveType: 'ANNUAL',
      startDate: today,
      endDate: today,
      reason: '',
      attachment: '',
    });
    setOpen(true);
  };

  const openEdit = (l: any) => {
    setEditing(l);
    setForm({
      employeeId: l.employeeId,
      leaveType: l.leaveType,
      startDate: new Date(l.startDate).toISOString().slice(0, 10),
      endDate: new Date(l.endDate).toISOString().slice(0, 10),
      reason: l.reason ?? '',
      attachment: l.attachment ?? '',
    });
    setOpen(true);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Leave Requests</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Manage staff leave requests, check shift roster conflicts, inspect balances, and view the team calendar.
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
              onClick={() => setView('calendar')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition ${
                view === 'calendar' ? 'bg-emerald-600 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <CalendarIcon className="h-3.5 w-3.5" /> Team Calendar
            </button>
          </div>
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" /> Apply Leave
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Total Requests</p>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">{kpis.total}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-amber-600">Pending Review</p>
          <p className="text-2xl font-bold text-amber-600 mt-1">{kpis.pending}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-emerald-600">Approved</p>
          <p className="text-2xl font-bold text-emerald-600 mt-1">{kpis.approved}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-rose-600">Rejected</p>
          <p className="text-2xl font-bold text-rose-600 mt-1">{kpis.rejected}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-orange-600">Shift Conflicts</p>
          <p className="text-2xl font-bold text-orange-600 mt-1">{kpis.conflicts}</p>
        </Card>
      </div>

      {/* Filters */}
      <Card className="p-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          <div className="relative lg:col-span-2">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search staff or reason..."
              className="pl-9"
            />
          </div>
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="ALL">All Statuses</option>
            {sortByNameAsc(['APPROVED', 'PENDING', 'REJECTED'], fmtEnum).map((st) => (
              <option key={st} value={st}>{fmtEnum(st)}</option>
            ))}
          </Select>
          <Select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
            <option value="ALL">All Leave Types</option>
            {sortByNameAsc(LEAVE_TYPES, fmtEnum).map((t) => (
              <option key={t} value={t}>{fmtEnum(t)}</option>
            ))}
          </Select>
          <Select value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)}>
            <option value="ALL">All Departments</option>
            {departments.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </Select>
        </div>
      </Card>

      {view === 'list' ? (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            {isLoading ? (
              <p className="p-6 text-sm text-slate-500">Loading leave requests...</p>
            ) : filtered.length === 0 ? (
              <p className="p-6 text-sm text-slate-500">No leave requests match your filters.</p>
            ) : (
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500 bg-slate-50 dark:bg-slate-800/50">
                    <th className="px-2 py-2">Employee</th>
                    <th className="px-2 py-2">Dept</th>
                    <th className="px-2 py-2">Type</th>
                    <th className="px-2 py-2">Dates</th>
                    <th className="px-2 py-2">Days</th>
                    <th className="px-2 py-2">Reason</th>
                    <th className="px-2 py-2">Roster</th>
                    <th className="px-2 py-2">Status</th>
                    <th className="px-2 py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((l: any) => (
                    <tr key={l.id} className="border-b border-slate-100 dark:border-slate-800/60 hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="px-2 py-2 leading-tight">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {l.employee?.firstName} {l.employee?.lastName}
                        </div>
                        {l.employee?.designation && (
                          <div className="text-[11px] text-slate-500">{l.employee.designation}</div>
                        )}
                      </td>
                      <td className="px-2 py-2 text-[11px] text-slate-600 dark:text-slate-300 leading-tight">
                        {l.employee?.department?.name ?? '—'}
                      </td>
                      <td className="px-2 py-2 whitespace-nowrap">
                        <Badge tone={typeTone(l.leaveType)}>{fmtEnum(l.leaveType)}</Badge>
                      </td>
                      <td className="px-2 py-2 text-[11px] text-slate-700 dark:text-slate-300 leading-tight whitespace-nowrap">
                        <div>{fmtDateOnly(l.startDate)}</div>
                        <div className="text-slate-400">– {fmtDateOnly(l.endDate)}</div>
                      </td>
                      <td className="px-2 py-2 font-medium tabular-nums">{l.days}</td>
                      <td className="px-2 py-2 max-w-[140px]">
                        <div className="text-[11px] text-slate-700 dark:text-slate-300 truncate" title={l.reason}>
                          {l.reason || '—'}
                        </div>
                        {l.attachment && (
                          <div className="inline-flex items-center gap-1 text-[10px] text-emerald-700 dark:text-emerald-400 mt-0.5 truncate max-w-full">
                            <Paperclip className="h-3 w-3 shrink-0" /> <span className="truncate">{l.attachment}</span>
                          </div>
                        )}
                        {l.status === 'REJECTED' && l.reviewNote && (
                          <div className="text-[10px] text-rose-600 dark:text-rose-400 mt-0.5 truncate" title={l.reviewNote}>
                            Note: {l.reviewNote}
                          </div>
                        )}
                      </td>
                      <td className="px-2 py-2 whitespace-nowrap">
                        {l.shiftConflictCount > 0 ? (
                          <Badge tone="orange" className="gap-1">
                            <AlertTriangle className="h-3 w-3" /> {l.shiftConflictCount} Conflict{l.shiftConflictCount > 1 ? 's' : ''}
                          </Badge>
                        ) : (
                          <Badge tone="emerald">Clear</Badge>
                        )}
                      </td>
                      <td className="px-2 py-2 whitespace-nowrap">
                        <Badge tone={statusTone(l.status)}>{fmtEnum(l.status)}</Badge>
                      </td>
                      <td className="px-2 py-2">
                        <div className="flex items-center justify-end gap-1 flex-nowrap">
                          <Button
                            variant="secondary"
                            className="px-1.5 py-1 text-[11px]"
                            title="View leave balances"
                            onClick={() => setBalanceTarget(l)}
                          >
                            <Wallet className="h-3 w-3" /> Bal
                          </Button>
                          {l.status === 'PENDING' && (
                            <>
                              <Button
                                variant="secondary"
                                className="px-1.5 py-1 text-[11px]"
                                title="Edit leave request"
                                onClick={() => openEdit(l)}
                              >
                                <Pencil className="h-3 w-3" />
                              </Button>
                              <Button
                                variant="secondary"
                                className="px-1.5 py-1 text-[11px] border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                                title="Approve"
                                disabled={reviewMut.isPending}
                                onClick={() => reviewMut.mutate({ id: l.id, status: 'APPROVED', reviewNote: 'Approved by HR' })}
                              >
                                <CheckCircle2 className="h-3 w-3" /> Approve
                              </Button>
                              <Button
                                variant="secondary"
                                className="px-1.5 py-1 text-[11px] border-rose-300 text-rose-700 hover:bg-rose-50"
                                title="Reject"
                                onClick={() => {
                                  setRejectTarget(l);
                                  setRejectReason('');
                                }}
                              >
                                <XCircle className="h-3 w-3" />
                              </Button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </Card>
      ) : (
        <Card className="p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Team Leave Calendar</h2>
              <p className="text-xs text-slate-500">Approved and pending leave overlays across the selected month.</p>
            </div>
            <Input
              type="month"
              value={calendarMonth}
              onChange={(e) => setCalendarMonth(e.target.value)}
              className="w-44"
            />
          </div>
          <div className="grid grid-cols-7 gap-px rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-200 dark:bg-slate-800 text-xs">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d} className="bg-slate-50 dark:bg-slate-900 px-2 py-1.5 font-semibold text-slate-500 text-center">
                {d}
              </div>
            ))}
            {calendarDays.map((cell, idx) => (
              <div
                key={idx}
                className={`min-h-[84px] p-1.5 bg-white dark:bg-slate-950 ${cell.day === null ? 'opacity-40' : ''}`}
              >
                {cell.day !== null && (
                  <>
                    <div className="text-[11px] font-medium text-slate-500 mb-1">{cell.day}</div>
                    <div className="space-y-1">
                      {cell.leaves.slice(0, 3).map((lv: any) => (
                        <div
                          key={lv.id}
                          className={`truncate rounded px-1.5 py-0.5 text-[10px] font-medium ${
                            lv.status === 'APPROVED'
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                              : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                          }`}
                          title={`${lv.employee?.firstName} ${lv.employee?.lastName} (${fmtEnum(lv.leaveType)}) - ${fmtEnum(lv.status)}`}
                        >
                          {lv.employee?.firstName} · {fmtEnum(lv.leaveType)}
                        </div>
                      ))}
                      {cell.leaves.length > 3 && (
                        <div className="text-[10px] text-slate-500 font-medium">+{cell.leaves.length - 3} more</div>
                      )}
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Create / Edit Modal */}
      {open && (
        <QuickModal title={editing ? 'Edit Pending Leave Request' : 'Apply Leave'} onClose={() => setOpen(false)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); saveMut.mutate(); }}>
            {!editing && (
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
            )}

            {selectedEmpBalance.length > 0 && (
              <div className="rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 p-2.5">
                <div className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 mb-1">Current Year Leave Balances</div>
                <div className="flex flex-wrap gap-2 text-[11px] text-emerald-700 dark:text-emerald-200">
                  {selectedEmpBalance.map((b: any) => (
                    <span key={b.id} className="rounded bg-white/80 dark:bg-slate-900 px-2 py-0.5 border border-emerald-200 dark:border-emerald-800">
                      {fmtEnum(b.leaveType)}: <strong>{b.total - b.used}</strong> / {b.total} days left
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Leave Type</label>
              <Select value={form.leaveType} onChange={(e) => setForm({ ...form, leaveType: e.target.value })}>
                {sortByNameAsc(LEAVE_TYPES, fmtEnum).map((t) => (
                  <option key={t} value={t}>{fmtEnum(t)}</option>
                ))}
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Start Date</label>
                <Input required type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">End Date</label>
                <Input required type="date" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Reason / Notes</label>
              <textarea
                required
                rows={2}
                value={form.reason}
                onChange={(e) => setForm({ ...form, reason: e.target.value })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-emerald-500"
                placeholder="Provide reason for leave..."
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Medical Certificate / Attachment (optional)</label>
              <div className="flex items-center gap-2">
                <Input
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) setForm((prev) => ({ ...prev, attachment: f.name }));
                  }}
                />
              </div>
              {form.attachment && (
                <p className="text-[11px] text-emerald-700 mt-1 inline-flex items-center gap-1">
                  <Paperclip className="h-3 w-3" /> Attached: {form.attachment}
                </p>
              )}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={saveMut.isPending}>
                {saveMut.isPending ? 'Saving...' : editing ? 'Save Changes' : 'Submit Request'}
              </Button>
            </div>
          </form>
        </QuickModal>
      )}

      {/* Reject Reason Modal */}
      {rejectTarget && (
        <QuickModal title="Reject Leave Request" onClose={() => setRejectTarget(null)}>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              reviewMut.mutate({ id: rejectTarget.id, status: 'REJECTED', reviewNote: rejectReason.trim() || 'Rejected by HR' });
            }}
          >
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Provide a rejection reason for <strong>{rejectTarget.employee?.firstName} {rejectTarget.employee?.lastName}</strong> ({fmtEnum(rejectTarget.leaveType)}, {fmtDateOnly(rejectTarget.startDate)} – {fmtDateOnly(rejectTarget.endDate)}).
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Rejection Reason</label>
              <textarea
                required
                rows={3}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="e.g., Insufficient staffing coverage in Emergency Medicine on requested dates."
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-rose-500"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setRejectTarget(null)}>Cancel</Button>
              <Button type="submit" variant="danger" disabled={reviewMut.isPending}>
                Confirm Reject
              </Button>
            </div>
          </form>
        </QuickModal>
      )}

      {/* Employee Leave Balances Modal */}
      {balanceTarget && (
        <QuickModal title={`Leave Balances — ${balanceTarget.employee?.firstName} ${balanceTarget.employee?.lastName}`} onClose={() => setBalanceTarget(null)}>
          <div className="space-y-3">
            <div className="text-xs text-slate-500">
              {balanceTarget.employee?.department?.name ?? 'General'}
            </div>
            {(balanceTarget.balances ?? []).length === 0 ? (
              <p className="text-sm text-slate-500">No leave balance quotas initialized for the current year.</p>
            ) : (
              <div className="space-y-2">
                {(balanceTarget.balances ?? []).map((b: any) => {
                  const remaining = Math.max(0, b.total - b.used);
                  const pct = b.total > 0 ? Math.min(100, Math.round((b.used / b.total) * 100)) : 0;
                  return (
                    <div key={b.id} className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                      <div className="flex items-center justify-between text-sm mb-1.5">
                        <span className="font-medium">{fmtEnum(b.leaveType)} Leave</span>
                        <span className="text-xs text-slate-500">
                          <strong className="text-emerald-600">{remaining}</strong> remaining · {b.used} used / {b.total} total
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div className="h-full bg-emerald-500" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            {(balanceTarget.shiftConflicts ?? []).length > 0 && (
              <div className="rounded-lg border border-orange-200 bg-orange-50 p-3 space-y-1.5">
                <div className="text-xs font-semibold text-orange-800 flex items-center gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5" /> Overlapping Scheduled Shifts
                </div>
                {balanceTarget.shiftConflicts.map((s: any) => (
                  <div key={s.id} className="text-xs text-orange-700">
                    {fmtDateOnly(s.date)} · {fmtEnum(s.shiftType)} ({s.startTime}–{s.endTime})
                  </div>
                ))}
              </div>
            )}
            <div className="flex justify-end pt-1">
              <Button variant="secondary" onClick={() => setBalanceTarget(null)}>Close</Button>
            </div>
          </div>
        </QuickModal>
      )}
    </div>
  );
}
