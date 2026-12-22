import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import {
  Activity,
  Edit2,
  Eye,
  FileText,
  FlaskConical,
  HeartPulse,
  Plus,
  Scan,
  Shield,
  Syringe,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import {
  appointmentStatusTone,
  fmtCurrency,
  fmtDateOnly,
  fmtDateTime,
  fmtDoctorName,
  fmtEnum,
  sortByNameAsc,
} from '../../lib/utils';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal, downloadAuthFile } from '../../components/ui/QuickModal';
import { Avatar } from '../../components/ui/Avatar';
import { PhotoUploader } from '../../components/ui/PhotoUploader';
import { SearchableSelect } from '../../components/ui/SearchableSelect';

type Tab =
  | 'overview'
  | 'notes'
  | 'vitals'
  | 'labs'
  | 'radiology'
  | 'documents'
  | 'discharge'
  | 'immunizations'
  | 'appointments'
  | 'prescriptions'
  | 'billing';

export function EmrPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [searchParams] = useSearchParams();
  const [selectedId, setSelectedId] = useState<string>(searchParams.get('patientId') || '');
  const [tab, setTab] = useState<Tab>('overview');
  const [err, setErr] = useState('');

  // Modals
  const [noteOpen, setNoteOpen] = useState(false);
  const [allergyOpen, setAllergyOpen] = useState(false);
  const [editingAllergy, setEditingAllergy] = useState<any | null>(null);
  const [vitalOpen, setVitalOpen] = useState(false);
  const [insOpen, setInsOpen] = useState(false);
  const [editingIns, setEditingIns] = useState<any | null>(null);
  const [docOpen, setDocOpen] = useState(false);
  const [docPreview, setDocPreview] = useState<{ title: string; url: string } | null>(null);

  const [noteForm, setNoteForm] = useState({
    doctorId: '',
    icd10Code: 'I10',
    icd10Label: 'Essential (primary) hypertension',
    subjective: '',
    objective: '',
    assessment: '',
    plan: '',
    followUpDate: '',
  });
  const [allergyForm, setAllergyForm] = useState({ allergen: '', reaction: '', severity: 'MODERATE' });
  const [vitalForm, setVitalForm] = useState({
    temperatureC: '36.8',
    heartRate: '74',
    bpSystolic: '120',
    bpDiastolic: '80',
    respRate: '16',
    spo2: '98',
    weightKg: '72',
    heightCm: '170',
  });
  const [insForm, setInsForm] = useState({
    providerId: '',
    policyNumber: '',
    groupNumber: '',
    coveragePct: '80',
    validFrom: '',
    validUntil: '',
  });
  const [docForm, setDocForm] = useState({ title: '', category: 'CLINICAL_REPORT', fileUrl: '', mimeType: '' });

  const { data: patientsRes, isLoading: loadingPatients } = useQuery<any>({
    queryKey: ['emr-patients'],
    queryFn: () => apiFetch('/patients?limit=100'),
  });
  const patients: any[] = useMemo(
    () => (Array.isArray(patientsRes) ? patientsRes : patientsRes?.items ?? []),
    [patientsRes],
  );

  const sortedPatients = useMemo(
    () => sortByNameAsc(patients, (p: any) => `${p.firstName ?? ''} ${p.lastName ?? ''}`.trim()),
    [patients],
  );

  const filteredPatients = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return sortedPatients;
    return sortedPatients.filter((p) =>
      `${p.firstName} ${p.lastName} ${p.patientCode} ${p.phone ?? ''}`.toLowerCase().includes(q),
    );
  }, [sortedPatients, search]);

  const activePatientId = selectedId || patients[0]?.id || '';

  const { data: history, isLoading: loadingHistory } = useQuery<any>({
    queryKey: ['patient-history', activePatientId],
    queryFn: () => apiFetch(`/patients/${activePatientId}`),
    enabled: Boolean(activePatientId),
  });

  const { data: employees = [] } = useQuery<any[]>({
    queryKey: ['employees-min'],
    queryFn: async () => {
      const r = await apiFetch<any>('/employees?limit=100');
      return Array.isArray(r) ? r : r?.items ?? [];
    },
  });

  const { data: icdList = [] } = useQuery<any[]>({
    queryKey: ['icd10-list'],
    queryFn: () => apiFetch('/emr/icd10?q='),
  });

  const { data: providers = [] } = useQuery<any[]>({
    queryKey: ['insurance-providers'],
    queryFn: async () => {
      try {
        const r = await apiFetch<any>('/insurance/providers');
        return Array.isArray(r) ? r : r?.items ?? [];
      } catch {
        return [];
      }
    },
  });

  const doctors = useMemo(() => {
    const list = employees.filter(
      (e: any) =>
        !/administration|human resource|\bhr\b/i.test(String(e.department?.name ?? '')) &&
        (/doctor|dr\.|physician|surgeon|consultant/i.test(String(e.designation ?? '')) ||
          /^dr\.?\s/i.test(String(e.firstName ?? ''))),
    );
    return sortByNameAsc(list.length > 0 ? list : employees, fmtDoctorName);
  }, [employees]);
  const sortedIcdList = useMemo(() => sortByNameAsc(icdList, (c: any) => `${c.code} ${c.label}`), [icdList]);
  const sortedProviders = useMemo(() => sortByNameAsc(providers, (p: any) => p.name ?? ''), [providers]);

  const invalidateHistory = () => qc.invalidateQueries({ queryKey: ['patient-history', activePatientId] });

  const createNoteMut = useMutation({
    mutationFn: () =>
      apiFetch('/emr', {
        method: 'POST',
        body: JSON.stringify({
          patientId: activePatientId,
          doctorId: noteForm.doctorId,
          icd10Code: noteForm.icd10Code,
          icd10Label: noteForm.icd10Label,
          subjective: noteForm.subjective,
          objective: noteForm.objective,
          assessment: noteForm.assessment,
          plan: noteForm.plan,
          ...(noteForm.followUpDate ? { followUpDate: noteForm.followUpDate } : {}),
        }),
      }),
    onSuccess: () => {
      invalidateHistory();
      setNoteOpen(false);
      setErr('');
      setNoteForm({
        doctorId: (doctors[0] as any)?.id ?? '',
        icd10Code: 'I10',
        icd10Label: 'Essential (primary) hypertension',
        subjective: '',
        objective: '',
        assessment: '',
        plan: '',
        followUpDate: '',
      });
      setTab('notes');
      toast.success('SOAP note saved');
    },
    onError: (e: any) => setErr(e?.message || 'Failed to save clinical note'),
  });

  const allergyMut = useMutation({
    mutationFn: () =>
      editingAllergy
        ? apiFetch(`/patients/${activePatientId}/allergies/${editingAllergy.id}`, {
            method: 'PATCH',
            body: JSON.stringify(allergyForm),
          })
        : apiFetch(`/patients/${activePatientId}/allergies`, {
            method: 'POST',
            body: JSON.stringify(allergyForm),
          }),
    onSuccess: () => {
      invalidateHistory();
      setAllergyOpen(false);
      setEditingAllergy(null);
      toast.success(editingAllergy ? 'Allergy updated' : 'Allergy added');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to save allergy'),
  });

  const deleteAllergyMut = useMutation({
    mutationFn: (allergyId: string) =>
      apiFetch(`/patients/${activePatientId}/allergies/${allergyId}`, { method: 'DELETE' }),
    onSuccess: () => {
      invalidateHistory();
      toast.success('Allergy removed');
    },
  });

  const vitalMut = useMutation({
    mutationFn: () =>
      apiFetch(`/patients/${activePatientId}/vitals`, {
        method: 'POST',
        body: JSON.stringify(vitalForm),
      }),
    onSuccess: () => {
      invalidateHistory();
      setVitalOpen(false);
      toast.success('Vitals recorded');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to save vitals'),
  });

  const insMut = useMutation({
    mutationFn: () =>
      editingIns
        ? apiFetch(`/patients/${activePatientId}/insurances/${editingIns.id}`, {
            method: 'PATCH',
            body: JSON.stringify({ ...insForm, coveragePct: Number(insForm.coveragePct) }),
          })
        : apiFetch(`/patients/${activePatientId}/insurances`, {
            method: 'POST',
            body: JSON.stringify({ ...insForm, coveragePct: Number(insForm.coveragePct) }),
          }),
    onSuccess: () => {
      invalidateHistory();
      setInsOpen(false);
      setEditingIns(null);
      toast.success(editingIns ? 'Insurance policy updated' : 'Insurance policy added');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to save insurance policy'),
  });

  const docMut = useMutation({
    mutationFn: () =>
      apiFetch(`/patients/${activePatientId}/documents`, {
        method: 'POST',
        body: JSON.stringify(docForm),
      }),
    onSuccess: () => {
      invalidateHistory();
      setDocOpen(false);
      setDocForm({ title: '', category: 'CLINICAL_REPORT', fileUrl: '', mimeType: '' });
      toast.success('Record added');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to add document'),
  });

  const generalDocuments = useMemo(
    () => (history?.documents ?? []).filter((d: any) => d.category !== 'IMMUNIZATION'),
    [history],
  );
  const immunizations = useMemo(
    () => (history?.documents ?? []).filter((d: any) => d.category === 'IMMUNIZATION'),
    [history],
  );
  const dischargeSummaries = useMemo(
    () =>
      (history?.admissions ?? []).filter(
        (ad: any) => ad.status === 'DISCHARGED' || Boolean(ad.dischargeSummary),
      ),
    [history],
  );

  const openAddAllergy = () => {
    setEditingAllergy(null);
    setAllergyForm({ allergen: '', reaction: '', severity: 'MODERATE' });
    setAllergyOpen(true);
  };
  const openEditAllergy = (a: any) => {
    setEditingAllergy(a);
    setAllergyForm({ allergen: a.allergen ?? '', reaction: a.reaction ?? '', severity: a.severity ?? 'MODERATE' });
    setAllergyOpen(true);
  };
  const openAddIns = () => {
    setEditingIns(null);
    setInsForm({
      providerId: providers[0]?.id ?? '',
      policyNumber: '',
      groupNumber: '',
      coveragePct: '80',
      validFrom: new Date().toISOString().slice(0, 10),
      validUntil: new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10),
    });
    setInsOpen(true);
  };
  const openEditIns = (ins: any) => {
    setEditingIns(ins);
    setInsForm({
      providerId: ins.providerId ?? providers[0]?.id ?? '',
      policyNumber: ins.policyNumber ?? '',
      groupNumber: ins.groupNumber ?? '',
      coveragePct: String(ins.coveragePct ?? 80),
      validFrom: ins.validFrom ? String(ins.validFrom).slice(0, 10) : '',
      validUntil: ins.validUntil ? String(ins.validUntil).slice(0, 10) : '',
    });
    setInsOpen(true);
  };
  const openAddDoc = (defaultCategory = 'CLINICAL_REPORT') => {
    setDocForm({ title: '', category: defaultCategory, fileUrl: '', mimeType: '' });
    setDocOpen(true);
  };

  const tabs: Array<[Tab, string]> = [
    ['overview', 'Overview'],
    ['notes', `SOAP Notes (${history?.medicalRecords?.length ?? 0})`],
    ['vitals', `Vitals (${history?.vitals?.length ?? 0})`],
    ['labs', `Lab Results (${history?.labOrders?.length ?? 0})`],
    ['radiology', `Radiology (${history?.radiologyOrders?.length ?? 0})`],
    ['documents', `Documents (${generalDocuments.length})`],
    ['discharge', `Discharge Summaries (${dischargeSummaries.length})`],
    ['immunizations', `Immunizations (${immunizations.length})`],
    ['appointments', `Appointments (${history?.appointments?.length ?? 0})`],
    ['prescriptions', `Prescriptions (${history?.prescriptions?.length ?? 0})`],
    ['billing', `Invoices (${history?.invoices?.length ?? 0})`],
  ];

  const latestVital = history?.vitals?.[0];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Patient History &amp; EMR</h1>
          <p className="text-sm text-slate-500">
            Longitudinal chart with SOAP notes, vitals, labs, imaging, documents, discharge summaries, and immunizations.
          </p>
        </div>
        {history && (
          <div className="flex gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() =>
                downloadAuthFile(`/api/patients/${history.id}/id-card`, `id-card-${history.patientCode}.pdf`)
              }
            >
              <FileText className="h-4 w-4" />
              Patient ID PDF
            </Button>
            <Button
              type="button"
              onClick={() => {
                setErr('');
                setNoteForm((f) => ({ ...f, doctorId: f.doctorId || (doctors[0] as any)?.id || '' }));
                setNoteOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              New SOAP Note
            </Button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <Card className="lg:col-span-3 p-3 space-y-2 max-h-[78vh] overflow-y-auto">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search patient..."
          />
          {loadingPatients ? (
            <p className="text-xs text-slate-400 p-2">Loading patients...</p>
          ) : (
            <div className="space-y-1">
              {filteredPatients.map((p) => {
                const active = p.id === activePatientId;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedId(p.id)}
                    className={`w-full text-left px-3 py-2 rounded-lg text-sm transition flex items-center gap-2.5 ${
                      active
                        ? 'bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/50 border border-transparent'
                    }`}
                  >
                    <Avatar src={p.photoUrl} name={`${p.firstName} ${p.lastName}`} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium truncate">
                        {p.firstName} {p.lastName}
                      </p>
                      <p className="text-xs text-slate-500">{p.phone || fmtEnum(p.gender)}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </Card>

        <div className="lg:col-span-9 space-y-4">
          {loadingHistory || !history ? (
            <Card className="p-6 text-sm text-slate-500">Select a patient to view full medical history.</Card>
          ) : (
            <>
              <Card className="p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3.5 min-w-0">
                  <Avatar src={history.photoUrl} name={`${history.firstName} ${history.lastName}`} size="lg" />
                  <div className="min-w-0">
                    <h2 className="text-xl font-bold text-slate-900 dark:text-white truncate">
                      {history.firstName} {history.lastName}
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {fmtEnum(history.gender)} &middot;
                      Blood: {history.bloodGroup ?? 'N/A'} &middot; {history.phone}
                      {history.nationalId && <> &middot; NID: <span className="font-mono">{history.nationalId}</span></>}
                    </p>
                    {history.guardianName && (
                      <p className="text-xs text-emerald-700 dark:text-emerald-300 mt-1">
                        Guardian: <span className="font-medium">{history.guardianName}</span>
                        {history.guardianRelation ? ` (${history.guardianRelation})` : ''}
                        {history.guardianPhone ? ` · ${history.guardianPhone}` : ''}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(history.allergies ?? []).length > 0 ? (
                    history.allergies.map((a: any) => (
                      <Badge key={a.id} tone="rose">
                        Allergy: {a.allergen ?? a.substance ?? a.name} ({fmtEnum(a.severity)})
                      </Badge>
                    ))
                  ) : (
                    <Badge tone="emerald">No Known Allergies</Badge>
                  )}
                </div>
              </Card>

              <div className="flex flex-wrap gap-1.5 border-b border-slate-200 dark:border-slate-800 pb-2">
                {tabs.map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setTab(key)}
                    className={`px-3 py-1.5 text-xs rounded-lg font-medium transition whitespace-nowrap ${
                      tab === key
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {tab === 'overview' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <Card className="p-4 space-y-2 text-sm">
                    <h3 className="font-semibold text-slate-900 dark:text-white">Demographics</h3>
                    <p>
                      <span className="text-slate-500">DOB:</span> {fmtDateOnly(history.dateOfBirth)}
                    </p>
                    <p>
                      <span className="text-slate-500">Email:</span> {history.email || '—'}
                    </p>
                    <p>
                      <span className="text-slate-500">City:</span> {history.city || '—'}
                    </p>
                    <p>
                      <span className="text-slate-500">Address:</span> {history.address || '—'}
                    </p>
                    <p>
                      <span className="text-slate-500">National ID:</span>{' '}
                      <span className="font-mono">{history.nationalId || '—'}</span>
                    </p>
                  </Card>

                  {/* Guardian / Next of Kin Card */}
                  <Card className="p-4 space-y-2 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-semibold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                        <Shield className="h-4 w-4 text-emerald-600" />
                        Guardian / Next of Kin
                      </h3>
                      {history.guardianRelation && <Badge tone="teal">{history.guardianRelation}</Badge>}
                    </div>
                    {history.guardianName || history.guardianPhone ? (
                      <div className="flex items-start gap-3 pt-1">
                        <Avatar
                          src={history.guardianPhotoUrl}
                          name={history.guardianName || 'Guardian'}
                          size="md"
                        />
                        <div className="space-y-1 min-w-0">
                          <p>
                            <span className="text-slate-500">Name:</span>{' '}
                            <span className="font-medium">{history.guardianName || '—'}</span>
                          </p>
                          <p>
                            <span className="text-slate-500">Phone:</span>{' '}
                            <span className="tabular-nums">{history.guardianPhone || '—'}</span>
                          </p>
                          <p>
                            <span className="text-slate-500">NID / Passport:</span>{' '}
                            <span className="font-mono">{history.guardianNid || '—'}</span>
                          </p>
                          <p>
                            <span className="text-slate-500">Address:</span> {history.guardianAddress || '—'}
                          </p>
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-slate-400">No guardian details recorded yet. Update this patient profile in the Patients module.</p>
                    )}
                  </Card>

                  {/* Inline Latest Vitals */}
                  <Card className="p-4 space-y-2 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-semibold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                        <HeartPulse className="h-4 w-4 text-emerald-600" />
                        Latest Vitals
                      </h3>
                      <Button
                        type="button"
                        variant="secondary"
                        className="px-2.5 py-1 text-xs"
                        onClick={() => setVitalOpen(true)}
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Record Vitals
                      </Button>
                    </div>
                    {latestVital ? (
                      <div className="grid grid-cols-3 gap-2 pt-1 text-xs">
                        <div className="rounded-lg bg-slate-50 dark:bg-slate-800 p-2">
                          <p className="text-slate-500">BP</p>
                          <p className="font-semibold text-slate-900 dark:text-white">
                            {latestVital.bpSystolic ?? '—'}/{latestVital.bpDiastolic ?? '—'}
                          </p>
                        </div>
                        <div className="rounded-lg bg-slate-50 dark:bg-slate-800 p-2">
                          <p className="text-slate-500">Heart Rate</p>
                          <p className="font-semibold text-slate-900 dark:text-white">
                            {latestVital.heartRate ?? '—'} bpm
                          </p>
                        </div>
                        <div className="rounded-lg bg-slate-50 dark:bg-slate-800 p-2">
                          <p className="text-slate-500">SpO2</p>
                          <p className="font-semibold text-slate-900 dark:text-white">{latestVital.spo2 ?? '—'}%</p>
                        </div>
                        <div className="rounded-lg bg-slate-50 dark:bg-slate-800 p-2">
                          <p className="text-slate-500">Temp</p>
                          <p className="font-semibold text-slate-900 dark:text-white">
                            {latestVital.temperatureC ?? '—'} °C
                          </p>
                        </div>
                        <div className="rounded-lg bg-slate-50 dark:bg-slate-800 p-2">
                          <p className="text-slate-500">Weight</p>
                          <p className="font-semibold text-slate-900 dark:text-white">
                            {latestVital.weightKg ?? '—'} kg
                          </p>
                        </div>
                        <div className="rounded-lg bg-slate-50 dark:bg-slate-800 p-2">
                          <p className="text-slate-500">Recorded</p>
                          <p className="font-semibold text-slate-900 dark:text-white">
                            {fmtDateOnly(latestVital.recordedAt)}
                          </p>
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-slate-400">No vitals recorded yet.</p>
                    )}
                  </Card>

                  {/* Inline Allergies */}
                  <Card className="p-4 space-y-2 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-semibold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                        <Activity className="h-4 w-4 text-rose-600" />
                        Allergies
                      </h3>
                      <Button
                        type="button"
                        variant="secondary"
                        className="px-2.5 py-1 text-xs"
                        onClick={openAddAllergy}
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add Allergy
                      </Button>
                    </div>
                    {(history.allergies ?? []).length === 0 ? (
                      <p className="text-xs text-slate-400">No known allergies on file.</p>
                    ) : (
                      <div className="space-y-2">
                        {history.allergies.map((a: any) => (
                          <div
                            key={a.id}
                            className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 dark:bg-slate-800 p-2.5 text-xs"
                          >
                            <div>
                              <p className="font-semibold text-slate-900 dark:text-white">
                                {a.allergen}{' '}
                                <Badge tone={a.severity === 'SEVERE' ? 'rose' : 'amber'} className="ml-1">
                                  {fmtEnum(a.severity)}
                                </Badge>
                              </p>
                              {a.reaction && <p className="text-slate-500 mt-0.5">Reaction: {a.reaction}</p>}
                            </div>
                            <div className="flex gap-1">
                              <button
                                type="button"
                                onClick={() => openEditAllergy(a)}
                                className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600"
                                title="Edit allergy"
                              >
                                <Edit2 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteAllergyMut.mutate(a.id)}
                                className="p-1 rounded hover:bg-rose-100 text-rose-600"
                                title="Delete allergy"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </Card>

                  {/* Inline Insurance Policies */}
                  <Card className="p-4 space-y-2 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-semibold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                        <Shield className="h-4 w-4 text-blue-600" />
                        Insurance Policies
                      </h3>
                      <Button
                        type="button"
                        variant="secondary"
                        className="px-2.5 py-1 text-xs"
                        onClick={openAddIns}
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add Policy
                      </Button>
                    </div>
                    {(history.insurances ?? []).length === 0 ? (
                      <p className="text-xs text-slate-400">No insurance policies on file.</p>
                    ) : (
                      <div className="space-y-2">
                        {history.insurances.map((ins: any) => (
                          <div
                            key={ins.id}
                            className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 dark:bg-slate-800 p-2.5 text-xs"
                          >
                            <div>
                              <p className="font-semibold text-slate-900 dark:text-white">
                                {ins.provider?.name ?? 'Provider'}
                              </p>
                              <p className="text-slate-500 mt-0.5">
                                Policy: <span className="font-mono">{ins.policyNumber}</span> &middot;{' '}
                                {ins.coveragePct}% coverage
                              </p>
                              <p className="text-slate-400 mt-0.5">
                                Valid: {fmtDateOnly(ins.validFrom)} – {fmtDateOnly(ins.validUntil)}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => openEditIns(ins)}
                              className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600"
                              title="Edit policy"
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </Card>
                </div>
              )}

              {tab === 'notes' && (
                <div className="space-y-3">
                  {(history.medicalRecords ?? []).length === 0 ? (
                    <Card className="p-6 text-sm text-slate-400 text-center">No SOAP clinical notes recorded yet.</Card>
                  ) : (
                    history.medicalRecords.map((mr: any) => (
                      <Card key={mr.id} className="p-4 space-y-2 text-sm">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <Badge tone="blue">{mr.icd10Code || 'NOTE'}</Badge>{' '}
                            <span className="font-semibold text-slate-900 dark:text-white">
                              {mr.icd10Label || 'Consultation Note'}
                            </span>
                            <p className="text-xs text-slate-500 mt-0.5">
                              {fmtDateOnly(mr.visitDate)} &middot; {fmtDoctorName(mr.doctor)}
                            </p>
                          </div>
                          <Button
                            type="button"
                            variant="secondary"
                            className="px-2.5 py-1 text-xs"
                            onClick={() => downloadAuthFile(`/api/emr/${mr.id}/pdf`, `emr-${history.patientCode}.pdf`)}
                          >
                            <FileText className="h-3.5 w-3.5" />
                            PDF
                          </Button>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
                          <div className="bg-slate-50 dark:bg-slate-800 p-2.5 rounded-lg">
                            <span className="font-semibold">S:</span> {mr.subjective}
                          </div>
                          <div className="bg-slate-50 dark:bg-slate-800 p-2.5 rounded-lg">
                            <span className="font-semibold">O:</span> {mr.objective}
                          </div>
                          <div className="bg-slate-50 dark:bg-slate-800 p-2.5 rounded-lg">
                            <span className="font-semibold">A:</span> {mr.assessment}
                          </div>
                          <div className="bg-slate-50 dark:bg-slate-800 p-2.5 rounded-lg">
                            <span className="font-semibold">P:</span> {mr.plan}
                          </div>
                        </div>
                      </Card>
                    ))
                  )}
                </div>
              )}

              {tab === 'vitals' && (
                <Card className="p-4 space-y-3 overflow-x-auto">
                  <div className="flex justify-end">
                    <Button type="button" onClick={() => setVitalOpen(true)} className="px-3 py-1.5 text-xs">
                      <Plus className="h-3.5 w-3.5" />
                      Record Vitals
                    </Button>
                  </div>
                  {(history.vitals ?? []).length === 0 ? (
                    <p className="text-sm text-slate-400 text-center py-4">No vitals recorded yet.</p>
                  ) : (
                    <table className="w-full text-sm text-left">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 bg-slate-50 dark:bg-slate-900/60">
                          <th className="px-3 py-2">Date</th>
                          <th className="px-3 py-2">Temp</th>
                          <th className="px-3 py-2">HR</th>
                          <th className="px-3 py-2">BP</th>
                          <th className="px-3 py-2">SpO2</th>
                          <th className="px-3 py-2">RR</th>
                          <th className="px-3 py-2">Weight</th>
                        </tr>
                      </thead>
                      <tbody>
                        {history.vitals.map((v: any) => (
                          <tr key={v.id} className="border-b border-slate-100 dark:border-slate-800/60">
                            <td className="px-3 py-2 whitespace-nowrap text-xs">{fmtDateTime(v.recordedAt)}</td>
                            <td className="px-3 py-2">{v.temperatureC ?? '—'} &deg;C</td>
                            <td className="px-3 py-2">{v.heartRate ?? '—'} bpm</td>
                            <td className="px-3 py-2">
                              {v.bpSystolic ?? '—'}/{v.bpDiastolic ?? '—'}
                            </td>
                            <td className="px-3 py-2">{v.spo2 ?? '—'}%</td>
                            <td className="px-3 py-2">{v.respRate ?? '—'}</td>
                            <td className="px-3 py-2">{v.weightKg ?? '—'} kg</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </Card>
              )}

              {tab === 'labs' && (
                <div className="space-y-3">
                  {(history.labOrders ?? []).length === 0 ? (
                    <Card className="p-6 text-sm text-slate-400 text-center">No lab orders recorded yet.</Card>
                  ) : (
                    history.labOrders.map((order: any) => (
                      <Card key={order.id} className="p-4 space-y-2 text-sm">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <FlaskConical className="h-4 w-4 text-emerald-600" />
                            <span className="font-semibold text-xs text-slate-800 dark:text-slate-200">
                              {(order.items ?? []).map((it: any) => it.labTest?.name).filter(Boolean).join(', ') || 'Laboratory Order'}
                            </span>
                            <span className="text-xs text-slate-500">{fmtDateTime(order.orderedAt)}</span>
                          </div>
                          <Badge tone={order.status === 'COMPLETED' ? 'emerald' : 'amber'}>
                            {fmtEnum(order.status)}
                          </Badge>
                        </div>
                        <table className="w-full text-xs text-left">
                          <thead>
                            <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                              <th className="py-1.5">Test</th>
                              <th className="py-1.5">Result</th>
                              <th className="py-1.5">Reference Range</th>
                              <th className="py-1.5">Flag</th>
                            </tr>
                          </thead>
                          <tbody>
                            {(order.items ?? []).map((it: any) => (
                              <tr key={it.id} className="border-b border-slate-100 dark:border-slate-800/60">
                                <td className="py-1.5 font-medium">{it.labTest?.name ?? 'Lab Test'}</td>
                                <td className="py-1.5 font-mono">{it.resultValue ?? 'Pending'}</td>
                                <td className="py-1.5 text-slate-500">{it.labTest?.normalRange ?? '—'}</td>
                                <td className="py-1.5">
                                  <Badge
                                    tone={
                                      it.abnormalFlag === 'CRITICAL'
                                        ? 'rose'
                                        : it.abnormalFlag === 'HIGH' || it.abnormalFlag === 'LOW'
                                        ? 'amber'
                                        : 'emerald'
                                    }
                                  >
                                    {fmtEnum(it.abnormalFlag ?? 'NORMAL')}
                                  </Badge>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </Card>
                    ))
                  )}
                </div>
              )}

              {tab === 'radiology' && (
                <div className="space-y-3">
                  {(history.radiologyOrders ?? []).length === 0 ? (
                    <Card className="p-6 text-sm text-slate-400 text-center">No radiology/imaging studies found.</Card>
                  ) : (
                    history.radiologyOrders.map((r: any) => (
                      <Card key={r.id} className="p-4 space-y-2 text-sm">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Scan className="h-4 w-4 text-indigo-600" />
                            <span className="font-semibold text-slate-900 dark:text-white">
                              {r.modality} — {r.bodyPart}
                            </span>
                          </div>
                          <Badge tone={r.status === 'REPORTED' || r.status === 'COMPLETED' ? 'emerald' : 'amber'}>
                            {fmtEnum(r.status)}
                          </Badge>
                        </div>
                        <p className="text-xs text-slate-500">Ordered: {fmtDateTime(r.createdAt)}</p>
                        {(r.studies ?? []).length > 0 ? (
                          <div className="space-y-2 pt-1">
                            {r.studies.map((st: any) => (
                              <div key={st.id} className="rounded-lg bg-slate-50 dark:bg-slate-800 p-3 text-xs space-y-1">
                                <p className="font-semibold text-slate-800 dark:text-slate-200">
                                  Impression: {st.impression ?? 'Pending review'}
                                </p>
                                {st.findings && <p className="text-slate-600 dark:text-slate-300">{st.findings}</p>}
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className="text-xs text-slate-400">Radiologist report pending.</p>
                        )}
                      </Card>
                    ))
                  )}
                </div>
              )}

              {tab === 'documents' && (
                <Card className="p-4 space-y-3">
                  <div className="flex justify-end">
                    <Button
                      type="button"
                      className="px-3 py-1.5 text-xs"
                      onClick={() => openAddDoc('CLINICAL_REPORT')}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add Document
                    </Button>
                  </div>
                  {generalDocuments.length === 0 ? (
                    <p className="text-sm text-slate-400 text-center py-4">No clinical documents uploaded yet.</p>
                  ) : (
                    <div className="space-y-2">
                      {generalDocuments.map((d: any) => {
                        const isImage =
                          Boolean(d.fileUrl) &&
                          (String(d.mimeType ?? '').startsWith('image/') ||
                            String(d.fileUrl).includes('/api/uploads/') ||
                            String(d.fileUrl).includes('/uploads/') ||
                            /\.(jpe?g|png|webp)$/i.test(String(d.fileUrl)));
                        return (
                          <div
                            key={d.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-sm"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              {isImage ? (
                                <button
                                  type="button"
                                  onClick={() => setDocPreview({ title: d.title, url: d.fileUrl })}
                                  className="w-10 h-10 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 shrink-0 bg-slate-100"
                                  title="Preview scanned image"
                                >
                                  <img src={d.fileUrl} alt={d.title} className="w-full h-full object-cover" />
                                </button>
                              ) : (
                                <FileText className="h-4 w-4 text-emerald-600 shrink-0" />
                              )}
                              <div className="min-w-0">
                                <p className="font-medium text-slate-900 dark:text-white truncate">{d.title}</p>
                                <p className="text-xs text-slate-500">
                                  {fmtEnum(d.category)} &middot; {fmtDateOnly(d.createdAt)} &middot; Uploaded by{' '}
                                  {d.uploadedBy}
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              {isImage && (
                                <Button
                                  type="button"
                                  variant="secondary"
                                  className="px-2.5 py-1 text-xs"
                                  onClick={() => setDocPreview({ title: d.title, url: d.fileUrl })}
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                  View Scan
                                </Button>
                              )}
                              <Badge tone="neutral">{fmtEnum(d.category)}</Badge>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </Card>
              )}

              {tab === 'discharge' && (
                <div className="space-y-3">
                  {dischargeSummaries.length === 0 ? (
                    <Card className="p-6 text-sm text-slate-400 text-center">No discharge summaries recorded.</Card>
                  ) : (
                    dischargeSummaries.map((ad: any) => (
                      <Card key={ad.id} className="p-4 space-y-2 text-sm">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="font-semibold text-slate-900 dark:text-white">
                              {ad.bed?.ward?.name ?? 'Ward'} Discharge Summary
                            </p>
                            <p className="text-xs text-slate-500">
                              Admitted: {fmtDateOnly(ad.admittedAt)} &middot; Discharged:{' '}
                              {fmtDateOnly(ad.dischargedAt)} &middot; {ad.bed?.ward?.name ?? 'Ward'} (Bed{' '}
                              {ad.bed?.bedNumber ?? '—'})
                            </p>
                          </div>
                          <Badge tone="emerald">{fmtEnum(ad.status)}</Badge>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800 p-3 rounded-lg">
                          {ad.dischargeSummary || ad.diagnosis || 'No summary details recorded.'}
                        </p>
                      </Card>
                    ))
                  )}
                </div>
              )}

              {tab === 'immunizations' && (
                <Card className="p-4 space-y-3">
                  <div className="flex justify-end">
                    <Button
                      type="button"
                      className="px-3 py-1.5 text-xs"
                      onClick={() => openAddDoc('IMMUNIZATION')}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Record Immunization
                    </Button>
                  </div>
                  {immunizations.length === 0 ? (
                    <p className="text-sm text-slate-400 text-center py-4">No immunizations recorded yet.</p>
                  ) : (
                    <div className="space-y-2">
                      {immunizations.map((im: any) => (
                        <div
                          key={im.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-sm"
                        >
                          <div className="flex items-center gap-2.5">
                            <Syringe className="h-4 w-4 text-teal-600 shrink-0" />
                            <div>
                              <p className="font-medium text-slate-900 dark:text-white">{im.title}</p>
                              <p className="text-xs text-slate-500">
                                Administered / Recorded: {fmtDateOnly(im.createdAt)} &middot; {im.uploadedBy}
                              </p>
                            </div>
                          </div>
                          <Badge tone="teal">Verified</Badge>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              )}

              {tab === 'appointments' && (
                <Card className="p-4 overflow-x-auto">
                  {(history.appointments ?? []).length === 0 ? (
                    <p className="text-sm text-slate-400 text-center py-4">No appointments found.</p>
                  ) : (
                    <table className="w-full text-sm text-left">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 bg-slate-50 dark:bg-slate-900/60">
                          <th className="px-3 py-2">Date</th>
                          <th className="px-3 py-2">Doctor</th>
                          <th className="px-3 py-2">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {history.appointments.map((a: any) => (
                          <tr key={a.id} className="border-b border-slate-100 dark:border-slate-800/60">
                            <td className="px-3 py-2 whitespace-nowrap text-xs">{fmtDateTime(a.scheduledAt)}</td>
                            <td className="px-3 py-2">{fmtDoctorName(a.doctor)}</td>
                            <td className="px-3 py-2">
                              <Badge tone={appointmentStatusTone(a.status)}>{fmtEnum(a.status)}</Badge>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </Card>
              )}

              {tab === 'prescriptions' && (
                <div className="space-y-2">
                  {(history.prescriptions ?? []).length === 0 ? (
                    <Card className="p-6 text-sm text-slate-400 text-center">No prescriptions found.</Card>
                  ) : (
                    history.prescriptions.map((rx: any) => (
                      <Card key={rx.id} className="p-4 text-sm space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs text-slate-500">
                            {fmtDateOnly(rx.createdAt)} &middot; {fmtDoctorName(rx.doctor)}
                          </span>
                          <div className="flex items-center gap-2">
                            <Badge tone={rx.status === 'DISPENSED' ? 'emerald' : rx.status === 'CANCELLED' ? 'rose' : 'amber'}>
                              {fmtEnum(rx.status)}
                            </Badge>
                            <Badge tone="blue">{rx.items?.length ?? 0} meds</Badge>
                          </div>
                        </div>
                        <ul className="space-y-1 text-xs">
                          {(rx.items ?? []).map((it: any) => (
                            <li key={it.id} className="bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 rounded">
                              <span className="font-semibold">{it.medicineName ?? 'Medication'}</span> — {it.dosage}{' '}
                              &middot; {fmtEnum(it.frequency)} &middot; {it.duration} &middot; {fmtEnum(it.route)}
                            </li>
                          ))}
                        </ul>
                      </Card>
                    ))
                  )}
                </div>
              )}

              {tab === 'billing' && (
                <Card className="p-4 overflow-x-auto">
                  {(history.invoices ?? []).length === 0 ? (
                    <p className="text-sm text-slate-400 text-center py-4">No invoices found.</p>
                  ) : (
                    <table className="w-full text-sm text-left">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 bg-slate-50 dark:bg-slate-900/60">
                          <th className="px-3 py-2">Date</th>
                          <th className="px-3 py-2">Total</th>
                          <th className="px-3 py-2">Paid</th>
                          <th className="px-3 py-2">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {history.invoices.map((inv: any) => (
                          <tr key={inv.id} className="border-b border-slate-100 dark:border-slate-800/60">
                            <td className="px-3 py-2 text-xs">{fmtDateOnly(inv.createdAt)}</td>
                            <td className="px-3 py-2">{fmtCurrency(Number(inv.totalAmount))}</td>
                            <td className="px-3 py-2">{fmtCurrency(Number(inv.paidAmount))}</td>
                            <td className="px-3 py-2">
                              <Badge tone={inv.status === 'PAID' ? 'emerald' : 'amber'}>
                                {fmtEnum(inv.status)}
                              </Badge>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </Card>
              )}
            </>
          )}
        </div>
      </div>

      {/* SOAP Note Modal */}
      {noteOpen && (
        <QuickModal
          title={`New SOAP Note — ${history?.firstName} ${history?.lastName}`}
          onClose={() => setNoteOpen(false)}
          size="lg"
        >
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              createNoteMut.mutate();
            }}
          >
            {err && <p className="text-xs text-rose-600 bg-rose-50 p-2 rounded">{err}</p>}
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Attending Doctor
                </label>
                <SearchableSelect
                  required
                  value={noteForm.doctorId}
                  onChange={(v) => setNoteForm({ ...noteForm, doctorId: v })}
                  placeholder="Select doctor..."
                  searchPlaceholder="Search doctor..."
                  options={doctors.map((d: any) => ({
                    value: d.id,
                    label: fmtDoctorName(d),
                    sublabel: d.specialization || d.department?.name || undefined,
                  }))}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  ICD-10 Diagnosis
                </label>
                <SearchableSelect
                  value={noteForm.icd10Code}
                  onChange={(v) => {
                    const hit = icdList.find((c: any) => c.code === v);
                    setNoteForm({ ...noteForm, icd10Code: v, icd10Label: hit?.label ?? '' });
                  }}
                  placeholder="Select diagnosis..."
                  searchPlaceholder="Search ICD-10..."
                  options={sortedIcdList.map((c: any) => ({
                    value: c.code,
                    label: `${c.code} — ${c.label}`,
                  }))}
                />
              </div>
            </div>
            {(['subjective', 'objective', 'assessment', 'plan'] as const).map((field) => (
              <div key={field}>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1 capitalize">
                  {field}
                </label>
                <textarea
                  required
                  rows={2}
                  value={noteForm[field]}
                  onChange={(e) => setNoteForm({ ...noteForm, [field]: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            ))}
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setNoteOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={createNoteMut.isPending}>
                {createNoteMut.isPending ? 'Saving...' : 'Save Note'}
              </Button>
            </div>
          </form>
        </QuickModal>
      )}

      {/* Allergy Modal */}
      {allergyOpen && (
        <QuickModal title={editingAllergy ? 'Edit Allergy' : 'Add Allergy'} onClose={() => setAllergyOpen(false)}>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              allergyMut.mutate();
            }}
          >
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Allergen</label>
              <Input
                required
                placeholder="Penicillin, Peanuts, Latex..."
                value={allergyForm.allergen}
                onChange={(e) => setAllergyForm({ ...allergyForm, allergen: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Reaction</label>
              <Input
                placeholder="Rash, anaphylaxis, swelling..."
                value={allergyForm.reaction}
                onChange={(e) => setAllergyForm({ ...allergyForm, reaction: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Severity</label>
              <Select
                value={allergyForm.severity}
                onChange={(e) => setAllergyForm({ ...allergyForm, severity: e.target.value })}
              >
                {sortByNameAsc(['MILD', 'MODERATE', 'SEVERE'], fmtEnum).map((sv) => (
                  <option key={sv} value={sv}>{fmtEnum(sv)}</option>
                ))}
              </Select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setAllergyOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={allergyMut.isPending}>
                Save Allergy
              </Button>
            </div>
          </form>
        </QuickModal>
      )}

      {/* Vitals Modal */}
      {vitalOpen && (
        <QuickModal title="Record Patient Vitals" onClose={() => setVitalOpen(false)}>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              vitalMut.mutate();
            }}
          >
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Temperature (°C)</label>
                <Input
                  type="number"
                  step="0.1"
                  value={vitalForm.temperatureC}
                  onChange={(e) => setVitalForm({ ...vitalForm, temperatureC: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Heart Rate (bpm)</label>
                <Input
                  type="number"
                  value={vitalForm.heartRate}
                  onChange={(e) => setVitalForm({ ...vitalForm, heartRate: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Systolic BP</label>
                <Input
                  type="number"
                  value={vitalForm.bpSystolic}
                  onChange={(e) => setVitalForm({ ...vitalForm, bpSystolic: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Diastolic BP</label>
                <Input
                  type="number"
                  value={vitalForm.bpDiastolic}
                  onChange={(e) => setVitalForm({ ...vitalForm, bpDiastolic: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Resp. Rate (/min)</label>
                <Input
                  type="number"
                  value={vitalForm.respRate}
                  onChange={(e) => setVitalForm({ ...vitalForm, respRate: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">SpO2 (%)</label>
                <Input
                  type="number"
                  step="0.1"
                  value={vitalForm.spo2}
                  onChange={(e) => setVitalForm({ ...vitalForm, spo2: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Weight (kg)</label>
                <Input
                  type="number"
                  step="0.1"
                  value={vitalForm.weightKg}
                  onChange={(e) => setVitalForm({ ...vitalForm, weightKg: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Height (cm)</label>
                <Input
                  type="number"
                  step="0.1"
                  value={vitalForm.heightCm}
                  onChange={(e) => setVitalForm({ ...vitalForm, heightCm: e.target.value })}
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setVitalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={vitalMut.isPending}>
                Save Vitals
              </Button>
            </div>
          </form>
        </QuickModal>
      )}

      {/* Insurance Policy Modal */}
      {insOpen && (
        <QuickModal
          title={editingIns ? 'Edit Insurance Policy' : 'Add Insurance Policy'}
          onClose={() => setInsOpen(false)}
        >
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              insMut.mutate();
            }}
          >
            <div>
              <label className="block text-xs font-medium mb-1">Insurance Provider</label>
              <SearchableSelect
                required
                value={insForm.providerId}
                onChange={(v) => setInsForm({ ...insForm, providerId: v })}
                placeholder="Select provider..."
                searchPlaceholder="Search insurance provider..."
                options={sortedProviders.map((p: any) => ({
                  value: p.id,
                  label: p.name,
                }))}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Policy Number</label>
                <Input
                  required
                  value={insForm.policyNumber}
                  onChange={(e) => setInsForm({ ...insForm, policyNumber: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Coverage (%)</label>
                <Input
                  required
                  type="number"
                  min={1}
                  max={100}
                  value={insForm.coveragePct}
                  onChange={(e) => setInsForm({ ...insForm, coveragePct: e.target.value })}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Valid From</label>
                <Input
                  type="date"
                  value={insForm.validFrom}
                  onChange={(e) => setInsForm({ ...insForm, validFrom: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Valid Until</label>
                <Input
                  type="date"
                  value={insForm.validUntil}
                  onChange={(e) => setInsForm({ ...insForm, validUntil: e.target.value })}
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setInsOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={insMut.isPending}>
                Save Policy
              </Button>
            </div>
          </form>
        </QuickModal>
      )}

      {/* Document / Immunization Modal */}
      {docOpen && (
        <QuickModal
          title={docForm.category === 'IMMUNIZATION' ? 'Record Immunization' : 'Add Clinical Document'}
          onClose={() => setDocOpen(false)}
        >
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              docMut.mutate();
            }}
          >
            <div>
              <label className="block text-xs font-medium mb-1">
                {docForm.category === 'IMMUNIZATION' ? 'Vaccine / Dose' : 'Document Title'}
              </label>
              <Input
                required
                placeholder={
                  docForm.category === 'IMMUNIZATION'
                    ? 'Influenza Vaccine 2025 (Quadrivalent)'
                    : 'Cardiology Referral Letter'
                }
                value={docForm.title}
                onChange={(e) => setDocForm({ ...docForm, title: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Category</label>
              <Select
                value={docForm.category}
                onChange={(e) => setDocForm({ ...docForm, category: e.target.value })}
              >
                {sortByNameAsc(['CLINICAL_REPORT', 'CONSENT_FORM', 'GENERAL', 'IMMUNIZATION', 'REFERRAL'], fmtEnum).map((cat) => (
                  <option key={cat} value={cat}>{fmtEnum(cat)}</option>
                ))}
              </Select>
            </div>
            <PhotoUploader
              category="documents"
              label="Document / Scan Image (optional)"
              shape="rounded"
              compact
              enableCamera
              value={docForm.fileUrl}
              onChange={(url, meta) =>
                setDocForm((f) => ({
                  ...f,
                  fileUrl: url ?? '',
                  mimeType: url ? (meta?.mimeType ?? 'image/jpeg') : '',
                }))
              }
            />
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setDocOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={docMut.isPending}>
                Save
              </Button>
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
              <img
                src={docPreview.url}
                alt={docPreview.title}
                referrerPolicy="no-referrer"
                className="max-h-[70vh] w-auto object-contain rounded"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
