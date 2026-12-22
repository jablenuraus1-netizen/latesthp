import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Plus, Search, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal } from '../../components/ui/QuickModal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { fmtDateTime, fmtEnum, sortByNameAsc } from '../../lib/utils';

const ENDO_SCOPES = ['ENDO-01', 'ENDO-02', 'ENDO-03', 'ENDO-04', 'ENDO-05', 'ENDO-06'] as const;
const SEDATION_AGENTS = ['Fentanyl Only', 'Midazolam + Fentanyl', 'No Sedation (Topical)', 'Propofol (MAC)'] as const;

const HLD_TONE: Record<string, 'emerald' | 'blue' | 'amber' | 'rose'> = {
  STERILE_READY: 'emerald',
  PASSED: 'emerald',
  IN_REPROCESSING: 'amber',
  QUARANTINED: 'rose',
};

const HISTO_TONE: Record<string, 'emerald' | 'amber' | 'rose' | 'neutral' | 'blue'> = {
  NOT_TAKEN: 'neutral',
  PENDING: 'amber',
  BENIGN: 'emerald',
  REPORTED: 'blue',
  ABNORMAL: 'rose',
};

export function EndoscopyPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);

  const [form, setForm] = useState({
    patientId: '',
    scopeCode: 'ENDO-05',
    procedure: 'Colonoscopy',
    performedAt: new Date().toISOString().slice(0, 16),
    endoscopistId: '',
    sedationDrug: 'Midazolam + Fentanyl',
    sedationDose: '2 mg + 50 mcg IV',
    bostonPrepScore: '8',
    findings: 'Normal colonic mucosa to cecum; no polyps or bleeding seen.',
    biopsyTaken: false,
    histopathologyStatus: 'NOT_TAKEN',
    hldCycleId: `HLD-${new Date().getFullYear()}-204`,
    hldStatus: 'IN_REPROCESSING',
    recoveryNotes: 'Aldrete 10/10; stable vitals; discharged with verbal/written instructions.',
  });

  const { data: rows = [], isLoading } = useQuery<any[]>({
    queryKey: ['specialty', 'endoscopy'],
    queryFn: () => apiFetch('/specialty/endoscopy'),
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

  const endoscopistOptions = useMemo(
    () =>
      sortByNameAsc(
        staff.map((e: any) => ({
          value: e.id,
          label: `${e.firstName} ${e.lastName}`,
          sublabel: e.designation || e.department?.name || 'Endoscopist',
        })),
        (x) => x.label,
      ),
    [staff],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) =>
      [r.patientName, r.patientCode, r.scopeCode, r.procedure, r.findings, r.endoscopistName, r.hldCycleId]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q),
    );
  }, [rows, search]);

  const saveMut = useMutation({
    mutationFn: () => apiFetch('/specialty/endoscopy', { method: 'POST', body: JSON.stringify(form) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['specialty', 'endoscopy'] });
      setOpen(false);
      toast.success('Endoscopy procedure recorded.');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to save procedure'),
  });

  const patchMut = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Record<string, unknown> }) =>
      apiFetch(`/specialty/endoscopy/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['specialty', 'endoscopy'] });
      toast.success('Endoscopy tracking updated.');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to update record'),
  });

  const isColonoForm = form.procedure.toLowerCase().includes('colon');

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Endoscopy Unit</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Procedure-accurate findings, Boston bowel prep score, sedation logs, biopsy/histopathology tracking, and IPC/CSSD HLD scope reprocessing.
          </p>
        </div>
        <Button onClick={() => { setForm({ ...form, patientId: patients[0]?.id ?? '', endoscopistId: staff[0]?.id ?? '' }); setOpen(true); }}>
          <Plus className="h-4 w-4" /> Log Procedure
        </Button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-4"><p className="text-xs font-medium text-slate-500">Total Procedures</p><p className="text-2xl font-bold mt-1">{rows.length}</p></Card>
        <Card className="p-4"><p className="text-xs font-medium text-emerald-600">Scopes Sterile / Ready</p><p className="text-2xl font-bold text-emerald-600 mt-1">{rows.filter((r) => ['STERILE_READY', 'PASSED'].includes(r.hldStatus)).length}</p></Card>
        <Card className="p-4"><p className="text-xs font-medium text-amber-600">In HLD Reprocessing</p><p className="text-2xl font-bold text-amber-600 mt-1">{rows.filter((r) => r.hldStatus === 'IN_REPROCESSING').length}</p></Card>
        <Card className="p-4"><p className="text-xs font-medium text-blue-600">Biopsies Pending</p><p className="text-2xl font-bold text-blue-600 mt-1">{rows.filter((r) => r.histopathologyStatus === 'PENDING').length}</p></Card>
      </div>

      {/* Search */}
      <Card className="p-3">
        <div className="relative max-w-sm">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search patient, scope, procedure, HLD cycle..." className="pl-9" />
        </div>
      </Card>

      {/* Table */}
      <Card className="overflow-x-auto">
        {isLoading ? (
          <p className="p-6 text-sm text-slate-500">Loading endoscopy procedures...</p>
        ) : (
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 bg-slate-50 dark:bg-slate-800/50">
                <th className="px-3.5 py-2.5">Patient / Date</th>
                <th className="px-3.5 py-2.5">Procedure / Endoscopist</th>
                <th className="px-3.5 py-2.5">Findings &amp; Recovery</th>
                <th className="px-3.5 py-2.5">Sedation / Prep</th>
                <th className="px-3.5 py-2.5">Biopsy / Histopath</th>
                <th className="px-3.5 py-2.5">HLD / CSSD Reprocessing</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r: any) => (
                <tr key={r.id} className="border-b border-slate-100 dark:border-slate-800/60 align-top">
                  <td className="px-3.5 py-3">
                    <div className="font-medium">{r.patientName}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5 whitespace-nowrap">{fmtDateTime(r.performedAt)}</div>
                  </td>
                  <td className="px-3.5 py-3 text-xs whitespace-nowrap">
                    <div className="font-semibold text-sm text-slate-900 dark:text-slate-100">{r.procedure}</div>
                    <div className="font-mono text-emerald-700 dark:text-emerald-400">{r.scopeCode}</div>
                    <div className="text-slate-500 mt-0.5">{r.endoscopistName}</div>
                  </td>
                  <td className="px-3.5 py-3 text-xs max-w-[260px] space-y-1">
                    <div className="text-slate-800 dark:text-slate-200">{r.findings || 'No abnormal findings.'}</div>
                    {r.recoveryNotes && (
                      <div className="text-slate-500"><strong>Recovery:</strong> {r.recoveryNotes}</div>
                    )}
                  </td>
                  <td className="px-3.5 py-3 text-xs whitespace-nowrap space-y-1">
                    <div>{r.sedationDrug || 'Midazolam + Fentanyl'}</div>
                    <div className="text-slate-500 font-mono">{r.sedationDose || '2 mg + 50 mcg IV'}</div>
                    {r.bostonPrepScore !== null && r.bostonPrepScore !== undefined && (
                      <Badge tone={Number(r.bostonPrepScore) >= 6 ? 'emerald' : 'amber'}>
                        Boston Prep: {r.bostonPrepScore}/9
                      </Badge>
                    )}
                  </td>
                  <td className="px-3.5 py-3 text-xs space-y-1.5">
                    <Select
                      value={r.histopathologyStatus}
                      onChange={(e) => patchMut.mutate({ id: r.id, payload: { histopathologyStatus: e.target.value } })}
                      className="text-xs py-1 px-2 w-32"
                    >
                      <option value="ABNORMAL">Abnormal</option>
                      <option value="BENIGN">Benign</option>
                      <option value="NOT_TAKEN">Not Taken</option>
                      <option value="PENDING">Pending</option>
                      <option value="REPORTED">Reported</option>
                    </Select>
                    <div><Badge tone={HISTO_TONE[r.histopathologyStatus] ?? 'neutral'}>{fmtEnum(r.histopathologyStatus)}</Badge></div>
                    {r.histopathologyResult && <div className="text-[11px] text-slate-500">{r.histopathologyResult}</div>}
                  </td>
                  <td className="px-3.5 py-3 text-xs space-y-1.5 whitespace-nowrap">
                    <div className="font-mono font-semibold text-slate-700 dark:text-slate-200">{r.hldCycleId || 'CSSD-HLD'}</div>
                    <Badge tone={HLD_TONE[r.hldStatus] ?? 'amber'}>
                      {['STERILE_READY', 'PASSED'].includes(r.hldStatus) ? <ShieldCheck className="h-3 w-3 mr-1" /> : null}
                      {fmtEnum(r.hldStatus)}
                    </Badge>
                    {r.hldStatus === 'IN_REPROCESSING' && (
                      <div>
                        <Button
                          variant="secondary"
                          className="px-2 py-0.5 text-[11px]"
                          onClick={() => patchMut.mutate({ id: r.id, payload: { hldStatus: 'STERILE_READY' } })}
                        >
                          <CheckCircle2 className="h-3 w-3 text-emerald-600" /> Mark Sterile
                        </Button>
                      </div>
                    )}
                    {r.hldVerifiedBy && <div className="text-[10px] text-slate-500">By {r.hldVerifiedBy.split('@')[0]}</div>}
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr><td colSpan={6} className="px-4 py-8 text-center text-sm text-slate-500">No endoscopy procedures found.</td></tr>
              )}
            </tbody>
          </table>
        )}
      </Card>

      {/* Log Procedure Modal */}
      {open && (
        <QuickModal title="Log Endoscopy Procedure" onClose={() => setOpen(false)}>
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
                <label className="block text-xs font-medium text-slate-600 mb-1">Endoscopist</label>
                <SearchableSelect
                  value={form.endoscopistId}
                  onChange={(val) => setForm({ ...form, endoscopistId: val })}
                  options={endoscopistOptions}
                  placeholder="Select doctor..."
                  searchPlaceholder="Search doctor name..."
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Procedure</label>
                <Select
                  value={form.procedure}
                  onChange={(e) => {
                    const p = e.target.value;
                    setForm({
                      ...form,
                      procedure: p,
                      findings: p.toLowerCase().includes('colon')
                        ? 'Normal colonic mucosa to cecum; no polyps seen.'
                        : 'Mild antral gastritis; normal duodenum.',
                    });
                  }}
                >
                  <option>Bronchoscopy</option>
                  <option>Colonoscopy</option>
                  <option>ERCP</option>
                  <option>Flexible Sigmoidoscopy</option>
                  <option>Upper GI Endoscopy</option>
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Scope Code *</label>
                <Select value={form.scopeCode} onChange={(e) => setForm({ ...form, scopeCode: e.target.value })}>
                  {ENDO_SCOPES.map((s) => <option key={s} value={s}>{s}</option>)}
                </Select>
              </div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Date &amp; Time</label><Input type="datetime-local" value={form.performedAt} onChange={(e) => setForm({ ...form, performedAt: e.target.value })} /></div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Sedation Agent</label>
                <Select value={form.sedationDrug} onChange={(e) => setForm({ ...form, sedationDrug: e.target.value })}>
                  {SEDATION_AGENTS.map((a) => <option key={a} value={a}>{a}</option>)}
                </Select>
              </div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Sedation Dose</label><Input value={form.sedationDose} onChange={(e) => setForm({ ...form, sedationDose: e.target.value })} /></div>
              {isColonoForm && (
                <div><label className="block text-xs font-medium text-slate-600 mb-1">Boston Prep (0–9)</label><Input type="number" min={0} max={9} value={form.bostonPrepScore} onChange={(e) => setForm({ ...form, bostonPrepScore: e.target.value })} /></div>
              )}
            </div>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Findings</label><Input value={form.findings} onChange={(e) => setForm({ ...form, findings: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-2">
              <label className="flex items-center gap-2 text-xs pt-5">
                <input type="checkbox" checked={form.biopsyTaken} onChange={(e) => setForm({ ...form, biopsyTaken: e.target.checked, histopathologyStatus: e.target.checked ? 'PENDING' : 'NOT_TAKEN' })} />
                Biopsy Taken for Histopathology
              </label>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">HLD Cycle ID (CSSD/IPC)</label><Input value={form.hldCycleId} onChange={(e) => setForm({ ...form, hldCycleId: e.target.value })} /></div>
            </div>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Recovery Notes</label><Input value={form.recoveryNotes} onChange={(e) => setForm({ ...form, recoveryNotes: e.target.value })} /></div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={saveMut.isPending}>Save Procedure</Button>
            </div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
