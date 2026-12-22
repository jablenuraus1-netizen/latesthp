import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, Plus, Search, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal } from '../../components/ui/QuickModal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { fmtDateTime, fmtEnum, sortByNameAsc } from '../../lib/utils';

const ATT_TONE: Record<string, 'emerald' | 'blue' | 'amber' | 'rose' | 'neutral'> = {
  ATTENDED: 'emerald',
  SCHEDULED: 'blue',
  MISSED: 'rose',
  CANCELLED: 'amber',
};

export function PhysioPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<any | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<any | null>(null);

  const [form, setForm] = useState({
    patientId: '',
    therapistId: '',
    plan: 'Lumbar stabilization & core strengthening',
    outcome: 'Improved functional mobility; tolerating full load',
    sessionAt: new Date().toISOString().slice(0, 16),
    durationMin: '45',
    sessionNumber: '1',
    totalSessions: '8',
    vasPre: '7',
    vasPost: '4',
    romMetric: 'Lumbar Flexion 65° → 80°',
    attendanceStatus: 'ATTENDED',
    homeExercisePlan: 'Cat-cow 2×10, pelvic tilts 3×12, walking 20 min daily',
  });

  const { data: rows = [], isLoading } = useQuery<any[]>({
    queryKey: ['specialty', 'physio'],
    queryFn: () => apiFetch('/specialty/physio'),
  });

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

  const therapistOptions = useMemo(
    () =>
      sortByNameAsc(
        staff.map((e: any) => ({
          value: e.id,
          label: `${e.firstName} ${e.lastName}`,
          sublabel: e.designation || e.department?.name || 'Therapist',
        })),
        (x) => x.label,
      ),
    [staff],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (statusFilter !== 'ALL' && r.attendanceStatus !== statusFilter) return false;
      if (!q) return true;
      return [r.patientName, r.patientCode, r.therapistName, r.plan, r.outcome, r.romMetric, r.homeExercisePlan]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [rows, search, statusFilter]);

  const saveMut = useMutation({
    mutationFn: () => apiFetch('/specialty/physio', { method: 'POST', body: JSON.stringify(form) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['specialty', 'physio'] });
      setOpen(false);
      toast.success('Physiotherapy session logged.');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to save session'),
  });

  const patchMut = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Record<string, unknown> }) =>
      apiFetch(`/specialty/physio/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['specialty', 'physio'] });
      toast.success('Attendance updated.');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to update session'),
  });

  const delMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/specialty/physio/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['specialty', 'physio'] });
      setDeleteTarget(null);
      toast.success('Session deleted.');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to delete session'),
  });

  const rawAvgDrop = rows.length > 0
    ? rows.reduce((s, r) => s + (Number(r.vasPre ?? 0) - Number(r.vasPost ?? 0)), 0) / rows.length
    : null;
  const avgDropLabel = isLoading
    ? '—'
    : rawAvgDrop === null || Math.abs(rawAvgDrop) < 0.05
      ? '0.0'
      : rawAvgDrop > 0
        ? `-${rawAvgDrop.toFixed(1)}`
        : `+${Math.abs(rawAvgDrop).toFixed(1)}`;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Physiotherapy &amp; Rehab</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Staff-linked therapists, VAS pain tracking, ROM metrics, session progress, attendance status, and home exercise plans.
          </p>
        </div>
        <Button onClick={() => { setForm({ ...form, patientId: patients[0]?.id ?? '', therapistId: staff[0]?.id ?? '' }); setOpen(true); }}>
          <Plus className="h-4 w-4" /> New Rehab Session
        </Button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-4"><p className="text-xs font-medium text-slate-500">Total Sessions</p><p className="text-2xl font-bold mt-1">{rows.length}</p></Card>
        <Card className="p-4"><p className="text-xs font-medium text-emerald-600">Attended</p><p className="text-2xl font-bold text-emerald-600 mt-1">{rows.filter((r) => r.attendanceStatus === 'ATTENDED').length}</p></Card>
        <Card className="p-4"><p className="text-xs font-medium text-blue-600">Scheduled</p><p className="text-2xl font-bold text-blue-600 mt-1">{rows.filter((r) => r.attendanceStatus === 'SCHEDULED').length}</p></Card>
        <Card className="p-4"><p className="text-xs font-medium text-teal-600">Avg VAS Pain Drop</p><p className="text-2xl font-bold text-teal-600 mt-1">{avgDropLabel}</p><p className="text-[11px] text-slate-500">Points (0–10 scale)</p></Card>
      </div>

      {/* Filters */}
      <Card className="p-3 flex flex-wrap gap-2.5">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search patient, therapist, plan, ROM..." className="pl-9" />
        </div>
        <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-44">
          <option value="ALL">All Attendance</option>
          <option value="ATTENDED">Attended</option>
          <option value="CANCELLED">Cancelled</option>
          <option value="MISSED">Missed</option>
          <option value="SCHEDULED">Scheduled</option>
        </Select>
      </Card>

      {/* Table */}
      <Card className="overflow-x-auto">
        {isLoading ? (
          <p className="p-6 text-sm text-slate-500">Loading physiotherapy sessions...</p>
        ) : (
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[10px] uppercase text-slate-500 bg-slate-50 dark:bg-slate-800/50">
                <th className="px-2 py-2">Patient / Session</th>
                <th className="px-2 py-2">Therapist</th>
                <th className="px-2 py-2">Plan &amp; Outcome</th>
                <th className="px-2 py-2">VAS / ROM</th>
                <th className="px-2 py-2">Home Exercise</th>
                <th className="px-2 py-2">Attendance</th>
                <th className="px-2 py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r: any) => {
                const drop = Number(r.vasPre ?? 0) - Number(r.vasPost ?? 0);
                return (
                  <tr key={r.id} className="border-b border-slate-100 dark:border-slate-800/60 align-top">
                    <td className="px-2 py-2 leading-tight">
                      <div className="font-medium text-slate-900 dark:text-slate-100">{r.patientName}</div>
                      <div className="text-[10px] text-slate-500 mt-0.5">
                        {fmtDateTime(r.sessionAt)} · {r.durationMin}m
                      </div>
                      <div className="text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
                        S{r.sessionNumber}/{r.totalSessions}
                      </div>
                    </td>
                    <td className="px-2 py-2 text-[11px] max-w-[115px] leading-tight">
                      <div className="font-semibold text-slate-800 dark:text-slate-200">{r.therapistName}</div>
                      <div className="text-slate-500">{r.therapistDesignation}</div>
                    </td>
                    <td className="px-2 py-2 text-[11px] max-w-[170px] space-y-0.5 leading-tight">
                      <div className="font-medium text-slate-900 dark:text-slate-100">{r.plan}</div>
                      <div className="text-slate-600 dark:text-slate-400">{r.outcome || 'Ongoing reassessment'}</div>
                    </td>
                    <td className="px-2 py-2 text-[11px] space-y-1 max-w-[150px] leading-tight">
                      <div className="flex items-center gap-1 font-mono flex-wrap">
                        <Activity className="h-3 w-3 text-emerald-600 shrink-0" />
                        <span>{r.vasPre}→{r.vasPost}</span>
                        <Badge tone={drop > 0 ? 'emerald' : 'amber'}>{drop > 0 ? `-${drop}` : drop}</Badge>
                      </div>
                      <div className="text-slate-600 dark:text-slate-300">{r.romMetric || 'Functional ROM improving'}</div>
                    </td>
                    <td className="px-2 py-2 text-[11px] max-w-[150px] text-slate-600 dark:text-slate-300 leading-tight">
                      {r.homeExercisePlan || '—'}
                    </td>
                    <td className="px-2 py-2 whitespace-nowrap">
                      <Select
                        value={r.attendanceStatus}
                        onChange={(e) => patchMut.mutate({ id: r.id, payload: { attendanceStatus: e.target.value } })}
                        className="text-[11px] py-1 px-1.5 w-[104px]"
                      >
                        <option value="ATTENDED">Attended</option>
                        <option value="CANCELLED">Cancelled</option>
                        <option value="MISSED">Missed</option>
                        <option value="SCHEDULED">Scheduled</option>
                      </Select>
                      <div className="mt-1">
                        <Badge tone={ATT_TONE[r.attendanceStatus] ?? 'neutral'}>{fmtEnum(r.attendanceStatus)}</Badge>
                      </div>
                    </td>
                    <td className="px-2 py-2 text-right whitespace-nowrap">
                      <div className="inline-flex gap-1">
                        <Button variant="secondary" className="px-2 py-1 text-[11px]" onClick={() => setSelected(r)}>Details</Button>
                        <Button variant="ghost" className="px-1.5 py-1 text-[11px] text-rose-600" onClick={() => setDeleteTarget(r)}><Trash2 className="h-3.5 w-3.5" /></Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr><td colSpan={7} className="px-4 py-8 text-center text-sm text-slate-500">No physiotherapy sessions found.</td></tr>
              )}
            </tbody>
          </table>
        )}
      </Card>

      {/* New Session Modal */}
      {open && (
        <QuickModal title="New Physiotherapy Session" onClose={() => setOpen(false)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); saveMut.mutate(); }}>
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
                <label className="block text-xs font-medium text-slate-600 mb-1">Therapist (Staff Directory)</label>
                <SearchableSelect
                  value={form.therapistId}
                  onChange={(val) => setForm({ ...form, therapistId: val })}
                  options={therapistOptions}
                  placeholder="Select therapist..."
                  searchPlaceholder="Search therapist name..."
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Date &amp; Time</label><Input type="datetime-local" value={form.sessionAt} onChange={(e) => setForm({ ...form, sessionAt: e.target.value })} /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Duration (min)</label><Input type="number" value={form.durationMin} onChange={(e) => setForm({ ...form, durationMin: e.target.value })} /></div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Attendance</label>
                <Select value={form.attendanceStatus} onChange={(e) => setForm({ ...form, attendanceStatus: e.target.value })}>
                  <option value="ATTENDED">Attended</option>
                  <option value="CANCELLED">Cancelled</option>
                  <option value="MISSED">Missed</option>
                  <option value="SCHEDULED">Scheduled</option>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-4 gap-2">
              <div><label className="block text-[11px] text-slate-500 mb-0.5">Session #</label><Input type="number" min={1} value={form.sessionNumber} onChange={(e) => setForm({ ...form, sessionNumber: e.target.value })} /></div>
              <div><label className="block text-[11px] text-slate-500 mb-0.5">Total</label><Input type="number" min={1} value={form.totalSessions} onChange={(e) => setForm({ ...form, totalSessions: e.target.value })} /></div>
              <div><label className="block text-[11px] text-slate-500 mb-0.5">VAS Pre (0–10)</label><Input type="number" min={0} max={10} value={form.vasPre} onChange={(e) => setForm({ ...form, vasPre: e.target.value })} /></div>
              <div><label className="block text-[11px] text-slate-500 mb-0.5">VAS Post (0–10)</label><Input type="number" min={0} max={10} value={form.vasPost} onChange={(e) => setForm({ ...form, vasPost: e.target.value })} /></div>
            </div>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Treatment Plan *</label><Input required value={form.plan} onChange={(e) => setForm({ ...form, plan: e.target.value })} /></div>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">ROM Metrics</label><Input value={form.romMetric} onChange={(e) => setForm({ ...form, romMetric: e.target.value })} placeholder="e.g. Knee flexion 90° → 115°" /></div>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Outcome / Response</label><Input value={form.outcome} onChange={(e) => setForm({ ...form, outcome: e.target.value })} /></div>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Home Exercise Plan</label><Input value={form.homeExercisePlan} onChange={(e) => setForm({ ...form, homeExercisePlan: e.target.value })} /></div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={saveMut.isPending}>Save Session</Button>
            </div>
          </form>
        </QuickModal>
      )}

      {/* Detail Modal */}
      {selected && (
        <QuickModal title={`Rehab Summary · ${selected.patientName}`} onClose={() => setSelected(null)}>
          <div className="space-y-2.5 text-sm">
            <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 dark:bg-slate-800/50 rounded-lg p-3">
              <div><span className="text-slate-500">Therapist:</span> <strong>{selected.therapistName}</strong></div>
              <div><span className="text-slate-500">Date:</span> <strong>{fmtDateTime(selected.sessionAt)}</strong></div>
              <div><span className="text-slate-500">Session:</span> <strong>{selected.sessionNumber} of {selected.totalSessions}</strong> ({selected.durationMin} min)</div>
              <div><span className="text-slate-500">VAS Pain:</span> <strong>{selected.vasPre}/10 → {selected.vasPost}/10</strong></div>
            </div>
            <div><strong className="text-xs uppercase text-slate-500">Treatment Plan</strong><p>{selected.plan}</p></div>
            <div><strong className="text-xs uppercase text-slate-500">ROM Metrics</strong><p>{selected.romMetric || '—'}</p></div>
            <div><strong className="text-xs uppercase text-slate-500">Outcome</strong><p>{selected.outcome || '—'}</p></div>
            <div><strong className="text-xs uppercase text-slate-500">Home Exercise Plan</strong><p>{selected.homeExercisePlan || '—'}</p></div>
            <div className="flex justify-end pt-2"><Button variant="secondary" onClick={() => setSelected(null)}>Close</Button></div>
          </div>
        </QuickModal>
      )}

      {/* Delete Confirm Modal */}
      {deleteTarget && (
        <QuickModal title="Delete Rehab Session" onClose={() => setDeleteTarget(null)}>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Delete physiotherapy session for <strong>{deleteTarget.patientName}</strong>? This cannot be undone.
          </p>
          <div className="flex justify-end gap-2 pt-4">
            <Button variant="secondary" onClick={() => setDeleteTarget(null)}>Cancel</Button>
            <Button variant="danger" disabled={delMut.isPending} onClick={() => delMut.mutate(deleteTarget.id)}>Delete</Button>
          </div>
        </QuickModal>
      )}
    </div>
  );
}
