import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowRight,
  ArrowUpDown,
  CheckCircle2,
  ClipboardCheck,
  FileCode2,
  MessageSquareWarning,
  Pencil,
  Plus,
  Search,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select } from '../../components/ui/Primitives';
import { QuickModal } from '../../components/ui/QuickModal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { fmtCurrency, fmtDateOnly, fmtEnum, sortByNameAsc } from '../../lib/utils';
import { useLanguage } from '../../i18n/LanguageContext';

const STATUS_TONE: Record<string, 'neutral' | 'blue' | 'indigo' | 'teal' | 'emerald'> = {
  UN_CODED: 'neutral',
  IN_REVIEW: 'blue',
  CODED: 'indigo',
  AUDITED: 'teal',
  BILLED: 'emerald',
};

const NEXT_STATUS: Record<string, { next: string; label: string }> = {
  UN_CODED: { next: 'IN_REVIEW', label: 'Start Review' },
  IN_REVIEW: { next: 'CODED', label: 'Mark Coded' },
  CODED: { next: 'AUDITED', label: 'Mark Audited' },
  AUDITED: { next: 'BILLED', label: 'Release to Billing' },
};

const QUERY_TONE: Record<string, 'rose' | 'amber' | 'emerald'> = {
  OPEN: 'rose',
  REJECTED: 'rose',
  ANSWERED: 'amber',
  RESOLVED: 'emerald',
};

const BASE_RATE = 6200;
const PAGE_SIZE = 8;

