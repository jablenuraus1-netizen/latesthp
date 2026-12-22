import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import {
  AlertTriangle,
  ArrowRightLeft,
  FileText,
  Plus,
  Search,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { fmtCurrency, fmtDateOnly, fmtDoctorName, fmtEnum, fmtPlural, sortByNameAsc } from '../../lib/utils';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal, downloadAuthFile } from '../../components/ui/QuickModal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';

export function AdmissionsPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();

  const [search, setSearch] = useState('');
  const [wardFilter, setWardFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [admitOpen, setAdmitOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<any | null>(null);
  const [dischargeTarget, setDischargeTarget] = useState<any | null>(null);
  const [err, setErr] = useState('');

  const [form, setForm] = useState({ patientId: '', bedId: '', admittingDocId: '', diagnosis: '' });
  const [editForm, setEditForm] = useState({ diagnosis: '', admittingDocId: '', bedId: '', transferReason: '' });
  const [summary, setSummary] = useState('Discharged in stable condition.');

  const { data: items = [], isLoading } = useQuery<any[]>({
    queryKey: ['admissions'],
    queryFn: () => apiFetch('/admissions'),
  });
  const { data: wards = [] } = useQuery<any[]>({
    queryKey: ['wards'],
    queryFn: () => apiFetch('/wards'),
  });
  const { data: patients = [] } = useQuery<any[]>({
    queryKey: ['patients-min'],
    queryFn: async () => {
      const r = await apiFetch<any>('/patients?limit=100');
      return Array.isArray(r) ? r : r?.items ?? [];
    },
  });
  const { data: employees = [] } = useQuery<any[]>({
    queryKey: ['employees-min'],
    queryFn: async () => {
      const r = await apiFetch<any>('/employees?limit=100');
      return Array.isArray(r) ? r : r?.items ?? [];
    },
  });

  const doctors = useMemo(
    () =>
      employees.filter(
        (e: any) =>
          !/administration|human resource|\bhr\b/i.test(String(e.department?.name ?? '')) &&
          (/doctor|surgeon|cardiolog|neurolog|pediatr|orthop|physician|consultant/i.test(String(e.designation ?? '')) ||
            String(e.licenseNumber ?? '').startsWith('BMDC-')),
      ),
    [employees],
  );

  const availBeds = useMemo(
    () =>
      sortByNameAsc(
        wards.flatMap((w: any) =>
          (w.beds ?? []).filter((b: any) => b.status === 'AVAILABLE').map((b: any) => ({ ...b, wardName: w.name })),
        ),
        (b: any) => `${b.wardName} ${b.bedNumber}`,
      ),
    [wards],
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

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((a: any) => {
      if (statusFilter && a.status !== statusFilter) return false;
      if (wardFilter && a.bed?.ward?.id !== wardFilter && a.bed?.ward?.name !== wardFilter) return false;
      if (!q) return true;
      const hay = `${a.admissionCode} ${a.patient?.firstName ?? ''} ${a.patient?.lastName ?? ''} ${a.patient?.patientCode ?? ''} ${a.diagnosis ?? ''} ${a.bed?.ward?.name ?? ''} ${a.bed?.bedNumber ?? ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [items, search, wardFilter, statusFilter]);

  const kpis = useMemo(() => {
    const active = items.filter((a) => a.status === 'ADMITTED');
    const discharged = items.filter((a) => a.status === 'DISCHARGED');
    const avgLos =
      items.length > 0
        ? (items.reduce((s, a) => s + Number(a.losDays ?? 1), 0) / items.length).toFixed(1)
        : '0.0';
    const totalAccrued = active.reduce((s, a) => s + Number(a.accruedCharges ?? 0), 0);
    return { active: active.length, discharged: discharged.length, avgLos, totalAccrued };
  }, [items]);

  const admitMut = useMutation({
    mutationFn: () =>
      apiFetch('/admissions', {
        method: 'POST',
        body: JSON.stringify({
          patientId: form.patientId,
          ...(form.bedId ? { bedId: form.bedId } : {}),
          ...(form.admittingDocId ? { admittingDocId: form.admittingDocId } : {}),
          diagnosis: form.diagnosis,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admissions'] });
      qc.invalidateQueries({ queryKey: ['wards'] });
      setAdmitOpen(false);
      setErr('');
      setForm({ patientId: '', bedId: '', admittingDocId: '', diagnosis: '' });
      toast.success('Patient admitted');
    },
    onError: (e: any) => setErr(e?.message || 'Admission failed'),
  });

  const editMut = useMutation({
    mutationFn: () =>
      apiFetch(`/admissions/${editTarget.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          diagnosis: editForm.diagnosis,
          admittingDocId: editForm.admittingDocId || null,
          ...(editForm.bedId && editForm.bedId !== editTarget.bedId ? { bedId: editForm.bedId, transferReason: editForm.transferReason } : {}),
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admissions'] });
      qc.invalidateQueries({ queryKey: ['wards'] });
      setEditTarget(null);
      toast.success('Admission updated');
    },
    onError: (e: any) => toast.error(e?.message || 'Update failed'),
  });

  const dischargeMut = useMutation({
    mutationFn: () =>
      apiFetch(`/admissions/${dischargeTarget.id}/discharge`, {
        method: 'POST',
        body: JSON.stringify({ dischargeSummary: summary }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admissions'] });
      qc.invalidateQueries({ queryKey: ['wards'] });
      qc.invalidateQueries({ queryKey: ['invoices'] });
      setDischargeTarget(null);
      setSummary('Discharged in stable condition.');
      toast.success('Patient discharged and invoice generated');
    },
    onError: (e: any) => toast.error(e?.message || 'Discharge failed'),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Admissions &amp; Discharges</h1>
          <p className="text-sm text-slate-500">
            Track inpatient stays, attending physicians, length of stay, accrued bed charges, transfers, and discharges.
          </p>
        </div>
        <Button type="button" onClick={() => { setErr(''); setAdmitOpen(true); }}>
          <Plus className="h-4 w-4" />
          Admit Patient
        </Button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-4"><p className="text-xs uppercase font-medium text-slate-500">Active Inpatients</p><p className="text-2xl font-bold text-amber-700 mt-1">{kpis.active}</p></Card>
        <Card className="p-4"><p className="text-xs uppercase font-medium text-slate-500">Discharged</p><p className="text-2xl font-bold text-emerald-700 mt-1">{kpis.discharged}</p></Card>
        <Card className="p-4"><p className="text-xs uppercase font-medium text-slate-500">Avg. Length of Stay</p><p className="text-2xl font-bold text-slate-900 dark:text-white mt-1">{kpis.avgLos} days</p></Card>
        <Card className="p-4"><p className="text-xs uppercase font-medium text-slate-500">Active Accrued Charges</p><p className="text-2xl font-bold text-blue-700 mt-1">{fmtCurrency(kpis.totalAccrued)}</p></Card>
      </div>

      <Card className="p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          <div className="relative lg:col-span-2">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search code, patient, diagnosis, bed..."
              className="pl-9"
            />
          </div>
          <Select value={wardFilter} onChange={(e) => setWardFilter(e.target.value)}>
            <option value="">All Wards</option>
            {sortByNameAsc(wards, (w: any) => w.name ?? '').map((w: any) => (
              <option key={w.id} value={w.id}>{w.name}</option>
            ))}
          </Select>
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">All Statuses</option>
            <option value="ADMITTED">Admitted</option>
            <option value="DISCHARGED">Discharged</option>
          </Select>
        </div>

        <div className="overflow-x-auto">
          {isLoading ? (
            <p className="text-sm text-slate-500 py-6 text-center">Loading admissions...</p>
          ) : filtered.length === 0 ? (
            <p className="text-sm text-slate-400 py-6 text-center">No admissions match your filters.</p>
          ) : (
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 bg-slate-50 dark:bg-slate-900/60">
                  <th className="px-3 py-2.5">Patient</th>
                  <th className="px-3 py-2.5">Ward / Bed</th>
                  <th className="px-3 py-2.5">Attending Doctor</th>
                  <th className="px-3 py-2.5">Diagnosis</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Admitted</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">LOS / Charges</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((a: any) => (
                  <tr key={a.id} className="border-b border-slate-100 dark:border-slate-800/60 hover:bg-slate-50 dark:hover:bg-slate-800/40 align-top">
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => a.patient?.id && navigate(`/emr?patientId=${a.patient.id}`)}
                        className="font-medium text-slate-900 dark:text-white hover:text-emerald-700 hover:underline text-left"
                      >
                        {a.patient ? `${a.patient.firstName} ${a.patient.lastName}` : 'Patient'}
                      </button>
                      {a.patient?.guardianName && (
                        <p className="text-[11px] text-slate-500 mt-0.5 whitespace-normal max-w-[220px]">
                          Guardian: {a.patient.guardianName}
                          {a.patient.guardianRelation ? ` (${a.patient.guardianRelation})` : ''}
                          {a.patient.guardianPhone ? ` · ${a.patient.guardianPhone}` : ''}
                        </p>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-xs whitespace-nowrap">
                      <p className="font-medium">{a.bed?.ward?.name ?? '—'}</p>
                      <p className="text-slate-500 font-mono">Bed {a.bed?.bedNumber ?? '—'}</p>
                    </td>
                    <td className="px-3 py-2.5 text-xs whitespace-nowrap">{fmtDoctorName(a.admittingDoctor)}</td>
                    <td className="px-3 py-2.5 text-xs max-w-[220px]">{a.diagnosis ?? '—'}</td>
                    <td className="px-3 py-2.5 text-xs whitespace-nowrap">{fmtDateOnly(a.admittedAt)}</td>
                    <td className="px-3 py-2.5 text-xs whitespace-nowrap">
                      <p className="font-semibold text-slate-900 dark:text-white">{fmtPlural(a.losDays ?? 1, 'day')}</p>
                      <p className="text-emerald-700 font-medium">{fmtCurrency(Number(a.accruedCharges ?? 0))}</p>
                    </td>
                    <td className="px-3 py-2.5">
                      <Badge tone={a.status === 'DISCHARGED' ? 'emerald' : 'amber'}>{fmtEnum(a.status)}</Badge>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex flex-wrap gap-1.5">
                        {a.status !== 'DISCHARGED' && (
                          <>
                            <Button
                              type="button"
                              variant="secondary"
                              className="px-2 py-1 text-xs"
                              onClick={() => {
                                setEditTarget(a);
                                setEditForm({
                                  diagnosis: a.diagnosis ?? '',
                                  admittingDocId: a.admittingDocId ?? '',
                                  bedId: a.bedId,
                                  transferReason: '',
                                });
                              }}
                            >
                              <ArrowRightLeft className="h-3 w-3" />
                              Edit / Transfer
                            </Button>
                            <Button
                              type="button"
                              variant="secondary"
                              className="px-2 py-1 text-xs border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                              onClick={() => setDischargeTarget(a)}
                            >
                              Discharge
                            </Button>
                          </>
                        )}
                        <Button
                          type="button"
                          variant="secondary"
                          className="px-2 py-1 text-xs"
                          onClick={() => downloadAuthFile(`/api/admissions/${a.id}/discharge-pdf`, `discharge-${a.admissionCode}.pdf`)}
                        >
                          <FileText className="h-3.5 w-3.5" />
                          PDF
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </Card>

      {admitOpen && (
        <QuickModal title="Admit Patient" onClose={() => setAdmitOpen(false)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); admitMut.mutate(); }}>
            {err && (
              <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 dark:border-rose-900/60 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{err}</span>
              </div>
            )}
            <div>
              <label className="block text-xs font-medium mb-1">Patient</label>
              <SearchableSelect
                required
                value={form.patientId}
                onChange={(v) => { setForm({ ...form, patientId: v }); setErr(''); }}
                options={patientOptions}
                placeholder="Select patient..."
                searchPlaceholder="Search patient by name or phone..."
              />
              {(() => {
                const sp = patients.find((p: any) => p.id === form.patientId);
                if (!sp?.guardianName) return null;
                return (
                  <div className="mt-1.5 rounded-lg border border-emerald-200 bg-emerald-50/70 dark:border-emerald-900/50 dark:bg-emerald-950/30 px-2.5 py-1.5 text-[11px] text-emerald-800 dark:text-emerald-200">
                    <span className="font-semibold">Guardian:</span> {sp.guardianName}
                    {sp.guardianRelation ? ` (${sp.guardianRelation})` : ''}
                    {sp.guardianPhone ? ` · ${sp.guardianPhone}` : ''}
                    {sp.guardianNid ? ` · NID: ${sp.guardianNid}` : ''}
                  </div>
                );
              })()}
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Attending Doctor</label>
              <SearchableSelect
                value={form.admittingDocId}
                onChange={(v) => setForm({ ...form, admittingDocId: v })}
                options={doctorOptions}
                placeholder="Select attending physician..."
                searchPlaceholder="Search doctor by name or specialty..."
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Available Bed (optional — auto-assigns)</label>
              <Select value={form.bedId} onChange={(e) => setForm({ ...form, bedId: e.target.value })}>
                <option value="">Auto-assign first available bed</option>
                {availBeds.map((b: any) => <option key={b.id} value={b.id}>{b.wardName} — {b.bedNumber} ({fmtCurrency(Number(b.dailyRate))}/day)</option>)}
              </Select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Admitting Diagnosis</label>
              <Input required value={form.diagnosis} onChange={(e) => setForm({ ...form, diagnosis: e.target.value })} placeholder="e.g. Community-Acquired Pneumonia" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setAdmitOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={admitMut.isPending}>Admit Patient</Button>
            </div>
          </form>
        </QuickModal>
      )}

      {editTarget && (
        <QuickModal title={`Edit / Transfer — ${editTarget.admissionCode}`} onClose={() => setEditTarget(null)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); editMut.mutate(); }}>
            <div>
              <label className="block text-xs font-medium mb-1">Diagnosis</label>
              <Input required value={editForm.diagnosis} onChange={(e) => setEditForm({ ...editForm, diagnosis: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Attending Doctor</label>
              <SearchableSelect
                value={editForm.admittingDocId}
                onChange={(v) => setEditForm({ ...editForm, admittingDocId: v })}
                options={doctorOptions}
                placeholder="Unassigned"
                searchPlaceholder="Search doctor..."
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Transfer to Bed (current: {editTarget.bed?.ward?.name} / {editTarget.bed?.bedNumber})</label>
              <Select value={editForm.bedId} onChange={(e) => setEditForm({ ...editForm, bedId: e.target.value })}>
                <option value={editTarget.bedId}>Keep current bed ({editTarget.bed?.bedNumber})</option>
                {availBeds.map((b: any) => (
                  <option key={b.id} value={b.id}>{b.wardName} — {b.bedNumber} ({fmtCurrency(Number(b.dailyRate))}/day)</option>
                ))}
              </Select>
            </div>
            {editForm.bedId !== editTarget.bedId && (
              <div>
                <label className="block text-xs font-medium mb-1">Transfer Reason</label>
                <Input value={editForm.transferReason} onChange={(e) => setEditForm({ ...editForm, transferReason: e.target.value })} placeholder="Step-down care, isolation, etc." />
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setEditTarget(null)}>Cancel</Button>
              <Button type="submit" disabled={editMut.isPending}>Save Changes</Button>
            </div>
          </form>
        </QuickModal>
      )}

      {dischargeTarget && (
        <QuickModal title={`Discharge — ${dischargeTarget.admissionCode}`} onClose={() => setDischargeTarget(null)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); dischargeMut.mutate(); }}>
            <p className="text-xs text-slate-500">
              Length of stay: <strong>{fmtPlural(dischargeTarget.losDays ?? 1, 'day')}</strong> · Estimated bed charge:{' '}
              <strong>{fmtCurrency(Number(dischargeTarget.accruedCharges ?? 0))}</strong> (+5% tax). The bed will be marked <strong>Cleaning</strong>.
            </p>
            <div>
              <label className="block text-xs font-medium mb-1">Discharge Summary &amp; Instructions</label>
              <textarea
                required
                rows={4}
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setDischargeTarget(null)}>Cancel</Button>
              <Button type="submit" disabled={dischargeMut.isPending}>Confirm Discharge</Button>
            </div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
