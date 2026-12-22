import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  ClipboardList,
  Plus,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal } from '../../components/ui/QuickModal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { DOSAGE_ROUTES } from '../../lib/options';
import { fmtDateTime, fmtEnum, sortByNameAsc } from '../../lib/utils';

const marTone = (s: string) => {
  switch (String(s).toUpperCase()) {
    case 'GIVEN': return 'emerald';
    case 'HELD': return 'amber';
    case 'REFUSED':
    case 'MISSED': return 'rose';
    default: return 'blue';
  }
};

export function NursingPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'plans' | 'mar' | 'vitals' | 'handover'>('plans');
  const [search, setSearch] = useState('');

  const [planOpen, setPlanOpen] = useState(false);
  const [planForm, setPlanForm] = useState({ patientId: '', plan: '', status: 'ACTIVE' });

  const [marOpen, setMarOpen] = useState(false);
  const [marForm, setMarForm] = useState({ patientId: '', medication: '', dose: '', route: 'IV', frequency: 'q8h', status: 'GIVEN', administeredBy: 'Charge Nurse', notes: '' });

  const [sbarOpen, setSbarOpen] = useState(false);
  const [sbarForm, setSbarForm] = useState({ shift: 'Morning → Evening', patientLabel: '', situation: '', background: '', assessment: '', recommendation: '' });

  const { data, isLoading } = useQuery<{ carePlans: any[]; mar: any[]; vitals: any[]; handovers: any[] }>({
    queryKey: ['specialty', 'nursing'],
    queryFn: () => apiFetch('/specialty/nursing'),
  });

  const { data: patients = [] } = useQuery<any[]>({
    queryKey: ['patients-picker'],
    queryFn: async () => {
      const r = await apiFetch<any>('/patients?limit=100');
      return Array.isArray(r) ? r : r?.items ?? [];
    },
  });

  const carePlans = data?.carePlans ?? [];
  const mar = data?.mar ?? [];
  const vitals = data?.vitals ?? [];
  const handovers = data?.handovers ?? [];

  const q = search.trim().toLowerCase();
  const filteredPlans = useMemo(() => !q ? carePlans : carePlans.filter((p) => `${p.patientName} ${p.patientCode} ${p.plan}`.toLowerCase().includes(q)), [carePlans, q]);
  const filteredMar = useMemo(() => !q ? mar : mar.filter((m) => `${m.patientName} ${m.patientCode} ${m.medication} ${m.route} ${m.status}`.toLowerCase().includes(q)), [mar, q]);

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

  const addPlanMut = useMutation({
    mutationFn: () => apiFetch('/specialty/nursing/plans', { method: 'POST', body: JSON.stringify(planForm) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['specialty', 'nursing'] }); setPlanOpen(false); toast.success('Care plan saved.'); },
    onError: (e: any) => toast.error(e?.message || 'Failed to save care plan'),
  });

  const addMarMut = useMutation({
    mutationFn: () => apiFetch('/specialty/nursing/mar', { method: 'POST', body: JSON.stringify(marForm) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['specialty', 'nursing'] }); setMarOpen(false); toast.success('MAR entry recorded.'); },
    onError: (e: any) => toast.error(e?.message || 'Failed to record MAR'),
  });

  const updateMarMut = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: any }) => apiFetch(`/specialty/nursing/mar/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['specialty', 'nursing'] }); toast.success('MAR updated.'); },
    onError: (e: any) => toast.error(e?.message || 'Failed to update MAR'),
  });

  const addSbarMut = useMutation({
    mutationFn: () => apiFetch('/specialty/nursing/handovers', { method: 'POST', body: JSON.stringify(sbarForm) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['specialty', 'nursing'] }); setSbarOpen(false); toast.success('SBAR shift handover posted.'); },
    onError: (e: any) => toast.error(e?.message || 'Failed to post handover'),
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Nursing Station</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Full care plans, structured MAR with co-sign attribution, vitals flowsheet, and SBAR shift handovers.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => setSbarOpen(true)}>
            <ClipboardList className="h-4 w-4" /> New SBAR Handover
          </Button>
          <Button variant="secondary" onClick={() => { setMarForm({ ...marForm, patientId: patients[0]?.id ?? '' }); setMarOpen(true); }}>
            <Plus className="h-4 w-4" /> Log MAR Dose
          </Button>
          <Button onClick={() => { setPlanForm({ patientId: patients[0]?.id ?? '', plan: '', status: 'ACTIVE' }); setPlanOpen(true); }}>
            <Plus className="h-4 w-4" /> New Care Plan
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-4"><p className="text-xs font-medium text-slate-500">Active Care Plans</p><p className="text-2xl font-bold mt-1">{carePlans.filter((c) => c.status === 'ACTIVE').length}</p></Card>
        <Card className="p-4"><p className="text-xs font-medium text-emerald-600">MAR Doses Given</p><p className="text-2xl font-bold text-emerald-600 mt-1">{mar.filter((m) => m.status === 'GIVEN').length}</p></Card>
        <Card className="p-4"><p className="text-xs font-medium text-blue-600">Co-Signed Entries</p><p className="text-2xl font-bold text-blue-600 mt-1">{mar.filter((m) => Boolean(m.coSignedBy)).length}</p></Card>
        <Card className="p-4"><p className="text-xs font-medium text-indigo-600">SBAR Handovers</p><p className="text-2xl font-bold text-indigo-600 mt-1">{handovers.length}</p></Card>
      </div>

      {/* Tabs + Search */}
      <Card className="p-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5">
          {([
            ['plans', `Care Plans (${carePlans.length})`],
            ['mar', `MAR (${mar.length})`],
            ['vitals', `Vitals Flowsheet (${vitals.length})`],
            ['handover', `SBAR Handover (${handovers.length})`],
          ] as const).map(([key, label]) => (
            <button key={key} type="button" onClick={() => setTab(key)} className={`px-3 py-1.5 rounded-md text-xs font-medium transition ${tab === key ? 'bg-emerald-600 text-white' : 'text-slate-600 dark:text-slate-300'}`}>
              {label}
            </button>
          ))}
        </div>
        {(tab === 'plans' || tab === 'mar') && (
          <div className="relative w-full max-w-xs">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search patient, med, plan..." className="pl-9" />
          </div>
        )}
      </Card>

      {isLoading ? (
        <Card className="p-6 text-sm text-slate-500">Loading nursing station...</Card>
      ) : tab === 'plans' ? (
        <Card className="overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 bg-slate-50 dark:bg-slate-800/50">
                <th className="px-3.5 py-2.5">Patient</th>
                <th className="px-3.5 py-2.5">Nursing Care Plan</th>
                <th className="px-3.5 py-2.5">Status</th>
                <th className="px-3.5 py-2.5">Created</th>
              </tr>
            </thead>
            <tbody>
              {filteredPlans.map((c: any) => (
                <tr key={c.id} className="border-b border-slate-100 dark:border-slate-800/60 align-top">
                  <td className="px-3.5 py-2.5 whitespace-nowrap">
                    <div className="font-medium">{c.patientName}</div>
                    {c.bedLabel && <div className="text-xs text-slate-500">{c.bedLabel}</div>}
                  </td>
                  <td className="px-3.5 py-2.5 text-sm text-slate-700 dark:text-slate-200 whitespace-normal leading-relaxed">{c.plan}</td>
                  <td className="px-3.5 py-2.5"><Badge tone={c.status === 'ACTIVE' ? 'emerald' : c.status === 'HOLD' ? 'amber' : 'blue'}>{fmtEnum(c.status)}</Badge></td>
                  <td className="px-3.5 py-2.5 text-xs text-slate-500 whitespace-nowrap">{fmtDateTime(c.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ) : tab === 'mar' ? (
        <Card className="overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 bg-slate-50 dark:bg-slate-800/50">
                <th className="px-3.5 py-2.5">Patient</th>
                <th className="px-3.5 py-2.5">Medication</th>
                <th className="px-3.5 py-2.5">Dose</th>
                <th className="px-3.5 py-2.5">Route / Freq</th>
                <th className="px-3.5 py-2.5">Scheduled / Given</th>
                <th className="px-3.5 py-2.5">Nurse &amp; Co-Sign</th>
                <th className="px-3.5 py-2.5">Status</th>
                <th className="px-3.5 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredMar.map((m: any) => (
                <tr key={m.id} className="border-b border-slate-100 dark:border-slate-800/60 align-top">
                  <td className="px-3.5 py-2.5 whitespace-nowrap">
                    <div className="font-medium">{m.patientName}</div>
                  </td>
                  <td className="px-3.5 py-2.5 font-medium">{m.medicationClean ?? m.medication}</td>
                  <td className="px-3.5 py-2.5 font-mono text-xs">{m.dose}</td>
                  <td className="px-3.5 py-2.5 text-xs"><Badge tone="indigo">{m.route}</Badge> <span className="text-slate-500">{m.frequency}</span></td>
                  <td className="px-3.5 py-2.5 text-xs whitespace-nowrap">
                    <div>Sched: {fmtDateTime(m.scheduledAt)}</div>
                    <div className="text-slate-500">Given: {fmtDateTime(m.administeredAt)}</div>
                  </td>
                  <td className="px-3.5 py-2.5 text-xs">
                    <div>{m.administeredBy ?? 'Nurse on Duty'}</div>
                    {m.coSignedBy && (
                      <div className="text-emerald-700 inline-flex items-center gap-1 text-[11px]">
                        <ShieldCheck className="h-3 w-3" /> {m.coSignedBy}
                      </div>
                    )}
                  </td>
                  <td className="px-3.5 py-2.5"><Badge tone={marTone(m.status)}>{fmtEnum(m.status)}</Badge></td>
                  <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                    <div className="flex items-center justify-end gap-1">
                      <Select
                        value={m.status}
                        onChange={(e) => updateMarMut.mutate({ id: m.id, payload: { status: e.target.value } })}
                        className="text-xs py-1 w-28"
                      >
                        <option value="GIVEN">Given</option>
                        <option value="HELD">Held</option>
                        <option value="MISSED">Missed</option>
                        <option value="REFUSED">Refused</option>
                        <option value="SCHEDULED">Scheduled</option>
                      </Select>
                      {!m.coSignedBy && (
                        <Button variant="secondary" className="px-2 py-1 text-xs" onClick={() => updateMarMut.mutate({ id: m.id, payload: { coSign: true } })}>
                          <CheckCircle2 className="h-3 w-3" /> Co-Sign
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ) : tab === 'vitals' ? (
        <Card className="overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 bg-slate-50 dark:bg-slate-800/50">
                <th className="px-3.5 py-2.5">Patient</th>
                <th className="px-3.5 py-2.5">Temp</th>
                <th className="px-3.5 py-2.5">HR</th>
                <th className="px-3.5 py-2.5">BP</th>
                <th className="px-3.5 py-2.5">RR</th>
                <th className="px-3.5 py-2.5">SpO₂</th>
                <th className="px-3.5 py-2.5">Recorded</th>
              </tr>
            </thead>
            <tbody>
              {vitals.map((v: any) => (
                <tr key={v.id} className="border-b border-slate-100 dark:border-slate-800/60">
                  <td className="px-3.5 py-2.5"><div className="font-medium">{v.patientName}</div></td>
                  <td className="px-3.5 py-2.5 font-mono text-xs">{v.temperatureC ?? '—'}°C</td>
                  <td className="px-3.5 py-2.5 font-mono text-xs">{v.heartRate ?? '—'} bpm</td>
                  <td className="px-3.5 py-2.5 font-mono text-xs">{v.bpSystolic}/{v.bpDiastolic}</td>
                  <td className="px-3.5 py-2.5 font-mono text-xs">{v.respRate ?? '—'}/min</td>
                  <td className="px-3.5 py-2.5"><Badge tone={(v.spo2 ?? 98) < 94 ? 'rose' : 'emerald'}>{v.spo2 ?? '—'}%</Badge></td>
                  <td className="px-3.5 py-2.5 text-xs text-slate-500 whitespace-nowrap">{fmtDateTime(v.recordedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ) : (
        <div className="space-y-3">
          {handovers.length === 0 ? (
            <Card className="p-6 text-sm text-slate-500">No SBAR handovers logged yet. Click <strong>New SBAR Handover</strong> to record one.</Card>
          ) : handovers.map((h: any) => (
            <Card key={h.id} className="p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Badge tone="indigo">{h.shift}</Badge>
                  <span className="font-semibold text-sm">{h.patientLabel}</span>
                </div>
                <span className="text-xs text-slate-500">{h.author} · {fmtDateTime(h.createdAt)}</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
                <div className="rounded bg-slate-50 dark:bg-slate-800/50 p-2.5"><strong>S — Situation:</strong> {h.situation}</div>
                <div className="rounded bg-slate-50 dark:bg-slate-800/50 p-2.5"><strong>B — Background:</strong> {h.background || '—'}</div>
                <div className="rounded bg-slate-50 dark:bg-slate-800/50 p-2.5"><strong>A — Assessment:</strong> {h.assessment || '—'}</div>
                <div className="rounded bg-emerald-50/70 dark:bg-emerald-950/30 p-2.5"><strong>R — Recommendation:</strong> {h.recommendation}</div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {planOpen && (
        <QuickModal title="New Nursing Care Plan" onClose={() => setPlanOpen(false)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); addPlanMut.mutate(); }}>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Patient *</label>
              <SearchableSelect
                required
                value={planForm.patientId}
                onChange={(val) => setPlanForm({ ...planForm, patientId: val })}
                options={patientOptions}
                placeholder="Select patient..."
                searchPlaceholder="Search patient name..."
              />
            </div>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Care Plan *</label><textarea required rows={3} value={planForm.plan} onChange={(e) => setPlanForm({ ...planForm, plan: e.target.value })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" /></div>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Status</label><Select value={planForm.status} onChange={(e) => setPlanForm({ ...planForm, status: e.target.value })}><option value="ACTIVE">Active</option><option value="COMPLETED">Completed</option><option value="HOLD">Hold</option></Select></div>
            <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="secondary" onClick={() => setPlanOpen(false)}>Cancel</Button><Button type="submit">Save Care Plan</Button></div>
          </form>
        </QuickModal>
      )}

      {marOpen && (
        <QuickModal title="Log MAR Medication Entry" onClose={() => setMarOpen(false)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); addMarMut.mutate(); }}>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Patient *</label>
              <SearchableSelect
                required
                value={marForm.patientId}
                onChange={(val) => setMarForm({ ...marForm, patientId: val })}
                options={patientOptions}
                placeholder="Select patient..."
                searchPlaceholder="Search patient name..."
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Medication *</label><Input required value={marForm.medication} onChange={(e) => setMarForm({ ...marForm, medication: e.target.value })} placeholder="Ceftriaxone" /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Dose *</label><Input required value={marForm.dose} onChange={(e) => setMarForm({ ...marForm, dose: e.target.value })} placeholder="1g" /></div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Route</label>
                <Select value={marForm.route} onChange={(e) => setMarForm({ ...marForm, route: e.target.value })}>
                  {sortByNameAsc([...DOSAGE_ROUTES], (r) => fmtEnum(r)).map((r) => (
                    <option key={r} value={r}>{fmtEnum(r)}</option>
                  ))}
                </Select>
              </div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Frequency</label><Input value={marForm.frequency} onChange={(e) => setMarForm({ ...marForm, frequency: e.target.value })} /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Status</label><Select value={marForm.status} onChange={(e) => setMarForm({ ...marForm, status: e.target.value })}><option value="GIVEN">Given</option><option value="HELD">Held</option><option value="MISSED">Missed</option><option value="REFUSED">Refused</option><option value="SCHEDULED">Scheduled</option></Select></div>
            </div>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Administered By</label><Input value={marForm.administeredBy} onChange={(e) => setMarForm({ ...marForm, administeredBy: e.target.value })} /></div>
            <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="secondary" onClick={() => setMarOpen(false)}>Cancel</Button><Button type="submit">Save MAR Entry</Button></div>
          </form>
        </QuickModal>
      )}

      {sbarOpen && (
        <QuickModal title="New SBAR Shift Handover" onClose={() => setSbarOpen(false)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); addSbarMut.mutate(); }}>
            <div className="grid grid-cols-2 gap-2">
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Shift</label><Select value={sbarForm.shift} onChange={(e) => setSbarForm({ ...sbarForm, shift: e.target.value })}><option>Evening → Night</option><option>Morning → Evening</option><option>Night → Morning</option></Select></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Patient / Ward</label><Input required value={sbarForm.patientLabel} onChange={(e) => setSbarForm({ ...sbarForm, patientLabel: e.target.value })} placeholder="e.g., Ward A · Bed 4" /></div>
            </div>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Situation *</label><textarea required rows={2} value={sbarForm.situation} onChange={(e) => setSbarForm({ ...sbarForm, situation: e.target.value })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" /></div>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Background</label><textarea rows={2} value={sbarForm.background} onChange={(e) => setSbarForm({ ...sbarForm, background: e.target.value })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" /></div>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Assessment</label><textarea rows={2} value={sbarForm.assessment} onChange={(e) => setSbarForm({ ...sbarForm, assessment: e.target.value })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" /></div>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Recommendation *</label><textarea required rows={2} value={sbarForm.recommendation} onChange={(e) => setSbarForm({ ...sbarForm, recommendation: e.target.value })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" /></div>
            <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="secondary" onClick={() => setSbarOpen(false)}>Cancel</Button><Button type="submit">Post Handover</Button></div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
