import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Ban, CheckCircle2, Plus, Search, ShieldCheck, Utensils } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal } from '../../components/ui/QuickModal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { fmtDateOnly, fmtEnum, sortByNameAsc } from '../../lib/utils';

const THERAPEUTIC_DIETS = [
  'Cardiac Low-Fat',
  'Diabetic Low-Sodium',
  'High-Protein Recovery',
  'Liquid / Clear',
  'Regular Balanced',
  'Renal Low-Potassium',
  'Soft / Pureed',
] as const;

const RISK_TONE: Record<string, 'emerald' | 'amber' | 'rose'> = {
  LOW: 'emerald',
  MEDIUM: 'amber',
  HIGH: 'rose',
};

const TRAY_TONE: Record<string, 'emerald' | 'blue' | 'amber' | 'rose' | 'neutral'> = {
  DELIVERED: 'emerald',
  PREPARING: 'blue',
  PENDING: 'amber',
  HELD_NPO: 'rose',
};

function calcRiskPreview(tool: string, score: number): 'LOW' | 'MEDIUM' | 'HIGH' {
  if (tool === 'MNA') return score >= 12 ? 'LOW' : score >= 8 ? 'MEDIUM' : 'HIGH';
  if (tool === 'SGA') return score <= 1 ? 'LOW' : score === 2 ? 'MEDIUM' : 'HIGH';
  return score >= 2 ? 'HIGH' : score === 1 ? 'MEDIUM' : 'LOW';
}

