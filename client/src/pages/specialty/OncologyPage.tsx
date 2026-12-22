import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, FileCheck2, Plus, Search, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal } from '../../components/ui/QuickModal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { fmtDateOnly, fmtDateTime, fmtEnum, sortByNameAsc } from '../../lib/utils';

const CHEMO_REGIMENS = ['AC-T', 'CHOP', 'FOLFOX-6', 'Gemcitabine + Cisplatin', 'Paclitaxel + Carboplatin', 'R-CHOP'] as const;
const INFUSION_CHAIRS = ['Chair A-01', 'Chair A-02', 'Chair A-03', 'Chair A-04', 'Chair A-05', 'Chair A-06', 'Chair B-01', 'Chair B-02', 'Chair B-03', 'Chair B-04'] as const;

const CTCAE_TONE: Record<number, 'emerald' | 'blue' | 'amber' | 'orange' | 'rose'> = {
  0: 'emerald',
  1: 'blue',
  2: 'amber',
  3: 'orange',
  4: 'rose',
};

const CTCAE_LABEL: Record<number, string> = {
  0: 'Grade 0 · None',
  1: 'Grade 1 · Mild',
  2: 'Grade 2 · Moderate',
  3: 'Grade 3 · Severe',
  4: 'Grade 4 · Life-Threatening',
};

const STATUS_TONE: Record<string, 'emerald' | 'blue' | 'amber' | 'rose' | 'neutral'> = {
  ACTIVE: 'blue',
  COMPLETED: 'emerald',
  ON_HOLD: 'amber',
  DISCONTINUED: 'rose',
};

