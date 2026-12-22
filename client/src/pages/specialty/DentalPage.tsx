import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileImage, Plus, Search, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal } from '../../components/ui/QuickModal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { fmtDateOnly, fmtEnum, sortByNameAsc } from '../../lib/utils';

const UNIVERSAL_TO_FDI: Record<number, number> = {
  1: 18, 2: 17, 3: 16, 4: 15, 5: 14, 6: 13, 7: 12, 8: 11,
  9: 21, 10: 22, 11: 23, 12: 24, 13: 25, 14: 26, 15: 27, 16: 28,
  17: 38, 18: 37, 19: 36, 20: 35, 21: 34, 22: 33, 23: 32, 24: 31,
  25: 41, 26: 42, 27: 43, 28: 44, 29: 45, 30: 46, 31: 47, 32: 48,
};

const UPPER_ARCH = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16];
const LOWER_ARCH = [32, 31, 30, 29, 28, 27, 26, 25, 24, 23, 22, 21, 20, 19, 18, 17];
const SURFACES = [
  { code: 'M', label: 'Mesial' },
  { code: 'O', label: 'Occlusal' },
  { code: 'D', label: 'Distal' },
  { code: 'B', label: 'Buccal' },
  { code: 'L', label: 'Lingual' },
];

const CDT_CODES = [
  { code: 'D1110', label: 'D1110 · Adult Prophylaxis (Scaling)' },
  { code: 'D2391', label: 'D2391 · Resin Composite (1 Surface)' },
  { code: 'D2392', label: 'D2392 · Resin Composite (2 Surfaces)' },
  { code: 'D2740', label: 'D2740 · Porcelain/Ceramic Crown' },
  { code: 'D3310', label: 'D3310 · Root Canal (Anterior)' },
  { code: 'D3330', label: 'D3330 · Root Canal (Molar)' },
  { code: 'D6010', label: 'D6010 · Surgical Implant Placement' },
  { code: 'D7140', label: 'D7140 · Simple Extraction' },
];

const COND_TONE: Record<string, 'emerald' | 'rose' | 'blue' | 'amber' | 'orange' | 'neutral'> = {
  Healthy: 'emerald',
  Caries: 'rose',
  Filled: 'blue',
  Crown: 'amber',
  Fractured: 'orange',
  Missing: 'neutral',
};

const COND_TILE: Record<string, string> = {
  Healthy: 'bg-emerald-50 border-emerald-400 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300',
  Caries: 'bg-rose-50 border-rose-500 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300',
  Filled: 'bg-blue-50 border-blue-400 text-blue-800 dark:bg-blue-950/50 dark:text-blue-300',
  Crown: 'bg-amber-50 border-amber-400 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300',
  Fractured: 'bg-orange-50 border-orange-500 text-orange-800 dark:bg-orange-950/50 dark:text-orange-300',
  Missing: 'bg-slate-200 border-slate-400 text-slate-600 line-through dark:bg-slate-800 dark:text-slate-400',
};

