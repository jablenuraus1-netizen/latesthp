import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileSignature,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal } from '../../components/ui/QuickModal';
import { PhotoUploader } from '../../components/ui/PhotoUploader';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { downloadCsvFile, fmtDateOnly, fmtDateTime, fmtDoctorName, fmtEnum, sortByNameAsc } from '../../lib/utils';

const STATUS_TONE: Record<string, 'emerald' | 'amber' | 'rose' | 'neutral'> = {
  SIGNED: 'emerald',
  PENDING: 'amber',
  REVOKED: 'rose',
  EXPIRED: 'neutral',
};

const TEMPLATE_LABELS: Record<string, string> = {
  SURGICAL: 'Surgical',
  ANESTHESIA: 'Anesthesia',
  BLOOD_TRANSFUSION: 'Blood Transfusion',
  DISCHARGE_AMA: 'Discharge AMA',
  IMAGING_CONTRAST: 'Imaging Contrast',
  DATA_PRIVACY: 'Data Privacy',
  RESEARCH: 'Research',
};

export function ConsentsPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'register' | 'templates'>('register');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [templateFilter, setTemplateFilter] = useState('ALL');
  const [issueOpen, setIssueOpen] = useState(false);
  const [detail, setDetail] = useState<any | null>(null);
  const [scanPreview, setScanPreview] = useState<{ title: string; url: string } | null>(null);

  const [form, setForm] = useState({
    patientId: '',
    templateType: 'SURGICAL',
    title: 'Surgical Procedure Consent',
    status: 'PENDING',
    encounterRef: '',
    procedureName: '',
    department: 'General Surgery',
    witnessName: '',
    witnessRole: 'Staff Nurse',
    clinicianName: '',
    clinicianRole: 'Attending Consultant',
    verifiedByClinician: false,
    signatureMethod: 'Digital Pad (Patient)',
    language: 'English / Bengali',
    notes: '',
    documentUrl: '',
  });

  const { data, isLoading } = useQuery<any>({
    queryKey: ['enterprise', 'consents'],
    queryFn: () => apiFetch('/enterprise/consents'),
  });

  const consents: any[] = data?.consents ?? [];
  const templates: any[] = useMemo(() => sortByNameAsc(data?.templates ?? [], (t: any) => t.name ?? ''), [data?.templates]);
  const patients: any[] = useMemo(() => sortByNameAsc(data?.patients ?? [], (p: any) => `${p.firstName ?? ''} ${p.lastName ?? ''}`.trim()), [data?.patients]);
  const doctors: any[] = useMemo(() => sortByNameAsc(data?.doctors ?? [], (d: any) => d.name ?? fmtDoctorName(d)), [data?.doctors]);
  const summary = data?.summary ?? {};

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return consents.filter((c) => {
      if (statusFilter !== 'ALL' && c.status !== statusFilter) return false;
      if (templateFilter !== 'ALL' && c.templateType !== templateFilter) return false;
      if (!q) return true;
      return [
        c.consentRef, c.patientName, c.patientCode, c.title, c.encounterRef,
        c.procedureName, c.witnessName, c.clinicianName, c.department,
      ].filter(Boolean).join(' ').toLowerCase().includes(q);
    });
  }, [consents, search, statusFilter, templateFilter]);

  const invalidate = () => qc.invalidateQueries({ queryKey: ['enterprise', 'consents'] });

  const createMut = useMutation({
    mutationFn: () => apiFetch('/enterprise/consents', { method: 'POST', body: JSON.stringify({ ...form, documentUrl: form.documentUrl.trim() || null }) }),
    onSuccess: () => { invalidate(); setIssueOpen(false); toast.success('Consent record issued.'); },
    onError: (e: any) => toast.error(e?.message || 'Failed to issue consent'),
  });

  const updateMut = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Record<string, unknown> }) =>
      apiFetch(`/enterprise/consents/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
    onSuccess: (_data, vars) => {
      invalidate();
      if (!('documentUrl' in vars.payload)) {
        setDetail(null);
      }
      toast.success('Consent record updated.');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to update consent'),
  });

  const openNewFromTemplate = (tpl?: any) => {
    const selected = tpl ?? templates[0];
    setForm({
      patientId: patients[0]?.id ?? '',
      templateType: selected?.key ?? 'SURGICAL',
      title: selected?.name ?? 'Surgical Procedure Consent',
      status: 'PENDING',
      encounterRef: '',
      procedureName: '',
      department: selected?.category ?? 'General Surgery',
      witnessName: '',
      witnessRole: 'Staff Nurse',
      clinicianName: doctors[0]?.name ?? '',
      clinicianRole: doctors[0]?.designation ?? 'Attending Consultant',
      verifiedByClinician: false,
      signatureMethod: 'Digital Pad (Patient)',
      language: 'English / Bengali',
      notes: '',
      documentUrl: '',
    });
    setIssueOpen(true);
  };

  const handleExport = () => {
    downloadCsvFile(
      'consent-register.csv',
      ['Ref', 'Patient', 'Patient ID', 'Template', 'Encounter / Procedure', 'Clinician', 'Witness', 'Status', 'Signed', 'Expires'],
      filtered.map((c) => [
        c.consentRef, c.patientName, c.patientCode, TEMPLATE_LABELS[c.templateType] ?? fmtEnum(c.templateType),
        c.encounterRef, c.clinicianName, c.witnessName ?? 'Pending', fmtEnum(c.status), fmtDateOnly(c.signedAt), fmtDateOnly(c.expiresAt),
      ]),
    );
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Consent Management</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Digital surgical, anesthesia, blood transfusion, AMA discharge, and contrast imaging consents with witness &amp; clinician verification.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={handleExport} className="whitespace-nowrap shrink-0">
            <Download className="h-4 w-4" /> Export CSV
          </Button>
          <Button onClick={() => openNewFromTemplate()} className="whitespace-nowrap shrink-0">
            <Plus className="h-4 w-4" /> Issue Consent
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Consents</p>
          <p className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-1">{summary.total ?? 0}</p>
          <p className="text-xs text-slate-500 mt-0.5">{templates.length} active templates</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Signed</p>
          <p className="text-2xl font-bold tabular-nums text-emerald-600 mt-1">{summary.signed ?? 0}</p>
          <p className="text-xs text-slate-500 mt-0.5">Legally executed</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Pending Signature</p>
          <p className="text-2xl font-bold tabular-nums text-amber-600 mt-1">{summary.pending ?? 0}</p>
          <p className="text-xs text-slate-500 mt-0.5">Awaiting patient / witness</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Revoked / Expired</p>
          <p className="text-2xl font-bold tabular-nums text-rose-600 mt-1">{(summary.revoked ?? 0) + (summary.expired ?? 0)}</p>
          <p className="text-xs text-slate-500 mt-0.5">{summary.revoked ?? 0} revoked · {summary.expired ?? 0} expired</p>
        </Card>
        <Card className="p-4 col-span-2 lg:col-span-1">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Clinician Verified</p>
          <p className="text-2xl font-bold tabular-nums text-blue-600 mt-1">
            {summary.total > 0 ? Math.round(((summary.verifiedCount ?? 0) / summary.total) * 100) : 0}%
          </p>
          <p className="text-xs text-slate-500 mt-0.5">{summary.verifiedCount ?? 0} countersigned</p>
        </Card>
      </div>

      {/* Tabs & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80">
          <button
            type="button"
            onClick={() => setTab('register')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap shrink-0 ${
              tab === 'register' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Consent Register ({consents.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('templates')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap shrink-0 ${
              tab === 'templates' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Digital Templates ({templates.length})
          </button>
        </div>

        {tab === 'register' && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-56">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search patient, encounter..." className="pl-8 py-1.5 text-xs" />
            </div>
            <Select value={templateFilter} onChange={(e) => setTemplateFilter(e.target.value)} className="w-40 py-1.5 text-xs">
              <option value="ALL">All Templates</option>
              {templates.map((t) => <option key={t.key} value={t.key}>{TEMPLATE_LABELS[t.key] ?? t.name}</option>)}
            </Select>
            <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-32 py-1.5 text-xs">
              <option value="ALL">All Statuses</option>
              <option value="EXPIRED">Expired</option>
              <option value="PENDING">Pending</option>
              <option value="REVOKED">Revoked</option>
              <option value="SIGNED">Signed</option>
            </Select>
          </div>
        )}
      </div>

      {isLoading ? (
        <Card className="p-10 text-center text-sm text-slate-500">Loading consent records...</Card>
      ) : tab === 'register' ? (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-[10px] text-slate-500 uppercase">
                <tr>
                  <th className="text-left px-2.5 py-2.5 font-medium">Patient &amp; Ref</th>
                  <th className="text-left px-2.5 py-2.5 font-medium">Template &amp; Title</th>
                  <th className="text-left px-2.5 py-2.5 font-medium">Encounter / Procedure</th>
                  <th className="text-left px-2.5 py-2.5 font-medium">Witness &amp; Clinician</th>
                  <th className="text-left px-2.5 py-2.5 font-medium">Dates</th>
                  <th className="text-left px-2.5 py-2.5 font-medium">Status</th>
                  <th className="text-right px-2.5 py-2.5 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-2.5 py-2.5 align-top max-w-[130px]">
                      <p className="font-medium text-slate-900 dark:text-slate-100">{c.patientName}</p>
                      <p className="text-[11px] text-slate-500">{c.department || (TEMPLATE_LABELS[c.templateType] ?? fmtEnum(c.templateType))}</p>
                    </td>
                    <td className="px-2.5 py-2.5 align-top max-w-[165px]">
                      <p className="font-medium text-slate-900 dark:text-slate-100">{c.title}</p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {TEMPLATE_LABELS[c.templateType] ?? fmtEnum(c.templateType)} · {c.version} · {c.language}
                      </p>
                    </td>
                    <td className="px-2.5 py-2.5 align-top max-w-[155px]">
                      {c.procedureName && c.procedureName !== c.title && (
                        <p className="font-medium text-slate-800 dark:text-slate-200">{c.procedureName}</p>
                      )}
                      <p className="text-[11px] text-slate-500 mt-0.5">{c.encounterRef}</p>
                    </td>
                    <td className="px-2.5 py-2.5 align-top max-w-[150px]">
                      <div className="flex items-center gap-1 text-slate-800 dark:text-slate-200">
                        {c.verifiedByClinician
                          ? <ShieldCheck className="h-3 w-3 text-emerald-600 shrink-0" />
                          : <Clock className="h-3 w-3 text-amber-500 shrink-0" />}
                        <span className="truncate">{c.clinicianName}</span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Witness: {c.witnessName || (c.status === 'SIGNED' ? 'Pending verification' : 'Not yet recorded')}
                      </p>
                    </td>
                    <td className="px-2.5 py-2.5 align-top whitespace-nowrap text-[11px] tabular-nums">
                      <p className="text-slate-700 dark:text-slate-300">{c.status === 'PENDING' ? 'Issued' : 'Signed'}: {fmtDateOnly(c.signedAt)}</p>
                      <p className="text-slate-500 mt-0.5">Exp: {fmtDateOnly(c.expiresAt)}</p>
                    </td>
                    <td className="px-2.5 py-2.5 align-top whitespace-nowrap">
                      <Badge tone={STATUS_TONE[c.status] ?? 'neutral'}>{fmtEnum(c.status)}</Badge>
                    </td>
                    <td className="px-2.5 py-2.5 align-top whitespace-nowrap text-right">
                      <div className="inline-flex items-center gap-1">
                        {c.documentUrl && (
                          <Button
                            variant="secondary"
                            onClick={() => setScanPreview({ title: `${c.consentRef} — ${c.title}`, url: c.documentUrl })}
                            className="text-[11px] py-1 px-1.5 whitespace-nowrap shrink-0"
                            title="Preview signed consent scan"
                          >
                            Scan
                          </Button>
                        )}
                        <Button variant="secondary" onClick={() => setDetail(c)} className="text-[11px] py-1 px-2 whitespace-nowrap shrink-0">
                          <Eye className="h-3 w-3" /> View
                        </Button>
                        {c.status === 'PENDING' && (
                          <Button
                            onClick={() => updateMut.mutate({ id: c.id, payload: { status: 'SIGNED', verifiedByClinician: true } })}
                            className="text-[11px] py-1 px-2 whitespace-nowrap shrink-0"
                          >
                            <FileSignature className="h-3 w-3" /> Sign
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr><td colSpan={7} className="px-4 py-8 text-center text-sm text-slate-500">No consent records match your filters.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {templates.map((tpl) => {
            const stat = (summary.byTemplate ?? []).find((b: any) => b.key === tpl.key);
            return (
              <Card key={tpl.key} className="p-5 flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-medium text-slate-500">{tpl.category} · {tpl.version}</p>
                      <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 mt-0.5">{tpl.name}</h3>
                    </div>
                    <Badge tone={tpl.witnessRequired ? 'amber' : 'blue'}>
                      {tpl.witnessRequired ? 'Witness Req.' : 'Optional'}
                    </Badge>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    <span className="font-semibold text-slate-800 dark:text-slate-100">Key Risks:</span> {tpl.riskSummary}
                  </p>
                  <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-400">
                    {(tpl.keyClauses ?? []).map((cl: string, i: number) => (
                      <li key={i} className="flex items-start gap-2">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0 mt-0.5" />
                        <span>{cl}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                  <span className="text-xs text-slate-500 tabular-nums">
                    Valid {tpl.validityDays}d · {stat?.count ?? 0} issued ({stat?.signed ?? 0} signed)
                  </span>
                  <Button onClick={() => openNewFromTemplate(tpl)} className="text-xs py-1.5 px-3 whitespace-nowrap shrink-0">
                    Use Template
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Issue Consent Modal */}
      {issueOpen && (
        <QuickModal title="Issue Digital Patient Consent" size="lg" onClose={() => setIssueOpen(false)}>
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Patient</label>
                <div className="mt-1">
                  <SearchableSelect
                    required
                    value={form.patientId}
                    onChange={(val) => setForm({ ...form, patientId: val })}
                    placeholder="Select patient..."
                    searchPlaceholder="Search patient by name or phone..."
                    options={patients.map((p) => ({
                      value: p.id,
                      label: `${p.firstName} ${p.lastName}`.trim(),
                      sublabel: p.phone ?? undefined,
                    }))}
                  />
                </div>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Consent Template</label>
                <Select
                  value={form.templateType}
                  onChange={(e) => {
                    const tpl = templates.find((t) => t.key === e.target.value);
                    setForm({ ...form, templateType: e.target.value, title: tpl?.name ?? form.title, department: tpl?.category ?? form.department });
                  }}
                  className="mt-1"
                >
                  {templates.map((t) => <option key={t.key} value={t.key}>{t.name}</option>)}
                </Select>
              </div>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Consent Title</label>
              <Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="mt-1" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Linked Encounter / Admission</label>
                <Input value={form.encounterRef} onChange={(e) => setForm({ ...form, encounterRef: e.target.value })} placeholder="e.g. SUR-2026-109 · OT Suite 3" className="mt-1" />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Procedure / Clinical Event</label>
                <Input value={form.procedureName} onChange={(e) => setForm({ ...form, procedureName: e.target.value })} placeholder="e.g. Appendectomy" className="mt-1" />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Attending Clinician</label>
                <div className="mt-1">
                  {doctors.length > 0 ? (
                    <SearchableSelect
                      value={form.clinicianName}
                      onChange={(val) => {
                        const doc = doctors.find((d) => (d.name ?? fmtDoctorName(d)) === val);
                        setForm({
                          ...form,
                          clinicianName: val,
                          clinicianRole: doc?.designation ?? form.clinicianRole,
                        });
                      }}
                      placeholder="Select clinician..."
                      searchPlaceholder="Search doctor by name or specialty..."
                      options={doctors.map((d) => ({
                        value: d.name ?? fmtDoctorName(d),
                        label: d.name ?? fmtDoctorName(d),
                        sublabel: d.specialty ?? d.designation ?? undefined,
                      }))}
                    />
                  ) : (
                    <Input value={form.clinicianName} onChange={(e) => setForm({ ...form, clinicianName: e.target.value })} placeholder="Dr. Name" />
                  )}
                </div>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Witness Name</label>
                <Input value={form.witnessName} onChange={(e) => setForm({ ...form, witnessName: e.target.value })} placeholder="e.g. Nurse Sharmin Akter" className="mt-1" />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Status</label>
                <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className="mt-1">
                  <option value="EXPIRED">Expired</option>
                  <option value="PENDING">Pending Signature</option>
                  <option value="REVOKED">Revoked</option>
                  <option value="SIGNED">Signed</option>
                </Select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Signature Method</label>
                <Select value={form.signatureMethod} onChange={(e) => setForm({ ...form, signatureMethod: e.target.value })} className="mt-1">
                  <option>Digital Pad (Guardian)</option>
                  <option>Digital Pad (Patient)</option>
                  <option>Tablet Signature + Thumbprint</option>
                  <option>Verbal Witnessed (Emergency)</option>
                </Select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Language</label>
                <Select value={form.language} onChange={(e) => setForm({ ...form, language: e.target.value })} className="mt-1">
                  <option>Bengali</option>
                  <option>English</option>
                  <option>English / Bengali</option>
                </Select>
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 pt-1">
              <input
                type="checkbox"
                checked={form.verifiedByClinician}
                onChange={(e) => setForm({ ...form, verifiedByClinician: e.target.checked })}
                className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              Clinician confirms risks, benefits &amp; alternatives were explained and understood
            </label>
            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Clinical Notes</label>
              <Input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Optional special instructions or surrogate relationship" className="mt-1" />
            </div>
            <PhotoUploader
              category="consents"
              label="Signed Consent Scan (optional)"
              shape="rounded"
              compact
              enableCamera
              value={form.documentUrl}
              onChange={(url) => setForm((f) => ({ ...f, documentUrl: url ?? '' }))}
            />
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setIssueOpen(false)}>Cancel</Button>
              <Button onClick={() => createMut.mutate()} disabled={createMut.isPending || !form.patientId}>
                Issue Consent
              </Button>
            </div>
          </div>
        </QuickModal>
      )}

      {/* Detail & Verification Modal */}
      {detail && (
        <QuickModal title={`Consent Record · ${detail.consentRef}`} size="lg" onClose={() => setDetail(null)}>
          <div className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">{detail.title}</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {detail.patientName} · {TEMPLATE_LABELS[detail.templateType] ?? fmtEnum(detail.templateType)} · {detail.version}
                </p>
              </div>
              <Badge tone={STATUS_TONE[detail.status] ?? 'neutral'}>{fmtEnum(detail.status)}</Badge>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 space-y-1">
                <p className="text-slate-500 font-medium">Encounter &amp; Procedure</p>
                <p className="text-slate-900 dark:text-slate-100 font-medium">{detail.procedureName}</p>
                <p className="text-slate-600 dark:text-slate-400">{detail.encounterRef}</p>
                <p className="text-slate-500">Department: {detail.department}</p>
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 space-y-1">
                <p className="text-slate-500 font-medium">Verification &amp; Execution</p>
                <p className="text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <UserCheck className="h-3.5 w-3.5 text-emerald-600" /> {detail.clinicianName} ({detail.verifiedByClinician ? 'Verified' : 'Unverified'})
                </p>
                <p className="text-slate-600 dark:text-slate-400">Witness: {detail.witnessName || 'Not recorded'} ({detail.witnessRole})</p>
                <p className="text-slate-500">Method: {detail.signatureMethod}</p>
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-xs space-y-1">
              <p className="text-slate-500 font-medium">Disclosed Risk Summary</p>
              <p className="text-slate-700 dark:text-slate-300">{detail.riskSummary}</p>
              {detail.notes && <p className="text-slate-500 pt-1">Notes: {detail.notes}</p>}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 tabular-nums">
              <span>Executed: {fmtDateTime(detail.signedAt)} · Expires: {fmtDateOnly(detail.expiresAt)}</span>
              {detail.withdrawnAt && <span className="text-rose-600">Revoked: {fmtDateTime(detail.withdrawnAt)}</span>}
            </div>

            {detail.documentUrl && (
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-2 space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-500 px-1">
                  <span>Signed Consent Scan</span>
                  <button
                    type="button"
                    onClick={() => setScanPreview({ title: `${detail.consentRef} — ${detail.title}`, url: detail.documentUrl })}
                    className="inline-flex items-center gap-1 font-medium text-teal-700 dark:text-teal-400 hover:underline"
                  >
                    <Eye className="w-3.5 h-3.5" /> Expand Scan
                  </button>
                </div>
                <img
                  src={detail.documentUrl}
                  alt={detail.title}
                  referrerPolicy="no-referrer"
                  className="max-h-52 w-full object-contain rounded cursor-pointer"
                  onClick={() => setScanPreview({ title: `${detail.consentRef} — ${detail.title}`, url: detail.documentUrl })}
                />
              </div>
            )}

            <PhotoUploader
              category="consents"
              label="Attach / Replace Signed Consent Scan"
              shape="rounded"
              compact
              enableCamera
              value={detail.documentUrl ?? ''}
              onChange={(url) => {
                setDetail((d: any) => (d ? { ...d, documentUrl: url ?? '' } : d));
                updateMut.mutate({ id: detail.id, payload: { documentUrl: url || null } });
              }}
            />

            <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              {detail.status !== 'REVOKED' && (
                <Button
                  variant="danger"
                  onClick={() => updateMut.mutate({ id: detail.id, payload: { status: 'REVOKED' } })}
                  className="whitespace-nowrap shrink-0"
                >
                  <ShieldAlert className="h-4 w-4" /> Revoke Consent
                </Button>
              )}
              {!detail.verifiedByClinician && detail.status !== 'REVOKED' && (
                <Button
                  onClick={() => updateMut.mutate({ id: detail.id, payload: { status: 'SIGNED', verifiedByClinician: true } })}
                  className="whitespace-nowrap shrink-0"
                >
                  <ShieldCheck className="h-4 w-4" /> Verify &amp; Sign
                </Button>
              )}
              <Button variant="secondary" onClick={() => setDetail(null)}>Close</Button>
            </div>
          </div>
        </QuickModal>
      )}

      {scanPreview && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-4"
          onClick={() => setScanPreview(null)}
        >
          <div
            className="relative max-w-3xl w-full bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2.5 mb-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="font-semibold text-slate-900 dark:text-white truncate">{scanPreview.title}</h3>
              <button
                type="button"
                onClick={() => setScanPreview(null)}
                className="p-1 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-[75vh] overflow-auto flex items-center justify-center bg-slate-100 dark:bg-slate-950 rounded-lg p-2">
              <img src={scanPreview.url} alt={scanPreview.title} referrerPolicy="no-referrer" className="max-h-[70vh] w-auto object-contain rounded" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
