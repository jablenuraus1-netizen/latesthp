import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CalendarClock,
  Clock,
  Download,
  Plus,
  Search,
  Wrench,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal } from '../../components/ui/QuickModal';
import { Avatar } from '../../components/ui/Avatar';
import { PhotoUploader } from '../../components/ui/PhotoUploader';
import { downloadCsvFile, fmtDateOnly, fmtEnum } from '../../lib/utils';

const CATEGORIES = ['Electrical', 'Elevators', 'Fire Safety', 'HVAC', 'Medical Gas', 'Plumbing'] as const;

const PRIORITY_TONE: Record<string, 'rose' | 'orange' | 'amber' | 'neutral'> = {
  CRITICAL: 'rose',
  HIGH: 'orange',
  MEDIUM: 'amber',
  LOW: 'neutral',
};

const STATUS_TONE: Record<string, 'blue' | 'amber' | 'emerald'> = {
  OPEN: 'blue',
  IN_PROGRESS: 'amber',
  RESOLVED: 'emerald',
};

function fmtSla(w: any): string {
  if (w.status === 'RESOLVED') return 'SLA Met';
  const hrs = Number(w.slaHoursRemaining ?? 0);
  if (hrs < 0) return `Overdue ${Math.abs(Math.round(hrs))}h`;
  if (hrs < 1) return '<1h left';
  return `${Math.round(hrs)}h left`;
}

