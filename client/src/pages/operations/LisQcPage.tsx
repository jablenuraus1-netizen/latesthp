import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, AlertTriangle, Plus, Search, Wrench } from 'lucide-react';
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
import { fmtDateOnly, fmtDateTime, fmtEnum, sortByNameAsc } from '../../lib/utils';

const LIS_ANALYZERS = ['Abbott Architect i2000', 'Beckman AU680', 'Roche Cobas c311', 'Sysmex XN-1000'] as const;
const LIS_ANALYTES = ['ALT', 'Creatinine', 'Glucose', 'Hemoglobin', 'Potassium', 'Troponin I'] as const;
const LIS_UNITS = ['g/dL', 'mg/dL', 'mmol/L', 'ng/mL', 'U/L'] as const;

export function LisQcPage() {
  const qc = useQueryClient();
  const [analyzerFilter, setAnalyzerFilter] = useState('ALL');
  const [levelFilter, setLevelFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const [capaTarget, setCapaTarget] = useState<any | null>(null);
  const [capaText, setCapaText] = useState('');

  const [form, setForm] = useState({
    analyzer: 'Roche Cobas c311',
    analyte: 'Glucose',
    unit: 'mg/dL',
    controlLevel: 'L2',
    controlLot: 'LOT-26B',
    expected: '100',
    sd: '4.0',
    result: '101.2',
  });

  const { data: rows = [], isLoading } = useQuery<any[]>({
    queryKey: ['ops', 'lis-qc'],
    queryFn: () => apiFetch('/ops/lis-qc'),
  });

  const analyzers = useMemo(() => sortByNameAsc(Array.from(new Set(rows.map((r) => r.analyzer))) as string[]), [rows]);
  const analyzerOptions = useMemo(() => sortByNameAsc(Array.from(new Set([...LIS_ANALYZERS, ...rows.map((r) => r.analyzer).filter(Boolean)])) as string[]), [rows]);
  const analyteOptions = useMemo(() => sortByNameAsc(Array.from(new Set([...LIS_ANALYTES, ...rows.map((r) => r.analyte).filter(Boolean)])) as string[]), [rows]);
  const unitOptions = useMemo(() => sortByNameAsc(Array.from(new Set([...LIS_UNITS, ...rows.map((r) => r.unit).filter(Boolean)])) as string[]), [rows]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (analyzerFilter !== 'ALL' && r.analyzer !== analyzerFilter) return false;
      if (levelFilter !== 'ALL' && r.controlLevel !== levelFilter) return false;
      if (!q) return true;
      return [r.analyzer, r.analyte, r.controlLot, r.controlLevel, (r.westgardFlags ?? []).join(' '), r.correctiveAction]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [rows, analyzerFilter, levelFilter, search]);

  const chartAnalyzer = analyzerFilter !== 'ALL' ? analyzerFilter : (analyzers[0] ?? '');
  const chartData = useMemo(() => {
    return [...rows]
      .filter((r) => !chartAnalyzer || r.analyzer === chartAnalyzer)
      .filter((r) => levelFilter === 'ALL' || r.controlLevel === levelFilter)
      .reverse()
      .map((r, idx) => ({
        run: `R${idx + 1} (${fmtDateOnly(r.testedAt).replace(/,\s*\d{4}$/, '')})`,
        z: Number(r.zScore ?? 0),
        result: r.result,
        mean: r.mean,
        flags: (r.westgardFlags ?? []).join(', '),
      }));
  }, [rows, chartAnalyzer, levelFilter]);

  const saveMut = useMutation({
    mutationFn: () => apiFetch('/ops/lis-qc', { method: 'POST', body: JSON.stringify(form) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ops', 'lis-qc'] });
      setOpen(false);
      toast.success('QC sample recorded.');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to save QC run'),
  });

  const capaMut = useMutation({
    mutationFn: () =>
      apiFetch(`/ops/lis-qc/${capaTarget.id}`, { method: 'PATCH', body: JSON.stringify({ correctiveAction: capaText }) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ops', 'lis-qc'] });
      setCapaTarget(null);
      toast.success('Corrective action logged.');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to save corrective action'),
  });

  const oocCount = rows.filter((r) => r.outOfControl).length;
  const warnCount = rows.filter((r) => (r.westgardFlags ?? []).includes('1-2s')).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">LIS Analyzer QC</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Levey-Jennings QC control charts (Mean, ±1SD, ±2SD, ±3SD), Westgard rules (1-2s, 1-3s, 2-2s), calibration status, and corrective action log.
          </p>
        </div>
        <Button onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" /> Log QC Run
        </Button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-4"><p className="text-xs font-medium text-slate-500">Total QC Runs</p><p className="text-2xl font-bold mt-1">{rows.length}</p></Card>
        <Card className="p-4"><p className="text-xs font-medium text-emerald-600">In Control (Pass)</p><p className="text-2xl font-bold text-emerald-600 mt-1">{rows.length - oocCount}</p></Card>
        <Card className="p-4"><p className="text-xs font-medium text-rose-600">Out of Control</p><p className="text-2xl font-bold text-rose-600 mt-1">{oocCount}</p><p className="text-[11px] text-slate-500">1-3s / 2-2s violations</p></Card>
        <Card className="p-4"><p className="text-xs font-medium text-amber-600">Warning (1-2s)</p><p className="text-2xl font-bold text-amber-600 mt-1">{warnCount}</p></Card>
      </div>

      {/* Filters */}
      <Card className="p-3 flex flex-wrap gap-2.5">
        <Select value={analyzerFilter} onChange={(e) => setAnalyzerFilter(e.target.value)} className="w-56">
          <option value="ALL">All Analyzers ({analyzers.length})</option>
          {analyzers.map((a) => <option key={a} value={a}>{a}</option>)}
        </Select>
        <Select value={levelFilter} onChange={(e) => setLevelFilter(e.target.value)} className="w-40">
          <option value="ALL">All Levels</option>
          <option value="L1">Level 1 (Low)</option>
          <option value="L2">Level 2 (Normal)</option>
          <option value="L3">Level 3 (High)</option>
        </Select>
        <div className="relative flex-1 min-w-[180px] max-w-xs">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search lot, analyte, flag..." className="pl-9" />
        </div>
      </Card>

      {/* Levey-Jennings Chart */}
      {chartData.length > 0 && (
        <Card className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-emerald-600" />
              <h2 className="text-sm font-semibold">Levey-Jennings Control Chart (SDI / Z-Score) — {chartAnalyzer || 'All'}</h2>
            </div>
            <div className="flex gap-2 text-[11px] font-mono">
              <span className="text-emerald-600">— Mean</span>
              <span className="text-blue-500">-- ±1SD</span>
              <span className="text-amber-500">-- ±2SD</span>
              <span className="text-rose-600">-- ±3SD</span>
            </div>
          </div>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 10, right: 20, left: -12, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="run" tick={{ fontSize: 10 }} />
                <YAxis domain={[-4, 4]} ticks={[-3, -2, -1, 0, 1, 2, 3]} tick={{ fontSize: 11 }} />
                <Tooltip />
                <ReferenceLine y={0} stroke="#059669" strokeWidth={1.5} />
                <ReferenceLine y={1} stroke="#3b82f6" strokeDasharray="3 3" />
                <ReferenceLine y={-1} stroke="#3b82f6" strokeDasharray="3 3" />
                <ReferenceLine y={2} stroke="#d97706" strokeDasharray="4 4" />
                <ReferenceLine y={-2} stroke="#d97706" strokeDasharray="4 4" />
                <ReferenceLine y={3} stroke="#e11d48" strokeDasharray="4 4" />
                <ReferenceLine y={-3} stroke="#e11d48" strokeDasharray="4 4" />
                <Line
                  type="monotone"
                  dataKey="z"
                  name="Z-Score (SD)"
                  stroke="#0f766e"
                  strokeWidth={2}
                  dot={(props: any) => {
                    const { cx, cy, payload } = props;
                    const color = Math.abs(payload.z) > 3 ? '#e11d48' : Math.abs(payload.z) > 2 ? '#d97706' : '#059669';
                    return <circle key={`dot-${cx}-${cy}`} cx={cx} cy={cy} r={4.5} fill={color} stroke="#fff" strokeWidth={1.5} />;
                  }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
      )}

      {/* Table */}
      <Card className="overflow-x-auto">
        {isLoading ? (
          <p className="p-6 text-sm text-slate-500">Loading QC samples...</p>
        ) : (
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 bg-slate-50 dark:bg-slate-800/50">
                <th className="px-3.5 py-2.5">Analyzer / Analyte</th>
                <th className="px-3.5 py-2.5">Lot # / Level</th>
                <th className="px-3.5 py-2.5">Result / Mean / SD</th>
                <th className="px-3.5 py-2.5">Westgard Status</th>
                <th className="px-3.5 py-2.5">Calibration</th>
                <th className="px-3.5 py-2.5">Corrective Action</th>
                <th className="px-3.5 py-2.5">Tested At</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r: any) => (
                <tr key={r.id} className={`border-b border-slate-100 dark:border-slate-800/60 align-top ${r.outOfControl ? 'bg-rose-50/30 dark:bg-rose-950/10' : ''}`}>
                  <td className="px-3.5 py-3">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">{r.analyzer}</div>
                    <div className="text-xs text-slate-500">{r.analyte} ({r.unit})</div>
                  </td>
                  <td className="px-3.5 py-3 font-mono text-xs whitespace-nowrap">
                    <div>{r.controlLot}</div>
                    <Badge tone="neutral" className="mt-1">{r.controlLevel}</Badge>
                  </td>
                  <td className="px-3.5 py-3 font-mono text-xs whitespace-nowrap">
                    <div className="font-semibold">{r.result} <span className="text-slate-400">/ {r.mean} ± {r.sd}</span></div>
                    <div className={Math.abs(r.zScore) > 2 ? 'text-rose-600 font-bold' : 'text-emerald-700'}>
                      Z = {r.zScore > 0 ? `+${r.zScore}` : r.zScore} SD
                    </div>
                  </td>
                  <td className="px-3.5 py-3 space-y-1 whitespace-nowrap">
                    {r.outOfControl ? (
                      <Badge tone="rose"><AlertTriangle className="h-3 w-3 mr-1" /> Out of Control</Badge>
                    ) : (r.westgardFlags ?? []).includes('1-2s') ? (
                      <Badge tone="amber">Warning</Badge>
                    ) : (
                      <Badge tone="emerald">In Control</Badge>
                    )}
                    <div className="flex gap-1">
                      {(r.westgardFlags ?? []).map((f: string) => (
                        <span key={f} className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300">{f}</span>
                      ))}
                    </div>
                  </td>
                  <td className="px-3.5 py-3 text-xs whitespace-nowrap">
                    <Badge tone={r.calibrationStatus === 'VALID' ? 'emerald' : r.calibrationStatus === 'DUE_SOON' ? 'amber' : 'rose'}>
                      {fmtEnum(r.calibrationStatus)}
                    </Badge>
                    <div className="text-[11px] text-slate-500 mt-0.5">Due: {fmtDateOnly(r.calibrationDue)}</div>
                  </td>
                  <td className="px-3.5 py-3 text-xs max-w-[200px]">
                    {r.correctiveAction ? (
                      <div className="text-slate-700 dark:text-slate-300">
                        {r.correctiveAction}
                        {r.correctedBy && <div className="text-[10px] text-slate-500">By {r.correctedBy.split('@')[0]}</div>}
                      </div>
                    ) : r.outOfControl ? (
                      <Button variant="secondary" className="px-2 py-1 text-xs" onClick={() => { setCapaTarget(r); setCapaText(''); }}>
                        <Wrench className="h-3 w-3" /> Log CAPA
                      </Button>
                    ) : (
                      <span className="text-slate-400">None needed</span>
                    )}
                  </td>
                  <td className="px-3.5 py-3 text-xs text-slate-500 whitespace-nowrap">{fmtDateTime(r.testedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      {/* Log QC Sample Modal */}
      {open && (
        <QuickModal title="Log QC Control Run" onClose={() => setOpen(false)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); saveMut.mutate(); }}>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Analyzer *</label>
                <Select value={form.analyzer} onChange={(e) => setForm({ ...form, analyzer: e.target.value })}>
                  {analyzerOptions.map((a) => <option key={a} value={a}>{a}</option>)}
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Analyte</label>
                <Select value={form.analyte} onChange={(e) => setForm({ ...form, analyte: e.target.value })}>
                  {analyteOptions.map((a) => <option key={a} value={a}>{a}</option>)}
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Control Lot *</label><Input required value={form.controlLot} onChange={(e) => setForm({ ...form, controlLot: e.target.value })} /></div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Level</label>
                <Select value={form.controlLevel} onChange={(e) => setForm({ ...form, controlLevel: e.target.value })}>
                  <option value="L1">L1 (Low)</option><option value="L2">L2 (Normal)</option><option value="L3">L3 (High)</option>
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Unit</label>
                <Select value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })}>
                  {unitOptions.map((u) => <option key={u} value={u}>{u}</option>)}
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Target Mean</label><Input type="number" step="0.01" required value={form.expected} onChange={(e) => setForm({ ...form, expected: e.target.value })} /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">SD</label><Input type="number" step="0.01" required value={form.sd} onChange={(e) => setForm({ ...form, sd: e.target.value })} /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Measured Result</label><Input type="number" step="0.01" required value={form.result} onChange={(e) => setForm({ ...form, result: e.target.value })} /></div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={saveMut.isPending}>Save QC Run</Button>
            </div>
          </form>
        </QuickModal>
      )}

      {/* Corrective Action Modal */}
      {capaTarget && (
        <QuickModal title={`Corrective Action · ${capaTarget.analyzer}`} onClose={() => setCapaTarget(null)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); capaMut.mutate(); }}>
            <p className="text-xs text-slate-600">
              Lot <strong>{capaTarget.controlLot}</strong> ({capaTarget.analyte}) flagged <strong>{(capaTarget.westgardFlags ?? []).join(', ') || 'OOC'}</strong> (Z = {capaTarget.zScore} SD).
            </p>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Corrective Action Taken *</label><Input required value={capaText} onChange={(e) => setCapaText(e.target.value)} placeholder="e.g. Recalibrated reagent pack, repeated QC within ±1SD" /></div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setCapaTarget(null)}>Cancel</Button>
              <Button type="submit" disabled={capaMut.isPending}>Log Corrective Action</Button>
            </div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
