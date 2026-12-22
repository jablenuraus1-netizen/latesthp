import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Contrast, Download, Eye, Plus, Ruler, Search, ZoomIn, ZoomOut } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch, downloadAuthedFile } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal } from '../../components/ui/QuickModal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { fmtDateOnly, fmtEnum, sortByNameAsc } from '../../lib/utils';

const STATUS_TONE: Record<string, 'emerald' | 'teal' | 'blue' | 'amber' | 'indigo' | 'rose'> = {
  APPROVED: 'emerald',
  REPORTED: 'teal',
  PERFORMED: 'indigo',
  SCHEDULED: 'blue',
  ORDERED: 'amber',
  CANCELLED: 'rose',
};

export function RisPacsPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [modFilter, setModFilter] = useState('ALL');
  const [open, setOpen] = useState(false);
  const [viewer, setViewer] = useState<any | null>(null);
  const [zoom, setZoom] = useState(100);
  const [contrast, setContrast] = useState(110);
  const [invert, setInvert] = useState(false);
  const [measureMode, setMeasureMode] = useState(false);

  const [form, setForm] = useState({
    patientId: '',
    modality: 'CT',
    studyName: 'CT Chest w/ Contrast',
    referringMd: 'Dr. Attending Physician',
    radiologistName: 'Dr. Senior Radiologist',
    seriesCount: '4',
    imageCount: '248',
    status: 'PERFORMED',
    keyFinding: 'No acute pulmonary embolism or consolidation.',
    reportText: '',
  });

  const { data: rows = [], isLoading } = useQuery<any[]>({
    queryKey: ['ops', 'ris-pacs'],
    queryFn: () => apiFetch('/ops/ris-pacs'),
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
      if (modFilter !== 'ALL' && r.modality !== modFilter) return false;
      if (!q) return true;
      return [r.patientName, r.patientCode, r.accessionNumber, r.studyName, r.modality, r.referringMd, r.radiologistName, r.keyFinding]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [rows, search, modFilter]);

  const saveMut = useMutation({
    mutationFn: () => apiFetch('/ops/ris-pacs', { method: 'POST', body: JSON.stringify(form) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ops', 'ris-pacs'] });
      setOpen(false);
      toast.success('Imaging study archived in RIS/PACS.');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to archive study'),
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">RIS / PACS Archive</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Accession-tracked imaging studies, series/image counts, referring &amp; reporting physicians, simulated DICOM viewer, and PDF report export.
          </p>
        </div>
        <Button onClick={() => { setForm({ ...form, patientId: patients[0]?.id ?? '' }); setOpen(true); }}>
          <Plus className="h-4 w-4" /> Archive Imaging Study
        </Button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-4"><p className="text-xs font-medium text-slate-500">Total Studies</p><p className="text-2xl font-bold mt-1">{rows.length}</p></Card>
        <Card className="p-4"><p className="text-xs font-medium text-emerald-600">Reported / Approved</p><p className="text-2xl font-bold text-emerald-600 mt-1">{rows.filter((r) => ['REPORTED', 'APPROVED'].includes(r.status)).length}</p></Card>
        <Card className="p-4"><p className="text-xs font-medium text-blue-600">CT / MRI Studies</p><p className="text-2xl font-bold text-blue-600 mt-1">{rows.filter((r) => ['CT', 'MRI'].includes(r.modality)).length}</p></Card>
        <Card className="p-4"><p className="text-xs font-medium text-indigo-600">Total Images Archived</p><p className="text-2xl font-bold text-indigo-600 mt-1">{rows.reduce((s, r) => s + Number(r.imageCount ?? 0), 0)}</p></Card>
      </div>

      {/* Filters */}
      <Card className="p-3 flex flex-wrap gap-2.5">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search patient, accession #, study, finding..." className="pl-9" />
        </div>
        <Select value={modFilter} onChange={(e) => setModFilter(e.target.value)} className="w-40">
          <option value="ALL">All Modalities</option>
          <option value="CT">CT</option>
          <option value="MAMMOGRAM">Mammogram</option>
          <option value="MRI">MRI</option>
          <option value="ULTRASOUND">Ultrasound</option>
          <option value="XRAY">X-Ray</option>
        </Select>
      </Card>

      {/* Table */}
      <Card className="overflow-x-auto">
        {isLoading ? (
          <p className="p-6 text-sm text-slate-500">Loading RIS/PACS archive...</p>
        ) : (
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 bg-slate-50 dark:bg-slate-800/50">
                <th className="px-3.5 py-2.5">Study Date</th>
                <th className="px-3.5 py-2.5">Patient</th>
                <th className="px-3.5 py-2.5">Modality / Study</th>
                <th className="px-3.5 py-2.5">Referring / Radiologist</th>
                <th className="px-3.5 py-2.5">Key Finding</th>
                <th className="px-3.5 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r: any) => (
                <tr key={r.id} className="border-b border-slate-100 dark:border-slate-800/60 align-top">
                  <td className="px-3.5 py-3 whitespace-nowrap">
                    <div className="font-medium text-xs text-slate-700 dark:text-slate-300">{fmtDateOnly(r.studyDate)}</div>
                  </td>
                  <td className="px-3.5 py-3">
                    <div className="font-medium">{r.patientName}</div>
                  </td>
                  <td className="px-3.5 py-3 text-xs space-y-1">
                    <div className="flex items-center gap-1.5">
                      <Badge tone="blue">{r.modality}</Badge>
                      <Badge tone={STATUS_TONE[r.status] ?? 'neutral'}>{fmtEnum(r.status)}</Badge>
                    </div>
                    <div className="font-semibold text-slate-800 dark:text-slate-200">{r.studyName}</div>
                    <div className="text-[11px] font-mono text-slate-500">{r.seriesCount} series · {r.imageCount} images</div>
                  </td>
                  <td className="px-3.5 py-3 text-xs whitespace-nowrap">
                    <div><span className="text-slate-500">Ref:</span> {r.referringMd}</div>
                    <div><span className="text-slate-500">Rad:</span> {r.radiologistName}</div>
                  </td>
                  <td className="px-3.5 py-3 text-xs max-w-[260px] text-slate-700 dark:text-slate-300">
                    {r.keyFinding}
                  </td>
                  <td className="px-3.5 py-3 text-right whitespace-nowrap">
                    <div className="inline-flex gap-1.5">
                      <Button variant="secondary" className="px-2.5 py-1 text-xs" onClick={() => { setViewer(r); setZoom(100); setContrast(110); setInvert(false); setMeasureMode(false); }}>
                        <Eye className="h-3.5 w-3.5" /> Viewer
                      </Button>
                      <Button
                        variant="secondary"
                        className="px-2.5 py-1 text-xs"
                        onClick={() => downloadAuthedFile(`/ops/ris-pacs/${r.id}/pdf`, `report-${r.accessionNumber}.pdf`).catch(() => toast.error('Failed to download PDF'))}
                      >
                        <Download className="h-3.5 w-3.5" /> PDF
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr><td colSpan={6} className="px-4 py-8 text-center text-sm text-slate-500">No imaging studies found.</td></tr>
              )}
            </tbody>
          </table>
        )}
      </Card>

      {/* Simulated DICOM Viewer Modal */}
      {viewer && (
        <QuickModal title={`DICOM Viewer · ${viewer.studyName} (${viewer.modality})`} onClose={() => setViewer(null)}>
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1.5">
                <Button variant="secondary" className="px-2 py-1 text-xs" onClick={() => setZoom(Math.min(220, zoom + 20))}><ZoomIn className="h-3.5 w-3.5" /></Button>
                <Button variant="secondary" className="px-2 py-1 text-xs" onClick={() => setZoom(Math.max(60, zoom - 20))}><ZoomOut className="h-3.5 w-3.5" /></Button>
                <Button variant="secondary" className="px-2 py-1 text-xs" onClick={() => setInvert(!invert)}><Contrast className="h-3.5 w-3.5" /> Invert</Button>
                <Button variant="secondary" className={`px-2 py-1 text-xs ${measureMode ? 'border-emerald-500 text-emerald-700' : ''}`} onClick={() => setMeasureMode(!measureMode)}><Ruler className="h-3.5 w-3.5" /> Caliper</Button>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-slate-500">Contrast</span>
                <input type="range" min={60} max={180} value={contrast} onChange={(e) => setContrast(Number(e.target.value))} className="w-24" />
              </div>
            </div>

            <div className={`relative h-72 rounded-xl overflow-hidden border border-slate-700 flex items-center justify-center ${invert ? 'bg-slate-200 text-slate-900' : 'bg-slate-950 text-emerald-300'}`}>
              {/* Simulated DICOM Frame */}
              <div
                style={{ transform: `scale(${zoom / 100})`, filter: `contrast(${contrast}%)` }}
                className="transition-transform flex items-center justify-center"
              >
                <svg width="240" height="220" viewBox="0 0 240 220" className="opacity-90">
                  <ellipse cx="120" cy="110" rx="88" ry="92" fill="none" stroke={invert ? '#334155' : '#94a3b8'} strokeWidth="2.5" strokeDasharray="4 2" />
                  <ellipse cx="86" cy="108" rx="34" ry="56" fill={invert ? '#cbd5e1' : '#1e293b'} stroke={invert ? '#475569' : '#e2e8f0'} strokeWidth="2" />
                  <ellipse cx="154" cy="108" rx="34" ry="56" fill={invert ? '#cbd5e1' : '#1e293b'} stroke={invert ? '#475569' : '#e2e8f0'} strokeWidth="2" />
                  <rect x="112" y="34" width="16" height="145" rx="6" fill={invert ? '#64748b' : '#475569'} opacity="0.6" />
                  {measureMode && (
                    <g>
                      <line x1="60" y1="120" x2="178" y2="120" stroke="#10b981" strokeWidth="2" />
                      <circle cx="60" cy="120" r="3" fill="#10b981" />
                      <circle cx="178" cy="120" r="3" fill="#10b981" />
                      <text x="119" y="113" textAnchor="middle" fill="#10b981" fontSize="11" fontFamily="monospace">42.6 mm</text>
                    </g>
                  )}
                </svg>
              </div>
              <div className="absolute top-2.5 left-3 text-[10px] font-mono leading-tight opacity-85">
                <div>{viewer.patientName}</div>
                <div>{viewer.studyName}</div>
              </div>
              <div className="absolute bottom-2.5 left-3 text-[10px] font-mono opacity-85">
                Zoom: {zoom}% · Series 1/{viewer.seriesCount} · Img 1/{viewer.imageCount}
              </div>
              <div className="absolute bottom-2.5 right-3 text-[10px] font-mono opacity-85">
                {fmtDateOnly(viewer.studyDate)}
              </div>
            </div>

            <div className="text-xs bg-slate-50 dark:bg-slate-800/50 rounded-lg p-3 space-y-1">
              <div><strong>Key Finding:</strong> {viewer.keyFinding}</div>
              <div className="text-slate-500"><strong>Radiologist:</strong> {viewer.radiologistName} · <strong>Referring:</strong> {viewer.referringMd}</div>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setViewer(null)}>Close</Button>
              <Button onClick={() => downloadAuthedFile(`/ops/ris-pacs/${viewer.id}/pdf`, `report-${viewer.accessionNumber}.pdf`)}><Download className="h-4 w-4" /> Export Report PDF</Button>
            </div>
          </div>
        </QuickModal>
      )}

      {/* Archive Study Modal */}
      {open && (
        <QuickModal title="Archive Imaging Study" onClose={() => setOpen(false)}>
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
                <label className="block text-xs font-medium text-slate-600 mb-1">Modality</label>
                <Select value={form.modality} onChange={(e) => setForm({ ...form, modality: e.target.value })}>
                  <option value="CT">CT</option><option value="MAMMOGRAM">Mammogram</option><option value="MRI">MRI</option><option value="ULTRASOUND">Ultrasound</option><option value="XRAY">X-Ray</option>
                </Select>
              </div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Study Name *</label><Input required value={form.studyName} onChange={(e) => setForm({ ...form, studyName: e.target.value })} /></div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Referring MD</label><Input value={form.referringMd} onChange={(e) => setForm({ ...form, referringMd: e.target.value })} /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Radiologist</label><Input value={form.radiologistName} onChange={(e) => setForm({ ...form, radiologistName: e.target.value })} /></div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Series Count</label><Input type="number" value={form.seriesCount} onChange={(e) => setForm({ ...form, seriesCount: e.target.value })} /></div>
              <div><label className="block text-xs font-medium text-slate-600 mb-1">Image Count</label><Input type="number" value={form.imageCount} onChange={(e) => setForm({ ...form, imageCount: e.target.value })} /></div>
            </div>
            <div><label className="block text-xs font-medium text-slate-600 mb-1">Key Finding</label><Input value={form.keyFinding} onChange={(e) => setForm({ ...form, keyFinding: e.target.value })} /></div>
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