export function FacilityPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'orders' | 'pm'>('orders');
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('ALL');
  const [prioFilter, setPrioFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [newOpen, setNewOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [photoPreview, setPhotoPreview] = useState<{ title: string; url: string } | null>(null);

  const [form, setForm] = useState({
    title: '', category: 'HVAC', priority: 'HIGH', location: '', assignedTech: '', downtimeHours: '0', notes: '', photoUrl: '',
  });
  const [editForm, setEditForm] = useState({
    status: 'OPEN', priority: 'MEDIUM', assignedTech: '', downtimeHours: '0', notes: '', photoUrl: '',
  });

  const { data, isLoading } = useQuery<any>({
    queryKey: ['ops', 'facility'],
    queryFn: () => apiFetch('/ops/facility'),
  });

  const workOrders: any[] = data?.workOrders ?? [];
  const pmSchedule: any[] = data?.pmSchedule ?? [];
  const summary = data?.summary ?? {};

  const invalidate = () => qc.invalidateQueries({ queryKey: ['ops', 'facility'] });

  const createMut = useMutation({
    mutationFn: () => apiFetch('/ops/facility', { method: 'POST', body: JSON.stringify({ ...form, photoUrl: form.photoUrl.trim() || null }) }),
    onSuccess: () => {
      invalidate();
      setNewOpen(false);
      setForm({ title: '', category: 'HVAC', priority: 'HIGH', location: '', assignedTech: '', downtimeHours: '0', notes: '', photoUrl: '' });
      toast.success('Work order created.');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to create work order'),
  });

  const updateMut = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Record<string, unknown> }) =>
      apiFetch(`/ops/facility/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
    onSuccess: () => { invalidate(); setEditing(null); toast.success('Work order updated.'); },
    onError: (e: any) => toast.error(e?.message || 'Failed to update work order'),
  });

  const pmMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiFetch(`/ops/facility/pm/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
    onSuccess: () => { invalidate(); toast.success('Preventive maintenance updated.'); },
    onError: (e: any) => toast.error(e?.message || 'Update failed'),
  });

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return workOrders.filter((w) => {
      if (catFilter !== 'ALL' && w.category !== catFilter) return false;
      if (prioFilter !== 'ALL' && w.priority !== prioFilter) return false;
      if (statusFilter !== 'ALL' && w.status !== statusFilter) return false;
      if (!q) return true;
      return [w.code, w.title, w.category, w.location, w.assignedTech].filter(Boolean).join(' ').toLowerCase().includes(q);
    });
  }, [workOrders, search, catFilter, prioFilter, statusFilter]);

  const filteredPm = useMemo(() => {
    const q = search.trim().toLowerCase();
    return pmSchedule.filter((p) => {
      if (catFilter !== 'ALL' && p.category !== catFilter) return false;
      if (!q) return true;
      return [p.asset, p.category, p.location, p.technician].join(' ').toLowerCase().includes(q);
    });
  }, [pmSchedule, search, catFilter]);

  const openManage = (w: any) => {
    setEditForm({
      status: w.status,
      priority: w.priority,
      assignedTech: w.assignedTech === 'Unassigned' ? '' : w.assignedTech,
      downtimeHours: String(w.downtimeHours ?? 0),
      notes: w.notes ?? '',
      photoUrl: w.photoUrl ?? '',
    });
    setEditing(w);
  };

  const handleExport = () => {
    downloadCsvFile(
      'facility-work-orders.csv',
      ['Code', 'Title', 'Category', 'Location', 'Technician', 'Priority', 'Status', 'Downtime (h)', 'SLA'],
      filteredOrders.map((w) => [w.code, w.title, w.category, w.location, w.assignedTech, fmtEnum(w.priority), fmtEnum(w.status), w.downtimeHours, fmtSla(w)]),
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Facility Maintenance</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Hospital plant work orders, medical gas &amp; HVAC SLAs, technician dispatch, and preventive maintenance schedules.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={handleExport} className="whitespace-nowrap shrink-0">
            <Download className="h-4 w-4" /> Export CSV
          </Button>
          <Button onClick={() => setNewOpen(true)} className="whitespace-nowrap shrink-0">
            <Plus className="h-4 w-4" /> New Work Order
          </Button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Active Work Orders</p>
          <p className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {(summary.open ?? 0) + (summary.inProgress ?? 0)}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">{summary.open ?? 0} open · {summary.inProgress ?? 0} in progress</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Critical Open</p>
          <p className={`text-2xl font-bold tabular-nums mt-1 ${(summary.critical ?? 0) > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
            {summary.critical ?? 0}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">2-hour response SLA</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">SLA Breached</p>
          <p className={`text-2xl font-bold tabular-nums mt-1 ${(summary.slaBreached ?? 0) > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
            {summary.slaBreached ?? 0}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">Immediate escalation</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Total Downtime</p>
          <p className="text-2xl font-bold tabular-nums text-amber-600 mt-1">{summary.totalDowntimeHours ?? 0}h</p>
          <p className="text-xs text-slate-500 mt-0.5">Logged across active units</p>
        </Card>
        <Card className="p-4 col-span-2 lg:col-span-1">
          <p className="text-xs font-medium text-slate-500">PM Due Soon</p>
          <p className="text-2xl font-bold tabular-nums text-indigo-600 mt-1">{summary.pmDueSoon ?? 0}</p>
          <p className="text-xs text-slate-500 mt-0.5">Of {pmSchedule.length} scheduled assets</p>
        </Card>
      </div>

      {/* Tabs & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80">
          <button
            type="button"
            onClick={() => setTab('orders')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap shrink-0 ${
              tab === 'orders' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Work Orders ({workOrders.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('pm')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap shrink-0 ${
              tab === 'pm' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            PM Schedule ({pmSchedule.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-48">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search asset, tech..." className="pl-8 py-1.5 text-xs" />
          </div>
          <Select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className="w-36 py-1.5 text-xs">
            <option value="ALL">All Systems</option>
            {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </Select>
          {tab === 'orders' && (
            <>
              <Select value={prioFilter} onChange={(e) => setPrioFilter(e.target.value)} className="w-32 py-1.5 text-xs">
                <option value="ALL">All Priorities</option>
                <option value="CRITICAL">Critical</option>
                <option value="HIGH">High</option>
                <option value="LOW">Low</option>
                <option value="MEDIUM">Medium</option>
              </Select>
              <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-32 py-1.5 text-xs">
                <option value="ALL">All Statuses</option>
                <option value="IN_PROGRESS">In Progress</option>
                <option value="OPEN">Open</option>
                <option value="RESOLVED">Resolved</option>
              </Select>
            </>
          )}
        </div>
      </div>

      {isLoading ? (
        <Card className="p-10 text-center text-sm text-slate-500">Loading facility maintenance data...</Card>
      ) : tab === 'orders' ? (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm table-auto">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-500 uppercase">
                <tr>
                  <th className="text-left px-3.5 py-3 font-medium">Order</th>
                  <th className="text-left px-3.5 py-3 font-medium">System</th>
                  <th className="text-left px-3.5 py-3 font-medium">Technician</th>
                  <th className="text-left px-3.5 py-3 font-medium">Priority</th>
                  <th className="text-left px-3.5 py-3 font-medium">SLA &amp; Downtime</th>
                  <th className="text-left px-3.5 py-3 font-medium">Status</th>
                  <th className="text-right px-3.5 py-3 font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredOrders.map((w) => (
                  <tr key={w.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-3.5 py-3 align-top">
                      <div className="flex items-start gap-2.5">
                        {w.photoUrl ? (
                          <button
                            type="button"
                            onClick={() => setPhotoPreview({ title: w.title, url: w.photoUrl })}
                            className="shrink-0 rounded-lg overflow-hidden hover:ring-2 hover:ring-teal-500 transition"
                            title="Preview issue / inspection photo"
                          >
                            <Avatar src={w.photoUrl} name={w.category || w.title} size="sm" shape="rounded" />
                          </button>
                        ) : null}
                        <div>
                          <p className="font-medium text-slate-900 dark:text-slate-100">{w.title}</p>
                          <p className="text-xs text-slate-500 mt-0.5">{w.location}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-3.5 py-3 align-top whitespace-nowrap text-xs text-slate-700 dark:text-slate-300">
                      {w.category}
                    </td>
                    <td className="px-3.5 py-3 align-top whitespace-nowrap text-xs text-slate-700 dark:text-slate-300">
                      {w.assignedTech}
                    </td>
                    <td className="px-3.5 py-3 align-top whitespace-nowrap">
                      <Badge tone={PRIORITY_TONE[w.priority] ?? 'neutral'}>{fmtEnum(w.priority)}</Badge>
                    </td>
                    <td className="px-3.5 py-3 align-top whitespace-nowrap text-xs tabular-nums">
                      <span className={`inline-flex items-center gap-1 font-medium ${w.slaBreached ? 'text-rose-600' : w.status === 'RESOLVED' ? 'text-emerald-600' : 'text-slate-700 dark:text-slate-300'}`}>
                        {w.slaBreached ? <AlertTriangle className="h-3.5 w-3.5" /> : <Clock className="h-3.5 w-3.5" />}
                        {fmtSla(w)}
                      </span>
                      <p className="text-[11px] text-slate-500 mt-0.5">Downtime: {w.downtimeHours}h</p>
                    </td>
                    <td className="px-3.5 py-3 align-top whitespace-nowrap">
                      <Badge tone={STATUS_TONE[w.status] ?? 'blue'}>{fmtEnum(w.status)}</Badge>
                    </td>
                    <td className="px-3.5 py-3 align-top whitespace-nowrap text-right">
                      <Button variant="secondary" onClick={() => openManage(w)} className="text-xs py-1 px-2.5 whitespace-nowrap shrink-0">
                        Manage
                      </Button>
                    </td>
                  </tr>
                ))}
                {filteredOrders.length === 0 && (
                  <tr><td colSpan={7} className="px-4 py-8 text-center text-sm text-slate-500">No work orders match your filters.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-500 uppercase">
                <tr>
                  <th className="text-left px-3.5 py-3 font-medium">Plant Asset</th>
                  <th className="text-left px-3.5 py-3 font-medium">System &amp; Cadence</th>
                  <th className="text-left px-3.5 py-3 font-medium">Technician</th>
                  <th className="text-left px-3.5 py-3 font-medium">Next Due</th>
                  <th className="text-left px-3.5 py-3 font-medium">Status</th>
                  <th className="text-right px-3.5 py-3 font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredPm.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-3.5 py-3">
                      <p className="font-medium text-slate-900 dark:text-slate-100">{p.asset}</p>
                      <p className="text-xs text-slate-500">{p.location} · Last: {fmtDateOnly(p.lastDone)}</p>
                    </td>
                    <td className="px-3.5 py-3 whitespace-nowrap text-xs text-slate-700 dark:text-slate-300">
                      {p.category} · {p.frequency}
                    </td>
                    <td className="px-3.5 py-3 whitespace-nowrap text-xs text-slate-700 dark:text-slate-300">{p.technician}</td>
                    <td className="px-3.5 py-3 whitespace-nowrap text-xs tabular-nums text-slate-700 dark:text-slate-300">
                      <span className="inline-flex items-center gap-1"><CalendarClock className="h-3.5 w-3.5 text-slate-400" /> {fmtDateOnly(p.nextDue)}</span>
                    </td>
                    <td className="px-3.5 py-3 whitespace-nowrap">
                      <Badge tone={p.status === 'COMPLETED' ? 'emerald' : p.status === 'DUE_SOON' ? 'amber' : 'blue'}>{fmtEnum(p.status)}</Badge>
                    </td>
                    <td className="px-3.5 py-3 whitespace-nowrap text-right">
                      <Select value={p.status} onChange={(e) => pmMut.mutate({ id: p.id, status: e.target.value })} className="w-32 py-1 text-xs inline-block">
                        <option value="COMPLETED">Completed</option>
                        <option value="DUE_SOON">Due Soon</option>
                        <option value="SCHEDULED">Scheduled</option>
                      </Select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {newOpen && (
        <QuickModal title="Create Facility Work Order" onClose={() => setNewOpen(false)}>
          <div className="space-y-3">
            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Work Order Title</label>
              <Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. OT HVAC Humidity Sensor Calibration" className="mt-1" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">System Category</label>
                <Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="mt-1">
                  {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </Select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Priority (SLA)</label>
                <Select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} className="mt-1">
                  <option value="CRITICAL">Critical (2h)</option>
                  <option value="HIGH">High (6h)</option>
                  <option value="LOW">Low (48h)</option>
                  <option value="MEDIUM">Medium (24h)</option>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Location / Floor</label>
                <Input value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} placeholder="e.g. Floor 4 · ICU Wing" className="mt-1" />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Assigned Technician</label>
                <Input value={form.assignedTech} onChange={(e) => setForm({ ...form, assignedTech: e.target.value })} placeholder="e.g. Eng. Rafiqul Islam" className="mt-1" />
              </div>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Notes</label>
              <Input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Fault details or safety precautions" className="mt-1" />
            </div>
            <PhotoUploader
              category="facility"
              label="Issue / Inspection Photo (optional)"
              shape="rounded"
              compact
              enableCamera
              value={form.photoUrl}
              onChange={(url) => setForm((f) => ({ ...f, photoUrl: url ?? '' }))}
            />
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setNewOpen(false)}>Cancel</Button>
              <Button onClick={() => createMut.mutate()} disabled={createMut.isPending || !form.title.trim()}>
                <Wrench className="h-4 w-4" /> Create Order
              </Button>
            </div>
          </div>
        </QuickModal>
      )}

      {editing && (
        <QuickModal title={`Manage Work Order · ${editing.category}`} onClose={() => setEditing(null)}>
          <div className="space-y-3">
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{editing.title}</p>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Status</label>
                <Select value={editForm.status} onChange={(e) => setEditForm({ ...editForm, status: e.target.value })} className="mt-1">
                  <option value="IN_PROGRESS">In Progress</option>
                  <option value="OPEN">Open</option>
                  <option value="RESOLVED">Resolved</option>
                </Select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Priority</label>
                <Select value={editForm.priority} onChange={(e) => setEditForm({ ...editForm, priority: e.target.value })} className="mt-1">
                  <option value="CRITICAL">Critical</option>
                  <option value="HIGH">High</option>
                  <option value="LOW">Low</option>
                  <option value="MEDIUM">Medium</option>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Assigned Technician</label>
                <Input value={editForm.assignedTech} onChange={(e) => setEditForm({ ...editForm, assignedTech: e.target.value })} className="mt-1" />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Downtime (hours)</label>
                <Input type="number" step="0.5" value={editForm.downtimeHours} onChange={(e) => setEditForm({ ...editForm, downtimeHours: e.target.value })} className="mt-1" />
              </div>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Resolution / Engineering Notes</label>
              <Input value={editForm.notes} onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })} className="mt-1" />
            </div>
            <PhotoUploader
              category="facility"
              label="Issue / Resolution Photo (optional)"
              shape="rounded"
              compact
              enableCamera
              value={editForm.photoUrl}
              onChange={(url) => setEditForm((f) => ({ ...f, photoUrl: url ?? '' }))}
            />
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setEditing(null)}>Cancel</Button>
              <Button onClick={() => updateMut.mutate({ id: editing.id, payload: { ...editForm, downtimeHours: Number(editForm.downtimeHours || 0), photoUrl: editForm.photoUrl.trim() || null } })}>
                Save Changes
              </Button>
            </div>
          </div>
        </QuickModal>
      )}

      {photoPreview && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-4"
          onClick={() => setPhotoPreview(null)}
        >
          <div
            className="relative max-w-2xl w-full bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2.5 mb-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="font-semibold text-slate-900 dark:text-white truncate">{photoPreview.title}</h3>
              <button
                type="button"
                onClick={() => setPhotoPreview(null)}
                className="p-1 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-[75vh] overflow-auto flex items-center justify-center bg-slate-100 dark:bg-slate-950 rounded-lg p-2">
              <img src={photoPreview.url} alt={photoPreview.title} referrerPolicy="no-referrer" className="max-h-[70vh] w-auto object-contain rounded" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
