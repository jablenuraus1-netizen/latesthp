import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  AlertTriangle,
  CheckCircle2,
  Edit2,
  FileText,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { fmtDateOnly, fmtDoctorName, fmtEnum, sortByNameAsc } from '../../lib/utils';
import { DOSAGE_ROUTES } from '../../lib/options';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal, downloadAuthFile } from '../../components/ui/QuickModal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';

interface RxItemDraft {
  medicineName: string;
  dosage: string;
  frequency: string;
  duration: string;
  quantity: number;
  route: string;
}

const ROUTES = sortByNameAsc([...DOSAGE_ROUTES]);
const DEFAULT_ITEM: RxItemDraft = {
  medicineName: '',
  dosage: '500mg',
  frequency: 'BID',
  duration: '7 days',
  quantity: 14,
  route: 'ORAL',
};

const CLINICAL_DOCTOR_RE = /doctor|dr\.|physician|surgeon|consultant|cardiolog|neurolog|pediatr|orthop|gynecol|dermat|radiolog|anesthes|oncolog|pulmon|gastro/i;

export function PrescriptionsPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [cancelTarget, setCancelTarget] = useState<any | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [err, setErr] = useState('');
  const [warnings, setWarnings] = useState<string[]>([]);
  const [patientId, setPatientId] = useState('');
  const [doctorId, setDoctorId] = useState('');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<RxItemDraft[]>([{ ...DEFAULT_ITEM }]);

  const { data: rxList = [], isLoading } = useQuery<any[]>({
    queryKey: ['prescriptions', search, statusFilter],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('search', search.trim());
      if (statusFilter) qs.set('status', statusFilter);
      const q = qs.toString();
      return apiFetch(`/prescriptions${q ? `?${q}` : ''}`);
    },
  });

  const { data: medicines = [] } = useQuery<any[]>({
    queryKey: ['rx-medicines'],
    queryFn: () => apiFetch('/prescriptions/medicines'),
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

  const doctors = useMemo(() => {
    const matched = employees.filter(
      (e: any) =>
        !/administration|human resource|\bhr\b/i.test(String(e.department?.name ?? '')) &&
        (CLINICAL_DOCTOR_RE.test(String(e.designation ?? '')) ||
          CLINICAL_DOCTOR_RE.test(String(e.specialization ?? '')) ||
          /^dr\.?\s/i.test(String(e.firstName ?? ''))),
    );
    return matched.length > 0 ? matched : employees;
  }, [employees]);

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
      doctors.map((d: any) => ({
        value: d.id,
        label: fmtDoctorName(d),
        sublabel: d.specialization ?? d.designation ?? undefined,
      })),
    [doctors],
  );

  const medicineOptions = useMemo(
    () =>
      medicines.map((m: any) => ({
        value: m.name,
        label: m.name,
        sublabel: [m.strength, m.genericName].filter(Boolean).join(' · ') || undefined,
      })),
    [medicines],
  );

  const checkInteractions = async (medList = items) => {
    const names = medList.map((i) => i.medicineName.trim()).filter(Boolean);
    if (names.length < 2) {
      setWarnings([]);
      return;
    }
    try {
      const res = await apiFetch<{ warnings: string[] }>('/prescriptions/check-interactions', {
        method: 'POST',
        body: JSON.stringify({ medicines: names }),
      });
      setWarnings(res?.warnings ?? []);
    } catch {
      setWarnings([]);
    }
  };

  // Live auto-check drug interactions whenever modal items change
  useEffect(() => {
    if (!open) return;
    const names = items.map((i) => i.medicineName.trim()).filter(Boolean);
    if (names.length < 2) {
      setWarnings([]);
      return;
    }
    const timer = setTimeout(() => {
      void checkInteractions(items);
    }, 280);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, open]);

  const openCreate = () => {
    setEditing(null);
    setErr('');
    setWarnings([]);
    setPatientId('');
    setDoctorId('');
    setNotes('');
    setItems([{ ...DEFAULT_ITEM }]);
    setOpen(true);
  };

  const openEdit = (rx: any) => {
    setEditing(rx);
    setErr('');
    setWarnings(rx.interactionWarnings ?? []);
    setPatientId(rx.patientId);
    setDoctorId(rx.doctorId);
    setNotes(rx.notes ?? '');
    setItems(
      (rx.items ?? []).length > 0
        ? rx.items.map((it: any) => ({
            medicineName: it.medicineName ?? '',
            dosage: it.dosage ?? '500mg',
            frequency: it.frequency ?? 'BID',
            duration: it.duration ?? '7 days',
            quantity: Number(it.quantity ?? 10),
            route: it.route ?? 'ORAL',
          }))
        : [{ ...DEFAULT_ITEM }],
    );
    setOpen(true);
  };

  const saveMut = useMutation({
    mutationFn: () => {
      const payloadItems = items.map((it) => ({ ...it, quantity: Number(it.quantity) || 1 }));
      if (editing) {
        return apiFetch(`/prescriptions/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            notes: notes.trim() || null,
            items: payloadItems,
          }),
        });
      }
      return apiFetch('/prescriptions', {
        method: 'POST',
        body: JSON.stringify({
          patientId,
          doctorId,
          notes: notes.trim() || undefined,
          items: payloadItems,
        }),
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['prescriptions'] });
      setOpen(false);
      setEditing(null);
      setErr('');
      setWarnings([]);
      toast.success(editing ? 'Prescription updated' : 'Prescription created');
    },
    onError: (e: any) => setErr(e?.message || 'Failed to save prescription'),
  });

  const dispenseMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/prescriptions/${id}/dispense`, { method: 'PATCH' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['prescriptions'] });
      toast.success('Prescription marked as dispensed');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to dispense'),
  });

  const refillMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/prescriptions/${id}/refill`, { method: 'POST' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['prescriptions'] });
      toast.success('Refill prescription created');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to create refill'),
  });

  const cancelMut = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      apiFetch(`/prescriptions/${id}/cancel`, { method: 'PATCH', body: JSON.stringify({ reason }) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['prescriptions'] });
      setCancelTarget(null);
      setCancelReason('');
      toast.success('Prescription cancelled');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to cancel prescription'),
  });

  const statusTone = (s: string): 'emerald' | 'amber' | 'rose' | 'neutral' =>
    s === 'DISPENSED' ? 'emerald' : s === 'ACTIVE' ? 'amber' : s === 'CANCELLED' ? 'rose' : 'neutral';

  const interactionCount = rxList.filter((r) => (r.interactionWarnings ?? []).length > 0).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Prescriptions (Rx)</h1>
          <p className="text-sm text-slate-500">
            Write e-prescriptions, inspect drug-interaction alerts, edit, refill, cancel, dispense, and export PDF.
          </p>
        </div>
        <Button type="button" onClick={openCreate}>
          <Plus className="h-4 w-4" />
          New Prescription
        </Button>
      </div>

      <Card className="p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-80 sm:w-96 max-w-full">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search patient, doctor, medication..."
                className="pl-9"
              />
            </div>
            <Select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-44"
            >
              <option value="">All Statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="CANCELLED">Cancelled</option>
              <option value="DISPENSED">Dispensed</option>
            </Select>
          </div>
          {interactionCount > 0 && (
            <Badge tone="rose" className="gap-1.5 py-1">
              <AlertTriangle className="h-3.5 w-3.5" />
              {interactionCount} Rx with drug interactions
            </Badge>
          )}
        </div>

        <div className="overflow-x-auto">
          {isLoading ? (
            <p className="text-sm text-slate-500 py-6 text-center">Loading prescriptions...</p>
          ) : rxList.length === 0 ? (
            <p className="text-sm text-slate-400 py-8 text-center">No prescriptions match your current filters.</p>
          ) : (
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 bg-slate-50 dark:bg-slate-900/60">
                  <th className="px-3 py-2.5 whitespace-nowrap">Date</th>
                  <th className="px-3 py-2.5">Patient</th>
                  <th className="px-3 py-2.5">Doctor</th>
                  <th className="px-3 py-2.5">Medications (Dose / Freq / Duration / Route)</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rxList.map((rx: any) => {
                  const rxWarnings: string[] = rx.interactionWarnings ?? [];
                  return (
                    <tr
                      key={rx.id}
                      className="border-b border-slate-100 dark:border-slate-800/60 hover:bg-slate-50 dark:hover:bg-slate-800/40 align-top"
                    >
                      <td className="px-3 py-3 text-xs whitespace-nowrap text-slate-600 dark:text-slate-300">
                        {fmtDateOnly(rx.createdAt)}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <p className="font-medium text-slate-900 dark:text-white">
                          {rx.patient ? `${rx.patient.firstName} ${rx.patient.lastName}` : 'Patient'}
                        </p>
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">{fmtDoctorName(rx.doctor)}</td>
                      <td className="px-3 py-3 space-y-1.5 min-w-[260px]">
                        <div className="space-y-1">
                          {(rx.items ?? []).map((it: any) => (
                            <div
                              key={it.id ?? `${it.medicineName}-${it.dosage}`}
                              className="text-xs rounded-md bg-slate-50 dark:bg-slate-800/80 px-2.5 py-1.5"
                            >
                              <span className="font-semibold text-slate-900 dark:text-white">{it.medicineName}</span>
                              <span className="text-slate-500">
                                {' '}
                                &middot; {it.dosage} &middot; {fmtEnum(it.frequency)} &middot; {it.duration} &middot;{' '}
                                <span className="font-medium text-slate-700 dark:text-slate-300">
                                  {fmtEnum(it.route)}
                                </span>
                              </span>
                            </div>
                          ))}
                        </div>
                        {rxWarnings.length > 0 && (
                          <div className="space-y-1 pt-0.5">
                            {rxWarnings.map((w, idx) => (
                              <div
                                key={idx}
                                className="inline-flex items-start gap-1.5 rounded-md border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/50 px-2 py-1 text-[11px] font-medium text-rose-700 dark:text-rose-300 mr-1"
                              >
                                <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                                <span>{w}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <Badge tone={statusTone(rx.status)}>{fmtEnum(rx.status)}</Badge>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex flex-wrap gap-1.5">
                          {rx.status === 'ACTIVE' && (
                            <>
                              <Button
                                type="button"
                                variant="secondary"
                                className="px-2 py-1 text-xs border-emerald-300 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-300"
                                onClick={() => dispenseMut.mutate(rx.id)}
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Dispense
                              </Button>
                              <Button
                                type="button"
                                variant="secondary"
                                className="px-2 py-1 text-xs"
                                onClick={() => openEdit(rx)}
                              >
                                <Edit2 className="h-3.5 w-3.5" />
                                Edit
                              </Button>
                            </>
                          )}
                          <Button
                            type="button"
                            variant="secondary"
                            className="px-2 py-1 text-xs border-teal-200 text-teal-700 hover:bg-teal-50 dark:border-teal-800 dark:text-teal-300"
                            onClick={() => refillMut.mutate(rx.id)}
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                            Refill
                          </Button>
                          {rx.status !== 'CANCELLED' && rx.status !== 'DISPENSED' && (
                            <Button
                              type="button"
                              variant="secondary"
                              className="px-2 py-1 text-xs border-rose-200 text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-300"
                              onClick={() => {
                                setCancelTarget(rx);
                                setCancelReason('');
                              }}
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              Cancel
                            </Button>
                          )}
                          <Button
                            type="button"
                            variant="secondary"
                            className="px-2 py-1 text-xs"
                            onClick={() =>
                              downloadAuthFile(
                                `/api/prescriptions/${rx.id}/pdf`,
                                `rx-${rx.patient?.patientCode ?? rx.id}.pdf`,
                              )
                            }
                          >
                            <FileText className="h-3.5 w-3.5" />
                            PDF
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

      {/* Create / Edit Prescription Modal */}
      {open && (
        <QuickModal
          title={editing ? 'Edit Prescription' : 'New Prescription'}
          onClose={() => {
            setOpen(false);
            setEditing(null);
          }}
          size="xl"
        >
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              saveMut.mutate();
            }}
          >
            {err && <p className="text-xs text-rose-600 bg-rose-50 p-2 rounded">{err}</p>}
            {warnings.length > 0 && (
              <div className="text-xs text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 p-3 rounded-lg space-y-1">
                <p className="font-semibold flex items-center gap-1.5">
                  <AlertTriangle className="h-4 w-4 text-rose-600" />
                  Drug Interaction Warning{warnings.length > 1 ? 's' : ''} Detected
                </p>
                {warnings.map((w, i) => (
                  <p key={i} className="pl-5">
                    • {w}
                  </p>
                ))}
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Patient</label>
                <SearchableSelect
                  required
                  disabled={Boolean(editing)}
                  value={patientId}
                  onChange={setPatientId}
                  options={patientOptions}
                  placeholder="Select patient..."
                  searchPlaceholder="Search patient by name or phone..."
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Doctor</label>
                <SearchableSelect
                  required
                  disabled={Boolean(editing)}
                  value={doctorId}
                  onChange={setDoctorId}
                  options={doctorOptions}
                  placeholder="Select doctor..."
                  searchPlaceholder="Search doctor by name or specialty..."
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-semibold uppercase text-slate-500">Medications</label>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    className="px-2.5 py-1 text-xs border-amber-300 text-amber-800 hover:bg-amber-50"
                    onClick={() => void checkInteractions(items)}
                  >
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Check Interactions
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    className="px-2.5 py-1 text-xs border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                    onClick={() => setItems([...items, { ...DEFAULT_ITEM }])}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Med
                  </Button>
                </div>
              </div>

              <div className="space-y-2">
                {items.map((it, idx) => {
                  const rowMedOpts =
                    it.medicineName && !medicineOptions.some((o) => o.value === it.medicineName)
                      ? [{ value: it.medicineName, label: it.medicineName }, ...medicineOptions]
                      : medicineOptions;
                  return (
                  <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                    <div className="col-span-4">
                      <SearchableSelect
                        required
                        value={it.medicineName}
                        onChange={(val) => {
                          const med = medicines.find((m: any) => m.name === val);
                          const n = [...items];
                          n[idx] = {
                            ...it,
                            medicineName: val,
                            dosage: med?.strength || it.dosage,
                          };
                          setItems(n);
                        }}
                        options={rowMedOpts}
                        placeholder="Select medication..."
                        searchPlaceholder="Search medicine..."
                      />
                    </div>
                    <Input
                      required
                      placeholder="Dose"
                      value={it.dosage}
                      onChange={(e) => {
                        const n = [...items];
                        n[idx] = { ...it, dosage: e.target.value };
                        setItems(n);
                      }}
                      className="col-span-2 text-xs py-1.5"
                    />
                    <Input
                      required
                      placeholder="Freq (BID)"
                      value={it.frequency}
                      onChange={(e) => {
                        const n = [...items];
                        n[idx] = { ...it, frequency: e.target.value };
                        setItems(n);
                      }}
                      className="col-span-1 text-xs py-1.5"
                    />
                    <Input
                      required
                      placeholder="Duration"
                      value={it.duration}
                      onChange={(e) => {
                        const n = [...items];
                        n[idx] = { ...it, duration: e.target.value };
                        setItems(n);
                      }}
                      className="col-span-2 text-xs py-1.5"
                    />
                    <Select
                      value={it.route}
                      onChange={(e) => {
                        const n = [...items];
                        n[idx] = { ...it, route: e.target.value };
                        setItems(n);
                      }}
                      className="col-span-2 text-xs py-1.5 px-2"
                    >
                      {ROUTES.map((r) => (
                        <option key={r} value={r}>
                          {fmtEnum(r)}
                        </option>
                      ))}
                    </Select>
                    <div className="col-span-1 flex items-center gap-1">
                      <Input
                        type="number"
                        min={1}
                        value={it.quantity}
                        onChange={(e) => {
                          const n = [...items];
                          n[idx] = { ...it, quantity: Number(e.target.value) };
                          setItems(n);
                        }}
                        className="text-xs py-1.5 px-1.5 text-center"
                        title="Quantity"
                      />
                      {items.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setItems(items.filter((_, i) => i !== idx))}
                          className="text-rose-500 hover:text-rose-700 p-0.5"
                          title="Remove medication"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Clinical Notes (optional)
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setOpen(false);
                  setEditing(null);
                }}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={saveMut.isPending}>
                {saveMut.isPending ? 'Saving...' : editing ? 'Save Changes' : 'Save Prescription'}
              </Button>
            </div>
          </form>
        </QuickModal>
      )}

      {/* Cancel Prescription Modal */}
      {cancelTarget && (
        <QuickModal title="Cancel Prescription" onClose={() => setCancelTarget(null)}>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              cancelMut.mutate({ id: cancelTarget.id, reason: cancelReason.trim() });
            }}
          >
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Cancel this prescription for{' '}
              <strong>
                {cancelTarget.patient?.firstName} {cancelTarget.patient?.lastName}
              </strong>
              ?
            </p>
            <div>
              <label className="block text-xs font-medium mb-1">Reason (optional)</label>
              <Input
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Therapy changed, adverse reaction..."
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setCancelTarget(null)}>
                Keep Active
              </Button>
              <Button type="submit" variant="danger" disabled={cancelMut.isPending}>
                Confirm Cancel
              </Button>
            </div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