export function DietaryPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [riskFilter, setRiskFilter] = useState('ALL');
  const [open, setOpen] = useState(false);

  const [form, setForm] = useState({
    patientId: '',
    dietType: 'Diabetic Low-Sodium',
    screening: 'MUST',
    screeningScore: '1',
    heightCm: '168',
    weightKg: '66',
    allergies: '',
    intolerances: '',
    npo: false,
    calorieTargetKcal: '1800',
    proteinG: '80',
    carbsG: '200',
    fatG: '60',
    fluidMl: '1800',
    mealTrayStatus: 'PENDING',
    notes: '',
  });

  const { data: rows = [], isLoading } = useQuery<any[]>({
    queryKey: ['specialty', 'dietary'],
    queryFn: () => apiFetch('/specialty/dietary'),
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

  const bmiPreview = useMemo(() => {
    const h = Number(form.heightCm || 0) / 100;
    const w = Number(form.weightKg || 0);
    if (h <= 0 || w <= 0) return 0;
    return Math.round((w / (h * h)) * 10) / 10;
  }, [form.heightCm, form.weightKg]);

  const riskPreview = calcRiskPreview(form.screening, Number(form.screeningScore || 0));

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (riskFilter === 'NPO' && !r.npo) return false;
      if (riskFilter === 'ALLERGY' && !r.allergies) return false;
      if (['LOW', 'MEDIUM', 'HIGH'].includes(riskFilter) && r.riskTier !== riskFilter) return false;
      if (!q) return true;
      return [r.patientName, r.patientCode, r.dietType, r.allergies, r.intolerances, r.screening, r.notes]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [rows, search, riskFilter]);

  const saveMut = useMutation({
    mutationFn: () => apiFetch('/specialty/dietary', { method: 'POST', body: JSON.stringify(form) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['specialty', 'dietary'] });
      setOpen(false);
      toast.success('Diet order saved.');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to save diet order'),
  });

  const patchMut = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Record<string, unknown> }) =>
      apiFetch(`/specialty/dietary/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
    onSuccess: (_res, vars) => {
      qc.invalidateQueries({ queryKey: ['specialty', 'dietary'] });
      toast.success(vars.payload.dietitianSignOff ? 'Dietitian sign-off recorded.' : 'Diet order updated.');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to update diet order'),
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Dietary &amp; Nutrition</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Food allergy alerts, NPO hold toggles, real BMI &amp; MUST/SGA/MNA risk-tier scoring, macro/fluid targets, meal tray status, and dietitian sign-off.
          </p>
        </div>
        <Button onClick={() => { setForm({ ...form, patientId: patients[0]?.id ?? '' }); setOpen(true); }}>
          <Plus className="h-4 w-4" /> New Diet Order
        </Button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-4"><p className="text-xs font-medium text-slate-500">Active Diet Orders</p><p className="text-2xl font-bold mt-1">{rows.length}</p></Card>
        <Card className="p-4"><p className="text-xs font-medium text-rose-600">Food Allergy Alerts</p><p className="text-2xl font-bold text-rose-600 mt-1">{rows.filter((r) => Boolean(r.allergies)).length}</p></Card>
        <Card className="p-4"><p className="text-xs font-medium text-amber-600">NPO Holds</p><p className="text-2xl font-bold text-amber-600 mt-1">{rows.filter((r) => r.npo).length}</p></Card>
        <Card className="p-4"><p className="text-xs font-medium text-emerald-600">High Risk (MUST/SGA/MNA)</p><p className="text-2xl font-bold text-emerald-600 mt-1">{rows.filter((r) => r.riskTier === 'HIGH').length}</p></Card>
      </div>

      {/* Filters */}
      <Card className="p-3 flex flex-wrap gap-2.5">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search patient, diet, allergy..." className="pl-9" />
        </div>
        <Select value={riskFilter} onChange={(e) => setRiskFilter(e.target.value)} className="w-48">
          <option value="ALL">All Orders</option>
          <option value="ALLERGY">Has Food Allergy</option>
          <option value="HIGH">High Nutrition Risk</option>
          <option value="LOW">Low Risk</option>
          <option value="MEDIUM">Medium Risk</option>
          <option value="NPO">NPO Holds Only</option>
        </Select>
      </Card>

      {/* Table */}
      <Card className="overflow-x-auto">
        {isLoading ? (
          <p className="p-6 text-sm text-slate-500">Loading diet orders...</p>
        ) : (
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 bg-slate-50 dark:bg-slate-800/50">
                <th className="px-3.5 py-2.5">Patient</th>
                <th className="px-3.5 py-2.5">Diet / Allergy Alerts</th>
                <th className="px-3.5 py-2.5">BMI &amp; Screening Risk</th>
                <th className="px-3.5 py-2.5">Calorie / Macro / Fluid</th>
                <th className="px-3.5 py-2.5">Meal Tray / NPO</th>
                <th className="px-3.5 py-2.5">Dietitian Sign-Off</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r: any) => (
                <tr key={r.id} className={`border-b border-slate-100 dark:border-slate-800/60 align-top ${r.npo ? 'bg-rose-50/40 dark:bg-rose-950/10' : ''}`}>
                  <td className="px-3.5 py-3">
                    <div className="font-medium">{r.patientName}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">{fmtDateOnly(r.createdAt)}</div>
                  </td>
                  <td className="px-3.5 py-3 space-y-1.5 max-w-[230px]">
                    <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
                      <Utensils className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                      <span>{r.npo ? 'NPO (Nil By Mouth)' : r.dietType}</span>
                    </div>
                    {r.allergies && (
                      <Badge tone="rose"><AlertTriangle className="h-3 w-3 mr-1" /> Allergy: {r.allergies}</Badge>
                    )}
                    {r.intolerances && (
                      <div className="text-[11px] text-amber-700 dark:text-amber-400">Intolerance: {r.intolerances}</div>
                    )}
                    {r.notes && <div className="text-xs text-slate-500">{r.notes}</div>}
                  </td>
                  <td className="px-3.5 py-3 text-xs whitespace-nowrap space-y-1">
                    <div className="font-mono font-semibold">BMI {Number(r.bmi).toFixed(1)} kg/m²</div>
                    <div className="text-slate-500">{r.heightCm} cm · {r.weightKg} kg</div>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono">{r.screening || 'MUST'} score {r.screeningScore}</span>
                      <Badge tone={RISK_TONE[r.riskTier] ?? 'neutral'}>{fmtEnum(r.riskTier)} Risk</Badge>
                    </div>
                  </td>
                  <td className="px-3.5 py-3 text-xs font-mono whitespace-nowrap">
                    <div className="font-semibold text-slate-800 dark:text-slate-200">{r.calorieTargetKcal} kcal/day</div>
                    <div className="text-slate-500">P {r.proteinG}g · C {r.carbsG}g · F {r.fatG}g</div>
                    <div className="text-blue-600 dark:text-blue-400">Fluid: {r.fluidMl} mL</div>
                  </td>
                  <td className="px-3.5 py-3 space-y-1.5">
                    <Select
                      disabled={Boolean(r.npo)}
                      value={r.mealTrayStatus}
                      onChange={(e) => patchMut.mutate({ id: r.id, payload: { mealTrayStatus: e.target.value } })}
                      className="text-xs py-1 px-2 w-32"
                    >
                      <option value="DELIVERED">Delivered</option>
                      <option value="HELD_NPO">Held (NPO)</option>
                      <option value="PENDING">Pending</option>
                      <option value="PREPARING">Preparing</option>
                    </Select>
                    <div className="flex items-center gap-1.5">
                      <Badge tone={TRAY_TONE[r.mealTrayStatus] ?? 'neutral'}>{fmtEnum(r.mealTrayStatus)}</Badge>
                    </div>
                    <Button
                      variant="secondary"
                      className="px-2 py-0.5 text-[11px]"
                      onClick={() => patchMut.mutate({ id: r.id, payload: { npo: !r.npo } })}
                    >
                      {r.npo ? <><CheckCircle2 className="h-3 w-3 text-emerald-600" /> Clear NPO</> : <><Ban className="h-3 w-3 text-rose-600" /> Set NPO</>}
                    </Button>
                  </td>
                  <td className="px-3.5 py-3 text-xs">
                    {r.dietitianSignedBy ? (
                      <div className="text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                        <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                        <span>Signed ({r.dietitianSignedBy.split('@')[0]})</span>
                      </div>
                    ) : (
                      <Button
                        variant="secondary"
                        className="px-2.5 py-1 text-xs"
                        onClick={() => patchMut.mutate({ id: r.id, payload: { dietitianSignOff: true } })}
                      >
                        Sign Off
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr><td colSpan={6} className="px-4 py-8 text-center text-sm text-slate-500">No diet orders found.</td></tr>
              )}
            </tbody>
          </table>
        )}
      </Card>

      {/* New Diet Order Modal */}
      {open && (
        <QuickModal title="New Diet & Nutrition Order" onClose={() => setOpen(false)}>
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
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Therapeutic Diet *</label>
                <Select value={form.dietType} onChange={(e) => setForm({ ...form, dietType: e.target.value })} disabled={form.npo}>
                  {THERAPEUTIC_DIETS.map((d) => <option key={d} value={d}>{d}</option>)}
                </Select>
              </div>
              <label className="flex items-center gap-2 text-xs font-medium text-rose-700 pt-5">
                <input type="checkbox" checked={form.npo} onChange={(e) => setForm({ ...form, npo: e.target.checked })} />
                NPO (Nil By Mouth Hold)
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Food Allergies (alert)</label><Input value={form.allergies} onChange={(e) => setForm({ ...form, allergies: e.target.value })} placeholder="e.g. Peanuts, Shellfish" /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Intolerances</label><Input value={form.intolerances} onChange={(e) => setForm({ ...form, intolerances: e.target.value })} placeholder="e.g. Lactose, Gluten" /></div>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/40 p-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold">BMI &amp; Screening Calculator</span>
                <span className="font-mono">BMI <strong>{bmiPreview.toFixed(1)}</strong> · <Badge tone={RISK_TONE[riskPreview]}>{riskPreview} Risk</Badge></span>
              </div>
              <div className="grid grid-cols-4 gap-2">
                <div><label className="block text-[11px] text-slate-500 mb-0.5">Height (cm)</label><Input type="number" value={form.heightCm} onChange={(e) => setForm({ ...form, heightCm: e.target.value })} /></div>
                <div><label className="block text-[11px] text-slate-500 mb-0.5">Weight (kg)</label><Input type="number" step="0.1" value={form.weightKg} onChange={(e) => setForm({ ...form, weightKg: e.target.value })} /></div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-0.5">Tool</label>
                  <Select value={form.screening} onChange={(e) => setForm({ ...form, screening: e.target.value })}>
                    <option value="MNA">MNA</option>
                    <option value="MUST">MUST</option>
                    <option value="SGA">SGA</option>
                  </Select>
                </div>
                <div><label className="block text-[11px] text-slate-500 mb-0.5">Score</label><Input type="number" value={form.screeningScore} onChange={(e) => setForm({ ...form, screeningScore: e.target.value })} /></div>
              </div>
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              <div><label className="block text-[11px] text-slate-500 mb-0.5">kcal</label><Input type="number" value={form.calorieTargetKcal} onChange={(e) => setForm({ ...form, calorieTargetKcal: e.target.value })} /></div>
              <div><label className="block text-[11px] text-slate-500 mb-0.5">Prot (g)</label><Input type="number" value={form.proteinG} onChange={(e) => setForm({ ...form, proteinG: e.target.value })} /></div>
              <div><label className="block text-[11px] text-slate-500 mb-0.5">Carbs (g)</label><Input type="number" value={form.carbsG} onChange={(e) => setForm({ ...form, carbsG: e.target.value })} /></div>
              <div><label className="block text-[11px] text-slate-500 mb-0.5">Fat (g)</label><Input type="number" value={form.fatG} onChange={(e) => setForm({ ...form, fatG: e.target.value })} /></div>
              <div><label className="block text-[11px] text-slate-500 mb-0.5">Fluid (mL)</label><Input type="number" value={form.fluidMl} onChange={(e) => setForm({ ...form, fluidMl: e.target.value })} /></div>
            </div>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Clinical Notes</label><Input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={saveMut.isPending}>Save Order</Button>
            </div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
