import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, ClipboardList, Layers, Plus, Search, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal } from '../../components/ui/QuickModal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { fmtDateTime, fmtEnum, sortByNameAsc } from '../../lib/utils';

const PRIO_TONE: Record<string, 'rose' | 'amber' | 'blue'> = {
  STAT: 'rose',
  URGENT: 'amber',
  ROUTINE: 'blue',
};

const STATUS_TONE: Record<string, 'amber' | 'teal' | 'indigo' | 'emerald' | 'rose'> = {
  PENDING: 'amber',
  VERIFIED: 'teal',
  IN_PROGRESS: 'indigo',
  COMPLETED: 'emerald',
  CANCELLED: 'rose',
};

const ORDER_TYPES = ['ALL', 'Diet', 'Lab', 'Medication', 'Nursing', 'Radiology'];
const PAGE_SIZE = 10;

export function CpoePage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [prioFilter, setPrioFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState<'date' | 'priority' | 'patient'>('date');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(false);

  const [form, setForm] = useState({
    patientId: '',
    orderType: 'LAB',
    modality: 'XRAY',
    summary: 'Complete Blood Count (CBC) + Serum Lactate',
    priority: 'URGENT',
    orderedById: '',
    orderSet: '',
  });

  const { data, isLoading } = useQuery<{ orders: any[]; orderSets: any[] }>({
    queryKey: ['ops', 'cpoe'],
    queryFn: () => apiFetch('/ops/cpoe'),
  });

  const orders = data?.orders ?? [];
  const orderSets = data?.orderSets ?? [];

  const { data: patients = [] } = useQuery<any[]>({
    queryKey: ['patients-picker'],
    queryFn: async () => {
      const r = await apiFetch<any>('/patients?limit=100');
      return Array.isArray(r) ? r : r?.items ?? [];
    },
  });

  const { data: staff = [] } = useQuery<any[]>({
    queryKey: ['employees-picker'],
    queryFn: async () => {
      const r = await apiFetch<any>('/employees?limit=100');
      return Array.isArray(r) ? r : r?.items ?? [];
    },
  });

  const patientOptions = useMemo(
    () =>
      sortByNameAsc(
        patients.map((p: any) => ({
          value: p.id,
          label: `${p.firstName} ${p.lastName}`,
          sublabel: [p.gender, p.phone].filter(Boolean).join(' · ') || 'Patient',
        })),
        (x) => x.label,
      ),
    [patients],
  );

  const physicianOptions = useMemo(
    () =>
      sortByNameAsc(
        staff.map((e: any) => ({
          value: e.id,
          label: `${e.firstName} ${e.lastName}`,
          sublabel: e.designation || e.department?.name || 'Clinician',
        })),
        (x) => x.label,
      ),
    [staff],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = orders.filter((o) => {
      if (typeFilter !== 'ALL' && o.orderType !== typeFilter) return false;
      if (prioFilter !== 'ALL' && o.priority !== prioFilter) return false;
      if (statusFilter !== 'ALL' && o.status !== statusFilter) return false;
      if (!q) return true;
      return [o.orderCode, o.patientName, o.patientCode, o.bedLabel, o.summary, o.orderedByName, o.orderSet]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
    const prioRank: Record<string, number> = { STAT: 0, URGENT: 1, ROUTINE: 2 };
    return [...list].sort((a, b) => {
      if (sortBy === 'priority') return (prioRank[a.priority] ?? 3) - (prioRank[b.priority] ?? 3);
      if (sortBy === 'patient') return String(a.patientName).localeCompare(String(b.patientName));
      return new Date(b.orderedAt).getTime() - new Date(a.orderedAt).getTime();
    });
  }, [orders, search, typeFilter, prioFilter, statusFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const createMut = useMutation({
    mutationFn: () => apiFetch('/ops/cpoe', { method: 'POST', body: JSON.stringify(form) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ops', 'cpoe'] });
      setOpen(false);
      toast.success('CPOE order submitted.');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to create order'),
  });

  const actionMut = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Record<string, unknown> }) =>
      apiFetch(`/ops/cpoe/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ops', 'cpoe'] });
      toast.success('Order status updated.');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to update order'),
  });

  const alertCount = orders.filter((o) => Array.isArray(o.alerts) && o.alerts.length > 0).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">CPOE Orders</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Unified Computerized Physician Order Entry across Lab, Radiology, Medication, Nursing &amp; Diet with order sets and safety alerts.
          </p>
        </div>
        <Button onClick={() => { setForm({ ...form, patientId: patients[0]?.id ?? '', orderedById: staff[0]?.id ?? '' }); setOpen(true); }}>
          <Plus className="h-4 w-4" /> New CPOE Order
        </Button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-4"><p className="text-xs font-medium text-slate-500">Total Active Orders</p><p className="text-2xl font-bold mt-1">{orders.length}</p></Card>
        <Card className="p-4"><p className="text-xs font-medium text-rose-600">STAT Priority</p><p className="text-2xl font-bold text-rose-600 mt-1">{orders.filter((o) => o.priority === 'STAT').length}</p></Card>
        <Card className="p-4"><p className="text-xs font-medium text-amber-600">Pending Sign-Off</p><p className="text-2xl font-bold text-amber-600 mt-1">{orders.filter((o) => o.status === 'PENDING').length}</p></Card>
        <Card className="p-4"><p className="text-xs font-medium text-orange-600">Safety / Duplicate Alerts</p><p className="text-2xl font-bold text-orange-600 mt-1">{alertCount}</p></Card>
      </div>

      {/* Order Sets Quick Launch */}
      <Card className="p-4">
        <div className="flex items-center gap-2 mb-3">
          <Layers className="h-4 w-4 text-emerald-600" />
          <h2 className="text-sm font-semibold">Clinical Order Set Templates</h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-2.5">
          {orderSets.map((os: any) => (
            <button
              key={os.id}
              type="button"
              onClick={() => {
                setForm({
                  patientId: patients[0]?.id ?? '',
                  orderType: String(os.type || 'LAB').toUpperCase(),
                  modality: 'XRAY',
                  summary: os.summary,
                  priority: os.priority || 'URGENT',
                  orderedById: staff[0]?.id ?? '',
                  orderSet: os.name,
                });
                setOpen(true);
              }}
              className="text-left rounded-lg border border-slate-200 dark:border-slate-700 p-3 hover:border-emerald-500 hover:bg-emerald-50/40 dark:hover:bg-emerald-950/20 transition"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-xs text-slate-900 dark:text-slate-100">{os.name}</span>
                <Badge tone={PRIO_TONE[os.priority] ?? 'blue'}>{os.priority}</Badge>
              </div>
              <p className="text-[11px] text-slate-500 mt-1 line-clamp-2">{os.summary}</p>
            </button>
          ))}
        </div>
      </Card>

      {/* Type Tabs */}
      <div className="flex flex-wrap gap-1.5">
        {ORDER_TYPES.map((t) => {
          const count = t === 'ALL' ? orders.length : orders.filter((o) => o.orderType === t).length;
          return (
            <button
              key={t}
              type="button"
              onClick={() => { setTypeFilter(t); setPage(1); }}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium border transition ${typeFilter === t ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50'}`}
            >
              {t === 'ALL' ? 'All Orders' : t} ({count})
            </button>
          );
        })}
      </div>

      {/* Filters */}
      <Card className="p-3 flex flex-wrap gap-2.5">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
          <Input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search patient, order #, summary, physician..." className="pl-9" />
        </div>
        <Select value={prioFilter} onChange={(e) => { setPrioFilter(e.target.value); setPage(1); }} className="w-36">
          <option value="ALL">All Priorities</option>
          <option value="ROUTINE">Routine</option>
          <option value="STAT">STAT</option>
          <option value="URGENT">Urgent</option>
        </Select>
        <Select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} className="w-40">
          <option value="ALL">All Statuses</option>
          <option value="CANCELLED">Cancelled</option>
          <option value="COMPLETED">Completed</option>
          <option value="IN_PROGRESS">In Progress</option>
          <option value="PENDING">Pending</option>
          <option value="VERIFIED">Verified</option>
        </Select>
        <Select value={sortBy} onChange={(e) => setSortBy(e.target.value as any)} className="w-40">
          <option value="date">Sort: Newest</option>
          <option value="patient">Sort: Patient</option>
          <option value="priority">Sort: Priority</option>
        </Select>
      </Card>

      {/* Table */}
      <Card className="overflow-x-auto">
        {isLoading ? (
          <p className="p-6 text-sm text-slate-500">Loading CPOE orders...</p>
        ) : (
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 bg-slate-50 dark:bg-slate-800/50">
                <th className="px-3.5 py-2.5">Order Type</th>
                <th className="px-3.5 py-2.5">Patient / Bed</th>
                <th className="px-3.5 py-2.5">Order Summary &amp; Alerts</th>
                <th className="px-3.5 py-2.5">Ordering MD / Time</th>
                <th className="px-3.5 py-2.5">Priority / Status</th>
                <th className="px-3.5 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {paged.map((o: any) => (
                <tr key={`${o.sourceType}-${o.id}`} className="border-b border-slate-100 dark:border-slate-800/60 align-top">
                  <td className="px-3.5 py-3 whitespace-nowrap">
                    <Badge tone="neutral"><ClipboardList className="h-3 w-3 mr-1" /> {o.orderType}</Badge>
                  </td>
                  <td className="px-3.5 py-3">
                    <div className="font-medium">{o.patientName}</div>
                    {o.bedLabel && <div className="text-[11px] text-slate-500">{o.bedLabel}</div>}
                  </td>
                  <td className="px-3.5 py-3 text-xs max-w-[280px] space-y-1">
                    <div className="text-slate-800 dark:text-slate-200 whitespace-normal break-words">{o.summary}</div>
                    {o.orderSet && <div className="text-[11px] text-emerald-700 dark:text-emerald-400">Set: {o.orderSet}</div>}
                    {Array.isArray(o.alerts) && o.alerts.map((al: string, idx: number) => (
                      <div key={idx} className="inline-flex items-center gap-1 rounded bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 px-2 py-0.5 text-[11px] mr-1">
                        <AlertTriangle className="h-3 w-3 shrink-0" /> {al}
                      </div>
                    ))}
                  </td>
                  <td className="px-3.5 py-3 text-xs whitespace-nowrap">
                    <div className="font-medium">{o.orderedByName}</div>
                    <div className="text-slate-500">{fmtDateTime(o.orderedAt)}</div>
                    {o.signedBy && <div className="text-[10px] text-emerald-600">Signed by {o.signedBy.split('@')[0]}</div>}
                  </td>
                  <td className="px-3.5 py-3 space-y-1 whitespace-nowrap">
                    <div><Badge tone={PRIO_TONE[o.priority] ?? 'blue'}>{o.priority === 'STAT' ? 'STAT' : fmtEnum(o.priority)}</Badge></div>
                    <div><Badge tone={STATUS_TONE[o.status] ?? 'neutral'}>{fmtEnum(o.status)}</Badge></div>
                  </td>
                  <td className="px-3.5 py-3 text-right whitespace-nowrap">
                    <div className="inline-flex flex-col items-end gap-1">
                      {o.status === 'PENDING' && (
                        <Button
                          variant="secondary"
                          className="px-2.5 py-1 text-xs"
                          onClick={() => actionMut.mutate({ id: o.id, payload: { sourceType: o.sourceType, sign: true } })}
                        >
                          <CheckCircle2 className="h-3 w-3 text-emerald-600" /> Sign &amp; Verify
                        </Button>
                      )}
                      {o.status === 'VERIFIED' && (
                        <Button
                          variant="secondary"
                          className="px-2.5 py-1 text-xs"
                          onClick={() => actionMut.mutate({ id: o.id, payload: { sourceType: o.sourceType, status: 'IN_PROGRESS' } })}
                        >
                          Start
                        </Button>
                      )}
                      {o.status === 'IN_PROGRESS' && (
                        <Button
                          variant="secondary"
                          className="px-2.5 py-1 text-xs"
                          onClick={() => actionMut.mutate({ id: o.id, payload: { sourceType: o.sourceType, status: 'COMPLETED' } })}
                        >
                          Complete
                        </Button>
                      )}
                      {!['COMPLETED', 'CANCELLED'].includes(o.status) && (
                        <Button
                          variant="ghost"
                          className="px-2 py-0.5 text-xs text-rose-600"
                          onClick={() => actionMut.mutate({ id: o.id, payload: { sourceType: o.sourceType, status: 'CANCELLED' } })}
                        >
                          <XCircle className="h-3 w-3" /> Cancel
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {paged.length === 0 && (
                <tr><td colSpan={6} className="px-4 py-8 text-center text-sm text-slate-500">No CPOE orders match your filters.</td></tr>
              )}
            </tbody>
          </table>
        )}
        <div className="px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
          <span>Showing {paged.length} of {filtered.length} orders</span>
          <div className="flex gap-1.5">
            <Button variant="secondary" className="px-2.5 py-1 text-xs" disabled={page <= 1} onClick={() => setPage(page - 1)}>Prev</Button>
            <span className="px-2 py-1">Page {page} / {totalPages}</span>
            <Button variant="secondary" className="px-2.5 py-1 text-xs" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>Next</Button>
          </div>
        </div>
      </Card>

      {/* New Order Modal */}
      {open && (
        <QuickModal title="New CPOE Order" onClose={() => setOpen(false)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); createMut.mutate(); }}>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Patient *</label>
                <SearchableSelect
                  required
                  value={form.patientId}
                  onChange={(val) => setForm({ ...form, patientId: val })}
                  options={patientOptions}
                  placeholder="Select patient..."
                  searchPlaceholder="Search patient name..."
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Ordering Physician</label>
                <SearchableSelect
                  value={form.orderedById}
                  onChange={(val) => setForm({ ...form, orderedById: val })}
                  options={physicianOptions}
                  placeholder="Select physician..."
                  searchPlaceholder="Search physician name..."
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Order Type</label>
                <Select value={form.orderType} onChange={(e) => setForm({ ...form, orderType: e.target.value })}>
                  <option value="DIET">Diet</option>
                  <option value="LAB">Lab</option>
                  <option value="MEDICATION">Medication</option>
                  <option value="NURSING">Nursing</option>
                  <option value="RADIOLOGY">Radiology</option>
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Priority</label>
                <Select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
                  <option value="ROUTINE">Routine</option>
                  <option value="STAT">STAT</option>
                  <option value="URGENT">Urgent</option>
                </Select>
              </div>
            </div>
            {form.orderType === 'RADIOLOGY' && (
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Modality</label>
                <Select value={form.modality} onChange={(e) => setForm({ ...form, modality: e.target.value })}>
                  <option value="CT">CT</option>
                  <option value="MRI">MRI</option>
                  <option value="ULTRASOUND">Ultrasound</option>
                  <option value="XRAY">X-Ray</option>
                </Select>
              </div>
            )}
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Order Details *</label><Input required value={form.summary} onChange={(e) => setForm({ ...form, summary: e.target.value })} /></div>
            {form.orderSet && <p className="text-xs text-emerald-700">Template applied: <strong>{form.orderSet}</strong></p>}
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMut.isPending}>Submit Order</Button>
            </div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