export function CodingPage() {
  const { t } = useLanguage();
  const qc = useQueryClient();
  const [tab, setTab] = useState<'ENCOUNTERS' | 'DRG'>('ENCOUNTERS');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [alertFilter, setAlertFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState<'admittedAt' | 'patientName' | 'drgWeight' | 'expectedReimbursement' | 'variance' | 'status'>('admittedAt');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);

  const [encModalOpen, setEncModalOpen] = useState(false);
  const [editingEnc, setEditingEnc] = useState<any | null>(null);
  const [queryTarget, setQueryTarget] = useState<any | null>(null);
  const [drgModalOpen, setDrgModalOpen] = useState(false);
  const [editingDrg, setEditingDrg] = useState<any | null>(null);

  const [encForm, setEncForm] = useState({
    id: '',
    admissionId: '',
    patientId: '',
    primaryIcdCode: '',
    secondaryIcd10s: [] as { code: string; description: string }[],
    procedures: [] as { code: string; description: string }[],
    drgId: '',
    status: 'IN_REVIEW',
    coderId: '',
    expectedReimbursement: '',
    actualReimbursement: '0',
    payerName: '',
    notes: '',
  });
  const [secPicker, setSecPicker] = useState('');
  const [procPicker, setProcPicker] = useState('');

  const [qForm, setQForm] = useState({
    type: 'PHYSICIAN_QUERY',
    targetRole: 'Attending Physician',
    reason: '',
  });

  const [drgForm, setDrgForm] = useState({ code: '', description: '', weight: '1.00' });

  const { data, isLoading } = useQuery<{
    encounters: any[];
    drgCodes: any[];
    icd10Catalog: { code: string; description: string }[];
    cptCatalog: { code: string; description: string }[];
    admissions: any[];
    summary: {
      totalEncounters: number;
      uncodedCount: number;
      inReviewCount: number;
      codedCount: number;
      openQueries: number;
      cmi: number;
      totalExpected: number;
      totalActual: number;
      netVariance: number;
    };
  }>({
    queryKey: ['ops', 'coding'],
    queryFn: () => apiFetch('/ops/coding'),
  });

  const { data: patients = [] } = useQuery<any[]>({
    queryKey: ['patients-picker'],
    queryFn: async () => {
      const r = await apiFetch<any>('/patients?limit=100');
      return Array.isArray(r) ? r : r?.items ?? [];
    },
  });

  const { data: employees = [] } = useQuery<any[]>({
    queryKey: ['employees-picker'],
    queryFn: async () => {
      const r = await apiFetch<any>('/employees?limit=100');
      return Array.isArray(r) ? r : r?.items ?? [];
    },
  });

  const encounters = data?.encounters ?? [];
  const drgCodes = data?.drgCodes ?? [];
  const icd10Catalog = data?.icd10Catalog ?? [];
  const cptCatalog = data?.cptCatalog ?? [];
  const admissions = data?.admissions ?? [];
  const summary = data?.summary;

  const icdOptions = useMemo(
    () =>
      sortByNameAsc(
        icd10Catalog.map((c) => ({
          value: c.code,
          label: `${c.code} — ${c.description}`,
          badge: 'ICD-10-CM',
        })),
        (x) => x.label,
      ),
    [icd10Catalog],
  );

  const cptOptions = useMemo(
    () =>
      sortByNameAsc(
        cptCatalog.map((c) => ({
          value: c.code,
          label: `${c.code} — ${c.description}`,
          badge: c.code.length === 7 ? 'ICD-10-PCS' : 'CPT',
        })),
        (x) => x.label,
      ),
    [cptCatalog],
  );

  const drgOptions = useMemo(
    () =>
      sortByNameAsc(
        drgCodes.map((d) => ({
          value: d.id,
          label: `${d.code} — ${d.description}`,
          sublabel: `Rel. Weight ${Number(d.weight).toFixed(2)} · Est. ${fmtCurrency(Number(d.weight) * BASE_RATE)}`,
          badge: `wt ${Number(d.weight).toFixed(2)}`,
        })),
        (x) => x.label,
      ),
    [drgCodes],
  );

  const coderOptions = useMemo(
    () =>
      sortByNameAsc(
        employees.map((e: any) => ({
          value: e.id,
          label: `${e.firstName} ${e.lastName}`,
          sublabel: e.designation || 'HIM / Coding Specialist',
        })),
        (x) => x.label,
      ),
    [employees],
  );

  const encounterPickOptions = useMemo(() => {
    const admOpts = admissions.map((a) => ({
      value: `ADM:${a.id}`,
      label: a.patientName,
      sublabel: a.diagnosis || 'Inpatient Encounter',
      badge: 'IPD',
    }));
    const admPids = new Set(admissions.map((a) => a.patientId));
    const extraPatients = patients
      .filter((p: any) => !admPids.has(p.id))
      .slice(0, 40)
      .map((p: any) => ({
        value: `PAT:${p.id}`,
        label: `${p.firstName} ${p.lastName}`,
        sublabel: `Outpatient / New Coding Encounter · ${p.gender}`,
        badge: 'OPD',
      }));
    return sortByNameAsc([...admOpts, ...extraPatients], (x) => x.label);
  }, [admissions, patients]);

  const toggleSort = (key: typeof sortBy) => {
    if (sortBy === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortBy(key);
      setSortDir('asc');
    }
    setPage(1);
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const statusOrder: Record<string, number> = { UN_CODED: 0, IN_REVIEW: 1, CODED: 2, AUDITED: 3, BILLED: 4 };
    const list = encounters.filter((e) => {
      if (statusFilter !== 'ALL' && e.status !== statusFilter) return false;
      if (alertFilter === 'HAS_OPEN_QUERY' && Number(e.openQueryCount || 0) === 0) return false;
      if (alertFilter === 'VARIANCE_ALERT' && Number(e.variance || 0) >= 0) return false;
      if (!q) return true;
      return [
        e.encounterCode,
        e.patientName,
        e.patientCode,
        e.bedLabel,
        e.admittingDiagnosis,
        e.drgCode,
        e.drgDescription,
        e.coderName,
        e.primaryIcd10?.code,
        e.primaryIcd10?.description,
        ...(e.secondaryIcd10s ?? []).map((x: any) => `${x.code} ${x.description}`),
        ...(e.procedures ?? []).map((x: any) => `${x.code} ${x.description}`),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
    return [...list].sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'admittedAt') cmp = new Date(a.admittedAt).getTime() - new Date(b.admittedAt).getTime();
      else if (sortBy === 'drgWeight') cmp = Number(a.drgWeight || 0) - Number(b.drgWeight || 0);
      else if (sortBy === 'expectedReimbursement') cmp = Number(a.expectedReimbursement || 0) - Number(b.expectedReimbursement || 0);
      else if (sortBy === 'variance') cmp = Number(a.variance || 0) - Number(b.variance || 0);
      else if (sortBy === 'status') cmp = (statusOrder[a.status] ?? 9) - (statusOrder[b.status] ?? 9);
      else cmp = String(a.patientName || '').localeCompare(String(b.patientName || ''));
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [encounters, search, statusFilter, alertFilter, sortBy, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const openNewEncounter = () => {
    setEditingEnc(null);
    const firstAdm = admissions[0];
    setEncForm({
      id: '',
      admissionId: firstAdm?.id ?? '',
      patientId: firstAdm?.patientId ?? patients[0]?.id ?? '',
      primaryIcdCode: icd10Catalog[0]?.code ?? '',
      secondaryIcd10s: [],
      procedures: [],
      drgId: drgCodes[0]?.id ?? '',
      status: 'IN_REVIEW',
      coderId: coderOptions[0]?.value ?? '',
      expectedReimbursement: drgCodes[0] ? String(Math.round(Number(drgCodes[0].weight) * BASE_RATE)) : '',
      actualReimbursement: '0',
      payerName: 'Hospital Insurance / TPA',
      notes: firstAdm?.diagnosis ?? '',
    });
    setSecPicker('');
    setProcPicker('');
    setEncModalOpen(true);
  };

  const openEditEncounter = (enc: any) => {
    setEditingEnc(enc);
    setEncForm({
      id: enc.id,
      admissionId: enc.admissionId ?? '',
      patientId: enc.patientId ?? '',
      primaryIcdCode: enc.primaryIcd10?.code ?? '',
      secondaryIcd10s: Array.isArray(enc.secondaryIcd10s) ? enc.secondaryIcd10s : [],
      procedures: Array.isArray(enc.procedures) ? enc.procedures : [],
      drgId: enc.drgId ?? '',
      status: enc.status ?? 'IN_REVIEW',
      coderId: enc.coderId ?? coderOptions[0]?.value ?? '',
      expectedReimbursement: String(enc.expectedReimbursement ?? 0),
      actualReimbursement: String(enc.actualReimbursement ?? 0),
      payerName: enc.payerName ?? '',
      notes: enc.notes ?? enc.admittingDiagnosis ?? '',
    });
    setSecPicker('');
    setProcPicker('');
    setEncModalOpen(true);
  };

  const handlePickEncounter = (val: string) => {
    if (val.startsWith('ADM:')) {
      const admId = val.slice(4);
      const adm = admissions.find((a) => a.id === admId);
      if (adm) {
        setEncForm((f) => ({ ...f, admissionId: adm.id, patientId: adm.patientId, notes: adm.diagnosis || f.notes }));
      }
    } else if (val.startsWith('PAT:')) {
      const patId = val.slice(4);
      setEncForm((f) => ({ ...f, admissionId: '', patientId: patId }));
    }
  };

  const handlePickDrg = (drgId: string) => {
    const found = drgCodes.find((d) => d.id === drgId);
    setEncForm((f) => ({
      ...f,
      drgId,
      expectedReimbursement: found ? String(Math.round(Number(found.weight) * BASE_RATE)) : f.expectedReimbursement,
    }));
  };

  const saveEncMut = useMutation({
    mutationFn: () => {
      const primary = icd10Catalog.find((c) => c.code === encForm.primaryIcdCode) ?? null;
      const payload = {
        ...encForm,
        primaryIcd10: primary,
        expectedReimbursement: Number(encForm.expectedReimbursement || 0),
        actualReimbursement: Number(encForm.actualReimbursement || 0),
      };
      return editingEnc
        ? apiFetch(`/ops/coding/encounters/${editingEnc.id}`, { method: 'PATCH', body: JSON.stringify(payload) })
        : apiFetch('/ops/coding/encounters', { method: 'POST', body: JSON.stringify(payload) });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ops', 'coding'] });
      setEncModalOpen(false);
      toast.success(editingEnc ? 'Encounter coding updated.' : 'Coded encounter saved.');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to save coding encounter'),
  });

  const advanceStatusMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiFetch(`/ops/coding/encounters/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ops', 'coding'] });
      toast.success('Coding status advanced.');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to update status'),
  });

  const addQueryMut = useMutation({
    mutationFn: () =>
      apiFetch(`/ops/coding/encounters/${queryTarget.id}/queries`, {
        method: 'POST',
        body: JSON.stringify(qForm),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ops', 'coding'] });
      setQForm({ ...qForm, reason: '' });
      setQueryTarget(null);
      toast.success('Coding query / rejection logged.');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to log query'),
  });

  const resolveQueryMut = useMutation({
    mutationFn: ({ encId, qid }: { encId: string; qid: string }) =>
      apiFetch(`/ops/coding/encounters/${encId}/queries/${qid}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'RESOLVED', resolutionNote: 'Documentation clarified & verified in chart.' }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ops', 'coding'] });
      setQueryTarget(null);
      toast.success('Query resolved.');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to resolve query'),
  });

  const saveDrgMut = useMutation({
    mutationFn: () =>
      editingDrg
        ? apiFetch(`/ops/coding/drg/${editingDrg.id}`, { method: 'PATCH', body: JSON.stringify(drgForm) })
        : apiFetch('/ops/coding/drg', { method: 'POST', body: JSON.stringify(drgForm) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ops', 'coding'] });
      setDrgModalOpen(false);
      toast.success(editingDrg ? 'DRG code updated.' : 'DRG code added.');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to save DRG code'),
  });

  const deleteDrgMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/ops/coding/drg/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ops', 'coding'] });
      toast.success('DRG code deleted.');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to delete DRG code'),
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Medical Coding &amp; DRG</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Encounter ICD-10-CM &amp; CPT/ICD-10-PCS coding, MS-DRG assignment, Case Mix Index (CMI), reimbursement variance, and query tracking.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {tab === 'ENCOUNTERS' ? (
            <Button onClick={openNewEncounter}>
              <Plus className="h-4 w-4" /> New Coded Encounter
            </Button>
          ) : (
            <Button onClick={() => { setEditingDrg(null); setDrgForm({ code: 'DRG-', description: '', weight: '1.25' }); setDrgModalOpen(true); }}>
              <Plus className="h-4 w-4" /> New DRG Code
            </Button>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-indigo-600">Case Mix Index (CMI)</p>
            <FileCode2 className="h-4 w-4 text-indigo-600" />
          </div>
          <p className="text-2xl font-bold text-indigo-600 mt-1">{summary ? summary.cmi.toFixed(3) : '0.000'}</p>
          <p className="text-[11px] text-slate-500">Avg DRG relative weight · {drgCodes.length} DRGs</p>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-emerald-600">Coding Progress</p>
            <ClipboardCheck className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-bold text-emerald-600 mt-1">
            {summary?.codedCount ?? 0} / {summary?.totalEncounters ?? 0}
          </p>
          <p className="text-[11px] text-slate-500">{summary?.uncodedCount ?? 0} un-coded · {summary?.inReviewCount ?? 0} in review</p>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">Expected vs Actual</p>
            <Wallet className="h-4 w-4 text-slate-500" />
          </div>
          <p className="text-lg font-bold mt-1">
            {fmtCurrency(summary?.totalActual ?? 0)}
            <span className="text-xs font-normal text-slate-500"> / {fmtCurrency(summary?.totalExpected ?? 0)}</span>
          </p>
          <p className={`text-[11px] font-medium ${(summary?.netVariance ?? 0) < 0 ? 'text-amber-600' : 'text-emerald-600'}`}>
            Variance: {(summary?.netVariance ?? 0) >= 0 ? '+' : ''}{fmtCurrency(summary?.netVariance ?? 0)}
          </p>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-rose-600">Queries &amp; Rejections</p>
            <MessageSquareWarning className="h-4 w-4 text-rose-600" />
          </div>
          <p className="text-2xl font-bold text-rose-600 mt-1">{summary?.openQueries ?? 0}</p>
          <p className="text-[11px] text-slate-500">Open physician queries / denials</p>
        </Card>
      </div>

      {/* Sub-tabs */}
      <div className="flex gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        <Button variant={tab === 'ENCOUNTERS' ? 'primary' : 'secondary'} onClick={() => setTab('ENCOUNTERS')}>
          Encounter Coding Workbench ({encounters.length})
        </Button>
        <Button variant={tab === 'DRG' ? 'primary' : 'secondary'} onClick={() => setTab('DRG')}>
          DRG Weight Catalog ({drgCodes.length})
        </Button>
      </div>

      {tab === 'ENCOUNTERS' ? (
        <>
          {/* Filter Bar */}
          <Card className="p-3 flex flex-wrap gap-2.5 items-center">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
              <Input
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                placeholder="Search patient, ADM #, ICD-10, CPT, DRG, coder..."
                className="pl-9"
              />
            </div>
            <Select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} className="w-40">
              <option value="ALL">All Statuses</option>
              <option value="AUDITED">Audited</option>
              <option value="BILLED">Billed</option>
              <option value="CODED">Coded</option>
              <option value="IN_REVIEW">In Review</option>
              <option value="UN_CODED">Un-coded</option>
            </Select>
            <Select value={alertFilter} onChange={(e) => { setAlertFilter(e.target.value); setPage(1); }} className="w-48">
              <option value="ALL">All Encounters</option>
              <option value="HAS_OPEN_QUERY">Open Query / Rejection</option>
              <option value="VARIANCE_ALERT">Under-Reimbursed (&lt; Expected)</option>
            </Select>
          </Card>

          <Card className="overflow-x-auto">
            {isLoading ? (
              <p className="p-6 text-sm text-slate-500">Loading coding encounters...</p>
            ) : (
              <>
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-[10px] uppercase text-slate-500 bg-slate-50 dark:bg-slate-800/50">
                      <th className="px-2 py-2 cursor-pointer select-none" onClick={() => toggleSort('admittedAt')}>
                        <span className="inline-flex items-center gap-1">Encounter <ArrowUpDown className="h-3 w-3" /></span>
                      </th>
                      <th className="px-2 py-2 cursor-pointer select-none" onClick={() => toggleSort('patientName')}>
                        <span className="inline-flex items-center gap-1">Patient / Bed <ArrowUpDown className="h-3 w-3" /></span>
                      </th>
                      <th className="px-2 py-2">ICD-10 &amp; CPT</th>
                      <th className="px-2 py-2 cursor-pointer select-none" onClick={() => toggleSort('drgWeight')}>
                        <span className="inline-flex items-center gap-1">DRG / CMI <ArrowUpDown className="h-3 w-3" /></span>
                      </th>
                      <th className="px-2 py-2 cursor-pointer select-none" onClick={() => toggleSort('expectedReimbursement')}>
                        <span className="inline-flex items-center gap-1">Reimb. <ArrowUpDown className="h-3 w-3" /></span>
                      </th>
                      <th className="px-2 py-2 cursor-pointer select-none" onClick={() => toggleSort('status')}>
                        <span className="inline-flex items-center gap-1">Status <ArrowUpDown className="h-3 w-3" /></span>
                      </th>
                      <th className="px-2 py-2 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paged.map((enc) => {
                      const nextStep = NEXT_STATUS[enc.status];
                      return (
                        <tr key={enc.id} className="border-b border-slate-100 dark:border-slate-800/60 align-top hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                          <td className="px-2 py-2 whitespace-nowrap">
                            <div className="font-semibold text-xs text-slate-900 dark:text-slate-100">{fmtDateOnly(enc.admittedAt)}</div>
                            <div className="text-[11px] text-slate-500 mt-0.5 truncate max-w-[115px]">{enc.attendingDoctor}</div>
                          </td>
                          <td className="px-2 py-2 max-w-[125px]">
                            <div className="font-semibold text-slate-900 dark:text-slate-100">{enc.patientName}</div>
                            <div className="text-[11px] text-slate-500 truncate">{enc.bedLabel}</div>
                          </td>
                          <td className="px-2 py-2 text-[11px] max-w-[190px] space-y-1">
                            {enc.primaryIcd10 ? (
                              <div>
                                <span className="font-mono font-semibold text-blue-700 dark:text-blue-300">{enc.primaryIcd10.code}</span>{' '}
                                <span className="text-slate-700 dark:text-slate-300">{enc.primaryIcd10.description}</span>
                              </div>
                            ) : (
                              <div className="text-slate-400 italic">Primary Dx: {enc.admittingDiagnosis}</div>
                            )}
                            {(enc.secondaryIcd10s ?? []).length > 0 && (
                              <div className="flex flex-wrap gap-1">
                                {enc.secondaryIcd10s.map((s: any) => (
                                  <span key={s.code} title={s.description} className="rounded bg-slate-100 dark:bg-slate-800 px-1 py-0.5 font-mono text-[10px]">
                                    +{s.code}
                                  </span>
                                ))}
                              </div>
                            )}
                            {(enc.procedures ?? []).length > 0 && (
                              <div className="flex flex-wrap gap-1">
                                {enc.procedures.map((p: any) => (
                                  <span key={p.code} title={p.description} className="rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 px-1 py-0.5 font-mono text-[10px]">
                                    CPT {p.code}
                                  </span>
                                ))}
                              </div>
                            )}
                          </td>
                          <td className="px-2 py-2 text-[11px] max-w-[115px]">
                            {enc.drgCode ? (
                              <>
                                <div className="font-mono font-bold text-slate-900 dark:text-slate-100">{enc.drgCode}</div>
                                <div className="text-[10px] text-slate-500 truncate" title={enc.drgDescription}>{enc.drgDescription}</div>
                                <div className="text-[10px] font-mono text-indigo-600">Wt {Number(enc.drgWeight).toFixed(2)}</div>
                              </>
                            ) : (
                              <span className="text-slate-400">Unassigned</span>
                            )}
                          </td>
                          <td className="px-2 py-2 text-[11px] whitespace-nowrap">
                            <div><span className="text-slate-500">Exp:</span> <span className="font-semibold tabular-nums">{fmtCurrency(enc.expectedReimbursement || 0)}</span></div>
                            <div><span className="text-slate-500">Act:</span> <span className="font-semibold tabular-nums">{fmtCurrency(enc.actualReimbursement || 0)}</span></div>
                            {enc.expectedReimbursement > 0 && (
                              <div className={`text-[10px] font-mono ${enc.variance < 0 ? 'text-amber-600' : 'text-emerald-600'}`}>
                                {enc.variance >= 0 ? '+' : ''}{fmtCurrency(enc.variance)}
                              </div>
                            )}
                          </td>
                          <td className="px-2 py-2 text-[11px] space-y-1">
                            <div className="flex flex-wrap items-center gap-1">
                              <Badge tone={STATUS_TONE[enc.status] ?? 'neutral'}>{fmtEnum(enc.status)}</Badge>
                              {enc.openQueryCount > 0 && (
                                <Badge tone="rose">{enc.openQueryCount} Query</Badge>
                              )}
                            </div>
                            <div className="text-[10px] text-slate-500 truncate max-w-[100px]">{enc.coderName || 'Unassigned'}</div>
                            {enc.codedAt && <div className="text-[10px] text-slate-400">Coded {fmtDateOnly(enc.codedAt)}</div>}
                          </td>
                          <td className="px-2 py-2 text-right">
                            <div className="inline-flex flex-wrap justify-end gap-1 max-w-[145px]">
                              {nextStep && (
                                <Button
                                  className="px-1.5 py-0.5 text-[11px] whitespace-nowrap shrink-0"
                                  disabled={advanceStatusMut.isPending}
                                  onClick={() => advanceStatusMut.mutate({ id: enc.id, status: nextStep.next })}
                                >
                                  {nextStep.label} <ArrowRight className="h-3 w-3" />
                                </Button>
                              )}
                              <Button variant="secondary" className="px-1.5 py-0.5 text-[11px] whitespace-nowrap shrink-0" onClick={() => setQueryTarget(enc)}>
                                <AlertCircle className="h-3 w-3" /> Query ({(enc.queries ?? []).length})
                              </Button>
                              <Button variant="secondary" className="px-1.5 py-0.5 text-[11px] whitespace-nowrap shrink-0" onClick={() => openEditEncounter(enc)}>
                                <Pencil className="h-3 w-3" /> Code
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {paged.length === 0 && (
                      <tr>
                        <td colSpan={7} className="px-4 py-8 text-center text-sm text-slate-500">
                          No coding encounters match your filters.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>

                {/* Pagination */}
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                  <span>
                    Showing {filtered.length === 0 ? 0 : (page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, filtered.length)} of {filtered.length} encounters
                  </span>
                  <div className="flex items-center gap-1.5">
                    <Button variant="secondary" className="px-2.5 py-1 text-xs" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
                    <span className="px-2 font-medium">Page {page} of {totalPages}</span>
                    <Button variant="secondary" className="px-2.5 py-1 text-xs" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>Next</Button>
                  </div>
                </div>
              </>
            )}
          </Card>
        </>
      ) : (
        /* DRG Weight Catalog Tab */
        <Card className="overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 bg-slate-50 dark:bg-slate-800/50">
                <th className="px-4 py-2.5">DRG Code</th>
                <th className="px-4 py-2.5">Clinical Description</th>
                <th className="px-4 py-2.5">Relative Weight</th>
                <th className="px-4 py-2.5">
                  {t('Est. Base Reimbursement')} ({fmtCurrency(BASE_RATE, 0)} {t('rate')})
                </th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {drgCodes.map((d) => (
                <tr key={d.id} className="border-b border-slate-100 dark:border-slate-800/60">
                  <td className="px-4 py-3 font-mono font-bold text-emerald-700 dark:text-emerald-400">{d.code}</td>
                  <td className="px-4 py-3 font-medium">{d.description}</td>
                  <td className="px-4 py-3 font-mono"><Badge tone="indigo">{Number(d.weight).toFixed(2)}</Badge></td>
                  <td className="px-4 py-3 font-semibold">{fmtCurrency(Number(d.weight) * BASE_RATE)}</td>
                  <td className="px-4 py-3 text-right whitespace-nowrap space-x-1">
                    <Button
                      variant="secondary"
                      className="px-2 py-1 text-xs"
                      onClick={() => {
                        setEditingDrg(d);
                        setDrgForm({ code: d.code, description: d.description, weight: String(d.weight) });
                        setDrgModalOpen(true);
                      }}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="secondary"
                      className="px-2 py-1 text-xs text-rose-600"
                      onClick={() => deleteDrgMut.mutate(d.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {/* Encounter Coding Modal (Singular Titles + Searchable Pickers) */}
      {encModalOpen && (
        <QuickModal
          title={editingEnc ? `Edit Encounter Coding · ${editingEnc.patientName}` : 'New Coded Encounter'}
          onClose={() => setEncModalOpen(false)}
          size="xl"
        >
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); saveEncMut.mutate(); }}>
            {!editingEnc ? (
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Patient / Inpatient Admission *
                </label>
                <SearchableSelect
                  required
                  value={encForm.admissionId ? `ADM:${encForm.admissionId}` : encForm.patientId ? `PAT:${encForm.patientId}` : ''}
                  onChange={handlePickEncounter}
                  options={encounterPickOptions}
                  placeholder="Search patient or encounter..."
                  searchPlaceholder="Type patient name or diagnosis..."
                />
              </div>
            ) : (
              <div className="rounded-lg bg-slate-50 dark:bg-slate-800/50 p-3 flex flex-wrap justify-between gap-2 text-xs">
                <div>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">{editingEnc.patientName}</span>
                  <div className="text-slate-500">{editingEnc.bedLabel} · Admitted {fmtDateOnly(editingEnc.admittedAt)}</div>
                </div>
                <Badge tone={STATUS_TONE[editingEnc.status] ?? 'neutral'}>{fmtEnum(editingEnc.status)}</Badge>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Primary ICD-10-CM Diagnosis
                </label>
                <SearchableSelect
                  value={encForm.primaryIcdCode}
                  onChange={(val) => setEncForm({ ...encForm, primaryIcdCode: val })}
                  options={icdOptions}
                  placeholder="Search primary ICD-10-CM code..."
                  searchPlaceholder="Type J18.9, sepsis, pneumonia..."
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  MS-DRG Assignment
                </label>
                <SearchableSelect
                  value={encForm.drgId}
                  onChange={handlePickDrg}
                  options={drgOptions}
                  placeholder="Search DRG code or weight..."
                  searchPlaceholder="Type DRG-470, pneumonia, heart..."
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Secondary ICD-10-CM Codes (CC / MCC)
                </label>
                <SearchableSelect
                  value={secPicker}
                  onChange={(code) => {
                    const found = icd10Catalog.find((c) => c.code === code);
                    if (found && !encForm.secondaryIcd10s.some((x) => x.code === code)) {
                      setEncForm((f) => ({ ...f, secondaryIcd10s: [...f.secondaryIcd10s, found] }));
                    }
                    setSecPicker('');
                  }}
                  options={icdOptions}
                  placeholder="Add secondary diagnosis code..."
                  searchPlaceholder="Search comorbidity ICD-10-CM..."
                />
                <div className="flex flex-wrap gap-1 min-h-[24px]">
                  {encForm.secondaryIcd10s.map((s) => (
                    <span key={s.code} className="inline-flex items-center gap-1 rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-mono">
                      {s.code}
                      <button type="button" onClick={() => setEncForm((f) => ({ ...f, secondaryIcd10s: f.secondaryIcd10s.filter((x) => x.code !== s.code) }))}>
                        <X className="h-3 w-3 text-slate-400 hover:text-rose-500" />
                      </button>
                    </span>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  CPT / ICD-10-PCS Procedures
                </label>
                <SearchableSelect
                  value={procPicker}
                  onChange={(code) => {
                    const found = cptCatalog.find((c) => c.code === code);
                    if (found && !encForm.procedures.some((x) => x.code === code)) {
                      setEncForm((f) => ({ ...f, procedures: [...f.procedures, found] }));
                    }
                    setProcPicker('');
                  }}
                  options={cptOptions}
                  placeholder="Add CPT or ICD-10-PCS procedure..."
                  searchPlaceholder="Search procedure code or name..."
                />
                <div className="flex flex-wrap gap-1 min-h-[24px]">
                  {encForm.procedures.map((p) => (
                    <span key={p.code} className="inline-flex items-center gap-1 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 px-2 py-0.5 text-[11px] font-mono">
                      {p.code}
                      <button type="button" onClick={() => setEncForm((f) => ({ ...f, procedures: f.procedures.filter((x) => x.code !== p.code) }))}>
                        <X className="h-3 w-3 text-indigo-400 hover:text-rose-500" />
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Coding Status</label>
                <Select value={encForm.status} onChange={(e) => setEncForm({ ...encForm, status: e.target.value })}>
                  <option value="AUDITED">Audited</option>
                  <option value="BILLED">Billed</option>
                  <option value="CODED">Coded</option>
                  <option value="IN_REVIEW">In Review</option>
                  <option value="UN_CODED">Un-coded</option>
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Assigned Coder</label>
                <SearchableSelect
                  value={encForm.coderId}
                  onChange={(val) => setEncForm({ ...encForm, coderId: val })}
                  options={coderOptions}
                  placeholder="Select coder..."
                  searchPlaceholder="Search staff name..."
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Expected Reimb. (৳)</label>
                <Input type="number" step="0.01" value={encForm.expectedReimbursement} onChange={(e) => setEncForm({ ...encForm, expectedReimbursement: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Actual Reimb. (৳)</label>
                <Input type="number" step="0.01" value={encForm.actualReimbursement} onChange={(e) => setEncForm({ ...encForm, actualReimbursement: e.target.value })} />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Payer / Insurance Plan</label>
                <Input value={encForm.payerName} onChange={(e) => setEncForm({ ...encForm, payerName: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Coding Notes / Clinical Abstract</label>
                <Input value={encForm.notes} onChange={(e) => setEncForm({ ...encForm, notes: e.target.value })} />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <Button type="button" variant="secondary" onClick={() => setEncModalOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={saveEncMut.isPending}>
                {saveEncMut.isPending ? 'Saving...' : 'Save Encounter Coding'}
              </Button>
            </div>
          </form>
        </QuickModal>
      )}

      {/* Queries & Payer Rejections Modal */}
      {queryTarget && (
        <QuickModal
          title={`Coding Queries & Rejections · ${queryTarget.patientName}`}
          onClose={() => setQueryTarget(null)}
          size="lg"
        >
          <div className="space-y-4">
            <div className="rounded-lg bg-slate-50 dark:bg-slate-800/50 p-3 text-xs flex justify-between items-center">
              <div>
                <span className="font-semibold">{queryTarget.patientName}</span> · DRG: {queryTarget.drgCode || 'Unassigned'}
              </div>
              <Badge tone={STATUS_TONE[queryTarget.status] ?? 'neutral'}>{fmtEnum(queryTarget.status)}</Badge>
            </div>

            <div className="space-y-2 max-h-56 overflow-y-auto">
              {(queryTarget.queries ?? []).length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-3">No queries or payer rejections logged on this encounter.</p>
              ) : (
                (queryTarget.queries ?? []).map((q: any) => (
                  <div key={q.id} className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <Badge tone={QUERY_TONE[q.status] ?? 'amber'}>{fmtEnum(q.status)}</Badge>
                        <Badge tone="indigo">{fmtEnum(q.type)}</Badge>
                        <span className="text-slate-500">{fmtDateOnly(q.raisedAt)}</span>
                      </div>
                      {q.status !== 'RESOLVED' && (
                        <Button
                          className="px-2 py-0.5 text-[11px]"
                          disabled={resolveQueryMut.isPending}
                          onClick={() => resolveQueryMut.mutate({ encId: queryTarget.id, qid: q.id })}
                        >
                          <CheckCircle2 className="h-3 w-3" /> Resolve
                        </Button>
                      )}
                    </div>
                    <div className="font-medium text-slate-900 dark:text-slate-100">{q.reason}</div>
                    <div className="text-slate-500">
                      Target: {q.targetRole} · Raised by: {q.raisedBy}
                      {q.resolutionNote ? ` · Resolution: ${q.resolutionNote}` : ''}
                    </div>
                  </div>
                ))
              )}
            </div>

            <form
              className="border-t border-slate-200 dark:border-slate-800 pt-3 space-y-2.5"
              onSubmit={(e) => { e.preventDefault(); addQueryMut.mutate(); }}
            >
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Log Coding Query / Payer Rejection</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <Select value={qForm.type} onChange={(e) => setQForm({ ...qForm, type: e.target.value })}>
                  <option value="AUDIT_FLAG">Internal DRG Audit Flag</option>
                  <option value="PAYER_REJECTION">Payer Claim Rejection / Denial</option>
                  <option value="PHYSICIAN_QUERY">Physician Clarification Query</option>
                </Select>
                <Select value={qForm.targetRole} onChange={(e) => setQForm({ ...qForm, targetRole: e.target.value })}>
                  <option value="Attending Physician">Attending Physician</option>
                  <option value="Billing & Coding Lead">Billing &amp; Coding Lead</option>
                  <option value="Case Manager">Case Manager</option>
                  <option value="Consulting Specialist">Consulting Specialist</option>
                  <option value="Nursing Supervisor">Nursing Supervisor</option>
                </Select>
              </div>
              <Input
                required
                value={qForm.reason}
                onChange={(e) => setQForm({ ...qForm, reason: e.target.value })}
                placeholder="Specify clinical documentation gap or payer denial code..."
              />
              <div className="flex justify-end gap-2">
                <Button type="button" variant="secondary" onClick={() => setQueryTarget(null)}>Close</Button>
                <Button type="submit" disabled={addQueryMut.isPending}>Submit Query</Button>
              </div>
            </form>
          </div>
        </QuickModal>
      )}

      {/* DRG Code Modal (Singular Title) */}
      {drgModalOpen && (
        <QuickModal
          title={editingDrg ? 'Edit DRG Code' : 'New DRG Code'}
          onClose={() => setDrgModalOpen(false)}
        >
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); saveDrgMut.mutate(); }}>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">DRG Code *</label>
              <Input required value={drgForm.code} onChange={(e) => setDrgForm({ ...drgForm, code: e.target.value })} placeholder="DRG-194" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Description *</label>
              <Input required value={drgForm.description} onChange={(e) => setDrgForm({ ...drgForm, description: e.target.value })} placeholder="Simple Pneumonia & Pleurisy w/ CC" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Relative Weight *</label>
              <Input type="number" step="0.01" min="0.1" required value={drgForm.weight} onChange={(e) => setDrgForm({ ...drgForm, weight: e.target.value })} />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setDrgModalOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={saveDrgMut.isPending}>{editingDrg ? 'Save DRG Code' : 'Create DRG Code'}</Button>
            </div>
          </form>
        </QuickModal>
      )}
    </div>
  );
}
