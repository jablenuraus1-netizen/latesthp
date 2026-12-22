import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import {
  AlertTriangle,
  BedDouble,
  Clock,
  LogOut,
  Plus,
  Scissors,
  Search,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { fmtDateTime, fmtDoctorName, fmtEnum, sortByNameAsc } from '../../lib/utils';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal } from '../../components/ui/QuickModal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';

const STATUS_OPTIONS = ['WAITING', 'TRIAGED', 'IN_TREATMENT', 'ADMITTED', 'DISCHARGED', 'DECEASED'];
const TRIAGE_OPTIONS = ['RED', 'ORANGE', 'YELLOW', 'GREEN', 'BLACK'];
const ACUITY_RANK: Record<string, number> = { RED: 0, ORANGE: 1, YELLOW: 2, GREEN: 3, BLACK: 4 };

const triageTone = (t: string): 'rose' | 'orange' | 'amber' | 'emerald' | 'neutral' =>
  t === 'RED' ? 'rose' : t === 'ORANGE' ? 'orange' : t === 'YELLOW' ? 'amber' : t === 'GREEN' ? 'emerald' : 'neutral';

const statusTone = (s: string): 'emerald' | 'amber' | 'blue' | 'indigo' | 'rose' | 'neutral' =>
  s === 'DISCHARGED' ? 'emerald' : s === 'ADMITTED' ? 'indigo' : s === 'IN_TREATMENT' ? 'blue' : s === 'TRIAGED' ? 'amber' : s === 'DECEASED' ? 'rose' : 'neutral';

function formatWaitTime(arrivedAt: string, nowMs: number): string {
  const diffMin = Math.max(0, Math.floor((nowMs - new Date(arrivedAt).getTime()) / 60000));
  if (diffMin < 60) return `${diffMin}m`;
  const h = Math.floor(diffMin / 60);
  const m = diffMin % 60;
  return `${h}h ${m}m`;
}

