import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Clock, Eye, FileDown, Plus, Scan, Search, Zap } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal, downloadAuthFile } from '../../components/ui/QuickModal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { fmtCurrency, fmtDateTime, fmtDoctorName, fmtEnum } from '../../lib/utils';

export function RadiologyPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [modalityFilter, setModalityFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [viewerOrder, setViewerOrder] = useState<any | null>(null);
  const [reportOrder, setReportOrder] = useState<any | null>(null);
  const [reportText, setReportText] = useState('');
  const [radiologist, setRadiologist] = useState('');
  const [form, setForm] = useState({ patientId: '', modality: 'XRAY', studyName: '', price: '1500', priority: 'ROUTINE', orderingDoctor: '' });

  const { data: orders = [], isLoading } = useQuery<any[]>({ queryKey: ['radiology'], queryFn: () => apiFetch('/radiology') });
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
    () => employees.filter((e: any) => /doctor|physician|consultant|surgeon|cardiolog|neurolog|pediatr|gynec|radiolog|intern|md/i.test(`${e.designation ?? ''} ${e.department?.name ?? ''}`)),
    [employees],
  );
  const patientOptions = useMemo(
    () => patients.map((p: any) => ({ value: p.id, label: `${p.firstName} ${p.lastName}`, sublabel: [fmtEnum(p.gender), p.phone].filter(Boolean).join(' · ') })),
    [patients],
  );
  const doctorNameOptions = useMemo(
    () => (doctors.length > 0 ? doctors : employees).map((d: any) => {
      const name = fmtDoctorName(d);
      return { value: name, label: name, sublabel: d.specialization ?? d.designation ?? undefined };
    }),
    [doctors, employees],
  );

  const selectedPatient = useMemo(() => patients.find((p: any) => p.id === form.patientId), [patients, form.patientId]);
  const isMaleMammo = Boolean(selectedPatient && String(selectedPatient.gender).toUpperCase() === 'MALE' && form.modality.toUpperCase().includes('MAMMO'));

  const createMut = useMutation({
    mutationFn: () =>
      apiFetch('/radiology', {
        method: 'POST',
        body: JSON.stringify({ ...form, price: Number(form.price || 1500) }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['radiology'] });
      toast.success('Radiology order created');
      setCreateOpen(false);
      setForm({ patientId: '', modality: 'XRAY', studyName: '', price: '1500', priority: 'ROUTINE', orderingDoctor: '' });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const reportMut = useMutation({
    mutationFn: () =>
      apiFetch(`/radiology/${reportOrder.id}/report`, {
        method: 'PATCH',
        body: JSON.stringify({ reportText, radiologist: radiologist || undefined }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['radiology'] });
      toast.success('Radiology report saved');
      setReportOrder(null);
      setReportText('');
      setRadiologist('');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const kpis = useMemo(() => {
    const total = orders.length;
    const ordered = orders.filter((o) => o.status !== 'REPORTED').length;
    const reported = orders.filter((o) => o.status === 'REPORTED').length;
    const urgent = orders.filter((o) => o.priority === 'STAT' || o.priority === 'URGENT').length;
    return { total, ordered, reported, urgent };
  }, [orders]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (modalityFilter && o.modality !== modalityFilter) return false;
      if (priorityFilter && o.priority !== priorityFilter) return false;
      if (statusFilter && o.status !== statusFilter) return false;
      if (!q) return true;
      const hay = [o.orderCode, o.modality, o.studyName, o.radiologist, o.orderingDoctor, o.patient?.firstName, o.patient?.lastName, o.patient?.patientCode]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [orders, search, modalityFilter, priorityFilter, statusFilter]);

  const statusTone = (s: string) => (s === 'REPORTED' ? 'emerald' : s === 'IN_PROGRESS' ? 'indigo' : 'blue');
  const priorityTone = (p: string) => (p === 'STAT' ? 'rose' : p === 'URGENT' ? 'orange' : 'neutral');

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Radiology (RIS)</h1>
          <p className="text-sm text-slate-500">Imaging orders, clinical gender validation, report viewer, and PDF export.</p>
        </div>
        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" /> New Imaging Order
        </Button>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card className="p-4 flex items-center gap-3">
          <Scan className="h-5 w-5 text-emerald-600" />
          <div><p className="text-xs text-slate-500">Total Studies</p><p className="text-xl font-bold">{kpis.total}</p></div>
        </Card>
        <Card className="p-4 flex items-center gap-3">
          <Clock className="h-5 w-5 text-blue-600" />
          <div><p className="text-xs text-slate-500">Ordered / Pending</p><p className="text-xl font-bold">{kpis.ordered}</p></div>
        </Card>
        <Card className="p-4 flex items-center gap-3">
          <CheckCircle2 className="h-5 w-5 text-emerald-600" />
          <div><p className="text-xs text-slate-500">Reported</p><p className="text-xl font-bold">{kpis.reported}</p></div>
        </Card>
        <Card className="p-4 flex items-center gap-3">
          <Zap className="h-5 w-5 text-orange-600" />
          <div><p className="text-xs text-slate-500">STAT / Urgent</p><p className="text-xl font-bold text-orange-600">{kpis.urgent}</p></div>
        </Card>
      </div>

      <Card className="p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search order ID, patient, study, doctor..." className="pl-8" />
          </div>
          <Select value={modalityFilter} onChange={(e) => setModalityFilter(e.target.value)} className="w-36">
            <option value="">All Modalities</option>
            <option value="CT">CT</option>
            <option value="MAMMOGRAPHY">Mammography</option>
            <option value="MRI">MRI</option>
            <option value="ULTRASOUND">Ultrasound</option>
            <option value="XRAY">X-Ray</option>
          </Select>
          <Select value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)} className="w-36">
            <option value="">All Priorities</option>
            <option value="ROUTINE">Routine</option>
            <option value="STAT">STAT</option>
            <option value="URGENT">Urgent</option>
          </Select>
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-36">
            <option value="">All Statuses</option>
            <option value="ORDERED">Ordered</option>
            <option value="REPORTED">Reported</option>
          </Select>
        </div>

        <div className="overflow-x-auto">
          {isLoading ? (
            <p className="text-sm text-slate-500 py-6 text-center">Loading radiology orders...</p>
          ) : (
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 bg-slate-50 dark:bg-slate-900">
                  <th className="px-3 py-2.5">Requested Date</th>
                  <th className="px-3 py-2.5">Patient</th>
                  <th className="px-3 py-2.5">Modality / Study</th>
                  <th className="px-3 py-2.5">Ordering / Radiologist</th>
                  <th className="px-3 py-2.5">Priority</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((r: any) => (
                  <tr key={r.id} className="border-b border-slate-100 dark:border-slate-800/70 hover:bg-slate-50/70 dark:hover:bg-slate-900/50">
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <div className="text-xs text-slate-600 dark:text-slate-300">{fmtDateTime(r.createdAt)}</div>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <div className="font-medium">{r.patient ? `${r.patient.firstName} ${r.patient.lastName}` : '—'}</div>
                      <div className="text-xs text-slate-500">{fmtEnum(r.patient?.gender)}</div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone="indigo">{fmtEnum(r.modality)}</Badge>
                        <span className="font-medium leading-snug">{r.studyName}</span>
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">{fmtCurrency(Number(r.price ?? 0))}</div>
                    </td>
                    <td className="px-3 py-2.5 text-xs">
                      <div><span className="text-slate-500">Order:</span> {r.orderingDoctor ?? '—'}</div>
                      <div><span className="text-slate-500">Rad:</span> {r.radiologist ?? 'Pending'}</div>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap"><Badge tone={priorityTone(r.priority)}>{fmtEnum(r.priority)}</Badge></td>
                    <td className="px-3 py-2.5 whitespace-nowrap"><Badge tone={statusTone(r.status)}>{fmtEnum(r.status)}</Badge></td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Button variant="secondary" className="py-1 px-2 text-xs" onClick={() => setViewerOrder(r)}>
                          <Eye className="h-3.5 w-3.5" /> View
                        </Button>
                        <Button
                          variant={r.status === 'REPORTED' ? 'secondary' : 'primary'}
                          className="py-1 px-2.5 text-xs"
                          onClick={() => {
                            setReportOrder(r);
                            setReportText(r.reportText ?? '');
                            setRadiologist(r.radiologist ?? '');
                          }}
                        >
                          {r.status === 'REPORTED' ? 'Edit Report' : 'Write Report'}
                        </Button>
                        <Button variant="secondary" className="py-1 px-2 text-xs" onClick={() => downloadAuthFile(`/api/radiology/${r.id}/pdf`, `rad-${r.orderCode}.pdf`)}>
                          <FileDown className="h-3.5 w-3.5" /> PDF
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr><td colSpan={7} className="px-3 py-8 text-center text-sm text-slate-400">No radiology orders found.</td></tr>
                )}
              </tbody>
            </table>
          )}
        </div>
      </Card>

      {createOpen && (
        <QuickModal title="New Radiology / Imaging Order" onClose={() => setCreateOpen(false)}>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (isMaleMammo) { toast.error('Mammography cannot be ordered for a male patient.'); return; }
              createMut.mutate();
            }}
          >
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Patient *</label>
              <SearchableSelect
                required
                value={form.patientId}
                onChange={(v) => setForm({ ...form, patientId: v })}
                options={patientOptions}
                placeholder="Select patient..."
                searchPlaceholder="Search patient by name..."
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Modality *</label>
                <Select value={form.modality} onChange={(e) => setForm({ ...form, modality: e.target.value })}>
                  <option value="CT">CT Scan</option>
                  <option value="MAMMOGRAPHY">Mammography</option>
                  <option value="MRI">MRI</option>
                  <option value="ULTRASOUND">Ultrasound</option>
                  <option value="XRAY">X-Ray</option>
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
            {isMaleMammo && (
              <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-700">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>Clinical mismatch: Mammography screening cannot be ordered for a male patient.</span>
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Study Description *</label>
              <Input required placeholder="e.g. Chest X-Ray PA View" value={form.studyName} onChange={(e) => setForm({ ...form, studyName: e.target.value })} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Ordering Physician</label>
                <SearchableSelect
                  value={form.orderingDoctor}
                  onChange={(v) => setForm({ ...form, orderingDoctor: v })}
                  options={doctorNameOptions}
                  placeholder="Select physician..."
                  searchPlaceholder="Search doctor..."
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Fee (৳)</label>
                <Input type="number" min={0} step="0.01" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMut.isPending || isMaleMammo}>{createMut.isPending ? 'Creating...' : 'Create Order'}</Button>
            </div>
          </form>
        </QuickModal>
      )}

      {viewerOrder && (
        <QuickModal title={`Imaging Viewer — ${viewerOrder.orderCode}`} size="lg" onClose={() => setViewerOrder(null)}>
          <div className="space-y-4">
            <div className="rounded-xl bg-slate-900 text-slate-200 p-6 flex flex-col items-center justify-center min-h-[180px] border border-slate-700">
              <Scan className="h-12 w-12 text-emerald-400 mb-2" />
              <p className="font-semibold text-sm">{viewerOrder.modality} — {viewerOrder.studyName}</p>
              <p className="text-xs text-slate-400 mt-1">
                {viewerOrder.studies?.length ? `${viewerOrder.studies.length} DICOM series archived` : 'Diagnostic study preview placeholder'}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-lg bg-slate-50 dark:bg-slate-900 p-3">
                <p className="text-slate-500">Patient</p>
                <p className="font-semibold">{viewerOrder.patient?.firstName} {viewerOrder.patient?.lastName} ({viewerOrder.patient?.patientCode})</p>
              </div>
              <div className="rounded-lg bg-slate-50 dark:bg-slate-900 p-3">
                <p className="text-slate-500">Order / Priority</p>
                <p className="font-semibold">{viewerOrder.orderCode} • {fmtEnum(viewerOrder.priority)}</p>
              </div>
              <div className="rounded-lg bg-slate-50 dark:bg-slate-900 p-3">
                <p className="text-slate-500">Ordering Physician</p>
                <p className="font-semibold">{viewerOrder.orderingDoctor ?? '—'}</p>
              </div>
              <div className="rounded-lg bg-slate-50 dark:bg-slate-900 p-3">
                <p className="text-slate-500">Reporting Radiologist</p>
                <p className="font-semibold">{viewerOrder.radiologist ?? 'Pending'}</p>
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-slate-700 p-3">
              <p className="text-xs font-semibold uppercase text-slate-500 mb-1">Findings &amp; Impression</p>
              <p className="text-sm whitespace-pre-wrap">{viewerOrder.reportText || 'Report has not been finalized yet.'}</p>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => downloadAuthFile(`/api/radiology/${viewerOrder.id}/pdf`, `rad-${viewerOrder.orderCode}.pdf`)}>
                <FileDown className="h-4 w-4" /> Export PDF
              </Button>
              <Button onClick={() => setViewerOrder(null)}>Close</Button>
            </div>
          </div>
        </QuickModal>
      )}

      {reportOrder && (
        <QuickModal title={`Radiology Report — ${reportOrder.orderCode}`} onClose={() => setReportOrder(null)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); reportMut.mutate(); }}>
            <div className="text-xs text-slate-500">
              {reportOrder.patient?.firstName} {reportOrder.patient?.lastName} • {fmtEnum(reportOrder.modality)} — {reportOrder.studyName}
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Reporting Radiologist</label>
              <Input value={radiologist} onChange={(e) => setRadiologist(e.target.value)} placeholder="Dr. ..." />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Findings &amp; Impression *</label>
              <textarea
                required
                rows={5}
                value={reportText}
                onChange={(e) => setReportText(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-emerald-500"
                placeholder="Enter structured findings and clinical impression..."
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setReportOrder(null)}>Cancel</Button>
              <Button type="submit" disabled={reportMut.isPending}>{reportMut.isPending ? 'Saving...' : 'Save Report'}</Button>
            </div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