export function DentalPage() {
  const qc = useQueryClient();
  const [numbering, setNumbering] = useState<'UNIVERSAL' | 'FDI'>('UNIVERSAL');
  const [patientFilter, setPatientFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<any | null>(null);

  const [form, setForm] = useState({
    id: '' as string,
    patientId: '',
    toothNumber: 14,
    condition: 'Caries',
    surfaces: ['O'] as string[],
    cdtCode: 'D2391',
    procedure: 'Composite Filling',
    providerName: 'Dr. Dental Surgeon',
    status: 'PLANNED',
    xrayFile: '',
  });

  const { data: records = [], isLoading } = useQuery<any[]>({
    queryKey: ['specialty', 'dental'],
    queryFn: () => apiFetch('/specialty/dental'),
  });

  const { data: patients = [] } = useQuery<any[]>({
    queryKey: ['patients-picker'],
    queryFn: async () => {
      const r = await apiFetch<any>('/patients?limit=100');
      return Array.isArray(r) ? r : r?.items ?? [];
    },
  });

  const sortedPatients = useMemo(
    () => sortByNameAsc(patients, (p: any) => `${p.firstName} ${p.lastName}`),
    [patients],
  );

  const patientOptions = useMemo(
    () =>
      sortedPatients.map((p: any) => ({
        value: p.id,
        label: `${p.firstName} ${p.lastName}`,
        sublabel: [p.gender, p.phone].filter(Boolean).join(' · ') || 'Patient',
      })),
    [sortedPatients],
  );

  const scoped = useMemo(() => {
    return patientFilter === 'ALL' ? records : records.filter((r) => r.patientId === patientFilter);
  }, [records, patientFilter]);

  const toothMap = useMemo(() => {
    const map = new Map<number, any>();
    for (const r of scoped) {
      if (!map.has(Number(r.toothNumber))) map.set(Number(r.toothNumber), r);
    }
    return map;
  }, [scoped]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scoped.filter((r) => {
      if (!q) return true;
      return [r.patientName, r.patientCode, String(r.toothNumber), String(UNIVERSAL_TO_FDI[r.toothNumber]), r.condition, r.procedure, r.cdtCode, r.providerName]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [scoped, search]);

  const saveMut = useMutation({
    mutationFn: () =>
      form.id
        ? apiFetch(`/specialty/dental/${form.id}`, { method: 'PATCH', body: JSON.stringify(form) })
        : apiFetch('/specialty/dental', { method: 'POST', body: JSON.stringify(form) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['specialty', 'dental'] });
      setOpen(false);
      toast.success(form.id ? 'Tooth chart updated.' : 'Tooth record added.');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to save tooth record'),
  });

  const delMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/specialty/dental/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['specialty', 'dental'] });
      setDeleteTarget(null);
      toast.success('Tooth record deleted.');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to delete record'),
  });

  const openToothEditor = (toothNum: number) => {
    const existing = toothMap.get(toothNum);
    if (existing) {
      setForm({
        id: existing.id,
        patientId: existing.patientId,
        toothNumber: Number(existing.toothNumber),
        condition: existing.condition || 'Caries',
        surfaces: Array.isArray(existing.surfaces) ? existing.surfaces : [],
        cdtCode: existing.cdtCode || 'D2391',
        procedure: existing.procedure || '',
        providerName: existing.providerName || 'Dr. Dental Surgeon',
        status: existing.status || 'PLANNED',
        xrayFile: existing.xrayFile || '',
      });
    } else {
      setForm({
        id: '',
        patientId: patientFilter !== 'ALL' ? patientFilter : patients[0]?.id ?? '',
        toothNumber: toothNum,
        condition: 'Caries',
        surfaces: ['O'],
        cdtCode: 'D2391',
        procedure: 'Composite Filling',
        providerName: 'Dr. Dental Surgeon',
        status: 'PLANNED',
        xrayFile: '',
      });
    }
    setOpen(true);
  };

  const toggleSurface = (code: string) => {
    setForm((prev) => ({
      ...prev,
      surfaces: prev.surfaces.includes(code) ? prev.surfaces.filter((s) => s !== code) : [...prev.surfaces, code],
    }));
  };

  const displayNum = (universal: number) => (numbering === 'FDI' ? UNIVERSAL_TO_FDI[universal] : universal);

  const renderArch = (arch: number[], label: string) => (
    <div>
      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1.5">{label}</div>
      <div className="grid grid-cols-8 lg:grid-cols-[repeat(16,minmax(0,1fr))] gap-1.5">
        {arch.map((t) => {
          const rec = toothMap.get(t);
          const cond = rec?.condition ?? 'Healthy';
          const cls = rec ? (COND_TILE[cond] ?? COND_TILE.Healthy) : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-emerald-500';
          return (
            <button
              key={t}
              type="button"
              onClick={() => openToothEditor(t)}
              title={`Tooth #${displayNum(t)} (${numbering}) · ${rec ? `${rec.condition} — ${rec.procedure ?? ''}` : 'No finding (click to record)'}`}
              className={`flex flex-col items-center justify-center rounded-lg border-2 py-2 px-0.5 transition hover:scale-105 ${cls}`}
            >
              <span className="text-xs font-bold font-mono">{displayNum(t)}</span>
              <span className="text-[9px] leading-tight mt-0.5 truncate max-w-full">
                {rec ? cond.slice(0, 4) : '—'}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Dental / Odontogram</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Interactive Universal (1–32) / FDI tooth chart, M/O/D/B/L surface selector, CDT procedure codes, provider tracking, and X-ray attachments.
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="secondary"
            onClick={() => setNumbering(numbering === 'UNIVERSAL' ? 'FDI' : 'UNIVERSAL')}
          >
            System: {numbering === 'UNIVERSAL' ? 'Universal (1–32)' : 'FDI (11–48)'}
          </Button>
          <Button onClick={() => openToothEditor(14)}>
            <Plus className="h-4 w-4" /> Add Tooth Record
          </Button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-4"><p className="text-xs font-medium text-slate-500">Charted Findings</p><p className="text-2xl font-bold mt-1">{scoped.length}</p></Card>
        <Card className="p-4"><p className="text-xs font-medium text-rose-600">Caries / Fractured</p><p className="text-2xl font-bold text-rose-600 mt-1">{scoped.filter((r) => ['Caries', 'Fractured'].includes(r.condition)).length}</p></Card>
        <Card className="p-4"><p className="text-xs font-medium text-amber-600">Planned Procedures</p><p className="text-2xl font-bold text-amber-600 mt-1">{scoped.filter((r) => r.status === 'PLANNED').length}</p></Card>
        <Card className="p-4"><p className="text-xs font-medium text-emerald-600">Completed</p><p className="text-2xl font-bold text-emerald-600 mt-1">{scoped.filter((r) => r.status === 'COMPLETED').length}</p></Card>
      </div>

      {/* Interactive Visual Odontogram */}
      <Card className="p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Interactive Visual Tooth Chart ({numbering === 'UNIVERSAL' ? 'Universal 1–32' : 'FDI 11–48'}) — click any tooth to edit</h2>
          <Select value={patientFilter} onChange={(e) => setPatientFilter(e.target.value)} className="w-64">
            <option value="ALL">All Patients (Combined Chart)</option>
            {sortedPatients.map((p: any) => (
              <option key={p.id} value={p.id}>{p.firstName} {p.lastName}</option>
            ))}
          </Select>
        </div>
        {renderArch(UPPER_ARCH, 'Upper Arch (Maxillary · Right → Left)')}
        {renderArch(LOWER_ARCH, 'Lower Arch (Mandibular · Right → Left)')}
        <div className="flex flex-wrap gap-2 pt-1 text-[11px]">
          {Object.keys(COND_TILE).map((cond) => (
            <span key={cond} className={`inline-flex items-center px-2 py-0.5 rounded border ${COND_TILE[cond]}`}>{cond}</span>
          ))}
        </div>
      </Card>

      {/* Search */}
      <Card className="p-3">
        <div className="relative max-w-sm">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search patient, tooth #, CDT code, condition..." className="pl-9" />
        </div>
      </Card>

      {/* Table */}
      <Card className="overflow-x-auto">
        {isLoading ? (
          <p className="p-6 text-sm text-slate-500">Loading dental chart records...</p>
        ) : (
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 bg-slate-50 dark:bg-slate-800/50">
                <th className="px-3.5 py-2.5">Patient</th>
                <th className="px-3.5 py-2.5">Tooth #</th>
                <th className="px-3.5 py-2.5">Condition / Surfaces</th>
                <th className="px-3.5 py-2.5">CDT Code &amp; Procedure</th>
                <th className="px-3.5 py-2.5">Provider / X-Ray</th>
                <th className="px-3.5 py-2.5">Status / Updated</th>
                <th className="px-3.5 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r: any) => (
                <tr key={r.id} className="border-b border-slate-100 dark:border-slate-800/60 align-top">
                  <td className="px-3.5 py-2.5">
                    <div className="font-medium">{r.patientName}</div>
                  </td>
                  <td className="px-3.5 py-2.5 font-mono text-xs whitespace-nowrap">
                    <div className="font-bold text-sm">#{displayNum(r.toothNumber)}</div>
                    <div className="text-slate-500">
                      {numbering === 'UNIVERSAL' ? `FDI ${UNIVERSAL_TO_FDI[r.toothNumber] ?? '—'}` : `Univ #${r.toothNumber}`}
                    </div>
                  </td>
                  <td className="px-3.5 py-2.5 space-y-1">
                    <Badge tone={COND_TONE[r.condition] ?? 'neutral'}>{r.condition}</Badge>
                    <div className="flex gap-1 flex-wrap">
                      {(Array.isArray(r.surfaces) && r.surfaces.length > 0 ? r.surfaces : ['—']).map((s: string) => (
                        <span key={s} className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">{s}</span>
                      ))}
                    </div>
                  </td>
                  <td className="px-3.5 py-2.5 text-xs">
                    <div className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">{r.cdtCode ?? 'D1110'}</div>
                    <div className="text-slate-700 dark:text-slate-300">{r.procedure || 'Routine Check'}</div>
                  </td>
                  <td className="px-3.5 py-2.5 text-xs">
                    <div>{r.providerName ?? 'Dental Surgeon'}</div>
                    {r.xrayFile && (
                      <div className="inline-flex items-center gap-1 text-blue-600 mt-0.5">
                        <FileImage className="h-3 w-3" /> {r.xrayFile}
                      </div>
                    )}
                  </td>
                  <td className="px-3.5 py-2.5 space-y-1">
                    <Badge tone={r.status === 'COMPLETED' ? 'emerald' : r.status === 'IN_PROGRESS' ? 'blue' : 'amber'}>
                      {fmtEnum(r.status ?? 'PLANNED')}
                    </Badge>
                    <div className="text-[11px] text-slate-500">{fmtDateOnly(r.updatedAt)}</div>
                  </td>
                  <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                    <div className="inline-flex gap-1.5">
                      <Button variant="secondary" className="px-2.5 py-1 text-xs" onClick={() => openToothEditor(Number(r.toothNumber))}>Edit</Button>
                      <Button variant="ghost" className="px-2 py-1 text-xs text-rose-600" onClick={() => setDeleteTarget(r)}><Trash2 className="h-3.5 w-3.5" /></Button>
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr><td colSpan={7} className="px-4 py-8 text-center text-sm text-slate-500">No dental records found.</td></tr>
              )}
            </tbody>
          </table>
        )}
      </Card>

      {/* Tooth Record Modal */}
      {open && (
        <QuickModal title={`${form.id ? 'Edit' : 'New'} Tooth Record · #${displayNum(form.toothNumber)} (${numbering})`} onClose={() => setOpen(false)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); saveMut.mutate(); }}>
            {!form.id && (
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
            )}
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Tooth (Universal)</label>
                <Input type="number" min={1} max={32} value={form.toothNumber} onChange={(e) => setForm({ ...form, toothNumber: Number(e.target.value) })} disabled={Boolean(form.id)} />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Condition</label>
                <Select value={form.condition} onChange={(e) => setForm({ ...form, condition: e.target.value })}>
                  {['Caries', 'Crown', 'Filled', 'Fractured', 'Healthy', 'Missing'].map((c) => <option key={c}>{c}</option>)}
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Status</label>
                <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                  <option value="COMPLETED">Completed</option>
                  <option value="IN_PROGRESS">In Progress</option>
                  <option value="PLANNED">Planned</option>
                </Select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Tooth Surfaces (M / O / D / B / L)</label>
              <div className="flex flex-wrap gap-2">
                {SURFACES.map((s) => {
                  const checked = form.surfaces.includes(s.code);
                  return (
                    <label
                      key={s.code}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs cursor-pointer ${checked ? 'bg-emerald-50 border-emerald-500 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300' : 'border-slate-200 dark:border-slate-700'}`}
                    >
                      <input type="checkbox" checked={checked} onChange={() => toggleSurface(s.code)} className="sr-only" />
                      <span className="font-mono font-bold">{s.code}</span>
                      <span>{s.label}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">CDT Code</label>
                <Select
                  value={form.cdtCode}
                  onChange={(e) => {
                    const found = CDT_CODES.find((c) => c.code === e.target.value);
                    setForm({ ...form, cdtCode: e.target.value, procedure: found ? found.label.split(' · ')[1] : form.procedure });
                  }}
                >
                  {CDT_CODES.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}
                </Select>
              </div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Procedure</label><Input value={form.procedure} onChange={(e) => setForm({ ...form, procedure: e.target.value })} /></div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Provider</label><Input value={form.providerName} onChange={(e) => setForm({ ...form, providerName: e.target.value })} /></div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">X-Ray Attachment</label>
                <Input
                  type="file"
                  accept="image/*,.pdf,.dcm"
                  onChange={(e) => setForm({ ...form, xrayFile: e.target.files?.[0]?.name || form.xrayFile })}
                />
                {form.xrayFile && <p className="text-[11px] text-blue-600 mt-0.5 truncate">{form.xrayFile}</p>}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={saveMut.isPending}>Save Tooth Record</Button>
            </div>
          </form>
        </QuickModal>
      )}

      {/* Delete Confirm Modal */}
      {deleteTarget && (
        <QuickModal title="Delete Tooth Record" onClose={() => setDeleteTarget(null)}>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Delete record for tooth <strong>#{deleteTarget.toothNumber}</strong> ({deleteTarget.patientName})? This cannot be undone.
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
