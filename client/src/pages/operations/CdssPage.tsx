import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, FlaskConical, Plus, Search, ShieldAlert, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal } from '../../components/ui/QuickModal';
import { fmtDateTime } from '../../lib/utils';

const SEV_TONE: Record<string, 'rose' | 'amber' | 'blue'> = {
  CRITICAL: 'rose',
  WARNING: 'amber',
  INFO: 'blue',
};

const CATEGORIES = ['ALL', 'Drug Safety', 'Fall Risk', 'Lab Critical', 'Sepsis'];

export function CdssPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'RULES' | 'LOG' | 'DRUGS'>('RULES');
  const [catFilter, setCatFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const [simOpen, setSimOpen] = useState(false);
  const [simResult, setSimResult] = useState<{ matchedCount: number; matched: any[] } | null>(null);

  const [form, setForm] = useState({
    id: '',
    name: '',
    category: 'Drug Safety',
    severity: 'WARNING',
    target: '',
    condition: '',
    threshold: '',
    action: '',
    active: true,
  });

  const [sim, setSim] = useState({
    patientLabel: 'Demo Patient (SIM-001)',
    drug: 'Warfarin + Ibuprofen',
    allergy: 'Penicillin',
    lactate: '2.4',
    sofaScore: '7',
    potassium: '6.2',
    anc: '1.2',
    fallScore: '50',
  });

  const { data, isLoading } = useQuery<{ rules: any[]; fireLog: any[]; drugInteractions: any[] }>({
    queryKey: ['ops', 'cdss'],
    queryFn: () => apiFetch('/ops/cdss'),
  });

  const rules = data?.rules ?? [];
  const fireLog = data?.fireLog ?? [];
  const drugs = data?.drugInteractions ?? [];

  const filteredRules = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rules.filter((r) => {
      if (catFilter !== 'ALL' && r.category !== catFilter) return false;
      if (!q) return true;
      return [r.name, r.category, r.target, r.condition, r.action].filter(Boolean).join(' ').toLowerCase().includes(q);
    });
  }, [rules, catFilter, search]);

  const saveMut = useMutation({
    mutationFn: () =>
      form.id
        ? apiFetch(`/ops/cdss/rules/${form.id}`, { method: 'PATCH', body: JSON.stringify(form) })
        : apiFetch('/ops/cdss/rules', { method: 'POST', body: JSON.stringify(form) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ops', 'cdss'] });
      setOpen(false);
      toast.success(form.id ? 'CDSS rule updated.' : 'CDSS rule created.');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to save rule'),
  });

  const toggleMut = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) =>
      apiFetch(`/ops/cdss/rules/${id}`, { method: 'PATCH', body: JSON.stringify({ active }) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ops', 'cdss'] });
      toast.success('Rule status updated.');
    },
  });

  const delMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/ops/cdss/rules/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ops', 'cdss'] });
      toast.success('Rule deleted.');
    },
  });

  const simMut = useMutation({
    mutationFn: () => apiFetch<{ matchedCount: number; matched: any[] }>('/ops/cdss/simulate', { method: 'POST', body: JSON.stringify(sim) }),
    onSuccess: (res) => {
      setSimResult(res);
      qc.invalidateQueries({ queryKey: ['ops', 'cdss'] });
      toast.success(`Simulation finished: ${res.matchedCount} rule(s) triggered.`);
    },
    onError: (e: any) => toast.error(e?.message || 'Simulation failed'),
  });

  const totalTriggers = rules.reduce((s, r) => s + Number(r.triggerCount ?? 0), 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">CDSS Rules Engine</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Clinical decision support rule builder, severity tiers, trigger logs, drug interaction database, and live rule simulator.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => { setSimResult(null); setSimOpen(true); }}>
            <FlaskConical className="h-4 w-4" /> Test Simulator
          </Button>
          <Button onClick={() => { setForm({ id: '', name: '', category: 'Drug Safety', severity: 'WARNING', target: '', condition: '', threshold: '', action: '', active: true }); setOpen(true); }}>
            <Plus className="h-4 w-4" /> New CDSS Rule
          </Button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-4"><p className="text-xs font-medium text-slate-500">Total Rules</p><p className="text-2xl font-bold mt-1">{rules.length}</p></Card>
        <Card className="p-4"><p className="text-xs font-medium text-emerald-600">Active Rules</p><p className="text-2xl font-bold text-emerald-600 mt-1">{rules.filter((r) => r.active).length}</p></Card>
        <Card className="p-4"><p className="text-xs font-medium text-rose-600">Critical Severity</p><p className="text-2xl font-bold text-rose-600 mt-1">{rules.filter((r) => r.severity === 'CRITICAL').length}</p></Card>
        <Card className="p-4"><p className="text-xs font-medium text-blue-600">Total Trigger Events</p><p className="text-2xl font-bold text-blue-600 mt-1">{totalTriggers}</p></Card>
      </div>

      {/* View Tabs */}
      <div className="flex flex-wrap gap-2">
        {([['RULES', `Rules (${rules.length})`], ['LOG', `Fire Log (${fireLog.length})`], ['DRUGS', `Drug Interactions (${drugs.length})`]] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-medium border transition ${tab === key ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'RULES' && (
        <>
          <Card className="p-3 flex flex-wrap gap-2.5">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search rule, target, condition..." className="pl-9" />
            </div>
            <Select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className="w-44">
              {CATEGORIES.map((c) => <option key={c} value={c}>{c === 'ALL' ? 'All Categories' : c}</option>)}
            </Select>
          </Card>

          <Card className="overflow-x-auto">
            {isLoading ? (
              <p className="p-6 text-sm text-slate-500">Loading CDSS rules...</p>
            ) : (
              <table className="w-full text-sm text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 bg-slate-50 dark:bg-slate-800/50">
                    <th className="px-3.5 py-2.5">Rule &amp; Category</th>
                    <th className="px-3.5 py-2.5">Severity</th>
                    <th className="px-3.5 py-2.5">Condition / Threshold</th>
                    <th className="px-3.5 py-2.5">Triggers</th>
                    <th className="px-3.5 py-2.5">Active</th>
                    <th className="px-3.5 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRules.map((r: any) => (
                    <tr key={r.id} className={`border-b border-slate-100 dark:border-slate-800/60 align-top ${!r.active ? 'opacity-60' : ''}`}>
                      <td className="px-3.5 py-3">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">{r.name}</div>
                        <div className="text-xs text-slate-500 mt-0.5">{r.category} · Target: <strong>{r.target}</strong></div>
                      </td>
                      <td className="px-3.5 py-3">
                        <Badge tone={SEV_TONE[r.severity] ?? 'neutral'}>
                          {r.severity === 'CRITICAL' && <ShieldAlert className="h-3 w-3 mr-1" />}
                          {r.severity}
                        </Badge>
                      </td>
                      <td className="px-3.5 py-3 text-xs max-w-[280px] space-y-0.5">
                        <div>{r.condition}</div>
                        <div className="font-mono text-emerald-700 dark:text-emerald-400">Threshold: {r.threshold}</div>
                        <div className="text-slate-500">Action: {r.action}</div>
                      </td>
                      <td className="px-3.5 py-3 text-xs whitespace-nowrap">
                        <div className="font-bold font-mono text-sm">{r.triggerCount ?? 0}</div>
                        <div className="text-slate-500">{r.lastTriggeredAt ? fmtDateTime(r.lastTriggeredAt) : 'Never'}</div>
                      </td>
                      <td className="px-3.5 py-3">
                        <button
                          type="button"
                          onClick={() => toggleMut.mutate({ id: r.id, active: !r.active })}
                          className={`rounded-full px-3 py-1 text-xs font-medium border transition ${r.active ? 'bg-emerald-50 text-emerald-700 border-emerald-300' : 'bg-slate-100 text-slate-500 border-slate-300'}`}
                        >
                          {r.active ? 'Active' : 'Inactive'}
                        </button>
                      </td>
                      <td className="px-3.5 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex gap-1">
                          <Button variant="secondary" className="px-2.5 py-1 text-xs" onClick={() => { setForm({ ...r }); setOpen(true); }}>Edit</Button>
                          <Button variant="ghost" className="px-2 py-1 text-xs text-rose-600" onClick={() => delMut.mutate(r.id)}><Trash2 className="h-3.5 w-3.5" /></Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </>
      )}

      {tab === 'LOG' && (
        <Card className="overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 bg-slate-50 dark:bg-slate-800/50">
                <th className="px-3.5 py-2.5">Rule Fired</th>
                <th className="px-3.5 py-2.5">Severity / Category</th>
                <th className="px-3.5 py-2.5">Patient / Case</th>
                <th className="px-3.5 py-2.5">Recommended Action</th>
                <th className="px-3.5 py-2.5">Timestamp</th>
              </tr>
            </thead>
            <tbody>
              {fireLog.map((l: any) => (
                <tr key={l.id} className="border-b border-slate-100 dark:border-slate-800/60">
                  <td className="px-3.5 py-2.5 font-medium">{l.ruleName}</td>
                  <td className="px-3.5 py-2.5"><Badge tone={SEV_TONE[l.severity] ?? 'neutral'}>{l.severity}</Badge> <span className="text-xs text-slate-500 ml-1">{l.category}</span></td>
                  <td className="px-3.5 py-2.5 text-xs">{l.patientLabel}</td>
                  <td className="px-3.5 py-2.5 text-xs text-slate-600 dark:text-slate-300">{l.detail}</td>
                  <td className="px-3.5 py-2.5 text-xs text-slate-500 whitespace-nowrap">{fmtDateTime(l.firedAt)}</td>
                </tr>
              ))}
              {fireLog.length === 0 && (
                <tr><td colSpan={5} className="px-4 py-8 text-center text-sm text-slate-500">No trigger logs yet — run the Test Simulator to fire rules.</td></tr>
              )}
            </tbody>
          </table>
        </Card>
      )}

      {tab === 'DRUGS' && (
        <Card className="overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 bg-slate-50 dark:bg-slate-800/50">
                <th className="px-3.5 py-2.5">Medication</th>
                <th className="px-3.5 py-2.5">Generic</th>
                <th className="px-3.5 py-2.5">Known Interactions</th>
              </tr>
            </thead>
            <tbody>
              {drugs.map((m: any) => (
                <tr key={m.code || m.name} className="border-b border-slate-100 dark:border-slate-800/60">
                  <td className="px-3.5 py-2.5 font-medium">{m.name}</td>
                  <td className="px-3.5 py-2.5 text-xs text-slate-500">{m.genericName}</td>
                  <td className="px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-400">{m.interactions}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {/* Rule Builder Modal */}
      {open && (
        <QuickModal title={form.id ? 'Edit CDSS Rule' : 'New CDSS Rule'} onClose={() => setOpen(false)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); saveMut.mutate(); }}>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Rule Name *</label><Input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Category</label>
                <Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                  <option>Drug Safety</option>
                  <option>Fall Risk</option>
                  <option>Lab Critical</option>
                  <option>Sepsis</option>
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Severity</label>
                <Select value={form.severity} onChange={(e) => setForm({ ...form, severity: e.target.value })}>
                  <option value="CRITICAL">Critical</option>
                  <option value="INFO">Info</option>
                  <option value="WARNING">Warning</option>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Target Module / Drug / Lab *</label><Input required value={form.target} onChange={(e) => setForm({ ...form, target: e.target.value })} /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Threshold</label><Input value={form.threshold} onChange={(e) => setForm({ ...form, threshold: e.target.value })} placeholder="e.g. K+ ≥ 6.0" /></div>
            </div>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Condition *</label><Input required value={form.condition} onChange={(e) => setForm({ ...form, condition: e.target.value })} /></div>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Alert Action</label><Input value={form.action} onChange={(e) => setForm({ ...form, action: e.target.value })} /></div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={saveMut.isPending}>Save Rule</Button>
            </div>
          </form>
        </QuickModal>
      )}

      {/* Simulator Modal */}
      {simOpen && (
        <QuickModal title="CDSS Rule Test Simulator" onClose={() => setSimOpen(false)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); simMut.mutate(); }}>
            <div className="grid grid-cols-2 gap-2">
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Patient Label</label><Input value={sim.patientLabel} onChange={(e) => setSim({ ...sim, patientLabel: e.target.value })} /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Known Allergy</label><Input value={sim.allergy} onChange={(e) => setSim({ ...sim, allergy: e.target.value })} /></div>
            </div>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Drugs Prescribed</label><Input value={sim.drug} onChange={(e) => setSim({ ...sim, drug: e.target.value })} /></div>
            <div className="grid grid-cols-4 gap-2">
              <div><label className="block text-[11px] text-slate-500">Lactate</label><Input type="number" step="0.1" value={sim.lactate} onChange={(e) => setSim({ ...sim, lactate: e.target.value })} /></div>
              <div><label className="block text-[11px] text-slate-500">SOFA</label><Input type="number" value={sim.sofaScore} onChange={(e) => setSim({ ...sim, sofaScore: e.target.value })} /></div>
              <div><label className="block text-[11px] text-slate-500">K+ (mmol/L)</label><Input type="number" step="0.1" value={sim.potassium} onChange={(e) => setSim({ ...sim, potassium: e.target.value })} /></div>
              <div><label className="block text-[11px] text-slate-500">Fall Score</label><Input type="number" value={sim.fallScore} onChange={(e) => setSim({ ...sim, fallScore: e.target.value })} /></div>
            </div>
            {simResult && (
              <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 p-3 space-y-1.5">
                <p className="text-xs font-semibold">Matched Alerts: {simResult.matchedCount}</p>
                {simResult.matched.map((m) => (
                  <div key={m.id} className="flex items-start gap-2 text-xs">
                    <AlertTriangle className="h-3.5 w-3.5 text-rose-600 shrink-0 mt-0.5" />
                    <div><strong>{m.name}</strong> ({m.severity}) — {m.action}</div>
                  </div>
                ))}
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setSimOpen(false)}>Close</Button>
              <Button type="submit" disabled={simMut.isPending}>Run Simulation</Button>
            </div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
