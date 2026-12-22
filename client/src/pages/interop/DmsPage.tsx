import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Download,
  Eye,
  FileText,
  Lock,
  Plus,
  Search,
  Shield,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal } from '../../components/ui/QuickModal';
import { PhotoUploader } from '../../components/ui/PhotoUploader';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { downloadCsvFile, fmtDateOnly, fmtEnum, sortByNameAsc } from '../../lib/utils';

const CATEGORIES = [
  'Clinical Reports',
  'Consent Scans',
  'Discharge Summaries',
  'Immunization Records',
  'Insurance Policies',
  'Lab PDFs',
  'SOPs',
] as const;

const RETENTION_LABEL: Record<string, string> = {
  ACTIVE: 'Active',
  EXPIRING_SOON: 'Expiring Soon',
  EXPIRED: 'Expired',
  LEGAL_HOLD: 'Legal Hold',
};

const RETENTION_TONE: Record<string, 'emerald' | 'amber' | 'rose' | 'indigo'> = {
  ACTIVE: 'emerald',
  EXPIRING_SOON: 'amber',
  EXPIRED: 'rose',
  LEGAL_HOLD: 'indigo',
};

const ACCESS_LABEL: Record<string, string> = {
  RESTRICTED_PHI: 'Restricted PHI',
  CLINICAL_TEAM: 'Clinical Team',
  ADMIN_ONLY: 'Admin Only',
  PUBLIC_STAFF: 'All Staff',
};

const ACCESS_TONE: Record<string, 'rose' | 'blue' | 'amber' | 'neutral'> = {
  RESTRICTED_PHI: 'rose',
  CLINICAL_TEAM: 'blue',
  ADMIN_ONLY: 'amber',
  PUBLIC_STAFF: 'neutral',
};