export function OncologyPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<any | null>(null);
  const [editGrade, setEditGrade] = useState('0');
  const [editTox, setEditTox] = useState('');

  const [form, setForm] = useState({
    patientId: '',
    diagnosis: 'Colorectal Adenocarcinoma',
    tnmStage: 'Stage IIIB (T3N1M0)',
    regimen: 'FOLFOX-6',
    cycle: '1',
    totalCycles: '6',
    heightCm: '168',
    weightKg: '68',
    doseMgPerM2: '85',
    anc: '2.4',
    platelets: '195',
    alt: '28',
    bilirubin: '0.8',
    cycleDate: new Date().toISOString().slice(0, 10),
    nextCycleDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
    infusionChair: 'Chair A-01',
    ctcaeGrade: '0',
    toxicity: 'None',
    status: 'ACTIVE',
  });

  const { data: rows = [], isLoading } = useQuery<any[]>({
    queryKey: ['specialty', 'oncology'],
    queryFn: () => apiFetch('/specialty/oncology'),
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

  const bsaPreview = useMemo(() => {
    const h = Number(form.heightCm || 0);
    const w = Number(form.weightKg || 0);
    if (h <= 0 || w <= 0) return 0;
    return Math.round(Math.sqrt((h * w) / 3600) * 100) / 100;
  }, [form.heightCm, form.weightKg]);

  const dosePreview = Math.round(bsaPreview * Number(form.doseMgPerM2 || 0));

  const labGatePreview = useMemo(() => {
    const anc = Number(form.anc || 0);
    const plt = Number(form.platelets || 0);
    const alt = Number(form.alt || 0);
    const bili = Number(form.bilirubin || 0);
    return {
      ancOk: anc >= 1.5,
      pltOk: plt >= 100,
      altOk: alt <= 120,
      biliOk: bili <= 1.5,
      allOk: anc >= 1.5 && plt >= 100 && alt <= 120 && bili <= 1.5,
    };
  }, [form.anc, form.platelets, form.alt, form.bilirubin]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (!q) return true;
      return [r.patientName, r.patientCode, r.diagnosis, r.tnmStage, r.regimen, r.infusionChair, r.toxicity]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [rows, search, statusFilter]);

  const saveMut = useMutation({
    mutationFn: () => apiFetch('/specialty/oncology', { method: 'POST', body: JSON.stringify(form) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['specialty', 'oncology'] });
      setOpen(false);
      toast.success('Chemotherapy protocol created.');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to save protocol'),
  });

  const patchMut = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Record<string, unknown> }) =>
      apiFetch(`/specialty/oncology/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
    onSuccess: (_res, vars) => {
      qc.invalidateQueries({ queryKey: ['specialty', 'oncology'] });
      if (vars.payload.pharmacySignOff) {
        toast.success('Pharmacy sign-off recorded.');
      } else {
        toast.success('Protocol updated.');
        setSelected(null);
      }
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to update protocol'),
  });

  const clearedCount = rows.filter((r) => r.labCleared).length;
  const signedCount = rows.filter((r) => r.pharmacySignedBy).length;
  const holdCount = rows.filter((r) => !r.labCleared || r.status === 'ON_HOLD' || Number(r.ctcaeGrade ?? 0) >= 3).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Oncology / Chemotherapy</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            TNM staging, Mosteller BSA dosing, pre-chemo lab clearance gates, cycle progress, CTCAE toxicity grading, and pharmacy sign-off.
          </p>
        </div>
        <Button onClick={() => { setForm({ ...form, patientId: patients[0]?.id ?? '' }); setOpen(true); }}>
          <Plus className="h-4 w-4" /> New Chemo Protocol
        </Button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-4"><p className="text-xs font-medium text-slate-500">Active Protocols</p><p className="text-2xl font-bold mt-1">{rows.length}</p></Card>
        <Card className="p-4"><p className="text-xs font-medium text-emerald-600">Lab Cleared</p><p className="text-2xl font-bold text-emerald-600 mt-1">{clearedCount}</p><p className="text-[11px] text-slate-500">ANC ≥1.5 · Plt ≥100</p></Card>
        <Card className="p-4"><p className="text-xs font-medium text-rose-600">Needs Hold / Review</p><p className="text-2xl font-bold text-rose-600 mt-1">{holdCount}</p><p className="text-[11px] text-slate-500">Failed gate or CTCAE ≥3</p></Card>
        <Card className="p-4"><p className="text-xs font-medium text-blue-600">Pharmacy Signed Off</p><p className="text-2xl font-bold text-blue-600 mt-1">{signedCount}</p><p className="text-[11px] text-slate-500">Verified dose &amp; diluent</p></Card>
      </div>

      {/* Filters */}
      <Card className="p-3 flex flex-wrap gap-2.5">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search patient, diagnosis, regimen, chair..." className="pl-9" />
        </div>
        <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-44">
          <option value="ALL">All Statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="COMPLETED">Completed</option>
          <option value="DISCONTINUED">Discontinued</option>
          <option value="ON_HOLD">On Hold</option>
        </Select>
      </Card>

      <Card className="overflow-x-auto">
        {isLoading ? (
          <p className="p-6 text-sm text-slate-500">Loading chemotherapy protocols...</p>
        ) : (
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[10px] uppercase text-slate-500 bg-slate-50 dark:bg-slate-800/50">
                <th className="px-2 py-2">Patient</th>
                <th className="px-2 py-2">Diagnosis / Stage</th>
                <th className="px-2 py-2">Regimen &amp; BSA</th>
                <th className="px-2 py-2">Cycle</th>
                <th className="px-2 py-2">Lab Gates</th>
                <th className="px-2 py-2">CTCAE</th>
                <th className="px-2 py-2">Status</th>
                <th className="px-2 py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r: any) => {
                const cycle = Number(r.cycle ?? 1);
                const total = Math.max(1, Number(r.totalCycles ?? 6));
                const pct = Math.min(100, Math.round((cycle / total) * 100));
                const grade = Number(r.ctcaeGrade ?? 0);
                const ancOk = Number(r.anc ?? 2.4) >= 1.5;
                const pltOk = Number(r.platelets ?? 195) >= 100;
                const altOk = Number(r.alt ?? 28) <= 120;
                const biliOk = Number(r.bilirubin ?? 0.8) <= 1.5;
                return (
                  <tr key={r.id} className="border-b border-slate-100 dark:border-slate-800/60 align-top">
                    <td className="px-2 py-2 leading-tight">
                      <div className="font-medium text-slate-900 dark:text-slate-100">{r.patientName}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">{r.infusionChair ?? 'Chair A-01'}</div>
                    </td>
                    <td className="px-2 py-2 max-w-[145px] leading-tight">
                      <div className="font-medium text-slate-800 dark:text-slate-200">{r.diagnosis ?? 'Solid Tumor Protocol'}</div>
                      <div className="text-[10px] font-mono text-slate-500 mt-0.5">{r.tnmStage ?? 'Stage II'}</div>
                    </td>
                    <td className="px-2 py-2 text-[11px] leading-tight">
                      <div className="font-semibold text-xs text-slate-900 dark:text-slate-100">{r.regimen}</div>
                      <div className="font-mono text-slate-600 dark:text-slate-300 mt-0.5">
                        BSA {r.bsaM2 ? Number(r.bsaM2).toFixed(2) : '1.78'} · {r.doseMgPerM2 ?? 85} mg/m²
                      </div>
                      <div className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                        Total: {r.calculatedDoseMg ?? Math.round((r.bsaM2 ?? 1.78) * (r.doseMgPerM2 ?? 85))} mg
                      </div>
                    </td>
                    <td className="px-2 py-2 min-w-[105px]">
                      <div className="flex items-center justify-between text-[11px] mb-1">
                        <span className="font-medium">C{cycle}/{total}</span>
                        <span className="font-mono text-slate-500">{pct}%</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div className="h-full rounded-full bg-emerald-600 transition-all" style={{ width: `${pct}%` }} />
                      </div>
                      <div className="text-[10px] text-slate-500 mt-1 leading-tight">
                        <div>{r.cycleDate ? fmtDateOnly(r.cycleDate) : '—'}</div>
                        <div>→ {r.nextCycleDate ? fmtDateOnly(r.nextCycleDate) : '—'}</div>
                      </div>
                    </td>
                    <td className="px-2 py-2 text-[10px] leading-tight">
                      <div className="mb-1">
                        {r.labCleared ? (
                          <Badge tone="emerald"><CheckCircle2 className="h-3 w-3 mr-0.5" /> Cleared</Badge>
                        ) : (
                          <Badge tone="rose"><AlertTriangle className="h-3 w-3 mr-0.5" /> Hold</Badge>
                        )}
                      </div>
                      <div className="grid grid-cols-2 gap-x-1.5 gap-y-0.5 font-mono">
                        <span className={ancOk ? 'text-slate-600 dark:text-slate-300' : 'text-rose-600 font-semibold'}>ANC {r.anc}</span>
                        <span className={pltOk ? 'text-slate-600 dark:text-slate-300' : 'text-rose-600 font-semibold'}>Plt {r.platelets}</span>
                        <span className={altOk ? 'text-slate-600 dark:text-slate-300' : 'text-rose-600 font-semibold'}>ALT {r.alt}</span>
                        <span className={biliOk ? 'text-slate-600 dark:text-slate-300' : 'text-rose-600 font-semibold'}>Bili {r.bilirubin}</span>
                      </div>
                    </td>
                    <td className="px-2 py-2 space-y-1 max-w-[115px] leading-tight">
                      <Badge tone={CTCAE_TONE[grade] ?? 'neutral'} className="whitespace-nowrap">G{grade} · {(CTCAE_LABEL[grade] ?? '').split('·')[1]?.trim() || '—'}</Badge>
                      <div className="text-[11px] text-slate-600 dark:text-slate-400">{r.toxicity || 'None'}</div>
                    </td>
                    <td className="px-2 py-2 space-y-1 leading-tight">
                      <Badge tone={STATUS_TONE[r.status] ?? 'neutral'}>{fmtEnum(r.status)}</Badge>
                      {r.pharmacySignedBy ? (
                        <div className="text-[10px] text-emerald-700 dark:text-emerald-400 flex items-center gap-0.5">
                          <ShieldCheck className="h-3 w-3 shrink-0" />
                          <span className="truncate max-w-[85px]" title={r.pharmacySignedBy}>{r.pharmacySignedBy.split('@')[0]}</span>
                        </div>
                      ) : (
                        <div className="text-[10px] text-amber-600">Awaiting Rx</div>
                      )}
                    </td>
                    <td className="px-2 py-2 text-right whitespace-nowrap">
                      <div className="flex flex-col items-end gap-1">
                        {!r.pharmacySignedBy && (
                          <Button
                            variant="secondary"
                            className="px-2 py-1 text-[11px]"
                            disabled={patchMut.isPending}
                            onClick={() => patchMut.mutate({ id: r.id, payload: { pharmacySignOff: true } })}
                          >
                            <FileCheck2 className="h-3 w-3" /> Sign Off
                          </Button>
                        )}
                        <Button
                          variant="secondary"
                          title="Update CTCAE Grade"
                          className="px-2 py-1 text-[11px]"
                          onClick={() => {
                            setSelected(r);
                            setEditGrade(String(r.ctcaeGrade ?? 0));
                            setEditTox(r.toxicity || 'None');
                          }}
                        >
                          Grade
                        </Button>
                        {cycle < total && r.status === 'ACTIVE' && (
                          <Button
                            variant="ghost"
                            title="Advance Cycle"
                            className="px-1.5 py-0.5 text-[11px] text-emerald-700 dark:text-emerald-400"
                            disabled={patchMut.isPending || !r.labCleared}
                            onClick={() => patchMut.mutate({ id: r.id, payload: { cycle: cycle + 1 } })}
                          >
                            Advance
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr><td colSpan={8} className="px-4 py-8 text-center text-sm text-slate-500">No chemotherapy protocols match your filter.</td></tr>
              )}
            </tbody>
          </table>
        )}
      </Card>

      {/* New Protocol Modal */}
      {open && (
        <QuickModal title="New Chemotherapy Protocol" onClose={() => setOpen(false)}>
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
            <div className="grid grid-cols-2 gap-2">
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Cancer Diagnosis *</label><Input required value={form.diagnosis} onChange={(e) => setForm({ ...form, diagnosis: e.target.value })} /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">TNM Stage</label><Input value={form.tnmStage} onChange={(e) => setForm({ ...form, tnmStage: e.target.value })} /></div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Regimen *</label>
                <Select required value={form.regimen} onChange={(e) => setForm({ ...form, regimen: e.target.value })}>
                  {CHEMO_REGIMENS.map((reg) => <option key={reg} value={reg}>{reg}</option>)}
                </Select>
              </div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Cycle</label><Input type="number" min={1} value={form.cycle} onChange={(e) => setForm({ ...form, cycle: e.target.value })} /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Total Cycles</label><Input type="number" min={1} value={form.totalCycles} onChange={(e) => setForm({ ...form, totalCycles: e.target.value })} /></div>
            </div>

            {/* Mosteller BSA Calculator */}
            <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 p-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-200">Mosteller BSA &amp; Dose Calculator</span>
                <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">BSA: {bsaPreview.toFixed(2)} m² → {dosePreview} mg</span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div><label className="block text-[11px] text-slate-500 mb-0.5">Height (cm)</label><Input type="number" value={form.heightCm} onChange={(e) => setForm({ ...form, heightCm: e.target.value })} /></div>
                <div><label className="block text-[11px] text-slate-500 mb-0.5">Weight (kg)</label><Input type="number" value={form.weightKg} onChange={(e) => setForm({ ...form, weightKg: e.target.value })} /></div>
                <div><label className="block text-[11px] text-slate-500 mb-0.5">Dose (mg/m²)</label><Input type="number" value={form.doseMgPerM2} onChange={(e) => setForm({ ...form, doseMgPerM2: e.target.value })} /></div>
              </div>
            </div>

            {/* Pre-Chemo Labs */}
            <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 p-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-200">Pre-Chemo Lab Clearance Gates</span>
                <Badge tone={labGatePreview.allOk ? 'emerald' : 'rose'}>{labGatePreview.allOk ? 'Cleared' : 'Hold Required'}</Badge>
              </div>
              <div className="grid grid-cols-4 gap-2">
                <div><label className="block text-[11px] text-slate-500 mb-0.5">ANC (≥1.5)</label><Input type="number" step="0.1" value={form.anc} onChange={(e) => setForm({ ...form, anc: e.target.value })} /></div>
                <div><label className="block text-[11px] text-slate-500 mb-0.5">Plt (≥100)</label><Input type="number" value={form.platelets} onChange={(e) => setForm({ ...form, platelets: e.target.value })} /></div>
                <div><label className="block text-[11px] text-slate-500 mb-0.5">ALT (≤120)</label><Input type="number" value={form.alt} onChange={(e) => setForm({ ...form, alt: e.target.value })} /></div>
                <div><label className="block text-[11px] text-slate-500 mb-0.5">Bili (≤1.5)</label><Input type="number" step="0.1" value={form.bilirubin} onChange={(e) => setForm({ ...form, bilirubin: e.target.value })} /></div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Cycle Date</label><Input type="date" value={form.cycleDate} onChange={(e) => setForm({ ...form, cycleDate: e.target.value })} /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Next Cycle</label><Input type="date" value={form.nextCycleDate} onChange={(e) => setForm({ ...form, nextCycleDate: e.target.value })} /></div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Infusion Chair</label>
                <Select value={form.infusionChair} onChange={(e) => setForm({ ...form, infusionChair: e.target.value })}>
                  {INFUSION_CHAIRS.map((ch) => <option key={ch} value={ch}>{ch}</option>)}
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">CTCAE Grade</label>
                <Select value={form.ctcaeGrade} onChange={(e) => setForm({ ...form, ctcaeGrade: e.target.value })}>
                  {[0, 1, 2, 3, 4].map((g) => <option key={g} value={g}>{CTCAE_LABEL[g]}</option>)}
                </Select>
              </div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Toxicity Description</label><Input value={form.toxicity} onChange={(e) => setForm({ ...form, toxicity: e.target.value })} /></div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={saveMut.isPending}>Save Protocol</Button>
            </div>
          </form>
        </QuickModal>
      )}

      {/* Update CTCAE Modal */}
      {selected && (
        <QuickModal title={`CTCAE Toxicity · ${selected.patientName}`} onClose={() => setSelected(null)}>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              patchMut.mutate({
                id: selected.id,
                payload: {
                  ctcaeGrade: Number(editGrade),
                  toxicity: editTox,
                  ...(Number(editGrade) >= 3 ? { status: 'ON_HOLD' } : {}),
                },
              });
            }}
          >
            <div className="text-xs text-slate-500">
              Regimen: <strong>{selected.regimen}</strong> · Cycle {selected.cycle}/{selected.totalCycles}
              {selected.pharmacySignedAt && ` · Signed ${fmtDateTime(selected.pharmacySignedAt)}`}
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">CTCAE Grade</label>
              <Select value={editGrade} onChange={(e) => setEditGrade(e.target.value)}>
                {[0, 1, 2, 3, 4].map((g) => <option key={g} value={g}>{CTCAE_LABEL[g]}</option>)}
              </Select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Toxicity Notes</label>
              <Input value={editTox} onChange={(e) => setEditTox(e.target.value)} placeholder="e.g. Grade 2 peripheral neuropathy" />
            </div>
            {Number(editGrade) >= 3 && (
              <p className="text-xs text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 rounded-lg px-3 py-2">
                Grade 3+ toxicity will automatically place this protocol On Hold pending oncologist review.
              </p>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setSelected(null)}>Cancel</Button>
              <Button type="submit" disabled={patchMut.isPending}>Update</Button>
            </div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
