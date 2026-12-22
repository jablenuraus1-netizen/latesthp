import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import {
  AlertTriangle,
  Archive,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  History,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { fmtEnum, sortByNameAsc } from '../../lib/utils';
import { BLOOD_GROUPS, GUARDIAN_RELATIONS } from '../../lib/options';
import { Badge, Button, Card, Input, Select, Skeleton } from '../../components/ui/Primitives';
import { QuickModal, downloadAuthFile } from '../../components/ui/QuickModal';
import { Avatar } from '../../components/ui/Avatar';
import { PhotoUploader } from '../../components/ui/PhotoUploader';
import { useLanguage } from '../../i18n/LanguageContext';

type SortField = 'firstName' | 'gender' | 'bloodGroup' | 'city' | 'createdAt';

export function PatientsPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { t, tn, isBn, lang } = useLanguage();
  const [search, setSearch] = useState('');
  const [genderFilter, setGenderFilter] = useState('');
  const [bloodFilter, setBloodFilter] = useState('');
  const [cityFilter, setCityFilter] = useState('');
  const [includeArchived, setIncludeArchived] = useState(false);
  const [sortBy, setSortBy] = useState<SortField>('firstName');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const limit = 12;

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<any | null>(null);
  const [err, setErr] = useState('');
  const [dupMatches, setDupMatches] = useState<any[]>([]);
  const [form, setForm] = useState({
    firstName: '',
    lastName: '',
    phone: '',
    email: '',
    nationalId: '',
    photoUrl: '',
    gender: 'MALE',
    bloodGroup: 'O+',
    dateOfBirth: '1990-01-01',
    city: '',
    address: '',
    guardianName: '',
    guardianRelation: 'Father',
    guardianPhone: '',
    guardianNid: '',
    guardianAddress: '',
    guardianPhotoUrl: '',
  });

  useEffect(() => {
    if (!open) {
      setDupMatches([]);
      return;
    }
    const hasKey =
      form.phone.trim().length >= 6 ||
      form.email.trim().includes('@') ||
      form.nationalId.trim().length >= 5 ||
      (form.firstName.trim().length >= 2 && form.lastName.trim().length >= 2 && Boolean(form.dateOfBirth));
    if (!hasKey) {
      setDupMatches([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const qs = new URLSearchParams();
        if (form.firstName.trim()) qs.set('firstName', form.firstName.trim());
        if (form.lastName.trim()) qs.set('lastName', form.lastName.trim());
        if (form.phone.trim()) qs.set('phone', form.phone.trim());
        if (form.email.trim()) qs.set('email', form.email.trim());
        if (form.nationalId.trim()) qs.set('nationalId', form.nationalId.trim());
        if (form.dateOfBirth) qs.set('dateOfBirth', form.dateOfBirth);
        if (editing?.id) qs.set('excludeId', editing.id);
        const r = await apiFetch<{ hasDuplicate: boolean; matches: any[] }>(`/patients/check-duplicate?${qs.toString()}`);
        setDupMatches(r?.matches ?? []);
      } catch {
        setDupMatches([]);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [open, editing?.id, form.firstName, form.lastName, form.phone, form.email, form.nationalId, form.dateOfBirth]);

  const { data: cities = [] } = useQuery<string[]>({
    queryKey: ['patient-cities'],
    queryFn: () => apiFetch<string[]>('/patients/meta/cities'),
  });

  const { data: res, isLoading } = useQuery<any>({
    queryKey: ['patients', search, genderFilter, bloodFilter, cityFilter, includeArchived, sortBy, sortDir, page],
    queryFn: () => {
      const qs = new URLSearchParams({
        page: String(page),
        limit: String(limit),
        sortBy,
        sortDir,
      });
      if (search.trim()) qs.set('search', search.trim());
      if (genderFilter) qs.set('gender', genderFilter);
      if (bloodFilter) qs.set('bloodGroup', bloodFilter);
      if (cityFilter) qs.set('city', cityFilter);
      if (includeArchived) qs.set('includeArchived', 'true');
      return apiFetch(`/patients?${qs.toString()}`);
    },
  });

  const items: any[] = Array.isArray(res) ? res : res?.items ?? [];
  const total = Number(res?.total ?? items.length);
  const totalPages = Number(res?.totalPages ?? 1);

  const toggleSort = (field: SortField) => {
    setPage(1);
    if (sortBy === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortDir('asc');
    }
  };

  const openAdd = () => {
    setEditing(null);
    setErr('');
    setDupMatches([]);
    setForm({
      firstName: '',
      lastName: '',
      phone: '',
      email: '',
      nationalId: '',
      photoUrl: '',
      gender: 'MALE',
      bloodGroup: 'O+',
      dateOfBirth: '1990-01-01',
      city: '',
      address: '',
      guardianName: '',
      guardianRelation: 'Father',
      guardianPhone: '',
      guardianNid: '',
      guardianAddress: '',
      guardianPhotoUrl: '',
    });
    setOpen(true);
  };

  const openEdit = (p: any) => {
    setEditing(p);
    setErr('');
    setDupMatches([]);
    setForm({
      firstName: p.firstName ?? '',
      lastName: p.lastName ?? '',
      phone: p.phone ?? '',
      email: p.email ?? '',
      nationalId: p.nationalId ?? '',
      photoUrl: p.photoUrl ?? '',
      gender: p.gender ?? 'MALE',
      bloodGroup: p.bloodGroup ?? 'O+',
      dateOfBirth: p.dateOfBirth ? String(p.dateOfBirth).slice(0, 10) : '1990-01-01',
      city: p.city ?? '',
      address: p.address ?? '',
      guardianName: p.guardianName ?? '',
      guardianRelation: p.guardianRelation ?? 'Father',
      guardianPhone: p.guardianPhone ?? '',
      guardianNid: p.guardianNid ?? '',
      guardianAddress: p.guardianAddress ?? '',
      guardianPhotoUrl: p.guardianPhotoUrl ?? '',
    });
    setOpen(true);
  };

  const saveMut = useMutation({
    mutationFn: () => {
      const payload = {
        ...form,
        email: form.email.trim() || undefined,
        nationalId: form.nationalId.trim() || null,
        photoUrl: form.photoUrl.trim() || null,
        guardianName: form.guardianName.trim() || null,
        guardianRelation: form.guardianName.trim() ? (form.guardianRelation || 'Other') : null,
        guardianPhone: form.guardianPhone.trim() || null,
        guardianNid: form.guardianNid.trim() || null,
        guardianAddress: form.guardianAddress.trim() || null,
        guardianPhotoUrl: form.guardianName.trim() ? (form.guardianPhotoUrl.trim() || null) : null,
        dateOfBirth: form.dateOfBirth ? new Date(form.dateOfBirth).toISOString() : undefined,
      };
      return editing
        ? apiFetch(`/patients/${editing.id}`, { method: 'PATCH', body: JSON.stringify(payload) })
        : apiFetch('/patients', { method: 'POST', body: JSON.stringify(payload) });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['patients'] });
      qc.invalidateQueries({ queryKey: ['patients-min'] });
      qc.invalidateQueries({ queryKey: ['emr-patients'] });
      qc.invalidateQueries({ queryKey: ['patient-cities'] });
      setOpen(false);
      toast.success(t(editing ? 'Patient updated' : 'Patient registered'));
    },
    onError: (e: any) => setErr(e?.message || t('Failed to save patient')),
  });

  const archiveMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/patients/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['patients'] });
      qc.invalidateQueries({ queryKey: ['emr-patients'] });
      setArchiveTarget(null);
      toast.success(t('Patient archived'));
    },
    onError: (e: any) => toast.error(e?.message || t('Failed to archive patient')),
  });

  const restoreMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/patients/${id}/restore`, { method: 'POST' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['patients'] });
      qc.invalidateQueries({ queryKey: ['emr-patients'] });
      toast.success(t('Patient restored'));
    },
    onError: (e: any) => toast.error(e?.message || t('Failed to restore patient')),
  });

  const sortHeader = (field: SortField, label: string) => (
    <th className="px-3 py-2.5">
      <button
        type="button"
        onClick={() => toggleSort(field)}
        className="inline-flex items-center gap-1 uppercase text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 whitespace-nowrap"
      >
        {t(label)}
        <ArrowUpDown className={`h-3 w-3 ${sortBy === field ? 'text-emerald-600' : 'opacity-40'}`} />
      </button>
    </th>
  );

  const resetFilters = () => {
    setSearch('');
    setGenderFilter('');
    setBloodFilter('');
    setCityFilter('');
    setIncludeArchived(false);
    setPage(1);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Patients</h1>
          <p className="text-sm text-slate-500">
            Register, filter, sort, archive, export patients, print ID cards, and open medical history.
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            type="button"
            variant="secondary"
            onClick={() => downloadAuthFile('/api/patients/export/csv', 'patients-export.csv')}
          >
            <Download className="h-4 w-4" />
            Export CSV
          </Button>
          <Button type="button" onClick={openAdd}>
            <Plus className="h-4 w-4" />
            Add Patient
          </Button>
        </div>
      </div>

      <Card className="p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[minmax(190px,2fr)_minmax(118px,1fr)_minmax(156px,1.2fr)_minmax(122px,1fr)_auto] gap-3 items-center">
          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search name, code, phone, city..."
              className="pl-9"
            />
          </div>
          <Select
            value={genderFilter}
            onChange={(e) => {
              setGenderFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Genders</option>
            {sortByNameAsc(
              [
                { value: 'MALE', label: t('Male') },
                { value: 'FEMALE', label: t('Female') },
                { value: 'OTHER', label: t('Other') },
              ],
              (g) => g.label,
            ).map((g) => (
              <option key={g.value} value={g.value}>
                {g.label}
              </option>
            ))}
          </Select>
          <Select
            value={bloodFilter}
            onChange={(e) => {
              setBloodFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Blood Groups</option>
            {sortByNameAsc([...BLOOD_GROUPS]).map((bg) => (
              <option key={bg} value={bg}>
                {bg}
              </option>
            ))}
          </Select>
          <Select
            value={cityFilter}
            onChange={(e) => {
              setCityFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Cities</option>
            {sortByNameAsc(cities).map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>
          <div className="flex items-center justify-between gap-3 lg:pl-2">
            <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
              <input
                type="checkbox"
                checked={includeArchived}
                onChange={(e) => {
                  setIncludeArchived(e.target.checked);
                  setPage(1);
                }}
                className="rounded accent-emerald-600"
              />
              Archived
            </label>
            {(search || genderFilter || bloodFilter || cityFilter || includeArchived) && (
              <button
                type="button"
                onClick={resetFilters}
                className="text-xs font-medium text-emerald-700 hover:underline whitespace-nowrap"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          {isLoading ? (
            <p className="text-sm text-slate-500 py-6 text-center">Loading patients...</p>
          ) : items.length === 0 ? (
            <p className="text-sm text-slate-400 py-8 text-center">No patients match your current filters.</p>
          ) : (
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60">
                  {sortHeader('firstName', 'Name')}
                  <th className="px-3 py-2.5 text-xs font-semibold uppercase text-slate-500">Phone</th>
                  <th className="px-3 py-2.5 text-xs font-semibold uppercase text-slate-500">Guardian</th>
                  {sortHeader('gender', 'Gender')}
                  {sortHeader('bloodGroup', 'Blood')}
                  {sortHeader('city', 'City')}
                  <th className="px-3 py-2.5 text-xs font-semibold uppercase text-slate-500">Status</th>
                  <th className="px-3 py-2.5 text-xs font-semibold uppercase text-slate-500">Actions</th>
                </tr>
              </thead>
              <tbody>
                {items.map((p: any) => {
                  const archived = Boolean(p.deletedAt) || p.isActive === false;
                  return (
                    <tr
                      key={p.id}
                      className={`border-b border-slate-100 dark:border-slate-800/60 hover:bg-slate-50 dark:hover:bg-slate-800/40 ${
                        archived ? 'opacity-65' : ''
                      }`}
                    >
                      <td className="px-3 py-2.5 font-medium text-slate-900 dark:text-white whitespace-nowrap">
                        <div className="flex items-center gap-2.5">
                          <Avatar src={p.photoUrl} name={`${p.firstName} ${p.lastName}`} size="sm" />
                          <span>{p.firstName} {p.lastName}</span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-xs whitespace-nowrap text-slate-600 dark:text-slate-300">
                        {p.phone}
                      </td>
                      <td className="px-3 py-2.5 text-xs whitespace-nowrap">
                        {p.guardianName ? (
                          <div className="flex items-center gap-2">
                            <Avatar src={p.guardianPhotoUrl} name={p.guardianName} size="xs" />
                            <div>
                              <div className="font-medium text-slate-800 dark:text-slate-200">
                                {p.guardianName}{' '}
                                {p.guardianRelation && (
                                  <span className="text-[11px] font-normal text-slate-500">({t(p.guardianRelation)})</span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-500 tabular-nums">{p.guardianPhone || '—'}</div>
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-xs">{fmtEnum(p.gender)}</td>
                      <td className="px-3 py-2.5">
                        <Badge tone="blue">{p.bloodGroup ?? '—'}</Badge>
                      </td>
                      <td className="px-3 py-2.5 text-xs">{p.city ?? '—'}</td>
                      <td className="px-3 py-2.5">
                        <Badge tone={archived ? 'neutral' : 'emerald'}>{archived ? 'Archived' : 'Active'}</Badge>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex flex-wrap gap-1.5">
                          <Button
                            type="button"
                            variant="secondary"
                            className="px-2.5 py-1 text-xs border-emerald-300 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-300"
                            onClick={() => navigate(`/emr?patientId=${p.id}`)}
                          >
                            <History className="h-3.5 w-3.5" />
                            History
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            className="px-2.5 py-1 text-xs"
                            onClick={() => openEdit(p)}
                          >
                            Edit
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            className="px-2.5 py-1 text-xs"
                            onClick={() =>
                              downloadAuthFile(`/api/patients/${p.id}/id-card`, `id-card-${p.patientCode}.pdf`)
                            }
                          >
                            <FileText className="h-3.5 w-3.5" />
                            ID PDF
                          </Button>
                          {archived ? (
                            <Button
                              type="button"
                              variant="secondary"
                              className="px-2.5 py-1 text-xs border-teal-300 text-teal-700 hover:bg-teal-50"
                              onClick={() => restoreMut.mutate(p.id)}
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              Restore
                            </Button>
                          ) : (
                            <Button
                              type="button"
                              variant="secondary"
                              className="px-2.5 py-1 text-xs border-rose-200 text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-300"
                              onClick={() => setArchiveTarget(p)}
                            >
                              <Archive className="h-3.5 w-3.5" />
                              Archive
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Pagination */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500">
          <span>
            {isLoading ? (
              <Skeleton className="h-4 w-36 inline-block align-middle" />
            ) : (
              t(`Showing ${items.length === 0 ? 0 : (page - 1) * limit + 1}–${Math.min(page * limit, total)} of ${total} patients`)
            )}
          </span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              className="px-2.5 py-1 text-xs"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              {t('Prev')}
            </Button>
            <span className="font-medium text-slate-700 dark:text-slate-200">
              {t(`Page ${page} of ${Math.max(1, totalPages)}`)}
            </span>
            <Button
              type="button"
              variant="secondary"
              className="px-2.5 py-1 text-xs"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              {t('Next')}
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </Card>

      {open && (
        <QuickModal title={editing ? 'Edit Patient' : 'Register Patient'} size="lg" onClose={() => setOpen(false)}>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              saveMut.mutate();
            }}
          >
            {err && (
              <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 dark:bg-rose-950/40 dark:border-rose-900 p-3 text-xs text-rose-700 dark:text-rose-300">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{err}</span>
              </div>
            )}

            {dupMatches.length > 0 && !err && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-900 p-3 text-xs space-y-1.5">
                <div className="flex items-center gap-1.5 font-semibold text-amber-800 dark:text-amber-300">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  Possible duplicate patient record found
                </div>
                {dupMatches.slice(0, 3).map((m) => (
                  <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 text-amber-900 dark:text-amber-200">
                    <span>
                      <strong>{m.name}</strong> (<span className="font-mono">{m.patientCode}</span>) — matched on{' '}
                      <span className="font-semibold">{(m.matchReasons ?? []).join(', ')}</span>
                      {m.isArchived ? ' · Archived' : ''}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        navigate(`/emr?patientId=${m.id}`);
                      }}
                      className="text-amber-800 dark:text-amber-300 underline font-medium whitespace-nowrap"
                    >
                      Open Profile
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-3">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Patient Information</h4>
              <PhotoUploader
                category="patients"
                label="Patient Photo (optional)"
                shape="circle"
                compact
                enableCamera
                fallbackName={`${form.firstName} ${form.lastName}`.trim() || 'Patient'}
                value={form.photoUrl}
                onChange={(url) => setForm((f) => ({ ...f, photoUrl: url ?? '' }))}
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">First Name *</label>
                  <Input required value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Last Name *</label>
                  <Input required value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Phone *</label>
                  <Input required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+8801..." />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Email (optional)</label>
                  <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">National ID / NID</label>
                  <Input value={form.nationalId} onChange={(e) => setForm({ ...form, nationalId: e.target.value })} placeholder="NID or Passport" />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Gender</label>
                  <Select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })}>
                    {sortByNameAsc(
                      [
                        { value: 'MALE', label: t('Male') },
                        { value: 'FEMALE', label: t('Female') },
                        { value: 'OTHER', label: t('Other') },
                      ],
                      (g) => g.label,
                    ).map((g) => (
                      <option key={g.value} value={g.value}>
                        {g.label}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Blood Group</label>
                  <Select value={form.bloodGroup} onChange={(e) => setForm({ ...form, bloodGroup: e.target.value })}>
                    {sortByNameAsc([...BLOOD_GROUPS]).map((bg) => (
                      <option key={bg} value={bg}>
                        {bg}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Date of Birth *</label>
                  <Input
                    required
                    type="date"
                    value={form.dateOfBirth}
                    onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">City</label>
                  <Input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Address</label>
                  <Input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
                </div>
              </div>
            </div>

            <div className="border-t border-slate-200 dark:border-slate-800 pt-3 space-y-3">
              <div className="flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-emerald-600" />
                <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                  Guardian / Next of Kin Details
                </h4>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Guardian Name</label>
                  <Input
                    value={form.guardianName}
                    onChange={(e) => setForm({ ...form, guardianName: e.target.value })}
                    placeholder="Full name of guardian"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Relationship</label>
                  <Select
                    value={form.guardianRelation}
                    onChange={(e) => setForm({ ...form, guardianRelation: e.target.value })}
                  >
                    {sortByNameAsc([...GUARDIAN_RELATIONS], (rel) => t(rel)).map((rel) => (
                      <option key={rel} value={rel}>
                        {t(rel)}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Guardian Phone</label>
                  <Input
                    value={form.guardianPhone}
                    onChange={(e) => setForm({ ...form, guardianPhone: e.target.value })}
                    placeholder="+8801..."
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Guardian NID / Passport</label>
                  <Input
                    value={form.guardianNid}
                    onChange={(e) => setForm({ ...form, guardianNid: e.target.value })}
                    placeholder="National ID or Passport"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Guardian Address</label>
                <Input
                  value={form.guardianAddress}
                  onChange={(e) => setForm({ ...form, guardianAddress: e.target.value })}
                  placeholder="House, road, area, city"
                />
              </div>
              <PhotoUploader
                category="guardians"
                label="Guardian Photo (optional)"
                shape="circle"
                compact
                enableCamera
                fallbackName={form.guardianName || 'Guardian'}
                value={form.guardianPhotoUrl}
                onChange={(url) => setForm((f) => ({ ...f, guardianPhotoUrl: url ?? '' }))}
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saveMut.isPending}>
                {saveMut.isPending ? 'Saving...' : editing ? 'Save Changes' : 'Register'}
              </Button>
            </div>
          </form>
        </QuickModal>
      )}

      {archiveTarget && (
        <QuickModal title="Archive Patient" onClose={() => setArchiveTarget(null)}>
          <div className="space-y-4">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {isBn ? (
                <>
                  আপনি কি নিশ্চিত যে <strong>{archiveTarget.firstName} {archiveTarget.lastName}</strong> ({archiveTarget.patientCode})-কে নিষ্ক্রিয় ও আর্কাইভ করতে চান? আর্কাইভকৃত ফিল্টার চালু করে যেকোনো সময় পুনরুদ্ধার করতে পারবেন।
                </>
              ) : (
                <>
                  Are you sure you want to deactivate and archive{' '}
                  <strong>
                    {archiveTarget.firstName} {archiveTarget.lastName}
                  </strong>{' '}
                  ({archiveTarget.patientCode})? You can restore this record anytime by enabling the Archived filter.
                </>
              )}
            </p>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setArchiveTarget(null)}>
                {t('Cancel')}
              </Button>
              <Button
                type="button"
                variant="danger"
                disabled={archiveMut.isPending}
                onClick={() => archiveMut.mutate(archiveTarget.id)}
              >
                {archiveMut.isPending ? t('Archiving...') : t('Archive Patient')}
              </Button>
            </div>
          </div>
        </QuickModal>
      )}
    </div>
  );
}
