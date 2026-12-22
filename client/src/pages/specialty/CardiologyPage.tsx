import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, FileText, HeartPulse, Plus, Search } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal } from '../../components/ui/QuickModal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { fmtDateTime, sortByNameAsc } from '../../lib/utils';

const STUDY_TONE: Record<string, 'blue' | 'emerald' | 'teal' | 'indigo' | 'amber'> = {
  ECG: 'blue',
  ECHO: 'emerald',
  STRESS: 'amber',
  HOLTER: 'indigo',
  CATH: 'teal',
};

function renderStructuredSummary(studyType: string, s: Record<string, any> | undefined) {
  if (!s || Object.keys(s).length === 0) return <span className="text-slate-400">No structured metrics logged.</span>;
  switch (studyType) {
    case 'ECG':
      return (
        <div className="space-y-0.5 font-mono text-[11px]">
          <div><strong>Rhythm:</strong> {s.rhythm || 'NSR'} · HR {s.hrBpm || '—'} bpm</div>
          <div>PR {s.prMs || '—'}ms · QRS {s.qrsMs || '—'}ms · QTc {s.qtcMs || '—'}ms</div>
          <div><strong>ST/T:</strong> {s.stChanges || 'No acute ST changes'}</div>
        </div>
      );
    case 'ECHO':
      return (
        <div className="space-y-0.5 font-mono text-[11px]">
          <div><strong>LVEF:</strong> {s.lvefPct ?? '—'}% · RV: {s.rvFunction || 'Normal'}</div>
          <div><strong>Valves:</strong> {s.valveFindings || 'No significant regurgitation'}</div>
          <div><strong>Wall Motion:</strong> {s.wallMotion || 'Normal'}</div>
        </div>
      );
    case 'STRESS':
      return (
        <div className="space-y-0.5 font-mono text-[11px]">
          <div><strong>METs:</strong> {s.mets ?? '—'} · Peak HR {s.peakHrBpm ?? '—'} bpm ({s.targetHrPct ?? '—'}%)</div>
          <div><strong>Protocol:</strong> {s.protocol || 'Bruce'} · {s.durationMin ?? '—'} min</div>
          <div><strong>Ischemia:</strong> {s.ischemiaNotes || 'Negative'}</div>
        </div>
      );
    case 'HOLTER':
      return (
        <div className="space-y-0.5 font-mono text-[11px]">
          <div><strong>Duration:</strong> {s.monitorHours ?? 24}h · HR {s.minHr ?? '—'}–{s.maxHr ?? '—'} bpm</div>
          <div><strong>AF Burden:</strong> {s.afBurdenPct ?? 0}% · <strong>PVC:</strong> {s.pvcBurdenPct ?? 0}%</div>
          <div><strong>Pauses:</strong> {s.pauses || 'None >2s'}</div>
        </div>
      );
    case 'CATH':
      return (
        <div className="space-y-0.5 font-mono text-[11px]">
          <div><strong>Access:</strong> {s.accessSite || 'Right Radial'} · TIMI {s.timiFlow || '3'}</div>
          <div><strong>Stenosis:</strong> {s.stenosisSummary || 'Non-obstructive'}</div>
          <div><strong>PCI:</strong> {s.pciPerformed ? s.stentDetails || 'Yes' : 'Not performed'}</div>
        </div>
      );
    default:
      return null;
  }
}

