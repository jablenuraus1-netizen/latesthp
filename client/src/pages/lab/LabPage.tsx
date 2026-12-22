import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Clock, FileDown, FlaskConical, Plus, Search, Zap } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal, downloadAuthFile } from '../../components/ui/QuickModal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { fmtDateTime, fmtDoctorName, fmtEnum, sortByNameAsc } from '../../lib/utils';

type ResultDraft = { itemId: string; testName: string; unit?: string | null; normalRange?: string | null; result: string; isAbnormal: boolean; notes: string };

export function LabPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [resultOrder, setResultOrder] = useState<any | null>(null);
  const [drafts, setDrafts] = useState<ResultDraft[]>([]);
  const [orderForm, setOrderForm] = useState({ patientId: '', priority: 'ROUTINE', orderedBy: '', sampleType: 'BLOOD', testIds: [] as string[] });

  const { data: orders = [], isLoading } = useQuery<any[]>({ queryKey: ['lab-orders'], queryFn: () => apiFetch('/lab/orders') });
  const { data: tests = [] } = useQuery<any[]>({ queryKey: ['lab-tests'], queryFn: () => apiFetch('/lab/tests') });
  const { data: patients = [] } = useQuery<any[]>({
    queryKey: ['patients-min'],
    queryFn: async () => {
      const r = await apiFetch<any>('/patients?limit=150');
      return Array.isArray(r) ? r : r?.items ?? [];
    },
  });
  const { data: employees = [] } = useQuery<any[]>({
    queryKey: ['employees-docs'],
    queryFn: async () => {
      const r = await apiFetch<any>('/employees?limit=100');
      return Array.isArray(r) ? r : r?.items ?? [];
    },
  });

  const doctors = useMemo(
    () => employees.filter((e: any) => /doctor|physician|consultant|surgeon|cardiolog|neurolog|pediatr|gynec|intern|md/i.test(`${e.designation ?? ''} ${e.department?.name ?? ''}`)),
    [employees],
  );

  const patientOptions = useMemo(
    () =>
      patients.map((p: any) => ({
        value: p.id,
        label: `${p.firstName} ${p.lastName}`,
        sublabel: [p.phone, p.bloodGroup].filter(Boolean).join(' · ') || undefined,
      })),
    [patients],
  );

  const doctorOptions = useMemo(
    () =>
      (doctors.length > 0 ? doctors : employees).map((d: any) => ({
        value: d.id,
        label: fmtDoctorName(d),
        sublabel: d.specialization ?? d.designation ?? undefined,
      })),
    [doctors, employees],
  );

  const createMut = useMutation({
    mutationFn: () =>
      apiFetch('/lab/orders', {
        method: 'POST',
        body: JSON.stringify(orderForm),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['lab-orders'] });
      toast.success('Lab order created with specimen barcode');
      setCreateOpen(false);
      setOrderForm({ patientId: '', priority: 'ROUTINE', orderedBy: '', sampleType: 'BLOOD', testIds: [] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const saveResultMut = useMutation({
    mutationFn: () =>
      apiFetch(`/lab/orders/${resultOrder.id}/result`, {
        method: 'PATCH',
        body: JSON.stringify({
          results: drafts.map((d) => ({
            itemId: d.itemId,
            result: d.result,
            isAbnormal: d.isAbnormal,
            notes: d.notes || undefined,
          })),
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['lab-orders'] });
      toast.success('Laboratory results saved');
      setResultOrder(null);
      setDrafts([]);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const openResults = (order: any) => {
    setResultOrder(order);
    setDrafts(
      (order.items ?? []).map((it: any) => ({
        itemId: it.id,
        testName: it.labTest?.name ?? 'Lab Test',
        unit: it.labTest?.unit,
        normalRange: it.labTest?.normalRange,
        result: it.result ?? '',
        isAbnormal: Boolean(it.isAbnormal),
        notes: it.notes ?? '',
      })),
    );
  };

  const kpis = useMemo(() => {
    const total = orders.length;
    const pending = orders.filter((o) => o.status !== 'COMPLETED').length;
    const completed = orders.filter((o) => o.status === 'COMPLETED').length;
    const abnormal = orders.filter((o) => (o.items ?? []).some((it: any) => it.isAbnormal)).length;
    const stat = orders.filter((o) => o.priority === 'STAT').length;
    return { total, pending, completed, abnormal, stat };
  }, [orders]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (priorityFilter && o.priority !== priorityFilter) return false;
      if (statusFilter && o.status !== statusFilter) return false;
      if (!q) return true;
      const hay = [
        o.orderCode,
        o.specimenBarcode,
        o.orderingDoctorName,
        o.patient?.firstName,
        o.patient?.lastName,
        o.patient?.patientCode,
        ...(o.items ?? []).map((it: any) => it.labTest?.name ?? ''),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [orders, search, priorityFilter, statusFilter]);

  const statusTone = (s: string) =>
    s === 'COMPLETED' ? 'emerald' : s === 'PROCESSING' ? 'indigo' : s === 'CANCELLED' ? 'rose' : 'blue';

  const priorityTone = (p: string) =>
    p === 'STAT' ? 'rose' : p === 'URGENT' ? 'orange' : 'neutral';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Laboratory (LIS)</h1>
          <p className="text-sm text-slate-500">Order diagnostic panels, track specimens, enter results, and flag abnormal findings.</p>
        </div>
        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" /> New Lab Order
        </Button>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <Card className="p-4 flex items-center gap-3">
          <FlaskConical className="h-5 w-5 text-emerald-600 shrink-0" />
          <div><p className="text-xs text-slate-500">Total Orders</p><p className="text-xl font-bold">{kpis.total}</p></div>
        </Card>
        <Card className="p-4 flex items-center gap-3">
          <Clock className="h-5 w-5 text-amber-600 shrink-0" />
          <div><p className="text-xs text-slate-500">Pending</p><p className="text-xl font-bold">{kpis.pending}</p></div>
        </Card>
        <Card className="p-4 flex items-center gap-3">
          <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
          <div><p className="text-xs text-slate-500">Completed</p><p className="text-xl font-bold">{kpis.completed}</p></div>
        </Card>
        <Card className="p-4 flex items-center gap-3">
          <AlertTriangle className="h-5 w-5 text-rose-600 shrink-0" />
          <div><p className="text-xs text-slate-500">Abnormal Orders</p><p className="text-xl font-bold text-rose-600">{kpis.abnormal}</p></div>
        </Card>
        <Card className="p-4 flex items-center gap-3">
          <Zap className="h-5 w-5 text-orange-600 shrink-0" />
          <div><p className="text-xs text-slate-500">STAT Priority</p><p className="text-xl font-bold text-orange-600">{kpis.stat}</p></div>
        </Card>
      </div>

      <Card className="p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search order, specimen, patient, test..." className="pl-8" />
          </div>
          <Select value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)} className="w-40">
            <option value="">All Priorities</option>
            <option value="ROUTINE">Routine</option>
            <option value="STAT">STAT</option>
            <option value="URGENT">Urgent</option>
          </Select>
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-40">
            <option value="">All Statuses</option>
            <option value="COMPLETED">Completed</option>
            <option value="ORDERED">Ordered</option>
            <option value="PROCESSING">Processing</option>
          </Select>
        </div>

        <div className="overflow-x-auto">
          {isLoading ? (
            <p className="text-sm text-slate-500 py-6 text-center">Loading laboratory orders...</p>
          ) : (
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500 bg-slate-50 dark:bg-slate-900">
                  <th className="px-2 py-2">Patient</th>
                  <th className="px-2 py-2">Ordering Doctor</th>
                  <th className="px-2 py-2">Panel Results &amp; Ref Ranges</th>
                  <th className="px-2 py-2">Timestamps</th>
                  <th className="px-2 py-2">Priority / Status</th>
                  <th className="px-2 py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((o: any) => {
                  const hasResults = Boolean(o.hasResults || (o.items ?? []).some((it: any) => it.result && String(it.result).trim()));
                  const isCompleted = o.status === 'COMPLETED';
                  return (
                    <tr key={o.id} className="border-b border-slate-100 dark:border-slate-800/70 align-top hover:bg-slate-50/70 dark:hover:bg-slate-900/50">
                      <td className="px-2 py-2 max-w-[140px]">
                        <div className="font-medium leading-snug">{o.patient ? `${o.patient.firstName} ${o.patient.lastName}` : '—'}</div>
                        <div className="text-[11px] text-slate-500">{fmtEnum(o.sampleType ?? 'BLOOD')}</div>
                      </td>
                      <td className="px-2 py-2 max-w-[130px] text-xs text-slate-700 dark:text-slate-300 leading-snug">
                        {o.orderingDoctor ? fmtDoctorName(o.orderingDoctor) : o.orderingDoctorName || '—'}
                      </td>
                      <td className="px-2 py-2 min-w-[190px]">
                        <div className="space-y-1">
                          {(o.items ?? []).map((it: any) => (
                            <div key={it.id} className="flex flex-wrap items-center gap-1 text-xs leading-snug">
                              <span className="font-medium text-slate-800 dark:text-slate-200">{it.labTest?.name}:</span>
                              {it.result ? (
                                <>
                                  <span className={it.isAbnormal ? 'font-bold text-rose-600' : 'text-slate-700 dark:text-slate-300'}>
                                    {it.result} {it.labTest?.unit ?? ''}
                                  </span>
                                  <span className="text-[11px] text-slate-400">(Ref: {it.labTest?.normalRange ?? '—'})</span>
                                  <Badge tone={it.isAbnormal ? 'rose' : 'emerald'} className="px-2 py-0 text-[11px]">{it.isAbnormal ? 'Abnormal' : 'Normal'}</Badge>
                                </>
                              ) : (
                                <span className="text-slate-400 italic">Pending ({it.labTest?.normalRange ? `Ref: ${it.labTest.normalRange}` : 'Awaiting'})</span>
                              )}
                            </div>
                          ))}
                        </div>
                      </td>
                      <td className="px-2 py-2 text-[11px] text-slate-600 dark:text-slate-400 whitespace-nowrap leading-snug">
                        <div>Ord: {fmtDateTime(o.orderedAt)}</div>
                        <div>Ver: {o.verifiedAt ? fmtDateTime(o.verifiedAt) : 'Pending'}</div>
                      </td>
                      <td className="px-2 py-2 whitespace-nowrap space-y-1">
                        <div><Badge tone={priorityTone(o.priority)} className="px-2 py-0 text-[11px]">{fmtEnum(o.priority)}</Badge></div>
                        <div><Badge tone={statusTone(o.status)} className="px-2 py-0 text-[11px]">{fmtEnum(o.status)}</Badge></div>
                      </td>
                      <td className="px-2 py-2 whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button variant={isCompleted || hasResults ? 'secondary' : 'primary'} className="py-1 px-2 text-xs" onClick={() => openResults(o)}>
                            {isCompleted || hasResults ? 'View/Edit' : 'Enter'}
                          </Button>
                          <Button
                            variant="secondary"
                            className="py-1 px-2 text-xs"
                            disabled={!hasResults}
                            title={hasResults ? 'Download PDF report' : 'Enter results before generating PDF report'}
                            onClick={() => downloadAuthFile(`/api/lab/orders/${o.id}/pdf`, `lab-${o.orderCode}.pdf`)}
                          >
                            <FileDown className="h-3.5 w-3.5" /> PDF
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filtered.length === 0 && (
                  <tr><td colSpan={6} className="px-2 py-8 text-center text-sm text-slate-400">No matching lab orders found.</td></tr>
                )}
              </tbody>
            </table>
          )}
        </div>
      </Card>

      {createOpen && (
        <QuickModal title="New Laboratory Order" size="lg" onClose={() => setCreateOpen(false)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (orderForm.testIds.length === 0) { toast.error('Select at least one lab test'); return; } createMut.mutate(); }}>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Patient *</label>
                <SearchableSelect
                  required
                  value={orderForm.patientId}
                  onChange={(v) => setOrderForm({ ...orderForm, patientId: v })}
                  options={patientOptions}
                  placeholder="Select patient..."
                  searchPlaceholder="Search patient by name or phone..."
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Ordering Doctor</label>
                <SearchableSelect
                  value={orderForm.orderedBy}
                  onChange={(v) => setOrderForm({ ...orderForm, orderedBy: v })}
                  options={doctorOptions}
                  placeholder="Select doctor..."
                  searchPlaceholder="Search doctor by name..."
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Priority</label>
                <Select value={orderForm.priority} onChange={(e) => setOrderForm({ ...orderForm, priority: e.target.value })}>
                  <option value="ROUTINE">Routine</option>
                  <option value="STAT">STAT</option>
                  <option value="URGENT">Urgent</option>
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Sample / Specimen Type</label>
                <Select value={orderForm.sampleType} onChange={(e) => setOrderForm({ ...orderForm, sampleType: e.target.value })}>
                  <option value="BLOOD">Blood (Venous)</option>
                  <option value="SERUM">Serum</option>
                  <option value="SPUTUM">Sputum</option>
                  <option value="SWAB">Swab</option>
                  <option value="URINE">Urine</option>
                </Select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Select Panel Tests *</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-52 overflow-y-auto border border-slate-200 dark:border-slate-700 rounded-lg p-2.5">
                {sortByNameAsc(tests, (t: any) => t.name ?? '').map((t: any) => {
                  const checked = orderForm.testIds.includes(t.id);
                  return (
                    <label key={t.id} className="flex items-start gap-2 text-xs p-1.5 rounded hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          setOrderForm((prev) => ({
                            ...prev,
                            testIds: e.target.checked ? [...prev.testIds, t.id] : prev.testIds.filter((id) => id !== t.id),
                          }));
                        }}
                        className="mt-0.5 accent-emerald-600"
                      />
                      <div>
                        <div className="font-medium">{t.name}</div>
                        <div className="text-[11px] text-slate-500">{t.category} • Ref: {t.normalRange ?? '—'} {t.unit ?? ''}</div>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMut.isPending}>{createMut.isPending ? 'Creating...' : 'Create Order'}</Button>
            </div>
          </form>
        </QuickModal>
      )}

      {resultOrder && (
        <QuickModal title={`Laboratory Results — ${resultOrder.orderCode}`} size="lg" onClose={() => setResultOrder(null)}>
          <div className="mb-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3 text-xs flex flex-wrap gap-4">
            <span><strong>Patient:</strong> {resultOrder.patient?.firstName} {resultOrder.patient?.lastName} ({resultOrder.patient?.patientCode})</span>
            <span><strong>Specimen:</strong> <span className="font-mono">{resultOrder.specimenBarcode ?? 'N/A'}</span></span>
            <span><strong>Ordered:</strong> {fmtDateTime(resultOrder.orderedAt)}</span>
          </div>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); saveResultMut.mutate(); }}>
            {drafts.map((d, idx) => (
              <div key={d.itemId} className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-sm">{d.testName}</span>
                  <span className="text-xs text-slate-500">Ref Range: <strong>{d.normalRange ?? 'N/A'}</strong> {d.unit ?? ''}</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                  <div className="sm:col-span-5">
                    <Input
                      placeholder={`Value (${d.unit ?? 'result'})`}
                      value={d.result}
                      onChange={(e) => {
                        const next = [...drafts];
                        next[idx] = { ...d, result: e.target.value };
                        setDrafts(next);
                      }}
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <Input
                      placeholder="Optional note..."
                      value={d.notes}
                      onChange={(e) => {
                        const next = [...drafts];
                        next[idx] = { ...d, notes: e.target.value };
                        setDrafts(next);
                      }}
                    />
                  </div>
                  <label className="sm:col-span-3 flex items-center gap-1.5 text-xs font-medium text-rose-700 dark:text-rose-400 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={d.isAbnormal}
                      onChange={(e) => {
                        const next = [...drafts];
                        next[idx] = { ...d, isAbnormal: e.target.checked };
                        setDrafts(next);
                      }}
                      className="accent-rose-600"
                    />
                    Flag Abnormal
                  </label>
                </div>
              </div>
            ))}
            <div className="flex justify-between items-center pt-2">
              {resultOrder.hasResults ? (
                <Button type="button" variant="secondary" onClick={() => downloadAuthFile(`/api/lab/orders/${resultOrder.id}/pdf`, `lab-${resultOrder.orderCode}.pdf`)}>
                  <FileDown className="h-4 w-4" /> Download PDF
                </Button>
              ) : <span />}
              <div className="flex gap-2">
                <Button type="button" variant="secondary" onClick={() => setResultOrder(null)}>Cancel</Button>
                <Button type="submit" disabled={saveResultMut.isPending}>{saveResultMut.isPending ? 'Saving...' : 'Save Results'}</Button>
              </div>
            </div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
