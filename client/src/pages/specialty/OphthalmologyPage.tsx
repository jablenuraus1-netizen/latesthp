import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Eye, Plus, Printer, Search } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal } from '../../components/ui/QuickModal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { fmtDateOnly, sortByNameAsc } from '../../lib/utils';

export function OphthalmologyPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [iopFilter, setIopFilter] = useState<'ALL' | 'ELEVATED'>('ALL');
  const [open, setOpen] = useState(false);
  const [printTarget, setPrintTarget] = useState<any | null>(null);

  const [form, setForm] = useState({
    patientId: '',
    ucvaRight: '6/9',
    ucvaLeft: '6/12',
    bcvaRight: '6/6',
    bcvaLeft: '6/6',
    iopRight: '15',
    iopLeft: '16',
    odSphere: '-0.75',
    odCyl: '-0.50',
    odAxis: '90',
    odAdd: '+1.00',
    osSphere: '-1.25',
    osCyl: '-0.25',
    osAxis: '180',
    osAdd: '+1.00',
    pdMm: '63',
    slitLampNotes: 'Clear cornea, deep quiet anterior chamber, clear lens OU.',
    fundusNotes: 'Pink optic disc, C/D ratio 0.3, normal macula and retinal vessels OU.',
    examiner: 'Dr. Ophthalmology Consultant',
  });

  const { data: rows = [], isLoading } = useQuery<any[]>({
    queryKey: ['specialty', 'ophthalmology'],
    queryFn: () => apiFetch('/specialty/ophthalmology'),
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
    return rows.filter((r) => {
      if (iopFilter === 'ELEVATED' && !r.elevatedIop) return false;
      if (!q) return true;
      return [r.patientName, r.patientCode, r.prescription, r.slitLampNotes, r.fundusNotes, r.examiner]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [rows, search, iopFilter]);

  const saveMut = useMutation({
    mutationFn: () => apiFetch('/specialty/ophthalmology', { method: 'POST', body: JSON.stringify(form) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['specialty', 'ophthalmology'] });
      setOpen(false);
      toast.success('Ophthalmology exam & refraction Rx saved.');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to save eye exam'),
  });

  const elevatedCount = rows.filter((r) => r.elevatedIop).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Ophthalmology / Refraction</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Visual acuity (UCVA/BCVA), tonometry with &gt;21 mmHg elevated-IOP alerts, structured OD/OS refraction Rx, slit-lamp &amp; fundus notes, and printable prescriptions.
          </p>
        </div>
        <Button onClick={() => { setForm({ ...form, patientId: patients[0]?.id ?? '' }); setOpen(true); }}>
          <Plus className="h-4 w-4" /> New Eye Exam
        </Button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 print:hidden">
        <Card className="p-4"><p className="text-xs font-medium text-slate-500">Total Eye Exams</p><p className="text-2xl font-bold mt-1">{rows.length}</p></Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-rose-600">Elevated IOP (&gt;21 mmHg)</p>
          <p className="text-2xl font-bold text-rose-600 mt-1">{elevatedCount}</p>
          <p className="text-[11px] text-slate-500">Glaucoma screening alert</p>
        </Card>
        <Card className="p-4"><p className="text-xs font-medium text-emerald-600">Normal IOP (≤21 mmHg)</p><p className="text-2xl font-bold text-emerald-600 mt-1">{rows.length - elevatedCount}</p></Card>
        <Card className="p-4"><p className="text-xs font-medium text-blue-600">Distinct Rx Issued</p><p className="text-2xl font-bold text-blue-600 mt-1">{new Set(rows.map((r) => r.prescription).filter(Boolean)).size}</p></Card>
      </div>

      {/* Filters */}
      <Card className="p-3 flex flex-wrap gap-2.5 print:hidden">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search patient, Rx, slit-lamp, fundus..." className="pl-9" />
        </div>
        <Select value={iopFilter} onChange={(e) => setIopFilter(e.target.value as 'ALL' | 'ELEVATED')} className="w-52">
          <option value="ALL">All IOP Readings</option>
          <option value="ELEVATED">Elevated IOP (&gt;21 mmHg)</option>
        </Select>
      </Card>

      {/* Table */}
      <Card className="overflow-x-auto print:hidden">
        {isLoading ? (
          <p className="p-6 text-sm text-slate-500">Loading ophthalmology exams...</p>
        ) : (
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[10px] uppercase text-slate-500 bg-slate-50 dark:bg-slate-800/50">
                <th className="px-2 py-2">Patient / Date</th>
                <th className="px-2 py-2">UCVA / BCVA</th>
                <th className="px-2 py-2">IOP (mmHg)</th>
                <th className="px-2 py-2">Refraction Rx (OD / OS)</th>
                <th className="px-2 py-2">Slit-Lamp / Fundus</th>
                <th className="px-2 py-2 text-right">Rx</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r: any) => (
                <tr key={r.id} className="border-b border-slate-100 dark:border-slate-800/60 align-top">
                  <td className="px-2 py-2 leading-tight">
                    <div className="font-medium text-slate-900 dark:text-slate-100">{r.patientName}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">{fmtDateOnly(r.recordedAt)}</div>
                  </td>
                  <td className="px-2 py-2 text-[11px] font-mono leading-tight">
                    <div>U: OD {r.ucvaRight || r.vaRight || '—'} · OS {r.ucvaLeft || r.vaLeft || '—'}</div>
                    <div className="text-emerald-700 dark:text-emerald-400">B: OD {r.bcvaRight || r.vaRight || '—'} · OS {r.bcvaLeft || r.vaLeft || '—'}</div>
                  </td>
                  <td className="px-2 py-2 text-[11px] space-y-1 leading-tight">
                    <div className={`font-mono font-semibold ${r.elevatedIop ? 'text-rose-600' : 'text-slate-700 dark:text-slate-200'}`}>
                      OD {r.iopRight ?? '—'} · OS {r.iopLeft ?? '—'}
                    </div>
                    {r.elevatedIop ? (
                      <Badge tone="rose" className="whitespace-nowrap"><AlertTriangle className="h-3 w-3 mr-0.5" /> Elevated (&gt;21)</Badge>
                    ) : (
                      <Badge tone="emerald">Normal</Badge>
                    )}
                  </td>
                  <td className="px-2 py-2 text-[11px] font-mono leading-tight">
                    <div><strong>OD:</strong> {r.odSphere || 'Plano'} / {r.odCyl || '—'} × {r.odAxis ? `${r.odAxis}°` : '—'} {r.odAdd ? `Add ${r.odAdd}` : ''}</div>
                    <div><strong>OS:</strong> {r.osSphere || 'Plano'} / {r.osCyl || '—'} × {r.osAxis ? `${r.osAxis}°` : '—'} {r.osAdd ? `Add ${r.osAdd}` : ''}</div>
                    <div className="text-slate-500 mt-0.5">PD: {r.pdMm ? `${r.pdMm} mm` : '—'}</div>
                  </td>
                  <td className="px-2 py-2 text-[11px] max-w-[200px] space-y-0.5 leading-tight">
                    <div><span className="font-semibold text-slate-700 dark:text-slate-200">Slit:</span> {r.slitLampNotes || 'Clear media OU.'}</div>
                    <div><span className="font-semibold text-slate-700 dark:text-slate-200">Fundus:</span> {r.fundusNotes || 'Normal disc & macula OU.'}</div>
                  </td>
                  <td className="px-2 py-2 text-right whitespace-nowrap">
                    <Button variant="secondary" className="px-2 py-1 text-[11px]" onClick={() => setPrintTarget(r)}>
                      <Printer className="h-3 w-3" /> Print Rx
                    </Button>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr><td colSpan={6} className="px-4 py-8 text-center text-sm text-slate-500">No ophthalmology records found.</td></tr>
              )}
            </tbody>
          </table>
        )}
      </Card>

      {/* New Eye Exam Modal */}
      {open && (
        <QuickModal title="New Ophthalmology Exam" onClose={() => setOpen(false)}>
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
            <div className="grid grid-cols-4 gap-2">
              <div><label className="block text-[11px] text-slate-500 mb-0.5">UCVA OD</label><Input value={form.ucvaRight} onChange={(e) => setForm({ ...form, ucvaRight: e.target.value })} /></div>
              <div><label className="block text-[11px] text-slate-500 mb-0.5">UCVA OS</label><Input value={form.ucvaLeft} onChange={(e) => setForm({ ...form, ucvaLeft: e.target.value })} /></div>
              <div><label className="block text-[11px] text-slate-500 mb-0.5">BCVA OD</label><Input value={form.bcvaRight} onChange={(e) => setForm({ ...form, bcvaRight: e.target.value })} /></div>
              <div><label className="block text-[11px] text-slate-500 mb-0.5">BCVA OS</label><Input value={form.bcvaLeft} onChange={(e) => setForm({ ...form, bcvaLeft: e.target.value })} /></div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div><label className="block text-xs font-medium text-slate-600 mb-1">IOP OD (mmHg)</label><Input type="number" value={form.iopRight} onChange={(e) => setForm({ ...form, iopRight: e.target.value })} /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">IOP OS (mmHg)</label><Input type="number" value={form.iopLeft} onChange={(e) => setForm({ ...form, iopLeft: e.target.value })} /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">PD (mm)</label><Input value={form.pdMm} onChange={(e) => setForm({ ...form, pdMm: e.target.value })} /></div>
            </div>
            {(Number(form.iopRight) > 21 || Number(form.iopLeft) > 21) && (
              <p className="text-xs text-rose-700 bg-rose-50 dark:bg-rose-950/40 rounded-lg px-3 py-1.5 flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5" /> Elevated IOP (&gt;21 mmHg) alert will be flagged on save.
              </p>
            )}
            <div className="rounded-lg border border-slate-200 dark:border-slate-700 p-2.5 space-y-2">
              <div className="text-xs font-semibold">Refraction Rx</div>
              <div className="grid grid-cols-5 gap-1.5 items-center text-[11px]">
                <span className="font-bold">OD</span>
                <Input placeholder="Sph" value={form.odSphere} onChange={(e) => setForm({ ...form, odSphere: e.target.value })} />
                <Input placeholder="Cyl" value={form.odCyl} onChange={(e) => setForm({ ...form, odCyl: e.target.value })} />
                <Input placeholder="Axis" value={form.odAxis} onChange={(e) => setForm({ ...form, odAxis: e.target.value })} />
                <Input placeholder="Add" value={form.odAdd} onChange={(e) => setForm({ ...form, odAdd: e.target.value })} />
                <span className="font-bold">OS</span>
                <Input placeholder="Sph" value={form.osSphere} onChange={(e) => setForm({ ...form, osSphere: e.target.value })} />
                <Input placeholder="Cyl" value={form.osCyl} onChange={(e) => setForm({ ...form, osCyl: e.target.value })} />
                <Input placeholder="Axis" value={form.osAxis} onChange={(e) => setForm({ ...form, osAxis: e.target.value })} />
                <Input placeholder="Add" value={form.osAdd} onChange={(e) => setForm({ ...form, osAdd: e.target.value })} />
              </div>
            </div>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Slit-Lamp Notes</label><Input value={form.slitLampNotes} onChange={(e) => setForm({ ...form, slitLampNotes: e.target.value })} /></div>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Fundus Notes</label><Input value={form.fundusNotes} onChange={(e) => setForm({ ...form, fundusNotes: e.target.value })} /></div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={saveMut.isPending}>Save Exam &amp; Rx</Button>
            </div>
          </form>
        </QuickModal>
      )}

      {/* Printable Rx Modal */}
      {printTarget && (
        <QuickModal title="Optical Prescription" onClose={() => setPrintTarget(null)}>
          <div className="space-y-4 text-sm">
            <div className="flex items-start justify-between border-b border-slate-200 dark:border-slate-700 pb-3">
              <div>
                <div className="flex items-center gap-2 font-bold text-lg text-emerald-700 dark:text-emerald-400">
                  <Eye className="h-5 w-5" /> Evercare Eye Care
                </div>
                <p className="text-xs text-slate-500">Structured Spectacle Refraction Prescription</p>
              </div>
              <div className="text-right text-xs text-slate-500">
                <div>Date: <strong>{fmtDateOnly(printTarget.recordedAt)}</strong></div>
                <div>Examiner: {printTarget.examiner || 'Ophthalmologist'}</div>
              </div>
            </div>
            <div className="text-xs">
              <strong>Patient:</strong> {printTarget.patientName}
            </div>
            <table className="w-full text-xs border border-slate-300 dark:border-slate-700 text-center">
              <thead className="bg-slate-100 dark:bg-slate-800">
                <tr>
                  <th className="border p-2">Eye</th>
                  <th className="border p-2">Sphere</th>
                  <th className="border p-2">Cylinder</th>
                  <th className="border p-2">Axis</th>
                  <th className="border p-2">Add</th>
                  <th className="border p-2">BCVA</th>
                </tr>
              </thead>
              <tbody className="font-mono">
                <tr>
                  <td className="border p-2 font-bold">OD (Right)</td>
                  <td className="border p-2">{printTarget.odSphere || 'Plano'}</td>
                  <td className="border p-2">{printTarget.odCyl || '—'}</td>
                  <td className="border p-2">{printTarget.odAxis ? `${printTarget.odAxis}°` : '—'}</td>
                  <td className="border p-2">{printTarget.odAdd || '—'}</td>
                  <td className="border p-2">{printTarget.bcvaRight || printTarget.vaRight || '—'}</td>
                </tr>
                <tr>
                  <td className="border p-2 font-bold">OS (Left)</td>
                  <td className="border p-2">{printTarget.osSphere || 'Plano'}</td>
                  <td className="border p-2">{printTarget.osCyl || '—'}</td>
                  <td className="border p-2">{printTarget.osAxis ? `${printTarget.osAxis}°` : '—'}</td>
                  <td className="border p-2">{printTarget.osAdd || '—'}</td>
                  <td className="border p-2">{printTarget.bcvaLeft || printTarget.vaLeft || '—'}</td>
                </tr>
              </tbody>
            </table>
            <div className="flex justify-between text-xs">
              <span><strong>PD:</strong> {printTarget.pdMm ? `${printTarget.pdMm} mm` : '—'}</span>
              <span><strong>IOP:</strong> OD {printTarget.iopRight ?? '—'} mmHg · OS {printTarget.iopLeft ?? '—'} mmHg</span>
            </div>
            <div className="text-xs space-y-1 border-t border-slate-200 dark:border-slate-700 pt-2">
              <p><strong>Slit-Lamp:</strong> {printTarget.slitLampNotes || 'Clear media OU.'}</p>
              <p><strong>Fundus:</strong> {printTarget.fundusNotes || 'Normal disc and macula OU.'}</p>
            </div>
            <div className="flex justify-end gap-2 pt-2 print:hidden">
              <Button variant="secondary" onClick={() => setPrintTarget(null)}>Close</Button>
              <Button onClick={() => window.print()}><Printer className="h-4 w-4" /> Print Rx</Button>
            </div>
          </div>
        </QuickModal>
      )}
    </div>
  );
}
