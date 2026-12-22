import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, Plus, Search } from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal } from '../../components/ui/QuickModal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { fmtDateOnly, fmtDateTime, fmtEnum, sortByNameAsc } from '../../lib/utils';

const DIALYSIS_MACHINES = ['HD-01', 'HD-02', 'HD-03', 'HD-04', 'HD-05', 'HD-06', 'HD-07', 'HD-08'] as const;
const DIALYZERS = ['Elisio-17H Polynephron', 'FX-100 High Flux', 'FX-80 High Flux', 'Polyflux 170H', 'Revaclear 400'] as const;
const VASCULAR_ACCESSES = [
  'AV Fistula (Left Forearm)',
  'AV Fistula (Right Forearm)',
  'AV Graft (Brachio-Axillary)',
  'Permcath (Right IJV)',
  'Temporary Femoral Catheter',
] as const;

export function DialysisPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [zoneFilter, setZoneFilter] = useState('ALL');
  const [open, setOpen] = useState(false);

  const [form, setForm] = useState({
    patientId: '',
    machineCode: 'HD-01',
    zone: 'NEGATIVE',
    ktvValue: '1.35',
    durationMin: '240',
    dialyzer: 'FX-80 High Flux',
    dryWeightKg: '66.0',
    preWeightKg: '68.4',
    postWeightKg: '66.2',
    ufMl: '2200',
    qbMlMin: '300',
    qdMlMin: '500',
    vascularAccess: 'AV Fistula (Left Forearm)',
    preBp: '138/84',
    midBp: '126/78',
    postBp: '122/76',
    pulse: '78',
    notes: '',
  });

  const { data: sessions = [], isLoading } = useQuery<any[]>({
    queryKey: ['specialty', 'dialysis'],
    queryFn: () => apiFetch('/specialty/dialysis'),
  });

  const { data: patients = [] } = useQuery<any[]>({
    queryKey: ['patients-picker'],
    queryFn: async () => {
      const r = await apiFetch<any>('/patients?limit=100');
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

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sessions.filter((s) => {
      if (zoneFilter !== 'ALL' && s.zone !== zoneFilter) return false;
      if (!q) return true;
      return [s.patientName, s.patientCode, s.machineCode, s.vascularAccess, s.dialyzer].filter(Boolean).join(' ').toLowerCase().includes(q);
    });
  }, [sessions, search, zoneFilter]);

  const trend = useMemo(() => {
    return [...sessions]
      .reverse()
      .map((s) => ({
        label: `${s.machineCode} (${fmtDateOnly(s.sessionDate).replace(/,\s*\d{4}$/, '')})`,
        ktv: Number(s.ktvValue ?? 0),
      }));
  }, [sessions]);

  const saveMut = useMutation({
    mutationFn: () => apiFetch('/specialty/dialysis', { method: 'POST', body: JSON.stringify(form) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['specialty', 'dialysis'] });
      setOpen(false);
      toast.success('Dialysis session recorded.');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to save session'),
  });

  const avgKtv = sessions.length > 0
    ? (sessions.reduce((s, x) => s + Number(x.ktvValue ?? 0), 0) / sessions.length).toFixed(2)
    : '0.00';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Dialysis / Renal Care</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Infectious zone segregation, UF &amp; dry weight tracking, vascular access, intra-dialytic vitals, and Kt/V adequacy trend.
          </p>
        </div>
        <Button onClick={() => { setForm({ ...form, patientId: patients[0]?.id ?? '' }); setOpen(true); }}>
          <Plus className="h-4 w-4" /> New Dialysis Session
        </Button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-4"><p className="text-xs font-medium text-slate-500">Total Sessions</p><p className="text-2xl font-bold mt-1">{sessions.length}</p></Card>
        <Card className="p-4"><p className="text-xs font-medium text-emerald-600">Negative Zone</p><p className="text-2xl font-bold text-emerald-600 mt-1">{sessions.filter((s) => s.zone === 'NEGATIVE').length}</p></Card>
        <Card className="p-4"><p className="text-xs font-medium text-rose-600">Positive (Isolation)</p><p className="text-2xl font-bold text-rose-600 mt-1">{sessions.filter((s) => s.zone === 'POSITIVE').length}</p></Card>
        <Card className="p-4"><p className="text-xs font-medium text-blue-600">Average Kt/V</p><p className="text-2xl font-bold text-blue-600 mt-1">{avgKtv}</p><p className="text-[11px] text-slate-500">Target ≥ 1.20</p></Card>
      </div>

      {/* Kt/V Trend */}
      {trend.length > 0 && (
        <Card className="p-4">
          <div className="flex items-center gap-2 mb-3">
            <Activity className="h-4 w-4 text-emerald-600" />
            <h2 className="text-sm font-semibold">Kt/V Dialysis Adequacy Trend (Target ≥ 1.20)</h2>
          </div>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trend} margin={{ top: 14, right: 16, left: -12, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                <YAxis domain={[0.8, 1.8]} tick={{ fontSize: 11 }} />
                <Tooltip />
                <ReferenceLine y={1.2} stroke="#e11d48" strokeDasharray="4 4" label={{ value: 'Min 1.2', position: 'insideBottomRight', dy: 12, fontSize: 10, fontWeight: 600, fill: '#e11d48' }} />
                <Line type="monotone" dataKey="ktv" name="Kt/V" stroke="#059669" strokeWidth={2.5} dot={{ r: 4 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
      )}

      {/* Filters */}
      <Card className="p-3 flex flex-wrap gap-2.5">
        <div className="relative flex-1 max-w-sm">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search patient, machine, access..." className="pl-9" />
        </div>
        <Select value={zoneFilter} onChange={(e) => setZoneFilter(e.target.value)} className="w-48">
          <option value="ALL">All Zones</option>
          <option value="NEGATIVE">Negative (Standard)</option>
          <option value="POSITIVE">Positive (Isolation)</option>
        </Select>
      </Card>

      <Card className="overflow-x-auto">
        {isLoading ? (
          <p className="p-6 text-sm text-slate-500">Loading dialysis sessions...</p>
        ) : (
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[10px] uppercase text-slate-500 bg-slate-50 dark:bg-slate-800/50">
                <th className="px-2 py-2">Patient</th>
                <th className="px-2 py-2">Machine / Zone</th>
                <th className="px-2 py-2">Dialyzer / Access</th>
                <th className="px-2 py-2">Weights / UF</th>
                <th className="px-2 py-2">Qb / Qd / Dur</th>
                <th className="px-2 py-2">Intra-Dialytic BP</th>
                <th className="px-2 py-2">Kt/V</th>
                <th className="px-2 py-2">Session Date</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((s: any) => {
                const ktv = Number(s.ktvValue ?? 0);
                return (
                  <tr key={s.id} className="border-b border-slate-100 dark:border-slate-800/60 align-top">
                    <td className="px-2 py-2 leading-tight">
                      <div className="font-medium text-slate-900 dark:text-slate-100">{s.patientName}</div>
                    </td>
                    <td className="px-2 py-2 space-y-1 whitespace-nowrap">
                      <div className="font-mono font-semibold text-xs">{s.machineCode}</div>
                      <Badge tone={s.zone === 'POSITIVE' ? 'rose' : 'emerald'}>{fmtEnum(s.zone)}</Badge>
                    </td>
                    <td className="px-2 py-2 text-[11px] max-w-[145px] leading-tight">
                      <div className="font-medium">{s.dialyzer ?? 'FX-80 High Flux'}</div>
                      <div className="text-slate-500">{s.vascularAccess ?? 'AV Fistula'}</div>
                    </td>
                    <td className="px-2 py-2 text-[11px] font-mono leading-tight">
                      <div>{s.preWeightKg ?? 68}→{s.postWeightKg ?? 66} kg</div>
                      <div className="text-slate-500">Dry {s.dryWeightKg ?? 66} · UF {s.ufMl ?? 2000}</div>
                    </td>
                    <td className="px-2 py-2 text-[11px] font-mono leading-tight">
                      <div>{s.qbMlMin ?? 300}/{s.qdMlMin ?? 500} mL/m</div>
                      <div className="text-slate-500">{s.durationMin ?? 240} min</div>
                    </td>
                    <td className="px-2 py-2 text-[11px] font-mono leading-tight">
                      <div>{s.preBp ?? '138/84'}→{s.postBp ?? '122/76'}</div>
                      <div className="text-slate-500">Mid {s.midBp ?? '128/78'} · HR {s.pulse ?? 76}</div>
                    </td>
                    <td className="px-2 py-2 whitespace-nowrap">
                      <Badge tone={ktv >= 1.2 ? 'emerald' : 'amber'}>{s.ktvValue ? Number(s.ktvValue).toFixed(2) : '—'}</Badge>
                    </td>
                    <td className="px-2 py-2 text-[11px] text-slate-500 leading-tight">{fmtDateTime(s.sessionDate)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>

      {open && (
        <QuickModal title="New Dialysis Session" onClose={() => setOpen(false)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); saveMut.mutate(); }}>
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
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Machine</label>
                <Select value={form.machineCode} onChange={(e) => setForm({ ...form, machineCode: e.target.value })}>
                  {DIALYSIS_MACHINES.map((m) => <option key={m} value={m}>{m}</option>)}
                </Select>
              </div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Zone</label><Select value={form.zone} onChange={(e) => setForm({ ...form, zone: e.target.value })}><option value="NEGATIVE">Negative</option><option value="POSITIVE">Positive (Isolation)</option></Select></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Kt/V</label><Input type="number" step="0.01" value={form.ktvValue} onChange={(e) => setForm({ ...form, ktvValue: e.target.value })} /></div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Dry Wt (kg)</label><Input type="number" step="0.1" value={form.dryWeightKg} onChange={(e) => setForm({ ...form, dryWeightKg: e.target.value })} /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Pre Wt (kg)</label><Input type="number" step="0.1" value={form.preWeightKg} onChange={(e) => setForm({ ...form, preWeightKg: e.target.value })} /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Post Wt (kg)</label><Input type="number" step="0.1" value={form.postWeightKg} onChange={(e) => setForm({ ...form, postWeightKg: e.target.value })} /></div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div><label className="block text-xs font-medium text-slate-600 mb-1">UF (mL)</label><Input type="number" value={form.ufMl} onChange={(e) => setForm({ ...form, ufMl: e.target.value })} /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Qb (mL/min)</label><Input type="number" value={form.qbMlMin} onChange={(e) => setForm({ ...form, qbMlMin: e.target.value })} /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Qd (mL/min)</label><Input type="number" value={form.qdMlMin} onChange={(e) => setForm({ ...form, qdMlMin: e.target.value })} /></div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Dialyzer</label>
                <Select value={form.dialyzer} onChange={(e) => setForm({ ...form, dialyzer: e.target.value })}>
                  {DIALYZERS.map((d) => <option key={d} value={d}>{d}</option>)}
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Vascular Access</label>
                <Select value={form.vascularAccess} onChange={(e) => setForm({ ...form, vascularAccess: e.target.value })}>
                  {VASCULAR_ACCESSES.map((a) => <option key={a} value={a}>{a}</option>)}
                </Select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button><Button type="submit">Save Session</Button></div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