function fmtSize(kb: number): string {
  return kb >= 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb} KB`;
}

export function DmsPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('ALL');
  const [accessFilter, setAccessFilter] = useState('ALL');
  const [retFilter, setRetFilter] = useState('ALL');
  const [selected, setSelected] = useState<any | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [docPreview, setDocPreview] = useState<{ title: string; url: string } | null>(null);

  const [form, setForm] = useState({
    title: '',
    category: 'Discharge Summaries',
    patientId: '',
    accessLevel: 'RESTRICTED_PHI',
    retentionYears: '7',
    department: 'Clinical Records',
    legalHold: false,
    summary: '',
    fileUrl: '',
    mimeType: 'application/pdf',
  });

  const { data, isLoading, isError, refetch } = useQuery<any>({
    queryKey: ['enterprise', 'dms'],
    queryFn: () => apiFetch('/enterprise/dms'),
  });

  const documents: any[] = data?.documents ?? [];
  const patients: any[] = data?.patients ?? [];
  const summary = data?.summary ?? {};

  const patientOptions = useMemo(
    () => [
      { value: '', label: 'Institutional / No Patient', sublabel: 'Hospital-wide document' },
      ...sortByNameAsc(
        patients.map((p: any) => ({
          value: p.id,
          label: `${p.firstName} ${p.lastName}`,
          sublabel: [p.gender, p.phone].filter(Boolean).join(' · ') || 'Patient',
        })),
        (x) => x.label,
      ),
    ],
    [patients],
  );

  const invalidate = () => qc.invalidateQueries({ queryKey: ['enterprise', 'dms'] });

  const createMut = useMutation({
    mutationFn: () => apiFetch('/enterprise/dms', {
      method: 'POST',
      body: JSON.stringify({
        ...form,
        patientId: form.patientId || null,
        retentionYears: Number(form.retentionYears || 7),
        fileUrl: form.fileUrl.trim() || undefined,
      }),
    }),
    onSuccess: () => {
      invalidate();
      setNewOpen(false);
      setForm({
        title: '',
        category: 'Discharge Summaries',
        patientId: '',
        accessLevel: 'RESTRICTED_PHI',
        retentionYears: '7',
        department: 'Clinical Records',
        legalHold: false,
        summary: '',
        fileUrl: '',
        mimeType: 'application/pdf',
      });
      toast.success('Document registered in repository.');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to upload document'),
  });

  const patchMut = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Record<string, unknown> }) =>
      apiFetch(`/enterprise/dms/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    onSuccess: (_data, vars) => {
      invalidate();
      if (!('fileUrl' in vars.payload)) {
        setSelected(null);
      }
      toast.success('Document metadata updated.');
    },
    onError: (e: any) => toast.error(e?.message || 'Update failed'),
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return documents.filter((d) => {
      if (catFilter !== 'ALL' && d.category !== catFilter) return false;
      if (accessFilter !== 'ALL' && d.accessLevel !== accessFilter) return false;
      if (retFilter !== 'ALL' && d.retentionTag !== retFilter) return false;
      if (!q) return true;
      return [d.docCode, d.title, d.category, d.patientName, d.patientCode, d.department, d.uploadedBy]
        .filter(Boolean).join(' ').toLowerCase().includes(q);
    });
  }, [documents, search, catFilter, accessFilter, retFilter]);

  const handleExport = () => {
    downloadCsvFile(
      'dms-repository.csv',
      ['Ref', 'Title', 'Category', 'Version', 'Patient', 'Access Level', 'Retention Status', 'Expires', 'Legal Hold'],
      filtered.map((d) => [d.docCode, d.title, d.category, d.versionLabel, d.patientName, ACCESS_LABEL[d.accessLevel] ?? d.accessLevel, RETENTION_LABEL[d.retentionTag] ?? fmtEnum(d.retentionTag), d.expiresAt, d.legalHold ? 'Yes' : 'No']),
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">Document Management (DMS)</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Version-controlled clinical and administrative repository covering Discharge Summaries, Lab PDFs, Consent Scans, Insurance Policies, and SOPs.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={handleExport} className="whitespace-nowrap shrink-0">
            <Download className="h-4 w-4" /> Export CSV
          </Button>
          <Button onClick={() => setNewOpen(true)} className="whitespace-nowrap shrink-0">
            <Plus className="h-4 w-4" /> Register Document
          </Button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Total Documents</p>
          <p className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-1">{summary.total ?? 0}</p>
          <p className="text-xs text-slate-500 mt-0.5">{summary.clinicalCount ?? 0} core clinical docs</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Restricted PHI</p>
          <p className="text-2xl font-bold tabular-nums text-rose-600 mt-1">{summary.restrictedPhi ?? 0}</p>
          <p className="text-xs text-slate-500 mt-0.5">Role-gated access</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Legal Holds</p>
          <p className="text-2xl font-bold tabular-nums text-indigo-600 mt-1">{summary.legalHold ?? 0}</p>
          <p className="text-xs text-slate-500 mt-0.5">Protected from purge</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Expiring (≤60d)</p>
          <p className={`text-2xl font-bold tabular-nums mt-1 ${(summary.expiringSoon ?? 0) > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>
            {summary.expiringSoon ?? 0}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">Review / renewal due</p>
        </Card>
        <Card className="p-4 col-span-2 lg:col-span-1">
          <p className="text-xs font-medium text-slate-500">Active SOPs</p>
          <p className="text-2xl font-bold tabular-nums text-emerald-600 mt-1">{summary.sopCount ?? 0}</p>
          <p className="text-xs text-slate-500 mt-0.5">Hospital-wide access</p>
        </Card>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-60">
          <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search title, patient, MRN..."
            className="pl-8 py-1.5 text-xs"
          />
        </div>
        <Select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className="w-44 py-1.5 text-xs">
          <option value="ALL">All Categories</option>
          {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </Select>
        <Select value={accessFilter} onChange={(e) => setAccessFilter(e.target.value)} className="w-36 py-1.5 text-xs">
          <option value="ALL">All Access Levels</option>
          <option value="ADMIN_ONLY">Admin Only</option>
          <option value="PUBLIC_STAFF">All Staff</option>
          <option value="CLINICAL_TEAM">Clinical Team</option>
          <option value="RESTRICTED_PHI">Restricted PHI</option>
        </Select>
        <Select value={retFilter} onChange={(e) => setRetFilter(e.target.value)} className="w-36 py-1.5 text-xs">
          <option value="ALL">All Retention</option>
          <option value="ACTIVE">Active</option>
          <option value="EXPIRED">Expired</option>
          <option value="EXPIRING_SOON">Expiring Soon</option>
          <option value="LEGAL_HOLD">Legal Hold</option>
        </Select>
      </div>

      {isError ? (
        <Card className="p-8 text-center">
          <p className="text-sm text-rose-600 mb-3">Unable to load document repository.</p>
          <Button variant="secondary" onClick={() => refetch()}>Retry</Button>
        </Card>
      ) : isLoading ? (
        <Card className="p-10 text-center text-sm text-slate-500">Loading document repository...</Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm table-auto">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-500 uppercase">
                <tr>
                  <th className="px-2.5 py-2.5 text-left font-medium">Document</th>
                  <th className="px-2.5 py-2.5 text-left font-medium">Category</th>
                  <th className="px-2.5 py-2.5 text-left font-medium">Version</th>
                  <th className="px-2.5 py-2.5 text-left font-medium">Patient / Scope</th>
                  <th className="px-2.5 py-2.5 text-left font-medium">Access</th>
                  <th className="px-2.5 py-2.5 text-left font-medium">Retention / Expiry</th>
                  <th className="px-2.5 py-2.5 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500">No documents match your search or filters.</td>
                  </tr>
                ) : filtered.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="px-2.5 py-2.5 max-w-[230px]">
                      <div className="flex items-start gap-2">
                        {Boolean(d.fileUrl) && (String(d.mimeType ?? '').startsWith('image/') || String(d.fileUrl).includes('/uploads/') || /\.(jpe?g|png|webp)$/i.test(String(d.fileUrl))) ? (
                          <button
                            type="button"
                            onClick={() => setDocPreview({ title: `${d.docCode} — ${d.title}`, url: d.fileUrl })}
                            className="w-8 h-8 rounded overflow-hidden border border-slate-200 dark:border-slate-700 shrink-0 bg-slate-100 hover:ring-2 hover:ring-teal-500 transition"
                            title="Preview document image"
                          >
                            <img src={d.fileUrl} alt={d.title} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                          </button>
                        ) : (
                          <FileText className="h-4 w-4 text-slate-400 mt-0.5 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <p className="font-medium text-slate-900 dark:text-slate-100 line-clamp-1">{d.title}</p>
                          <p className="text-xs text-slate-500 tabular-nums truncate">{fmtSize(d.fileSizeKb)}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-2.5 py-2.5 whitespace-nowrap text-xs text-slate-700 dark:text-slate-300">{d.category}</td>
                    <td className="px-2.5 py-2.5 whitespace-nowrap">
                      <Badge tone="neutral">{d.versionLabel}</Badge>
                    </td>
                    <td className="px-2.5 py-2.5 whitespace-nowrap text-xs">
                      <p className="font-medium text-slate-800 dark:text-slate-200">{d.patientName}</p>
                    </td>
                    <td className="px-2.5 py-2.5 whitespace-nowrap">
                      <Badge tone={ACCESS_TONE[d.accessLevel] ?? 'neutral'}>{ACCESS_LABEL[d.accessLevel] ?? d.accessLevel}</Badge>
                    </td>
                    <td className="px-2.5 py-2.5 whitespace-nowrap">
                      <div className="flex flex-col gap-0.5">
                        <Badge tone={RETENTION_TONE[d.retentionTag] ?? 'emerald'}>{RETENTION_LABEL[d.retentionTag] ?? fmtEnum(d.retentionTag)}</Badge>
                        <span className="text-[11px] text-slate-500 tabular-nums">Exp. {fmtDateOnly(d.expiresAt)}</span>
                      </div>
                    </td>
                    <td className="px-2.5 py-2.5 text-right whitespace-nowrap">
                      <Button
                        variant="secondary"
                        onClick={() => setSelected(d)}
                        className="text-xs px-2.5 py-1 whitespace-nowrap shrink-0"
                      >
                        Inspect
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Document Inspector Modal */}
      {selected && (
        <QuickModal title={`${selected.docCode} — Version ${selected.versionLabel}`} onClose={() => setSelected(null)} size="md">
          <div className="space-y-4 text-sm">
            <div>
              <h3 className="font-semibold text-slate-900 dark:text-slate-100">{selected.title}</h3>
              <p className="text-xs text-slate-500 mt-1">{selected.summary}</p>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs pt-2 border-t border-slate-200 dark:border-slate-800">
              <div>
                <p className="text-slate-500">Category</p>
                <p className="font-medium text-slate-900 dark:text-slate-100 mt-0.5">{selected.category}</p>
              </div>
              <div>
                <p className="text-slate-500">Patient / Scope</p>
                <p className="font-medium text-slate-900 dark:text-slate-100 mt-0.5">{selected.patientName}</p>
              </div>
              <div>
                <p className="text-slate-500">Access Level</p>
                <div className="mt-0.5"><Badge tone={ACCESS_TONE[selected.accessLevel] ?? 'neutral'}>{ACCESS_LABEL[selected.accessLevel]}</Badge></div>
              </div>
              <div>
                <p className="text-slate-500">Retention / Expiry</p>
                <p className="font-medium tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                  {selected.retentionYears} yrs · Exp. {fmtDateOnly(selected.expiresAt)}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Uploaded By</p>
                <p className="font-medium text-slate-900 dark:text-slate-100 mt-0.5">{selected.uploadedBy}</p>
              </div>
              <div>
                <p className="text-slate-500">File Info</p>
                <p className="font-medium tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                  {fmtSize(selected.fileSizeKb)} · {String(selected.mimeType ?? '').startsWith('image/') ? 'Image Scan' : 'PDF'}
                </p>
              </div>
            </div>
            {Boolean(selected.fileUrl) && (String(selected.mimeType ?? '').startsWith('image/') || String(selected.fileUrl).includes('/uploads/') || /\.(jpe?g|png|webp)$/i.test(String(selected.fileUrl))) && (
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-2 space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-500 px-1">
                  <span>Attached Document Image</span>
                  <button
                    type="button"
                    onClick={() => setDocPreview({ title: `${selected.docCode} — ${selected.title}`, url: selected.fileUrl })}
                    className="inline-flex items-center gap-1 font-medium text-teal-700 dark:text-teal-400 hover:underline"
                  >
                    <Eye className="w-3.5 h-3.5" /> Full Size
                  </button>
                </div>
                <img
                  src={selected.fileUrl}
                  alt={selected.title}
                  referrerPolicy="no-referrer"
                  className="max-h-52 w-full object-contain rounded cursor-pointer"
                  onClick={() => setDocPreview({ title: `${selected.docCode} — ${selected.title}`, url: selected.fileUrl })}
                />
              </div>
            )}
            <PhotoUploader
              category="documents"
              label="Attach / Replace Scan Image (optional)"
              shape="rounded"
              compact
              enableCamera
              value={selected.fileUrl ?? ''}
              onChange={(url, meta) => {
                const nextMime = url ? (meta?.mimeType ?? 'image/jpeg') : 'application/pdf';
                setSelected((s: any) => (s ? { ...s, fileUrl: url ?? '', mimeType: nextMime } : s));
                patchMut.mutate({ id: selected.id, payload: { fileUrl: url || null, mimeType: nextMime } });
              }}
            />
            <div className="flex flex-wrap justify-between items-center gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  disabled={patchMut.isPending}
                  onClick={() => patchMut.mutate({ id: selected.id, payload: { legalHold: !selected.legalHold } })}
                  className="text-xs whitespace-nowrap shrink-0"
                >
                  <Shield className="h-3.5 w-3.5" /> {selected.legalHold ? 'Release Hold' : 'Legal Hold'}
                </Button>
                <Button
                  variant="secondary"
                  disabled={patchMut.isPending}
                  onClick={() => patchMut.mutate({ id: selected.id, payload: { bumpVersion: true } })}
                  className="text-xs whitespace-nowrap shrink-0"
                >
                  <Lock className="h-3.5 w-3.5" /> New Version
                </Button>
              </div>
              <Button variant="secondary" onClick={() => setSelected(null)}>Close</Button>
            </div>
          </div>
        </QuickModal>
      )}

      {/* Register Document Modal */}
      {newOpen && (
        <QuickModal title="Register Repository Document" onClose={() => setNewOpen(false)} size="md">
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); createMut.mutate(); }}>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Document Title</label>
              <Input required value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} placeholder="e.g., Post-Op Discharge Summary — Ward A" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Category</label>
                <Select value={form.category} onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}>
                  {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Access Level</label>
                <Select value={form.accessLevel} onChange={(e) => setForm((f) => ({ ...f, accessLevel: e.target.value }))}>
                  <option value="ADMIN_ONLY">Admin Only</option>
                  <option value="PUBLIC_STAFF">All Staff</option>
                  <option value="CLINICAL_TEAM">Clinical Team</option>
                  <option value="RESTRICTED_PHI">Restricted PHI</option>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Linked Patient (optional)</label>
                <SearchableSelect
                  value={form.patientId}
                  onChange={(val) => setForm((f) => ({ ...f, patientId: val }))}
                  options={patientOptions}
                  placeholder="Institutional / No Patient"
                  searchPlaceholder="Search patient name..."
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Retention (Years)</label>
                <Input type="number" min="1" max="50" value={form.retentionYears} onChange={(e) => setForm((f) => ({ ...f, retentionYears: e.target.value }))} />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Summary Notes</label>
              <Input value={form.summary} onChange={(e) => setForm((f) => ({ ...f, summary: e.target.value }))} placeholder="Brief description of record contents..." />
            </div>
            <PhotoUploader
              category="documents"
              label="Document Scan / Image (optional)"
              shape="rounded"
              compact
              enableCamera
              value={form.fileUrl}
              onChange={(url, meta) =>
                setForm((f) => ({
                  ...f,
                  fileUrl: url ?? '',
                  mimeType: url ? (meta?.mimeType ?? 'image/jpeg') : 'application/pdf',
                }))
              }
            />
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
              <input type="checkbox" checked={form.legalHold} onChange={(e) => setForm((f) => ({ ...f, legalHold: e.target.checked }))} />
              Place under Legal Hold (prevents archival purge)
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setNewOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMut.isPending}>{createMut.isPending ? 'Saving...' : 'Register Document'}</Button>
            </div>
          </form>
        </QuickModal>
      )}

      {docPreview && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-4"
          onClick={() => setDocPreview(null)}
        >
          <div
            className="relative max-w-3xl w-full bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2.5 mb-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="font-semibold text-slate-900 dark:text-white truncate">{docPreview.title}</h3>
              <button
                type="button"
                onClick={() => setDocPreview(null)}
                className="p-1 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-[75vh] overflow-auto flex items-center justify-center bg-slate-100 dark:bg-slate-950 rounded-lg p-2">
              <img src={docPreview.url} alt={docPreview.title} referrerPolicy="no-referrer" className="max-h-[70vh] w-auto object-contain rounded" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