export function EmergencyPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [nowMs, setNowMs] = useState(Date.now());
  const [search, setSearch] = useState('');
  const [triageFilter, setTriageFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [open, setOpen] = useState(false);
  const [erErr, setErErr] = useState('');
  const [form, setForm] = useState({ patientId: '', patientName: '', triageLevel: 'ORANGE', chiefComplaint: '', bedRef: '', assignedDocId: '' });

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);

  const { data: items = [], isLoading } = useQuery<any[]>({
    queryKey: ['emergency'],
    queryFn: () => apiFetch('/emergency'),
  });
  const { data: employees = [] } = useQuery<any[]>({
    queryKey: ['employees-min'],
    queryFn: async () => {
      const r = await apiFetch<any>('/employees?limit=100');
      return Array.isArray(r) ? r : r?.items ?? [];
    },
  });
  const { data: patients = [] } = useQuery<any[]>({
    queryKey: ['patients-min'],
    queryFn: async () => {
      const r = await apiFetch<any>('/patients?limit=100');
      return Array.isArray(r) ? r : r?.items ?? [];
    },
  });

  const doctors = useMemo(
    () =>
      sortByNameAsc(
        employees.filter(
          (e: any) =>
            !/administration|human resource|\bhr\b/i.test(String(e.department?.name ?? '')) &&
            (/doctor|surgeon|cardiolog|neurolog|pediatr|orthop|physician|consultant/i.test(String(e.designation ?? '')) ||
              String(e.licenseNumber ?? '').startsWith('BMDC-')),
        ),
        fmtDoctorName,
      ),
    [employees],
  );
  const sortedDoctorsOrEmployees = useMemo(
    () => sortByNameAsc(doctors.length > 0 ? doctors : employees, fmtDoctorName),
    [doctors, employees],
  );
  const sortedPatients = useMemo(
    () => sortByNameAsc(patients, (p: any) => `${p.firstName ?? ''} ${p.lastName ?? ''}`.trim()),
    [patients],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...items]
      .filter((c) => {
        if (triageFilter && c.triageLevel !== triageFilter) return false;
        if (statusFilter && c.status !== statusFilter) return false;
        if (!q) return true;
        return `${c.patientName} ${c.chiefComplaint} ${c.bedRef ?? ''} ${c.assignedDoctor?.firstName ?? ''} ${c.assignedDoctor?.lastName ?? ''}`
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => {
        const ra = ACUITY_RANK[a.triageLevel] ?? 9;
        const rb = ACUITY_RANK[b.triageLevel] ?? 9;
        if (ra !== rb) return ra - rb;
        return new Date(a.arrivedAt).getTime() - new Date(b.arrivedAt).getTime();
      });
  }, [items, search, triageFilter, statusFilter]);

  const createMut = useMutation({
    mutationFn: () =>
      apiFetch('/emergency', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          patientId: form.patientId || null,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['emergency'] });
      setOpen(false);
      setErErr('');
      setForm({ patientId: '', patientName: '', triageLevel: 'ORANGE', chiefComplaint: '', bedRef: '', assignedDocId: '' });
      toast.success('ER case registered');
    },
    onError: (e: any) => setErErr(e?.message || 'Failed to register ER case'),
  });

  const statusMut = useMutation({
    mutationFn: ({ id, status, disposition }: { id: string; status: string; disposition?: string }) =>
      apiFetch(`/emergency/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status, disposition }) }),
    onSuccess: (_d, vars) => {
      qc.invalidateQueries({ queryKey: ['emergency'] });
      toast.success(`Case updated to ${fmtEnum(vars.status)}`);
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to update case'),
  });

  const updateFieldMut = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Record<string, unknown> }) =>
      apiFetch(`/emergency/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['emergency'] }),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Emergency Board (ER)</h1>
          <p className="text-sm text-slate-500">Live triage board sorted by acuity (RED first) with wait timers, bays, and rapid disposition.</p>
        </div>
        <Button type="button" variant="danger" onClick={() => { setErErr(''); setOpen(true); }}>
          <Plus className="h-4 w-4" />
          New ER Case
        </Button>
      </div>

      {/* KPI Cards — all active triage tiers sum to Total */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <Card className="p-4">
          <p className="text-xs uppercase font-medium text-slate-500">Total Cases</p>
          <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1">{items.length}</p>
        </Card>
        <Card className="p-4 border-rose-200 dark:border-rose-900/60">
          <p className="text-xs uppercase font-medium text-rose-600">Resus (RED)</p>
          <p className="text-2xl font-bold text-rose-700 mt-1">{items.filter((i: any) => i.triageLevel === 'RED').length}</p>
        </Card>
        <Card className="p-4 border-orange-200 dark:border-orange-900/60">
          <p className="text-xs uppercase font-medium text-orange-600">Emergent (ORANGE)</p>
          <p className="text-2xl font-bold text-orange-600 mt-1">{items.filter((i: any) => i.triageLevel === 'ORANGE').length}</p>
        </Card>
        <Card className="p-4 border-amber-200 dark:border-amber-900/60">
          <p className="text-xs uppercase font-medium text-amber-600">Urgent (YELLOW)</p>
          <p className="text-2xl font-bold text-amber-700 mt-1">{items.filter((i: any) => i.triageLevel === 'YELLOW').length}</p>
        </Card>
        <Card className="p-4 border-emerald-200 dark:border-emerald-900/60">
          <p className="text-xs uppercase font-medium text-emerald-600">Stable (GREEN)</p>
          <p className="text-2xl font-bold text-emerald-700 mt-1">{items.filter((i: any) => i.triageLevel === 'GREEN').length}</p>
        </Card>
      </div>

      <Card className="p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          <div className="relative lg:col-span-2">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search patient, complaint, bay, doctor..." className="pl-9" />
          </div>
          <Select value={triageFilter} onChange={(e) => setTriageFilter(e.target.value)}>
            <option value="">All Triage Levels</option>
            {sortByNameAsc(TRIAGE_OPTIONS, fmtEnum).map((t) => <option key={t} value={t}>{fmtEnum(t)}</option>)}
          </Select>
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">All Statuses</option>
            {sortByNameAsc(STATUS_OPTIONS, fmtEnum).map((s) => <option key={s} value={s}>{fmtEnum(s)}</option>)}
          </Select>
        </div>

        <div className="overflow-x-auto">
          {isLoading ? (
            <p className="text-sm text-slate-500 py-6 text-center">Loading ER cases...</p>
          ) : filtered.length === 0 ? (
            <p className="text-sm text-slate-400 py-6 text-center">No emergency cases match your filter.</p>
          ) : (
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 bg-slate-50 dark:bg-slate-900/60">
                  <th className="px-3 py-2.5">Triage</th>
                  <th className="px-3 py-2.5">Patient</th>
                  <th className="px-3 py-2.5">Chief Complaint</th>
                  <th className="px-3 py-2.5">ER Bay / Staff</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Arrived / Wait</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Disposition &amp; Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((c: any) => {
                  const waitDone = ['DISCHARGED', 'ADMITTED', 'DECEASED'].includes(c.status);
                  return (
                    <tr key={c.id} className="border-b border-slate-100 dark:border-slate-800/60 hover:bg-slate-50 dark:hover:bg-slate-800/40 align-top">
                      <td className="px-3 py-3">
                        <Badge tone={triageTone(c.triageLevel)}>{c.triageLevel}</Badge>
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <div className="font-medium text-slate-900 dark:text-white">{c.patientName}</div>
                        {c.patient?.guardianName && (
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            Guardian: {c.patient.guardianName}
                            {c.patient.guardianRelation ? ` (${c.patient.guardianRelation})` : ''}
                            {c.patient.guardianPhone ? ` · ${c.patient.guardianPhone}` : ''}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3 text-xs max-w-[230px]">{c.chiefComplaint}</td>
                      <td className="px-3 py-3 text-xs space-y-1 whitespace-nowrap">
                        <p className="font-mono font-semibold text-slate-700 dark:text-slate-200">{c.bedRef || 'Unassigned'}</p>
                        <select
                          value={c.assignedDocId ?? ''}
                          onChange={(e) => updateFieldMut.mutate({ id: c.id, body: { assignedDocId: e.target.value || null } })}
                          className="text-[11px] border border-slate-200 dark:border-slate-700 rounded px-1.5 py-0.5 bg-white dark:bg-slate-900"
                        >
                          <option value="">Assign doctor...</option>
                          {sortedDoctorsOrEmployees.map((d: any) => (
                            <option key={d.id} value={d.id}>{fmtDoctorName(d)}</option>
                          ))}
                        </select>
                      </td>
                      <td className="px-3 py-3 text-xs whitespace-nowrap space-y-1">
                        <p className="text-slate-600 dark:text-slate-300">{fmtDateTime(c.arrivedAt)}</p>
                        {!waitDone && (
                          <span className="inline-flex items-center gap-1 rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                            <Clock className="h-3 w-3 text-amber-600" />
                            Wait: {formatWaitTime(c.arrivedAt, nowMs)}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3 space-y-1.5">
                        <Badge tone={statusTone(c.status)}>{fmtEnum(c.status)}</Badge>
                        <div>
                          <select
                            value={c.status}
                            onChange={(e) => statusMut.mutate({ id: c.id, status: e.target.value })}
                            className="text-xs border border-slate-200 dark:border-slate-700 rounded px-2 py-1 bg-white dark:bg-slate-900"
                          >
                            {sortByNameAsc(STATUS_OPTIONS, fmtEnum).map((st) => (
                              <option key={st} value={st}>{fmtEnum(st)}</option>
                            ))}
                          </select>
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex flex-wrap gap-1.5">
                          <Button
                            type="button"
                            variant="secondary"
                            className="px-2 py-1 text-xs border-indigo-200 text-indigo-700 hover:bg-indigo-50"
                            onClick={() => {
                              statusMut.mutate({ id: c.id, status: 'ADMITTED', disposition: 'Admitted to inpatient ward' });
                              navigate('/admissions');
                            }}
                          >
                            <BedDouble className="h-3 w-3" />
                            Admit
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            className="px-2 py-1 text-xs border-amber-200 text-amber-800 hover:bg-amber-50"
                            onClick={() => navigate('/surgery')}
                          >
                            <Scissors className="h-3 w-3" />
                            OT
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            className="px-2 py-1 text-xs border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                            onClick={() => statusMut.mutate({ id: c.id, status: 'DISCHARGED', disposition: 'Discharged home stable' })}
                          >
                            <LogOut className="h-3 w-3" />
                            Discharge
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

      {open && (
        <QuickModal title="New Emergency Case" onClose={() => setOpen(false)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); createMut.mutate(); }}>
            {erErr && (
              <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 dark:bg-rose-950/40 dark:border-rose-900 p-3 text-xs text-rose-700 dark:text-rose-300">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{erErr}</span>
              </div>
            )}
            <div>
              <label className="block text-xs font-medium mb-1">Link Registered Patient (optional)</label>
              <SearchableSelect
                value={form.patientId}
                onChange={(id) => {
                  const p = patients.find((x: any) => x.id === id);
                  setForm({ ...form, patientId: id, patientName: p ? `${p.firstName} ${p.lastName}` : form.patientName });
                }}
                placeholder="Walk-in / Unregistered patient"
                searchPlaceholder="Search patient by name or phone..."
                allowClear
                options={sortedPatients.map((p: any) => ({
                  value: p.id,
                  label: `${p.firstName} ${p.lastName}`,
                  sublabel: p.phone || p.gender || undefined,
                }))}
              />
              {(() => {
                const p = patients.find((x: any) => x.id === form.patientId);
                if (!p?.guardianName) return null;
                return (
                  <p className="mt-1 text-[11px] rounded bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 px-2.5 py-1.5 text-emerald-800 dark:text-emerald-300">
                    Guardian: <strong>{p.guardianName}</strong>
                    {p.guardianRelation ? ` (${p.guardianRelation})` : ''}
                    {p.guardianPhone ? ` · ${p.guardianPhone}` : ''}
                  </p>
                );
              })()}
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Patient Name *</label>
              <Input required value={form.patientName} onChange={(e) => setForm({ ...form, patientName: e.target.value })} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Triage Level</label>
                <Select value={form.triageLevel} onChange={(e) => setForm({ ...form, triageLevel: e.target.value })}>
                  {sortByNameAsc(
                    [
                      { value: 'BLACK', label: 'BLACK (Expectant)' },
                      { value: 'GREEN', label: 'GREEN (Non-Urgent)' },
                      { value: 'ORANGE', label: 'ORANGE (Emergent)' },
                      { value: 'RED', label: 'RED (Resuscitation / Critical)' },
                      { value: 'YELLOW', label: 'YELLOW (Urgent)' },
                    ],
                    (o) => o.label,
                  ).map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">ER Bay / Bed</label>
                <Input value={form.bedRef} onChange={(e) => setForm({ ...form, bedRef: e.target.value })} placeholder="Resus-1, Bay-3..." />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Assigned Doctor</label>
              <SearchableSelect
                value={form.assignedDocId}
                onChange={(v) => setForm({ ...form, assignedDocId: v })}
                placeholder="Unassigned"
                searchPlaceholder="Search doctor..."
                allowClear
                options={sortedDoctorsOrEmployees.map((d: any) => ({
                  value: d.id,
                  label: fmtDoctorName(d),
                  sublabel: d.specialization || d.department?.name || undefined,
                }))}
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Chief Complaint</label>
              <textarea
                required
                rows={3}
                value={form.chiefComplaint}
                onChange={(e) => setForm({ ...form, chiefComplaint: e.target.value })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" variant="danger" disabled={createMut.isPending}>Register Case</Button>
            </div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
