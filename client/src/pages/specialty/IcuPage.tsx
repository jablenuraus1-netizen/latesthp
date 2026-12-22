import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  AlertTriangle,
  Calculator,
  Droplets,
  Plus,
  Search,
  Wind,
} from 'lucide-react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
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
import { fmtDateOnly, fmtDateTime, fmtPlural, sortByNameAsc } from '../../lib/utils';

const roundFio2 = (v: number) => Math.round(Number(v || 0) * 100) / 100;
const ICU_BEDS = ['ICU Wing · B-11', 'ICU Wing · B-12', 'ICU Wing · B-13', 'ICU Wing · B-14', 'ICU Wing · B-15'] as const;

export function IcuPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'records' | 'ventilators'>('records');
  const [search, setSearch] = useState('');
  const [recOpen, setRecOpen] = useState(false);
  const [ventOpen, setVentOpen] = useState(false);

  // SOFA / NEWS2 interactive auto-calculator state
  const [sofaCalc, setSofaCalc] = useState({ resp: 1, coag: 0, liver: 0, cardio: 1, cns: 1, renal: 1 });
  const [newsCalc, setNewsCalc] = useState({ rr: 0, spo2: 1, o2: 2, temp: 0, sbp: 1, hr: 1, avpu: 0 });
  const computedSofa = Object.values(sofaCalc).reduce((a, b) => a + Number(b), 0);
  const computedNews2 = Object.values(newsCalc).reduce((a, b) => a + Number(b), 0);

  const [recForm, setRecForm] = useState({
    patientId: '',
    bedLabel: 'ICU · B-01',
    gcs: '14',
    spo2: '96',
    abgPh: '7.38',
    abgPao2: '82',
    abgPaco2: '40',
    abgLactate: '1.4',
    infusions: 'Norepinephrine 0.05 mcg/kg/min',
    fluidInMl: '2200',
    fluidOutMl: '1850',
    notes: '',
  });

  const [ventForm, setVentForm] = useState({
    patientId: '',
    mode: 'AC/VC',
    fio2: '0.4',
    peep: '6',
    tidalVolume: '460',
  });

  const { data, isLoading } = useQuery<{ records: any[]; ventilators: any[] }>({
    queryKey: ['specialty', 'icu'],
    queryFn: () => apiFetch('/specialty/icu'),
  });

  const { data: patients = [] } = useQuery<any[]>({
    queryKey: ['patients-picker'],
    queryFn: async () => {
      const r = await apiFetch<any>('/patients?limit=100');
      return Array.isArray(r) ? r : r?.items ?? [];
    },
  });

  const records = data?.records ?? [];
  const ventilators = data?.ventilators ?? [];

  const filteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return records;
    return records.filter((r) => [r.patientName, r.patientCode, r.bedLabel, r.notes, r.infusions].filter(Boolean).join(' ').toLowerCase().includes(q));
  }, [records, search]);

  const filteredVents = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return ventilators;
    return ventilators.filter((v) => [v.patientName, v.patientCode, v.mode].filter(Boolean).join(' ').toLowerCase().includes(q));
  }, [ventilators, search]);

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

  const trendData = useMemo(() => {
    return [...records]
      .reverse()
      .slice(-12)
      .map((r) => ({
        label: r.patientName ? `${r.patientName.split(' ')[0]} (${fmtDateOnly(r.recordedAt).replace(/,\s*\d{4}$/, '')})` : fmtDateOnly(r.recordedAt),
        sofa: Number(r.sofaScore ?? 0),
        news2: Number(r.news2Score ?? 0),
        spo2: Number(r.spo2 ?? 96),
      }));
  }, [records]);

  const kpis = useMemo(() => {
    const criticalSofa = records.filter((r) => Number(r.sofaScore) >= 8).length;
    const highNews = records.filter((r) => Number(r.news2Score) >= 7).length;
    const avgFio2 = ventilators.length > 0
      ? Math.round((ventilators.reduce((s, v) => s + roundFio2(v.fio2), 0) / ventilators.length) * 100)
      : 0;
    return { total: records.length, criticalSofa, highNews, vents: ventilators.length, avgFio2 };
  }, [records, ventilators]);

  const createRecMut = useMutation({
    mutationFn: () =>
      apiFetch('/specialty/icu', {
        method: 'POST',
        body: JSON.stringify({
          ...recForm,
          sofaScore: computedSofa,
          news2Score: computedNews2,
          sofaBreakdown: sofaCalc,
          news2Breakdown: newsCalc,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['specialty', 'icu'] });
      setRecOpen(false);
      toast.success('ICU assessment recorded.');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to save ICU record'),
  });

  const createVentMut = useMutation({
    mutationFn: () =>
      apiFetch('/specialty/icu/ventilators', {
        method: 'POST',
        body: JSON.stringify({ ...ventForm, fio2: roundFio2(Number(ventForm.fio2)) }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['specialty', 'icu'] });
      setVentOpen(false);
      toast.success('Ventilator log recorded.');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to save ventilator log'),
  });

  const sofaTone = (s: number) => (s >= 8 ? 'rose' : s >= 5 ? 'amber' : 'emerald');
  const newsTone = (s: number) => (s >= 7 ? 'rose' : s >= 5 ? 'amber' : 'emerald');

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">ICU / Critical Care</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            SOFA &amp; NEWS2 auto-scoring with critical alerts, ABGs, vasopressor infusions, I/O balance, and ventilator telemetry.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => { setVentForm({ ...ventForm, patientId: patientOptions[0]?.value ?? '' }); setVentOpen(true); }}>
            <Wind className="h-4 w-4" /> Log Ventilator
          </Button>
          <Button onClick={() => { setRecForm({ ...recForm, patientId: patientOptions[0]?.value ?? '' }); setRecOpen(true); }}>
            <Plus className="h-4 w-4" /> New ICU Assessment
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">ICU Assessments</p>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">{kpis.total}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-rose-600 flex items-center gap-1"><AlertTriangle className="h-3.5 w-3.5" /> Critical SOFA (≥8)</p>
          <p className={`text-2xl font-bold mt-1 ${kpis.criticalSofa > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>{kpis.criticalSofa}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-amber-600">High NEWS2 (≥7)</p>
          <p className={`text-2xl font-bold mt-1 ${kpis.highNews > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>{kpis.highNews}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-blue-600">Ventilator Avg FiO₂</p>
          <p className="text-2xl font-bold text-blue-600 mt-1">{kpis.avgFio2}%</p>
          <p className="text-[11px] text-slate-500">{fmtPlural(kpis.vents, 'log')}</p>
        </Card>
      </div>

      {/* Trend Chart */}
      {trendData.length > 0 && (
        <Card className="p-4">
          <div className="flex items-center gap-2 mb-3">
            <Activity className="h-4 w-4 text-emerald-600" />
            <h2 className="text-sm font-semibold">SOFA &amp; NEWS2 Acuity Trend</h2>
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trendData} margin={{ top: 6, right: 16, left: -12, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Line type="monotone" dataKey="sofa" name="SOFA Score" stroke="#e11d48" strokeWidth={2} dot={{ r: 3 }} />
                <Line type="monotone" dataKey="news2" name="NEWS2 Score" stroke="#f59e0b" strokeWidth={2} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
      )}

      {/* Tabs + Search */}
      <Card className="p-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5">
          <button type="button" onClick={() => setTab('records')} className={`px-3 py-1.5 rounded-md text-xs font-medium transition ${tab === 'records' ? 'bg-emerald-600 text-white' : 'text-slate-600 dark:text-slate-300'}`}>
            ICU Records ({records.length})
          </button>
          <button type="button" onClick={() => setTab('ventilators')} className={`px-3 py-1.5 rounded-md text-xs font-medium transition ${tab === 'ventilators' ? 'bg-emerald-600 text-white' : 'text-slate-600 dark:text-slate-300'}`}>
            Ventilator Logs ({ventilators.length})
          </button>
        </div>
        <div className="relative w-full max-w-xs">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search patient, bed, infusion..." className="pl-9" />
        </div>
      </Card>

      {tab === 'records' ? (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            {isLoading ? (
              <p className="p-6 text-sm text-slate-500">Loading ICU records...</p>
            ) : (
              <table className="w-full text-sm text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 bg-slate-50 dark:bg-slate-800/50">
                    <th className="px-3.5 py-2.5">Patient / Bed</th>
                    <th className="px-3.5 py-2.5">Scores</th>
                    <th className="px-3.5 py-2.5">GCS / SpO₂</th>
                    <th className="px-3.5 py-2.5">ABG Panel</th>
                    <th className="px-3.5 py-2.5">Infusions / Vasopressors</th>
                    <th className="px-3.5 py-2.5">I/O Balance</th>
                    <th className="px-3.5 py-2.5">Recorded</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRecords.map((r: any) => {
                    const bal = Number(r.fluidBalanceMl ?? 0);
                    return (
                      <tr key={r.id} className="border-b border-slate-100 dark:border-slate-800/60 align-top hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                        <td className="px-3.5 py-2.5">
                          <div className="font-medium text-slate-900 dark:text-slate-100">{r.patientName}</div>
                          {(r.patientAge !== null || r.patientGender) && (
                            <div className="text-xs text-slate-500">
                              {[r.patientAge !== null ? `${r.patientAge}y` : '', r.patientGender].filter(Boolean).join(' · ')}
                            </div>
                          )}
                          {r.bedLabel && <Badge tone="indigo" className="mt-1 text-[10px] py-0 px-1.5">{r.bedLabel}</Badge>}
                        </td>
                        <td className="px-3.5 py-2.5 space-y-1">
                          <div><Badge tone={sofaTone(r.sofaScore)}>SOFA: {r.sofaScore}</Badge></div>
                          <div><Badge tone={newsTone(r.news2Score)}>NEWS2: {r.news2Score}</Badge></div>
                        </td>
                        <td className="px-3.5 py-2.5 text-xs whitespace-nowrap">
                          <div>GCS: <strong>{r.gcs ?? 14}/15</strong></div>
                          <div>SpO₂: <strong>{r.spo2 ?? 96}%</strong></div>
                        </td>
                        <td className="px-3.5 py-2.5 text-xs font-mono whitespace-nowrap">
                          <div>pH {r.abgPh ?? '7.38'} · Lac {r.abgLactate ?? '1.2'}</div>
                          <div className="text-slate-500">PaO₂ {r.abgPao2 ?? '84'} · PaCO₂ {r.abgPaco2 ?? '39'}</div>
                        </td>
                        <td className="px-3.5 py-2.5 text-xs max-w-[220px]">
                          <div className="font-medium text-slate-800 dark:text-slate-200">{r.infusions ?? 'Maintenance IV NS 75 mL/hr'}</div>
                          {r.notes && <div className="text-slate-500 mt-0.5 break-words">{r.notes}</div>}
                        </td>
                        <td className="px-3.5 py-2.5 text-xs whitespace-nowrap">
                          <div className="inline-flex items-center gap-1 font-medium">
                            <Droplets className="h-3.5 w-3.5 text-blue-500" />
                            <span className={bal > 500 ? 'text-amber-600' : 'text-emerald-600'}>{bal >= 0 ? `+${bal}` : bal} mL</span>
                          </div>
                          <div className="text-[11px] text-slate-500">In {r.fluidInMl ?? 0} / Out {r.fluidOutMl ?? 0}</div>
                        </td>
                        <td className="px-3.5 py-2.5 text-xs whitespace-nowrap text-slate-500">{fmtDateTime(r.recordedAt)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 bg-slate-50 dark:bg-slate-800/50">
                  <th className="px-3.5 py-2.5">Patient</th>
                  <th className="px-3.5 py-2.5">Mode</th>
                  <th className="px-3.5 py-2.5">FiO₂</th>
                  <th className="px-3.5 py-2.5">PEEP</th>
                  <th className="px-3.5 py-2.5">Tidal Volume</th>
                  <th className="px-3.5 py-2.5">Recorded</th>
                </tr>
              </thead>
              <tbody>
                {filteredVents.map((v: any) => {
                  const fio = roundFio2(v.fio2);
                  const pct = Math.round(fio * 100);
                  return (
                    <tr key={v.id} className="border-b border-slate-100 dark:border-slate-800/60">
                      <td className="px-3.5 py-2.5">
                        <div className="font-medium">{v.patientName}</div>
                      </td>
                      <td className="px-3.5 py-2.5"><Badge tone="indigo">{v.mode}</Badge></td>
                      <td className="px-3.5 py-2.5">
                        <Badge tone={pct >= 60 ? 'rose' : pct >= 45 ? 'amber' : 'emerald'}>
                          {fio} ({pct}%)
                        </Badge>
                      </td>
                      <td className="px-3.5 py-2.5 font-mono text-xs">{v.peep} cmH₂O</td>
                      <td className="px-3.5 py-2.5 font-mono text-xs">{v.tidalVolume} mL</td>
                      <td className="px-3.5 py-2.5 text-xs text-slate-500 whitespace-nowrap">{fmtDateTime(v.recordedAt)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* New ICU Assessment Modal with SOFA & NEWS2 Calculators */}
      {recOpen && (
        <QuickModal title="New ICU Assessment & Score Calculator" onClose={() => setRecOpen(false)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); createRecMut.mutate(); }}>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Patient *</label>
              <SearchableSelect
                required
                value={recForm.patientId}
                onChange={(val) => setRecForm({ ...recForm, patientId: val })}
                options={patientOptions}
                placeholder="Select patient..."
                searchPlaceholder="Search patient name..."
              />
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="inline-flex items-center gap-1"><Calculator className="h-3.5 w-3.5 text-emerald-600" /> Auto SOFA Calculator</span>
                <Badge tone={sofaTone(computedSofa)}>Total SOFA: {computedSofa}</Badge>
              </div>
              <div className="grid grid-cols-3 gap-2 text-[11px]">
                {(['resp', 'coag', 'liver', 'cardio', 'cns', 'renal'] as const).map((k) => (
                  <label key={k} className="space-y-0.5 capitalize text-slate-600">
                    <span>{k} (0–4)</span>
                    <Input type="number" min={0} max={4} value={sofaCalc[k]} onChange={(e) => setSofaCalc({ ...sofaCalc, [k]: Number(e.target.value) })} className="py-1 text-xs" />
                  </label>
                ))}
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span>Auto NEWS2 Calculator</span>
                <Badge tone={newsTone(computedNews2)}>Total NEWS2: {computedNews2}</Badge>
              </div>
              <div className="grid grid-cols-4 gap-2 text-[11px]">
                {(['rr', 'spo2', 'o2', 'temp', 'sbp', 'hr', 'avpu'] as const).map((k) => (
                  <label key={k} className="space-y-0.5 uppercase text-slate-600">
                    <span>{k}</span>
                    <Input type="number" min={0} max={3} value={newsCalc[k]} onChange={(e) => setNewsCalc({ ...newsCalc, [k]: Number(e.target.value) })} className="py-1 text-xs" />
                  </label>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-[11px] font-medium text-slate-600">Bed Link</label>
                <Select value={recForm.bedLabel} onChange={(e) => setRecForm({ ...recForm, bedLabel: e.target.value })}>
                  {ICU_BEDS.map((b) => <option key={b} value={b}>{b}</option>)}
                </Select>
              </div>
              <div><label className="text-[11px] font-medium text-slate-600">GCS (/15)</label><Input type="number" min={3} max={15} value={recForm.gcs} onChange={(e) => setRecForm({ ...recForm, gcs: e.target.value })} /></div>
              <div><label className="text-[11px] font-medium text-slate-600">SpO₂ (%)</label><Input type="number" min={50} max={100} value={recForm.spo2} onChange={(e) => setRecForm({ ...recForm, spo2: e.target.value })} /></div>
            </div>

            <div className="grid grid-cols-4 gap-2">
              <div><label className="text-[11px] font-medium text-slate-600">ABG pH</label><Input value={recForm.abgPh} onChange={(e) => setRecForm({ ...recForm, abgPh: e.target.value })} /></div>
              <div><label className="text-[11px] font-medium text-slate-600">PaO₂</label><Input value={recForm.abgPao2} onChange={(e) => setRecForm({ ...recForm, abgPao2: e.target.value })} /></div>
              <div><label className="text-[11px] font-medium text-slate-600">PaCO₂</label><Input value={recForm.abgPaco2} onChange={(e) => setRecForm({ ...recForm, abgPaco2: e.target.value })} /></div>
              <div><label className="text-[11px] font-medium text-slate-600">Lactate</label><Input value={recForm.abgLactate} onChange={(e) => setRecForm({ ...recForm, abgLactate: e.target.value })} /></div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div><label className="text-[11px] font-medium text-slate-600">Fluid In (mL)</label><Input type="number" value={recForm.fluidInMl} onChange={(e) => setRecForm({ ...recForm, fluidInMl: e.target.value })} /></div>
              <div><label className="text-[11px] font-medium text-slate-600">Fluid Out (mL)</label><Input type="number" value={recForm.fluidOutMl} onChange={(e) => setRecForm({ ...recForm, fluidOutMl: e.target.value })} /></div>
            </div>

            <div><label className="text-[11px] font-medium text-slate-600">Vasopressors / Infusions</label><Input value={recForm.infusions} onChange={(e) => setRecForm({ ...recForm, infusions: e.target.value })} /></div>
            <div><label className="text-[11px] font-medium text-slate-600">Clinical Notes</label><textarea rows={2} value={recForm.notes} onChange={(e) => setRecForm({ ...recForm, notes: e.target.value })} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" /></div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setRecOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createRecMut.isPending}>Save Assessment</Button>
            </div>
          </form>
        </QuickModal>
      )}

      {/* Ventilator Modal */}
      {ventOpen && (
        <QuickModal title="New Ventilator Log" onClose={() => setVentOpen(false)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); createVentMut.mutate(); }}>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Patient *</label>
              <SearchableSelect
                required
                value={ventForm.patientId}
                onChange={(val) => setVentForm({ ...ventForm, patientId: val })}
                options={patientOptions}
                placeholder="Select patient..."
                searchPlaceholder="Search patient name..."
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Mode</label>
                <Select value={ventForm.mode} onChange={(e) => setVentForm({ ...ventForm, mode: e.target.value })}>
                  <option value="AC/VC">AC/VC</option>
                  <option value="CPAP">CPAP</option>
                  <option value="PSV">PSV</option>
                  <option value="SIMV">SIMV</option>
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">FiO₂ (0.21–1.0)</label>
                <Input type="number" step="0.05" min={0.21} max={1} value={ventForm.fio2} onChange={(e) => setVentForm({ ...ventForm, fio2: e.target.value })} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="block text-xs font-medium text-slate-600 mb-1">PEEP (cmH₂O)</label><Input type="number" step="0.5" value={ventForm.peep} onChange={(e) => setVentForm({ ...ventForm, peep: e.target.value })} /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Tidal Volume (mL)</label><Input type="number" value={ventForm.tidalVolume} onChange={(e) => setVentForm({ ...ventForm, tidalVolume: e.target.value })} /></div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setVentOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createVentMut.isPending}>Log Ventilator</Button>
            </div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