export function CardiologyPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [open, setOpen] = useState(false);

  const [form, setForm] = useState({
    patientId: '',
    studyType: 'ECG',
    cardiologistId: '',
    performedAt: new Date().toISOString().slice(0, 16),
    findings: 'Normal sinus rhythm; normal axis; no acute ischemic ST-T changes.',
    criticalResult: false,
    criticalReason: '',
    reportFile: '',
    waveformFile: '',
    // ECG
    hrBpm: '74', prMs: '158', qrsMs: '88', qtcMs: '412', rhythm: 'Normal Sinus Rhythm', stChanges: 'None',
    // ECHO
    lvefPct: '60', rvFunction: 'Normal', valveFindings: 'Trace TR', wallMotion: 'No RWMA',
    // STRESS
    protocol: 'Bruce', mets: '10.2', peakHrBpm: '162', targetHrPct: '92', durationMin: '9', ischemiaNotes: 'Negative for ischemia',
    // HOLTER
    monitorHours: '24', afBurdenPct: '0', pvcBurdenPct: '0.4', minHr: '54', maxHr: '128', pauses: 'None',
    // CATH
    accessSite: 'Right Radial', stenosisSummary: 'Mild 30% mid-LAD', pciPerformed: false, stentDetails: '', timiFlow: '3',
  });

  const { data: rows = [], isLoading } = useQuery<any[]>({
    queryKey: ['specialty', 'cardiology'],
    queryFn: () => apiFetch('/specialty/cardiology'),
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

  const cardiologistOptions = useMemo(
    () =>
      sortByNameAsc(
        staff.map((e: any) => ({
          value: e.id,
          label: `${e.firstName} ${e.lastName}`,
          sublabel: e.designation || e.department?.name || 'Cardiology Staff',
        })),
        (x) => x.label,
      ),
    [staff],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (typeFilter === 'CRITICAL' && !r.criticalResult) return false;
      if (['ECG', 'ECHO', 'STRESS', 'HOLTER', 'CATH'].includes(typeFilter) && r.studyType !== typeFilter) return false;
      if (!q) return true;
      return [r.patientName, r.patientCode, r.studyType, r.findings, r.cardiologistName, r.criticalReason]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [rows, search, typeFilter]);

  const buildStructured = () => {
    switch (form.studyType) {
      case 'ECG':
        return { hrBpm: form.hrBpm, prMs: form.prMs, qrsMs: form.qrsMs, qtcMs: form.qtcMs, rhythm: form.rhythm, stChanges: form.stChanges };
      case 'ECHO':
        return { lvefPct: Number(form.lvefPct), rvFunction: form.rvFunction, valveFindings: form.valveFindings, wallMotion: form.wallMotion };
      case 'STRESS':
        return { protocol: form.protocol, mets: Number(form.mets), peakHrBpm: Number(form.peakHrBpm), targetHrPct: Number(form.targetHrPct), durationMin: Number(form.durationMin), ischemiaNotes: form.ischemiaNotes };
      case 'HOLTER':
        return { monitorHours: Number(form.monitorHours), afBurdenPct: Number(form.afBurdenPct), pvcBurdenPct: Number(form.pvcBurdenPct), minHr: Number(form.minHr), maxHr: Number(form.maxHr), pauses: form.pauses };
      case 'CATH':
        return { accessSite: form.accessSite, stenosisSummary: form.stenosisSummary, pciPerformed: form.pciPerformed, stentDetails: form.stentDetails, timiFlow: form.timiFlow };
      default:
        return {};
    }
  };

  const saveMut = useMutation({
    mutationFn: () =>
      apiFetch('/specialty/cardiology', {
        method: 'POST',
        body: JSON.stringify({
          patientId: form.patientId,
          studyType: form.studyType,
          cardiologistId: form.cardiologistId,
          performedAt: form.performedAt,
          findings: form.findings,
          criticalResult: form.criticalResult,
          criticalReason: form.criticalReason,
          reportFile: form.reportFile,
          waveformFile: form.waveformFile,
          structured: buildStructured(),
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['specialty', 'cardiology'] });
      setOpen(false);
      toast.success('Cardiology study recorded.');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to save study'),
  });

  const ackMut = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/specialty/cardiology/${id}`, { method: 'PATCH', body: JSON.stringify({ acknowledgeCritical: true }) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['specialty', 'cardiology'] });
      toast.success('Critical result acknowledged.');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to acknowledge'),
  });

  const critCount = rows.filter((r) => r.criticalResult).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Cardiology Diagnostics</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Structured ECG, Echo, Stress Test, Holter &amp; Cath Lab parameters with cardiologist attribution, PDF/waveform attachments, and critical-result alerts.
          </p>
        </div>
        <Button onClick={() => { setForm({ ...form, patientId: patients[0]?.id ?? '', cardiologistId: staff[0]?.id ?? '' }); setOpen(true); }}>
          <Plus className="h-4 w-4" /> New Cardiology Study
        </Button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-4"><p className="text-xs font-medium text-slate-500">Total Studies</p><p className="text-2xl font-bold mt-1">{rows.length}</p></Card>
        <Card className="p-4"><p className="text-xs font-medium text-rose-600">Critical Result Alerts</p><p className="text-2xl font-bold text-rose-600 mt-1">{critCount}</p></Card>
        <Card className="p-4"><p className="text-xs font-medium text-emerald-600">Reports Attached</p><p className="text-2xl font-bold text-emerald-600 mt-1">{rows.filter((r) => r.reportFile || r.waveformFile).length}</p></Card>
        <Card className="p-4"><p className="text-xs font-medium text-blue-600">Modalities Logged</p><p className="text-2xl font-bold text-blue-600 mt-1">{new Set(rows.map((r) => r.studyType)).size}</p></Card>
      </div>

      {/* Filters */}
      <Card className="p-3 flex flex-wrap gap-2.5">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search patient, study type, findings, doctor..." className="pl-9" />
        </div>
        <Select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="w-48">
          <option value="ALL">All Studies</option>
          <option value="CATH">Cath Lab</option>
          <option value="CRITICAL">Critical Alerts Only</option>
          <option value="ECG">ECG</option>
          <option value="ECHO">Echocardiogram</option>
          <option value="HOLTER">Holter Monitor</option>
          <option value="STRESS">Stress Test</option>
        </Select>
      </Card>

      {/* Table */}
      <Card className="overflow-x-auto">
        {isLoading ? (
          <p className="p-6 text-sm text-slate-500">Loading cardiology studies...</p>
        ) : (
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 bg-slate-50 dark:bg-slate-800/50">
                <th className="px-3.5 py-2.5">Patient / Date</th>
                <th className="px-3.5 py-2.5">Study &amp; Cardiologist</th>
                <th className="px-3.5 py-2.5">Structured Parameters</th>
                <th className="px-3.5 py-2.5">Clinical Findings</th>
                <th className="px-3.5 py-2.5">Attachments / Alerts</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r: any) => (
                <tr key={r.id} className={`border-b border-slate-100 dark:border-slate-800/60 align-top ${r.criticalResult ? 'bg-rose-50/30 dark:bg-rose-950/10' : ''}`}>
                  <td className="px-3.5 py-3">
                    <div className="font-medium">{r.patientName}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5 whitespace-nowrap">{fmtDateTime(r.performedAt)}</div>
                  </td>
                  <td className="px-3.5 py-3 space-y-1 whitespace-nowrap">
                    <Badge tone={STUDY_TONE[r.studyType] ?? 'blue'}>
                      <HeartPulse className="h-3 w-3 mr-1" /> {r.studyType}
                    </Badge>
                    <div className="text-xs text-slate-600 dark:text-slate-300">{r.cardiologistName}</div>
                  </td>
                  <td className="px-3.5 py-3 min-w-[220px]">
                    {renderStructuredSummary(r.studyType, r.structured)}
                  </td>
                  <td className="px-3.5 py-3 text-xs max-w-[260px] text-slate-800 dark:text-slate-200 whitespace-normal break-words">
                    {r.findings || 'Pending interpretation.'}
                  </td>
                  <td className="px-3.5 py-3 text-xs space-y-1.5 whitespace-nowrap">
                    {r.criticalResult && (
                      <div className="space-y-1">
                        <Badge tone="rose"><AlertTriangle className="h-3 w-3 mr-1" /> Critical Result</Badge>
                        {r.criticalReason && <div className="text-[11px] text-rose-700 dark:text-rose-400 whitespace-normal max-w-[180px]">{r.criticalReason}</div>}
                        {r.criticalAckBy ? (
                          <div className="text-[10px] text-emerald-700 inline-flex items-center gap-1"><CheckCircle2 className="h-3 w-3" /> Ack by {r.criticalAckBy.split('@')[0]}</div>
                        ) : (
                          <Button variant="secondary" className="px-2 py-0.5 text-[11px]" onClick={() => ackMut.mutate(r.id)}>Acknowledge</Button>
                        )}
                      </div>
                    )}
                    {r.reportFile && (
                      <div className="flex items-center gap-1 text-blue-600"><FileText className="h-3 w-3" /> {r.reportFile}</div>
                    )}
                    {r.waveformFile && (
                      <div className="flex items-center gap-1 text-indigo-600"><HeartPulse className="h-3 w-3" /> {r.waveformFile}</div>
                    )}
                    {!r.criticalResult && !r.reportFile && !r.waveformFile && (
                      <span className="text-slate-400">Routine · No attachment</span>
                    )}
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr><td colSpan={5} className="px-4 py-8 text-center text-sm text-slate-500">No cardiology studies found.</td></tr>
              )}
            </tbody>
          </table>
        )}
      </Card>

      {/* New Study Modal */}
      {open && (
        <QuickModal title="New Cardiology Diagnostic Study" onClose={() => setOpen(false)}>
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
                <label className="block text-xs font-medium text-slate-600 mb-1">Cardiologist</label>
                <SearchableSelect
                  value={form.cardiologistId}
                  onChange={(val) => setForm({ ...form, cardiologistId: val })}
                  options={cardiologistOptions}
                  placeholder="Select doctor..."
                  searchPlaceholder="Search doctor name..."
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Study Type</label>
                <Select value={form.studyType} onChange={(e) => setForm({ ...form, studyType: e.target.value })}>
                  <option value="CATH">Cardiac Cath Lab</option>
                  <option value="ECG">ECG (12-Lead)</option>
                  <option value="ECHO">Echocardiogram</option>
                  <option value="HOLTER">Holter Monitor</option>
                  <option value="STRESS">Stress Test (TMT)</option>
                </Select>
              </div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Performed At</label><Input type="datetime-local" value={form.performedAt} onChange={(e) => setForm({ ...form, performedAt: e.target.value })} /></div>
            </div>

            {/* Dynamic Structured Parameters */}
            <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/40 p-3 space-y-2">
              <div className="text-xs font-semibold">{form.studyType} Structured Parameters</div>
              {form.studyType === 'ECG' && (
                <div className="grid grid-cols-3 gap-2">
                  <div><label className="block text-[11px] text-slate-500">HR (bpm)</label><Input value={form.hrBpm} onChange={(e) => setForm({ ...form, hrBpm: e.target.value })} /></div>
                  <div><label className="block text-[11px] text-slate-500">PR (ms)</label><Input value={form.prMs} onChange={(e) => setForm({ ...form, prMs: e.target.value })} /></div>
                  <div><label className="block text-[11px] text-slate-500">QRS (ms)</label><Input value={form.qrsMs} onChange={(e) => setForm({ ...form, qrsMs: e.target.value })} /></div>
                  <div><label className="block text-[11px] text-slate-500">QTc (ms)</label><Input value={form.qtcMs} onChange={(e) => setForm({ ...form, qtcMs: e.target.value })} /></div>
                  <div><label className="block text-[11px] text-slate-500">Rhythm</label><Input value={form.rhythm} onChange={(e) => setForm({ ...form, rhythm: e.target.value })} /></div>
                  <div><label className="block text-[11px] text-slate-500">ST Changes</label><Input value={form.stChanges} onChange={(e) => setForm({ ...form, stChanges: e.target.value })} /></div>
                </div>
              )}
              {form.studyType === 'ECHO' && (
                <div className="grid grid-cols-2 gap-2">
                  <div><label className="block text-[11px] text-slate-500">LVEF (%)</label><Input type="number" value={form.lvefPct} onChange={(e) => setForm({ ...form, lvefPct: e.target.value })} /></div>
                  <div><label className="block text-[11px] text-slate-500">RV Function</label><Input value={form.rvFunction} onChange={(e) => setForm({ ...form, rvFunction: e.target.value })} /></div>
                  <div><label className="block text-[11px] text-slate-500">Valve Findings</label><Input value={form.valveFindings} onChange={(e) => setForm({ ...form, valveFindings: e.target.value })} /></div>
                  <div><label className="block text-[11px] text-slate-500">Wall Motion</label><Input value={form.wallMotion} onChange={(e) => setForm({ ...form, wallMotion: e.target.value })} /></div>
                </div>
              )}
              {form.studyType === 'STRESS' && (
                <div className="grid grid-cols-3 gap-2">
                  <div><label className="block text-[11px] text-slate-500">METs</label><Input type="number" step="0.1" value={form.mets} onChange={(e) => setForm({ ...form, mets: e.target.value })} /></div>
                  <div><label className="block text-[11px] text-slate-500">Peak HR</label><Input type="number" value={form.peakHrBpm} onChange={(e) => setForm({ ...form, peakHrBpm: e.target.value })} /></div>
                  <div><label className="block text-[11px] text-slate-500">% Max HR</label><Input type="number" value={form.targetHrPct} onChange={(e) => setForm({ ...form, targetHrPct: e.target.value })} /></div>
                  <div className="col-span-3"><label className="block text-[11px] text-slate-500">Ischemia Notes</label><Input value={form.ischemiaNotes} onChange={(e) => setForm({ ...form, ischemiaNotes: e.target.value })} /></div>
                </div>
              )}
              {form.studyType === 'HOLTER' && (
                <div className="grid grid-cols-3 gap-2">
                  <div><label className="block text-[11px] text-slate-500">AF Burden %</label><Input type="number" step="0.1" value={form.afBurdenPct} onChange={(e) => setForm({ ...form, afBurdenPct: e.target.value })} /></div>
                  <div><label className="block text-[11px] text-slate-500">PVC Burden %</label><Input type="number" step="0.1" value={form.pvcBurdenPct} onChange={(e) => setForm({ ...form, pvcBurdenPct: e.target.value })} /></div>
                  <div><label className="block text-[11px] text-slate-500">Pauses</label><Input value={form.pauses} onChange={(e) => setForm({ ...form, pauses: e.target.value })} /></div>
                </div>
              )}
              {form.studyType === 'CATH' && (
                <div className="grid grid-cols-2 gap-2">
                  <div><label className="block text-[11px] text-slate-500">Access Site</label><Input value={form.accessSite} onChange={(e) => setForm({ ...form, accessSite: e.target.value })} /></div>
                  <div><label className="block text-[11px] text-slate-500">TIMI Flow</label><Input value={form.timiFlow} onChange={(e) => setForm({ ...form, timiFlow: e.target.value })} /></div>
                  <div className="col-span-2"><label className="block text-[11px] text-slate-500">Stenosis Summary</label><Input value={form.stenosisSummary} onChange={(e) => setForm({ ...form, stenosisSummary: e.target.value })} /></div>
                  <label className="flex items-center gap-2 text-xs">
                    <input type="checkbox" checked={form.pciPerformed} onChange={(e) => setForm({ ...form, pciPerformed: e.target.checked })} />
                    PCI Performed
                  </label>
                  <Input placeholder="Stent details" value={form.stentDetails} onChange={(e) => setForm({ ...form, stentDetails: e.target.value })} />
                </div>
              )}
            </div>

            <div><label className="block text-xs font-medium text-slate-600 mb-1">Findings / Interpretation</label><Input value={form.findings} onChange={(e) => setForm({ ...form, findings: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Report PDF Upload</label>
                <Input type="file" accept=".pdf" onChange={(e) => setForm({ ...form, reportFile: e.target.files?.[0]?.name || form.reportFile })} />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Waveform File</label>
                <Input type="file" accept=".xml,.csv,.ecg,.dcm,.png,.jpg" onChange={(e) => setForm({ ...form, waveformFile: e.target.files?.[0]?.name || form.waveformFile })} />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs font-medium text-rose-700">
              <input type="checkbox" checked={form.criticalResult} onChange={(e) => setForm({ ...form, criticalResult: e.target.checked })} />
              Flag as Critical Result Alert
            </label>
            {form.criticalResult && (
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Critical Reason</label><Input value={form.criticalReason} onChange={(e) => setForm({ ...form, criticalReason: e.target.value })} placeholder="e.g. Anterior ST elevation, LVEF < 30%" /></div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={saveMut.isPending}>Save Study</Button>
            </div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
